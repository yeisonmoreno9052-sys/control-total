// Sellos y "beneficios y modo de uso" de un producto, para su ficha en el catálogo en línea.
// En una prenda o producto con aromas se guardan igual en todos sus aromas/tallas/colores.
import { z } from "zod";
import { esSello, MAX_DETALLE, SELLOS } from "@/lib/catalogo/sellos";
import { exigirEdicionProductos } from "@/lib/permisos";
import { datosDe } from "./alcance";
import type { Contexto } from "./contexto";
import type { Resultado } from "./inventario";

export type FichaCatalogo = { sellos: string[]; detalle: string; bajoPedido: boolean };

const esquemaFicha = z.object({
  sellos: z.array(z.string()).max(SELLOS.length).default([]).refine((l) => l.every(esSello), "Escoge sellos de la lista."),
  detalle: z.string().trim().max(MAX_DETALLE, `Máximo ${MAX_DETALLE} letras.`).default(""),
  bajoPedido: z.boolean().default(false),
});

export async function obtenerFichaCatalogo(ctx: Contexto, productoId: string): Promise<FichaCatalogo | null> {
  const p = await datosDe(ctx).producto.findFirst({
    where: { id: String(productoId).slice(0, 40) },
    select: { sellos: true, detalleCatalogo: true, bajoPedido: true },
  });
  return p ? { sellos: p.sellos, detalle: p.detalleCatalogo ?? "", bajoPedido: p.bajoPedido } : null;
}

export async function guardarFichaCatalogo(ctx: Contexto, productoId: string, entrada: unknown): Promise<Resultado> {
  exigirEdicionProductos(ctx);
  const r = esquemaFicha.safeParse(entrada);
  if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? "Revisa los datos." };
  const datos = datosDe(ctx);
  const p = await datos.producto.findFirst({ where: { id: String(productoId).slice(0, 40) }, select: { id: true, negocioId: true, prendaId: true } });
  if (!p) return { ok: false, error: "No encontramos ese producto." };
  // En el orden de la lista, sin repetidos.
  const sellos = SELLOS.filter((s) => r.data.sellos.includes(s));
  await datos.producto.updateMany({
    where: p.prendaId ? { prendaId: p.prendaId, negocioId: p.negocioId } : { id: p.id },
    data: { sellos, detalleCatalogo: r.data.detalle || null, bajoPedido: r.data.bajoPedido },
  });
  return { ok: true, id: p.id };
}
