"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2, ClipboardCheck, Search, X } from "lucide-react";
import { AvisoError } from "@/components/layout/campo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { HojaEntrega, ProductoParaContar } from "@/lib/datos/entregas";
import { formatearPesos } from "@/lib/formato";
import { cn } from "@/lib/utils";
import { entregarAccion } from "../acciones";

type Filtro = "todos" | "sin-contar" | "diferencia";

const numero = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 3 });

/** "12,5" o "12.5" → 12.5. Vacío o inválido → null. */
function leer(texto: string | undefined) {
  if (!texto?.trim()) return null;
  const n = Number(texto.trim().replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function claveBorrador(negocioId: string) {
  return `entrega:${negocioId}`;
}

function leerBorrador(negocioId: string): Record<string, string> {
  try {
    const guardado = JSON.parse(localStorage.getItem(claveBorrador(negocioId)) ?? "{}");
    return guardado && typeof guardado === "object" ? guardado : {};
  } catch {
    return {};
  }
}

export function Conteo({
  negocioId,
  productos,
  desde: desdeSugerido,
  hasta,
  hoja,
}: {
  negocioId: string;
  productos: ProductoParaContar[];
  desde: string;
  hasta: string;
  hoja: HojaEntrega;
}) {
  const router = useRouter();
  const [conteo, setConteo] = useState<Record<string, string>>(() => {
    const ids = new Set(productos.map((p) => p.id));
    return Object.fromEntries(Object.entries(leerBorrador(negocioId)).filter(([id]) => ids.has(id)));
  });
  const [q, setQ] = useState("");
  const [categoria, setCategoria] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [paso, setPaso] = useState<"contar" | "revisar">("contar");
  const [desde, setDesde] = useState(desdeSugerido);
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string>();
  const [entregando, iniciar] = useTransition();

  function escribir(id: string, valor: string) {
    const limpio = valor.replace(/[^\d.,]/g, "").slice(0, 10);
    setConteo((actual) => {
      const nuevo = { ...actual };
      if (limpio) nuevo[id] = limpio;
      else delete nuevo[id];
      localStorage.setItem(claveBorrador(negocioId), JSON.stringify(nuevo));
      return nuevo;
    });
  }

  const categorias = useMemo(() => [...new Set(productos.map((p) => p.categoria))].sort(), [productos]);

  /** Cada producto con lo que se contó y la diferencia (en cantidad y en plata, a costo). */
  const filas = useMemo(
    () =>
      productos.map((p) => {
        const contado = leer(conteo[p.id]);
        const diferencia = contado === null ? null : Math.round((contado - Number(p.stock)) * 1000) / 1000;
        return { ...p, contado, diferencia, valor: diferencia === null ? 0 : Math.round(diferencia * p.costo) };
      }),
    [productos, conteo],
  );
  const contados = filas.filter((f) => f.contado !== null);
  const conDiferencia = contados.filter((f) => f.diferencia !== 0);
  const faltante = conDiferencia.reduce((a, f) => a + (f.valor < 0 ? -f.valor : 0), 0);
  const sobrante = conDiferencia.reduce((a, f) => a + (f.valor > 0 ? f.valor : 0), 0);
  const invalidos = filas.filter((f) => conteo[f.id] && (f.contado === null || (!f.fraccionado && !Number.isInteger(f.contado))));

  const palabras = q.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/\s+/).filter(Boolean);
  const visibles = filas.filter((f) => {
    if (categoria && f.categoria !== categoria) return false;
    if (filtro === "sin-contar" && f.contado !== null) return false;
    if (filtro === "diferencia" && (f.contado === null || f.diferencia === 0)) return false;
    if (!palabras.length) return true;
    const texto = `${f.nombre} ${f.codigo}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return palabras.every((p) => texto.includes(p));
  });

  function entregar() {
    setError(undefined);
    iniciar(async () => {
      const r = await entregarAccion({
        desde,
        nota,
        conteo: contados.map((f) => ({ productoId: f.id, contado: conteo[f.id].replace(",", ".") })),
      });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      localStorage.removeItem(claveBorrador(negocioId));
      router.push(`/inventario/entrega/${r.id}`);
    });
  }

  if (paso === "revisar") {
    return (
      <div className="space-y-4">
        <section className="rounded-2xl bg-card p-5 shadow-suave">
          <h2 className="text-lg font-bold">Así queda la entrega</h2>
          <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            Quincena desde el
            <Input type="date" value={desde} max={hasta} onChange={(e) => setDesde(e.target.value)} className="h-10 w-44" />
            hasta hoy
          </label>
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3">
            <Cifra titulo="Vendido" valor={hoja.ventas.total} detalle={`${hoja.ventas.cantidad} ventas`} href={`/ventas/historial?desde=${desde}&hasta=${hasta}`} />
            <Cifra titulo="Gastos" valor={hoja.gastos.total} href={`/caja?desde=${desde}&hasta=${hasta}`} />
            {hoja.caja && <Cifra titulo="Plata en caja" valor={hoja.caja.efectivo} />}
            <Cifra titulo="Faltó en el conteo" valor={faltante} rojo={faltante > 0} detalle={`${conDiferencia.length} con diferencia`} />
            {sobrante > 0 && <Cifra titulo="Sobró en el conteo" valor={sobrante} />}
            {hoja.facturas.cantidad > 0 && <Cifra titulo="Facturas por pagar" valor={hoja.facturas.saldo} detalle={`${hoja.facturas.cantidad} facturas`} href="/proveedores/por-pagar" />}
            {hoja.mesas.abiertas > 0 && <Cifra titulo="Mesas sin cobrar" valor={hoja.mesas.porCobrar} detalle={`${hoja.mesas.abiertas} mesas abiertas`} href="/ventas/mesas" />}
          </div>
          {desde !== desdeSugerido && (
            <p className="mt-3 text-sm text-muted-foreground">Las ventas y los gastos se calculan de nuevo con la fecha que escogiste al entregar.</p>
          )}
        </section>

        <section className="rounded-2xl bg-card p-5 shadow-suave">
          <h2 className="font-bold">Lo que no cuadró</h2>
          {conDiferencia.length === 0 ? (
            <p className="mt-2 flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="size-5" /> Todo lo que contaste cuadra con el sistema.
            </p>
          ) : (
            <ul className="mt-2 divide-y">
              {[...conDiferencia]
                .sort((a, b) => a.valor - b.valor)
                .map((f) => (
                  <li key={f.id} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{f.nombre}</span>
                      <span className="block text-sm text-muted-foreground">
                        Debían quedar {numero.format(Number(f.stock))} · hay {numero.format(f.contado!)} {f.unidad}
                      </span>
                    </span>
                    <Diferencia diferencia={f.diferencia!} valor={f.valor} />
                  </li>
                ))}
            </ul>
          )}
          <p className="mt-3 text-sm text-muted-foreground">
            Contaste {contados.length} de {productos.length}.
            {productos.length > contados.length && ` Los otros ${productos.length - contados.length} se dejan como están.`} Al entregar, el
            inventario queda igual a lo que contaste.
          </p>
        </section>

        <section className="rounded-2xl bg-card p-5 shadow-suave">
          <label htmlFor="nota" className="font-bold">
            Nota para el otro socio (opcional)
          </label>
          <Textarea
            id="nota"
            value={nota}
            maxLength={500}
            onChange={(e) => setNota(e.target.value)}
            placeholder="Ej.: se partieron 2 botellas el sábado; quedan $ 200.000 en la cajita."
            className="mt-2"
          />
        </section>

        <AvisoError mensaje={error} />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="lg" onClick={() => setPaso("contar")} disabled={entregando}>
            <ArrowLeft /> Volver a contar
          </Button>
          <Button size="lg" className="flex-1" onClick={entregar} disabled={entregando}>
            <ClipboardCheck /> {entregando ? "Entregando…" : "Entregar quincena"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="sticky top-0 z-10 -mx-4 space-y-2 bg-background/95 px-4 py-2 backdrop-blur md:mx-0 md:px-0">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar producto"
            className="h-12 pl-10 text-base"
            aria-label="Buscar producto"
          />
          {q && (
            <button type="button" onClick={() => setQ("")} className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground" aria-label="Borrar búsqueda">
              <X className="size-5" />
            </button>
          )}
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {(
            [
              ["todos", `Todos (${productos.length})`],
              ["sin-contar", `Sin contar (${productos.length - contados.length})`],
              ["diferencia", `No cuadran (${conDiferencia.length})`],
            ] as [Filtro, string][]
          ).map(([valor, texto]) => (
            <Pastilla key={valor} activa={filtro === valor} onClick={() => setFiltro(valor)}>
              {texto}
            </Pastilla>
          ))}
        </div>
        {categorias.length > 1 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            <Pastilla activa={!categoria} onClick={() => setCategoria(null)} suave>
              Todas
            </Pastilla>
            {categorias.map((c) => (
              <Pastilla key={c} activa={categoria === c} onClick={() => setCategoria(categoria === c ? null : c)} suave>
                {c}
              </Pastilla>
            ))}
          </div>
        )}
      </div>

      {productos.length === 0 ? (
        <p className="rounded-2xl bg-card p-6 text-center text-muted-foreground shadow-suave">
          No hay productos que lleven stock en este local. Igual puedes entregar la quincena con las cifras de ventas y gastos.
        </p>
      ) : visibles.length === 0 ? (
        <p className="rounded-2xl bg-card p-6 text-center text-muted-foreground shadow-suave">Nada por aquí con ese filtro.</p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-2xl bg-card shadow-suave">
          {visibles.map((f) => {
            const malo = invalidos.some((x) => x.id === f.id);
            return (
              <li key={f.id} className={cn("flex items-center gap-3 px-4 py-3", f.contado !== null && "bg-muted/40")}>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{f.nombre}</p>
                  <p className="text-sm text-muted-foreground">
                    Debe haber <span className="font-semibold text-foreground tabular-nums">{numero.format(Number(f.stock))}</span> {f.unidad}
                  </p>
                  {malo ? (
                    <p className="text-sm font-semibold text-destructive">{f.fraccionado ? "Revisa el número." : "Solo números enteros."}</p>
                  ) : (
                    f.diferencia !== null && <Diferencia diferencia={f.diferencia} valor={f.valor} pequena />
                  )}
                </div>
                <Input
                  inputMode="decimal"
                  value={conteo[f.id] ?? ""}
                  onChange={(e) => escribir(f.id, e.target.value)}
                  placeholder="—"
                  aria-label={`Cuántos hay de ${f.nombre}`}
                  className={cn("h-14 w-24 text-center text-xl font-bold tabular-nums", malo && "border-destructive")}
                />
              </li>
            );
          })}
        </ul>
      )}

      <div className="fixed inset-x-0 bottom-20 z-20 px-4 md:bottom-6 md:left-auto md:right-6 md:w-[28rem] lg:bottom-6">
        <Button
          size="lg"
          className="h-14 w-full text-base shadow-lg"
          disabled={invalidos.length > 0}
          onClick={() => {
            setPaso("revisar");
            window.scrollTo({ top: 0 });
          }}
        >
          Revisar y entregar · {contados.length} de {productos.length} contados <ArrowRight />
        </Button>
      </div>
    </div>
  );
}

function Pastilla({ activa, onClick, children, suave }: { activa: boolean; onClick: () => void; children: React.ReactNode; suave?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors",
        activa
          ? suave
            ? "border-primary bg-primary/10 text-primary"
            : "border-primary bg-primary text-primary-foreground"
          : "bg-card text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function Diferencia({ diferencia, valor, pequena }: { diferencia: number; valor: number; pequena?: boolean }) {
  if (diferencia === 0) {
    return <span className={cn("font-semibold text-emerald-700 dark:text-emerald-400", pequena ? "text-sm" : "")}>Cuadra</span>;
  }
  const falta = diferencia < 0;
  return (
    <span className={cn("shrink-0 text-right font-semibold tabular-nums", falta ? "text-destructive" : "text-amber-700 dark:text-amber-400", pequena && "block text-left text-sm")}>
      {falta ? "Faltan" : "Sobran"} {numero.format(Math.abs(diferencia))}
      {valor !== 0 &&
        (pequena ? (
          ` · ${formatearPesos(Math.abs(valor))}`
        ) : (
          <span className="block text-sm whitespace-nowrap">{formatearPesos(Math.abs(valor))}</span>
        ))}
    </span>
  );
}

/** Con href, el cuadro se toca para ver el detalle; abre en otra pestaña para no perder el conteo. */
function Cifra({ titulo, valor, detalle, rojo, href }: { titulo: string; valor: number; detalle?: string; rojo?: boolean; href?: string }) {
  const contenido = (
    <>
      <p className="text-sm text-muted-foreground">{titulo}</p>
      <p className={cn("text-lg font-extrabold tabular-nums", rojo && "text-destructive")}>{formatearPesos(valor)}</p>
      {detalle && <p className="text-xs text-muted-foreground">{detalle}</p>}
      {href && <p className="mt-1 text-xs font-semibold text-primary">Ver detalle ›</p>}
    </>
  );
  if (!href) return <div className="rounded-xl bg-muted/60 p-3">{contenido}</div>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      className="block rounded-xl bg-muted/60 p-3 transition-colors hover:bg-muted hover:ring-2 hover:ring-primary/40"
    >
      {contenido}
    </a>
  );
}
