import type { Metadata } from "next";
import { configMesas, usaMesas } from "@/lib/datos/mesas";
import { reservasDelDia } from "@/lib/datos/reservas";
import { diaEnBogota } from "@/lib/formato";
import { obtenerContextoMesas } from "@/lib/sesion";
import { ListaReservas } from "./lista";

export const metadata: Metadata = { title: "Reservas · Control Total" };

export default async function Reservas({ searchParams }: PageProps<"/mesas/reservas">) {
  const ctx = await obtenerContextoMesas();
  if (!ctx.negocioActivoId || !(await usaMesas(ctx, ctx.negocioActivoId))) return null;
  const sp = await searchParams;
  const dia = typeof sp.dia === "string" ? sp.dia.slice(0, 10) : diaEnBogota();
  const [datos, config] = await Promise.all([reservasDelDia(ctx, ctx.negocioActivoId, dia), configMesas(ctx, ctx.negocioActivoId)]);
  return <ListaReservas datos={datos} hoy={diaEnBogota()} local={config.nombre} />;
}
