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
