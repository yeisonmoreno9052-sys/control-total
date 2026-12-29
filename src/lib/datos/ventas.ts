// Ventas: cobrar, anular y devolver.
//
// Una venta registrada nunca se edita ni se borra. Si hay un error se anula
// (queda la venta original y un rastro de quién, cuándo y por qué) o se hace
// una devolución, que es un documento aparte ligado a la venta.
import { corregirLector } from "@/lib/inventario/lector";
import type { MedioPago } from "@/generated/prisma/enums";
import { Prisma } from "@/generated/prisma/client";
import { Decimal, MENSAJES_CANTIDAD, formatearCantidad, leerCantidad, validarCantidad } from "@/lib/inventario/cantidades";
import { fechaDeHoy } from "@/lib/formato";
import { leerPresentaciones, unidadesDe } from "@/lib/inventario/presentaciones";
import { puedeGestionar, puedeVerCostos } from "@/lib/permisos";
import {
  calcularPagoConPropina,
  calcularTotales,
  ErrorTotales,
  separarIva,
  type Descuento,
  type FormaPago,
} from "@/lib/ventas/totales";
import { etiquetaCuenta, leerCuentas } from "@/lib/catalogo/pago";
import { datosDe } from "./alcance";
import { cajaAbiertaDeHoy } from "./caja";
import { limpiarDescripcion, nombreVarios, problemaVarios } from "@/lib/ventas/varios";
import { prisma } from "./cliente";
import { apartadosEnVenta, marcarPedidoCobrado } from "./pedidos";
import { cobrarLineasDeCuenta } from "./mesas";
import type { Contexto } from "./contexto";
import {
  exigirNegocioPermitido,
  registrarAuditoria,
  registrarMovimiento,
  StockInsuficiente,
  type Resultado,
  type Tx,
} from "./inventario";

/** Error con un mensaje para la persona; cancela la transacción. */
class ErrorVenta extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorVenta";
  }
}

function comoResultado(error: unknown): { ok: false; error: string } {
  if (error instanceof ErrorVenta || error instanceof ErrorTotales) return { ok: false, error: error.message };
  if (error instanceof StockInsuficiente) return { ok: false, error: error.message };
  throw error;
}

const SIN_CAJA = "Abre la caja de hoy antes de cobrar.";

/** Lo que el cajero escribió en "Varios": qué fue y el valor. */
function leerVarios(descripcion: string | null | undefined, precio: number | null | undefined) {
  const problema = problemaVarios(descripcion, precio);
  if (problema) throw new ErrorVenta(`Varios: ${problema}`);
  return { descripcion: limpiarDescripcion(descripcion!), precio: precio! };
}

// ─── Cobrar ─────────────────────────────────────────────────────────────────

/** Con presentacionId, la cantidad es de paquetes (2 tubos completos) y se cobra el precio del paquete. */
export type LineaVenta = {
  productoId: string;
  presentacionId?: string | null;
  cantidad: string;
  descuento?: Descuento | null;
  /** Solo en el producto "Varios" (lo que no está en inventario): qué fue y cuánto vale cada uno. */
  descripcion?: string | null;
  precio?: number | null;
};

export type EntradaVenta = {
  lineas: LineaVenta[];
  descuentoGeneral?: Descuento | null;
  pago: FormaPago;
  clienteId?: string | null;
  /** Total que vio el cajero en pantalla. Si los precios cambiaron, no se cobra. */
  totalEsperado: number;
  /**
   * Código que generó el computador para esta venta. Si la respuesta se pierde por un corte de
   * internet, la caja la guarda para subirla después con el mismo código y no queda repetida.
   */
  idLocal?: string | null;
  /** Pedido del catálogo que se está cobrando: queda pagado y sus tallas apartadas sí se pueden vender. */
  pedidoId?: string | null;
  /** Restaurantes: cuenta de mesa que se cobra (toda o una parte) y propina voluntaria en pesos. */
  cuentaMesaId?: string | null;
  propina?: number | null;
};

/** Nota con la que queda la propina en la caja; con ella se encuentra para anularla con la venta. */
export const notaPropina = (consecutivo: number, mesa: number) => `Propina de la venta Nº ${consecutivo} · mesa ${mesa}`;

type ProductoBloqueado = {
  id: string;
  empresaId: string;
  negocioId: string;
  codigo: string;
  nombre: string;
  unidad: string;
  precioVenta: number;
  costo: number;
  porcentajeIva: number;
  fraccionado: boolean;
  activo: boolean;
  controlaStock: boolean;
  esVarios: boolean;
  esKit: boolean;
  stock: { toString(): string };
  presentaciones: unknown;
};

/** Bloquea los productos en orden de id (así dos ventas nunca se esperan en círculo). */
export async function bloquearProductos(tx: Tx, ids: string[]) {
  const filas = await tx.$queryRaw<ProductoBloqueado[]>`
    SELECT "id", "empresaId", "negocioId", "codigo", "nombre", "unidad", "precioVenta", "costo",
           "porcentajeIva", "fraccionado", "activo", "controlaStock", "esVarios", "esKit", "stock", "presentaciones"
    FROM "Producto" WHERE "id" = ANY(${ids}) ORDER BY "id" FOR UPDATE`;
  return new Map(filas.map((f) => [f.id, f]));
}

/** Lo que trae cada kit de la lista (los que no son kit no salen). Cantidades por kit. */
export async function componentesDeKits(tx: Tx, ids: string[]) {
  const filas = await tx.componenteKit.findMany({
    where: { kitId: { in: ids }, kit: { esKit: true } },
    select: { kitId: true, componenteId: true, cantidad: true },
    orderBy: { componenteId: "asc" },
  });
  const kits = new Map<string, { productoId: string; cantidad: string }[]>();
  for (const f of filas) kits.set(f.kitId, [...(kits.get(f.kitId) ?? []), { productoId: f.componenteId, cantidad: f.cantidad.toString() }]);
  return kits;
}

/** Lo que trae un kit vendido (guardado en la venta), o null si la línea no es un kit. */
export function leerComponentes(valor: unknown): { productoId: string; cantidad: string }[] | null {
  if (!Array.isArray(valor)) return null;
  const lista = valor.filter(
    (c): c is { productoId: string; cantidad: string } => !!c && typeof c.productoId === "string" && typeof c.cantidad === "string",
  );
  return lista.length ? lista : null;
}

/** A qué productos vuelve el stock de una línea: a ella misma o, si fue un kit, a lo que traía. */
export function stockDeLinea(productoId: string, cantidad: Decimal, componentes: unknown): [string, Decimal][] {
  const lista = leerComponentes(componentes);
  return lista ? lista.map((c) => [c.productoId, cantidad.times(c.cantidad)]) : [[productoId, cantidad]];
}

export async function siguienteConsecutivo(tx: Tx, negocioId: string, campo: "consecutivoVenta" | "consecutivoDevolucion") {
  // El UPDATE bloquea la fila del negocio: dos cobros al mismo tiempo reciben números seguidos,
  // y si la venta falla el número se devuelve con el resto de la transacción (no quedan huecos).
  const filas =
    campo === "consecutivoVenta"
      ? await tx.$queryRaw<{ n: number }[]>`
          UPDATE "Negocio" SET "consecutivoVenta" = "consecutivoVenta" + 1 WHERE "id" = ${negocioId}
          RETURNING "consecutivoVenta" AS n`
      : await tx.$queryRaw<{ n: number }[]>`
          UPDATE "Negocio" SET "consecutivoDevolucion" = "consecutivoDevolucion" + 1 WHERE "id" = ${negocioId}
          RETURNING "consecutivoDevolucion" AS n`;
  return Number(filas[0].n);
}

export async function registrarVenta(
  ctx: Contexto,
  negocioId: string,
  entrada: EntradaVenta,
): Promise<Resultado<{ id: string; consecutivo: number; total: number; cambio: number | null }>> {
  exigirNegocioPermitido(ctx, negocioId);
  if (ctx.rol === "MESERO") return { ok: false, error: "Las meseras no cobran: la mesa se cobra en la caja." };
  if (!entrada.lineas.length) return { ok: false, error: "Agrega al menos un producto." };
  const propina = entrada.propina ? Math.round(entrada.propina) : 0;
  if (propina && (!entrada.cuentaMesaId || propina < 0)) return { ok: false, error: "La propina solo se cobra con una mesa." };
  if (entrada.cuentaMesaId && entrada.pedidoId) return { ok: false, error: "Cobra la mesa y el pedido por separado." };
  if (entrada.lineas.length > 300) return { ok: false, error: "La venta tiene demasiados productos." };

  const idLocal = entrada.idLocal && /^[\w-]{8,60}$/.test(entrada.idLocal) ? entrada.idLocal : null;
  if (idLocal) {
    const ya = await ventaConIdLocal(ctx, negocioId, idLocal);
    if (ya) return ya;
  }

  if (entrada.clienteId) {
    const cliente = await datosDe(ctx).cliente.findFirst({
      where: { id: entrada.clienteId, negocioId, activo: true },
      select: { id: true },
    });
    if (!cliente) return { ok: false, error: "No encontramos ese cliente en este negocio." };
  }
  if (entrada.pago.forma === "credito") {
    if (!entrada.clienteId) return { ok: false, error: "Para fiar, elige a quién le fías." };
    const negocio = await datosDe(ctx).negocio.findFirst({ where: { id: negocioId }, select: { permiteCredito: true } });
    if (!negocio?.permiteCredito) return { ok: false, error: "Este negocio no tiene activadas las ventas a crédito." };
  }
  if (entrada.pago.forma === "tarjeta" || entrada.pago.forma === "sistecredito" || entrada.pago.forma === "addi") {
    const negocio = await datosDe(ctx).negocio.findFirst({
      where: { id: negocioId },
      select: { aceptaTarjeta: true, aceptaSistecredito: true, aceptaAddi: true },
    });
    if (entrada.pago.forma === "tarjeta" && !negocio?.aceptaTarjeta) {
      return { ok: false, error: "Este negocio no tiene activado el cobro con datáfono." };
    }
    if (entrada.pago.forma === "sistecredito" && !negocio?.aceptaSistecredito) {
      return { ok: false, error: "Este negocio no tiene activado el cobro con Sistecrédito." };
    }
    if (entrada.pago.forma === "addi" && !negocio?.aceptaAddi) {
      return { ok: false, error: "Este negocio no tiene activado el cobro con Addi." };
    }
  }

  // A qué cuenta llegó la transferencia: solo se guarda si es una de las cuentas del negocio
  // (una venta sin internet puede llegar después de que cambiaron las cuentas: queda sin cuenta).
  let formaPago = entrada.pago;
  if ((formaPago.forma === "transferencia" || formaPago.forma === "mixto") && formaPago.cuenta) {
    const negocio = await datosDe(ctx).negocio.findFirst({ where: { id: negocioId }, select: { catalogoCuentas: true } });
    const validas = leerCuentas(negocio?.catalogoCuentas).map(etiquetaCuenta);
    if (!validas.includes(formaPago.cuenta.trim())) formaPago = { ...formaPago, cuenta: null };
  }

  try {
    return await prisma.$transaction(
      async (tx) => {
        const caja = await cajaAbiertaDeHoy(tx, ctx, negocioId);
        if (!caja) throw new ErrorVenta(SIN_CAJA);

        // Los kits descuentan lo que traen: se bloquean también esos productos.
        const idsVenta = [...new Set(entrada.lineas.map((l) => l.productoId))];
        const kits = await componentesDeKits(tx, idsVenta);
        const productos = await bloquearProductos(tx, [...new Set([...idsVenta, ...[...kits.values()].flat().map((c) => c.productoId)])]);

        // Revisar cada línea y sumar lo pedido de cada producto (puede venir en dos líneas).
        const pedido = new Map<string, Decimal>();
        const lineas = entrada.lineas.map((l) => {
          const p = productos.get(l.productoId);
          if (!p || p.empresaId !== ctx.empresaId || p.negocioId !== negocioId) {
            throw new ErrorVenta("Uno de los productos no existe en este negocio.");
          }
          if (!p.activo && !p.esVarios) throw new ErrorVenta(`"${p.nombre}" está inactivo y no se puede vender.`);
          const varios = p.esVarios ? leerVarios(l.descripcion, l.precio) : null;
          if (l.presentacionId && varios) throw new ErrorVenta("Varios no se vende por paquete.");
          const presentacion = l.presentacionId
            ? leerPresentaciones(p.presentaciones).find((x) => x.id === l.presentacionId)
            : null;
          if (presentacion === undefined) {
            throw new ErrorVenta(`El paquete de "${p.nombre}" ya no existe. Quítalo de la venta y agrégalo otra vez.`);
          }
          const cantidad = leerCantidad(l.cantidad);
          // Los paquetes se venden completos: 2 tubos, no 1,5.
          const error = validarCantidad(cantidad, { fraccionado: !presentacion && p.fraccionado });
          if (error || !cantidad || cantidad.isZero()) {
            throw new ErrorVenta(`${p.nombre}: ${MENSAJES_CANTIDAD[error ?? "invalida"]}`);
          }
          const unidades = unidadesDe(cantidad, presentacion);
          const componentes = p.esKit ? (kits.get(p.id) ?? []) : null;
          if (componentes && !componentes.length) throw new ErrorVenta(`El kit "${p.nombre}" no tiene productos. Arréglalo en Inventario.`);
          if (componentes) {
            for (const c of componentes) {
              const comp = productos.get(c.productoId);
              if (!comp || comp.negocioId !== negocioId || !comp.activo) throw new ErrorVenta(`Un producto del kit "${p.nombre}" ya no está activo.`);
              pedido.set(c.productoId, (pedido.get(c.productoId) ?? new Decimal(0)).plus(unidades.times(c.cantidad)));
            }
          } else pedido.set(p.id, (pedido.get(p.id) ?? new Decimal(0)).plus(unidades));
          // El costo del kit es lo que cuesta lo que trae, en este momento.
          const costo = componentes
            ? componentes.reduce((s, c) => s + Math.round(productos.get(c.productoId)!.costo * Number(c.cantidad)), 0)
            : p.costo;
          return { producto: p, presentacion, cantidad, unidades, descuento: l.descuento ?? null, varios, componentes, costo };
        });

        // Lo apartado por pedidos del catálogo (menos el que se está cobrando) no se le vende a otra persona.
        const apartados = await apartadosEnVenta(tx, ctx, negocioId, entrada.pedidoId ?? null);
        for (const [id, cantidad] of pedido) {
          const p = productos.get(id)!;
          if (!p.controlaStock) continue; // tinto, jugos: se venden siempre
          const stock = new Decimal(p.stock.toString());
          if (cantidad.greaterThan(stock)) {
            throw new ErrorVenta(
              stock.lte(0)
                ? `No hay stock de "${p.nombre}".`
                : `No hay suficiente stock de "${p.nombre}": solo quedan ${formatearCantidad(stock)}.`,
            );
          }
          const apartado = apartados.cantidades.get(id) ?? 0;
          if (apartado && cantidad.greaterThan(stock.minus(apartado))) {
            throw new ErrorVenta(
              `"${p.nombre}" está apartada para el ${apartados.quien.get(id)}. Si ya no la quiere, cancela ese pedido en Ventas → Pedidos.`,
            );
          }
        }

        const totales = calcularTotales(
          lineas.map((l) => ({
            precioUnitario: l.varios?.precio ?? l.presentacion?.precio ?? l.producto.precioVenta,
            cantidad: l.cantidad,
            porcentajeIva: l.producto.porcentajeIva,
            descuento: l.descuento,
          })),
          entrada.descuentoGeneral,
        );
        if (totales.total !== entrada.totalEsperado) {
          throw new ErrorVenta("Los precios cambiaron mientras armabas la venta. Revisa el total y vuelve a cobrar.");
        }
        if (propina > totales.total) throw new ErrorVenta("La propina no puede ser mayor que la cuenta.");
        const pago = calcularPagoConPropina(totales.total, propina, formaPago);

        const consecutivo = await siguienteConsecutivo(tx, negocioId, "consecutivoVenta");
        const venta = await tx.venta.create({
          data: {
            empresaId: ctx.empresaId,
            negocioId,
            cajaId: caja.id,
            usuarioId: ctx.usuarioId,
            clienteId: entrada.clienteId ?? null,
            consecutivo,
            subtotal: totales.subtotal,
            descuento: totales.descuento,
            base: totales.base,
            iva: totales.iva,
            total: totales.total,
            recibido: pago.recibido,
            cambio: pago.cambio,
            idLocal,
          },
          select: { id: true },
        });
        await tx.detalleVenta.createMany({
          data: lineas.map((l, i) => {
            const t = totales.lineas[i];
            return {
              empresaId: ctx.empresaId,
              negocioId,
              ventaId: venta.id,
              productoId: l.producto.id,
              codigo: l.producto.codigo,
              nombre: l.varios ? nombreVarios(l.varios.descripcion) : l.producto.nombre,
              unidad: l.producto.unidad as never,
              cantidad: l.unidades.toString(),
              precioUnitario: l.varios?.precio ?? l.presentacion?.precio ?? l.producto.precioVenta,
              costoUnitario: l.costo,
              porcentajeIva: l.producto.porcentajeIva,
              ...(l.componentes ? { componentes: l.componentes } : {}),
              ...(l.presentacion
                ? { presentacion: l.presentacion.nombre, porPresentacion: l.presentacion.cantidad, paquetes: l.cantidad.toString() }
                : {}),
              subtotal: t.subtotal,
              descuento: t.descuento,
              base: t.base,
              iva: t.iva,
              total: t.total,
            };
          }),
        });
        await tx.pagoVenta.createMany({
          data: pago.pagos.map((p) => ({ empresaId: ctx.empresaId, negocioId, ventaId: venta.id, ...p })),
        });
        for (const [productoId, cantidad] of [...pedido].sort(([a], [b]) => (a < b ? -1 : 1))) {
          await registrarMovimiento(tx, ctx, {
            productoId,
            tipo: "VENTA",
            cantidad: cantidad.negated(),
            nota: `Venta Nº ${consecutivo}`,
          });
        }
        if (entrada.pedidoId && !(await marcarPedidoCobrado(tx, ctx, negocioId, entrada.pedidoId, venta.id))) {
          throw new ErrorVenta("Ese pedido ya se cobró o se canceló. Quítalo de la caja y revisa en Pedidos.");
        }
        if (entrada.cuentaMesaId) {
          // Lo vendido de cada producto, como lo pidió la mesa (los kits no se piden en mesas).
          const vendidos = new Map<string, Decimal>();
          for (const l of lineas) vendidos.set(l.producto.id, (vendidos.get(l.producto.id) ?? new Decimal(0)).plus(l.unidades));
          const mesa = await cobrarLineasDeCuenta(tx, ctx, negocioId, entrada.cuentaMesaId, venta.id, vendidos);
          if (!mesa) throw new ErrorVenta("Esa mesa ya se cobró. Quítala de la caja y revisa las mesas abiertas.");
          await tx.venta.update({
            where: { id: venta.id },
            data: { cuentaMesaId: entrada.cuentaMesaId, mesaNumero: mesa.mesa, meseroId: mesa.meseroId },
          });
          for (const p of pago.propinas) {
            await tx.movimientoCaja.create({
              data: {
                empresaId: ctx.empresaId,
                negocioId,
                tipo: "INGRESO",
                categoria: "PROPINA",
                fecha: fechaDeHoy(),
                valor: p.valor,
                medio: p.medio,
                cuenta: p.medio === "TRANSFERENCIA" && "cuenta" in formaPago ? formaPago.cuenta?.trim() || null : null,
                cajaId: p.medio === "EFECTIVO" ? caja.id : null,
                usuarioId: ctx.usuarioId,
                nota: notaPropina(consecutivo, mesa.mesa),
              },
            });
          }
        }
        return { ok: true as const, id: venta.id, consecutivo, total: totales.total, cambio: pago.cambio };
      },
      { timeout: 20_000 },
    );
  } catch (error) {
    // La misma venta llegó dos veces al mismo tiempo: se devuelve la que quedó.
    if (idLocal && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const ya = await ventaConIdLocal(ctx, negocioId, idLocal);
      if (ya) return ya;
    }
    return comoResultado(error);
  }
}

async function ventaConIdLocal(ctx: Contexto, negocioId: string, idLocal: string) {
  const v = await datosDe(ctx).venta.findFirst({
    where: { negocioId, idLocal },
    select: { id: true, consecutivo: true, total: true, cambio: true },
  });
  return v ? { ok: true as const, id: v.id, consecutivo: v.consecutivo, total: v.total, cambio: v.cambio } : null;
}

// ─── Anular y devolver ──────────────────────────────────────────────────────

/** El cajero solo puede anular o devolver ventas de la caja de hoy. */
async function exigirPermisoSobreVenta(ctx: Contexto, venta: { cajaId: string }) {
  if (puedeGestionar(ctx)) return;
  const caja = await datosDe(ctx).caja.findFirst({ where: { id: venta.cajaId }, select: { fecha: true } });
  if (!caja || caja.fecha.getTime() !== fechaDeHoy().getTime()) {
    throw new ErrorVenta("Solo puedes anular o devolver ventas de hoy. Pídeselo al administrador.");
  }
}

export async function anularVenta(ctx: Contexto, ventaId: string, motivo: string): Promise<Resultado> {
  const motivoLimpio = motivo.trim();
  if (motivoLimpio.length < 3) {
    return { ok: false, error: "Escribe el motivo de la anulación.", campos: { motivo: "Es obligatorio." } };
  }
  const venta = await datosDe(ctx).venta.findFirst({
    where: { id: ventaId },
    select: { id: true, negocioId: true, cajaId: true, estado: true, consecutivo: true, total: true },
  });
  if (!venta) return { ok: false, error: "No encontramos esa venta." };
  if (venta.estado === "ANULADA") return { ok: false, error: "Esta venta ya está anulada." };
  if (venta.estado === "CON_DEVOLUCION") {
    return { ok: false, error: "Esta venta ya tiene una devolución. Registra otra devolución por lo que falta." };
  }

  try {
    await exigirPermisoSobreVenta(ctx, venta);
    await prisma.$transaction(async (tx) => {
      const caja = await cajaAbiertaDeHoy(tx, ctx, venta.negocioId);
      if (!caja) throw new ErrorVenta("Abre la caja de hoy para poder anular: el dinero sale de ella.");

      // Solo una anulación gana aunque dos personas la hagan al mismo tiempo.
      const { count } = await tx.venta.updateMany({
        where: { id: venta.id, estado: "REGISTRADA" },
        data: {
          estado: "ANULADA",
          anuladaEn: new Date(),
          anuladaPorId: ctx.usuarioId,
          anuladaEnCajaId: caja.id,
          motivoAnulacion: motivoLimpio.slice(0, 300),
        },
      });
      if (!count) throw new ErrorVenta("Esta venta ya no se puede anular: alguien la modificó hace un momento.");

      const detalles = await tx.detalleVenta.findMany({
        where: { ventaId: venta.id },
        select: { productoId: true, cantidad: true, componentes: true },
        orderBy: { productoId: "asc" },
      });
      const porProducto = new Map<string, Decimal>();
      for (const d of detalles) {
        for (const [id, c] of stockDeLinea(d.productoId, new Decimal(d.cantidad.toString()), d.componentes)) {
          porProducto.set(id, (porProducto.get(id) ?? new Decimal(0)).plus(c));
        }
      }
      for (const [productoId, cantidad] of [...porProducto].sort(([a], [b]) => (a < b ? -1 : 1))) {
        await registrarMovimiento(tx, ctx, {
          productoId,
          tipo: "ANULACION",
          cantidad,
          nota: `Anulación venta Nº ${venta.consecutivo}`,
          permitirNegativo: true,
        });
      }
      // Si era una mesa con propina, la propina también se devuelve.
      await tx.movimientoCaja.updateMany({
        where: {
          empresaId: ctx.empresaId,
          negocioId: venta.negocioId,
          categoria: "PROPINA",
          anulado: false,
          nota: { startsWith: `Propina de la venta Nº ${venta.consecutivo} ·` },
        },
        data: { anulado: true, anuladoEn: new Date(), anuladoPorId: ctx.usuarioId, motivoAnulacion: "Se anuló la venta" },
      });
      await registrarAuditoria(tx, ctx, {
        negocioId: venta.negocioId,
        accion: "ANULACION_VENTA",
        entidad: "Venta",
        entidadId: venta.id,
        detalle: { consecutivo: venta.consecutivo, total: venta.total, motivo: motivoLimpio },
      });
    });
    return { ok: true, id: venta.id };
  } catch (error) {
    return comoResultado(error);
  }
}

export type EntradaDevolucion = {
  lineas: { detalleVentaId: string; cantidad: string }[];
  motivo: string;
  medio: MedioPago;
};

export async function registrarDevolucion(
  ctx: Contexto,
  ventaId: string,
  entrada: EntradaDevolucion,
): Promise<Resultado<{ id: string; consecutivo: number; total: number }>> {
  const motivo = entrada.motivo.trim();
  if (motivo.length < 3) return { ok: false, error: "Escribe el motivo de la devolución.", campos: { motivo: "Es obligatorio." } };
  const pedidas = entrada.lineas.filter((l) => l.cantidad.trim() && l.cantidad.trim() !== "0");
  if (!pedidas.length) return { ok: false, error: "Escribe cuánto se devuelve de al menos un producto." };

  const venta = await datosDe(ctx).venta.findFirst({
    where: { id: ventaId },
    select: { id: true, negocioId: true, cajaId: true, estado: true, consecutivo: true },
  });
  if (!venta) return { ok: false, error: "No encontramos esa venta." };
  if (venta.estado === "ANULADA") return { ok: false, error: "Esta venta está anulada." };
  // Una venta fiada no devuelve plata: lo devuelto se descuenta de la deuda del cliente.
  const fiada = await datosDe(ctx).pagoVenta.count({ where: { ventaId: venta.id, medio: "CREDITO" } });
  const medio: MedioPago = fiada ? "CREDITO" : entrada.medio === "CREDITO" ? "EFECTIVO" : entrada.medio;

  try {
    await exigirPermisoSobreVenta(ctx, venta);
    return await prisma.$transaction(async (tx) => {
      const caja = await cajaAbiertaDeHoy(tx, ctx, venta.negocioId);
      if (!caja) throw new ErrorVenta("Abre la caja de hoy para registrar la devolución.");

      // Bloquea las líneas de la venta para que dos devoluciones no devuelvan lo mismo.
      const detalles = await tx.$queryRaw<
        { id: string; productoId: string; nombre: string; unidad: string; cantidad: Prisma.Decimal; cantidadDevuelta: Prisma.Decimal; total: number; porcentajeIva: number; componentes: unknown }[]
      >`SELECT "id", "productoId", "nombre", "unidad", "cantidad", "cantidadDevuelta", "total", "porcentajeIva", "componentes"
        FROM "DetalleVenta" WHERE "ventaId" = ${venta.id} ORDER BY "id" FOR UPDATE`;
      const porId = new Map(detalles.map((d) => [d.id, d]));
      const yaDevuelto = await tx.detalleDevolucion.groupBy({
        by: ["detalleVentaId"],
        where: { detalleVenta: { ventaId: venta.id } },
        _sum: { total: true },
      });
      const dineroDevuelto = new Map(yaDevuelto.map((d) => [d.detalleVentaId, d._sum.total ?? 0]));

      const lineas = pedidas.map((l) => {
        const d = porId.get(l.detalleVentaId);
        if (!d) throw new ErrorVenta("Uno de los productos no pertenece a esta venta.");
        const cantidad = leerCantidad(l.cantidad);
        const error = validarCantidad(cantidad, { fraccionado: d.unidad !== "UNIDAD" });
        if (error || !cantidad || cantidad.isZero()) throw new ErrorVenta(`${d.nombre}: ${MENSAJES_CANTIDAD[error ?? "invalida"]}`);
        const vendida = new Decimal(d.cantidad.toString());
        const pendiente = vendida.minus(d.cantidadDevuelta.toString());
        if (cantidad.greaterThan(pendiente)) {
          throw new ErrorVenta(`${d.nombre}: solo se pueden devolver ${formatearCantidad(pendiente)}.`);
        }
        // Si devuelve todo lo que queda, se devuelve exactamente el dinero que falta (sin pesos de más por redondeo).
        const total = cantidad.equals(pendiente)
          ? d.total - (dineroDevuelto.get(d.id) ?? 0)
          : new Decimal(d.total).times(cantidad).dividedBy(vendida).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
        return { detalle: d, cantidad, total, ...separarIva(total, d.porcentajeIva) };
      });

      const total = lineas.reduce((a, l) => a + l.total, 0);
      const consecutivo = await siguienteConsecutivo(tx, venta.negocioId, "consecutivoDevolucion");
      const devolucion = await tx.devolucion.create({
        data: {
          empresaId: ctx.empresaId,
          negocioId: venta.negocioId,
          ventaId: venta.id,
          cajaId: caja.id,
          usuarioId: ctx.usuarioId,
          consecutivo,
          motivo: motivo.slice(0, 300),
          medio,
          base: lineas.reduce((a, l) => a + l.base, 0),
          iva: lineas.reduce((a, l) => a + l.iva, 0),
          total,
        },
        select: { id: true },
      });
      await tx.detalleDevolucion.createMany({
        data: lineas.map((l) => ({
          empresaId: ctx.empresaId,
          negocioId: venta.negocioId,
          devolucionId: devolucion.id,
          detalleVentaId: l.detalle.id,
          productoId: l.detalle.productoId,
          cantidad: l.cantidad.toString(),
          base: l.base,
          iva: l.iva,
          total: l.total,
        })),
      });
      for (const l of lineas) {
        await tx.detalleVenta.update({
          where: { id: l.detalle.id },
          data: { cantidadDevuelta: new Decimal(l.detalle.cantidadDevuelta.toString()).plus(l.cantidad).toString() },
        });
      }
      await tx.venta.update({ where: { id: venta.id }, data: { estado: "CON_DEVOLUCION" } });
      const devueltos = new Map<string, Decimal>();
      for (const l of lineas) {
        for (const [id, c] of stockDeLinea(l.detalle.productoId, l.cantidad, l.detalle.componentes)) {
          devueltos.set(id, (devueltos.get(id) ?? new Decimal(0)).plus(c));
        }
      }
      for (const [productoId, cantidad] of [...devueltos].sort(([a], [b]) => (a < b ? -1 : 1))) {
        await registrarMovimiento(tx, ctx, {
          productoId,
          tipo: "DEVOLUCION",
          cantidad,
          nota: `Devolución Nº ${consecutivo} de la venta Nº ${venta.consecutivo}`,
          permitirNegativo: true,
        });
      }
      await registrarAuditoria(tx, ctx, {
        negocioId: venta.negocioId,
        accion: "DEVOLUCION_VENTA",
        entidad: "Venta",
        entidadId: venta.id,
        detalle: { venta: venta.consecutivo, devolucion: consecutivo, total, medio, motivo },
      });
      return { ok: true as const, id: devolucion.id, consecutivo, total };
    });
  } catch (error) {
    return comoResultado(error);
  }
}

// ─── Consultas ──────────────────────────────────────────────────────────────

export type FiltroVentas = {
  desde?: Date;
  hasta?: Date;
  usuarioId?: string;
  medio?: MedioPago;
  /** Código (escaneado de la etiqueta) o nombre de un producto que tenga la venta. */
  producto?: string;
  pagina?: number;
};

export const VENTAS_POR_PAGINA = 50;

/** Para buscar una venta por la prenda: el código o el código de barras de la etiqueta (aunque el lector cambie - por ') o palabras del nombre. */
function filtroProducto(texto: string): Prisma.DetalleVentaWhereInput {
  const q = texto.trim().slice(0, 100);
  const codigos = [q, corregirLector(q)].filter((c): c is string => !!c);
  const palabras = q.split(/\s+/).filter(Boolean).slice(0, 6);
  return {
    OR: [
      ...codigos.map((c) => ({ codigo: { equals: c, mode: "insensitive" as const } })),
      // Las etiquetas nuevas traen el código de barras corto (29…), no el código del producto.
      { producto: { codigoBarras: { in: codigos } } },
      { AND: palabras.map((p) => ({ nombre: { contains: p, mode: "insensitive" as const } })) },
    ],
  };
}

export async function listarVentas(ctx: Contexto, negocioId: string, filtro: FiltroVentas = {}) {
  exigirNegocioPermitido(ctx, negocioId);
  const datos = datosDe(ctx);
  const where: Prisma.VentaWhereInput = {
    negocioId,
    ...(filtro.desde || filtro.hasta
      ? { creadoEn: { ...(filtro.desde ? { gte: filtro.desde } : {}), ...(filtro.hasta ? { lt: filtro.hasta } : {}) } }
      : {}),
    ...(filtro.usuarioId ? { usuarioId: filtro.usuarioId } : {}),
    ...(filtro.medio ? { pagos: { some: { medio: filtro.medio } } } : {}),
    ...(filtro.producto?.trim() ? { detalles: { some: filtroProducto(filtro.producto) } } : {}),
  };
  const pagina = Math.max(1, filtro.pagina ?? 1);
  const [ventas, total, suma] = await Promise.all([
    datos.venta.findMany({
      where,
      select: {
        id: true, consecutivo: true, creadoEn: true, total: true, estado: true, usuarioId: true, clienteId: true,
      },
      orderBy: { consecutivo: "desc" },
      skip: (pagina - 1) * VENTAS_POR_PAGINA,
      take: VENTAS_POR_PAGINA,
    }),
    datos.venta.count({ where }),
    datos.venta.aggregate({ where: { ...where, estado: { not: "ANULADA" } }, _sum: { total: true } }),
  ]);
  const ids = ventas.map((v) => v.id);
  const [pagos, usuarios, clientes] = await Promise.all([
    datos.pagoVenta.findMany({ where: { ventaId: { in: ids } }, select: { ventaId: true, medio: true } }),
    datos.usuario.findMany({ where: { id: { in: [...new Set(ventas.map((v) => v.usuarioId))] } }, select: { id: true, nombre: true } }),
    datos.cliente.findMany({
      where: { id: { in: ventas.map((v) => v.clienteId).filter((x): x is string => !!x) } },
      select: { id: true, nombre: true },
    }),
  ]);
  const nombreUsuario = new Map(usuarios.map((u) => [u.id, u.nombre]));
  const nombreCliente = new Map(clientes.map((c) => [c.id, c.nombre]));
  return {
    total,
    pagina,
    paginas: Math.max(1, Math.ceil(total / VENTAS_POR_PAGINA)),
    sumaTotal: suma._sum.total ?? 0,
    ventas: ventas.map((v) => ({
      ...v,
      cajero: nombreUsuario.get(v.usuarioId) ?? "",
      cliente: v.clienteId ? (nombreCliente.get(v.clienteId) ?? "") : null,
      medios: [...new Set(pagos.filter((p) => p.ventaId === v.id).map((p) => p.medio))],
    })),
  };
}

/** Cajeros que han vendido en el negocio (para el filtro del historial). */
export async function listarCajerosConVentas(ctx: Contexto, negocioId: string) {
  exigirNegocioPermitido(ctx, negocioId);
  const datos = datosDe(ctx);
  const grupos = await datos.venta.groupBy({ by: ["usuarioId"], where: { negocioId } });
  return datos.usuario.findMany({
    where: { id: { in: grupos.map((g) => g.usuarioId) } },
    select: { id: true, nombre: true },
    orderBy: { nombre: "asc" },
  });
}

export async function obtenerVenta(ctx: Contexto, id: string) {
  const datos = datosDe(ctx);
  const venta = await datos.venta.findFirst({
    where: { id },
    select: {
      id: true, negocioId: true, cajaId: true, usuarioId: true, clienteId: true, consecutivo: true, creadoEn: true,
      subtotal: true, descuento: true, base: true, iva: true, total: true, recibido: true, cambio: true,
      estado: true, anuladaEn: true, anuladaPorId: true, motivoAnulacion: true,
    },
  });
  if (!venta) return null;
  const verCostos = puedeVerCostos(ctx);
  const [detalles, pagos, devoluciones, usuarios, cliente, caja] = await Promise.all([
    datos.detalleVenta.findMany({
      where: { ventaId: id },
      select: {
        id: true, productoId: true, codigo: true, nombre: true, unidad: true, cantidad: true, cantidadDevuelta: true,
        precioUnitario: true, costoUnitario: verCostos, porcentajeIva: true, subtotal: true, descuento: true,
        base: true, iva: true, total: true, presentacion: true, porPresentacion: true, paquetes: true,
      },
      orderBy: { id: "asc" },
    }),
    datos.pagoVenta.findMany({ where: { ventaId: id }, select: { medio: true, valor: true, referencia: true, cuenta: true } }),
    datos.devolucion.findMany({
      where: { ventaId: id },
      select: { id: true, consecutivo: true, creadoEn: true, motivo: true, medio: true, total: true, usuarioId: true },
      orderBy: { consecutivo: "asc" },
    }),
    datos.usuario.findMany({
      where: { id: { in: [venta.usuarioId, venta.anuladaPorId].filter((x): x is string => !!x) } },
      select: { id: true, nombre: true },
    }),
    venta.clienteId
      ? datos.cliente.findFirst({
          where: { id: venta.clienteId },
          select: { nombre: true, tipoDocumento: true, numeroDocumento: true, telefono: true },
        })
      : null,
    datos.caja.findFirst({ where: { id: venta.cajaId }, select: { fecha: true } }),
  ]);
  const nombre = new Map(usuarios.map((u) => [u.id, u.nombre]));
  const esDeHoy = caja?.fecha.getTime() === fechaDeHoy().getTime();
  return {
    ...venta,
    cajero: nombre.get(venta.usuarioId) ?? "",
    anuladaPor: venta.anuladaPorId ? (nombre.get(venta.anuladaPorId) ?? "") : null,
    cliente,
    detalles: detalles.map((d) => ({
      ...d,
      cantidad: d.cantidad.toString(),
      cantidadDevuelta: d.cantidadDevuelta.toString(),
      porPresentacion: d.porPresentacion?.toString() ?? null,
      paquetes: d.paquetes?.toString() ?? null,
      costoUnitario: verCostos ? (d as { costoUnitario?: number }).costoUnitario ?? null : null,
    })),
    pagos,
    devoluciones,
    /** Si quien consulta puede anular o devolver esta venta. */
    puedeCorregir: venta.estado !== "ANULADA" && (puedeGestionar(ctx) || esDeHoy),
  };
}

