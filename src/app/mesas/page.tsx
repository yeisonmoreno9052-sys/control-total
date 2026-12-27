import type { Metadata } from "next";
import { tableroMesas, usaMesas } from "@/lib/datos/mesas";
import { obtenerContextoMesas } from "@/lib/sesion";
import { TableroCliente as Tablero } from "./cliente";

export const metadata: Metadata = { title: "Mesas · Control Total" };

export default async function Mesas() {
  const ctx = await obtenerContextoMesas();
  if (!ctx.negocioActivoId || !(await usaMesas(ctx, ctx.negocioActivoId))) return null;
  const mesas = await tableroMesas(ctx, ctx.negocioActivoId);
  return <Tablero inicial={mesas} />;
}
