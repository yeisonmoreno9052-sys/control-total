"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ReservaEnMesa } from "@/lib/datos/reservas";
import { formatearHora } from "@/lib/formato";
import { estadoReservaAccion } from "./acciones";

/** En la cuenta de una mesa: la reserva de hoy, con el botón "Llegó". */
export function AvisoReservaMesa({ reserva, ocupada }: { reserva: ReservaEnMesa; ocupada: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [cambiando, iniciar] = useTransition();
  const hora = formatearHora(new Date(reserva.fecha));
  const personas = `${reserva.personas} ${reserva.personas === 1 ? "persona" : "personas"}`;

  if (reserva.llego) {
    return (
      <p className="flex items-center gap-2 rounded-xl bg-primary/10 px-4 py-3 text-sm">
        <UserCheck className="size-5 shrink-0 text-primary" />
        <span>
          <b>{reserva.nombre}</b> ({personas}) ya llegó. Lo que envíes queda en su cuenta.
        </span>
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border-2 border-dashed border-amber-400 bg-amber-50 px-4 py-3 text-amber-950 dark:bg-amber-950 dark:text-amber-100">
      <CalendarClock className="size-6 shrink-0" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-bold">
          Reservada a las {hora} para {reserva.nombre}
        </p>
        <p>
          {personas}
          {ocupada ? ". Ojo: la mesa está ocupada; si no son ellos, que la desocupen antes de esa hora." : ". No sientes a otro cliente aquí."}
        </p>
        {error && <p className="mt-1 font-semibold text-destructive">{error}</p>}
      </div>
      <Button
        className="h-11"
        disabled={cambiando}
        onClick={() =>
          iniciar(async () => {
            setError(null);
            const r = await estadoReservaAccion(reserva.id, "LLEGO");
            if (!r.ok) return setError(r.error);
            router.refresh();
          })
        }
      >
        <UserCheck /> Llegó
      </Button>
    </div>
  );
}
