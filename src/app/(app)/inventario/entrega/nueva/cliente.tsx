"use client";

import dynamic from "next/dynamic";

// El conteo se guarda en el celular mientras se hace (si se cierra la pantalla no se pierde):
// se dibuja directamente en el navegador para arrancar con lo que ya se había contado.
export const ConteoCliente = dynamic(() => import("./conteo").then((m) => m.Conteo), {
  ssr: false,
  loading: () => <div className="h-64 animate-pulse rounded-2xl bg-muted" aria-busy="true" aria-label="Cargando" />,
});
