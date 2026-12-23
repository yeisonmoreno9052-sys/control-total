// "Ideas para tu caja" (KASHLÉ): cajas de ejemplo con foto y productos que salen en
// "Arma tu caja de regalo". Solo quien administra las pone, con productos de su local,
// y el público solo ve las de esa tienda y solo si tiene la caja de regalo prendida.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { AccesoDenegado } from "@/lib/datos/alcance";
import { hrefBanner } from "@/lib/datos/banners";
import { guardarConfigCatalogo } from "@/lib/datos/catalogo";
import { buscarTienda } from "@/lib/datos/catalogo-publico";
import { prisma } from "@/lib/datos/cliente";
import { agregarIdeaCajaLocal, cargarSuperadmin, ideasCajaLocal } from "@/lib/datos/emy";
import { crearProducto } from "@/lib/datos/inventario";
import {
  agregarIdeaCaja,
  fotoIdeaPublica,
  ideasPublicas,
  listarIdeasCaja,
  MAX_IDEAS,
  moverIdeaCaja,
  productosParaIdea,
  quitarIdeaCaja,
} from "@/lib/datos/ideas-caja";
import { esquemaProducto } from "@/lib/inventario/esquemas";
import { crearEscenario, type Escenario } from "./escenario";

const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x10, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20]);

let e: Escenario;
let ids: string[];
beforeEach(async () => {
  e = await crearEscenario();
  ids = [];
  for (const c of ["KS-1", "KS-2", "KS-3", "KS-4"]) ids.push(await crear(e.motos.id, c));
});
afterAll(() => prisma.$disconnect());

async function crear(negocioId: string, codigo: string) {
  const r = await crearProducto(
    e.ctx.admin,
    negocioId,
    esquemaProducto.parse({
      codigo,
      nombre: `Exfoliante ${codigo}`,
      costo: "20000",
      precioVenta: "42000",
      stockMinimo: "0",
      unidad: "UNIDAD",
      fraccionado: false,
      porcentajeIva: 0,
      condicion: "NUEVO",
    }),
    "5",
  );
  if (!r.ok) throw new Error(r.error);
  return r.id;
}

const poner = (nombre: string, productoIds = ids.slice(0, 3)) => agregarIdeaCaja(e.ctx.admin, e.motos.id, { nombre, productoIds }, WEBP);

async function tienda(cajaRegalo = true) {
  const r = await guardarConfigCatalogo(e.ctx.admin, e.motos.id, { activo: true, slug: "kashle", whatsapp: "300 123 4567", cajaRegalo });
  if (!r.ok) throw new Error(r.error);
  return (await buscarTienda("kashle"))!;
}

describe("Ideas para tu caja", () => {
  it("se ponen, se ordenan y se quitan, y quedan en el historial", async () => {
    const a = await poner("Caja Golden Pearl");
    const b = await poner("Caja Faith", ids.slice(0, 4));
    expect(a.ok && b.ok).toBe(true);
    const lista = await listarIdeasCaja(e.ctx.admin, e.motos.id);
    expect(lista.map((x) => x.nombre)).toEqual(["Caja Golden Pearl", "Caja Faith"]);
    expect(lista[0].productos.map((p) => p.nombre)).toEqual(["Exfoliante KS-1", "Exfoliante KS-2", "Exfoliante KS-3"]);

    await moverIdeaCaja(e.ctx.admin, b.ok ? b.id : "", -1);
    expect((await listarIdeasCaja(e.ctx.admin, e.motos.id)).map((x) => x.nombre)).toEqual(["Caja Faith", "Caja Golden Pearl"]);

    await quitarIdeaCaja(e.ctx.admin, a.ok ? a.id : "");
    expect((await listarIdeasCaja(e.ctx.admin, e.motos.id)).map((x) => x.nombre)).toEqual(["Caja Faith"]);
    expect(await prisma.auditoria.count({ where: { entidad: "IdeaCaja" } })).toBe(3);
  });

  it("revisa el nombre, cuántos productos, la foto y el máximo", async () => {
    expect((await poner("")).ok).toBe(false);
    expect((await poner("Dos", ids.slice(0, 2))).ok).toBe(false);
    expect((await poner("Nueve", [...ids, ...ids, ids[0]])).ok).toBe(false);
    expect((await agregarIdeaCaja(e.ctx.admin, e.motos.id, { nombre: "x", productoIds: ids.slice(0, 3) }, new Uint8Array([1, 2, 3]))).ok).toBe(false);
    for (let i = 0; i < MAX_IDEAS; i++) expect((await poner(`Idea ${i}`)).ok).toBe(true);
    expect((await poner("Una más")).ok).toBe(false);
  });

  it("solo acepta productos del mismo local", async () => {
    const deFerreteria = await crear(e.ferreteria.id, "FE-1");
    expect((await poner("Mezclada", [ids[0], ids[1], deFerreteria])).ok).toBe(false);
    const opciones = await productosParaIdea(e.ctx.admin, e.motos.id);
    expect(opciones.map((p) => p.id)).not.toContain(deFerreteria);
  });

  it("el cajero, el socio de otro local y otra empresa no pueden tocarlas", async () => {
    const r = await poner("Solo admin");
    const id = r.ok ? r.id : "";
    await expect(agregarIdeaCaja(e.ctx.cajero, e.motos.id, { nombre: "x", productoIds: ids.slice(0, 3) }, WEBP)).rejects.toThrow();
    await expect(listarIdeasCaja(e.ctx.socio, e.motos.id)).rejects.toThrow(AccesoDenegado);
    await expect(listarIdeasCaja(e.ctx.adminOtra, e.motos.id)).rejects.toThrow(AccesoDenegado);
    expect((await quitarIdeaCaja(e.ctx.adminOtra, id)).ok).toBe(false);
    await expect(quitarIdeaCaja(e.ctx.cajero, id)).rejects.toThrow();
    expect(await prisma.ideaCaja.count()).toBe(1);
  });

  it("el público ve las de esa tienda, y solo con la caja de regalo prendida", async () => {
    const t = await tienda();
    const r = await poner("Caja Golden Pearl");
    const lista = await ideasPublicas(t);
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ nombre: "Caja Golden Pearl", productoIds: ids.slice(0, 3) });
    expect(lista[0].foto).toMatch(/^\/c\/kashle\/idea\//);
    expect((await fotoIdeaPublica(t, r.ok ? r.id : ""))?.tipo).toBe("image/webp");

    const otra = await agregarIdeaCaja(e.ctx.admin, e.ferreteria.id, { nombre: "Ferretería", productoIds: [] }, WEBP);
    expect(otra.ok).toBe(false);

    const apagada = await tienda(false);
    expect(await ideasPublicas(apagada)).toEqual([]);
  });

  it("un banner puede llevar a Arma tu caja de regalo si está prendida", () => {
    expect(hrefBanner("kashle", "regalo", true)).toBe("/c/kashle/regalo");
    expect(hrefBanner("kashle", "regalo", false)).toBeNull();
  });

  it("soporte EMY las pone sin la clave del cliente, solo en locales de ese cliente", async () => {
    const u = await prisma.usuario.create({ data: { usuario: "emy", nombre: "Yeison", rol: "SUPERADMIN", hashContrasena: "x" } });
    const ce = (await cargarSuperadmin(u.id))!;
    await tienda();
    const r = await agregarIdeaCajaLocal(ce, e.camila.id, e.motos.id, { nombre: "Caja Faith", productoIds: ids.slice(0, 3) }, WEBP);
    expect(r.ok).toBe(true);
    const datos = (await ideasCajaLocal(ce, e.camila.id, e.motos.id))!;
    expect(datos.listo).toBe(true);
    expect(datos.ideas.map((i) => i.nombre)).toEqual(["Caja Faith"]);
    // Local de otra empresa con el id de esta: no lo encuentra.
    expect(await ideasCajaLocal(ce, e.tiendaOtra.empresaId, e.motos.id)).toBeNull();
    expect((await agregarIdeaCajaLocal(ce, e.tiendaOtra.empresaId, e.motos.id, { nombre: "x", productoIds: ids.slice(0, 3) }, WEBP)).ok).toBe(false);
  });
});
