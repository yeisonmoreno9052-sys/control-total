import { crearPedido, huellaDe } from "@/lib/datos/pedidos";
import { tiendaDe } from "../tienda";

/** Guarda el pedido de la bolsa y devuelve su número. Body: { lineas: [{ productoId, cantidad }], cliente? } */
export async function POST(req: Request, { params }: RouteContext<"/c/[slug]/pedido">) {
  const tienda = await tiendaDe((await params).slug);
  if (!tienda) return Response.json({ ok: false, error: "Este catálogo no está disponible." }, { status: 404 });
  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse((await req.text()).slice(0, 8000));
  } catch {
    return Response.json({ ok: false, error: "Revisa tu pedido." }, { status: 400 });
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip");
  const resultado = await crearPedido(tienda, cuerpo, huellaDe(ip ?? null, req.headers.get("user-agent")));
  return Response.json(resultado, { status: resultado.ok ? 200 : 400 });
}
