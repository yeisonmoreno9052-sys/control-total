// Banners propios del catálogo en línea: una foto con una frase ("Navidad: 15% en kits")
// que la tienda sube y que sale arriba del catálogo, pasando una tras otra. Si un local
// no tiene banners, la portada muestra sus productos más nuevos como siempre.
import { z } from "zod";
import { tipoDeImagen } from "@/lib/imagenes";
import { exigirGestion } from "@/lib/permisos";
import { datosDe } from "./alcance";
import type { TiendaPublica } from "./catalogo-publico";
import { prisma } from "./cliente";
import type { Contexto } from "./contexto";
import { FOTO_MAXIMO } from "./fotos-producto";
import { exigirNegocioPermitido, registrarAuditoria, type Resultado } from "./inventario";

export const MAX_BANNERS = 5;

export type Banner = { id: string; titulo: string; texto: string | null; enlace: string | null; orden: number };

/** Lo que el formulario manda. El enlace es interno al catálogo: nunca una dirección de afuera. */
const esquemaBanner = z.object({
  // Vacía = banner de solo imagen (la imagen ya trae su propio texto).
  titulo: z.string().trim().max(40, "Máximo 40 letras.").optional().default(""),
  texto: z.string().trim().max(80, "Máximo 80 letras.").optional().default(""),
  enlace: z
    .string()
    .trim()
    .max(120)
    .optional()
    .default("")
    .refine((v) => v === "" || /^(f:(promo|nuevo|ultimas)|regalo|cat:.{1,100}|p:[A-Za-z0-9_-]{1,40})$/.test(v), "Escoge a dónde lleva."),
});

const SELECT = { id: true, titulo: true, texto: true, enlace: true, orden: true } as const;

/** Los banners de un local, en el orden en que salen. */
export async function listarBanners(ctx: Contexto, negocioId: string): Promise<Banner[]> {
  exigirNegocioPermitido(ctx, negocioId);
  return datosDe(ctx).bannerCatalogo.findMany({
    where: { negocioId },
    select: SELECT,
    orderBy: [{ orden: "asc" }, { creadoEn: "asc" }],
  });
}

export async function agregarBanner(ctx: Contexto, negocioId: string, entrada: unknown, bytes: Uint8Array): Promise<Resultado> {
  exigirGestion(ctx);
  exigirNegocioPermitido(ctx, negocioId);
  const r = esquemaBanner.safeParse(entrada);
  if (!r.success) {
    const campos: Record<string, string> = {};
    for (const i of r.error.issues) campos[String(i.path[0])] ??= i.message;
    return { ok: false, error: "Revisa los campos marcados.", campos };
  }
  if (bytes.byteLength > FOTO_MAXIMO) return { ok: false, error: "La foto pesa demasiado. Prueba con otra." };
  const tipo = tipoDeImagen(bytes);
  if (!tipo) return { ok: false, error: "La foto debe ser una imagen PNG, JPG o WEBP." };

  const existentes = await listarBanners(ctx, negocioId);
  if (existentes.length >= MAX_BANNERS) {
    return { ok: false, error: `Ya tienes ${MAX_BANNERS} banners, que es el máximo. Quita uno para poner otro.` };
  }
  const d = r.data;
  const creado = await prisma.$transaction(async (tx) => {
    const b = await tx.bannerCatalogo.create({
      data: {
        empresaId: ctx.empresaId,
        negocioId,
        titulo: d.titulo,
        texto: d.texto || null,
        enlace: d.enlace || null,
        orden: Math.max(0, ...existentes.map((x) => x.orden)) + 1,
        tipo,
        datos: Buffer.from(bytes),
      },
      select: { id: true },
    });
    await registrarAuditoria(tx, ctx, {
      negocioId,
      accion: "CAMBIO_DATOS_NEGOCIO",
      entidad: "BannerCatalogo",
      entidadId: b.id,
      detalle: { banner: d.titulo, cambios: { banner: { antes: null, despues: d.titulo } } },
    });
    return b;
  });
  return { ok: true, id: creado.id };
}

async function bannerPropio(ctx: Contexto, id: string) {
  exigirGestion(ctx);
  return datosDe(ctx).bannerCatalogo.findFirst({ where: { id: String(id).slice(0, 40) }, select: { ...SELECT, negocioId: true } });
}

export async function quitarBanner(ctx: Contexto, id: string): Promise<Resultado> {
  const b = await bannerPropio(ctx, id);
  if (!b) return { ok: false, error: "Ese banner ya no existe." };
  await prisma.$transaction(async (tx) => {
    await tx.bannerCatalogo.delete({ where: { id: b.id } });
    await registrarAuditoria(tx, ctx, {
      negocioId: b.negocioId,
      accion: "CAMBIO_DATOS_NEGOCIO",
      entidad: "BannerCatalogo",
      entidadId: b.id,
      detalle: { banner: b.titulo, cambios: { banner: { antes: b.titulo, despues: null } } },
    });
  });
  return { ok: true, id: b.id };
}

/** Sube (-1) o baja (+1) un banner un puesto. */
export async function moverBanner(ctx: Contexto, id: string, hacia: -1 | 1): Promise<Resultado> {
  const b = await bannerPropio(ctx, id);
  if (!b) return { ok: false, error: "Ese banner ya no existe." };
  const lista = await listarBanners(ctx, b.negocioId);
  const i = lista.findIndex((x) => x.id === b.id);
  const j = i + hacia;
  if (j < 0 || j >= lista.length) return { ok: true, id: b.id };
  [lista[i], lista[j]] = [lista[j], lista[i]];
  await prisma.$transaction(lista.map((x, k) => prisma.bannerCatalogo.update({ where: { id: x.id }, data: { orden: k + 1 } })));
  return { ok: true, id: b.id };
}

/** A dónde lleva un banner dentro del catálogo. "regalo" solo si la tienda tiene la caja de regalo. */
export function hrefBanner(slug: string, enlace: string | null, cajaRegalo = false): string | null {
  if (!enlace) return null;
  const base = `/c/${slug}`;
  if (enlace === "regalo") return cajaRegalo ? `${base}/regalo` : null;
  if (enlace.startsWith("f:")) return `${base}?f=${encodeURIComponent(enlace.slice(2))}`;
  if (enlace.startsWith("cat:")) return `${base}?cat=${encodeURIComponent(enlace.slice(4))}`;
  if (enlace.startsWith("p:")) return `${base}/p/${encodeURIComponent(enlace.slice(2))}`;
  return null;
}

/** Los banners que ve el público en el catálogo. */
export async function bannersPublicos(tienda: TiendaPublica) {
  const lista = await prisma.bannerCatalogo.findMany({
    where: { negocioId: tienda.negocioId },
    select: { ...SELECT, creadoEn: true },
    orderBy: [{ orden: "asc" }, { creadoEn: "asc" }],
    take: MAX_BANNERS,
  });
  return lista.map((b) => ({
    id: b.id,
    titulo: b.titulo,
    texto: b.texto,
    href: hrefBanner(tienda.slug, b.enlace, tienda.cajaRegalo),
    foto: `/c/${tienda.slug}/banner/${b.id}?v=${b.creadoEn.getTime().toString(36)}`,
  }));
}

/** La foto de un banner, solo si es de esta tienda. */
export async function fotoBannerPublica(tienda: TiendaPublica, id: string) {
  const b = await prisma.bannerCatalogo.findFirst({
    where: { id: String(id).slice(0, 40), negocioId: tienda.negocioId },
    select: { datos: true, tipo: true },
  });
  return b ? { bytes: b.datos, tipo: b.tipo } : null;
}

export type OpcionesEnlace = { categorias: string[]; productos: { clave: string; nombre: string }[]; cajaRegalo: boolean };

/** A dónde puede llevar un banner: categorías y productos activos del local (máximo 300). */
export async function opcionesEnlaceBanner(ctx: Contexto, negocioId: string): Promise<OpcionesEnlace> {
  exigirNegocioPermitido(ctx, negocioId);
  const datos = datosDe(ctx);
  const [cats, prods, negocio] = await Promise.all([
    datos.categoria.findMany({ where: { negocioId, activo: true }, select: { nombre: true }, orderBy: { nombre: "asc" } }),
    datos.producto.findMany({
      where: { negocioId, activo: true },
      select: { id: true, prendaId: true, prenda: true, nombre: true },
      orderBy: { nombre: "asc" },
      take: 3000,
    }),
    datos.negocio.findFirst({ where: { id: negocioId }, select: { cajaRegalo: true } }),
  ]);
  const vistos = new Map<string, string>();
  for (const p of prods) {
    const clave = p.prendaId ?? p.id;
    if (!vistos.has(clave)) vistos.set(clave, p.prenda ?? p.nombre);
  }
  const productos = [...vistos].map(([clave, nombre]) => ({ clave, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")).slice(0, 300);
  return { categorias: cats.map((c) => c.nombre), productos, cajaRegalo: !!negocio?.cajaRegalo };
}
