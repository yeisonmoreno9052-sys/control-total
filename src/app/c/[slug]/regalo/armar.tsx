"use client";

// "Arma tu caja de regalo": la clienta toca los aromas que quiere (de 3 a 5 productos),
// ve cuánto ahorra, escribe la dedicatoria y manda el pedido por WhatsApp.
// El descuento se vuelve a calcular en el servidor al guardar el pedido.
import { useEffect, useRef, useState } from "react";
import { Check, Gift, Minus, Plus, Sparkles, X } from "lucide-react";
import type { TarjetaCatalogo, VarianteCatalogo } from "@/lib/catalogo/catalogo";
import { ahorroRegalo, conDescuento, descuentoRegalo, MAX_REGALO, MIN_REGALO } from "@/lib/catalogo/regalo";
import type { IdeaPublica } from "@/lib/datos/ideas-caja";
import { formatearPesos } from "@/lib/formato";
import { useBolsa } from "../bolsa";

const serif = "font-[family-name:var(--ct-serif)]";

type Elegido = {
  productoId: string;
  clave: string;
  nombre: string;
  variante: string | null;
  talla: string | null;
  color: string | null;
  precio: number;
  foto: string | null;
  cantidad: number;
  bajoPedido?: boolean;
};

const nombreVariante = (v: VarianteCatalogo) => [v.talla, v.color].filter(Boolean).join(" · ") || null;

/** Hoy en Colombia, para que no se pueda escoger una fecha pasada. */
function hoyBogota() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
}

const elegido = (t: TarjetaCatalogo, v: VarianteCatalogo, cantidad = 1): Elegido => ({
  productoId: v.id,
  clave: t.clave,
  nombre: t.nombre,
  variante: nombreVariante(v),
  talla: v.talla,
  color: v.color,
  precio: v.precioPromo ?? v.precio,
  foto: v.foto ?? t.foto,
  cantidad,
  bajoPedido: v.bajoPedido,
});

/** Los productos de una idea que hoy se pueden pedir (con stock), sin pasarse del máximo de la caja. */
function productosDeIdea(idea: IdeaPublica, productos: TarjetaCatalogo[]): { lista: Elegido[]; faltan: number } {
  const porId = new Map<string, { t: TarjetaCatalogo; v: VarianteCatalogo }>();
  for (const t of productos) for (const v of t.variantes) porId.set(v.id, { t, v });
  const lista: Elegido[] = [];
  let faltan = 0;
  for (const id of idea.productoIds.slice(0, MAX_REGALO)) {
    const x = porId.get(id);
    const ya = lista.find((e) => e.productoId === id);
    if (!x || (ya?.cantidad ?? 0) >= x.v.stock) {
      faltan++;
      continue;
    }
    if (ya) ya.cantidad++;
    else lista.push(elegido(x.t, x.v));
  }
  return { lista, faltan };
}

export function ArmarCaja({
  productos,
  ideas = [],
  ideaInicial = null,
  hayWhatsapp,
}: {
  productos: TarjetaCatalogo[];
  ideas?: IdeaPublica[];
  /** Idea que se toca desde el inicio del catálogo (?idea=…): llega ya cargada. */
  ideaInicial?: string | null;
  hayWhatsapp: boolean;
}) {
  const { slug, pedir, palabras } = useBolsa();
  const [elegidos, setElegidos] = useState<Elegido[]>([]);
  const [ideaElegida, setIdeaElegida] = useState<{ id: string; faltan: number } | null>(null);
  const vitrina = useRef<HTMLDivElement>(null);
  const [paso, setPaso] = useState<"escoger" | "tarjeta">("escoger");
  const [para, setPara] = useState("");
  const [de, setDe] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [fecha, setFecha] = useState("");
  const [sinPrecio, setSinPrecio] = useState(false);

  const n = elegidos.reduce((s, e) => s + e.cantidad, 0);
  const descuento = descuentoRegalo(n);
  const subtotal = elegidos.reduce((s, e) => s + e.precio * e.cantidad, 0);
  const ahorro = ahorroRegalo(elegidos, descuento);
  const lleno = n >= MAX_REGALO;
  const listo = n >= MIN_REGALO;
  const cantidadDe = (id: string) => elegidos.find((e) => e.productoId === id)?.cantidad ?? 0;

  const sumar = (t: TarjetaCatalogo, v: VarianteCatalogo) => {
    if (lleno || cantidadDe(v.id) >= v.stock) return;
    setElegidos((lista) =>
      lista.some((e) => e.productoId === v.id)
        ? lista.map((e) => (e.productoId === v.id ? { ...e, cantidad: e.cantidad + 1 } : e))
        : [...lista, elegido(t, v)],
    );
  };

  /** Carga en la caja los productos de una idea; la clienta los puede cambiar después. */
  const usarIdea = (idea: IdeaPublica) => {
    const { lista, faltan } = productosDeIdea(idea, productos);
    setElegidos(lista);
    setIdeaElegida({ id: idea.id, faltan });
    vitrina.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Llegó tocando una idea en el inicio: se carga una sola vez al abrir.
  const cargada = useRef(false);
  useEffect(() => {
    if (cargada.current || !ideaInicial) return;
    cargada.current = true;
    const idea = ideas.find((i) => i.id === ideaInicial);
    if (!idea) return;
    const { lista, faltan } = productosDeIdea(idea, productos);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial única desde el link
    setElegidos(lista);
    setIdeaElegida({ id: idea.id, faltan });
  }, [ideaInicial, ideas, productos]);

  // Solo salen las ideas que todavía se pueden armar con lo que hay.
  const ideasVisibles = ideas
    .map((idea) => {
      const { lista } = productosDeIdea(idea, productos);
      const piezas = lista.reduce((s, e) => s + e.cantidad, 0);
      const total = lista.reduce((s, e) => s + conDescuento(e.precio, descuentoRegalo(piezas)) * e.cantidad, 0);
      return { idea, piezas, total };
    })
    .filter((x) => x.piezas >= MIN_REGALO);
  const quitar = (id: string) =>
    setElegidos((lista) => lista.map((e) => (e.productoId === id ? { ...e, cantidad: e.cantidad - 1 } : e)).filter((e) => e.cantidad > 0));

  const enviar = () => {
    if (!listo) return;
    pedir(
      elegidos.map((e) => ({
        productoId: e.productoId,
        nombre: e.nombre,
        talla: e.talla,
        color: e.color,
        cantidad: e.cantidad,
        precio: conDescuento(e.precio, descuento),
        bajoPedido: e.bajoPedido,
      })),
      [...new Set(elegidos.map((e) => e.clave))],
      false,
      { para: para.trim(), de: de.trim(), mensaje: mensaje.trim(), fecha, sinPrecio, descuento, ahorro },
    );
  };

  const faltan = MIN_REGALO - n;
  const estado = !n
    ? `Toca ${MIN_REGALO} a ${MAX_REGALO} productos para tu caja`
    : faltan > 0
      ? `Te ${faltan === 1 ? "falta 1" : `faltan ${faltan}`} para armar tu caja`
      : n === 3
        ? "¡Lista! Agrega 1 más y ahorras 5 %"
        : n === 4
          ? "¡Lista con 5 %! Agrega 1 más y ahorras 7 %"
          : n === 5
            ? "¡Lista con 7 %! Agrega 1 más y ahorras 10 %"
            : n >= MAX_REGALO
              ? "¡Caja llena con 10 % de descuento!"
              : "¡Caja grande con 10 % de descuento!";

  const [minFecha] = useState(hoyBogota);

  if (paso === "tarjeta") {
    return (
      <section className="mx-4 mt-6 space-y-5 bg-white p-5 ring-1 ring-[var(--ct-borde)]">
        <div className="flex items-center gap-3">
          <Gift className="size-7 text-[var(--ct-acento)]" aria-hidden="true" />
          <h2 className={`${serif} text-[26px] leading-tight font-medium`}>La tarjeta de tu regalo</h2>
        </div>
        <ul className="space-y-1.5 text-[14px]">
          {elegidos.map((e) => (
            <li key={e.productoId} className="flex justify-between gap-3">
              <span className="min-w-0">
                {e.cantidad > 1 ? `${e.cantidad} × ` : ""}
                {e.nombre}
                {e.variante ? <span className="text-[var(--ct-gris)]"> · {e.variante}</span> : null}
              </span>
              <span className="shrink-0 tabular-nums">{formatearPesos(conDescuento(e.precio, descuento) * e.cantidad)}</span>
            </li>
          ))}
          <li className="flex justify-between border-t border-[var(--ct-borde)] pt-2 font-semibold">
            <span>{descuento ? `Total con ${descuento} % de descuento` : "Total"}</span>
            <span className="tabular-nums">{formatearPesos(subtotal - ahorro)}</span>
          </li>
        </ul>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo id="para" etiqueta="Para">
            <input id="para" value={para} onChange={(e) => setPara(e.target.value)} maxLength={40} placeholder="Nombre de quien la recibe" className={entrada} />
          </Campo>
          <Campo id="de" etiqueta="De">
            <input id="de" value={de} onChange={(e) => setDe(e.target.value)} maxLength={40} placeholder="Tu nombre" className={entrada} />
          </Campo>
        </div>
        <Campo id="mensaje" etiqueta="Dedicatoria" ayuda={`${mensaje.length}/200`}>
          <textarea
            id="mensaje"
            value={mensaje}
            onChange={(e) => setMensaje(e.target.value)}
            maxLength={200}
            rows={3}
            placeholder="Feliz cumpleaños, te quiero mucho…"
            className={`${entrada} h-auto py-3`}
          />
        </Campo>
        <Campo id="fecha" etiqueta="¿Para cuándo la necesitas?" ayuda="Opcional. Te confirmamos por WhatsApp.">
          <input id="fecha" type="date" min={minFecha} value={fecha} onChange={(e) => setFecha(e.target.value)} className={`${entrada} max-w-xs`} />
        </Campo>
        <label className="flex cursor-pointer items-start gap-3 bg-[var(--ct-fondo)] p-4">
          <input type="checkbox" checked={sinPrecio} onChange={(e) => setSinPrecio(e.target.checked)} className="mt-0.5 size-5 accent-[var(--ct-acento)]" />
          <span>
            <span className="block text-[15px] font-medium">Es para enviar directo a quien la recibe</span>
            <span className="block text-[13px] text-[var(--ct-gris)]">La caja va sin precios, solo con tu dedicatoria.</span>
          </span>
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={enviar}
            disabled={!hayWhatsapp}
            className="h-14 flex-1 bg-[var(--ct-noche)] px-6 text-sm font-semibold tracking-[0.12em] text-[var(--ct-acentoClaro)] uppercase disabled:opacity-50"
          >
            Pedir mi caja
          </button>
          <button type="button" onClick={() => setPaso("escoger")} className="h-14 border border-[var(--ct-tinta)]/40 px-6 text-sm font-medium">
            Cambiar productos
          </button>
        </div>
      </section>
    );
  }

  return (
    <>
      {ideasVisibles.length > 0 && (
        <section aria-labelledby="ideas-caja" className="pt-6">
          <div className="flex items-center gap-2 px-4">
            <Sparkles className="size-4 text-[var(--ct-acento)]" aria-hidden="true" />
            <h2 id="ideas-caja" className={`${serif} text-[22px] leading-tight font-medium`}>
              Ideas para tu caja
            </h2>
          </div>
          <p className="px-4 pt-0.5 text-[13px] text-[var(--ct-gris)]">Toca una y te la armamos. Puedes cambiar lo que quieras.</p>
          <ul className="flex snap-x gap-3 overflow-x-auto px-4 pt-3 pb-1 [scrollbar-width:none] md:grid md:grid-cols-3 md:overflow-visible lg:grid-cols-4">
            {ideasVisibles.map(({ idea, piezas, total }) => {
              const activa = ideaElegida?.id === idea.id;
              return (
                <li key={idea.id} className="w-[62%] shrink-0 snap-start sm:w-[40%] md:w-auto">
                  <button
                    type="button"
                    onClick={() => usarIdea(idea)}
                    aria-pressed={activa}
                    className={`block w-full bg-white text-left ring-1 ${activa ? "ring-2 ring-[var(--ct-acento)]" : "ring-[var(--ct-borde)]"}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={idea.foto} alt={idea.nombre} loading="lazy" className="aspect-[4/5] w-full bg-[var(--ct-fondo)] object-cover" />
                    <span className="block space-y-0.5 p-3">
                      <span className="block text-[14px] leading-snug font-medium">{idea.nombre}</span>
                      <span className="block text-[13px] text-[var(--ct-gris)]">
                        {piezas} productos · {formatearPesos(total)}
                      </span>
                      <span className="block pt-1 text-[11px] font-semibold tracking-[0.14em] text-[var(--ct-acento)] uppercase">
                        {activa ? "En tu caja ✓" : "La quiero"}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div ref={vitrina} className="scroll-mt-24">
        {ideasVisibles.length > 0 && (
          <h2 className={`${serif} px-4 pt-6 text-[22px] leading-tight font-medium`}>{ideaElegida ? "Cámbiala a tu gusto" : "O escoge tú cada producto"}</h2>
        )}
        {ideaElegida && ideaElegida.faltan > 0 && (
          <p className="mx-4 mt-2 bg-[var(--ct-fondo)] p-3 text-[13px]">
            {ideaElegida.faltan === 1 ? "Un producto de esa idea se agotó" : `${ideaElegida.faltan} productos de esa idea se agotaron`}: escoge
            otro abajo.
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-6 px-4 pt-6 sm:grid-cols-3 lg:grid-cols-4">
        {productos.map((t) => {
          const variantes = t.variantes.filter((v) => v.stock > 0);
          const sueltas = variantes.length === 1 && !nombreVariante(variantes[0]);
          const enCaja = variantes.reduce((s, v) => s + cantidadDe(v.id), 0);
          return (
            <article key={t.clave} className={`relative bg-white ring-1 ${enCaja ? "ring-2 ring-[var(--ct-acento)]" : "ring-[var(--ct-borde)]"}`}>
              {enCaja > 0 && (
                <span className="absolute top-2 right-2 z-10 flex size-7 items-center justify-center rounded-full bg-[var(--ct-acento)] text-xs font-bold text-white">
                  {enCaja}
                </span>
              )}
              <div className="flex aspect-square items-center justify-center bg-white p-3">
                {t.foto ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/c/${slug}/foto/${t.foto}`} alt={t.nombre} loading="lazy" className="size-full object-contain" />
                ) : (
                  <Gift className="size-10 text-[var(--ct-gris)]" aria-hidden="true" />
                )}
              </div>
              <div className="space-y-2 p-3 pt-0">
                <p className="text-[14px] leading-snug font-medium">{t.nombre}</p>
                <p className="text-[13px] text-[var(--ct-gris)]">{formatearPesos(t.precioPromo ?? t.precio)}</p>
                {sueltas ? (
                  <Contador
                    cantidad={cantidadDe(variantes[0].id)}
                    sumar={() => sumar(t, variantes[0])}
                    quitar={() => quitar(variantes[0].id)}
                    puedeSumar={!lleno && cantidadDe(variantes[0].id) < variantes[0].stock}
                    nombre={t.nombre}
                  />
                ) : (
                  <ul aria-label={`${palabras.tallas} de ${t.nombre}`} className="flex flex-wrap gap-1.5">
                    {variantes.map((v) => {
                      const c = cantidadDe(v.id);
                      const puede = !lleno && c < v.stock;
                      return (
                        <li key={v.id}>
                          <button
                            type="button"
                            onClick={() => (c ? quitar(v.id) : sumar(t, v))}
                            aria-pressed={c > 0}
                            aria-label={c ? `Quitar ${nombreVariante(v)} de la caja` : `Agregar ${nombreVariante(v)}`}
                            className={`inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-[12.5px] font-medium ring-1 ${
                              c
                                ? "bg-[var(--ct-acento)] text-white ring-[var(--ct-acento)]"
                                : puede
                                  ? "bg-white ring-[var(--ct-borde)]"
                                  : "bg-white text-[var(--ct-gris)] opacity-60 ring-[var(--ct-borde)]"
                            }`}
                          >
                            {c > 0 && <Check className="size-3.5" aria-hidden="true" />}
                            {nombreVariante(v)}
                            {c > 1 ? ` ×${c}` : ""}
                            {c > 0 && <X className="ml-0.5 size-3.5 opacity-80" aria-hidden="true" />}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Barra fija abajo: cuántos van, el ahorro y el botón para seguir. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--ct-borde)] bg-white/96 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-6px_20px_rgba(0,0,0,0.08)] backdrop-blur">
        <div className="mx-auto max-w-6xl space-y-2">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {Array.from({ length: MAX_REGALO }, (_, i) => (
              <span key={i} className={`h-1.5 flex-1 rounded-full ${i < n ? "bg-[var(--ct-acento)]" : "bg-[var(--ct-borde)]"}`} />
            ))}
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p role="status" className="text-[13px] font-medium">
                {estado}
              </p>
              {n > 0 && (
                <p className="text-[13px] text-[var(--ct-gris)]">
                  <button type="button" onClick={() => setElegidos([])} className="mr-2 font-medium text-[var(--ct-acento)] underline underline-offset-2">
                    Vaciar
                  </button>
                  {n} {n === 1 ? palabras.cosa : palabras.cosas} ·{" "}
                  {descuento ? (
                    <>
                      <s>{formatearPesos(subtotal)}</s> <b className="text-[var(--ct-tinta)]">{formatearPesos(subtotal - ahorro)}</b>
                    </>
                  ) : (
                    formatearPesos(subtotal)
                  )}
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={!listo}
              onClick={() => {
                setPaso("tarjeta");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="h-12 shrink-0 bg-[var(--ct-noche)] px-5 text-xs font-semibold tracking-[0.14em] text-[var(--ct-acentoClaro)] uppercase disabled:opacity-40"
            >
              Seguir
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

const entrada =
  "h-12 w-full border border-[var(--ct-borde)] bg-white px-3 text-base outline-none placeholder:text-sm placeholder:text-[var(--ct-gris)] focus:border-[var(--ct-acento)]";

function Campo({ id, etiqueta, ayuda, children }: { id: string; etiqueta: string; ayuda?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-[13px] font-medium">
        {etiqueta}
      </label>
      {children}
      {ayuda && <p className="text-xs text-[var(--ct-gris)]">{ayuda}</p>}
    </div>
  );
}

function Contador({ cantidad, sumar, quitar, puedeSumar, nombre }: { cantidad: number; sumar: () => void; quitar: () => void; puedeSumar: boolean; nombre: string }) {
  if (!cantidad) {
    return (
      <button
        type="button"
        onClick={sumar}
        disabled={!puedeSumar}
        className="h-10 w-full rounded-full text-[12.5px] font-semibold ring-1 ring-[var(--ct-acento)] text-[var(--ct-acento)] disabled:opacity-40"
      >
        Agregar a la caja
      </button>
    );
  }
  return (
    <div className="flex items-center justify-between">
      <button type="button" onClick={quitar} aria-label={`Quitar ${nombre}`} className="flex size-10 items-center justify-center rounded-full ring-1 ring-[var(--ct-borde)]">
        <Minus className="size-4" />
      </button>
      <span className="text-sm font-semibold">{cantidad}</span>
      <button
        type="button"
        onClick={sumar}
        disabled={!puedeSumar}
        aria-label={`Agregar otro ${nombre}`}
        className="flex size-10 items-center justify-center rounded-full ring-1 ring-[var(--ct-borde)] disabled:opacity-40"
      >
        <Plus className="size-4" />
      </button>
    </div>
  );
}
