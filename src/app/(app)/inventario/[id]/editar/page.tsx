import type { Metadata } from "next";
import { EncabezadoPagina } from "@/components/layout/encabezado-pagina";
import { NoEncontrado } from "@/components/layout/no-encontrado";
import { SinPermiso } from "@/components/layout/sin-permiso";
import { slugCatalogo } from "@/lib/datos/catalogo";
import { listarCategorias, obtenerMargenNegocio } from "@/lib/datos/categorias";
import { obtenerFichaCatalogo } from "@/lib/datos/ficha-catalogo";
import { obtenerKit } from "@/lib/datos/kits";
import { MAX_FOTOS_EXTRA, obtenerGaleria } from "@/lib/datos/fotos-catalogo";
import { obtenerPreferenciasVenta } from "@/lib/datos/negocios";
import { costoParaEditar, obtenerProducto } from "@/lib/datos/productos";
import { exigirModulo } from "@/lib/modulos";
import { puedeEditarProductos, puedeEscribirCostos, puedeGestionar } from "@/lib/permisos";
import { obtenerContexto } from "@/lib/sesion";
import { FormularioProducto } from "../../formulario-producto";
import { FotoProducto } from "./foto-producto";
import { EditorKit } from "../../kit/editor-kit";
import { FichaCatalogo } from "./ficha-catalogo";
import { FotosCatalogo } from "./fotos-catalogo";

export const metadata: Metadata = { title: "Editar producto · Control Total" };

export default async function EditarProducto({ params }: PageProps<"/inventario/[id]/editar">) {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "INVENTARIO");
  if (!puedeEditarProductos(ctx)) return <SinPermiso />;
  const { id } = await params;
  const producto = await obtenerProducto(ctx, id);
  if (!producto) return <NoEncontrado />;
  const [categorias, margen, preferencias, catalogo, costo] = await Promise.all([
    listarCategorias(ctx, producto.negocioId),
    obtenerMargenNegocio(ctx, producto.negocioId),
    obtenerPreferenciasVenta(ctx, producto.negocioId),
    slugCatalogo(ctx, producto.negocioId),
    costoParaEditar(ctx, producto.id),
  ]);
  // Las fotos extra solo sirven si la tienda tiene el catálogo en línea prendido.
  const kit = producto.esKit ? await obtenerKit(ctx, producto.id) : null;
  const [galeria, ficha] = catalogo ? await Promise.all([obtenerGaleria(ctx, producto.id), obtenerFichaCatalogo(ctx, producto.id)]) : [null, null];

  return (
    <div className="max-w-3xl">
      <EncabezadoPagina titulo="Editar producto" subtitulo={producto.nombre} volver={{ href: `/inventario/${id}`, texto: "Volver al producto" }} />
      {kit && (
        <section className="mb-6 space-y-3 rounded-2xl border bg-card p-4 shadow-suave md:p-5">
          <div>
            <p className="font-medium">Este producto es un kit</p>
            <p className="text-sm text-muted-foreground">Al venderlo se descuenta del inventario cada cosa que trae.</p>
          </div>
          <EditorKit
            kitId={producto.id}
            inicial={kit.componentes.map((c) => ({ productoId: c.productoId, nombre: c.nombre, cantidad: Number(c.cantidad), stock: c.stock, controlaStock: c.controlaStock }))}
          />
        </section>
      )}
      <FotoProducto
        productoId={producto.id}
        fotoUrl={producto.fotoUrl}
        talla={producto.prendaId ? { color: producto.color } : null}
      />
      {galeria && <FotosCatalogo productoId={producto.id} galeria={galeria} maximo={MAX_FOTOS_EXTRA} />}
      {ficha && <FichaCatalogo productoId={producto.id} ficha={ficha} />}
      <FormularioProducto
        categorias={categorias}
        margenNegocio={margen}
        ivaPorDefecto={preferencias.ivaPorDefecto}
        usaBotonesRapidos={preferencias.botonesRapidos}
        verCostos={puedeEscribirCostos(ctx)}
        crearCategorias={puedeGestionar(ctx)}
        valores={{
          id: producto.id,
          codigo: producto.codigo,
          codigoBarras: producto.codigoBarras ?? "",
          nombre: producto.nombre,
          descripcion: producto.descripcion ?? "",
          categoriaId: producto.categoriaId ?? "",
          costo: producto.costo ?? costo ?? 0,
          precioVenta: producto.precioVenta,
          stockMinimo: producto.stockMinimo,
          unidad: producto.unidad,
          fraccionado: producto.fraccionado,
          porcentajeIva: producto.porcentajeIva,
          condicion: producto.condicion,
          controlaStock: producto.controlaStock,
          botonRapido: producto.botonRapido,
          presentaciones: producto.presentaciones,
        }}
      />
    </div>
  );
}
