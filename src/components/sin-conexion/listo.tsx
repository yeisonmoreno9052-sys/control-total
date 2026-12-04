"use client";

import { useEffect, useState } from "react";
import { CircleCheck, CloudOff } from "lucide-react";

const CAJA = "/ventas/sin-conexion";

/**
 * Dice si este equipo ya guardó la caja para vender sin internet (ver public/sw.js). Así se
 * puede revisar cada computador y celular antes de que se vaya la luz, no durante el corte.
 */
export function ListoSinInternet() {
  const [listo, setListo] = useState<boolean | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("caches" in window) || !("serviceWorker" in navigator)) return;
    let vivo = true;
    let reloj: ReturnType<typeof setTimeout>;
    const revisar = async () => {
      const ok = !!(await caches.match(CAJA).catch(() => undefined));
      if (!vivo) return;
      setListo(ok);
      if (!ok) reloj = setTimeout(revisar, 5000);
    };
    revisar();
    return () => {
      vivo = false;
      clearTimeout(reloj);
    };
  }, []);

  if (listo === null) return null;
  return listo ? (
    <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
      <CircleCheck className="size-4 text-emerald-600" /> Este equipo está listo para vender sin internet
    </p>
  ) : (
    <p className="flex items-center gap-1.5 text-sm font-medium text-amber-700 dark:text-amber-400">
      <CloudOff className="size-4" /> Preparando la caja para vender sin internet… deja esta pantalla abierta un momento
    </p>
  );
}
