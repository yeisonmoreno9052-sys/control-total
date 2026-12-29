import type { Metadata } from "next";
import Link from "next/link";
import { HandCoins, History, UtensilsCrossed, Lock, PiggyBank, Receipt, ShoppingBag, Smartphone, Users, Store, TriangleAlert, Wallet } from "lucide-react";
import { EstadoVacio } from "@/components/layout/estado-vacio";
import { ListoSinInternet } from "@/components/sin-conexion/listo";
import { Button } from "@/components/ui/button";
import { estadoDeCaja } from "@/lib/datos/caja";
import { cuentasDelNegocio, obtenerPreferenciasVenta } from "@/lib/datos/negocios";
import { mesaParaCaja, usaMesas } from "@/lib/datos/mesas";
import { contarPedidosNuevos, pedidoParaCaja } from "@/lib/datos/pedidos";
import { botonesRapidos } from "@/lib/datos/productos";
import { productoVarios } from "@/lib/datos/varios";
import { formatearDia, formatearPesos } from "@/lib/formato";
import { exigirModulo } from "@/lib/modulos";
import { puedeAnotarGastos, puedeGestionar } from "@/lib/permisos";
import { obtenerContexto } from "@/lib/sesion";
import { AbrirCaja, BotonReabrir } from "./abrir-caja";
import { CajaCliente } from "./caja-cliente";

import { esPagoACuotas, etiquetaCuenta } from "@/lib/catalogo/pago";

export const metadata: Metadata = { title: "Ventas · Control Total" };

export default async function Ventas({ searchParams }: PageProps<"/ventas">) {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "VENTAS");
  if (!ctx.negocioActivoId) {
    return <EstadoVacio icono={Store} titulo="Sin negocio" descripcion="No tienes un negocio asignado." />;
  }
  const negocioId = ctx.negocioActivoId;
  const [{ hoy, pendiente }, preferencias] = await Promise.all([
    estadoDeCaja(ctx, negocioId),
    obtenerPreferenciasVenta(ctx, negocioId),
  ]);
  const fiar = preferencias.permiteCredito;
  const [pedidosNuevos, conMesas, cuentas] = await Promise.all([
    preferencias.catalogoActivo ? contarPedidosNuevos(ctx, negocioId) : 0,
    usaMesas(ctx, negocioId),
    cuentasDelNegocio(ctx, negocioId),
  ]);

  const enlaces = (
    <div className="flex flex-wrap gap-1">
      {conMesas && (
        <Button asChild variant="secondary" size="sm">
          <Link href="/ventas/mesas">
            <UtensilsCrossed /> Mesas
          </Link>
        </Button>
      )}
      {preferencias.catalogoActivo && (
        <Button asChild variant={pedidosNuevos ? "secondary" : "ghost"} size="sm">
          <Link href="/ventas/pedidos">
            <ShoppingBag /> Pedidos{pedidosNuevos > 0 && ` (${pedidosNuevos})`}
          </Link>
        </Button>
      )}
      {fiar && (
        <Button asChild variant="ghost" size="sm">
          <Link href="/ventas/creditos">
            <HandCoins /> Créditos
          </Link>
        </Button>
      )}
      {preferencias.usaPac && (
        <Button asChild variant="ghost" size="sm">
          <Link href="/ventas/pac">
            <Smartphone /> PAC
          </Link>
        </Button>
      )}
      {/* La cajita aparte: el cajero guarda plata; sacar es solo de administración. */}
      <Button asChild variant="ghost" size="sm">
        <Link href="/ventas/cajita">
          <PiggyBank /> Cajita
        </Link>
      </Button>
      <Button asChild variant="ghost" size="sm">
        <Link href="/ventas/historial">
          <History /> Historial
        </Link>
      </Button>
      {hoy?.estado === "ABIERTA" && !pendiente && puedeAnotarGastos(ctx) && (
        <Button asChild variant="ghost" size="sm">
          <Link href="/ventas/gasto">
            <Receipt /> Anotar gasto
          </Link>
        </Button>
      )}
      {hoy?.estado === "ABIERTA" && !pendiente && (
        <Button asChild variant="ghost" size="sm">
          <Link href="/ventas/caja?turno=1">
            <Users /> Cambio de turno
          </Link>
        </Button>
      )}
      {(hoy?.estado === "ABIERTA" || pendiente) && (
        <Button asChild variant="ghost" size="sm">
          <Link href="/ventas/caja">
            <Wallet /> Cerrar caja
          </Link>
        </Button>
      )}
    </div>
  );

  if (pendiente) {
    return (
      <div className="space-y-4">
        <div className="flex justify-end">{enlaces}</div>
        <EstadoVacio
          icono={TriangleAlert}
          titulo={`La caja del ${formatearDia(pendiente.fecha)} quedó abierta`}
          descripcion="Ciérrala contando el efectivo antes de vender hoy, para que las cuentas de cada día no se mezclen."
          accion={
            <Button asChild size="lg">
              <Link href="/ventas/caja">Cerrar esa caja</Link>
            </Button>
          }
        />
      </div>
    );
  }

  if (!hoy) {
    return (
      <div className="space-y-4">
        <div className="flex justify-end">{enlaces}</div>
        <AbrirCaja />
      </div>
    );
  }

  if (hoy.estado === "CERRADA") {
    return (
      <div className="space-y-4">
        <div className="flex justify-end">{enlaces}</div>
        <EstadoVacio
          icono={Lock}
          titulo="La caja de hoy ya se cerró"
          descripcion={
            puedeGestionar(ctx)
              ? "Si falta registrar una venta, puedes volver a abrirla. Tendrás que cerrarla de nuevo."
              : "Si falta registrar una venta, pídele al administrador que la vuelva a abrir."
          }
          accion={puedeGestionar(ctx) && <BotonReabrir cajaId={hoy.id} />}
        />
      </div>
    );
  }

  const sp = await searchParams;
  const idPedido = typeof sp.pedido === "string" ? sp.pedido.slice(0, 40) : null;
  const idMesa = conMesas && typeof sp.mesa === "string" ? sp.mesa.slice(0, 40) : null;
  const [botones, varios, pedido, mesa] = await Promise.all([
    botonesRapidos(ctx, negocioId),
    productoVarios(ctx, negocioId),
    idPedido ? pedidoParaCaja(ctx, negocioId, idPedido) : null,
    idMesa ? mesaParaCaja(ctx, negocioId, idMesa) : null,
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          <span className="inline-block size-2 rounded-full bg-emerald-500 align-middle" /> Caja abierta · Base{" "}
          <span className="font-medium text-foreground">{formatearPesos(hoy.base)}</span> · {ctx.nombre}
        </p>
        {enlaces}
      </div>
      {/* key: al cambiar de negocio arriba, la caja arranca con el carrito de ese negocio */}
      <CajaCliente
        key={negocioId}
        negocioId={negocioId}
        botones={botones}
        permiteCredito={fiar}
        varios={varios}
        pedidoACargar={pedido}
        mesaACargar={mesa}
        cobrarAlAbrir={!!mesa && sp.cobrar === "1"}
        mediosExtra={{
          tarjeta: preferencias.aceptaTarjeta,
          sistecredito: preferencias.aceptaSistecredito,
          addi: preferencias.aceptaAddi,
          cuentas: cuentas.filter((c) => !esPagoACuotas(c.banco)).map(etiquetaCuenta),
        }}
        palabraTalla={preferencias.palabraTalla}
      />
      <ListoSinInternet />
    </div>
  );
}
