// "Arma tu caja de regalo" del catálogo: la clienta escoge de 3 a 8 productos, le sale
// descuento, escribe una dedicatoria y dice si se envía directo (sin precio) y cuándo.
// Cuentas sin base de datos: se prueban solas.
import { z } from "zod";
import { formatearFecha, formatearPesos } from "@/lib/formato";

export const MIN_REGALO = 3;
export const MAX_REGALO = 8;

/** Descuento de la caja según cuántos productos lleva (en %). */
export function descuentoRegalo(productos: number) {
  if (productos < MIN_REGALO || productos > MAX_REGALO) return 0;
  // Decisión de Laura con su proveedora (22/12/2026): 3 productos sin descuento, 4 = 5 %,
  // 5 = 7 % y el 10 % solo para la caja grande, de 6 productos en adelante.
  return productos >= 6 ? 10 : productos === 5 ? 7 : productos === 4 ? 5 : 0;
}

/** Precio por unidad con el descuento de la caja, en pesos enteros. */
export const conDescuento = (precio: number, porcentaje: number) =>
  Math.round((precio * (100 - porcentaje)) / 100);

export const esquemaRegalo = z.object({
  para: z.string().trim().max(40).default(""),
  de: z.string().trim().max(40).default(""),
  mensaje: z.string().trim().max(200).default(""),
  /** Se entrega directo a quien la recibe: la tarjeta no lleva precios. */
  sinPrecio: z.boolean().default(false),
  /** dd/mm/aaaa no: aaaa-mm-dd, del campo de fecha. Vacío = cuando esté lista. */
  fecha: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .or(z.literal(""))
    .default(""),
});

export type DatosRegalo = z.infer<typeof esquemaRegalo>;
export type RegaloGuardado = DatosRegalo & { descuento: number };

/** Lee lo guardado en el pedido sin confiar en su forma. */
export function leerRegalo(json: unknown): RegaloGuardado | null {
  if (!json || typeof json !== "object") return null;
  const r = esquemaRegalo.safeParse(json);
  if (!r.success) return null;
  const d = Number((json as Record<string, unknown>).descuento);
  return { ...r.data, descuento: Number.isFinite(d) ? d : 0 };
}

/** Las líneas del WhatsApp con la caja de regalo. */
export function bloqueRegalo(r: RegaloGuardado, ahorro: number): string[] {
  return [
    r.descuento > 0
      ? `🎁 *Caja de regalo* (${r.descuento}% de descuento${ahorro > 0 ? `, ahorras ${formatearPesos(ahorro)}` : ""})`
      : "🎁 *Caja de regalo*",
    r.para ? `Para: *${r.para}*` : null,
    r.de ? `De: *${r.de}*` : null,
    r.mensaje ? `Dedicatoria: "${r.mensaje}"` : null,
    r.fecha
      ? `Entregar el: *${formatearFecha(new Date(`${r.fecha}T12:00:00-05:00`))}*`
      : null,
    r.sinPrecio
      ? "Va directo a quien la recibe: *sin precios* en la tarjeta."
      : null,
  ].filter((x): x is string => x !== null);
}

/** El final del WhatsApp de una caja: la tarjeta y luego entrega y pago (o la pregunta de siempre). */
export function cierreConRegalo(
  r: RegaloGuardado,
  ahorro: number,
  cierre: string[],
): string[] {
  return [
    ...bloqueRegalo(r, ahorro),
    "",
    ...(cierre.length ? cierre : ["¿Está todo disponible?"]),
  ];
}

/** Cuánto se ahorra la clienta con el descuento de la caja. */
export function ahorroRegalo(
  lineas: { precio: number; cantidad: number }[],
  porcentaje: number,
) {
  return lineas.reduce(
    (s, l) => s + (l.precio - conDescuento(l.precio, porcentaje)) * l.cantidad,
    0,
  );
}
