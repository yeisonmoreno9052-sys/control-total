"use client";

import dynamic from "next/dynamic";

// El tablero y la cuenta recuerdan cosas en el celular (la zona, lo que no se ha enviado):
// se dibujan directamente en el navegador para arrancar con eso y no parpadear.
const cargando = () => <div className="h-64 animate-pulse rounded-2xl bg-muted" aria-busy="true" aria-label="Cargando" />;

export const TableroCliente = dynamic(() => import("./tablero").then((m) => m.Tablero), { ssr: false, loading: cargando });
export const CuentaCliente = dynamic(() => import("./[id]/cuenta").then((m) => m.CuentaMesa), { ssr: false, loading: cargando });
