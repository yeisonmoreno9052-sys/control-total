import type { Metadata } from "next";
import { esDestino, pantallaPedidos, usaMesas } from "@/lib/datos/mesas";
import { obtenerContextoMesas } from "@/lib/sesion";
import { Pantalla } from "./pantalla";

export const metadata: Metadata = { title: "Pedidos · Control Total" };

export default async function Pedidos({ searchParams }: PageProps<"/mesas/pedidos">) {
  const ctx = await obtenerContextoMesas();
  if (!ctx.negocioActivoId || !(await usaMesas(ctx, ctx.negocioActivoId))) return null;
  const { destino: d } = await searchParams;
  const destino = esDestino(d) ? d : "COCINA";
  const comandas = await pantallaPedidos(ctx, ctx.negocioActivoId, destino);
  return <Pantalla key={destino} destino={destino} inicial={comandas} />;
}
