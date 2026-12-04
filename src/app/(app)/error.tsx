"use client";

import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

function escucharConexion(avisar: () => void) {
  window.addEventListener("online", avisar);
  window.addEventListener("offline", avisar);
  return () => {
    window.removeEventListener("online", avisar);
    window.removeEventListener("offline", avisar);
  };
}

/** Si algo falla en el servidor, un mensaje claro en lugar de una pantalla técnica. */
export default function ErrorApp({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const sinPermiso = error.message?.startsWith("Acceso denegado");
  // Sin internet casi nada abre, menos la caja guardada en el computador: se lleva allá.
  const conInternet = useSyncExternalStore(escucharConexion, () => navigator.onLine, () => true);

  if (!conInternet && !sinPermiso) {
    return (
      <div className="mx-auto max-w-md space-y-4 py-16 text-center">
        <h1 className="text-xl font-semibold">Sin internet</h1>
        <p className="text-muted-foreground">
          Esta pantalla necesita internet. Mientras vuelve, puedes seguir vendiendo en la caja: las ventas se guardan en
          este computador y se suben solas.
        </p>
        <Button asChild>
          {/* Enlace normal (no de Next): así la abre la copia guardada en el computador. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/ventas/sin-conexion">Ir a la caja</a>
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-4 py-16 text-center">
      <h1 className="text-xl font-semibold">{sinPermiso ? "No tienes permiso para hacer esto" : "Algo salió mal"}</h1>
      <p className="text-muted-foreground">
        {sinPermiso
          ? "Si crees que deberías tener acceso, pídeselo al administrador."
          : "Intenta de nuevo. Si vuelve a pasar, avísale a soporte de EMY TELECOM."}
      </p>
      <Button onClick={reset}>Intentar de nuevo</Button>
    </div>
  );
}
