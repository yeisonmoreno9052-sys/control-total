// Piezas del estilo "Lujo editorial" del catálogo (se prende por tienda en /emy).
// Todo sale de lo que la tienda ya tiene: categorías, aromas, ideas de caja y datos de pago.
import Link from "next/link";
import type { DatosPago } from "@/lib/catalogo/pago";
import { colorAroma } from "@/lib/catalogo/aromas";
import type { IdeaPublica } from "@/lib/datos/ideas-caja";
import { categoriasCatalogo, type TiendaPublica } from "@/lib/datos/catalogo-publico";
import { MediosDePago, Pie, serif, urlFotoPublica, versalitas } from "./componentes";

export function FranjaAviso({ texto }: { texto: string }) {
  if (!texto) return null;
  return (
    <p className="bg-[var(--ct-noche)] px-4 py-2 text-center text-[10.5px] font-medium tracking-[0.2em] text-[var(--ct-acentoClaro)] uppercase md:mx-[calc(50%-50vw)]">
      {texto}
    </p>
  );
}

/** Menú de líneas en el encabezado (solo en computador). */
export function MenuLineas({ slug, lineas, regalo }: { slug: string; lineas: string[]; regalo: boolean }) {
  return (
    <nav aria-label="Líneas" className="hidden items-center gap-7 text-[12.5px] tracking-[0.08em] text-[var(--ct-acentoClaro)]/90 lg:flex">
      {lineas.map((l) => (
        <Link key={l} href={`/c/${slug}?cat=${encodeURIComponent(l)}`} className="hover:text-white">
          {l}
        </Link>
      ))}
      {regalo && (
        <Link href={`/c/${slug}/regalo`} className="hover:text-white">
          Cajas de regalo
        </Link>
      )}
    </nav>
  );
}

/** Lo que la tienda promete, según lo que de verdad tiene prendido. */
function promesasDe(tienda: TiendaPublica): [string, string][] {
  const p: [string, string][] = [];
  if (tienda.cajaRegalo) {
    p.push(["Dedicatoria impresa", "En una tarjeta elegante"]);
    p.push(["Envío sin precios", "Directo a quien la recibe"]);
  }
  const pago: DatosPago = tienda.pago;
  if (pago.envios) p.push(["Envíos", "Te confirmamos el valor por WhatsApp"]);
  if (pago.recoger) p.push(["Recoge en la tienda", "Sin costo de envío"]);
  if (pago.cuentas.length) p.push(["Paga fácil", "Transferencia o en efectivo"]);
  if (tienda.whatsapp) p.push(["Pide por WhatsApp", "Te respondemos rápido"]);
  return p.slice(0, 4);
}

export function Promesas({ tienda }: { tienda: TiendaPublica }) {
  const p = promesasDe(tienda);
  if (p.length < 2) return null;
  return (
    <ul className="grid grid-cols-2 border-b border-[var(--ct-borde)] md:grid-cols-4">
      {p.map(([t, s], i) => (
        <li
          key={t}
          className={`px-3 py-5 text-center md:py-7 ${i % 2 === 0 ? "border-r" : "md:border-r"} border-[var(--ct-borde)] ${i < 2 ? "border-b md:border-b-0" : ""} md:last:border-r-0`}
        >
          <b className={`${serif} block text-[19px] leading-tight font-semibold md:text-[21px]`}>{t}</b>
          <span className="text-[11.5px] text-[var(--ct-gris)]">{s}</span>
        </li>
      ))}
    </ul>
  );
}

function Titulo({ antes, cursiva, link }: { antes: string; cursiva: string; link?: { href: string; texto: string } }) {
  return (
    <div className="flex items-end justify-between gap-3 px-4 pb-5">
      <h2 className={`${serif} text-[34px] leading-none font-medium md:text-[46px]`}>
        {antes} <i className="text-[var(--ct-acento)]">{cursiva}</i>
      </h2>
      {link && (
        <Link href={link.href} className="shrink-0 border-b border-current pb-0.5 text-[10.5px] tracking-[0.18em] uppercase">
          {link.texto}
        </Link>
      )}
    </div>
  );
}

export function Lineas({ slug, lineas, palabraCosas }: { slug: string; lineas: { nombre: string; productos: number; foto: string | null }[]; palabraCosas: string }) {
  if (lineas.length < 2) return null;
  return (
    <section aria-label="Compra por línea" className="pt-14 md:pt-20">
      <Titulo antes="Compra por" cursiva="línea" />
      <div className="flex snap-x gap-3 overflow-x-auto px-4 [scrollbar-width:none] md:grid md:grid-cols-[repeat(auto-fit,minmax(0,1fr))] md:gap-5 md:overflow-visible [&::-webkit-scrollbar]:hidden">
        {lineas.map((l) => (
          <Link
            key={l.nombre}
            href={`/c/${slug}?cat=${encodeURIComponent(l.nombre)}`}
            className="group relative flex aspect-[3/4] w-[72%] shrink-0 snap-start flex-col overflow-hidden bg-[var(--ct-suave)] sm:w-[45%] md:w-auto"
          >
            {!l.foto && (
              <span aria-hidden="true" className={`${serif} absolute inset-0 m-auto flex items-center justify-center pb-16 text-[140px] text-[var(--ct-acento)]/25 italic`}>
                {l.nombre.charAt(0)}
              </span>
            )}
            {l.foto && (
              // eslint-disable-next-line @next/next/no-img-element -- foto ya achicada
              <img
                src={urlFotoPublica(slug, l.foto)}
                alt=""
                loading="lazy"
                className="absolute inset-0 m-auto h-[72%] w-[80%] object-contain mix-blend-multiply transition duration-700 group-hover:scale-105"
              />
            )}
            <span className="mt-auto bg-gradient-to-t from-[var(--ct-noche)]/85 to-transparent p-6 pt-16 text-white">
              <span className={`${versalitas} block text-white/80`}>
                {l.productos} {palabraCosas}
              </span>
              <span className={`${serif} block text-[30px] leading-tight font-medium`}>{l.nombre}</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function Aromas({ slug, aromas, palabra }: { slug: string; aromas: { nombre: string; productos: number }[]; palabra: string }) {
  if (aromas.length < 3) return null;
  return (
    <section aria-label={`Encuentra tu ${palabra}`} className="pt-14 md:pt-20">
      <Titulo antes="Encuentra tu" cursiva={palabra} />
      <ul className="flex gap-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:grid md:grid-cols-6 md:gap-x-6 md:gap-y-8 md:overflow-visible [&::-webkit-scrollbar]:hidden">
        {aromas.map((a) => (
          <li key={a.nombre} className="w-[84px] shrink-0 md:w-auto">
            <Link href={`/c/${slug}?t=${encodeURIComponent(a.nombre)}`} className="group flex flex-col items-center gap-2 text-center">
              <span
                aria-hidden="true"
                className="block size-[70px] rounded-full shadow-[inset_0_-12px_24px_rgba(0,0,0,0.12)] ring-1 ring-black/5 transition group-hover:scale-105 md:size-[92px]"
                style={{ background: colorAroma(a.nombre) }}
              />
              <span className="text-[12.5px] leading-tight">{a.nombre}</span>
              <span className="-mt-1.5 text-[10.5px] text-[var(--ct-gris)]">
                {a.productos} {a.productos === 1 ? "producto" : "productos"}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function IdeasInicio({ slug, ideas }: { slug: string; ideas: IdeaPublica[] }) {
  return (
    <section aria-label="Ideas para regalar" className="pt-14 md:pt-20">
      <Titulo antes="Ideas para" cursiva="regalar" link={{ href: `/c/${slug}/regalo`, texto: "Arma la tuya" }} />
      {ideas.length > 0 && (
        <ul className="flex snap-x gap-3 overflow-x-auto px-4 [scrollbar-width:none] md:grid md:grid-cols-4 md:gap-5 md:overflow-visible [&::-webkit-scrollbar]:hidden">
          {ideas.slice(0, 4).map((i) => (
            <li key={i.id} className="w-[62%] shrink-0 snap-start sm:w-[40%] md:w-auto">
              <Link href={`/c/${slug}/regalo?idea=${i.id}`} className="group block bg-white ring-1 ring-[var(--ct-borde)]">
                <span className="block overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={i.foto} alt={i.nombre} loading="lazy" className="aspect-[4/5] w-full object-cover transition duration-700 group-hover:scale-105" />
                </span>
                <span className="block p-4">
                  <span className={`${serif} block text-[21px] leading-tight font-semibold`}>{i.nombre}</span>
                  <span className={`${versalitas} mt-1 block text-[var(--ct-acento)]`}>La quiero</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link
        href={`/c/${slug}/regalo`}
        className="mx-4 mt-6 flex flex-col gap-3 bg-[var(--ct-noche)] p-6 text-white md:flex-row md:items-center md:justify-between md:px-9 md:py-8"
      >
        <span className={`${serif} text-[28px] leading-tight font-medium md:text-[32px]`}>
          Arma tu caja de <i className="text-[var(--ct-acentoClaro)]">regalo</i>
        </span>
        <span className="text-[13px] text-white/80">Escoge de 3 a 8 productos · ahorra hasta 10 % · con dedicatoria</span>
        <span className="inline-flex h-12 items-center justify-center self-start bg-[var(--ct-acentoClaro)] px-7 text-[11px] font-semibold tracking-[0.2em] text-[var(--ct-noche)] uppercase md:self-auto">
          Empezar
        </span>
      </Link>
    </section>
  );
}

export function PieEditorial({ tienda, lineas }: { tienda: TiendaPublica; lineas: string[] }) {
  const ig = tienda.instagram;
  return (
    <>
      <MediosDePago tienda={tienda} className="mt-20 border-b border-white/10" />
      <footer className="bg-[var(--ct-noche)] text-white/85 md:mx-[calc(50%-50vw)]">
        <div className="mx-auto grid max-w-6xl gap-9 px-6 pt-14 pb-8 sm:grid-cols-2 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <p className={`${serif} text-[28px] font-semibold tracking-[0.28em] text-white uppercase`}>{tienda.nombre}</p>
            {tienda.direccion && <p className="mt-2 text-[13px]">{tienda.direccion}</p>}
          </div>
          {lineas.length > 0 && (
            <div>
              <p className={`${versalitas} mb-3 text-[var(--ct-acentoClaro)]`}>Tienda</p>
              <ul className="space-y-2 text-[13px]">
                {lineas.map((l) => (
                  <li key={l}>
                    <Link href={`/c/${tienda.slug}?cat=${encodeURIComponent(l)}`} className="hover:text-white">
                      {l}
                    </Link>
                  </li>
                ))}
                {tienda.cajaRegalo && (
                  <li>
                    <Link href={`/c/${tienda.slug}/regalo`} className="hover:text-white">
                      Cajas de regalo
                    </Link>
                  </li>
                )}
              </ul>
            </div>
          )}
          <div>
            <p className={`${versalitas} mb-3 text-[var(--ct-acentoClaro)]`}>Cómo comprar</p>
            <ul className="space-y-2 text-[13px]">
              <li>Agrega a la bolsa</li>
              <li>Envía tu pedido por WhatsApp</li>
              <li>{tienda.pago.envios ? "Te lo enviamos" : "Lo recoges"}</li>
            </ul>
          </div>
          <div>
            <p className={`${versalitas} mb-3 text-[var(--ct-acentoClaro)]`}>Contacto</p>
            <ul className="space-y-2 text-[13px]">
              {tienda.whatsapp && (
                <li>
                  <a href={`https://wa.me/${tienda.whatsapp}`} target="_blank" rel="noopener" className="hover:text-white">
                    WhatsApp
                  </a>
                </li>
              )}
              {ig && (
                <li>
                  <a href={`https://instagram.com/${ig}`} target="_blank" rel="noopener" className="hover:text-white">
                    @{ig}
                  </a>
                </li>
              )}
            </ul>
          </div>
        </div>
        <p className="border-t border-white/10 px-4 py-5 text-center text-[11px] text-white/50">
          Precios y disponibilidad al día con el inventario · Catálogo hecho con Control Total · EMY TELECOM
        </p>
      </footer>
    </>
  );
}

/** El pie que toca según el estilo de la tienda (para las páginas de producto y de regalo). */
export async function PieTienda({ tienda }: { tienda: TiendaPublica }) {
  if (tienda.estilo !== "editorial") return <Pie tienda={tienda} />;
  const lineas = [...new Set((await categoriasCatalogo(tienda)).map((c) => c.split(" - ")[0]))].slice(0, 4);
  return <PieEditorial tienda={tienda} lineas={lineas} />;
}
