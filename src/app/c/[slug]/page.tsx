import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Search } from "lucide-react";
import { bannersPublicos } from "@/lib/datos/banners";
import { aromasCatalogo, categoriasCatalogo, FILTROS, favoritosCatalogo, hayPromociones, lineasCatalogo, listarCatalogo, seccionesCatalogo, type FiltroCatalogo } from "@/lib/datos/catalogo-publico";
import { ideasPublicas } from "@/lib/datos/ideas-caja";
import type { Palabras } from "@/lib/catalogo/palabras";
import { diaEnBogota, formatearPesos } from "@/lib/formato";
import { urlPublica } from "@/lib/url-publica";
import { BarraInferior, BotonBolsa, IconoWhatsapp } from "./bolsa";
import { Encabezado, Pie, serif, TarjetaPrenda } from "./componentes";
import { Aromas, FranjaAviso, IdeasInicio, Lineas, MenuLineas, PieEditorial, Promesas } from "./editorial";
import { Portada, PortadaBanners } from "./portada";
import { PortadaEditorial, type DiapositivaEditorial } from "./portada-editorial";
import { tiendaDe } from "./tienda";

export async function generateMetadata({ params }: PageProps<"/c/[slug]">): Promise<Metadata> {
  const tienda = await tiendaDe((await params).slug);
  if (!tienda) return { title: "Catálogo no disponible" };
  const base = await urlPublica();
  const titulo = `${tienda.nombre} · ${tienda.palabras.carta ? "Carta" : "Catálogo"}`;
  const p = tienda.palabras;
  const descripcion = p.carta
    ? `Mira la carta de ${tienda.nombre} con sus precios. Pide por WhatsApp.`
    : p.cosa === "prenda"
      ? `Mira todas las prendas de ${tienda.nombre} con tallas, colores y precios. Pide por WhatsApp.`
      : `Mira todos los productos de ${tienda.nombre} con sus ${p.tallas} y precios. Pide por WhatsApp.`;
  return {
    title: titulo,
    description: descripcion,
    openGraph: {
      title: titulo,
      description: descripcion,
      url: `${base}/c/${tienda.slug}`,
      siteName: tienda.nombre,
      locale: "es_CO",
      type: "website",
      images: tienda.logoUrl ? [{ url: `${base}${tienda.logoUrl}`, width: 400, height: 400, alt: tienda.nombre }] : undefined,
    },
  };
}

/** Grupos de categorías: "Mujer - Jeans" y "Mujer - Blusas" van en "Mujer". */
function agrupar(categorias: string[]) {
  const grupos = new Map<string, string[]>();
  for (const c of categorias) {
    const [grupo, ...resto] = c.split(" - ");
    const lista = grupos.get(grupo) ?? [];
    if (resto.length) lista.push(c);
    grupos.set(grupo, lista);
  }
  return grupos;
}

const TITULOS: Record<FiltroCatalogo, string> = {
  nuevo: "Lo nuevo",
  promo: "Promociones",
  ultimas: "Últimas unidades",
};

/** Qué decir cuando no hay nada, según lo que la clienta estaba mirando. */
function vacio(p: Palabras): Record<FiltroCatalogo | "busqueda" | "categoria", [string, string]> {
  const nuevas = p.cosa === "prenda" ? "prendas nuevas" : "productos nuevos";
  return {
    busqueda: [`No encontramos ${p.cosas} con eso`, "Prueba con otra palabra o escríbenos: te ayudamos a encontrarlo."],
    categoria: [`Por ahora no hay ${p.cosas} aquí`, `Llegan ${nuevas} seguido. Mira el resto del catálogo.`],
    nuevo: ["Pronto llega lo nuevo", "Mientras tanto, mira todo lo que tenemos."],
    promo: ["Hoy no hay promociones", "Vuelve pronto o mira todo el catálogo."],
    ultimas: ["Tenemos de todo en buena cantidad", `No hay ${p.cosas} a punto de agotarse. Mira todo el catálogo.`],
  };
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

async function Catalogo({ params, searchParams }: PageProps<"/c/[slug]">) {
  const tienda = await tiendaDe((await params).slug);
  if (!tienda) notFound();
  const sp = await searchParams;
  const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const q = uno(sp.q).slice(0, 80);
  const cat = uno(sp.cat).slice(0, 100);
  const f = uno(sp.f);
  const filtro = (FILTROS as readonly string[]).includes(f) ? (f as FiltroCatalogo) : undefined;
  const aroma = uno(sp.t).trim().slice(0, 40);
  const pagina = Math.max(1, Number(uno(sp.pagina)) || 1);
  const editorial = tienda.estilo === "editorial";

  const entrada = !q && !filtro && !cat && !aroma && pagina === 1;
  const [{ tarjetas, total, paginas }, categorias, promos, secciones, banners, favoritos] = await Promise.all([
    listarCatalogo(tienda, { q, categoria: cat, filtro, talla: aroma, pagina }),
    categoriasCatalogo(tienda),
    hayPromociones(tienda),
    seccionesCatalogo(tienda),
    entrada ? bannersPublicos(tienda) : [],
    entrada ? favoritosCatalogo(tienda) : [],
  ]);
  // Estilo editorial: compra por línea, por aroma e ideas de regalo en la entrada.
  const [lineas, aromas, ideas] =
    editorial && entrada
      ? await Promise.all([lineasCatalogo(tienda), tienda.palabras.cosa === "prenda" ? [] : aromasCatalogo(tienda), tienda.cajaRegalo ? ideasPublicas(tienda) : []])
      : [[], [], []];
  const grupos = agrupar(categorias);
  const grupoActivo = cat.split(" - ")[0];
  const subcategorias = grupoActivo ? (grupos.get(grupoActivo) ?? []) : [];

  const href = (cambios: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const todo = { q: q || undefined, cat: cat || undefined, f: filtro, t: aroma || undefined, ...cambios };
    for (const [k, v] of Object.entries(todo)) if (v) p.set(k, v);
    const s = p.toString();
    return `/c/${tienda.slug}${s ? `?${s}` : ""}`;
  };
  // Pestañas de texto con una raya dorada debajo de la escogida.
  const chip = (activo: boolean) =>
    `flex h-10 shrink-0 items-center border-b-[1.5px] text-[13px] whitespace-nowrap ${
      activo ? "border-[var(--ct-acento)] font-semibold text-[var(--ct-tinta)]" : "border-transparent text-[var(--ct-gris)]"
    }`;

  const titulo = aroma
    ? `${tienda.palabras.talla}: ${aroma}`
    : q
    ? `Resultados para "${q}"`
    : filtro
      ? TITULOS[filtro]
      : cat
        ? cat.replace(" - ", " · ")
        : null;
  // Portada solo en la entrada del catálogo: los banners propios de la tienda si tiene;
  // si no, va pasando por las 5 prendas más nuevas con foto.
  const portada =
    entrada && !banners.length
      ? tarjetas
          .filter((t) => t.foto)
          .slice(0, 5)
          .map((t) => ({ clave: t.clave, foto: t.foto!, nombre: t.nombre, precio: formatearPesos(t.precioPromo ?? t.precio) }))
      : [];
  const mes = MESES[Number(diaEnBogota().slice(5, 7)) - 1];
  const nombresLineas = [...grupos.keys()].slice(0, 4);
  const diapositivasEditorial: DiapositivaEditorial[] = banners.length
    ? banners.map((b) => ({ id: b.id, antetitulo: `Colección de ${mes}`, titulo: b.titulo, texto: b.texto, foto: b.foto, href: b.href, boton: "Ver ahora" }))
    : portada.map((d) => ({
        id: d.clave,
        antetitulo: "Lo más nuevo",
        titulo: d.nombre,
        texto: d.precio,
        foto: `/c/${tienda.slug}/foto/${d.foto}`,
        href: `/c/${tienda.slug}/p/${d.clave}`,
        boton: `Ver ${tienda.palabras.laCosa} ${tienda.palabras.cosa}`,
      }));

  return (
    <main className="mx-auto max-w-6xl pb-28">
      {editorial && <FranjaAviso texto={tienda.aviso} />}
      <Encabezado tienda={tienda}>
        {editorial && <MenuLineas slug={tienda.slug} lineas={nombresLineas} regalo={tienda.cajaRegalo} />}
        {tienda.whatsapp && (
          <a
            href={`https://wa.me/${tienda.whatsapp}`}
            target="_blank"
            rel="noopener"
            aria-label="Escribir por WhatsApp"
            className="flex size-10 items-center justify-center rounded-full text-[var(--ct-acentoClaro)] ring-1 ring-[var(--ct-acentoClaro)]/40"
          >
            <IconoWhatsapp className="size-5" />
          </a>
        )}
        <BotonBolsa />
      </Encabezado>

      {editorial && banners.some((b) => !b.titulo) ? (
        // Con un banner de solo imagen, la portada va a todo el ancho para que se vea completa.
        <>
          <PortadaBanners banners={banners} />
          <Promesas tienda={tienda} />
        </>
      ) : editorial ? (
        entrada && (
          <>
            <PortadaEditorial items={diapositivasEditorial} regalo={tienda.cajaRegalo ? `/c/${tienda.slug}/regalo` : null} />
            <Promesas tienda={tienda} />
          </>
        )
      ) : banners.length ? (
        <PortadaBanners banners={banners} />
      ) : (
        <Portada slug={tienda.slug} mes={mes} diapositivas={portada} />
      )}

      <form action={`/c/${tienda.slug}`} className="px-4 pt-4">
        {cat && <input type="hidden" name="cat" value={cat} />}
        <label className="flex h-12 items-center gap-2.5 border-b border-[var(--ct-tinta)]/70 focus-within:border-[var(--ct-acento)]">
          <Search className="size-5 text-[var(--ct-gris)]" aria-hidden="true" />
          <input
            name="q"
            defaultValue={q}
            placeholder={
              tienda.palabras.carta ? "Busca un plato o bebida…" : tienda.palabras.cosa === "prenda" ? "Busca jean, vestido, blusa…" : "Busca por nombre o aroma…"
            }
            aria-label="Buscar en el catálogo"
            className="h-full flex-1 bg-transparent text-base outline-none placeholder:text-[var(--ct-gris)] placeholder:text-sm"
          />
        </label>
      </form>

      <nav aria-label="Filtros" className="flex gap-6 overflow-x-auto px-4 pt-2 [scrollbar-width:none] md:flex-wrap md:gap-x-7 md:gap-y-0 md:overflow-visible">
        <Link href={`/c/${tienda.slug}`} className={chip(!cat && !filtro && !q)}>
          Todo
        </Link>
        {(secciones.nuevo || filtro === "nuevo") && (
          <Link href={href({ f: "nuevo", cat: undefined, q: undefined, pagina: undefined })} className={chip(filtro === "nuevo")}>
            Lo nuevo
          </Link>
        )}
        {promos && (
          <Link href={href({ f: "promo", cat: undefined, q: undefined })} className={chip(filtro === "promo")}>
            Promociones
          </Link>
        )}
        {[...grupos.keys()].map((g) => (
          <Link key={g} href={href({ cat: g, f: undefined, q: undefined })} className={chip(grupoActivo === g && !!cat)}>
            {g}
          </Link>
        ))}
        {(secciones.ultimas || filtro === "ultimas") && (
          <Link href={href({ f: "ultimas", cat: undefined, q: undefined })} className={chip(filtro === "ultimas")}>
            Últimas unidades
          </Link>
        )}
      </nav>
      {subcategorias.length > 0 && (
        <nav aria-label={`Categorías de ${grupoActivo}`} className="flex gap-6 overflow-x-auto px-4 pt-1 [scrollbar-width:none] md:flex-wrap md:gap-x-7 md:gap-y-0 md:overflow-visible">
          <Link href={href({ cat: grupoActivo })} className={chip(cat === grupoActivo)}>
            Todo {grupoActivo}
          </Link>
          {subcategorias.map((c) => (
            <Link key={c} href={href({ cat: c })} className={chip(cat === c)}>
              {c.split(" - ").slice(1).join(" - ")}
            </Link>
          ))}
        </nav>
      )}

      {editorial && entrada && (
        <>
          <Lineas slug={tienda.slug} lineas={lineas} palabraCosas={tienda.palabras.cosas} />
          <Aromas slug={tienda.slug} aromas={aromas} palabra={tienda.palabras.tallaMin} />
        </>
      )}

      {!editorial && entrada && tienda.cajaRegalo && (
        <Link
          href={`/c/${tienda.slug}/regalo`}
          className="mx-4 mt-5 flex items-center gap-4 bg-[var(--ct-noche)] p-4 text-[var(--ct-acentoClaro)] shadow-sm md:mt-8 md:p-6"
        >
          <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[var(--ct-acentoClaro)]/15 text-2xl">
            🎁
          </span>
          <span className="min-w-0 flex-1">
            <span className={`${serif} block text-[22px] leading-tight font-medium text-white`}>
              Arma tu caja de <i className="text-[var(--ct-acentoClaro)]">regalo</i>
            </span>
            <span className="block text-[12.5px] text-white/75">Escoge 3 a 8 productos y ahorra hasta 10 %. Con dedicatoria.</span>
          </span>
          <span aria-hidden="true" className="text-xl">›</span>
        </Link>
      )}

      {favoritos.length > 0 && (
        <section aria-label="Los favoritos" className={editorial ? "pt-14 md:pt-20" : "pt-6"}>
          <div className="flex items-baseline justify-between gap-3 px-4 pb-3">
            <h2 className={`${serif} ${editorial ? "text-[34px] md:text-[46px]" : "text-[28px]"} leading-tight font-medium`}>
              Los <i className="text-[var(--ct-acento)]">favoritos</i>
            </h2>
            <span className="shrink-0 text-xs text-[var(--ct-gris)]">Lo que más piden</span>
          </div>
          <div className="flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] lg:grid lg:grid-cols-4 lg:gap-x-5 lg:overflow-visible [&::-webkit-scrollbar]:hidden">
            {favoritos.map((t, i) => (
              <div key={t.clave} className="relative w-[42%] shrink-0 snap-start sm:w-[30%] lg:w-auto">
                <span className="absolute top-2 right-2 z-10 flex size-7 items-center justify-center rounded-full bg-[var(--ct-noche)] text-xs font-semibold text-[var(--ct-acentoClaro)]">
                  {i + 1}
                </span>
                <TarjetaPrenda tienda={tienda} tarjeta={t} />
              </div>
            ))}
          </div>
        </section>
      )}

      {editorial && entrada && tienda.cajaRegalo && <IdeasInicio slug={tienda.slug} ideas={ideas} />}

      <div className={`flex items-baseline justify-between gap-3 px-4 pb-3 ${editorial && entrada ? "pt-14 md:pt-20" : "pt-6"}`}>
        <h1 className={`${serif} ${editorial && entrada ? "text-[34px] md:text-[46px]" : "text-[28px]"} leading-tight font-medium`}>
          {titulo ??
            (tienda.palabras.carta ? (
              <>
                Nuestra <i className="text-[var(--ct-acento)]">carta</i>
              </>
            ) : (
              <>
                Lo más <i className="text-[var(--ct-acento)]">nuevo</i>
              </>
            ))}
        </h1>
        <span className="shrink-0 text-xs text-[var(--ct-gris)]">
          {total} {total === 1 ? tienda.palabras.cosa : tienda.palabras.cosas}
        </span>
      </div>

      {tarjetas.length === 0 ? (
        <div className="mx-4 space-y-3 bg-white p-8 text-center ring-1 ring-[var(--ct-borde)]">
          <p className={`${serif} text-2xl font-medium`}>{vacio(tienda.palabras)[filtro ?? (q ? "busqueda" : "categoria")][0]}</p>
          <p className="text-sm text-[var(--ct-gris)]">{vacio(tienda.palabras)[filtro ?? (q ? "busqueda" : "categoria")][1]}</p>
          <Link href={`/c/${tienda.slug}`} className="inline-flex h-11 items-center bg-[var(--ct-noche)] px-5 text-xs font-semibold tracking-[0.18em] text-[var(--ct-acentoClaro)] uppercase">
            Ver todo el catálogo
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-x-3 gap-y-6 px-4 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-5 lg:gap-y-10">
          {tarjetas.map((t, i) => (
            <TarjetaPrenda key={t.clave} tienda={tienda} tarjeta={t} prioridad={i < 4} />
          ))}
        </div>
      )}

      {paginas > 1 && (
        <div className="flex items-center justify-center gap-3 px-4 pt-6">
          {pagina > 1 && (
            <Link href={href({ pagina: String(pagina - 1) })} className="h-12 border border-[var(--ct-tinta)] px-5 text-sm leading-[3rem] font-medium">
              ← Anteriores
            </Link>
          )}
          <span className="text-sm text-[var(--ct-gris)]">
            Página {pagina} de {paginas}
          </span>
          {pagina < paginas && (
            <Link href={href({ pagina: String(pagina + 1) })} className="h-12 bg-[var(--ct-noche)] px-5 text-sm leading-[3rem] font-semibold text-[var(--ct-acentoClaro)]">
              Ver más →
            </Link>
          )}
        </div>
      )}

      {editorial ? <PieEditorial tienda={tienda} lineas={nombresLineas} /> : <Pie tienda={tienda} />}
      <BarraInferior />
    </main>
  );
}

export default function PaginaCatalogo(props: PageProps<"/c/[slug]">) {
  return (
    <Suspense fallback={<div className="min-h-dvh" aria-busy="true" />}>
      <Catalogo {...props} />
    </Suspense>
  );
}
