"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BellRing, CalendarClock, Search, UtensilsCrossed } from "lucide-react";
import { EstadoVacio } from "@/components/layout/estado-vacio";
import { Input } from "@/components/ui/input";
import type { MesaTablero } from "@/lib/datos/mesas";
import { formatearHora, formatearPesos } from "@/lib/formato";
import { cn } from "@/lib/utils";
import { verTablero } from "./acciones";

const CADA = 5_000;
const ZONA = "mesas:zona";

/** Minutos desde que se abrió la mesa ("25 min", "1 h 10"). */
export function tiempoDesde(iso: string, ahora: number) {
  const min = Math.max(0, Math.floor((ahora - new Date(iso).getTime()) / 60_000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
}

export function Tablero({ inicial }: { inicial: MesaTablero[] }) {
  const router = useRouter();
  const [mesas, setMesas] = useState(inicial);
  // Next deja viva esta pantalla al ir a otra y volver: si llegan datos nuevos del servidor, se usan.
  const [deServidor, setDeServidor] = useState(inicial);
  if (deServidor !== inicial) {
    setDeServidor(inicial);
    setMesas(inicial);
  }
  const [ahora, setAhora] = useState(() => Date.now());
  const zonas = useMemo(() => [...new Set(mesas.map((m) => m.zona))], [mesas]);
  // La pestaña de zona se recuerda en el celular (la página se dibuja solo en el navegador).
  const [zona, setZona] = useState<string | null>(() => {
    try {
      return localStorage.getItem(ZONA);
    } catch {
      return null; // Sin almacenamiento: se arranca en la primera zona.
    }
  });
  const [buscar, setBuscar] = useState("");

  // Las mesas cambian solas: otra mesera abrió una, la cocina despachó, la caja cobró.
  useEffect(() => {
    const t = setInterval(() => {
      if (document.hidden) return;
      verTablero().then(setMesas, () => {});
      setAhora(Date.now());
    }, CADA);
    return () => clearInterval(t);
  }, []);

  if (!mesas.length) {
    return (
      <EstadoVacio
        icono={UtensilsCrossed}
        titulo="Todavía no hay mesas"
        descripcion="La administración las crea en Configuración → Mesas del restaurante."
      />
    );
  }

  const activa = zona !== null && zonas.includes(zona) ? zona : zonas[0];
  const numero = Number(buscar);
  const visibles = buscar.trim()
    ? mesas.filter((m) => String(m.numero).startsWith(buscar.trim()))
    : mesas.filter((m) => m.zona === activa);
  const elegir = (z: string) => {
    setZona(z);
    try {
      localStorage.setItem(ZONA, z);
    } catch {
      // No importa: la zona se recuerda solo mientras la pantalla esté abierta.
    }
  };
  const ocupadas = (z: string) => mesas.filter((m) => m.zona === z && m.cuenta).length;

  return (
    <div className="space-y-3">
      {zonas.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {zonas.map((z) => (
            <button
              key={z}
              type="button"
              onClick={() => {
                elegir(z);
                setBuscar("");
              }}
              className={cn(
                "h-12 min-w-28 flex-1 rounded-xl border px-3 text-sm font-bold transition-colors",
                z === activa && !buscar ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground",
              )}
            >
              {z || "Sin zona"}
              <span className="ml-1 font-medium opacity-80">
                · {ocupadas(z)}/{mesas.filter((m) => m.zona === z).length}
              </span>
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          const m = mesas.find((x) => x.numero === numero);
          if (m) router.push(`/mesas/${m.id}`);
        }}
        className="relative"
      >
        <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          value={buscar}
          onChange={(ev) => setBuscar(ev.target.value.replace(/\D/g, "").slice(0, 3))}
          inputMode="numeric"
          placeholder="Buscar mesa por número"
          className="h-12 pl-10 text-base"
          aria-label="Buscar mesa por número"
        />
      </form>

      <div className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <i className="size-3 rounded border bg-card" /> Libre
        </span>
        <span className="flex items-center gap-1.5">
          <i className="size-3 rounded bg-primary" /> Ocupada
        </span>
        <span className="flex items-center gap-1.5">
          <i className="size-3 rounded bg-emerald-500" /> Listo para llevar
        </span>
        <span className="flex items-center gap-1.5">
          <i className="size-3 rounded bg-amber-400" /> Pidió la cuenta
        </span>
        <span className="flex items-center gap-1.5">
          <i className="size-3 rounded border-2 border-dashed border-amber-500 bg-amber-50" /> Reservada
        </span>
      </div>

      {visibles.length ? (
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-8">
          {visibles.map((m) => (
            <MesaCuadro key={m.id} mesa={m} ahora={ahora} />
          ))}
        </div>
      ) : (
        <p className="py-8 text-center text-sm text-muted-foreground">No hay una mesa con ese número.</p>
      )}
    </div>
  );
}

/** "7:30 p. m." → "7:30 p. m." sin espacios raros, corto para el cuadro. */
function horaCorta(iso: string) {
  return formatearHora(new Date(iso)).replace(/\s+/g, " ");
}

function primerNombre(nombre: string) {
  const partes = nombre.trim().split(/\s+/);
  return partes[0] === "Familia" && partes[1] ? partes[1] : partes[0];
}

function MesaCuadro({ mesa, ahora }: { mesa: MesaTablero; ahora: number }) {
  const c = mesa.cuenta;
  const r = mesa.reserva;
  const listo = !!c && c.listos > 0;
  // Reservada y todavía no llegan: punteada con la hora. Ya llegaron sin pedir: ocupada con su nombre.
  const esperando = !c && !!r && !r.llego;
  const sentados = !c && !!r && r.llego;
  return (
    <Link
      href={`/mesas/${mesa.id}`}
      className={cn(
        "relative flex aspect-square flex-col items-center justify-center rounded-2xl border-2 p-1 text-center transition-transform active:scale-95",
        !c && !r && "border-border bg-card text-foreground",
        esperando && "border-dashed border-amber-500 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100",
        sentados && "border-primary bg-primary text-primary-foreground",
        c && !listo && "border-primary bg-primary text-primary-foreground",
        listo && "border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
        c?.pidioCuenta && "ring-4 ring-amber-400",
      )}
      aria-label={`Mesa ${mesa.numero}${c ? `, ocupada, ${formatearPesos(c.total)}` : esperando ? `, reservada a las ${horaCorta(r.fecha)} para ${r.nombre}` : sentados ? `, ${r.nombre}, sin pedir` : ", libre"}`}
    >
      <span className="text-2xl leading-none font-extrabold">{mesa.numero}</span>
      {c && (
        <span className="mt-1 text-[11px] leading-tight font-semibold opacity-90">
          {listo ? "Listo" : formatearPesos(c.total)}
          <span className="block font-medium opacity-80">{tiempoDesde(c.abiertaEn, ahora)}</span>
        </span>
      )}
      {esperando && (
        <span className="mt-1 max-w-full truncate px-0.5 text-[11px] leading-tight font-bold">
          {horaCorta(r.fecha)}
          <span className="block truncate font-medium opacity-80">{primerNombre(r.nombre)}</span>
        </span>
      )}
      {sentados && (
        <span className="mt-1 max-w-full truncate px-0.5 text-[11px] leading-tight font-semibold">
          {primerNombre(r.nombre)}
          <span className="block font-medium opacity-80">sin pedir</span>
        </span>
      )}
      {c && r && !r.llego && (
        <span className="absolute top-1 right-1 flex items-center gap-0.5 rounded-full bg-amber-400 px-1 text-[9px] font-bold text-amber-950" title={`Reservada ${horaCorta(r.fecha)}`}>
          <CalendarClock className="size-2.5" aria-hidden />
          {horaCorta(r.fecha).split(" ")[0]}
        </span>
      )}
      {listo && <span className="absolute top-1.5 right-1.5 size-3 rounded-full bg-emerald-500 ring-2 ring-white" />}
      {c?.pidioCuenta && <BellRing className="absolute top-1.5 left-1.5 size-3.5 text-amber-500" aria-hidden />}
    </Link>
  );
}
