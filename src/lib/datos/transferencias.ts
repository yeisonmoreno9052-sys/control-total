// Transferencias que entraron al negocio, por cuenta: las de las ventas (o la parte por
// transferencia de un pago mixto) y los ingresos de caja por transferencia, como la propina.
// Las ventas anuladas y los ingresos anulados no cuentan.
import { exigirGestion } from "@/lib/permisos";
import { rangoUtc } from "@/lib/reportes/periodos";
import { datosDe } from "./alcance";
import type { Contexto } from "./contexto";
import { exigirNegocioPermitido } from "./inventario";
import { CATEGORIAS_CAJA } from "./movimientos-caja";

/** Las transferencias sin cuenta (de antes, o porque no la tocaron) se agrupan con este nombre. */
export const SIN_CUENTA = "Sin cuenta";

export type FilaTransferencia = {
  id: string;
  fecha: Date;
  /** "Venta Nº 120" o "Propina · Venta Nº 120 · Mesa 4". */
  concepto: string;
  ventaId: string | null;
  mesa: number | null;
  cajero: string;
  referencia: string | null;
  cuenta: string;
  valor: number;
};

export async function listarTransferencias(
  ctx: Contexto,
  negocioId: string,
  desde: string,
  hasta: string,
): Promise<FilaTransferencia[]> {
  exigirGestion(ctx);
  exigirNegocioPermitido(ctx, negocioId);
  const { inicio, fin } = rangoUtc(desde, hasta);
  const datos = datosDe(ctx);
  // Esta capa no deja leer relaciones: se piden las ventas, sus pagos y los nombres por separado.
  const [ventas, ingresos] = await Promise.all([
    datos.venta.findMany({
      where: { negocioId, estado: { not: "ANULADA" }, creadoEn: { gte: inicio, lt: fin } },
      select: { id: true, consecutivo: true, creadoEn: true, mesaNumero: true, usuarioId: true },
    }),
    datos.movimientoCaja.findMany({
      where: { negocioId, tipo: "INGRESO", medio: "TRANSFERENCIA", anulado: false, creadoEn: { gte: inicio, lt: fin } },
      select: { id: true, valor: true, cuenta: true, categoria: true, nota: true, creadoEn: true, usuarioId: true },
    }),
  ]);
  const pagos = ventas.length
    ? await datos.pagoVenta.findMany({
        where: { negocioId, medio: "TRANSFERENCIA", ventaId: { in: ventas.map((v) => v.id) } },
        select: { id: true, ventaId: true, valor: true, referencia: true, cuenta: true },
      })
    : [];
  const ids = [...new Set([...ventas.map((v) => v.usuarioId), ...ingresos.map((m) => m.usuarioId)])];
  const usuarios = ids.length ? await datos.usuario.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true } }) : [];
  const nombre = new Map(usuarios.map((u) => [u.id, u.nombre]));
  const ventaDe = new Map(ventas.map((v) => [v.id, v]));
  const filas: FilaTransferencia[] = [
    ...pagos.map((p) => {
      const v = ventaDe.get(p.ventaId)!;
      return {
        id: p.id,
        fecha: v.creadoEn,
        concepto: `Venta Nº ${v.consecutivo}`,
        ventaId: v.id,
        mesa: v.mesaNumero,
        cajero: nombre.get(v.usuarioId) ?? "",
        referencia: p.referencia,
        cuenta: p.cuenta ?? SIN_CUENTA,
        valor: p.valor,
      };
    }),
    ...ingresos.map((m) => ({
      id: m.id,
      fecha: m.creadoEn,
      concepto: m.categoria === "PROPINA" && m.nota ? m.nota : `${CATEGORIAS_CAJA[m.categoria].nombre}${m.nota ? ` · ${m.nota}` : ""}`,
      ventaId: null,
      mesa: null,
      cajero: nombre.get(m.usuarioId) ?? "",
      referencia: null,
      cuenta: m.cuenta ?? SIN_CUENTA,
      valor: m.valor,
    })),
  ];
  return filas.sort((a, b) => b.fecha.getTime() - a.fecha.getTime());
}

/** Total por cuenta, en el orden de las cuentas del negocio; "Sin cuenta" al final. */
export function totalesPorCuenta(filas: Pick<FilaTransferencia, "cuenta" | "valor">[], cuentas: string[]) {
  const suma = new Map<string, { total: number; cantidad: number }>();
  for (const f of filas) {
    const s = suma.get(f.cuenta) ?? { total: 0, cantidad: 0 };
    s.total += f.valor;
    s.cantidad += 1;
    suma.set(f.cuenta, s);
  }
  const orden = [...cuentas, ...[...suma.keys()].filter((c) => !cuentas.includes(c) && c !== SIN_CUENTA).sort(), SIN_CUENTA];
  return orden
    .filter((c, i) => orden.indexOf(c) === i)
    .map((cuenta) => ({ cuenta, ...(suma.get(cuenta) ?? { total: 0, cantidad: 0 }) }))
    .filter((t) => t.cantidad > 0 || (t.cuenta !== SIN_CUENTA && cuentas.includes(t.cuenta)));
}
