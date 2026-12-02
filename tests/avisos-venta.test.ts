// Avisos de venta al celular: a quién le llegan.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { destinatarios, textoMedios, clavesAvisos } from "@/lib/datos/avisos-venta";
import { guardarSuscripcion, quitarSuscripcion } from "@/lib/datos/avisos";
import { prisma } from "@/lib/datos/cliente";
import { crearEscenario, type Escenario } from "./escenario";

let e: Escenario;

beforeEach(async () => {
  e = await crearEscenario();
});

afterAll(() => prisma.$disconnect());

const sub = (n: string) => ({ endpoint: `https://push.example.com/${n}`, keys: { p256dh: "clave", auth: "auth" } });

describe("avisos de venta", () => {
  it("le llegan al administrador y al socio del negocio, nunca a quien vendió ni a otra empresa", async () => {
    await guardarSuscripcion(e.ctx.admin, sub("admin"));
    await guardarSuscripcion(e.ctx.socio, sub("socio"));
    await guardarSuscripcion(e.ctx.adminOtra, sub("otra"));

    // El socio de la ferretería no se entera de las ventas de motos.
    const motos = await destinatarios(e.camila.id, e.motos.id, e.ctx.cajero.usuarioId);
    expect(motos.map((s) => s.endpoint)).toEqual([sub("admin").endpoint]);

    const ferreteria = await destinatarios(e.camila.id, e.ferreteria.id, e.ctx.cajero.usuarioId);
    expect(ferreteria.map((s) => s.endpoint)).toContain(sub("socio").endpoint);

    // La dueña vendió: no se avisa a sí misma.
    const propia = await destinatarios(e.camila.id, e.ferreteria.id, e.ctx.admin.usuarioId);
    expect(propia.map((s) => s.endpoint)).toEqual([sub("socio").endpoint]);

    expect((await destinatarios(e.otra.id, e.tiendaOtra.id, "nadie")).map((s) => s.endpoint)).toEqual([sub("otra").endpoint]);
  });

  it("el cajero no activa avisos y cada quien apaga solo los suyos", async () => {
    await expect(guardarSuscripcion(e.ctx.cajero, sub("cajero"))).rejects.toThrow();
    await guardarSuscripcion(e.ctx.admin, sub("a"));
    await quitarSuscripcion(e.ctx.socio, sub("a").endpoint);
    expect(await prisma.suscripcionAviso.count()).toBe(1);
    await quitarSuscripcion(e.ctx.admin, sub("a").endpoint);
    expect(await prisma.suscripcionAviso.count()).toBe(0);
  });

  it("las claves del servidor se crean una sola vez", async () => {
    const a = await clavesAvisos();
    const b = await clavesAvisos();
    expect(a.publica).toBe(b.publica);
    expect(a.publica.length).toBeGreaterThan(40);
  });

  it("dice el medio de pago en palabras", () => {
    expect(textoMedios(["EFECTIVO"])).toBe("efectivo");
    expect(textoMedios(["EFECTIVO", "TRANSFERENCIA"])).toBe("mixto");
  });
});
