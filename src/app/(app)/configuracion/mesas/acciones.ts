"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { cambiarDestinoCategoria, cambiarMesaActiva, crearMesas, guardarConfigMesas } from "@/lib/datos/mesas";
import { exigirGestion } from "@/lib/permisos";
import { obtenerContexto } from "@/lib/sesion";

const id = z.string().min(1).max(40);

async function contextoGestion() {
  const ctx = await obtenerContexto();
  exigirGestion(ctx);
  if (!ctx.negocioActivoId) throw new Error("Sin negocio");
  return { ctx, negocioId: ctx.negocioActivoId };
}

function refrescar() {
  revalidatePath("/configuracion/mesas");
  revalidatePath("/mesas");
}

export async function guardarConfigMesasAccion(usaMesas: boolean, propinaPorcentaje: number) {
  const { ctx, negocioId } = await contextoGestion();
  const r = await guardarConfigMesas(ctx, negocioId, { usaMesas: z.boolean().parse(usaMesas), propinaPorcentaje });
  if (r.ok) revalidatePath("/", "layout");
  return r;
}

export async function crearMesasAccion(zona: string, desde: string, hasta: string) {
  const { ctx, negocioId } = await contextoGestion();
  const r = await crearMesas(ctx, negocioId, { zona: String(zona), desde: String(desde), hasta: String(hasta) });
  if (r.ok) refrescar();
  return r;
}

export async function cambiarMesaActivaAccion(mesaId: string, activo: boolean) {
  const { ctx } = await contextoGestion();
  const r = await cambiarMesaActiva(ctx, id.parse(mesaId), z.boolean().parse(activo));
  if (r.ok) refrescar();
  return r;
}

export async function cambiarDestinoAccion(categoriaId: string, destino: string | null) {
  const { ctx } = await contextoGestion();
  const r = await cambiarDestinoCategoria(ctx, id.parse(categoriaId), destino);
  if (r.ok) refrescar();
  return r;
}
