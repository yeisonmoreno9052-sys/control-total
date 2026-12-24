"use server";

import { revalidatePath } from "next/cache";
import {
  agregarLocal,
  cambiarEstadoCliente,
  cambiarLimiteFotos,
  cambiarFondo,
  empezarDeCero,
  cambiarPaleta,
  cambiarModulos,
  cambiarFuncionesLocal,
  crearCliente,
  editarCliente,
  registrarPagoCliente,
  importarInventarioLocal,
  ponerFotoLocal,
  ponerFotoPorArchivoLocal,
  restablecerContrasenaCliente,
  agregarIdeaCajaLocal,
  agregarBannerLocal,
  quitarBannerLocal,
  moverBannerLocal,
  quitarIdeaCajaLocal,
  moverIdeaCajaLocal,
} from "@/lib/datos/emy";
import { leerFormularioIdea } from "@/lib/datos/ideas-caja";
import type { EstadoCatalogo } from "@/app/(app)/configuracion/catalogo/acciones";
import type { EstadoImportacion } from "@/app/(app)/inventario/acciones";
import { reiniciarDemo } from "@/lib/datos/demo";
import { convertirDemoEnCliente, crearDemoCliente, extenderDemoCliente } from "@/lib/datos/demo-cliente";
import { FOTO_MAXIMO } from "@/lib/datos/fotos-producto";
import { obtenerSuperadmin } from "@/lib/sesion";

export type EstadoEmy = {
  error?: string;
  campos?: Record<string, string>;
  ok?: boolean;
  /** Se muestra una sola vez: no se guarda en ningún lado sin cifrar. */
  credenciales?: { id: string; usuario: string; contrasena: string };
  /** Demo para un cliente: a quién y de qué negocio, para el mensaje de WhatsApp. */
  demo?: { persona: string; negocio: string };
};

const texto = (f: FormData, k: string) => String(f.get(k) ?? "");

function datosCliente(f: FormData) {
  return {
    nombre: texto(f, "nombre"),
    nit: texto(f, "nit"),
    telefono: texto(f, "telefono"),
    correo: texto(f, "correo"),
    direccion: texto(f, "direccion"),
    mensualidad: texto(f, "mensualidad").replace(/[$.\s]/g, "") || "0",
    proximoPago: texto(f, "proximoPago"),
    notasEmy: texto(f, "notasEmy"),
  };
}

function refrescar(id?: string) {
  revalidatePath("/emy");
  if (id) revalidatePath(`/emy/${id}`);
}

export async function crearClienteAccion(_: EstadoEmy, f: FormData): Promise<EstadoEmy> {
  const ce = await obtenerSuperadmin();
  const nombres = f.getAll("localNombre").map(String);
  const direcciones = f.getAll("localDireccion").map(String);
  const tipos = f.getAll("localTipo").map(String);
  const locales = nombres
    .map((nombre, i) => ({ nombre, direccion: direcciones[i] ?? "", tipo: tipos[i] ?? "" }))
    .filter((l) => l.nombre.trim() || l.direccion.trim() || l.tipo.trim());
  const r = await crearCliente(ce, {
    ...datosCliente(f),
    locales,
    adminNombre: texto(f, "adminNombre"),
    adminUsuario: texto(f, "adminUsuario"),
  });
  if (!r.ok) return { error: r.error, campos: r.campos };
  refrescar();
  return { ok: true, credenciales: { id: r.id, usuario: r.usuario, contrasena: r.contrasena } };
}

export async function editarClienteAccion(_: EstadoEmy, f: FormData): Promise<EstadoEmy> {
  const ce = await obtenerSuperadmin();
  const id = texto(f, "id");
  const r = await editarCliente(ce, id, datosCliente(f));
  if (!r.ok) return { error: r.error, campos: r.campos };
  refrescar(id);
  return { ok: true };
}

export async function cambiarEstadoClienteAccion(id: string, activa: boolean): Promise<EstadoEmy> {
  const ce = await obtenerSuperadmin();
  const r = await cambiarEstadoCliente(ce, String(id), activa === true);
  if (!r.ok) return { error: r.error };
  refrescar(id);
  return { ok: true };
}

export async function registrarPagoAccion(id: string): Promise<EstadoEmy> {
  const ce = await obtenerSuperadmin();
  const r = await registrarPagoCliente(ce, String(id));
  if (!r.ok) return { error: r.error };
  refrescar(id);
  return { ok: true };
}

export async function cambiarModulosAccion(id: string, modulos: string[]): Promise<EstadoEmy> {
  const ce = await obtenerSuperadmin();
  const r = await cambiarModulos(ce, String(id), Array.isArray(modulos) ? modulos.map(String) : []);
  if (!r.ok) return { error: r.error };
  refrescar(id);
  return { ok: true };
}

export async function cambiarLimiteFotosAccion(id: string, limite: string): Promise<EstadoEmy> {
  const ce = await obtenerSuperadmin();
  const r = await cambiarLimiteFotos(ce, String(id), String(limite));
  if (!r.ok) return { error: r.error };
  refrescar(id);
  return { ok: true };
}

export async function cambiarPaletaAccion(id: string, paleta: string): Promise<EstadoEmy> {
  const ce = await obtenerSuperadmin();
  const r = await cambiarPaleta(ce, String(id), String(paleta));
  if (!r.ok) return { error: r.error };
  refrescar(id);
  return { ok: true };
}

export async function cambiarFondoAccion(id: string, fondo: string | null): Promise<EstadoEmy> {
  const ce = await obtenerSuperadmin();
  const r = await cambiarFondo(ce, String(id), fondo === null ? null : String(fondo));
  if (!r.ok) return { error: r.error };
  refrescar(id);
  return { ok: true };
}

export async function empezarDeCeroAccion(id: string, confirmacion: string): Promise<EstadoEmy> {
  const ce = await obtenerSuperadmin();
  const r = await empezarDeCero(ce, String(id), String(confirmacion));
  if (!r.ok) return { error: r.error };
  refrescar(id);
  return { ok: true };
}

export async function agregarLocalAccion(_: EstadoEmy, f: FormData): Promise<EstadoEmy> {
  const ce = await obtenerSuperadmin();
  const id = texto(f, "empresaId");
  const r = await agregarLocal(ce, id, { nombre: texto(f, "nombre"), direccion: texto(f, "direccion"), tipo: texto(f, "tipo") });
  if (!r.ok) return { error: r.error, campos: r.campos };
  refrescar(id);
  return { ok: true };
}

export async function cambiarFuncionesLocalAccion(_: EstadoEmy, f: FormData): Promise<EstadoEmy> {
  const ce = await obtenerSuperadmin();
  const empresaId = texto(f, "empresaId");
  const marcado = (k: string) => f.get(k) === "on";
  const r = await cambiarFuncionesLocal(ce, empresaId, texto(f, "negocioId"), {
    botonesRapidos: marcado("botonesRapidos"),
    permiteCredito: marcado("permiteCredito"),
    usaTallas: marcado("usaTallas"),
    aceptaTarjeta: marcado("aceptaTarjeta"),
    aceptaSistecredito: marcado("aceptaSistecredito"),
    aceptaAddi: marcado("aceptaAddi"),
    usaPac: marcado("usaPac"),
    catalogoActivo: marcado("catalogoActivo"),
    catalogoSlug: texto(f, "catalogoSlug"),
    catalogoWhatsapp: texto(f, "catalogoWhatsapp"),
    catalogoMostrarCantidad: marcado("catalogoMostrarCantidad"),
    palabraTalla: texto(f, "palabraTalla") || "Talla",
    catalogoPaleta: texto(f, "catalogoPaleta"),
    cajaRegalo: marcado("cajaRegalo"),
    catalogoEstilo: texto(f, "catalogoEstilo") || "clasico",
    catalogoAviso: texto(f, "catalogoAviso"),
    catalogoInstagram: texto(f, "catalogoInstagram"),
  });
  if (!r.ok) return { error: r.error, campos: r.campos };
  refrescar(empresaId);
  return { ok: true };
}

export async function restablecerContrasenaAccion(empresaId: string, usuarioId: string): Promise<EstadoEmy> {
  const ce = await obtenerSuperadmin();
  const r = await restablecerContrasenaCliente(ce, String(empresaId), String(usuarioId));
  if (!r.ok) return { error: r.error };
  refrescar(empresaId);
  return { ok: true, credenciales: { id: r.id, usuario: r.usuario, contrasena: r.contrasena } };
}

export async function reiniciarDemoAccion(): Promise<EstadoEmy> {
  const ce = await obtenerSuperadmin();
  const r = await reiniciarDemo(ce);
  if (!r.ok) return { error: r.error };
  refrescar(r.id);
  return { ok: true };
}

export async function crearDemoClienteAccion(_: EstadoEmy, f: FormData): Promise<EstadoEmy> {
  const ce = await obtenerSuperadmin();
  const datos = {
    negocio: texto(f, "negocio"),
    persona: texto(f, "persona"),
    tipo: texto(f, "tipo"),
    usuario: texto(f, "usuario"),
    telefono: texto(f, "telefono"),
  };
  const r = await crearDemoCliente(ce, datos);
  if (!r.ok) return { error: r.error, campos: r.campos };
  refrescar(r.id);
  return {
    ok: true,
    credenciales: { id: r.id, usuario: r.usuario, contrasena: r.contrasena },
    demo: { persona: datos.persona.trim(), negocio: datos.negocio.trim() },
  };
}

export async function extenderDemoClienteAccion(id: string): Promise<EstadoEmy> {
  const ce = await obtenerSuperadmin();
  const r = await extenderDemoCliente(ce, String(id));
  if (!r.ok) return { error: r.error };
  refrescar(id);
  return { ok: true };
}

export async function convertirDemoAccion(id: string): Promise<EstadoEmy> {
  const ce = await obtenerSuperadmin();
  const r = await convertirDemoEnCliente(ce, String(id));
  if (!r.ok) return { error: r.error };
  refrescar(id);
  return { ok: true };
}

/** Cargar el Excel de productos de un local del cliente (primero revisa, luego guarda). */
export async function importarInventarioAccion(
  empresaId: string,
  negocioId: string,
  _: EstadoImportacion,
  formulario: FormData,
): Promise<EstadoImportacion> {
  const ce = await obtenerSuperadmin();
  const archivo = formulario.get("archivo");
  if (!(archivo instanceof File) || archivo.size === 0) return { error: "Elige un archivo de Excel o CSV." };
  const confirmar = formulario.get("confirmar") === "1";
  const analisis = await importarInventarioLocal(
    ce,
    String(empresaId),
    String(negocioId),
    new Uint8Array(await archivo.arrayBuffer()),
    archivo.name,
    confirmar,
  );
  if (!analisis) return { error: "No encontramos ese local." };
  if (confirmar && analisis.ok) revalidatePath(`/emy/${empresaId}`);
  return { analisis, importado: confirmar && analisis.ok };
}

/** Soporte: foto de un producto de un local del cliente (desde /emy, sin su clave). */
export async function ponerFotoLocalAccion(
  empresaId: string,
  negocioId: string,
  productoId: string,
  formulario: FormData,
): Promise<{ error?: string; ok?: boolean; ids?: string[] }> {
  const ce = await obtenerSuperadmin();
  const archivo = formulario.get("foto");
  if (!(archivo instanceof File) || archivo.size === 0) return { error: "Falta la foto." };
  if (archivo.size > FOTO_MAXIMO) return { error: "La foto pesa demasiado. Prueba con otra." };
  const r = await ponerFotoLocal(ce, String(empresaId), String(negocioId), String(productoId), new Uint8Array(await archivo.arrayBuffer()));
  if (!r.ok) return { error: r.error };
  return { ok: true, ids: r.ids };
}

/** Soporte: varias fotos de una vez, cada una al producto que diga su nombre de archivo. */
export async function ponerFotoPorArchivoLocalAccion(
  empresaId: string,
  negocioId: string,
  formulario: FormData,
): Promise<{ error?: string; producto?: string }> {
  const ce = await obtenerSuperadmin();
  const archivo = formulario.get("foto");
  const nombre = String(formulario.get("nombre") ?? "");
  if (!(archivo instanceof File) || archivo.size === 0 || !nombre) return { error: "Falta la foto." };
  if (archivo.size > FOTO_MAXIMO) return { error: "La foto pesa demasiado. Prueba con otra." };
  const r = await ponerFotoPorArchivoLocal(ce, String(empresaId), String(negocioId), nombre, new Uint8Array(await archivo.arrayBuffer()));
  if (!r.ok) return { error: r.error };
  return { producto: r.producto };
}

// ─── Ideas para la caja de regalo (soporte) ────────────────────────────────

export async function agregarIdeaCajaLocalAccion(empresaId: string, negocioId: string, formulario: FormData): Promise<EstadoCatalogo> {
  const ce = await obtenerSuperadmin();
  const f = await leerFormularioIdea(formulario);
  if ("error" in f) return { error: f.error };
  const r = await agregarIdeaCajaLocal(ce, String(empresaId), String(negocioId), f.entrada, f.bytes);
  if (!r.ok) return { error: r.error, campos: r.campos };
  revalidatePath(`/emy/${empresaId}/ideas/${negocioId}`);
  return { ok: true };
}

export async function quitarIdeaCajaLocalAccion(empresaId: string, negocioId: string, id: string): Promise<EstadoCatalogo> {
  const ce = await obtenerSuperadmin();
  const r = await quitarIdeaCajaLocal(ce, String(empresaId), String(negocioId), String(id));
  revalidatePath(`/emy/${empresaId}/ideas/${negocioId}`);
  return r.ok ? { ok: true } : { error: r.error };
}

export async function moverIdeaCajaLocalAccion(empresaId: string, negocioId: string, id: string, hacia: -1 | 1): Promise<EstadoCatalogo> {
  const ce = await obtenerSuperadmin();
  const r = await moverIdeaCajaLocal(ce, String(empresaId), String(negocioId), String(id), hacia === -1 ? -1 : 1);
  revalidatePath(`/emy/${empresaId}/ideas/${negocioId}`);
  return r.ok ? { ok: true } : { error: r.error };
}

// ─── Banners de la portada del catálogo (soporte) ───────────────────────────

export async function agregarBannerLocalAccion(empresaId: string, negocioId: string, formulario: FormData): Promise<EstadoCatalogo> {
  const ce = await obtenerSuperadmin();
  const archivo = formulario.get("foto");
  if (!(archivo instanceof File) || archivo.size === 0) return { error: "Escoge la foto del banner." };
  if (archivo.size > FOTO_MAXIMO) return { error: "La foto pesa demasiado. Prueba con otra." };
  const r = await agregarBannerLocal(
    ce,
    String(empresaId),
    String(negocioId),
    { titulo: String(formulario.get("titulo") ?? ""), texto: String(formulario.get("texto") ?? ""), enlace: String(formulario.get("enlace") ?? "") },
    new Uint8Array(await archivo.arrayBuffer()),
  );
  if (!r.ok) return { error: r.error, campos: r.campos };
  revalidatePath(`/emy/${empresaId}/banners/${negocioId}`);
  return { ok: true };
}

export async function quitarBannerLocalAccion(empresaId: string, negocioId: string, id: string): Promise<EstadoCatalogo> {
  const ce = await obtenerSuperadmin();
  const r = await quitarBannerLocal(ce, String(empresaId), String(negocioId), String(id));
  revalidatePath(`/emy/${empresaId}/banners/${negocioId}`);
  return r.ok ? { ok: true } : { error: r.error };
}

export async function moverBannerLocalAccion(empresaId: string, negocioId: string, id: string, hacia: -1 | 1): Promise<EstadoCatalogo> {
  const ce = await obtenerSuperadmin();
  const r = await moverBannerLocal(ce, String(empresaId), String(negocioId), String(id), hacia === -1 ? -1 : 1);
  revalidatePath(`/emy/${empresaId}/banners/${negocioId}`);
  return r.ok ? { ok: true } : { error: r.error };
}
