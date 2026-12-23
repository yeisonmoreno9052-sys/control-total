import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { productosRegalo } from "@/lib/datos/catalogo-publico";
import { MAX_REGALO, MIN_REGALO } from "@/lib/catalogo/regalo";
import { ideasPublicas } from "@/lib/datos/ideas-caja";
import { BotonBolsa } from "../bolsa";
import { Encabezado, serif, versalitas } from "../componentes";
import { FranjaAviso, PieTienda } from "../editorial";
import { tiendaDe } from "../tienda";
import { ArmarCaja } from "./armar";

export async function generateMetadata({ params }: PageProps<"/c/[slug]/regalo">): Promise<Metadata> {
  const tienda = await tiendaDe((await params).slug);
  if (!tienda?.cajaRegalo) return { title: "Caja de regalo no disponible" };
  return {
    title: `Arma tu caja de regalo · ${tienda.nombre}`,
    description: `Escoge de ${MIN_REGALO} a ${MAX_REGALO} productos, ahorra hasta 10 % y agrega una dedicatoria.`,
  };
}

async function Regalo({ params, searchParams }: PageProps<"/c/[slug]/regalo">) {
  const tienda = await tiendaDe((await params).slug);
  if (!tienda?.cajaRegalo) notFound();
  const [productos, ideas] = await Promise.all([productosRegalo(tienda), ideasPublicas(tienda)]);
  const pedida = (await searchParams).idea;
  const ideaInicial = typeof pedida === "string" && ideas.some((i) => i.id === pedida) ? pedida : null;
  return (
    <main className="mx-auto max-w-6xl pb-40">
      {tienda.estilo === "editorial" && <FranjaAviso texto={tienda.aviso} />}
      <Encabezado tienda={tienda}>
        <BotonBolsa />
      </Encabezado>
      <div className="flex items-start gap-3 px-4 pt-5">
        <Link
          href={`/c/${tienda.slug}`}
          aria-label="Volver al catálogo"
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-[var(--ct-borde)]"
        >
          <ChevronLeft className="size-6" />
        </Link>
        <div className="min-w-0">
          <p className={`${versalitas} text-[var(--ct-acento)]`}>Para regalar</p>
          <h1 className={`${serif} text-[34px] leading-[1.05] font-medium`}>
            Arma tu caja de <i className="text-[var(--ct-acento)]">regalo</i>
          </h1>
          <p className="pt-1 text-sm text-[var(--ct-gris)]">
            Escoge de {MIN_REGALO} a {MAX_REGALO} productos. Con 4 ahorras 5 %, con 5 ahorras 7 % y desde 6, 10 %. Le ponemos tu dedicatoria.
          </p>
        </div>
      </div>
      {productos.length < MIN_REGALO ? (
        <div className="mx-4 mt-6 space-y-3 bg-white p-8 text-center ring-1 ring-[var(--ct-borde)]">
          <p className={`${serif} text-2xl font-medium`}>Estamos llenando la vitrina</p>
          <p className="text-sm text-[var(--ct-gris)]">Muy pronto podrás armar tu caja. Mientras, mira el catálogo.</p>
          <Link href={`/c/${tienda.slug}`} className="inline-flex h-12 items-center bg-[var(--ct-noche)] px-6 text-xs font-semibold tracking-[0.18em] text-[var(--ct-acentoClaro)] uppercase">
            Ver el catálogo
          </Link>
        </div>
      ) : (
        <ArmarCaja productos={productos} ideas={ideas} ideaInicial={ideaInicial} hayWhatsapp={!!tienda.whatsapp} />
      )}
      <PieTienda tienda={tienda} />
    </main>
  );
}

export default function PaginaRegalo(props: PageProps<"/c/[slug]/regalo">) {
  return (
    <Suspense>
      <Regalo {...props} />
    </Suspense>
  );
}
