import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Hourglass, Printer } from "lucide-react";
import { EncabezadoPagina } from "@/components/layout/encabezado-pagina";
import { SinPermiso } from "@/components/layout/sin-permiso";
import { Button } from "@/components/ui/button";
import { verEntrega, type HojaEntrega } from "@/lib/datos/entregas";
import { formatearDia, formatearFecha, formatearHora, formatearPesos } from "@/lib/formato";
import { exigirModulo } from "@/lib/modulos";
import { puedeGestionar } from "@/lib/permisos";
import { obtenerContexto } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { textoWhatsApp } from "./texto";
import { Recibir } from "./recibir";

export const metadata: Metadata = { title: "Entrega de quincena · Control Total" };

const numero = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 3 });

export default async function HojaEntrega({ params }: PageProps<"/inventario/entrega/[id]">) {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "INVENTARIO");
  if (!puedeGestionar(ctx)) return <SinPermiso />;
  const { id } = await params;
  const e = await verEntrega(ctx, id);
  if (!e) notFound();
  const r = e.resumen;
  const diferencias = e.lineas.filter((l) => l.diferencia !== "0");
  const cuadran = e.lineas.length - diferencias.length;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <EncabezadoPagina
        titulo={`Entrega #${e.numero}`}
        subtitulo={`${e.negocio} · quincena del ${formatearDia(e.desde)} al ${formatearDia(e.hasta)}`}
        volver={{ href: "/inventario/entrega", texto: "Entregas" }}
        acciones={
          <>
            <Button asChild variant="outline">
              <a href={`https://wa.me/?text=${encodeURIComponent(textoWhatsApp(e))}`} target="_blank" rel="noreferrer">
                <IconoWhatsApp /> WhatsApp
              </a>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/entrega/${e.id}?imprimir=1`}>
                <Printer /> Imprimir
              </Link>
            </Button>
          </>
        }
      />

      {e.estado === "RECIBIDA" ? (
        <div className="flex items-start gap-3 rounded-2xl border-l-4 border-emerald-500 bg-card p-4 shadow-suave">
          <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-emerald-600" />
          <div>
            <p className="font-semibold">
              {e.entregaNombre} entregó y {e.recibeNombre} recibió
            </p>
            <p className="text-sm text-muted-foreground">
              Entregada el {formatearFecha(e.entregadaEn)} a las {formatearHora(e.entregadaEn)}
              {e.recibidaEn && ` · recibida el ${formatearFecha(e.recibidaEn)} a las ${formatearHora(e.recibidaEn)}`}
            </p>
            {e.notaRecibe && <p className="mt-1 text-sm">“{e.notaRecibe}”</p>}
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-3 rounded-2xl border-l-4 border-amber-500 bg-card p-4 shadow-suave">
          <Hourglass className="mt-0.5 size-6 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">Entregó {e.entregaNombre}. Falta que el otro socio la reciba.</p>
            <p className="text-sm text-muted-foreground">
              {e.puedeRecibir
                ? "Revisa las cifras y el conteo. Si estás de acuerdo, recíbela abajo."
                : "El otro socio entra con su usuario, abre Inventario → Entrega de quincena y la recibe."}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Cifra titulo="Vendido" valor={r.ventas.total} detalle={`${r.ventas.cantidad.toLocaleString("es-CO")} ventas`} destacada />
        <Cifra titulo="Gastos" valor={r.gastos.total} />
        <Cifra titulo="Ganancia" valor={r.utilidad} rojo={r.utilidad < 0} detalle="Lo que quedó, abajo el detalle" />
        <Cifra titulo="Plata en caja" valor={r.caja?.efectivo ?? 0} detalle={r.caja?.detalle ?? "No hay cierres de caja"} />
        <Cifra titulo="Inventario que se entrega" valor={r.inventario.valorCosto} detalle={`A costo · ${r.inventario.productos} productos`} />
        <Cifra
          titulo="Faltó en el conteo"
          valor={r.conteo.faltante}
          rojo={r.conteo.faltante > 0}
          detalle={r.conteo.sobrante ? `Sobró ${formatearPesos(r.conteo.sobrante)}` : `${r.conteo.contados} productos contados`}
        />
      </div>

      {r.cuenta ? (
        <CuantoQuedo r={r} />
      ) : (
        <Caja titulo="Gastos de la quincena">
          {r.gastos.porCategoria.length ? (
            r.gastos.porCategoria.map((g) => <Fila key={g.categoria} nombre={g.categoria} valor={g.valor} />)
          ) : (
            <p className="text-sm text-muted-foreground">No se anotaron gastos.</p>
          )}
        </Caja>
      )}

      <Caja titulo="Cómo pagaron">
        {r.ventas.porMedio.length ? (
          r.ventas.porMedio.map((m) => <Fila key={m.medio} nombre={m.medio} valor={m.total} />)
        ) : (
          <p className="text-sm text-muted-foreground">No hubo ventas.</p>
        )}
      </Caja>

      <Caja titulo="Pendiente para el que recibe">
        <Fila
          nombre={`Facturas por pagar a proveedores (${r.facturas.cantidad})${r.facturas.vencidas ? ` · ${r.facturas.vencidas} vencidas` : ""}`}
          valor={r.facturas.saldo}
        />
        <Fila nombre={`Mesas abiertas sin cobrar (${r.mesas.abiertas})`} valor={r.mesas.porCobrar} />
        {r.cajita > 0 && <Fila nombre="Plata en la cajita aparte" valor={r.cajita} />}
      </Caja>

      <Caja titulo="Conteo del inventario">
        {e.lineas.length === 0 ? (
          <p className="text-sm text-muted-foreground">No se contó ningún producto: el inventario quedó como estaba.</p>
        ) : (
          <>
            {diferencias.length === 0 && <p className="text-emerald-700 dark:text-emerald-400">Todo lo contado cuadró con el sistema.</p>}
            <ul className="divide-y">
              {diferencias.map((l) => (
                <LineaConteo key={l.productoId} l={l} />
              ))}
            </ul>
            {cuadran > 0 && (
              <details className="mt-2">
                <summary className="cursor-pointer text-sm font-semibold text-primary">
                  Ver los {cuadran} que cuadraron
                </summary>
                <ul className="divide-y">
                  {e.lineas
                    .filter((l) => l.diferencia === "0")
                    .map((l) => (
                      <LineaConteo key={l.productoId} l={l} />
                    ))}
                </ul>
              </details>
            )}
          </>
        )}
      </Caja>

      {e.nota && (
        <Caja titulo={`Nota de ${e.entregaNombre}`}>
          <p className="whitespace-pre-line">{e.nota}</p>
        </Caja>
      )}

      {e.puedeRecibir && <Recibir entregaId={e.id} />}
    </div>
  );
}

/** "¿Cuánto quedó?": lo vendido menos todo lo que hubo que pagar, renglón por renglón. */
function CuantoQuedo({ r }: { r: HojaEntrega }) {
  const cuenta = r.cuenta!;
  return (
    <section className="rounded-2xl bg-card p-5 shadow-suave">
      <h2 className="mb-2 text-lg font-bold">¿Cuánto quedó?</h2>
      <Fila nombre={r.ventas.total === cuenta.ventasNetas ? "Vendido en la quincena" : "Vendido (sin el IVA)"} valor={cuenta.ventasNetas} fuerte />
      {cuenta.costoVendido > 0 && <Fila nombre="− Lo que costó a los proveedores lo vendido" valor={-cuenta.costoVendido} />}
      {r.gastos.porCategoria.map((g) => (
        <div key={g.categoria}>
          <Fila nombre={`− ${g.categoria}`} valor={-g.valor} />
          {g.categoria === "Nómina" && cuenta.nomina.length > 0 && (
            <ul className="mb-1 ml-4 border-l-2 pl-3 text-sm text-muted-foreground">
              {cuenta.nomina.map((n) => (
                <li key={n.empleado} className="flex justify-between gap-3 py-0.5">
                  <span>{n.empleado}</span>
                  <span className="whitespace-nowrap tabular-nums">{formatearPesos(n.valor)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
      <div
        className={cn(
          "mt-2 flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-lg font-extrabold",
          r.utilidad < 0 ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary",
        )}
      >
        <span>= Ganancia de la quincena</span>
        <span className="whitespace-nowrap tabular-nums">{formatearPesos(r.utilidad)}</span>
      </div>
      {r.facturas.saldo > 0 && (
        <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
          Ojo: todavía se les deben <b>{formatearPesos(r.facturas.saldo)}</b> a los proveedores ({r.facturas.cantidad}{" "}
          {r.facturas.cantidad === 1 ? "factura" : "facturas"}). Esa plata no es ganancia: hay que pagarla.
        </p>
      )}
    </section>
  );
}

function LineaConteo({ l }: { l: { nombre: string; unidad: string; esperado: string; contado: string; diferencia: string; valor: number } }) {
  const d = Number(l.diferencia);
  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <span className="min-w-0">
        <span className="block truncate font-semibold">{l.nombre}</span>
        <span className="block text-sm text-muted-foreground">
          Debían quedar {numero.format(Number(l.esperado))} · había {numero.format(Number(l.contado))} {l.unidad}
        </span>
      </span>
      <span
        className={cn(
          "shrink-0 text-right font-semibold tabular-nums",
          d < 0 ? "text-destructive" : d > 0 ? "text-amber-700 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400",
        )}
      >
        {d === 0 ? "Cuadra" : `${d < 0 ? "Faltan" : "Sobran"} ${numero.format(Math.abs(d))}`}
        {l.valor !== 0 && <span className="block text-sm">{formatearPesos(Math.abs(l.valor))}</span>}
      </span>
    </li>
  );
}

function Cifra({ titulo, valor, detalle, rojo, destacada }: { titulo: string; valor: number; detalle?: string; rojo?: boolean; destacada?: boolean }) {
  return (
    <div className={cn("rounded-2xl p-4 shadow-suave", destacada ? "bg-primary text-primary-foreground" : "bg-card")}>
      <p className={cn("text-sm", destacada ? "text-primary-foreground/80" : "text-muted-foreground")}>{titulo}</p>
      <p className={cn("mt-1 text-xl font-extrabold tracking-tight tabular-nums md:text-2xl", rojo && "text-destructive")}>
        {formatearPesos(valor)}
      </p>
      {detalle && <p className={cn("mt-0.5 text-xs", destacada ? "text-primary-foreground/80" : "text-muted-foreground")}>{detalle}</p>}
    </div>
  );
}

function Caja({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-card p-5 shadow-suave">
      <h2 className="mb-2 font-bold">{titulo}</h2>
      {children}
    </section>
  );
}

function Fila({ nombre, valor, fuerte }: { nombre: string; valor: number; fuerte?: boolean }) {
  return (
    <p className={cn("flex justify-between gap-3 py-1", fuerte && "font-bold")}>
      <span>{nombre}</span>
      <span className="shrink-0 font-semibold whitespace-nowrap tabular-nums">{formatearPesos(valor)}</span>
    </p>
  );
}

function IconoWhatsApp() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4 fill-current">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .1-1.3c0-.1-.2-.2-.5-.3Z" />
    </svg>
  );
}
