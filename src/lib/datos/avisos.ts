// Celulares de cada usuario que reciben avisos de venta. Ver avisos-venta.ts.
import { puedeGestionar } from "@/lib/permisos";
import { AccesoDenegado, datosDe } from "./alcance";
import { prisma } from "./cliente";
import type { Contexto } from "./contexto";

export type DatosSuscripcion = { endpoint: string; keys: { p256dh: string; auth: string } };

function exigirGestion(ctx: Contexto) {
  if (!puedeGestionar(ctx)) throw new AccesoDenegado("los avisos de venta son para administradores y socios");
}

const endpointValido = (url: string) => {
  try {
    return new URL(url).protocol === "https:" && url.length <= 1000;
  } catch {
    return false;
  }
};

export async function guardarSuscripcion(ctx: Contexto, s: DatosSuscripcion) {
  exigirGestion(ctx);
  if (!endpointValido(s.endpoint) || !s.keys.p256dh || !s.keys.auth) throw new Error("Suscripción no válida");
  const datos = { p256dh: s.keys.p256dh.slice(0, 200), auth: s.keys.auth.slice(0, 100) };
  // El mismo celular pudo estar con otro usuario: queda de quien lo activó ahora.
  await prisma.suscripcionAviso.deleteMany({ where: { endpoint: s.endpoint } });
  await datosDe(ctx).suscripcionAviso.create({ data: { endpoint: s.endpoint, ...datos } as never });
}

export async function quitarSuscripcion(ctx: Contexto, endpoint: string) {
  await datosDe(ctx).suscripcionAviso.deleteMany({ where: { endpoint } });
}

export async function tengoSuscripcion(ctx: Contexto, endpoint: string) {
  return (await datosDe(ctx).suscripcionAviso.count({ where: { endpoint } })) > 0;
}
