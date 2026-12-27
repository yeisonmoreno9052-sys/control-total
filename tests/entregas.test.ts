// Entrega de quincena entre socios: el conteo ajusta el stock, la hoja queda congelada,
// la recibe otra persona y nadie ve ni toca entregas de otro negocio u otra empresa.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { AccesoDenegado } from "@/lib/datos/alcance";
import { abrirCaja } from "@/lib/datos/caja";
import { prisma } from "@/lib/datos/cliente";
import { cargarContexto, type Contexto } from "@/lib/datos/contexto";
import {
  entregarQuincena,
  listarEntregas,
  periodoSugerido,
  productosParaContar,
  recibirQuincena,
  verEntrega,
} from "@/lib/datos/entregas";
import { crearProducto } from "@/lib/datos/inventario";
import { registrarMovimientoCaja } from "@/lib/datos/movimientos-caja";
import { registrarVenta } from "@/lib/datos/ventas";
import { diaEnBogota } from "@/lib/formato";
import { esquemaProducto } from "@/lib/inventario/esquemas";
import { crearEscenario, type Escenario } from "./escenario";

let e: Escenario;
let socio2: Contexto;
let cerveza: string;
let aguardiente: string;
let carne: string;

beforeEach(async () => {
  e = await crearEscenario();
  const u = await prisma.usuario.create({ data: { empresaId: e.camila.id, usuario: "socio2", nombre: "Pedro", rol: "SOCIO", hashContrasena: "x" } });
  await prisma.usuarioNegocio.create({ data: { empresaId: e.camila.id, usuarioId: u.id, negocioId: e.motos.id } });
  socio2 = (await cargarContexto(u.id))!;
  cerveza = await producto("C1", "Cerveza", "2500", "5000", "24", false);
  aguardiente = await producto("A1", "Aguardiente 750", "32000", "60000", "12", false);
  carne = await producto("K1", "Carne de res", "20000", "30000", "10.5", true);
});
afterAll(() => prisma.$disconnect());

async function producto(codigo: string, nombre: string, costo: string, precio: string, stock: string, fraccionado: boolean) {
  const r = await crearProducto(
    e.ctx.admin,
    e.motos.id,
    esquemaProducto.parse({
      codigo, nombre, costo, precioVenta: precio, stockMinimo: "0", unidad: fraccionado ? "KILO" : "UNIDAD",
      fraccionado, porcentajeIva: 0, condicion: "NUEVO",
    }),
    stock,
  );
  if (!r.ok) throw new Error(r.error);
  return r.id;
}

const stock = async (id: string) => (await prisma.producto.findUniqueOrThrow({ where: { id } })).stock.toString();
const hoy = diaEnBogota();

describe("entregar la quincena", () => {
  it("deja el stock igual a lo contado, con movimiento por conteo, y no toca lo que no se contó", async () => {
    const r = await entregarQuincena(e.ctx.admin, e.motos.id, {
      desde: hoy,
      conteo: [
        { productoId: cerveza, contado: "20" },
        { productoId: carne, contado: "11" },
      ],
    });
    expect(r.ok).toBe(true);
    expect(await stock(cerveza)).toBe("20");
    expect(await stock(carne)).toBe("11");
    expect(await stock(aguardiente)).toBe("12");

    const movs = await prisma.movimientoInventario.findMany({ where: { productoId: cerveza, tipo: "AJUSTE" } });
    expect(movs).toHaveLength(1);
    expect(movs[0]).toMatchObject({ motivo: "CONTEO", nota: "Entrega de quincena #1" });
    expect(movs[0].cantidad.toString()).toBe("-4");

    if (!r.ok) return;
    const v = await verEntrega(e.ctx.admin, r.id);
    expect(v?.numero).toBe(1);
    // Faltan 4 cervezas a $ 2.500 = $ 10.000; sobra medio kilo de carne a $ 20.000 = $ 10.000.
    expect(v?.resumen.conteo).toEqual({ contados: 2, conDiferencia: 2, faltante: 10000, sobrante: 10000 });
    expect(v?.lineas[0]).toMatchObject({ nombre: "Cerveza", esperado: "24", contado: "20", diferencia: "-4", valor: -10000 });
    // Inventario después del conteo: 20 × 2.500 + 12 × 32.000 + 11 × 20.000.
    expect(v?.resumen.inventario.valorCosto).toBe(20 * 2500 + 12 * 32000 + 11 * 20000);
  });

  it("guarda ventas, gastos y pendientes de la quincena en la hoja", async () => {
    expect((await abrirCaja(e.ctx.admin, e.motos.id, 100000)).ok).toBe(true);
    const venta = await registrarVenta(e.ctx.admin, e.motos.id, {
      lineas: [{ productoId: cerveza, cantidad: "4" }],
      totalEsperado: 20000,
      pago: { forma: "efectivo", recibido: 20000 },
    });
    expect(venta.ok).toBe(true);
    const gasto = await registrarMovimientoCaja(e.ctx.admin, e.motos.id, {
      categoria: "NOMINA", valor: 50000, pagadoA: "Mesera", fecha: hoy, medio: "EFECTIVO", desdeCaja: true,
    });
    expect(gasto.ok).toBe(true);

    const r = await entregarQuincena(e.ctx.admin, e.motos.id, { desde: hoy, conteo: [{ productoId: cerveza, contado: "20" }] });
    if (!r.ok) throw new Error(r.error);
    const v = await verEntrega(e.ctx.admin, r.id);
    expect(v?.resumen.ventas).toMatchObject({ cantidad: 1, total: 20000 });
    expect(v?.resumen.ventas.porMedio).toEqual([{ medio: "Efectivo", total: 20000 }]);
    expect(v?.resumen.gastos.total).toBe(50000);
    // ¿Cuánto quedó?: 20.000 vendidos − 10.000 que costaron las 4 cervezas − 50.000 de nómina.
    expect(v?.resumen.cuenta).toEqual({ ventasNetas: 20000, costoVendido: 10000, nomina: [{ empleado: "Mesera", valor: 50000 }] });
    expect(v?.resumen.utilidad).toBe(-40000);
    expect(v?.resumen.caja?.efectivo).toBe(100000 + 20000 - 50000);
    // La venta ya bajó el stock a 20: el conteo cuadra.
    expect(v?.resumen.conteo.conDiferencia).toBe(0);
  });

  it("numera las entregas por negocio y sugiere seguir desde el día siguiente", async () => {
    expect((await periodoSugerido(e.ctx.admin, e.motos.id, "2026-12-27")).desde).toBe("2026-12-16");
    const a = await entregarQuincena(e.ctx.admin, e.motos.id, { desde: hoy, conteo: [] }, hoy);
    const b = await entregarQuincena(e.ctx.admin, e.motos.id, { desde: hoy, conteo: [] }, hoy);
    expect(a.ok && b.ok).toBe(true);
    const lista = await listarEntregas(e.ctx.admin, e.motos.id);
    expect(lista.map((x) => x.numero)).toEqual([2, 1]);
    // Si ya se entregó hoy, la siguiente empieza hoy (no mañana).
    expect((await periodoSugerido(e.ctx.admin, e.motos.id)).desde).toBe(hoy);
  });

  it("rechaza cantidades malas, decimales en productos por unidad y productos de otro negocio", async () => {
    expect(await entregarQuincena(e.ctx.admin, e.motos.id, { desde: hoy, conteo: [{ productoId: cerveza, contado: "2.5" }] }))
      .toMatchObject({ ok: false });
    expect(await entregarQuincena(e.ctx.admin, e.motos.id, { desde: hoy, conteo: [{ productoId: cerveza, contado: "-1" }] }))
      .toMatchObject({ ok: false });
    expect(await entregarQuincena(e.ctx.admin, e.motos.id, { desde: "2099-01-01", conteo: [] })).toMatchObject({ ok: false });
    const ajeno = await prisma.producto.create({
      data: { empresaId: e.camila.id, negocioId: e.ferreteria.id, codigo: "F1", nombre: "Tornillo", costo: 100, precioVenta: 200, stock: "5" },
    });
    expect(await entregarQuincena(e.ctx.admin, e.motos.id, { desde: hoy, conteo: [{ productoId: ajeno.id, contado: "1" }] }))
      .toMatchObject({ ok: false });
    expect(await stock(ajeno.id)).toBe("5");
    expect(await prisma.entregaQuincena.count()).toBe(0);
  });
});

describe("recibir", () => {
  it("la recibe el otro socio con su usuario; quien entregó no puede", async () => {
    const r = await entregarQuincena(e.ctx.admin, e.motos.id, { desde: hoy, conteo: [] });
    if (!r.ok) throw new Error(r.error);
    expect(await recibirQuincena(e.ctx.admin, r.id)).toMatchObject({ ok: false });
    expect((await verEntrega(socio2, r.id))?.puedeRecibir).toBe(true);
    expect(await recibirQuincena(socio2, r.id, "Todo bien")).toMatchObject({ ok: true });
    const v = await verEntrega(e.ctx.admin, r.id);
    expect(v).toMatchObject({ estado: "RECIBIDA", recibeNombre: "Pedro", notaRecibe: "Todo bien", puedeRecibir: false });
    expect(await recibirQuincena(socio2, r.id)).toMatchObject({ ok: false });
    const auditoria = await prisma.auditoria.findMany({ where: { entidad: "EntregaQuincena" }, orderBy: { creadoEn: "asc" } });
    expect(auditoria.map((a) => a.accion)).toEqual(["ENTREGA_QUINCENA", "RECIBE_QUINCENA"]);
  });
});

describe("permisos y aislamiento", () => {
  it("el cajero no cuenta ni ve entregas", async () => {
    await expect(productosParaContar(e.ctx.cajero, e.motos.id)).rejects.toThrow(AccesoDenegado);
    await expect(entregarQuincena(e.ctx.cajero, e.motos.id, { desde: hoy, conteo: [] })).rejects.toThrow(AccesoDenegado);
  });

  it("el socio de otro negocio y la otra empresa no ven ni reciben la entrega", async () => {
    const r = await entregarQuincena(e.ctx.admin, e.motos.id, { desde: hoy, conteo: [{ productoId: cerveza, contado: "24" }] });
    if (!r.ok) throw new Error(r.error);
    expect(await verEntrega(e.ctx.socio, r.id)).toBeNull();
    expect(await verEntrega(e.ctx.adminOtra, r.id)).toBeNull();
    expect(await recibirQuincena(e.ctx.socio, r.id)).toMatchObject({ ok: false });
    expect(await recibirQuincena(e.ctx.adminOtra, r.id)).toMatchObject({ ok: false });
    await expect(listarEntregas(e.ctx.socio, e.motos.id)).rejects.toThrow(AccesoDenegado);
    await expect(entregarQuincena(e.ctx.adminOtra, e.motos.id, { desde: hoy, conteo: [] })).rejects.toThrow(AccesoDenegado);
  });

  it("solo salen para contar los productos que llevan stock", async () => {
    await prisma.producto.update({ where: { id: aguardiente }, data: { controlaStock: false } });
    const lista = await productosParaContar(e.ctx.admin, e.motos.id);
    expect(lista.map((p) => p.nombre)).toEqual(["Carne de res", "Cerveza"]);
    expect(lista[0]).toMatchObject({ unidad: expect.any(String), fraccionado: true, stock: "10.5", costo: 20000 });
  });
});
