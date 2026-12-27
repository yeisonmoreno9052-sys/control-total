"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Vuelve a pedir la lista cada 10 segundos (las meseras siguen agregando y pidiendo la cuenta). */
export function Refrescar() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => !document.hidden && router.refresh(), 10_000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}
