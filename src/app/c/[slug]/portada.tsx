"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useBolsa } from "./bolsa";

export type Diapositiva = { clave: string; foto: string; nombre: string; precio: string };

const CADA_MS = 5000;

/**
 * Portada del catálogo: va pasando, con un fundido lento, por las prendas más nuevas
 * que tienen foto. La foto ocupa todo el ancho, con una sombra negra a la izquierda
 * para que el texto se lea. Quien pide menos movimiento ve solo la primera.
 */
export function Portada({ slug, mes, diapositivas }: { slug: string; mes: string; diapositivas: Diapositiva[] }) {
  const { palabras } = useBolsa();
  const [actual, setActual] = useState(0);
  const [quieta, setQuieta] = useState(false);
  const hay = diapositivas.length;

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

  if (!hay) return null;
  const d = diapositivas[actual];

  return (
    <section aria-label="Lo más nuevo" className="relative h-[300px] overflow-hidden bg-[var(--ct-noche)] text-white sm:h-[360px]">
      {diapositivas.map((x, i) => (
        // eslint-disable-next-line @next/next/no-img-element -- la foto ya viene achicada
        <img
          key={x.clave}
          src={`/c/${slug}/foto/${x.foto}`}
          alt=""
          loading={i === 0 ? "eager" : "lazy"}
          className={`absolute inset-y-0 right-0 h-full w-[68%] object-cover transition-opacity duration-[1400ms] ease-out sm:w-1/2 ${
            i === actual ? "opacity-100" : "opacity-0"
          } ${i === actual && !quieta ? "animate-[ct-acercar_7s_ease-out_both]" : ""}`}
        />
      ))}
      <div className="absolute inset-0 bg-gradient-to-r from-[var(--ct-noche)] from-[34%] via-[var(--ct-noche)]/70 via-[50%] to-transparent to-[85%]" />
      <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/40 to-transparent" />

      <div className="absolute inset-x-5 top-7 bottom-6 flex flex-col">
        <p className="text-[10.5px] font-medium tracking-[0.22em] text-[var(--ct-acentoClaro)] uppercase">Colección de {mes}</p>
        <p className="mt-3 font-[family-name:var(--ct-serif)] text-[42px] leading-[1] font-medium">
          Descubre
          <br />
          lo <i className="text-[var(--ct-acentoClaro)]">nuevo</i>
        </p>
        <span className="mt-4 h-px w-10 bg-[var(--ct-acentoClaro)]/70" aria-hidden="true" />
        <p key={d.clave} className="mt-3 max-w-[52%] animate-[ct-aparecer_700ms_ease-out_both] text-sm leading-snug" aria-live="polite">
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
          {hay > 1 && (
            <span className="flex items-center gap-1.5" role="tablist" aria-label="Prendas de la portada">
              {diapositivas.map((x, i) => (
                <button
                  key={x.clave}
                  type="button"
                  role="tab"
                  aria-selected={i === actual}
                  aria-label={x.nombre}
                  onClick={() => setActual(i)}
                  className="flex h-6 items-center"
                >
                  <i className={`block h-[2px] transition-all duration-500 ${i === actual ? "w-6 bg-[var(--ct-acentoClaro)]" : "w-3 bg-white/50"}`} />
                </button>
              ))}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
