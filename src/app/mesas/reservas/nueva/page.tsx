import type { Metadata } from "next";
import { configMesas, usaMesas } from "@/lib/datos/mesas";
import { reservasDelDia } from "@/lib/datos/reservas";
import { diaEnBogota } from "@/lib/formato";
import { esDia } from "@/lib/reportes/periodos";
import { obtenerContextoMesas } from "@/lib/sesion";
import { FormularioReserva } from "../formulario";

export const metadata: Metadata = { title: "Nueva reserva · Control Total" };

export default async function NuevaReserva({ searchParams }: PageProps<"/mesas/reservas/nueva">) {
  const ctx = await obtenerContextoMesas();
  if (!ctx.negocioActivoId || !(await usaMesas(ctx, ctx.negocioActivoId))) return null;
  const sp = await searchParams;
  const hoy = diaEnBogota();
  const dia = typeof sp.dia === "string" && esDia(sp.dia) && sp.dia >= hoy ? sp.dia : hoy;
  const [config, datos] = await Promise.all([configMesas(ctx, ctx.negocioActivoId), reservasDelDia(ctx, ctx.negocioActivoId, dia)]);
  return <FormularioReserva inicial={null} dia={dia} hoy={hoy} zonas={datos.zonas} local={config.nombre} />;
}
