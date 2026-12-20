// Kits (KASHLÉ): se venden con su precio y descuentan el stock de lo que traen.
// Al anular o devolver, el stock vuelve a lo que traía el kit cuando se vendió.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { abrirCaja } from "@/lib/datos/caja";
import { guardarConfigCatalogo } from "@/lib/datos/catalogo";
import { buscarTienda, contenidoKit, listarCatalogo } from "@/lib/datos/catalogo-publico";
import { prisma } from "@/lib/datos/cliente";
import { actualizarProducto, crearProducto } from "@/lib/datos/inventario";
import { buscarParaKit, crearKit, guardarComponentesKit, kitsDisponibles, obtenerKit } from "@/lib/datos/kits";
import { anularVenta, registrarDevolucion, registrarVenta } from "@/lib/datos/ventas";
import { esquemaProducto } from "@/lib/inventario/esquemas";
import { crearEscenario, type Escenario } from "./escenario";

let e: Escenario;
beforeEach(async () => {
  e = await crearEscenario();
});
afterAll(() => prisma.$disconnect());

async function producto(codigo: string, stock: string, costo = "10000", negocioId = e.motos.id, ctx = e.ctx.admin) {
  const r = await crearProducto(
    ctx,
    negocioId,
    esquemaProducto.parse({ codigo, nombre: `Producto ${codigo}`, costo, precioVenta: "30000", stockMinimo: "0", unidad: "UNIDAD", fraccionado: false, porcentajeIva: 0, condicion: "NUEVO" }),
    stock,
  );
  if (!r.ok) throw new Error(r.error);
  return r.id;
}

const stock = async (id: string) => Number((await prisma.producto.findUniqueOrThrow({ where: { id } })).stock);

async function kitRegalo() {
  const splash = await producto("SPL", "10", "12000");
  const butter = await producto("BUT", "4", "9000");
  const r = await crearKit(e.ctx.admin, e.motos.id, {
    nombre: "Kit regalo",
    precioVenta: "110.000",
    componentes: [
      { productoId: splash, cantidad: "2" },
      { productoId: butter, cantidad: "1" },
    ],
  });
  if (!r.ok) throw new Error(r.error);
  return { kit: r.id, splash, butter };
}

const vender = (id: string, cantidad: string, total: number) =>
  registrarVenta(e.ctx.cajero, e.motos.id, { lineas: [{ productoId: id, cantidad }], totalEsperado: total, pago: { forma: "transferencia" } });

describe("Kits", () => {
  it("se crea sin stock propio y dice cuántos se pueden armar", async () => {
    const { kit } = await kitRegalo();
    const p = await prisma.producto.findUniqueOrThrow({ where: { id: kit } });
    expect(p).toMatchObject({ esKit: true, controlaStock: false, codigo: "KIT-001", precioVenta: 110000 });
    const v = await obtenerKit(e.ctx.admin, kit);
    expect(v?.componentes.map((c) => c.cantidad)).toEqual(["1", "2"]);
    expect(v?.disponibles).toBe(4); // 10 splash / 2 = 5; 4 butter / 1 = 4
    expect(kitsDisponibles([{ cantidad: "1", stock: "0", controlaStock: false }])).toBeNull();
  });

  it("al venderlo descuenta lo que trae, guarda su costo y al anular lo devuelve", async () => {
    const { kit, splash, butter } = await kitRegalo();
    await abrirCaja(e.ctx.cajero, e.motos.id, 0);
    const v = await vender(kit, "2", 220000);
    expect(v.ok).toBe(true);
    expect([await stock(splash), await stock(butter), await stock(kit)]).toEqual([6, 2, 0]);
    const d = await prisma.detalleVenta.findFirstOrThrow({ where: { productoId: kit } });
    expect(d.costoUnitario).toBe(2 * 12000 + 9000);
    expect(d.componentes).toEqual([
      { productoId: [splash, butter].sort()[0], cantidad: expect.any(String) },
      { productoId: [splash, butter].sort()[1], cantidad: expect.any(String) },
    ]);

    // Cambiar el kit después no cambia lo que se devuelve.
    await guardarComponentesKit(e.ctx.admin, kit, [{ productoId: splash, cantidad: "1" }]);
    if (v.ok) expect((await anularVenta(e.ctx.admin, v.id, "Error de cobro")).ok).toBe(true);
    expect([await stock(splash), await stock(butter)]).toEqual([10, 4]);
  });

  it("no se vende si falta algo de lo que trae", async () => {
    const { kit } = await kitRegalo();
    await abrirCaja(e.ctx.cajero, e.motos.id, 0);
    const r = await vender(kit, "5", 550000);
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.error).toMatch(/Producto BUT/);
  });

  it("la devolución parcial de kits devuelve su parte", async () => {
    const { kit, splash, butter } = await kitRegalo();
    await abrirCaja(e.ctx.cajero, e.motos.id, 0);
    const v = await vender(kit, "3", 330000);
    if (!v.ok) throw new Error(v.error);
    const d = await prisma.detalleVenta.findFirstOrThrow({ where: { ventaId: v.id } });
    const r = await registrarDevolucion(e.ctx.cajero, v.id, { lineas: [{ detalleVentaId: d.id, cantidad: "1" }], motivo: "No le gustó", medio: "EFECTIVO" });
    expect(r.ok).toBe(true);
    expect([await stock(splash), await stock(butter)]).toEqual([10 - 6 + 2, 4 - 3 + 1]);
  });

  it("editar el kit no le vuelve a prender el stock", async () => {
    const { kit } = await kitRegalo();
    const r = await actualizarProducto(
      e.ctx.admin,
      kit,
      esquemaProducto.parse({ codigo: "KIT-001", nombre: "Kit regalo navidad", costo: "0", precioVenta: "120000", stockMinimo: "0", unidad: "UNIDAD", fraccionado: false, porcentajeIva: 0, condicion: "NUEVO", controlaStock: true }),
    );
    expect(r.ok).toBe(true);
    expect((await prisma.producto.findUniqueOrThrow({ where: { id: kit } })).controlaStock).toBe(false);
  });

  it("revisa lo que trae: nada de otros kits, de sí mismo, de otro local ni decimales en unidades", async () => {
    const { kit, splash } = await kitRegalo();
    const otroKit = await crearKit(e.ctx.admin, e.motos.id, { nombre: "Mini", precioVenta: "40000", componentes: [{ productoId: splash, cantidad: "1" }] });
    expect(otroKit.ok).toBe(true);
    const deFerreteria = await producto("FER", "5", "1000", e.ferreteria.id);
    const malos = [
      [],
      [{ productoId: kit, cantidad: "1" }],
      [{ productoId: otroKit.ok ? otroKit.id : "", cantidad: "1" }],
      [{ productoId: deFerreteria, cantidad: "1" }],
      [{ productoId: splash, cantidad: "1,5" }],
      [{ productoId: splash, cantidad: "0" }],
    ];
    for (const m of malos) expect((await guardarComponentesKit(e.ctx.admin, kit, m)).ok).toBe(false);
    expect((await buscarParaKit(e.ctx.admin, e.motos.id, "")).map((p) => p.codigo)).not.toContain("KIT-001");
  });

  it("otra empresa y el socio de otro local no lo tocan", async () => {
    const { kit, splash } = await kitRegalo();
    expect((await guardarComponentesKit(e.ctx.adminOtra, kit, [{ productoId: splash, cantidad: "1" }])).ok).toBe(false);
    expect(await obtenerKit(e.ctx.socio, kit)).toBeNull();
    await expect(buscarParaKit(e.ctx.adminOtra, e.motos.id, "")).rejects.toThrow();
  });

  it("en el catálogo sale solo si hay de todo lo que trae", async () => {
    const { kit, butter } = await kitRegalo();
    await guardarConfigCatalogo(e.ctx.admin, e.motos.id, { activo: true, slug: "kashle", whatsapp: "300 123 4567" });
    const tienda = (await buscarTienda("kashle"))!;
    expect((await listarCatalogo(tienda, {})).tarjetas.map((t) => t.clave)).toContain(kit);
    expect(await contenidoKit(tienda, kit)).toEqual([
      { nombre: "Producto BUT", cantidad: 1 },
      { nombre: "Producto SPL", cantidad: 2 },
    ]);
    await prisma.producto.update({ where: { id: butter }, data: { stock: 0 } });
    expect((await listarCatalogo(tienda, {})).tarjetas.map((t) => t.clave)).not.toContain(kit);
  });
});
