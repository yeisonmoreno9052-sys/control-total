"use server";

import { z } from "zod";
import {
  cambiarDeMesa,
  cuentaDeMesa,
  despachar,
  enviarPedido,
  esDestino,
  marcarPidioCuenta,
  pantallaPedidos,
  quitarLinea,
  tableroMesas,
} from "@/lib/datos/mesas";
import { obtenerContextoMesas } from "@/lib/sesion";

const id = z.string().min(1).max(40);

async function contextoNegocio() {
  const ctx = await obtenerContextoMesas();
  if (!ctx.negocioActivoId) throw new Error("Sin negocio");
  return { ctx, negocioId: ctx.negocioActivoId };
}

export async function verTablero() {
  const { ctx, negocioId } = await contextoNegocio();
  return tableroMesas(ctx, negocioId);
}

export async function verCuenta(mesaId: string) {
  const ctx = await obtenerContextoMesas();
  return cuentaDeMesa(ctx, id.parse(mesaId));
}

export async function enviarAMesa(mesaId: string, lineas: { productoId: string; cantidad: string; nota?: string | null }[]) {
  const ctx = await obtenerContextoMesas();
  return enviarPedido(ctx, id.parse(mesaId), lineas);
}

export async function quitarDeMesa(lineaId: string, motivo: string) {
  const ctx = await obtenerContextoMesas();
  return quitarLinea(ctx, id.parse(lineaId), z.string().max(300).parse(motivo));
}

export async function pedirLaCuenta(cuentaId: string, pidio: boolean) {
  const ctx = await obtenerContextoMesas();
  return marcarPidioCuenta(ctx, id.parse(cuentaId), z.boolean().parse(pidio));
}

export async function pasarAMesa(cuentaId: string, mesaId: string) {
  const ctx = await obtenerContextoMesas();
  return cambiarDeMesa(ctx, id.parse(cuentaId), id.parse(mesaId));
}

export async function verPantalla(destino: string) {
  const { ctx, negocioId } = await contextoNegocio();
  if (!esDestino(destino)) throw new Error("Pantalla no válida");
  return pantallaPedidos(ctx, negocioId, destino);
}

export async function marcarDespachado(lineaIds: string[]) {
  const { ctx, negocioId } = await contextoNegocio();
  return despachar(ctx, negocioId, z.array(id).max(100).parse(lineaIds));
}
