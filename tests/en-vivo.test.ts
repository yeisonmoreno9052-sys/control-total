// Panel en vivo del dueño: la jornada (5 a. m. a 5 a. m.), la gráfica acumulada, las cifras del día
// sin ventas anuladas, lo último que pasó y el aislamiento (cajero, otro negocio, otra empresa).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { abrirCaja } from "@/lib/datos/caja";
import { prisma } from "@/lib/datos/cliente";
import { acumuladoPorHora, inicioJornada, panelEnVivo } from "@/lib/datos/en-vivo";
import { crearProducto } from "@/lib/datos/inventario";
import { guardarCuentasNegocio } from "@/lib/datos/negocios";
import { anularVenta, registrarVenta } from "@/lib/datos/ventas";
import { esquemaProducto } from "@/lib/inventario/esquemas";
import { crearEscenario, type Escenario } from "./escenario";

describe("la jornada", () => {
  it("va de 5 a. m. a 5 a. m.: la 1 de la mañana todavía es la noche anterior", () => {
    expect(inicioJornada(new Date("2026-12-30T20:47:00-05:00")).toISOString()).toBe("2026-12-30T10:00:00.000Z");
    expect(inicioJornada(new Date("2026-12-31T01:30:00-05:00")).toISOString()).toBe("2026-12-30T10:00:00.000Z");
    expect(inicioJornada(new Date("2026-12-31T05:00:00-05:00")).toISOString()).toBe("2026-12-31T10:00:00.000Z");
  });

  it("acumula hora por hora: hoy hasta ahora y la semana pasada completa", () => {
    const inicio = new Date("2026-12-30T05:00:00-05:00");
    const ahora = new Date("2026-12-30T17:30:00-05:00");
    const v = (h: string, total: number, dias = 0) => ({ creadoEn: new Date(new Date(`2026-12-30T${h}:00-05:00`).getTime() - dias * 86_400_000), total });
    const g = acumuladoPorHora(inicio, ahora, [v("15:10", 10000), v("16:20", 5000)], [v("15:30", 8000, 7), v("19:10", 20000, 7)]);
    expect(g.horas.map((h) => h.hora)).toEqual([15, 16, 17, 18, 19, 20]);
    expect(g.horas.map((h) => h.hoy)).toEqual([0, 10000, 15000, null, null, null]);
    expect(g.horas.map((h) => h.pasada)).toEqual([0, 8000, 8000, 8000, 8000, 28000]);
    expect(g.ahora).toEqual({ posicion: 2.5, valor: 15000 });
  });
});

describe("las cifras del día", () => {
  let e: Escenario;
  let tinto: string;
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
    await guardarCuentasNegocio(e.ctx.admin, e.motos.id, [{ banco: "Nequi", numero: "300" }]);
    await abrirCaja(e.ctx.cajero, e.motos.id, 0);
  });
  afterAll(() => prisma.$disconnect());

  const vender = (n: number, pago: Parameters<typeof registrarVenta>[2]["pago"]) =>
    registrarVenta(e.ctx.cajero, e.motos.id, { lineas: [{ productoId: tinto, cantidad: String(n) }], totalEsperado: n * 10000, pago });

  it("suma lo vendido sin anuladas, lo más vendido, la plata por medio y lo último que pasó", async () => {
    await vender(2, { forma: "efectivo", recibido: 20000 });
    await vender(1, { forma: "transferencia", cuenta: "Nequi 300" });
    const anulada = await vender(3, { forma: "efectivo", recibido: 30000 });
    if (!anulada.ok) throw new Error("venta");
    await anularVenta(e.ctx.admin, anulada.id, "Error");

    const p = await panelEnVivo(e.ctx.admin, e.motos.id);
    expect(p).toMatchObject({ vendido: 30000, ventas: 2, promedio: 15000, mesas: null, cocina: null });
    expect(p.masVendidos).toEqual([{ nombre: "Tinto", cantidad: 3 }]);
    expect(p.plata).toEqual([
      { nombre: "Efectivo", valor: 20000, efectivo: true },
      { nombre: "Nequi 300", valor: 10000, efectivo: false },
    ]);
    expect(p.eventos[0]).toMatchObject({ tipo: "anulada", valor: -30000 });
    expect(p.eventos.filter((x) => x.tipo === "pago")).toHaveLength(3);
    expect(p.grafica.ahora.valor).toBe(30000);
  });

  it("solo para quien gestiona el negocio: ni el cajero, ni otro negocio, ni otra empresa", async () => {
    await vender(1, { forma: "efectivo", recibido: 10000 });
    await expect(panelEnVivo(e.ctx.cajero, e.motos.id)).rejects.toThrow();
    await expect(panelEnVivo(e.ctx.socio, e.motos.id)).rejects.toThrow();
    await expect(panelEnVivo(e.ctx.adminOtra, e.motos.id)).rejects.toThrow();
    expect((await panelEnVivo(e.ctx.admin, e.ferreteria.id)).vendido).toBe(0);
  });
});
