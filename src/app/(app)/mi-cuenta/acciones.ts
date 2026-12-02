"use server";

import type { EstadoContrasena } from "@/components/cuenta/formulario-contrasena";
import { cambiarMiContrasena } from "@/lib/datos/usuarios";
import { z } from "zod";
import { avisoDePrueba, clavesAvisos } from "@/lib/datos/avisos-venta";
import { guardarSuscripcion, quitarSuscripcion, tengoSuscripcion } from "@/lib/datos/avisos";
import { obtenerContexto } from "@/lib/sesion";

export async function cambiarMiContrasenaAccion(_: EstadoContrasena, f: FormData): Promise<EstadoContrasena> {
  const ctx = await obtenerContexto();
  const r = await cambiarMiContrasena(ctx, {
    actual: String(f.get("actual") ?? ""),
    nueva: String(f.get("nueva") ?? ""),
    repetir: String(f.get("repetir") ?? ""),
  });
  if (!r.ok) return { error: r.error, campos: r.campos };
  return { ok: true };
}

// ─── Avisos de venta al celular ─────────────────────────────────────────────

const esquemaSuscripcion = z.object({
  endpoint: z.string().max(1000),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
});

export async function clavePublicaAvisosAccion() {
  await obtenerContexto();
  return (await clavesAvisos()).publica;
}

export async function activarAvisosAccion(suscripcion: unknown) {
  const ctx = await obtenerContexto();
  const datos = esquemaSuscripcion.safeParse(suscripcion);
  if (!datos.success) return { ok: false as const, error: "Este celular no permitió los avisos." };
  await guardarSuscripcion(ctx, datos.data);
  await avisoDePrueba(ctx);
  return { ok: true as const };
}

export async function desactivarAvisosAccion(endpoint: string) {
  const ctx = await obtenerContexto();
  await quitarSuscripcion(ctx, z.string().max(1000).parse(endpoint));
  return { ok: true as const };
}

export async function estadoAvisosAccion(endpoint: string) {
  const ctx = await obtenerContexto();
  return tengoSuscripcion(ctx, z.string().max(1000).parse(endpoint));
}

export async function probarAvisoAccion() {
  const ctx = await obtenerContexto();
  return avisoDePrueba(ctx);
}
