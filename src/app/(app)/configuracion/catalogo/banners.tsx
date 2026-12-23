"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ImagePlus, Trash2 } from "lucide-react";
import { AvisoError, Campo } from "@/components/layout/campo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { achicarFoto } from "@/lib/achicar-foto";
import type { Banner, OpcionesEnlace } from "@/lib/datos/banners";
import { agregarBannerAccion, moverBannerAccion, quitarBannerAccion, type EstadoCatalogo } from "./acciones";

export type AccionesBanners = {
  agregar: (datos: FormData) => Promise<EstadoCatalogo>;
  quitar: (id: string) => Promise<EstadoCatalogo>;
  mover: (id: string, hacia: -1 | 1) => Promise<EstadoCatalogo>;
};

const ACCIONES_PROPIAS: AccionesBanners = { agregar: agregarBannerAccion, quitar: quitarBannerAccion, mover: moverBannerAccion };

/**
 * Banners propios de la portada del catálogo: se agregan, se ordenan y se quitan.
 * Las acciones llegan por props para usar la misma pantalla en Configuración y en el panel /emy.
 */
export function BannersCatalogo({
  slug,
  banners,
  maximo,
  opciones,
  acciones = ACCIONES_PROPIAS,
}: {
  slug: string;
  banners: Banner[];
  maximo: number;
  opciones: OpcionesEnlace;
  acciones?: AccionesBanners;
}) {
  const router = useRouter();
  const formulario = useRef<HTMLFormElement>(null);
  const [vista, setVista] = useState<string | null>(null);
  const [estado, setEstado] = useState<EstadoCatalogo>({});
  const [ocupado, iniciar] = useTransition();
  const e = estado.campos ?? {};
  const lleno = banners.length >= maximo;

  function elegirFoto(archivo: File | undefined) {
    if (vista) URL.revokeObjectURL(vista);
    setVista(archivo ? URL.createObjectURL(archivo) : null);
  }

  function guardar(datos: FormData) {
    setEstado({});
    iniciar(async () => {
      const archivo = datos.get("foto");
      if (!(archivo instanceof File) || archivo.size === 0) {
        setEstado({ error: "Escoge la foto del banner." });
        return;
      }
      try {
        const blob = await achicarFoto(archivo, 1400);
        datos.set("foto", new File([blob], "banner", { type: blob.type }));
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
      {banners.length > 0 && (
        <ol className="space-y-3">
          {banners.map((b, i) => (
            <li key={b.id} className="flex items-center gap-3 rounded-xl border p-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- foto propia ya achicada */}
              <img src={`/c/${slug}/banner/${b.id}`} alt="" className="h-12 w-16 shrink-0 rounded-md object-cover sm:h-16 sm:w-28" />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm font-medium sm:text-base">{b.titulo || "Solo imagen (sin texto)"}</p>
                {b.texto && <p className="hidden truncate text-sm text-muted-foreground sm:block">{b.texto}</p>}
              </div>
              <div className="-mr-1 flex shrink-0 items-center">
                <Button type="button" variant="ghost" size="icon" aria-label="Subir" disabled={ocupado || i === 0} onClick={() => accion(() => acciones.mover(b.id, -1))}>
                  <ArrowUp className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Bajar"
                  disabled={ocupado || i === banners.length - 1}
                  onClick={() => accion(() => acciones.mover(b.id, 1))}
                >
                  <ArrowDown className="size-4" />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label={`Quitar ${b.titulo || "banner"}`} disabled={ocupado} onClick={() => accion(() => acciones.quitar(b.id))}>
                  <Trash2 className="size-4 text-destructive" />
                </Button>
              </div>
            </li>
          ))}
        </ol>
      )}

      {lleno ? (
        <p className="text-sm text-muted-foreground">Ya tienes {maximo} banners, que es el máximo. Quita uno para poner otro.</p>
      ) : (
        <form ref={formulario} action={guardar} className="space-y-4 rounded-xl bg-muted/50 p-4">
          <p className="font-medium">{banners.length ? "Agregar otro banner" : "Agregar el primer banner"}</p>
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border-2 border-dashed bg-card text-sm text-muted-foreground">
            {vista ? (
              // eslint-disable-next-line @next/next/no-img-element -- vista previa local
              <img src={vista} alt="" className="h-40 w-full object-cover" />
            ) : (
              <span className="flex h-32 flex-col items-center justify-center gap-2">
                <ImagePlus className="size-6" />
                Toca para escoger la foto (mejor horizontal)
              </span>
            )}
            <input name="foto" type="file" accept="image/*" className="sr-only" onChange={(ev) => elegirFoto(ev.target.files?.[0])} />
          </label>
          <Campo
            id="titulo"
            etiqueta="Frase grande (opcional)"
            error={e.titulo}
            ayuda='Corta. Por ejemplo: "Regala amor propio". Déjala vacía si la imagen ya trae su texto: se ve completa, sin letras encima.'
          >
            <Input id="titulo" name="titulo" maxLength={40} placeholder="Regala amor propio" />
          </Campo>
          <Campo id="texto" etiqueta="Frase pequeña (opcional)" error={e.texto}>
            <Input id="texto" name="texto" maxLength={80} placeholder="Kits de Navidad con 15% de descuento" />
          </Campo>
          <Campo id="enlace" etiqueta="Al tocarlo lleva a" error={e.enlace}>
            <NativeSelect id="enlace" name="enlace" defaultValue="">
              <option value="">No lleva a ningún lado</option>
              <option value="f:promo">Promociones</option>
              <option value="f:nuevo">Lo nuevo</option>
              {opciones.cajaRegalo && <option value="regalo">Arma tu caja de regalo</option>}
              {opciones.categorias.length > 0 && (
                <optgroup label="Una categoría">
                  {opciones.categorias.map((c) => (
                    <option key={c} value={`cat:${c}`}>
                      {c}
                    </option>
                  ))}
                </optgroup>
              )}
              {opciones.productos.length > 0 && (
                <optgroup label="Un producto">
                  {opciones.productos.map((p) => (
                    <option key={p.clave} value={`p:${p.clave}`}>
                      {p.nombre}
                    </option>
                  ))}
                </optgroup>
              )}
            </NativeSelect>
          </Campo>
          <AvisoError mensaje={estado.error} />
          <Button type="submit" size="lg" disabled={ocupado}>
            {ocupado ? "Guardando…" : "Poner banner"}
          </Button>
        </form>
      )}
    </div>
  );
}
