// Consultas de productos. Cada función recibe el contexto del usuario y pasa por
// datosDe(), así que solo ve productos de sus negocios.
//
// El cajero NUNCA recibe el costo: las consultas ni siquiera lo piden a la base.
import { paraBuscar } from "@/lib/texto";
import type { PromoCaja } from "@/lib/ventas/promociones";
import { corregirLector } from "@/lib/inventario/lector";
import { leerPresentaciones, type Presentacion } from "@/lib/inventario/presentaciones";
import { ordenarConPrendas } from "@/lib/inventario/prendas";
import { puedeEscribirCostos, puedeVerCostos } from "@/lib/permisos";
import { AccesoDenegado, datosDe } from "./alcance";
import type { Contexto } from "./contexto";
import { urlFoto } from "./fotos-producto";
import { apartadosDe } from "./pedidos";

export const POR_PAGINA = 50;

/** Valor del filtro de categoría para ver los productos que no tienen. */
export const SIN_CATEGORIA = "sin";

const camposBase = {
  id: true,
  negocioId: true,
  categoriaId: true,
  codigo: true,
  codigoBarras: true,
  nombre: true,
  descripcion: true,
  precioVenta: true,
  stock: true,
  stockMinimo: true,
  unidad: true,
  fraccionado: true,
  porcentajeIva: true,
  condicion: true,
  controlaStock: true,
  botonRapido: true,
  esKit: true,
  presentaciones: true,
  fotoEn: true,
  prendaId: true,
  prenda: true,
  talla: true,
  color: true,
  activo: true,
} as const;

function campos(ctx: Contexto) {
  return puedeVerCostos(ctx) ? { ...camposBase, costo: true } : camposBase;
}

type Fila = {
  id: string;
  negocioId: string;
  categoriaId: string | null;
  codigo: string;
  codigoBarras: string | null;
  nombre: string;
  descripcion: string | null;
  precioVenta: number;
  stock: { toString(): string };
  stockMinimo: { toString(): string };
  unidad: string;
  fraccionado: boolean;
  porcentajeIva: number;
  condicion: string;
  controlaStock: boolean;
  botonRapido: boolean;
  esKit: boolean;
  presentaciones: unknown;
  fotoEn: Date | null;
  prendaId: string | null;
  prenda: string | null;
  talla: string | null;
  color: string | null;
  activo: boolean;
  costo?: number;
};

/** Lo que la pantalla recibe de un producto: datos simples, sin objetos de Prisma. */
export type ProductoVista = ReturnType<typeof aVista>;

function aVista(p: Fila, categorias: Map<string, string>) {
  const stock = p.stock.toString();
  const stockMinimo = p.stockMinimo.toString();
  return {
    id: p.id,
    negocioId: p.negocioId,
    categoriaId: p.categoriaId,
    categoria: p.categoriaId ? (categorias.get(p.categoriaId) ?? null) : null,
    codigo: p.codigo,
    codigoBarras: p.codigoBarras,
    nombre: p.nombre,
    descripcion: p.descripcion,
    precioVenta: p.precioVenta,
    /** undefined para el cajero. */
    costo: p.costo,
    stock,
    stockMinimo,
    stockBajo: p.controlaStock && Number(stockMinimo) > 0 && Number(stock) <= Number(stockMinimo),
    /** false: no se cuenta (tinto, jugos); se vende siempre. */
    controlaStock: p.controlaStock,
    botonRapido: p.botonRapido,
    esKit: p.esKit,
    presentaciones: leerPresentaciones(p.presentaciones),
    fotoUrl: urlFoto(p.id, p.fotoEn),
    unidad: p.unidad as import("@/generated/prisma/enums").UnidadMedida,
    fraccionado: p.fraccionado,
    porcentajeIva: p.porcentajeIva,
    condicion: p.condicion as import("@/generated/prisma/enums").CondicionProducto,
    /** Prendas con tallas y colores: los de la misma prenda comparten prendaId. */
    prendaId: p.prendaId,
    prenda: p.prenda,
    talla: p.talla,
    color: p.color,
    activo: p.activo,
  };
}

async function nombresCategorias(ctx: Contexto, ids: (string | null)[]) {
  const unicos = [...new Set(ids.filter((id): id is string => !!id))];
  if (!unicos.length) return new Map<string, string>();
  const categorias = await datosDe(ctx).categoria.findMany({
    where: { id: { in: unicos } },
    select: { id: true, nombre: true },
  });
  return new Map(categorias.map((c) => [c.id, c.nombre]));
}

export type FiltrosProductos = {
  q?: string;
  categoriaId?: string;
  stockBajo?: boolean;
  /** "sin": los que todavía no tienen foto; "con": los que ya tienen. */
  foto?: "sin" | "con";
  pagina?: number;
};

/** Lista paginada y filtrada en el servidor. Pensada para 40.000 productos. */
export async function buscarProductos(ctx: Contexto, negocioId: string, filtros: FiltrosProductos) {
  const datos = datosDe(ctx);
  const q = filtros.q?.trim().slice(0, 100) ?? "";
  const palabras = q.split(/\s+/).filter(Boolean).slice(0, 6);

  const where = {
    negocioId,
    activo: true,
    // "sin": los que no tienen categoría (para ordenarlos).
    ...(filtros.categoriaId ? { categoriaId: filtros.categoriaId === SIN_CATEGORIA ? null : filtros.categoriaId } : {}),
    ...(filtros.stockBajo
      ? { stockMinimo: { gt: 0 }, stock: { lte: datos.producto.fields.stockMinimo } }
      : {}),
    ...(filtros.foto ? { fotoEn: filtros.foto === "sin" ? null : { not: null } } : {}),
    ...(q
      ? {
          OR: [
            // El lector con teclado en español escribe ' en vez de -: se busca también corregido.
            ...[q, corregirLector(q)]
              .filter((x): x is string => !!x)
              .flatMap((x) => [{ codigoBarras: x }, { codigo: { contains: x, mode: "insensitive" as const } }]),
            { AND: palabras.map((p) => ({ nombreBusqueda: { contains: paraBuscar(p) } })) },
          ],
        }
      : {}),
  };

  const pagina = Math.max(1, Math.floor(filtros.pagina ?? 1));
  const [filas, total] = await Promise.all([
    datos.producto.findMany({
      where,
      select: campos(ctx),
      orderBy: [{ nombre: "asc" }, { id: "asc" }],
      skip: (pagina - 1) * POR_PAGINA,
      take: POR_PAGINA,
    }),
    datos.producto.count({ where }),
  ]);

  const categorias = await nombresCategorias(ctx, filas.map((f) => f.categoriaId));
  return {
    productos: filas.map((f) => aVista(f as Fila, categorias)),
    total,
    pagina,
    paginas: Math.max(1, Math.ceil(total / POR_PAGINA)),
  };
}

/** Para el lector de código de barras: coincidencia exacta de código o código de barras. */
/** Cuántos productos activos del negocio tienen foto y cuántos no (pantalla "Poner fotos"). */
export async function contarFotos(ctx: Contexto, negocioId: string) {
  const datos = datosDe(ctx);
  const [sin, con] = await Promise.all([
    datos.producto.count({ where: { negocioId, activo: true, fotoEn: null } }),
    datos.producto.count({ where: { negocioId, activo: true, fotoEn: { not: null } } }),
  ]);
  return { sin, con };
}

export async function buscarPorCodigoExacto(ctx: Contexto, negocioId: string, codigo: string) {
  const c = codigo.trim();
  if (!c) return null;
  // El código tal cual y, si llegó con comilla en vez de guion (teclado en español), corregido.
  const opciones = [c, corregirLector(c)].filter((x): x is string => !!x);
  const producto = await datosDe(ctx).producto.findFirst({
    where: {
      negocioId,
      activo: true,
      OR: opciones.flatMap((x) => [{ codigoBarras: x }, { codigo: { equals: x, mode: "insensitive" as const } }]),
    },
    select: { id: true },
  });
  return producto?.id ?? null;
}

/** Un producto por id, o null si no existe o el usuario no tiene acceso. */
export async function obtenerProducto(ctx: Contexto, id: string) {
  const fila = await datosDe(ctx).producto.findFirst({ where: { id }, select: campos(ctx) });
  if (!fila) return null;
  const categorias = await nombresCategorias(ctx, [fila.categoriaId]);
  return aVista(fila as Fila, categorias);
}

/**
 * Costo de un producto para el formulario de edición del cajero que tiene el permiso
 * "Puede poner el precio de compra". A quien no lo tiene no se le entrega nunca.
 */
export async function costoParaEditar(ctx: Contexto, id: string): Promise<number | null> {
  if (!puedeEscribirCostos(ctx)) return null;
  const fila = await datosDe(ctx).producto.findFirst({ where: { id }, select: { costo: true } });
  return fila?.costo ?? null;
}

/** Cantidad de productos activos con stock en o por debajo del mínimo. */
export function contarStockBajo(ctx: Contexto, negocioId: string) {
  const datos = datosDe(ctx);
  return datos.producto.count({
    where: {
      negocioId,
      activo: true,
      stockMinimo: { gt: 0 },
      stock: { lte: datos.producto.fields.stockMinimo },
    },
  });
}

export function contarProductos(ctx: Contexto, negocioId: string) {
  return datosDe(ctx).producto.count({ where: { negocioId, activo: true } });
}

/** Historial de movimientos de un producto, del más reciente al más antiguo. */
export async function listarMovimientos(ctx: Contexto, productoId: string, pagina = 1) {
  const datos = datosDe(ctx);
  const where = { productoId };
  const [filas, total] = await Promise.all([
    datos.movimientoInventario.findMany({
      where,
      orderBy: { creadoEn: "desc" },
      skip: (pagina - 1) * POR_PAGINA,
      take: POR_PAGINA,
      select: {
        id: true,
        tipo: true,
        motivo: true,
        nota: true,
        cantidad: true,
        stockAntes: true,
        stockDespues: true,
        usuarioId: true,
        creadoEn: true,
      },
    }),
    datos.movimientoInventario.count({ where }),
  ]);

  const usuarios = await datos.usuario.findMany({
    where: { id: { in: [...new Set(filas.map((f) => f.usuarioId))] } },
    select: { id: true, nombre: true },
  });
  const nombres = new Map(usuarios.map((u) => [u.id, u.nombre]));

  return {
    movimientos: filas.map((m) => ({
      ...m,
      cantidad: m.cantidad.toString(),
      stockAntes: m.stockAntes.toString(),
      stockDespues: m.stockDespues.toString(),
      usuario: nombres.get(m.usuarioId) ?? "—",
    })),
    total,
    paginas: Math.max(1, Math.ceil(total / POR_PAGINA)),
  };
}

/** Lo que la caja necesita de un producto. Sin costo: el cajero no lo ve. */
export type ProductoCaja = {
  id: string;
  codigo: string;
  nombre: string;
  precioVenta: number;
  porcentajeIva: number;
  unidad: string;
  fraccionado: boolean;
  stock: string;
  /** false: se vende sin mirar el stock. Puede faltar en copias sin internet guardadas antes de existir. */
  controlaStock?: boolean;
  /** Puede faltar en copias sin internet guardadas antes de existir. */
  fotoUrl?: string | null;
  /** Paquetes con precio propio (tubo completo). Puede faltar en copias sin internet guardadas antes de existir. */
  presentaciones?: Presentacion[];
  /** Prendas con tallas y colores: la caja agrupa por prendaId y pregunta talla y color. */
  prendaId?: string | null;
  prenda?: string | null;
  talla?: string | null;
  color?: string | null;
  /** Promoción con fecha; la caja revisa si hoy está vigente. Puede faltar en copias sin internet viejas. */
  promo?: PromoCaja | null;
  /**
   * Solo en una línea de "Varios" (lo que no está en inventario): qué escribió el cajero y una clave
   * propia, para que dos "Varios" en la misma venta sean líneas aparte. El valor va en precioVenta.
   */
  varios?: { clave: string; descripcion: string } | null;
  /** Unidades apartadas por pedidos del catálogo que no han vencido: no se le venden a otra persona. */
  apartado?: number;
};

const CAMPOS_CAJA = {
  id: true, codigo: true, nombre: true, precioVenta: true, porcentajeIva: true, unidad: true, fraccionado: true, stock: true,
  controlaStock: true, fotoEn: true, presentaciones: true, prendaId: true, prenda: true, talla: true, color: true, promocionId: true,
} as const;

type FilaCaja = { id: string; stock: { toString(): string }; fotoEn: Date | null; presentaciones: unknown; promocionId: string | null };

/** Promociones activas de esas filas, por id (la relación se consulta aparte, como pide la capa de datos). */
async function promosDe(ctx: Contexto, filas: { promocionId: string | null }[]) {
  const ids = [...new Set(filas.map((f) => f.promocionId).filter((id): id is string => !!id))];
  const mapa = new Map<string, PromoCaja>();
  if (!ids.length) return mapa;
  const promos = await datosDe(ctx).promocion.findMany({
    where: { id: { in: ids }, activa: true },
    select: { id: true, nombre: true, tipo: true, valor: true, desde: true, hasta: true },
  });
  for (const p of promos) {
    mapa.set(p.id, { nombre: p.nombre, tipo: p.tipo, valor: p.valor, desde: p.desde.toISOString().slice(0, 10), hasta: p.hasta.toISOString().slice(0, 10) });
  }
  return mapa;
}

/** Pasa una fila de la base a lo que recibe la caja: stock en texto, la dirección de la foto, los paquetes y la promoción. */
function aCaja<T extends FilaCaja>({ fotoEn, presentaciones, promocionId, ...p }: T, promos: Map<string, PromoCaja>) {
  return {
    ...p,
    stock: p.stock.toString(),
    fotoUrl: urlFoto(p.id, fotoEn),
    presentaciones: leerPresentaciones(presentaciones),
    promo: (promocionId && promos.get(promocionId)) || null,
  };
}

/** Igual que aCaja, para una lista, trayendo antes sus promociones y lo apartado por pedidos. */
async function aCajaTodas<T extends FilaCaja>(ctx: Contexto, filas: T[]) {
  if (!filas.length) return [];
  const [promos, apartados] = await Promise.all([promosDe(ctx, filas), apartadosDe(ctx, filas.map((f) => f.id))]);
  return filas.map((f) => {
    const p = aCaja(f, promos);
    const apartado = apartados.get(f.id);
    return apartado ? { ...p, apartado } : p;
  });
}

/**
 * Búsqueda de la caja. Si el texto es exactamente un código o código de barras
 * (lo que manda el lector), devuelve ese producto en `exacto` para agregarlo de una.
 */
export async function buscarParaVenta(ctx: Contexto, negocioId: string, texto: string) {
  const q = texto.trim().slice(0, 100);
  if (!q) return { exacto: null, resultados: [] as ProductoCaja[] };
  const datos = datosDe(ctx);

  const exacto = await datos.producto.findFirst({
    where: { negocioId, activo: true, OR: [{ codigoBarras: q }, { codigo: { equals: q, mode: "insensitive" } }] },
    select: CAMPOS_CAJA,
  });
  if (exacto) {
    const [uno] = await aCajaTodas(ctx, [exacto]);
    return { exacto: uno, resultados: [uno] };
  }

  const palabras = q.split(/\s+/).filter(Boolean).slice(0, 6);
  const filas = await datos.producto.findMany({
    where: {
      negocioId,
      activo: true,
      OR: [
        { codigo: { contains: q, mode: "insensitive" } },
        { AND: palabras.map((p) => ({ nombreBusqueda: { contains: paraBuscar(p) } })) },
      ],
    },
    select: CAMPOS_CAJA,
    orderBy: [{ nombre: "asc" }, { id: "asc" }],
    take: 8,
  });
  // Si sale una prenda con tallas y colores, se traen todas sus combinaciones para escoger.
  const prendas = [...new Set(filas.map((f) => f.prendaId).filter((id): id is string => !!id))];
  if (!prendas.length) return { exacto: null, resultados: await aCajaTodas(ctx, filas) };
  const variantes = await datos.producto.findMany({
    where: { negocioId, activo: true, prendaId: { in: prendas } },
    select: CAMPOS_CAJA,
    orderBy: [{ creadoEn: "asc" }, { id: "asc" }],
    take: 400,
  });
  const sueltos = filas.filter((f) => !f.prendaId);
  return { exacto: null, resultados: await aCajaTodas(ctx, ordenarConPrendas([...sueltos, ...variantes])) };
}

/** Precios y stock actuales de los productos del carrito (al recargar la caja o si cambiaron). */
export async function productosParaVenta(ctx: Contexto, negocioId: string, ids: string[]): Promise<ProductoCaja[]> {
  if (!ids.length) return [];
  const filas = await datosDe(ctx).producto.findMany({
    where: { negocioId, activo: true, id: { in: ids.slice(0, 300) } },
    select: CAMPOS_CAJA,
  });
  return aCajaTodas(ctx, filas);
}

export type BotonRapido = ProductoCaja & { categoriaId: string | null; categoria: string | null };

/**
 * Productos que la caja muestra como cuadros para tocar, ordenados por categoría y nombre.
 * Vacío si el negocio no usa botones rápidos.
 */
export async function botonesRapidos(ctx: Contexto, negocioId: string): Promise<BotonRapido[]> {
  if (!ctx.negociosPermitidos.includes(negocioId)) throw new AccesoDenegado("no tienes acceso a ese negocio");
  const datos = datosDe(ctx);
  const negocio = await datos.negocio.findFirst({ where: { id: negocioId }, select: { botonesRapidos: true } });
  if (!negocio?.botonesRapidos) return [];
  const filas = await datos.producto.findMany({
    where: { negocioId, activo: true, botonRapido: true },
    select: { ...CAMPOS_CAJA, categoriaId: true },
    orderBy: [{ nombre: "asc" }, { id: "asc" }],
    take: 200,
  });
  const [categorias, promos] = await Promise.all([nombresCategorias(ctx, filas.map((f) => f.categoriaId)), promosDe(ctx, filas)]);
  return filas
    .map((p) => ({
      ...aCaja(p, promos),
      categoria: p.categoriaId ? (categorias.get(p.categoriaId) ?? null) : null,
    }))
    .sort((a, b) => (a.categoria ?? "~").localeCompare(b.categoria ?? "~", "es") || a.nombre.localeCompare(b.nombre, "es"));
}

export type ProductoCatalogo = ProductoCaja & { codigoBarras: string | null; activo: boolean };

/**
 * Copia de los productos para vender sin internet. Sin `desde` trae todos los activos;
 * con `desde`, solo los que cambiaron (incluidos los que se desactivaron, para quitarlos).
 * No lleva costos: la copia también la tiene el computador del cajero.
 */
export async function catalogoCaja(ctx: Contexto, negocioId: string, desde: Date | null) {
  if (!ctx.negociosPermitidos.includes(negocioId)) throw new AccesoDenegado("no tienes acceso a ese negocio");
  const hasta = new Date();
  const filas = await datosDe(ctx).producto.findMany({
    where: { negocioId, ...(desde ? { actualizadoEn: { gte: desde } } : { activo: true }) },
    select: { ...CAMPOS_CAJA, codigoBarras: true, activo: true },
  });
  return {
    hasta: hasta.toISOString(),
    completo: !desde,
    productos: (await aCajaTodas(ctx, filas)) satisfies ProductoCatalogo[],
  };
}
