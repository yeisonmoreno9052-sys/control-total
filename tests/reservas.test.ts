// Reservas de mesa: anotar, mesas apartadas sin choques, "Llegó" que liga la cuenta de la mesa,
// anticipo que se descuenta una sola vez al cobrar, mensajes de WhatsApp y aislamiento.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { abrirCaja } from "@/lib/datos/caja";
import { prisma } from "@/lib/datos/cliente";
import { cargarContexto, type Contexto } from "@/lib/datos/contexto";
import { crearProducto } from "@/lib/datos/inventario";
import { crearMesas, cuentaDeMesa, enviarPedido, mesaParaCaja, tableroMesas } from "@/lib/datos/mesas";
import {
  cambiarEstadoReserva,
  guardarReserva,
  marcarAvisoReserva,
  mesasParaReservar,
  reservasDeHoy,
  reservasDelDia,
  verReserva,
  type EntradaReserva,
} from "@/lib/datos/reservas";
import { registrarVenta } from "@/lib/datos/ventas";
import { diaEnBogota } from "@/lib/formato";
import { esquemaProducto } from "@/lib/inventario/esquemas";
import { sumarDias } from "@/lib/reportes/periodos";
import { enlaceWhatsApp, instanteDe, limpiarTelefono, mensajeConfirmacion, mensajeRecordatorio } from "@/lib/reservas/textos";
import { crearEscenario, type Escenario } from "./escenario";

let e: Escenario;
let mesera: Contexto;
let asado: string;
const hoy = () => diaEnBogota();

beforeEach(async () => {
  e = await crearEscenario();
  await prisma.negocio.update({ where: { id: e.motos.id }, data: { usaMesas: true, propinaPorcentaje: 10 } });
  const u = await prisma.usuario.create({ data: { empresaId: e.camila.id, usuario: "sofia", nombre: "Sofía", rol: "MESERO", hashContrasena: "x" } });
  await prisma.usuarioNegocio.create({ data: { empresaId: e.camila.id, usuarioId: u.id, negocioId: e.motos.id } });
  mesera = (await cargarContexto(u.id))!;
  const p = await crearProducto(
    e.ctx.admin,
    e.motos.id,
    esquemaProducto.parse({
      codigo: "A1", nombre: "Asado", costo: "10000", precioVenta: "30000", stockMinimo: "0", unidad: "UNIDAD",
      fraccionado: false, porcentajeIva: 0, condicion: "NUEVO",
    }),
    "50",
  );
  if (!p.ok) throw new Error(p.error);
  asado = p.id;
  for (const z of [{ zona: "Piso 1", desde: 1, hasta: 3 }, { zona: "Piso 2", desde: 4, hasta: 6 }]) {
    const r = await crearMesas(e.ctx.admin, e.motos.id, z);
    if (!r.ok) throw new Error(r.error);
  }
});
afterAll(() => prisma.$disconnect());

const mesa = async (numero: number) => (await prisma.mesa.findFirstOrThrow({ where: { negocioId: e.motos.id, numero } })).id;

async function reservar(ctx: Contexto, datos: Partial<EntradaReserva> = {}) {
  return guardarReserva(ctx, e.motos.id, {
    nombre: "Carolina Gómez",
    telefono: "300 456 7890",
    dia: sumarDias(hoy(), 1),
    hora: "14:30",
    personas: 2,
    zona: "Piso 2",
    ...datos,
  });
}

describe("anotar reservas", () => {
  it("guarda la reserva con su hora de Bogotá y aparece en el día con el resumen", async () => {
    const r = await reservar(mesera, { mesaIds: [await mesa(5)], anticipo: 50000, referenciaAnticipo: "Nequi 123" });
    expect(r.ok).toBe(true);
    const fila = await prisma.reserva.findFirstOrThrow({});
    expect(fila.fecha.toISOString()).toBe(instanteDe(sumarDias(hoy(), 1), "14:30").toISOString());
    expect(fila).toMatchObject({ telefono: "3004567890", estado: "PENDIENTE", anticipo: 50000, empresaId: e.camila.id, creadoPorId: mesera.usuarioId });
    const dia = await reservasDelDia(mesera, e.motos.id, sumarDias(hoy(), 1));
    expect(dia.resumen).toEqual({ reservas: 1, personas: 2, anticipos: 50000 });
    expect(dia.reservas[0]).toMatchObject({ hora: "14:30", mesas: [{ numero: 5 }], zona: "Piso 2" });
    expect(dia.semana.find((s) => s.dia === sumarDias(hoy(), 1))?.cuantas).toBe(1);
    expect(dia.zonas).toEqual(["Piso 1", "Piso 2"]);
  });

  it("valida nombre, personas, celular y que el día no haya pasado", async () => {
    expect(await reservar(mesera, { nombre: "" })).toMatchObject({ ok: false, campos: { nombre: expect.any(String) } });
    expect(await reservar(mesera, { personas: 0 })).toMatchObject({ ok: false });
    expect(await reservar(mesera, { telefono: "12" })).toMatchObject({ ok: false, campos: { telefono: expect.any(String) } });
    expect(await reservar(mesera, { dia: sumarDias(hoy(), -1) })).toMatchObject({ ok: false, error: "Ese día ya pasó." });
    expect(await reservar(mesera, { hora: "25:00" })).toMatchObject({ ok: false });
    // Hoy sí, aunque la hora ya haya pasado (se anota al cliente que llegó de una).
    expect(await reservar(mesera, { dia: hoy(), hora: "00:00" })).toMatchObject({ ok: true });
  });

  it("no deja apartar la misma mesa dos veces a menos de 2 horas, pero sí más tarde", async () => {
    const m5 = await mesa(5);
    expect((await reservar(mesera, { mesaIds: [m5] })).ok).toBe(true);
    const choque = await reservar(e.ctx.cajero, { nombre: "Julián", hora: "15:30", mesaIds: [m5, await mesa(6)] });
    expect(choque).toMatchObject({ ok: false, error: expect.stringContaining("La mesa 5 ya está reservada para Carolina Gómez") });
    expect((await reservar(e.ctx.cajero, { nombre: "Julián", hora: "17:00", mesaIds: [m5] })).ok).toBe(true);
    // La pantalla de escoger mesa muestra cuál está apartada a esa hora.
    const mesas = await mesasParaReservar(mesera, e.motos.id, sumarDias(hoy(), 1), "15:00", null);
    expect(mesas.find((m) => m.numero === 5)?.apartadaPor).toMatch(/Carolina Gómez · 14:30|Julián · 17:00/);
    expect(mesas.find((m) => m.numero === 6)?.apartadaPor).toBeNull();
  });

  it("una reserva cancelada suelta la mesa, y al editar no choca consigo misma", async () => {
    const m4 = await mesa(4);
    const r = await reservar(mesera, { mesaIds: [m4] });
    if (!r.ok) throw new Error(r.error);
    expect(await guardarReserva(mesera, e.motos.id, { nombre: "Carolina G.", dia: sumarDias(hoy(), 1), hora: "15:00", personas: 3, mesaIds: [m4] }, r.id)).toMatchObject({ ok: true });
    expect((await verReserva(mesera, e.motos.id, r.id))).toMatchObject({ nombre: "Carolina G.", personas: 3, hora: "15:00" });
    expect(await cambiarEstadoReserva(mesera, e.motos.id, r.id, "CANCELADA")).toMatchObject({ ok: true });
    expect((await reservar(e.ctx.cajero, { nombre: "Otro", hora: "15:00", mesaIds: [m4] })).ok).toBe(true);
    // Cancelada ya no se edita.
    expect(await guardarReserva(mesera, e.motos.id, { nombre: "X", dia: sumarDias(hoy(), 1), hora: "15:00", personas: 2 }, r.id)).toMatchObject({ ok: false });
  });

  it("cancelar con anticipo queda en auditoría; avisos de WhatsApp quedan marcados", async () => {
    const r = await reservar(mesera, { anticipo: 80000 });
    if (!r.ok) throw new Error(r.error);
    expect(await marcarAvisoReserva(mesera, e.motos.id, r.id, "confirmacion")).toMatchObject({ ok: true });
    expect((await verReserva(mesera, e.motos.id, r.id))?.confirmacionEnviada).toBe(true);
    await cambiarEstadoReserva(mesera, e.motos.id, r.id, "CANCELADA");
    const aud = await prisma.auditoria.findFirstOrThrow({ where: { accion: "RESERVA_CANCELADA" } });
    expect(aud.detalle).toMatchObject({ nombre: "Carolina Gómez", anticipo: 80000 });
  });
});

describe("la reserva en las mesas y en la caja", () => {
  it("el tablero muestra la mesa reservada; al llegar y pedir, la cuenta queda ligada y la caja descuenta el anticipo una vez", async () => {
    const m5 = await mesa(5);
    const ahora = new Date();
    const hora = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hour12: false }).format(ahora);
    const r = await reservar(mesera, { dia: hoy(), hora, mesaIds: [m5], anticipo: 40000 });
    if (!r.ok) throw new Error(r.error);
    let tablero = await tableroMesas(mesera, e.motos.id);
    expect(tablero.find((m) => m.numero === 5)?.reserva).toMatchObject({ id: r.id, nombre: "Carolina Gómez", llego: false });
    expect(tablero.find((m) => m.numero === 4)?.reserva).toBeNull();
    expect(await reservasDeHoy(mesera, e.motos.id)).toMatchObject({ reservas: 1, personas: 2, porLlegar: 1 });

    expect(await cambiarEstadoReserva(mesera, e.motos.id, r.id, "LLEGO")).toMatchObject({ ok: true });
    tablero = await tableroMesas(mesera, e.motos.id);
    expect(tablero.find((m) => m.numero === 5)?.reserva).toMatchObject({ llego: true });

    await enviarPedido(mesera, m5, [{ productoId: asado, cantidad: "2" }]);
    const cuenta = (await cuentaDeMesa(mesera, m5))!.cuenta!;
    expect((await prisma.reserva.findUniqueOrThrow({ where: { id: r.id } })).cuentaMesaId).toBe(cuenta.id);
    // Con la cuenta abierta, la reserva ya no sale como "sin pedir".
    expect((await tableroMesas(mesera, e.motos.id)).find((m) => m.numero === 5)?.reserva).toBeNull();

    const caja = await abrirCaja(e.ctx.cajero, e.motos.id, 0);
    if (!caja.ok) throw new Error(caja.error);
    expect((await mesaParaCaja(e.ctx.cajero, e.motos.id, cuenta.id))?.anticipo).toEqual({ valor: 40000, nombre: "Carolina Gómez", referencia: null });
    const venta = await registrarVenta(e.ctx.cajero, e.motos.id, {
      lineas: [{ productoId: asado, cantidad: "1" }],
      totalEsperado: 30000,
      pago: { forma: "transferencia" },
      cuentaMesaId: cuenta.id,
    });
    expect(venta.ok).toBe(true);
    // Lo que quedó en la mesa se cobra sin volver a ofrecer el anticipo.
    expect((await mesaParaCaja(e.ctx.cajero, e.motos.id, cuenta.id))?.anticipo).toBeNull();
    expect((await prisma.reserva.findUniqueOrThrow({ where: { id: r.id } })).anticipoUsadoEn).not.toBeNull();
    expect(await prisma.auditoria.count({ where: { accion: "RESERVA_ANTICIPO_COBRADO" } })).toBe(1);
    expect(await cambiarEstadoReserva(mesera, e.motos.id, r.id, "CANCELADA")).toMatchObject({ ok: false });
  });

  it("si ya habían pedido antes de tocar Llegó, la cuenta abierta se liga al marcarla", async () => {
    const m4 = await mesa(4);
    const r = await reservar(mesera, { dia: hoy(), hora: "23:30", mesaIds: [m4], anticipo: 20000 });
    if (!r.ok) throw new Error(r.error);
    await enviarPedido(mesera, m4, [{ productoId: asado, cantidad: "1" }]);
    const cuenta = (await cuentaDeMesa(mesera, m4))!.cuenta!;
    expect((await mesaParaCaja(e.ctx.admin, e.motos.id, cuenta.id))?.anticipo).toBeNull();
    await cambiarEstadoReserva(mesera, e.motos.id, r.id, "LLEGO");
    expect((await mesaParaCaja(e.ctx.admin, e.motos.id, cuenta.id))?.anticipo?.valor).toBe(20000);
  });
});

describe("mensajes de WhatsApp", () => {
  it("arma la confirmación y el recordatorio con el día, la hora y las mesas", () => {
    const fecha = instanteDe("2027-01-02", "14:30");
    const datos = { nombre: "Carolina Gómez", fecha, personas: 2, zona: "Piso 2", mesas: [45], anticipo: 50000, local: "La Eterna Primavera" };
    const texto = mensajeConfirmacion(datos);
    expect(texto).toContain("¡Hola Carolina! Tu reserva en La Eterna Primavera quedó lista");
    expect(texto).toContain("Sábado 2 de enero, 2:30");
    expect(texto).toContain("2 personas · Piso 2, mesa 45");
    expect(texto).toContain("$ 50.000");
    expect(mensajeRecordatorio(datos, "2027-01-01")).toContain("de mañana sábado a las 2:30");
    expect(mensajeRecordatorio(datos, "2027-01-02")).toContain("de hoy a las 2:30");
    expect(enlaceWhatsApp("3004567890", "hola mundo")).toBe("https://wa.me/573004567890?text=hola%20mundo");
    expect(limpiarTelefono(" 300-456 7890 ")).toBe("3004567890");
    expect(limpiarTelefono("")).toBeNull();
  });
});

describe("aislamiento", () => {
  it("otra empresa y el socio de otro local no ven ni tocan las reservas", async () => {
    const r = await reservar(mesera, { mesaIds: [await mesa(5)] });
    if (!r.ok) throw new Error(r.error);
    await expect(reservasDelDia(e.ctx.adminOtra, e.motos.id, sumarDias(hoy(), 1))).rejects.toThrow();
    await expect(reservasDelDia(e.ctx.socio, e.motos.id, sumarDias(hoy(), 1))).rejects.toThrow();
    await expect(cambiarEstadoReserva(e.ctx.adminOtra, e.motos.id, r.id, "CANCELADA")).rejects.toThrow();
    await expect(guardarReserva(e.ctx.adminOtra, e.motos.id, { nombre: "X", dia: hoy(), hora: "12:00", personas: 2 })).rejects.toThrow();
    // Desde su propio local, otra empresa tampoco encuentra la reserva por su id.
    await prisma.negocio.update({ where: { id: e.tiendaOtra.id }, data: { usaMesas: true } });
    expect(await cambiarEstadoReserva(e.ctx.adminOtra, e.tiendaOtra.id, r.id, "CANCELADA")).toMatchObject({ ok: false });
    expect(await verReserva(e.ctx.adminOtra, e.tiendaOtra.id, r.id)).toBeNull();
    expect((await prisma.reserva.findUniqueOrThrow({ where: { id: r.id } })).estado).toBe("PENDIENTE");
  });
});
