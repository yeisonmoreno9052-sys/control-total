// La cajita aparte: el ahorro en efectivo que el dueño separa del cajón.
//
// Ejemplo de Camila: al cerrar quedan $ 700.000 en el cajón. Separa los billetes de
// $ 50.000 en la cajita y al otro día abre solo con el resto. La app lleva la cuenta
// para que el número coincida con la plata que hay en la cajita.
//
// Saldo de la cajita =
//     lo guardado (GUARDAR)
//   − lo sacado (SACAR)
//   − egresos en efectivo pagados "desde la cajita" (MovimientoCaja.desdeCajita)
//   − pagos a proveedores en efectivo "desde la cajita" (AbonoFactura.desdeCajita)
//   − retiros del PAC entregados "desde la cajita" (el valor que se le entrega al cliente)
// Lo anulado no cuenta. Nada se borra: se anula con motivo.
//
// Si al guardar la caja de hoy está abierta y la plata sale del cajón, el cierre la
// resta en un renglón aparte; si se saca para meterla al cajón, el cierre la suma.
import type { TipoMovimientoCajita } from "@/generated/prisma/enums";
import { fechaDeHoy } from "@/lib/formato";
import { formatearPesos } from "@/lib/formato";
import { puedeGestionar } from "@/lib/permisos";
import { AccesoDenegado, datosDe } from "./alcance";
import { cajaAbiertaDeHoy } from "./caja";
import { prisma } from "./cliente";
import type { Contexto } from "./contexto";
import { exigirNegocioPermitido, registrarAuditoria, type Resultado, type Tx } from "./inventario";

const MAXIMO = 2_000_000_000;

export class ErrorCajita extends Error {}

function exigirGestion(ctx: Contexto) {
  if (!puedeGestionar(ctx)) throw new AccesoDenegado("la cajita es solo para administradores y socios");
}

/** Saldo de la cajita del negocio. Dentro de una transacción, después de bloquearCajita. */
export async function saldoCajita(db: Tx, ctx: Contexto, negocioId: string) {
  const w = { empresaId: ctx.empresaId, negocioId, anulado: false };
  const [movs, egresos, abonos, pac] = await Promise.all([
    db.movimientoCajita.groupBy({ by: ["tipo"], where: w, _sum: { valor: true } }),
    db.movimientoCaja.aggregate({ where: { ...w, desdeCajita: true, tipo: "EGRESO" }, _sum: { valor: true } }),
    db.abonoFactura.aggregate({ where: { ...w, desdeCajita: true }, _sum: { valor: true } }),
    db.operacionPac.aggregate({ where: { ...w, desdeCajita: true, tipo: "RETIRO" }, _sum: { valor: true } }),
  ]);
  const de = (t: TipoMovimientoCajita) => movs.find((m) => m.tipo === t)?._sum.valor ?? 0;
  return (
    de("GUARDAR") -
    de("SACAR") -
    (egresos._sum.valor ?? 0) -
    (abonos._sum.valor ?? 0) -
    (pac._sum.valor ?? 0)
  );
}

/** Bloquea la cajita del negocio (la fila del negocio) para que dos pagos no la dejen en negativo. */
async function bloquearCajita(tx: Tx, negocioId: string) {
  await tx.$queryRaw`SELECT 1 FROM "Negocio" WHERE "id" = ${negocioId} FOR UPDATE`;
}

/**
 * Para pagar algo en efectivo con la plata de la cajita (egreso, factura, retiro del PAC).
 * Solo administradores y socios. Falla si en la cajita no alcanza.
 */
export async function exigirPagoDesdeCajita(tx: Tx, ctx: Contexto, negocioId: string, valor: number) {
  if (!puedeGestionar(ctx)) throw new ErrorCajita("Solo el administrador puede pagar con la plata de la cajita.");
  await bloquearCajita(tx, negocioId);
  const saldo = await saldoCajita(tx, ctx, negocioId);
  if (valor > saldo) {
    throw new ErrorCajita(
      saldo > 0
        ? `En la cajita solo hay ${formatearPesos(saldo)}. No alcanza para pagar ${formatearPesos(valor)}.`
        : "La cajita está vacía. Primero guarda plata en ella (menú Caja → Cajita).",
    );
  }
}

export type EntradaCajita = {
  tipo: TipoMovimientoCajita;
  valor: number;
  nota?: string | null;
  /** GUARDAR: la plata sale del cajón de hoy. SACAR: la plata se mete al cajón de hoy. */
  conCajon: boolean;
};

export async function registrarMovimientoCajita(
  ctx: Contexto,
  negocioId: string,
  entrada: EntradaCajita,
): Promise<Resultado<{ id: string }>> {
  // El cajero también guarda plata en la cajita (Camila, 04/12/2026: así ella sabe qué quedó
  // en el cajón y qué en la cajita cuando el cajero está solo). Sacar es solo de administración.
  exigirNegocioPermitido(ctx, negocioId);
  if (entrada.tipo !== "GUARDAR" && entrada.tipo !== "SACAR") return { ok: false, error: "Elige si guardas o sacas." };
  if (entrada.tipo === "SACAR" && !puedeGestionar(ctx)) {
    return { ok: false, error: "Solo el administrador puede sacar plata de la cajita." };
  }
  if (!Number.isInteger(entrada.valor) || entrada.valor <= 0) {
    return { ok: false, error: "Escribe el valor.", campos: { valor: "Debe ser mayor que cero." } };
  }
  if (entrada.valor > MAXIMO) return { ok: false, error: "Revisa el valor.", campos: { valor: "Es demasiado grande." } };
  const nota = entrada.nota?.trim().slice(0, 200) || null;
  if (entrada.tipo === "SACAR" && !entrada.conCajon && !nota) {
    return { ok: false, error: "Escribe para qué sacaste la plata.", campos: { nota: "Por ejemplo: pago de factura." } };
  }
  try {
    return await prisma.$transaction(async (tx) => {
      await bloquearCajita(tx, negocioId);
      let cajaId: string | null = null;
      if (entrada.conCajon) {
        const caja = await cajaAbiertaDeHoy(tx, ctx, negocioId);
        if (!caja) throw new ErrorCajita("La caja de hoy no está abierta. Ábrela en Ventas o desmarca la opción del cajón.");
        cajaId = caja.id;
      }
      if (entrada.tipo === "SACAR") {
        const saldo = await saldoCajita(tx, ctx, negocioId);
        if (entrada.valor > saldo) {
          throw new ErrorCajita(`En la cajita solo hay ${formatearPesos(Math.max(saldo, 0))}.`);
        }
      }
      const m = await tx.movimientoCajita.create({
        data: {
          empresaId: ctx.empresaId,
          negocioId,
          tipo: entrada.tipo,
          valor: entrada.valor,
          nota,
          cajaId,
          usuarioId: ctx.usuarioId,
        },
        select: { id: true },
      });
      return { ok: true as const, id: m.id };
    });
  } catch (error) {
    if (error instanceof ErrorCajita) return { ok: false, error: error.message };
    throw error;
  }
}

export async function anularMovimientoCajita(ctx: Contexto, id: string, motivo: string): Promise<Resultado> {
  exigirGestion(ctx);
  const razon = motivo.trim().slice(0, 300);
  if (razon.length < 3) return { ok: false, error: "Escribe el motivo.", campos: { motivo: "Cuéntanos por qué se anula." } };
  const m = await datosDe(ctx).movimientoCajita.findFirst({
    where: { id },
    select: { id: true, negocioId: true, tipo: true, valor: true, anulado: true, cajaId: true },
  });
  if (!m) return { ok: false, error: "No encontramos ese movimiento." };
  if (m.anulado) return { ok: false, error: "Ya está anulado." };
  try {
    return await prisma.$transaction(async (tx) => {
      await bloquearCajita(tx, m.negocioId);
      if (m.cajaId) {
        const caja = await tx.caja.findUnique({ where: { id: m.cajaId }, select: { estado: true } });
        if (caja?.estado === "CERRADA") {
          throw new ErrorCajita("Ese movimiento pasó por una caja que ya se cerró. Vuelve a abrir esa caja para anularlo.");
        }
      }
      // Anular lo guardado le quita plata a la cajita: no puede quedar en negativo.
      if (m.tipo === "GUARDAR" && m.valor > (await saldoCajita(tx, ctx, m.negocioId))) {
        throw new ErrorCajita("Esa plata ya se usó: si la anulas, la cajita quedaría en negativo.");
      }
      const r = await tx.movimientoCajita.updateMany({
        where: { id: m.id, anulado: false },
        data: { anulado: true, anuladoEn: new Date(), anuladoPorId: ctx.usuarioId, motivoAnulacion: razon },
      });
      if (!r.count) throw new ErrorCajita("Ya está anulado.");
      await registrarAuditoria(tx, ctx, {
        negocioId: m.negocioId,
        accion: "ANULACION_CAJITA",
        entidad: "MovimientoCajita",
        entidadId: m.id,
        detalle: { tipo: m.tipo, valor: m.valor, motivo: razon },
      });
      return { ok: true as const, id: m.id };
    });
  } catch (error) {
    if (error instanceof ErrorCajita) return { ok: false, error: error.message };
    throw error;
  }
}

export type RenglonCajita = {
  id: string;
  /** Lo que se puede anular desde la cajita; lo demás se anula donde se registró. */
  propio: boolean;
  fecha: Date;
  /** Positivo si entra a la cajita, negativo si sale. */
  valor: number;
  titulo: string;
  detalle: string | null;
  usuario: string;
  anulado: boolean;
  motivoAnulacion: string | null;
  enlace: string | null;
};

/** Saldo y movimientos de la cajita, lo más nuevo primero. */
export async function verCajita(ctx: Contexto, negocioId: string, limite = 200) {
  // El cajero la ve (saldo y movimientos) para guardar plata; solo en sus negocios.
  exigirNegocioPermitido(ctx, negocioId);
  const datos = datosDe(ctx);
  const w = { negocioId };
  const orden = { creadoEn: "desc" } as const;
  const [movs, egresos, abonos, pac, saldo] = await Promise.all([
    datos.movimientoCajita.findMany({
      where: w,
      orderBy: orden,
      take: limite,
      select: { id: true, tipo: true, valor: true, nota: true, cajaId: true, creadoEn: true, usuarioId: true, anulado: true, motivoAnulacion: true },
    }),
    datos.movimientoCaja.findMany({
      where: { ...w, desdeCajita: true },
      orderBy: orden,
      take: limite,
      select: { id: true, valor: true, categoria: true, pagadoA: true, nota: true, creadoEn: true, usuarioId: true, anulado: true, motivoAnulacion: true },
    }),
    datos.abonoFactura.findMany({
      where: { ...w, desdeCajita: true },
      orderBy: orden,
      take: limite,
      select: { id: true, valor: true, facturaId: true, creadoEn: true, usuarioId: true, anulado: true },
    }),
    datos.operacionPac.findMany({
      where: { ...w, desdeCajita: true },
      orderBy: orden,
      take: limite,
      select: { id: true, valor: true, comision: true, nota: true, creadoEn: true, usuarioId: true, anulado: true, motivoAnulacion: true },
    }),
    saldoCajita(prisma, ctx, negocioId),
  ]);
  const facturas = await datos.facturaCompra.findMany({
    where: { id: { in: [...new Set(abonos.map((a) => a.facturaId))] } },
    select: { id: true, numero: true, proveedorId: true },
  });
  const proveedores = await datos.proveedor.findMany({
    where: { id: { in: [...new Set(facturas.map((f) => f.proveedorId))] } },
    select: { id: true, nombre: true },
  });
  const usuarios = await datos.usuario.findMany({
    where: { id: { in: [...new Set([...movs, ...egresos, ...abonos, ...pac].map((x) => x.usuarioId))] } },
    select: { id: true, nombre: true },
  });
  const nombre = new Map(usuarios.map((u) => [u.id, u.nombre]));
  const factura = new Map(facturas.map((f) => [f.id, f]));
  const proveedor = new Map(proveedores.map((p) => [p.id, p.nombre]));
  const { CATEGORIAS_CAJA } = await import("./movimientos-caja");

  const renglones: RenglonCajita[] = [
    ...movs.map((m) => ({
      id: m.id,
      propio: true,
      fecha: m.creadoEn,
      valor: m.tipo === "GUARDAR" ? m.valor : -m.valor,
      titulo:
        m.tipo === "GUARDAR"
          ? m.cajaId
            ? "Guardado (salió del cajón)"
            : "Guardado"
          : m.cajaId
            ? "Sacado y metido al cajón"
            : "Sacado",
      detalle: m.nota,
      usuario: nombre.get(m.usuarioId) ?? "",
      anulado: m.anulado,
      motivoAnulacion: m.motivoAnulacion,
      enlace: null,
    })),
    ...egresos.map((m) => ({
      id: m.id,
      propio: false,
      fecha: m.creadoEn,
      valor: -m.valor,
      titulo: `Pago: ${CATEGORIAS_CAJA[m.categoria]?.nombre ?? "Egreso"}`,
      detalle: [m.pagadoA, m.nota].filter(Boolean).join(" · ") || null,
      usuario: nombre.get(m.usuarioId) ?? "",
      anulado: m.anulado,
      motivoAnulacion: m.motivoAnulacion,
      enlace: "/caja",
    })),
    ...abonos.map((a) => {
      const f = factura.get(a.facturaId);
      return {
        id: a.id,
        propio: false,
        fecha: a.creadoEn,
        valor: -a.valor,
        titulo: `Pago de factura ${f?.numero ?? ""}`.trim(),
        detalle: f ? (proveedor.get(f.proveedorId) ?? null) : null,
        usuario: nombre.get(a.usuarioId) ?? "",
        anulado: a.anulado,
        motivoAnulacion: null,
        enlace: f ? `/proveedores/facturas/${f.id}` : null,
      };
    }),
    ...pac.map((o) => ({
      id: o.id,
      propio: false,
      fecha: o.creadoEn,
      valor: -o.valor,
      titulo: "Retiro del PAC",
      detalle: o.nota,
      usuario: nombre.get(o.usuarioId) ?? "",
      anulado: o.anulado,
      motivoAnulacion: o.motivoAnulacion,
      enlace: "/ventas/pac",
    })),
  ]
    .sort((a, b) => b.fecha.getTime() - a.fecha.getTime())
    .slice(0, limite);

  const caja = await prisma.caja.findFirst({
    where: { empresaId: ctx.empresaId, negocioId, fecha: fechaDeHoy(), estado: "ABIERTA" },
    select: { id: true },
  });
  return { saldo, renglones, cajaAbierta: !!caja };
}

/** Para el cierre: lo que entró o salió del cajón por la cajita. */
export async function cajitaDeCaja(db: Tx, ctx: Contexto, cajaId: string) {
  const filas = await db.movimientoCajita.groupBy({
    by: ["tipo"],
    where: { empresaId: ctx.empresaId, cajaId, anulado: false },
    _sum: { valor: true },
  });
  const de = (t: TipoMovimientoCajita) => filas.find((f) => f.tipo === t)?._sum.valor ?? 0;
  return { guardado: de("GUARDAR"), sacado: de("SACAR") };
}
