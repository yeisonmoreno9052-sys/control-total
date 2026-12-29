import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Landmark, Settings } from "lucide-react";
import { EncabezadoPagina } from "@/components/layout/encabezado-pagina";
import { EstadoVacio } from "@/components/layout/estado-vacio";
import { SinPermiso } from "@/components/layout/sin-permiso";
import { SelectorPeriodo } from "@/components/reportes/selector-periodo";
import { Button } from "@/components/ui/button";
import { esPagoACuotas, etiquetaCuenta } from "@/lib/catalogo/pago";
import { cuentasDelNegocio } from "@/lib/datos/negocios";
import { listarTransferencias, SIN_CUENTA, totalesPorCuenta } from "@/lib/datos/transferencias";
import { diaEnBogota, formatearFecha, formatearHora, formatearPesos } from "@/lib/formato";
import { exigirModulo } from "@/lib/modulos";
import { puedeGestionar } from "@/lib/permisos";
import { describirPeriodo, periodoDeParametros } from "@/lib/reportes/periodos";
import { obtenerContexto } from "@/lib/sesion";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Transferencias · Control Total" };

export default async function Transferencias({ searchParams }: PageProps<"/caja/transferencias">) {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "CAJA");
  if (!puedeGestionar(ctx) || !ctx.negocioActivoId) return <SinPermiso />;
  const negocioId = ctx.negocioActivoId;
  const parametros = await searchParams;
  const periodo = periodoDeParametros(parametros, "hoy");
  const [todas, cuentasNegocio] = await Promise.all([
    listarTransferencias(ctx, negocioId, periodo.desde, periodo.hasta),
    cuentasDelNegocio(ctx, negocioId),
  ]);
  const cuentas = cuentasNegocio.filter((c) => !esPagoACuotas(c.banco)).map(etiquetaCuenta);
  const totales = totalesPorCuenta(todas, cuentas);
  const elegida = typeof parametros.cuenta === "string" && totales.some((t) => t.cuenta === parametros.cuenta) ? parametros.cuenta : null;
  const filas = elegida ? todas.filter((f) => f.cuenta === elegida) : todas;
  const total = filas.reduce((s, f) => s + f.valor, 0);

  // Agrupadas por día (lo más nuevo arriba).
  const dias = new Map<string, typeof filas>();
  for (const f of filas) {
    const d = diaEnBogota(f.fecha);
    dias.set(d, [...(dias.get(d) ?? []), f]);
  }
  const conCuenta = (cuenta: string | null) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(parametros)) if (typeof v === "string" && k !== "cuenta") p.set(k, v);
    if (cuenta) p.set("cuenta", cuenta);
    const q = p.toString();
    return `/caja/transferencias${q ? `?${q}` : ""}`;
  };

  return (
    <div>
      <EncabezadoPagina
        titulo="Transferencias"
        subtitulo="Lo que entró por transferencia, cuenta por cuenta."
        acciones={
          <Button asChild variant="outline">
            <Link href="/caja">
              <ArrowLeft /> Caja
            </Link>
          </Button>
        }
      />

      <div className="mb-5">
        <SelectorPeriodo periodo={periodo} />
        <p className="mt-2 text-sm text-muted-foreground">{describirPeriodo(periodo)}</p>
      </div>

      {cuentas.length === 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-dashed p-4 text-sm">
          <Landmark className="size-5 text-muted-foreground" />
          <p className="flex-1">Escribe las cuentas del negocio para que la cajera toque a cuál llegó cada transferencia.</p>
          <Button asChild size="sm">
            <Link href="/configuracion#cuentas">
              <Settings /> Escribir cuentas
            </Link>
          </Button>
        </div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        <CuadroCuenta
          href={conCuenta(null)}
          activo={!elegida}
          nombre="Todas las cuentas"
          total={todas.reduce((s, f) => s + f.valor, 0)}
          cantidad={todas.length}
        />
        {totales.map((t) => (
          <CuadroCuenta
            key={t.cuenta}
            href={conCuenta(t.cuenta)}
            activo={elegida === t.cuenta}
            nombre={t.cuenta}
            total={t.total}
            cantidad={t.cantidad}
            apagado={t.cuenta === SIN_CUENTA}
          />
        ))}
      </div>

      {filas.length === 0 ? (
        <EstadoVacio
          icono={Landmark}
          titulo="No hay transferencias en estas fechas"
          descripcion="Cuando cobren con transferencia, aparecen aquí con la hora y la cuenta."
        />
      ) : (
        <div className="space-y-5">
          <div className="flex items-baseline justify-between rounded-2xl border bg-card p-5 shadow-suave">
            <div>
              <p className="text-sm text-muted-foreground">{elegida ?? "Todas las cuentas"}</p>
              <p className="text-sm text-muted-foreground">
                {filas.length} {filas.length === 1 ? "transferencia" : "transferencias"}
              </p>
            </div>
            <p className="text-3xl font-bold tabular-nums" data-testid="total-transferencias">
              {formatearPesos(total)}
            </p>
          </div>

          {[...dias].map(([dia, lista]) => (
            <section key={dia} className="space-y-2">
              <h2 className="flex justify-between px-1 text-sm font-semibold text-muted-foreground">
                <span>{formatearFecha(lista[0].fecha)}</span>
                <span className="tabular-nums">{formatearPesos(lista.reduce((s, f) => s + f.valor, 0))}</span>
              </h2>
              <ul className="divide-y rounded-xl border bg-card shadow-suave">
                {lista.map((f) => {
                  const contenido = (
                    <>
                      <span className="w-[4.5rem] shrink-0 pt-0.5 text-sm whitespace-nowrap text-muted-foreground tabular-nums">{formatearHora(f.fecha)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">
                          {f.concepto}
                          {f.mesa !== null && <span className="font-normal text-muted-foreground"> · Mesa {f.mesa}</span>}
                        </span>
                        <span className="block text-sm text-muted-foreground">
                          {f.cajero}
                          {!elegida && <> · {f.cuenta}</>}
                          {f.referencia && <> · Comprobante {f.referencia}</>}
                        </span>
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums">{formatearPesos(f.valor)}</span>
                    </>
                  );
                  return (
                    <li key={f.id}>
                      {f.ventaId ? (
                        <Link href={`/ventas/${f.ventaId}`} className="flex items-start gap-3 p-4 hover:bg-muted/50">
                          {contenido}
                        </Link>
                      ) : (
                        <div className="flex items-start gap-3 p-4">{contenido}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function CuadroCuenta(props: { href: string; activo: boolean; nombre: string; total: number; cantidad: number; apagado?: boolean }) {
  return (
    <Link
      href={props.href}
      scroll={false}
      aria-current={props.activo ? "true" : undefined}
      className={cn(
        "rounded-xl border bg-card p-3 shadow-suave transition-colors",
        props.activo ? "border-primary ring-2 ring-primary/30" : "hover:bg-muted/50",
        props.apagado && !props.activo && "opacity-70",
      )}
    >
      <p className="text-sm break-words text-muted-foreground">{props.nombre}</p>
      <p className="text-lg font-bold tabular-nums">{formatearPesos(props.total)}</p>
      <p className="text-xs text-muted-foreground">
        {props.cantidad} {props.cantidad === 1 ? "transferencia" : "transferencias"}
      </p>
    </Link>
  );
}
