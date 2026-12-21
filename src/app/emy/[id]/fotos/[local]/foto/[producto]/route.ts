import { fotoProductoLocal } from "@/lib/datos/emy";
import { obtenerSuperadmin } from "@/lib/sesion";

/** Foto de un producto del cliente vista desde /emy (la de /api/productos pide la sesión del cliente). */
export async function GET(_: Request, { params }: RouteContext<"/emy/[id]/fotos/[local]/foto/[producto]">) {
  const ce = await obtenerSuperadmin();
  const { id, local, producto } = await params;
  const foto = await fotoProductoLocal(ce, id, local, producto);
  if (!foto) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(foto.bytes), {
    headers: {
      "Content-Type": foto.tipo,
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
