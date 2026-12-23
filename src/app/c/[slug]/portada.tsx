"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useBolsa } from "./bolsa";

export type Diapositiva = { clave: string; foto: string; nombre: string; precio: string };

const CADA_MS = 5000;

/** El texto de la portada: en el celular a 20 px del borde; en el computador, alineado con la página (max-w-6xl). */
const alineado = "inset-x-5 md:left-[max(1.25rem,calc(50%-36rem+1rem))] md:right-[max(1.25rem,calc(50%-36rem+1rem))]";

/**
 * Portada del catálogo: va pasando, con un fundido lento, por las prendas más nuevas
 * que tienen foto. La foto ocupa todo el ancho, con una sombra negra a la izquierda
 * para que el texto se lea. Quien pide menos movimiento ve solo la primera.
 */
/** Pasa sola de una diapositiva a la otra (menos con "reducir movimiento" o la pestaña oculta). */
export function useRotar(hay: number) {
  const [actual, setActual] = useState(0);
  const [quieta, setQuieta] = useState(false);

  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    const revisar = () => setQuieta(m.matches);
    revisar();
    m.addEventListener("change", revisar);
    return () => m.removeEventListener("change", revisar);
  }, []);

  useEffect(() => {
    if (hay < 2 || quieta) return;
    const id = window.setInterval(() => {
      if (!document.hidden) setActual((a) => (a + 1) % hay);
    }, CADA_MS);
    return () => window.clearInterval(id);
  }, [hay, quieta]);

  return { actual: Math.min(actual, Math.max(0, hay - 1)), setActual, quieta };
}

export function Puntos({ items, actual, elegir }: { items: { id: string; nombre: string }[]; actual: number; elegir: (i: number) => void }) {
  if (items.length < 2) return null;
  return (
    <span className="flex items-center gap-1.5" role="tablist" aria-label="Diapositivas de la portada">
      {items.map((x, i) => (
        <button key={x.id} type="button" role="tab" aria-selected={i === actual} aria-label={x.nombre} onClick={() => elegir(i)} className="flex h-6 items-center">
          <i className={`block h-[2px] transition-all duration-500 ${i === actual ? "w-6 bg-[var(--ct-acentoClaro)]" : "w-3 bg-white/50"}`} />
        </button>
      ))}
    </span>
  );
}

export type BannerPublico = { id: string; titulo: string; texto: string | null; href: string | null; foto: string };

/**
 * Banners propios de la tienda ("Navidad: 15% en kits"): la foto ocupa todo el cuadro,
 * con una sombra abajo para que la frase se lea. Toda la foto es un enlace si lleva a algo.
 */
export function PortadaBanners({ banners }: { banners: BannerPublico[] }) {
  const { actual, setActual, quieta } = useRotar(banners.length);
  const b = banners[actual];
  if (!b) return null;
  // Banner de solo imagen: la imagen ya trae su texto, así que se ve completa (sin recortar),
  // sin sombra ni letras encima; los lados se llenan con la misma imagen difuminada.
  const soloImagen = !b.titulo;

  // Todos de solo imagen: la imagen va completa, a su tamaño natural. En el celular de borde
  // a borde; en el computador sobre una franja del color de la tienda (marco), al ancho de
  // la página. Pasan una tras otra con el mismo fundido.
  if (banners.every((x) => !x.titulo)) {
    return (
      <section
        aria-label="Novedades de la tienda"
        className="relative bg-[var(--ct-noche)] md:mx-[calc(50%-50vw)] md:px-5 md:pt-7 md:pb-3"
      >
        <div className="relative mx-auto max-w-6xl md:shadow-[0_12px_40px_rgba(0,0,0,0.35)]">
          {banners.map((x, i) => {
            const img = (
              // eslint-disable-next-line @next/next/no-img-element -- la foto ya viene achicada
              <img src={x.foto} alt="Novedades de la tienda" loading={i === 0 ? "eager" : "lazy"} className="block h-auto w-full" />
            );
            const capa = `${i === 0 ? "relative" : "absolute inset-0"} transition-opacity duration-[1400ms] ease-out ${
              i === actual ? "opacity-100" : "pointer-events-none opacity-0"
            }`;
            return x.href ? (
              <Link key={x.id} href={x.href} aria-label="Ver ahora" className={`block ${capa}`}>
                {img}
              </Link>
            ) : (
              <div key={x.id} className={capa}>
                {img}
              </div>
            );
          })}
        </div>
        {banners.length > 1 && (
          <div className="flex justify-center py-2 md:pt-3 md:pb-0">
            <Puntos items={banners.map((x, i) => ({ id: x.id, nombre: `Banner ${i + 1}` }))} actual={actual} elegir={setActual} />
          </div>
        )}
      </section>
    );
  }

  const contenido = (
    <>
      <p key={b.id} className="animate-[ct-aparecer_700ms_ease-out_both]" aria-live="polite">
        <span className="block font-[family-name:var(--ct-serif)] text-[34px] leading-[1.05] font-medium sm:text-[42px] md:text-[56px]">{b.titulo}</span>
        {b.texto && <span className="mt-2 block max-w-md text-sm leading-snug text-white/85 md:text-base">{b.texto}</span>}
      </p>
      {b.href && (
        <span className="mt-4 inline-flex h-10 items-center border border-white/80 px-5 text-[11px] font-medium tracking-[0.2em] uppercase">
          Ver ahora
        </span>
      )}
    </>
  );
  return (
    <section aria-label="Novedades de la tienda" className="relative h-[300px] overflow-hidden bg-[var(--ct-noche)] text-white sm:h-[380px] md:mx-[calc(50%-50vw)] md:h-[460px]">
      {banners.map((x, i) =>
        x.titulo ? (
          // eslint-disable-next-line @next/next/no-img-element -- la foto ya viene achicada
          <img
            key={x.id}
            src={x.foto}
            alt=""
            loading={i === 0 ? "eager" : "lazy"}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-[1400ms] ease-out ${i === actual ? "opacity-100" : "opacity-0"} ${
              i === actual && !quieta ? "animate-[ct-acercar_7s_ease-out_both]" : ""
            }`}
          />
        ) : (
          <div key={x.id} className={`absolute inset-0 transition-opacity duration-[1400ms] ease-out ${i === actual ? "opacity-100" : "opacity-0"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- la foto ya viene achicada */}
            <img src={x.foto} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-70 blur-2xl" />
            {/* eslint-disable-next-line @next/next/no-img-element -- la foto ya viene achicada */}
            <img src={x.foto} alt="Novedades de la tienda" loading={i === 0 ? "eager" : "lazy"} className="absolute inset-0 h-full w-full object-contain" />
          </div>
        ),
      )}
      {soloImagen ? (
        b.href && <Link href={b.href} aria-label="Ver ahora" className="absolute inset-0" />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-t from-[var(--ct-noche)]/90 via-[var(--ct-noche)]/35 via-[55%] to-transparent" />
      )}
      {soloImagen ? null : b.href ? (
        <Link href={b.href} className={`absolute bottom-6 block pr-16 md:bottom-12 ${alineado}`}>
          {contenido}
        </Link>
      ) : (
        <div className={`absolute bottom-6 pr-16 md:bottom-12 ${alineado}`}>{contenido}</div>
      )}
      <div className="absolute right-5 bottom-7 md:right-[max(1.25rem,calc(50%-36rem+1rem))] md:bottom-12">
        <Puntos items={banners.map((x, i) => ({ id: x.id, nombre: x.titulo || `Banner ${i + 1}` }))} actual={actual} elegir={setActual} />
      </div>
    </section>
  );
}

export function Portada({ slug, mes, diapositivas }: { slug: string; mes: string; diapositivas: Diapositiva[] }) {
  const { palabras } = useBolsa();
  const hay = diapositivas.length;
  const { actual, setActual, quieta } = useRotar(hay);

  if (!hay) return null;
  const d = diapositivas[actual];

  return (
    <section aria-label="Lo más nuevo" className="relative h-[300px] overflow-hidden bg-[var(--ct-noche)] text-white sm:h-[360px] md:mx-[calc(50%-50vw)] md:h-[440px]">
      {diapositivas.map((x, i) => (
        // eslint-disable-next-line @next/next/no-img-element -- la foto ya viene achicada
        <img
          key={x.clave}
          src={`/c/${slug}/foto/${x.foto}`}
          alt=""
          loading={i === 0 ? "eager" : "lazy"}
          className={`absolute inset-y-0 right-0 h-full w-[68%] object-cover transition-opacity duration-[1400ms] ease-out sm:w-1/2 md:right-[max(0px,calc(50%-36rem))] md:w-[min(50%,36rem)] ${
            i === actual ? "opacity-100" : "opacity-0"
          } ${i === actual && !quieta ? "animate-[ct-acercar_7s_ease-out_both]" : ""}`}
        />
      ))}
      <div className="absolute inset-0 bg-gradient-to-r from-[var(--ct-noche)] from-[34%] via-[var(--ct-noche)]/70 via-[50%] to-transparent to-[85%]" />
      <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/40 to-transparent" />
      {/* En el computador, la foto termina en el borde de la página con un fundido suave. */}
      <div className="absolute inset-y-0 right-0 hidden w-[max(0px,calc(50%-36rem))] bg-[var(--ct-noche)] md:block" />

      <div className={`absolute top-7 bottom-6 flex flex-col md:top-14 md:bottom-12 ${alineado}`}>
        <p className="text-[10.5px] font-medium tracking-[0.22em] text-[var(--ct-acentoClaro)] uppercase">Colección de {mes}</p>
        <p className="mt-3 font-[family-name:var(--ct-serif)] text-[42px] leading-[1] font-medium md:text-[64px]">
          Descubre
          <br />
          lo <i className="text-[var(--ct-acentoClaro)]">nuevo</i>
        </p>
        <span className="mt-4 h-px w-10 bg-[var(--ct-acentoClaro)]/70" aria-hidden="true" />
        <p key={d.clave} className="mt-3 max-w-[52%] md:max-w-sm animate-[ct-aparecer_700ms_ease-out_both] text-sm leading-snug" aria-live="polite">
          <span className="block font-[family-name:var(--ct-serif)] text-lg leading-tight">{d.nombre}</span>
          <span className="text-[13px] tracking-[0.06em] text-white/80">{d.precio}</span>
        </p>
        <div className="mt-auto flex items-center justify-between gap-3">
          <Link
            href={`/c/${slug}/p/${d.clave}`}
            className="inline-flex h-10 items-center border border-white/80 px-5 text-[11px] font-medium tracking-[0.2em] uppercase backdrop-blur-[2px] transition hover:bg-white hover:text-[var(--ct-noche)]"
          >
            Ver {palabras.laCosa} {palabras.cosa}
          </Link>
          <Puntos items={diapositivas.map((x) => ({ id: x.clave, nombre: x.nombre }))} actual={actual} elegir={setActual} />
        </div>
      </div>
    </section>
  );
}
