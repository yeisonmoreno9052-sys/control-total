// Cuentas del retoque de fotos del catálogo (sin navegador, así se prueban solas).
//
// El retoque NO recorta la prenda ni cambia el fondo: deja la foto real, le arregla la luz,
// la deja un poco más nítida y la encuadra completa en el formato del catálogo (4 de ancho
// por 5 de alto). Así nunca deforma la prenda ni deja bordes raros.

/** Tamaño de la foto final: el mismo formato 4:5 con que el catálogo muestra las fotos. */
export const SALIDA = { ancho: 1000, alto: 1250 };

/**
 * Tabla de luz (0 a 255 → 0 a 255) a partir del brillo de muchos puntos de la foto.
 * Estira el rango (blancos más blancos, negros más negros) sin exagerar y, si la foto
 * quedó oscura, levanta los tonos medios.
 */
export function curvaDeLuz(luces: ArrayLike<number>): Uint8Array {
  const orden = Float32Array.from(luces).sort();
  const n = orden.length;
  const tabla = new Uint8Array(256);
  if (!n) {
    for (let v = 0; v < 256; v++) tabla[v] = v;
    return tabla;
  }
  // Los negros solo se bajan si la foto quedó lechosa (sin negros de verdad): bajarlos en una
  // foto normal oscurece los tonos medios y el jean se ve más oscuro de lo que es.
  const negro = orden[Math.floor(n * 0.01)];
  const bajo = negro > 25 ? Math.min(negro, 60) : 0;
  const alto = Math.max(orden[Math.min(n - 1, Math.floor(n * 0.99))], 190);
  let suma = 0;
  for (let i = 0; i < n; i++) suma += orden[i];
  const media = suma / n;
  // El brillo promedio no baja al estirar (si no, el jean queda más oscuro de lo que es):
  // queda igual o un poquito más claro, y una foto oscura se aclara bastante más.
  const objetivo = Math.min(0.62, (media < 115 ? media + 0.5 * (115 - media) : media * 1.04) / 255);
  const medioEstirado = Math.min(0.99, Math.max(0.01, (media - bajo) / Math.max(1, alto - bajo)));
  const gamma = Math.min(1.3, Math.max(0.6, Math.log(objetivo) / Math.log(medioEstirado)));
  for (let v = 0; v < 256; v++) {
    const estirado = Math.min(1, Math.max(0, (v - bajo) / Math.max(1, alto - bajo)));
    const curvado = Math.pow(estirado, gamma) * 255;
    // Mitad del cambio: mejora sin que se note "editada".
    tabla[v] = Math.round(Math.min(255, Math.max(0, v + 0.6 * (curvado - v))));
  }
  return tabla;
}

/**
 * Dónde va la foto dentro del cuadro final, completa y centrada, sin recortar.
 * `bandas` dice si sobran franjas a los lados o arriba/abajo (se rellenan con la misma
 * foto difuminada). Si la foto ya tiene casi la forma del cuadro (2 % o menos), se estira
 * ese poquito para llenarlo y no deja bandas finitas.
 */
export function encuadrar(ancho: number, alto: number, cuadro = SALIDA) {
  const forma = ancho / alto;
  const formaCuadro = cuadro.ancho / cuadro.alto;
  if (Math.abs(forma / formaCuadro - 1) <= 0.02) return { x: 0, y: 0, ancho: cuadro.ancho, alto: cuadro.alto, bandas: false };
  const e = Math.min(cuadro.ancho / ancho, cuadro.alto / alto);
  const w = Math.round(ancho * e);
  const h = Math.round(alto * e);
  return { x: Math.round((cuadro.ancho - w) / 2), y: Math.round((cuadro.alto - h) / 2), ancho: w, alto: h, bandas: true };
}

/**
 * Arregla la luz, aviva un poco el color y enfoca (máscara de enfoque suave), sobre los
 * píxeles RGBA de la foto. Cambia `rgba` en su lugar.
 */
export function mejorarPixeles(rgba: Uint8ClampedArray, ancho: number, alto: number, enfoque = 0.45) {
  // 1. Luz: se mide sobre unos 40.000 puntos repartidos.
  const paso = Math.max(1, Math.floor((ancho * alto) / 40000));
  const luces: number[] = [];
  for (let i = 0; i < ancho * alto; i += paso) {
    const j = i * 4;
    luces.push(0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2]);
  }
  const tabla = curvaDeLuz(luces);

  // 2. Luz + un 8 % más de color (sin pasarse en lo que ya es muy vivo).
  for (let j = 0; j < rgba.length; j += 4) {
    const r = tabla[rgba[j]];
    const g = tabla[rgba[j + 1]];
    const b = tabla[rgba[j + 2]];
    const gris = 0.299 * r + 0.587 * g + 0.114 * b;
    const viveza = 1 + 0.08 * (1 - (Math.max(r, g, b) - Math.min(r, g, b)) / 255);
    rgba[j] = gris + (r - gris) * viveza;
    rgba[j + 1] = gris + (g - gris) * viveza;
    rgba[j + 2] = gris + (b - gris) * viveza;
  }

  // 3. Enfoque: la foto menos su versión borrosa (cruz de 5 puntos), sumado con suavidad.
  if (enfoque <= 0 || ancho < 3 || alto < 3) return;
  const copia = rgba.slice();
  const fila = ancho * 4;
  for (let y = 1; y < alto - 1; y++) {
    for (let x = 1; x < ancho - 1; x++) {
      const j = y * fila + x * 4;
      for (let c = 0; c < 3; c++) {
        const k = j + c;
        const borroso = (copia[k] * 4 + copia[k - 4] + copia[k + 4] + copia[k - fila] + copia[k + fila]) / 8;
        const diferencia = copia[k] - borroso;
        // Diferencias pequeñas (grano, ruido) no se enfocan.
        if (Math.abs(diferencia) > 2) rgba[k] = copia[k] + enfoque * diferencia * 2;
      }
    }
  }
}
