"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { HandHeart } from "lucide-react";
import { AvisoError } from "@/components/layout/campo";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { recibirAccion } from "../acciones";

/** El socio que entra acepta la entrega con su usuario. */
export function Recibir({ entregaId }: { entregaId: string }) {
  const router = useRouter();
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string>();
  const [recibiendo, iniciar] = useTransition();

  return (
    <section className="space-y-3 rounded-2xl border-2 border-primary/30 bg-card p-5 shadow-suave">
      <h2 className="text-lg font-bold">¿Estás de acuerdo con la entrega?</h2>
      <p className="text-sm text-muted-foreground">
        Al recibirla queda guardado que tú la revisaste, con tu nombre, la fecha y la hora.
      </p>
      <Textarea
        value={nota}
        maxLength={500}
        onChange={(e) => setNota(e.target.value)}
        placeholder="Observaciones (opcional). Ej.: recibí todo bien, menos la botella partida."
        aria-label="Observaciones"
      />
      <AvisoError mensaje={error} />
      <Button
        size="lg"
        className="h-14 w-full text-base"
        disabled={recibiendo}
        onClick={() =>
          iniciar(async () => {
            setError(undefined);
            const r = await recibirAccion(entregaId, nota);
            if (!r.ok) setError(r.error);
            else router.refresh();
          })
        }
      >
        <HandHeart /> {recibiendo ? "Recibiendo…" : "Recibir la quincena"}
      </Button>
    </section>
  );
}
