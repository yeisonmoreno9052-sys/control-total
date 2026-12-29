import type { Metadata } from "next";
import { EncabezadoPagina } from "@/components/layout/encabezado-pagina";
import { SinPermiso } from "@/components/layout/sin-permiso";
import { obtenerEmpresa } from "@/lib/datos/empresa";
import { cuentasDelNegocio, obtenerDatosNegocio, obtenerPreferenciasVenta } from "@/lib/datos/negocios";
import { puedeGestionar } from "@/lib/permisos";
import { obtenerContexto } from "@/lib/sesion";
import { FormularioCuentas, FormularioLogo, FormularioNegocio, FormularioPreferenciasVenta } from "./formularios";
import { PestanasConfiguracion } from "./pestanas";

export const metadata: Metadata = { title: "Configuración · Control Total" };

export default async function Configuracion() {
  const ctx = await obtenerContexto();
  if (!puedeGestionar(ctx)) return <SinPermiso />;
  const [negocio, preferencias, empresa, cuentas] = await Promise.all([
    ctx.negocioActivoId ? obtenerDatosNegocio(ctx, ctx.negocioActivoId) : null,
    ctx.negocioActivoId ? obtenerPreferenciasVenta(ctx, ctx.negocioActivoId) : null,
    obtenerEmpresa(ctx),
    ctx.negocioActivoId ? cuentasDelNegocio(ctx, ctx.negocioActivoId) : [],
  ]);

  return (
    <div className="space-y-8">
      <div>
        <EncabezadoPagina titulo="Configuración" />
        <PestanasConfiguracion activa="/configuracion" rol={ctx.rol} />
      </div>
      {negocio && (
        <section className="space-y-4 rounded-2xl border p-5 md:p-6 bg-card shadow-suave">
          <div>
            <h2 className="text-lg font-semibold">Datos de {negocio.nombre}</h2>
            <p className="text-sm text-muted-foreground">
              Salen en el recibo. Cada negocio tiene los suyos; para el otro local, cámbialo arriba.
            </p>
          </div>
          <FormularioNegocio key={negocio.id} negocio={negocio} />
        </section>
      )}
      {negocio && preferencias && (
        <section className="space-y-4 rounded-2xl border p-5 md:p-6 bg-card shadow-suave">
          <div>
            <h2 className="text-lg font-semibold">Cómo vende {negocio.nombre}</h2>
            <p className="text-sm text-muted-foreground">El IVA con el que nacen los productos y cómo se ve la caja.</p>
          </div>
          <FormularioPreferenciasVenta key={negocio.id} preferencias={preferencias} />
        </section>
      )}
      {negocio && (
        <section id="cuentas" className="space-y-4 rounded-2xl border p-5 md:p-6 bg-card shadow-suave">
          <div>
            <h2 className="text-lg font-semibold">Cuentas para transferencias</h2>
            <p className="text-sm text-muted-foreground">
              Al cobrar con transferencia, la cajera toca a cuál cuenta llegó. Después las ves por cuenta en Caja → Transferencias.
              También salen en el catálogo en línea.
            </p>
          </div>
          <FormularioCuentas key={`${negocio.id}-${JSON.stringify(cuentas)}`} cuentas={cuentas} />
        </section>
      )}
      {ctx.rol === "ADMINISTRADOR" && (
        <section className="space-y-4 rounded-2xl border p-5 md:p-6 bg-card shadow-suave">
          <div>
            <h2 className="text-lg font-semibold">Logo de {empresa?.nombre}</h2>
            <p className="text-sm text-muted-foreground">Es el mismo para todos los negocios.</p>
          </div>
          <FormularioLogo logoUrl={empresa?.logoUrl ?? null} />
        </section>
      )}
    </div>
  );
}
