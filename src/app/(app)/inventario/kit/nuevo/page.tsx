import type { Metadata } from "next";
import { EncabezadoPagina } from "@/components/layout/encabezado-pagina";
import { SinPermiso } from "@/components/layout/sin-permiso";
import { listarCategorias } from "@/lib/datos/categorias";
import { exigirModulo } from "@/lib/modulos";
import { puedeEditarProductos } from "@/lib/permisos";
import { obtenerContexto } from "@/lib/sesion";
import { EditorKit } from "../editor-kit";

export const metadata: Metadata = { title: "Nuevo kit · Control Total" };

export default async function NuevoKit() {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "INVENTARIO");
  if (!puedeEditarProductos(ctx) || !ctx.negocioActivoId) return <SinPermiso />;
  const categorias = await listarCategorias(ctx, ctx.negocioActivoId);
  return (
    <div className="max-w-2xl">
      <EncabezadoPagina
        titulo="Nuevo kit"
        subtitulo="Se vende con su propio precio y descuenta del inventario cada cosa que trae."
        volver={{ href: "/inventario", texto: "Inventario" }}
      />
      <section className="rounded-2xl border bg-card p-4 shadow-suave md:p-6">
        <EditorKit categorias={categorias.map((c) => ({ id: c.id, nombre: c.nombre }))} />
      </section>
    </div>
  );
}
