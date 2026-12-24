"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { BellRing, Check, ShoppingBag } from "lucide-react";
import { ordenTalla, type TarjetaCatalogo, type VarianteCatalogo } from "@/lib/catalogo/catalogo";
import { colorMuestra } from "@/lib/catalogo/colores";
import { normalizar } from "@/lib/inventario/prendas";
import { contarEvento, IconoWhatsapp, useBolsa } from "../../bolsa";
import type { MedioVisible } from "@/lib/catalogo/pago";
import { LineaMedios } from "../../componentes";
import { Galeria } from "./galeria";

const igual = (a: string | null | undefined, b: string | null | undefined) => normalizar(a ?? "") === normalizar(b ?? "");

export function SelectorPrenda({
  slug,
  tarjeta,
  mostrarCantidad,
  hayWhatsapp,
  linkPrenda,
  cabecera,
  sobreFoto,
  marcaAgua,
  medios = [],
}: {
  slug: string;
  tarjeta: TarjetaCatalogo;
  mostrarCantidad: boolean;
  hayWhatsapp: boolean;
  linkPrenda: string;
  cabecera: ReactNode;
  sobreFoto: ReactNode;
  /** Logo de la tienda para poner sobre las fotos (null = sin logo). */
  marcaAgua: string | null;
  /** Medios de pago de la tienda, para la línea de confianza bajo los botones. */
  medios?: MedioVisible[];
}) {
  const { agregar, pedir, abrir, palabras } = useBolsa();
  const tallas = useMemo(() => [...tarjeta.tallas].sort((a, b) => ordenTalla(a.talla, b.talla)), [tarjeta.tallas]);
  const colores = tarjeta.colores;
  const [talla, setTalla] = useState<string | null>(() => (tallas.length === 1 ? tallas[0].talla : null));
  const [color, setColor] = useState<string | null>(() => colores.find((c) => c.disponible)?.color ?? colores[0]?.color ?? null);
  const [falta, setFalta] = useState(false);
  const [agregada, setAgregada] = useState(false);

  // Una vista por prenda y por visita.
  useEffect(() => {
    const llave = `ct-vista:${slug}:${tarjeta.clave}`;
    try {
      if (sessionStorage.getItem(llave)) return;
      sessionStorage.setItem(llave, "1");
    } catch {
      // sin almacenamiento: se cuenta igual
    }
    contarEvento(slug, "vista", [tarjeta.clave]);
  }, [slug, tarjeta.clave]);

  const hayStock = (v: VarianteCatalogo) => v.stock > 0;
  const variantesDe = (t: string | null, c: string | null) =>
    tarjeta.variantes.filter((v) => (!tallas.length || !t || igual(v.talla, t)) && (!colores.length || !c || igual(v.color, c)));
  const tallaDisponible = (t: string) => variantesDe(t, color).some(hayStock);
  const colorDisponible = (c: string) => variantesDe(talla, c).some(hayStock);

  const completa = (!tallas.length || !!talla) && (!colores.length || !!color);
  const variante = completa ? (variantesDe(talla, color)[0] ?? null) : null;
  const agotada = completa && (!variante || variante.stock <= 0);

  // Fotos del color escogido: la principal (la del producto) y luego las extra de ese color.
  const fotoDeColor = (c: string | null) => (c ? tarjeta.variantes.find((v) => v.foto && igual(v.color, c))?.foto : null) ?? null;
  // En belleza cada aroma tiene su propia foto: al tocar "Mango" se ve el frasco de mango.
  const fotoDeTalla = (t: string | null) =>
    palabras.cosa !== "prenda" && t ? (tarjeta.variantes.find((v) => v.foto && igual(v.talla, t) && (!color || igual(v.color, color)))?.foto ?? null) : null;
  const principal = fotoDeTalla(talla) ?? fotoDeColor(color) ?? tarjeta.foto;
  const colorFotos = color ?? tarjeta.variantes.find((v) => v.foto === principal)?.color ?? null;
  const fotos = useMemo(
    () => [
      ...(principal ? [`/c/${slug}/foto/${principal}`] : []),
      ...tarjeta.fotosExtra.filter((f) => igual(f.color, colorFotos)).map((f) => `/c/${slug}/fotos/${f.id}`),
    ],
    [principal, colorFotos, tarjeta.fotosExtra, slug],
  );
  const foto = principal;
  // Si hay foto de cada color, los colores se escogen tocando la foto.
  const conFotoPorTalla = palabras.cosa !== "prenda" && new Set(tarjeta.variantes.map((v) => v.foto).filter(Boolean)).size > 1;
  const conFotoPorColor = colores.length > 1 && colores.some((c) => fotoDeColor(c.color) && fotoDeColor(c.color) !== tarjeta.foto);

  const precio = variante ? (variante.precioPromo ?? variante.precio) : (tarjeta.precioPromo ?? tarjeta.precio);

  const exigir = () => {
    if (completa) return true;
    setFalta(true);
    return false;
  };
  const linea = () => ({ productoId: variante?.id, nombre: tarjeta.nombre, talla: variante?.talla ?? null, color: variante?.color ?? null, cantidad: 1, precio, link: linkPrenda, bajoPedido: variante?.bajoPedido });

  return (
    <div className="md:grid md:grid-cols-2 md:gap-8 md:px-4 md:pt-6">
      <Galeria
        key={colorFotos ?? "-"}
        fotos={fotos}
        nombre={tarjeta.nombre}
        sobreFoto={sobreFoto}
        marcaAgua={marcaAgua}
        vacia={
          <span className="flex size-full items-center justify-center font-[family-name:var(--ct-serif)] text-7xl text-[var(--ct-acento)]/40">
            {tarjeta.nombre.slice(0, 1)}
          </span>
        }
      />

      <div className="space-y-5 px-4 pt-5 md:px-0 md:pt-0">
        <div className="space-y-2">{cabecera}</div>

        {tallas.length > 0 && (
          <div>
            <p className={`border-t border-[var(--ct-borde)] pt-5 pb-3 text-[13px] font-semibold ${falta && !talla ? "text-[#8c2a2a]" : ""}`}>
              {falta && !talla ? `Escoge tu ${palabras.tallaMin}` : palabras.talla}
            </p>
            <div className="flex flex-wrap gap-2">
              {tallas.map((t) => {
                const hay = tallaDisponible(t.talla);
                const activa = igual(talla, t.talla);
                return (
                  <button
                    key={t.talla}
                    type="button"
                    onClick={() => {
                      setTalla(t.talla);
                      setFalta(false);
                    }}
                    aria-pressed={activa}
                    className={`flex h-12 min-w-[52px] items-center justify-center px-3 text-sm font-medium ring-1 ${
                      activa
                        ? "bg-[var(--ct-tinta)] text-[var(--ct-fondo)] ring-[var(--ct-tinta)]"
                        : hay
                          ? "bg-white ring-[var(--ct-borde)]"
                          : "text-[var(--ct-gris)]/70 line-through ring-[var(--ct-borde)]"
                    }`}
                  >
                    {t.talla}
                  </button>
                );
              })}
            </div>
            {conFotoPorTalla && (
              <p className="pt-3 text-xs text-[var(--ct-acento)] italic">✦ Toca {palabras.laTalla === "la" ? "una" : "un"} {palabras.tallaMin} y la foto cambia</p>
            )}
          </div>
        )}

        {colores.length > 0 && (
          <div>
            <p className={`border-t border-[var(--ct-borde)] pt-5 pb-3 text-[13px] font-semibold ${falta && !color ? "text-[#8c2a2a]" : ""}`}>
              Color{color ? <span className="font-normal">: {color}</span> : null}
            </p>
            <div className="flex flex-wrap gap-3">
              {colores.map((c) => {
                const hex = colorMuestra(c.color);
                const activo = igual(color, c.color);
                const hay = colorDisponible(c.color);
                const miniatura = conFotoPorColor ? fotoDeColor(c.color) : null;
                const elegir = () => {
                  setColor(c.color);
                  setFalta(false);
                };
                if (conFotoPorColor) {
                  return (
                    <button
                      key={c.color}
                      type="button"
                      onClick={elegir}
                      aria-pressed={activo}
                      className={`flex w-[58px] flex-col items-center gap-1.5 text-[10.5px] ${activo ? "font-semibold text-[var(--ct-tinta)]" : "text-[var(--ct-gris)]"} ${hay ? "" : "opacity-45"}`}
                    >
                      <span
                        className={`relative block h-[70px] w-[56px] overflow-hidden bg-[var(--ct-suave)] ${
                          activo ? "ring-[1.5px] ring-[var(--ct-tinta)] ring-offset-2 ring-offset-[var(--ct-fondo)]" : "ring-1 ring-[var(--ct-borde)]"
                        }`}
                      >
                        {miniatura ? (
                          // eslint-disable-next-line @next/next/no-img-element -- miniatura
                          <img src={`/c/${slug}/foto/${miniatura}`} alt="" className="size-full object-cover" />
                        ) : (
                          <span className="block size-full" style={{ background: hex ?? "linear-gradient(135deg,#ddd,#999)" }} />
                        )}
                      </span>
                      <span className="w-full truncate text-center">{c.color}</span>
                    </button>
                  );
                }
                return (
                  <button
                    key={c.color}
                    type="button"
                    onClick={elegir}
                    aria-pressed={activo}
                    aria-label={c.color}
                    title={c.color}
                    className={`relative flex items-center gap-2 rounded-full ${hex ? "size-11 justify-center" : "h-11 px-4 text-sm font-medium ring-1 ring-[var(--ct-borde)]"} ${
                      activo ? "outline-[1.5px] outline-offset-2 outline-[var(--ct-tinta)]" : ""
                    } ${hay ? "" : "opacity-40"}`}
                    style={hex ? { background: hex, boxShadow: "inset 0 0 0 1px rgb(0 0 0 / 0.15)" } : undefined}
                  >
                    {hex ? null : c.color}
                    {!hay && hex && <span className="absolute h-0.5 w-12 rotate-45 bg-[#8c2a2a]" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
            {conFotoPorColor && <p className="pt-3 text-xs text-[var(--ct-acento)] italic">✦ Toca un color y las fotos cambian a ese color</p>}
          </div>
        )}

        {completa && !agotada && variante?.bajoPedido && (
          <p className="border-l-2 border-[var(--ct-acento)] bg-[var(--ct-suave)] px-3 py-2 text-[13px] leading-snug text-[var(--ct-tinta)]">
            <b className="font-semibold">Bajo pedido.</b> Se nos acabó{variante.talla ? ` en ${palabras.tallaMin} ${variante.talla}` : ""}, pero te lo
            pedimos: llega en unos días y te confirmamos por WhatsApp.
          </p>
        )}

        {completa && !agotada && variante && !variante.bajoPedido && (
          <p className="text-[13px] font-medium text-emerald-700">
            ● {mostrarCantidad && variante.stock < 99 ? `Disponible: ${variante.stock === 1 ? "queda 1" : `quedan ${variante.stock}`}` : "Disponible"}
            {variante.talla ? ` en ${palabras.tallaMin} ${variante.talla}` : ""}
            {variante.color ? ` ${variante.color.toLowerCase()}` : ""}
          </p>
        )}

        {agotada ? (
          <AvisoTalla slug={slug} clave={tarjeta.clave} talla={talla} color={color} />
        ) : (
          <div className="space-y-2.5 pt-2">
            {hayWhatsapp && (
              <button
                type="button"
                onClick={() => exigir() && pedir([linea()], [tarjeta.clave])}
                className="flex h-14 w-full items-center justify-center gap-2.5 bg-[var(--ct-noche)] text-xs font-semibold tracking-[0.2em] text-[var(--ct-acentoClaro)] uppercase"
              >
                <IconoWhatsapp className="size-5" /> Pedir por WhatsApp
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (!exigir() || !variante) return;
                agregar({
                  productoId: variante.id,
                  clave: tarjeta.clave,
                  nombre: tarjeta.nombre,
                  talla: variante.talla,
                  color: variante.color,
                  precio,
                  foto: foto ? `/c/${slug}/foto/${foto}` : null,
                  link: linkPrenda,
                  bajoPedido: variante.bajoPedido,
                });
                setAgregada(true);
              }}
              className="flex h-[52px] w-full items-center justify-center gap-2.5 border border-[var(--ct-tinta)] text-xs font-medium tracking-[0.2em] uppercase"
            >
              {agregada ? <Check className="size-4 text-emerald-600" /> : <ShoppingBag className="size-4" />}
              {agregada ? "Agregada a la bolsa" : "Agregar a la bolsa"}
            </button>
            {agregada && (
              <button type="button" onClick={abrir} className="w-full py-1 text-center text-sm font-semibold text-[var(--ct-acento)] underline">
                Ver mi bolsa y enviar el pedido
              </button>
            )}
            <LineaMedios medios={medios} />
          </div>
        )}
      </div>
    </div>
  );
}

function AvisoTalla({ slug, clave, talla, color }: { slug: string; clave: string; talla: string | null; color: string | null }) {
  const { palabras: p } = useBolsa();
  const [abierto, setAbierto] = useState(false);
  const [cliente, setCliente] = useState("");
  const [telefono, setTelefono] = useState("");
  const [estado, setEstado] = useState<{ ok?: boolean; error?: string; enviando?: boolean }>({});
  const que = [talla ? `${p.tallaMin} ${talla}` : null, color?.toLowerCase()].filter(Boolean).join(" ");
  const art = talla ? p.laTalla : "la";

  if (estado.ok) {
    return (
      <div className="space-y-1 border border-[var(--ct-acento)]/50 bg-[var(--ct-suave)] p-5">
        <p className="font-[family-name:var(--ct-serif)] text-2xl font-medium">Listo, te avisamos por WhatsApp</p>
        <p className="text-sm text-[var(--ct-gris)]">Apenas llegue {que ? `${art} ${que}` : `${p.esta} ${p.cosa}`}, la tienda te escribe.</p>
      </div>
    );
  }
  return (
    <div className="space-y-3 border border-[var(--ct-borde)] bg-white p-5">
      <div className="space-y-0.5">
        <p className="text-[10.5px] font-medium tracking-[0.22em] text-[var(--ct-acento)] uppercase">Agotad{p.o} por ahora</p>
        <p className="font-[family-name:var(--ct-serif)] text-2xl leading-tight font-medium">
          {que ? `${art === "la" ? "La" : "El"} ${que} se agotó` : "Esta opción se agotó"}
        </p>
        <p className="text-sm text-[var(--ct-gris)]">Déjanos tu WhatsApp y te escribimos apenas llegue.</p>
      </div>
      {!abierto ? (
        <button
          type="button"
          onClick={() => setAbierto(true)}
          className="flex h-14 w-full items-center justify-center gap-2.5 bg-[var(--ct-noche)] text-xs font-semibold tracking-[0.2em] text-[var(--ct-acentoClaro)] uppercase"
        >
          <BellRing className="size-4" /> Avísame cuando llegue
        </button>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setEstado({ enviando: true });
            try {
              const r = await fetch(`/c/${slug}/aviso`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ clave, talla, color, cliente, telefono }),
              });
              const j = (await r.json()) as { ok: boolean; error?: string };
              setEstado(j.ok ? { ok: true } : { error: j.error ?? "No se pudo guardar. Intenta otra vez." });
            } catch {
              setEstado({ error: "No hay conexión. Intenta otra vez." });
            }
          }}
          className="space-y-3"
        >
          <label className="block space-y-1">
            <span className="text-[10.5px] font-medium tracking-[0.22em] text-[var(--ct-gris)] uppercase">Tu nombre</span>
            <input
              value={cliente}
              onChange={(e) => setCliente(e.target.value)}
              maxLength={60}
              autoComplete="given-name"
              className="h-12 w-full border-b border-[var(--ct-tinta)]/60 bg-transparent px-1 text-base outline-none focus:border-[var(--ct-acento)]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[10.5px] font-medium tracking-[0.22em] text-[var(--ct-gris)] uppercase">Tu WhatsApp</span>
            <input
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              required
              inputMode="tel"
              autoComplete="tel"
              placeholder="300 123 4567"
              maxLength={20}
              className="h-12 w-full border-b border-[var(--ct-tinta)]/60 bg-transparent px-1 text-base outline-none focus:border-[var(--ct-acento)]"
            />
          </label>
          {estado.error && <p className="text-sm font-semibold text-[#c62f3f]">{estado.error}</p>}
          <button
            type="submit"
            disabled={estado.enviando}
            className="h-14 w-full bg-[var(--ct-noche)] text-xs font-semibold tracking-[0.2em] text-[var(--ct-acentoClaro)] uppercase disabled:opacity-60"
          >
            {estado.enviando ? "Guardando…" : "Avisarme por WhatsApp"}
          </button>
          <p className="text-center text-xs text-[var(--ct-gris)]">Solo usamos tu número para avisarte de esta prenda.</p>
        </form>
      )}
    </div>
  );
}
