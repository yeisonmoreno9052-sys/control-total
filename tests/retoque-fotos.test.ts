// Retoque de fotos del catálogo: encuadre completo en 4:5 (sin recortar) y luz.
import { describe, expect, it } from "vitest";
import { SALIDA, curvaDeLuz, encuadrar, mejorarPixeles } from "@/lib/retoque/mejora";

describe("encuadrar", () => {
  it("una foto angosta queda completa, centrada y con bandas a los lados", () => {
    const c = encuadrar(529, 770); // la foto del jean
    expect(c.bandas).toBe(true);
    expect(c.alto).toBe(SALIDA.alto);
    expect(c.ancho).toBeLessThan(SALIDA.ancho);
    expect(c.x * 2 + c.ancho).toBeGreaterThanOrEqual(SALIDA.ancho - 1);
    expect(c.y).toBe(0);
    expect(c.ancho / c.alto).toBeCloseTo(529 / 770, 2);
  });

  it("una foto horizontal queda completa con bandas arriba y abajo", () => {
    const c = encuadrar(1600, 1200);
    expect(c.ancho).toBe(SALIDA.ancho);
    expect(c.alto).toBe(750);
    expect(c.y).toBe(250);
  });

  it("una foto casi 4:5 llena el cuadro sin bandas", () => {
    expect(encuadrar(808, 1000)).toEqual({ x: 0, y: 0, ancho: SALIDA.ancho, alto: SALIDA.alto, bandas: false });
  });
});

describe("curvaDeLuz", () => {
  it("una foto oscura y apagada se aclara", () => {
    const luces = Array.from({ length: 1000 }, (_, i) => 30 + (i % 120)); // 30 a 149
    const t = curvaDeLuz(luces);
    expect(t[90]).toBeGreaterThan(94);
    expect(t[149]).toBeGreaterThan(160);
  });

  it("una foto bien iluminada casi no cambia", () => {
    const luces = Array.from({ length: 1000 }, (_, i) => i % 256);
    const t = curvaDeLuz(luces);
    for (const v of [0, 64, 128, 200, 255]) expect(Math.abs(t[v] - v)).toBeLessThanOrEqual(4);
  });

  it("siempre va de menos a más (no invierte tonos)", () => {
    const t = curvaDeLuz([40, 80, 120, 160]);
    for (let v = 1; v < 256; v++) expect(t[v]).toBeGreaterThanOrEqual(t[v - 1]);
  });
});

describe("mejorarPixeles", () => {
  it("no rompe una foto pareja ni la deja transparente", () => {
    const rgba = new Uint8ClampedArray(20 * 20 * 4);
    for (let i = 0; i < rgba.length; i += 4) {
      rgba[i] = 120;
      rgba[i + 1] = 140;
      rgba[i + 2] = 180;
      rgba[i + 3] = 255;
    }
    mejorarPixeles(rgba, 20, 20);
    for (let i = 3; i < rgba.length; i += 4) expect(rgba[i]).toBe(255);
    expect(rgba[0]).toBeGreaterThan(0);
    expect(rgba[2]).toBeGreaterThan(rgba[0]); // sigue siendo azul
  });
});
