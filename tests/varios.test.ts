// "Varios": lo que se vende sin inventario (tornillos sueltos, cositas de segunda).
// Sale como venta (recibo, cierre, reportes), no mueve inventario y no aparece en listas.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { abrirCaja } from "@/lib/datos/caja";
import { prisma } from "@/lib/datos/cliente";
import { buscarParaVenta, buscarProductos } from "@/lib/datos/productos";
import { resumenVentas } from "@/lib/datos/reportes";
import { productoVarios } from "@/lib/datos/varios";
import { anularVenta, registrarVenta, type EntradaVenta } from "@/lib/datos/ventas";
import { subirVentaSinConexion } from "@/lib/datos/ventas-sin-conexion";
import { diaEnBogota } from "@/lib/formato";
import { crearEscenario, type Escenario } from "./escenario";

let e: Escenario;

beforeEach(async () => {
  e = await crearEscenario();
});

afterAll(() => prisma.$disconnect());

function venta(lineas: EntradaVenta["lineas"], total: number): EntradaVenta {
  return { lineas, totalEsperado: total, pago: { forma: "efectivo", recibido: total } };
}

describe("venta de Varios", () => {
  it("el cajero vende tornillos sin inventario y queda como venta con la nota", async () => {
    const varios = await productoVarios(e.ctx.cajero, e.motos.id);
    await abrirCaja(e.ctx.cajero, e.motos.id, 0);
    const r = await registrarVenta(
      e.ctx.cajero,
      e.motos.id,
      venta(
        [
          { productoId: varios.id, cantidad: "1", descripcion: "  tornillos  ", precio: 3000 },
          { productoId: varios.id, cantidad: "2", descripcion: "arandelas", precio: 500 },
        ],
        4000,
      ),
    );
    expect(r).toMatchObject({ ok: true, total: 4000, consecutivo: 1 });
    if (!r.ok) return;

    const detalles = await prisma.detalleVenta.findMany({ where: { ventaId: r.id }, orderBy: { total: "desc" } });
    expect(detalles.map((d) => [d.nombre, d.precioUnitario, d.costoUnitario, d.total])).toEqual([
      ["Varios: tornillos", 3000, 0, 3000],
      ["Varios: arandelas", 500, 0, 1000],
    ]);
    expect(await prisma.movimientoInventario.count({ where: { productoId: varios.id } })).toBe(0);

    const hoy = diaEnBogota();
    const resumen = await resumenVentas(e.ctx.admin, [e.motos.id], hoy, hoy);
    expect(resumen).toMatchObject({ ventas: 1, totalVendido: 4000 });

    expect((await anularVenta(e.ctx.cajero, r.id, "se equivocó")).ok).toBe(true);
  });

  it("pide qué fue y el valor", async () => {
    const varios = await productoVarios(e.ctx.cajero, e.motos.id);
    await abrirCaja(e.ctx.cajero, e.motos.id, 0);
    const sinNota = await registrarVenta(e.ctx.cajero, e.motos.id, venta([{ productoId: varios.id, cantidad: "1", precio: 3000 }], 3000));
    expect(sinNota).toMatchObject({ ok: false, error: "Varios: Escribe qué vendiste, por ejemplo: tornillos." });
    const sinValor = await registrarVenta(
      e.ctx.cajero,
      e.motos.id,
      venta([{ productoId: varios.id, cantidad: "1", descripcion: "tornillos" }], 0),
    );
    expect(sinValor).toMatchObject({ ok: false, error: "Varios: Escribe el valor." });
  });

  it("a un producto normal no se le puede cambiar el precio con la nota", async () => {
    const r0 = await prisma.producto.create({
      data: { empresaId: e.camila.id, negocioId: e.motos.id, codigo: "P1", nombre: "Bujía", precioVenta: 10000, stock: 5 },
    });
    await abrirCaja(e.ctx.cajero, e.motos.id, 0);
    const r = await registrarVenta(
      e.ctx.cajero,
      e.motos.id,
      venta([{ productoId: r0.id, cantidad: "1", descripcion: "barata", precio: 1 }], 1),
    );
    expect(r).toMatchObject({ ok: false });
  });

  it("hay un solo Varios por negocio, escondido de inventario y búsquedas", async () => {
    const a = await productoVarios(e.ctx.admin, e.motos.id);
    const [b, c] = await Promise.all([productoVarios(e.ctx.cajero, e.motos.id), productoVarios(e.ctx.admin, e.motos.id)]);
    expect(new Set([a.id, b.id, c.id]).size).toBe(1);
    const otro = await productoVarios(e.ctx.admin, e.ferreteria.id);
    expect(otro.id).not.toBe(a.id);

    expect((await buscarProductos(e.ctx.admin, e.motos.id, { q: "varios" })).productos).toHaveLength(0);
    expect(await buscarParaVenta(e.ctx.admin, e.motos.id, "varios")).toEqual({ exacto: null, resultados: [] });
    expect((await buscarParaVenta(e.ctx.admin, e.motos.id, a.codigo)).exacto).toBeNull();
  });

  it("el cajero de motos no puede usar el Varios de la ferretería", async () => {
    await expect(productoVarios(e.ctx.cajero, e.ferreteria.id)).rejects.toThrow();
  });

  it("sin internet también se sube con su nota", async () => {
    const varios = await productoVarios(e.ctx.cajero, e.motos.id);
    await abrirCaja(e.ctx.cajero, e.motos.id, 0);
    const r = await subirVentaSinConexion(e.ctx.cajero, e.motos.id, {
      idLocal: `local-varios-${Date.now()}`,
      numeroProvisional: "P-0001",
      creadaEn: new Date().toISOString(),
      lineas: [{ productoId: varios.id, cantidad: "1", precioUnitario: 2500, porcentajeIva: 0, descripcion: "tuercas" }],
      pago: { forma: "efectivo", recibido: 2500 },
      total: 2500,
    });
    expect(r).toMatchObject({ ok: true, nota: null });
    if (!r.ok) return;
    const d = await prisma.detalleVenta.findFirstOrThrow({ where: { ventaId: r.id } });
    expect(d).toMatchObject({ nombre: "Varios: tuercas", precioUnitario: 2500 });
  });
});
