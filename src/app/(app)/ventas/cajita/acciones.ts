"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { anularMovimientoCajita, registrarMovimientoCajita } from "@/lib/datos/cajita";
import { exigirModulo } from "@/lib/modulos";
import { obtenerContexto } from "@/lib/sesion";

async function negocioActivo() {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "VENTAS");
  if (!ctx.negocioActivoId) throw new Error("Sin negocio activo");
  return { ctx, negocioId: ctx.negocioActivoId };
}

const esquema = z.object({
  tipo: z.enum(["GUARDAR", "SACAR"]),
  valor: z.number().int().min(0).max(2_000_000_000),
  nota: z.string().max(200).nullable().optional(),
  conCajon: z.boolean(),
});

function refrescar() {
  revalidatePath("/ventas/cajita");
  revalidatePath("/ventas/caja");
}

export async function moverCajitaAccion(entrada: z.infer<typeof esquema>) {
  const { ctx, negocioId } = await negocioActivo();
  const datos = esquema.safeParse(entrada);
  if (!datos.success) return { ok: false as const, error: "Revisa los datos." };
  const r = await registrarMovimientoCajita(ctx, negocioId, datos.data);
  if (r.ok) refrescar();
  return r;
}

export async function anularCajitaAccion(id: string, motivo: string) {
  const { ctx } = await negocioActivo();
  const r = await anularMovimientoCajita(ctx, z.string().max(40).parse(id), z.string().max(300).parse(motivo));
  if (r.ok) refrescar();
  return r;
}
