import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EncabezadoPagina } from "@/components/layout/encabezado-pagina";
import { productosParaFotosLocal } from "@/lib/datos/emy";
import { obtenerSuperadmin } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { Buscador } from "@/app/(app)/inventario/buscador";
import { FiltroCategoria } from "@/app/(app)/inventario/filtro-categoria";
import { PonerFotos } from "@/app/(app)/inventario/poner-fotos/poner-fotos";
import { SubirFotos } from "@/app/(app)/inventario/fotos/subir-fotos";
import { ponerFotoLocalAccion, ponerFotoPorArchivoLocalAccion } from "../../../acciones";

export const metadata: Metadata = { title: "Poner fotos · EMY TELECOM" };

type Parametros = { q?: string; categoria?: string; ver?: string; pagina?: string; ronda?: string };

/**
 * Soporte: poner las fotos de los productos de un local del cliente sin pedirle su clave.
 * Las mismas dos formas que tiene el cliente: varias de una vez por nombre de archivo,
 * o una por una en la lista de productos sin foto.
 */
export default async function PonerFotosCliente({ params, searchParams }: PageProps<"/emy/[id]/fotos/[local]">) {
  const ce = await obtenerSuperadmin();
  const { id, local: localId } = await params;
  const sp = (await searchParams) as Parametros;
  const texto = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  const parametros: Parametros = {
    q: texto(sp.q),
    categoria: texto(sp.categoria),
    ver: sp.ver === "con" ? "con" : undefined,
    pagina: texto(sp.pagina),
    ronda: texto(sp.ronda),
  };
  const modo = parametros.ver === "con" ? "con" : "sin";

  const datos = await productosParaFotosLocal(ce, id, localId, {
    q: parametros.q,
    categoriaId: parametros.categoria,
    foto: parametros.q ? undefined : modo,
    pagina: modo === "con" ? Number(parametros.pagina) || 1 : 1,
  });
  if (!datos) notFound();
  const { local, resultado, cuenta, categorias } = datos;

  const base = `/emy/${id}/fotos/${local.id}`;
  const enlace = (actual: Parametros, cambios: Partial<Parametros>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...actual, ...cambios })) if (v) p.set(k, v);
    const t = p.toString();
    return t ? `${base}?${t}` : base;
  };
  const hayMas = resultado.pagina < resultado.paginas;
  const siguiente =
    modo === "sin"
      ? enlace(parametros, { pagina: undefined, ronda: String((Number(parametros.ronda) || 0) + 1) })
      : enlace(parametros, { pagina: String(resultado.pagina + 1) });

  return (
    <div className="max-w-3xl">
      <EncabezadoPagina
        titulo="Poner fotos"
        subtitulo={`${local.empresa} · ${local.nombre}. ${
          cuenta.sin === 0
            ? "Todos los productos tienen foto."
            : `Faltan ${cuenta.sin.toLocaleString("es-CO")} de ${(cuenta.sin + cuenta.con).toLocaleString("es-CO")} productos.`
        }`}
        volver={{ href: `/emy/${id}`, texto: local.empresa }}
      />

      <h2 className="mb-3 text-lg font-semibold">Varias de una vez</h2>
      <div className="mb-8">
        <SubirFotos guardar={ponerFotoPorArchivoLocalAccion.bind(null, id, local.id)} />
      </div>

      <h2 className="mb-3 text-lg font-semibold">Una por una</h2>
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl border bg-card p-1 shadow-suave" role="tablist">
        {(
          [
            ["sin", `Sin foto (${cuenta.sin.toLocaleString("es-CO")})`],
            ["con", `Con foto (${cuenta.con.toLocaleString("es-CO")})`],
          ] as const
        ).map(([valor, nombre]) => (
          <Link
            key={valor}
            role="tab"
            aria-selected={modo === valor}
            href={enlace({ q: parametros.q, categoria: parametros.categoria }, { ver: valor === "con" ? "con" : undefined })}
            className={cn(
              "flex h-12 items-center justify-center rounded-lg text-base font-medium",
              modo === valor ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:bg-muted",
            )}
          >
            {nombre}
          </Link>
        ))}
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Buscador abrirAlEscanear={false} placeholder="Buscar un producto…" />
        <FiltroCategoria categorias={categorias.map((c) => ({ id: c.id, nombre: c.nombre }))} className="h-12 w-full sm:w-52" />
      </div>

      <PonerFotos
        key={`${modo}|${parametros.q ?? ""}|${parametros.categoria ?? ""}|${resultado.pagina}|${parametros.ronda ?? ""}`}
        modo={modo}
        productos={resultado.productos.map((p) => ({
          id: p.id,
          nombre: p.nombre,
          codigo: p.codigo,
          categoria: p.categoria,
          // La foto se pide por /emy: la dirección normal pide la sesión del cliente.
          fotoUrl: p.fotoUrl ? p.fotoUrl.replace(`/api/productos/${p.id}/foto`, `${base}/foto/${p.id}`) : null,
          grupo: p.prendaId ? `${p.prendaId}|${(p.color ?? "").toLowerCase()}` : null,
        }))}
        hayFiltros={!!(parametros.q || parametros.categoria)}
        siguiente={hayMas ? siguiente : null}
        quitarFiltros={enlace({ ver: parametros.ver }, {})}
        verConFoto={enlace({}, { ver: "con" })}
        guardar={ponerFotoLocalAccion.bind(null, id, local.id)}
      />
    </div>
  );
}
