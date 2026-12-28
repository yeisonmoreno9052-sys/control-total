// Convierte un registro de auditoría en una frase que cualquiera entiende:
// "anuló la venta #152 por $ 45.000" + "Motivo: el cliente se arrepintió".
import { formatearPesos } from "@/lib/formato";
import { MOTIVOS_AJUSTE } from "@/lib/inventario/unidades";

export type GrupoHistorial = "ventas" | "inventario" | "compras" | "caja" | "usuarios" | "configuracion";

export const GRUPOS_HISTORIAL: Record<GrupoHistorial, { nombre: string; acciones: string[] }> = {
  ventas: { nombre: "Ventas", acciones: ["ANULACION_VENTA", "DEVOLUCION_VENTA", "VENTA_SIN_CONEXION", "ABONO_CREDITO", "ANULACION_ABONO_CREDITO"] },
  inventario: { nombre: "Inventario y precios", acciones: ["CREACION_PRODUCTO", "AJUSTE_STOCK", "CAMBIO_PRECIO", "IMPORTACION", "CAMBIO_KIT", "ENTREGA_QUINCENA", "RECIBE_QUINCENA"] },
  compras: { nombre: "Compras", acciones: ["REGISTRO_COMPRA", "ANULACION_COMPRA", "ANULACION_ABONO"] },
  caja: { nombre: "Caja", acciones: ["REABRIR_CAJA", "ANULACION_MOVIMIENTO_CAJA", "CAMBIO_TURNO", "ANULACION_OPERACION_PAC", "ANULACION_CAJITA", "RESERVA_ANTICIPO", "RESERVA_CANCELADA", "RESERVA_NO_VINO", "RESERVA_ANTICIPO_COBRADO"] },
  usuarios: {
    nombre: "Usuarios y contraseñas",
    acciones: [
      "CREACION_USUARIO",
      "EDICION_USUARIO",
      "ACTIVACION_USUARIO",
      "DESACTIVACION_USUARIO",
      "RESTABLECER_CONTRASENA",
      "CAMBIO_CONTRASENA",
      "BLOQUEO_INGRESO",
    ],
  },
  configuracion: { nombre: "Configuración", acciones: ["CAMBIO_DATOS_NEGOCIO", "CAMBIO_LOGO"] },
};

const NOMBRES_ROL: Record<string, string> = { ADMINISTRADOR: "Administrador", SOCIO: "Socio", CAJERO: "Cajero" };

const NOMBRES_CAMPO: Record<string, string> = {
  nombre: "nombre",
  razonSocial: "razón social",
  nit: "NIT",
  regimen: "régimen",
  direccion: "dirección",
  telefono: "teléfono",
  mensajeRecibo: "mensaje del recibo",
  ivaPorDefecto: "IVA por defecto",
  botonesRapidos: "botones rápidos en la caja",
  permiteCredito: "ventas a crédito",
  usaPac: "PAC (recargas y retiros)",
  usaTallas: "tallas y colores",
  palabraTalla: "cómo se llama la talla",
  catalogoPaleta: "colores del catálogo",
  cajaRegalo: "caja de regalo del catálogo",
  aceptaTarjeta: "pago con tarjeta",
  aceptaSistecredito: "pago con Sistecrédito",
  aceptaAddi: "pago con Addi",
  catalogoActivo: "catálogo en línea",
  catalogoSlug: "link del catálogo",
  catalogoWhatsapp: "WhatsApp del catálogo",
  catalogoMostrarCantidad: "mostrar cantidades en el catálogo",
};

const CATEGORIAS: Record<string, string> = {
  NOMINA: "nómina",
  ARRIENDO: "arriendo",
  SERVICIOS: "servicios públicos",
  TRANSPORTE: "transporte",
  INSUMOS: "insumos",
  IMPUESTOS: "impuestos",
  RETIRO_DUENO: "retiro del dueño",
  OTRO_EGRESO: "otro egreso",
  APORTE: "aporte",
  OTRO_INGRESO: "otro ingreso",
};

export type Descripcion = { frase: string; detalle?: string };

type D = Record<string, unknown>;
const texto = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const pesos = (v: unknown) => (typeof v === "number" ? formatearPesos(v) : "");
const cantidad = (v: unknown) => texto(v).replace(".", ",");
const motivo = (v: unknown) => (texto(v) ? `Motivo: ${texto(v)}` : undefined);
const cuenta = (n: unknown, uno: string, varios: string) => `${Number(n) || 0} ${Number(n) === 1 ? uno : varios}`;
const lista = (v: unknown) => (Array.isArray(v) ? v.map(texto).join(", ") : texto(v));
const rol = (v: unknown) => NOMBRES_ROL[texto(v)] ?? texto(v);

/**
 * @param producto nombre del producto cuando el registro es de un producto (se busca aparte).
 * @param verCostos el cajero nunca ve costos; aquí solo entran administrador y socio, pero por si acaso.
 */
export function describirAuditoria(
  accion: string,
  detalle: unknown,
  opciones: { producto?: string | null; verCostos?: boolean } = {},
): Descripcion {
  const d = (detalle && typeof detalle === "object" ? detalle : {}) as D;
  const producto = opciones.producto ?? (texto(d.codigo) ? `el producto ${texto(d.codigo)}` : "un producto");

  switch (accion) {
    case "ANULACION_VENTA":
      return { frase: `anuló la venta #${texto(d.consecutivo)} por ${pesos(d.total)}`, detalle: motivo(d.motivo) };
    case "DEVOLUCION_VENTA":
      return {
        frase: `registró una devolución de ${pesos(d.total)} en la venta #${texto(d.venta)}`,
        detalle: motivo(d.motivo),
      };
    case "ABONO_CREDITO":
      return { frase: `recibió un abono de ${pesos(d.valor)} de ${texto(d.cliente)}` };
    case "ANULACION_ABONO_CREDITO":
      return { frase: `anuló un abono de ${pesos(d.valor)} de ${texto(d.cliente)}`, detalle: motivo(d.motivo) };
    case "VENTA_SIN_CONEXION": {
      const avisos = [
        d.preciosDistintos ? "se vendió con precios que ya habían cambiado" : "",
        d.negativos ? "dejó productos con stock negativo" : "",
      ].filter(Boolean);
      return {
        frase: `subió la venta #${texto(d.consecutivo)}, hecha sin internet`,
        detalle: avisos.length ? `Ojo: ${avisos.join(" y ")}.` : undefined,
      };
    }
    case "CAMBIO_TURNO": {
      const dif = typeof d.diferencia === "number" ? d.diferencia : 0;
      return {
        frase: `entregó su turno contando ${pesos(d.contado)}`,
        detalle: dif === 0 ? "Cuadró exacto." : dif < 0 ? `Faltaron ${pesos(-dif)}.` : `Sobraron ${pesos(dif)}.`,
      };
    }
    case "REABRIR_CAJA":
      return {
        frase: "reabrió la caja después de cerrarla",
        detalle: typeof d.contadoAntes === "number" ? `Al cerrar se habían contado ${pesos(d.contadoAntes)}.` : undefined,
      };
    case "ENTREGA_QUINCENA":
      return {
        frase: `entregó la quincena #${texto(d.numero)} con ${texto(d.contados)} productos contados`,
        detalle:
          typeof d.faltante === "number" && d.faltante > 0
            ? `Faltaron ${pesos(d.faltante)} en el conteo.`
            : "No faltó nada en el conteo.",
      };
    case "RESERVA_ANTICIPO":
      return { frase: `cambió el anticipo de la reserva de ${texto(d.nombre)}`, detalle: `Antes ${pesos(d.antes)}, ahora ${pesos(d.ahora)}` };
    case "RESERVA_CANCELADA":
      return { frase: `canceló la reserva de ${texto(d.nombre)}`, detalle: `Tenía anticipo de ${pesos(d.anticipo)}` };
    case "RESERVA_NO_VINO":
      return { frase: `marcó que no vino ${texto(d.nombre)} (reserva)`, detalle: `Tenía anticipo de ${pesos(d.anticipo)}` };
    case "RESERVA_ANTICIPO_COBRADO":
      return { frase: `descontó en la caja el anticipo de la reserva de ${texto(d.nombre)}`, detalle: pesos(d.anticipo) };
    case "RECIBE_QUINCENA":
      return { frase: `recibió la entrega de quincena #${texto(d.numero)}`, detalle: texto(d.nota) || undefined };
    case "CREACION_PRODUCTO":
      return { frase: `creó el producto ${producto}`, detalle: `Precio de venta: ${pesos(d.precioVenta)}` };
    case "AJUSTE_STOCK":
      return {
        frase: `ajustó el stock de ${producto} de ${cantidad(d.antes)} a ${cantidad(d.despues)}`,
        detalle:
          [MOTIVOS_AJUSTE[texto(d.motivo) as keyof typeof MOTIVOS_AJUSTE] ?? texto(d.motivo), texto(d.nota)]
            .filter(Boolean)
            .join(" · ") || undefined,
      };
    case "CAMBIO_PRECIO": {
      // Desde la ficha del producto: { costo: {antes, despues}, precioVenta: {antes, despues} }.
      // Desde una factura de compra: { antes, despues, motivo }.
      if (typeof d.antes === "number") {
        return {
          frase: `cambió el precio de ${producto} de ${pesos(d.antes)} a ${pesos(d.despues)}`,
          detalle: texto(d.motivo) || undefined,
        };
      }
      const precio = (d.precioVenta ?? {}) as D;
      const costo = (d.costo ?? {}) as D;
      const cambiaPrecio = precio.antes !== precio.despues;
      const cambiaCosto = costo.antes !== costo.despues && opciones.verCostos !== false;
      const paquetes = d.paquetes as D | undefined;
      const frase = cambiaPrecio
        ? `cambió el precio de ${producto} de ${pesos(precio.antes)} a ${pesos(precio.despues)}`
        : paquetes && costo.antes === costo.despues
          ? `cambió los paquetes de ${producto}`
          : `cambió el costo de ${producto}`;
      const detalles = [
        cambiaCosto ? `Costo: de ${pesos(costo.antes)} a ${pesos(costo.despues)}` : null,
        paquetes ? `Paquetes: antes ${texto(paquetes.antes)}; ahora ${texto(paquetes.despues)}` : null,
      ].filter(Boolean);
      return { frase, detalle: detalles.join(" · ") || undefined };
    }
    case "IMPORTACION":
      return {
        frase: `importó productos desde "${texto(d.archivo)}"`,
        detalle: `${cuenta(d.nuevos, "nuevo", "nuevos")}, ${cuenta(d.actualizados, "actualizado", "actualizados")}`,
      };
    case "REGISTRO_COMPRA":
      return {
        frase: `registró la factura ${texto(d.numero)} de ${texto(d.proveedor)} por ${pesos(d.total)}`,
        detalle: cuenta(d.lineas, "producto", "productos"),
      };
    case "ANULACION_COMPRA":
      return { frase: `anuló la factura de compra ${texto(d.numero)} por ${pesos(d.total)}`, detalle: motivo(d.motivo) };
    case "ANULACION_ABONO":
      return { frase: `anuló un abono de ${pesos(d.valor)} a la factura ${texto(d.factura)}` };
    case "ANULACION_MOVIMIENTO_CAJA":
      return {
        frase: `anuló un registro de ${CATEGORIAS[texto(d.categoria)] ?? "caja"} por ${pesos(d.valor)}`,
        detalle: motivo(d.motivo),
      };
    case "ANULACION_OPERACION_PAC":
      return {
        frase: `anuló ${texto(d.tipo) === "RETIRO" ? "un retiro" : "una recarga"} del PAC por ${pesos(d.valor)}`,
        detalle: motivo(d.motivo),
      };
    case "ANULACION_CAJITA":
      return {
        frase: `anuló ${texto(d.tipo) === "SACAR" ? "una salida" : "un guardado"} de la cajita por ${pesos(d.valor)}`,
        detalle: motivo(d.motivo),
      };
    case "CREACION_USUARIO":
      return {
        frase: `creó el usuario ${texto(d.nombre)} (${texto(d.usuario)})`,
        detalle: `${rol(d.rol)} · ${lista(d.negocios)}`,
      };
    case "EDICION_USUARIO": {
      const antes = (d.antes ?? {}) as D;
      const despues = (d.despues ?? {}) as D;
      const cambios = [
        antes.nombre !== despues.nombre ? `nombre: ${texto(antes.nombre)} → ${texto(despues.nombre)}` : "",
        antes.rol !== despues.rol ? `rol: ${rol(antes.rol)} → ${rol(despues.rol)}` : "",
        lista(antes.negocios) !== lista(despues.negocios)
          ? `negocios: ${lista(antes.negocios) || "ninguno"} → ${lista(despues.negocios) || "ninguno"}`
          : "",
        !!antes.puedeCrearProductos !== !!despues.puedeCrearProductos
          ? despues.puedeCrearProductos
            ? "ahora puede crear productos"
            : "ya no puede crear productos"
          : "",
        !!antes.puedeRegistrarGastos !== !!despues.puedeRegistrarGastos
          ? despues.puedeRegistrarGastos
            ? "ahora puede anotar gastos"
            : "ya no puede anotar gastos"
          : "",
        !!antes.puedePonerCostos !== !!despues.puedePonerCostos
          ? despues.puedePonerCostos
            ? "ahora puede poner el precio de compra"
            : "ya no puede poner el precio de compra"
          : "",
      ].filter(Boolean);
      return {
        frase: `cambió los permisos de ${texto(d.nombre)}`,
        detalle: cambios.length ? cambios.join(" · ") : "Sin cambios.",
      };
    }
    case "ACTIVACION_USUARIO":
      return { frase: `volvió a activar a ${texto(d.nombre)}` };
    case "DESACTIVACION_USUARIO":
      return { frase: `desactivó a ${texto(d.nombre)}`, detalle: "Ya no puede entrar al sistema." };
    case "RESTABLECER_CONTRASENA":
      return { frase: `le puso una contraseña temporal a ${texto(d.nombre)}` };
    case "CAMBIO_CONTRASENA":
      return { frase: "cambió su contraseña" };
    case "BLOQUEO_INGRESO":
      return {
        frase: `quedó bloqueado ${texto(d.minutos)} minutos`,
        detalle: `Se equivocó ${texto(d.intentos)} veces seguidas en la contraseña.`,
      };
    case "CAMBIO_DATOS_NEGOCIO": {
      if (d.banner !== undefined) {
        const c = ((d.cambios ?? {}) as D).banner as D | undefined;
        return { frase: `${c?.despues ? "puso" : "quitó"} el banner "${texto(d.banner)}" del catálogo` };
      }
      const campos = Object.keys((d.cambios ?? {}) as D).map((c) => NOMBRES_CAMPO[c] ?? c);
      return {
        frase: `cambió los datos de ${texto(d.negocio)}`,
        detalle: campos.length ? `Cambió: ${campos.join(", ")}` : undefined,
      };
    }
    case "CAMBIO_KIT":
      return { frase: `cambió lo que trae el kit ${texto(d.kit)}`, detalle: Array.isArray(d.trae) ? `Trae: ${(d.trae as unknown[]).map(String).join(", ")}` : undefined };
    case "CAMBIO_LOGO":
      return { frase: d.quitado ? "quitó el logo" : "cambió el logo" };
    default:
      return { frase: accion.toLowerCase().replaceAll("_", " ") };
  }
}
