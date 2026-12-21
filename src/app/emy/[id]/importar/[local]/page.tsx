import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EncabezadoPagina } from "@/components/layout/encabezado-pagina";
import { localDeCliente } from "@/lib/datos/emy";
import { obtenerSuperadmin } from "@/lib/sesion";
import { Importador } from "@/app/(app)/inventario/importar/importador";
import { importarInventarioAccion } from "../../../acciones";

export const metadata: Metadata = { title: "Cargar inventario · EMY TELECOM" };

// Soporte: cargar el Excel de productos de un local del cliente sin pedirle su clave.
export default async function CargarInventario({ params }: PageProps<"/emy/[id]/importar/[local]">) {
  const ce = await obtenerSuperadmin();
  const { id, local: localId } = await params;
  const local = await localDeCliente(ce, id, localId);
  if (!local) notFound();
  return (
    <div className="max-w-3xl">
      <EncabezadoPagina
        titulo="Cargar inventario"
        subtitulo={`${local.empresa} · ${local.nombre}. Queda en el Historial del cliente como "Soporte EMY TELECOM".`}
        volver={{ href: `/emy/${id}`, texto: local.empresa }}
      />
      <Importador accion={importarInventarioAccion.bind(null, id, local.id)} volver={{ href: `/emy/${id}`, texto: "Volver al cliente" }} />
    </div>
  );
}
