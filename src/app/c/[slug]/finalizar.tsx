"use client";

// Último paso del pedido del catálogo: la clienta escribe su nombre, escoge si recoge o le
// envían y cómo paga. Al enviar se abre WhatsApp, y aquí queda la pantalla con los datos de
// pago para copiar el número y mandar el comprobante.
import { useEffect, useState } from "react";
import { Check, Copy, X } from "lucide-react";
import {
  cuentaDe,
  entregasPosibles,
  errorDatosClienta,
  formasDePago,
  NOTA_ENVIO_POR_DEFECTO,
  NOTA_PEDIDO_POR_DEFECTO,
  PAGO_ADDI,
  claveDeMedio,
  esPagoACuotas,
  PAGO_EN_TIENDA,
  type DatosClienta,
  type DatosPago,
  type Entrega,
} from "@/lib/catalogo/pago";
import { LOGOS_MEDIOS } from "./medios-pago";
import { formatearPesos } from "@/lib/formato";

const LLAVE_DATOS = "ct-datos";

type Guardados = Pick<DatosClienta, "nombre" | "entrega" | "ciudad" | "direccion">;

/** Lo que la clienta escribió la vez pasada en este celular, para no repetirlo. */
function leerGuardados(): Partial<Guardados> {
  try {
    const crudo = localStorage.getItem(LLAVE_DATOS);
    const viejo = localStorage.getItem("ct-nombre");
    const d = crudo ? (JSON.parse(crudo) as Partial<Guardados>) : {};
    return { ...d, nombre: d.nombre ?? viejo ?? null };
  } catch {
    return {};
  }
}

function guardarDatos(d: Guardados) {
  try {
    localStorage.setItem(LLAVE_DATOS, JSON.stringify(d));
  } catch {
    // Sin almacenamiento: la próxima vez los vuelve a escribir.
  }
}

export type PedidoListo = { numero: number | null; total: number; datos: DatosClienta; urlWhatsapp: string };

const etiqueta = "text-[11px] font-medium tracking-[0.22em] text-[var(--ct-gris)] uppercase";
const campo =
  "mt-1 h-11 w-full border-b border-[var(--ct-borde)] bg-transparent text-base outline-none placeholder:text-[var(--ct-gris)]/70 focus:border-[var(--ct-acento)]";

function Opcion({
  activa,
  onClick,
  titulo,
  detalle,
  logo,
}: {
  activa: boolean;
  onClick: () => void;
  titulo: string;
  detalle?: string | null;
  /** Logo del medio de pago, en una cajita clara a la derecha (se ve igual escogido o no). */
  logo?: string | null;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activa}
      className={`flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left ring-1 ${
        activa ? "bg-[var(--ct-noche)] text-white ring-[var(--ct-noche)]" : "bg-white ring-[var(--ct-borde)]"
      }`}
    >
      <span className="flex min-w-0 flex-1 flex-col items-start">
        <span className="text-sm font-semibold">{titulo}</span>
        {detalle && <span className={`text-xs ${activa ? "text-[var(--ct-acentoClaro)]" : "text-[var(--ct-gris)]"}`}>{detalle}</span>}
      </span>
      {logo && (
        <span className="flex h-10 w-[84px] shrink-0 items-center justify-center rounded-sm bg-[#fbf8f2] px-2 ring-1 ring-[var(--ct-borde)]">
          {/* eslint-disable-next-line @next/next/no-img-element -- logo pequeño del medio de pago */}
          <img src={logo} alt="" className="max-h-6 w-full object-contain" />
        </span>
      )}
    </button>
  );
}

/** Bajo las formas de pago: el número de la cuenta escogida, con botón para copiarlo. */
function CopiarCuenta({ cuenta }: { cuenta: { banco: string; numero: string } | null }) {
  const [copiado, setCopiado] = useState(false);
  if (!cuenta) return null;
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(cuenta.numero.replace(/\s/g, ""));
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      // Sin portapapeles: el número se ve en grande para escribirlo.
    }
  };
  return (
    <div className="flex items-center justify-between gap-3 bg-white px-4 py-2 ring-1 ring-[var(--ct-acento)]">
      <div className="min-w-0">
        <p className="text-[9.5px] font-semibold tracking-[0.14em] text-[var(--ct-gris)] uppercase">Número de {cuenta.banco}</p>
        <p className="text-sm font-semibold tracking-[0.03em] break-all">{cuenta.numero}</p>
      </div>
      <button
        type="button"
        onClick={copiar}
        className="flex h-9 shrink-0 items-center gap-1.5 bg-[var(--ct-noche)] px-3 text-[11px] font-semibold tracking-[0.1em] text-[var(--ct-acentoClaro)] uppercase"
      >
        {copiado ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        {copiado ? "Copiado" : "Copiar"}
      </button>
    </div>
  );
}

export function PanelFinalizar({
  pago,
  total,
  unidades,
  listo,
  enviando,
  enviar,
  cerrar,
  cosas = ["prenda", "prendas"],
}: {
  pago: DatosPago;
  total: number;
  unidades: number;
  /** Singular y plural de lo que se vende: prenda/prendas o producto/productos. */
  cosas?: [string, string];
  listo: PedidoListo | null;
  enviando: boolean;
  enviar: (d: DatosClienta) => void;
  cerrar: () => void;
}) {
  const entregas = entregasPosibles(pago);
  const [datos, setDatos] = useState<DatosClienta>({ nombre: "", entrega: entregas.length === 1 ? entregas[0] : null, ciudad: "", direccion: "", formaPago: null });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      const g = leerGuardados();
      setDatos((d) => ({
        ...d,
        nombre: g.nombre ?? d.nombre,
        entrega: g.entrega && entregas.includes(g.entrega) ? g.entrega : d.entrega,
        ciudad: g.ciudad ?? d.ciudad,
        direccion: g.direccion ?? d.direccion,
      }));
    }, 0);
    return () => clearTimeout(t);
    // Solo al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && cerrar();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [cerrar]);

  const formas = formasDePago(pago, datos.entrega);
  const poner = (cambio: Partial<DatosClienta>) => {
    setError(null);
    setDatos((d) => {
      const nuevo = { ...d, ...cambio };
      // Si cambia a envío, "En la tienda" ya no aplica.
      if (nuevo.formaPago && !formasDePago(pago, nuevo.entrega).includes(nuevo.formaPago)) nuevo.formaPago = null;
      return nuevo;
    });
  };

  const alEnviar = () => {
    const d = { ...datos, formaPago: datos.formaPago ?? (formas.length === 1 ? formas[0] : null) };
    const e = errorDatosClienta(pago, d);
    if (e) return setError(e);
    guardarDatos({ nombre: d.nombre, entrega: d.entrega, ciudad: d.ciudad, direccion: d.direccion });
    enviar(d);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" onClick={cerrar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={listo ? "Pedido enviado" : "Finalizar pedido"}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-lg flex-col bg-[var(--ct-fondo)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--ct-borde)] px-5 py-4">
          <h2 className="font-[family-name:var(--ct-serif)] text-[28px] leading-none font-medium">
            {listo ? (
              <>
                ¡Pedido <i className="text-[var(--ct-acento)]">enviado</i>!
              </>
            ) : (
              <>
                Finalizar <i className="text-[var(--ct-acento)]">pedido</i>
              </>
            )}
          </h2>
          <button type="button" onClick={cerrar} aria-label="Cerrar" className="flex size-10 items-center justify-center rounded-full bg-black/5">
            <X className="size-5" />
          </button>
        </div>
        {listo ? (
          <Listo pago={pago} listo={listo} cerrar={cerrar} />
        ) : (
          <div className="flex-1 space-y-5 overflow-y-auto px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <label className="block">
              <span className={etiqueta}>Tu nombre</span>
              <input
                value={datos.nombre ?? ""}
                onChange={(e) => poner({ nombre: e.target.value })}
                maxLength={60}
                autoComplete="name"
                placeholder="Para saber de quién es el pedido"
                className={campo}
              />
            </label>

            {entregas.length > 1 && (
              <div className="space-y-2">
                <p className={etiqueta}>Entrega</p>
                <div className="grid grid-cols-2 gap-2">
                  <Opcion activa={datos.entrega === "RECOGER"} onClick={() => poner({ entrega: "RECOGER" })} titulo="Recojo en la tienda" />
                  <Opcion activa={datos.entrega === "ENVIO"} onClick={() => poner({ entrega: "ENVIO" as Entrega })} titulo="Envío a domicilio" />
                </div>
              </div>
            )}
            {datos.entrega === "ENVIO" && (
              <div className="space-y-3">
                <label className="block">
                  <span className={etiqueta}>Ciudad o barrio</span>
                  <input value={datos.ciudad ?? ""} onChange={(e) => poner({ ciudad: e.target.value })} maxLength={60} autoComplete="address-level2" className={campo} />
                </label>
                <label className="block">
                  <span className={etiqueta}>Dirección</span>
                  <input
                    value={datos.direccion ?? ""}
                    onChange={(e) => poner({ direccion: e.target.value })}
                    maxLength={120}
                    autoComplete="street-address"
                    placeholder="Calle, número, apto"
                    className={campo}
                  />
                </label>
                <p className="text-sm text-[var(--ct-gris)]">{pago.envioNota || NOTA_ENVIO_POR_DEFECTO}</p>
              </div>
            )}

            {formas.length > 1 && (
              <div className="space-y-2">
                <p className={etiqueta}>¿Cómo vas a pagar?</p>
                <div className="grid gap-2">
                  {formas.map((f) => (
                    <div key={f} className="space-y-1.5">
                      <Opcion
                        activa={datos.formaPago === f}
                        onClick={() => poner({ formaPago: f })}
                        logo={LOGOS_MEDIOS[claveDeMedio(f)] ?? null}
                        titulo={f === PAGO_EN_TIENDA ? "Pago en la tienda al recoger" : f}
                        detalle={
                          f === PAGO_ADDI
                            ? "Paga a cuotas. Solo necesitas tu cédula y tu celular."
                            : esPagoACuotas(f)
                              ? "Paga a cuotas con tu cédula. Te explicamos por WhatsApp."
                              : cuentaDe(pago, f) ? [cuentaDe(pago, f)?.numero, pago.titular ? `A nombre de ${pago.titular}` : null].filter(Boolean).join(" · ") : null}
                      />
                      {datos.formaPago === f && <CopiarCuenta cuenta={cuentaDe(pago, f)} />}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3 border-t border-[var(--ct-borde)] pt-4">
              <div className="flex items-baseline justify-between">
                <span className={etiqueta}>
                  Total · {unidades} {unidades === 1 ? cosas[0] : cosas[1]}
                </span>
                <span className="text-2xl font-semibold tracking-[0.04em]">{formatearPesos(total)}</span>
              </div>
              {error && (
                <p role="alert" className="text-sm font-medium text-[#8c2a2a]">
                  {error}
                </p>
              )}
              <button
                type="button"
                onClick={alEnviar}
                disabled={enviando}
                className="flex h-14 w-full items-center justify-center gap-2.5 bg-[var(--ct-noche)] text-xs font-semibold tracking-[0.2em] text-[var(--ct-acentoClaro)] uppercase disabled:opacity-60"
              >
                {enviando ? "Enviando…" : "Enviar pedido por WhatsApp"}
              </button>
              <p className="text-center text-xs text-[var(--ct-gris)]">Te apartamos tu pedido por 24 horas mientras confirmas por WhatsApp.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Listo({ pago, listo, cerrar }: { pago: DatosPago; listo: PedidoListo; cerrar: () => void }) {
  const [copiado, setCopiado] = useState<string | null>(null);
  const copiar = async (numero: string) => {
    try {
      await navigator.clipboard.writeText(numero.replace(/\s/g, ""));
      setCopiado(numero);
      setTimeout(() => setCopiado(null), 2000);
    } catch {
      // Sin portapapeles: el número se ve en grande para escribirlo.
    }
  };
  const enTienda = listo.datos.formaPago === PAGO_EN_TIENDA;
  const conAddi = esPagoACuotas(listo.datos.formaPago);
  const escogida = cuentaDe(pago, listo.datos.formaPago);
  // La cuenta que escogió va primero; las demás debajo, por si prefiere otra.
  const cuentas = enTienda ? [] : escogida ? [escogida, ...pago.cuentas.filter((c) => c !== escogida)] : pago.cuentas;
  return (
    <div className="flex-1 space-y-5 overflow-y-auto px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="space-y-1">
        {listo.numero && <p className="font-[family-name:var(--ct-serif)] text-2xl font-medium">Pedido #{listo.numero}</p>}
        <p className="text-sm text-[var(--ct-gris)]">
          Total <b className="text-[var(--ct-tinta)]">{formatearPesos(listo.total)}</b>
          {listo.datos.entrega === "ENVIO" ? " + envío" : ""}
        </p>
      </div>

      {enTienda ? (
        <p className="bg-white p-4 text-sm ring-1 ring-[var(--ct-borde)]">Pagas cuando recojas tu pedido en la tienda.</p>
      ) : conAddi ? (
        <div className="space-y-1 bg-white p-4 text-sm ring-1 ring-[var(--ct-acento)]">
          <p className="text-xs font-semibold tracking-[0.12em] text-[var(--ct-gris)] uppercase">Pago con {listo.datos.formaPago}</p>
          <p>
            {listo.datos.formaPago === PAGO_ADDI
              ? "Te enviamos por WhatsApp el link de Addi para pagar a cuotas. Solo necesitas tu cédula y tu celular."
              : "Te explicamos por WhatsApp cómo pagar a cuotas con Sistecrédito. Solo necesitas tu cédula."}
          </p>
        </div>
      ) : (
        cuentas.length > 0 && (
          <div className="space-y-2">
            <p className={etiqueta}>Datos para pagar</p>
            {cuentas.map((c, i) => (
              <div
                key={c.banco}
                className={`flex items-center justify-between gap-3 p-4 ring-1 ${i === 0 && escogida ? "bg-white ring-[var(--ct-acento)]" : "bg-white/60 ring-[var(--ct-borde)]"}`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold tracking-[0.12em] text-[var(--ct-gris)] uppercase">{c.banco}</p>
                  <p className="text-xl font-semibold tracking-[0.04em] break-all">{c.numero}</p>
                </div>
                <button
                  type="button"
                  onClick={() => copiar(c.numero)}
                  className="flex h-10 shrink-0 items-center gap-1.5 px-3 text-xs font-semibold tracking-[0.1em] uppercase ring-1 ring-[var(--ct-borde)]"
                >
                  {copiado === c.numero ? <Check className="size-4" /> : <Copy className="size-4" />}
                  {copiado === c.numero ? "Copiado" : "Copiar"}
                </button>
              </div>
            ))}
            {pago.titular && <p className="text-sm text-[var(--ct-gris)]">A nombre de: {pago.titular}</p>}
          </div>
        )
      )}

      <p className="text-sm">{pago.notaPedido || NOTA_PEDIDO_POR_DEFECTO}</p>

      <div className="space-y-2.5">
        <a
          href={listo.urlWhatsapp}
          target="_blank"
          rel="noopener"
          className="flex h-14 w-full items-center justify-center bg-[var(--ct-noche)] text-xs font-semibold tracking-[0.2em] text-[var(--ct-acentoClaro)] uppercase"
        >
          {enTienda || conAddi ? "Abrir WhatsApp" : "Enviar comprobante por WhatsApp"}
        </a>
        <button type="button" onClick={cerrar} className="flex h-[52px] w-full items-center justify-center border border-[var(--ct-tinta)] text-xs font-medium tracking-[0.2em] uppercase">
          Seguir viendo el catálogo
        </button>
      </div>
    </div>
  );
}
