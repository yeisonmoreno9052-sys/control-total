// Soporte: EMY TELECOM carga el Excel de productos de un local del cliente sin su clave.
// Solo el superadmin, solo en un local de esa empresa, y queda en el Historial del cliente.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/datos/cliente";
import { cargarSuperadmin, importarInventarioLocal, type ContextoEmy } from "@/lib/datos/emy";
import { crearEscenario, type Escenario } from "./escenario";

let e: Escenario;
let ce: ContextoEmy;
beforeEach(async () => {
  e = await crearEscenario();
  const u = await prisma.usuario.create({ data: { usuario: "emy", nombre: "Yeison", rol: "SUPERADMIN", hashContrasena: "x" } });
  ce = (await cargarSuperadmin(u.id))!;
});
afterAll(() => prisma.$disconnect());

async function excel() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Productos");
  ws.addRow(["Código", "Prenda", "Aroma", "Categoría", "Precio de venta", "Stock"]);
  ws.addRow(["KS-001", "Exfoliante 350 ml", "Kiwi", "Cuidado corporal", 42000, 10]);
  ws.addRow(["KS-002", "Exfoliante 350 ml", "Mango", "Cuidado corporal", 42000, 7]);
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

describe("cargar inventario desde el panel de EMY", () => {
  it("revisa primero, guarda al confirmar y deja rastro en los dos historiales", async () => {
    const archivo = await excel();
    const vista = await importarInventarioLocal(ce, e.camila.id, e.ferreteria.id, archivo, "kashle.xlsx", false);
    expect(vista).toMatchObject({ ok: true, nuevos: 2 });
    expect(await prisma.producto.count({ where: { codigo: { startsWith: "KS-" } } })).toBe(0);

    const r = await importarInventarioLocal(ce, e.camila.id, e.ferreteria.id, archivo, "kashle.xlsx", true);
    expect(r).toMatchObject({ ok: true, nuevos: 2 });
    const productos = await prisma.producto.findMany({ where: { codigo: { startsWith: "KS-" } }, orderBy: { codigo: "asc" } });
    expect(productos.map((p) => [p.negocioId, p.empresaId, p.talla, Number(p.stock)])).toEqual([
      [e.ferreteria.id, e.camila.id, "Kiwi", 10],
      [e.ferreteria.id, e.camila.id, "Mango", 7],
    ]);
    const audit = await prisma.auditoria.findFirstOrThrow({ where: { accion: "IMPORTACION", negocioId: e.ferreteria.id } });
    expect(audit.detalle).toMatchObject({ soporteEmy: true, nuevos: 2 });
    expect(await prisma.accionEmy.count({ where: { accion: "IMPORTAR_INVENTARIO", empresaId: e.camila.id } })).toBe(1);
  });

  it("la columna Bajo pedido marca, desmarca o deja igual cada producto", async () => {
    const libro = async (filas: (string | number)[][]) => {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("Productos");
      ws.addRow(["Código", "Nombre", "Precio de venta", "Stock", "Bajo pedido"]);
      filas.forEach((f) => ws.addRow(f));
      return new Uint8Array(await wb.xlsx.writeBuffer());
    };
    const cargar = async (filas: (string | number)[][]) =>
      importarInventarioLocal(ce, e.camila.id, e.ferreteria.id, await libro(filas), "juanito.xlsx", true);
    const marcas = async () =>
      (await prisma.producto.findMany({ where: { codigo: { startsWith: "KS-" } }, orderBy: { codigo: "asc" } })).map((p) => p.bajoPedido);

    expect(await cargar([["KS-093", "Pretzel Chantilly", 38000, 0, "sí"], ["KS-094", "Be my Cookie", 28000, 0, ""]])).toMatchObject({ ok: true, nuevos: 2 });
    expect(await marcas()).toEqual([true, false]);
    // Vacío no cambia lo que ya tenía; "no" lo quita.
    expect(await cargar([["KS-093", "Pretzel Chantilly", 38000, 0, ""], ["KS-094", "Be my Cookie", 28000, 0, "si"]])).toMatchObject({ ok: true });
    expect(await marcas()).toEqual([true, true]);
    await cargar([["KS-093", "Pretzel Chantilly", 38000, 0, "no"]]);
    expect(await marcas()).toEqual([false, true]);
    expect(await cargar([["KS-095", "Body Party", 38000, 0, "tal vez"]])).toMatchObject({ ok: false });
  });

  it("no carga en un local de otra empresa ni deja entrar a quien no es superadmin", async () => {
    const archivo = await excel();
    expect(await importarInventarioLocal(ce, e.camila.id, e.tiendaOtra.id, archivo, "x.xlsx", true)).toBeNull();
    await expect(importarInventarioLocal(null as unknown as ContextoEmy, e.camila.id, e.ferreteria.id, archivo, "x.xlsx", true)).rejects.toThrow();
    expect(await prisma.producto.count({ where: { codigo: { startsWith: "KS-" } } })).toBe(0);
  });
});
