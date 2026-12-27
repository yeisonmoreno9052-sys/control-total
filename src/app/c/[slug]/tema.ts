import type { CSSProperties } from "react";
import type { Paleta } from "@/lib/paletas";

/** Colores del catálogo según la paleta de la empresa. El catálogo siempre va en modo claro. */
const TEMAS: Record<Paleta, Record<string, string>> = {
  dorado: { noche: "#0d0c0b", acento: "#b08a45", acentoClaro: "#e6cf9c", suave: "#efe9e0", fondo: "#f7f2ea", borde: "#e7dccb", tinta: "#16130f", gris: "#857c70" },
  indigo: { noche: "#111633", acento: "#4f46e5", acentoClaro: "#c7c4ff", suave: "#eceafd", fondo: "#f4f5fb", borde: "#dfe1ef", tinta: "#141729", gris: "#6b6f85" },
  rosa: { noche: "#3d1424", acento: "#7d1d3f", acentoClaro: "#f3c3b5", suave: "#f8e3dc", fondo: "#fff6f2", borde: "#f0d6cc", tinta: "#3b1d24", gris: "#8f7471" },
  salvia: { noche: "#1d2b24", acento: "#4a7358", acentoClaro: "#b9cfae", suave: "#e6eee5", fondo: "#f2f3ec", borde: "#dde2d6", tinta: "#253029", gris: "#66706a" },
  cafe: { noche: "#2a1a12", acento: "#9a5b22", acentoClaro: "#f0c58f", suave: "#f6ebdd", fondo: "#faf5ee", borde: "#e8dccb", tinta: "#22160f", gris: "#7c6a5c" },
};

export function estiloTema(paleta: Paleta): CSSProperties {
  const t = TEMAS[paleta] ?? TEMAS.indigo;
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [`--ct-${k}`, v])) as CSSProperties;
}

export function colorNoche(paleta: Paleta) {
  return (TEMAS[paleta] ?? TEMAS.indigo).noche;
}
