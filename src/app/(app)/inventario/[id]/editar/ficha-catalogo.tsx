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
  const [bajoPedido, setBajoPedido] = useState(ficha.bajoPedido);
  const [estado, setEstado] = useState<{ error?: string; ok?: boolean }>({});
  const [guardando, iniciar] = useTransition();

  const cambiar = (s: string) => {
    setEstado({});
    setSellos((l) => (l.includes(s) ? l.filter((x) => x !== s) : [...l, s]));
  };

  return (
    <section className="mb-6 space-y-4 rounded-2xl border bg-card p-4 shadow-suave md:p-5">
      <div>
        <p className="font-medium">En la tienda en línea</p>
        <p className="text-sm text-muted-foreground">Sellos, beneficios y si se vende bajo pedido. Quedan igual en todos sus aromas, tallas o colores.</p>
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
      <label className="flex items-start gap-3 rounded-lg border p-3">
        <input
          type="checkbox"
          checked={bajoPedido}
          onChange={(ev) => {
            setEstado({});
            setBajoPedido(ev.target.checked);
          }}
          className="mt-0.5 size-5 accent-[var(--primary)]"
        />
        <span>
          <span className="font-medium">Vender bajo pedido cuando se acabe</span>
          <span className="block text-sm text-muted-foreground">
            Cuando llegue a 0 sigue saliendo en la tienda con la etiqueta &quot;Bajo pedido&quot;, y la clienta lo puede pedir. Mientras haya unidades se vende normal.
          </span>
        </span>
      </label>
      <AvisoError mensaje={estado.error} />
      <Button
        type="button"
        disabled={guardando}
        onClick={() =>
          iniciar(async () => {
            setEstado(await guardarFichaCatalogoAccion(productoId, sellos, detalle, bajoPedido));
          })
        }
      >
        {guardando ? "Guardando…" : estado.ok ? "Guardado ✓" : "Guardar"}
      </Button>
    </section>
  );
}
