"use client";

// Tarjetas de "Paga como prefieras": al tocar una se abre una ventanita con el número de la
// cuenta para copiarlo (o, en Addi y Sistecrédito, cómo se paga). No hay forma oficial de abrir
// la app del banco con el número ya puesto, así que la clienta copia y pega en su app.
import { useState } from "react";
import { Banknote, CalendarClock, Check, Copy, Landmark, X, Zap } from "lucide-react";
import type { MedioVisible } from "@/lib/catalogo/pago";

/** Logos oficiales de los medios de pago (en /public/medios-pago). Los que no están salen con ícono y nombre. */
export const LOGOS_MEDIOS: Record<string, string> = {
  bancolombia: "/medios-pago/bancolombia.png",
  nequi: "/medios-pago/nequi.svg",
  llave: "/medios-pago/bre-b.png",
  addi: "/medios-pago/addi.svg",
  sistecredito: "/medios-pago/sistecredito.svg",
};

const serif = "font-[family-name:var(--ct-serif)]";

function IconoMedio({ medio, className }: { medio: MedioVisible; className?: string }) {
  const Icono =
    medio.clave === "addi" || medio.clave === "sistecredito"
      ? CalendarClock
      : medio.clave === "llave"
        ? Zap
        : medio.clave === "efectivo"
          ? Banknote
          : Landmark;
  return <Icono className={className} strokeWidth={1.4} />;
}

function Logo({ medio, grande = false }: { medio: MedioVisible; grande?: boolean }) {
  const logo = LOGOS_MEDIOS[medio.clave];
  if (logo) {
    // eslint-disable-next-line @next/next/no-img-element -- logo pequeño del medio de pago
    return <img src={logo} alt={medio.nombre} className={`w-full object-contain ${grande ? "max-h-11 max-w-[180px]" : "max-h-9 max-w-[150px]"}`} />;
  }
  return (
    <span className="flex flex-col items-center gap-1.5 text-[var(--ct-noche)]">
      <IconoMedio medio={medio} className="size-6 text-[var(--ct-acento)]" />
      <span className={`${serif} text-[20px] leading-none font-semibold tracking-[0.03em]`}>{medio.nombre}</span>
    </span>
  );
}

/** Qué se le dice a la clienta cuando toca un medio que no tiene número para copiar. */
function explicacion(m: MedioVisible): string {
  if (m.clave === "addi") return "Escoge Addi al enviar tu pedido y te mandamos por WhatsApp el link para pagar a cuotas. Solo necesitas tu cédula y tu celular.";
  if (m.clave === "sistecredito") return "Escoge Sistecrédito al enviar tu pedido y te explicamos por WhatsApp cómo pagar a cuotas. Solo necesitas tu cédula.";
  if (m.clave === "efectivo") return "Pagas en efectivo cuando recojas tu pedido en la tienda.";
  return "Te damos los datos por WhatsApp cuando envíes tu pedido.";
}

export function TarjetasMedios({ medios, titular }: { medios: MedioVisible[]; titular: string | null }) {
  const [abierto, setAbierto] = useState<MedioVisible | null>(null);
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
  return (
    <>
      <ul className="mx-auto mt-8 grid max-w-3xl grid-cols-2 gap-3 sm:grid-cols-3">
        {medios.map((m) => (
          <li key={m.clave}>
            <button
              type="button"
              onClick={() => setAbierto(m)}
              className="flex w-full flex-col items-center gap-2 border border-[var(--ct-acento)]/45 bg-white/[0.03] p-2 pb-3 transition hover:border-[var(--ct-acento)] active:scale-[0.98]"
            >
              <span className="flex h-[88px] w-full items-center justify-center bg-[#fbf8f2] px-4">
                <Logo medio={m} />
              </span>
              {m.detalle && <span className="pt-1 text-[9.5px] font-medium tracking-[0.24em] text-white/70 uppercase">{m.detalle}</span>}
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[11px] tracking-[0.12em] text-white/45 uppercase">Toca un medio para ver los datos</p>

      {abierto && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" onClick={() => setAbierto(null)}>
          <div
            role="dialog"
            aria-label={`Pagar con ${abierto.nombre}`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-5 bg-[var(--ct-fondo)] px-5 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-left text-[var(--ct-tinta)]"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="flex h-16 flex-1 items-center justify-start">
                <Logo medio={abierto} grande />
              </span>
              <button type="button" onClick={() => setAbierto(null)} aria-label="Cerrar" className="flex size-11 items-center justify-center rounded-full bg-black/5">
                <X className="size-5" />
              </button>
            </div>

            {abierto.cuentas.length > 0 ? (
              <div className="space-y-2">
                {abierto.cuentas.map((c) => (
                  <div key={c.banco + c.numero} className="flex items-center justify-between gap-3 bg-white p-4 ring-1 ring-[var(--ct-acento)]">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold tracking-[0.12em] text-[var(--ct-gris)] uppercase">{c.banco}</p>
                      <p className="text-xl font-semibold tracking-[0.04em] break-all">{c.numero}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => copiar(c.numero)}
                      className="flex h-11 shrink-0 items-center gap-1.5 bg-[var(--ct-noche)] px-4 text-xs font-semibold tracking-[0.1em] text-[var(--ct-acentoClaro)] uppercase"
                    >
                      {copiado === c.numero ? <Check className="size-4" /> : <Copy className="size-4" />}
                      {copiado === c.numero ? "Copiado" : "Copiar"}
                    </button>
                  </div>
                ))}
                {titular && <p className="text-sm text-[var(--ct-gris)]">A nombre de: {titular}</p>}
                <p className="text-sm">
                  Copia el número, ábrelo en tu app de {abierto.nombre} y transfiere. Después envíanos el comprobante por WhatsApp con tu pedido.
                </p>
              </div>
            ) : (
              <p className="bg-white p-4 text-sm ring-1 ring-[var(--ct-borde)]">{explicacion(abierto)}</p>
            )}

            <button
              type="button"
              onClick={() => setAbierto(null)}
              className="flex h-[52px] w-full items-center justify-center border border-[var(--ct-tinta)] text-xs font-medium tracking-[0.2em] uppercase"
            >
              Listo
            </button>
          </div>
        </div>
      )}
    </>
  );
}
