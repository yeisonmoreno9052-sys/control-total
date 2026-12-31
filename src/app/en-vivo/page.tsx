import type { Metadata } from "next";
import { Suspense } from "react";
import { SinPermiso } from "@/components/layout/sin-permiso";
import { panelEnVivo } from "@/lib/datos/en-vivo";
import { exigirModulo } from "@/lib/modulos";
import { puedeGestionar } from "@/lib/permisos";
import { obtenerContexto } from "@/lib/sesion";
import { Panel } from "./panel";
import "./en-vivo.css";

export const metadata: Metadata = { title: "En vivo · Control Total" };

export default function EnVivo() {
  return (
    <Suspense fallback={<div className="ev-fondo" aria-busy="true" />}>
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "VENTAS");
  if (!puedeGestionar(ctx) || !ctx.negocioActivoId) {
    return (
      <main className="mx-auto max-w-xl p-6">
        <SinPermiso />
      </main>
    );
  }
  const inicial = await panelEnVivo(ctx, ctx.negocioActivoId);
  return <Panel key={ctx.negocioActivoId} inicial={inicial} />;
}
