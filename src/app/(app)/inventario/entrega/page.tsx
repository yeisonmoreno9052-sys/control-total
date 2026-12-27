import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, ClipboardCheck, Hourglass } from "lucide-react";
import { EncabezadoPagina } from "@/components/layout/encabezado-pagina";
import { EstadoVacio } from "@/components/layout/estado-vacio";
import { Button } from "@/components/ui/button";
import { listarEntregas } from "@/lib/datos/entregas";
import { formatearDia, formatearPesos } from "@/lib/formato";
import { exigirModulo } from "@/lib/modulos";
import { puedeGestionar } from "@/lib/permisos";
import { SinPermiso } from "@/components/layout/sin-permiso";
import { obtenerContexto } from "@/lib/sesion";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Entrega de quincena · Control Total" };

export default async function Entregas() {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "INVENTARIO");
  if (!puedeGestionar(ctx)) return <SinPermiso />;
  if (!ctx.negocioActivoId) return <EstadoVacio icono={ClipboardCheck} titulo="Sin negocio" descripcion="No tienes un negocio asignado." />;
  const entregas = await listarEntregas(ctx, ctx.negocioActivoId);
  const pendiente = entregas.find((e) => e.estado === "ENTREGADA");

  return (
    <div className="mx-auto max-w-3xl">
      <EncabezadoPagina
        titulo="Entrega de quincena"
        subtitulo="El socio que sale cuenta lo que queda en el sitio y el que entra lo recibe."
        volver={{ href: "/inventario", texto: "Inventario" }}
        acciones={
          <Button asChild size="lg">
            <Link href="/inventario/entrega/nueva">
              <ClipboardCheck /> Empezar conteo
            </Link>
          </Button>
        }
      />

      {pendiente && (
        <Link
          href={`/inventario/entrega/${pendiente.id}`}
          className="mb-4 flex items-center gap-3 rounded-2xl border-l-4 border-amber-500 bg-card p-4 shadow-suave"
        >
          <Hourglass className="size-6 shrink-0 text-amber-600" />
          <span className="flex-1">
            <span className="block font-semibold">La entrega #{pendiente.numero} está esperando que la reciban</span>
            <span className="block text-sm text-muted-foreground">
              La hizo {pendiente.entregaNombre}. El otro socio entra con su usuario y la recibe.
            </span>
          </span>
          <ChevronRight className="size-5 text-muted-foreground" />
        </Link>
      )}

      {entregas.length === 0 ? (
        <EstadoVacio
          icono={ClipboardCheck}
          titulo="Todavía no hay entregas"
          descripcion="Cuando termine la quincena, cuenta lo que queda (cervezas, licor, gaseosas…) y entrégaselo al otro socio desde aquí."
          accion={
            <Button asChild>
              <Link href="/inventario/entrega/nueva">Empezar conteo</Link>
            </Button>
          }
        />
      ) : (
        <ul className="space-y-3">
          {entregas.map((e) => {
            const r = e.resumen;
            return (
              <li key={e.id}>
                <Link href={`/inventario/entrega/${e.id}`} className="block rounded-2xl bg-card p-4 shadow-suave transition-transform hover:-translate-y-0.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold">
                      Entrega #{e.numero} · {formatearDia(e.desde)} al {formatearDia(e.hasta)}
                    </p>
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                        e.estado === "RECIBIDA"
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                          : "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
                      )}
                    >
                      {e.estado === "RECIBIDA" ? "Recibida" : "Falta recibir"}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Entregó {e.entregaNombre}
                    {e.recibeNombre ? ` · recibió ${e.recibeNombre}` : ""}
                  </p>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
                    <Dato titulo="Vendido" valor={formatearPesos(r.ventas.total)} />
                    <Dato titulo="Inventario" valor={formatearPesos(r.inventario.valorCosto)} />
                    <Dato
                      titulo="Faltó en el conteo"
                      valor={r.conteo.faltante ? formatearPesos(r.conteo.faltante) : "Nada"}
                      rojo={r.conteo.faltante > 0}
                    />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Dato({ titulo, valor, rojo }: { titulo: string; valor: string; rojo?: boolean }) {
  return (
    <div className="rounded-xl bg-muted/60 px-3 py-2">
      <p className="text-xs text-muted-foreground">{titulo}</p>
      <p className={cn("font-bold tabular-nums", rojo && "text-destructive")}>{valor}</p>
    </div>
  );
}
