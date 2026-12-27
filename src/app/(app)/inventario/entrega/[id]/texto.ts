import type { verEntrega } from "@/lib/datos/entregas";
import { formatearDia, formatearPesos } from "@/lib/formato";

type Entrega = NonNullable<Awaited<ReturnType<typeof verEntrega>>>;

const numero = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 3 });

/** La hoja en texto para mandarla por WhatsApp (sin asteriscos raros ni símbolos que WhatsApp cambie). */
export function textoWhatsApp(e: Entrega) {
  const r = e.resumen;
  const faltan = e.lineas.filter((l) => Number(l.diferencia) < 0);
  const sobran = e.lineas.filter((l) => Number(l.diferencia) > 0);
  const lineas = [
    `ENTREGA DE QUINCENA #${e.numero} · ${e.negocio}`,
    `Del ${formatearDia(e.desde)} al ${formatearDia(e.hasta)}`,
    `Entregó: ${e.entregaNombre}${e.recibeNombre ? ` · Recibió: ${e.recibeNombre}` : ""}`,
    "",
    `Vendido: ${formatearPesos(r.ventas.total)} (${r.ventas.cantidad} ventas)`,
    ...r.ventas.porMedio.map((m) => `  ${m.medio}: ${formatearPesos(m.total)}`),
    `Gastos: ${formatearPesos(r.gastos.total)}`,
    ...r.gastos.porCategoria.map((g) => `  ${g.categoria}: ${formatearPesos(g.valor)}`),
    `Plata en caja: ${r.caja ? formatearPesos(r.caja.efectivo) : "sin cierre"}`,
    ...(r.cajita > 0 ? [`Cajita aparte: ${formatearPesos(r.cajita)}`] : []),
    `Inventario que se entrega (a costo): ${formatearPesos(r.inventario.valorCosto)}`,
    "",
    `Facturas por pagar: ${formatearPesos(r.facturas.saldo)} (${r.facturas.cantidad})`,
    `Mesas sin cobrar: ${formatearPesos(r.mesas.porCobrar)} (${r.mesas.abiertas})`,
    "",
    `Conteo: ${r.conteo.contados} productos contados`,
    faltan.length ? `Faltaron (${formatearPesos(r.conteo.faltante)}):` : "No faltó nada.",
    ...faltan.map((l) => `  ${l.nombre}: faltan ${numero.format(-Number(l.diferencia))} ${l.unidad}`),
    ...(sobran.length ? [`Sobraron (${formatearPesos(r.conteo.sobrante)}):`] : []),
    ...sobran.map((l) => `  ${l.nombre}: sobran ${numero.format(Number(l.diferencia))} ${l.unidad}`),
    ...(e.nota ? ["", `Nota: ${e.nota}`] : []),
  ];
  return lineas.join("\n");
}
