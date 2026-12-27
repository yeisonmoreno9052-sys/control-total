"use server";

import { revalidatePath } from "next/cache";
import { entregarQuincena, recibirQuincena } from "@/lib/datos/entregas";
import { exigirModulo } from "@/lib/modulos";
import { obtenerContexto } from "@/lib/sesion";

async function contextoEntrega() {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "INVENTARIO");
  if (!ctx.negocioActivoId) throw new Error("Sin negocio");
  return { ctx, negocioId: ctx.negocioActivoId };
}

export async function entregarAccion(entrada: { desde: string; nota: string; conteo: { productoId: string; contado: string }[] }) {
  const { ctx, negocioId } = await contextoEntrega();
  const r = await entregarQuincena(ctx, negocioId, entrada);
  if (r.ok) {
    revalidatePath("/inventario");
    revalidatePath("/panel");
  }
  return r;
}

export async function recibirAccion(entregaId: string, nota: string) {
  const { ctx } = await contextoEntrega();
  const r = await recibirQuincena(ctx, String(entregaId), nota);
  if (r.ok) {
    revalidatePath(`/inventario/entrega/${entregaId}`);
    revalidatePath("/inventario/entrega");
    revalidatePath("/panel");
  }
  return r;
}
