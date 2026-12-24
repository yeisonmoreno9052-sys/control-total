// Datos de pago y entrega del catálogo en línea: lo que la clienta escoge antes de mandar el
// pedido (recoger o envío, cómo paga) y las cuentas de la tienda. Cuentas sin base de datos
// (se prueban solas); se guardan en el Negocio y en el Pedido.
import { z } from "zod";

export type Cuenta = { banco: string; numero: string };

export const MAX_CUENTAS = 4;

/** Forma de pago cuando la clienta paga al recoger. */
export const PAGO_EN_TIENDA = "En la tienda";

/** Forma de pago a cuotas con Addi: la tienda le manda a la clienta el link de pago por WhatsApp. */
export const PAGO_ADDI = "Addi";

export const NOTA_ENVIO_POR_DEFECTO = "Te confirmamos el valor del envío por WhatsApp.";
export const NOTA_PEDIDO_POR_DEFECTO = "Envía el comprobante de pago por WhatsApp. Te apartamos tu pedido por 24 horas.";

export type Entrega = "RECOGER" | "ENVIO";

/** Lo que la tienda configuró (Configuración → Catálogo en línea). */
export type DatosPago = {
  cuentas: Cuenta[];
  titular: string | null;
  recoger: boolean;
  envios: boolean;
  envioNota: string | null;
  notaPedido: string | null;
  /** La tienda recibe pagos con Addi (a cuotas). */
  addi: boolean;
};

/** Lo que escribió la clienta antes de mandar el pedido. */
export type DatosClienta = {
  nombre: string | null;
  entrega: Entrega | null;
  ciudad: string | null;
  direccion: string | null;
  formaPago: string | null;
};

/** Lee las cuentas guardadas en JSON sin confiar en su forma. */
export function leerCuentas(json: unknown): Cuenta[] {
  if (!Array.isArray(json)) return [];
  return json
    .flatMap((c) => {
      if (!c || typeof c !== "object") return [];
      const x = c as Record<string, unknown>;
      const banco = typeof x.banco === "string" ? x.banco.trim().slice(0, 40) : "";
      const numero = typeof x.numero === "string" ? x.numero.trim().slice(0, 40) : "";
      return banco && numero ? [{ banco, numero }] : [];
    })
    .slice(0, MAX_CUENTAS);
}

/** Las formas de entrega que la clienta puede escoger. Si la tienda no prende ninguna, se recoge en la tienda. */
export function entregasPosibles(p: Pick<DatosPago, "recoger" | "envios">): Entrega[] {
  const lista: Entrega[] = [];
  if (p.recoger) lista.push("RECOGER");
  if (p.envios) lista.push("ENVIO");
  return lista.length ? lista : ["RECOGER"];
}

/** Las formas de pago: cada cuenta, Addi si la tienda lo recibe y, si recoge, pagar en la tienda. */
export function formasDePago(p: Pick<DatosPago, "cuentas" | "addi">, entrega: Entrega | null): string[] {
  const lista = p.cuentas.map((c) => c.banco).filter((b) => b !== PAGO_ADDI);
  if (p.addi) lista.push(PAGO_ADDI);
  if (entrega !== "ENVIO") lista.push(PAGO_EN_TIENDA);
  return lista;
}

/** Revisa lo que mandó la clienta contra lo que la tienda permite. Devuelve el texto del error o null. */
export function errorDatosClienta(p: DatosPago, d: DatosClienta, exigirNombre = true): string | null {
  if (exigirNombre && !d.nombre?.trim()) return "Escribe tu nombre.";
  const entregas = entregasPosibles(p);
  const entrega = d.entrega && entregas.includes(d.entrega) ? d.entrega : entregas.length === 1 ? entregas[0] : null;
  if (!entrega) return "Escoge si recoges en la tienda o te lo enviamos.";
  if (entrega === "ENVIO") {
    if (!d.ciudad?.trim()) return "Escribe la ciudad o el barrio.";
    if (!d.direccion?.trim()) return "Escribe la dirección.";
  }
  const formas = formasDePago(p, entrega);
  if (formas.length > 1 && (!d.formaPago || !formas.includes(d.formaPago))) return "Escoge cómo vas a pagar.";
  return null;
}

/** Deja los datos de la clienta limpios y solo con lo que aplica. */
export function limpiarDatosClienta(p: DatosPago, d: DatosClienta): DatosClienta {
  const entregas = entregasPosibles(p);
  const entrega = d.entrega && entregas.includes(d.entrega) ? d.entrega : entregas[0];
  const formas = formasDePago(p, entrega);
  const envio = entrega === "ENVIO";
  return {
    nombre: d.nombre?.trim().slice(0, 60) || null,
    entrega,
    ciudad: envio ? d.ciudad?.trim().slice(0, 60) || null : null,
    direccion: envio ? d.direccion?.trim().slice(0, 120) || null : null,
    formaPago: d.formaPago && formas.includes(d.formaPago) ? d.formaPago : formas.length === 1 ? formas[0] : null,
  };
}

export function cuentaDe(p: Pick<DatosPago, "cuentas">, formaPago: string | null): Cuenta | null {
  return p.cuentas.find((c) => c.banco === formaPago) ?? null;
}

/** "Recoge en la tienda" / "Envío a Medellín, Cra 50 # 10-20". */
export function textoEntrega(d: Pick<DatosClienta, "entrega" | "ciudad" | "direccion">): string | null {
  if (d.entrega === "RECOGER") return "Recojo en la tienda";
  if (d.entrega === "ENVIO") return `Envío a ${[d.ciudad, d.direccion].filter(Boolean).join(", ")}`;
  return null;
}

/**
 * El final del mensaje de WhatsApp: entrega, pago y la cuenta escogida. Va en la voz de la
 * clienta ("Pago por Nequi"), porque es ella quien lo manda.
 */
export function bloqueEntregaYPago(p: DatosPago, d: DatosClienta): string[] {
  const lineas: string[] = [];
  const entrega = textoEntrega(d);
  if (entrega) lineas.push(`${d.entrega === "ENVIO" ? "🚚" : "🏬"} *Entrega:* ${entrega}`);
  if (d.formaPago === PAGO_EN_TIENDA) lineas.push("💵 *Pago:* en la tienda, al recoger");
  else if (d.formaPago === PAGO_ADDI) lineas.push("💳 *Pago:* con Addi, a cuotas");
  else if (d.formaPago) {
    const c = cuentaDe(p, d.formaPago);
    lineas.push(`💳 *Pago:* ${d.formaPago}${c ? ` ${c.numero}` : ""}${c && p.titular ? ` (a nombre de ${p.titular})` : ""}`);
  }
  if (!lineas.length) return [];
  const cierre =
    d.formaPago === PAGO_ADDI
      ? "¿Me envían el link de pago de Addi, por favor? 🙌"
      : d.formaPago && d.formaPago !== PAGO_EN_TIENDA
        ? "Ya les envío el comprobante por aquí 🙌"
        : "¿Me confirman, por favor? 🙌";
  return [...lineas, "", cierre];
}

// ─── Configuración ─────────────────────────────────────────────────────────

const texto = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s || null)
    .nullable()
    .default(null);

export const esquemaDatosPago = z.object({
  cuentas: z
    .array(z.object({ banco: z.string().trim().max(40), numero: z.string().trim().max(40) }))
    .max(MAX_CUENTAS)
    .default([])
    .transform((l) => l.filter((c) => c.banco && c.numero)),
  titular: texto(80),
  recoger: z.boolean().default(true),
  envios: z.boolean().default(false),
  envioNota: texto(200),
  notaPedido: texto(300),
  addi: z.boolean().default(false),
});
