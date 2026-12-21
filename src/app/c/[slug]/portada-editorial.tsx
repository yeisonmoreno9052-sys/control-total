"use client";

// Portada del estilo "Lujo editorial": texto grande a un lado sobre el color de la marca y la
// foto al otro (en el celular, la foto arriba y el texto abajo). Va pasando sola por los banners
// de la tienda, o por los productos más nuevos si no tiene banners.
import Link from "next/link";
import { Puntos, useRotar } from "./portada";

export type DiapositivaEditorial = { id: string; antetitulo: string; titulo: string; texto: string | null; foto: string; href: string | null; boton: string };

export function PortadaEditorial({ items, regalo }: { items: DiapositivaEditorial[]; regalo: string | null }) {
  const { actual, setActual, quieta } = useRotar(items.length);
  const d = items[actual];
  if (!d) return null;
  return (
    <section
      aria-label="Portada"
      className="grid bg-[var(--ct-noche)] text-white md:mx-[calc(50%-50vw)] md:min-h-[560px] md:grid-cols-[1.05fr_1fr]"
    >
      <div className="relative h-[340px] overflow-hidden md:order-2 md:h-auto">
        {items.map((x, i) => (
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
        ))}
        <div className="absolute right-4 bottom-3 md:right-6 md:bottom-6">
          <Puntos items={items.map((x) => ({ id: x.id, nombre: x.titulo }))} actual={actual} elegir={setActual} />
        </div>
      </div>
      <div className="flex flex-col justify-center gap-5 px-6 py-9 md:py-16 md:pr-14 md:pl-[max(1.5rem,calc(50vw-36rem+1rem))]">
        <p key={`a-${d.id}`} className="animate-[ct-aparecer_700ms_ease-out_both] text-[10.5px] font-medium tracking-[0.24em] text-[var(--ct-acentoClaro)] uppercase">
          {d.antetitulo}
        </p>
        <h2 key={`t-${d.id}`} className="max-w-xl animate-[ct-aparecer_700ms_ease-out_both] font-[family-name:var(--ct-serif)] text-[44px] leading-[1] font-medium md:text-[72px]">
          {d.titulo}
        </h2>
        {d.texto && <p className="max-w-md text-[15px] leading-relaxed text-white/80">{d.texto}</p>}
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          {regalo && (
            <Link
              href={regalo}
              className="inline-flex h-13 items-center justify-center bg-[var(--ct-acentoClaro)] px-7 text-[11.5px] font-semibold tracking-[0.2em] text-[var(--ct-noche)] uppercase transition hover:brightness-105"
            >
              Arma tu caja
            </Link>
          )}
          {d.href && (
            <Link
              href={d.href}
              className="inline-flex h-13 items-center justify-center border border-white/80 px-7 text-[11.5px] font-semibold tracking-[0.2em] uppercase transition hover:bg-white hover:text-[var(--ct-noche)]"
            >
              {d.boton}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
