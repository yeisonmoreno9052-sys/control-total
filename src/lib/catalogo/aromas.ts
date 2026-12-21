// Color de muestra de un aroma para el catálogo ("Mango Pop" → amarillo mango).
// Se adivina por palabras del nombre; si no hay pista, sale un tono suave fijo para ese nombre.
// Sin base de datos: se prueba solo.

const PISTAS: [RegExp, string][] = [
  [/mango|vainilla|piña|pina|amarill/, "#f2c14e"],
  [/golden|dorad|oro|pearl|perla/, "#d4ab5c"],
  [/boomberry|frutos rojos|fresa|sand[ií]a|cereza|rojo|bombombun/, "#d8324f"],
  [/euphoria|rosa|rosas|cerezo|chiffon|bombshell|pink|seduction/, "#e78ac0"],
  [/tropical|naranja|maracuy[aá]|explosi[oó]n|durazno|hamamelis/, "#f08a3c"],
  [/green|kiwi|aloe|pera|t[eé] verde|aguacate|verde/, "#8fd16a"],
  [/lirio|blanco|coco|almendra|crema|leche/, "#f1ebe0"],
  [/chocolate|caf[eé]|cacao|canela/, "#8a5a3c"],
  [/mora|lila|celestial|lavanda|niacinamida|morad/, "#b48ad8"],
  [/hialur[oó]nico|agua|azul|oc[eé]ano|marin/, "#69c7d9"],
  [/vitamina c|c[ií]tric|lim[oó]n/, "#f7a541"],
];

const SUAVES = ["#e9c9c0", "#d9b6c9", "#c9d4b8", "#e6d2a8", "#c6c3de", "#f0c7a8"];

export function colorAroma(nombre: string): string {
  const n = nombre.toLowerCase();
  for (const [re, color] of PISTAS) if (re.test(n)) return color;
  let h = 0;
  for (const ch of n) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return SUAVES[h % SUAVES.length];
}
