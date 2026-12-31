// Panel en vivo para el dueño: cómo va la jornada ahora mismo (ventas, mesas, cocina y barra,
// lo último que pasó y dónde está la plata). Se pide cada pocos segundos desde la pantalla.
//
// La jornada va de 5:00 a. m. a 5:00 a. m. del día siguiente (hora de Bogotá): así un restaurante
// que cierra a la 1 o 2 de la mañana no parte su noche en dos días.
import type { MedioPago } from "@/generated/prisma/enums";
import { exigirGestion } from "@/lib/permisos";
import { datosDe } from "./alcance";
import type { Contexto } from "./contexto";
import { exigirNegocioPermitido } from "./inventario";
import { tableroMesas, usaMesas } from "./mesas";

const HORA_CORTE = 5;
const HORA = 3_600_000;
const DIA = 24 * HORA;
const SEMANA = 7 * DIA;
/** Un plato que lleva más de esto en la cocina o la barra sale como demorado. */
export const MINUTOS_DEMORA = 20;

/** Inicio de la jornada que contiene `ahora` (5:00 a. m. Bogotá = 10:00 UTC). */
export function inicioJornada(ahora: Date) {
  const bogota = new Date(ahora.getTime() - 5 * HORA);
  const dia = bogota.toISOString().slice(0, 10);
  let inicio = new Date(`${dia}T${String(HORA_CORTE).padStart(2, "0")}:00:00-05:00`);
  if (inicio > ahora) inicio = new Date(inicio.getTime() - DIA);
  return inicio;
}

/**
 * Ventas acumuladas hora por hora de la jornada: hoy (hasta ahora) y la misma jornada de hace
 * una semana (completa). Solo las horas con movimiento, para que la gráfica no quede vacía.
 */
export function acumuladoPorHora(
  inicio: Date,
  ahora: Date,
  hoy: { creadoEn: Date; total: number }[],
  pasada: { creadoEn: Date; total: number }[],
) {
  const slot = (d: Date, base: Date) => Math.min(23, Math.max(0, Math.floor((d.getTime() - base.getTime()) / HORA)));
  const baseP = new Date(inicio.getTime() - SEMANA);
  const ahoraSlot = slot(ahora, inicio);
  const usados = [...hoy.map((v) => slot(v.creadoEn, inicio)), ...pasada.map((v) => slot(v.creadoEn, baseP))];
  const desde = usados.length ? Math.min(...usados) : Math.max(0, ahoraSlot - 3);
  const hasta = Math.max(ahoraSlot + 1, ...pasada.map((v) => slot(v.creadoEn, baseP) + 1), desde + 4);
  const horas: { hora: number; hoy: number | null; pasada: number }[] = [];
  let h = 0;
  let p = 0;
  for (let i = desde; i <= Math.min(24, hasta); i++) {
    // Valor al inicio de la hora i: todo lo vendido antes.
    const corteHoy = inicio.getTime() + i * HORA;
    const corteP = baseP.getTime() + i * HORA;
    h = hoy.filter((v) => v.creadoEn.getTime() < corteHoy).reduce((s, v) => s + v.total, 0);
    p = pasada.filter((v) => v.creadoEn.getTime() < corteP).reduce((s, v) => s + v.total, 0);
    horas.push({ hora: (HORA_CORTE + i) % 24, hoy: i <= ahoraSlot ? h : null, pasada: p });
  }
  // El punto de "ahora": lo vendido hasta este minuto.
  const fraccion = (ahora.getTime() - inicio.getTime()) / HORA - desde;
  return { horas, ahora: { posicion: fraccion, valor: hoy.reduce((s, v) => s + v.total, 0) } };
}

export type EventoVivo = {
  id: string;
  fecha: string;
  tipo: "pago" | "pedido" | "despacho" | "llegada" | "anulada";
  titulo: string;
  detalle: string;
  valor: number | null;
};

export type PanelVivo = Awaited<ReturnType<typeof panelEnVivo>>;

const NOMBRE_MEDIO: Record<MedioPago, string> = {
  EFECTIVO: "Efectivo",
  TRANSFERENCIA: "Transferencia",
  CREDITO: "Fiado",
  TARJETA: "Datáfono",
  SISTECREDITO: "Sistecrédito",
  ADDI: "Addi",
};

const cantidadTexto = (c: { toString(): string }) => {
  const n = Number(c.toString());
  return Number.isInteger(n) ? String(n) : n.toLocaleString("es-CO");
};

export async function panelEnVivo(ctx: Contexto, negocioId: string, ahora = new Date()) {
  exigirGestion(ctx);
  exigirNegocioPermitido(ctx, negocioId);
  const datos = datosDe(ctx);
  const inicio = inicioJornada(ahora);
  const fin = new Date(inicio.getTime() + DIA);
  const conMesas = await usaMesas(ctx, negocioId);

  const [ventas, pasada, semanasAntes, propinas, negocio] = await Promise.all([
    datos.venta.findMany({
      where: { negocioId, creadoEn: { gte: inicio, lt: fin } },
      select: { id: true, consecutivo: true, total: true, creadoEn: true, estado: true, anuladaEn: true, mesaNumero: true, meseroId: true, usuarioId: true },
      orderBy: { creadoEn: "asc" },
    }),
    datos.venta.findMany({
      where: { negocioId, estado: { not: "ANULADA" }, creadoEn: { gte: new Date(inicio.getTime() - SEMANA), lt: new Date(fin.getTime() - SEMANA) } },
      select: { total: true, creadoEn: true },
    }),
    // Cómo es un día así normalmente: las 4 semanas anteriores, el mismo día.
    Promise.all(
      [1, 2, 3, 4].map((s) =>
        datos.venta.aggregate({
          where: {
            negocioId,
            estado: { not: "ANULADA" },
            creadoEn: { gte: new Date(inicio.getTime() - s * SEMANA), lt: new Date(fin.getTime() - s * SEMANA) },
          },
          _sum: { total: true },
        }),
      ),
    ),
    datos.movimientoCaja.aggregate({
      where: { negocioId, categoria: "PROPINA", anulado: false, creadoEn: { gte: inicio, lt: fin } },
      _sum: { valor: true },
    }),
    datos.negocio.findFirst({ where: { id: negocioId }, select: { nombre: true } }),
  ]);

  const vigentes = ventas.filter((v) => v.estado !== "ANULADA");
  const ids = vigentes.map((v) => v.id);
  const [pagos, detalles] = ids.length
    ? await Promise.all([
        datos.pagoVenta.findMany({ where: { negocioId, ventaId: { in: ids } }, select: { ventaId: true, medio: true, valor: true, cuenta: true } }),
        datos.detalleVenta.findMany({ where: { ventaId: { in: ids } }, select: { productoId: true, nombre: true, cantidad: true, cantidadDevuelta: true } }),
      ])
    : [[], []];

  const vendido = vigentes.reduce((s, v) => s + v.total, 0);
  const pasadaAEstaHora = pasada.filter((v) => v.creadoEn.getTime() <= ahora.getTime() - SEMANA).reduce((s, v) => s + v.total, 0);
  const normales = semanasAntes.map((a) => a._sum.total ?? 0).filter((t) => t > 0);
  const diaNormal = normales.length ? Math.round(normales.reduce((s, t) => s + t, 0) / normales.length) : 0;

  // Lo más vendido (por unidades; lo devuelto no cuenta).
  const porProducto = new Map<string, { nombre: string; cantidad: number }>();
  for (const d of detalles) {
    const n = Number(d.cantidad.toString()) - Number(d.cantidadDevuelta.toString());
    const p = porProducto.get(d.productoId) ?? { nombre: d.nombre, cantidad: 0 };
    p.cantidad += n;
    porProducto.set(d.productoId, p);
  }
  const masVendidos = [...porProducto.values()]
    .filter((p) => p.cantidad > 0)
    .sort((a, b) => b.cantidad - a.cantidad)
    .slice(0, 5)
    .map((p) => ({ nombre: p.nombre, cantidad: Math.round(p.cantidad * 1000) / 1000 }));

  // Dónde está la plata: por medio (transferencias por cuenta) y por quién atendió.
  const plataMap = new Map<string, number>();
  for (const p of pagos) {
    const clave = p.medio === "TRANSFERENCIA" ? (p.cuenta ?? "Transferencia sin cuenta") : NOMBRE_MEDIO[p.medio];
    plataMap.set(clave, (plataMap.get(clave) ?? 0) + p.valor);
  }
  const plata = [...plataMap].map(([nombre, valor]) => ({ nombre, valor, efectivo: nombre === "Efectivo" })).sort((a, b) => Number(b.efectivo) - Number(a.efectivo) || b.valor - a.valor);
  const personas = new Map<string, { total: number; ventas: number }>();
  for (const v of vigentes) {
    const quien = v.meseroId ?? v.usuarioId;
    const p = personas.get(quien) ?? { total: 0, ventas: 0 };
    p.total += v.total;
    p.ventas++;
    personas.set(quien, p);
  }

  // Mesas, cocina y barra (solo si el local atiende por mesas).
  const mesas = conMesas ? await tableroMesas(ctx, negocioId, ahora) : [];
  const mesaDeCuenta = new Map(mesas.filter((m) => m.cuenta).map((m) => [m.cuenta!.id, m.numero]));
  const lineasHoy = conMesas
    ? await datos.lineaCuenta.findMany({
        where: { negocioId, estado: { not: "QUITADA" }, enviadaEn: { gte: inicio, lt: fin } },
        select: { cuentaId: true, nombre: true, cantidad: true, precio: true, destino: true, estado: true, enviadaEn: true, despachadaEn: true },
      })
    : [];
  const pendientes = conMesas
    ? await datos.lineaCuenta.findMany({
        where: { negocioId, estado: "ENVIADA", destino: { in: ["COCINA", "BARRA"] } },
        select: { cuentaId: true, nombre: true, destino: true, enviadaEn: true, creadoEn: true },
      })
    : [];
  // Número de mesa de cuentas ya cobradas (para "Lo último que pasó").
  const faltan = [...new Set([...lineasHoy, ...pendientes].map((l) => l.cuentaId))].filter((id) => !mesaDeCuenta.has(id));
  if (faltan.length) {
    const cuentas = await datos.cuentaMesa.findMany({ where: { id: { in: faltan } }, select: { id: true, mesaId: true } });
    const numeros = await datos.mesa.findMany({ where: { id: { in: cuentas.map((c) => c.mesaId) } }, select: { id: true, numero: true } });
    const numeroDe = new Map(numeros.map((m) => [m.id, m.numero]));
    for (const c of cuentas) mesaDeCuenta.set(c.id, numeroDe.get(c.mesaId) ?? 0);
  }
  const espera = (l: { enviadaEn: Date | null; creadoEn: Date }) => Math.max(0, Math.round((ahora.getTime() - (l.enviadaEn ?? l.creadoEn).getTime()) / 60_000));
  const estacion = (destino: "COCINA" | "BARRA") => {
    const suyas = pendientes.filter((l) => l.destino === destino);
    const mayor = suyas.reduce<(typeof suyas)[number] | null>((m, l) => (!m || espera(l) > espera(m) ? l : m), null);
    return {
      pendientes: suyas.length,
      promedio: suyas.length ? Math.round(suyas.reduce((s, l) => s + espera(l), 0) / suyas.length) : 0,
      masDemorado: mayor && espera(mayor) >= MINUTOS_DEMORA ? { mesa: mesaDeCuenta.get(mayor.cuentaId) ?? 0, nombre: mayor.nombre, minutos: espera(mayor) } : null,
    };
  };

  // Lo último que pasó.
  const nombres = await nombresDe(ctx, [...personas.keys(), ...ventas.map((v) => v.usuarioId)]);
  const eventos: EventoVivo[] = [];
  const pagosDe = new Map<string, typeof pagos>();
  for (const p of pagos) pagosDe.set(p.ventaId, [...(pagosDe.get(p.ventaId) ?? []), p]);
  for (const v of ventas) {
    const quien = v.mesaNumero !== null ? `Mesa ${v.mesaNumero}` : `Venta Nº ${v.consecutivo}`;
    const medios = (pagosDe.get(v.id) ?? []).map((p) => (p.medio === "TRANSFERENCIA" && p.cuenta ? `Transferencia · ${p.cuenta.split(" ")[0]}` : NOMBRE_MEDIO[p.medio]));
    eventos.push({
      id: `v-${v.id}`,
      fecha: v.creadoEn.toISOString(),
      tipo: "pago",
      titulo: v.mesaNumero !== null ? `${quien} pagó` : `${quien}`,
      detalle: [medios.join(" + ") || "—", nombres.get(v.meseroId ?? v.usuarioId)].filter(Boolean).join(" · "),
      valor: v.total,
    });
    if (v.estado === "ANULADA" && v.anuladaEn) {
      eventos.push({ id: `a-${v.id}`, fecha: v.anuladaEn.toISOString(), tipo: "anulada", titulo: `Se anuló la venta Nº ${v.consecutivo}`, detalle: quien, valor: -v.total });
    }
  }
  const agrupar = (lista: typeof lineasHoy, fecha: (l: (typeof lineasHoy)[number]) => Date | null, extra: (l: (typeof lineasHoy)[number]) => string) => {
    const grupos = new Map<string, { fecha: Date; cuentaId: string; lineas: typeof lineasHoy; extra: string }>();
    for (const l of lista) {
      const f = fecha(l);
      if (!f) continue;
      const minuto = Math.floor(f.getTime() / 60_000);
      const clave = `${l.cuentaId}-${minuto}-${extra(l)}`;
      const g = grupos.get(clave) ?? { fecha: f, cuentaId: l.cuentaId, lineas: [], extra: extra(l) };
      g.lineas.push(l);
      grupos.set(clave, g);
    }
    return [...grupos.entries()];
  };
  const resumen = (ls: typeof lineasHoy) => ls.map((l) => `${cantidadTexto(l.cantidad)} ${l.nombre}`).join(" · ");
  for (const [clave, g] of agrupar(lineasHoy, (l) => l.enviadaEn, () => "")) {
    eventos.push({
      id: `p-${clave}`,
      fecha: g.fecha.toISOString(),
      tipo: "pedido",
      titulo: `Mesa ${mesaDeCuenta.get(g.cuentaId) ?? ""} pidió`,
      detalle: resumen(g.lineas),
      valor: g.lineas.reduce((s, l) => s + Math.round(Number(l.cantidad.toString()) * l.precio), 0),
    });
  }
  for (const [clave, g] of agrupar(
    lineasHoy.filter((l) => l.destino && l.estado === "DESPACHADA"),
    (l) => l.despachadaEn,
    (l) => l.destino ?? "",
  )) {
    const minutos = Math.round(Math.max(...g.lineas.map((l) => (l.despachadaEn!.getTime() - (l.enviadaEn ?? l.despachadaEn!).getTime()) / 60_000)));
    eventos.push({
      id: `d-${clave}`,
      fecha: g.fecha.toISOString(),
      tipo: "despacho",
      titulo: `${g.extra === "BARRA" ? "Barra" : "Cocina"} despachó Mesa ${mesaDeCuenta.get(g.cuentaId) ?? ""}`,
      detalle: `${resumen(g.lineas)} · en ${minutos} min`,
      valor: null,
    });
  }
  if (conMesas) {
    const llegadas = await datos.reserva.findMany({
      where: { negocioId, llegoEn: { gte: inicio, lt: fin } },
      select: { id: true, nombre: true, personas: true, llegoEn: true, mesaIds: true },
    });
    const numeroMesa = new Map(mesas.map((m) => [m.id, m.numero]));
    for (const r of llegadas) {
      const ms = r.mesaIds.map((id) => numeroMesa.get(id)).filter(Boolean);
      eventos.push({
        id: `r-${r.id}`,
        fecha: r.llegoEn!.toISOString(),
        tipo: "llegada",
        titulo: `Llegó la reserva de ${r.nombre}`,
        detalle: [ms.length ? `Mesa ${ms.join(" y ")}` : null, `${r.personas} ${r.personas === 1 ? "persona" : "personas"}`].filter(Boolean).join(" · "),
        valor: null,
      });
    }
  }
  eventos.sort((a, b) => b.fecha.localeCompare(a.fecha));

  return {
    negocio: negocio?.nombre ?? "",
    actualizado: ahora.toISOString(),
    inicioJornada: inicio.toISOString(),
    vendido,
    ventas: vigentes.length,
    promedio: vigentes.length ? Math.round(vendido / vigentes.length) : 0,
    pasadaAEstaHora,
    diaNormal,
    propinas: propinas._sum.valor ?? 0,
    grafica: acumuladoPorHora(inicio, ahora, vigentes, pasada),
    mesas: conMesas
      ? {
          total: mesas.length,
          ocupadas: mesas.filter((m) => m.cuenta).length,
          pidieronCuenta: mesas.filter((m) => m.cuenta?.pidioCuenta).length,
          mapa: mesas.map((m) => ({ numero: m.numero, estado: m.cuenta ? (m.cuenta.pidioCuenta ? "cuenta" : "ocupada") : m.reserva ? "reservada" : "libre" }) as const),
        }
      : null,
    cocina: conMesas ? estacion("COCINA") : null,
    barra: conMesas ? estacion("BARRA") : null,
    eventos: eventos.slice(0, 12),
    masVendidos,
    plata,
    personas: [...personas]
      .map(([id, p]) => ({ nombre: nombres.get(id) ?? "", ...p }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 4),
    conMeseros: vigentes.some((v) => v.meseroId),
  };
}

async function nombresDe(ctx: Contexto, ids: string[]) {
  const unicos = [...new Set(ids)];
  if (!unicos.length) return new Map<string, string>();
  const us = await datosDe(ctx).usuario.findMany({ where: { id: { in: unicos } }, select: { id: true, nombre: true } });
  return new Map(us.map((u) => [u.id, u.nombre]));
}

