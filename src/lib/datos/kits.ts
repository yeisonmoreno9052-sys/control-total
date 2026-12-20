// Kits: un producto que se vende con su propio precio pero descuenta el stock de lo que trae
// (el kit regalo de KASHLÉ: 1 splash + 1 body butter + 1 exfoliante). El kit no tiene stock
// propio: cuántos hay sale de lo que hay de cada cosa.
import { z } from "zod";
import { Decimal } from "decimal.js";
import { leerCantidad, validarCantidad } from "@/lib/inventario/cantidades";
import { exigirEdicionProductos } from "@/lib/permisos";
import { paraBuscar } from "@/lib/texto";
import { datosDe } from "./alcance";
import { prisma } from "./cliente";
import type { Contexto } from "./contexto";
import { crearProducto, exigirNegocioPermitido, registrarAuditoria, type Resultado } from "./inventario";

export const MAX_COMPONENTES = 12;

export type ComponenteVista = { productoId: string; nombre: string; codigo: string; cantidad: string; stock: string; controlaStock: boolean };
export type KitVista = { componentes: ComponenteVista[]; disponibles: number | null };

const esquemaComponentes = z
  .array(z.object({ productoId: z.string().min(1).max(40), cantidad: z.string().max(12) }))
  .min(1, "Agrega al menos un producto al kit.")
  .max(MAX_COMPONENTES, `Un kit trae máximo ${MAX_COMPONENTES} productos distintos.`);

/** Cuántos kits se pueden armar con lo que hay (null si nada de lo que trae controla stock). */
export function kitsDisponibles(componentes: { cantidad: string; stock: string; controlaStock: boolean }[]) {
  const limites = componentes
    .filter((c) => c.controlaStock)
    .map((c) => Math.floor(Math.max(0, Number(c.stock)) / Number(c.cantidad)));
  return limites.length ? Math.min(...limites) : null;
}

export async function obtenerKit(ctx: Contexto, kitId: string): Promise<KitVista | null> {
  const datos = datosDe(ctx);
  const kit = await datos.producto.findFirst({ where: { id: String(kitId).slice(0, 40) }, select: { id: true, esKit: true } });
  if (!kit) return null;
  const filas = await datos.componenteKit.findMany({ where: { kitId: kit.id }, select: { componenteId: true, cantidad: true } });
  const productos = await datos.producto.findMany({
    where: { id: { in: filas.map((f) => f.componenteId) } },
    select: { id: true, nombre: true, codigo: true, stock: true, controlaStock: true },
  });
  const porId = new Map(productos.map((p) => [p.id, p]));
  const componentes = filas
    .filter((f) => porId.has(f.componenteId))
    .map((f) => {
      const p = porId.get(f.componenteId)!;
      return { productoId: p.id, nombre: p.nombre, codigo: p.codigo, cantidad: f.cantidad.toString(), stock: p.stock.toString(), controlaStock: p.controlaStock };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  return { componentes, disponibles: kitsDisponibles(componentes) };
}

/** Productos que pueden ir dentro de un kit (no otros kits ni "Varios"). */
export async function buscarParaKit(ctx: Contexto, negocioId: string, q: string) {
  exigirNegocioPermitido(ctx, negocioId);
  const palabras = paraBuscar(String(q ?? "").trim().slice(0, 80)).split(/\s+/).filter(Boolean).slice(0, 6);
  return datosDe(ctx).producto.findMany({
    where: {
      negocioId,
      activo: true,
      esKit: false,
      ...(palabras.length ? { AND: palabras.map((p) => ({ OR: [{ nombreBusqueda: { contains: p } }, { codigo: { contains: p, mode: "insensitive" as const } }] })) } : {}),
    },
    select: { id: true, nombre: true, codigo: true, stock: true, controlaStock: true, precioVenta: true },
    orderBy: { nombre: "asc" },
    take: 12,
  }).then((l) => l.map((p) => ({ ...p, stock: p.stock.toString() })));
}

/** Cambia lo que trae un kit. El producto queda como kit y deja de controlar su propio stock. */
export async function guardarComponentesKit(ctx: Contexto, kitId: string, entrada: unknown): Promise<Resultado> {
  exigirEdicionProductos(ctx);
  const r = esquemaComponentes.safeParse(entrada);
  if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? "Revisa los productos del kit." };
  const datos = datosDe(ctx);
  const kit = await datos.producto.findFirst({ where: { id: String(kitId).slice(0, 40) }, select: { id: true, negocioId: true, nombre: true, esVarios: true } });
  if (!kit || kit.esVarios) return { ok: false, error: "No encontramos ese kit." };

  const porId = new Map<string, Decimal>();
  for (const c of r.data) {
    const cantidad = leerCantidad(c.cantidad);
    if (!cantidad || cantidad.lte(0) || validarCantidad(cantidad, { fraccionado: true })) return { ok: false, error: "Escribe cuántas unidades trae de cada producto." };
    porId.set(c.productoId, (porId.get(c.productoId) ?? new Decimal(0)).plus(cantidad));
  }
  if (porId.has(kit.id)) return { ok: false, error: "Un kit no puede traerse a sí mismo." };
  const productos = await datos.producto.findMany({
    where: { id: { in: [...porId.keys()] }, negocioId: kit.negocioId, activo: true, esKit: false },
    select: { id: true, nombre: true, fraccionado: true },
  });
  if (productos.length !== porId.size) return { ok: false, error: "Uno de los productos no existe en este local, está inactivo o es otro kit." };
  for (const p of productos) {
    if (!p.fraccionado && !porId.get(p.id)!.isInteger()) return { ok: false, error: `"${p.nombre}" se vende por unidad: escribe un número entero.` };
  }

  await prisma.$transaction(async (tx) => {
    await tx.componenteKit.deleteMany({ where: { kitId: kit.id } });
    await tx.componenteKit.createMany({
      data: [...porId].map(([componenteId, cantidad]) => ({
        empresaId: ctx.empresaId,
        negocioId: kit.negocioId,
        kitId: kit.id,
        componenteId,
        cantidad: cantidad.toString(),
      })),
    });
    await tx.producto.update({ where: { id: kit.id }, data: { esKit: true, controlaStock: false } });
    await registrarAuditoria(tx, ctx, {
      negocioId: kit.negocioId,
      accion: "CAMBIO_KIT",
      entidad: "Producto",
      entidadId: kit.id,
      detalle: { kit: kit.nombre, trae: productos.map((p) => `${porId.get(p.id)!.toString()} × ${p.nombre}`) },
    });
  });
  return { ok: true, id: kit.id };
}

/** Crea el kit (producto sin stock propio, código KIT-n) con lo que trae. */
export async function crearKit(
  ctx: Contexto,
  negocioId: string,
  entrada: { nombre: string; precioVenta: string; categoriaId?: string; componentes: unknown },
): Promise<Resultado> {
  exigirEdicionProductos(ctx);
  exigirNegocioPermitido(ctx, negocioId);
  const nombre = String(entrada.nombre ?? "").trim().slice(0, 150);
  if (!nombre) return { ok: false, error: "Escribe el nombre del kit.", campos: { nombre: "Escribe el nombre del kit." } };
  const revisar = esquemaComponentes.safeParse(entrada.componentes);
  if (!revisar.success) return { ok: false, error: revisar.error.issues[0]?.message ?? "Revisa los productos del kit." };

  const usados = await datosDe(ctx).producto.findMany({ where: { negocioId, codigo: { startsWith: "KIT-" } }, select: { codigo: true } });
  const siguiente = Math.max(0, ...usados.map((u) => Number(u.codigo.slice(4)) || 0)) + 1;
  const { esquemaProducto } = await import("@/lib/inventario/esquemas");
  const datos = esquemaProducto.safeParse({
    codigo: `KIT-${String(siguiente).padStart(3, "0")}`,
    nombre,
    categoriaId: entrada.categoriaId ?? "",
    costo: "0",
    precioVenta: entrada.precioVenta,
    stockMinimo: "0",
    unidad: "UNIDAD",
    fraccionado: false,
    porcentajeIva: 0,
    condicion: "NUEVO",
    controlaStock: false,
  });
  if (!datos.success) {
    const campo = datos.error.issues[0];
    return { ok: false, error: campo?.message ?? "Revisa los datos.", campos: campo ? { [String(campo.path[0])]: campo.message } : undefined };
  }
  const creado = await crearProducto(ctx, negocioId, datos.data, "0");
  if (!creado.ok) return creado;
  const r = await guardarComponentesKit(ctx, creado.id, entrada.componentes);
  if (!r.ok) {
    await prisma.producto.update({ where: { id: creado.id }, data: { activo: false } });
    return r;
  }
  return { ok: true, id: creado.id };
}
