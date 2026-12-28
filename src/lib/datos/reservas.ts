// Reservas de mesa (restaurantes).
//
// Se anota quién viene, cuándo, cuántos, el piso y, si se sabe, las mesas. La mesa apartada se ve
// en el tablero de la mesera con la hora, para no sentar a otro ahí. Cuando el cliente llega se
// toca "Llegó": la mesa queda con su nombre y, con el primer pedido, la cuenta queda ligada a la
// reserva. Si dejó anticipo (por transferencia), la caja lo descuenta al cobrar esa cuenta, una
// sola vez.
import { z } from "zod";
import type { EstadoReserva } from "@/generated/prisma/enums";
import { diaEnBogota, formatearHora, rangoDelDia } from "@/lib/formato";
import { esDia, sumarDias } from "@/lib/reportes/periodos";
import { horaDe, instanteDe, limpiarTelefono, telefonoValido } from "@/lib/reservas/textos";
import { datosDe } from "./alcance";
import { prisma } from "./cliente";
import type { Contexto } from "./contexto";
import { registrarAuditoria, type Resultado, type Tx } from "./inventario";
import { exigirMesas } from "./mesas";

/** Una mesa reservada queda apartada 2 horas antes y después de la hora de la reserva. */
export const HORAS_APARTADA = 2;
/** Hasta cuánto después de la hora se sigue esperando al cliente en el tablero. */
const MINUTOS_ESPERA = 90;
/** "Llegó" sin pedir nada todavía: la mesa sigue con su nombre hasta 4 horas. */
const HORAS_SENTADOS = 4;

const ACTIVAS: EstadoReserva[] = ["PENDIENTE", "CONFIRMADA", "LLEGO"];
const ESPERANDO: EstadoReserva[] = ["PENDIENTE", "CONFIRMADA"];

export const NOMBRE_ESTADO: Record<EstadoReserva, string> = {
  PENDIENTE: "Sin confirmar",
  CONFIRMADA: "Confirmada",
  LLEGO: "Llegó",
  NO_VINO: "No vino",
  CANCELADA: "Cancelada",
};

export type ReservaVista = {
  id: string;
  nombre: string;
  telefono: string | null;
  fecha: string;
  dia: string;
  hora: string;
  personas: number;
  zona: string;
  mesas: { id: string; numero: number }[];
  anticipo: number;
  referenciaAnticipo: string | null;
  nota: string | null;
  estado: EstadoReserva;
  confirmacionEnviada: boolean;
  recordatorioEnviado: boolean;
  anticipoUsado: boolean;
};

const camposReserva = {
  id: true,
  nombre: true,
  telefono: true,
  fecha: true,
  personas: true,
  zona: true,
  mesaIds: true,
  anticipo: true,
  referenciaAnticipo: true,
  nota: true,
  estado: true,
  confirmacionEnviadaEn: true,
  recordatorioEnviadoEn: true,
  anticipoUsadoEn: true,
} as const;

type FilaReserva = {
  id: string;
  nombre: string;
  telefono: string | null;
  fecha: Date;
  personas: number;
  zona: string;
  mesaIds: string[];
  anticipo: number;
  referenciaAnticipo: string | null;
  nota: string | null;
  estado: EstadoReserva;
  confirmacionEnviadaEn: Date | null;
  recordatorioEnviadoEn: Date | null;
  anticipoUsadoEn: Date | null;
};

async function numerosDeMesas(ctx: Contexto, negocioId: string) {
  const mesas = await datosDe(ctx).mesa.findMany({ where: { negocioId }, select: { id: true, numero: true } });
  return new Map(mesas.map((m) => [m.id, m.numero]));
}

function vista(r: FilaReserva, numeros: Map<string, number>): ReservaVista {
  return {
    id: r.id,
    nombre: r.nombre,
    telefono: r.telefono,
    fecha: r.fecha.toISOString(),
    dia: diaEnBogota(r.fecha),
    hora: horaDe(r.fecha),
    personas: r.personas,
    zona: r.zona,
    mesas: r.mesaIds
      .map((id) => ({ id, numero: numeros.get(id) ?? 0 }))
      .filter((m) => m.numero > 0)
      .sort((a, b) => a.numero - b.numero),
    anticipo: r.anticipo,
    referenciaAnticipo: r.referenciaAnticipo,
    nota: r.nota,
    estado: r.estado,
    confirmacionEnviada: !!r.confirmacionEnviadaEn,
    recordatorioEnviado: !!r.recordatorioEnviadoEn,
    anticipoUsado: !!r.anticipoUsadoEn,
  };
}

// ─── Lista del día ──────────────────────────────────────────────────────────

export type DiaReservas = {
  dia: string;
  reservas: ReservaVista[];
  resumen: { reservas: number; personas: number; anticipos: number };
  /** Reservas por día de la semana que se muestra (para los puntos del calendario). */
  semana: { dia: string; cuantas: number }[];
  zonas: string[];
};

/** Las reservas de un día, en orden de hora, y cuántas hay en los días de alrededor. */
export async function reservasDelDia(ctx: Contexto, negocioId: string, dia: string): Promise<DiaReservas> {
  await exigirMesas(ctx, negocioId);
  if (!esDia(dia)) dia = diaEnBogota();
  const datos = datosDe(ctx);
  const { inicio, fin } = rangoDelDia(dia);
  const desdeSemana = sumarDias(dia, -3);
  const hastaSemana = sumarDias(dia, 3);
  const [filas, numeros, enSemana, zonas] = await Promise.all([
    datos.reserva.findMany({ where: { negocioId, fecha: { gte: inicio, lt: fin } }, select: camposReserva, orderBy: [{ fecha: "asc" }, { creadoEn: "asc" }] }),
    numerosDeMesas(ctx, negocioId),
    datos.reserva.findMany({
      where: { negocioId, estado: { in: ACTIVAS }, fecha: { gte: rangoDelDia(desdeSemana).inicio, lt: rangoDelDia(hastaSemana).fin } },
      select: { fecha: true },
    }),
    datos.mesa.findMany({ where: { negocioId, activo: true }, select: { zona: true }, distinct: ["zona"], orderBy: { zona: "asc" } }),
  ]);
  const reservas = filas.map((f) => vista(f, numeros));
  const vigentes = reservas.filter((r) => ACTIVAS.includes(r.estado));
  const porDia = new Map<string, number>();
  for (const r of enSemana) {
    const d = diaEnBogota(r.fecha);
    porDia.set(d, (porDia.get(d) ?? 0) + 1);
  }
  return {
    dia,
    reservas,
    resumen: {
      reservas: vigentes.length,
      personas: vigentes.reduce((s, r) => s + r.personas, 0),
      anticipos: vigentes.reduce((s, r) => s + r.anticipo, 0),
    },
    semana: Array.from({ length: 7 }, (_, i) => {
      const d = sumarDias(desdeSemana, i);
      return { dia: d, cuantas: porDia.get(d) ?? 0 };
    }),
    zonas: zonas.map((z) => z.zona).filter(Boolean),
  };
}

/** Una reserva, para editarla. */
export async function verReserva(ctx: Contexto, negocioId: string, id: string): Promise<ReservaVista | null> {
  await exigirMesas(ctx, negocioId);
  const fila = await datosDe(ctx).reserva.findFirst({ where: { id, negocioId }, select: camposReserva });
  return fila ? vista(fila, await numerosDeMesas(ctx, negocioId)) : null;
}

// ─── Mesas para escoger ─────────────────────────────────────────────────────

export type MesaParaReservar = { id: string; numero: number; zona: string; apartadaPor: string | null };

/** Las mesas del local y cuáles ya están apartadas por otra reserva cerca de esa hora. */
export async function mesasParaReservar(
  ctx: Contexto,
  negocioId: string,
  dia: string,
  hora: string,
  sinContar: string | null,
): Promise<MesaParaReservar[]> {
  await exigirMesas(ctx, negocioId);
  const datos = datosDe(ctx);
  const mesas = await datos.mesa.findMany({ where: { negocioId, activo: true }, select: { id: true, numero: true, zona: true }, orderBy: { numero: "asc" } });
  if (!esDia(dia) || !HORA.test(hora)) return mesas.map((m) => ({ ...m, apartadaPor: null }));
  const cerca = await datos.reserva.findMany({ where: filtroCerca(negocioId, instanteDe(dia, hora), sinContar), select: camposCerca });
  const apartada = new Map<string, string>();
  for (const r of cerca) for (const id of r.mesaIds) if (!apartada.has(id)) apartada.set(id, `${r.nombre} · ${horaDe(r.fecha)}`);
  return mesas.map((m) => ({ ...m, apartadaPor: apartada.get(m.id) ?? null }));
}

/** Reservas vigentes a menos de HORAS_APARTADA de esa hora (las que apartan mesa). */
function filtroCerca(negocioId: string, fecha: Date, sinContar: string | null) {
  const margen = HORAS_APARTADA * 60 * 60 * 1000;
  return {
    negocioId,
    estado: { in: ACTIVAS },
    fecha: { gt: new Date(fecha.getTime() - margen), lt: new Date(fecha.getTime() + margen) },
    ...(sinContar ? { id: { not: sinContar } } : {}),
  };
}

const camposCerca = { id: true, nombre: true, fecha: true, mesaIds: true } as const;

// ─── Anotar y editar ────────────────────────────────────────────────────────

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

const esquema = z.object({
  nombre: z.string().trim().min(2, "Escribe el nombre de quien reserva.").max(80, "El nombre es muy largo."),
  telefono: z.string().max(30).nullish(),
  dia: z.string().refine(esDia, "Escoge el día."),
  hora: z.string().regex(HORA, "Escoge la hora."),
  personas: z.number().int().min(1, "¿Para cuántas personas?").max(500, "Son demasiadas personas."),
  zona: z.string().trim().max(40).default(""),
  mesaIds: z.array(z.string().min(1).max(40)).max(20, "Son demasiadas mesas.").default([]),
  anticipo: z.number().int().min(0).max(50_000_000, "El anticipo es muy alto.").default(0),
  referenciaAnticipo: z.string().trim().max(60).nullish(),
  nota: z.string().trim().max(300, "La nota es muy larga.").nullish(),
});

export type EntradaReserva = z.input<typeof esquema>;

/** Anota una reserva nueva o corrige una que no ha llegado. Revisa que las mesas no estén apartadas. */
export async function guardarReserva(
  ctx: Contexto,
  negocioId: string,
  entrada: EntradaReserva,
  id: string | null = null,
  ahora = new Date(),
): Promise<Resultado> {
  await exigirMesas(ctx, negocioId);
  const r = esquema.safeParse(entrada);
  if (!r.success) {
    const issue = r.error.issues[0];
    return { ok: false, error: issue.message, campos: { [String(issue.path[0] ?? "nombre")]: issue.message } };
  }
  const d = r.data;
  const telefono = limpiarTelefono(d.telefono);
  if (telefono && !telefonoValido(telefono)) return { ok: false, error: "Revisa el celular.", campos: { telefono: "Revisa el celular." } };
  const fecha = instanteDe(d.dia, d.hora);
  const hoy = diaEnBogota(ahora);
  if (d.dia > sumarDias(hoy, 366)) return { ok: false, error: "Solo se puede reservar hasta un año adelante.", campos: { dia: "Muy lejos." } };
  const mesaIds = [...new Set(d.mesaIds)];
  const datos = datosDe(ctx);
  if (mesaIds.length) {
    const validas = await datos.mesa.count({ where: { id: { in: mesaIds }, negocioId, activo: true } });
    if (validas !== mesaIds.length) return { ok: false, error: "Una de las mesas ya no existe. Vuelve a escogerlas." };
  }
  const antes = id ? await datos.reserva.findFirst({ where: { id, negocioId }, select: { estado: true, fecha: true, anticipo: true } }) : null;
  if (id && !antes) return { ok: false, error: "No encontramos esa reserva." };
  if (antes && !ESPERANDO.includes(antes.estado)) return { ok: false, error: "Esta reserva ya no se puede cambiar." };
  // Una reserva nueva no puede quedar en un día que ya pasó (sí hoy, aunque la hora ya haya pasado).
  if (d.dia < hoy && (!antes || diaEnBogota(antes.fecha) !== d.dia)) {
    return { ok: false, error: "Ese día ya pasó.", campos: { dia: "Ese día ya pasó." } };
  }

  return prisma.$transaction(async (tx) => {
    // Un local a la vez: dos personas no apartan la misma mesa al mismo tiempo.
    await tx.$queryRaw`SELECT "id" FROM "Negocio" WHERE "id" = ${negocioId} AND "empresaId" = ${ctx.empresaId} FOR UPDATE`;
    if (mesaIds.length) {
      const cerca = await tx.reserva.findMany({
        where: { ...filtroCerca(negocioId, fecha, id), empresaId: ctx.empresaId },
        select: camposCerca,
      });
      const choque = cerca.find((c) => c.mesaIds.some((m) => mesaIds.includes(m)));
      if (choque) {
        const mesa = await tx.mesa.findFirst({
          where: { id: { in: choque.mesaIds.filter((m) => mesaIds.includes(m)) }, empresaId: ctx.empresaId },
          select: { numero: true },
        });
        return {
          ok: false as const,
          error: `La mesa ${mesa?.numero ?? ""} ya está reservada para ${choque.nombre} a las ${formatearHora(choque.fecha)}. Escoge otra.`,
          campos: { mesaIds: "Mesa ocupada a esa hora." },
        };
      }
    }
    const valores = {
      nombre: d.nombre,
      telefono,
      fecha,
      personas: d.personas,
      zona: d.zona,
      mesaIds,
      anticipo: d.anticipo,
      referenciaAnticipo: d.anticipo > 0 && d.referenciaAnticipo ? d.referenciaAnticipo : null,
      nota: d.nota || null,
    };
    if (id && antes) {
      await tx.reserva.update({
        where: { id },
        // Si cambió el día o la hora, la confirmación y el recordatorio hay que mandarlos otra vez.
        data: { ...valores, ...(antes.fecha.getTime() !== fecha.getTime() ? { confirmacionEnviadaEn: null, recordatorioEnviadoEn: null } : {}) },
      });
      if (antes.anticipo !== d.anticipo) {
        await registrarAuditoria(tx, ctx, {
          negocioId,
          accion: "RESERVA_ANTICIPO",
          entidad: "Reserva",
          entidadId: id,
          detalle: { nombre: d.nombre, antes: antes.anticipo, ahora: d.anticipo },
        });
      }
      return { ok: true as const, id };
    }
    const nueva = await tx.reserva.create({
      data: { ...valores, empresaId: ctx.empresaId, negocioId, creadoPorId: ctx.usuarioId },
      select: { id: true },
    });
    return { ok: true as const, id: nueva.id };
  });
}

// ─── Estados ────────────────────────────────────────────────────────────────

const esquemaEstado = z.enum(["PENDIENTE", "CONFIRMADA", "LLEGO", "NO_VINO", "CANCELADA"]);

/**
 * Confirmada, Llegó, No vino o Cancelada. "Llegó" deja la mesa con el nombre del cliente; si la
 * mesa ya tenía la cuenta abierta, la liga de una vez (para el anticipo).
 */
export async function cambiarEstadoReserva(ctx: Contexto, negocioId: string, id: string, estado: string): Promise<Resultado> {
  await exigirMesas(ctx, negocioId);
  const nuevo = esquemaEstado.safeParse(estado);
  if (!nuevo.success) return { ok: false, error: "Ese estado no existe." };
  const datos = datosDe(ctx);
  const actual = await datos.reserva.findFirst({
    where: { id, negocioId },
    select: { id: true, estado: true, nombre: true, anticipo: true, mesaIds: true, cuentaMesaId: true, anticipoUsadoEn: true },
  });
  if (!actual) return { ok: false, error: "No encontramos esa reserva." };
  if (actual.estado === nuevo.data) return { ok: true, id };
  if (actual.anticipoUsadoEn) return { ok: false, error: "Esta reserva ya se cobró: no se puede cambiar." };

  return prisma.$transaction(async (tx) => {
    let cuentaMesaId = actual.cuentaMesaId;
    if (nuevo.data === "LLEGO" && !cuentaMesaId && actual.mesaIds.length) {
      const abierta = await tx.cuentaMesa.findFirst({
        where: { mesaId: { in: actual.mesaIds }, empresaId: ctx.empresaId, negocioId, estado: "ABIERTA" },
        select: { id: true },
        orderBy: { abiertaEn: "asc" },
      });
      if (abierta && !(await tx.reserva.findFirst({ where: { cuentaMesaId: abierta.id, empresaId: ctx.empresaId }, select: { id: true } }))) {
        cuentaMesaId = abierta.id;
      }
    }
    await tx.reserva.update({
      where: { id },
      data: {
        estado: nuevo.data,
        llegoEn: nuevo.data === "LLEGO" ? new Date() : null,
        cuentaMesaId: nuevo.data === "LLEGO" ? cuentaMesaId : null,
      },
    });
    if ((nuevo.data === "CANCELADA" || nuevo.data === "NO_VINO") && actual.anticipo > 0) {
      await registrarAuditoria(tx, ctx, {
        negocioId,
        accion: nuevo.data === "CANCELADA" ? "RESERVA_CANCELADA" : "RESERVA_NO_VINO",
        entidad: "Reserva",
        entidadId: id,
        detalle: { nombre: actual.nombre, anticipo: actual.anticipo },
      });
    }
    return { ok: true as const, id };
  });
}

/** Se mandó por WhatsApp la confirmación o el recordatorio (para no mandarlo dos veces). */
export async function marcarAvisoReserva(ctx: Contexto, negocioId: string, id: string, tipo: "confirmacion" | "recordatorio"): Promise<Resultado> {
  await exigirMesas(ctx, negocioId);
  const hechas = await datosDe(ctx).reserva.updateMany({
    where: { id, negocioId },
    data: tipo === "confirmacion" ? { confirmacionEnviadaEn: new Date() } : { recordatorioEnviadoEn: new Date() },
  });
  return hechas.count ? { ok: true, id } : { ok: false, error: "No encontramos esa reserva." };
}

// ─── Tablero de la mesera ───────────────────────────────────────────────────

export type ReservaEnMesa = { id: string; nombre: string; fecha: string; personas: number; llego: boolean };

/**
 * Por mesa, la reserva que importa ahora: la próxima de hoy que no ha llegado (hasta 90 min
 * después de la hora) o la que ya llegó y todavía no ha pedido.
 */
export async function reservasDelTablero(ctx: Contexto, negocioId: string, ahora = new Date()): Promise<Map<string, ReservaEnMesa>> {
  const { fin } = rangoDelDia(diaEnBogota(ahora));
  const filas = await datosDe(ctx).reserva.findMany({
    where: {
      negocioId,
      NOT: { mesaIds: { isEmpty: true } },
      OR: [
        { estado: { in: ESPERANDO }, fecha: { gte: new Date(ahora.getTime() - MINUTOS_ESPERA * 60_000), lt: fin } },
        { estado: "LLEGO", cuentaMesaId: null, llegoEn: { gte: new Date(ahora.getTime() - HORAS_SENTADOS * 3_600_000) } },
      ],
    },
    select: { id: true, nombre: true, fecha: true, personas: true, estado: true, mesaIds: true },
    orderBy: { fecha: "asc" },
  });
  const porMesa = new Map<string, ReservaEnMesa>();
  // Primero las que ya llegaron (la mesa está ocupada por ellos), luego la más próxima.
  for (const r of [...filas].sort((a, b) => Number(b.estado === "LLEGO") - Number(a.estado === "LLEGO"))) {
    for (const mesaId of r.mesaIds) {
      if (porMesa.has(mesaId)) continue;
      porMesa.set(mesaId, { id: r.id, nombre: r.nombre, fecha: r.fecha.toISOString(), personas: r.personas, llego: r.estado === "LLEGO" });
    }
  }
  return porMesa;
}

/** La reserva de esta mesa que importa ahora (para el aviso en la cuenta de la mesa). */
export async function reservaDeMesa(ctx: Contexto, negocioId: string, mesaId: string, ahora = new Date()) {
  const porMesa = await reservasDelTablero(ctx, negocioId, ahora);
  return porMesa.get(mesaId) ?? null;
}

// ─── Cuenta de la mesa y caja ───────────────────────────────────────────────

/**
 * Dentro del primer pedido de una mesa: si esa mesa tiene una reserva que ya llegó y no tiene
 * cuenta, queda ligada a esta cuenta (así la caja sabe del anticipo).
 */
export async function ligarReservaACuenta(tx: Tx, ctx: Contexto, negocioId: string, mesaId: string, cuentaId: string, ahora = new Date()) {
  const reserva = await tx.reserva.findFirst({
    where: {
      empresaId: ctx.empresaId,
      negocioId,
      estado: "LLEGO",
      cuentaMesaId: null,
      mesaIds: { has: mesaId },
      llegoEn: { gte: new Date(ahora.getTime() - HORAS_SENTADOS * 3_600_000) },
    },
    select: { id: true },
    orderBy: { llegoEn: "desc" },
  });
  if (reserva) await tx.reserva.update({ where: { id: reserva.id }, data: { cuentaMesaId: cuentaId } });
}

export type AnticipoMesa = { valor: number; nombre: string; referencia: string | null };

/** Anticipo de la reserva ligada a esta cuenta, si no se ha descontado todavía. */
export async function anticipoDeCuenta(ctx: Contexto, negocioId: string, cuentaId: string): Promise<AnticipoMesa | null> {
  const r = await datosDe(ctx).reserva.findFirst({
    where: { negocioId, cuentaMesaId: cuentaId, anticipo: { gt: 0 }, anticipoUsadoEn: null },
    select: { anticipo: true, nombre: true, referenciaAnticipo: true },
  });
  return r ? { valor: r.anticipo, nombre: r.nombre, referencia: r.referenciaAnticipo } : null;
}

/** Dentro de la venta que cobra la mesa: el anticipo queda usado (no se vuelve a ofrecer). */
export async function usarAnticipo(tx: Tx, ctx: Contexto, cuentaId: string, ventaId: string) {
  const r = await tx.reserva.findFirst({
    where: { empresaId: ctx.empresaId, cuentaMesaId: cuentaId, anticipo: { gt: 0 }, anticipoUsadoEn: null },
    select: { id: true, negocioId: true, nombre: true, anticipo: true },
  });
  if (!r) return;
  await tx.reserva.update({ where: { id: r.id }, data: { anticipoUsadoEn: new Date() } });
  await registrarAuditoria(tx, ctx, {
    negocioId: r.negocioId,
    accion: "RESERVA_ANTICIPO_COBRADO",
    entidad: "Reserva",
    entidadId: r.id,
    detalle: { nombre: r.nombre, anticipo: r.anticipo, ventaId },
  });
}

/** Para el Inicio del restaurante: reservas de hoy que siguen vigentes y cuántas personas. */
export async function reservasDeHoy(ctx: Contexto, negocioId: string, ahora = new Date()) {
  const { inicio, fin } = rangoDelDia(diaEnBogota(ahora));
  const filas = await datosDe(ctx).reserva.findMany({
    where: { negocioId, estado: { in: ACTIVAS }, fecha: { gte: inicio, lt: fin } },
    select: { personas: true, estado: true, fecha: true },
    orderBy: { fecha: "asc" },
  });
  const porLlegar = filas.filter((f) => f.estado !== "LLEGO");
  return {
    reservas: filas.length,
    personas: filas.reduce((s, f) => s + f.personas, 0),
    porLlegar: porLlegar.length,
    proxima: porLlegar.find((f) => f.fecha.getTime() >= ahora.getTime() - MINUTOS_ESPERA * 60_000)?.fecha.toISOString() ?? null,
  };
}
