// Restaurantes: mesas, la cuenta de cada mesa y las pantallas de cocina y barra.
//
// La mesera toca la mesa, escoge los platos y "Envía": cada línea queda en la pantalla de la
// cocina o de la barra (según la categoría del producto) hasta que alguien toca "Despachado".
// La cuenta se cobra en la caja de siempre y se vuelve una venta normal (consecutivo, inventario,
// reportes). Mientras está abierta se puede corregir; si se quita algo que ya se envió, queda en
// auditoría con el motivo.
import { z } from "zod";
import { Decimal, MENSAJES_CANTIDAD, leerCantidad, validarCantidad } from "@/lib/inventario/cantidades";
import { puedeGestionar } from "@/lib/permisos";
import { AccesoDenegado, datosDe } from "./alcance";
import { prisma } from "./cliente";
import type { Contexto } from "./contexto";
import { urlFoto } from "./fotos-producto";
import { exigirNegocioPermitido, registrarAuditoria, type Resultado, type Tx } from "./inventario";
import { anticipoDeCuenta, ligarReservaACuenta, reservasDelTablero, usarAnticipo, type AnticipoMesa, type ReservaEnMesa } from "./reservas";

export const DESTINOS = ["COCINA", "BARRA"] as const;
export type Destino = (typeof DESTINOS)[number];

export const NOMBRE_DESTINO: Record<Destino, string> = { COCINA: "Cocina", BARRA: "Barra" };

/** Cuánto tiempo sigue saliendo "Listo para llevar" en la mesa después de que despacharon. */
export const MINUTOS_LISTO = 15;

const MAX_MESAS = 300;

export function esDestino(valor: unknown): valor is Destino {
  return typeof valor === "string" && (DESTINOS as readonly string[]).includes(valor);
}

/** El local atiende por mesas. Devuelve lo que se necesita del negocio. */
export async function exigirMesas(ctx: Contexto, negocioId: string) {
  exigirNegocioPermitido(ctx, negocioId);
  const negocio = await datosDe(ctx).negocio.findFirst({
    where: { id: negocioId },
    select: { usaMesas: true, propinaPorcentaje: true, nombre: true },
  });
  if (!negocio?.usaMesas) throw new AccesoDenegado("este local no atiende por mesas");
  return negocio;
}

/** Configuración de mesas del local, esté encendida o no (para la pantalla de configuración). */
export async function configMesas(ctx: Contexto, negocioId: string) {
  exigirNegocioPermitido(ctx, negocioId);
  const negocio = await datosDe(ctx).negocio.findFirst({
    where: { id: negocioId },
    select: { usaMesas: true, propinaPorcentaje: true, nombre: true },
  });
  return negocio ?? { usaMesas: false, propinaPorcentaje: 0, nombre: "" };
}

/** El local atiende por mesas (sin lanzar error): para mostrar u ocultar botones. */
export async function usaMesas(ctx: Contexto, negocioId: string | null) {
  if (!negocioId || !ctx.negociosPermitidos.includes(negocioId)) return false;
  const negocio = await datosDe(ctx).negocio.findFirst({ where: { id: negocioId }, select: { usaMesas: true } });
  return !!negocio?.usaMesas;
}

/** Total de una lista de líneas, en pesos. */
export function totalLineas(lineas: { cantidad: Decimal.Value | { toString(): string }; precio: number }[]) {
  return lineas.reduce((s, l) => s + Math.round(new Decimal(l.cantidad.toString()).times(l.precio).toNumber()), 0);
}

const nombreUsuarios = async (ctx: Contexto, ids: string[]) => {
  const unicos = [...new Set(ids)];
  if (!unicos.length) return new Map<string, string>();
  const filas = await datosDe(ctx).usuario.findMany({ where: { id: { in: unicos } }, select: { id: true, nombre: true } });
  return new Map(filas.map((u) => [u.id, u.nombre]));
};

// ─── Configuración: crear y ordenar mesas ───────────────────────────────────

export type MesaConfig = { id: string; numero: number; zona: string; activo: boolean; ocupada: boolean };

export async function listarMesasConfig(ctx: Contexto, negocioId: string): Promise<MesaConfig[]> {
  exigirNegocioPermitido(ctx, negocioId);
  const datos = datosDe(ctx);
  const [mesas, abiertas] = await Promise.all([
    datos.mesa.findMany({ where: { negocioId }, select: { id: true, numero: true, zona: true, activo: true }, orderBy: { numero: "asc" } }),
    datos.cuentaMesa.findMany({ where: { negocioId, estado: "ABIERTA" }, select: { mesaId: true } }),
  ]);
  const ocupadas = new Set(abiertas.map((c) => c.mesaId));
  return mesas.map((m) => ({ ...m, ocupada: ocupadas.has(m.id) }));
}

const esquemaRango = z
  .object({
    zona: z.string().trim().max(30, "Máximo 30 letras."),
    desde: z.coerce.number().int("Escribe un número entero.").min(1, "Desde la mesa 1.").max(999, "Máximo la mesa 999."),
    hasta: z.coerce.number().int("Escribe un número entero.").min(1, "Desde la mesa 1.").max(999, "Máximo la mesa 999."),
  })
  .refine((r) => r.hasta >= r.desde, { message: "El último número debe ser mayor o igual al primero.", path: ["hasta"] })
  .refine((r) => r.hasta - r.desde < 100, { message: "Máximo 100 mesas de una vez.", path: ["hasta"] });

/**
 * Crea las mesas de un rango ("de la 25 a la 52 en el 2.º piso"). Las que ya existen se pasan a
 * esa zona y, si estaban desactivadas, se vuelven a activar.
 */
export async function crearMesas(
  ctx: Contexto,
  negocioId: string,
  entrada: { zona: string; desde: number | string; hasta: number | string },
): Promise<Resultado<{ creadas: number; actualizadas: number }>> {
  if (!puedeGestionar(ctx)) throw new AccesoDenegado("solo la administración arma las mesas");
  exigirNegocioPermitido(ctx, negocioId);
  const r = esquemaRango.safeParse(entrada);
  if (!r.success) {
    const campos: Record<string, string> = {};
    for (const i of r.error.issues) campos[String(i.path[0])] ??= i.message;
    return { ok: false, error: r.error.issues[0].message, campos };
  }
  const { zona, desde, hasta } = r.data;
  const datos = datosDe(ctx);
  const existentes = await datos.mesa.findMany({ where: { negocioId }, select: { id: true, numero: true } });
  const porNumero = new Map(existentes.map((m) => [m.numero, m.id]));
  const nuevos: number[] = [];
  const viejos: string[] = [];
  for (let n = desde; n <= hasta; n++) {
    const id = porNumero.get(n);
    if (id) viejos.push(id);
    else nuevos.push(n);
  }
  if (existentes.length + nuevos.length > MAX_MESAS) {
    return { ok: false, error: `Un local puede tener máximo ${MAX_MESAS} mesas.` };
  }
  await prisma.$transaction(async (tx) => {
    if (nuevos.length) {
      await tx.mesa.createMany({
        data: nuevos.map((numero) => ({ empresaId: ctx.empresaId, negocioId, numero, zona })),
        skipDuplicates: true,
      });
    }
    if (viejos.length) {
      await tx.mesa.updateMany({ where: { id: { in: viejos }, empresaId: ctx.empresaId, negocioId }, data: { zona, activo: true } });
    }
  });
  return { ok: true, creadas: nuevos.length, actualizadas: viejos.length };
}

/** Desactiva o vuelve a activar una mesa. Una mesa con cuenta abierta no se desactiva. */
export async function cambiarMesaActiva(ctx: Contexto, mesaId: string, activo: boolean): Promise<Resultado> {
  if (!puedeGestionar(ctx)) throw new AccesoDenegado("solo la administración arma las mesas");
  const datos = datosDe(ctx);
  const mesa = await datos.mesa.findFirst({ where: { id: mesaId }, select: { id: true, negocioId: true } });
  if (!mesa) return { ok: false, error: "No encontramos esa mesa." };
  if (!activo) {
    const abierta = await datos.cuentaMesa.count({ where: { mesaId, estado: "ABIERTA" } });
    if (abierta) return { ok: false, error: "Esa mesa tiene una cuenta abierta. Cóbrala antes de quitarla." };
  }
  await datos.mesa.update({ where: { id: mesaId }, data: { activo } });
  return { ok: true, id: mesa.id };
}

/** Configuración del local: atender por mesas y propina sugerida (0 a 20 %). */
export async function guardarConfigMesas(
  ctx: Contexto,
  negocioId: string,
  entrada: { usaMesas: boolean; propinaPorcentaje: number },
): Promise<Resultado> {
  if (!puedeGestionar(ctx)) throw new AccesoDenegado("solo la administración cambia la configuración");
  exigirNegocioPermitido(ctx, negocioId);
  const propina = Math.round(Number(entrada.propinaPorcentaje));
  if (!Number.isFinite(propina) || propina < 0 || propina > 20) {
    return { ok: false, error: "La propina va de 0 a 20 %.", campos: { propinaPorcentaje: "De 0 a 20." } };
  }
  await datosDe(ctx).negocio.update({ where: { id: negocioId }, data: { usaMesas: !!entrada.usaMesas, propinaPorcentaje: propina } });
  return { ok: true, id: negocioId };
}

/** A qué pantalla va cada categoría ("COCINA", "BARRA" o ninguna). */
export async function cambiarDestinoCategoria(ctx: Contexto, categoriaId: string, destino: string | null): Promise<Resultado> {
  if (!puedeGestionar(ctx)) throw new AccesoDenegado("solo la administración cambia las categorías");
  if (destino !== null && !esDestino(destino)) return { ok: false, error: "Escoge Cocina, Barra o Ninguna." };
  const datos = datosDe(ctx);
  const categoria = await datos.categoria.findFirst({ where: { id: categoriaId }, select: { id: true } });
  if (!categoria) return { ok: false, error: "No encontramos esa categoría." };
  await datos.categoria.update({ where: { id: categoriaId }, data: { destino } });
  return { ok: true, id: categoria.id };
}

export async function categoriasConDestino(ctx: Contexto, negocioId: string) {
  exigirNegocioPermitido(ctx, negocioId);
  return datosDe(ctx).categoria.findMany({
    where: { negocioId, activo: true },
    select: { id: true, nombre: true, destino: true },
    orderBy: { nombre: "asc" },
  });
}

// ─── Tablero de la mesera ───────────────────────────────────────────────────

export type MesaTablero = {
  id: string;
  numero: number;
  zona: string;
  cuenta: null | {
    id: string;
    total: number;
    mesero: string;
    abiertaEn: string;
    pidioCuenta: boolean;
    /** Platos o bebidas que ya despacharon y hay que llevar a la mesa. */
    listos: number;
    /** Lo que sigue en la cocina o la barra. */
    pendientes: number;
  };
  /** Reserva de hoy en esta mesa: por llegar (con la hora) o que ya llegó y no ha pedido. */
  reserva: ReservaEnMesa | null;
};

export async function tableroMesas(ctx: Contexto, negocioId: string, ahora = new Date()): Promise<MesaTablero[]> {
  await exigirMesas(ctx, negocioId);
  const datos = datosDe(ctx);
  const [mesas, cuentas, reservas] = await Promise.all([
    datos.mesa.findMany({ where: { negocioId, activo: true }, select: { id: true, numero: true, zona: true }, orderBy: { numero: "asc" } }),
    datos.cuentaMesa.findMany({
      where: { negocioId, estado: "ABIERTA" },
      select: { id: true, mesaId: true, meseroId: true, abiertaEn: true, pidioCuenta: true },
    }),
    reservasDelTablero(ctx, negocioId, ahora),
  ]);
  const lineas = cuentas.length
    ? await datos.lineaCuenta.findMany({
        where: { cuentaId: { in: cuentas.map((c) => c.id) }, estado: { not: "QUITADA" }, ventaId: null },
        select: { cuentaId: true, cantidad: true, precio: true, estado: true, destino: true, despachadaEn: true },
      })
    : [];
  const meseros = await nombreUsuarios(ctx, cuentas.map((c) => c.meseroId));
  const desdeListo = ahora.getTime() - MINUTOS_LISTO * 60_000;
  const porMesa = new Map(
    cuentas.map((c) => {
      const suyas = lineas.filter((l) => l.cuentaId === c.id);
      return [
        c.mesaId,
        {
          id: c.id,
          total: totalLineas(suyas),
          mesero: meseros.get(c.meseroId) ?? "",
          abiertaEn: c.abiertaEn.toISOString(),
          pidioCuenta: c.pidioCuenta,
          listos: suyas.filter((l) => l.destino && l.estado === "DESPACHADA" && l.despachadaEn && l.despachadaEn.getTime() >= desdeListo).length,
          pendientes: suyas.filter((l) => l.estado === "ENVIADA").length,
        },
      ];
    }),
  );
  return mesas.map((m) => ({ ...m, cuenta: porMesa.get(m.id) ?? null, reserva: reservas.get(m.id) ?? null }));
}

// ─── La carta (para la mesera) ──────────────────────────────────────────────

export type PlatoCarta = {
  id: string;
  nombre: string;
  precio: number;
  categoria: string | null;
  destino: Destino | null;
  fotoUrl: string | null;
  fraccionado: boolean;
  /** Se acabó (solo si el producto controla stock). */
  agotado: boolean;
};

export async function cartaDeMesas(ctx: Contexto, negocioId: string): Promise<PlatoCarta[]> {
  await exigirMesas(ctx, negocioId);
  const datos = datosDe(ctx);
  const [productos, categorias] = await Promise.all([
    datos.producto.findMany({
      where: { negocioId, activo: true, esKit: false, prendaId: null },
      select: {
        id: true, nombre: true, precioVenta: true, categoriaId: true, fotoEn: true, fraccionado: true, controlaStock: true, stock: true,
      },
      orderBy: { nombre: "asc" },
      take: 1000,
    }),
    datos.categoria.findMany({ where: { negocioId }, select: { id: true, nombre: true, destino: true } }),
  ]);
  const porId = new Map(categorias.map((c) => [c.id, c]));
  return productos
    .map((p) => {
      const c = p.categoriaId ? porId.get(p.categoriaId) : null;
      return {
        id: p.id,
        nombre: p.nombre,
        precio: p.precioVenta,
        categoria: c?.nombre ?? null,
        destino: esDestino(c?.destino) ? (c!.destino as Destino) : null,
        fotoUrl: urlFoto(p.id, p.fotoEn),
        fraccionado: p.fraccionado,
        agotado: p.controlaStock && new Decimal(p.stock.toString()).lte(0),
      };
    })
    .sort((a, b) => (a.categoria ?? "~").localeCompare(b.categoria ?? "~", "es") || a.nombre.localeCompare(b.nombre, "es"));
}

// ─── Cuenta de una mesa ─────────────────────────────────────────────────────

export type LineaVista = {
  id: string;
  productoId: string;
  nombre: string;
  cantidad: string;
  precio: number;
  nota: string | null;
  destino: Destino | null;
  estado: "ENVIADA" | "DESPACHADA";
  enviadaEn: string | null;
  despachadaEn: string | null;
  mesero: string;
};

export type CuentaVista = {
  mesa: { id: string; numero: number; zona: string };
  cuenta: null | { id: string; mesero: string; abiertaEn: string; pidioCuenta: boolean; total: number; lineas: LineaVista[] };
};

export async function cuentaDeMesa(ctx: Contexto, mesaId: string): Promise<CuentaVista | null> {
  const datos = datosDe(ctx);
  const mesa = await datos.mesa.findFirst({ where: { id: mesaId, activo: true }, select: { id: true, numero: true, zona: true, negocioId: true } });
  if (!mesa) return null;
  await exigirMesas(ctx, mesa.negocioId);
  const cuenta = await datos.cuentaMesa.findFirst({
    where: { mesaId, estado: "ABIERTA" },
    select: { id: true, meseroId: true, abiertaEn: true, pidioCuenta: true },
  });
  const vistaMesa = { id: mesa.id, numero: mesa.numero, zona: mesa.zona };
  if (!cuenta) return { mesa: vistaMesa, cuenta: null };
  const lineas = await datos.lineaCuenta.findMany({
    where: { cuentaId: cuenta.id, estado: { not: "QUITADA" }, ventaId: null },
    select: {
      id: true, productoId: true, nombre: true, cantidad: true, precio: true, nota: true, destino: true, estado: true,
      enviadaEn: true, despachadaEn: true, usuarioId: true,
    },
    orderBy: [{ creadoEn: "asc" }, { id: "asc" }],
  });
  const nombres = await nombreUsuarios(ctx, [cuenta.meseroId, ...lineas.map((l) => l.usuarioId)]);
  return {
    mesa: vistaMesa,
    cuenta: {
      id: cuenta.id,
      mesero: nombres.get(cuenta.meseroId) ?? "",
      abiertaEn: cuenta.abiertaEn.toISOString(),
      pidioCuenta: cuenta.pidioCuenta,
      total: totalLineas(lineas),
      lineas: lineas.map((l) => ({
        id: l.id,
        productoId: l.productoId,
        nombre: l.nombre,
        cantidad: l.cantidad.toString(),
        precio: l.precio,
        nota: l.nota,
        destino: esDestino(l.destino) ? l.destino : null,
        estado: l.estado as "ENVIADA" | "DESPACHADA",
        enviadaEn: l.enviadaEn?.toISOString() ?? null,
        despachadaEn: l.despachadaEn?.toISOString() ?? null,
        mesero: nombres.get(l.usuarioId) ?? "",
      })),
    },
  };
}

const esquemaEnvio = z
  .array(
    z.object({
      productoId: z.string().min(1).max(40),
      cantidad: z.string().trim().min(1).max(12),
      nota: z.string().trim().max(120).optional().nullable(),
    }),
  )
  .min(1, "Agrega al menos un producto.")
  .max(60, "Son demasiados productos de una vez.");

/** Bloquea la mesa (FOR UPDATE) para que dos meseras no le abran dos cuentas al mismo tiempo. */
async function bloquearMesa(tx: Tx, ctx: Contexto, mesaId: string) {
  const filas = await tx.$queryRaw<{ id: string; negocioId: string }[]>`
    SELECT "id", "negocioId" FROM "Mesa"
    WHERE "id" = ${mesaId} AND "empresaId" = ${ctx.empresaId} AND "activo" = true
    FOR UPDATE`;
  return filas[0] ?? null;
}

/**
 * Lo que la mesera envía: se suma a la cuenta de la mesa (si no tiene, se abre una) y cada
 * línea aparece en la pantalla de la cocina o de la barra. Lo que no va a ninguna pantalla
 * (una gaseosa de la nevera) queda despachado de una.
 */
export async function enviarPedido(
  ctx: Contexto,
  mesaId: string,
  entrada: { productoId: string; cantidad: string; nota?: string | null }[],
): Promise<Resultado<{ cuentaId: string; enviadas: number }>> {
  const r = esquemaEnvio.safeParse(entrada);
  if (!r.success) return { ok: false, error: r.error.issues[0].message.startsWith("Agrega") ? r.error.issues[0].message : "Revisa el pedido." };
  const mesaVista = await datosDe(ctx).mesa.findFirst({ where: { id: mesaId, activo: true }, select: { negocioId: true } });
  if (!mesaVista) return { ok: false, error: "No encontramos esa mesa." };
  const negocioId = mesaVista.negocioId;
  await exigirMesas(ctx, negocioId);

  const ids = [...new Set(r.data.map((l) => l.productoId))];
  const datos = datosDe(ctx);
  const productos = await datos.producto.findMany({
    where: { id: { in: ids }, negocioId, activo: true },
    select: { id: true, nombre: true, precioVenta: true, fraccionado: true, categoriaId: true, esKit: true, prendaId: true },
  });
  const porId = new Map(productos.map((p) => [p.id, p]));
  const categorias = await datos.categoria.findMany({
    where: { id: { in: productos.map((p) => p.categoriaId).filter((c): c is string => !!c) } },
    select: { id: true, destino: true },
  });
  const destinoDe = new Map(categorias.map((c) => [c.id, esDestino(c.destino) ? c.destino : null]));

  const lineas: { productoId: string; nombre: string; cantidad: Decimal; precio: number; nota: string | null; destino: string | null }[] = [];
  for (const l of r.data) {
    const p = porId.get(l.productoId);
    if (!p || p.esKit || p.prendaId) return { ok: false, error: "Uno de los productos ya no está en la carta. Vuelve a abrir la mesa." };
    const cantidad = leerCantidad(l.cantidad);
    const error = validarCantidad(cantidad, { fraccionado: p.fraccionado });
    if (error || !cantidad || cantidad.isZero()) return { ok: false, error: `${p.nombre}: ${MENSAJES_CANTIDAD[error ?? "invalida"]}` };
    if (cantidad.gt(100)) return { ok: false, error: `${p.nombre}: máximo 100 de una vez.` };
    lineas.push({
      productoId: p.id,
      nombre: p.nombre,
      cantidad,
      precio: p.precioVenta,
      nota: l.nota?.trim() ? l.nota.trim() : null,
      destino: p.categoriaId ? (destinoDe.get(p.categoriaId) ?? null) : null,
    });
  }

  const ahora = new Date();
  return prisma.$transaction(async (tx) => {
    const mesa = await bloquearMesa(tx, ctx, mesaId);
    if (!mesa || mesa.negocioId !== negocioId) return { ok: false as const, error: "No encontramos esa mesa." };
    let cuenta = await tx.cuentaMesa.findFirst({
      where: { mesaId, empresaId: ctx.empresaId, estado: "ABIERTA" },
      select: { id: true },
    });
    if (!cuenta) {
      cuenta = await tx.cuentaMesa.create({
        data: { empresaId: ctx.empresaId, negocioId, mesaId, meseroId: ctx.usuarioId },
        select: { id: true },
      });
      // Si los que se sientan tienen reserva (ya tocaron "Llegó"), la cuenta queda ligada a ella.
      await ligarReservaACuenta(tx, ctx, negocioId, mesaId, cuenta.id, ahora);
    }
    await tx.lineaCuenta.createMany({
      data: lineas.map((l) => ({
        empresaId: ctx.empresaId,
        negocioId,
        cuentaId: cuenta.id,
        productoId: l.productoId,
        nombre: l.nombre,
        cantidad: l.cantidad.toString(),
        precio: l.precio,
        nota: l.nota,
        destino: l.destino,
        estado: l.destino ? ("ENVIADA" as const) : ("DESPACHADA" as const),
        usuarioId: ctx.usuarioId,
        enviadaEn: ahora,
        despachadaEn: l.destino ? null : ahora,
      })),
    });
    return { ok: true as const, cuentaId: cuenta.id, enviadas: lineas.length };
  });
}

/**
 * Quita una línea de la cuenta. Si ya estaba en la cocina o la barra pide el motivo y queda en
 * auditoría. Si la mesa queda sin nada, la cuenta se cancela y la mesa queda libre.
 */
export async function quitarLinea(ctx: Contexto, lineaId: string, motivo: string): Promise<Resultado<{ cuentaCerrada: boolean }>> {
  const datos = datosDe(ctx);
  const linea = await datos.lineaCuenta.findFirst({
    where: { id: lineaId, estado: { not: "QUITADA" }, ventaId: null },
    select: { id: true, negocioId: true, cuentaId: true, nombre: true, cantidad: true, precio: true, estado: true, destino: true },
  });
  if (!linea) return { ok: false, error: "Ese producto ya no está en la cuenta." };
  await exigirMesas(ctx, linea.negocioId);
  const motivoLimpio = motivo.trim().slice(0, 200);
  if (motivoLimpio.length < 3) return { ok: false, error: "Escribe por qué se quita.", campos: { motivo: "Es obligatorio." } };

  return prisma.$transaction(async (tx) => {
    const { count } = await tx.lineaCuenta.updateMany({
      where: { id: linea.id, empresaId: ctx.empresaId, estado: { not: "QUITADA" }, ventaId: null },
      data: { estado: "QUITADA", motivoQuitada: motivoLimpio },
    });
    if (!count) return { ok: false as const, error: "Ese producto ya no está en la cuenta." };
    await registrarAuditoria(tx, ctx, {
      negocioId: linea.negocioId,
      accion: "QUITAR_DE_MESA",
      entidad: "CuentaMesa",
      entidadId: linea.cuentaId,
      detalle: {
        producto: linea.nombre,
        cantidad: linea.cantidad.toString(),
        precio: linea.precio,
        estaba: linea.estado === "DESPACHADA" ? "despachado" : "en preparación",
        motivo: motivoLimpio,
      },
    });
    const quedan = await tx.lineaCuenta.count({ where: { cuentaId: linea.cuentaId, estado: { not: "QUITADA" }, ventaId: null } });
    const cobradas = await tx.lineaCuenta.count({ where: { cuentaId: linea.cuentaId, ventaId: { not: null } } });
    if (!quedan) {
      await tx.cuentaMesa.updateMany({
        where: { id: linea.cuentaId, empresaId: ctx.empresaId, estado: "ABIERTA" },
        data: { estado: cobradas ? "COBRADA" : "CANCELADA", cerradaEn: new Date() },
      });
    }
    return { ok: true as const, cuentaCerrada: !quedan };
  });
}

/** La mesa pidió la cuenta (o ya no): la caja la ve marcada. */
export async function marcarPidioCuenta(ctx: Contexto, cuentaId: string, pidio: boolean): Promise<Resultado> {
  const datos = datosDe(ctx);
  const cuenta = await datos.cuentaMesa.findFirst({ where: { id: cuentaId, estado: "ABIERTA" }, select: { id: true, negocioId: true } });
  if (!cuenta) return { ok: false, error: "Esa mesa ya no tiene la cuenta abierta." };
  await exigirMesas(ctx, cuenta.negocioId);
  await datos.cuentaMesa.update({ where: { id: cuentaId }, data: { pidioCuenta: pidio } });
  return { ok: true, id: cuentaId };
}

/** Pasa la cuenta a otra mesa libre (se cambiaron de mesa). */
export async function cambiarDeMesa(ctx: Contexto, cuentaId: string, mesaDestinoId: string): Promise<Resultado> {
  const datos = datosDe(ctx);
  const cuenta = await datos.cuentaMesa.findFirst({ where: { id: cuentaId, estado: "ABIERTA" }, select: { id: true, negocioId: true, mesaId: true } });
  if (!cuenta) return { ok: false, error: "Esa mesa ya no tiene la cuenta abierta." };
  await exigirMesas(ctx, cuenta.negocioId);
  return prisma.$transaction(async (tx) => {
    const destino = await bloquearMesa(tx, ctx, mesaDestinoId);
    if (!destino || destino.negocioId !== cuenta.negocioId) return { ok: false as const, error: "No encontramos esa mesa." };
    const ocupada = await tx.cuentaMesa.count({ where: { mesaId: mesaDestinoId, empresaId: ctx.empresaId, estado: "ABIERTA" } });
    if (ocupada) return { ok: false as const, error: "Esa mesa ya está ocupada." };
    await tx.cuentaMesa.updateMany({ where: { id: cuentaId, empresaId: ctx.empresaId, estado: "ABIERTA" }, data: { mesaId: mesaDestinoId } });
    return { ok: true as const, id: cuentaId };
  });
}

// ─── Pantallas de cocina y barra ────────────────────────────────────────────

export type Comanda = {
  /** Clave del grupo: misma cuenta y mismo envío. */
  clave: string;
  mesa: number;
  zona: string;
  mesero: string;
  enviadaEn: string;
  lineas: { id: string; nombre: string; cantidad: string; nota: string | null }[];
};

/** Lo que falta por despachar en la cocina o la barra, agrupado por envío (lo más viejo primero). */
export async function pantallaPedidos(ctx: Contexto, negocioId: string, destino: Destino): Promise<Comanda[]> {
  await exigirMesas(ctx, negocioId);
  const datos = datosDe(ctx);
  const lineas = await datos.lineaCuenta.findMany({
    where: { negocioId, destino, estado: "ENVIADA" },
    select: { id: true, cuentaId: true, nombre: true, cantidad: true, nota: true, enviadaEn: true, usuarioId: true },
    orderBy: [{ enviadaEn: "asc" }, { creadoEn: "asc" }, { id: "asc" }],
    take: 500,
  });
  if (!lineas.length) return [];
  const cuentas = await datos.cuentaMesa.findMany({
    where: { id: { in: [...new Set(lineas.map((l) => l.cuentaId))] } },
    select: { id: true, mesaId: true },
  });
  const mesas = await datos.mesa.findMany({
    where: { id: { in: [...new Set(cuentas.map((c) => c.mesaId))] } },
    select: { id: true, numero: true, zona: true },
  });
  const mesaDe = new Map(cuentas.map((c) => [c.id, mesas.find((m) => m.id === c.mesaId)]));
  const nombres = await nombreUsuarios(ctx, lineas.map((l) => l.usuarioId));
  const grupos = new Map<string, Comanda>();
  for (const l of lineas) {
    const enviada = (l.enviadaEn ?? new Date(0)).toISOString();
    const clave = `${l.cuentaId}|${enviada}`;
    let g = grupos.get(clave);
    if (!g) {
      const m = mesaDe.get(l.cuentaId);
      g = { clave, mesa: m?.numero ?? 0, zona: m?.zona ?? "", mesero: nombres.get(l.usuarioId) ?? "", enviadaEn: enviada, lineas: [] };
      grupos.set(clave, g);
    }
    g.lineas.push({ id: l.id, nombre: l.nombre, cantidad: l.cantidad.toString(), nota: l.nota });
  }
  return [...grupos.values()];
}

/** "Despachado": las líneas salen de la pantalla y la mesera ve que ya puede llevarlas. */
export async function despachar(ctx: Contexto, negocioId: string, lineaIds: string[]): Promise<Resultado<{ despachadas: number }>> {
  await exigirMesas(ctx, negocioId);
  const ids = [...new Set(lineaIds)].filter((id) => typeof id === "string" && id.length <= 40).slice(0, 100);
  if (!ids.length) return { ok: false, error: "No hay nada que despachar." };
  const { count } = await datosDe(ctx).lineaCuenta.updateMany({
    where: { id: { in: ids }, negocioId, estado: "ENVIADA" },
    data: { estado: "DESPACHADA", despachadaEn: new Date() },
  });
  return { ok: true, despachadas: count };
}

// ─── Caja: cobrar una mesa ──────────────────────────────────────────────────

export type MesaAbiertaCaja = {
  cuentaId: string;
  mesa: number;
  zona: string;
  mesero: string;
  total: number;
  pidioCuenta: boolean;
  abiertaEn: string;
};

/** Mesas con cuenta abierta, para la lista de la caja (primero las que pidieron la cuenta). */
export async function mesasAbiertasCaja(ctx: Contexto, negocioId: string): Promise<MesaAbiertaCaja[]> {
  const tablero = await tableroMesas(ctx, negocioId);
  return tablero
    .filter((m) => m.cuenta && m.cuenta.total > 0)
    .map((m) => ({
      cuentaId: m.cuenta!.id,
      mesa: m.numero,
      zona: m.zona,
      mesero: m.cuenta!.mesero,
      total: m.cuenta!.total,
      pidioCuenta: m.cuenta!.pidioCuenta,
      abiertaEn: m.cuenta!.abiertaEn,
    }))
    .sort((a, b) => Number(b.pidioCuenta) - Number(a.pidioCuenta) || a.mesa - b.mesa);
}

/** Lo que manda la página al abrir /ventas?mesa=…: la cuenta para cargarla en la caja. */
export type MesaACargar = {
  cuentaId: string;
  mesa: number;
  zona: string;
  mesero: string;
  propinaPorcentaje: number;
  /** Anticipo de la reserva (por transferencia) que se descuenta al cobrar. */
  anticipo: AnticipoMesa | null;
  lineas: { productoId: string; cantidad: string }[];
};

/** La cuenta de una mesa, sumada por producto, para cobrarla en la caja. */
export async function mesaParaCaja(ctx: Contexto, negocioId: string, cuentaId: string): Promise<MesaACargar | null> {
  const negocio = await exigirMesas(ctx, negocioId);
  const datos = datosDe(ctx);
  const cuenta = await datos.cuentaMesa.findFirst({
    where: { id: cuentaId, negocioId, estado: "ABIERTA" },
    select: { id: true, mesaId: true, meseroId: true },
  });
  if (!cuenta) return null;
  const [mesa, lineas, nombres, anticipo] = await Promise.all([
    datos.mesa.findFirst({ where: { id: cuenta.mesaId }, select: { numero: true, zona: true } }),
    datos.lineaCuenta.findMany({
      where: { cuentaId, estado: { not: "QUITADA" }, ventaId: null },
      select: { productoId: true, cantidad: true },
      orderBy: [{ creadoEn: "asc" }, { id: "asc" }],
    }),
    nombreUsuarios(ctx, [cuenta.meseroId]),
    anticipoDeCuenta(ctx, negocioId, cuentaId),
  ]);
  const suma = new Map<string, Decimal>();
  for (const l of lineas) suma.set(l.productoId, (suma.get(l.productoId) ?? new Decimal(0)).plus(l.cantidad.toString()));
  return {
    cuentaId,
    mesa: mesa?.numero ?? 0,
    zona: mesa?.zona ?? "",
    mesero: nombres.get(cuenta.meseroId) ?? "",
    propinaPorcentaje: negocio.propinaPorcentaje,
    anticipo,
    lineas: [...suma].map(([productoId, cantidad]) => ({ productoId, cantidad: cantidad.toString() })),
  };
}

/**
 * Dentro de la venta: marca como cobradas las líneas de la cuenta que se vendieron. Si la caja
 * cobró solo una parte (cuenta dividida por productos), lo demás queda abierto en la mesa; si una
 * línea se cobró a medias (1 de 2 asados), se parte en dos. Devuelve la mesa y quién atendió,
 * o null si la cuenta ya no está abierta.
 */
export async function cobrarLineasDeCuenta(
  tx: Tx,
  ctx: Contexto,
  negocioId: string,
  cuentaId: string,
  ventaId: string,
  vendidos: Map<string, Decimal>,
): Promise<{ mesa: number; meseroId: string; cerrada: boolean } | null> {
  const filas = await tx.$queryRaw<{ id: string; mesaId: string; meseroId: string }[]>`
    SELECT "id", "mesaId", "meseroId" FROM "CuentaMesa"
    WHERE "id" = ${cuentaId} AND "empresaId" = ${ctx.empresaId} AND "negocioId" = ${negocioId} AND "estado" = 'ABIERTA'
    FOR UPDATE`;
  const cuenta = filas[0];
  if (!cuenta) return null;
  const lineas = await tx.lineaCuenta.findMany({
    where: { cuentaId, empresaId: ctx.empresaId, estado: { not: "QUITADA" }, ventaId: null },
    orderBy: [{ creadoEn: "asc" }, { id: "asc" }],
  });
  const restante = new Map([...vendidos].map(([k, v]) => [k, new Decimal(v)]));
  for (const l of lineas) {
    const falta = restante.get(l.productoId);
    if (!falta || falta.lte(0)) continue;
    const cantidad = new Decimal(l.cantidad.toString());
    if (falta.gte(cantidad)) {
      await tx.lineaCuenta.update({ where: { id: l.id }, data: { ventaId } });
      restante.set(l.productoId, falta.minus(cantidad));
    } else {
      // Se cobró solo una parte: la parte cobrada pasa a una línea nueva con la venta.
      await tx.lineaCuenta.update({ where: { id: l.id }, data: { cantidad: cantidad.minus(falta).toString() } });
      const { id: _id, cantidad: _c, ventaId: _v, ...resto } = l;
      void _id;
      void _c;
      void _v;
      await tx.lineaCuenta.create({ data: { ...resto, cantidad: falta.toString(), ventaId } });
      restante.set(l.productoId, new Decimal(0));
    }
  }
  // El anticipo de la reserva se descuenta en el primer cobro de la mesa, una sola vez.
  await usarAnticipo(tx, ctx, cuentaId, ventaId);
  const quedan = await tx.lineaCuenta.count({ where: { cuentaId, estado: { not: "QUITADA" }, ventaId: null } });
  if (!quedan) {
    await tx.cuentaMesa.update({ where: { id: cuentaId }, data: { estado: "COBRADA", cerradaEn: new Date(), pidioCuenta: false } });
  }
  const mesa = await tx.mesa.findFirst({ where: { id: cuenta.mesaId }, select: { numero: true } });
  return { mesa: mesa?.numero ?? 0, meseroId: cuenta.meseroId, cerrada: !quedan };
}
