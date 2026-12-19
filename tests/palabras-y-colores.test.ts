// Tiendas de belleza (KASHLÉ): la talla se llama "aroma", se vende "producto" y no "prenda",
// y cada local puede tener los colores de su propia marca en el catálogo.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { describirLinea, mensajeLlego, mensajePedido } from "@/lib/catalogo/catalogo";
import { palabrasDe, PALABRAS_ROPA } from "@/lib/catalogo/palabras";
import { guardarConfigCatalogo, obtenerConfigCatalogo } from "@/lib/datos/catalogo";
import { buscarTienda } from "@/lib/datos/catalogo-publico";
import { prisma } from "@/lib/datos/cliente";
import { guardarPreferenciasVenta, obtenerPreferenciasVenta } from "@/lib/datos/negocios";
import { crearEscenario, type Escenario } from "./escenario";

let e: Escenario;
beforeEach(async () => {
  e = await crearEscenario();
});
afterAll(() => prisma.$disconnect());

describe("Palabras de la tienda", () => {
  it("ropa sigue diciendo talla y prenda", () => {
    expect(PALABRAS_ROPA.talla).toBe("Talla");
    expect(PALABRAS_ROPA.cosa).toBe("prenda");
    expect(describirLinea({ nombre: "Blusa Lina", talla: "M", color: "Negro" })).toBe("Blusa Lina · Talla M · Negro");
  });

  it("belleza dice aroma y producto, también en el WhatsApp del pedido", () => {
    const p = palabrasDe("Aroma");
    expect(p).toMatchObject({ talla: "Aroma", tallaMin: "aroma", tallas: "aromas", laTalla: "el", cosa: "producto", esta: "este" });
    expect(describirLinea({ nombre: "Exfoliante", talla: "Mango" }, p)).toBe("Exfoliante · Aroma Mango");

    const una = mensajePedido("KASHLÉ", [{ nombre: "Exfoliante", talla: "Mango", cantidad: 1, precio: 42000 }], null, null, [], p);
    expect(una).toContain("Me interesa este producto del catálogo");
    expect(una).toContain("Aroma: *Mango*");
    expect(una).not.toMatch(/prenda|Talla/);

    const varias = mensajePedido(
      "KASHLÉ",
      [
        { nombre: "Exfoliante", talla: "Mango", cantidad: 2, precio: 42000 },
        { nombre: "Body butter", talla: "Coco loco", cantidad: 1, precio: 29000 },
      ],
      7,
      "Andrea",
      [],
      p,
    );
    expect(varias).toContain("(3 productos)");
    expect(varias).toContain("Body butter · Aroma Coco loco");
    expect(mensajeLlego("KASHLÉ", { nombre: "Exfoliante", talla: "Mango" }, undefined, p)).toContain("¿Te lo separamos?");
  });

  it("una palabra desconocida vuelve a talla", () => {
    expect(palabrasDe("Cualquier cosa").talla).toBe("Talla");
    expect(palabrasDe(null).cosa).toBe("prenda");
  });
});

describe("Configurar aroma y colores", () => {
  it("el negocio guarda cómo se llama la talla y rechaza palabras que no están en la lista", async () => {
    const base = { ivaPorDefecto: "0", botonesRapidos: false, usaTallas: true };
    expect((await guardarPreferenciasVenta(e.ctx.admin, e.motos.id, { ...base, palabraTalla: "Aroma" })).ok).toBe(true);
    expect((await obtenerPreferenciasVenta(e.ctx.admin, e.motos.id)).palabraTalla).toBe("Aroma");
    expect((await guardarPreferenciasVenta(e.ctx.admin, e.motos.id, { ...base, palabraTalla: "<script>" })).ok).toBe(false);
    // Los otros negocios no cambian.
    expect((await obtenerPreferenciasVenta(e.ctx.admin, e.ferreteria.id)).palabraTalla).toBe("Talla");
  });

  it("el catálogo usa los colores del local si los tiene; si no, los de la empresa", async () => {
    const prender = (paleta?: string) =>
      guardarConfigCatalogo(e.ctx.admin, e.motos.id, { activo: true, slug: "kashle", whatsapp: "300 123 4567", paleta });
    expect((await prender()).ok).toBe(true);
    await prisma.empresa.update({ where: { id: e.camila.id }, data: { paleta: "dorado" } });
    expect((await buscarTienda("kashle"))?.paleta).toBe("dorado");

    expect((await prender("rosa")).ok).toBe(true);
    expect((await obtenerConfigCatalogo(e.ctx.admin, e.motos.id))?.paleta).toBe("rosa");
    expect((await buscarTienda("kashle"))?.paleta).toBe("rosa");

    expect((await prender("verde-limon")).ok).toBe(false);
    expect((await prender("")).ok).toBe(true);
    expect((await buscarTienda("kashle"))?.paleta).toBe("dorado");
  });

  it("el catálogo público habla con las palabras del local", async () => {
    await guardarConfigCatalogo(e.ctx.admin, e.motos.id, { activo: true, slug: "kashle", whatsapp: "300 123 4567" });
    expect((await buscarTienda("kashle"))?.palabras.cosa).toBe("prenda");
    await prisma.negocio.update({ where: { id: e.motos.id }, data: { palabraTalla: "Aroma" } });
    expect((await buscarTienda("kashle"))?.palabras.tallaMin).toBe("aroma");
  });
});
