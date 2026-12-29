"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRightLeft, BellRing, Check, ChefHat, MessageSquarePlus, Minus, Plus, Search, Send, Trash2, Users, Wallet, Wine, X } from "lucide-react";
import { AvisoError } from "@/components/layout/campo";
import { Button } from "@/components/ui/button";
import { Dialogo } from "@/components/ui/dialogo";
import { Input } from "@/components/ui/input";
import type { CuentaVista, LineaVista, PlatoCarta } from "@/lib/datos/mesas";
import { formatearPesos } from "@/lib/formato";
import { Decimal, formatearCantidad } from "@/lib/inventario/cantidades";
import { cn } from "@/lib/utils";
import { pasarAMesa, pedirLaCuenta, enviarAMesa, quitarDeMesa, verCuenta } from "../acciones";
import { tiempoDesde } from "../tablero";

type Nueva = { clave: string; productoId: string; nombre: string; precio: number; cantidad: string; nota: string; destino: PlatoCarta["destino"] };

const COLORES = 8;

export function CuentaMesa({
  inicial,
  carta,
  libres,
  puedeCobrar,
  aviso: avisoReserva = null,
}: {
  inicial: CuentaVista;
  carta: PlatoCarta[];
  libres: { id: string; numero: number; zona: string }[];
  puedeCobrar: boolean;
  /** Reserva de hoy en esta mesa (con el botón "Llegó"). */
  aviso?: React.ReactNode;
}) {
  const router = useRouter();
  const { mesa } = inicial;
  const [cuenta, setCuenta] = useState(inicial.cuenta);
  // Next deja viva esta pantalla al ir a otra y volver: si llegan datos nuevos del servidor, se usan.
  const [deServidor, setDeServidor] = useState(inicial.cuenta);
  if (deServidor !== inicial.cuenta) {
    setDeServidor(inicial.cuenta);
    setCuenta(inicial.cuenta);
  }
  const clave = `mesa:${mesa.id}`;
  // Lo que la mesera va armando se guarda en el celular: si se recarga la página no se pierde.
  const [nuevas, setNuevas] = useState<Nueva[]>(() => {
    try {
      const t = localStorage.getItem(clave);
      return t ? (JSON.parse(t) as Nueva[]) : [];
    } catch {
      return []; // Sin almacenamiento: se arma solo en pantalla.
    }
  });
  const [categoria, setCategoria] = useState<string | null>(null);
  const [buscar, setBuscar] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();
  const [quitando, setQuitando] = useState<LineaVista | null>(null);
  const [notaDe, setNotaDe] = useState<string | null>(null);
  const [mover, setMover] = useState(false);
  const [ahora, setAhora] = useState(() => Date.now());

  useEffect(() => {
    try {
      if (nuevas.length) localStorage.setItem(clave, JSON.stringify(nuevas));
      else localStorage.removeItem(clave);
    } catch {
      // Igual que arriba.
    }
  }, [clave, nuevas]);

  // La cocina despacha, otra mesera agrega o la caja cobra: la cuenta se refresca sola.
  useEffect(() => {
    const t = setInterval(() => {
      if (document.hidden) return;
      setAhora(Date.now());
      verCuenta(mesa.id).then((v) => v && setCuenta(v.cuenta), () => {});
    }, 8_000);
    return () => clearInterval(t);
  }, [mesa.id]);

  const categorias = useMemo(() => [...new Set(carta.map((p) => p.categoria ?? "Otros"))], [carta]);
  const colorDe = (c: string | null) => `var(--categoria-${(categorias.indexOf(c ?? "Otros") % COLORES) + 1})`;
  const activa = categoria && categorias.includes(categoria) ? categoria : categorias[0];
  const texto = buscar.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const visibles = texto
    ? carta.filter((p) => p.nombre.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").includes(texto))
    : carta.filter((p) => (p.categoria ?? "Otros") === activa);

  const agregar = (p: PlatoCarta) => {
    setAviso(null);
    setNuevas((ls) => {
      const i = ls.findIndex((l) => l.productoId === p.id && !l.nota);
      if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, cantidad: new Decimal(l.cantidad).plus(1).toString() } : l));
      return [...ls, { clave: crypto.randomUUID(), productoId: p.id, nombre: p.nombre, precio: p.precio, cantidad: "1", nota: "", destino: p.destino }];
    });
  };
  const cambiar = (k: string, paso: 1 | -1) =>
    setNuevas((ls) =>
      ls.flatMap((l) => {
        if (l.clave !== k) return [l];
        const n = new Decimal(l.cantidad).plus(paso);
        return n.lte(0) ? [] : [{ ...l, cantidad: n.toString() }];
      }),
    );
  const totalNuevas = nuevas.reduce((s, l) => s + Math.round(new Decimal(l.cantidad).times(l.precio).toNumber()), 0);

  const enviar = () =>
    iniciar(async () => {
      setError(null);
      const r = await enviarAMesa(
        mesa.id,
        nuevas.map((l) => ({ productoId: l.productoId, cantidad: l.cantidad, nota: l.nota || null })),
      ).catch(() => ({ ok: false as const, error: "No hay conexión. Revisa el internet y vuelve a enviar." }));
      if (!r.ok) {
        setError(r.error);
        return;
      }
      const vaCocina = nuevas.some((l) => l.destino === "COCINA");
      const vaBarra = nuevas.some((l) => l.destino === "BARRA");
      setNuevas([]);
      setAviso(
        vaCocina && vaBarra ? "Enviado a la cocina y a la barra." : vaCocina ? "Enviado a la cocina." : vaBarra ? "Enviado a la barra." : "Agregado a la cuenta.",
      );
      const v = await verCuenta(mesa.id);
      if (v) setCuenta(v.cuenta);
    });

  const pidio = (valor: boolean) =>
    iniciar(async () => {
      if (!cuenta) return;
      const r = await pedirLaCuenta(cuenta.id, valor);
      if (!r.ok) setError(r.error);
      else setCuenta({ ...cuenta, pidioCuenta: valor });
    });

  return (
    <div className="space-y-4 pb-28">
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="icon" aria-label="Volver a las mesas">
          <Link href="/mesas">
            <ArrowLeft className="size-5" />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-extrabold">
            Mesa {mesa.numero}
            {mesa.zona && <span className="font-semibold text-muted-foreground"> · {mesa.zona}</span>}
          </h1>
          <p className="text-sm text-muted-foreground">
            {cuenta ? `Abierta hace ${tiempoDesde(cuenta.abiertaEn, ahora)} · ${cuenta.mesero}` : "Libre: lo que envíes abre la mesa."}
          </p>
        </div>
      </div>

      {avisoReserva}

      {cuenta && (
        <div className="flex flex-wrap gap-2">
          <Button
            variant={cuenta.pidioCuenta ? "default" : "outline"}
            className={cn("h-11", cuenta.pidioCuenta && "bg-amber-500 text-white hover:bg-amber-500/90")}
            onClick={() => pidio(!cuenta.pidioCuenta)}
            disabled={enviando}
          >
            <BellRing /> {cuenta.pidioCuenta ? "Pidió la cuenta" : "Pidieron la cuenta"}
          </Button>
          <Button variant="outline" className="h-11" onClick={() => setMover(true)} disabled={!libres.length}>
            <ArrowRightLeft /> Cambiar de mesa
          </Button>
          {puedeCobrar && cuenta.total > 0 && (
            <Button asChild variant="outline" className="ml-auto h-12">
              <Link href={`/ventas?mesa=${cuenta.id}`}>
                <Users className="size-5" /> Pagan por separado
              </Link>
            </Button>
          )}
          {puedeCobrar && cuenta.total > 0 && (
            <Button asChild className=" h-12 px-6 text-lg font-bold shadow-md">
              <Link href={`/ventas?mesa=${cuenta.id}&cobrar=1`}>
                <Wallet className="size-5" /> Cobrar {formatearPesos(cuenta.total)}
              </Link>
            </Button>
          )}
        </div>
      )}

      {aviso && (
        <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          <Check className="size-4" /> {aviso}
        </p>
      )}
      {error && <AvisoError mensaje={error} />}

      {/* La carta */}
      <section className="space-y-3 rounded-2xl border bg-card p-3 shadow-sm">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar en la carta" className="h-11 pl-10 text-base" />
        </div>
        {!texto && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {categorias.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategoria(c)}
                className={cn(
                  "h-10 shrink-0 rounded-full px-4 text-sm font-bold whitespace-nowrap text-white transition-opacity",
                  c !== activa && "opacity-45",
                )}
                style={{ backgroundColor: colorDe(c) }}
              >
                {c}
              </button>
            ))}
          </div>
        )}
        {carta.length ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {visibles.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={p.agotado}
                onClick={() => agregar(p)}
                className="relative flex min-h-20 flex-col justify-between overflow-hidden rounded-xl p-2 text-left text-white transition-transform active:scale-95 disabled:opacity-40"
                style={{ backgroundColor: colorDe(p.categoria) }}
              >
                {p.fotoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.fotoUrl} alt="" className="absolute inset-0 size-full object-cover opacity-35" loading="lazy" />
                )}
                <span className="relative text-sm leading-tight font-bold">{p.nombre}</span>
                <span className="relative text-xs font-semibold opacity-90">{p.agotado ? "Agotado" : formatearPesos(p.precio)}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-muted-foreground">La carta está vacía. Los productos se crean en Inventario.</p>
        )}
      </section>

      {/* Lo nuevo, todavía sin enviar */}
      {nuevas.length > 0 && (
        <section className="space-y-2">
          <h2 className="px-1 text-xs font-extrabold tracking-wide text-muted-foreground">NUEVO · TODAVÍA NO SE HA ENVIADO</h2>
          {nuevas.map((l) => (
            <div key={l.clave} className="rounded-xl border border-primary/40 bg-accent p-3">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{l.nombre}</p>
                  {l.nota && <p className="text-sm font-medium text-pink-700 dark:text-pink-300">{l.nota}</p>}
                </div>
                <Button size="icon" variant="outline" className="size-10" onClick={() => cambiar(l.clave, -1)} aria-label="Uno menos">
                  {l.cantidad === "1" ? <Trash2 /> : <Minus />}
                </Button>
                <span className="w-7 text-center text-lg font-bold">{formatearCantidad(new Decimal(l.cantidad))}</span>
                <Button size="icon" variant="outline" className="size-10" onClick={() => cambiar(l.clave, 1)} aria-label="Uno más">
                  <Plus />
                </Button>
              </div>
              <button type="button" onClick={() => setNotaDe(l.clave)} className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-primary">
                <MessageSquarePlus className="size-4" /> {l.nota ? "Cambiar nota" : "Agregar nota (sin cebolla, término medio…)"}
              </button>
            </div>
          ))}
        </section>
      )}

      {/* Lo que ya se envió */}
      {cuenta && cuenta.lineas.length > 0 && (
        <section className="space-y-2">
          <h2 className="px-1 text-xs font-extrabold tracking-wide text-muted-foreground">YA ENVIADO</h2>
          <div className="divide-y rounded-xl border bg-card">
            {cuenta.lineas.map((l) => (
              <div key={l.id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {formatearCantidad(new Decimal(l.cantidad))} {l.nombre}
                  </p>
                  {l.nota && <p className="text-sm text-pink-700 dark:text-pink-300">{l.nota}</p>}
                  <EstadoLinea linea={l} />
                </div>
                <span className="font-semibold whitespace-nowrap">{formatearPesos(new Decimal(l.cantidad).times(l.precio).toNumber())}</span>
                <Button size="icon" variant="ghost" className="size-9 text-muted-foreground" onClick={() => setQuitando(l)} aria-label={`Quitar ${l.nombre}`}>
                  <X />
                </Button>
              </div>
            ))}
            <div className="flex justify-between px-3 py-3 text-lg font-extrabold">
              <span>Total de la mesa</span>
              <span>{formatearPesos(cuenta.total)}</span>
            </div>
          </div>
        </section>
      )}

      {nuevas.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 p-3 backdrop-blur">
          <Button
            className="mx-auto flex h-14 w-full max-w-xl bg-gradient-to-r from-destacado-desde to-destacado-hasta text-base font-extrabold"
            onClick={enviar}
            disabled={enviando}
          >
            <Send className="size-5" />
            {enviando ? "Enviando…" : `Enviar · ${formatearPesos(totalNuevas)}`}
          </Button>
        </div>
      )}

      <DialogoNota
        key={notaDe ?? "cerrada"}
        abierto={!!notaDe}
        inicial={nuevas.find((l) => l.clave === notaDe)?.nota ?? ""}
        onCerrar={() => setNotaDe(null)}
        onGuardar={(nota) => {
          setNuevas((ls) => ls.map((l) => (l.clave === notaDe ? { ...l, nota } : l)));
          setNotaDe(null);
        }}
      />
      <DialogoQuitar
        key={quitando?.id ?? "cerrado"}
        linea={quitando}
        onCerrar={() => setQuitando(null)}
        onQuitado={async (cerrada) => {
          setQuitando(null);
          if (cerrada) {
            router.push("/mesas");
            return;
          }
          const v = await verCuenta(mesa.id);
          if (v) setCuenta(v.cuenta);
        }}
      />
      <Dialogo abierto={mover} onCerrar={() => setMover(false)} titulo="Pasar a otra mesa">
        <p className="mb-3 text-sm text-muted-foreground">Escoge la mesa libre a la que se pasaron.</p>
        <div className="grid max-h-80 grid-cols-4 gap-2 overflow-y-auto">
          {libres.map((m) => (
            <Button
              key={m.id}
              variant="outline"
              className="h-14 flex-col gap-0 text-lg font-bold"
              disabled={enviando}
              onClick={() =>
                iniciar(async () => {
                  if (!cuenta) return;
                  const r = await pasarAMesa(cuenta.id, m.id);
                  if (!r.ok) {
                    setError(r.error);
                    setMover(false);
                    return;
                  }
                  router.push(`/mesas/${m.id}`);
                })
              }
            >
              {m.numero}
              <span className="text-[10px] font-medium text-muted-foreground">{m.zona}</span>
            </Button>
          ))}
        </div>
      </Dialogo>
    </div>
  );
}

function EstadoLinea({ linea }: { linea: LineaVista }) {
  if (!linea.destino) return <p className="text-xs font-semibold text-muted-foreground">Sin preparar</p>;
  if (linea.estado === "DESPACHADA") {
    return (
      <p className="flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
        <Check className="size-3.5" /> Listo: {linea.destino === "COCINA" ? "la cocina lo despachó" : "la barra lo despachó"}
      </p>
    );
  }
  return (
    <p className="flex items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-300">
      {linea.destino === "COCINA" ? <ChefHat className="size-3.5" /> : <Wine className="size-3.5" />}
      {linea.destino === "COCINA" ? "En la cocina" : "En la barra"}
    </p>
  );
}

function DialogoNota({ abierto, inicial, onCerrar, onGuardar }: { abierto: boolean; inicial: string; onCerrar: () => void; onGuardar: (n: string) => void }) {
  const [nota, setNota] = useState(inicial);
  const rapidas = ["Sin cebolla", "Término medio", "Bien asado", "Sin hielo", "Para llevar"];
  return (
    <Dialogo abierto={abierto} onCerrar={onCerrar} titulo="Nota para la cocina">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onGuardar(nota.trim().slice(0, 120));
        }}
        className="space-y-3"
      >
        <Input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={120} placeholder="Ej.: sin cebolla" className="h-12 text-base" />
        <div className="flex flex-wrap gap-2">
          {rapidas.map((r) => (
            <Button key={r} type="button" variant="secondary" size="sm" onClick={() => setNota((n) => (n ? `${n}, ${r.toLowerCase()}` : r))}>
              {r}
            </Button>
          ))}
        </div>
        <Button type="submit" className="h-12 w-full text-base">
          Guardar nota
        </Button>
      </form>
    </Dialogo>
  );
}

function DialogoQuitar({ linea, onCerrar, onQuitado }: { linea: LineaVista | null; onCerrar: () => void; onQuitado: (cerrada: boolean) => void }) {
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [quitando, iniciar] = useTransition();
  return (
    <Dialogo abierto={!!linea} onCerrar={onCerrar} titulo={linea ? `Quitar ${linea.nombre}` : undefined}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!linea) return;
          iniciar(async () => {
            const r = await quitarDeMesa(linea.id, motivo);
            if (!r.ok) setError(r.error);
            else onQuitado(r.cuentaCerrada);
          });
        }}
        className="space-y-3"
      >
        <p className="text-sm text-muted-foreground">Queda anotado quién lo quitó y por qué.</p>
        <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} placeholder="¿Por qué se quita?" className="h-12 text-base" />
        <div className="flex flex-wrap gap-2">
          {["Se equivocaron al pedir", "El cliente se arrepintió", "Se acabó"].map((r) => (
            <Button key={r} type="button" variant="secondary" size="sm" onClick={() => setMotivo(r)}>
              {r}
            </Button>
          ))}
        </div>
        {error && <AvisoError mensaje={error} />}
        <Button type="submit" variant="destructive" className="h-12 w-full text-base" disabled={quitando}>
          <Trash2 /> Quitar de la cuenta
        </Button>
      </form>
    </Dialogo>
  );
}
