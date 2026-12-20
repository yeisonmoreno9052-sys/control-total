import type { Metadata } from "next";
import { EncabezadoPagina } from "@/components/layout/encabezado-pagina";
import { SinPermiso } from "@/components/layout/sin-permiso";
import { listarCategorias, obtenerMargenNegocio } from "@/lib/datos/categorias";
import { obtenerPreferenciasVenta } from "@/lib/datos/negocios";
import { coloresUsados } from "@/lib/datos/prendas";
import { exigirModulo } from "@/lib/modulos";
import { puedeEditarProductos, puedeEscribirCostos, puedeGestionar } from "@/lib/permisos";
import { obtenerContexto } from "@/lib/sesion";
import { palabrasDe } from "@/lib/catalogo/palabras";
import { FormularioPrenda } from "../formulario-prenda";

export const metadata: Metadata = { title: "Nueva prenda · Control Total" };

export default async function NuevaPrenda() {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "INVENTARIO");
  if (!puedeEditarProductos(ctx) || !ctx.negocioActivoId) return <SinPermiso />;
  const negocioId = ctx.negocioActivoId;
  const [categorias, margen, preferencias, colores] = await Promise.all([
    listarCategorias(ctx, negocioId),
    obtenerMargenNegocio(ctx, negocioId),
    obtenerPreferenciasVenta(ctx, negocioId),
    coloresUsados(ctx, negocioId),
  ]);

  const p = palabrasDe(preferencias.palabraTalla);
  const ropa = p.cosa === "prenda";
  return (
    <div className="max-w-4xl">
      <EncabezadoPagina
        titulo={ropa ? "Nueva prenda" : `Nuevo producto con ${p.tallas}`}
        subtitulo={ropa ? "Créala una vez con todas sus tallas y colores." : `Créalo una vez con todos sus ${p.tallas}.`}
        volver={{ href: "/inventario", texto: "Inventario" }}
      />
      <FormularioPrenda
        categorias={categorias.map((c) => ({ id: c.id, nombre: c.nombre, margenSugerido: c.margenSugerido }))}
        margenNegocio={margen}
        ivaPorDefecto={preferencias.ivaPorDefecto}
        verCostos={puedeEscribirCostos(ctx)}
        crearCategorias={puedeGestionar(ctx)}
        coloresGuardados={colores}
        palabraTalla={preferencias.palabraTalla}
      />
    </div>
  );
}
