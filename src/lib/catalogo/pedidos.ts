// Pedidos del catálogo en línea: cuentas que no tocan la base de datos (se prueban solas).
// Las consultas están en src/lib/datos/pedidos.ts.

/** Cuánto tiempo quedan apartadas las tallas de un pedido nuevo. */
export const HORAS_APARTADO = 24;

/** Máximo de pedidos que puede mandar el mismo celular en una hora (frena pedidos en cadena). */
export const MAX_PEDIDOS_POR_HORA = 5;

export type LineaGuardada = {
  productoId: string;
  nombre: string;
  talla: string | null;
  color: string | null;
  cantidad: number;
  /** Precio por unidad que vio la clienta (con la promoción, si había). */
  precio: number;
};

export type EstadoVisible = "nuevo" | "vencido" | "pagado" | "entregado" | "cancelado";

/** Un pedido nuevo cuyo apartado ya pasó se muestra como "vencido": sus tallas se liberaron. */
export function estadoVisible(p: { estado: string; apartadoHasta: Date }, ahora: Date): EstadoVisible {
  if (p.estado === "NUEVO") return p.apartadoHasta > ahora ? "nuevo" : "vencido";
  return p.estado.toLowerCase() as EstadoVisible;
}

/** Lee las líneas guardadas en JSON sin confiar en su forma. */
export function leerLineas(json: unknown): LineaGuardada[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((l) => {
    if (!l || typeof l !== "object") return [];
    const x = l as Record<string, unknown>;
    if (typeof x.productoId !== "string" || typeof x.nombre !== "string") return [];
    const cantidad = Number(x.cantidad);
    const precio = Number(x.precio);
    if (!Number.isInteger(cantidad) || cantidad <= 0 || !Number.isInteger(precio) || precio < 0) return [];
    return [
      {
        productoId: x.productoId,
        nombre: x.nombre,
        talla: typeof x.talla === "string" ? x.talla : null,
        color: typeof x.color === "string" ? x.color : null,
        cantidad,
        precio,
      },
    ];
  });
}

/**
 * Unidades apartadas de cada producto por los pedidos nuevos que no han vencido.
 * excluir: el pedido que se está cobrando (lo suyo no le estorba a sí mismo).
 */
export function apartadosPorProducto(
  pedidos: { id: string; estado: string; apartadoHasta: Date; lineas: unknown }[],
  ahora: Date,
  excluir?: string | null,
) {
  const mapa = new Map<string, number>();
  for (const p of pedidos) {
    if (p.id === excluir || estadoVisible(p, ahora) !== "nuevo") continue;
    for (const l of leerLineas(p.lineas)) mapa.set(l.productoId, (mapa.get(l.productoId) ?? 0) + l.cantidad);
  }
  return mapa;
}

/** "Pedido #12 (Laura)" para los mensajes de la caja. */
export function nombrePedido(p: { numero: number; cliente?: string | null }) {
  return `Pedido #${p.numero}${p.cliente ? ` (${p.cliente.split(" ")[0]})` : ""}`;
}
