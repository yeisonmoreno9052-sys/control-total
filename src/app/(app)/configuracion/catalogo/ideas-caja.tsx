"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ImagePlus, Trash2 } from "lucide-react";
import { AvisoError, Campo } from "@/components/layout/campo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { achicarFoto } from "@/lib/achicar-foto";
import { MAX_REGALO, MIN_REGALO } from "@/lib/catalogo/regalo";
import type { IdeaCaja } from "@/lib/datos/ideas-caja";
import type { EstadoCatalogo } from "./acciones";

export type AccionesIdeas = {
  agregar: (datos: FormData) => Promise<EstadoCatalogo>;
  quitar: (id: string) => Promise<EstadoCatalogo>;
  mover: (id: string, hacia: -1 | 1) => Promise<EstadoCatalogo>;
};

/**
 * "Ideas para tu caja": cajas de ejemplo (foto + productos) que salen en "Arma tu caja de regalo".
 * Las acciones llegan por props para usar la misma pantalla en Configuración y en el panel /emy.
 */
export function IdeasCaja({
  slug,
  ideas,
  maximo,
  productos,
  acciones,
}: {
  slug: string;
  ideas: IdeaCaja[];
  maximo: number;
  productos: { id: string; nombre: string }[];
  acciones: AccionesIdeas;
}) {
  const router = useRouter();
  const formulario = useRef<HTMLFormElement>(null);
  const [vista, setVista] = useState<string | null>(null);
  const [estado, setEstado] = useState<EstadoCatalogo>({});
  const [ocupado, iniciar] = useTransition();
  const e = estado.campos ?? {};
  const lleno = ideas.length >= maximo;

  function elegirFoto(archivo: File | undefined) {
    if (vista) URL.revokeObjectURL(vista);
    setVista(archivo ? URL.createObjectURL(archivo) : null);
  }

  function guardar(datos: FormData) {
    setEstado({});
    iniciar(async () => {
      const archivo = datos.get("foto");
      if (!(archivo instanceof File) || archivo.size === 0) {
        setEstado({ error: "Escoge la foto de la caja." });
        return;
      }
      const elegidos = datos.getAll("producto").filter((v) => String(v));
      if (elegidos.length < MIN_REGALO) {
        setEstado({ error: `Escoge por lo menos ${MIN_REGALO} productos.` });
        return;
      }
      try {
        const blob = await achicarFoto(archivo, 1000);
        datos.set("foto", new File([blob], "idea", { type: blob.type }));
      } catch {
        setEstado({ error: "No pudimos abrir esa imagen. Prueba con otra foto." });
        return;
      }
      const r = await acciones.agregar(datos);
      setEstado(r);
      if (r.ok) {
        formulario.current?.reset();
        elegirFoto(undefined);
        router.refresh();
      }
    });
  }

  function accion(hacer: () => Promise<EstadoCatalogo>) {
    iniciar(async () => {
      const r = await hacer();
      if (r.error) setEstado(r);
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      {ideas.length > 0 && (
        <ol className="space-y-3">
          {ideas.map((idea, i) => (
            <li key={idea.id} className="flex items-center gap-3 rounded-xl border p-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- foto propia ya achicada */}
              <img src={`/c/${slug}/idea/${idea.id}`} alt="" className="size-14 shrink-0 rounded-md object-cover sm:size-16" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium sm:text-base">{idea.nombre}</p>
                <p className="line-clamp-2 text-xs text-muted-foreground sm:text-sm">{idea.productos.map((p) => p.nombre).join(" · ")}</p>
              </div>
              <div className="-mr-1 flex shrink-0 items-center">
                <Button type="button" variant="ghost" size="icon" aria-label="Subir" disabled={ocupado || i === 0} onClick={() => accion(() => acciones.mover(idea.id, -1))}>
                  <ArrowUp className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Bajar"
                  disabled={ocupado || i === ideas.length - 1}
                  onClick={() => accion(() => acciones.mover(idea.id, 1))}
                >
                  <ArrowDown className="size-4" />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label={`Quitar ${idea.nombre}`} disabled={ocupado} onClick={() => accion(() => acciones.quitar(idea.id))}>
                  <Trash2 className="size-4 text-destructive" />
                </Button>
              </div>
            </li>
          ))}
        </ol>
      )}

      {lleno ? (
        <p className="text-sm text-muted-foreground">Ya tienes {maximo} ideas, que es el máximo. Quita una para poner otra.</p>
      ) : productos.length < MIN_REGALO ? (
        <p className="text-sm text-muted-foreground">Primero crea por lo menos {MIN_REGALO} productos en Inventario.</p>
      ) : (
        <form ref={formulario} action={guardar} className="space-y-4 rounded-xl bg-muted/50 p-4">
          <p className="font-medium">{ideas.length ? "Agregar otra idea" : "Agregar la primera idea"}</p>
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border-2 border-dashed bg-card text-sm text-muted-foreground">
            {vista ? (
              // eslint-disable-next-line @next/next/no-img-element -- vista previa local
              <img src={vista} alt="" className="h-48 w-full object-contain" />
            ) : (
              <span className="flex h-32 flex-col items-center justify-center gap-2 px-4 text-center">
                <ImagePlus className="size-6" />
                Toca para escoger la foto de la caja armada
              </span>
            )}
            <input name="foto" type="file" accept="image/*" className="sr-only" onChange={(ev) => elegirFoto(ev.target.files?.[0])} />
          </label>
          <Campo id="nombre-idea" etiqueta="Nombre de la caja" error={e.nombre} ayuda='Por ejemplo: "Caja Golden Pearl".'>
            <Input id="nombre-idea" name="nombre" maxLength={40} required placeholder="Caja Golden Pearl" />
          </Campo>
          <div className="space-y-2">
            <p className="text-sm font-medium">
              Qué trae (de {MIN_REGALO} a {MAX_REGALO} productos)
            </p>
            {Array.from({ length: MAX_REGALO }, (_, i) => (
              <NativeSelect key={i} name="producto" defaultValue="" aria-label={`Producto ${i + 1}`}>
                <option value="">{i < MIN_REGALO ? `Producto ${i + 1}` : `Producto ${i + 1} (opcional)`}</option>
                {productos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </NativeSelect>
            ))}
            {e.productoIds && <p className="text-sm text-destructive">{e.productoIds}</p>}
          </div>
          <AvisoError mensaje={estado.error} />
          <Button type="submit" size="lg" disabled={ocupado}>
            {ocupado ? "Guardando…" : "Poner idea"}
          </Button>
        </form>
      )}
    </div>
  );
}
