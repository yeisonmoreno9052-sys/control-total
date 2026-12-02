"use client";

import { cn } from "@/lib/utils";

export type OrigenEfectivo = "caja" | "cajita" | "afuera";

/**
 * ¿De dónde sale la plata en efectivo? Del cajón de hoy, de la cajita aparte o de otro lado.
 * Con name, también va en el formulario como campo oculto.
 */
export function ElegirOrigenEfectivo({
  valor,
  onValor,
  name,
  conCaja = true,
  textoCaja = "La caja de hoy",
}: {
  valor: OrigenEfectivo;
  onValor: (v: OrigenEfectivo) => void;
  name?: string;
  /** false si hoy no se puede tocar la caja (cerrada o de otro día). */
  conCaja?: boolean;
  textoCaja?: string;
}) {
  const opciones: [OrigenEfectivo, string, string][] = [
    ...(conCaja ? ([["caja", textoCaja, "El cierre lo descuenta."]] as [OrigenEfectivo, string, string][]) : []),
    ["cajita", "La cajita", "Se descuenta de la cajita aparte."],
    ["afuera", "Otra plata", "No toca la caja ni la cajita."],
  ];
  return (
    <fieldset>
      <legend className="mb-2 font-medium">¿De dónde sale la plata?</legend>
      {name && <input type="hidden" name={name} value={valor} />}
      <div className={cn("grid gap-2", opciones.length === 3 ? "grid-cols-3" : "grid-cols-2")} role="radiogroup">
        {opciones.map(([v, titulo, ayuda]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={valor === v}
            onClick={() => onValor(v)}
            title={ayuda}
            className={cn(
              "min-h-12 rounded-lg border px-2 py-2 text-sm font-medium leading-tight",
              valor === v ? "border-primary bg-accent text-accent-foreground ring-1 ring-primary" : "hover:bg-muted",
            )}
          >
            {titulo}
          </button>
        ))}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{opciones.find((o) => o[0] === valor)?.[2]}</p>
    </fieldset>
  );
}
