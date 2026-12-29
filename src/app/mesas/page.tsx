import type { Metadata } from "next";
import { tableroMesas, usaMesas } from "@/lib/datos/mesas";
import { obtenerContextoMesas } from "@/lib/sesion";
import { AvisoCobrada } from "./aviso-cobrada";
import { TableroCliente as Tablero } from "./cliente";

export const metadata: Metadata = { title: "Mesas · Control Total" };

export default async function Mesas({ searchParams }: PageProps<"/mesas">) {
  const ctx = await obtenerContextoMesas();
  if (!ctx.negocioActivoId || !(await usaMesas(ctx, ctx.negocioActivoId))) return null;
  const [mesas, sp] = await Promise.all([tableroMesas(ctx, ctx.negocioActivoId), searchParams]);
  const cobrada = typeof sp.cobrada === "string" && /^\d{1,4}$/.test(sp.cobrada) ? sp.cobrada : null;
  return (
    <>
      <Tablero inicial={mesas} />
      {cobrada && <AvisoCobrada key={cobrada} mesa={cobrada} />}
    </>
  );
}
