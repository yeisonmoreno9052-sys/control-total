"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { cambiarPedido } from "@/lib/datos/pedidos";
import { exigirModulo } from "@/lib/modulos";
import { obtenerContexto } from "@/lib/sesion";

/** Cancelar, entregar o dar 24 horas más. Lo puede hacer cualquiera que venda en el local. */
export async function cambiarPedidoAccion(id: string, accion: "cancelar" | "entregar" | "ampliar") {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "VENTAS");
  const r = await cambiarPedido(ctx, z.string().max(40).parse(id), z.enum(["cancelar", "entregar", "ampliar"]).parse(accion));
  if (r.ok) revalidatePath("/ventas", "layout");
  return r;
}
