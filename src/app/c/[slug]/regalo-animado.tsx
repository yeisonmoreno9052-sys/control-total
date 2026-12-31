"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * Tarjeta "Arma tu caja de regalo" de la portada. Al tocarla, la caja dibujada
 * abre la tapa, salen unos destellos y después entra a armar la caja.
 */
export function TarjetaCajaRegalo({ href, serif }: { href: string; serif: string }) {
  const router = useRouter();
  const [abierta, setAbierta] = useState(false);

  const abrir = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (abierta) return;
    router.prefetch(href);
    const sinMovimiento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setAbierta(true);
    window.setTimeout(() => router.push(href), sinMovimiento ? 0 : 950);
  };

  return (
    <a
      href={href}
      onClick={abrir}
      data-abierta={abierta || undefined}
      className="caja-regalo group mx-4 mt-5 flex items-center gap-4 bg-[var(--ct-noche)] p-4 text-[var(--ct-acentoClaro)] shadow-sm md:mt-8 md:p-6"
    >
      <span aria-hidden="true" className="relative flex size-16 shrink-0 items-center justify-center rounded-full bg-[var(--ct-acentoClaro)]/15">
        <svg viewBox="0 0 64 64" className="caja-svg size-11 overflow-visible">
          {/* destellos que salen de la caja */}
          <g className="caja-destellos" fill="currentColor">
            <circle cx="24" cy="30" r="2.2" />
            <circle cx="40" cy="28" r="1.8" />
            <path d="M32 22l1.6 3.6 3.6 1.6-3.6 1.6L32 32.4l-1.6-3.6-3.6-1.6 3.6-1.6z" />
          </g>
          {/* cuerpo */}
          <rect x="12" y="32" width="40" height="26" rx="2.5" fill="var(--ct-acento)" />
          <rect x="29" y="32" width="6" height="26" fill="currentColor" />
          {/* tapa con moño */}
          <g className="caja-tapa">
            <rect x="9" y="24" width="46" height="9" rx="2.5" fill="var(--ct-acento)" stroke="var(--ct-noche)" strokeWidth="1" />
            <rect x="29" y="24" width="6" height="9" fill="currentColor" />
            <path d="M32 24c-3-7-12-9-12-3 0 3 6 3 12 3zM32 24c3-7 12-9 12-3 0 3-6 3-12 3z" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" />
          </g>
        </svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className={`${serif} block text-[22px] leading-tight font-medium text-white`}>
          Arma tu caja de <i className="text-[var(--ct-acentoClaro)]">regalo</i>
        </span>
        <span className="block text-[12.5px] text-white/75">Escoge 3 a 8 productos y ahorra hasta 10 %. Con dedicatoria.</span>
      </span>
      <span aria-hidden="true" className="text-xl">
        ›
      </span>
      <style>{`
        .caja-regalo .caja-tapa { transform-box: fill-box; transform-origin: 0% 100%; transition: transform .55s cubic-bezier(.3,1.4,.5,1); }
        .caja-regalo .caja-destellos { opacity: 0; transform: translateY(6px); transition: opacity .3s ease .2s, transform .6s ease .2s; }
        .caja-regalo:hover .caja-tapa { transform: rotate(-8deg) translateY(-2px); }
        .caja-regalo[data-abierta] .caja-tapa { transform: rotate(-38deg) translate(-4px,-10px); }
        .caja-regalo[data-abierta] .caja-destellos { opacity: 1; transform: translateY(-16px); }
        .caja-regalo .caja-svg { animation: caja-saludo 4s ease-in-out 1.2s infinite; transform-origin: 50% 100%; }
        .caja-regalo[data-abierta] .caja-svg { animation: none; }
        @keyframes caja-saludo { 0%, 84%, 100% { transform: rotate(0) } 88% { transform: rotate(-6deg) } 92% { transform: rotate(5deg) } 96% { transform: rotate(-3deg) } }
        @media (prefers-reduced-motion: reduce) { .caja-regalo .caja-svg { animation: none } .caja-regalo * { transition: none !important } }
      `}</style>
    </a>
  );
}
