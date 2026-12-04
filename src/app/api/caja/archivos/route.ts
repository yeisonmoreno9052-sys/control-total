import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { connection } from "next/server";
import { obtenerContexto } from "@/lib/sesion";

/**
 * Lista de archivos de la aplicación (programas, estilos y letras) que el service worker
 * (public/sw.js) guarda para que la caja funcione sin internet. Antes solo se guardaban los
 * que aparecían en el HTML de la caja, y faltaban los que la caja carga después (la caja
 * misma, los diálogos, el lector de códigos): sin internet salía "Algo salió mal".
 * Pide sesión como toda ruta del sistema (el service worker la manda sola).
 */
const EXTENSIONES = new Set([".js", ".css", ".woff2"]);

async function archivosEn(carpeta: string, base: string): Promise<string[]> {
  const entradas = await readdir(carpeta, { withFileTypes: true }).catch(() => []);
  const listas = await Promise.all(
    entradas.map((e) => {
      const ruta = path.join(carpeta, e.name);
      if (e.isDirectory()) return archivosEn(ruta, `${base}/${e.name}`);
      return EXTENSIONES.has(path.extname(e.name)) ? [`${base}/${e.name}`] : [];
    }),
  );
  return listas.flat();
}

export async function GET() {
  await connection(); // se lee al momento: cambia con cada versión publicada
  await obtenerContexto();
  const next = path.join(process.cwd(), ".next");
  const version = (await readFile(path.join(next, "BUILD_ID"), "utf8").catch(() => "")).trim();
  const archivos = await archivosEn(path.join(next, "static"), "/_next/static");
  return Response.json({ version, archivos }, { headers: { "Cache-Control": "no-store" } });
}
