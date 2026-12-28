"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarCheck, MessageCircle } from "lucide-react";
import { AvisoError, Campo } from "@/components/layout/campo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CampoPesos } from "@/components/ventas/campo-pesos";
import type { MesaParaReservar, ReservaVista } from "@/lib/datos/reservas";
import { enlaceWhatsApp, instanteDe, limpiarTelefono, mensajeConfirmacion, mostrarTelefono } from "@/lib/reservas/textos";
import { cn } from "@/lib/utils";
import { avisoReservaAccion, guardarReservaAccion, mesasLibresAccion } from "./acciones";

const PERSONAS = [1, 2, 3, 4, 5, 6, 8, 10];

type Guardada = { id: string; telefono: string | null; mensaje: string };

export function FormularioReserva({
  inicial,
  dia: diaInicial,
  hoy,
  zonas,
  local,
}: {
  inicial: ReservaVista | null;
  dia: string;
  hoy: string;
  zonas: string[];
  local: string;
}) {
  const router = useRouter();
  const [nombre, setNombre] = useState(inicial?.nombre ?? "");
  const [telefono, setTelefono] = useState(mostrarTelefono(inicial?.telefono ?? null));
  const [dia, setDia] = useState(inicial?.dia ?? diaInicial);
  const [hora, setHora] = useState(inicial?.hora ?? "19:00");
  const [personas, setPersonas] = useState<number | null>(inicial?.personas ?? 2);
  const [otras, setOtras] = useState(inicial ? !PERSONAS.includes(inicial.personas) : false);
  const [zona, setZona] = useState(inicial?.zona ?? "");
  const [mesaIds, setMesaIds] = useState<string[]>(inicial?.mesas.map((m) => m.id) ?? []);
  const [anticipo, setAnticipo] = useState<number | null>(inicial?.anticipo || null);
  const [referencia, setReferencia] = useState(inicial?.referenciaAnticipo ?? "");
  const [nota, setNota] = useState(inicial?.nota ?? "");
  const [mesas, setMesas] = useState<MesaParaReservar[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [guardando, iniciar] = useTransition();
  const [guardada, setGuardada] = useState<Guardada | null>(null);

  // Las mesas y cuáles están apartadas cambian con el día y la hora.
  useEffect(() => {
    let vigente = true;
    mesasLibresAccion(dia, hora, inicial?.id ?? null).then(
      (m) => vigente && setMesas(m),
      () => undefined,
    );
    return () => {
      vigente = false;
    };
  }, [dia, hora, inicial?.id]);

  const visibles = (mesas ?? []).filter((m) => !zona || m.zona === zona);

  function cambiarZona(z: string) {
    setZona(z);
    // Las mesas escogidas de otro piso se sueltan.
    if (z) setMesaIds((ids) => ids.filter((id) => (mesas ?? []).find((m) => m.id === id)?.zona === z));
  }

  function alternarMesa(m: MesaParaReservar) {
    if (m.apartadaPor && !mesaIds.includes(m.id)) return;
    setMesaIds((ids) => (ids.includes(m.id) ? ids.filter((x) => x !== m.id) : [...ids, m.id]));
  }

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCampos({});
    if (!personas) return setCampos({ personas: "¿Para cuántas personas?" });
    iniciar(async () => {
      const r = await guardarReservaAccion(
        {
          nombre,
          telefono,
          dia,
          hora,
          personas,
          zona,
          mesaIds,
          anticipo: anticipo ?? 0,
          referenciaAnticipo: referencia,
          nota,
        },
        inicial?.id ?? null,
      );
      if (!r.ok) {
        setError(r.error);
        setCampos(r.campos ?? {});
        return;
      }
      const numeros = (mesas ?? []).filter((m) => mesaIds.includes(m.id)).map((m) => m.numero).sort((a, b) => a - b);
      setGuardada({
        id: r.id,
        telefono: limpiarTelefono(telefono),
        mensaje: mensajeConfirmacion({ nombre, fecha: instanteDe(dia, hora), personas, zona, mesas: numeros, anticipo: anticipo ?? 0, local }),
      });
      router.refresh();
    });
  }

  if (guardada) {
    return (
      <div className="mx-auto max-w-md space-y-4 py-6 text-center">
        <CalendarCheck className="mx-auto size-14 text-primary" />
        <h1 className="text-2xl font-extrabold">{inicial ? "Reserva actualizada" : "Reserva guardada"}</h1>
        {guardada.telefono ? (
          <>
            <p className="text-muted-foreground">Mándale la confirmación al cliente por WhatsApp:</p>
            <pre className="rounded-xl bg-card p-4 text-left font-sans text-sm whitespace-pre-wrap shadow-xs">{guardada.mensaje}</pre>
            <Button asChild size="lg" className="h-14 w-full bg-[#128c7e] text-base text-white hover:bg-[#0f7a6d]">
              <a
                href={enlaceWhatsApp(guardada.telefono, guardada.mensaje)}
                target="_blank"
                rel="noreferrer"
                onClick={() => {
                  avisoReservaAccion(guardada.id, "confirmacion").catch(() => undefined);
                }}
              >
                <MessageCircle className="size-5" /> Enviar por WhatsApp
              </a>
            </Button>
          </>
        ) : (
          <p className="text-muted-foreground">No anotaste celular, así que no hay confirmación por WhatsApp.</p>
        )}
        <Button asChild size="lg" variant="outline" className="h-12 w-full">
          <Link href={`/mesas/reservas?dia=${dia}`}>Volver a las reservas</Link>
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={guardar} className="mx-auto max-w-xl space-y-4 pb-28" noValidate>
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="icon" aria-label="Volver">
          <Link href={`/mesas/reservas?dia=${inicial?.dia ?? diaInicial}`}>
            <ArrowLeft className="size-5" />
          </Link>
        </Button>
        <h1 className="text-2xl font-extrabold tracking-tight">{inicial ? "Cambiar reserva" : "Nueva reserva"}</h1>
      </div>

      <Campo id="nombre" etiqueta="Nombre" error={campos.nombre}>
        <Input id="nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} className="h-12 text-base" autoComplete="off" placeholder="Ej.: Carolina Gómez" />
      </Campo>

      <Campo id="telefono" etiqueta="Celular (WhatsApp)" error={campos.telefono} ayuda="Opcional. Con el celular se le manda la confirmación.">
        <Input id="telefono" value={telefono} onChange={(e) => setTelefono(e.target.value)} className="h-12 text-base" inputMode="tel" autoComplete="off" placeholder="300 456 7890" />
      </Campo>

      <div className="grid grid-cols-2 gap-3">
        <Campo id="dia" etiqueta="Día" error={campos.dia}>
          <Input id="dia" type="date" value={dia} min={inicial ? undefined : hoy} onChange={(e) => e.target.value && setDia(e.target.value)} className="h-12 text-base" />
        </Campo>
        <Campo id="hora" etiqueta="Hora" error={campos.hora}>
          <Input id="hora" type="time" value={hora} step={900} onChange={(e) => e.target.value && setHora(e.target.value)} className="h-12 text-base" />
        </Campo>
      </div>

      <Campo id="personas" etiqueta="¿Cuántas personas?" error={campos.personas}>
        <div className="flex flex-wrap gap-2" id="personas">
          {PERSONAS.map((n) => (
            <Pastilla key={n} activa={!otras && personas === n} onClick={() => (setOtras(false), setPersonas(n))}>
              {n}
            </Pastilla>
          ))}
          <Pastilla activa={otras} onClick={() => (setOtras(true), setPersonas(null))}>
            Más
          </Pastilla>
          {otras && (
            <Input
              aria-label="Número de personas"
              inputMode="numeric"
              value={personas ?? ""}
              onChange={(e) => setPersonas(Number(e.target.value.replace(/\D/g, "").slice(0, 3)) || null)}
              className="h-11 w-24 text-base"
              placeholder="Ej. 15"
              autoFocus
            />
          )}
        </div>
      </Campo>

      {zonas.length > 1 && (
        <Campo id="zona" etiqueta="Piso">
          <div className="flex flex-wrap gap-2" id="zona">
            {zonas.map((z) => (
              <Pastilla key={z} activa={zona === z} onClick={() => cambiarZona(z)}>
                {z}
              </Pastilla>
            ))}
            <Pastilla activa={zona === ""} onClick={() => setZona("")}>
              Le da igual
            </Pastilla>
          </div>
        </Campo>
      )}

      <Campo
        id="mesas"
        etiqueta="Mesa (opcional)"
        error={campos.mesaIds}
        ayuda={mesaIds.length ? "Toca otra mesa para juntarlas, o tócala de nuevo para quitarla." : "Si todavía no sabes la mesa, déjalo así y la escoges después."}
      >
        {mesas === null ? (
          <div className="h-24 animate-pulse rounded-xl bg-muted" aria-busy="true" />
        ) : (
          <div className="grid grid-cols-5 gap-2 sm:grid-cols-8" id="mesas">
            {visibles.map((m) => {
              const elegida = mesaIds.includes(m.id);
              const apartada = !!m.apartadaPor && !elegida;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => alternarMesa(m)}
                  disabled={apartada}
                  title={m.apartadaPor ?? undefined}
                  className={cn(
                    "flex aspect-square flex-col items-center justify-center rounded-xl border-2 text-lg font-extrabold transition-colors",
                    elegida && "border-primary bg-primary text-primary-foreground",
                    !elegida && !apartada && "border-border bg-card",
                    apartada && "border-dashed border-amber-400 bg-amber-50 text-amber-800/70 dark:bg-amber-950",
                  )}
                  aria-pressed={elegida}
                  aria-label={`Mesa ${m.numero}${apartada ? `, apartada por ${m.apartadaPor}` : ""}`}
                >
                  {m.numero}
                  {apartada && <span className="px-0.5 text-[9px] leading-tight font-semibold">apartada</span>}
                </button>
              );
            })}
          </div>
        )}
      </Campo>

      <div className="grid grid-cols-2 gap-3">
        <Campo id="anticipo" etiqueta="Anticipo (transferencia)" ayuda="Se descuenta al cobrar.">
          <CampoPesos id="anticipo" valor={anticipo} onValor={setAnticipo} className="h-12 text-base" placeholder="0" />
        </Campo>
        {anticipo ? (
          <Campo id="referencia" etiqueta="Referencia" ayuda="Opcional (Nequi, banco…).">
            <Input id="referencia" value={referencia} onChange={(e) => setReferencia(e.target.value)} className="h-12 text-base" autoComplete="off" />
          </Campo>
        ) : (
          <div />
        )}
      </div>

      <Campo id="nota" etiqueta="Nota" error={campos.nota}>
        <Input id="nota" value={nota} onChange={(e) => setNota(e.target.value)} className="h-12 text-base" autoComplete="off" placeholder="Ej.: cumpleaños, vista al mirador, silla para bebé" />
      </Campo>

      <AvisoError mensaje={error ?? undefined} />

      <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 p-3 backdrop-blur">
        <div className="mx-auto max-w-xl">
          <Button type="submit" size="lg" className="h-14 w-full text-base" disabled={guardando}>
            {guardando ? "Guardando…" : inicial ? "Guardar cambios" : "Guardar reserva"}
          </Button>
        </div>
      </div>
    </form>
  );
}

function Pastilla({ activa, onClick, children }: { activa: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "h-11 min-w-11 rounded-full border-2 px-4 text-sm font-semibold transition-colors",
        activa ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card",
      )}
      aria-pressed={activa}
    >
      {children}
    </button>
  );
}
