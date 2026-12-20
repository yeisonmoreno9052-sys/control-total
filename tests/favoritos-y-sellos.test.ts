// Parte 3 de KASHLÉ: "Los favoritos" en el catálogo y sellos / beneficios por producto.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { abrirCaja } from "@/lib/datos/caja";
import { guardarConfigCatalogo } from "@/lib/datos/catalogo";
import { buscarTienda, favoritosCatalogo, obtenerTarjeta, registrarEvento } from "@/lib/datos/catalogo-publico";
import { prisma } from "@/lib/datos/cliente";
import { guardarFichaCatalogo, obtenerFichaCatalogo } from "@/lib/datos/ficha-catalogo";
import { crearProducto } from "@/lib/datos/inventario";
import { crearPrenda } from "@/lib/datos/prendas";
import { anularVenta, registrarVenta } from "@/lib/datos/ventas";
import { esquemaProducto } from "@/lib/inventario/esquemas";
import { claveVariante } from "@/lib/inventario/prendas";
import { crearEscenario, type Escenario } from "./escenario";

let e: Escenario;
beforeEach(async () => {
  e = await crearEscenario();
});
afterAll(() => prisma.$disconnect());

async function producto(codigo: string, negocioId = e.motos.id) {
  const r = await crearProducto(
    e.ctx.admin,
    negocioId,
    esquemaProducto.parse({ codigo, nombre: `Crema ${codigo}`, costo: "10000", precioVenta: "20000", stockMinimo: "0", unidad: "UNIDAD", fraccionado: false, porcentajeIva: 0, condicion: "NUEVO" }),
    "20",
  );
  if (!r.ok) throw new Error(r.error);
  return r.id;
}

const vender = (id: string, cantidad: string) =>
  registrarVenta(e.ctx.cajero, e.motos.id, { lineas: [{ productoId: id, cantidad }], totalEsperado: 20000 * Number(cantidad), pago: { forma: "transferencia" } });

async function tienda() {
  await guardarConfigCatalogo(e.ctx.admin, e.motos.id, { activo: true, slug: "kashle", whatsapp: "300 123 4567" });
  return (await buscarTienda("kashle"))!;
}

describe("Los favoritos", () => {
  it("ordena por ventas, pedidos y vistas, y no sale con menos de 3", async () => {
    const t = await tienda();
    const [a, b, c] = [await producto("A"), await producto("B"), await producto("C")];
    expect(await favoritosCatalogo(t)).toEqual([]);

    const r = await abrirCaja(e.ctx.cajero, e.motos.id, 0);
    expect(r.ok).toBe(true);
    await vender(b, "3");
    await registrarEvento(t, a, "pedido");
    expect(await favoritosCatalogo(t)).toEqual([]); // solo 2 con movimiento

    await registrarEvento(t, c, "vista");
    expect((await favoritosCatalogo(t)).map((x) => x.clave)).toEqual([b, a, c]);
  });

  it("una venta anulada no cuenta y lo agotado no sale", async () => {
    const t = await tienda();
    const [a, b, c, d] = [await producto("A"), await producto("B"), await producto("C"), await producto("D")];
    await abrirCaja(e.ctx.cajero, e.motos.id, 0);
    const v = await vender(d, "5");
    expect(v.ok).toBe(true);
    if (v.ok) await anularVenta(e.ctx.admin, v.id, "Se equivocó");
    for (const x of [a, b, c]) await registrarEvento(t, x, "vista");
    await registrarEvento(t, a, "vista");
    await prisma.producto.update({ where: { id: b }, data: { stock: 0 } });
    await registrarEvento(t, d, "vista");
    expect((await favoritosCatalogo(t)).map((x) => x.clave)).toEqual([a, c, d]);
  });
});

describe("Sellos y beneficios", () => {
  it("se guardan en todos los aromas y salen en la ficha pública", async () => {
    const t = await tienda();
    const r = await crearPrenda(e.ctx.admin, e.motos.id, {
      nombre: "Exfoliante", costo: "20.000", precioVenta: "42.000", porcentajeIva: "0", stockMinimo: "0",
      tallas: ["Kiwi", "Mango"], colores: [], cantidades: { [claveVariante("Kiwi", null)]: "3", [claveVariante("Mango", null)]: "3" },
    });
    if (!r.ok) throw new Error(r.error);
    const uno = await prisma.producto.findFirstOrThrow({ where: { prendaId: r.prendaId, talla: "Kiwi" } });

    const g = await guardarFichaCatalogo(e.ctx.admin, uno.id, { sellos: ["Vegano", "Libre de parabenos", "Vegano"], detalle: "Exfolia y suaviza." });
    expect(g.ok).toBe(true);
    expect(await obtenerFichaCatalogo(e.ctx.admin, uno.id)).toEqual({ sellos: ["Libre de parabenos", "Vegano"], detalle: "Exfolia y suaviza." });
    const todos = await prisma.producto.findMany({ where: { prendaId: r.prendaId }, select: { sellos: true } });
    expect(todos.every((x) => x.sellos.length === 2)).toBe(true);

    const tarjeta = await obtenerTarjeta(t, r.prendaId);
    expect(tarjeta?.sellos).toEqual(["Libre de parabenos", "Vegano"]);
    expect(tarjeta?.detalle).toBe("Exfolia y suaviza.");
  });

  it("rechaza sellos inventados y no deja tocar productos de otra empresa", async () => {
    const id = await producto("A");
    expect((await guardarFichaCatalogo(e.ctx.admin, id, { sellos: ["<b>Gratis</b>"], detalle: "" })).ok).toBe(false);
    expect((await guardarFichaCatalogo(e.ctx.admin, id, { sellos: [], detalle: "x".repeat(601) })).ok).toBe(false);
    expect((await guardarFichaCatalogo(e.ctx.adminOtra, id, { sellos: ["Vegano"], detalle: "" })).ok).toBe(false);
    expect((await prisma.producto.findUniqueOrThrow({ where: { id } })).sellos).toEqual([]);
  });
});
