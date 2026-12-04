"use client";

import { useState, useTransition } from "react";
import { ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import { AvisoError } from "@/components/layout/campo";
import { Button } from "@/components/ui/button";
import { Dialogo } from "@/components/ui/dialogo";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CampoPesos } from "@/components/ventas/campo-pesos";
import { TecladoNumerico } from "@/components/ventas/teclado-numerico";
import { formatearPesos } from "@/lib/formato";
import { cn } from "@/lib/utils";
import { anularCajitaAccion, moverCajitaAccion } from "./acciones";

type Tipo = "GUARDAR" | "SACAR";

/** Botones "Guardar plata" y "Sacar plata" de la cajita. */
export function BotonesCajita({
  saldo,
  cajaAbierta,
  puedeSacar,
}: {
  saldo: number;
  cajaAbierta: boolean;
  /** El cajero solo guarda; sacar es de administración. */
  puedeSacar: boolean;
}) {
  const [tipo, setTipo] = useState<Tipo | null>(null);
  return (
    <>
      <div className={cn("grid gap-3", puedeSacar && "grid-cols-2")}>
        <Button size="lg" className="h-14 text-lg" onClick={() => setTipo("GUARDAR")}>
          <ArrowDownToLine /> Guardar plata
        </Button>
        {puedeSacar && (
          <Button size="lg" variant="outline" className="h-14 text-lg" onClick={() => setTipo("SACAR")} disabled={saldo <= 0}>
            <ArrowUpFromLine /> Sacar plata
          </Button>
        )}
      </div>
      <Dialogo
        abierto={tipo !== null}
        onCerrar={() => setTipo(null)}
        titulo={tipo === "SACAR" ? "Sacar plata de la cajita" : "Guardar plata en la cajita"}
      >
        {tipo && <FormularioCajita tipo={tipo} saldo={saldo} cajaAbierta={cajaAbierta} onListo={() => setTipo(null)} />}
      </Dialogo>
    </>
  );
}

function FormularioCajita({
  tipo,
  saldo,
  cajaAbierta,
  onListo,
}: {
  tipo: Tipo;
  saldo: number;
  cajaAbierta: boolean;
  onListo: () => void;
}) {
  const guardar = tipo === "GUARDAR";
  const [valor, setValor] = useState<number | null>(null);
  const [nota, setNota] = useState("");
  // Guardar con la caja abierta: casi siempre son billetes que salen del cajón.
  const [conCajon, setConCajon] = useState(guardar && cajaAbierta);
  const [error, setError] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();

  const opciones: [boolean, string, string][] = guardar
    ? [
        [true, "Del cajón de hoy", "El cierre de caja lo descuenta."],
        [false, "Otra plata", "No toca la caja de hoy (por ejemplo, después de cerrar)."],
      ]
    : [
        [false, "Para pagar o llevármela", "No toca la caja de hoy."],
        [true, "La meto al cajón", "El cierre de caja la suma (por ejemplo, para tener cambio)."],
      ];

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!valor) return setError("Escribe el valor.");
        iniciar(async () => {
          const r = await moverCajitaAccion({ tipo, valor, nota: nota.trim() || null, conCajon });
          if (r.ok) onListo();
          else setError(r.error);
        });
      }}
    >
      {!guardar && <p className="text-muted-foreground">En la cajita hay {formatearPesos(saldo)}.</p>}
      <CampoPesos
        aria-label="Valor"
        autoFocus
        valor={valor}
        onValor={(v) => {
          setValor(v);
          setError(null);
        }}
        className="h-14 text-2xl font-semibold"
      />
      <TecladoNumerico />
      {(cajaAbierta || !guardar) && (
        <fieldset>
          <legend className="mb-2 font-medium">{guardar ? "¿De dónde sale?" : "¿Para qué es?"}</legend>
          <div className="grid grid-cols-2 gap-2" role="radiogroup">
            {opciones.map(([v, titulo]) => {
              const deshabilitada = v && !cajaAbierta;
              return (
                <button
                  key={titulo}
                  type="button"
                  role="radio"
                  aria-checked={conCajon === v}
                  disabled={deshabilitada}
                  onClick={() => setConCajon(v)}
                  className={cn(
                    "min-h-12 rounded-lg border px-2 py-2 text-sm font-medium leading-tight disabled:opacity-40",
                    conCajon === v ? "border-primary bg-accent text-accent-foreground ring-1 ring-primary" : "hover:bg-muted",
                  )}
                >
                  {titulo}
                </button>
              );
            })}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {opciones.find(([v]) => v === conCajon)?.[2]}
            {!cajaAbierta && " La caja de hoy no está abierta."}
          </p>
        </fieldset>
      )}
      <Input
        value={nota}
        onChange={(e) => setNota(e.target.value)}
        maxLength={200}
        placeholder={guardar ? "Nota (opcional): billetes de 50 mil" : "¿Para qué? Ej: pago factura de tornillos"}
        className="h-12"
      />
      <AvisoError mensaje={error ?? undefined} />
      <Button type="submit" size="lg" className="w-full" disabled={enviando}>
        {enviando ? "Guardando…" : guardar ? "Guardar en la cajita" : "Sacar de la cajita"}
      </Button>
    </form>
  );
}

export function BotonAnularCajita({ id, descripcion }: { id: string; descripcion: string }) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [anulando, iniciar] = useTransition();
  return (
    <>
      <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setAbierto(true)}>
        Anular
      </Button>
      <Dialogo abierto={abierto} onCerrar={() => setAbierto(false)} titulo="Anular movimiento de la cajita">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            iniciar(async () => {
              const r = await anularCajitaAccion(id, motivo);
              if (r.ok) setAbierto(false);
              else setError(r.error);
            });
          }}
        >
          <p className="text-muted-foreground">{descripcion}. No se borra: queda anulado, con el motivo y quién lo hizo.</p>
          <Textarea
            autoFocus
            aria-label="Motivo"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            maxLength={300}
            placeholder="Ej.: me equivoqué en el valor"
          />
          <AvisoError mensaje={error ?? undefined} />
          <Button type="submit" variant="destructive" size="lg" className="w-full" disabled={anulando || motivo.trim().length < 3}>
            {anulando ? "Anulando…" : "Anular"}
          </Button>
        </form>
      </Dialogo>
    </>
  );
}
