// "Ideas para tu caja": cajas de regalo de ejemplo que la tienda arma con una foto y
// sus productos. En "Arma tu caja de regalo" la clienta toca una, se le cargan esos
// productos y puede cambiarlos antes de pedir. No son productos ni descuentan inventario:
// el pedido sale con lo que la clienta deje en su caja, como siempre.
import { z } from "zod";
import { MAX_REGALO, MIN_REGALO } from "@/lib/catalogo/regalo";
import { tipoDeImagen } from "@/lib/imagenes";
import { exigirGestion } from "@/lib/permisos";
import { datosDe } from "./alcance";
import type { TiendaPublica } from "./catalogo-publico";
import { prisma } from "./cliente";
import type { Contexto } from "./contexto";
import { FOTO_MAXIMO } from "./fotos-producto";
import { exigirNegocioPermitido, registrarAuditoria, type Resultado } from "./inventario";

export const MAX_IDEAS = 6;

export type IdeaCaja = { id: string; nombre: string; orden: number; productos: { id: string; nombre: string }[] };

const esquemaIdea = z.object({
  nombre: z.string().trim().min(1, "Escribe el nombre de la caja.").max(40, "Máximo 40 letras."),
  productoIds: z
    .array(z.string().trim().min(1).max(40))
    .min(MIN_REGALO, `Escoge de ${MIN_REGALO} a ${MAX_REGALO} productos.`)
    .max(MAX_REGALO, `Escoge de ${MIN_REGALO} a ${MAX_REGALO} productos.`),
});

const SELECT = { id: true, nombre: true, orden: true, productoIds: true } as const;

async function conNombres(ctx: Contexto, filas: { id: string; nombre: string; orden: number; productoIds: string[] }[]): Promise<IdeaCaja[]> {
  const ids = [...new Set(filas.flatMap((f) => f.productoIds))];
  const productos = ids.length
    ? await datosDe(ctx).producto.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true } })
    : [];
  const nombre = new Map(productos.map((p) => [p.id, p.nombre]));
  return filas.map((f) => ({
    id: f.id,
    nombre: f.nombre,
    orden: f.orden,
    productos: f.productoIds.map((id) => ({ id, nombre: nombre.get(id) ?? "Producto que ya no está" })),
  }));
}

/** Las ideas de caja de un local, en el orden en que salen. */
export async function listarIdeasCaja(ctx: Contexto, negocioId: string): Promise<IdeaCaja[]> {
  exigirNegocioPermitido(ctx, negocioId);
  const filas = await datosDe(ctx).ideaCaja.findMany({
    where: { negocioId },
    select: SELECT,
    orderBy: [{ orden: "asc" }, { creadoEn: "asc" }],
  });
  return conNombres(ctx, filas);
}

/** Productos que se pueden meter en una idea: los activos del local que no son kits (máximo 500). */
export async function productosParaIdea(ctx: Contexto, negocioId: string) {
  exigirNegocioPermitido(ctx, negocioId);
  return datosDe(ctx).producto.findMany({
    where: { negocioId, activo: true, esKit: false, esVarios: false },
    select: { id: true, nombre: true },
    orderBy: { nombre: "asc" },
    take: 500,
  });
}

/** Lee el formulario de una idea de caja: nombre, productos (en orden) y foto. */
export async function leerFormularioIdea(formulario: FormData) {
  const archivo = formulario.get("foto");
  if (!(archivo instanceof File) || archivo.size === 0) return { error: "Escoge la foto de la caja." } as const;
  if (archivo.size > FOTO_MAXIMO) return { error: "La foto pesa demasiado. Prueba con otra." } as const;
  const productoIds = formulario
    .getAll("producto")
    .map((v) => String(v).trim())
    .filter(Boolean);
  return {
    entrada: { nombre: String(formulario.get("nombre") ?? ""), productoIds },
    bytes: new Uint8Array(await archivo.arrayBuffer()),
  } as const;
}

export async function agregarIdeaCaja(ctx: Contexto, negocioId: string, entrada: unknown, bytes: Uint8Array): Promise<Resultado> {
  exigirGestion(ctx);
  exigirNegocioPermitido(ctx, negocioId);
  const r = esquemaIdea.safeParse(entrada);
  if (!r.success) {
    const campos: Record<string, string> = {};
    for (const i of r.error.issues) campos[String(i.path[0])] ??= i.message;
    return { ok: false, error: "Revisa los campos marcados.", campos };
  }
  if (bytes.byteLength > FOTO_MAXIMO) return { ok: false, error: "La foto pesa demasiado. Prueba con otra." };
  const tipo = tipoDeImagen(bytes);
  if (!tipo) return { ok: false, error: "La foto debe ser una imagen PNG, JPG o WEBP." };

  const d = r.data;
  // Solo productos de este local (el filtro de empresa lo pone datosDe).
  const validos = await datosDe(ctx).producto.count({
    where: { id: { in: [...new Set(d.productoIds)] }, negocioId, activo: true, esKit: false, esVarios: false },
  });
  if (validos !== new Set(d.productoIds).size) return { ok: false, error: "Algún producto ya no está disponible. Escógelo de nuevo." };

  const existentes = await datosDe(ctx).ideaCaja.findMany({ where: { negocioId }, select: { orden: true } });
  if (existentes.length >= MAX_IDEAS) {
    return { ok: false, error: `Ya tienes ${MAX_IDEAS} ideas de caja, que es el máximo. Quita una para poner otra.` };
  }
  const creada = await prisma.$transaction(async (tx) => {
    const idea = await tx.ideaCaja.create({
      data: {
        empresaId: ctx.empresaId,
        negocioId,
        nombre: d.nombre,
        productoIds: d.productoIds,
        orden: Math.max(0, ...existentes.map((x) => x.orden)) + 1,
        tipo,
        datos: Buffer.from(bytes),
      },
      select: { id: true },
    });
    await registrarAuditoria(tx, ctx, {
      negocioId,
      accion: "CAMBIO_DATOS_NEGOCIO",
      entidad: "IdeaCaja",
      entidadId: idea.id,
      detalle: { ideaCaja: d.nombre, cambios: { ideaCaja: { antes: null, despues: d.nombre } } },
    });
    return idea;
  });
  return { ok: true, id: creada.id };
}

async function ideaPropia(ctx: Contexto, id: string) {
  exigirGestion(ctx);
  return datosDe(ctx).ideaCaja.findFirst({ where: { id: String(id).slice(0, 40) }, select: { id: true, nombre: true, negocioId: true } });
}

export async function quitarIdeaCaja(ctx: Contexto, id: string): Promise<Resultado> {
  const idea = await ideaPropia(ctx, id);
  if (!idea) return { ok: false, error: "Esa idea ya no existe." };
  await prisma.$transaction(async (tx) => {
    await tx.ideaCaja.delete({ where: { id: idea.id } });
    await registrarAuditoria(tx, ctx, {
      negocioId: idea.negocioId,
      accion: "CAMBIO_DATOS_NEGOCIO",
      entidad: "IdeaCaja",
      entidadId: idea.id,
      detalle: { ideaCaja: idea.nombre, cambios: { ideaCaja: { antes: idea.nombre, despues: null } } },
    });
  });
  return { ok: true, id: idea.id };
}

/** Sube (-1) o baja (+1) una idea un puesto. */
export async function moverIdeaCaja(ctx: Contexto, id: string, hacia: -1 | 1): Promise<Resultado> {
  const idea = await ideaPropia(ctx, id);
  if (!idea) return { ok: false, error: "Esa idea ya no existe." };
  const lista = await datosDe(ctx).ideaCaja.findMany({
    where: { negocioId: idea.negocioId },
    select: { id: true },
    orderBy: [{ orden: "asc" }, { creadoEn: "asc" }],
  });
  const i = lista.findIndex((x) => x.id === idea.id);
  const j = i + hacia;
  if (j < 0 || j >= lista.length) return { ok: true, id: idea.id };
  [lista[i], lista[j]] = [lista[j], lista[i]];
  await prisma.$transaction(lista.map((x, k) => prisma.ideaCaja.update({ where: { id: x.id }, data: { orden: k + 1 } })));
  return { ok: true, id: idea.id };
}

export type IdeaPublica = { id: string; nombre: string; foto: string; productoIds: string[] };

/** Las ideas que ve el público en "Arma tu caja" (solo si la tienda tiene la caja de regalo). */
export async function ideasPublicas(tienda: TiendaPublica): Promise<IdeaPublica[]> {
  if (!tienda.cajaRegalo) return [];
  const lista = await prisma.ideaCaja.findMany({
    where: { negocioId: tienda.negocioId },
    select: { ...SELECT, creadoEn: true },
    orderBy: [{ orden: "asc" }, { creadoEn: "asc" }],
    take: MAX_IDEAS,
  });
  return lista.map((i) => ({
    id: i.id,
    nombre: i.nombre,
    productoIds: i.productoIds,
    foto: `/c/${tienda.slug}/idea/${i.id}?v=${i.creadoEn.getTime().toString(36)}`,
  }));
}

/** La foto de una idea, solo si es de esta tienda. */
export async function fotoIdeaPublica(tienda: TiendaPublica, id: string) {
  const i = await prisma.ideaCaja.findFirst({
    where: { id: String(id).slice(0, 40), negocioId: tienda.negocioId },
    select: { datos: true, tipo: true },
  });
  return i ? { bytes: i.datos, tipo: i.tipo } : null;
}
