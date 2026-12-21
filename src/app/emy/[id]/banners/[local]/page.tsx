import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EncabezadoPagina } from "@/components/layout/encabezado-pagina";
import { MAX_BANNERS } from "@/lib/datos/banners";
import { bannersLocal } from "@/lib/datos/emy";
import { obtenerSuperadmin } from "@/lib/sesion";
import { BannersCatalogo } from "@/app/(app)/configuracion/catalogo/banners";
import { agregarBannerLocalAccion, moverBannerLocalAccion, quitarBannerLocalAccion } from "../../../acciones";

export const metadata: Metadata = { title: "Banners del catálogo · EMY TELECOM" };

/** Soporte: poner los banners de la portada del catálogo de un local sin pedirle la clave al cliente. */
export default async function BannersCliente({ params }: PageProps<"/emy/[id]/banners/[local]">) {
  const ce = await obtenerSuperadmin();
  const { id, local: localId } = await params;
  const datos = await bannersLocal(ce, id, localId);
  if (!datos) notFound();
  const { local, slug, banners, opciones } = datos;

  return (
    <div className="max-w-3xl space-y-6">
      <EncabezadoPagina
        titulo="Banners de la portada"
        subtitulo={`${local.empresa} · ${local.nombre}. Fotos grandes que rotan arriba del catálogo (hasta ${MAX_BANNERS}).`}
        volver={{ href: `/emy/${id}`, texto: local.empresa }}
      />
      {!slug ? (
        <p className="rounded-xl border bg-card p-5 text-muted-foreground">Primero prende el catálogo en línea de este local en Funciones de cada local.</p>
      ) : (
        <section className="rounded-2xl border bg-card p-5 shadow-suave md:p-6">
          <BannersCatalogo
            slug={slug}
            banners={banners}
            maximo={MAX_BANNERS}
            opciones={opciones}
            acciones={{
              agregar: agregarBannerLocalAccion.bind(null, id, local.id),
              quitar: quitarBannerLocalAccion.bind(null, id, local.id),
              mover: moverBannerLocalAccion.bind(null, id, local.id),
            }}
          />
        </section>
      )}
    </div>
  );
}
