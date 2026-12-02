// "Varios": lo que se vende sin inventario (tornillos sueltos, cositas de segunda).
// Reglas que usan tanto la caja (en el navegador) como el servidor.

export const NOMBRE_VARIOS = "Varios";
export const MAXIMO_DESCRIPCION_VARIOS = 60;
export const MAXIMO_PRECIO_VARIOS = 100_000_000;

/** "Varios: tornillos". */
export function nombreVarios(descripcion: string) {
  return `${NOMBRE_VARIOS}: ${limpiarDescripcion(descripcion)}`;
}

export function limpiarDescripcion(descripcion: string) {
  return descripcion.trim().replace(/\s+/g, " ");
}

/** Mensaje si lo que escribió el cajero no sirve; null si está bien. */
export function problemaVarios(descripcion: string | null | undefined, precio: number | null | undefined) {
  const d = limpiarDescripcion(descripcion ?? "");
  if (d.length < 2) return "Escribe qué vendiste, por ejemplo: tornillos.";
  if (d.length > MAXIMO_DESCRIPCION_VARIOS) return `Escríbelo más corto (máximo ${MAXIMO_DESCRIPCION_VARIOS} letras).`;
  if (precio === null || precio === undefined || !Number.isInteger(precio) || precio <= 0) return "Escribe el valor.";
  if (precio > MAXIMO_PRECIO_VARIOS) return "El valor es demasiado alto.";
  return null;
}
