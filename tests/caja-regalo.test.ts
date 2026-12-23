// "Arma tu caja de regalo": descuento por cantidad (3 = 0 %, 4 = 5 %, 5 = 7 %, 6 a 8 = 10 %), solo si el local
// la tiene prendida, de 3 a 8 productos, precio calculado en el servidor y descuento en la caja.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ahorroRegalo, bloqueRegalo, cierreConRegalo, conDescuento, descuentoRegalo, leerRegalo } from "@/lib/catalogo/regalo";
import { leerLineas } from "@/lib/catalogo/pedidos";
import { guardarConfigCatalogo, obtenerConfigCatalogo } from "@/lib/datos/catalogo";
import { buscarTienda, productosRegalo } from "@/lib/datos/catalogo-publico";
import { prisma } from "@/lib/datos/cliente";
import { crearProducto } from "@/lib/datos/inventario";
import { crearPedido, listarPedidos, pedidoParaCaja, tarjetaRegalo } from "@/lib/datos/pedidos";
import { esquemaProducto } from "@/lib/inventario/esquemas";
import { crearEscenario, type Escenario } from "./escenario";

let e: Escenario;
beforeEach(async () => {
  e = await crearEscenario();
});
afterAll(() => prisma.$disconnect());

async function crear(codigo: string, precio: number, stock = "5") {
  const r = await crearProducto(
    e.ctx.admin,
    e.motos.id,
    esquemaProducto.parse({
      codigo,
      nombre: `Exfoliante ${codigo}`,
      costo: "20000",
      precioVenta: String(precio),
      stockMinimo: "0",
      unidad: "UNIDAD",
      fraccionado: false,
      porcentajeIva: 0,
      condicion: "NUEVO",
    }),
    stock,
  );
  if (!r.ok) throw new Error(r.error);
  return r.id;
}

async function tienda(cajaRegalo = true) {
  const r = await guardarConfigCatalogo(e.ctx.admin, e.motos.id, {
    activo: true,
    slug: "kashle-prueba",
    whatsapp: "300 123 4567",
    mostrarCantidad: false,
    cajaRegalo,
  });
  if (!r.ok) throw new Error(r.error);
  const t = await buscarTienda("kashle-prueba");
  if (!t) throw new Error("sin tienda");
  return t;
}

const tarjeta = { para: "Mamá", de: "Laura", mensaje: "Feliz cumpleaños", sinPrecio: true, fecha: "2026-12-24" };

describe("cuentas de la caja de regalo", () => {
  it("no da descuento con 3, 5 % con 4, 7 % con 5, 10 % de 6 a 8 y nada fuera de ese rango", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map(descuentoRegalo)).toEqual([0, 0, 0, 5, 7, 10, 10, 10, 0]);
    expect(conDescuento(42000, 10)).toBe(37800);
    expect(conDescuento(29000, 15)).toBe(24650);
    expect(ahorroRegalo([{ precio: 42000, cantidad: 2 }, { precio: 26000, cantidad: 1 }], 10)).toBe(11000);
  });

  it("arma el mensaje de WhatsApp con la tarjeta y la pregunta si no hay entrega", () => {
    const r = { ...tarjeta, descuento: 15 };
    const lineas = bloqueRegalo(r, 18000);
    expect(lineas[0]).toContain("15% de descuento");
    expect(lineas[0]).toContain("$ 18.000");
    expect(lineas.join("\n")).toContain("Para: *Mamá*");
    expect(lineas.join("\n")).toContain("24/12/2026");
    expect(lineas.join("\n")).toContain("sin precios");
    expect(cierreConRegalo(r, 0, []).at(-1)).toBe("¿Está todo disponible?");
    expect(cierreConRegalo(r, 0, ["🏬 *Entrega:* recoger"]).at(-1)).toBe("🏬 *Entrega:* recoger");
  });

  it("no confía en lo guardado si viene dañado", () => {
    expect(leerRegalo(null)).toBeNull();
    expect(leerRegalo({ fecha: "mañana" })).toBeNull();
    expect(leerRegalo({ ...tarjeta, descuento: 10 })).toMatchObject({ para: "Mamá", descuento: 10 });
  });
});

describe("pedir la caja desde el catálogo", () => {
  it("guarda el pedido con el descuento calculado en el servidor", async () => {
    const a = await crear("A", 42000);
    const b = await crear("B", 29000);
    const c = await crear("C", 26000);
    const t = await tienda();
    const r = await crearPedido(t, {
      lineas: [
        { productoId: a, cantidad: 2 },
        { productoId: b, cantidad: 1 },
        { productoId: c, cantidad: 1 },
      ],
      cliente: "Sara",
      regalo: tarjeta,
    });
    // 4 productos: 5 %. 42.000 → 39.900 (x2), 29.000 → 27.550, 26.000 → 24.700.
    expect(r).toMatchObject({ ok: true, total: 39900 * 2 + 27550 + 24700, descuento: 5 });
    const p = await prisma.pedido.findFirstOrThrow({ where: { negocioId: e.motos.id } });
    expect(leerLineas(p.lineas).find((l) => l.productoId === a)?.precio).toBe(39900);
    expect(leerRegalo(p.regalo)).toMatchObject({ para: "Mamá", sinPrecio: true, descuento: 5 });

    const { pedidos } = await listarPedidos(e.ctx.admin, e.motos.id, "nuevos");
    expect(pedidos[0].regalo).toMatchObject({ de: "Laura", mensaje: "Feliz cumpleaños" });
    // La caja lo cobra con el mismo descuento sobre toda la venta.
    expect(await pedidoParaCaja(e.ctx.cajero, e.motos.id, p.id)).toMatchObject({ descuento: 5 });
    // La tarjeta para imprimir: la ve la tienda, no otra empresa.
    expect(await tarjetaRegalo(e.ctx.cajero, e.motos.id, p.id)).toMatchObject({ numero: 1, regalo: { para: "Mamá" } });
    expect(await tarjetaRegalo(e.ctx.adminOtra, e.motos.id, p.id)).toBeNull();
  });

  it("con 3 productos se puede pedir, pero sin descuento", async () => {
    const a = await crear("A", 42000);
    const b = await crear("B", 29000);
    const t = await tienda();
    const r = await crearPedido(t, { lineas: [{ productoId: a, cantidad: 2 }, { productoId: b, cantidad: 1 }], cliente: "Sara", regalo: tarjeta });
    expect(r).toMatchObject({ ok: true, total: 42000 * 2 + 29000, descuento: 0 });
  });

  it("la caja grande, de 6 productos, lleva 10 %", async () => {
    const a = await crear("A", 42000);
    const b = await crear("B", 29000);
    const t = await tienda();
    const r = await crearPedido(t, { lineas: [{ productoId: a, cantidad: 3 }, { productoId: b, cantidad: 3 }], regalo: tarjeta });
    // 42.000 → 37.800 y 29.000 → 26.100, tres de cada uno.
    expect(r).toMatchObject({ ok: true, total: 37800 * 3 + 26100 * 3, descuento: 10 });
  });

  it("exige de 3 a 8 productos", async () => {
    const a = await crear("A", 42000);
    const b = await crear("B", 29000);
    const t = await tienda();
    const dos = await crearPedido(t, { lineas: [{ productoId: a, cantidad: 1 }, { productoId: b, cantidad: 1 }], regalo: tarjeta });
    expect(dos).toEqual({ ok: false, error: "La caja de regalo lleva de 3 a 8 productos." });
    const nueve = await crearPedido(t, { lineas: [{ productoId: a, cantidad: 5 }, { productoId: b, cantidad: 4 }], regalo: tarjeta });
    expect(nueve.ok).toBe(false);
    expect(await prisma.pedido.count()).toBe(0);
  });

  it("no se puede pedir si el local no la tiene prendida", async () => {
    const a = await crear("A", 42000);
    const t = await tienda(false);
    const r = await crearPedido(t, { lineas: [{ productoId: a, cantidad: 3 }], regalo: tarjeta });
    expect(r).toEqual({ ok: false, error: "La caja de regalo no está disponible." });
    expect(await productosRegalo(t)).toEqual([]);
    expect((await obtenerConfigCatalogo(e.ctx.admin, e.motos.id))?.cajaRegalo).toBe(false);
  });

  it("un pedido normal no lleva descuento", async () => {
    const a = await crear("A", 42000);
    const t = await tienda();
    const r = await crearPedido(t, { lineas: [{ productoId: a, cantidad: 3 }] });
    expect(r).toMatchObject({ ok: true, total: 126000, descuento: 0 });
    const p = await prisma.pedido.findFirstOrThrow({ where: { negocioId: e.motos.id } });
    expect(p.regalo).toBeNull();
    expect(await tarjetaRegalo(e.ctx.admin, e.motos.id, p.id)).toBeNull();
    expect(await pedidoParaCaja(e.ctx.admin, e.motos.id, p.id)).toMatchObject({ descuento: 0 });
  });

  it("ofrece para la caja lo vendible de la tienda", async () => {
    await crear("A", 42000);
    await crear("B", 29000, "0");
    const t = await tienda();
    const lista = await productosRegalo(t);
    expect(lista.map((x) => x.nombre)).toEqual(["Exfoliante A"]);
  });
});
