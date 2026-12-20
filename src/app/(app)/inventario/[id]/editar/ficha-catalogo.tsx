"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { AvisoError } from "@/components/layout/campo";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MAX_DETALLE, SELLOS } from "@/lib/catalogo/sellos";
import type { FichaCatalogo as Ficha } from "@/lib/datos/ficha-catalogo";
import { guardarFichaCatalogoAccion } from "../../acciones";

/** Sellos ("Vegano", "Cruelty free"…) y beneficios / modo de uso que se ven en el catálogo. */
export function FichaCatalogo({ productoId, ficha }: { productoId: string; ficha: Ficha }) {
  const [sellos, setSellos] = useState<string[]>(ficha.sellos);
  const [detalle, setDetalle] = useState(ficha.detalle);
  const [estado, setEstado] = useState<{ error?: string; ok?: boolean }>({});
  const [guardando, iniciar] = useTransition();

  const cambiar = (s: string) => {
    setEstado({});
    setSellos((l) => (l.includes(s) ? l.filter((x) => x !== s) : [...l, s]));
  };

  return (
    <section className="mb-6 space-y-4 rounded-2xl border bg-card p-4 shadow-suave md:p-5">
      <div>
        <p className="font-medium">Sellos y beneficios en el catálogo</p>
        <p className="text-sm text-muted-foreground">Las clientas los ven en la ficha del producto. Quedan igual en todos sus aromas, tallas o colores.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {SELLOS.map((s) => {
          const activo = sellos.includes(s);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={activo}
              onClick={() => cambiar(s)}
              className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-4 text-sm transition ${
                activo ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted"
              }`}
            >
              {activo && <Check className="size-4" />} {s}
            </button>
          );
        })}
      </div>
      <div className="space-y-2">
        <label htmlFor="detalleCatalogo" className="text-sm font-medium">
          Beneficios y modo de uso (opcional)
        </label>
        <Textarea
          id="detalleCatalogo"
          value={detalle}
          maxLength={MAX_DETALLE}
          rows={4}
          onChange={(e) => {
            setEstado({});
            setDetalle(e.target.value);
          }}
          placeholder={"Exfolia y deja la piel suave.\nModo de uso: aplica en la ducha con masajes circulares y enjuaga."}
        />
      </div>
      <AvisoError mensaje={estado.error} />
      <Button
        type="button"
        disabled={guardando}
        onClick={() =>
          iniciar(async () => {
            setEstado(await guardarFichaCatalogoAccion(productoId, sellos, detalle));
          })
        }
      >
        {guardando ? "Guardando…" : estado.ok ? "Guardado ✓" : "Guardar sellos y beneficios"}
      </Button>
    </section>
  );
}
