// Sellos que se ven en la ficha del catálogo (belleza y cuidado personal sobre todo).
// Es una lista fija: así se ven parejos y nadie escribe cosas raras en la tienda.
export const SELLOS = [
  "Libre de parabenos",
  "Cruelty free",
  "Vegano",
  "Sin sulfatos",
  "Natural",
  "Hipoalergénico",
  "Hecho en Colombia",
  "Para todo tipo de piel",
] as const;

export type Sello = (typeof SELLOS)[number];

export const esSello = (v: unknown): v is Sello => (SELLOS as readonly string[]).includes(String(v));

/** Máximo de letras del texto de beneficios y modo de uso. */
export const MAX_DETALLE = 600;
