import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, BellRing, CalendarDays, ClipboardList, UtensilsCrossed } from "lucide-react";
import { EstadoVacio } from "@/components/layout/estado-vacio";
import { Button } from "@/components/ui/button";
import { mesasAbiertasCaja, usaMesas } from "@/lib/datos/mesas";
import { formatearPesos } from "@/lib/formato";
import { exigirModulo } from "@/lib/modulos";
import { obtenerContexto } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { Refrescar } from "./refrescar";

export const metadata: Metadata = { title: "Mesas por cobrar · Control Total" };

/** "25 min" o "1 h 40 min" desde que se abrió la mesa. */
function tiempoAbierta(iso: string) {
  const min = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
}

export default async function MesasPorCobrar() {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "VENTAS");
  const negocioId = ctx.negocioActivoId;
  if (!negocioId || !(await usaMesas(ctx, negocioId))) {
    return <EstadoVacio icono={UtensilsCrossed} titulo="Este local no atiende por mesas" descripcion="Se activa en Configuración → Mesas." />;
  }
  const mesas = await mesasAbiertasCaja(ctx, negocioId);
  return (
    <div className="space-y-4">
      <Refrescar />
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="ghost" size="icon" aria-label="Volver a la caja">
          <Link href="/ventas">
            <ArrowLeft className="size-5" />
          </Link>
        </Button>
        <h1 className="flex-1 text-2xl font-bold">Mesas por cobrar</h1>
        <Button asChild variant="outline">
          <Link href="/mesas/reservas">
            <CalendarDays /> Reservas
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/mesas">
            <ClipboardList /> Tomar pedidos
          </Link>
        </Button>
      </div>
      {mesas.length ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {mesas.map((m) => {
            return (
              <Link
                key={m.cuentaId}
                href={`/ventas?mesa=${m.cuentaId}`}
                className={cn(
                  "flex items-center gap-4 rounded-2xl border bg-card p-4 shadow-suave transition-colors hover:border-primary",
                  m.pidioCuenta && "border-amber-400 ring-2 ring-amber-300",
                )}
              >
                <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-primary text-2xl font-extrabold text-primary-foreground">
                  {m.mesa}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xl font-bold tabular-nums">{formatearPesos(m.total)}</span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {[m.zona, m.mesero, tiempoAbierta(m.abiertaEn)].filter(Boolean).join(" · ")}
                  </span>
                  {m.pidioCuenta && (
                    <span className="mt-1 flex items-center gap-1 text-sm font-bold text-amber-700 dark:text-amber-300">
                      <BellRing className="size-4" /> Pidió la cuenta
                    </span>
                  )}
                </span>
                <span className="text-sm font-semibold text-primary">Cobrar</span>
              </Link>
            );
          })}
        </div>
      ) : (
        <EstadoVacio
          icono={UtensilsCrossed}
          titulo="No hay mesas con cuenta abierta"
          descripcion="Cuando una mesera envíe un pedido, la mesa aparece aquí para cobrarla."
          accion={
            <Button asChild size="lg">
              <Link href="/mesas">Ver las mesas</Link>
            </Button>
          }
        />
      )}
    </div>
  );
}
