import type { Metadata } from "next";
import { ClipboardCheck } from "lucide-react";
import { EncabezadoPagina } from "@/components/layout/encabezado-pagina";
import { EstadoVacio } from "@/components/layout/estado-vacio";
import { SinPermiso } from "@/components/layout/sin-permiso";
import { armarHoja, periodoSugerido, productosParaContar } from "@/lib/datos/entregas";
import { exigirModulo } from "@/lib/modulos";
import { puedeGestionar } from "@/lib/permisos";
import { obtenerContexto } from "@/lib/sesion";
import { ConteoCliente } from "./cliente";

export const metadata: Metadata = { title: "Contar para entregar · Control Total" };

export default async function NuevaEntrega() {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "INVENTARIO");
  if (!puedeGestionar(ctx)) return <SinPermiso />;
  if (!ctx.negocioActivoId) return <EstadoVacio icono={ClipboardCheck} titulo="Sin negocio" descripcion="No tienes un negocio asignado." />;
  const negocioId = ctx.negocioActivoId;
  const periodo = await periodoSugerido(ctx, negocioId);
  const [productos, hoja] = await Promise.all([
    productosParaContar(ctx, negocioId),
    armarHoja(ctx, negocioId, periodo.desde, periodo.hasta),
  ]);

  return (
    <div className="mx-auto max-w-3xl pb-44 md:pb-28">
      <EncabezadoPagina
        titulo="Contar lo que queda"
        subtitulo="Escribe cuánto hay de verdad de cada cosa. Lo que dejes en blanco se queda como está."
        volver={{ href: "/inventario/entrega", texto: "Entregas" }}
      />
      <ConteoCliente negocioId={negocioId} productos={productos} desde={periodo.desde} hasta={periodo.hasta} hoja={hoja} />
    </div>
  );
}
