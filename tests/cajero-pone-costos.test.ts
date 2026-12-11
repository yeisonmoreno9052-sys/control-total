// Permiso "Puede poner el precio de compra": la vendedora que crea productos escribe el costo
// cuando llega mercancía, sin ver reportes ni utilidades. Sin el permiso el costo nunca le llega.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/datos/cliente";
import { cargarContexto, type Contexto } from "@/lib/datos/contexto";
import { actualizarProducto, crearProducto } from "@/lib/datos/inventario";
import { crearPrenda } from "@/lib/datos/prendas";
import { costoParaEditar, obtenerProducto } from "@/lib/datos/productos";
import { crearUsuario, editarUsuario } from "@/lib/datos/usuarios";
import { esquemaProducto } from "@/lib/inventario/esquemas";
import { claveVariante } from "@/lib/inventario/prendas";
import { puedeEscribirCostos, puedeVerCostos } from "@/lib/permisos";
import { crearEscenario, type Escenario } from "./escenario";

let e: Escenario;
beforeEach(async () => {
  e = await crearEscenario();
});
afterAll(() => prisma.$disconnect());

const producto = (extra: Record<string, unknown> = {}) =>
  esquemaProducto.parse({
    codigo: "BLU-1", nombre: "Blusa", costo: "24000", precioVenta: "45000", stockMinimo: "0",
    unidad: "UNIDAD", fraccionado: false, porcentajeIva: 0, condicion: "NUEVO", controlaStock: false,
    ...extra,
  });

async function vendedora(permisos: { puedeCrearProductos?: boolean; puedePonerCostos?: boolean; rol?: string }): Promise<Contexto> {
  const r = await crearUsuario(e.ctx.admin, {
    nombre: "Luciana", usuario: "luciana", contrasena: "Tienda-2026", rol: permisos.rol ?? "CAJERO", negocios: [e.motos.id],
    puedeCrearProductos: permisos.puedeCrearProductos ?? true, puedePonerCostos: permisos.puedePonerCostos ?? true,
  });
  if (!r.ok) throw new Error(r.error);
  const ctx = await cargarContexto(r.id);
  if (!ctx) throw new Error("sin contexto");
  return ctx;
}

describe("cajero que pone el precio de compra", () => {
  it("con el permiso crea productos y prendas con su costo, pero sigue sin ver reportes", async () => {
    const luciana = await vendedora({});
    expect(luciana.puedePonerCostos).toBe(true);
    expect(puedeEscribirCostos(luciana)).toBe(true);
    expect(puedeVerCostos(luciana)).toBe(false);

    const r = await crearProducto(luciana, e.motos.id, producto(), "0");
    if (!r.ok) throw new Error(r.error);
    expect((await prisma.producto.findUniqueOrThrow({ where: { id: r.id } })).costo).toBe(24000);
    // Las demás pantallas siguen sin traer el costo.
    expect((await obtenerProducto(luciana, r.id))?.costo).toBeUndefined();

    const p = await crearPrenda(luciana, e.motos.id, {
      nombre: "Jean Nina", costo: "38.000", precioVenta: "75.000", porcentajeIva: "0", stockMinimo: "0",
      tallas: ["8", "10"], colores: [], cantidades: { [claveVariante("8", null)]: "2" },
    });
    if (!p.ok) throw new Error(p.error);
    const variantes = await prisma.producto.findMany({ where: { prendaId: p.prendaId } });
    expect(variantes.map((v) => v.costo)).toEqual([38000, 38000]);
  });

  it("al editar ve y cambia el costo, y queda en el historial", async () => {
    const luciana = await vendedora({});
    const r = await crearProducto(e.ctx.admin, e.motos.id, producto(), "0");
    if (!r.ok) throw new Error(r.error);
    expect(await costoParaEditar(luciana, r.id)).toBe(24000);

    expect((await actualizarProducto(luciana, r.id, producto({ costo: "26000" }))).ok).toBe(true);
    expect((await prisma.producto.findUniqueOrThrow({ where: { id: r.id } })).costo).toBe(26000);
    const cambio = await prisma.auditoria.findFirstOrThrow({ where: { accion: "CAMBIO_PRECIO", entidadId: r.id } });
    expect(cambio.usuarioId).toBe(luciana.usuarioId);
  });

  it("sin el permiso el costo queda en 0 y no se le entrega", async () => {
    const sinPermiso = await vendedora({ puedePonerCostos: false });
    expect(puedeEscribirCostos(sinPermiso)).toBe(false);
    const r = await crearProducto(sinPermiso, e.motos.id, producto(), "0");
    if (!r.ok) throw new Error(r.error);
    expect((await prisma.producto.findUniqueOrThrow({ where: { id: r.id } })).costo).toBe(0);
    expect(await costoParaEditar(sinPermiso, r.id)).toBeNull();
    expect(await costoParaEditar(e.ctx.cajero, r.id)).toBeNull();
  });

  it("el permiso no cuenta si no crea productos ni si no es cajero", async () => {
    const noCrea = await vendedora({ puedeCrearProductos: false });
    expect(noCrea.puedePonerCostos).toBe(false);
    expect((await prisma.usuario.findUniqueOrThrow({ where: { id: noCrea.usuarioId } })).puedePonerCostos).toBe(false);

    const r = await editarUsuario(e.ctx.admin, noCrea.usuarioId, {
      nombre: "Luciana", rol: "SOCIO", negocios: [e.motos.id], puedeCrearProductos: true, puedePonerCostos: true,
    });
    expect(r.ok).toBe(true);
    expect((await prisma.usuario.findUniqueOrThrow({ where: { id: noCrea.usuarioId } })).puedePonerCostos).toBe(false);
  });

  it("dar el permiso queda en el historial", async () => {
    const luciana = await vendedora({ puedePonerCostos: false });
    const r = await editarUsuario(e.ctx.admin, luciana.usuarioId, {
      nombre: "Luciana", rol: "CAJERO", negocios: [e.motos.id], puedeCrearProductos: true, puedePonerCostos: true,
    });
    expect(r.ok).toBe(true);
    expect((await cargarContexto(luciana.usuarioId))?.puedePonerCostos).toBe(true);
    const auditoria = await prisma.auditoria.findFirstOrThrow({ where: { accion: "EDICION_USUARIO", entidadId: luciana.usuarioId } });
    expect(JSON.stringify(auditoria.detalle)).toContain("puedePonerCostos");
  });
});
