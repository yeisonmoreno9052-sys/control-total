import type { ResumenCaja } from "@/lib/datos/caja";
import type { Metadata } from "next";
import Link from "next/link";
import { PiggyBank, Printer, Wallet } from "lucide-react";
import { EncabezadoPagina } from "@/components/layout/encabezado-pagina";
import { EstadoVacio } from "@/components/layout/estado-vacio";
import { SelectorPeriodo } from "@/components/reportes/selector-periodo";
import { Button } from "@/components/ui/button";
import { estadoDeCaja, listarCierres, verResumenDeCaja } from "@/lib/datos/caja";
import { fechaDeHoy, formatearDia, formatearHora, formatearPesos } from "@/lib/formato";
import { exigirModulo } from "@/lib/modulos";
import { puedeGestionar } from "@/lib/permisos";
import { describirPeriodo, periodoDeParametros } from "@/lib/reportes/periodos";
import { obtenerContexto } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { BotonReabrir } from "../abrir-caja";
import { turnosDeCaja, type TurnoVista } from "@/lib/datos/turnos";
import { CerrarCaja } from "./cerrar";

export const metadata: Metadata = { title: "Cierre de caja · Control Total" };

export default async function PaginaCaja({ searchParams }: PageProps<"/ventas/caja">) {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "VENTAS");
  if (!ctx.negocioActivoId)
    return <EstadoVacio icono={Wallet} titulo="Sin negocio" descripcion="No tienes un negocio asignado." />;
  const negocioId = ctx.negocioActivoId;
  const gestiona = puedeGestionar(ctx);
  const { hoy, pendiente } = await estadoDeCaja(ctx, negocioId);
  const sp = await searchParams;
  const periodo = periodoDeParametros(sp, "mes");
  // Primero la que quedó abierta de otro día; si no, la de hoy.
  const porCerrar = pendiente ?? (hoy?.estado === "ABIERTA" ? hoy : null);
  // El cambio de turno es solo en la caja de hoy (la de otro día se cierra).
  const modoTurno = sp.turno === "1" && !pendiente && !!porCerrar;
  const [resumen, cierres, deTurnos] = await Promise.all([
    porCerrar && gestiona ? verResumenDeCaja(ctx, porCerrar.id) : null,
    gestiona ? listarCierres(ctx, negocioId, periodo) : [],
    porCerrar ? turnosDeCaja(ctx, porCerrar.id) : { turnos: [], diferenciaUltimo: null },
  ]);
  const yaDiferencias = deTurnos.turnos.reduce((a, t) => a + t.diferencia, 0);
  const hoyFecha = fechaDeHoy().getTime();

  return (
    <div className="space-y-8">
      <EncabezadoPagina
        titulo={modoTurno ? "Cambio de turno" : "Cierre de caja"}
        volver={{ href: "/ventas", texto: "Volver a la caja" }}
        acciones={
          gestiona && (
            <Button asChild variant="outline">
              <Link href="/ventas/cajita">
                <PiggyBank /> Cajita
              </Link>
            </Button>
          )
        }
        subtitulo={
          porCerrar ? `Caja del ${formatearDia(porCerrar.fecha)}, abierta a las ${formatearHora(porCerrar.abiertaEn)}` : undefined
        }
      />

      {porCerrar && !pendiente && (
        <div className="grid max-w-md grid-cols-2 gap-1 rounded-xl border bg-card p-1 shadow-suave" role="tablist">
          <Link
            href="/ventas/caja?turno=1"
            role="tab"
            aria-selected={modoTurno}
            className={cn(
              "rounded-lg px-3 py-2.5 text-center font-medium",
              modoTurno ? "bg-primary text-primary-foreground" : "hover:bg-muted",
            )}
          >
            Cambio de turno
          </Link>
          <Link
            href="/ventas/caja"
            role="tab"
            aria-selected={!modoTurno}
            className={cn(
              "rounded-lg px-3 py-2.5 text-center font-medium",
              !modoTurno ? "bg-primary text-primary-foreground" : "hover:bg-muted",
            )}
          >
            Cerrar caja del día
          </Link>
        </div>
      )}

      {porCerrar ? (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-3">
            <p className="text-muted-foreground">
              {modoTurno
                ? "Cuenta la plata del cajón cuando entregas la caja a otra cajera. La caja sigue abierta."
                : "Al final del día: cuenta la plata del cajón y cierra la caja."}
            </p>
            <CerrarCaja
              key={modoTurno ? "turno" : "cierre"}
              cajaId={porCerrar.id}
              esperado={resumen?.esperado ?? null}
              turno={modoTurno}
              diferenciasAnteriores={yaDiferencias}
            />
          </div>
          {resumen && (
            <dl className="space-y-2 self-start rounded-2xl border p-6 text-sm bg-card shadow-suave">
              <Fila nombre="Base" valor={resumen.base} />
              <Fila nombre="Ventas en efectivo" valor={resumen.ventasEfectivo} />
              {!!resumen.abonosEfectivo && <Fila nombre="Abonos de créditos en efectivo" valor={resumen.abonosEfectivo} />}
              {!!resumen.anulacionesEfectivo && <Fila nombre="Anulaciones en efectivo" valor={-resumen.anulacionesEfectivo} />}
              {!!resumen.devolucionesEfectivo && <Fila nombre="Devoluciones en efectivo" valor={-resumen.devolucionesEfectivo} />}
              {!!resumen.pagosProveedores && <Fila nombre="Pagos a proveedores en efectivo" valor={-resumen.pagosProveedores} />}
              {!!resumen.propinasEfectivo && <Fila nombre="Propinas en efectivo" valor={resumen.propinasEfectivo} />}
              {resumen.ingresosEfectivo > resumen.propinasEfectivo && (
                <Fila nombre="Otros ingresos en efectivo" valor={resumen.ingresosEfectivo - resumen.propinasEfectivo} />
              )}
              {!!resumen.egresosEfectivo && (
                <Fila nombre="Egresos en efectivo (nómina, arriendo…)" valor={-resumen.egresosEfectivo} />
              )}
              {resumen.pacOperaciones > 0 && (
                <div className="space-y-1.5 rounded-xl border-2 border-amber-400 bg-amber-50 p-3 dark:bg-amber-950/40">
                  <p className="font-semibold text-amber-900 dark:text-amber-200">PAC (recargas y retiros)</p>
                  {!!resumen.pacEntra && <Fila nombre="Entró en efectivo" valor={resumen.pacEntra} />}
                  {!!resumen.pacSale && <Fila nombre="Salió por retiros" valor={-resumen.pacSale} />}
                  <p className="text-emerald-700 dark:text-emerald-400">
                    Comisiones del día: <b className="tabular-nums">{formatearPesos(resumen.pacComisiones)}</b>
                  </p>
                </div>
              )}
              {!!resumen.cajitaGuardado && <Fila nombre="Guardado en la cajita" valor={-resumen.cajitaGuardado} />}
              {!!resumen.cajitaSacado && <Fila nombre="Sacado de la cajita al cajón" valor={resumen.cajitaSacado} />}
              <div className="flex justify-between border-t pt-2 text-base font-semibold">
                <dt>Efectivo esperado</dt>
                <dd className="tabular-nums">{formatearPesos(resumen.esperado)}</dd>
              </div>
              <p className="pt-2 text-muted-foreground">
                {resumen.ventas} {resumen.ventas === 1 ? "venta" : "ventas"} · Transferencias{" "}
                {formatearPesos(resumen.ventasTransferencia + resumen.abonosTransferencia)} (no están en la caja)
                {!!resumen.ventasTarjeta && <> · Datáfono {formatearPesos(resumen.ventasTarjeta)}</>}
                {!!resumen.ventasSistecredito && <> · Sistecrédito {formatearPesos(resumen.ventasSistecredito)}</>}
                {!!resumen.ventasAddi && <> · Addi {formatearPesos(resumen.ventasAddi)}</>}
                {!!resumen.ventasCredito && <> · Fiado {formatearPesos(resumen.ventasCredito)}</>}
              </p>
              {resumen.transferenciasPorCuenta.some((c) => c.cuenta !== "Sin cuenta") && (
                <div className="rounded-lg bg-muted/60 p-3">
                  <p className="mb-1 font-medium">Transferencias por cuenta</p>
                  {resumen.transferenciasPorCuenta.map((c) => (
                    <Fila key={c.cuenta} nombre={c.cuenta} valor={c.valor} />
                  ))}
                </div>
              )}
              {resumen.pacOperaciones > 0 && (
                <p className="text-muted-foreground">
                  Del efectivo esperado, {formatearPesos(resumen.esperado - (resumen.pacEntra - resumen.pacSale))} es de la
                  tienda y {formatearPesos(resumen.pacEntra - resumen.pacSale)} es del PAC.
                </p>
              )}
              {!!resumen.propinasEfectivo && (
                <p className="text-muted-foreground">
                  De ese efectivo, {formatearPesos(resumen.propinasEfectivo)} son propinas: son de los trabajadores, no del negocio.
                </p>
              )}
              {resumen.porPersona.length > 1 && <EfectivoPorPersona personas={resumen.porPersona} />}
              {deTurnos.turnos.length > 0 && <TurnosDelDia turnos={deTurnos.turnos} />}
            </dl>
          )}
        </div>
      ) : (
        <EstadoVacio
          icono={Wallet}
          titulo={hoy ? "La caja de hoy ya está cerrada" : "No hay caja abierta"}
          descripcion={
            hoy
              ? "Mañana se abre una nueva desde la pantalla de ventas."
              : "Ábrela desde la pantalla de ventas para empezar a vender."
          }
          accion={
            <Button asChild variant="outline">
              <Link href="/ventas">Ir a ventas</Link>
            </Button>
          }
        />
      )}

      {gestiona && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Cierres anteriores</h2>
          <SelectorPeriodo periodo={periodo} />
          {cierres.length === 0 ? (
            <p className="rounded-xl border p-6 text-center text-muted-foreground bg-card shadow-suave">
              No hay cajas del {describirPeriodo(periodo)}. Prueba con otras fechas.
            </p>
          ) : (
            <>
              <ResumenDiferencias diferencias={cierres.map((c) => c.diferencia)} />
              <div className="relative overflow-x-auto rounded-xl border bg-card shadow-suave">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="bg-muted/60 text-left text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium">Día</th>
                      <th className="px-4 py-3 text-right font-medium">Esperado</th>
                      <th className="px-4 py-3 text-right font-medium">Contado</th>
                      <th className="px-4 py-3 text-right font-medium">Diferencia</th>
                      <th className="px-4 py-3 font-medium">Cerró</th>
                      <th className="px-4 py-3 font-medium">
                        <span className="sr-only">Acciones</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {cierres.map((c) => (
                      <tr key={c.id} className="align-top">
                        <td className="px-4 py-3 tabular-nums">
                          {formatearDia(c.fecha)}
                          {c.estado === "ABIERTA" && <span className="ml-2 text-emerald-700 dark:text-emerald-400">Abierta</span>}
                          {c.nota && <p className="mt-1 text-muted-foreground">{c.nota}</p>}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {c.esperado === null ? "—" : formatearPesos(c.esperado)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {c.contado === null ? "—" : formatearPesos(c.contado)}
                        </td>
                        <td
                          className={cn(
                            "px-4 py-3 text-right font-medium tabular-nums",
                            c.diferencia !== null && c.diferencia < 0 && "text-destructive",
                            c.diferencia !== null && c.diferencia > 0 && "text-amber-700 dark:text-amber-400",
                          )}
                        >
                          {c.diferencia === null ? "—" : c.diferencia === 0 ? "Cuadra" : formatearPesos(c.diferencia)}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {c.cerradaPor ?? "—"}
                          {c.cerradaEn && <span className="block text-xs">{formatearHora(c.cerradaEn)}</span>}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap justify-end gap-2">
                            <Button asChild variant="outline" size="sm">
                              <Link href={`/cierre/${c.id}`}>
                                <Printer /> Ver e imprimir
                              </Link>
                            </Button>
                            {c.estado === "CERRADA" && c.fecha.getTime() === hoyFecha && <BotonReabrir cajaId={c.id} />}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}

function TurnosDelDia({ turnos }: { turnos: TurnoVista[] }) {
  return (
    <div className="space-y-2 border-t pt-3">
      <p className="font-medium">Cambios de turno de hoy</p>
      {turnos.map((t) => (
        <div key={t.id} className="flex justify-between gap-3">
          <span className="text-muted-foreground">
            {t.cajera} · {formatearHora(t.creadoEn)} · contó {formatearPesos(t.contado)}
          </span>
          <span
            className={cn(
              "font-medium tabular-nums",
              t.diferencia < 0 && "text-destructive",
              t.diferencia > 0 && "text-amber-700 dark:text-amber-400",
            )}
          >
            {t.diferencia === 0 ? "Cuadró" : t.diferencia < 0 ? `Faltó ${formatearPesos(-t.diferencia)}` : `Sobró ${formatearPesos(t.diferencia)}`}
          </span>
        </div>
      ))}
      <p className="text-xs text-muted-foreground">Al cerrar, la diferencia que quede es del último turno.</p>
    </div>
  );
}

/** Cuando cobran dos personas (la caja de abajo y el celular del 2.º piso): cuánto efectivo entrega cada una. */
function EfectivoPorPersona({ personas }: { personas: ResumenCaja["porPersona"] }) {
  return (
    <div className="space-y-1.5 rounded-xl border bg-muted/40 p-3">
      <p className="font-semibold">Efectivo que cobró cada persona</p>
      {personas.map((p) => (
        <div key={p.usuarioId} className="flex justify-between gap-2">
          <span>
            {p.nombre} <span className="text-muted-foreground">· {p.ventas} {p.ventas === 1 ? "venta" : "ventas"}</span>
          </span>
          <span className="tabular-nums">
            {formatearPesos(p.efectivo + p.propinas)}
            {!!p.propinas && <span className="text-muted-foreground"> (propinas {formatearPesos(p.propinas)})</span>}
          </span>
        </div>
      ))}
    </div>
  );
}

function Fila({ nombre, valor }: { nombre: string; valor: number }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{nombre}</dt>
      <dd className="tabular-nums">{formatearPesos(valor)}</dd>
    </div>
  );
}

/** Una línea con lo que faltó y lo que sobró en las cajas del periodo. */
function ResumenDiferencias({ diferencias }: { diferencias: (number | null)[] }) {
  const falto = diferencias.reduce<number>((a, d) => a + (d !== null && d < 0 ? -d : 0), 0);
  const sobro = diferencias.reduce<number>((a, d) => a + (d !== null && d > 0 ? d : 0), 0);
  const cerradas = diferencias.filter((d) => d !== null).length;
  return (
    <p className="text-sm text-muted-foreground">
      {cerradas} {cerradas === 1 ? "caja cerrada" : "cajas cerradas"}
      {" · "}
      <span className={cn(falto > 0 && "font-medium text-destructive")}>Faltó {formatearPesos(falto)}</span>
      {" · "}
      <span className={cn(sobro > 0 && "font-medium text-amber-700 dark:text-amber-400")}>Sobró {formatearPesos(sobro)}</span>
    </p>
  );
}
