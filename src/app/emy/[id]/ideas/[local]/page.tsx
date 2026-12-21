import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EncabezadoPagina } from "@/components/layout/encabezado-pagina";
import { ideasCajaLocal } from "@/lib/datos/emy";
import { MAX_IDEAS } from "@/lib/datos/ideas-caja";
import { obtenerSuperadmin } from "@/lib/sesion";
import { IdeasCaja } from "@/app/(app)/configuracion/catalogo/ideas-caja";
import { agregarIdeaCajaLocalAccion, moverIdeaCajaLocalAccion, quitarIdeaCajaLocalAccion } from "../../../acciones";

export const metadata: Metadata = { title: "Ideas de caja de regalo · EMY TELECOM" };

/** Soporte: poner las "Ideas para tu caja" de un local del cliente sin pedirle su clave. */
export default async function IdeasCajaCliente({ params }: PageProps<"/emy/[id]/ideas/[local]">) {
  const ce = await obtenerSuperadmin();
  const { id, local: localId } = await params;
  const datos = await ideasCajaLocal(ce, id, localId);
  if (!datos) notFound();
  const { local, slug, listo, ideas, productos } = datos;

  return (
    <div className="max-w-3xl space-y-6">
      <EncabezadoPagina
        titulo="Ideas de caja de regalo"
        subtitulo={`${local.empresa} · ${local.nombre}. Cajas de ejemplo con foto que salen arriba de "Arma tu caja de regalo" (hasta ${MAX_IDEAS}).`}
        volver={{ href: `/emy/${id}`, texto: local.empresa }}
      />
      {!listo || !slug ? (
        <p className="rounded-xl border bg-card p-5 text-muted-foreground">
          Primero prende el catálogo en línea y &quot;Arma tu caja de regalo&quot; de este local en Funciones de cada local.
        </p>
      ) : (
        <section className="rounded-2xl border bg-card p-5 shadow-suave md:p-6">
          <IdeasCaja
            slug={slug}
            ideas={ideas}
            maximo={MAX_IDEAS}
            productos={productos}
            acciones={{
              agregar: agregarIdeaCajaLocalAccion.bind(null, id, local.id),
              quitar: quitarIdeaCajaLocalAccion.bind(null, id, local.id),
              mover: moverIdeaCajaLocalAccion.bind(null, id, local.id),
            }}
          />
        </section>
      )}
    </div>
  );
}
