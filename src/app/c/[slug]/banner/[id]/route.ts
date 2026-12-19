import { fotoBannerPublica } from "@/lib/datos/banners";
import { tiendaDe } from "../../tienda";

/** Foto de un banner del catálogo. La dirección lleva ?v=… y cambia si el banner cambia. */
export async function GET(_: Request, { params }: RouteContext<"/c/[slug]/banner/[id]">) {
  const { slug, id } = await params;
  const tienda = await tiendaDe(slug);
  const foto = tienda ? await fotoBannerPublica(tienda, id) : null;
  if (!foto) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(foto.bytes), {
    headers: { "Content-Type": foto.tipo, "Cache-Control": "public, max-age=604800", "X-Content-Type-Options": "nosniff" },
  });
}
