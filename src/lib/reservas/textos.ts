// Reservas: textos de WhatsApp y ayudas para leer el celular y la hora. Sin base de datos,
// para poder usarlos en la pantalla y probarlos solos.
import { formatearHora, formatearPesos, ZONA_HORARIA } from "@/lib/formato";

/** Solo los números del celular. "300 456-7890" → "3004567890". */
export function limpiarTelefono(texto: string | null | undefined) {
  const digitos = (texto ?? "").replace(/\D/g, "");
  return digitos.length ? digitos : null;
}

/** El celular sirve para WhatsApp: 10 dígitos que empiezan por 3, o con el 57 adelante. */
export function telefonoValido(digitos: string) {
  return /^3\d{9}$/.test(digitos) || /^573\d{9}$/.test(digitos) || /^\d{7,15}$/.test(digitos);
}

/** "3004567890" → "300 456 7890" para mostrar. */
export function mostrarTelefono(digitos: string | null) {
  if (!digitos) return "";
  return /^3\d{9}$/.test(digitos) ? `${digitos.slice(0, 3)} ${digitos.slice(3, 6)} ${digitos.slice(6)}` : digitos;
}

/** Enlace que abre WhatsApp con el mensaje listo. Los celulares de Colombia van con el 57. */
export function enlaceWhatsApp(digitos: string, mensaje: string) {
  const numero = /^3\d{9}$/.test(digitos) ? `57${digitos}` : digitos;
  return `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}`;
}

/** "Sábado 2 de enero" en hora de Bogotá. */
export function diaLargo(fecha: Date) {
  const t = new Intl.DateTimeFormat("es-CO", { timeZone: ZONA_HORARIA, weekday: "long", day: "numeric", month: "long" }).format(fecha);
  return t.charAt(0).toUpperCase() + t.slice(1).replace(",", "");
}

/** Fecha y hora de Bogotá → instante. ("2027-01-02", "14:30") → 19:30 UTC. */
export function instanteDe(dia: string, hora: string) {
  return new Date(`${dia}T${hora}:00-05:00`);
}

/** Hora de Bogotá "14:30" de un instante (para el campo de hora). */
export function horaDe(fecha: Date) {
  const partes = new Intl.DateTimeFormat("en-GB", { timeZone: ZONA_HORARIA, hour: "2-digit", minute: "2-digit", hour12: false }).format(fecha);
  return partes === "24:00" ? "00:00" : partes;
}

type DatosMensaje = {
  nombre: string;
  fecha: Date;
  personas: number;
  zona: string;
  mesas: number[];
  anticipo: number;
  local: string;
};

function primerNombre(nombre: string) {
  return nombre.trim().split(/\s+/)[0] ?? nombre;
}

function dondeTexto(d: DatosMensaje) {
  const mesas = d.mesas.length ? `${d.mesas.length > 1 ? "mesas" : "mesa"} ${d.mesas.join(" y ")}` : "";
  return [d.zona, mesas].filter(Boolean).join(", ");
}

/** Mensaje de confirmación que se le manda al cliente al anotar la reserva. */
export function mensajeConfirmacion(d: DatosMensaje) {
  const donde = dondeTexto(d);
  const lineas = [
    `¡Hola ${primerNombre(d.nombre)}! Tu reserva en ${d.local} quedó lista:`,
    `📅 ${diaLargo(d.fecha)}, ${formatearHora(d.fecha)}`,
    `👥 ${d.personas} ${d.personas === 1 ? "persona" : "personas"}${donde ? ` · ${donde}` : ""}`,
  ];
  if (d.anticipo > 0) lineas.push(`💵 Anticipo recibido: ${formatearPesos(d.anticipo)} (se descuenta de la cuenta)`);
  lineas.push("Te esperamos. Si no puedes venir, avísanos por aquí.");
  return lineas.join("\n");
}

/** Recordatorio para el día antes (o el mismo día). */
export function mensajeRecordatorio(d: DatosMensaje, hoy: string) {
  const dia = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA_HORARIA }).format(d.fecha);
  const cuando = dia === hoy ? "de hoy" : `de mañana ${diaLargo(d.fecha).split(" ")[0].toLowerCase()}`;
  return `Hola ${primerNombre(d.nombre)}, te recordamos tu reserva ${cuando} a las ${formatearHora(d.fecha)} en ${d.local} para ${d.personas} ${d.personas === 1 ? "persona" : "personas"}. ¿Nos confirmas que vienes?`;
}
