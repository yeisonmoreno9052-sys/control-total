import type { Metadata } from "next";
import { palabrasDe } from "@/lib/catalogo/palabras";
import Link from "next/link";
import { BadgePercent, Camera, ClipboardCheck, FileSpreadsheet, FolderInput, FolderTree, Gift, Images, Package, Plus, Recycle, Ruler, SearchX, Share2, Shirt, Sparkles, TriangleAlert } from "lucide-react";
import { EncabezadoPagina } from "@/components/layout/encabezado-pagina";
import { EstadoVacio } from "@/components/layout/estado-vacio";
import { Miniatura } from "@/components/inventario/miniatura";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { slugCatalogo } from "@/lib/datos/catalogo";
import { usaMesas } from "@/lib/datos/mesas";
import { listarCategorias } from "@/lib/datos/categorias";
import { obtenerPreferenciasVenta } from "@/lib/datos/negocios";
import { buscarProductos, type ProductoVista } from "@/lib/datos/productos";
import { formatearPesos } from "@/lib/formato";
import { formatearCantidad } from "@/lib/inventario/cantidades";
import { UNIDADES } from "@/lib/inventario/unidades";
import { exigirModulo, tieneModulo } from "@/lib/modulos";
import { puedeEditarProductos, puedeGestionar } from "@/lib/permisos";
import { hayLector } from "@/lib/ia/lector";
import { obtenerContexto } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { Buscador } from "./buscador";
import { FiltroCategoria } from "./filtro-categoria";

export const metadata: Metadata = { title: "Inventario · Control Total" };

type Parametros = { q?: string; categoria?: string; bajo?: string; pagina?: string };

function enlace(actual: Parametros, cambios: Partial<Parametros>) {
  const p = new URLSearchParams();
  const todo = { ...actual, ...cambios };
  for (const [k, v] of Object.entries(todo)) if (v) p.set(k, v);
  const texto = p.toString();
  return texto ? `/inventario?${texto}` : "/inventario";
}

export default async function Inventario({ searchParams }: PageProps<"/inventario">) {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "INVENTARIO");
  const sp = (await searchParams) as Parametros;
  const parametros: Parametros = {
    q: typeof sp.q === "string" ? sp.q : undefined,
    categoria: typeof sp.categoria === "string" ? sp.categoria : undefined,
    bajo: sp.bajo === "1" ? "1" : undefined,
    pagina: typeof sp.pagina === "string" ? sp.pagina : undefined,
  };

  if (!ctx.negocioActivoId) {
    return <EstadoVacio icono={Package} titulo="Sin negocio" descripcion="No tienes un negocio asignado." />;
  }
  const negocioId = ctx.negocioActivoId;
  const gestiona = puedeGestionar(ctx);
  // El cajero con permiso crea productos, pero no importa ni toca categorías.
  const crea = puedeEditarProductos(ctx);
  // Cargar con fotos usa la misma lectura con IA (y el mismo límite) que las facturas con foto.
  const conFotos = gestiona && tieneModulo(ctx, "FACTURA_FOTO") && hayLector();

  const [resultado, categorias, preferencias, catalogo, conMesas] = await Promise.all([
    buscarProductos(ctx, negocioId, {
      q: parametros.q,
      categoriaId: parametros.categoria,
      stockBajo: parametros.bajo === "1",
      pagina: Number(parametros.pagina) || 1,
    }),
    listarCategorias(ctx, negocioId),
    obtenerPreferenciasVenta(ctx, negocioId),
    crea ? slugCatalogo(ctx, negocioId) : null,
    gestiona ? usaMesas(ctx, negocioId) : false,
  ]);
  const hayFiltros = !!(parametros.q || parametros.categoria || parametros.bajo);

  const pal = palabrasDe(preferencias.palabraTalla);
  return (
    <div>
      <EncabezadoPagina
        titulo="Inventario"
        subtitulo={`${resultado.total.toLocaleString("es-CO")} ${resultado.total === 1 ? "producto" : "productos"}${hayFiltros ? " encontrados" : ""}`}
        acciones={
          <>
            {/* Las vendedoras también publican: no hace falta permiso de editar productos. */}
            {preferencias.usaTallas && (
              <Button asChild variant="outline">
                <Link href="/inventario/tallas">
                  <Ruler /> {pal.cosa === "prenda" ? "Tallas disponibles" : `${pal.tallas.charAt(0).toUpperCase()}${pal.tallas.slice(1)} disponibles`}
                </Link>
              </Button>
            )}
            {preferencias.usaTallas && (
              <Button asChild variant="outline">
                <Link href="/inventario/estado/nuevos">
                  <Share2 /> Compartir varias
                </Link>
              </Button>
            )}
            {crea && (
              <>
                {gestiona && (
                  <>
                    {/* Restaurantes: los socios se turnan la quincena y se entregan el inventario contado. */}
                    {conMesas && (
                      <Button asChild variant="outline" className="border-primary/40 text-primary">
                        <Link href="/inventario/entrega">
                          <ClipboardCheck /> Entrega de quincena
                        </Link>
                      </Button>
                    )}
                    <Button asChild variant="outline">
                      <Link href="/inventario/promociones">
                        <BadgePercent /> Promociones
                      </Link>
                    </Button>
                    <Button asChild variant="outline">
                      <Link href="/inventario/categorias">
                        <FolderTree /> Categorías
                      </Link>
                    </Button>
                    <Button asChild variant="outline">
                      <Link href="/inventario/cambiar-categoria?categoria=sin">
                        <FolderInput /> Cambiar categoría
                      </Link>
                    </Button>
                    <Button asChild variant="outline">
                      <Link href="/inventario/importar">
                        <FileSpreadsheet /> Importar
                      </Link>
                    </Button>
                    {!preferencias.usaTallas && (
                      <Button asChild variant="outline">
                        <Link href="/inventario/segunda">
                          <Recycle /> Pieza de segunda
                        </Link>
                      </Button>
                    )}
                  </>
                )}
                {conFotos && (
                  <Button asChild variant="outline" className="border-primary/40 text-primary">
                    <Link href="/inventario/con-fotos">
                      <Sparkles /> Cargar con fotos
                    </Link>
                  </Button>
                )}
                <Button asChild variant="outline">
                  <Link href="/inventario/poner-fotos">
                    <Camera /> Poner fotos
                  </Link>
                </Button>
                {catalogo && (
                  <Button asChild variant="outline" className="border-primary/40 text-primary">
                    <Link href="/inventario/fotos-catalogo">
                      <Images /> Fotos del catálogo
                    </Link>
                  </Button>
                )}

                {catalogo && (
                  <Button asChild variant="outline">
                    <Link href="/inventario/kit/nuevo">
                      <Gift /> Nuevo kit
                    </Link>
                  </Button>
                )}
                {preferencias.usaTallas ? (
                  <>
                    <Button asChild variant="outline">
                      <Link href="/inventario/nuevo">
                        <Plus /> Producto suelto
                      </Link>
                    </Button>
                    <Button asChild>
                      <Link href="/inventario/prenda/nueva">
                        <Shirt /> {pal.cosa === "prenda" ? "Nueva prenda" : `Producto con ${pal.tallas}`}
                      </Link>
                    </Button>
                  </>
                ) : (
                  <Button asChild>
                    <Link href="/inventario/nuevo">
                      <Plus /> Nuevo producto
                    </Link>
                  </Button>
                )}
              </>
            )}
          </>
        }
      />

      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center">
        <Buscador />
        <div className="flex gap-2">
          <FiltroCategoria categorias={categorias.map((c) => ({ id: c.id, nombre: c.nombre }))} />
          <Button asChild variant={parametros.bajo ? "default" : "outline"} className="h-12 shrink-0">
            <Link href={enlace(parametros, { bajo: parametros.bajo ? undefined : "1", pagina: undefined })}>
              <TriangleAlert /> Stock bajo
            </Link>
          </Button>
        </div>
      </div>

      {resultado.productos.length === 0 ? (
        hayFiltros ? (
          <EstadoVacio
            icono={SearchX}
            titulo="No encontramos productos"
            descripcion="Prueba con otra palabra o quita los filtros."
            accion={
              <Button asChild variant="outline">
                <Link href="/inventario">Quitar filtros</Link>
              </Button>
            }
          />
        ) : (
          <EstadoVacio
            icono={Package}
            titulo="Todavía no hay productos"
            descripcion={
              crea
                ? preferencias.usaTallas
                  ? "Crea cada prenda con sus tallas y colores, o importa tu inventario desde Excel."
                  : "Agrega uno por uno o importa tu inventario desde Excel."
                : "Cuando el administrador cargue productos, aparecerán aquí."
            }
            accion={
              crea && (
                <div className="flex flex-wrap justify-center gap-2">
                  <Button asChild>
                    <Link href={preferencias.usaTallas ? "/inventario/prenda/nueva" : "/inventario/nuevo"}>
                      {preferencias.usaTallas ? <Shirt /> : <Plus />}{" "}
                      {preferencias.usaTallas ? (pal.cosa === "prenda" ? "Nueva prenda" : `Producto con ${pal.tallas}`) : "Nuevo producto"}
                    </Link>
                  </Button>
                  {conFotos && (
                    <Button asChild variant="outline">
                      <Link href="/inventario/con-fotos">
                        <Sparkles /> Cargar con fotos
                      </Link>
                    </Button>
                  )}
                  {gestiona && (
                    <Button asChild variant="outline">
                      <Link href="/inventario/importar">
                        <FileSpreadsheet /> Importar desde Excel
                      </Link>
                    </Button>
                  )}
                </div>
              )
            }
          />
        )
      ) : (
        <>
          <TablaProductos productos={resultado.productos} verCosto={gestiona} />
          {resultado.paginas > 1 && (
            <nav className="mt-6 flex items-center justify-between gap-3" aria-label="Páginas">
              <Button asChild variant="outline" className={cn(resultado.pagina <= 1 && "pointer-events-none opacity-50")}>
                <Link href={enlace(parametros, { pagina: String(resultado.pagina - 1) })}>Anterior</Link>
              </Button>
              <span className="text-sm text-muted-foreground">
                Página {resultado.pagina} de {resultado.paginas}
              </span>
              <Button
                asChild
                variant="outline"
                className={cn(resultado.pagina >= resultado.paginas && "pointer-events-none opacity-50")}
              >
                <Link href={enlace(parametros, { pagina: String(resultado.pagina + 1) })}>Siguiente</Link>
              </Button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}

function Stock({ p }: { p: ProductoVista }) {
  if (!p.controlaStock) return <span className="text-muted-foreground">No se cuenta</span>;
  return (
    <span className={cn("tabular-nums", p.stockBajo && "font-semibold text-destructive")}>
      {formatearCantidad(p.stock)} <span className="text-muted-foreground font-normal">{UNIDADES[p.unidad].corto}</span>
    </span>
  );
}

function TablaProductos({ productos, verCosto }: { productos: ProductoVista[]; verCosto: boolean }) {
  return (
    <>
      {/* Celular: tarjetas */}
      <ul className="divide-y rounded-xl border md:hidden bg-card shadow-suave">
        {productos.map((p) => (
          <li key={p.id}>
            <Link href={`/inventario/${p.id}`} className="flex items-center gap-3 p-4 active:bg-muted">
              <Miniatura src={p.fotoUrl} />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="truncate font-medium">{p.nombre}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {p.codigo}
                  {p.categoria ? ` · ${p.categoria}` : ""}
                </p>
              </div>
              <div className="text-right">
                <p className="font-semibold tabular-nums">{formatearPesos(p.precioVenta)}</p>
                <p className="text-sm">
                  <Stock p={p} />
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>

      {/* Computador: tabla */}
      <div className="hidden overflow-hidden rounded-xl border md:block bg-card shadow-suave">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-left text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Producto</th>
              <th className="px-4 py-3 font-medium">Categoría</th>
              {verCosto && <th className="px-4 py-3 text-right font-medium">Costo</th>}
              <th className="px-4 py-3 text-right font-medium">Precio</th>
              <th className="px-4 py-3 text-right font-medium">Stock</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {productos.map((p) => (
              <tr key={p.id} className="relative hover:bg-muted/40">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <Miniatura src={p.fotoUrl} />
                    <div className="min-w-0">
                      <Link href={`/inventario/${p.id}`} className="font-medium after:absolute after:inset-0">
                        {p.nombre}
                      </Link>
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <span>{p.codigo}</span>
                        {p.condicion === "DE_SEGUNDA" && <Badge variant="secondary">De segunda</Badge>}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-muted-foreground">{p.categoria ?? "—"}</td>
                {verCosto && (
                  <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">{formatearPesos(p.costo ?? 0)}</td>
                )}
                <td className="px-4 py-3 text-right font-medium whitespace-nowrap tabular-nums">
                  {formatearPesos(p.precioVenta)}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <Stock p={p} />
                  {p.stockBajo && (
                    <div>
                      <Badge variant="aviso">Stock bajo</Badge>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
