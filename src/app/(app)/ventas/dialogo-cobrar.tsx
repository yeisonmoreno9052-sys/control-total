"use client";

import { useEffect, useRef, useState } from "react";
import {
  BadgeCheck,
  Banknote,
  Check,
  CheckCircle2,
  CloudOff,
  CreditCard,
  HandCoins,
  Landmark,
  MessageCircle,
  Printer,
  Shuffle,
  UserRound,
} from "lucide-react";
import { AvisoError } from "@/components/layout/campo";
import { conLimite, esErrorDeRed, useConexion } from "@/components/sin-conexion/conexion";
import { Button } from "@/components/ui/button";
import { Dialogo, Tecla } from "@/components/ui/dialogo";
import { Input } from "@/components/ui/input";
import { CampoPesos } from "@/components/ventas/campo-pesos";
import { TecladoNumerico, useTecladoActivo } from "@/components/ventas/teclado-numerico";
import type { ClienteVista } from "@/lib/datos/clientes";
import { formatearPesos } from "@/lib/formato";
import { Decimal } from "@/lib/inventario/cantidades";
import { unidadesDe } from "@/lib/inventario/presentaciones";
import { descontarStock, siguienteProvisional, type VentaPendiente } from "@/lib/sin-conexion/almacen";
import { htmlRecibo, imprimirHtml } from "@/lib/sin-conexion/recibo";
import { formatearConsecutivo } from "@/lib/ventas/recibo";
import { calcularPago, calcularPagoConPropina, ErrorTotales, type Descuento, type FormaPago } from "@/lib/ventas/totales";
import { cn } from "@/lib/utils";
import { cobrar, enlaceReciboWhatsApp, saldoClienteCaja } from "./acciones";
import { precioLinea, totalesDe, type Linea } from "./caja";

type Vendida =
  | { local: false; id: string; consecutivo: number; total: number; cambio: number | null }
  | { local: true; venta: VentaPendiente };

export function DialogoCobrar(props: {
  abierto: boolean;
  negocioId: string;
  lineas: Linea[];
  descuentoGeneral: Descuento | null;
  cliente: ClienteVista | null;
  total: number;
  /** El negocio deja fiar: aparece la opción "Fiado". */
  permiteCredito?: boolean;
  /** Datáfono y Sistecrédito, si el negocio los usa. */
  mediosExtra?: MediosExtra;
  /** Arranca con "Fiado" elegido (al volver de escoger el cliente). */
  formaInicial?: FormaPago["forma"];
  /** Pedido del catálogo que se cobra con esta venta. */
  pedidoId?: string | null;
  /** Restaurantes: cuenta de la mesa que se cobra y propina sugerida (%). */
  cuentaMesaId?: string | null;
  propinaPorcentaje?: number;
  /** Anticipo de la reserva de la mesa (ya pagado por transferencia). */
  anticipo?: number;
  /** Abre la ventana para escoger o crear el cliente al que se le fía. */
  onElegirCliente?: () => void;
  /** Texto del botón final ("Nueva venta" o, al cobrar desde la mesa, "Volver a las mesas"). */
  textoNueva?: string;
  onVendida: () => void;
  onPreciosCambiaron: () => void;
  onCerrar: () => void;
}) {
  const [vendida, setVendida] = useState<Vendida | null>(null);
  // Con teclado en pantalla, la ventana se ensancha: el teclado va al lado y "Confirmar" queda a la vista.
  const conTeclado = useTecladoActivo() && !vendida;
  const cerrar = () => {
    setVendida(null);
    props.onCerrar();
  };
  return (
    <Dialogo
      abierto={props.abierto}
      onCerrar={cerrar}
      titulo={vendida ? undefined : "Cobrar"}
      className={conTeclado ? "md:max-w-3xl" : undefined}
    >
      {vendida ? (
        <VentaLista vendida={vendida} onNueva={cerrar} textoNueva={props.textoNueva} />
      ) : (
        <FormularioPago
          {...props}
          onVendida={(v) => {
            setVendida(v);
            props.onVendida();
          }}
        />
      )}
    </Dialogo>
  );
}

export type MediosExtra = {
  tarjeta: boolean;
  sistecredito: boolean;
  addi?: boolean;
  /** Cuentas del negocio ("Bancolombia 009001020"): al cobrar con transferencia se toca a cuál llegó. */
  cuentas?: string[];
};

const FORMAS = [
  { forma: "efectivo", nombre: "Efectivo", icono: Banknote },
  { forma: "transferencia", nombre: "Transferencia", icono: Landmark },
  { forma: "tarjeta", nombre: "Datáfono", icono: CreditCard },
  { forma: "sistecredito", nombre: "Sistecrédito", icono: BadgeCheck },
  { forma: "addi", nombre: "Addi", icono: BadgeCheck },
  { forma: "mixto", nombre: "Mixto", icono: Shuffle },
  { forma: "credito", nombre: "Fiado", icono: HandCoins },
] as const;

/** Lo pagan otros (el banco o Sistecrédito): no entra a la caja y no hay vueltas. */
const esDeTercero = (f: FormaPago["forma"]) => f === "tarjeta" || f === "sistecredito" || f === "addi";

/** Billetes con los que probablemente paga el cliente: los 3 valores redondos más cercanos por encima. */
function sugerencias(total: number) {
  const valores = new Set<number>();
  for (const billete of [2000, 5000, 10000, 20000, 50000, 100000]) {
    const v = Math.ceil(total / billete) * billete;
    if (v > total) valores.add(v);
  }
  return [...valores].sort((a, b) => a - b).slice(0, 3);
}

function FormularioPago({
  negocioId,
  lineas,
  descuentoGeneral,
  cliente,
  total,
  permiteCredito = false,
  mediosExtra,
  formaInicial,
  pedidoId,
  cuentaMesaId = null,
  propinaPorcentaje = 0,
  anticipo = 0,
  onElegirCliente,
  onVendida,
  onPreciosCambiaron,
}: {
  negocioId: string;
  lineas: Linea[];
  descuentoGeneral: Descuento | null;
  cliente: ClienteVista | null;
  total: number;
  permiteCredito?: boolean;
  mediosExtra?: MediosExtra;
  formaInicial?: FormaPago["forma"];
  pedidoId?: string | null;
  cuentaMesaId?: string | null;
  propinaPorcentaje?: number;
  anticipo?: number;
  onElegirCliente?: () => void;
  onVendida: (v: Vendida) => void;
  onPreciosCambiaron: () => void;
}) {
  // Con anticipo de reserva, el pago arranca con esa parte como transferencia (ya la pagaron).
  const conAnticipo = cuentaMesaId && anticipo > 0 ? anticipo : 0;
  const [forma, setForma] = useState<FormaPago["forma"]>(
    conAnticipo ? (conAnticipo >= total ? "transferencia" : "mixto") : permiteCredito ? (formaInicial ?? "efectivo") : "efectivo",
  );
  const conTeclado = useTecladoActivo();
  const [recibido, setRecibido] = useState<number | null>(null);
  const [transferencia, setTransferencia] = useState<number | null>(conAnticipo && conAnticipo < total ? conAnticipo : null);
  const [referencia, setReferencia] = useState("");
  const cuentas = mediosExtra?.cuentas ?? [];
  // Con una sola cuenta ya queda escogida; con varias, la cajera toca a cuál llegó.
  const [cuentaElegida, setCuentaElegida] = useState<string | null>(null);
  const cuenta = cuentas.length === 1 ? cuentas[0] : cuentaElegida && cuentas.includes(cuentaElegida) ? cuentaElegida : null;
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { enLinea, usuario, marcarSinConexion, guardarVentaLocal } = useConexion();
  // Sin internet no se fía: no se puede revisar ni guardar la deuda del cliente.
  // Datáfono y Sistecrédito solo con internet: la venta sin internet guarda efectivo o transferencia.
  const formas = FORMAS.filter((f) => {
    if (f.forma === "credito") return permiteCredito && enLinea;
    if (f.forma === "tarjeta") return !!mediosExtra?.tarjeta && enLinea;
    if (f.forma === "sistecredito") return !!mediosExtra?.sistecredito && enLinea;
    if (f.forma === "addi") return !!mediosExtra?.addi && enLinea;
    return true;
  });
  const fiado = forma === "credito";
  // Propina voluntaria (restaurantes): se pregunta al cliente; arranca apagada.
  const sugerida = Math.round((total * propinaPorcentaje) / 100 / 100) * 100;
  const [propinaValor, setPropinaValor] = useState<number | null>(null);
  const propina = cuentaMesaId && !fiado ? (propinaValor ?? 0) : 0;
  const aPagar = total + propina;
  const [partes, setPartes] = useState(1);
  const [debeAntes, setDebeAntes] = useState<{ clienteId: string; debe: number } | null>(null);
  useEffect(() => {
    if (!fiado || !cliente) return;
    let vigente = true;
    saldoClienteCaja(cliente.id).then(
      (debe) => vigente && setDebeAntes({ clienteId: cliente.id, debe }),
      () => undefined,
    );
    return () => {
      vigente = false;
    };
  }, [fiado, cliente]);
  const debe = cliente && debeAntes?.clienteId === cliente.id ? debeAntes.debe : null;

  // Código único de esta venta: si se reintenta (o se guarda sin internet después de un
  // corte a mitad del cobro), el servidor la reconoce y no la registra dos veces.
  // Cambia solo si cambia el carrito.
  const firma = JSON.stringify([
    lineas.map((l) => [l.producto.id, l.presentacion?.id, l.cantidad, l.descuento]),
    descuentoGeneral,
    cliente?.id,
    total,
    propina,
  ]);
  const codigo = useRef<{ firma: string; idLocal: string } | null>(null);
  const idLocalActual = () => {
    if (codigo.current?.firma !== firma) codigo.current = { firma, idLocal: crypto.randomUUID() };
    return codigo.current.idLocal;
  };

  // Sin escribir nada en "paga con", se entiende que paga exacto: así una venta común es Enter y listo.
  const pago: FormaPago =
    forma === "efectivo"
      ? { forma, recibido: recibido ?? aPagar }
      : forma === "transferencia"
        ? { forma, referencia, cuenta }
        : forma === "tarjeta" || forma === "sistecredito" || forma === "addi"
          ? { forma, referencia }
          : forma === "credito"
            ? { forma }
            : { forma, transferencia: transferencia ?? 0, recibido: recibido ?? aPagar - (transferencia ?? 0), referencia, cuenta };

  let calculado: ReturnType<typeof calcularPago> | null = null;
  let problema: string | null = null;
  try {
    calculado = calcularPagoConPropina(total, propina, pago);
  } catch (e) {
    if (!(e instanceof ErrorTotales)) throw e;
    problema = e.message;
  }
  if (fiado && !cliente) problema = "Para fiar, elige a quién le fías.";

  async function confirmar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando) return;
    if (fiado && !cliente) return onElegirCliente?.();
    if (problema) return setError(problema);
    setEnviando(true);
    setError(null);
    const idLocal = idLocalActual();
    if (!enLinea) {
      if (pedidoId || cuentaMesaId) {
        setEnviando(false);
        return setError(
          cuentaMesaId
            ? "Sin internet no se puede cobrar la mesa. Quítala de la mesa (la X de arriba) para cobrar como venta normal, o espera el internet."
            : "Sin internet no se puede cobrar un pedido del catálogo. Espera a que vuelva el internet.",
        );
      }
      if (fiado || esDeTercero(forma)) {
        setEnviando(false);
        return setError(`Sin internet no se puede ${fiado ? "fiar" : "cobrar así"}. Cobra en efectivo o transferencia.`);
      }
      await guardarSinInternet(idLocal);
      setEnviando(false);
      return;
    }
    try {
      // Si el servidor no responde, la venta se guarda en el computador con el mismo código
      // (idLocal): si alcanzó a llegar, al subirla no se repite.
      const r = await conLimite(cobrar({
        idLocal,
        negocioId,
        lineas: lineas.map((l) => ({
          productoId: l.producto.id,
          presentacionId: l.presentacion?.id ?? null,
          cantidad: l.cantidad,
          descuento: l.descuento,
          ...(l.producto.varios ? { descripcion: l.producto.varios.descripcion, precio: l.producto.precioVenta } : {}),
        })),
        descuentoGeneral,
        clienteId: cliente?.id ?? null,
        totalEsperado: total,
        pedidoId: pedidoId ?? null,
        cuentaMesaId,
        propina: propina || null,
        pago,
      }), 20_000);
      if (r.ok) {
        onVendida({ local: false, id: r.id, consecutivo: r.consecutivo, total: r.total, cambio: r.cambio });
        return;
      }
      setError(r.error);
      if (r.error.startsWith("Los precios cambiaron")) onPreciosCambiaron();
    } catch (e) {
      if (esErrorDeRed(e)) {
        marcarSinConexion();
        if (cuentaMesaId) setError("Se fue el internet. Espera a que vuelva para cobrar la mesa.");
        else if (fiado || esDeTercero(forma)) {
          setError(`Se fue el internet. Sin internet no se puede ${fiado ? "fiar" : "cobrar así"}: cobra en efectivo o transferencia.`);
        }
        else await guardarSinInternet(idLocal);
      } else {
        setError("No pudimos registrar la venta. Intenta de nuevo.");
      }
    } finally {
      setEnviando(false);
    }
  }

  /** Guarda la venta en este computador; se sube sola cuando vuelva el internet. */
  async function guardarSinInternet(idLocal: string) {
    const t = totalesDe(lineas, descuentoGeneral);
    if (!t || typeof t === "string" || !calculado) return setError(typeof t === "string" ? t : problema);
    try {
      const venta: VentaPendiente = {
        negocioId,
        idLocal,
        numeroProvisional: await siguienteProvisional(negocioId),
        creadaEn: new Date().toISOString(),
        vendedorId: usuario.id,
        lineas: lineas.map((l) => ({
          productoId: l.producto.id,
          presentacion: l.presentacion
            ? { id: l.presentacion.id, nombre: l.presentacion.nombre, cantidad: l.presentacion.cantidad }
            : null,
          cantidad: l.cantidad,
          precioUnitario: precioLinea(l),
          porcentajeIva: l.producto.porcentajeIva,
          descuento: l.descuento,
          descripcion: l.producto.varios?.descripcion ?? null,
        })),
        descuentoGeneral,
        clienteId: cliente?.id ?? null,
        total,
        pago,
        recibo: {
          vendedor: usuario.nombre,
          cliente: cliente?.nombre ?? null,
          lineas: lineas.map((l, i) => ({
            nombre: l.producto.nombre,
            unidad: l.producto.unidad,
            cantidad: l.cantidad,
            presentacion: l.presentacion
              ? { nombre: l.presentacion.nombre, cantidad: l.presentacion.cantidad }
              : null,
            precioUnitario: precioLinea(l),
            porcentajeIva: l.producto.porcentajeIva,
            subtotal: t.lineas[i].subtotal,
            descuento: t.lineas[i].descuento,
            base: t.lineas[i].base,
            iva: t.lineas[i].iva,
          })),
          subtotal: t.subtotal,
          descuento: t.descuento,
          total: t.total,
          pagos: calculado.pagos.filter((p): p is typeof p & { medio: "EFECTIVO" | "TRANSFERENCIA" } => p.medio !== "CREDITO"),
          recibido: calculado.recibido,
          cambio: calculado.cambio,
        },
        error: null,
        reintentar: true,
      };
      const cantidades = new Map<string, string>();
      for (const l of lineas)
        cantidades.set(
          l.producto.id,
          new Decimal(cantidades.get(l.producto.id) ?? 0).plus(unidadesDe(l.cantidad, l.presentacion)).toString(),
        );
      await descontarStock(negocioId, cantidades, (stock, cantidad) => new Decimal(stock).minus(cantidad).toString());
      await guardarVentaLocal(venta);
      onVendida({ local: true, venta });
    } catch {
      setError("No se pudo guardar la venta en este computador. Revisa que el navegador no esté en modo privado.");
    }
  }

  const efectivoAPagar = forma === "mixto" ? Math.max(0, aPagar - (transferencia ?? 0)) : aPagar;

  return (
    <form
      onSubmit={confirmar}
      className={cn(conTeclado ? "gap-6 md:grid md:grid-cols-[1fr_17rem] md:items-start" : undefined)}
      noValidate
    >
      <div className="space-y-4">
        <div>
          <p className="text-sm text-muted-foreground">Total</p>
          <p className="text-4xl font-bold tracking-tight tabular-nums">{formatearPesos(aPagar)}</p>
          {propina > 0 && (
            <p className="text-sm text-muted-foreground">
              Cuenta {formatearPesos(total)} + propina {formatearPesos(propina)}
            </p>
          )}
        </div>

        {conAnticipo > 0 && (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm" data-testid="anticipo-reserva">
            <p className="font-semibold">Anticipo de la reserva: {formatearPesos(conAnticipo)}</p>
            <p className="text-muted-foreground">
              {conAnticipo >= aPagar
                ? conAnticipo > aPagar
                  ? `Ya lo pagaron por transferencia y alcanza para toda la cuenta. Hay que devolverle ${formatearPesos(conAnticipo - aPagar).replace(" ", "\u00a0")} al cliente.`
                  : "Ya lo pagaron por transferencia y alcanza para toda la cuenta."
                : `Ya lo pagaron por transferencia: va en el pago como transferencia. Falta cobrar ${formatearPesos(aPagar - conAnticipo).replace(" ", "\u00a0")}.`}
            </p>
          </div>
        )}

        {cuentaMesaId && !fiado && (
          <div className="space-y-3 rounded-xl border bg-muted/40 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex-1 text-sm font-semibold">Propina voluntaria</span>
              <Button
                type="button"
                variant={propina === 0 ? "default" : "outline"}
                size="sm"
                className="h-9"
                onClick={() => setPropinaValor(null)}
              >
                Sin propina
              </Button>
              {sugerida > 0 && (
                <Button
                  type="button"
                  variant={propinaValor === sugerida ? "default" : "outline"}
                  size="sm"
                  className="h-9"
                  onClick={() => setPropinaValor(sugerida)}
                >
                  {propinaPorcentaje} %: {formatearPesos(sugerida)}
                </Button>
              )}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">Otro valor</span>
              <CampoPesos
                valor={propinaValor && propinaValor !== sugerida ? propinaValor : null}
                onValor={(v) => setPropinaValor(v || null)}
                className="h-10 flex-1"
              />
            </label>
            <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-sm">
              <span className="font-semibold">Dividir en partes iguales</span>
              <Button type="button" variant="outline" size="icon" className="size-9" onClick={() => setPartes((n) => Math.max(1, n - 1))} aria-label="Menos personas">
                −
              </Button>
              <span className="w-6 text-center text-base font-bold">{partes}</span>
              <Button type="button" variant="outline" size="icon" className="size-9" onClick={() => setPartes((n) => Math.min(30, n + 1))} aria-label="Más personas">
                +
              </Button>
              {partes > 1 && (
                <span className="font-semibold text-primary" data-testid="cada-uno">
                  Cada uno: {formatearPesos(Math.ceil(aPagar / partes / 50) * 50)}
                </span>
              )}
            </div>
            {partes > 1 && (
              <p className="text-xs text-muted-foreground">
                Si unos pagan en efectivo y otros por transferencia, usa Mixto. Si cada uno paga lo suyo, cierra esta ventana y quita de
                la caja lo que no se cobra ahora: queda en la mesa.
              </p>
            )}
          </div>
        )}

        <div
          className={cn("grid gap-2", formas.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3")}
          role="radiogroup"
          aria-label="Medio de pago"
        >
          {formas.map(({ forma: f, nombre, icono: Icono }) => (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={forma === f}
              onClick={() => {
                setForma(f);
                setError(null);
              }}
              className={cn(
                "flex h-16 flex-col items-center justify-center gap-1 rounded-xl border text-sm font-medium",
                forma === f ? "border-primary bg-accent text-accent-foreground ring-1 ring-primary" : "hover:bg-muted",
              )}
            >
              <Icono className="size-5" />
              {nombre}
            </button>
          ))}
        </div>

        {forma === "mixto" && (
          <label className="block space-y-1.5">
            <span className="text-sm text-muted-foreground">Parte por transferencia</span>
            <CampoPesos
              autoFocus
              valor={transferencia}
              onValor={(v) => {
                setTransferencia(v);
                setError(null);
              }}
              className="h-12 text-xl"
            />
          </label>
        )}

        {fiado && (
          <div className="space-y-3 rounded-xl border-2 border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
            {cliente ? (
              <>
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm text-muted-foreground">Le fías a</p>
                    <p className="truncate text-xl font-semibold">{cliente.nombre}</p>
                  </div>
                  <Button type="button" variant="outline" onClick={onElegirCliente}>
                    Cambiar
                  </Button>
                </div>
                <div className="space-y-1 text-base tabular-nums">
                  <div className="flex justify-between">
                    <span>Ya debía</span>
                    <span>{debe === null ? "…" : formatearPesos(Math.max(debe, 0))}</span>
                  </div>
                  <div className="flex justify-between text-lg font-bold">
                    <span>Va a quedar debiendo</span>
                    <span data-testid="queda-debiendo">{debe === null ? "…" : formatearPesos(Math.max(debe, 0) + total)}</span>
                  </div>
                </div>
              </>
            ) : (
              <>
                <p className="text-base">Para fiar hay que anotar a quién. Búscalo o créalo con su nombre y celular.</p>
                <Button type="button" size="lg" className="h-14 w-full text-lg" onClick={onElegirCliente}>
                  <UserRound /> ¿A quién le fías?
                </Button>
              </>
            )}
          </div>
        )}

        {(forma === "efectivo" || forma === "mixto") && (
          <>
            <label className="block space-y-1.5">
              <span className="text-sm text-muted-foreground">
                El cliente paga con{forma === "mixto" && ` (efectivo a pagar: ${formatearPesos(efectivoAPagar)})`}
              </span>
              <CampoPesos
                autoFocus={forma === "efectivo"}
                valor={recibido}
                onValor={(v) => {
                  setRecibido(v);
                  setError(null);
                }}
                placeholder={new Intl.NumberFormat("es-CO").format(efectivoAPagar)}
                className="h-14 text-2xl font-semibold"
              />
            </label>
            <div className="grid grid-cols-4 gap-2">
              <Button type="button" variant="outline" className="h-11" onClick={() => setRecibido(efectivoAPagar)}>
                Exacto
              </Button>
              {sugerencias(efectivoAPagar).map((v) => (
                <Button key={v} type="button" variant="outline" className="h-11 px-1 tabular-nums" onClick={() => setRecibido(v)}>
                  {formatearPesos(v)}
                </Button>
              ))}
            </div>
          </>
        )}

        {(forma === "transferencia" || forma === "mixto") && cuentas.length > 1 && (
          <div className="space-y-1.5">
            <span className="text-sm text-muted-foreground">¿A qué cuenta llegó?</span>
            <div className="grid grid-cols-2 gap-2">
              {cuentas.map((c) => (
                <Button
                  key={c}
                  type="button"
                  variant={cuenta === c ? "default" : "outline"}
                  aria-pressed={cuenta === c}
                  className="h-auto min-h-12 justify-start px-3 py-2 text-left whitespace-normal"
                  onClick={() => setCuentaElegida(cuenta === c ? null : c)}
                >
                  {cuenta === c && <Check className="size-4 shrink-0" />}
                  <span className="min-w-0 break-words">{c}</span>
                </Button>
              ))}
            </div>
          </div>
        )}

        {(forma === "transferencia" || forma === "mixto" || esDeTercero(forma)) && (
          <label className="block space-y-1.5">
            <span className="text-sm text-muted-foreground">
              {esDeTercero(forma) ? "Número de aprobación (opcional)" : "Referencia de la transferencia (opcional)"}
            </span>
            <Input
              key={forma}
              autoFocus={forma === "transferencia" || esDeTercero(forma)}
              value={referencia}
              onChange={(e) => setReferencia(e.target.value)}
              maxLength={100}
              placeholder={esDeTercero(forma) ? "Ej.: 004512" : "Ej.: Nequi 4521"}
            />
          </label>
        )}

        {(forma === "efectivo" || forma === "mixto") && (
          <div
            className={cn(
              "flex items-center justify-between rounded-xl px-4 py-3",
              problema ? "bg-muted" : "bg-emerald-50 dark:bg-emerald-950/50",
            )}
          >
            <span>Cambio</span>
            <span
              className={cn(
                "text-3xl font-bold tabular-nums",
                problema ? "text-muted-foreground" : "text-emerald-700 dark:text-emerald-400",
              )}
              data-testid="cambio"
            >
              {formatearPesos(calculado?.cambio ?? 0)}
            </span>
          </div>
        )}

        <AvisoError mensaje={error ?? (recibido !== null || transferencia !== null ? (problema ?? undefined) : undefined)} />

        <Button type="submit" size="lg" className="h-16 w-full rounded-xl text-xl font-semibold" disabled={enviando}>
          {enviando ? "Registrando…" : fiado ? (cliente ? "Confirmar fiado" : "Elegir a quién le fías") : "Confirmar venta"}{" "}
          <Tecla>Enter</Tecla>
        </Button>
      </div>
      {conTeclado && <TecladoNumerico className="mt-4 md:mt-0" />}
    </form>
  );
}

function VentaLista({ vendida, onNueva, textoNueva }: { vendida: Vendida; onNueva: () => void; textoNueva?: string }) {
  if (vendida.local) return <VentaGuardadaLocal venta={vendida.venta} onNueva={onNueva} textoNueva={textoNueva} />;
  return <VentaRegistrada vendida={vendida} onNueva={onNueva} textoNueva={textoNueva} />;
}

function VentaGuardadaLocal({ venta, onNueva, textoNueva = "Nueva venta" }: { venta: VentaPendiente; onNueva: () => void; textoNueva?: string }) {
  const { datosRecibo } = useConexion();
  return (
    <div className="space-y-5 text-center">
      <CloudOff className="mx-auto size-14 text-amber-600" />
      <div>
        <p className="text-lg font-semibold">Venta guardada sin internet</p>
        <p className="text-muted-foreground">
          Nº provisional {venta.numeroProvisional} · Total {formatearPesos(venta.total)}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">Se sube sola cuando vuelva la conexión.</p>
      </div>
      {venta.recibo.cambio !== null && (
        <div className="rounded-xl bg-emerald-50 px-4 py-4 dark:bg-emerald-950/50">
          <p className="text-sm">Cambio</p>
          <p className="text-5xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400" data-testid="cambio-final">
            {formatearPesos(venta.recibo.cambio)}
          </p>
        </div>
      )}
      <Button
        variant="outline"
        size="lg"
        className="w-full"
        onClick={async () => imprimirHtml(htmlRecibo(venta.numeroProvisional, venta.creadaEn, venta.recibo, await datosRecibo()))}
      >
        <Printer /> Imprimir recibo
      </Button>
      <Button size="lg" className="h-14 w-full text-lg" onClick={onNueva} autoFocus>
        {textoNueva} <Tecla>Enter</Tecla>
      </Button>
    </div>
  );
}

function VentaRegistrada({
  vendida,
  onNueva,
  textoNueva = "Nueva venta",
}: {
  vendida: Extract<Vendida, { local: false }>;
  onNueva: () => void;
  textoNueva?: string;
}) {
  const [whatsapp, setWhatsapp] = useState<string | null>(null);

  useEffect(() => {
    enlaceReciboWhatsApp(vendida.id).then(setWhatsapp, () => setWhatsapp(null));
  }, [vendida.id]);

  return (
    <div className="space-y-5 text-center">
      <CheckCircle2 className="mx-auto size-14 text-emerald-600" />
      <div>
        <p className="text-lg font-semibold">Venta Nº {formatearConsecutivo(vendida.consecutivo)} registrada</p>
        <p className="text-muted-foreground">Total {formatearPesos(vendida.total)}</p>
      </div>
      {vendida.cambio !== null && (
        <div className="rounded-xl bg-emerald-50 px-4 py-4 dark:bg-emerald-950/50">
          <p className="text-sm">Cambio</p>
          <p className="text-5xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400" data-testid="cambio-final">
            {formatearPesos(vendida.cambio)}
          </p>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" size="lg" onClick={() => window.open(`/recibo/${vendida.id}?imprimir=1`, "_blank", "noopener")}>
          <Printer /> Imprimir
        </Button>
        <Button variant="outline" size="lg" asChild disabled={!whatsapp}>
          <a href={whatsapp ?? undefined} target="_blank" rel="noopener noreferrer" aria-disabled={!whatsapp}>
            <MessageCircle /> WhatsApp
          </a>
        </Button>
      </div>
      <Button size="lg" className="h-14 w-full text-lg" onClick={onNueva} autoFocus>
        {textoNueva} <Tecla>Enter</Tecla>
      </Button>
    </div>
  );
}
