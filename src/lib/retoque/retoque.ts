// Solo en el navegador: retoque de las fotos del catálogo.
//
// Deja la foto real (sin recortar la prenda ni cambiar el fondo): arregla la luz, la deja
// un poco más nítida y la encuadra completa en el formato del catálogo (4:5). Si a la foto
// le sobra espacio a los lados, se rellena con la misma foto difuminada, como en las
// tiendas en línea. Las cuentas están en ./mejora (con pruebas).
import { reducirPorMitades } from "@/lib/achicar-foto";
import { aGris, revisarGris, type Revision } from "./calidad";
import { SALIDA, encuadrar, mejorarPixeles } from "./mejora";

const PESO_MAXIMO = 380 * 1024;

function lienzo(ancho: number, alto: number) {
  const c = document.createElement("canvas");
  c.width = ancho;
  c.height = alto;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Sin canvas");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  return { c, ctx };
}

/** ¿Quedó oscura o borrosa? */
export function revisarFoto(imagen: ImageBitmap): Revision {
  const ancho = 256;
  const alto = Math.max(1, Math.round((imagen.height * ancho) / imagen.width));
  const { ctx } = lienzo(ancho, alto);
  ctx.drawImage(imagen, 0, 0, ancho, alto);
  return revisarGris(aGris(ctx.getImageData(0, 0, ancho, alto).data, ancho, alto), ancho, alto);
}

/** Retoca la foto. Devuelve null solo si el navegador no pudo hacerla. */
export async function retocarFoto(imagen: ImageBitmap): Promise<Blob | null> {
  const caja = encuadrar(imagen.width, imagen.height);
  const { c: salida, ctx } = lienzo(SALIDA.ancho, SALIDA.alto);

  if (caja.bandas) {
    // Fondo: la misma foto llenando el cuadro, muy difuminada (achicada a casi nada y
    // vuelta a agrandar: funciona igual en iPhone, que no tiene filtros de canvas).
    const e = Math.max(SALIDA.ancho / imagen.width, SALIDA.alto / imagen.height);
    const mini = lienzo(24, 30);
    mini.ctx.drawImage(imagen, (imagen.width - SALIDA.ancho / e) / 2, (imagen.height - SALIDA.alto / e) / 2, SALIDA.ancho / e, SALIDA.alto / e, 0, 0, 24, 30);
    const medio = lienzo(120, 150);
    medio.ctx.drawImage(mini.c, 0, 0, 120, 150);
    ctx.drawImage(medio.c, 0, 0, SALIDA.ancho, SALIDA.alto);
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.fillRect(0, 0, SALIDA.ancho, SALIDA.alto);
  }

  // La prenda completa, achicada con cuidado (sin rayas en el jean), con luz y enfoque.
  const prenda = lienzo(caja.ancho, caja.alto);
  prenda.ctx.drawImage(reducirPorMitades(imagen, 0, 0, imagen.width, imagen.height, caja.ancho, caja.alto), 0, 0, caja.ancho, caja.alto);
  const pixeles = prenda.ctx.getImageData(0, 0, caja.ancho, caja.alto);
  // Una foto pequeña que se agranda mucho se enfoca menos (si no, se ven bordes duros).
  const agrandada = caja.ancho / imagen.width;
  mejorarPixeles(pixeles.data, caja.ancho, caja.alto, agrandada > 1.4 ? 0.3 : 0.45);
  prenda.ctx.putImageData(pixeles, 0, 0);
  ctx.drawImage(prenda.c, caja.x, caja.y);

  for (const calidad of [0.88, 0.8, 0.7, 0.6]) {
    const blob = await new Promise<Blob | null>((ok) => salida.toBlob(ok, "image/webp", calidad));
    if (blob && blob.type === "image/webp" && blob.size <= PESO_MAXIMO) return blob;
    // Safari (iPhone) no hace WEBP: JPG.
    const jpg = await new Promise<Blob | null>((ok) => salida.toBlob(ok, "image/jpeg", calidad));
    if (jpg && jpg.size <= PESO_MAXIMO) return jpg;
  }
  return null;
}
