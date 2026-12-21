// Estilo "Lujo editorial" del catálogo: aromas con color, líneas con foto y filtro por aroma,
// siempre solo con lo de la tienda pública (nada de otro local).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { colorAroma } from "@/lib/catalogo/aromas";
import { guardarConfigCatalogo } from "@/lib/datos/catalogo";
import { aromasCatalogo, buscarTienda, lineasCatalogo, listarCatalogo } from "@/lib/datos/catalogo-publico";
import { prisma } from "@/lib/datos/cliente";
import { crearPrenda } from "@/lib/datos/prendas";
import { claveVariante } from "@/lib/inventario/prendas";
import { crearEscenario, type Escenario } from "./escenario";

let e: Escenario;
beforeEach(async () => {
  e = await crearEscenario();
});
afterAll(() => prisma.$disconnect());

async function prenda(nombre: string, aromas: string[], negocioId = e.motos.id, ctx = e.ctx.admin) {
  const cantidades: Record<string, string> = {};
  for (const a of aromas) cantidades[claveVariante(a, "")] = "2";
  const r = await crearPrenda(ctx, negocioId, {
    nombre,
    costo: "10.000",
    precioVenta: "29.000",
    porcentajeIva: "0",
    stockMinimo: "1",
    tallas: aromas,
    colores: [],
    cantidades,
  });
  if (!r.ok) throw new Error(r.error);
}

async function tienda(slug: string, negocioId: string, ctx = e.ctx.admin) {
  const r = await guardarConfigCatalogo(ctx, negocioId, { activo: true, slug, whatsapp: "300 123 4567", mostrarCantidad: false });
  if (!r.ok) throw new Error(r.error);
  const t = await buscarTienda(slug);
  if (!t) throw new Error("sin tienda");
  return t;
}

describe("color de cada aroma", () => {
  it("adivina por el nombre y da siempre el mismo tono si no hay pista", () => {
    expect(colorAroma("Mango Pop")).toBe("#f2c14e");
    expect(colorAroma("Green Glow")).toBe("#8fd16a");
    expect(colorAroma("Golden Pearl")).toBe("#d4ab5c");
    expect(colorAroma("Xyz")).toBe(colorAroma("xyz"));
    expect(colorAroma("Xyz")).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe("catálogo editorial", () => {
  it("empieza en estilo clásico y cuenta aromas sin mezclar otra tienda", async () => {
    await prenda("Body splash", ["Golden Pearl", "Lirio blanco"]);
    await prenda("Exfoliante", ["Golden Pearl"]);
    await prenda("Crema ajena", ["Golden Pearl", "Solo ajeno"], e.tiendaOtra.id, e.ctx.adminOtra);
    const t = await tienda("kashle-prueba", e.motos.id);
    expect(t.estilo).toBe("clasico");
    const aromas = await aromasCatalogo(t);
    expect(aromas).toEqual([
      { nombre: "Golden Pearl", productos: 2 },
      { nombre: "Lirio blanco", productos: 1 },
    ]);
  });

  it("filtra por aroma sin importar mayúsculas", async () => {
    await prenda("Body splash", ["Golden Pearl", "Lirio blanco"]);
    await prenda("Exfoliante", ["Golden Pearl"]);
    const t = await tienda("kashle-prueba", e.motos.id);
    const r = await listarCatalogo(t, { talla: "golden pearl" });
    expect(r.total).toBe(2);
    const ninguno = await listarCatalogo(t, { talla: "Solo ajeno" });
    expect(ninguno.total).toBe(0);
  });

  it("lee estilo, franja e Instagram de la tienda", async () => {
    await prisma.negocio.update({
      where: { id: e.motos.id },
      data: { catalogoEstilo: "editorial", catalogoAviso: "Entregas en Medellín", catalogoInstagram: "kashle_body.care" },
    });
    const t = await tienda("kashle-prueba", e.motos.id);
    expect(t).toMatchObject({ estilo: "editorial", aviso: "Entregas en Medellín", instagram: "kashle_body.care" });
    expect(await lineasCatalogo(t)).toEqual([]);
  });
});
