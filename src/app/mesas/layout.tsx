import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, LogOut, UtensilsCrossed } from "lucide-react";
import { AplicarPaleta } from "@/components/layout/aplicar-paleta";
import { EstadoVacio } from "@/components/layout/estado-vacio";
import { Button } from "@/components/ui/button";
import { obtenerEmpresa } from "@/lib/datos/empresa";
import { usaMesas } from "@/lib/datos/mesas";
import { puedeGestionar } from "@/lib/permisos";
import { obtenerContextoMesas } from "@/lib/sesion";
import { salir } from "../(app)/acciones";
import { Pestanas } from "./pestanas";

// Pantallas de restaurante: un marco sencillo, sin menú lateral, pensado para el celular de la
// mesera y para la tablet de la cocina. La mesera solo puede estar aquí.
export default function LayoutMesas({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-background" aria-busy="true" />}>
      <Marco>{children}</Marco>
    </Suspense>
  );
}

async function Marco({ children }: { children: React.ReactNode }) {
  const ctx = await obtenerContextoMesas();
  const [empresa, conMesas] = await Promise.all([obtenerEmpresa(ctx), usaMesas(ctx, ctx.negocioActivoId)]);
  const esMesero = ctx.rol === "MESERO";

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <AplicarPaleta paleta={empresa?.paleta ?? "indigo"} />
      <header className="sticky top-0 z-30 bg-menu text-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-3">
          {!esMesero && (
            <Button asChild variant="ghost" size="icon" className="hover:bg-white/10 hover:text-white" aria-label="Volver a la caja">
              <Link href="/ventas">
                <ArrowLeft className="size-5" />
              </Link>
            </Button>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{empresa?.nombre}</p>
            <p className="truncate text-xs text-menu-foreground">{ctx.nombre}</p>
          </div>
          <form action={salir}>
            <Button type="submit" variant="ghost" size="sm" className="text-menu-foreground hover:bg-white/10 hover:text-white">
              <LogOut /> Salir
            </Button>
          </form>
        </div>
        {conMesas && <Pestanas />}
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-3 py-4">
        {conMesas ? (
          children
        ) : (
          <EstadoVacio
            icono={UtensilsCrossed}
            titulo="Este local no atiende por mesas"
            descripcion={
              puedeGestionar(ctx)
                ? "Actívalo en Configuración → Mesas del restaurante."
                : "Pídele a la administración que active las mesas en este local."
            }
            accion={
              puedeGestionar(ctx) ? (
                <Button asChild>
                  <Link href="/configuracion/mesas">Ir a la configuración</Link>
                </Button>
              ) : undefined
            }
          />
        )}
      </main>
    </div>
  );
}
