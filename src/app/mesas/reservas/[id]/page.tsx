import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { configMesas, usaMesas } from "@/lib/datos/mesas";
import { reservasDelDia, verReserva } from "@/lib/datos/reservas";
import { diaEnBogota } from "@/lib/formato";
import { obtenerContextoMesas } from "@/lib/sesion";
import { FormularioReserva } from "../formulario";

export const metadata: Metadata = { title: "Reserva · Control Total" };

export default async function EditarReserva({ params }: PageProps<"/mesas/reservas/[id]">) {
  const ctx = await obtenerContextoMesas();
  if (!ctx.negocioActivoId || !(await usaMesas(ctx, ctx.negocioActivoId))) return null;
  const { id } = await params;
  const reserva = await verReserva(ctx, ctx.negocioActivoId, id.slice(0, 40));
  if (!reserva) notFound();
  const [config, datos] = await Promise.all([configMesas(ctx, ctx.negocioActivoId), reservasDelDia(ctx, ctx.negocioActivoId, reserva.dia)]);
  return <FormularioReserva inicial={reserva} dia={reserva.dia} hoy={diaEnBogota()} zonas={datos.zonas} local={config.nombre} />;
}
