// Panel de EMY TELECOM: solo el superadmin entra, crea clientes aislados, los
// suspende (y con eso no pueden ingresar) y la demo se reinicia sin tocar a nadie más.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { cifrarContrasena, verificarCredenciales } from "@/lib/datos/autenticacion";
import { prisma } from "@/lib/datos/cliente";
import { cargarContexto } from "@/lib/datos/contexto";
import { obtenerDemo, reiniciarDemo } from "@/lib/datos/demo";
import { obtenerEmpresa } from "@/lib/datos/empresa";
import {
  agregarBannerLocal,
  bannersLocal,
  cambiarEstadoCliente,
  cambiarFondo,
  cambiarFuncionesLocal,
  cambiarPaleta,
  cargarSuperadmin,
  contrasenaTemporal,
  crearCliente,
  estadoPago,
  listarClientes,
  moverBannerLocal,
  quitarBannerLocal,
  registrarPagoCliente,
  restablecerContrasenaCliente,
  type ContextoEmy,
} from "@/lib/datos/emy";
import { diaEnBogota } from "@/lib/formato";
import { listarHistorial } from "@/lib/datos/historial";
import { buscarProductos } from "@/lib/datos/productos";
import { listarBanners } from "@/lib/datos/banners";
import { crearEscenario, type Escenario } from "./escenario";

let e: Escenario;
let ce: ContextoEmy;
beforeEach(async () => {
  e = await crearEscenario();
  const u = await prisma.usuario.create({ data: { usuario: "emy", nombre: "Yeison", rol: "SUPERADMIN", hashContrasena: "x" } });
  ce = (await cargarSuperadmin(u.id))!;
});
afterAll(() => prisma.$disconnect());

const nuevo = (extra: Record<string, unknown> = {}) => ({
  nombre: "Droguería La 80",
  nit: "901234567-1",
  telefono: "3001234567",
  correo: "",
  direccion: "",
  mensualidad: "120000",
  proximoPago: "",
  notasEmy: "",
  locales: [{ nombre: "Principal", direccion: "Cra 80 # 30-10", tipo: "Droguería" }],
  adminNombre: "Ana Gómez",
  adminUsuario: "ana.la80",
  ...extra,
});

describe("quién entra al panel", () => {
  it("solo un SUPERADMIN sin empresa", async () => {
    expect(ce).toMatchObject({ nombre: "Yeison" });
    expect(await cargarSuperadmin(e.ctx.admin.usuarioId)).toBeNull();
    const conEmpresa = await prisma.usuario.create({
      data: { empresaId: e.camila.id, usuario: "falso", nombre: "x", rol: "SUPERADMIN", hashContrasena: "x" },
    });
    expect(await cargarSuperadmin(conEmpresa.id)).toBeNull();
    await expect(listarClientes(null as unknown as ContextoEmy)).rejects.toThrow();
  });

  it("el superadmin no tiene contexto de empresa: no ve productos ni ventas de nadie", async () => {
    expect(await cargarContexto(ce.usuarioId)).toBeNull();
  });
});

describe("clientes", () => {
  it("crea la empresa con su local y su administrador, con contraseña temporal", async () => {
    const r = await crearCliente(ce, nuevo());
    if (!r.ok) throw new Error(r.error);
    const ctx = await cargarContexto((await prisma.usuario.findUniqueOrThrow({ where: { usuario: "ana.la80" } })).id);
    expect(ctx).toMatchObject({ empresaId: r.id, rol: "ADMINISTRADOR", debeCambiarContrasena: true });
    expect((await verificarCredenciales("ana.la80", r.contrasena)).ok).toBe(true);
    // No ve nada de Camila.
    await prisma.producto.create({
      data: { empresaId: e.camila.id, negocioId: e.motos.id, codigo: "M-1", nombre: "Llanta", costo: 1, precioVenta: 2 },
    });
    const productos = await buscarProductos(ctx!, e.motos.id, {} as never).catch(() => ({ total: 0 }));
    expect(productos.total).toBe(0);
    const fila = (await listarClientes(ce)).find((c) => c.id === r.id)!;
    expect(fila).toMatchObject({ locales: 1, usuarios: 1, mensualidad: 120_000, activa: true });
    expect(await prisma.accionEmy.count({ where: { empresaId: r.id, accion: "CREAR_CLIENTE" } })).toBe(1);
  });

  it("no repite usuarios de otra empresa", async () => {
    const r = await crearCliente(ce, nuevo({ adminUsuario: "admin" }));
    expect(r.ok).toBe(false);
  });

  it("suspender corta el ingreso y las sesiones; reactivar lo devuelve", async () => {
    const hashContrasena = await cifrarContrasena("Clave-12345");
    await prisma.usuario.update({ where: { id: e.ctx.admin.usuarioId }, data: { hashContrasena } });
    expect((await cambiarEstadoCliente(ce, e.camila.id, false)).ok).toBe(true);
    expect(await verificarCredenciales("admin", "Clave-12345")).toMatchObject({ ok: false, motivo: "suspendida" });
    expect(await cargarContexto(e.ctx.admin.usuarioId)).toBeNull();
    // La otra empresa sigue normal.
    expect(await cargarContexto(e.ctx.adminOtra.usuarioId)).not.toBeNull();
    expect((await cambiarEstadoCliente(ce, e.camila.id, true)).ok).toBe(true);
    expect((await verificarCredenciales("admin", "Clave-12345")).ok).toBe(true);
  });

  it("registrar el pago corre la fecha un mes", async () => {
    await prisma.empresa.update({ where: { id: e.camila.id }, data: { proximoPago: new Date("2026-10-05T00:00:00Z") } });
    const r = await registrarPagoCliente(ce, e.camila.id, new Date("2026-10-11T00:00:00Z"));
    if (!r.ok) throw new Error(r.error);
    expect(r.proximoPago.toISOString().slice(0, 10)).toBe("2026-11-05");
  });

  it("estado del pago", () => {
    const hoy = new Date("2026-10-11T00:00:00Z");
    expect(estadoPago(null, hoy)).toBe("sin_fecha");
    expect(estadoPago(new Date("2026-10-10T00:00:00Z"), hoy)).toBe("vencido");
    expect(estadoPago(new Date("2026-10-14T00:00:00Z"), hoy)).toBe("vence_pronto");
    expect(estadoPago(new Date("2026-11-01T00:00:00Z"), hoy)).toBe("al_dia");
  });

  it("restablece la contraseña solo de usuarios de esa empresa", async () => {
    const mal = await restablecerContrasenaCliente(ce, e.otra.id, e.ctx.admin.usuarioId);
    expect(mal.ok).toBe(false);
    const r = await restablecerContrasenaCliente(ce, e.camila.id, e.ctx.admin.usuarioId);
    if (!r.ok) throw new Error(r.error);
    expect((await verificarCredenciales("admin", r.contrasena)).ok).toBe(true);
    expect(contrasenaTemporal()).toMatch(/^[a-z]{4}-\d{4}-[a-z]{4}$/);
  });
});

describe("colores de cada cliente", () => {
  it("cada empresa tiene su paleta y cambiarla no toca a las demás", async () => {
    expect((await obtenerEmpresa(e.ctx.admin))?.paleta).toBe("indigo");
    expect(await cambiarPaleta(ce, e.otra.id, "cafe")).toMatchObject({ ok: true });
    expect((await obtenerEmpresa(e.ctx.adminOtra))?.paleta).toBe("cafe");
    expect((await obtenerEmpresa(e.ctx.admin))?.paleta).toBe("indigo");
    expect(await prisma.accionEmy.count({ where: { empresaId: e.otra.id, accion: "CAMBIAR_PALETA" } })).toBe(1);
  });

  it("solo acepta paletas de la lista, y solo desde el panel", async () => {
    expect(await cambiarPaleta(ce, e.camila.id, "rosado")).toMatchObject({ ok: false });
    expect(await cambiarPaleta(ce, e.camila.id, "red; background:url(x)")).toMatchObject({ ok: false });
    // Sin superadmin (cargarSuperadmin da null a cualquier otro usuario) no pasa.
    await expect(cambiarPaleta(null as never, e.camila.id, "cafe")).rejects.toThrow();
    expect((await obtenerEmpresa(e.ctx.admin))?.paleta).toBe("indigo");
  });
});

describe("demo", () => {
  it("se arma con historia, cuadra y no toca a otras empresas", async () => {
    const antes = await prisma.producto.count({ where: { empresaId: { not: undefined } } });
    const r = await reiniciarDemo(ce, { dias: 4, semilla: 7 });
    if (!r.ok) throw new Error(r.error);
    const demo = (await obtenerDemo(ce))!;
    expect(demo.productos).toBeGreaterThan(100);
    expect(demo.ventas).toBeGreaterThan(10);
    expect((await verificarCredenciales("demo", "demo2026")).ok).toBe(true);
    // Cajas de días pasados cerradas; la de hoy abierta en cada uno de los 5 locales.
    const cajas = await prisma.caja.findMany({ where: { empresaId: r.id }, orderBy: { fecha: "asc" } });
    expect(cajas.filter((c) => !c.cerradaEn)).toHaveLength(5);
    expect(new Set(cajas.map((c) => c.fecha.toISOString())).size).toBeGreaterThan(2);
    // El stock de cada producto se explica por sus movimientos.
    const productos = await prisma.producto.findMany({ where: { empresaId: r.id }, select: { id: true, stock: true } });
    const movs = await prisma.movimientoInventario.groupBy({
      by: ["productoId"],
      where: { empresaId: r.id },
      _sum: { cantidad: true },
    });
    const suma = new Map(movs.map((m) => [m.productoId, Number(m._sum.cantidad)]));
    for (const p of productos) expect(Number(p.stock)).toBeCloseTo(suma.get(p.id) ?? 0, 3);
    // Cinco tipos de negocio, cada uno con su usuario que solo ve su local.
    const negocios = await prisma.negocio.findMany({ where: { empresaId: r.id, activo: true } });
    expect(negocios.map((n) => n.nombre).sort()).toEqual(["Almacén de ropa", "Cafetería", "Ferretería", "Repuestos de moto", "Restaurante"]);
    for (const [usuario, local] of [
      ["demo.motos", "Repuestos de moto"],
      ["demo.ferreteria", "Ferretería"],
      ["demo.cafe", "Cafetería"],
      ["demo.ropa", "Almacén de ropa"],
      ["demo.restaurante", "Restaurante"],
    ]) {
      expect((await verificarCredenciales(usuario, "demo2026")).ok).toBe(true);
      const u = await prisma.usuario.findUniqueOrThrow({ where: { usuario }, include: { negocios: { include: { negocio: true } } } });
      expect(u.rol).toBe("SOCIO");
      expect(u.negocios.map((x) => x.negocio.nombre)).toEqual([local]);
    }
    // La cafetería usa botones rápidos y productos que no se cuentan; la ropa, tallas y colores.
    const cafe = negocios.find((n) => n.nombre === "Cafetería")!;
    const ropa = negocios.find((n) => n.nombre === "Almacén de ropa")!;
    expect(cafe.botonesRapidos).toBe(true);
    expect(await prisma.producto.count({ where: { negocioId: cafe.id, controlaStock: false, botonRapido: true } })).toBeGreaterThan(5);
    expect(ropa.usaTallas).toBe(true);
    expect(await prisma.producto.count({ where: { negocioId: ropa.id, talla: { not: null } } })).toBeGreaterThan(50);
    // El restaurante: mesas por piso, mesas ocupadas ahora y la mesera que solo ve las mesas.
    const restaurante = negocios.find((n) => n.nombre === "Restaurante")!;
    expect(restaurante.usaMesas).toBe(true);
    expect(await prisma.mesa.count({ where: { negocioId: restaurante.id } })).toBe(52);
    expect(await prisma.cuentaMesa.count({ where: { negocioId: restaurante.id, estado: "ABIERTA" } })).toBe(8);
    // La entrega de la quincena pasada, hecha por Laura y esperando que el dueño la reciba.
    expect(await prisma.entregaQuincena.findMany({ where: { negocioId: restaurante.id }, select: { numero: true, estado: true } })).toEqual([
      { numero: 1, estado: "ENTREGADA" },
    ]);
    const mesera = await prisma.usuario.findUniqueOrThrow({ where: { usuario: "demo.mesera" }, include: { negocios: true } });
    expect(mesera.rol).toBe("MESERO");
    expect(mesera.negocios.map((x) => x.negocioId)).toEqual([restaurante.id]);
    for (const n of negocios) expect(await prisma.venta.count({ where: { negocioId: n.id } })).toBeGreaterThan(0);
    // Reiniciar otra vez deja lo mismo, y Camila sigue intacta.
    const r2 = await reiniciarDemo(ce, { dias: 4, semilla: 7 });
    expect(r2.ok && r2.id).toBe(r.id);
    expect((await obtenerDemo(ce))!.ventas).toBe(demo.ventas);
    expect(await prisma.empresa.count({ where: { esDemo: true } })).toBe(1);
    expect(await prisma.producto.count({ where: { empresaId: { not: r.id } } })).toBe(antes);
    expect(await prisma.negocio.count({ where: { empresaId: e.camila.id } })).toBe(2);
  }, 120_000);

  it("no se adueña de un usuario 'demo' de un cliente real", async () => {
    await prisma.usuario.create({
      data: { empresaId: e.camila.id, usuario: "demo", nombre: "x", rol: "CAJERO", hashContrasena: "x" },
    });
    const r = await reiniciarDemo(ce, { dias: 1 });
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/otra empresa/) });
  });
});

describe("imagen del inicio de cada cliente", () => {
  it("se pone, se cambia y se quita sin tocar a las demás empresas", async () => {
    expect((await obtenerEmpresa(e.ctx.admin))?.fondoUrl).toBeNull();
    expect(await cambiarFondo(ce, e.otra.id, "caballo-cabeza")).toMatchObject({ ok: true });
    expect((await obtenerEmpresa(e.ctx.adminOtra))?.fondoUrl).toBe("/fondos/caballo-cabeza.png");
    expect((await obtenerEmpresa(e.ctx.admin))?.fondoUrl).toBeNull();
    expect(await cambiarFondo(ce, e.otra.id, null)).toMatchObject({ ok: true });
    expect((await obtenerEmpresa(e.ctx.adminOtra))?.fondoUrl).toBeNull();
    expect(await prisma.accionEmy.count({ where: { empresaId: e.otra.id, accion: "CAMBIAR_FONDO" } })).toBe(2);
  });

  it("solo acepta imágenes de la lista, y solo desde el panel", async () => {
    expect(await cambiarFondo(ce, e.camila.id, "../../etc/passwd")).toMatchObject({ ok: false });
    expect(await cambiarFondo(ce, e.camila.id, "https://otro.sitio/x.png")).toMatchObject({ ok: false });
    await expect(cambiarFondo(null as never, e.camila.id, "caballo-cabeza")).rejects.toThrow();
    expect((await obtenerEmpresa(e.ctx.admin))?.fondoUrl).toBeNull();
  });
});

describe("funciones de cada local desde el panel", () => {
  const todo = (extra: Record<string, unknown> = {}) => ({
    botonesRapidos: false,
    permiteCredito: false,
    usaTallas: false,
    aceptaTarjeta: false,
    aceptaSistecredito: false,
    aceptaAddi: false,
    usaPac: false,
    catalogoActivo: false,
    catalogoSlug: "",
    catalogoWhatsapp: "",
    catalogoMostrarCantidad: false,
    ...extra,
  });

  it("prende el catálogo y el PAC sin la contraseña del cliente y queda en ambos historiales", async () => {
    const r = await cambiarFuncionesLocal(
      ce,
      e.camila.id,
      e.motos.id,
      todo({ usaPac: true, catalogoActivo: true, catalogoSlug: "motos-camila", catalogoWhatsapp: "300 257 6296" }),
    );
    expect(r.ok).toBe(true);
    const n = await prisma.negocio.findUniqueOrThrow({ where: { id: e.motos.id } });
    expect(n).toMatchObject({ usaPac: true, catalogoActivo: true, catalogoSlug: "motos-camila", catalogoWhatsapp: "300 257 6296" });
    expect(await prisma.accionEmy.count({ where: { empresaId: e.camila.id, accion: "CAMBIAR_FUNCIONES_LOCAL" } })).toBe(1);
    const h = await listarHistorial(e.ctx.admin, { desde: diaEnBogota(), hasta: diaEnBogota(), negocioId: null, usuarioId: null, grupo: null, pagina: 1 });
    expect(h.entradas[0]).toMatchObject({ usuario: "Soporte EMY TELECOM" });
  });

  it("valida el link y el WhatsApp como en Configuración", async () => {
    await prisma.negocio.update({ where: { id: e.tiendaOtra.id }, data: { catalogoSlug: "ocupado" } });
    const r = await cambiarFuncionesLocal(ce, e.camila.id, e.motos.id, todo({ catalogoActivo: true, catalogoSlug: "ocupado", catalogoWhatsapp: "12" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.campos ?? {}).sort()).toEqual(["catalogoSlug", "catalogoWhatsapp"]);
  });

  it("guarda el estilo editorial, la franja y el Instagram sin la @ ni el link", async () => {
    const r = await cambiarFuncionesLocal(
      ce,
      e.camila.id,
      e.motos.id,
      todo({ catalogoEstilo: "editorial", catalogoAviso: "Entregas en Medellín", catalogoInstagram: "https://instagram.com/@kashle_body.care/" }),
    );
    expect(r.ok).toBe(true);
    const n = await prisma.negocio.findUniqueOrThrow({ where: { id: e.motos.id } });
    expect(n).toMatchObject({ catalogoEstilo: "editorial", catalogoAviso: "Entregas en Medellín", catalogoInstagram: "kashle_body.care" });
    const malo = await cambiarFuncionesLocal(ce, e.camila.id, e.motos.id, todo({ catalogoEstilo: "neon", catalogoInstagram: "no vale con espacios" }));
    expect(malo.ok).toBe(false);
    expect((await prisma.negocio.findUniqueOrThrow({ where: { id: e.motos.id } })).catalogoEstilo).toBe("editorial");
  });

  it("no toca un local de otra empresa ni deja entrar a quien no es superadmin", async () => {
    const r = await cambiarFuncionesLocal(ce, e.camila.id, e.tiendaOtra.id, todo({ usaPac: true }));
    expect(r.ok).toBe(false);
    expect((await prisma.negocio.findUniqueOrThrow({ where: { id: e.tiendaOtra.id } })).usaPac).toBe(false);
    await expect(cambiarFuncionesLocal(null as unknown as ContextoEmy, e.camila.id, e.motos.id, todo())).rejects.toThrow();
  });
});

describe("banners del catálogo desde el panel", () => {
  const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x10, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20]);

  it("pone, ordena y quita banners de un local sin la clave del cliente", async () => {
    const a = await agregarBannerLocal(ce, e.camila.id, e.motos.id, { titulo: "Regala amor propio" }, WEBP);
    const b = await agregarBannerLocal(ce, e.camila.id, e.motos.id, { titulo: "Tu ritual" }, WEBP);
    expect(a.ok && b.ok).toBe(true);
    const lista = await listarBanners(e.ctx.admin, e.motos.id);
    expect(lista.map((x) => x.titulo)).toEqual(["Regala amor propio", "Tu ritual"]);
    expect((await moverBannerLocal(ce, e.camila.id, e.motos.id, lista[1].id, -1)).ok).toBe(true);
    expect((await listarBanners(e.ctx.admin, e.motos.id)).map((x) => x.titulo)).toEqual(["Tu ritual", "Regala amor propio"]);
    expect((await quitarBannerLocal(ce, e.camila.id, e.motos.id, lista[0].id)).ok).toBe(true);
    expect(await listarBanners(e.ctx.admin, e.motos.id)).toHaveLength(1);
    const datos = await bannersLocal(ce, e.camila.id, e.motos.id);
    expect(datos?.banners).toHaveLength(1);
  });

  it("no toca banners de otra empresa ni de un local ajeno", async () => {
    const ajeno = await agregarBannerLocal(ce, e.camila.id, e.tiendaOtra.id, { titulo: "Intruso" }, WEBP);
    expect(ajeno.ok).toBe(false);
    expect(await bannersLocal(ce, e.camila.id, e.tiendaOtra.id)).toBeNull();
    const propio = await agregarBannerLocal(ce, e.camila.id, e.motos.id, { titulo: "Mío" }, WEBP);
    expect(propio.ok).toBe(true);
    const id = (await listarBanners(e.ctx.admin, e.motos.id))[0].id;
    expect((await quitarBannerLocal(ce, e.tiendaOtra.empresaId, e.tiendaOtra.id, id)).ok).toBe(false);
    expect(await listarBanners(e.ctx.admin, e.motos.id)).toHaveLength(1);
  });
});
