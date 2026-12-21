// Soporte: EMY TELECOM pone las fotos de los productos de un local del cliente sin su clave.
// Solo el superadmin, solo en productos de ese local de esa empresa.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/datos/cliente";
import {
  cargarSuperadmin,
  fotoProductoLocal,
  ponerFotoLocal,
  ponerFotoPorArchivoLocal,
  productosParaFotosLocal,
  type ContextoEmy,
} from "@/lib/datos/emy";
import { crearProducto } from "@/lib/datos/inventario";
import { esquemaProducto } from "@/lib/inventario/esquemas";
import { crearEscenario, type Escenario } from "./escenario";

let e: Escenario;
let ce: ContextoEmy;
beforeEach(async () => {
  e = await crearEscenario();
  const u = await prisma.usuario.create({ data: { usuario: "emy", nombre: "Yeison", rol: "SUPERADMIN", hashContrasena: "x" } });
  ce = (await cargarSuperadmin(u.id))!;
});
afterAll(() => prisma.$disconnect());

const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x10, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20]);

async function producto(ctx: typeof e.ctx.admin, negocioId: string, codigo: string, nombre: string) {
  const r = await crearProducto(
    ctx,
    negocioId,
    esquemaProducto.parse({
      codigo, nombre, costo: "0", precioVenta: "42000", stockMinimo: "0",
      unidad: "UNIDAD", fraccionado: false, porcentajeIva: 0, condicion: "NUEVO", controlaStock: false, botonRapido: false,
    }),
    "0",
  );
  if (!r.ok) throw new Error(r.error);
  return r.id;
}

describe("poner fotos desde el panel de EMY", () => {
  it("lista los productos sin foto del local y pone la foto una por una o por nombre de archivo", async () => {
    const kiwi = await producto(e.ctx.admin, e.ferreteria.id, "KS-001", "Exfoliante Kiwi");
    const mango = await producto(e.ctx.admin, e.ferreteria.id, "KS-002", "Exfoliante Mango");
    await producto(e.ctx.admin, e.motos.id, "M-1", "Casco");

    const antes = await productosParaFotosLocal(ce, e.camila.id, e.ferreteria.id, { foto: "sin" });
    expect(antes?.cuenta).toEqual({ sin: 2, con: 0 });
    expect(antes?.resultado.productos.map((p) => p.codigo).sort()).toEqual(["KS-001", "KS-002"]);

    expect(await ponerFotoLocal(ce, e.camila.id, e.ferreteria.id, kiwi, WEBP)).toMatchObject({ ok: true });
    expect(await ponerFotoPorArchivoLocal(ce, e.camila.id, e.ferreteria.id, "KS-002 Exfoliante Mango.webp", WEBP)).toMatchObject({ ok: true, producto: "Exfoliante Mango" });

    expect((await productosParaFotosLocal(ce, e.camila.id, e.ferreteria.id, {}))?.cuenta).toEqual({ sin: 0, con: 2 });
    expect(await fotoProductoLocal(ce, e.camila.id, e.ferreteria.id, mango)).not.toBeNull();
  });

  it("no toca productos de otro local, de otra empresa, ni deja entrar a quien no es superadmin", async () => {
    const casco = await producto(e.ctx.admin, e.motos.id, "M-1", "Casco");
    const ajeno = await producto(e.ctx.adminOtra, e.tiendaOtra.id, "X-1", "Ajeno");

    // Producto de motos pedido por el local ferretería: no se toca.
    expect(await ponerFotoLocal(ce, e.camila.id, e.ferreteria.id, casco, WEBP)).toMatchObject({ ok: false });
    // Local de otra empresa con el id de Camila: no existe.
    expect(await ponerFotoLocal(ce, e.camila.id, e.tiendaOtra.id, ajeno, WEBP)).toMatchObject({ ok: false });
    expect(await productosParaFotosLocal(ce, e.camila.id, e.tiendaOtra.id, {})).toBeNull();
    expect(await ponerFotoPorArchivoLocal(ce, e.camila.id, e.ferreteria.id, "M-1.webp", WEBP)).toMatchObject({ ok: false });
    await expect(ponerFotoLocal(null as unknown as ContextoEmy, e.camila.id, e.motos.id, casco, WEBP)).rejects.toThrow();
    expect(await prisma.fotoProducto.count()).toBe(0);
  });
});
