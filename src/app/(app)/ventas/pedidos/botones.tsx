"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { cambiarPedidoAccion } from "./acciones";

const TEXTOS = {
  cancelar: { boton: "Cancelar pedido", pregunta: "¿Cancelar este pedido? Las tallas quedan libres para vender." },
  entregar: { boton: "Ya se entregó", pregunta: null },
  ampliar: { boton: "Apartar 24 horas más", pregunta: null },
} as const;

/** Un botón que cambia el pedido. Cancelar pide confirmación con un segundo toque. */
export function BotonPedido({ id, accion, variante = "outline" }: { id: string; accion: keyof typeof TEXTOS; variante?: "outline" | "default" | "ghost" }) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const [confirmar, setConfirmar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = TEXTOS[accion];

  const hacer = () =>
    iniciar(async () => {
      const r = await cambiarPedidoAccion(id, accion);
      if (r.ok) {
        setConfirmar(false);
        router.refresh();
      } else setError(r.error);
    });

  if (confirmar) {
    return (
      <div className="w-full space-y-2 rounded-xl bg-muted p-3 text-sm">
        <p>{t.pregunta}</p>
        <div className="flex gap-2">
          <Button size="sm" variant="destructive" disabled={pendiente} onClick={hacer}>
            Sí, cancelar
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirmar(false)}>
            No
          </Button>
        </div>
      </div>
    );
  }
  return (
    <>
      <Button size="lg" variant={variante} disabled={pendiente} onClick={() => (t.pregunta ? setConfirmar(true) : hacer())}>
        {t.boton}
      </Button>
      {error && <p className="w-full text-sm text-destructive">{error}</p>}
    </>
  );
}
