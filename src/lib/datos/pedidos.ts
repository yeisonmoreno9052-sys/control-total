// Pedidos del catálogo en línea. La clienta los manda desde su bolsa (sin sesión, como los avisos
// de talla); la tienda los ve en Ventas → Pedidos y los cobra en caja como una venta normal.
// Mientras un pedido está nuevo y no vence, sus tallas quedan apartadas: la caja no se las vende a otra.
import { createHash } from "node:crypto";
import { z } from "zod";
import { precioConPromo } from "@/lib/catalogo/catalogo";
import {
  apartadosPorProducto,
  estadoVisible,
  HORAS_APARTADO,
  leerLineas,
  MAX_PEDIDOS_POR_HORA,
  nombrePedido,
  type EstadoVisible,
  type LineaGuardada,
} from "@/lib/catalogo/pedidos";
import { errorDatosClienta, limpiarDatosClienta } from "@/lib/catalogo/pago";
import { conDescuento, descuentoRegalo, esquemaRegalo, leerRegalo, MAX_REGALO, MIN_REGALO, type RegaloGuardado } from "@/lib/catalogo/regalo";
import { diaEnBogota } from "@/lib/formato";
import { datosDe } from "./alcance";
import type { TiendaPublica } from "./catalogo-publico";
import { prisma } from "./cliente";
import type { Contexto } from "./contexto";
import { urlFoto } from "./fotos-producto";

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

const horasDesdeAhora = (h: number) => new Date(Date.now() + h * 3_600_000);

/** Huella de quien manda el pedido, sin guardar su IP. */
export function huellaDe(ip: string | null, agente: string | null) {
  if (!ip) return null;
  return createHash("sha256").update(`${ip}|${agente ?? ""}`).digest("hex").slice(0, 32);
}

// ─── Lo que hace la clienta (catálogo público) ──────────────────────────────

const esquemaPedido = z.object({
  lineas: z
    .array(z.object({ productoId: z.string().min(1).max(40), cantidad: z.number().int().min(1).max(20) }))
    .min(1)
    .max(30),
  cliente: z.string().trim().max(60).optional().nullable(),
  entrega: z.enum(["RECOGER", "ENVIO"]).optional().nullable(),
  ciudad: z.string().trim().max(60).optional().nullable(),
  direccion: z.string().trim().max(120).optional().nullable(),
  formaPago: z.string().trim().max(40).optional().nullable(),
  /** Caja de regalo: todas las líneas van en la caja (3 a 5 productos) y llevan el descuento. */
  regalo: esquemaRegalo.optional().nullable(),
});

export type PedidoCreado = { ok: true; numero: number; total: number; descuento: number } | { ok: false; error: string };

/** Guarda el pedido con su número. Los precios se calculan aquí, no se confía en los del celular. */
export async function crearPedido(tienda: TiendaPublica, entrada: unknown, huella: string | null = null): Promise<PedidoCreado> {
  const r = esquemaPedido.safeParse(entrada);
  if (!r.success) return { ok: false, error: "Revisa tu pedido." };
  const { lineas } = r.data;
  const crudos = {
    nombre: r.data.cliente ?? null,
    entrega: r.data.entrega ?? null,
    ciudad: r.data.ciudad ?? null,
    direccion: r.data.direccion ?? null,
    formaPago: r.data.formaPago ?? null,
  };
  // Un catálogo abierto antes de esta versión manda el pedido sin entrega ni pago: se acepta igual.
  // El nombre lo exige la pantalla; aquí es opcional.
  const errorDatos = crudos.entrega || crudos.formaPago ? errorDatosClienta(tienda.pago, crudos, false) : null;
  if (errorDatos) return { ok: false, error: errorDatos };
  const datos = limpiarDatosClienta(tienda.pago, crudos);

  if (huella) {
    const recientes = await prisma.pedido.count({
      where: { negocioId: tienda.negocioId, huella, creadoEn: { gte: horasDesdeAhora(-1) } },
    });
    if (recientes >= MAX_PEDIDOS_POR_HORA) return { ok: false, error: "Ya enviaste varios pedidos. Escríbenos por WhatsApp." };
  }

  // Juntar la misma talla si vino dos veces.
  const cantidades = new Map<string, number>();
  for (const l of lineas) cantidades.set(l.productoId, Math.min(20, (cantidades.get(l.productoId) ?? 0) + l.cantidad));

  const pideRegalo = r.data.regalo ?? null;
  if (pideRegalo && !tienda.cajaRegalo) return { ok: false, error: "La caja de regalo no está disponible." };

  const productos = await prisma.producto.findMany({
    where: { id: { in: [...cantidades.keys()] }, negocioId: tienda.negocioId, activo: true, esVarios: false, precioVenta: { gt: 0 } },
    select: {
      id: true,
      nombre: true,
      prenda: true,
      talla: true,
      color: true,
      precioVenta: true,
      promocion: { select: { tipo: true, valor: true, desde: true, hasta: true, activa: true } },
    },
  });
  if (!productos.length) return { ok: false, error: "Esas prendas ya no están en el catálogo." };

  // La caja cuenta solo lo que sigue en el catálogo: si algo se cayó y quedan menos de 3, se avisa.
  let regalo: RegaloGuardado | null = null;
  if (pideRegalo) {
    const unidades = productos.reduce((s, p) => s + cantidades.get(p.id)!, 0);
    if (unidades < MIN_REGALO || unidades > MAX_REGALO)
      return { ok: false, error: `La caja de regalo lleva de ${MIN_REGALO} a ${MAX_REGALO} productos.` };
    regalo = { ...pideRegalo, descuento: descuentoRegalo(unidades) };
  }

  const hoy = diaEnBogota();
  const aDia = (d: Date) => d.toISOString().slice(0, 10);
  const guardadas: LineaGuardada[] = productos.map((p) => {
    const promo = p.promocion?.activa
      ? { nombre: "", tipo: p.promocion.tipo, valor: p.promocion.valor, desde: aDia(p.promocion.desde), hasta: aDia(p.promocion.hasta) }
      : null;
    const precio = precioConPromo(p.precioVenta, promo, hoy) ?? p.precioVenta;
    return {
      productoId: p.id,
      nombre: (p.prenda ?? p.nombre).slice(0, 120),
      talla: p.talla,
      color: p.color,
      cantidad: cantidades.get(p.id)!,
      precio: regalo ? conDescuento(precio, regalo.descuento) : precio,
    };
  });
  const total = guardadas.reduce((s, l) => s + l.precio * l.cantidad, 0);

  const numero = await prisma.$transaction(async (tx) => {
    // El UPDATE bloquea la fila del negocio: dos pedidos al mismo tiempo reciben números seguidos.
    const [fila] = await tx.$queryRaw<{ n: number }[]>`
      UPDATE "Negocio" SET "consecutivoPedido" = "consecutivoPedido" + 1 WHERE "id" = ${tienda.negocioId}
      RETURNING "consecutivoPedido" AS n`;
    const n = Number(fila.n);
    await tx.pedido.create({
      data: {
        empresaId: tienda.empresaId,
        negocioId: tienda.negocioId,
        numero: n,
        cliente: datos.nombre,
        entrega: datos.entrega,
        ciudad: datos.ciudad,
        direccion: datos.direccion,
        formaPago: datos.formaPago,
        lineas: guardadas,
        ...(regalo ? { regalo } : {}),
        total,
        apartadoHasta: horasDesdeAhora(HORAS_APARTADO),
        huella,
      },
    });
    return n;
  });
  return { ok: true, numero, total, descuento: regalo?.descuento ?? 0 };
}

// ─── Lo que hace la tienda ─────────────────────────────────────────────────

export const PESTANAS = ["nuevos", "pagados", "entregados"] as const;
export type PestanaPedidos = (typeof PESTANAS)[number];

const ESTADO_DE: Record<PestanaPedidos, "NUEVO" | "PAGADO" | "ENTREGADO"> = {
  nuevos: "NUEVO",
  pagados: "PAGADO",
  entregados: "ENTREGADO",
};

export type PedidoVista = {
  id: string;
  numero: number;
  cliente: string | null;
  entrega: string | null;
  ciudad: string | null;
  direccion: string | null;
  formaPago: string | null;
  estado: EstadoVisible;
  total: number;
  creadoEn: Date;
  apartadoHasta: Date;
  ventaId: string | null;
  lineas: (LineaGuardada & { foto: string | null })[];
  /** Caja de regalo (para, de, dedicatoria, fecha, sin precio), o null si es un pedido normal. */
  regalo: RegaloGuardado | null;
};

/** Pedidos de una pestaña, del más reciente al más viejo. Los nuevos vencidos hace más de 7 días ya no salen. */
export async function listarPedidos(ctx: Contexto, negocioId: string, pestana: PestanaPedidos) {
  const db = datosDe(ctx);
  const estado = ESTADO_DE[pestana];
  const [filas, nuevos, pagados] = await Promise.all([
    db.pedido.findMany({
      where: { negocioId, estado, ...(estado === "NUEVO" ? { apartadoHasta: { gt: horasDesdeAhora(-24 * 7) } } : {}) },
      orderBy: estado === "NUEVO" ? { creadoEn: "desc" } : { actualizadoEn: "desc" },
      take: 100,
      select: {
        id: true,
        numero: true,
        cliente: true,
        entrega: true,
        ciudad: true,
        direccion: true,
        formaPago: true,
        estado: true,
        total: true,
        creadoEn: true,
        apartadoHasta: true,
        ventaId: true,
        lineas: true,
        regalo: true,
      },
    }),
    db.pedido.count({ where: { negocioId, estado: "NUEVO", apartadoHasta: { gt: horasDesdeAhora(-24 * 7) } } }),
    db.pedido.count({ where: { negocioId, estado: "PAGADO" } }),
  ]);
  const ids = [...new Set(filas.flatMap((f) => leerLineas(f.lineas).map((l) => l.productoId)))];
  const fotos = ids.length
    ? new Map(
        (await db.producto.findMany({ where: { id: { in: ids } }, select: { id: true, fotoEn: true } })).map((p) => [p.id, urlFoto(p.id, p.fotoEn)]),
      )
    : new Map<string, string | null>();
  const ahora = new Date();
  const pedidos: PedidoVista[] = filas.map((f) => ({
    ...f,
    estado: estadoVisible(f, ahora),
    lineas: leerLineas(f.lineas).map((l) => ({ ...l, foto: fotos.get(l.productoId) ?? null })),
    regalo: leerRegalo(f.regalo),
  }));
  return { pedidos, cuenta: { nuevos, pagados } };
}

/** Cuántos pedidos esperan respuesta (para el botón de Ventas). */
export async function contarPedidosNuevos(ctx: Contexto, negocioId: string) {
  return datosDe(ctx).pedido.count({ where: { negocioId, estado: "NUEVO", apartadoHasta: { gt: new Date() } } });
}

/** El pedido para cargarlo en caja, o null si ya no se puede cobrar. */
export async function pedidoParaCaja(ctx: Contexto, negocioId: string, id: string) {
  const p = await datosDe(ctx).pedido.findFirst({
    where: { id, negocioId, estado: "NUEVO" },
    select: { id: true, numero: true, cliente: true, lineas: true, regalo: true },
  });
  if (!p) return null;
  return {
    id: p.id,
    numero: p.numero,
    cliente: p.cliente,
    lineas: leerLineas(p.lineas).map((l) => ({ productoId: l.productoId, cantidad: l.cantidad })),
    // La caja de regalo se cobra con su descuento (en %) sobre toda la venta.
    descuento: leerRegalo(p.regalo)?.descuento ?? 0,
  };
}

export type AccionPedido = "cancelar" | "entregar" | "ampliar";

/** Cancelar (libera las tallas), marcar entregado o dar 24 horas más de apartado. */
export async function cambiarPedido(ctx: Contexto, id: string, accion: AccionPedido): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = datosDe(ctx);
  const p = await db.pedido.findFirst({ where: { id }, select: { id: true, estado: true } });
  if (!p) return { ok: false, error: "No encontramos ese pedido." };
  const desde = accion === "entregar" ? "PAGADO" : "NUEVO";
  if (p.estado !== desde) {
    return { ok: false, error: accion === "entregar" ? "Ese pedido todavía no se ha cobrado." : "Ese pedido ya se cobró o se canceló." };
  }
  const data =
    accion === "cancelar"
      ? { estado: "CANCELADO" as const }
      : accion === "entregar"
        ? { estado: "ENTREGADO" as const }
        : { apartadoHasta: horasDesdeAhora(HORAS_APARTADO) };
  // Solo si sigue en el estado que vimos (otra persona pudo cobrarlo al mismo tiempo).
  const { count } = await db.pedido.updateMany({ where: { id, estado: desde }, data });
  return count ? { ok: true } : { ok: false, error: "Ese pedido cambió mientras tanto. Vuelve a mirarlo." };
}

// ─── Apartados (caja) ──────────────────────────────────────────────────────

const SELECT_APARTADO = { id: true, numero: true, cliente: true, estado: true, apartadoHasta: true, lineas: true } as const;

/** Unidades apartadas de esos productos por pedidos vigentes. */
export async function apartadosDe(ctx: Contexto, productoIds: string[]) {
  if (!productoIds.length) return new Map<string, number>();
  const pedidos = await datosDe(ctx).pedido.findMany({
    where: { estado: "NUEVO", apartadoHasta: { gt: new Date() } },
    select: SELECT_APARTADO,
  });
  const todos = apartadosPorProducto(pedidos, new Date());
  const ids = new Set(productoIds);
  return new Map([...todos].filter(([id]) => ids.has(id)));
}

/**
 * Dentro de la transacción de la venta: lo apartado por otros pedidos y quién lo tiene,
 * para decir "está apartada para el Pedido #12 (Laura)".
 */
export async function apartadosEnVenta(tx: Tx, ctx: Contexto, negocioId: string, excluir: string | null) {
  const ahora = new Date();
  const pedidos = await tx.pedido.findMany({
    where: { empresaId: ctx.empresaId, negocioId, estado: "NUEVO", apartadoHasta: { gt: ahora } },
    select: SELECT_APARTADO,
  });
  const cantidades = apartadosPorProducto(pedidos, ahora, excluir);
  const quien = new Map<string, string>();
  for (const p of pedidos) {
    if (p.id === excluir) continue;
    for (const l of leerLineas(p.lineas)) if (!quien.has(l.productoId)) quien.set(l.productoId, nombrePedido(p));
  }
  return { cantidades, quien };
}

/**
 * Marca el pedido como cobrado con esa venta. Falla si ya no está nuevo (otro cajero lo cobró
 * o lo cancelaron), y así la venta entera se devuelve.
 */
export async function marcarPedidoCobrado(tx: Tx, ctx: Contexto, negocioId: string, pedidoId: string, ventaId: string) {
  const { count } = await tx.pedido.updateMany({
    where: { id: pedidoId, empresaId: ctx.empresaId, negocioId, estado: "NUEVO" },
    data: { estado: "PAGADO", ventaId },
  });
  return count === 1;
}

/** Lo que va en la tarjeta impresa de una caja de regalo, o null si el pedido no es un regalo. */
export async function tarjetaRegalo(ctx: Contexto, negocioId: string, id: string) {
  const db = datosDe(ctx);
  const p = await db.pedido.findFirst({
    where: { id: String(id).slice(0, 40), negocioId },
    select: { numero: true, lineas: true, regalo: true },
  });
  const regalo = p ? leerRegalo(p.regalo) : null;
  if (!p || !regalo) return null;
  // La foto del primer producto que la tenga (para el diseño con foto).
  const ids = leerLineas(p.lineas).map((l) => l.productoId);
  const conFoto = ids.length
    ? await db.producto.findMany({ where: { id: { in: ids }, fotoEn: { not: null } }, select: { id: true, fotoEn: true } })
    : [];
  const primero = ids.map((i) => conFoto.find((c) => c.id === i)).find(Boolean);
  const negocio = await db.negocio.findFirst({ where: { id: negocioId }, select: { nombre: true } });
  return {
    numero: p.numero,
    regalo,
    foto: primero ? urlFoto(primero.id, primero.fotoEn) : null,
    negocio: negocio?.nombre ?? "",
  };
}
