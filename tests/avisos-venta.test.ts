// Avisos de venta al celular: a quién le llegan.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { destinatarios, destinatariosCierre, textoMedios, clavesAvisos, textoCierre } from "@/lib/datos/avisos-venta";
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

  it("el aviso de cierre dice ventas, egresos y si cuadró", () => {
    const base = { negocio: "Ferretería", quien: "Juan", ventas: 1250000, cantidadVentas: 32, efectivo: 800000, transferencia: 450000, egresos: 120000, diferencia: 0 };
    const a = textoCierre(base);
    expect(a.titulo).toBe("Caja cerrada · Ferretería");
    expect(a.cuerpo).toContain("Ventas $ 1.250.000 (32)");
    expect(a.cuerpo).toContain("Egresos $ 120.000");
    expect(a.cuerpo).toContain("Cuadró exacto · cerró Juan");
    expect(textoCierre({ ...base, diferencia: -5000 }).cuerpo).toContain("Faltaron $ 5.000");
    expect(textoCierre({ ...base, diferencia: 2000 }).cuerpo).toContain("Sobraron $ 2.000");
  });

  it("el resumen del cierre le llega solo al socio que tiene la quincena", async () => {
    await guardarSuscripcion(e.ctx.admin, sub("admin"));
    await guardarSuscripcion(e.ctx.socio, sub("socio"));
    const quienes = async () => (await destinatariosCierre(e.camila.id, e.ferreteria.id)).map((s) => s.endpoint).sort();
    // Sin quincenas: a todos, también a quien cerró.
    expect(await quienes()).toEqual([sub("admin").endpoint, sub("socio").endpoint]);

    const entrega = {
      empresaId: e.camila.id, negocioId: e.ferreteria.id, desde: new Date("2026-12-01"), hasta: new Date("2026-12-15"),
      entregaId: e.ctx.admin.usuarioId, entregaNombre: "Camila", resumen: {},
    };
    // Entregada pero sin recibir: todavía a los dos.
    await prisma.entregaQuincena.create({ data: { ...entrega, numero: 1 } });
    expect(await quienes()).toHaveLength(2);
    // El socio la recibió: ahora solo a él.
    await prisma.entregaQuincena.update({
      where: { negocioId_numero: { negocioId: e.ferreteria.id, numero: 1 } },
      data: { estado: "RECIBIDA", recibeId: e.ctx.socio.usuarioId, recibeNombre: "Socio", recibidaEn: new Date() },
    });
    expect(await quienes()).toEqual([sub("socio").endpoint]);
  });
});
