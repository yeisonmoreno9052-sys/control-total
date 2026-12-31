"use server";

import { panelEnVivo } from "@/lib/datos/en-vivo";
import { exigirModulo } from "@/lib/modulos";
import { obtenerContexto } from "@/lib/sesion";

/** La pantalla lo pide cada pocos segundos para mover los números sin recargar. */
export async function verPanelEnVivo() {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "VENTAS");
  if (!ctx.negocioActivoId) return null;
  return panelEnVivo(ctx, ctx.negocioActivoId);
}
