// Banners propios en la portada del catálogo (KASHLÉ): solo quien administra los pone,
// cada local tiene los suyos y el público solo ve los de esa tienda.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { AccesoDenegado } from "@/lib/datos/alcance";
import {
  agregarBanner,
  bannersPublicos,
  fotoBannerPublica,
  hrefBanner,
  listarBanners,
  MAX_BANNERS,
  moverBanner,
  opcionesEnlaceBanner,
  quitarBanner,
} from "@/lib/datos/banners";
import { guardarConfigCatalogo } from "@/lib/datos/catalogo";
import { buscarTienda } from "@/lib/datos/catalogo-publico";
import { prisma } from "@/lib/datos/cliente";
import { crearEscenario, type Escenario } from "./escenario";

const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x10, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20]);

let e: Escenario;
beforeEach(async () => {
  e = await crearEscenario();
});
afterAll(() => prisma.$disconnect());

const poner = (titulo: string, extra: object = {}) => agregarBanner(e.ctx.admin, e.motos.id, { titulo, ...extra }, WEBP);

describe("Banners del catálogo", () => {
  it("se ponen, se ordenan y se quitan, y quedan en el historial", async () => {
    const a = await poner("Regala amor propio", { texto: "Kits de Navidad", enlace: "f:promo" });
    const b = await poner("Nuevos aromas");
    expect(a.ok && b.ok).toBe(true);
    expect((await listarBanners(e.ctx.admin, e.motos.id)).map((x) => x.titulo)).toEqual(["Regala amor propio", "Nuevos aromas"]);

    await moverBanner(e.ctx.admin, b.ok ? b.id : "", -1);
    expect((await listarBanners(e.ctx.admin, e.motos.id)).map((x) => x.titulo)).toEqual(["Nuevos aromas", "Regala amor propio"]);

    await quitarBanner(e.ctx.admin, a.ok ? a.id : "");
    expect((await listarBanners(e.ctx.admin, e.motos.id)).map((x) => x.titulo)).toEqual(["Nuevos aromas"]);
    expect(await prisma.auditoria.count({ where: { entidad: "BannerCatalogo" } })).toBe(3);
  });

  it("acepta un banner de solo imagen, sin frase", async () => {
    expect((await poner("   ")).ok).toBe(true);
    expect((await listarBanners(e.ctx.admin, e.motos.id)).map((x) => x.titulo)).toEqual([""]);
  });

  it("revisa la frase, el enlace, la foto y el máximo", async () => {
    expect((await poner("x".repeat(41))).ok).toBe(false);
    expect((await poner("Hola", { enlace: "https://otro-sitio.com" })).ok).toBe(false);
    expect((await agregarBanner(e.ctx.admin, e.motos.id, { titulo: "Hola" }, new Uint8Array([1, 2, 3]))).ok).toBe(false);
    for (let i = 0; i < MAX_BANNERS; i++) expect((await poner(`B${i}`)).ok).toBe(true);
    expect((await poner("Uno más")).ok).toBe(false);
  });

  it("el cajero, el socio de otro local y otra empresa no pueden tocarlos", async () => {
    const r = await poner("Solo admin");
    const id = r.ok ? r.id : "";
    await expect(agregarBanner(e.ctx.cajero, e.motos.id, { titulo: "x" }, WEBP)).rejects.toThrow();
    await expect(listarBanners(e.ctx.socio, e.motos.id)).rejects.toThrow(AccesoDenegado);
    await expect(listarBanners(e.ctx.adminOtra, e.motos.id)).rejects.toThrow(AccesoDenegado);
    expect((await quitarBanner(e.ctx.adminOtra, id)).ok).toBe(false);
    await expect(quitarBanner(e.ctx.cajero, id)).rejects.toThrow();
    expect(await prisma.bannerCatalogo.count()).toBe(1);
  });

  it("el público ve los banners de esa tienda y nada más", async () => {
    await guardarConfigCatalogo(e.ctx.admin, e.motos.id, { activo: true, slug: "kashle", whatsapp: "300 123 4567" });
    const r = await poner("Regala amor propio", { enlace: "cat:Exfoliantes" });
    const otro = await agregarBanner(e.ctx.admin, e.ferreteria.id, { titulo: "Ferretería" }, WEBP);
    const tienda = (await buscarTienda("kashle"))!;
    const lista = await bannersPublicos(tienda);
    expect(lista.map((b) => b.titulo)).toEqual(["Regala amor propio"]);
    expect(lista[0].href).toBe("/c/kashle?cat=Exfoliantes");
    expect((await fotoBannerPublica(tienda, r.ok ? r.id : ""))?.tipo).toBe("image/webp");
    expect(await fotoBannerPublica(tienda, otro.ok ? otro.id : "")).toBeNull();
  });

  it("los enlaces quedan dentro del catálogo", () => {
    expect(hrefBanner("kashle", "f:promo")).toBe("/c/kashle?f=promo");
    expect(hrefBanner("kashle", "p:abc")).toBe("/c/kashle/p/abc");
    expect(hrefBanner("kashle", null)).toBeNull();
  });

  it("ofrece las categorías y productos del local", async () => {
    const o = await opcionesEnlaceBanner(e.ctx.admin, e.motos.id);
    expect(Array.isArray(o.categorias) && Array.isArray(o.productos)).toBe(true);
  });
});
