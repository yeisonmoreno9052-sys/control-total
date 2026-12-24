// Pedidos del catálogo: número por negocio, precios del servidor, tallas apartadas que la caja
// no le vende a otra persona, cobro del pedido en caja y aislamiento entre empresas.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { mensajePedido } from "@/lib/catalogo/catalogo";
import { bloqueEntregaYPago, errorDatosClienta, formasDePago, leerCuentas, limpiarDatosClienta, mediosVisibles, PAGO_ADDI, PAGO_EN_TIENDA, PAGO_SISTECREDITO, type DatosPago } from "@/lib/catalogo/pago";
import { apartadosPorProducto, estadoVisible, leerLineas } from "@/lib/catalogo/pedidos";
import { abrirCaja } from "@/lib/datos/caja";
import { guardarConfigCatalogo } from "@/lib/datos/catalogo";
import { buscarTienda } from "@/lib/datos/catalogo-publico";
import { prisma } from "@/lib/datos/cliente";
import { crearProducto } from "@/lib/datos/inventario";
import { cambiarPedido, contarPedidosNuevos, crearPedido, listarPedidos, pedidoParaCaja } from "@/lib/datos/pedidos";
import { productosParaVenta } from "@/lib/datos/productos";
import { registrarVenta, type EntradaVenta } from "@/lib/datos/ventas";
import { esquemaProducto } from "@/lib/inventario/esquemas";
import { crearEscenario, type Escenario } from "./escenario";

let e: Escenario;
beforeEach(async () => {
  e = await crearEscenario();
});
afterAll(() => prisma.$disconnect());

async function crear(stock = "2", datos: Record<string, unknown> = {}) {
  const r = await crearProducto(
    e.ctx.admin,
    e.motos.id,
    esquemaProducto.parse({
      codigo: "JEAN-8",
      nombre: "Jean tiro alto",
      costo: "40000",
      precioVenta: "89000",
      stockMinimo: "0",
      unidad: "UNIDAD",
      fraccionado: false,
      porcentajeIva: 0,
      condicion: "NUEVO",
      ...datos,
    }),
    stock,
  );
  if (!r.ok) throw new Error(r.error);
  return r.id;
}

async function tienda() {
  const r = await guardarConfigCatalogo(e.ctx.admin, e.motos.id, { activo: true, slug: "tienda-motos", whatsapp: "300 123 4567", mostrarCantidad: false });
  if (!r.ok) throw new Error(r.error);
  const t = await buscarTienda("tienda-motos");
  if (!t) throw new Error("sin tienda");
  return t;
}

async function pedir(productoId: string, cantidad = 1, cliente: string | null = "Laura Gómez") {
  const r = await crearPedido(await tienda(), { lineas: [{ productoId, cantidad }], cliente });
  if (!r.ok) throw new Error(r.error);
  return r;
}

const venta = (productoId: string, cantidad: string, total: number, extra: Partial<EntradaVenta> = {}): EntradaVenta => ({
  lineas: [{ productoId, cantidad }],
  totalEsperado: total,
  pago: { forma: "transferencia" },
  ...extra,
});

async function abrir() {
  const r = await abrirCaja(e.ctx.cajero, e.motos.id, 0);
  if (!r.ok) throw new Error(r.error);
}

describe("crear el pedido desde el catálogo", () => {
  it("le da número seguido por negocio y calcula el precio en el servidor", async () => {
    const id = await crear();
    const a = await pedir(id);
    const b = await crearPedido(await tienda(), { lineas: [{ productoId: id, cantidad: 1 }, { productoId: id, cantidad: 1 }] });
    expect(a).toMatchObject({ numero: 1, total: 89000 });
    expect(b).toMatchObject({ ok: true, numero: 2, total: 178000 });
    const guardado = await prisma.pedido.findFirstOrThrow({ where: { numero: 1 } });
    expect(guardado.cliente).toBe("Laura Gómez");
    expect(leerLineas(guardado.lineas)).toEqual([{ productoId: id, nombre: "Jean tiro alto", talla: null, color: null, cantidad: 1, precio: 89000 }]);
  });

  it("no acepta productos de otro negocio ni de otra empresa", async () => {
    const otra = await crearProducto(
      e.ctx.adminOtra,
      e.tiendaOtra.id,
      esquemaProducto.parse({ codigo: "X", nombre: "Ajeno", costo: "1", precioVenta: "5000", stockMinimo: "0", unidad: "UNIDAD", fraccionado: false, porcentajeIva: 0, condicion: "NUEVO" }),
      "5",
    );
    if (!otra.ok) throw new Error(otra.error);
    const r = await crearPedido(await tienda(), { lineas: [{ productoId: otra.id, cantidad: 1 }] });
    expect(r.ok).toBe(false);
    expect(await prisma.pedido.count()).toBe(0);
  });

  it("frena muchos pedidos seguidos del mismo celular", async () => {
    const id = await crear("50");
    const t = await tienda();
    for (let i = 0; i < 5; i++) expect((await crearPedido(t, { lineas: [{ productoId: id, cantidad: 1 }] }, "huella-1")).ok).toBe(true);
    expect(await crearPedido(t, { lineas: [{ productoId: id, cantidad: 1 }] }, "huella-1")).toMatchObject({ ok: false });
    expect((await crearPedido(t, { lineas: [{ productoId: id, cantidad: 1 }] }, "huella-2")).ok).toBe(true);
  });

  it("el mensaje de WhatsApp lleva el número y el nombre", () => {
    const m = mensajePedido("DB Shop", [{ nombre: "Jean", talla: "8", color: "Azul", cantidad: 1, precio: 89000 }], 12, "Laura");
    expect(m).toContain("*Pedido #12*");
    expect(m).toContain("A nombre de: Laura");
    expect(mensajePedido("DB Shop", [{ nombre: "Jean", cantidad: 1, precio: 89000 }])).not.toContain("Pedido #");
  });
});

describe("pago y entrega del pedido", () => {
  const pago: DatosPago = {
    cuentas: [
      { banco: "Nequi", numero: "3023473588" },
      { banco: "Bancolombia ahorros", numero: "25320986977" },
    ],
    titular: null,
    recoger: true,
    envios: true,
    envioNota: null,
    notaPedido: null,
    addi: false,
    sistecredito: false,
  };
  const base = { nombre: "Laura", entrega: null, ciudad: null, direccion: null, formaPago: null };

  it("pide nombre, entrega, dirección si es envío y forma de pago", () => {
    expect(errorDatosClienta(pago, { ...base, nombre: " " })).toBe("Escribe tu nombre.");
    expect(errorDatosClienta(pago, base)).toMatch(/recoges/);
    expect(errorDatosClienta(pago, { ...base, entrega: "ENVIO", ciudad: "Medellín" })).toBe("Escribe la dirección.");
    expect(errorDatosClienta(pago, { ...base, entrega: "RECOGER" })).toMatch(/pagar/);
    expect(errorDatosClienta(pago, { ...base, entrega: "RECOGER", formaPago: PAGO_EN_TIENDA })).toBeNull();
    // Con envío no se puede pagar en la tienda.
    expect(formasDePago(pago, "ENVIO")).toEqual(["Nequi", "Bancolombia ahorros"]);
    expect(errorDatosClienta(pago, { ...base, entrega: "ENVIO", ciudad: "Bello", direccion: "Cra 1", formaPago: PAGO_EN_TIENDA })).toMatch(/pagar/);
    // Sin envíos ni cuentas no hay nada que escoger: recoge y paga en la tienda.
    const sencilla = { ...pago, cuentas: [], envios: false };
    expect(errorDatosClienta(sencilla, base)).toBeNull();
    expect(limpiarDatosClienta(sencilla, base)).toMatchObject({ entrega: "RECOGER", formaPago: PAGO_EN_TIENDA });
  });

  it("lee cuentas sin confiar en el JSON", () => {
    expect(leerCuentas([{ banco: " Nequi ", numero: "300" }, { banco: "", numero: "1" }, "x", null])).toEqual([{ banco: "Nequi", numero: "300" }]);
    expect(leerCuentas(null)).toEqual([]);
  });

  it("el mensaje lleva la entrega y la cuenta escogida", () => {
    const d = { ...base, entrega: "ENVIO" as const, ciudad: "Medellín", direccion: "Cra 50 # 10-20", formaPago: "Nequi" };
    const m = mensajePedido("DB Shop", [{ nombre: "Jean", cantidad: 2, precio: 89000 }], 3, "Laura", bloqueEntregaYPago(pago, d));
    expect(m).toContain("*Entrega:* Envío a Medellín, Cra 50 # 10-20");
    expect(m).toContain("*Pago:* Nequi 3023473588");
    expect(bloqueEntregaYPago({ ...pago, titular: "Dianis B" }, d).join("\n")).toContain("Nequi 3023473588 (a nombre de Dianis B)");
    expect(m).toContain("comprobante");
    expect(m).not.toContain("¿Está todo disponible?");
    const tienda = bloqueEntregaYPago(pago, { ...base, entrega: "RECOGER", formaPago: PAGO_EN_TIENDA }).join("\n");
    expect(tienda).toContain("en la tienda, al recoger");
  });

  it("la franja de medios de pago muestra nombres conocidos, sin repetir", () => {
    const p = {
      ...pago,
      cuentas: [
        { banco: "Bancolombia ahorros", numero: "1" },
        { banco: "Nequi", numero: "2" },
        { banco: "Llave", numero: "@dbshop" },
        { banco: "Bancolombia corriente", numero: "3" },
      ],
      addi: true,
      sistecredito: true,
    };
    expect(mediosVisibles(p).map((m) => m.nombre)).toEqual(["Bancolombia", "Nequi", "Llave Bre-B", "Addi", "Sistecrédito", "Efectivo"]);
    expect(mediosVisibles({ ...p, recoger: false }).map((m) => m.nombre)).not.toContain("Efectivo");
    expect(formasDePago(p, "ENVIO")).toContain(PAGO_SISTECREDITO);
    const d = { ...base, entrega: "RECOGER" as const, formaPago: PAGO_SISTECREDITO };
    expect(bloqueEntregaYPago(p, d).join("\n")).toContain("cómo pagar con Sistecrédito");
  });

  it("con Addi la clienta puede escogerlo y pide el link de pago", () => {
    const conAddi = { ...pago, addi: true };
    expect(formasDePago(pago, "ENVIO")).not.toContain(PAGO_ADDI);
    expect(formasDePago(conAddi, "ENVIO")).toEqual(["Nequi", "Bancolombia ahorros", PAGO_ADDI]);
    expect(formasDePago(conAddi, "RECOGER")).toContain(PAGO_ADDI);
    const d = { ...base, entrega: "ENVIO" as const, ciudad: "Medellín", direccion: "Cra 50", formaPago: PAGO_ADDI };
    expect(errorDatosClienta(conAddi, d)).toBeNull();
    expect(errorDatosClienta(pago, d)).toMatch(/pagar/);
    const texto = bloqueEntregaYPago(conAddi, d).join("\n");
    expect(texto).toContain("*Pago:* con Addi, a cuotas");
    expect(texto).toContain("link de pago de Addi");
    expect(texto).not.toContain("comprobante");
  });

  it("se configura por negocio y el pedido guarda nombre, entrega y pago", async () => {
    const id = await crear();
    await tienda();
    const r = await guardarConfigCatalogo(e.ctx.admin, e.motos.id, {
      activo: true,
      slug: "tienda-motos",
      whatsapp: "300 123 4567",
      pago: { cuentas: [{ banco: "Nequi", numero: "3023473588" }, { banco: "", numero: "" }], titular: "Dianis", recoger: true, envios: true, envioNota: "", notaPedido: "" },
    });
    expect(r.ok).toBe(true);
    const t = await buscarTienda("tienda-motos");
    expect(t?.pago).toMatchObject({ cuentas: [{ banco: "Nequi", numero: "3023473588" }], titular: "Dianis", envios: true, envioNota: null });

    const malo = await crearPedido(t!, { lineas: [{ productoId: id, cantidad: 1 }], cliente: "Ana", entrega: "ENVIO", formaPago: "Nequi" });
    expect(malo).toMatchObject({ ok: false, error: "Escribe la ciudad o el barrio." });
    const bueno = await crearPedido(t!, {
      lineas: [{ productoId: id, cantidad: 1 }],
      cliente: "Ana",
      entrega: "ENVIO",
      ciudad: "Bello",
      direccion: "Cl 50 # 1-2",
      formaPago: "Nequi",
    });
    expect(bueno.ok).toBe(true);
    const { pedidos } = await listarPedidos(e.ctx.cajero, e.motos.id, "nuevos");
    expect(pedidos[0]).toMatchObject({ cliente: "Ana", entrega: "ENVIO", ciudad: "Bello", direccion: "Cl 50 # 1-2", formaPago: "Nequi" });
  });

  it("otra empresa no puede cambiar los datos de pago de este negocio", async () => {
    await expect(
      guardarConfigCatalogo(e.ctx.adminOtra, e.motos.id, { activo: true, slug: "robada", whatsapp: "300 123 4567", pago: { cuentas: [{ banco: "Nequi", numero: "1" }] } }),
    ).rejects.toThrow();
    expect((await prisma.negocio.findUniqueOrThrow({ where: { id: e.motos.id } })).catalogoCuentas).toBeNull();
  });
});

describe("tallas apartadas", () => {
  it("la caja no le vende a otra persona lo apartado, pero sí lo que sobra", async () => {
    const id = await crear("2");
    await pedir(id);
    await abrir();
    const [p] = await productosParaVenta(e.ctx.cajero, e.motos.id, [id]);
    expect(p.apartado).toBe(1);
    expect((await registrarVenta(e.ctx.cajero, e.motos.id, venta(id, "1", 89000))).ok).toBe(true);
    const r = await registrarVenta(e.ctx.cajero, e.motos.id, venta(id, "1", 89000));
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.error).toContain("apartada para el Pedido #1 (Laura)");
  });

  it("cobrar el pedido usa lo apartado y lo deja pagado con su venta", async () => {
    const id = await crear("1");
    await pedir(id);
    await abrir();
    const pedido = await prisma.pedido.findFirstOrThrow();
    const cargado = await pedidoParaCaja(e.ctx.cajero, e.motos.id, pedido.id);
    expect(cargado).toMatchObject({ numero: 1, lineas: [{ productoId: id, cantidad: 1 }] });
    const r = await registrarVenta(e.ctx.cajero, e.motos.id, venta(id, "1", 89000, { pedidoId: pedido.id }));
    expect(r.ok).toBe(true);
    const despues = await prisma.pedido.findUniqueOrThrow({ where: { id: pedido.id } });
    expect(despues.estado).toBe("PAGADO");
    expect(despues.ventaId).toBe(r.ok ? r.id : null);
    // No se puede cobrar dos veces.
    await prisma.producto.update({ where: { id }, data: { stock: 5 } });
    const otra = await registrarVenta(e.ctx.cajero, e.motos.id, venta(id, "1", 89000, { pedidoId: pedido.id }));
    expect(otra).toMatchObject({ ok: false, error: "Ese pedido ya se cobró o se canceló. Quítalo de la caja y revisa en Pedidos." });
    expect(await prisma.venta.count()).toBe(1);
  });

  it("al cancelar o vencer el pedido las tallas quedan libres", async () => {
    const id = await crear("1");
    await pedir(id);
    await pedir(id);
    await abrir();
    const [uno, dos] = await prisma.pedido.findMany({ orderBy: { numero: "asc" } });
    expect(await cambiarPedido(e.ctx.cajero, uno.id, "cancelar")).toEqual({ ok: true });
    await prisma.pedido.update({ where: { id: dos.id }, data: { apartadoHasta: new Date(Date.now() - 1000) } });
    expect(await contarPedidosNuevos(e.ctx.cajero, e.motos.id)).toBe(0);
    expect((await registrarVenta(e.ctx.cajero, e.motos.id, venta(id, "1", 89000))).ok).toBe(true);
  });

  it("cuentas puras: vencido, cancelado y el pedido que se cobra no apartan", () => {
    const ahora = new Date("2026-12-14T12:00:00Z");
    const luego = new Date("2026-12-15T12:00:00Z");
    const antes = new Date("2026-12-13T12:00:00Z");
    const linea = (productoId: string, cantidad: number) => [{ productoId, nombre: "x", cantidad, precio: 1 }];
    const pedidos = [
      { id: "a", estado: "NUEVO", apartadoHasta: luego, lineas: linea("p1", 2) },
      { id: "b", estado: "NUEVO", apartadoHasta: antes, lineas: linea("p1", 5) },
      { id: "c", estado: "CANCELADO", apartadoHasta: luego, lineas: linea("p1", 5) },
      { id: "d", estado: "NUEVO", apartadoHasta: luego, lineas: linea("p1", 1) },
    ];
    expect(apartadosPorProducto(pedidos, ahora).get("p1")).toBe(3);
    expect(apartadosPorProducto(pedidos, ahora, "d").get("p1")).toBe(2);
    expect(estadoVisible(pedidos[1], ahora)).toBe("vencido");
  });
});

describe("pantalla de pedidos", () => {
  it("la vendedora ve y entrega los pedidos de su local; otra empresa no ve nada", async () => {
    const id = await crear("3");
    await pedir(id);
    await abrir();
    const { pedidos, cuenta } = await listarPedidos(e.ctx.cajero, e.motos.id, "nuevos");
    expect(cuenta.nuevos).toBe(1);
    expect(pedidos[0]).toMatchObject({ numero: 1, estado: "nuevo", cliente: "Laura Gómez", total: 89000 });

    const r = await registrarVenta(e.ctx.cajero, e.motos.id, venta(id, "1", 89000, { pedidoId: pedidos[0].id }));
    expect(r.ok).toBe(true);
    expect((await listarPedidos(e.ctx.cajero, e.motos.id, "pagados")).pedidos).toHaveLength(1);
    expect(await cambiarPedido(e.ctx.cajero, pedidos[0].id, "entregar")).toEqual({ ok: true });
    expect((await listarPedidos(e.ctx.cajero, e.motos.id, "entregados")).pedidos[0].estado).toBe("entregado");

    expect(await cambiarPedido(e.ctx.adminOtra, pedidos[0].id, "cancelar")).toMatchObject({ ok: false });
    expect(await pedidoParaCaja(e.ctx.adminOtra, e.motos.id, pedidos[0].id)).toBeNull();
    // El socio de la ferretería no ve los pedidos de motos.
    expect((await listarPedidos(e.ctx.socio, e.motos.id, "entregados").catch(() => ({ pedidos: [] }))).pedidos).toHaveLength(0);
  });
});
