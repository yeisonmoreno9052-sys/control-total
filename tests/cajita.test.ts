// La cajita aparte (ahorro que se separa del cajón) y el retiro del PAC con la comisión aparte.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { abrirCaja, verResumenDeCaja } from "@/lib/datos/caja";
import { anularMovimientoCajita, registrarMovimientoCajita, saldoCajita, verCajita } from "@/lib/datos/cajita";
import { prisma } from "@/lib/datos/cliente";
import { registrarAbono, registrarFactura } from "@/lib/datos/compras";
import { anularMovimientoCaja, registrarMovimientoCaja } from "@/lib/datos/movimientos-caja";
import { efectoEnCajon, registrarOperacionPac } from "@/lib/datos/pac";
import { diaEnBogota } from "@/lib/formato";
import { crearEscenario, type Escenario } from "./escenario";

let e: Escenario;

beforeEach(async () => {
  e = await crearEscenario();
  await prisma.negocio.update({ where: { id: e.motos.id }, data: { usaPac: true } });
});

afterAll(() => prisma.$disconnect());

const saldo = () => saldoCajita(prisma, e.ctx.admin, e.motos.id);

async function abrir(base = 100000) {
  const r = await abrirCaja(e.ctx.admin, e.motos.id, base);
  if (!r.ok) throw new Error(r.error);
  return r.id;
}

async function esperado(cajaId: string) {
  return (await verResumenDeCaja(e.ctx.admin, cajaId))!.esperado;
}

describe("cajita", () => {
  it("guardar del cajón lo descuenta del cierre; guardar plata de afuera no toca la caja", async () => {
    const caja = await abrir(700000);
    expect((await registrarMovimientoCajita(e.ctx.admin, e.motos.id, { tipo: "GUARDAR", valor: 500000, conCajon: true })).ok).toBe(true);
    expect((await registrarMovimientoCajita(e.ctx.admin, e.motos.id, { tipo: "GUARDAR", valor: 50000, conCajon: false })).ok).toBe(true);
    expect(await saldo()).toBe(550000);
    const r = await verResumenDeCaja(e.ctx.admin, caja);
    expect(r).toMatchObject({ cajitaGuardado: 500000, cajitaSacado: 0, esperado: 200000 });
  });

  it("sacar pide para qué, no deja sacar más de lo que hay y puede volver al cajón", async () => {
    const caja = await abrir(0);
    await registrarMovimientoCajita(e.ctx.admin, e.motos.id, { tipo: "GUARDAR", valor: 100000, conCajon: false });
    expect(await registrarMovimientoCajita(e.ctx.admin, e.motos.id, { tipo: "SACAR", valor: 10000, conCajon: false })).toMatchObject({ ok: false });
    expect(
      await registrarMovimientoCajita(e.ctx.admin, e.motos.id, { tipo: "SACAR", valor: 200000, conCajon: false, nota: "factura" }),
    ).toMatchObject({ ok: false, error: "En la cajita solo hay $ 100.000." });
    expect((await registrarMovimientoCajita(e.ctx.admin, e.motos.id, { tipo: "SACAR", valor: 30000, conCajon: true })).ok).toBe(true);
    expect(await saldo()).toBe(70000);
    expect(await esperado(caja)).toBe(30000);
  });

  it("egresos y pagos de facturas desde la cajita no tocan el cierre y bajan la cajita", async () => {
    const caja = await abrir(100000);
    await registrarMovimientoCajita(e.ctx.admin, e.motos.id, { tipo: "GUARDAR", valor: 300000, conCajon: false });
    const nomina = await registrarMovimientoCaja(e.ctx.admin, e.motos.id, {
      categoria: "NOMINA",
      valor: 120000,
      medio: "EFECTIVO",
      fecha: diaEnBogota(),
      desdeCaja: true,
      desdeCajita: true,
    });
    expect(nomina.ok).toBe(true);
    expect(await saldo()).toBe(180000);
    expect(await esperado(caja)).toBe(100000);

    const prov = await prisma.proveedor.create({ data: { empresaId: e.camila.id, negocioId: e.motos.id, nombre: "Tornillos SAS" } });
    const f = await registrarFactura(e.ctx.admin, e.motos.id, {
      proveedorId: prov.id,
      numero: "F-1",
      fecha: diaEnBogota(),
      lineas: [],
      pago: { tipo: "credito" },
    } as never);
    if (!f.ok) {
      // Sin líneas no se puede registrar: se crea la factura a mano para probar el abono.
      const fc = await prisma.facturaCompra.create({
        data: {
          empresaId: e.camila.id, negocioId: e.motos.id, proveedorId: prov.id, numero: "F-1", fecha: new Date(),
          total: 100000, usuarioId: e.ctx.admin.usuarioId,
        } as never,
      });
      const demas = await registrarAbono(e.ctx.admin, fc.id, { valor: 100000, medio: "EFECTIVO", desdeCaja: false, desdeCajita: true });
      expect(demas.ok).toBe(true);
    }
    expect(await saldo()).toBe(80000);
    expect(await esperado(caja)).toBe(100000);

    // Anular el egreso devuelve la plata a la cajita.
    if (nomina.ok) await anularMovimientoCaja(e.ctx.admin, nomina.id, "me equivoqué");
    expect(await saldo()).toBe(200000);

    const vista = await verCajita(e.ctx.admin, e.motos.id);
    expect(vista.saldo).toBe(200000);
    expect(vista.renglones.map((r) => r.valor).sort((a, b) => a - b)).toEqual([-120000, -100000, 300000]);
  });

  it("no deja pagar desde la cajita si no alcanza", async () => {
    await abrir();
    const r = await registrarMovimientoCaja(e.ctx.admin, e.motos.id, {
      categoria: "ARRIENDO",
      valor: 50000,
      medio: "EFECTIVO",
      fecha: diaEnBogota(),
      desdeCaja: false,
      desdeCajita: true,
    });
    expect(r).toMatchObject({ ok: false });
  });

  it("anular lo guardado no puede dejar la cajita en negativo", async () => {
    await abrir();
    const g = await registrarMovimientoCajita(e.ctx.admin, e.motos.id, { tipo: "GUARDAR", valor: 50000, conCajon: false });
    await registrarMovimientoCajita(e.ctx.admin, e.motos.id, { tipo: "SACAR", valor: 40000, conCajon: false, nota: "pago" });
    if (!g.ok) throw new Error();
    expect((await anularMovimientoCajita(e.ctx.admin, g.id, "error")).ok).toBe(false);
  });

  it("el cajero guarda plata y ve la cajita, pero no saca ni anula; el socio de la ferretería no ve la de motos", async () => {
    const g = await registrarMovimientoCajita(e.ctx.cajero, e.motos.id, { tipo: "GUARDAR", valor: 1000, conCajon: false });
    expect(g.ok).toBe(true);
    const s = await registrarMovimientoCajita(e.ctx.cajero, e.motos.id, { tipo: "SACAR", valor: 500, conCajon: false, nota: "x" });
    expect(s.ok).toBe(false);
    if (!g.ok) throw new Error();
    await expect(anularMovimientoCajita(e.ctx.cajero, g.id, "error")).rejects.toThrow();
    expect((await verCajita(e.ctx.cajero, e.motos.id)).saldo).toBeGreaterThanOrEqual(1000);
    await expect(verCajita(e.ctx.cajero, e.ferreteria.id)).rejects.toThrow();
    await expect(verCajita(e.ctx.socio, e.motos.id)).rejects.toThrow();
  });
});

describe("retiro del PAC: se entrega el valor completo y la comisión va aparte", () => {
  it("comisión en la transferencia: sale el valor; en efectivo: sale el valor y entra la comisión", () => {
    expect(efectoEnCajon({ tipo: "RETIRO", medio: "TRANSFERENCIA", valor: 200000, comision: 2000 })).toBe(-200000);
    expect(efectoEnCajon({ tipo: "RETIRO", medio: "EFECTIVO", valor: 200000, comision: 2000 })).toBe(-198000);
    expect(efectoEnCajon({ tipo: "RETIRO", medio: "TRANSFERENCIA", valor: 200000, comision: 2000, desdeCajita: true })).toBe(0);
    expect(efectoEnCajon({ tipo: "RETIRO", medio: "EFECTIVO", valor: 200000, comision: 2000, desdeCajita: true })).toBe(2000);
  });

  it("retiro desde la cajita: la cajita entrega los $200.000 y el cierre no los descuenta", async () => {
    const caja = await abrir(300000);
    await registrarMovimientoCajita(e.ctx.admin, e.motos.id, { tipo: "GUARDAR", valor: 250000, conCajon: false });
    const r = await registrarOperacionPac(e.ctx.admin, e.motos.id, {
      tipo: "RETIRO",
      valor: 200000,
      comision: 2000,
      medio: "TRANSFERENCIA",
      desdeCajita: true,
    });
    expect(r.ok).toBe(true);
    expect(await saldo()).toBe(50000);
    expect(await esperado(caja)).toBe(300000);
    const normal = await registrarOperacionPac(e.ctx.cajero, e.motos.id, {
      tipo: "RETIRO",
      valor: 100000,
      comision: 2000,
      medio: "TRANSFERENCIA",
    });
    expect(normal.ok).toBe(true);
    expect(await esperado(caja)).toBe(200000);
  });

  it("el cajero no puede sacar el retiro de la cajita", async () => {
    await abrir();
    await registrarMovimientoCajita(e.ctx.admin, e.motos.id, { tipo: "GUARDAR", valor: 250000, conCajon: false });
    const r = await registrarOperacionPac(e.ctx.cajero, e.motos.id, {
      tipo: "RETIRO",
      valor: 100000,
      comision: 2000,
      medio: "TRANSFERENCIA",
      desdeCajita: true,
    });
    expect(r.ok).toBe(false);
  });
});
