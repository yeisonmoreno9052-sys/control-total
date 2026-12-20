"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus, Search, Trash2 } from "lucide-react";
import { AvisoError, Campo } from "@/components/layout/campo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { formatearPesos } from "@/lib/formato";
import { buscarParaKitAccion, crearKitAccion, guardarKitAccion } from "../acciones";

type Linea = { productoId: string; nombre: string; cantidad: number; stock: string; controlaStock: boolean };
type Encontrado = Awaited<ReturnType<typeof buscarParaKitAccion>>[number];

/**
 * Arma un kit: se busca cada producto, se toca para agregarlo y con + y − se dice cuántos trae.
 * Sin kitId crea el kit (nombre y precio); con kitId solo cambia lo que trae.
 */
export function EditorKit({
  kitId,
  inicial = [],
  categorias = [],
}: {
  kitId?: string;
  inicial?: Linea[];
  categorias?: { id: string; nombre: string }[];
}) {
  const router = useRouter();
  const [lineas, setLineas] = useState<Linea[]>(inicial);
  const [q, setQ] = useState("");
  const [encontrados, setEncontrados] = useState<Encontrado[]>([]);
  const [nombre, setNombre] = useState("");
  const [precio, setPrecio] = useState("");
  const [categoriaId, setCategoriaId] = useState("");
  const [estado, setEstado] = useState<{ error?: string; ok?: boolean; campos?: Record<string, string> }>({});
  const [guardando, iniciar] = useTransition();

  useEffect(() => {
    let vigente = true;
    const t = window.setTimeout(async () => {
      const r = await buscarParaKitAccion(q);
      if (vigente) setEncontrados(r);
    }, 250);
    return () => {
      vigente = false;
      window.clearTimeout(t);
    };
  }, [q]);

  function agregar(p: Encontrado) {
    setEstado({});
    setLineas((l) =>
      l.some((x) => x.productoId === p.id)
        ? l.map((x) => (x.productoId === p.id ? { ...x, cantidad: x.cantidad + 1 } : x))
        : [...l, { productoId: p.id, nombre: p.nombre, cantidad: 1, stock: p.stock, controlaStock: p.controlaStock }],
    );
  }
  const cambiar = (id: string, d: number) =>
    setLineas((l) => l.map((x) => (x.productoId === id ? { ...x, cantidad: Math.max(1, x.cantidad + d) } : x)));
  const quitar = (id: string) => setLineas((l) => l.filter((x) => x.productoId !== id));

  const limites = lineas.filter((x) => x.controlaStock).map((x) => Math.floor(Math.max(0, Number(x.stock)) / x.cantidad));
  const alcanza = limites.length ? Math.min(...limites) : null;

  function guardar() {
    setEstado({});
    const componentes = lineas.map((x) => ({ productoId: x.productoId, cantidad: String(x.cantidad) }));
    iniciar(async () => {
      if (kitId) {
        const r = await guardarKitAccion(kitId, componentes);
        setEstado(r);
        if (r.ok) router.refresh();
      } else {
        const r = await crearKitAccion(nombre, precio, categoriaId, componentes);
        if (r.ok && r.id) router.push(`/inventario/${r.id}/editar`);
        else setEstado(r);
      }
    });
  }

  const e = estado.campos ?? {};
  return (
    <div className="space-y-5">
      {!kitId && (
        <div className="grid gap-4 md:grid-cols-2">
          <Campo id="nombre" etiqueta="Nombre del kit" error={e.nombre} className="md:col-span-2">
            <Input id="nombre" value={nombre} maxLength={150} onChange={(ev) => setNombre(ev.target.value)} placeholder="Kit regalo Navidad" />
          </Campo>
          <Campo id="precioVenta" etiqueta="Precio del kit" error={e.precioVenta}>
            <Input id="precioVenta" inputMode="numeric" value={precio} onChange={(ev) => setPrecio(ev.target.value)} placeholder="110.000" />
          </Campo>
          {categorias.length > 0 && (
            <Campo id="categoriaId" etiqueta="Categoría (opcional)">
              <NativeSelect id="categoriaId" value={categoriaId} onChange={(ev) => setCategoriaId(ev.target.value)}>
                <option value="">Sin categoría</option>
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </NativeSelect>
            </Campo>
          )}
        </div>
      )}

      <div className="space-y-2">
        <p className="font-medium">Qué trae el kit</p>
        {lineas.length === 0 ? (
          <p className="rounded-xl bg-muted/60 p-4 text-sm text-muted-foreground">Busca abajo cada producto y tócalo para agregarlo.</p>
        ) : (
          <ul className="divide-y rounded-xl border">
            {lineas.map((x) => (
              <li key={x.productoId} className="flex items-center gap-2 p-2 pl-3">
                <span className="min-w-0 flex-1 text-sm">{x.nombre}</span>
                <Button type="button" variant="outline" size="icon" aria-label="Uno menos" onClick={() => cambiar(x.productoId, -1)}>
                  <Minus className="size-4" />
                </Button>
                <span className="w-8 text-center text-lg font-semibold">{x.cantidad}</span>
                <Button type="button" variant="outline" size="icon" aria-label="Uno más" onClick={() => cambiar(x.productoId, 1)}>
                  <Plus className="size-4" />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label={`Quitar ${x.nombre}`} onClick={() => quitar(x.productoId)}>
                  <Trash2 className="size-4 text-destructive" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {alcanza !== null && lineas.length > 0 && (
          <p className="text-sm text-muted-foreground">
            Con lo que hay en inventario alcanza para <b className="text-foreground">{alcanza}</b> {alcanza === 1 ? "kit" : "kits"}.
          </p>
        )}
      </div>

      <div className="space-y-2">
        <label className="flex h-11 items-center gap-2 rounded-md border bg-background px-3 focus-within:ring-2 focus-within:ring-ring">
          <Search className="size-4 text-muted-foreground" />
          <input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="Buscar producto por nombre o código" className="h-full flex-1 bg-transparent outline-none" />
        </label>
        <ul className="max-h-72 divide-y overflow-y-auto rounded-xl border">
          {encontrados.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => agregar(p)} className="flex w-full items-center gap-3 p-3 text-left hover:bg-muted">
                <Plus className="size-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1 text-sm">{p.nombre}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {p.controlaStock ? `Hay ${Number(p.stock).toLocaleString("es-CO")}` : ""} · {formatearPesos(p.precioVenta)}
                </span>
              </button>
            </li>
          ))}
          {encontrados.length === 0 && <li className="p-3 text-sm text-muted-foreground">No encontramos productos con esa palabra.</li>}
        </ul>
      </div>

      <AvisoError mensaje={estado.error} />
      <Button type="button" size="lg" disabled={guardando || !lineas.length} onClick={guardar}>
        {guardando ? "Guardando…" : kitId ? (estado.ok ? "Guardado ✓" : "Guardar lo que trae") : "Crear kit"}
      </Button>
    </div>
  );
}
