// Avisos de venta (y del PAC) al celular (notificaciones web push).
//
// El administrador (o el socio) toca "Activar avisos" en Mi cuenta desde su celular y,
// cada vez que alguien registra una venta en sus negocios, le suena una notificación:
// "Venta Nº 152 · $ 45.000 · efectivo · Juan". Así ve lo que pasa aunque no esté en el local.
//
// Las claves del servidor (VAPID) se crean solas la primera vez y se guardan en la base,
// así no hay que configurar nada en Railway.
import webpush from "web-push";
import { prisma } from "./cliente";
import type { Contexto } from "./contexto";
import { formatearPesos } from "@/lib/formato";

const CONTACTO = "mailto:soporte@controltotalpos.com";

let claves: Promise<{ publica: string; privada: string }> | null = null;

/** Claves VAPID del servidor; la primera vez se crean. */
export function clavesAvisos() {
  claves ??= (async () => {
    const ya = await prisma.claveAvisos.findUnique({ where: { id: 1 } });
    if (ya) return ya;
    const nuevas = webpush.generateVAPIDKeys();
    // Si dos servidores las crean al tiempo, gana la primera.
    await prisma.claveAvisos.upsert({
      where: { id: 1 },
      create: { id: 1, publica: nuevas.publicKey, privada: nuevas.privateKey },
      update: {},
    });
    return prisma.claveAvisos.findUniqueOrThrow({ where: { id: 1 } });
  })().catch((error) => {
    claves = null;
    throw error;
  });
  return claves;
}

export type Aviso = { titulo: string; cuerpo: string; url: string; etiqueta?: string };

type Suscripcion = { id: string; endpoint: string; p256dh: string; auth: string };

async function enviar(suscripciones: Suscripcion[], aviso: Aviso) {
  if (!suscripciones.length) return;
  const { publica, privada } = await clavesAvisos();
  const cuerpo = JSON.stringify(aviso);
  const vencidas: string[] = [];
  await Promise.all(
    suscripciones.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, cuerpo, {
          vapidDetails: { subject: CONTACTO, publicKey: publica, privateKey: privada },
          TTL: 60 * 60 * 12,
          urgency: "high",
          timeout: 8000,
        });
      } catch (error) {
        // 404 / 410: el celular ya no quiere avisos (desinstaló la app o quitó el permiso).
        const codigo = (error as { statusCode?: number }).statusCode;
        if (codigo === 404 || codigo === 410) vencidas.push(s.id);
        else console.error("No se pudo enviar un aviso:", codigo ?? error);
      }
    }),
  );
  if (vencidas.length) await prisma.suscripcionAviso.deleteMany({ where: { id: { in: vencidas } } });
}

/** A quién se le avisa de una venta en un negocio: administradores y socios con acceso, menos quien vendió. */
export async function destinatarios(empresaId: string, negocioId: string, menos: string) {
  return prisma.suscripcionAviso.findMany({
    where: {
      empresaId,
      usuarioId: { not: menos },
      usuario: {
        activo: true,
        OR: [{ rol: "ADMINISTRADOR" }, { rol: "SOCIO", negocios: { some: { negocioId } } }],
      },
    },
    select: { id: true, endpoint: true, p256dh: true, auth: true },
  });
}

const MEDIOS: Record<string, string> = {
  EFECTIVO: "efectivo",
  TRANSFERENCIA: "transferencia",
  TARJETA: "datáfono",
  SISTECREDITO: "Sistecrédito",
  ADDI: "Addi",
  CREDITO: "fiado",
};

/** Texto del medio de pago: "efectivo", "transferencia", "mixto"… */
export function textoMedios(medios: string[]) {
  const unicos = [...new Set(medios)];
  if (unicos.length > 1) return "mixto";
  return MEDIOS[unicos[0]] ?? "";
}

/**
 * Avisa de una venta. No espera ni falla: si el aviso no sale, la venta ya quedó guardada.
 * Se llama después de que la venta se guardó.
 */
export function avisarVenta(ctx: Contexto, ventaId: string) {
  void (async () => {
    const venta = await prisma.venta.findFirst({
      where: { id: ventaId, empresaId: ctx.empresaId },
      select: { id: true, negocioId: true, consecutivo: true, total: true, usuarioId: true, negocio: { select: { nombre: true } } },
    });
    if (!venta) return;
    const lista = await destinatarios(ctx.empresaId, venta.negocioId, venta.usuarioId);
    if (!lista.length) return;
    const [pagos, vendedor] = await Promise.all([
      prisma.pagoVenta.findMany({ where: { ventaId }, select: { medio: true } }),
      prisma.usuario.findUnique({ where: { id: venta.usuarioId }, select: { nombre: true } }),
    ]);
    await enviar(lista, {
      titulo: `Venta Nº ${venta.consecutivo} · ${formatearPesos(venta.total)}`,
      cuerpo: [textoMedios(pagos.map((p) => p.medio)), vendedor?.nombre, venta.negocio.nombre].filter(Boolean).join(" · "),
      url: `/ventas/${venta.id}`,
      etiqueta: `venta-${venta.id}`,
    });
  })().catch((error) => console.error("Aviso de venta:", error));
}

/** Avisa de una recarga o un retiro del PAC, igual que una venta: "PAC retiro $ 200.000 · comisión $ 2.000". */
export function avisarPac(ctx: Contexto, operacionId: string) {
  void (async () => {
    const op = await prisma.operacionPac.findFirst({
      where: { id: operacionId, empresaId: ctx.empresaId },
      select: {
        id: true, negocioId: true, tipo: true, valor: true, comision: true, medio: true, desdeCajita: true, usuarioId: true,
        negocio: { select: { nombre: true } },
      },
    });
    if (!op) return;
    const lista = await destinatarios(ctx.empresaId, op.negocioId, op.usuarioId);
    if (!lista.length) return;
    const quien = await prisma.usuario.findUnique({ where: { id: op.usuarioId }, select: { nombre: true } });
    const detalle =
      op.tipo === "RETIRO"
        ? `${op.desdeCajita ? "de la cajita" : "del cajón"} · comisión ${op.medio === "EFECTIVO" ? "en efectivo" : "por transferencia"}`
        : op.medio === "EFECTIVO"
          ? "efectivo"
          : "transferencia";
    await enviar(lista, {
      titulo: `PAC ${op.tipo === "RETIRO" ? "retiro" : "recarga"} ${formatearPesos(op.valor)} · comisión ${formatearPesos(op.comision)}`,
      cuerpo: [detalle, quien?.nombre, op.negocio.nombre].filter(Boolean).join(" · "),
      url: "/ventas/pac",
      etiqueta: `pac-${op.id}`,
    });
  })().catch((error) => console.error("Aviso del PAC:", error));
}

export type DatosCierre = {
  negocio: string;
  quien: string | null;
  ventas: number;
  cantidadVentas: number;
  efectivo: number;
  transferencia: number;
  egresos: number;
  diferencia: number;
};

/** Texto del aviso de cierre. Corto: el celular muestra 3 o 4 líneas. */
export function textoCierre(d: DatosCierre) {
  const cuadre =
    d.diferencia === 0
      ? "Cuadró exacto"
      : d.diferencia < 0
        ? `Faltaron ${formatearPesos(-d.diferencia)}`
        : `Sobraron ${formatearPesos(d.diferencia)}`;
  return {
    titulo: `Caja cerrada · ${d.negocio}`,
    cuerpo: [
      `Ventas ${formatearPesos(d.ventas)} (${d.cantidadVentas})`,
      `Efectivo ${formatearPesos(d.efectivo)} · Transferencia ${formatearPesos(d.transferencia)}`,
      `Egresos ${formatearPesos(d.egresos)}`,
      [cuadre, d.quien ? `cerró ${d.quien}` : null].filter(Boolean).join(" · "),
    ].join("\n"),
  };
}

/**
 * A quién le llega el resumen del cierre: a la dueña y a los socios del negocio con avisos.
 * Si el negocio se maneja por quincenas entre socios (restaurante), solo al socio que tiene la
 * quincena: el último que recibió la entrega. Mientras una entrega está sin recibir, a todos.
 */
export async function destinatariosCierre(empresaId: string, negocioId: string) {
  const todos = await destinatarios(empresaId, negocioId, "");
  const ultima = await prisma.entregaQuincena.findFirst({
    where: { empresaId, negocioId },
    orderBy: { numero: "desc" },
    select: { estado: true, recibeId: true },
  });
  if (!ultima || ultima.estado !== "RECIBIDA" || !ultima.recibeId) return todos;
  const deTurno = await prisma.suscripcionAviso.findMany({
    where: { empresaId, usuarioId: ultima.recibeId },
    select: { id: true },
  });
  const ids = new Set(deTurno.map((s) => s.id));
  return todos.filter((s) => ids.has(s.id));
}

/**
 * Al cerrar la caja: resumen del día al celular de la dueña y del socio del negocio
 * (también a quien cerró, si tiene avisos: le queda la constancia). No espera ni falla.
 */
export function avisarCierre(ctx: Contexto, cajaId: string) {
  void (async () => {
    const caja = await prisma.caja.findFirst({
      where: { id: cajaId, empresaId: ctx.empresaId, estado: "CERRADA" },
      select: { id: true, negocioId: true, diferencia: true, cerradaPorId: true, negocio: { select: { nombre: true } } },
    });
    if (!caja) return;
    const lista = await destinatariosCierre(ctx.empresaId, caja.negocioId);
    if (!lista.length) return;
    const [ventas, pagos, egresos, proveedores, quien] = await Promise.all([
      prisma.venta.aggregate({
        where: { empresaId: ctx.empresaId, cajaId, estado: { not: "ANULADA" } },
        _sum: { total: true },
        _count: true,
      }),
      prisma.pagoVenta.groupBy({
        by: ["medio"],
        where: { empresaId: ctx.empresaId, venta: { cajaId, estado: { not: "ANULADA" } } },
        _sum: { valor: true },
      }),
      // Egresos del día por cualquier medio (nómina, servicios…) y pagos a proveedores.
      prisma.movimientoCaja.aggregate({
        where: { empresaId: ctx.empresaId, cajaId, tipo: "EGRESO", anulado: false, categoria: { not: "PROPINA" } },
        _sum: { valor: true },
      }),
      prisma.abonoFactura.aggregate({ where: { empresaId: ctx.empresaId, cajaId, anulado: false }, _sum: { valor: true } }),
      caja.cerradaPorId ? prisma.usuario.findUnique({ where: { id: caja.cerradaPorId }, select: { nombre: true } }) : null,
    ]);
    const medio = (m: string) => pagos.find((p) => p.medio === m)?._sum.valor ?? 0;
    await enviar(lista, {
      ...textoCierre({
        negocio: caja.negocio.nombre,
        quien: quien?.nombre ?? null,
        ventas: ventas._sum.total ?? 0,
        cantidadVentas: ventas._count,
        efectivo: medio("EFECTIVO"),
        transferencia: medio("TRANSFERENCIA"),
        egresos: (egresos._sum.valor ?? 0) + (proveedores._sum.valor ?? 0),
        diferencia: caja.diferencia ?? 0,
      }),
      url: `/cierre/${caja.id}`,
      etiqueta: `cierre-${caja.id}`,
    });
  })().catch((error) => console.error("Aviso de cierre:", error));
}

/** Aviso de prueba a los celulares de quien lo pide. */
export async function avisoDePrueba(ctx: Contexto) {
  const lista = await prisma.suscripcionAviso.findMany({
    where: { empresaId: ctx.empresaId, usuarioId: ctx.usuarioId },
    select: { id: true, endpoint: true, p256dh: true, auth: true },
  });
  await enviar(lista, {
    titulo: "Avisos activados",
    cuerpo: "Así te va a llegar cada venta que registren en tu negocio.",
    url: "/ventas/historial",
  });
  return lista.length;
}
