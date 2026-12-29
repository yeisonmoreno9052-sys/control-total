// Restaurantes: mesas por piso, pedidos de la mesera que van a la cocina o a la barra, despachar,
// quitar con motivo, cobrar la mesa en caja (toda o por partes), propina aparte y aislamiento.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { abrirCaja, resumenDeCaja } from "@/lib/datos/caja";
import { guardarCategoria } from "@/lib/datos/categorias";
import { prisma } from "@/lib/datos/cliente";
import { cargarContexto, type Contexto } from "@/lib/datos/contexto";
import { crearProducto } from "@/lib/datos/inventario";
import {
  cambiarDeMesa,
  cambiarDestinoCategoria,
  cambiarMesaActiva,
  crearMesas,
  cuentaDeMesa,
  despachar,
  enviarPedido,
  guardarConfigMesas,
  mesaParaCaja,
  mesasAbiertasCaja,
  pantallaPedidos,
  quitarLinea,
  tableroMesas,
} from "@/lib/datos/mesas";
import { CATEGORIAS_GASTO, categoriasParaFormulario, registrarMovimientoCaja } from "@/lib/datos/movimientos-caja";
import { anularVenta, registrarVenta } from "@/lib/datos/ventas";
import { diaEnBogota } from "@/lib/formato";
import { esquemaProducto } from "@/lib/inventario/esquemas";
import { calcularPagoConPropina } from "@/lib/ventas/totales";
import { crearEscenario, type Escenario } from "./escenario";

let e: Escenario;
let mesera: Contexto;
let asado: string;
let cerveza: string;
let gaseosa: string;

beforeEach(async () => {
  e = await crearEscenario();
  await prisma.negocio.update({ where: { id: e.motos.id }, data: { usaMesas: true, propinaPorcentaje: 10 } });
  const u = await prisma.usuario.create({ data: { empresaId: e.camila.id, usuario: "laura", nombre: "Laura", rol: "MESERO", hashContrasena: "x" } });
  await prisma.usuarioNegocio.create({ data: { empresaId: e.camila.id, usuarioId: u.id, negocioId: e.motos.id } });
  mesera = (await cargarContexto(u.id))!;

  const cocina = await guardarCategoria(e.ctx.admin, e.motos.id, { nombre: "Asados", margenSugerido: null });
  const barra = await guardarCategoria(e.ctx.admin, e.motos.id, { nombre: "Licor", margenSugerido: null });
  if (!cocina.ok || !barra.ok) throw new Error("categorías");
  await cambiarDestinoCategoria(e.ctx.admin, cocina.id, "COCINA");
  await cambiarDestinoCategoria(e.ctx.admin, barra.id, "BARRA");
  asado = await producto("A1", "Asado mixto", 32000, cocina.id, "50");
  cerveza = await producto("C1", "Cerveza", 5000, barra.id, "24");
  gaseosa = await producto("G1", "Gaseosa", 4000, null, "10");
  const r = await crearMesas(e.ctx.admin, e.motos.id, { zona: "1.er piso", desde: 1, hasta: 3 });
  if (!r.ok) throw new Error(r.error);
});
afterAll(() => prisma.$disconnect());

async function producto(codigo: string, nombre: string, precio: number, categoriaId: string | null, stock: string) {
  const r = await crearProducto(
    e.ctx.admin,
    e.motos.id,
    esquemaProducto.parse({
      codigo, nombre, costo: "1000", precioVenta: String(precio), stockMinimo: "0", unidad: "UNIDAD",
      fraccionado: false, porcentajeIva: 0, condicion: "NUEVO", categoriaId: categoriaId ?? undefined,
    }),
    stock,
  );
  if (!r.ok) throw new Error(r.error);
  return r.id;
}

const mesa = async (numero: number) => (await prisma.mesa.findFirstOrThrow({ where: { negocioId: e.motos.id, numero } })).id;
const stock = async (id: string) => (await prisma.producto.findUniqueOrThrow({ where: { id } })).stock.toString();

describe("armar las mesas", () => {
  it("crea un rango por piso y al repetirlo cambia la zona sin duplicar", async () => {
    const r = await crearMesas(e.ctx.admin, e.motos.id, { zona: "2.º piso", desde: 3, hasta: 5 });
    expect(r).toMatchObject({ ok: true, creadas: 2, actualizadas: 1 });
    const mesas = await prisma.mesa.findMany({ where: { negocioId: e.motos.id }, orderBy: { numero: "asc" } });
    expect(mesas.map((m) => `${m.numero} ${m.zona}`)).toEqual(["1 1.er piso", "2 1.er piso", "3 2.º piso", "4 2.º piso", "5 2.º piso"]);
  });

  it("valida el rango y solo la administración arma mesas", async () => {
    expect(await crearMesas(e.ctx.admin, e.motos.id, { zona: "", desde: 9, hasta: 2 })).toMatchObject({ ok: false });
    await expect(crearMesas(e.ctx.cajero, e.motos.id, { zona: "", desde: 9, hasta: 9 })).rejects.toThrow();
    await expect(crearMesas(mesera, e.motos.id, { zona: "", desde: 9, hasta: 9 })).rejects.toThrow();
  });

  it("no deja quitar una mesa con cuenta abierta", async () => {
    await enviarPedido(mesera, await mesa(1), [{ productoId: asado, cantidad: "1" }]);
    expect(await cambiarMesaActiva(e.ctx.admin, await mesa(1), false)).toMatchObject({ ok: false });
    expect(await cambiarMesaActiva(e.ctx.admin, await mesa(2), false)).toMatchObject({ ok: true });
  });

  it("un local que no atiende por mesas no responde", async () => {
    await guardarConfigMesas(e.ctx.admin, e.motos.id, { usaMesas: false, propinaPorcentaje: 0 });
    await expect(tableroMesas(mesera, e.motos.id)).rejects.toThrow();
    await expect(enviarPedido(mesera, await mesa(1), [{ productoId: asado, cantidad: "1" }])).rejects.toThrow();
  });
});

describe("la mesera toma el pedido", () => {
  it("abre la cuenta, manda la comida a la cocina, el licor a la barra y lo demás queda despachado", async () => {
    const r = await enviarPedido(mesera, await mesa(2), [
      { productoId: asado, cantidad: "2", nota: "bien asado" },
      { productoId: cerveza, cantidad: "3" },
      { productoId: gaseosa, cantidad: "1" },
    ]);
    expect(r).toMatchObject({ ok: true, enviadas: 3 });

    const cocina = await pantallaPedidos(e.ctx.cajero, e.motos.id, "COCINA");
    expect(cocina).toHaveLength(1);
    expect(cocina[0]).toMatchObject({ mesa: 2, zona: "1.er piso", mesero: "Laura" });
    expect(cocina[0].lineas).toEqual([expect.objectContaining({ nombre: "Asado mixto", cantidad: "2", nota: "bien asado" })]);
    const barra = await pantallaPedidos(mesera, e.motos.id, "BARRA");
    expect(barra[0].lineas.map((l) => l.nombre)).toEqual(["Cerveza"]);

    const tablero = await tableroMesas(mesera, e.motos.id);
    expect(tablero.find((m) => m.numero === 2)?.cuenta).toMatchObject({ total: 2 * 32000 + 3 * 5000 + 4000, pendientes: 2, mesero: "Laura" });
    expect(tablero.find((m) => m.numero === 1)?.cuenta).toBeNull();
    // Pedir no mueve el inventario: eso pasa al cobrar.
    expect(await stock(asado)).toBe("50");
  });

  it("lo que se pide después se suma a la misma cuenta, como otro envío", async () => {
    const id = await mesa(1);
    const a = await enviarPedido(mesera, id, [{ productoId: asado, cantidad: "1" }]);
    await new Promise((r) => setTimeout(r, 5));
    const b = await enviarPedido(e.ctx.cajero, id, [{ productoId: asado, cantidad: "1", nota: "sin cebolla" }]);
    expect(a.ok && b.ok && a.cuentaId === b.cuentaId).toBe(true);
    expect(await pantallaPedidos(mesera, e.motos.id, "COCINA")).toHaveLength(2);
    expect(await prisma.cuentaMesa.count({ where: { mesaId: id, estado: "ABIERTA" } })).toBe(1);
  });

  it("dos envíos al mismo tiempo a una mesa libre abren una sola cuenta", async () => {
    const id = await mesa(3);
    await Promise.all([
      enviarPedido(mesera, id, [{ productoId: asado, cantidad: "1" }]),
      enviarPedido(e.ctx.cajero, id, [{ productoId: cerveza, cantidad: "1" }]),
    ]);
    expect(await prisma.cuentaMesa.count({ where: { mesaId: id } })).toBe(1);
    expect(await prisma.lineaCuenta.count()).toBe(2);
  });

  it("no acepta cantidades raras ni productos de otro local", async () => {
    expect(await enviarPedido(mesera, await mesa(1), [{ productoId: asado, cantidad: "1,5" }])).toMatchObject({ ok: false });
    const ajeno = await prisma.producto.create({
      data: { empresaId: e.camila.id, negocioId: e.ferreteria.id, codigo: "X", nombre: "Tornillo", precioVenta: 100 },
    });
    expect(await enviarPedido(mesera, await mesa(1), [{ productoId: ajeno.id, cantidad: "1" }])).toMatchObject({ ok: false });
  });

  it("despachar saca el pedido de la pantalla y la mesa muestra que está listo", async () => {
    await enviarPedido(mesera, await mesa(2), [{ productoId: asado, cantidad: "2" }]);
    const [comanda] = await pantallaPedidos(e.ctx.cajero, e.motos.id, "COCINA");
    expect(await despachar(e.ctx.cajero, e.motos.id, comanda.lineas.map((l) => l.id))).toMatchObject({ ok: true, despachadas: 1 });
    expect(await pantallaPedidos(e.ctx.cajero, e.motos.id, "COCINA")).toHaveLength(0);
    const m = (await tableroMesas(mesera, e.motos.id)).find((x) => x.numero === 2);
    expect(m?.cuenta).toMatchObject({ listos: 1, pendientes: 0 });
    // Despachar dos veces no cuenta doble.
    expect(await despachar(e.ctx.cajero, e.motos.id, comanda.lineas.map((l) => l.id))).toMatchObject({ despachadas: 0 });
  });

  it("quitar algo pide el motivo, queda en auditoría y si la mesa queda vacía se libera", async () => {
    const id = await mesa(1);
    await enviarPedido(mesera, id, [{ productoId: asado, cantidad: "1" }]);
    const cuenta = await cuentaDeMesa(mesera, id);
    const linea = cuenta!.cuenta!.lineas[0];
    expect(await quitarLinea(mesera, linea.id, "")).toMatchObject({ ok: false });
    expect(await quitarLinea(mesera, linea.id, "El cliente se arrepintió")).toMatchObject({ ok: true, cuentaCerrada: true });
    expect((await cuentaDeMesa(mesera, id))!.cuenta).toBeNull();
    expect(await pantallaPedidos(mesera, e.motos.id, "COCINA")).toHaveLength(0);
    const audit = await prisma.auditoria.findFirstOrThrow({ where: { accion: "QUITAR_DE_MESA" } });
    expect(audit.detalle).toMatchObject({ producto: "Asado mixto", motivo: "El cliente se arrepintió" });
  });

  it("se puede pasar la cuenta a otra mesa libre", async () => {
    await enviarPedido(mesera, await mesa(1), [{ productoId: asado, cantidad: "1" }]);
    const cuenta = (await cuentaDeMesa(mesera, await mesa(1)))!.cuenta!;
    await enviarPedido(mesera, await mesa(2), [{ productoId: asado, cantidad: "1" }]);
    expect(await cambiarDeMesa(mesera, cuenta.id, await mesa(2))).toMatchObject({ ok: false });
    expect(await cambiarDeMesa(mesera, cuenta.id, await mesa(3))).toMatchObject({ ok: true });
    expect((await cuentaDeMesa(mesera, await mesa(3)))!.cuenta?.id).toBe(cuenta.id);
  });
});

describe("cobrar la mesa en caja", () => {
  async function abrirYPedir() {
    const caja = await abrirCaja(e.ctx.cajero, e.motos.id, 50000);
    if (!caja.ok) throw new Error(caja.error);
    const id = await mesa(2);
    await enviarPedido(mesera, id, [
      { productoId: asado, cantidad: "2" },
      { productoId: cerveza, cantidad: "3" },
    ]);
    const cuenta = (await cuentaDeMesa(mesera, id))!.cuenta!;
    return { cajaId: caja.id, mesaId: id, cuentaId: cuenta.id };
  }

  it("la caja ve la mesa abierta y la carga sumada por producto", async () => {
    const { cuentaId } = await abrirYPedir();
    await enviarPedido(mesera, await mesa(2), [{ productoId: asado, cantidad: "1" }]);
    expect(await mesasAbiertasCaja(e.ctx.cajero, e.motos.id)).toEqual([
      expect.objectContaining({ cuentaId, mesa: 2, total: 3 * 32000 + 15000, mesero: "Laura" }),
    ]);
    const cargar = await mesaParaCaja(e.ctx.cajero, e.motos.id, cuentaId);
    expect(cargar).toMatchObject({ mesa: 2, propinaPorcentaje: 10 });
    expect(cargar!.lineas).toEqual(
      expect.arrayContaining([
        { productoId: asado, cantidad: "3" },
        { productoId: cerveza, cantidad: "3" },
      ]),
    );
  });

  it("al cobrar todo, es una venta normal: descuenta inventario, libera la mesa y guarda quién atendió", async () => {
    const { cuentaId, mesaId } = await abrirYPedir();
    const r = await registrarVenta(e.ctx.cajero, e.motos.id, {
      lineas: [
        { productoId: asado, cantidad: "2" },
        { productoId: cerveza, cantidad: "3" },
      ],
      totalEsperado: 79000,
      pago: { forma: "efectivo", recibido: 79000 },
      cuentaMesaId: cuentaId,
    });
    expect(r).toMatchObject({ ok: true, total: 79000 });
    const venta = await prisma.venta.findFirstOrThrow({ where: { cuentaMesaId: cuentaId } });
    expect(venta).toMatchObject({ mesaNumero: 2, meseroId: mesera.usuarioId, usuarioId: e.ctx.cajero.usuarioId });
    expect(await stock(asado)).toBe("48");
    expect(await stock(cerveza)).toBe("21");
    expect((await prisma.cuentaMesa.findUniqueOrThrow({ where: { id: cuentaId } })).estado).toBe("COBRADA");
    expect((await cuentaDeMesa(mesera, mesaId))!.cuenta).toBeNull();
    // Cobrar la misma mesa otra vez no se puede.
    const otra = await registrarVenta(e.ctx.cajero, e.motos.id, {
      lineas: [{ productoId: asado, cantidad: "1" }],
      totalEsperado: 32000,
      pago: { forma: "transferencia" },
      cuentaMesaId: cuentaId,
    });
    expect(otra).toMatchObject({ ok: false });
  });

  it("cuenta dividida por productos: lo que no se cobró sigue en la mesa (y una línea se parte)", async () => {
    const { cuentaId, mesaId } = await abrirYPedir();
    const r = await registrarVenta(e.ctx.cajero, e.motos.id, {
      lineas: [
        { productoId: asado, cantidad: "1" },
        { productoId: cerveza, cantidad: "3" },
      ],
      totalEsperado: 47000,
      pago: { forma: "transferencia" },
      cuentaMesaId: cuentaId,
    });
    expect(r.ok).toBe(true);
    const sigue = (await cuentaDeMesa(mesera, mesaId))!.cuenta!;
    expect(sigue.id).toBe(cuentaId);
    expect(sigue.total).toBe(32000);
    expect(sigue.lineas.map((l) => `${l.cantidad} ${l.nombre}`)).toEqual(["1 Asado mixto"]);
    const r2 = await registrarVenta(e.ctx.cajero, e.motos.id, {
      lineas: [{ productoId: asado, cantidad: "1" }],
      totalEsperado: 32000,
      pago: { forma: "efectivo", recibido: 50000 },
      cuentaMesaId: cuentaId,
    });
    expect(r2).toMatchObject({ ok: true, cambio: 18000 });
    expect((await prisma.cuentaMesa.findUniqueOrThrow({ where: { id: cuentaId } })).estado).toBe("COBRADA");
  });

  it("la propina va aparte: no es venta, entra a la caja y se devuelve si se anula la venta", async () => {
    const { cuentaId, cajaId } = await abrirYPedir();
    const r = await registrarVenta(e.ctx.cajero, e.motos.id, {
      lineas: [
        { productoId: asado, cantidad: "2" },
        { productoId: cerveza, cantidad: "3" },
      ],
      totalEsperado: 79000,
      propina: 7900,
      pago: { forma: "efectivo", recibido: 100000 },
      cuentaMesaId: cuentaId,
    });
    expect(r).toMatchObject({ ok: true, total: 79000, cambio: 100000 - 86900 });
    if (!r.ok) return;
    const pagos = await prisma.pagoVenta.findMany({ where: { ventaId: r.id } });
    expect(pagos.map((p) => `${p.medio} ${p.valor}`)).toEqual(["EFECTIVO 79000"]);
    const propina = await prisma.movimientoCaja.findFirstOrThrow({ where: { categoria: "PROPINA" } });
    expect(propina).toMatchObject({ valor: 7900, medio: "EFECTIVO", cajaId, tipo: "INGRESO" });
    expect((await resumenDeCaja(prisma, e.ctx.admin, cajaId))?.esperado).toBe(50000 + 79000 + 7900);
    // El cierre muestra la propina aparte y cuánto efectivo cobró cada persona.
    const resumen = (await resumenDeCaja(prisma, e.ctx.admin, cajaId))!;
    expect(resumen.propinasEfectivo).toBe(7900);
    const delCajero = resumen.porPersona.find((p) => p.usuarioId === e.ctx.cajero.usuarioId);
    expect(delCajero).toMatchObject({ ventas: 1, efectivo: 79000, propinas: 7900 });

    expect(await anularVenta(e.ctx.cajero, r.id, "Error de mesa")).toMatchObject({ ok: true });
    expect((await prisma.movimientoCaja.findFirstOrThrow({ where: { categoria: "PROPINA" } })).anulado).toBe(true);
    expect((await resumenDeCaja(prisma, e.ctx.admin, cajaId))?.esperado).toBe(50000);
  });

  it("sin mesa no se cobra propina, y la mesera no puede cobrar", async () => {
    const { cuentaId } = await abrirYPedir();
    const sinMesa = await registrarVenta(e.ctx.cajero, e.motos.id, {
      lineas: [{ productoId: asado, cantidad: "1" }],
      totalEsperado: 32000,
      propina: 3000,
      pago: { forma: "transferencia" },
    });
    expect(sinMesa).toMatchObject({ ok: false });
    const mesero = await registrarVenta(mesera, e.motos.id, {
      lineas: [{ productoId: asado, cantidad: "2" }],
      totalEsperado: 64000,
      pago: { forma: "transferencia" },
      cuentaMesaId: cuentaId,
    });
    expect(mesero).toMatchObject({ ok: false });
  });
});

describe("gasto de mercado de cocina", () => {
  it("solo se ofrece donde hay mesas, cuenta como gasto y la propina no se anota a mano", async () => {
    expect(categoriasParaFormulario("GASTO", true).map((c) => c.valor)).toContain("MERCADO_COCINA");
    expect(categoriasParaFormulario("GASTO", false).map((c) => c.valor)).not.toContain("MERCADO_COCINA");
    expect(categoriasParaFormulario("INGRESO", true).map((c) => c.valor)).not.toContain("PROPINA");
    const hoy = diaEnBogota();
    const mercado = await registrarMovimientoCaja(e.ctx.admin, e.motos.id, {
      categoria: "MERCADO_COCINA", valor: 450000, medio: "TRANSFERENCIA", fecha: hoy, desdeCaja: false, pagadoA: "Carnes El Llano",
    });
    expect(mercado).toMatchObject({ ok: true });
    const propina = await registrarMovimientoCaja(e.ctx.admin, e.motos.id, {
      categoria: "PROPINA", valor: 5000, medio: "EFECTIVO", fecha: hoy, desdeCaja: false,
    });
    expect(propina).toMatchObject({ ok: false });
    expect(CATEGORIAS_GASTO).toContain("MERCADO_COCINA");
  });
});

describe("propina repartida entre los medios de pago", () => {
  it("sale primero del efectivo y lo que falte de la transferencia", () => {
    const mixto = calcularPagoConPropina(100000, 10000, { forma: "mixto", transferencia: 105000, recibido: 5000 });
    expect(mixto.pagos.map((p) => `${p.medio} ${p.valor}`)).toEqual(["TRANSFERENCIA 100000"]);
    expect(mixto.propinas).toEqual([
      { medio: "EFECTIVO", valor: 5000 },
      { medio: "TRANSFERENCIA", valor: 5000 },
    ]);
    const trans = calcularPagoConPropina(50000, 5000, { forma: "transferencia" });
    expect(trans.pagos).toEqual([{ medio: "TRANSFERENCIA", valor: 50000, referencia: null, cuenta: null }]);
    expect(trans.propinas).toEqual([{ medio: "TRANSFERENCIA", valor: 5000 }]);
    expect(() => calcularPagoConPropina(50000, 5000, { forma: "credito" })).toThrow();
    expect(() => calcularPagoConPropina(50000, 5000, { forma: "efectivo", recibido: 52000 })).toThrow();
  });
});

describe("aislamiento", () => {
  it("otra empresa no ve ni toca las mesas, y el socio de otro local tampoco", async () => {
    await enviarPedido(mesera, await mesa(1), [{ productoId: asado, cantidad: "1" }]);
    const cuenta = (await cuentaDeMesa(mesera, await mesa(1)))!.cuenta!;
    await expect(tableroMesas(e.ctx.adminOtra, e.motos.id)).rejects.toThrow();
    expect(await cuentaDeMesa(e.ctx.adminOtra, await mesa(1))).toBeNull();
    expect(await enviarPedido(e.ctx.adminOtra, await mesa(1), [{ productoId: asado, cantidad: "1" }])).toMatchObject({ ok: false });
    await expect(pantallaPedidos(e.ctx.socio, e.motos.id, "COCINA")).rejects.toThrow();
    expect(await quitarLinea(e.ctx.adminOtra, cuenta.lineas[0].id, "porque sí")).toMatchObject({ ok: false });
    expect(await mesaParaCaja(e.ctx.admin, e.motos.id, cuenta.id)).not.toBeNull();
  });
});
