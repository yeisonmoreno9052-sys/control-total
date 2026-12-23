// "Bajo pedido": lo agotado sigue en el catálogo si el negocio lo marcó, sin contar como
// unidades en la tienda, y la marca solo la pone quien puede editar productos de ese negocio.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { AccesoDenegado } from "@/lib/datos/alcance";
import { armarTarjetas, describirLinea, mensajePedido, UNIDADES_BAJO_PEDIDO, type FilaCatalogo } from "@/lib/catalogo/catalogo";
import { guardarConfigCatalogo } from "@/lib/datos/catalogo";
import { buscarTienda, listarCatalogo } from "@/lib/datos/catalogo-publico";
import { prisma } from "@/lib/datos/cliente";
import { guardarFichaCatalogo, obtenerFichaCatalogo } from "@/lib/datos/ficha-catalogo";
import { crearPrenda } from "@/lib/datos/prendas";
import { claveVariante } from "@/lib/inventario/prendas";
import { crearEscenario, type Escenario } from "./escenario";

let e: Escenario;
beforeEach(async () => {
  e = await crearEscenario();
});
afterAll(() => prisma.$disconnect());

const fila = (x: Partial<FilaCatalogo>): FilaCatalogo => ({
  id: "p1",
  nombre: "Shower gel - Roses",
  prendaId: "S1",
  prenda: "Shower gel",
  talla: "Roses",
  color: null,
  precioVenta: 38000,
  stock: 0,
  controlaStock: true,
  fotoEn: null,
  creadoEn: new Date("2026-01-01T00:00:00Z"),
  categoria: "Cuidado corporal",
  promo: null,
  ...x,
});

describe("tarjetas bajo pedido", () => {
  it("lo agotado sin la marca no sale; con la marca sale como bajo pedido", () => {
    expect(armarTarjetas([fila({})], "2026-12-22")).toHaveLength(0);
    const [t] = armarTarjetas([fila({ bajoPedido: true })], "2026-12-22");
    expect(t).toMatchObject({ bajoPedido: true, ultimas: false, unidades: 0 });
    expect(t.tallas).toEqual([{ talla: "Roses", disponible: true }]);
    expect(t.variantes[0]).toMatchObject({ bajoPedido: true, stock: UNIDADES_BAJO_PEDIDO });
  });

  it("mientras quede algún aroma en la tienda, la tarjeta es normal", () => {
    const [t] = armarTarjetas(
      [fila({ id: "a", bajoPedido: true }), fila({ id: "b", talla: "Mango Pop", stock: 2, bajoPedido: true })],
      "2026-12-22",
    );
    expect(t).toMatchObject({ bajoPedido: false, ultimas: true, unidades: 2 });
    expect(t.variantes.find((v) => v.id === "a")?.bajoPedido).toBe(true);
    expect(t.variantes.find((v) => v.id === "b")?.bajoPedido).toBeUndefined();
  });

  it("el mensaje de WhatsApp avisa qué va bajo pedido", () => {
    expect(describirLinea({ nombre: "Shower gel", talla: "Roses", color: null, bajoPedido: true })).toContain("(bajo pedido)");
    expect(mensajePedido("KASHLÉ", [{ nombre: "Shower gel", talla: "Roses", cantidad: 1, precio: 38000, bajoPedido: true }])).toContain("Bajo pedido");
  });
});

describe("marcar bajo pedido", () => {
  async function showerGel(stockRoses = "0") {
    const r = await crearPrenda(e.ctx.admin, e.motos.id, {
      nombre: "Shower gel 300 g",
      costo: "24.700",
      precioVenta: "38.000",
      porcentajeIva: "0",
      stockMinimo: "1",
      tallas: ["Roses", "Green Glow"],
      colores: [],
      cantidades: { [claveVariante("Roses", null)]: stockRoses, [claveVariante("Green Glow", null)]: "0" },
    });
    if (!r.ok) throw new Error(r.error);
    return prisma.producto.findMany({ where: { prendaId: r.prendaId }, orderBy: { talla: "asc" } });
  }

  it("se guarda en todos los aromas y el producto agotado vuelve a salir en la tienda", async () => {
    const [verde] = await showerGel();
    await guardarConfigCatalogo(e.ctx.admin, e.motos.id, { activo: true, slug: "kashle-prueba", whatsapp: "300 123 4567", mostrarCantidad: false });
    const t = (await buscarTienda("kashle-prueba"))!;
    expect((await listarCatalogo(t, {})).total).toBe(0);

    const r = await guardarFichaCatalogo(e.ctx.admin, verde.id, { sellos: [], detalle: "", bajoPedido: true });
    expect(r.ok).toBe(true);
    expect(await prisma.producto.count({ where: { prenda: "Shower gel 300 g", bajoPedido: true } })).toBe(2);
    expect(await obtenerFichaCatalogo(e.ctx.admin, verde.id)).toMatchObject({ bajoPedido: true });

    const lista = await listarCatalogo(t, {});
    expect(lista.total).toBe(1);
    expect(lista.tarjetas[0]).toMatchObject({ nombre: "Shower gel 300 g", bajoPedido: true });
  });

  it("ni el cajero ni otra empresa pueden marcarlo", async () => {
    const [verde] = await showerGel();
    await expect(guardarFichaCatalogo(e.ctx.cajero, verde.id, { bajoPedido: true })).rejects.toThrow(AccesoDenegado);
    const ajena = await guardarFichaCatalogo(e.ctx.adminOtra, verde.id, { bajoPedido: true });
    expect(ajena.ok).toBe(false);
    expect(await prisma.producto.count({ where: { bajoPedido: true } })).toBe(0);
  });
});
