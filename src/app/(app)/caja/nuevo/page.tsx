import type { Metadata } from "next";
import { EncabezadoPagina } from "@/components/layout/encabezado-pagina";
import { SinPermiso } from "@/components/layout/sin-permiso";
import { usaMesas } from "@/lib/datos/mesas";
import { categoriasParaFormulario } from "@/lib/datos/movimientos-caja";
import { diaEnBogota } from "@/lib/formato";
import { exigirModulo } from "@/lib/modulos";
import { puedeGestionar } from "@/lib/permisos";
import { obtenerContexto } from "@/lib/sesion";
import { FormularioMovimiento } from "./formulario";

export const metadata: Metadata = { title: "Registrar · Caja · Control Total" };

export default async function NuevoMovimiento({ searchParams }: PageProps<"/caja/nuevo">) {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "CAJA");
  if (!puedeGestionar(ctx) || !ctx.negocioActivoId) return <SinPermiso />;
  const tipo = (await searchParams).tipo === "ingreso" ? "INGRESO" : "EGRESO";
  const categorias = categoriasParaFormulario(tipo, await usaMesas(ctx, ctx.negocioActivoId));
  return (
    <div>
      <EncabezadoPagina
        titulo={tipo === "EGRESO" ? "Registrar egreso" : "Registrar ingreso"}
        subtitulo={tipo === "EGRESO" ? "Nómina, arriendo, servicios, retiros…" : "Plata que entra y no es una venta."}
        volver={{ href: "/caja", texto: "Caja" }}
      />
      <FormularioMovimiento tipo={tipo} categorias={categorias} hoy={diaEnBogota()} />
    </div>
  );
}
