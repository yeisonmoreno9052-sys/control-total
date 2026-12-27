import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cartaDeMesas, cuentaDeMesa, tableroMesas, usaMesas } from "@/lib/datos/mesas";
import { obtenerContextoMesas } from "@/lib/sesion";
import { CuentaCliente as CuentaMesa } from "../cliente";

export const metadata: Metadata = { title: "Mesa · Control Total" };

export default async function Mesa({ params }: PageProps<"/mesas/[id]">) {
  const ctx = await obtenerContextoMesas();
  if (!ctx.negocioActivoId || !(await usaMesas(ctx, ctx.negocioActivoId))) return null;
  const { id } = await params;
  const vista = await cuentaDeMesa(ctx, id.slice(0, 40));
  if (!vista) notFound();
  const [carta, mesas] = await Promise.all([cartaDeMesas(ctx, ctx.negocioActivoId), tableroMesas(ctx, ctx.negocioActivoId)]);
  return (
    <CuentaMesa
      key={vista.mesa.id}
      inicial={vista}
      carta={carta}
      libres={mesas.filter((m) => !m.cuenta && m.id !== vista.mesa.id).map((m) => ({ id: m.id, numero: m.numero, zona: m.zona }))}
      puedeCobrar={ctx.rol !== "MESERO"}
    />
  );
}
