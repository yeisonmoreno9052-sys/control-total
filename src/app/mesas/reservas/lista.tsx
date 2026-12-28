"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BellRing, CalendarDays, Check, ChevronLeft, ChevronRight, MessageCircle, Pencil, Plus, UserCheck, UserX, X } from "lucide-react";
import { AvisoError } from "@/components/layout/campo";
import { EstadoVacio } from "@/components/layout/estado-vacio";
import { Button } from "@/components/ui/button";
import { Dialogo } from "@/components/ui/dialogo";
import type { DiaReservas, ReservaVista } from "@/lib/datos/reservas";
import { formatearHora, formatearPesos } from "@/lib/formato";
import { sumarDias } from "@/lib/reportes/periodos";
import { diaLargo, enlaceWhatsApp, mensajeConfirmacion, mensajeRecordatorio, mostrarTelefono } from "@/lib/reservas/textos";
import { cn } from "@/lib/utils";
import { avisoReservaAccion, estadoReservaAccion } from "./acciones";

const NOMBRE: Record<ReservaVista["estado"], string> = {
  PENDIENTE: "Sin confirmar",
  CONFIRMADA: "Confirmada",
  LLEGO: "Llegó",
  NO_VINO: "No vino",
  CANCELADA: "Cancelada",
};

const COLOR: Record<ReservaVista["estado"], string> = {
  PENDIENTE: "bg-muted text-muted-foreground",
  CONFIRMADA: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  LLEGO: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  NO_VINO: "bg-destructive/10 text-destructive",
  CANCELADA: "bg-destructive/10 text-destructive",
};

const DIA_CORTO = new Intl.DateTimeFormat("es-CO", { timeZone: "UTC", weekday: "short" });

function partesHora(iso: string) {
  const t = formatearHora(new Date(iso)).replace(/\s+/g, " ");
  const [hora, ...resto] = t.split(" ");
  return { hora, ampm: resto.join(" ") };
}

export function ListaReservas({ datos, hoy, local }: { datos: DiaReservas; hoy: string; local: string }) {
  const [abierta, setAbierta] = useState<ReservaVista | null>(null);
  const { dia, reservas, resumen, semana } = datos;
  const manana = sumarDias(hoy, 1);
  const paraManana = semana.find((s) => s.dia === manana)?.cuantas ?? 0;
  const fechaDia = new Date(`${dia}T17:00:00.000Z`);

  return (
    <div className="space-y-4 pb-28">
      <div className="flex items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Reservas</h1>
          <p className="text-sm text-muted-foreground">
            {dia === hoy ? "Hoy, " : dia === manana ? "Mañana, " : ""}
            {diaLargo(fechaDia).toLowerCase()}
          </p>
        </div>
        {dia !== hoy && (
          <Button asChild variant="outline" size="sm">
            <Link href="/mesas/reservas">Volver a hoy</Link>
          </Button>
        )}
      </div>

      <div className="flex items-center gap-1">
        <Link href={`/mesas/reservas?dia=${sumarDias(dia, -7)}`} className="flex h-16 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted" aria-label="Semana anterior">
          <ChevronLeft className="size-5" />
        </Link>
        <div className="grid flex-1 grid-cols-7 gap-1.5">
          {semana.map((s) => {
            const f = new Date(`${s.dia}T12:00:00.000Z`);
            const activo = s.dia === dia;
            return (
              <Link
                key={s.dia}
                href={`/mesas/reservas?dia=${s.dia}`}
                className={cn(
                  "flex h-16 flex-col items-center justify-center rounded-xl text-[11px] shadow-xs transition-colors",
                  activo ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-muted",
                  s.dia === hoy && !activo && "ring-2 ring-primary/40",
                )}
                aria-current={activo ? "date" : undefined}
              >
                <span className="capitalize">{DIA_CORTO.format(f).replace(".", "")}</span>
                <b className={cn("text-lg leading-tight", activo ? "text-primary-foreground" : "text-foreground")}>{Number(s.dia.slice(8))}</b>
                <span className={cn("size-1.5 rounded-full", s.cuantas ? (activo ? "bg-primary-foreground" : "bg-amber-500") : "bg-transparent")} />
              </Link>
            );
          })}
        </div>
        <Link href={`/mesas/reservas?dia=${sumarDias(dia, 7)}`} className="flex h-16 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted" aria-label="Semana siguiente">
          <ChevronRight className="size-5" />
        </Link>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Cifra valor={String(resumen.reservas)} texto={resumen.reservas === 1 ? "reserva" : "reservas"} />
        <Cifra valor={String(resumen.personas)} texto="personas" />
        <Cifra valor={formatearPesos(resumen.anticipos)} texto="anticipos" />
      </div>

      {dia === hoy && paraManana > 0 && (
        <Link
          href={`/mesas/reservas?dia=${manana}`}
          className="flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
        >
          <BellRing className="size-5 shrink-0" />
          <span className="flex-1">
            Mañana {paraManana === 1 ? "hay 1 reserva" : `hay ${paraManana} reservas`}. Mándales el recordatorio por WhatsApp.
          </span>
          <ChevronRight className="size-4" />
        </Link>
      )}

      {reservas.length ? (
        <ul className="space-y-2">
          {reservas.map((r) => (
            <li key={r.id}>
              <Tarjeta reserva={r} onAbrir={() => setAbierta(r)} />
            </li>
          ))}
        </ul>
      ) : (
        <EstadoVacio
          icono={CalendarDays}
          titulo={dia === hoy ? "Hoy no hay reservas" : "No hay reservas este día"}
          descripcion="Cuando un cliente llame o escriba para apartar mesa, anótala aquí."
          accion={
            <Button asChild>
              <Link href={`/mesas/reservas/nueva?dia=${dia < hoy ? hoy : dia}`}>
                <Plus /> Nueva reserva
              </Link>
            </Button>
          }
        />
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 p-3 backdrop-blur">
        <div className="mx-auto max-w-6xl">
          <Button asChild size="lg" className="h-14 w-full text-base">
            <Link href={`/mesas/reservas/nueva?dia=${dia < hoy ? hoy : dia}`}>
              <Plus className="size-5" /> Nueva reserva
            </Link>
          </Button>
        </div>
      </div>

      <Acciones reserva={abierta} hoy={hoy} local={local} onCerrar={() => setAbierta(null)} />
    </div>
  );
}

function Cifra({ valor, texto }: { valor: string; texto: string }) {
  return (
    <div className="rounded-xl bg-card px-3 py-2 shadow-xs">
      <p className="text-lg leading-tight font-extrabold whitespace-nowrap tabular-nums">{valor}</p>
      <p className="text-xs text-muted-foreground">{texto}</p>
    </div>
  );
}

function detalle(r: ReservaVista) {
  const mesas = r.mesas.length ? `${r.mesas.length > 1 ? "Mesas" : "Mesa"} ${r.mesas.map((m) => m.numero).join(" y ")}` : "sin mesa todavía";
  return [r.zona, mesas, r.anticipo ? `Anticipo ${formatearPesos(r.anticipo)}` : null, r.nota].filter(Boolean).join(" · ");
}

function Tarjeta({ reserva: r, onAbrir }: { reserva: ReservaVista; onAbrir: () => void }) {
  const { hora, ampm } = partesHora(r.fecha);
  const apagada = r.estado === "NO_VINO" || r.estado === "CANCELADA";
  return (
    <button
      type="button"
      onClick={onAbrir}
      className={cn("flex w-full items-center gap-3 rounded-2xl bg-card p-3 text-left shadow-xs transition-transform active:scale-[0.99]", apagada && "opacity-60")}
    >
      <span className="w-16 shrink-0 text-center leading-tight">
        <b className="block text-lg">{hora}</b>
        <span className="text-[11px] text-muted-foreground">{ampm}</span>
      </span>
      <span className="min-w-0 flex-1">
        <b className={cn("block truncate", apagada && "line-through")}>
          {r.nombre} · {r.personas}
        </b>
        <span className="line-clamp-2 text-xs text-muted-foreground">{detalle(r)}</span>
      </span>
      <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold whitespace-nowrap", COLOR[r.estado])}>{NOMBRE[r.estado]}</span>
    </button>
  );
}

function Acciones({ reserva: r, hoy, local, onCerrar }: { reserva: ReservaVista | null; hoy: string; local: string; onCerrar: () => void }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [cambiando, iniciar] = useTransition();
  if (!r) return null;

  const datos = {
    nombre: r.nombre,
    fecha: new Date(r.fecha),
    personas: r.personas,
    zona: r.zona,
    mesas: r.mesas.map((m) => m.numero),
    anticipo: r.anticipo,
    local,
  };
  const esperando = r.estado === "PENDIENTE" || r.estado === "CONFIRMADA";
  const pasada = r.dia < hoy;

  function cambiar(estado: ReservaVista["estado"]) {
    setError(null);
    iniciar(async () => {
      const res = await estadoReservaAccion(r!.id, estado);
      if (!res.ok) return setError(res.error);
      onCerrar();
      router.refresh();
    });
  }

  function whatsapp(tipo: "confirmacion" | "recordatorio") {
    if (!r!.telefono) return null;
    const texto = tipo === "confirmacion" ? mensajeConfirmacion(datos) : mensajeRecordatorio(datos, hoy);
    const hecho = tipo === "confirmacion" ? r!.confirmacionEnviada : r!.recordatorioEnviado;
    return (
      <Button
        asChild
        variant="outline"
        size="lg"
        className={cn("h-12 w-full justify-start", !hecho && "border-transparent bg-[#128c7e] text-white hover:bg-[#0f7a6d] hover:text-white")}
      >
        <a
          href={enlaceWhatsApp(r!.telefono, texto)}
          target="_blank"
          rel="noreferrer"
          onClick={() => {
            avisoReservaAccion(r!.id, tipo).then(() => router.refresh(), () => {});
          }}
        >
          <MessageCircle className="size-5" />
          {tipo === "confirmacion" ? "Mandar confirmación" : "Mandar recordatorio"}
          {hecho && <span className="ml-auto text-xs font-normal text-muted-foreground">ya se mandó</span>}
        </a>
      </Button>
    );
  }

  return (
    <Dialogo abierto onCerrar={onCerrar} titulo={`${r.nombre} · ${r.personas} ${r.personas === 1 ? "persona" : "personas"}`}>
      <div className="space-y-4">
        <div className="space-y-1 rounded-xl bg-muted/50 p-3 text-sm">
          <p className="font-semibold">
            {diaLargo(new Date(r.fecha))}, {formatearHora(new Date(r.fecha))}
          </p>
          <p className="text-muted-foreground">{detalle(r)}</p>
          {r.telefono && <p className="text-muted-foreground">Celular: {mostrarTelefono(r.telefono)}</p>}
          {r.anticipo > 0 && (
            <p className="text-muted-foreground">
              Anticipo por transferencia{r.referenciaAnticipo ? ` (ref. ${r.referenciaAnticipo})` : ""}
              {r.anticipoUsado ? ": ya se descontó en la caja." : ": se descuenta al cobrar la mesa."}
            </p>
          )}
          <p>
            <span className={cn("inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold", COLOR[r.estado])}>{NOMBRE[r.estado]}</span>
          </p>
        </div>

        <AvisoError mensaje={error ?? undefined} />

        <div className="grid gap-2">
          {esperando && !pasada && (
            <Button size="lg" className="h-14 justify-start text-base" disabled={cambiando} onClick={() => cambiar("LLEGO")}>
              <UserCheck className="size-5" /> Llegó: sentarlos
            </Button>
          )}
          {r.estado === "PENDIENTE" && (
            <Button size="lg" variant="outline" className="h-12 justify-start" disabled={cambiando} onClick={() => cambiar("CONFIRMADA")}>
              <Check className="size-5" /> El cliente confirmó
            </Button>
          )}
          {esperando && whatsapp("confirmacion")}
          {esperando && (r.dia === hoy || r.dia === sumarDias(hoy, 1)) && whatsapp("recordatorio")}
          {esperando && (
            <Button asChild size="lg" variant="outline" className="h-12 justify-start">
              <Link href={`/mesas/reservas/${r.id}`}>
                <Pencil className="size-5" /> Cambiar datos o mesa
              </Link>
            </Button>
          )}
          {esperando && (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" className="h-12" disabled={cambiando} onClick={() => cambiar("NO_VINO")}>
                <UserX className="size-4" /> No vino
              </Button>
              <Button variant="outline" className="h-12 text-destructive" disabled={cambiando} onClick={() => cambiar("CANCELADA")}>
                <X className="size-4" /> Cancelar
              </Button>
            </div>
          )}
          {(r.estado === "NO_VINO" || r.estado === "CANCELADA" || (r.estado === "LLEGO" && !r.anticipoUsado)) && (
            <Button variant="outline" className="h-12" disabled={cambiando} onClick={() => cambiar("CONFIRMADA")}>
              Fue un error: volver a ponerla como confirmada
            </Button>
          )}
        </div>
      </div>
    </Dialogo>
  );
}
