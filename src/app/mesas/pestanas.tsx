"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

/** Mesas · Reservas · Cocina · Barra. La tablet de la cocina se deja abierta en su pestaña. */
export function Pestanas() {
  const ruta = usePathname();
  const destino = useSearchParams().get("destino");
  const opciones = [
    {
      href: "/mesas",
      texto: "Mesas",
      activa: ruta === "/mesas" || (ruta.startsWith("/mesas/") && !ruta.startsWith("/mesas/pedidos") && !ruta.startsWith("/mesas/reservas")),
    },
    { href: "/mesas/reservas", texto: "Reservas", activa: ruta.startsWith("/mesas/reservas") },
    { href: "/mesas/pedidos?destino=COCINA", texto: "Cocina", activa: ruta === "/mesas/pedidos" && destino !== "BARRA" },
    { href: "/mesas/pedidos?destino=BARRA", texto: "Barra", activa: ruta === "/mesas/pedidos" && destino === "BARRA" },
  ];
  return (
    <nav className="mx-auto flex max-w-6xl gap-1 px-3 pb-2" aria-label="Pantallas del restaurante">
      {opciones.map((o) => (
        <Link
          key={o.href}
          href={o.href}
          className={cn(
            "flex-1 rounded-lg px-3 py-2 text-center text-sm font-semibold transition-colors",
            o.activa ? "bg-white text-menu" : "text-menu-foreground hover:bg-white/10 hover:text-white",
          )}
          aria-current={o.activa ? "page" : undefined}
        >
          {o.texto}
        </Link>
      ))}
    </nav>
  );
}
