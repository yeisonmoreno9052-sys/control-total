import { fotoIdeaPublica } from "@/lib/datos/ideas-caja";
import { tiendaDe } from "../../tienda";

/** Foto de una idea de caja de regalo. La dirección lleva ?v=… y cambia si la idea cambia. */
export async function GET(_: Request, { params }: RouteContext<"/c/[slug]/idea/[id]">) {
  const { slug, id } = await params;
  const tienda = await tiendaDe(slug);
  const foto = tienda ? await fotoIdeaPublica(tienda, id) : null;
  if (!foto) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(foto.bytes), {
    headers: { "Content-Type": foto.tipo, "Cache-Control": "public, max-age=604800", "X-Content-Type-Options": "nosniff" },
  });
}
