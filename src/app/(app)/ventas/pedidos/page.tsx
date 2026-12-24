import type { Metadata } from "next";
import Link from "next/link";
import { CreditCard, Gift, Lock, Printer, ShoppingBag, Store, TimerOff, Truck } from "lucide-react";
import { EncabezadoPagina } from "@/components/layout/encabezado-pagina";
import { EstadoVacio } from "@/components/layout/estado-vacio";
import { Button } from "@/components/ui/button";
import { obtenerPreferenciasVenta } from "@/lib/datos/negocios";
import { esPagoACuotas, PAGO_ADDI, PAGO_EN_TIENDA } from "@/lib/catalogo/pago";
import { listarPedidos, PESTANAS, type PedidoVista, type PestanaPedidos } from "@/lib/datos/pedidos";
import { formatearFecha, formatearHora, formatearPesos } from "@/lib/formato";
import { exigirModulo } from "@/lib/modulos";
import { obtenerContexto } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { BotonPedido } from "./botones";

export const metadata: Metadata = { title: "Pedidos · Control Total" };

const TITULO: Record<PestanaPedidos, string> = { nuevos: "Nuevos", pagados: "Pagados", entregados: "Entregados" };

const ETIQUETA: Record<PedidoVista["estado"], { texto: string; clase: string }> = {
  nuevo: { texto: "Nuevo", clase: "bg-amber-100 text-amber-900" },
  vencido: { texto: "Apartado vencido", clase: "bg-muted text-muted-foreground" },
  pagado: { texto: "Pagado · falta entregar", clase: "bg-emerald-100 text-emerald-900" },
  entregado: { texto: "Entregado", clase: "bg-muted text-muted-foreground" },
  cancelado: { texto: "Cancelado", clase: "bg-muted text-muted-foreground" },
};

/** "hace 7 min", "hace 2 h" o la fecha. */
function hace(fecha: Date) {
  const min = Math.round((Date.now() - fecha.getTime()) / 60_000);
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  if (min < 24 * 60) return `hace ${Math.round(min / 60)} h`;
  return formatearFecha(fecha);
}

/** "hoy 8:14 p. m.", "mañana 8:14 p. m." */
function cuando(fecha: Date) {
  const dia = (d: Date) => d.toLocaleDateString("es-CO", { timeZone: "America/Bogota" });
  const manana = new Date(Date.now() + 86_400_000);
  const prefijo = dia(fecha) === dia(new Date()) ? "hoy" : dia(fecha) === dia(manana) ? "mañana" : formatearFecha(fecha);
  return `${prefijo} ${formatearHora(fecha)}`;
}

export default async function Pedidos({ searchParams }: PageProps<"/ventas/pedidos">) {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "VENTAS");
  if (!ctx.negocioActivoId) {
    return <EstadoVacio icono={ShoppingBag} titulo="Sin negocio" descripcion="No tienes un negocio asignado." />;
  }
  const negocioId = ctx.negocioActivoId;
  const sp = await searchParams;
  const pestana = PESTANAS.includes(sp.ver as PestanaPedidos) ? (sp.ver as PestanaPedidos) : "nuevos";
  const [{ pedidos, cuenta }, preferencias] = await Promise.all([
    listarPedidos(ctx, negocioId, pestana),
    obtenerPreferenciasVenta(ctx, negocioId),
  ]);

  return (
    <div className="mx-auto max-w-3xl">
      <EncabezadoPagina
        titulo="Pedidos"
        volver={{ href: "/ventas", texto: "Volver a la caja" }}
        subtitulo="Lo que piden por WhatsApp desde el catálogo en línea. Lo pedido queda apartado 24 horas."
      />

      <nav className="mb-4 flex gap-2 overflow-x-auto" aria-label="Pedidos por estado">
        {PESTANAS.map((p) => {
          const n = p === "nuevos" ? cuenta.nuevos : p === "pagados" ? cuenta.pagados : 0;
          return (
            <Link
              key={p}
              href={p === "nuevos" ? "/ventas/pedidos" : `/ventas/pedidos?ver=${p}`}
              aria-current={p === pestana ? "page" : undefined}
              className={cn(
                "shrink-0 rounded-full px-4 py-2 text-sm font-semibold",
                p === pestana ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
              )}
            >
              {TITULO[p]}
              {n > 0 && ` · ${n}`}
            </Link>
          );
        })}
      </nav>

      {pedidos.length === 0 ? (
        <EstadoVacio
          icono={ShoppingBag}
          titulo={pestana === "nuevos" ? "No hay pedidos nuevos" : pestana === "pagados" ? "No hay pedidos por entregar" : "Todavía no hay pedidos entregados"}
          descripcion={
            preferencias.catalogoActivo
              ? "Cuando una clienta pida por WhatsApp desde el catálogo, el pedido aparece aquí con su número."
              : "Los pedidos llegan desde el catálogo en línea. Actívalo en Configuración → Catálogo en línea."
          }
          accion={
            <Button asChild variant="outline">
              <Link href="/ventas">Ir a la caja</Link>
            </Button>
          }
        />
      ) : (
        <ul className="space-y-3">
          {pedidos.map((p) => (
            <TarjetaPedido key={p.id} pedido={p} palabraTalla={preferencias.palabraTalla} />
          ))}
        </ul>
      )}
    </div>
  );
}

function TarjetaPedido({ pedido: p, palabraTalla }: { pedido: PedidoVista; palabraTalla: string }) {
  const etiqueta = ETIQUETA[p.estado];
  return (
    <li className="rounded-2xl border bg-card p-4 shadow-suave">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-lg font-bold">Pedido #{p.numero}</p>
        <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", etiqueta.clase)}>{etiqueta.texto}</span>
      </div>
      <p className="text-sm text-muted-foreground">{[p.cliente, hace(p.creadoEn)].filter(Boolean).join(" · ")}</p>

      {(p.entrega || p.formaPago) && (
        <div className="mt-3 space-y-1.5 rounded-xl bg-muted/60 px-3 py-2 text-sm">
          {p.entrega === "RECOGER" && (
            <p className="flex items-center gap-2">
              <Store className="size-4 shrink-0" /> Recoge en la tienda
            </p>
          )}
          {p.entrega === "ENVIO" && (
            <p className="flex items-start gap-2">
              <Truck className="mt-0.5 size-4 shrink-0" />
              <span>
                <b>Envío:</b> {[p.ciudad, p.direccion].filter(Boolean).join(", ")}
              </span>
            </p>
          )}
          {p.formaPago && (
            <p className="flex items-center gap-2">
              <CreditCard className="size-4 shrink-0" />
              {p.formaPago === PAGO_EN_TIENDA
                ? "Paga en la tienda al recoger"
                : p.formaPago === PAGO_ADDI
                  ? "Paga con Addi: mándale el link de pago y al cobrar escoge Addi"
                  : esPagoACuotas(p.formaPago)
                    ? `Paga con ${p.formaPago}: explícale cómo y al cobrar escoge ${p.formaPago}`
                  : `Paga por ${p.formaPago}: pídele el comprobante`}
            </p>
          )}
        </div>
      )}

      {p.regalo && (
        <div className="mt-3 space-y-1 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
          <p className="flex items-center gap-2 font-semibold">
            <Gift className="size-4 shrink-0" /> Caja de regalo · {p.regalo.descuento} % de descuento
          </p>
          {(p.regalo.para || p.regalo.de) && (
            <p>
              {p.regalo.para && (
                <>
                  <b>Para:</b> {p.regalo.para}
                </>
              )}
              {p.regalo.para && p.regalo.de ? " · " : ""}
              {p.regalo.de && (
                <>
                  <b>De:</b> {p.regalo.de}
                </>
              )}
            </p>
          )}
          {p.regalo.mensaje && <p className="italic">“{p.regalo.mensaje}”</p>}
          {p.regalo.fecha && (
            <p>
              <b>Entregar el:</b> {formatearFecha(new Date(`${p.regalo.fecha}T12:00:00-05:00`))}
            </p>
          )}
          {p.regalo.sinPrecio && <p className="font-semibold text-primary">Va directo a quien la recibe: sin precios en la caja.</p>}
          <Button asChild variant="outline" size="sm" className="mt-1.5">
            <Link href={`/tarjeta-regalo/${p.id}`} target="_blank">
              <Printer /> Imprimir tarjeta
            </Link>
          </Button>
        </div>
      )}

      <ul className="mt-3 space-y-2">
        {p.lineas.map((l) => (
          <li key={l.productoId} className="flex items-center gap-3">
            <div className="h-12 w-10 shrink-0 overflow-hidden rounded-lg bg-muted">
              {l.foto && (
                // eslint-disable-next-line @next/next/no-img-element -- foto ya achicada al subirla
                <img src={l.foto} alt="" className="size-full object-cover" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{l.nombre}</p>
              <p className="text-sm text-muted-foreground">
                {[l.color, l.talla ? `${palabraTalla} ${l.talla}` : null, l.cantidad > 1 ? `${l.cantidad} und` : null].filter(Boolean).join(" · ")}
              </p>
            </div>
            <p className="font-semibold tabular-nums">{formatearPesos(l.precio * l.cantidad)}</p>
          </li>
        ))}
      </ul>

      <div className="mt-3 flex items-center justify-between border-t pt-3">
        <span className="text-sm text-muted-foreground">Total</span>
        <span className="text-lg font-bold tabular-nums">{formatearPesos(p.total)}</span>
      </div>

      {p.estado === "nuevo" && (
        <p className="mt-3 flex items-center gap-2 rounded-xl bg-primary/10 px-3 py-2 text-sm font-medium">
          <Lock className="size-4 shrink-0" /> Tallas apartadas hasta {cuando(p.apartadoHasta)}
        </p>
      )}
      {p.estado === "vencido" && (
        <p className="mt-3 flex items-center gap-2 rounded-xl bg-muted px-3 py-2 text-sm">
          <TimerOff className="size-4 shrink-0" /> Pasaron 24 horas: las tallas quedaron libres. Si la clienta sigue interesada, apártalas otra vez o cóbralo.
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {(p.estado === "nuevo" || p.estado === "vencido") && (
          <>
            <Button asChild size="lg">
              <Link href={`/ventas?pedido=${p.id}`}>Cobrar {formatearPesos(p.total)}</Link>
            </Button>
            {p.estado === "vencido" && <BotonPedido id={p.id} accion="ampliar" />}
            <BotonPedido id={p.id} accion="cancelar" variante="ghost" />
          </>
        )}
        {p.estado === "pagado" && (
          <>
            <BotonPedido id={p.id} accion="entregar" variante="default" />
            {p.ventaId && (
              <Button asChild size="lg" variant="outline">
                <Link href={`/ventas/${p.ventaId}`}>Ver la venta</Link>
              </Button>
            )}
          </>
        )}
        {p.estado === "entregado" && p.ventaId && (
          <Button asChild variant="outline">
            <Link href={`/ventas/${p.ventaId}`}>Ver la venta</Link>
          </Button>
        )}
      </div>
    </li>
  );
}
