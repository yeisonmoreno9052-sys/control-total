import type { Metadata } from "next";
import Link from "next/link";
import { PiggyBank } from "lucide-react";
import { EncabezadoPagina } from "@/components/layout/encabezado-pagina";
import { EstadoVacio } from "@/components/layout/estado-vacio";
import { SinPermiso } from "@/components/layout/sin-permiso";
import { Badge } from "@/components/ui/badge";
import { verCajita } from "@/lib/datos/cajita";
import { formatearFecha, formatearHora, formatearPesos } from "@/lib/formato";
import { exigirModulo } from "@/lib/modulos";
import { puedeGestionar } from "@/lib/permisos";
import { obtenerContexto } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { BotonAnularCajita, BotonesCajita } from "./movimiento";

export const metadata: Metadata = { title: "Cajita · Control Total" };

export default async function Cajita() {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "VENTAS");
  if (!ctx.negocioActivoId) return <SinPermiso />;
  // El cajero guarda plata y ve el saldo; sacar, anular y ver de dónde salió cada pago es de administración.
  const gestiona = puedeGestionar(ctx);
  const { saldo, renglones, cajaAbierta } = await verCajita(ctx, ctx.negocioActivoId);

  return (
    <div className="max-w-2xl space-y-6">
      <EncabezadoPagina
        titulo="Cajita"
        subtitulo="La plata que separas del cajón. El número de aquí debe ser igual al de tu cajita."
        volver={{ href: "/ventas", texto: "Ventas" }}
      />

      <section className="rounded-2xl bg-gradient-to-br from-destacado-desde to-destacado-hasta p-6 text-white shadow-lg shadow-indigo-500/20">
        <p className="text-white/80">En la cajita hay</p>
        <p className="text-5xl font-bold tabular-nums">{formatearPesos(saldo)}</p>
      </section>

      <BotonesCajita saldo={saldo} cajaAbierta={cajaAbierta} puedeSacar={gestiona} />

      {renglones.length === 0 ? (
        <EstadoVacio
          icono={PiggyBank}
          titulo="La cajita está vacía"
          descripcion="Toca Guardar plata y escribe cuánto tienes hoy en la cajita. Desde ahí la app lleva la cuenta."
        />
      ) : (
        <ul className="divide-y rounded-2xl border bg-card px-4 shadow-suave">
          {renglones.map((r) => (
            <li key={`${r.propio ? "c" : "o"}-${r.id}`} className={cn("flex items-center justify-between gap-3 py-3", r.anulado && "opacity-50")}>
              <div className="min-w-0">
                <p className="font-semibold">
                  <span className={cn(r.anulado && "line-through")}>{r.titulo}</span>
                  {r.anulado && (
                    <Badge variant="destructive" className="ml-2 align-middle">
                      Anulado
                    </Badge>
                  )}
                </p>
                <p className="text-sm text-muted-foreground">
                  {formatearFecha(r.fecha)} · {formatearHora(r.fecha)}
                  {r.usuario && ` · ${r.usuario}`}
                  {r.anulado && r.motivoAnulacion ? ` · ${r.motivoAnulacion}` : r.detalle ? ` · ${r.detalle}` : ""}
                </p>
                {gestiona && !r.propio && r.enlace && !r.anulado && (
                  <Link href={r.enlace} className="text-sm text-primary hover:underline">
                    Ver dónde se registró
                  </Link>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <p
                  className={cn(
                    "font-bold tabular-nums",
                    r.valor > 0 ? "text-emerald-600" : "text-foreground",
                    r.anulado && "line-through",
                  )}
                >
                  {r.valor > 0 ? "+ " : "− "}
                  {formatearPesos(Math.abs(r.valor))}
                </p>
                {gestiona && r.propio && !r.anulado && (
                  <BotonAnularCajita id={r.id} descripcion={`${r.titulo} de ${formatearPesos(Math.abs(r.valor))}`} />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
