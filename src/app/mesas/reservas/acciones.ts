"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  cambiarEstadoReserva,
  guardarReserva,
  marcarAvisoReserva,
  mesasParaReservar,
  type EntradaReserva,
} from "@/lib/datos/reservas";
import { obtenerContextoMesas } from "@/lib/sesion";

const id = z.string().min(1).max(40);

async function contextoReservas() {
  const ctx = await obtenerContextoMesas();
  if (!ctx.negocioActivoId) throw new Error("Sin negocio");
  return { ctx, negocioId: ctx.negocioActivoId };
}

function refrescar() {
  revalidatePath("/mesas/reservas");
  revalidatePath("/mesas");
  revalidatePath("/panel");
}

export async function guardarReservaAccion(entrada: EntradaReserva, reservaId: string | null) {
  const { ctx, negocioId } = await contextoReservas();
  const r = await guardarReserva(ctx, negocioId, entrada, reservaId ? id.parse(reservaId) : null);
  if (r.ok) refrescar();
  return r;
}

export async function estadoReservaAccion(reservaId: string, estado: string) {
  const { ctx, negocioId } = await contextoReservas();
  const r = await cambiarEstadoReserva(ctx, negocioId, id.parse(reservaId), z.string().max(20).parse(estado));
  if (r.ok) refrescar();
  return r;
}

export async function avisoReservaAccion(reservaId: string, tipo: string) {
  const { ctx, negocioId } = await contextoReservas();
  const t = z.enum(["confirmacion", "recordatorio"]).parse(tipo);
  const r = await marcarAvisoReserva(ctx, negocioId, id.parse(reservaId), t);
  if (r.ok) revalidatePath("/mesas/reservas");
  return r;
}

export async function mesasLibresAccion(dia: string, hora: string, reservaId: string | null) {
  const { ctx, negocioId } = await contextoReservas();
  return mesasParaReservar(ctx, negocioId, z.string().max(10).parse(dia), z.string().max(5).parse(hora), reservaId ? id.parse(reservaId) : null);
}
