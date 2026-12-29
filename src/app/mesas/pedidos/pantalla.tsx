"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Check, ChefHat, Maximize, Volume2, VolumeX, Wine } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Comanda, Destino } from "@/lib/datos/mesas";
import { Decimal, formatearCantidad } from "@/lib/inventario/cantidades";
import { cn } from "@/lib/utils";
import { marcarDespachado, verPantalla } from "../acciones";

const CADA = 4_000;
/** Mientras nadie toque el aviso, el sonido se repite cada tantos milisegundos. */
const REPETIR = 6_000;
const AMARILLO = 10;
const ROJO = 20;

/** Un "din-don" corto con el navegador, sin archivos de sonido. */
function sonar() {
  try {
    const ctx = new AudioContext();
    [880, 660].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      o.connect(g);
      g.connect(ctx.destination);
      const t = ctx.currentTime + i * 0.25;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.4, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.start(t);
      o.stop(t + 0.4);
    });
    setTimeout(() => ctx.close(), 1000);
  } catch {
    // El navegador no deja sonar todavía: se ve igual en pantalla.
  }
}

export function Pantalla({ destino, inicial }: { destino: Destino; inicial: Comanda[] }) {
  const [comandas, setComandas] = useState(inicial);
  // Next deja viva esta pantalla al ir a otra y volver: si llegan datos nuevos del servidor, se usan.
  const [deServidor, setDeServidor] = useState(inicial);
  if (deServidor !== inicial) {
    setDeServidor(inicial);
    setComandas(inicial);
  }
  const [ahora, setAhora] = useState(() => Date.now());
  const [sonido, setSonido] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [, iniciar] = useTransition();
  const [saliendo, setSaliendo] = useState<Set<string>>(new Set());
  // Pedidos nuevos que nadie ha visto: la pantalla destella hasta que alguien la toca.
  const [aviso, setAviso] = useState<Comanda[]>([]);
  const vistas = useRef(new Set(inicial.map((c) => c.clave)));
  const sonidoRef = useRef(sonido);
  useEffect(() => {
    sonidoRef.current = sonido;
  }, [sonido]);

  useEffect(() => {
    const t = setInterval(() => {
      setAhora(Date.now());
      verPantalla(destino).then(
        (lista) => {
          setError(null);
          const nuevas = lista.filter((c) => !vistas.current.has(c.clave));
          if (nuevas.length) {
            if (sonidoRef.current) sonar();
            setAviso((a) => [...a, ...nuevas]);
          }
          for (const c of lista) vistas.current.add(c.clave);
          setComandas(lista);
        },
        () => setError("Sin conexión: los pedidos nuevos llegan cuando vuelva el internet."),
      );
    }, CADA);
    return () => clearInterval(t);
  }, [destino]);

  // Con música fuerte un solo timbre no se oye: se repite hasta que alguien toque el aviso.
  const hayAviso = aviso.length > 0;
  useEffect(() => {
    if (!hayAviso) return;
    const t = setInterval(() => sonidoRef.current && sonar(), REPETIR);
    return () => clearInterval(t);
  }, [hayAviso]);

  const despachar = (c: Comanda) => {
    setSaliendo((s) => new Set(s).add(c.clave));
    iniciar(async () => {
      const r = await marcarDespachado(c.lineas.map((l) => l.id)).catch(() => ({ ok: false as const, error: "Sin conexión." }));
      if (!r.ok) {
        setError(r.error);
        setSaliendo((s) => {
          const n = new Set(s);
          n.delete(c.clave);
          return n;
        });
        return;
      }
      setComandas((cs) => cs.filter((x) => x.clave !== c.clave));
    });
  };

  // Un solo plato listo (de un pedido de varios): sale ese y en la tarjeta quedan los que faltan.
  const despacharUno = (c: Comanda, lineaId: string) => {
    if (c.lineas.length === 1) return despachar(c);
    const quitar = (cs: Comanda[]) =>
      cs.map((x) => (x.clave === c.clave ? { ...x, lineas: x.lineas.filter((l) => l.id !== lineaId) } : x));
    setComandas(quitar);
    iniciar(async () => {
      const r = await marcarDespachado([lineaId]).catch(() => ({ ok: false as const, error: "Sin conexión." }));
      if (!r.ok) {
        setError(r.error);
        setComandas((cs) => cs.map((x) => (x.clave === c.clave ? c : x)));
      }
    });
  };

  const Icono = destino === "COCINA" ? ChefHat : Wine;
  const visibles = comandas.filter((c) => !saliendo.has(c.clave));

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Icono className="size-6 text-primary" aria-hidden />
        <h1 className="flex-1 text-xl font-extrabold">
          {destino === "COCINA" ? "Cocina" : "Barra"} · {visibles.length} {visibles.length === 1 ? "pedido" : "pedidos"}
        </h1>
        <Button variant="outline" size="icon" onClick={() => setSonido((s) => !s)} aria-label={sonido ? "Silenciar" : "Activar sonido"}>
          {sonido ? <Volume2 /> : <VolumeX />}
        </Button>
        <Button variant="outline" size="icon" onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})} aria-label="Pantalla completa">
          <Maximize />
        </Button>
      </div>
      {error && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-200">{error}</p>}

      {hayAviso && (
        <button
          type="button"
          onClick={() => setAviso([])}
          className="ct-destello fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 p-6 text-center text-amber-950"
          aria-label="Pedido nuevo: toca para verlo"
        >
          <Icono className="size-20" aria-hidden />
          <span className="text-5xl font-extrabold sm:text-7xl">PEDIDO NUEVO</span>
          <span className="text-3xl font-bold sm:text-5xl">
            {[...new Set(aviso.map((c) => `Mesa ${c.mesa}`))].join(" · ")}
          </span>
          <span className="mt-4 rounded-full bg-amber-950 px-8 py-4 text-xl font-bold text-amber-100">Toca para ver el pedido</span>
        </button>
      )}

      {visibles.length ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visibles.map((c) => {
            const min = Math.max(0, Math.floor((ahora - new Date(c.enviadaEn).getTime()) / 60_000));
            const color = min >= ROJO ? "rojo" : min >= AMARILLO ? "amarillo" : "verde";
            return (
              <article
                key={c.clave}
                className={cn(
                  "flex flex-col gap-2 rounded-2xl border-2 bg-card p-4 shadow-sm",
                  color === "verde" && "border-emerald-300",
                  color === "amarillo" && "border-amber-400 bg-amber-50 dark:bg-amber-950/40",
                  color === "rojo" && "border-red-400 bg-red-50 dark:bg-red-950/40",
                )}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-2xl font-extrabold">Mesa {c.mesa}</h2>
                  <span
                    className={cn(
                      "rounded-lg px-2 py-0.5 text-base font-extrabold",
                      color === "verde" && "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-100",
                      color === "amarillo" && "bg-amber-200 text-amber-900",
                      color === "rojo" && "bg-red-200 text-red-900",
                    )}
                  >
                    {min < 1 ? "Nuevo" : `${min} min`}
                  </span>
                </div>
                <p className="-mt-1 text-sm text-muted-foreground">
                  {[c.zona, c.mesero].filter(Boolean).join(" · ")}
                </p>
                <ul className="flex-1 space-y-1.5 border-t border-dashed pt-2">
                  {c.lineas.map((l) => (
                    <li key={l.id} className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-lg leading-tight font-bold">
                          {formatearCantidad(new Decimal(l.cantidad))} {l.nombre}
                        </p>
                        {l.nota && <p className="text-base font-semibold text-pink-700 dark:text-pink-300">{l.nota}</p>}
                      </div>
                      {c.lineas.length > 1 && (
                        <Button
                          variant="outline"
                          className="h-10 shrink-0 border-emerald-400 px-3 font-bold text-emerald-700 dark:text-emerald-300"
                          onClick={() => despacharUno(c, l.id)}
                          aria-label={`Listo: ${l.nombre}`}
                        >
                          <Check className="size-5" /> Listo
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
                <Button className="h-14 bg-emerald-600 text-lg font-extrabold hover:bg-emerald-600/90" onClick={() => despachar(c)}>
                  <Check className="size-6" /> {c.lineas.length > 1 ? "Todo despachado" : "Despachado"}
                </Button>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed py-16 text-center">
          <Icono className="size-10 text-muted-foreground" aria-hidden />
          <p className="text-lg font-semibold">No hay pedidos pendientes</p>
          <p className="text-sm text-muted-foreground">Cuando una mesera envíe algo, aparece aquí y suena.</p>
        </div>
      )}
    </div>
  );
}
