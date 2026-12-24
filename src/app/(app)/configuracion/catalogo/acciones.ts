"use server";

import { revalidatePath } from "next/cache";
import { agregarBanner, moverBanner, quitarBanner } from "@/lib/datos/banners";
import { guardarConfigCatalogo, marcarAvisado } from "@/lib/datos/catalogo";
import { agregarIdeaCaja, leerFormularioIdea, moverIdeaCaja, quitarIdeaCaja } from "@/lib/datos/ideas-caja";
import { FOTO_MAXIMO } from "@/lib/datos/fotos-producto";
import { exigirGestion } from "@/lib/permisos";
import { obtenerContexto } from "@/lib/sesion";

export type EstadoCatalogo = { ok?: boolean; error?: string; campos?: Record<string, string> };

export async function guardarCatalogoAccion(_: EstadoCatalogo, formulario: FormData): Promise<EstadoCatalogo> {
  const ctx = await obtenerContexto();
  exigirGestion(ctx);
  if (!ctx.negocioActivoId) return { error: "No tienes un negocio asignado." };
  const r = await guardarConfigCatalogo(ctx, ctx.negocioActivoId, {
    activo: formulario.get("activo") === "on",
    slug: String(formulario.get("slug") ?? ""),
    whatsapp: String(formulario.get("whatsapp") ?? ""),
    mostrarCantidad: formulario.get("mostrarCantidad") === "on",
    marcaAgua: formulario.get("marcaAgua") === "on",
    paleta: String(formulario.get("paleta") ?? ""),
    cajaRegalo: formulario.get("cajaRegalo") === "on",
    pago: {
      cuentas: formulario.getAll("cuentaBanco").map((b, i) => ({ banco: String(b), numero: String(formulario.getAll("cuentaNumero")[i] ?? "") })),
      titular: String(formulario.get("titular") ?? ""),
      recoger: formulario.get("recoger") === "on",
      envios: formulario.get("envios") === "on",
      envioNota: String(formulario.get("envioNota") ?? ""),
      notaPedido: String(formulario.get("notaPedido") ?? ""),
      addi: formulario.get("addi") === "on",
      sistecredito: formulario.get("sistecredito") === "on",
    },
  });
  if (!r.ok) return { error: r.error, campos: r.campos };
  revalidatePath("/configuracion/catalogo");
  return { ok: true };
}

/** Se le escribió al cliente que esperaba la talla: sale de la lista. */
export async function marcarAvisadoAccion(avisoId: string) {
  const ctx = await obtenerContexto();
  const r = await marcarAvisado(ctx, avisoId);
  revalidatePath("/configuracion/catalogo");
  revalidatePath("/inventario/prenda", "layout");
  return r;
}

/** Sube un banner nuevo para la portada del catálogo. */
export async function agregarBannerAccion(formulario: FormData): Promise<EstadoCatalogo> {
  const ctx = await obtenerContexto();
  exigirGestion(ctx);
  if (!ctx.negocioActivoId) return { error: "No tienes un negocio asignado." };
  const archivo = formulario.get("foto");
  if (!(archivo instanceof File) || archivo.size === 0) return { error: "Escoge la foto del banner." };
  if (archivo.size > FOTO_MAXIMO) return { error: "La foto pesa demasiado. Prueba con otra." };
  const r = await agregarBanner(
    ctx,
    ctx.negocioActivoId,
    { titulo: String(formulario.get("titulo") ?? ""), texto: String(formulario.get("texto") ?? ""), enlace: String(formulario.get("enlace") ?? "") },
    new Uint8Array(await archivo.arrayBuffer()),
  );
  if (!r.ok) return { error: r.error, campos: r.campos };
  revalidatePath("/configuracion/catalogo");
  return { ok: true };
}

export async function quitarBannerAccion(id: string): Promise<EstadoCatalogo> {
  const r = await quitarBanner(await obtenerContexto(), id);
  revalidatePath("/configuracion/catalogo");
  return r.ok ? { ok: true } : { error: r.error };
}

export async function moverBannerAccion(id: string, hacia: -1 | 1): Promise<EstadoCatalogo> {
  const r = await moverBanner(await obtenerContexto(), id, hacia === -1 ? -1 : 1);
  revalidatePath("/configuracion/catalogo");
  return r.ok ? { ok: true } : { error: r.error };
}

export async function agregarIdeaCajaAccion(formulario: FormData): Promise<EstadoCatalogo> {
  const ctx = await obtenerContexto();
  exigirGestion(ctx);
  if (!ctx.negocioActivoId) return { error: "No tienes un negocio asignado." };
  const f = await leerFormularioIdea(formulario);
  if ("error" in f) return { error: f.error };
  const r = await agregarIdeaCaja(ctx, ctx.negocioActivoId, f.entrada, f.bytes);
  if (!r.ok) return { error: r.error, campos: r.campos };
  revalidatePath("/configuracion/catalogo");
  return { ok: true };
}

export async function quitarIdeaCajaAccion(id: string): Promise<EstadoCatalogo> {
  const r = await quitarIdeaCaja(await obtenerContexto(), id);
  revalidatePath("/configuracion/catalogo");
  return r.ok ? { ok: true } : { error: r.error };
}

export async function moverIdeaCajaAccion(id: string, hacia: -1 | 1): Promise<EstadoCatalogo> {
  const r = await moverIdeaCaja(await obtenerContexto(), id, hacia === -1 ? -1 : 1);
  revalidatePath("/configuracion/catalogo");
  return r.ok ? { ok: true } : { error: r.error };
}
