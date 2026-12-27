import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { verEntrega } from "@/lib/datos/entregas";
import { formatearDia, formatearFecha, formatearHora, formatearPesos } from "@/lib/formato";
import { exigirModulo } from "@/lib/modulos";
import { exigirGestion } from "@/lib/permisos";
import { obtenerContexto } from "@/lib/sesion";
import { BarraRecibo } from "../../recibo/[id]/imprimir";

export const metadata: Metadata = { title: "Entrega de quincena · Control Total" };

const numero = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 3 });

// Hoja de entrega de quincena para la impresora de recibos (80 mm) o para guardar en PDF.
export default function PaginaEntrega(props: PageProps<"/entrega/[id]">) {
  return (
    <main className="min-h-dvh bg-muted/40 px-2 py-6 print:bg-white print:p-0">
      <style>{`@page { size: 80mm auto; margin: 0; } @media print { html, body { background: #fff !important; } }`}</style>
      <Suspense fallback={<div className="mx-auto h-96 max-w-[80mm] animate-pulse rounded bg-muted" />}>
        <Hoja {...props} />
      </Suspense>
    </main>
  );
}

async function Hoja({ params, searchParams }: PageProps<"/entrega/[id]">) {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "INVENTARIO");
  exigirGestion(ctx);
  const { id } = await params;
  const sp = await searchParams;
  const e = await verEntrega(ctx, id);
  if (!e) notFound();
  const r = e.resumen;
  const diferencias = e.lineas.filter((l) => l.diferencia !== "0");

  return (
    <>
      <BarraRecibo imprimir={sp.imprimir === "1"} volver={`/inventario/entrega/${e.id}`} />
      <article className="mx-auto w-full max-w-[80mm] bg-white px-[4mm] py-[5mm] font-sans text-[12px] leading-snug text-black shadow-sm print:max-w-none print:shadow-none">
        <header className="space-y-0.5 text-center">
          <p className="text-[15px] font-bold">{e.negocio}</p>
          <p className="font-bold">Entrega de quincena #{e.numero}</p>
          <p>
            {formatearDia(e.desde)} al {formatearDia(e.hasta)}
          </p>
        </header>

        <Separador />
        <p>
          Entregó: {e.entregaNombre} · {formatearFecha(e.entregadaEn)} {formatearHora(e.entregadaEn)}
        </p>
        {e.recibeNombre && e.recibidaEn ? (
          <p>
            Recibió: {e.recibeNombre} · {formatearFecha(e.recibidaEn)} {formatearHora(e.recibidaEn)}
          </p>
        ) : (
          <p className="font-bold">Falta que la reciban</p>
        )}

        <Separador />
        <Fila nombre={`Vendido (${r.ventas.cantidad} ventas)`} valor={r.ventas.total} fuerte />
        {r.ventas.porMedio.map((m) => (
          <Fila key={m.medio} nombre={`  ${m.medio}`} valor={m.total} />
        ))}
        <Separador />
        <p className="font-bold">¿Cuánto quedó?</p>
        {r.cuenta && <Fila nombre="Vendido" valor={r.cuenta.ventasNetas} />}
        {!!r.cuenta?.costoVendido && <Fila nombre="− Costo a proveedores" valor={-r.cuenta.costoVendido} />}
        {r.gastos.porCategoria.map((g) => (
          <div key={g.categoria}>
            <Fila nombre={`− ${g.categoria}`} valor={-g.valor} />
            {g.categoria === "Nómina" &&
              r.cuenta?.nomina.map((n) => <Fila key={n.empleado} nombre={`    ${n.empleado}`} valor={n.valor} />)}
          </div>
        ))}
        <Fila nombre="= Ganancia" valor={r.utilidad} fuerte />
        {r.facturas.saldo > 0 && <p className="text-[11px]">Se les deben {formatearPesos(r.facturas.saldo)} a proveedores: no es ganancia.</p>}

        <Separador />
        <Fila nombre="Plata en caja" valor={r.caja?.efectivo ?? 0} fuerte />
        {r.caja && <p className="text-[11px]">{r.caja.detalle}</p>}
        {r.cajita > 0 && <Fila nombre="Cajita aparte" valor={r.cajita} />}
        <Fila nombre="Inventario (a costo)" valor={r.inventario.valorCosto} />
        <Fila nombre={`Facturas por pagar (${r.facturas.cantidad})`} valor={r.facturas.saldo} />
        <Fila nombre={`Mesas sin cobrar (${r.mesas.abiertas})`} valor={r.mesas.porCobrar} />

        <Separador />
        <p className="font-bold">Conteo: {r.conteo.contados} productos</p>
        {diferencias.length === 0 ? (
          <p>Todo lo contado cuadró.</p>
        ) : (
          diferencias.map((l) => (
            <div key={l.productoId} className="flex justify-between gap-2 tabular-nums">
              <span>
                {l.nombre}: {Number(l.diferencia) < 0 ? "faltan" : "sobran"} {numero.format(Math.abs(Number(l.diferencia)))}
              </span>
              <span className="whitespace-nowrap">{formatearPesos(Math.abs(l.valor))}</span>
            </div>
          ))
        )}
        {r.conteo.faltante > 0 && <Fila nombre="Total faltante" valor={r.conteo.faltante} fuerte />}
        {r.conteo.sobrante > 0 && <Fila nombre="Total sobrante" valor={r.conteo.sobrante} />}

        {(e.nota || e.notaRecibe) && <Separador />}
        {e.nota && <p>Nota de {e.entregaNombre}: {e.nota}</p>}
        {e.notaRecibe && <p>Nota de {e.recibeNombre}: {e.notaRecibe}</p>}

        <Separador />
        <div className="grid grid-cols-2 gap-4 pt-8 text-center text-[11px]">
          <p className="border-t border-black pt-1">Entrega</p>
          <p className="border-t border-black pt-1">Recibe</p>
        </div>
        <p className="pt-3 text-center text-[10px]">Control Total · Desarrollado por EMY TELECOM</p>
      </article>
    </>
  );
}

function Separador() {
  return <div className="my-2 border-t border-dashed border-black" />;
}

function Fila({ nombre, valor, fuerte }: { nombre: string; valor: number; fuerte?: boolean }) {
  return (
    <div className={`flex justify-between gap-2 tabular-nums ${fuerte ? "font-bold" : ""}`}>
      <span className="whitespace-pre-wrap">{nombre}</span>
      <span className="whitespace-nowrap">{formatearPesos(valor)}</span>
    </div>
  );
}
