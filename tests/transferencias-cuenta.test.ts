// Transferencias por cuenta: la cajera toca a qué cuenta del negocio llegó; se guarda solo si es
// una cuenta del negocio; Caja → Transferencias y el cierre suman por cuenta; aislamiento.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { abrirCaja, resumenDeCaja } from "@/lib/datos/caja";
import { prisma } from "@/lib/datos/cliente";
import { crearProducto } from "@/lib/datos/inventario";
import { cuentasDelNegocio, guardarCuentasNegocio } from "@/lib/datos/negocios";
import { listarTransferencias, SIN_CUENTA, totalesPorCuenta } from "@/lib/datos/transferencias";
import { anularVenta, registrarVenta } from "@/lib/datos/ventas";
import { diaEnBogota } from "@/lib/formato";
import { esquemaProducto } from "@/lib/inventario/esquemas";
import { calcularPago, calcularPagoConPropina } from "@/lib/ventas/totales";
import { crearEscenario, type Escenario } from "./escenario";

const BANCOLOMBIA = "Bancolombia 009001020";
const NEQUI = "Nequi 3001234567";

let e: Escenario;
let tinto: string;
let cajaId: string;

beforeEach(async () => {
  e = await crearEscenario();
  const r = await crearProducto(
    e.ctx.admin,
    e.motos.id,
    esquemaProducto.parse({
      codigo: "T1", nombre: "Tinto", costo: "500", precioVenta: "10000", stockMinimo: "0", unidad: "UNIDAD",
      fraccionado: false, porcentajeIva: 0, condicion: "NUEVO",
    }),
    "100",
  );
  if (!r.ok) throw new Error(r.error);
  tinto = r.id;
  const g = await guardarCuentasNegocio(e.ctx.admin, e.motos.id, [
    { banco: "Bancolombia", numero: "009001020" },
    { banco: "Nequi", numero: "3001234567" },
  ]);
  expect(g.ok).toBe(true);
  const caja = await abrirCaja(e.ctx.cajero, e.motos.id, 0);
  if (!caja.ok) throw new Error("caja");
  cajaId = caja.id;
});
afterAll(() => prisma.$disconnect());

const vender = (cantidad: number, pago: Parameters<typeof registrarVenta>[2]["pago"]) =>
  registrarVenta(e.ctx.cajero, e.motos.id, { lineas: [{ productoId: tinto, cantidad: String(cantidad) }], totalEsperado: cantidad * 10000, pago });

describe("calcular el pago con cuenta", () => {
  it("la cuenta va solo en la parte por transferencia", () => {
    expect(calcularPago(30000, { forma: "transferencia", cuenta: ` ${NEQUI} ` }).pagos).toEqual([
      { medio: "TRANSFERENCIA", valor: 30000, referencia: null, cuenta: NEQUI },
    ]);
    expect(calcularPago(30000, { forma: "mixto", transferencia: 10000, recibido: 20000, cuenta: NEQUI }).pagos).toEqual([
      { medio: "EFECTIVO", valor: 20000, referencia: null, cuenta: null },
      { medio: "TRANSFERENCIA", valor: 10000, referencia: null, cuenta: NEQUI },
    ]);
    expect(calcularPago(30000, { forma: "efectivo", recibido: 30000 }).pagos[0].cuenta).toBeNull();
    expect(calcularPagoConPropina(30000, 3000, { forma: "transferencia", cuenta: NEQUI }).pagos[0]).toMatchObject({ valor: 30000, cuenta: NEQUI });
  });
});

describe("guardar a qué cuenta llegó", () => {
  it("guarda la cuenta si es del negocio; si no, queda sin cuenta (la venta igual se registra)", async () => {
    expect(await vender(1, { forma: "transferencia", cuenta: BANCOLOMBIA, referencia: "4521" })).toMatchObject({ ok: true });
    expect(await vender(2, { forma: "transferencia", cuenta: "Davivienda 999" })).toMatchObject({ ok: true });
    expect(await vender(3, { forma: "mixto", transferencia: 10000, recibido: 20000, cuenta: NEQUI })).toMatchObject({ ok: true });
    const pagos = await prisma.pagoVenta.findMany({ where: { medio: "TRANSFERENCIA" }, orderBy: { valor: "asc" } });
    expect(pagos.map((p) => [p.valor, p.cuenta, p.referencia])).toEqual([
      [10000, BANCOLOMBIA, "4521"],
      [10000, NEQUI, null],
      [20000, null, null],
    ]);
  });

  it("las cuentas se escriben en Configuración y son las mismas del catálogo", async () => {
    expect((await cuentasDelNegocio(e.ctx.admin, e.motos.id)).length).toBe(2);
    await expect(guardarCuentasNegocio(e.ctx.cajero, e.motos.id, [])).rejects.toThrow();
    const n = await prisma.negocio.findUniqueOrThrow({ where: { id: e.motos.id } });
    expect(n.catalogoCuentas).toEqual([
      { banco: "Bancolombia", numero: "009001020" },
      { banco: "Nequi", numero: "3001234567" },
    ]);
  });
});

describe("Caja → Transferencias y cierre", () => {
  it("lista por cuenta con total, sin las anuladas; el cierre suma por cuenta", async () => {
    await vender(1, { forma: "transferencia", cuenta: BANCOLOMBIA });
    await vender(2, { forma: "transferencia", cuenta: BANCOLOMBIA });
    const anulada = await vender(4, { forma: "transferencia", cuenta: NEQUI });
    await vender(1, { forma: "transferencia" });
    await vender(1, { forma: "efectivo", recibido: 10000 });
    if (!anulada.ok) throw new Error("venta");
    expect((await anularVenta(e.ctx.admin, anulada.id, "Se equivocó")).ok).toBe(true);

    const hoy = diaEnBogota();
    const filas = await listarTransferencias(e.ctx.admin, e.motos.id, hoy, hoy);
    expect(filas).toHaveLength(3);
    expect(filas[0].cajero).toBeTruthy();
    expect(totalesPorCuenta(filas, [BANCOLOMBIA, NEQUI])).toEqual([
      { cuenta: BANCOLOMBIA, total: 30000, cantidad: 2 },
      { cuenta: NEQUI, total: 0, cantidad: 0 },
      { cuenta: SIN_CUENTA, total: 10000, cantidad: 1 },
    ]);

    const r = (await resumenDeCaja(prisma, e.ctx.admin, cajaId))!;
    expect(r.transferenciasPorCuenta).toEqual([
      { cuenta: BANCOLOMBIA, valor: 30000 },
      { cuenta: SIN_CUENTA, valor: 10000 },
    ]);
  });

  it("aislamiento: otro negocio u otra empresa no ven estas transferencias; el cajero no entra", async () => {
    await vender(1, { forma: "transferencia", cuenta: BANCOLOMBIA });
    const hoy = diaEnBogota();
    await expect(listarTransferencias(e.ctx.socio, e.motos.id, hoy, hoy)).rejects.toThrow();
    await expect(listarTransferencias(e.ctx.adminOtra, e.motos.id, hoy, hoy)).rejects.toThrow();
    await expect(listarTransferencias(e.ctx.cajero, e.motos.id, hoy, hoy)).rejects.toThrow();
    expect(await listarTransferencias(e.ctx.admin, e.ferreteria.id, hoy, hoy)).toEqual([]);
  });
});
