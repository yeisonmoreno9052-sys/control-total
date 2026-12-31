// Empresa de demostración: "Demo Control Total", para mostrarle el sistema a un
// comercio nuevo sin usar datos de ningún cliente.
//
// Se arma con las mismas funciones que usa la aplicación (crear producto, registrar
// compra, cobrar, cerrar caja…), así los números cuadran igual que en un cliente de
// verdad. Para que haya un mes de historia, cada día se "vive" hoy y al terminarlo se
// corren sus fechas hacia atrás.
//
// Reiniciar borra todo lo de la demo (y solo de la demo) y la vuelve a armar.
import { CondicionProducto, type MedioPago, type UnidadMedida } from "@/generated/prisma/enums";
import { diaEnBogota } from "@/lib/formato";
import {
  CONTRASENA_DEMO,
  EMPRESA_DEMO,
  NEGOCIOS_DEMO,
  USUARIOS_DEMO,
  type NegocioDemo,
  type ProductoDemo,
} from "@/lib/demo/catalogo";
import { claveVariante } from "@/lib/inventario/prendas";
import { esquemaProducto } from "@/lib/inventario/esquemas";
import { inicioQuincena, sumarDias } from "@/lib/reportes/periodos";
import { calcularTotales, type FormaPago } from "@/lib/ventas/totales";
import { cifrarContrasena } from "./autenticacion";
import { abrirCaja, cerrarCaja, resumenDeCaja } from "./caja";
import { guardarCategoria } from "./categorias";
import { prisma } from "./cliente";
import { entregarQuincena, productosParaContar } from "./entregas";
import { guardarProveedor, registrarFactura } from "./compras";
import type { Contexto } from "./contexto";
import type { ContextoEmy } from "./emy";
import { crearProducto, type Resultado } from "./inventario";
import { cambiarDestinoCategoria, crearMesas, despachar, enviarPedido, guardarConfigMesas, marcarPidioCuenta } from "./mesas";
import { registrarMovimientoCaja } from "./movimientos-caja";
import { cambiarEstadoReserva, guardarReserva } from "./reservas";
import { crearPrenda } from "./prendas";
import { anularVenta, registrarVenta } from "./ventas";

export { CONTRASENA_DEMO, USUARIOS_DEMO };

/** Días de ventas que trae la demo (incluido hoy). */
const DIAS = 30;

// ─── Azar repetible ─────────────────────────────────────────────────────────

/** Números "al azar" que salen iguales cada vez con la misma semilla (mulberry32). */
function generador(semilla: number) {
  let a = semilla >>> 0;
  const siguiente = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    numero: siguiente,
    entero: (min: number, max: number) => min + Math.floor(siguiente() * (max - min + 1)),
    elegir: <T>(lista: T[], pesos?: number[]) => {
      if (!pesos) return lista[Math.floor(siguiente() * lista.length)];
      const total = pesos.reduce((a, b) => a + b, 0);
      let r = siguiente() * total;
      for (let i = 0; i < lista.length; i++) {
        r -= pesos[i];
        if (r <= 0) return lista[i];
      }
      return lista[lista.length - 1];
    },
  };
}

// ─── Precios ────────────────────────────────────────────────────────────────

/** Precio con el margen, redondeado hacia arriba como lo haría un comerciante. */
function precioConMargen(costo: number, margen: number) {
  const bruto = costo * (1 + margen / 100);
  const paso = bruto < 1_000 ? 50 : bruto < 20_000 ? 100 : 500;
  return Math.ceil(bruto / paso) * paso;
}

const fraccionado = (u: UnidadMedida) => u !== "UNIDAD";

/** Stock con el que arranca cada producto: alcanza para el mes, salvo algunos que quedan bajos a propósito. */
function stockInicial(p: ProductoDemo, azar: ReturnType<typeof generador>) {
  if (p.segunda) return 1;
  const rot = p.rotacion ?? 1;
  const dias = azar.numero() < 0.12 ? 30 : 100; // ~12 % termina el mes con stock bajo
  return Math.max(3, Math.ceil(rot * dias));
}

// ─── Fechas ─────────────────────────────────────────────────────────────────

/** Hora de Bogotá de un día ("2026-10-07", 9.5 = 9:30 a. m.) como fecha UTC. */
function horaBogota(dia: string, hora: number) {
  const minutos = Math.round(hora * 60);
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return new Date(`${dia}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00-05:00`);
}

const aFechaDia = (dia: string) => new Date(`${dia}T00:00:00.000Z`);

// ─── Consultas para el panel ────────────────────────────────────────────────

export async function obtenerDemo(ce: ContextoEmy) {
  if (!ce?.usuarioId) return null;
  const e = await prisma.empresa.findFirst({ where: { esDemo: true }, select: { id: true, nombre: true } });
  if (!e) return null;
  const [productos, ventas, ultima] = await Promise.all([
    prisma.producto.count({ where: { empresaId: e.id } }),
    prisma.venta.count({ where: { empresaId: e.id } }),
    prisma.accionEmy.findFirst({
      where: { empresaId: e.id, accion: "REINICIAR_DEMO" },
      orderBy: { creadoEn: "desc" },
      select: { creadoEn: true },
    }),
  ]);
  return { ...e, productos, ventas, reiniciadaEn: ultima?.creadoEn ?? null };
}

// ─── Reiniciar ──────────────────────────────────────────────────────────────

let reiniciando = false;

/** Borra la demo y la vuelve a armar con un mes de historia. Tarda alrededor de un minuto. */
export async function reiniciarDemo(ce: ContextoEmy, opciones: { dias?: number; semilla?: number } = {}): Promise<Resultado> {
  if (!ce?.usuarioId) return { ok: false, error: "Solo el superadmin de EMY TELECOM puede reiniciar la demo." };
  if (reiniciando) return { ok: false, error: "La demo ya se está reiniciando. Espera un momento." };
  reiniciando = true;
  try {
    const { empresaId, negocios, admin, cajero } = await prepararEmpresa();
    await borrarDatos(empresaId);
    await armar(admin, cajero, negocios, opciones.dias ?? DIAS, opciones.semilla ?? 2026);
    await prisma.accionEmy.create({
      data: { usuarioId: ce.usuarioId, empresaId, accion: "REINICIAR_DEMO", detalle: { nombre: EMPRESA_DEMO.nombre } },
    });
    return { ok: true, id: empresaId };
  } catch (error) {
    if (error instanceof ErrorDemo) return { ok: false, error: error.message };
    throw error;
  } finally {
    reiniciando = false;
  }
}

class ErrorDemo extends Error {}

/** Crea (si no existe) la empresa demo, sus dos locales y sus usuarios, con la contraseña conocida. */
const CUENTAS_DEMO = [
  { banco: "Bancolombia", numero: "009001020" },
  { banco: "Nequi", numero: "3001234567" },
];
const CUENTA_BANCO_DEMO = "Bancolombia 009001020";
const CUENTA_NEQUI_DEMO = "Nequi 3001234567";

async function prepararEmpresa() {
  const hash = await cifrarContrasena(CONTRASENA_DEMO);
  return prisma.$transaction(async (tx) => {
    let empresa = await tx.empresa.findFirst({ where: { esDemo: true }, select: { id: true } });
    if (!empresa) {
      empresa = await tx.empresa.create({ data: { ...EMPRESA_DEMO, esDemo: true }, select: { id: true } });
    }
    await tx.empresa.update({
      where: { id: empresa.id },
      data: {
        ...EMPRESA_DEMO,
        estadoSuscripcion: "ACTIVA",
        activo: true,
        mensualidad: 0,
        proximoPago: null,
        logo: null,
        logoTipo: null,
      },
    });

    const negocios: { id: string; demo: (typeof NEGOCIOS_DEMO)[number] }[] = [];
    for (const n of NEGOCIOS_DEMO) {
      const existente = await tx.negocio.findFirst({ where: { empresaId: empresa.id, nombre: n.nombre }, select: { id: true } });
      const datos = {
        direccion: n.direccion,
        tipo: n.tipo,
        nit: EMPRESA_DEMO.nit,
        razonSocial: EMPRESA_DEMO.nombre,
        regimen: "No responsable de IVA",
        telefono: EMPRESA_DEMO.telefono,
        mensajeRecibo: "¡Gracias por su compra! (demostración)",
        consecutivoVenta: 0,
        consecutivoDevolucion: 0,
        margenSugerido: n.margen,
        ivaPorDefecto: n.ivaPorDefecto ?? 19,
        botonesRapidos: n.botonesRapidos ?? false,
        usaTallas: n.usaTallas ?? false,
        aceptaTarjeta: n.aceptaTarjeta ?? false,
        // Cuentas de ejemplo: al cobrar con transferencia se toca a cuál llegó (Caja → Transferencias).
        catalogoCuentas: CUENTAS_DEMO,
        activo: true,
      };
      const negocio = existente
        ? await tx.negocio.update({ where: { id: existente.id }, data: datos, select: { id: true } })
        : await tx.negocio.create({ data: { empresaId: empresa.id, nombre: n.nombre, ...datos }, select: { id: true } });
      negocios.push({ id: negocio.id, demo: n });
    }

    const usuarios: Record<string, string> = {};
    for (const u of USUARIOS_DEMO) {
      const existente = await tx.usuario.findUnique({ where: { usuario: u.usuario }, select: { id: true, empresaId: true } });
      if (existente && existente.empresaId !== empresa.id) {
        throw new ErrorDemo(`El usuario "${u.usuario}" ya lo usa otra empresa.`);
      }
      const datos = {
        nombre: u.nombre,
        rol: u.rol,
        hashContrasena: hash,
        activo: true,
        debeCambiarContrasena: false,
        intentosFallidos: 0,
        bloqueadoHasta: null,
      };
      const usuario = existente
        ? await tx.usuario.update({
            where: { id: existente.id },
            data: { ...datos, versionSesion: { increment: 1 } },
            select: { id: true },
          })
        : await tx.usuario.create({ data: { ...datos, empresaId: empresa.id, usuario: u.usuario }, select: { id: true } });
      usuarios[u.usuario] = usuario.id;
    }
    // Otros usuarios que alguien haya creado jugando con la demo quedan desactivados.
    await tx.usuario.updateMany({
      where: { empresaId: empresa.id, usuario: { notIn: USUARIOS_DEMO.map((u) => u.usuario) } },
      data: { activo: false, versionSesion: { increment: 1 } },
    });
    await tx.negocio.updateMany({
      where: { empresaId: empresa.id, id: { notIn: negocios.map((n) => n.id) } },
      data: { activo: false },
    });

    const empresaRow = await tx.empresa.findUniqueOrThrow({ where: { id: empresa.id }, select: { modulosActivos: true } });
    const ids = negocios.map((n) => n.id);
    const ctx = (usuarioId: string, rol: "ADMINISTRADOR" | "CAJERO", nombre: string): Contexto => ({
      usuarioId,
      nombre,
      empresaId: empresa.id,
      rol,
      negociosPermitidos: ids,
      modulosActivos: empresaRow.modulosActivos,
      versionSesion: 0,
      debeCambiarContrasena: false,
      puedeCrearProductos: false,
      puedeRegistrarGastos: false,
      puedePonerCostos: false,
    });
    const [ua, uc] = USUARIOS_DEMO;
    await tx.usuarioNegocio.deleteMany({ where: { empresaId: empresa.id } });
    // El cajero atiende en todos los locales; cada usuario por tipo de negocio ve solo el suyo.
    const accesos = ids.map((negocioId) => ({ empresaId: empresa.id, usuarioId: usuarios[uc.usuario], negocioId }));
    for (const u of USUARIOS_DEMO) {
      if (!u.negocio) continue;
      const negocio = negocios.find((n) => n.demo.nombre === u.negocio)!;
      accesos.push({ empresaId: empresa.id, usuarioId: usuarios[u.usuario], negocioId: negocio.id });
    }
    await tx.usuarioNegocio.createMany({ data: accesos });
    return {
      empresaId: empresa.id,
      negocios,
      admin: ctx(usuarios[ua.usuario], "ADMINISTRADOR", ua.nombre),
      cajero: ctx(usuarios[uc.usuario], "CAJERO", uc.nombre),
    };
  });
}

/**
 * Borra todo lo que se movió en la demo. Es el único lugar del sistema donde se
 * borra de verdad, y solo toca la empresa marcada como demo.
 */
async function borrarDatos(empresaId: string) {
  await prisma.$transaction(
    async (tx) => {
      const demo = await tx.empresa.findFirst({ where: { id: empresaId, esDemo: true }, select: { id: true } });
      if (!demo) throw new ErrorDemo("Esa empresa no es la demo.");
      const w = { empresaId };
      // Cuentas de mesas (restaurantes): las mesas se quedan, lo pedido se va.
      await tx.reserva.deleteMany({ where: w });
      await tx.detalleEntrega.deleteMany({ where: w });
      await tx.entregaQuincena.deleteMany({ where: w });
      await tx.lineaCuenta.deleteMany({ where: w });
      await tx.cuentaMesa.deleteMany({ where: w });
      await tx.detalleDevolucion.deleteMany({ where: w });
      await tx.devolucion.deleteMany({ where: w });
      await tx.pagoVenta.deleteMany({ where: w });
      await tx.detalleVenta.deleteMany({ where: w });
      await tx.venta.deleteMany({ where: w });
      await tx.abonoCredito.deleteMany({ where: w });
      await tx.abonoFactura.deleteMany({ where: w });
      await tx.adjuntoFactura.deleteMany({ where: w });
      await tx.lecturaFactura.deleteMany({ where: w });
      await tx.detalleFacturaCompra.deleteMany({ where: w });
      await tx.facturaCompra.deleteMany({ where: w });
      await tx.movimientoCaja.deleteMany({ where: w });
      await tx.operacionPac.deleteMany({ where: w });
      await tx.movimientoCajita.deleteMany({ where: w });
      await tx.turnoCaja.deleteMany({ where: w });
      await tx.caja.deleteMany({ where: w });
      await tx.movimientoInventario.deleteMany({ where: w });
      await tx.auditoria.deleteMany({ where: w });
      await tx.avisoTalla.deleteMany({ where: w });
      await tx.vistaCatalogo.deleteMany({ where: w });
      await tx.fotoProducto.deleteMany({ where: w });
      await tx.fotoCatalogo.deleteMany({ where: w });
      await tx.producto.deleteMany({ where: w });
      await tx.categoria.deleteMany({ where: w });
      await tx.proveedor.deleteMany({ where: w });
      await tx.cliente.deleteMany({ where: w });
    },
    { timeout: 120_000 },
  );
}

function exigirOk<T>(r: Resultado<T>, que: string): T & { ok: true } {
  if (!r.ok) throw new ErrorDemo(`No se pudo ${que}: ${r.error}`);
  return r;
}

type ProductoArmado = { id: string; demo: ProductoDemo; unidad: UnidadMedida; precio: number; stock: number };

/**
 * Llena los locales con productos, proveedores, compras, gastos y `dias` días de ventas y
 * cierres de caja. Sirve para la demo general y para las demos de cada cliente.
 */
export async function armar(
  admin: Contexto,
  cajero: Contexto,
  negocios: { id: string; demo: NegocioDemo }[],
  dias: number,
  semilla: number,
) {
  const azar = generador(semilla);
  const hoy = diaEnBogota();
  const inicio = sumarDias(hoy, -(dias + 15));
  const catalogos = new Map<string, ProductoArmado[]>();

  // 1. Categorías, proveedores y productos, con fecha de hace un mes y medio.
  for (const { id: negocioId, demo } of negocios) {
    const marca = new Date();
    const categorias = new Map<string, string>();
    for (const nombre of demo.categorias) {
      const r = exigirOk(await guardarCategoria(admin, negocioId, { nombre, margenSugerido: null }), "crear la categoría");
      categorias.set(nombre, r.id);
    }
    for (const p of demo.proveedores) {
      exigirOk(await guardarProveedor(admin, negocioId, null, { ...p, correo: "" }), "crear el proveedor");
    }
    const productos: ProductoArmado[] = [];
    let n = 0;
    let s = 0;
    for (const p of demo.productos) {
      if (p.tallas?.length) {
        productos.push(...(await crearPrendaDemo(admin, negocioId, demo, p, categorias.get(p.categoria) ?? null, azar)));
        continue;
      }
      const unidad = p.unidad ?? "UNIDAD";
      const codigo = p.segunda ? `SEG-${String(++s).padStart(4, "0")}` : `${demo.prefijo}-${String(++n).padStart(3, "0")}`;
      const precio = p.precio ?? precioConMargen(p.costo, p.segunda ? 60 : demo.margen);
      const stock = stockInicial(p, azar);
      const entrada = esquemaProducto.parse({
        codigo,
        codigoBarras: p.segunda ? "" : `770${String(azar.entero(1_000_000_000, 9_999_999_999))}`,
        nombre: p.nombre,
        descripcion: "",
        categoriaId: categorias.get(p.categoria) ?? "",
        costo: p.costo,
        precioVenta: precio,
        stockMinimo: p.segunda ? "0" : String(Math.max(2, Math.ceil((p.rotacion ?? 1) * 5))),
        unidad,
        fraccionado: fraccionado(unidad),
        porcentajeIva: p.iva ?? 0,
        condicion: p.segunda ? CondicionProducto.DE_SEGUNDA : CondicionProducto.NUEVO,
        controlaStock: !p.sinStock,
        botonRapido: !!p.boton,
      });
      const r = exigirOk(
        await crearProducto(admin, negocioId, entrada, p.sinStock ? "" : String(stock)),
        `crear "${p.nombre}"`,
      );
      productos.push({ id: r.id, demo: p, unidad, precio, stock: p.sinStock ? Number.POSITIVE_INFINITY : stock });
    }
    catalogos.set(negocioId, productos);
    if (demo.mesas) await armarMesas(admin, negocioId, demo.mesas, categorias);
    await correrFechas(admin.empresaId, negocioId, marca, inicio, 9);
  }

  // 2. Compras: una de contado, una a crédito por pagar y una a crédito ya vencida.
  for (const { id: negocioId } of negocios) {
    const productos = catalogos.get(negocioId)!;
    const proveedores = await prisma.proveedor.findMany({
      where: { negocioId },
      orderBy: { nombre: "asc" },
      select: { id: true },
    });
    const compras = [
      {
        dias: -(dias - 2),
        pago: { tipo: "contado" as const, medio: "TRANSFERENCIA" as MedioPago, desdeCaja: false },
        vence: null,
      },
      { dias: -(dias - 5), pago: { tipo: "credito" as const }, vence: -3 },
      { dias: -12, pago: { tipo: "credito" as const }, vence: 18 },
    ];
    for (const [i, c] of compras.entries()) {
      const desfase = Math.min(0, Math.max(c.dias, -(dias - 1)));
      const fecha = sumarDias(hoy, desfase);
      const marca = new Date();
      const elegidos = productos.filter((p) => !p.demo.segunda && !p.demo.sinStock && azar.numero() < 0.15).slice(0, 12);
      const lineas = elegidos.map((p) => ({
        productoId: p.id,
        cantidad: String(Math.max(2, Math.ceil((p.demo.rotacion ?? 1) * 6))),
        costoUnitario: p.demo.costo,
        precioVenta: null,
      }));
      if (!lineas.length) continue;
      exigirOk(
        await registrarFactura(admin, negocioId, {
          proveedorId: proveedores[i % proveedores.length].id,
          numero: `FV-${azar.entero(10_000, 99_999)}`,
          fecha,
          vencimiento: c.vence === null ? null : sumarDias(hoy, Math.max(desfase, c.vence)),
          lineas,
          pago: c.pago,
        }),
        "registrar la compra",
      );
      for (const l of lineas) {
        const p = productos.find((x) => x.id === l.productoId)!;
        p.stock += Number(l.cantidad);
      }
      await correrFechas(admin.empresaId, negocioId, marca, fecha, 10);
    }
  }

  // 3. Un mes de ventas, día por día, con su caja.
  for (let d = dias - 1; d >= 0; d--) {
    const dia = sumarDias(hoy, -d);
    const semana = new Date(`${dia}T12:00:00Z`).getUTCDay(); // 0 = domingo
    for (const { id: negocioId, demo } of negocios) {
      // Algunos locales no abren el domingo (pero hoy siempre quedan abiertos para mostrarlos).
      if (semana === 0 && demo.cierraDomingo && d > 0) continue;
      const marca = new Date();
      const caja = exigirOk(await abrirCaja(cajero, negocioId, demo.baseCaja), "abrir la caja");
      const productos = catalogos.get(negocioId)!;
      const factor = semana === 0 ? 0.4 : semana === 6 ? 1.3 : 1;
      const cuantas = Math.max(2, Math.round(demo.ventasDia * factor * (0.7 + azar.numero() * 0.6)));
      // Hoy va a mitad de jornada: menos ventas y la caja queda abierta para seguir vendiendo.
      const ventasDelDia = d === 0 ? Math.ceil(cuantas / 2) : cuantas;
      const hechas: string[] = [];
      for (let v = 0; v < ventasDelDia; v++) {
        const id = await vender(cajero, negocioId, productos, azar);
        if (id) hechas.push(id);
      }
      // De vez en cuando se anula una venta (cliente se arrepintió, se cobró mal…).
      if (hechas.length > 3 && azar.numero() < 0.2) {
        exigirOk(
          await anularVenta(
            cajero,
            azar.elegir(hechas),
            azar.elegir(["Se cobró dos veces", "El cliente se arrepintió", "Producto equivocado"]),
          ),
          "anular",
        );
      }
      await gastosDelDia(admin, negocioId, demo, dia, azar);
      if (d === 0) {
        await repartirHoy(caja.id, dia);
        continue;
      }

      const resumen = await prisma.$transaction((tx) => resumenDeCaja(tx, admin, caja.id));
      const diferencia = azar.numero() < 0.15 ? azar.elegir([-2_000, -1_000, 500, 1_000, -5_000]) : 0;
      exigirOk(await cerrarCaja(cajero, caja.id, Math.max(0, (resumen?.esperado ?? 0) + diferencia), null), "cerrar la caja");
      await moverDia(admin.empresaId, negocioId, caja.id, marca, dia);
    }
  }

  // 4. Restaurantes: mesas ocupadas ahora, con pedidos en la cocina y en la barra.
  for (const { id: negocioId, demo } of negocios) {
    if (demo.mesas) await mesasOcupadasHoy(cajero, negocioId, catalogos.get(negocioId)!, demo.mesas.destinos, azar);
    if (demo.mesas) await entregaDeEjemplo(admin, negocioId, hoy);
    if (demo.mesas) await reservasDeEjemplo(cajero, negocioId, hoy);
  }
}

/**
 * Restaurante: reservas de hoy (una que ya llegó, otras por llegar, una que no vino), de mañana
 * (para probar el recordatorio) y de pasado mañana con anticipo. Las horas de hoy van según la
 * hora en que se reinicia la demo, para que siempre haya reservas por llegar.
 */
async function reservasDeEjemplo(cajero: Contexto, negocioId: string, hoy: string) {
  const mesas = await prisma.mesa.findMany({ where: { negocioId, activo: true }, select: { id: true, numero: true, zona: true } });
  const ids = (...numeros: number[]) => numeros.map((n) => mesas.find((m) => m.numero === n)?.id).filter((id): id is string => !!id);
  const ahora = new Date();
  // Hora de Bogotá redondeada a la media hora, corrida "horas" (sin pasar de las 11:30 p. m.).
  // Hora de Bogotá redondeada a la media hora. Las de hoy por llegar arrancan desde el mediodía
  // (si la demo se reinicia en la mañana); la que llegó y la que no vino solo si ya es de tarde.
  const ahoraBogota = Math.round((((ahora.getUTCHours() + 19) % 24) * 60 + ahora.getUTCMinutes()) / 30) * 30;
  const base = Math.max(ahoraBogota, 12 * 60);
  const hora = (horas: number) => {
    const min = Math.min(23 * 60 + 30, Math.max(0, base + horas * 60));
    return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  };
  const yaEsTarde = ahoraBogota >= 14 * 60 + 30;
  const manana = sumarDias(hoy, 1);
  const pasado = sumarDias(hoy, 2);
  const reservas: [Parameters<typeof guardarReserva>[2], EstadoDemo][] = [
    [{ nombre: "Familia Restrepo", telefono: "3014445566", dia: hoy, hora: hora(-1), personas: 8, zona: "Piso 2", mesaIds: ids(33, 34), nota: "Cumpleaños de la abuela" }, "LLEGO"],
    [{ nombre: "Laura Martínez", telefono: "3125550101", dia: hoy, hora: hora(-2.5), personas: 3, zona: "Piso 1", mesaIds: ids(14), nota: null }, "NO_VINO"],
    [{ nombre: "Carolina Gómez", telefono: "3004567890", dia: hoy, hora: hora(1), personas: 2, zona: "Piso 2", mesaIds: ids(46), nota: "Vista al mirador" }, "CONFIRMADA"],
    [
      { nombre: "Empresa Andina", telefono: "3157778899", dia: hoy, hora: hora(2.5), personas: 12, zona: "Piso 1", mesaIds: ids(5, 6, 8), anticipo: 100_000, referenciaAnticipo: "Nequi 4821", nota: "Almuerzo de fin de año" },
      "CONFIRMADA",
    ],
    [{ nombre: "Julián Pérez", telefono: "3209991122", dia: hoy, hora: hora(3.5), personas: 4, zona: "Piso 2", nota: null }, "PENDIENTE"],
    [{ nombre: "Familia Ospina", telefono: "3016662233", dia: manana, hora: "13:00", personas: 6, zona: "Piso 2", mesaIds: ids(49, 50), nota: "Llevan torta" }, "CONFIRMADA"],
    [{ nombre: "Andrés Mejía", telefono: "3184443322", dia: manana, hora: "19:30", personas: 2, zona: "Piso 2", mesaIds: ids(44), nota: "Aniversario" }, "PENDIENTE"],
    [{ nombre: "Natalia Ríos", telefono: "3001112233", dia: pasado, hora: "12:30", personas: 10, zona: "Piso 2", mesaIds: ids(36, 37), anticipo: 150_000, referenciaAnticipo: "Bancolombia", nota: "Grado" }, "CONFIRMADA"],
  ];
  for (const [entrada, estado] of reservas) {
    if ((estado === "LLEGO" || estado === "NO_VINO") && !yaEsTarde) continue;
    const r = exigirOk(await guardarReserva(cajero, negocioId, entrada), "anotar una reserva");
    if (estado !== "PENDIENTE") exigirOk(await cambiarEstadoReserva(cajero, negocioId, r.id, estado), "cambiar la reserva");
  }
}

type EstadoDemo = "PENDIENTE" | "CONFIRMADA" | "LLEGO" | "NO_VINO";

/**
 * Restaurante: la entrega de la quincena pasada, hecha por Laura y sin recibir, para que el
 * dueño (demo.restaurante) vea la hoja y pruebe "Recibir". Faltan un par de cosas en el conteo.
 */
async function entregaDeEjemplo(admin: Contexto, negocioId: string, hoy: string) {
  const finPasada = sumarDias(inicioQuincena(hoy), -1);
  const desde = inicioQuincena(finPasada);
  const productos = (await productosParaContar(admin, negocioId)).filter((p) => Number(p.stock) >= 3).slice(0, 12);
  const conteo = productos.map((p, i) => ({
    productoId: p.id,
    contado: String(Number(p.stock) - (i === 1 ? 2 : i === 4 ? 1 : 0)),
  }));
  const r = exigirOk(
    await entregarQuincena(admin, negocioId, { desde, conteo, nota: "Se partió una botella el sábado. La cajita queda igual." }, finPasada),
    "entregar la quincena",
  );
  // Entregada la noche del último día de la quincena (10 p. m. en Bogotá).
  await prisma.entregaQuincena.update({ where: { id: r.id }, data: { entregadaEn: new Date(`${sumarDias(finPasada, 1)}T03:00:00.000Z`) } });
}

const NOMINA_RESTAURANTE: [string, number][] = [
  ["Doña Rosa (cocina)", 0.3],
  ["Sofía (mesera)", 0.25],
  ["Camilo (mesero)", 0.25],
  ["Jhon (barra)", 0.2],
];

/** Restaurante: mesas por piso, propina sugerida y a qué pantalla va cada categoría. */
async function armarMesas(admin: Contexto, negocioId: string, mesas: NonNullable<NegocioDemo["mesas"]>, categorias: Map<string, string>) {
  exigirOk(await guardarConfigMesas(admin, negocioId, { usaMesas: true, propinaPorcentaje: mesas.propina }), "activar las mesas");
  for (const z of mesas.zonas) exigirOk(await crearMesas(admin, negocioId, z), "crear las mesas");
  for (const [nombre, destino] of Object.entries(mesas.destinos)) {
    const id = categorias.get(nombre);
    if (id) exigirOk(await cambiarDestinoCategoria(admin, id, destino), "escoger quién prepara");
  }
}

/** Unas mesas ocupadas ahora mismo, para mostrar el tablero, la cocina y la barra con pedidos. */
async function mesasOcupadasHoy(
  mesero: Contexto,
  negocioId: string,
  productos: ProductoArmado[],
  destinos: Record<string, "COCINA" | "BARRA">,
  azar: ReturnType<typeof generador>,
) {
  const mesas = await prisma.mesa.findMany({ where: { negocioId, activo: true }, select: { id: true, numero: true }, orderBy: { numero: "asc" } });
  const elegidas = [3, 7, 12, 26, 28, 31, 40, 45].map((n) => mesas.find((m) => m.numero === n)).filter((m) => !!m);
  // Notas que tienen sentido según quién lo prepara.
  const notas = { COCINA: ["Sin cebolla", "Término medio", "Bien asado", null, null], BARRA: ["Sin hielo", "Poco dulce", null, null] };
  for (const [i, mesa] of elegidas.entries()) {
    const lineas = Array.from({ length: azar.entero(2, 4) }, () => {
      const p = azar.elegir(productos);
      const destino = destinos[p.demo.categoria];
      return { productoId: p.id, cantidad: String(azar.entero(1, 2)), nota: destino ? azar.elegir(notas[destino]) : null };
    });
    const r = exigirOk(await enviarPedido(mesero, mesa.id, lineas), "abrir una mesa");
    // Las primeras ya comieron (la cocina despachó) y una pidió la cuenta.
    if (i < 4) {
      const pendientes = await prisma.lineaCuenta.findMany({ where: { cuentaId: r.cuentaId, estado: "ENVIADA" }, select: { id: true } });
      if (pendientes.length) exigirOk(await despachar(mesero, negocioId, pendientes.map((l) => l.id)), "despachar");
    }
    if (i === 1) exigirOk(await marcarPidioCuenta(mesero, r.cuentaId, true), "pedir la cuenta");
  }
}

/** Una prenda con todas sus tallas y colores, de 1 a 5 unidades por combinación. */
async function crearPrendaDemo(
  admin: Contexto,
  negocioId: string,
  demo: NegocioDemo,
  p: ProductoDemo,
  categoriaId: string | null,
  azar: ReturnType<typeof generador>,
): Promise<ProductoArmado[]> {
  const tallas = p.tallas ?? [];
  const colores = p.colores ?? [];
  const combinaciones: [string, string | null][] = tallas.flatMap((t) =>
    colores.length ? colores.map((c): [string, string | null] => [t, c]) : [[t, null]],
  );
  // Las tallas del medio se surten más.
  const cantidades = Object.fromEntries(
    combinaciones.map(([t, c]) => {
      const medio = Math.abs(tallas.indexOf(t) - (tallas.length - 1) / 2) < 1;
      return [claveVariante(t, c), String(medio ? azar.entero(10, 18) : azar.entero(5, 10))];
    }),
  );
  const precioVenta = precioConMargen(p.costo, demo.margen);
  const r = exigirOk(
    await crearPrenda(admin, negocioId, {
      nombre: p.nombre,
      categoriaId,
      costo: p.costo,
      precioVenta,
      porcentajeIva: p.iva ?? 19,
      stockMinimo: "1",
      tallas,
      colores,
      cantidades,
    }),
    `crear la prenda "${p.nombre}"`,
  );
  const variantes = await prisma.producto.findMany({
    where: { negocioId, prendaId: r.prendaId },
    select: { id: true, stock: true },
  });
  // La rotación de la prenda se reparte entre sus combinaciones.
  const rotacion = (p.rotacion ?? 1) / Math.max(variantes.length, 1);
  return variantes.map((v) => ({
    id: v.id,
    demo: { ...p, rotacion },
    unidad: "UNIDAD" as UnidadMedida,
    precio: precioVenta,
    stock: Number(v.stock),
  }));
}

/** Una venta de 1 a 3 productos, pagada como pagan los clientes de verdad. */
async function vender(cajero: Contexto, negocioId: string, productos: ProductoArmado[], azar: ReturnType<typeof generador>) {
  const disponibles = productos.filter((p) => p.stock > 0);
  if (!disponibles.length) return null;
  const pesos = disponibles.map((p) => p.demo.rotacion ?? 1);
  const cuantos = azar.elegir([1, 1, 2, 2, 3, 4]);
  const lineas: { productoId: string; cantidad: string; descuento?: { tipo: "porcentaje"; valor: number } | null }[] = [];
  const calculo: {
    precioUnitario: number;
    cantidad: string;
    porcentajeIva: number;
    descuento?: { tipo: "porcentaje"; valor: number } | null;
  }[] = [];
  for (let i = 0; i < cuantos; i++) {
    const p = azar.elegir(disponibles, pesos);
    if (lineas.some((l) => l.productoId === p.id)) continue;
    const cantidad = cantidadVendida(p, azar);
    if (cantidad <= 0 || cantidad > p.stock) continue;
    const descuento = azar.numero() < 0.07 ? { tipo: "porcentaje" as const, valor: azar.elegir([5, 10]) } : null;
    const texto = String(cantidad);
    lineas.push({ productoId: p.id, cantidad: texto, descuento });
    calculo.push({ precioUnitario: p.precio, cantidad: texto, porcentajeIva: p.demo.iva ?? 0, descuento });
  }
  if (!lineas.length) return null;
  const { total } = calcularTotales(calculo);
  const r = azar.numero();
  let pago: FormaPago;
  if (r < 0.62) {
    const billete =
      total <= 20_000
        ? azar.elegir([total, Math.ceil(total / 10_000) * 10_000, 20_000])
        : azar.elegir([total, Math.ceil(total / 50_000) * 50_000]);
    pago = { forma: "efectivo", recibido: Math.max(total, billete) };
  } else if (r < 0.95 || total < 4_000) {
    const referencia = azar.elegir(["Nequi", "Bancolombia", "Daviplata", null]);
    pago = { forma: "transferencia", referencia, cuenta: referencia === "Bancolombia" ? CUENTA_BANCO_DEMO : CUENTA_NEQUI_DEMO };
  } else {
    const transferencia = Math.round(total / 2 / 100) * 100 || 100;
    pago = { forma: "mixto", transferencia, recibido: total - transferencia, referencia: "Nequi", cuenta: CUENTA_NEQUI_DEMO };
  }
  const v = await registrarVenta(cajero, negocioId, { lineas, pago, totalEsperado: total });
  if (!v.ok) return null;
  for (const l of lineas) {
    const p = productos.find((x) => x.id === l.productoId)!;
    p.stock = Math.round((p.stock - Number(l.cantidad)) * 1000) / 1000;
  }
  return v.id;
}

function cantidadVendida(p: ProductoArmado, azar: ReturnType<typeof generador>) {
  if (p.demo.segunda) return 1;
  if (p.unidad === "METRO") return azar.elegir([1, 2, 3, 5, 10, 2.5, 1.5]);
  if (p.unidad === "KILO") return azar.elegir([0.5, 1, 2, 0.25, 1.5, 5]);
  if (p.unidad === "GALON" || p.unidad === "LITRO") return azar.elegir([1, 1, 2, 0.5]);
  if ((p.demo.rotacion ?? 1) >= 10) return azar.elegir([4, 6, 10, 12, 20, 25, 50]); // tornillos, chazos…
  return azar.elegir([1, 1, 1, 2]);
}

/** Nómina cada quincena, arriendo y servicios al mes, y algún transporte. */
async function gastosDelDia(
  admin: Contexto,
  negocioId: string,
  demo: NegocioDemo,
  dia: string,
  azar: ReturnType<typeof generador>,
) {
  const n = Number(dia.slice(8, 10));
  const gastos: { categoria: "NOMINA" | "ARRIENDO" | "SERVICIOS" | "TRANSPORTE" | "MERCADO_COCINA"; valor: number; pagadoA: string }[] = [];
  if (demo.mesas) {
    gastos.push({ categoria: "MERCADO_COCINA", valor: azar.entero(...demo.mesas.mercadoDia) * 1_000, pagadoA: "Carnes y fruver del día" });
  }
  if ((n === 15 || n === 30) && demo.mesas) {
    // Restaurante: un pago por persona, para que la hoja de entrega muestre la nómina por empleado.
    for (const [nombre, parte] of NOMINA_RESTAURANTE) {
      gastos.push({ categoria: "NOMINA", valor: Math.round((demo.nomina * parte) / 1_000) * 1_000, pagadoA: nombre });
    }
  } else if (n === 15 || n === 30) {
    gastos.push({ categoria: "NOMINA", valor: demo.nomina, pagadoA: "Quincena empleados" });
  }
  if (n === 5) gastos.push({ categoria: "ARRIENDO", valor: demo.arriendo, pagadoA: "Inmobiliaria" });
  if (n === 10) gastos.push({ categoria: "SERVICIOS", valor: azar.entero(180, 260) * 1_000, pagadoA: "EPM" });
  if (azar.numero() < 0.08) gastos.push({ categoria: "TRANSPORTE", valor: azar.entero(15, 45) * 1_000, pagadoA: "Domicilio" });
  for (const g of gastos) {
    exigirOk(
      await registrarMovimientoCaja(admin, negocioId, { ...g, medio: "TRANSFERENCIA", fecha: dia, desdeCaja: false }),
      "registrar el gasto",
    );
  }
}

/** Lo creado desde `marca` en este negocio pasa al día indicado (a media mañana). */
async function correrFechas(empresaId: string, negocioId: string, marca: Date, dia: string, hora: number) {
  const fecha = horaBogota(dia, hora);
  const w = { empresaId, negocioId, creadoEn: { gte: marca } };
  await prisma.$transaction([
    prisma.producto.updateMany({ where: w, data: { creadoEn: fecha, actualizadoEn: fecha } }),
    prisma.categoria.updateMany({ where: w, data: { creadoEn: fecha } }),
    prisma.proveedor.updateMany({ where: w, data: { creadoEn: fecha } }),
    prisma.movimientoInventario.updateMany({ where: w, data: { creadoEn: fecha } }),
    prisma.facturaCompra.updateMany({ where: w, data: { creadoEn: fecha } }),
    prisma.abonoFactura.updateMany({ where: w, data: { creadoEn: fecha } }),
    prisma.auditoria.updateMany({ where: w, data: { creadoEn: fecha } }),
  ]);
}

/**
 * Las ventas de hoy quedan repartidas desde las 8 a. m. hasta hace un rato (no todas a la misma
 * hora), para que el panel en vivo y la gráfica por hora se vean como un día de verdad.
 */
async function repartirHoy(cajaId: string, dia: string) {
  const ahora = new Date();
  const horaActual = (ahora.getTime() - horaBogota(dia, 0).getTime()) / 3_600_000;
  if (horaActual < 9) return;
  const ventas = await prisma.venta.findMany({ where: { cajaId }, orderBy: { consecutivo: "asc" }, select: { id: true, anuladaEn: true } });
  const fin = Math.min(horaActual - 0.25, 23.5);
  const paso = (fin - 8.25) / Math.max(ventas.length, 1);
  await prisma.$transaction([
    ...ventas.map((v, i) => {
      const hora = horaBogota(dia, 8.25 + i * paso);
      return prisma.venta.update({
        where: { id: v.id },
        data: { creadoEn: hora, ...(v.anuladaEn ? { anuladaEn: new Date(hora.getTime() + 10 * 60_000) } : {}) },
      });
    }),
    prisma.caja.update({ where: { id: cajaId }, data: { abiertaEn: horaBogota(dia, 7.75) } }),
  ]);
}

/**
 * Pasa una jornada que se acaba de "vivir" hoy a su día real: la caja, sus ventas
 * (repartidas de 8 a. m. a 7 p. m.) y todo lo que se movió con ellas.
 */
async function moverDia(empresaId: string, negocioId: string, cajaId: string, marca: Date, dia: string) {
  const ventas = await prisma.venta.findMany({
    where: { cajaId },
    orderBy: { consecutivo: "asc" },
    select: { id: true, anuladaEn: true },
  });
  const paso = 10.5 / Math.max(ventas.length, 1);
  const cambios = ventas.map((v, i) => {
    const hora = horaBogota(dia, 8.25 + i * paso);
    return prisma.venta.update({
      where: { id: v.id },
      data: { creadoEn: hora, ...(v.anuladaEn ? { anuladaEn: new Date(hora.getTime() + 12 * 60_000) } : {}) },
    });
  });
  const w = { empresaId, negocioId, creadoEn: { gte: marca } };
  await prisma.$transaction([
    ...cambios,
    prisma.caja.update({
      where: { id: cajaId },
      data: { fecha: aFechaDia(dia), abiertaEn: horaBogota(dia, 7.75), cerradaEn: horaBogota(dia, 19.25) },
    }),
    prisma.movimientoInventario.updateMany({ where: w, data: { creadoEn: horaBogota(dia, 13) } }),
    prisma.auditoria.updateMany({ where: w, data: { creadoEn: horaBogota(dia, 13) } }),
    prisma.movimientoCaja.updateMany({ where: w, data: { creadoEn: horaBogota(dia, 17) } }),
  ]);
}
