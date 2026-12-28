// Cómo se llama "la talla" en cada negocio. En ropa y calzado es la talla; en una tienda de
// belleza es el aroma o el tamaño. Con esto el catálogo y la app hablan como el negocio:
// "Escoge tu aroma" en vez de "Escoge tu talla", "producto" en vez de "prenda".

export const PALABRAS_TALLA = ["Talla", "Aroma", "Tamaño", "Tono", "Presentación"] as const;
export type PalabraTalla = (typeof PALABRAS_TALLA)[number];

export function esPalabraTalla(valor: unknown): valor is PalabraTalla {
  return PALABRAS_TALLA.includes(valor as PalabraTalla);
}

export type Palabras = {
  /** "Talla", "Aroma"… (para títulos). */
  talla: string;
  /** "talla", "aroma"… (dentro de una frase). */
  tallaMin: string;
  /** "tallas", "aromas"… */
  tallas: string;
  /** Artículo de la talla: "la talla", "el aroma". */
  laTalla: "la" | "el";
  /** Lo que se vende: "prenda" (ropa) o "producto" (todo lo demás). */
  cosa: string;
  cosas: string;
  /** Artículo de la cosa: "la prenda", "el producto". */
  laCosa: "la" | "el";
  /** Para concordar: "esta prenda" / "este producto", "agotada" / "agotado". */
  esta: "esta" | "este";
  o: "a" | "o";
  /** Restaurante: el catálogo es la carta ("Nuestra carta", "Busca un plato o bebida"). */
  carta: boolean;
};

export function palabrasDe(palabra: string | null | undefined, restaurante = false): Palabras {
  const p: PalabraTalla = esPalabraTalla(palabra) ? palabra : "Talla";
  const femenina = p === "Talla" || p === "Presentación";
  const ropa = p === "Talla" && !restaurante;
  const plural = p === "Presentación" ? "presentaciones" : `${p.toLowerCase()}s`;
  return {
    talla: p,
    tallaMin: p.toLowerCase(),
    tallas: plural,
    laTalla: femenina ? "la" : "el",
    cosa: ropa ? "prenda" : "producto",
    cosas: ropa ? "prendas" : "productos",
    laCosa: ropa ? "la" : "el",
    esta: ropa ? "esta" : "este",
    o: ropa ? "a" : "o",
    carta: restaurante,
  };
}

/** Las palabras de una tienda de ropa (lo de siempre). */
export const PALABRAS_ROPA = palabrasDe("Talla");
