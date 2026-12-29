import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { detalleDeCierre } from "@/lib/datos/caja";
import { turnosDeCaja } from "@/lib/datos/turnos";
import { formatearDia, formatearFecha, formatearHora, formatearPesos } from "@/lib/formato";
import { exigirModulo } from "@/lib/modulos";
import { obtenerContexto } from "@/lib/sesion";
import { BarraRecibo } from "../../recibo/[id]/imprimir";

export const metadata: Metadata = { title: "Cierre de caja · Control Total" };

// Detalle del cierre para la impresora de recibos (80 mm) o para guardar en PDF.
export default function PaginaCierre(props: PageProps<"/cierre/[id]">) {
  return (
    <main className="min-h-dvh bg-muted/40 px-2 py-6 print:bg-white print:p-0">
      <style>{`@page { size: 80mm auto; margin: 0; } @media print { html, body { background: #fff !important; } }`}</style>
      <Suspense fallback={<div className="mx-auto h-96 max-w-[80mm] animate-pulse rounded bg-muted" />}>
        <Cierre {...props} />
      </Suspense>
    </main>
  );
}

async function Cierre({ params, searchParams }: PageProps<"/cierre/[id]">) {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "VENTAS");
  const { id } = await params;
  const sp = await searchParams;
  const c = await detalleDeCierre(ctx, id);
  if (!c) notFound();
  const r = c.resumen;
  const { turnos, diferenciaUltimo } = await turnosDeCaja(ctx, id);
  const cerrada = c.estado === "CERRADA";
  const esperado = cerrada && c.esperado !== null ? c.esperado : r.esperado;

  return (
    <>
      <BarraRecibo imprimir={sp.imprimir === "1"} volver="/ventas/caja" />
      <article className="mx-auto w-full max-w-[80mm] bg-white px-[4mm] py-[5mm] font-sans text-[12px] leading-snug text-black shadow-sm print:max-w-none print:shadow-none">
        <header className="space-y-0.5 text-center">
          <p className="text-[15px] font-bold">{c.negocio}</p>
          <p className="font-bold">Cierre de caja</p>
          <p>{formatearDia(c.fecha)}</p>
        </header>

        <Separador />
        <p>
          Abrió: {c.abiertaPor ?? "—"} · {formatearHora(c.abiertaEn)}
        </p>
        {cerrada && c.cerradaEn ? (
          <p>
            Cerró: {c.cerradaPor ?? "—"} · {formatearFecha(c.cerradaEn)} {formatearHora(c.cerradaEn)}
          </p>
        ) : (
          <p className="font-bold">Caja todavía abierta</p>
        )}

        <Separador />
        <Fila nombre="Base" valor={r.base} />
        <Fila nombre="Ventas en efectivo" valor={r.ventasEfectivo} />
        {!!r.abonosEfectivo && <Fila nombre="Abonos de créditos" valor={r.abonosEfectivo} />}
        {!!r.anulacionesEfectivo && <Fila nombre="Anulaciones" valor={-r.anulacionesEfectivo} />}
        {!!r.devolucionesEfectivo && <Fila nombre="Devoluciones" valor={-r.devolucionesEfectivo} />}
        {!!r.pagosProveedores && <Fila nombre="Pagos a proveedores" valor={-r.pagosProveedores} />}
        {!!r.propinasEfectivo && <Fila nombre="Propinas (de los trabajadores)" valor={r.propinasEfectivo} />}
        {r.ingresosEfectivo > r.propinasEfectivo && <Fila nombre="Otros ingresos" valor={r.ingresosEfectivo - r.propinasEfectivo} />}
        {!!r.egresosEfectivo && <Fila nombre="Egresos" valor={-r.egresosEfectivo} />}
        {!!r.pacEntra && <Fila nombre="PAC: entró (recargas)" valor={r.pacEntra} />}
        {!!r.pacSale && <Fila nombre="PAC: salió (retiros)" valor={-r.pacSale} />}
        {!!r.cajitaGuardado && <Fila nombre="Guardado en la cajita" valor={-r.cajitaGuardado} />}
        {!!r.cajitaSacado && <Fila nombre="Sacado de la cajita al cajón" valor={r.cajitaSacado} />}
        <div className="mt-1 flex justify-between font-bold tabular-nums">
          <span>Efectivo esperado</span>
          <span>{formatearPesos(esperado)}</span>
        </div>
        {cerrada && c.contado !== null && (
          <>
            <Fila nombre="Efectivo contado" valor={c.contado} />
            <div className="mt-1 flex justify-between text-[15px] font-bold tabular-nums">
              <span>{!c.diferencia ? "Cuadra" : c.diferencia < 0 ? "Faltó" : "Sobró"}</span>
              <span>{formatearPesos(Math.abs(c.diferencia ?? 0))}</span>
            </div>
          </>
        )}

        {r.porPersona.length > 1 && (
          <>
            <Separador />
            <p className="font-bold">Efectivo por persona</p>
            {r.porPersona.map((p) => (
              <Fila key={p.usuarioId} nombre={`${p.nombre} (${p.ventas})`} valor={p.efectivo + p.propinas} />
            ))}
          </>
        )}

        {turnos.length > 0 && (
          <>
            <Separador />
            <p className="font-bold">Cambios de turno</p>
            {turnos.map((t) => (
              <div key={t.id}>
                <p>
                  {t.cajera} · {formatearHora(t.creadoEn)}
                </p>
                <Fila nombre={`Esperado ${formatearPesos(t.esperado)} · contó`} valor={t.contado} />
                <Fila nombre={t.diferencia === 0 ? "Cuadró" : t.diferencia < 0 ? "Faltó" : "Sobró"} valor={Math.abs(t.diferencia)} />
              </div>
            ))}
            {diferenciaUltimo !== null && (
              <Fila
                nombre={`Último turno: ${diferenciaUltimo === 0 ? "cuadró" : diferenciaUltimo < 0 ? "faltó" : "sobró"}`}
                valor={Math.abs(diferenciaUltimo)}
              />
            )}
          </>
        )}

        <Separador />
        <Fila
          nombre={`Ventas (${r.ventas})`}
          valor={r.ventasEfectivo + r.ventasTransferencia + r.ventasCredito + r.ventasTarjeta + r.ventasSistecredito + r.ventasAddi}
        />
        <Fila nombre="En transferencia" valor={r.ventasTransferencia} />
        {r.transferenciasPorCuenta?.some((c) => c.cuenta !== "Sin cuenta") &&
          r.transferenciasPorCuenta.map((c) => <Fila key={c.cuenta} nombre={`· ${c.cuenta}`} valor={c.valor} />)}
        {!!r.ventasTarjeta && <Fila nombre="En datáfono" valor={r.ventasTarjeta} />}
        {!!r.ventasSistecredito && <Fila nombre="En Sistecrédito" valor={r.ventasSistecredito} />}
        {!!r.ventasAddi && <Fila nombre="En Addi" valor={r.ventasAddi} />}
        {!!r.ventasCredito && <Fila nombre="Fiado (a crédito)" valor={r.ventasCredito} />}
        {!!r.abonosTransferencia && <Fila nombre="Abonos por transferencia" valor={r.abonosTransferencia} />}
        <p className="text-[11px]">Las transferencias, el datáfono, Sistecrédito, Addi y lo fiado no están en la caja.</p>
        {r.pacOperaciones > 0 && (
          <>
            <Separador />
            <p className="font-bold">PAC (no es venta)</p>
            <Fila nombre={`Operaciones (${r.pacOperaciones}) · comisiones`} valor={r.pacComisiones} />
            <Fila nombre="Efectivo del PAC en la caja" valor={r.pacEntra - r.pacSale} />
          </>
        )}

        {cerrada && esperado !== r.esperado && (
          <>
            <Separador />
            <p className="text-[11px]">
              Después del cierre cambió algo de esta caja (por ejemplo, una anulación). Hoy el esperado sería{" "}
              {formatearPesos(r.esperado)}.
            </p>
          </>
        )}
        {c.nota && (
          <>
            <Separador />
            <p>Nota: {c.nota}</p>
          </>
        )}
        <Separador />
        <p className="pt-1 text-center text-[10px]">Control Total · Desarrollado por EMY TELECOM</p>
      </article>
    </>
  );
}

function Separador() {
  return <div className="my-2 border-t border-dashed border-black" />;
}

function Fila({ nombre, valor }: { nombre: string; valor: number }) {
  return (
    <div className="flex justify-between gap-2 tabular-nums">
      <span>{nombre}</span>
      <span>{formatearPesos(valor)}</span>
    </div>
  );
}
