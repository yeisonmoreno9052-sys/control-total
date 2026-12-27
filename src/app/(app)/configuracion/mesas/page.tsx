import type { Metadata } from "next";
import { EncabezadoPagina } from "@/components/layout/encabezado-pagina";
import { SinPermiso } from "@/components/layout/sin-permiso";
import { categoriasConDestino, configMesas, listarMesasConfig } from "@/lib/datos/mesas";
import { puedeGestionar } from "@/lib/permisos";
import { obtenerContexto } from "@/lib/sesion";
import { PestanasConfiguracion } from "../pestanas";
import { ConfigMesas } from "./config-mesas";

export const metadata: Metadata = { title: "Mesas · Control Total" };

export default async function MesasConfig() {
  const ctx = await obtenerContexto();
  if (!puedeGestionar(ctx) || !ctx.negocioActivoId) return <SinPermiso />;
  const [config, mesas, categorias] = await Promise.all([
    configMesas(ctx, ctx.negocioActivoId),
    listarMesasConfig(ctx, ctx.negocioActivoId),
    categoriasConDestino(ctx, ctx.negocioActivoId),
  ]);
  return (
    <div className="space-y-8">
      <div>
        <EncabezadoPagina titulo="Configuración" />
        <PestanasConfiguracion activa="/configuracion/mesas" rol={ctx.rol} />
      </div>
      <ConfigMesas key={ctx.negocioActivoId} config={config} mesas={mesas} categorias={categorias} />
    </div>
  );
}
