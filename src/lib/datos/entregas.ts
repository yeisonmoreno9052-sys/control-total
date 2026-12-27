// Entrega de quincena entre socios (restaurantes).
//
// En La Eterna Primavera los dos socios se turnan 15 días cada uno. Al cambiar, el que sale
// cuenta lo que queda en el sitio (cervezas, licor, gaseosas…), hace la cuenta y se la entrega
// al que entra. Aquí eso queda así:
//   1. El que sale escribe lo que contó. Lo que deja en blanco no se toca.
//   2. Al entregar, el stock de cada producto contado queda igual a lo contado (un ajuste por
//      conteo, con su movimiento) y se congela una hoja con ventas, gastos, plata en caja,
//      inventario y pendientes de la quincena.
//   3. El que entra la revisa y la recibe con su usuario (no puede ser el mismo que entregó).
// La entrega no se edita ni se borra.
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { diaEnBogota, formatearDia } from "@/lib/formato";
import {
  Decimal,
  MENSAJES_CANTIDAD,
  leerCantidad,
  validarCantidad,
} from "@/lib/inventario/cantidades";
import { UNIDADES } from "@/lib/inventario/unidades";
import { exigirGestion } from "@/lib/permisos";
import { esDia, inicioQuincena, sumarDias } from "@/lib/reportes/periodos";
import { NOMBRE_MEDIO } from "@/lib/ventas/recibo";
import { AccesoDenegado, datosDe } from "./alcance";
import { resumenDeCaja } from "./caja";
import { saldoCajita } from "./cajita";
import { prisma } from "./cliente";
import type { Contexto } from "./contexto";
import {
  exigirNegocioPermitido,
  registrarAuditoria,
  registrarMovimiento,
  type Resultado,
} from "./inventario";
import { mesasAbiertasCaja, usaMesas } from "./mesas";
import { CATEGORIAS_CAJA } from "./movimientos-caja";
import {
  facturasPorVencer,
  gastosDelPeriodo,
  inventarioValorizado,
  resumenVentas,
  ventasPorMedio,
} from "./reportes";

/** Máximo de productos que se cuentan en una entrega (un restaurante tiene unos cientos). */
const MAX_PRODUCTOS = 3000;

// ─── Hoja de entrega ────────────────────────────────────────────────────────

/** Lo que dice la hoja. Se guarda congelado en la entrega (JSON). */
export type HojaEntrega = {
  desde: string;
  hasta: string;
  ventas: {
    cantidad: number;
    total: number;
    porMedio: { medio: string; total: number }[];
  };
  gastos: {
    total: number;
    porCategoria: { categoria: string; valor: number }[];
  };
  /** Ventas netas − costo de lo vendido − gastos: la ganancia de la quincena. */
  utilidad: number;
  /**
   * La cuenta de "¿Cuánto quedó?": lo vendido (sin IVA si el local lo cobra), lo que costó a los
   * proveedores lo que se vendió y la nómina por empleado. Falta en entregas viejas.
   */
  cuenta?: { ventasNetas: number; costoVendido: number; nomina: { empleado: string; valor: number }[] };
  /** Plata del cajón: la caja de hoy (si está abierta) o lo contado en el último cierre. */
  caja: { efectivo: number; detalle: string } | null;
  cajita: number;
  facturas: { cantidad: number; saldo: number; vencidas: number };
  mesas: { abiertas: number; porCobrar: number };
  inventario: { productos: number; valorCosto: number; valorVenta: number };
  conteo: {
    contados: number;
    conDiferencia: number;
    faltante: number;
    sobrante: number;
  };
};

/** El período que se entrega por defecto: desde el día después de la última entrega, o desde el inicio de la quincena. */
export async function periodoSugerido(
  ctx: Contexto,
  negocioId: string,
  hoy = diaEnBogota(),
) {
  exigirGestion(ctx);
  exigirNegocioPermitido(ctx, negocioId);
  const ultima = await datosDe(ctx).entregaQuincena.findFirst({
    where: { negocioId },
    orderBy: { numero: "desc" },
    select: { hasta: true },
  });
  const desde = ultima
    ? sumarDias(ultima.hasta.toISOString().slice(0, 10), 1)
    : inicioQuincena(hoy);
  return { desde: desde > hoy ? hoy : desde, hasta: hoy };
}

/** Arma la hoja con las cifras de hoy (sin el conteo). La usan la vista previa y la entrega. */
export async function armarHoja(
  ctx: Contexto,
  negocioId: string,
  desde: string,
  hasta: string,
): Promise<HojaEntrega> {
  exigirGestion(ctx);
  exigirNegocioPermitido(ctx, negocioId);
  const ids = [negocioId];
  const datos = datosDe(ctx);
  const [
    ventas,
    medios,
    gastos,
    facturas,
    mesas,
    inventario,
    cajaHoy,
    ultimoCierre,
    cajita,
  ] = await Promise.all([
    resumenVentas(ctx, ids, desde, hasta),
    ventasPorMedio(ctx, ids, desde, hasta),
    gastosDelPeriodo(ctx, ids, desde, hasta),
    facturasPorVencer(ctx, ids, 3650),
    usaMesas(ctx, negocioId).then((si) => (si ? mesasAbiertasCaja(ctx, negocioId) : [])),
    inventarioValorizado(ctx, ids),
    datos.caja.findFirst({
      where: { negocioId, estado: "ABIERTA" },
      orderBy: { fecha: "desc" },
      select: { id: true, fecha: true },
    }),
    datos.caja.findFirst({
      where: { negocioId, estado: "CERRADA" },
      orderBy: { fecha: "desc" },
      select: { fecha: true, contado: true },
    }),
    saldoCajita(prisma, ctx, negocioId),
  ]);

  let caja: HojaEntrega["caja"] = null;
  if (cajaHoy) {
    const r = await resumenDeCaja(prisma, ctx, cajaHoy.id);
    if (r)
      caja = {
        efectivo: r.esperado,
        detalle: `Caja abierta del ${formatearDia(cajaHoy.fecha)} (lo que debe haber en el cajón)`,
      };
  } else if (ultimoCierre?.contado != null) {
    caja = {
      efectivo: ultimoCierre.contado,
      detalle: `Contado en el cierre del ${formatearDia(ultimoCierre.fecha)}`,
    };
  }

  return {
    desde,
    hasta,
    ventas: {
      cantidad: ventas.ventas,
      total: ventas.totalVendido,
      porMedio: medios.map((m) => ({
        medio: NOMBRE_MEDIO[m.medio as keyof typeof NOMBRE_MEDIO] ?? m.medio,
        total: m.total - m.devoluciones,
      })),
    },
    gastos: {
      total: gastos.gastos,
      porCategoria: gastos.categorias
        .filter((c) => CATEGORIAS_CAJA[c.categoria]?.gasto)
        .map((c) => ({
          categoria: CATEGORIAS_CAJA[c.categoria].nombre,
          valor: c.valor,
        })),
    },
    utilidad: ventas.utilidadBruta - gastos.gastos,
    cuenta: { ventasNetas: ventas.ventasNetas, costoVendido: ventas.costo, nomina: gastos.nomina },
    caja,
    cajita,
    facturas: {
      cantidad: facturas.facturas,
      saldo: facturas.saldo,
      vencidas: facturas.vencidas,
    },
    mesas: {
      abiertas: mesas.length,
      porCobrar: mesas.reduce((a, m) => a + m.total, 0),
    },
    inventario: {
      productos: inventario.productos,
      valorCosto: inventario.costo,
      valorVenta: inventario.venta,
    },
    conteo: { contados: 0, conDiferencia: 0, faltante: 0, sobrante: 0 },
  };
}

// ─── Lista para contar ──────────────────────────────────────────────────────

export type ProductoParaContar = {
  id: string;
  codigo: string;
  nombre: string;
  categoria: string;
  unidad: string;
  fraccionado: boolean;
  stock: string;
  costo: number;
};

/** Productos que se cuentan: activos y que llevan stock (los platos que no se cuentan no salen). */
export async function productosParaContar(
  ctx: Contexto,
  negocioId: string,
): Promise<ProductoParaContar[]> {
  exigirGestion(ctx);
  exigirNegocioPermitido(ctx, negocioId);
  const datos = datosDe(ctx);
  const productos = await datos.producto.findMany({
    where: { negocioId, activo: true, controlaStock: true, esKit: false },
    select: {
      id: true,
      codigo: true,
      nombre: true,
      categoriaId: true,
      unidad: true,
      fraccionado: true,
      stock: true,
      costo: true,
    },
    orderBy: { nombre: "asc" },
    take: MAX_PRODUCTOS,
  });
  const categorias = await datos.categoria.findMany({
    where: { negocioId },
    select: { id: true, nombre: true },
  });
  const nombre = new Map(categorias.map((c) => [c.id, c.nombre]));
  return productos.map((p) => ({
    id: p.id,
    codigo: p.codigo,
    nombre: p.nombre,
    categoria: p.categoriaId
      ? (nombre.get(p.categoriaId) ?? "Sin categoría")
      : "Sin categoría",
    unidad: UNIDADES[p.unidad]?.corto ?? p.unidad,
    fraccionado: p.fraccionado,
    stock: p.stock.toString(),
    costo: p.costo,
  }));
}

// ─── Entregar ───────────────────────────────────────────────────────────────

const esquemaEntrega = z.object({
  desde: z.string().refine(esDia, "Revisa la fecha de inicio."),
  nota: z.string().trim().max(500).optional().nullable(),
  conteo: z
    .array(
      z.object({
        productoId: z.string().min(1).max(40),
        contado: z.string().trim().min(1).max(20),
      }),
    )
    .max(MAX_PRODUCTOS),
});

/**
 * El socio que sale entrega: ajusta el stock a lo contado y guarda la hoja.
 * Lo que no se contó (no viene en `conteo`) queda como está.
 */
export async function entregarQuincena(
  ctx: Contexto,
  negocioId: string,
  entrada: {
    desde: string;
    nota?: string | null;
    conteo: { productoId: string; contado: string }[];
  },
  hoy = diaEnBogota(),
): Promise<Resultado> {
  exigirGestion(ctx);
  exigirNegocioPermitido(ctx, negocioId);
  const r = esquemaEntrega.safeParse(entrada);
  if (!r.success)
    return {
      ok: false,
      error: r.error.issues[0].message.startsWith("Revisa")
        ? r.error.issues[0].message
        : "Revisa el conteo.",
    };
  const { desde, conteo } = r.data;
  if (desde > hoy)
    return {
      ok: false,
      error: "La fecha de inicio no puede ser después de hoy.",
    };
  if (desde < sumarDias(hoy, -62))
    return {
      ok: false,
      error:
        "La fecha de inicio es muy vieja: una entrega cubre máximo dos meses.",
    };
  if (new Set(conteo.map((c) => c.productoId)).size !== conteo.length)
    return { ok: false, error: "Hay un producto repetido en el conteo." };

  const datos = datosDe(ctx);
  const productos = await datos.producto.findMany({
    where: {
      id: { in: conteo.map((c) => c.productoId) },
      negocioId,
      activo: true,
      controlaStock: true,
    },
    select: {
      id: true,
      codigo: true,
      nombre: true,
      unidad: true,
      fraccionado: true,
      costo: true,
    },
  });
  const porId = new Map(productos.map((p) => [p.id, p]));
  const contados: { producto: (typeof productos)[number]; contado: Decimal }[] =
    [];
  for (const c of conteo) {
    const p = porId.get(c.productoId);
    if (!p)
      return {
        ok: false,
        error:
          "Uno de los productos ya no está en el inventario. Vuelve a abrir el conteo.",
      };
    const cantidad = leerCantidad(c.contado);
    const error = validarCantidad(cantidad, { fraccionado: p.fraccionado });
    if (error || !cantidad)
      return {
        ok: false,
        error: `${p.nombre}: ${MENSAJES_CANTIDAD[error ?? "invalida"]}`,
      };
    contados.push({ producto: p, contado: cantidad });
  }

  // Cifras de la quincena antes de ajustar (ventas, gastos, caja, pendientes).
  const hoja = await armarHoja(ctx, negocioId, desde, hoy);
  const usuario = await datos.usuario.findFirst({
    where: { id: ctx.usuarioId },
    select: { nombre: true },
  });

  const id = await prisma.$transaction(
    async (tx) => {
      // Un consecutivo por negocio, sin repetir aunque dos personas entreguen a la vez.
      await tx.$queryRaw`SELECT "id" FROM "Negocio" WHERE "id" = ${negocioId} FOR UPDATE`;
      const ultima = await tx.entregaQuincena.findFirst({
        where: { negocioId, empresaId: ctx.empresaId },
        orderBy: { numero: "desc" },
        select: { numero: true },
      });

      const detalles: Prisma.DetalleEntregaCreateManyInput[] = [];
      let faltante = 0;
      let sobrante = 0;
      let conDiferencia = 0;
      for (const { producto, contado } of contados) {
        // registrarMovimiento bloquea el producto: el esperado es el stock de este momento.
        const [fila] = await tx.$queryRaw<{ stock: Prisma.Decimal }[]>`
            SELECT "stock" FROM "Producto" WHERE "id" = ${producto.id} FOR UPDATE`;
        const esperado = new Decimal(fila.stock.toString());
        const diferencia = contado.minus(esperado);
        if (!diferencia.isZero()) {
          conDiferencia++;
          const valor = Math.round(diferencia.times(producto.costo).toNumber());
          if (valor < 0) faltante += -valor;
          else sobrante += valor;
          await registrarMovimiento(tx, ctx, {
            productoId: producto.id,
            tipo: "AJUSTE",
            cantidad: diferencia,
            motivo: "CONTEO",
            nota: `Entrega de quincena #${(ultima?.numero ?? 0) + 1}`,
            permitirNegativo: true,
          });
        }
        detalles.push({
          empresaId: ctx.empresaId,
          negocioId,
          entregaId: "",
          productoId: producto.id,
          codigo: producto.codigo,
          nombre: producto.nombre,
          unidad: UNIDADES[producto.unidad]?.corto ?? producto.unidad,
          esperado: esperado.toString(),
          contado: contado.toString(),
          costo: producto.costo,
        });
      }

      // El inventario que se entrega es el de después del conteo.
      const [inv] = await tx.$queryRaw<
        { productos: unknown; costo: unknown; venta: unknown }[]
      >`
          SELECT COUNT(*) AS productos, COALESCE(SUM(ROUND("stock" * "costo")), 0) AS costo,
                 COALESCE(SUM(ROUND("stock" * "precioVenta")), 0) AS venta
          FROM "Producto" WHERE "empresaId" = ${ctx.empresaId} AND "negocioId" = ${negocioId}
            AND "activo" AND "controlaStock" AND "stock" > 0`;
      const resumen: HojaEntrega = {
        ...hoja,
        inventario: {
          productos: Number(inv.productos),
          valorCosto: Number(inv.costo),
          valorVenta: Number(inv.venta),
        },
        conteo: {
          contados: contados.length,
          conDiferencia,
          faltante,
          sobrante,
        },
      };

      const entrega = await tx.entregaQuincena.create({
        data: {
          empresaId: ctx.empresaId,
          negocioId,
          numero: (ultima?.numero ?? 0) + 1,
          desde: new Date(`${desde}T00:00:00.000Z`),
          hasta: new Date(`${hoy}T00:00:00.000Z`),
          entregaId: ctx.usuarioId,
          entregaNombre: usuario?.nombre ?? "—",
          nota: r.data.nota || null,
          resumen,
        },
        select: { id: true, numero: true },
      });
      if (detalles.length) {
        await tx.detalleEntrega.createMany({
          data: detalles.map((d) => ({ ...d, entregaId: entrega.id })),
        });
      }
      await registrarAuditoria(tx, ctx, {
        negocioId,
        accion: "ENTREGA_QUINCENA",
        entidad: "EntregaQuincena",
        entidadId: entrega.id,
        detalle: {
          numero: entrega.numero,
          contados: contados.length,
          conDiferencia,
          faltante,
          sobrante,
        },
      });
      return entrega.id;
    },
    { timeout: 60_000 },
  );
  return { ok: true, id };
}

// ─── Recibir ────────────────────────────────────────────────────────────────

/** El socio que entra revisa la hoja y la recibe. No puede ser quien la entregó. */
export async function recibirQuincena(
  ctx: Contexto,
  entregaId: string,
  nota?: string | null,
): Promise<Resultado> {
  exigirGestion(ctx);
  const datos = datosDe(ctx);
  const entrega = await datos.entregaQuincena.findFirst({
    where: { id: entregaId },
    select: {
      id: true,
      negocioId: true,
      numero: true,
      estado: true,
      entregaId: true,
    },
  });
  if (!entrega) return { ok: false, error: "No encontramos esa entrega." };
  if (entrega.estado === "RECIBIDA")
    return { ok: false, error: "Esta entrega ya fue recibida." };
  if (entrega.entregaId === ctx.usuarioId) {
    return {
      ok: false,
      error: "La entrega la debe recibir el otro socio, con su propio usuario.",
    };
  }
  const usuario = await datos.usuario.findFirst({
    where: { id: ctx.usuarioId },
    select: { nombre: true },
  });
  const texto = nota?.trim().slice(0, 500) || null;
  await prisma.$transaction(async (tx) => {
    const cambio = await tx.entregaQuincena.updateMany({
      where: { id: entrega.id, empresaId: ctx.empresaId, estado: "ENTREGADA" },
      data: {
        estado: "RECIBIDA",
        recibeId: ctx.usuarioId,
        recibeNombre: usuario?.nombre ?? "—",
        recibidaEn: new Date(),
        notaRecibe: texto,
      },
    });
    if (cambio.count !== 1) throw new AccesoDenegado("la entrega cambió");
    await registrarAuditoria(tx, ctx, {
      negocioId: entrega.negocioId,
      accion: "RECIBE_QUINCENA",
      entidad: "EntregaQuincena",
      entidadId: entrega.id,
      detalle: { numero: entrega.numero, nota: texto },
    });
  });
  return { ok: true, id: entrega.id };
}

// ─── Consultas ──────────────────────────────────────────────────────────────

export async function listarEntregas(ctx: Contexto, negocioId: string) {
  exigirGestion(ctx);
  exigirNegocioPermitido(ctx, negocioId);
  const entregas = await datosDe(ctx).entregaQuincena.findMany({
    where: { negocioId },
    orderBy: { numero: "desc" },
    take: 60,
    select: {
      id: true,
      numero: true,
      desde: true,
      hasta: true,
      estado: true,
      entregaNombre: true,
      recibeNombre: true,
      entregadaEn: true,
      resumen: true,
    },
  });
  return entregas.map((e) => ({
    ...e,
    resumen: e.resumen as unknown as HojaEntrega,
  }));
}

/** La última entrega del local (para el inicio). */
export async function ultimaEntrega(ctx: Contexto, negocioId: string) {
  exigirNegocioPermitido(ctx, negocioId);
  return datosDe(ctx).entregaQuincena.findFirst({
    where: { negocioId },
    orderBy: { numero: "desc" },
    select: {
      id: true,
      numero: true,
      estado: true,
      entregaNombre: true,
      recibeNombre: true,
      entregadaEn: true,
    },
  });
}

export async function verEntrega(ctx: Contexto, entregaId: string) {
  exigirGestion(ctx);
  const datos = datosDe(ctx);
  const entrega = await datos.entregaQuincena.findFirst({
    where: { id: entregaId },
  });
  if (!entrega) return null;
  const [detalles, negocio] = await Promise.all([
    datos.detalleEntrega.findMany({
      where: { entregaId },
      orderBy: { nombre: "asc" },
    }),
    datos.negocio.findFirst({
      where: { id: entrega.negocioId },
      select: { nombre: true },
    }),
  ]);
  const lineas = detalles.map((d) => {
    const diferencia = new Decimal(d.contado.toString()).minus(
      d.esperado.toString(),
    );
    return {
      productoId: d.productoId,
      codigo: d.codigo,
      nombre: d.nombre,
      unidad: d.unidad,
      esperado: d.esperado.toString(),
      contado: d.contado.toString(),
      diferencia: diferencia.toString(),
      valor: Math.round(diferencia.times(d.costo).toNumber()),
    };
  });
  // Primero lo que falta (de mayor a menor plata), después lo que sobra, después lo que cuadró.
  lineas.sort(
    (a, b) =>
      (a.valor === 0 ? 1 : 0) - (b.valor === 0 ? 1 : 0) || a.valor - b.valor,
  );
  return {
    ...entrega,
    negocio: negocio?.nombre ?? "",
    resumen: entrega.resumen as unknown as HojaEntrega,
    lineas,
    puedeRecibir:
      entrega.estado === "ENTREGADA" && entrega.entregaId !== ctx.usuarioId,
  };
}
