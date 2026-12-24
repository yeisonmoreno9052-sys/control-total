"use client";

// Bolsa de compras del catálogo: el cliente junta varias prendas y manda un solo
// WhatsApp con todo el pedido. La bolsa se guarda en este celular; al pedir, el pedido
// queda guardado en Control Total con su número ("Pedido #12") y aparta las tallas.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { Minus, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import { PALABRAS_ROPA, type Palabras } from "@/lib/catalogo/palabras";
import { describirLinea, linkWhatsapp, mensajePedido, type LineaPedido } from "@/lib/catalogo/catalogo";
import { bloqueEntregaYPago, esPagoACuotas, PAGO_EN_TIENDA, type DatosClienta, type DatosPago } from "@/lib/catalogo/pago";
import { cierreConRegalo, type RegaloGuardado } from "@/lib/catalogo/regalo";
import { formatearPesos } from "@/lib/formato";
import { PanelFinalizar, type PedidoListo } from "./finalizar";

export type ItemBolsa = {
  /** Producto exacto (talla y color). */
  productoId: string;
  /** Prenda, para contar el pedido. */
  clave: string;
  nombre: string;
  talla: string | null;
  color: string | null;
  precio: number;
  cantidad: number;
  foto: string | null;
  link: string;
  bajoPedido?: boolean;
};

type Bolsa = {
  items: ItemBolsa[];
  agregar: (item: Omit<ItemBolsa, "cantidad">) => void;
  cambiar: (productoId: string, cantidad: number) => void;
  abrir: () => void;
  /** Abre el último paso (nombre, entrega y pago); de ahí sale el WhatsApp. */
  pedir: (lineas: LineaPedido[], claves: string[], deBolsa?: boolean, regalo?: CajaRegalo | null) => void;
  slug: string;
  tienda: string;
  whatsapp: string | null;
  /** Cómo habla la tienda: "talla"/"prenda" o "aroma"/"producto". */
  palabras: Palabras;
};

const Contexto = createContext<Bolsa | null>(null);

export function useBolsa() {
  const b = useContext(Contexto);
  if (!b) throw new Error("useBolsa fuera del catálogo");
  return b;
}

const MAX_ITEMS = 30;

function leer(clave: string): ItemBolsa[] {
  try {
    const crudo = localStorage.getItem(clave);
    const lista = crudo ? (JSON.parse(crudo) as ItemBolsa[]) : [];
    return Array.isArray(lista) ? lista.slice(0, MAX_ITEMS) : [];
  } catch {
    return [];
  }
}

const montado = () => () => {};

export function contarEvento(slug: string, tipo: "vista" | "pedido", claves: string[]) {
  try {
    const cuerpo = JSON.stringify({ tipo, claves });
    if (navigator.sendBeacon?.(`/c/${slug}/evento`, new Blob([cuerpo], { type: "application/json" }))) return;
    void fetch(`/c/${slug}/evento`, { method: "POST", body: cuerpo, keepalive: true, headers: { "Content-Type": "application/json" } });
  } catch {
    // Contar es opcional: el pedido sigue aunque falle.
  }
}

/** Caja de regalo: los datos de la tarjeta y cuánto se ahorra (las líneas ya llevan el descuento). */
export type CajaRegalo = RegaloGuardado & { ahorro: number };

type Pendiente = { lineas: LineaPedido[]; claves: string[]; deBolsa: boolean; regalo: CajaRegalo | null };

export function ProveedorBolsa({
  slug,
  tienda,
  whatsapp,
  pago,
  palabras = PALABRAS_ROPA,
  children,
}: {
  slug: string;
  tienda: string;
  whatsapp: string | null;
  pago: DatosPago;
  palabras?: Palabras;
  children: ReactNode;
}) {
  const llave = `ct-bolsa:${slug}`;
  const [items, setItems] = useState<ItemBolsa[]>([]);
  const [abierta, setAbierta] = useState(false);
  const [pendiente, setPendiente] = useState<Pendiente | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState<PedidoListo | null>(null);
  const enCliente = useSyncExternalStore(montado, () => true, () => false);

  useEffect(() => {
    const t = setTimeout(() => setItems(leer(llave)), 0);
    return () => clearTimeout(t);
  }, [llave]);

  const guardar = useCallback(
    (nuevos: ItemBolsa[]) => {
      setItems(nuevos);
      try {
        localStorage.setItem(llave, JSON.stringify(nuevos));
      } catch {
        // Sin almacenamiento (modo privado): la bolsa dura mientras la página esté abierta.
      }
    },
    [llave],
  );

  const pedir = useCallback((lineas: LineaPedido[], claves: string[], deBolsa = false, regalo: CajaRegalo | null = null) => {
    setAbierta(false);
    setListo(null);
    setPendiente({ lineas, claves, deBolsa, regalo });
  }, []);

  /** Guarda el pedido con su número y abre WhatsApp con el mensaje. */
  const enviar = useCallback(
    (datos: DatosClienta) => {
      if (!whatsapp || !pendiente) return;
      const { lineas, claves, deBolsa, regalo } = pendiente;
      contarEvento(slug, "pedido", claves);
      // La pestaña se abre ya, en el toque: si se abre después de guardar, el celular la bloquea.
      const ventana = window.open("", "_blank");
      if (ventana) ventana.opener = null;
      setEnviando(true);
      const total = lineas.reduce((s, l) => s + l.precio * l.cantidad, 0);
      const ir = (numero: number | null) => {
        const cierre = bloqueEntregaYPago(pago, datos);
        const conRegalo = regalo ? cierreConRegalo(regalo, regalo.ahorro, cierre) : cierre;
        const url = linkWhatsapp(whatsapp, mensajePedido(tienda, lineas, numero, datos.nombre, conRegalo, palabras));
        const deNuevo =
          datos.formaPago && datos.formaPago !== PAGO_EN_TIENDA && !esPagoACuotas(datos.formaPago)
            ? linkWhatsapp(whatsapp, `¡Hola ${tienda}! Les envío el comprobante de pago${numero ? ` del Pedido #${numero}` : ""} 🧾`)
            : url;
        setListo({ numero, total, datos, urlWhatsapp: deNuevo });
        setEnviando(false);
        if (numero && deBolsa) guardar([]);
        if (ventana && !ventana.closed) ventana.location.href = url;
        else window.location.href = url;
      };
      const conProducto = lineas.filter((l) => l.productoId);
      if (!conProducto.length) return ir(null);
      // Si guardar el pedido falla o tarda, el WhatsApp sale igual, solo que sin número.
      const control = new AbortController();
      const espera = setTimeout(() => control.abort(), 5000);
      fetch(`/c/${slug}/pedido`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lineas: conProducto.map((l) => ({ productoId: l.productoId, cantidad: l.cantidad })),
          cliente: datos.nombre,
          entrega: datos.entrega,
          ciudad: datos.ciudad,
          direccion: datos.direccion,
          formaPago: datos.formaPago,
          ...(regalo && {
            regalo: { para: regalo.para, de: regalo.de, mensaje: regalo.mensaje, sinPrecio: regalo.sinPrecio, fecha: regalo.fecha },
          }),
        }),
        signal: control.signal,
      })
        .then((r) => r.json() as Promise<{ ok: boolean; numero?: number }>)
        .then((r) => ir(r.ok && r.numero ? r.numero : null))
        .catch(() => ir(null))
        .finally(() => clearTimeout(espera));
    },
    [slug, tienda, whatsapp, pago, pendiente, guardar, palabras],
  );

  const valor = useMemo<Bolsa>(
    () => ({
      items,
      slug,
      tienda,
      whatsapp,
      palabras,
      pedir,
      abrir: () => setAbierta(true),
      agregar: (item) => {
        const actual = leer(llave);
        const ya = actual.find((i) => i.productoId === item.productoId);
        const nuevos = ya
          ? actual.map((i) => (i.productoId === item.productoId ? { ...i, cantidad: Math.min(20, i.cantidad + 1) } : i))
          : [...actual, { ...item, cantidad: 1 }].slice(-MAX_ITEMS);
        guardar(nuevos);
      },
      cambiar: (productoId, cantidad) => {
        const nuevos = leer(llave)
          .map((i) => (i.productoId === productoId ? { ...i, cantidad: Math.min(20, cantidad) } : i))
          .filter((i) => i.cantidad > 0);
        guardar(nuevos);
      },
    }),
    [items, slug, tienda, whatsapp, palabras, pedir, llave, guardar],
  );

  return (
    <Contexto.Provider value={valor}>
      {children}
      {enCliente && abierta && <PanelBolsa cerrar={() => setAbierta(false)} />}
      {enCliente && pendiente && (
        <PanelFinalizar
          pago={pago}
          total={pendiente.lineas.reduce((s, l) => s + l.precio * l.cantidad, 0)}
          unidades={pendiente.lineas.reduce((s, l) => s + l.cantidad, 0)}
          cosas={[palabras.cosa, palabras.cosas]}
          listo={listo}
          enviando={enviando}
          enviar={enviar}
          cerrar={() => {
            setPendiente(null);
            setListo(null);
          }}
        />
      )}
    </Contexto.Provider>
  );
}

/** Botón de la bolsa para el encabezado, con cuántas prendas lleva. */
export function BotonBolsa() {
  const { items, abrir, palabras } = useBolsa();
  const n = items.reduce((s, i) => s + i.cantidad, 0);
  return (
    <button
      type="button"
      onClick={abrir}
      aria-label={n ? `Ver mi bolsa: ${n} ${palabras.cosas}` : "Ver mi bolsa"}
      className="relative flex size-10 items-center justify-center rounded-full text-[var(--ct-acentoClaro)] ring-1 ring-[var(--ct-acentoClaro)]/40"
    >
      <ShoppingBag className="size-5" />
      {n > 0 && (
        <span className="absolute -top-1 -right-1 flex min-w-5 items-center justify-center rounded-full bg-[var(--ct-acento)] px-1 text-xs font-bold text-white">
          {n}
        </span>
      )}
    </button>
  );
}

/** Barra de abajo: si hay algo en la bolsa, "Ver mi pedido"; si no, escribir por WhatsApp. */
export function BarraInferior({ soloBolsa = false }: { soloBolsa?: boolean }) {
  const { items, abrir, whatsapp, tienda, palabras } = useBolsa();
  const n = items.reduce((s, i) => s + i.cantidad, 0);
  const total = items.reduce((s, i) => s + i.cantidad * i.precio, 0);
  if (n > 0) {
    return (
      <div className="fixed inset-x-0 bottom-0 z-30 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:inset-x-auto md:right-6 md:bottom-6 md:p-0">
        <button
          type="button"
          onClick={abrir}
          className="mx-auto flex h-14 w-full max-w-xl items-center justify-between bg-[var(--ct-noche)] px-5 md:w-auto md:gap-8 md:rounded-full md:px-7 text-sm font-semibold tracking-[0.08em] text-white shadow-xl shadow-black/25"
        >
          <span className="flex items-center gap-2">
            <ShoppingBag className="size-5 text-[var(--ct-acentoClaro)]" /> Ver mi pedido ({n})
          </span>
          <span className="text-[var(--ct-acentoClaro)]">{formatearPesos(total)}</span>
        </button>
      </div>
    );
  }
  // En la página de una prenda ya está "Pedir por WhatsApp": no se repite abajo.
  if (!whatsapp || soloBolsa) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:inset-x-auto md:right-6 md:bottom-6 md:p-0">
      <a
        href={linkWhatsapp(whatsapp, `¡Hola ${tienda}! Vi el catálogo y quiero preguntar por ${palabras.laCosa === "la" ? "una" : "un"} ${palabras.cosa}.`)}
        target="_blank"
        rel="noopener"
        aria-label="Escríbenos por WhatsApp"
        className="mx-auto flex h-14 w-full max-w-xl items-center justify-center gap-2.5 bg-[var(--ct-noche)] text-xs font-semibold tracking-[0.2em] text-[var(--ct-acentoClaro)] uppercase shadow-xl shadow-black/25 md:size-16 md:rounded-full md:ring-2 md:ring-[var(--ct-acentoClaro)]/50 md:transition md:hover:scale-105"
      >
        <IconoWhatsapp className="size-5 md:size-7" /> <span className="md:sr-only">Escríbenos por WhatsApp</span>
      </a>
    </div>
  );
}

function PanelBolsa({ cerrar }: { cerrar: () => void }) {
  const { items, cambiar, pedir, whatsapp, palabras } = useBolsa();
  const total = items.reduce((s, i) => s + i.cantidad * i.precio, 0);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && cerrar();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [cerrar]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" onClick={cerrar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Mi bolsa"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-lg flex-col bg-[var(--ct-fondo)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--ct-borde)] px-5 py-4">
          <h2 className="font-[family-name:var(--ct-serif)] text-[28px] leading-none font-medium">
            Mi <i className="text-[var(--ct-acento)]">bolsa</i>
          </h2>
          <button type="button" onClick={cerrar} aria-label="Cerrar" className="flex size-10 items-center justify-center rounded-full bg-black/5">
            <X className="size-5" />
          </button>
        </div>
        {items.length === 0 ? (
          <div className="space-y-2 px-6 py-12 text-center">
            <ShoppingBag className="mx-auto size-9 text-[var(--ct-acento)]" strokeWidth={1.25} aria-hidden="true" />
            <p className="font-[family-name:var(--ct-serif)] text-2xl font-medium">Tu bolsa está vacía</p>
            <p className="text-sm text-[var(--ct-gris)]">
              {palabras.cosa === "prenda" ? "Escoge una prenda, su talla y su color, y" : `Escoge un producto y su ${palabras.tallaMin}, y`} toca &quot;Agregar
              a la bolsa&quot;.
            </p>
            <button type="button" onClick={cerrar} className="mt-3 h-12 bg-[var(--ct-noche)] px-6 text-xs font-semibold tracking-[0.2em] text-[var(--ct-acentoClaro)] uppercase">
              Ver el catálogo
            </button>
          </div>
        ) : (
          <>
            <ul className="flex-1 divide-y divide-[var(--ct-borde)] overflow-y-auto px-5">
              {items.map((i) => (
                <li key={i.productoId} className="flex items-center gap-3 py-3">
                  <div className="h-20 w-16 shrink-0 overflow-hidden bg-[var(--ct-suave)]">
                    {i.foto && (
                      // eslint-disable-next-line @next/next/no-img-element -- foto ya achicada al subirla
                      <img src={i.foto} alt="" className="size-full object-cover" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-[family-name:var(--ct-serif)] text-lg leading-tight font-medium">{i.nombre}</p>
                    <p className="text-sm text-[var(--ct-gris)]">{describirLinea({ nombre: "", talla: i.talla, color: i.color }, palabras).replace(/^ · /, "") || " "}</p>
                    <p className="text-sm font-semibold tracking-[0.04em]">{formatearPesos(i.precio * i.cantidad)}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => cambiar(i.productoId, i.cantidad - 1)}
                      aria-label={i.cantidad === 1 ? "Quitar" : "Una menos"}
                      className="flex size-10 items-center justify-center rounded-full border border-[var(--ct-borde)] bg-white"
                    >
                      {i.cantidad === 1 ? <Trash2 className="size-4" /> : <Minus className="size-4" />}
                    </button>
                    <span className="w-6 text-center font-bold">{i.cantidad}</span>
                    <button
                      type="button"
                      onClick={() => cambiar(i.productoId, i.cantidad + 1)}
                      aria-label="Una más"
                      className="flex size-10 items-center justify-center rounded-full border border-[var(--ct-borde)] bg-white"
                    >
                      <Plus className="size-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <div className="space-y-3 border-t border-[var(--ct-borde)] px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <div className="flex items-baseline justify-between">
                <span className="text-[11px] font-medium tracking-[0.22em] text-[var(--ct-gris)] uppercase">Total</span>
                <span className="text-2xl font-semibold tracking-[0.04em]">{formatearPesos(total)}</span>
              </div>
              {whatsapp ? (
                <button
                  type="button"
                  onClick={() =>
                    pedir(
                      items.map((i) => ({ productoId: i.productoId, nombre: i.nombre, talla: i.talla, color: i.color, cantidad: i.cantidad, precio: i.precio, link: i.link, bajoPedido: i.bajoPedido })),
                      items.map((i) => i.clave),
                      true,
                    )
                  }
                  className="flex h-14 w-full items-center justify-center gap-2.5 bg-[var(--ct-noche)] text-xs font-semibold tracking-[0.2em] text-[var(--ct-acentoClaro)] uppercase"
                >
                  Continuar con el pedido
                </button>
              ) : (
                <p className="text-center text-sm text-[var(--ct-gris)]">Pídele a la tienda su número de WhatsApp.</p>
              )}
              <p className="text-center text-xs text-[var(--ct-gris)]">Te apartamos tu pedido por 24 horas mientras confirmas por WhatsApp.</p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function IconoWhatsapp({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12.04 2a9.93 9.93 0 0 0-8.52 15.05L2 22l5.08-1.33A9.94 9.94 0 1 0 12.04 2Zm5.8 14.13c-.24.69-1.42 1.32-1.96 1.36-.5.05-.97.23-3.27-.68-2.77-1.09-4.52-3.92-4.66-4.1-.13-.18-1.11-1.48-1.11-2.82 0-1.34.7-2 .95-2.28.25-.27.54-.34.72-.34h.52c.17 0 .4-.06.62.47.24.55.8 1.89.87 2.03.07.14.11.3.02.48-.09.18-.14.3-.27.46-.14.16-.29.36-.41.48-.14.14-.28.29-.12.56.16.27.71 1.17 1.52 1.9 1.05.93 1.93 1.22 2.2 1.36.27.14.43.11.59-.07.16-.18.68-.79.86-1.06.18-.27.36-.23.61-.14.25.09 1.58.75 1.85.88.27.14.45.2.52.32.07.11.07.66-.17 1.35Z" />
    </svg>
  );
}
