import type { Rol } from "@/generated/prisma/enums";
import { AccesoDenegado } from "./datos/alcance";
import type { Contexto } from "./datos/contexto";

/** Administrador y socio gestionan; el cajero solo consulta y vende. */
export function puedeGestionar(ctx: Pick<Contexto, "rol">) {
  return ctx.rol === "ADMINISTRADOR" || ctx.rol === "SOCIO";
}

/** El cajero nunca ve costos, márgenes ni utilidades. */
export function puedeVerCostos(ctx: Pick<Contexto, "rol">) {
  return puedeGestionar(ctx);
}

export function exigirRol(ctx: Pick<Contexto, "rol">, roles: Rol[]) {
  if (!roles.includes(ctx.rol)) throw new AccesoDenegado("tu rol no permite esta acción");
}

/**
 * Crear y editar productos: quien gestiona, o un cajero al que el administrador le dio
 * el permiso "Puede crear productos". Ese cajero sigue sin ver ni cambiar costos.
 */
export function puedeEditarProductos(ctx: Pick<Contexto, "rol" | "puedeCrearProductos">) {
  return puedeGestionar(ctx) || (ctx.rol === "CAJERO" && ctx.puedeCrearProductos);
}

/**
 * Escribir el precio de compra (costo) al crear o editar productos: quien ve costos, o un
 * cajero que crea productos y tiene además el permiso "Puede poner el precio de compra".
 * Ese cajero sigue sin ver reportes, utilidades ni el costo en las demás pantallas.
 */
export function puedeEscribirCostos(ctx: Pick<Contexto, "rol" | "puedeCrearProductos" | "puedePonerCostos">) {
  return puedeVerCostos(ctx) || (ctx.rol === "CAJERO" && ctx.puedeCrearProductos && ctx.puedePonerCostos);
}

export function exigirEdicionProductos(ctx: Pick<Contexto, "rol" | "puedeCrearProductos">) {
  if (!puedeEditarProductos(ctx)) throw new AccesoDenegado("no tienes permiso para crear o editar productos");
}

/**
 * Anotar gastos que salen de la caja: quien gestiona, o un cajero con el permiso
 * "Puede registrar gastos". El cajero solo anota gastos en efectivo de hoy y no ve reportes.
 */
export function puedeAnotarGastos(ctx: Pick<Contexto, "rol" | "puedeRegistrarGastos">) {
  return puedeGestionar(ctx) || (ctx.rol === "CAJERO" && ctx.puedeRegistrarGastos);
}

export function exigirGestion(ctx: Pick<Contexto, "rol">) {
  exigirRol(ctx, ["ADMINISTRADOR", "SOCIO"]);
}
