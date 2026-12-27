"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChefHat, Wine } from "lucide-react";
import { AvisoError } from "@/components/layout/campo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { MesaConfig } from "@/lib/datos/mesas";
import { cn } from "@/lib/utils";
import { cambiarDestinoAccion, cambiarMesaActivaAccion, crearMesasAccion, guardarConfigMesasAccion } from "./acciones";

type Categoria = { id: string; nombre: string; destino: string | null };

const tarjeta = "space-y-4 rounded-2xl border p-5 md:p-6 bg-card shadow-suave";

export function ConfigMesas({
  config,
  mesas,
  categorias,
}: {
  config: { usaMesas: boolean; propinaPorcentaje: number; nombre: string };
  mesas: MesaConfig[];
  categorias: Categoria[];
}) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const [usa, setUsa] = useState(config.usaMesas);
  const [propina, setPropina] = useState(String(config.propinaPorcentaje));
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [zona, setZona] = useState("");
  const [desde, setDesde] = useState(String((mesas.at(-1)?.numero ?? 0) + 1));
  const [hasta, setHasta] = useState("");

  const correr = (fn: () => Promise<{ ok: boolean; error?: string }>, exito: string) =>
    iniciar(async () => {
      setError(null);
      setOk(null);
      const r = await fn();
      if (!r.ok) setError(r.error ?? "No se pudo guardar.");
      else {
        setOk(exito);
        router.refresh();
      }
    });

  const zonas = [...new Set(mesas.map((m) => m.zona))];

  return (
    <div className="space-y-8">
      {error && <AvisoError mensaje={error} />}
      {ok && <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{ok}</p>}

      <section className={tarjeta}>
        <div>
          <h2 className="text-lg font-semibold">Atender por mesas en {config.nombre}</h2>
          <p className="text-sm text-muted-foreground">
            Para restaurantes: las meseras toman el pedido en el celular, la cocina y la barra lo ven en su pantalla y la caja cobra la mesa.
          </p>
        </div>
        <label className="flex items-start gap-3 rounded-lg border p-3">
          <input type="checkbox" checked={usa} onChange={(e) => setUsa(e.target.checked)} className="mt-0.5 size-5 accent-[var(--primary)]" />
          <span>
            <span className="font-medium">Este local atiende por mesas</span>
            <span className="block text-sm text-muted-foreground">Aparece &quot;Mesas&quot; en la caja y se puede crear el usuario Mesero.</span>
          </span>
        </label>
        <label className="block max-w-xs space-y-1">
          <span className="text-sm font-medium">Propina sugerida (%)</span>
          <Input type="number" inputMode="numeric" min={0} max={20} value={propina} onChange={(e) => setPropina(e.target.value)} className="h-11" />
          <span className="block text-xs text-muted-foreground">0 para no sugerirla. Al cobrar, el cliente decide si la da.</span>
        </label>
        <Button className="h-11" disabled={pendiente} onClick={() => correr(() => guardarConfigMesasAccion(usa, Number(propina)), "Listo, guardado.")}>
          Guardar
        </Button>
      </section>

      {config.usaMesas && (
        <>
          <section className={tarjeta}>
            <div>
              <h2 className="text-lg font-semibold">Las mesas</h2>
              <p className="text-sm text-muted-foreground">Créalas por rangos, por ejemplo de la 1 a la 25 en &quot;Piso 1&quot; y de la 26 a la 52 en &quot;Piso 2&quot;.</p>
            </div>
            <form
              className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                correr(async () => {
                  const r = await crearMesasAccion(zona, desde, hasta);
                  if (r.ok) setHasta("");
                  return r;
                }, "Mesas listas.");
              }}
            >
              <label className="col-span-2 space-y-1 sm:col-span-1">
                <span className="text-sm font-medium">Zona o piso</span>
                <Input value={zona} onChange={(e) => setZona(e.target.value)} placeholder="Ej.: Piso 2" list="zonas" maxLength={30} className="h-11" />
                <datalist id="zonas">
                  {zonas.filter(Boolean).map((z) => (
                    <option key={z} value={z} />
                  ))}
                </datalist>
              </label>
              <label className="space-y-1">
                <span className="text-sm font-medium">Desde la mesa</span>
                <Input type="number" inputMode="numeric" value={desde} onChange={(e) => setDesde(e.target.value)} className="h-11" />
              </label>
              <label className="space-y-1">
                <span className="text-sm font-medium">Hasta la mesa</span>
                <Input type="number" inputMode="numeric" value={hasta} onChange={(e) => setHasta(e.target.value)} className="h-11" />
              </label>
              <Button type="submit" className="col-span-2 h-11 sm:col-span-1" disabled={pendiente}>
                Crear mesas
              </Button>
            </form>
            {mesas.length ? (
              <div className="space-y-3">
                {zonas.map((z) => (
                  <div key={z} className="space-y-2">
                    <h3 className="text-sm font-bold text-muted-foreground">{z || "Sin zona"}</h3>
                    <div className="flex flex-wrap gap-1.5">
                      {mesas
                        .filter((m) => m.zona === z)
                        .map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            disabled={pendiente}
                            title={m.activo ? "Toca para quitarla" : "Toca para volver a usarla"}
                            onClick={() =>
                              correr(
                                () => cambiarMesaActivaAccion(m.id, !m.activo),
                                m.activo ? `Mesa ${m.numero} quitada.` : `Mesa ${m.numero} de nuevo en uso.`,
                              )
                            }
                            className={cn(
                              "size-11 rounded-lg border text-sm font-bold",
                              m.activo ? "bg-accent" : "bg-muted text-muted-foreground line-through opacity-60",
                              m.ocupada && "border-primary",
                            )}
                          >
                            {m.numero}
                          </button>
                        ))}
                    </div>
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">Toca una mesa para quitarla o volver a usarla.</p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Todavía no hay mesas. Crea las primeras arriba.</p>
            )}
          </section>

          <section className={tarjeta}>
            <div>
              <h2 className="text-lg font-semibold">¿Quién prepara cada categoría?</h2>
              <p className="text-sm text-muted-foreground">
                Lo de cocina sale en la pantalla de la cocina y lo de barra en la de la barra. &quot;Ninguno&quot; es para lo que se entrega
                tal cual (una gaseosa de la nevera).
              </p>
            </div>
            {categorias.length ? (
              <div className="divide-y rounded-lg border">
                {categorias.map((c) => (
                  <div key={c.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <span className="min-w-32 flex-1 font-medium">{c.nombre}</span>
                    <div className="flex gap-1 rounded-lg bg-muted p-1">
                      {[
                        { v: "COCINA", t: "Cocina", I: ChefHat },
                        { v: "BARRA", t: "Barra", I: Wine },
                        { v: null, t: "Ninguno", I: null },
                      ].map((o) => (
                        <button
                          key={o.t}
                          type="button"
                          disabled={pendiente}
                          onClick={() => c.destino !== o.v && correr(() => cambiarDestinoAccion(c.id, o.v), `${c.nombre}: ${o.t.toLowerCase()}.`)}
                          className={cn(
                            "flex h-9 items-center gap-1 rounded-md px-3 text-sm font-medium",
                            c.destino === o.v ? "bg-card shadow-sm" : "text-muted-foreground",
                          )}
                        >
                          {o.I && <o.I className="size-4" />} {o.t}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                No hay categorías. Créalas en <Link href="/inventario" className="text-primary underline">Inventario</Link>.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
