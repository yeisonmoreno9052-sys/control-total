"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { corregirLector } from "@/lib/inventario/lector";
import { Clock, Minus, PackagePlus, Pause, Percent, Plus, ScanBarcode, Search, ShoppingCart, Trash2, UserRound, X } from "lucide-react";
import { conLimite, esErrorDeRed, useConexion } from "@/components/sin-conexion/conexion";
import { Button } from "@/components/ui/button";
import { Tecla } from "@/components/ui/dialogo";
import type { ClienteVista } from "@/lib/datos/clientes";
import type { BotonRapido, ProductoCaja } from "@/lib/datos/productos";
import { diaEnBogota, formatearPesos } from "@/lib/formato";
import { Decimal, formatearCantidad } from "@/lib/inventario/cantidades";
import { unidadesDe, type Presentacion } from "@/lib/inventario/presentaciones";
import { UNIDADES } from "@/lib/inventario/unidades";
import { aplicarPromociones } from "@/lib/ventas/promociones";
import { calcularTotales, ErrorTotales, type Descuento, type TotalesVenta } from "@/lib/ventas/totales";
import { buscarEnCopia } from "@/lib/sin-conexion/buscar";
import { cn } from "@/lib/utils";
import { BotonEscanear, useTactil } from "@/components/inventario/escaner-camara";
import { useLectorGlobal } from "@/components/lector-global";
import { Miniatura } from "@/components/inventario/miniatura";
import type { UnidadMedida } from "@/generated/prisma/enums";
import { buscarProductoCaja, refrescarCarrito } from "./acciones";
import { DialogoCliente } from "./dialogo-cliente";
import { DialogoTalla } from "./dialogo-talla";
import { palabrasDe } from "@/lib/catalogo/palabras";
import { DialogoCobrar, type MediosExtra } from "./dialogo-cobrar";
import { DialogoDejarEnEspera, DialogoEnEspera, guardarEnEspera, leerEnEspera, type VentaEnEspera } from "./dialogos-espera";
import { DialogoCancelar, DialogoCantidad, DialogoDescuento, DialogoPresentacion, DialogoVarios } from "./dialogos-linea";
import { nombreVarios } from "@/lib/ventas/varios";

/** Con presentación (tubo completo), la cantidad es de paquetes y se cobra el precio del paquete. */
export type Linea = {
  producto: ProductoCaja;
  cantidad: string;
  descuento: Descuento | null;
  presentacion?: Presentacion | null;
  /** Nombre de la promoción con fecha que puso el descuento (se calcula, no se guarda). */
  promo?: string | null;
};
/**
 * Pedido del catálogo que se está cobrando. reservado: lo que el mismo pedido tiene apartado,
 * que sí se puede vender aquí (a otra venta no).
 */
export type PedidoCaja = { id: string; numero: number; cliente: string | null; reservado: Record<string, number> };

/** Lo que manda la página al abrir /ventas?pedido=…: el pedido para cargar en la caja. */
export type PedidoACargar = {
  id: string;
  numero: number;
  cliente: string | null;
  lineas: { productoId: string; cantidad: number }[];
  /** Descuento de la caja de regalo, en %, sobre toda la venta (0 = sin descuento). */
  descuento?: number;
};

/** Restaurantes: la cuenta de la mesa que se está cobrando (toda o una parte). */
export type MesaCaja = {
  cuentaId: string;
  mesa: number;
  zona: string;
  mesero: string;
  propinaPorcentaje: number;
  /** Anticipo de la reserva, pagado por transferencia: se descuenta al cobrar. */
  anticipo?: { valor: number; nombre: string; referencia: string | null } | null;
};

/** Lo que manda la página al abrir /ventas?mesa=…: la cuenta de la mesa para cargar en la caja. */
export type MesaACargarCaja = MesaCaja & { lineas: { productoId: string; cantidad: string }[] };

/** nombreEspera: si la venta salió de "en espera", con qué nombre estaba, para volver a dejarla igual. */
type Guardado = {
  lineas: Linea[];
  descuentoGeneral: Descuento | null;
  cliente: ClienteVista | null;
  nombreEspera?: string | null;
  pedido?: PedidoCaja | null;
  mesa?: MesaCaja | null;
};

const unidadCorta = (u: string) => UNIDADES[u as UnidadMedida]?.corto ?? "";

/** El tubo por metros y el tubo completo van en líneas aparte. */
export function claveLinea(l: Pick<Linea, "producto" | "presentacion">) {
  if (l.producto.varios) return `varios:${l.producto.varios.clave}`;
  return l.presentacion ? `${l.producto.id}:${l.presentacion.id}` : l.producto.id;
}

export function precioLinea(l: Linea) {
  return l.presentacion?.precio ?? l.producto.precioVenta;
}

/** "Tubo completo · 6 m" */
function textoPresentacion(l: Linea) {
  return l.presentacion ? `${l.presentacion.nombre} · ${formatearCantidad(l.presentacion.cantidad)} ${unidadCorta(l.producto.unidad)}` : null;
}

export function textoDescuento(d: Descuento) {
  return d.tipo === "porcentaje" ? `${formatearCantidad(d.valor)} %` : formatearPesos(d.valor);
}

/** Totales del carrito, o el mensaje de por qué no se pueden calcular (ej. un descuento mayor que el valor). */
export function totalesDe(lineas: Linea[], descuentoGeneral: Descuento | null): TotalesVenta | string | null {
  if (!lineas.length) return null;
  try {
    return calcularTotales(
      lineas.map((l) => ({
        precioUnitario: precioLinea(l),
        cantidad: l.cantidad,
        porcentajeIva: l.producto.porcentajeIva,
        descuento: l.descuento,
      })),
      descuentoGeneral,
    );
  } catch (e) {
    if (e instanceof ErrorTotales) return e.message;
    throw e;
  }
}

/**
 * Mensaje si la cantidad pedida no está en stock; null si alcanza.
 * propio: unidades que aparta el mismo pedido que se está cobrando (esas sí se pueden vender).
 */
export function faltaStock(producto: ProductoCaja, cantidad: Decimal, propio = 0) {
  if (producto.controlaStock === false) return null; // tinto, jugos: se venden siempre
  const stock = new Decimal(producto.stock);
  if (stock.lte(0)) return `No hay stock de "${producto.nombre}".`;
  if (cantidad.gt(stock)) {
    return `No hay suficiente stock de "${producto.nombre}": solo quedan ${formatearCantidad(stock)} ${unidadCorta(producto.unidad)}.`;
  }
  const apartado = Math.max(0, (producto.apartado ?? 0) - propio);
  if (apartado > 0 && cantidad.gt(stock.minus(apartado))) {
    return `"${producto.nombre}" está apartada para un pedido del catálogo. Míralo en Ventas → Pedidos.`;
  }
  return null;
}

type Dialogo =
  | { tipo: "cantidad"; producto: ProductoCaja; presentacion: Presentacion | null; nueva: boolean }
  | { tipo: "presentacion"; producto: ProductoCaja }
  | { tipo: "talla"; variantes: ProductoCaja[] }
  | { tipo: "descuento"; clave: string | null }
  | { tipo: "cliente"; paraFiar?: boolean }
  | { tipo: "cobrar"; fiado?: boolean }
  | { tipo: "cancelar" }
  | { tipo: "dejarEnEspera" }
  | { tipo: "enEspera" }
  | { tipo: "varios" }
  | null;

function leerGuardado(clave: string): Guardado {
  try {
    const texto = localStorage.getItem(clave);
    if (texto) {
      const g = JSON.parse(texto) as Partial<Guardado>;
      return {
        lineas: g.lineas ?? [],
        descuentoGeneral: g.descuentoGeneral ?? null,
        cliente: g.cliente ?? null,
        nombreEspera: g.nombreEspera ?? null,
        pedido: g.pedido ?? null,
        mesa: g.mesa ?? null,
      };
    }
  } catch {
    // Carrito dañado o navegador sin almacenamiento: se empieza vacío.
  }
  return { lineas: [], descuentoGeneral: null, cliente: null, nombreEspera: null, pedido: null, mesa: null };
}

/** La caja solo se dibuja en el navegador (ver caja-cliente.tsx), así puede leer el carrito guardado desde el inicio. */
export function Caja({
  negocioId,
  botones = [],
  permiteCredito = false,
  mediosExtra,
  varios = null,
  pedidoACargar = null,
  mesaACargar = null,
  cobrarAlAbrir = false,
  palabraTalla = "Talla",
}: {
  negocioId: string;
  /** Cómo se llama la talla en este negocio (Talla, Aroma…). */
  palabraTalla?: string;
  /** Pedido del catálogo que se abrió desde Ventas → Pedidos para cobrarlo. */
  pedidoACargar?: PedidoACargar | null;
  /** Restaurantes: la cuenta de una mesa que se abrió para cobrarla. */
  mesaACargar?: MesaACargarCaja | null;
  /** Se tocó "Cobrar" en la mesa: abre de una vez la ventana de cobro y, al terminar, vuelve a las mesas. */
  cobrarAlAbrir?: boolean;
  botones?: BotonRapido[];
  /** Producto escondido "Varios" del negocio, para vender lo que no está en inventario. */
  varios?: ProductoCaja | null;
  permiteCredito?: boolean;
  /** Datáfono y Sistecrédito, si el negocio los usa. */
  mediosExtra?: MediosExtra;
}) {
  // Con botones rápidos (cafeterías) la caja muestra cuadros para tocar y el pedido va a un lado.
  const modoBotones = botones.length > 0;
  const clave = `carrito:${negocioId}`;
  const [inicial] = useState(() => leerGuardado(clave));
  const [lineas, setLineas] = useState<Linea[]>(inicial.lineas);
  const [descuentoGeneral, setDescuentoGeneral] = useState<Descuento | null>(inicial.descuentoGeneral);
  const [cliente, setCliente] = useState<ClienteVista | null>(inicial.cliente);
  const [nombreEspera, setNombreEspera] = useState<string | null>(inicial.nombreEspera ?? null);
  const [pedido, setPedido] = useState<PedidoCaja | null>(inicial.pedido ?? null);
  const [mesa, setMesa] = useState<MesaCaja | null>(inicial.mesa ?? null);
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const claveEspera = `espera:${negocioId}`;
  const [enEspera, setEnEspera] = useState<VentaEnEspera[]>(() => leerEnEspera(claveEspera));
  const [aviso, setAviso] = useState<string | null>(null);
  const [resaltado, setResaltado] = useState<string | null>(null);
  const buscador = useRef<HTMLInputElement>(null);
  const { enLinea, marcarSinConexion, productos } = useConexion();
  // Sin internet no se bloquea por stock: la copia puede estar atrasada y el cliente está ahí.
  const enLineaRef = useRef(enLinea);
  useEffect(() => {
    enLineaRef.current = enLinea;
  }, [enLinea]);

  const buscarProductos = useCallback(
    async (q: string) => {
      if (enLineaRef.current) {
        try {
          return await conLimite(buscarProductoCaja(q), 6_000);
        } catch (error) {
          if (!esErrorDeRed(error)) throw error;
          marcarSinConexion();
        }
      }
      return buscarEnCopia(await productos(), q);
    },
    [marcarSinConexion, productos],
  );

  // ─── Carrito guardado en el navegador ───────────────────────────────────
  /** Pone los precios y el stock de hoy; si un producto ya no está activo, sale del carrito. */
  const aplicarFrescos = useCallback((frescos: ProductoCaja[]) => {
    const porId = new Map(frescos.map((p) => [p.id, p]));
    setLineas((ls) =>
      ls.flatMap((l) => {
        if (l.producto.varios) return [l]; // lo escribió el cajero: no está en inventario
        const producto = porId.get(l.producto.id);
        if (!producto) return [];
        if (!l.presentacion) return [{ ...l, producto }];
        // El paquete pudo cambiar de precio o dejar de existir.
        const presentacion = producto.presentaciones?.find((x) => x.id === l.presentacion!.id);
        return presentacion ? [{ ...l, producto, presentacion }] : [];
      }),
    );
  }, []);

  const actualizarPrecios = useCallback(
    (actuales: Linea[]) => {
      if (actuales.length) refrescarCarrito(actuales.map((l) => l.producto.id)).then(aplicarFrescos, () => {});
    },
    [aplicarFrescos],
  );

  // Los precios pudieron cambiar desde que se guardó el carrito.
  useEffect(() => {
    if (!inicial.lineas.length) return;
    refrescarCarrito(inicial.lineas.map((l) => l.producto.id)).then(aplicarFrescos, () => {});
  }, [inicial, aplicarFrescos]);

  useEffect(() => {
    try {
      if (lineas.length || cliente) {
        localStorage.setItem(clave, JSON.stringify({ lineas, descuentoGeneral, cliente, nombreEspera, pedido, mesa } satisfies Guardado));
      } else {
        localStorage.removeItem(clave);
      }
    } catch {
      // Sin almacenamiento: el carrito vive solo en la pantalla.
    }
  }, [clave, lineas, descuentoGeneral, cliente, nombreEspera, pedido, mesa]);

  useEffect(() => {
    guardarEnEspera(claveEspera, enEspera);
  }, [claveEspera, enEspera]);

  /**
   * Nombre por defecto: el que ya tenía si se retomó de "en espera", si no el del cliente,
   * y si no "Venta 1", "Venta 2"… sin repetir los que ya están en espera.
   */
  const nombreSugerido = (lista: VentaEnEspera[]) => {
    if (nombreEspera) return nombreEspera;
    if (pedido) return `Pedido #${pedido.numero}`;
    if (mesa) return `Mesa ${mesa.mesa}`;
    if (cliente) return cliente.nombre;
    let n = 1;
    while (lista.some((v) => v.nombre === `Venta ${n}`)) n++;
    return `Venta ${n}`;
  };

  const carritoComoEspera = (nombre: string): VentaEnEspera => ({
    id: crypto.randomUUID(),
    nombre,
    creada: new Date().toISOString(),
    lineas,
    descuentoGeneral,
    cliente,
    pedido,
    mesa,
  });

  const enfocar = useCallback(() => {
    // En el computador de la caja (con mouse o pantalla táctil) el buscador siempre queda
    // listo para el lector de códigos. En el celular no: abriría el teclado a cada rato.
    // Con botones rápidos en una tablet tampoco: se vende tocando cuadros, no escribiendo.
    const tactil = window.matchMedia("(pointer: coarse)").matches;
    const celular = tactil && window.innerWidth < 768;
    if (!celular && !(modoBotones && tactil)) buscador.current?.focus();
  }, [modoBotones]);

  const limpiar = useCallback(() => {
    setLineas([]);
    setDescuentoGeneral(null);
    setCliente(null);
    setNombreEspera(null);
    setPedido(null);
    setMesa(null);
    setAviso(null);
  }, []);

  // ─── Agregar y cambiar productos ────────────────────────────────────────
  // Copia al día del carrito para calcular sin esperar a que React vuelva a pintar.
  const lineasRef = useRef(lineas);
  useEffect(() => {
    lineasRef.current = lineas;
  }, [lineas]);
  const pedidoRef = useRef(pedido);
  useEffect(() => {
    pedidoRef.current = pedido;
  }, [pedido]);

  // ─── Pedido del catálogo abierto desde Ventas → Pedidos ─────────────────
  // Guarda cuál pedido ya se cargó (no un sí/no): Next deja viva la caja al ir y volver de otra
  // pantalla, y con un sí/no el segundo pedido o la segunda mesa no se cargaban.
  const pedidoCargado = useRef<typeof pedidoACargar>(null);
  useEffect(() => {
    if (!pedidoACargar || pedidoCargado.current === pedidoACargar) return;
    pedidoCargado.current = pedidoACargar;
    // Sin ?pedido en la dirección: al recargar no se vuelve a cargar encima.
    window.history.replaceState(null, "", "/ventas");
    if (pedidoRef.current?.id === pedidoACargar.id) return;
    refrescarCarrito(pedidoACargar.lineas.map((l) => l.productoId)).then(
      (frescos) => {
        const porId = new Map(frescos.map((p) => [p.id, p]));
        const nuevas: Linea[] = pedidoACargar.lineas.flatMap((l) => {
          const producto = porId.get(l.productoId);
          return producto ? [{ producto, cantidad: String(l.cantidad), descuento: null }] : [];
        });
        // Lo que estaba en la caja no se pierde: pasa a "en espera".
        const actuales = lineasRef.current;
        if (actuales.length) {
          setEnEspera((lista) => [
            ...lista,
            {
              id: crypto.randomUUID(),
              nombre: nombreSugerido(lista),
              creada: new Date().toISOString(),
              lineas: actuales,
              descuentoGeneral,
              cliente,
              pedido: pedidoRef.current,
            },
          ]);
        }
        setLineas(nuevas);
        setDescuentoGeneral(pedidoACargar.descuento ? { tipo: "porcentaje", valor: pedidoACargar.descuento } : null);
        setCliente(null);
        setNombreEspera(null);
        setMesa(null);
        setPedido({
          id: pedidoACargar.id,
          numero: pedidoACargar.numero,
          cliente: pedidoACargar.cliente,
          reservado: Object.fromEntries(pedidoACargar.lineas.map((l) => [l.productoId, l.cantidad])),
        });
        setAviso(
          nuevas.length < pedidoACargar.lineas.length ? "Alguna prenda del pedido ya no está en el inventario: revisa antes de cobrar." : null,
        );
      },
      () => setAviso("No pudimos abrir el pedido. Revisa el internet y vuelve a intentarlo desde Pedidos."),
    );
    // Solo al abrir la caja con un pedido.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedidoACargar]);

  // ─── Cuenta de una mesa abierta desde Ventas → Mesas ────────────────────
  const mesaRef = useRef(mesa);
  useEffect(() => {
    mesaRef.current = mesa;
  }, [mesa]);
  const mesaCargada = useRef<MesaACargarCaja | null>(null);
  // Cobro que empezó en la pantalla de la mesa: al terminar se vuelve al mapa de mesas.
  const router = useRouter();
  const [volverAMesa, setVolverAMesa] = useState<number | null>(null);
  const mesaCobrada = useRef(false);
  useEffect(() => {
    if (!mesaACargar || mesaCargada.current === mesaACargar) return;
    mesaCargada.current = mesaACargar;
    window.history.replaceState(null, "", "/ventas");
    refrescarCarrito(mesaACargar.lineas.map((l) => l.productoId)).then(
      (frescos) => {
        const porId = new Map(frescos.map((p) => [p.id, p]));
        const nuevas: Linea[] = mesaACargar.lineas.flatMap((l) => {
          const producto = porId.get(l.productoId);
          return producto ? [{ producto, cantidad: l.cantidad, descuento: null }] : [];
        });
        // Lo que estaba en la caja (otra venta u otra mesa) no se pierde: pasa a "en espera".
        const actuales = lineasRef.current;
        if (actuales.length && mesaRef.current?.cuentaId !== mesaACargar.cuentaId) {
          setEnEspera((lista) => [
            ...lista,
            {
              id: crypto.randomUUID(),
              nombre: nombreSugerido(lista),
              creada: new Date().toISOString(),
              lineas: actuales,
              descuentoGeneral,
              cliente,
              pedido: pedidoRef.current,
              mesa: mesaRef.current,
            },
          ]);
        }
        const datosMesa: MesaCaja = {
          cuentaId: mesaACargar.cuentaId,
          mesa: mesaACargar.mesa,
          zona: mesaACargar.zona,
          mesero: mesaACargar.mesero,
          propinaPorcentaje: mesaACargar.propinaPorcentaje,
          anticipo: mesaACargar.anticipo ?? null,
        };
        setLineas(nuevas);
        setDescuentoGeneral(null);
        setCliente(null);
        setNombreEspera(null);
        setPedido(null);
        setMesa(datosMesa);
        if (cobrarAlAbrir && nuevas.length) {
          mesaCobrada.current = false;
          setVolverAMesa(mesaACargar.mesa);
          setDialogo({ tipo: "cobrar" });
        }
        setAviso(
          nuevas.length < mesaACargar.lineas.length ? "Algún producto de la mesa ya no está en el inventario: revisa antes de cobrar." : null,
        );
      },
      () => setAviso("No pudimos abrir la mesa. Revisa el internet y vuelve a intentarlo desde Mesas."),
    );
    // Solo al abrir la caja con una mesa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mesaACargar]);

  const fijarCantidad = useCallback(
    (producto: ProductoCaja, cantidad: Decimal, sumar: boolean, presentacion: Presentacion | null = null) => {
      const ls = lineasRef.current;
      const clave = claveLinea({ producto, presentacion });
      const i = ls.findIndex((l) => claveLinea(l) === clave);
      const total = sumar && i >= 0 ? new Decimal(ls[i].cantidad).plus(cantidad) : cantidad;
      // El stock alcanza para todo lo del producto: los metros sueltos más los tubos completos.
      const otras = ls.reduce(
        (a, l, j) => (j !== i && l.producto.id === producto.id ? a.plus(unidadesDe(l.cantidad, l.presentacion)) : a),
        new Decimal(0),
      );
      const propio = pedidoRef.current?.reservado[producto.id] ?? 0;
      const error = enLineaRef.current ? faltaStock(producto, otras.plus(unidadesDe(total, presentacion)), propio) : null;
      setAviso(error);
      if (error) return error;
      const nuevas =
        i >= 0
          ? ls.map((l, j) => (j === i ? { ...l, producto, presentacion, cantidad: total.toString() } : l))
          : [...ls, { producto, presentacion, cantidad: total.toString(), descuento: null }];
      lineasRef.current = nuevas;
      setLineas(nuevas);
      setResaltado(clave);
      return null;
    },
    [],
  );

  /** Por la unidad del producto: los fraccionados piden la cantidad (2,5 m), los demás suman uno. */
  const agregarSuelto = useCallback(
    (producto: ProductoCaja) => {
      if (producto.fraccionado) {
        setDialogo({ tipo: "cantidad", producto, presentacion: null, nueva: true });
        return;
      }
      fijarCantidad(producto, new Decimal(1), true);
    },
    [fijarCantidad],
  );

  const agregar = useCallback(
    (producto: ProductoCaja) => {
      // Si también se vende por paquete (tubo completo), primero se pregunta cómo lo lleva.
      if (producto.presentaciones?.length) {
        setDialogo({ tipo: "presentacion", producto });
        return;
      }
      agregarSuelto(producto);
    },
    [agregarSuelto],
  );

  const quitar = (clave: string) => setLineas((ls) => ls.filter((l) => claveLinea(l) !== clave));

  const cambiarEnUno = (l: Linea, paso: 1 | -1) => {
    const nueva = new Decimal(l.cantidad).plus(paso);
    if (nueva.lte(0)) return;
    fijarCantidad(l.producto, nueva, false, l.presentacion ?? null);
  };

  // ─── Totales ────────────────────────────────────────────────────────────
  // Las promociones con fecha vigentes se ponen solas como descuento de la línea.
  const hoy = diaEnBogota();
  const lineasVenta = useMemo(() => aplicarPromociones(lineas, hoy), [lineas, hoy]);
  const totales = useMemo(() => totalesDe(lineasVenta, descuentoGeneral), [lineasVenta, descuentoGeneral]);
  const errorTotales = typeof totales === "string" ? totales : null;
  const t = typeof totales === "object" ? totales : null;
  const unidades = lineas.reduce((a, l) => a.plus(l.cantidad), new Decimal(0));
  const puedeCobrar = !!t && t.total >= 0 && !errorTotales;

  const hayEnEspera = enEspera.length > 0;

  // ─── Atajos de teclado ──────────────────────────────────────────────────
  useEffect(() => {
    function alPresionar(e: KeyboardEvent) {
      if (document.querySelector("dialog[open]")) return; // cada ventana maneja sus teclas
      if (e.key === "F2") {
        e.preventDefault();
        buscador.current?.focus();
        buscador.current?.select();
      } else if (e.key === "F4") {
        e.preventDefault();
        if (puedeCobrar) setDialogo({ tipo: "cobrar" });
      } else if (e.key === "F6") {
        e.preventDefault();
        if (lineas.length) setDialogo({ tipo: "dejarEnEspera" });
        else if (hayEnEspera) setDialogo({ tipo: "enEspera" });
      } else if (e.key === "F8") {
        e.preventDefault();
        if (lineas.length) setDialogo({ tipo: "descuento", clave: null });
      } else if (e.key === "Escape" && document.activeElement !== buscador.current && lineas.length) {
        setDialogo({ tipo: "cancelar" });
      }
    }
    window.addEventListener("keydown", alPresionar);
    return () => window.removeEventListener("keydown", alPresionar);
  }, [puedeCobrar, lineas.length, hayEnEspera]);

  const cerrarDialogo = () => setDialogo(null);

  // Cuando se cierra cualquier ventana, el buscador vuelve a quedar listo
  // (por ejemplo, si la ventana se abrió tocando un botón).
  useEffect(() => {
    const alCerrar = () => {
      if (document.activeElement !== buscador.current) enfocar();
    };
    document.addEventListener("close", alCerrar, true);
    return () => document.removeEventListener("close", alCerrar, true);
  }, [enfocar]);

  const lineaDescuento =
    dialogo?.tipo === "descuento" && dialogo.clave ? lineas.find((l) => claveLinea(l) === dialogo.clave) : null;

  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)] gap-4 lg:gap-6",
        // Con botones, en pantalla ancha la caja ocupa justo la pantalla: los cuadros se desplazan
        // por dentro y el pedido con el botón Cobrar siempre se ven.
        modoBotones
          ? "lg:h-[calc(100dvh-13rem)] lg:min-h-[28rem] lg:grid-cols-[minmax(0,1fr)_380px]"
          : "lg:grid-cols-[minmax(0,1fr)_340px]",
      )}
    >
      <section className={cn("min-w-0 space-y-3", modoBotones && "lg:-m-1 lg:overflow-y-auto lg:p-1")}>
        <Buscador
          enfocarAlAbrir={!modoBotones}
          placeholder={modoBotones ? "Busca un producto que no esté en los botones…" : undefined}
          refInput={buscador}
          buscarProductos={buscarProductos}
          alElegir={(p) => {
            agregar(p);
          }}
          alElegirPrenda={(variantes) => setDialogo({ tipo: "talla", variantes })}
          alAvisar={setAviso}
          onEscapeVacio={() => lineas.length && setDialogo({ tipo: "cancelar" })}
        />

        {aviso && (
          <p
            role="alert"
            className="flex items-start justify-between gap-3 rounded-lg bg-destructive/10 px-4 py-3 text-destructive"
          >
            <span>{aviso}</span>
            <button type="button" onClick={() => setAviso(null)} aria-label="Cerrar aviso" className="shrink-0">
              <X className="size-4" />
            </button>
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Cliente:</span>
          {cliente ? (
            <span className="inline-flex min-w-0 items-center gap-1 rounded-full border bg-muted/50 py-1 pr-1 pl-3">
              <button type="button" className="truncate font-medium" onClick={() => setDialogo({ tipo: "cliente" })}>
                {cliente.nombre}
                {cliente.numeroDocumento && (
                  <span className="font-normal text-muted-foreground"> · {cliente.numeroDocumento}</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setCliente(null)}
                aria-label="Quitar cliente"
                className="rounded-full p-1 hover:bg-muted"
              >
                <X className="size-3.5" />
              </button>
            </span>
          ) : !enLinea ? (
            <span className="text-muted-foreground">sin cliente (sin internet no se pueden buscar clientes)</span>
          ) : (
            <button
              type="button"
              onClick={() => setDialogo({ tipo: "cliente" })}
              className="inline-flex items-center gap-1.5 rounded-md border border-dashed px-3 py-1.5 text-muted-foreground hover:text-foreground"
            >
              <UserRound className="size-4" /> Agregar cliente (opcional)
            </button>
          )}
          {varios && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialogo({ tipo: "varios" })}
              className="ml-auto h-10"
              title="Para lo que no está en inventario: tornillos sueltos, cositas de segunda…"
            >
              <PackagePlus /> Varios
            </Button>
          )}
        </div>

        {modoBotones ? (
          <CuadrosRapidos botones={botones} lineas={lineas} alTocar={agregar} />
        ) : lineas.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-6 py-14 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
              <ScanBarcode className="size-6" />
            </div>
            <p className="font-semibold">Escanea o busca un producto para empezar</p>
            <p className="text-sm text-muted-foreground">Si lo escaneas otra vez, se suma uno más.</p>
          </div>
        ) : (
          <ul className="divide-y rounded-xl border bg-card shadow-suave">
            {lineasVenta.map((l, i) => {
              const calc = t?.lineas[i];
              const clave = claveLinea(l);
              const paquete = textoPresentacion(l);
              return (
                <li
                  key={clave}
                  className={cn(
                    "grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 p-3 transition-colors md:grid-cols-[minmax(0,1fr)_auto_100px_auto] md:px-4 xl:grid-cols-[minmax(0,1fr)_auto_90px_100px_auto]",
                    resaltado === clave && "bg-accent/40",
                  )}
                >
                  <div className="min-w-0">
                    <p className="line-clamp-2 font-semibold leading-snug">{l.producto.nombre}</p>
                    {paquete && <p className="truncate font-medium text-primary">{paquete}</p>}
                    <p className="truncate text-sm text-muted-foreground">
                      {l.producto.codigo} · {formatearPesos(precioLinea(l))}
                      {paquete ? " cada uno" : l.producto.unidad !== "UNIDAD" && ` / ${unidadCorta(l.producto.unidad)}`}
                    </p>
                    <button
                      type="button"
                      onClick={() => setDialogo({ tipo: "descuento", clave })}
                      className={cn(
                        "mt-0.5 inline-flex items-center gap-1 text-sm",
                        l.descuento ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {l.descuento ? (
                        <>
                          {l.promo ? `Promo ${l.promo}` : `Descuento ${textoDescuento(l.descuento)}`}
                          {calc ? ` · − ${formatearPesos(calc.descuentoLinea)}` : ""}
                        </>
                      ) : (
                        <>
                          <Percent className="size-3.5" /> Descuento
                        </>
                      )}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => quitar(clave)}
                    aria-label={`Quitar ${l.producto.nombre}`}
                    className="row-start-1 col-start-2 self-start rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground md:col-start-4 md:self-center xl:col-start-5"
                  >
                    <X className="size-5" />
                  </button>

                  <div className="flex h-12 items-center overflow-hidden rounded-lg border bg-muted/40 md:col-start-2 md:row-start-1">
                    <button
                      type="button"
                      onClick={() => cambiarEnUno(l, -1)}
                      disabled={new Decimal(l.cantidad).lte(1)}
                      aria-label="Uno menos"
                      className="flex h-full w-12 items-center justify-center hover:bg-muted disabled:opacity-40"
                    >
                      <Minus className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDialogo({ tipo: "cantidad", producto: l.producto, presentacion: l.presentacion ?? null, nueva: false })
                      }
                      className="h-full min-w-16 bg-card px-2 font-semibold tabular-nums"
                      aria-label="Cambiar cantidad"
                    >
                      {formatearCantidad(l.cantidad)}
                      {!paquete && l.producto.unidad !== "UNIDAD" && ` ${unidadCorta(l.producto.unidad)}`}
                    </button>
                    <button
                      type="button"
                      onClick={() => cambiarEnUno(l, 1)}
                      aria-label="Uno más"
                      className="flex h-full w-12 items-center justify-center hover:bg-muted"
                    >
                      <Plus className="size-4" />
                    </button>
                  </div>

                  <p className="hidden text-right tabular-nums text-muted-foreground xl:block">{formatearPesos(precioLinea(l))}</p>
                  <p className="text-right text-lg font-semibold whitespace-nowrap tabular-nums md:text-base">
                    {calc ? formatearPesos(calc.subtotal - calc.descuentoLinea) : "—"}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <aside className={cn("min-w-0", modoBotones ? "lg:flex lg:min-h-0 lg:flex-col" : "lg:sticky lg:top-20 lg:self-start")}>
        <div
          className={cn(
            "space-y-4 rounded-2xl border bg-card p-4 shadow-suave md:p-5",
            modoBotones && "lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:space-y-0 lg:gap-4",
          )}
        >
          {mesa && (
            <div className="flex items-start justify-between gap-2 rounded-xl bg-menu px-4 py-3 text-white">
              <div className="min-w-0">
                <p className="text-xs font-bold tracking-wider text-menu-resalte uppercase">Cobrando la mesa {mesa.mesa}</p>
                <p className="truncate font-semibold">{[mesa.zona, mesa.mesero && `Atendió ${mesa.mesero}`].filter(Boolean).join(" · ")}</p>
                {mesa.anticipo && (
                  <p className="mt-1 text-sm font-semibold text-menu-resalte">
                    Reserva de {mesa.anticipo.nombre}: ya pagó {formatearPesos(mesa.anticipo.valor)} de anticipo
                  </p>
                )}
                <p className="text-xs text-white/70">Si pagan por separado, quita lo que no se cobra ahora: queda en la mesa.</p>
              </div>
              <button
                type="button"
                onClick={() => setMesa(null)}
                aria-label="Ya no es la cuenta de una mesa"
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
              >
                <X className="size-4" />
              </button>
            </div>
          )}
          {pedido && (
            <div className="flex items-start justify-between gap-2 rounded-xl bg-menu px-4 py-3 text-white">
              <div className="min-w-0">
                <p className="text-xs font-bold tracking-wider text-menu-resalte uppercase">Cobrando pedido #{pedido.numero}</p>
                <p className="truncate font-semibold">{pedido.cliente ?? "Pedido del catálogo"}</p>
              </div>
              <button
                type="button"
                onClick={() => setPedido(null)}
                aria-label="Ya no es un pedido del catálogo"
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
              >
                <X className="size-4" />
              </button>
            </div>
          )}
          {modoBotones && (
            <PedidoCompacto
              nombre={nombreEspera}
              lineas={lineasVenta}
              totales={t}
              resaltado={resaltado}
              alCambiar={cambiarEnUno}
              alQuitar={quitar}
              alCantidad={(l) =>
                setDialogo({ tipo: "cantidad", producto: l.producto, presentacion: l.presentacion ?? null, nueva: false })
              }
              alDescuento={(l) => setDialogo({ tipo: "descuento", clave: claveLinea(l) })}
            />
          )}
          {/* Con botones, el pedido ya muestra cada producto: el resumen solo sale si hay descuentos. */}
          {(!modoBotones || !!t?.descuento) && (
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Productos</dt>
                <dd className="tabular-nums">
                  {lineas.length}
                  {lineas.length > 0 && ` (${formatearCantidad(unidades)} ${unidades.eq(1) ? "unidad" : "unidades"})`}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular-nums">{formatearPesos(t?.subtotal ?? 0)}</dd>
              </div>
              {!!t?.descuento && (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <dt>
                    Descuentos
                    {descuentoGeneral && (
                      <span className="text-muted-foreground"> (general {textoDescuento(descuentoGeneral)})</span>
                    )}
                  </dt>
                  <dd className="tabular-nums">− {formatearPesos(t.descuento)}</dd>
                </div>
              )}
            </dl>
          )}
          <div className="rounded-xl bg-franja px-4 py-4 text-white">
            <p className="text-sm text-white/75">Total a pagar</p>
            <p className="text-4xl font-bold tracking-tight tabular-nums md:text-5xl" data-testid="total">
              {formatearPesos(t?.total ?? 0)}
            </p>
            {!!t?.iva && <p className="mt-1 text-xs text-white/75">Incluye IVA de {formatearPesos(t.iva)}</p>}
            {errorTotales && (
              <p role="alert" className="mt-2 rounded-md bg-white/90 px-2 py-1 text-sm text-destructive">
                {errorTotales}
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              size="lg"
              disabled={!lineas.length}
              onClick={() => setDialogo({ tipo: "descuento", clave: null })}
            >
              Descuento <Tecla>F8</Tecla>
            </Button>
            <Button
              variant="outline"
              size="lg"
              disabled={!lineas.length && !cliente}
              onClick={() => setDialogo({ tipo: "cancelar" })}
            >
              Cancelar <Tecla>Esc</Tecla>
            </Button>
            <Button variant="outline" size="lg" disabled={!lineas.length} onClick={() => setDialogo({ tipo: "dejarEnEspera" })}>
              <Pause /> En espera <Tecla>F6</Tecla>
            </Button>
            <Button
              variant={hayEnEspera ? "secondary" : "outline"}
              size="lg"
              disabled={!hayEnEspera}
              onClick={() => setDialogo({ tipo: "enEspera" })}
            >
              <Clock /> Retomar{hayEnEspera && ` (${enEspera.length})`}
            </Button>
          </div>
        </div>

        <div className="sticky bottom-[5.25rem] z-20 mt-3 md:bottom-4 lg:static">
          <Button
            size="lg"
            className="h-16 w-full rounded-xl bg-gradient-to-r from-destacado-desde to-destacado-hasta text-xl font-semibold text-white shadow-[var(--sombra-destacado)] hover:opacity-95"
            disabled={!puedeCobrar}
            onClick={() => setDialogo({ tipo: "cobrar" })}
          >
            <ShoppingCart className="size-5" />
            Cobrar {t ? formatearPesos(t.total) : ""} <Tecla>F4</Tecla>
          </Button>
        </div>
      </aside>

      <DialogoTalla
        abierto={dialogo?.tipo === "talla"}
        variantes={dialogo?.tipo === "talla" ? dialogo.variantes : []}
        onElegir={(p) => {
          cerrarDialogo();
          agregar(p);
        }}
        onCerrar={cerrarDialogo}
        palabras={palabrasDe(palabraTalla)}
      />

      <DialogoPresentacion
        abierto={dialogo?.tipo === "presentacion"}
        producto={dialogo?.tipo === "presentacion" ? dialogo.producto : null}
        onElegir={(presentacion) => {
          if (dialogo?.tipo !== "presentacion") return;
          cerrarDialogo();
          if (presentacion) fijarCantidad(dialogo.producto, new Decimal(1), true, presentacion);
          else agregarSuelto(dialogo.producto);
        }}
        onCerrar={cerrarDialogo}
      />

      <DialogoCantidad
        abierto={dialogo?.tipo === "cantidad"}
        producto={dialogo?.tipo === "cantidad" ? dialogo.producto : null}
        presentacion={dialogo?.tipo === "cantidad" ? dialogo.presentacion : null}
        actual={
          dialogo?.tipo === "cantidad" && !dialogo.nueva
            ? (lineas.find((l) => claveLinea(l) === claveLinea(dialogo))?.cantidad ?? null)
            : null
        }
        onConfirmar={(cantidad) => {
          if (dialogo?.tipo !== "cantidad") return null;
          const error = fijarCantidad(dialogo.producto, cantidad, dialogo.nueva, dialogo.presentacion);
          if (!error) cerrarDialogo();
          return error;
        }}
        onCerrar={cerrarDialogo}
      />

      <DialogoVarios
        abierto={dialogo?.tipo === "varios"}
        onConfirmar={(descripcion, precio) => {
          if (!varios) return;
          const clave = Math.random().toString(36).slice(2, 10);
          const producto: ProductoCaja = {
            ...varios,
            nombre: nombreVarios(descripcion),
            precioVenta: precio,
            controlaStock: false,
            varios: { clave, descripcion },
          };
          const nuevas = [...lineasRef.current, { producto, presentacion: null, cantidad: "1", descuento: null }];
          lineasRef.current = nuevas;
          setLineas(nuevas);
          setResaltado(`varios:${clave}`);
          cerrarDialogo();
        }}
        onCerrar={cerrarDialogo}
      />

      <DialogoDescuento
        abierto={dialogo?.tipo === "descuento"}
        titulo={lineaDescuento ? `Descuento en ${lineaDescuento.producto.nombre}` : "Descuento a toda la venta"}
        actual={lineaDescuento ? lineaDescuento.descuento : descuentoGeneral}
        probar={(d) => {
          const nuevas = lineaDescuento
            ? lineas.map((l) => (claveLinea(l) === claveLinea(lineaDescuento) ? { ...l, descuento: d } : l))
            : lineas;
          const r = totalesDe(nuevas, lineaDescuento ? descuentoGeneral : d);
          return typeof r === "string" ? r : null;
        }}
        onConfirmar={(d) => {
          if (lineaDescuento) {
            setLineas((ls) => ls.map((l) => (claveLinea(l) === claveLinea(lineaDescuento) ? { ...l, descuento: d } : l)));
          } else {
            setDescuentoGeneral(d);
          }
          cerrarDialogo();
        }}
        onCerrar={cerrarDialogo}
      />

      <DialogoCliente
        abierto={dialogo?.tipo === "cliente"}
        onElegir={(c) => {
          setCliente(c);
          // Si lo estaba eligiendo para fiar, vuelve a cobrar con "Fiado" marcado.
          if (dialogo?.tipo === "cliente" && dialogo.paraFiar) setDialogo({ tipo: "cobrar", fiado: true });
          else cerrarDialogo();
        }}
        onCerrar={cerrarDialogo}
      />

      <DialogoCancelar
        abierto={dialogo?.tipo === "cancelar"}
        onConfirmar={() => {
          limpiar();
          cerrarDialogo();
        }}
        onCerrar={cerrarDialogo}
      />

      <DialogoDejarEnEspera
        abierto={dialogo?.tipo === "dejarEnEspera"}
        sugerido={nombreSugerido(enEspera)}
        onConfirmar={(nombre) => {
          setEnEspera((lista) => [...lista, carritoComoEspera(nombre)]);
          limpiar();
          cerrarDialogo();
        }}
        onCerrar={cerrarDialogo}
      />

      <DialogoEnEspera
        abierto={dialogo?.tipo === "enEspera"}
        ventas={enEspera}
        hayCarrito={lineas.length > 0}
        onRetomar={(v) => {
          const resto = enEspera.filter((x) => x.id !== v.id);
          // La venta que estaba en la caja no se pierde: pasa a espera.
          setEnEspera(lineas.length ? [...resto, carritoComoEspera(nombreSugerido(resto))] : resto);
          setLineas(v.lineas);
          setDescuentoGeneral(v.descuentoGeneral);
          setCliente(v.cliente);
          setNombreEspera(v.nombre);
          setPedido(v.pedido ?? null);
          setMesa(v.mesa ?? null);
          setAviso(null);
          // Los precios y el stock pudieron cambiar mientras esperaba.
          if (enLinea) actualizarPrecios(v.lineas);
          cerrarDialogo();
        }}
        onDescartar={(v) => setEnEspera((lista) => lista.filter((x) => x.id !== v.id))}
        onCerrar={cerrarDialogo}
      />

      <DialogoCobrar
        abierto={dialogo?.tipo === "cobrar"}
        negocioId={negocioId}
        lineas={lineasVenta}
        descuentoGeneral={descuentoGeneral}
        cliente={cliente}
        total={t?.total ?? 0}
        permiteCredito={permiteCredito}
        mediosExtra={mediosExtra}
        pedidoId={pedido?.id ?? null}
        cuentaMesaId={mesa?.cuentaId ?? null}
        propinaPorcentaje={mesa?.propinaPorcentaje ?? 0}
        anticipo={mesa?.anticipo?.valor ?? 0}
        formaInicial={dialogo?.tipo === "cobrar" && dialogo.fiado ? "credito" : undefined}
        onElegirCliente={() => setDialogo({ tipo: "cliente", paraFiar: true })}
        textoNueva={volverAMesa !== null ? "Volver a las mesas" : undefined}
        onVendida={() => {
          mesaCobrada.current = true;
          limpiar();
        }}
        onPreciosCambiaron={() => actualizarPrecios(lineas)}
        onCerrar={() => {
          const volver = volverAMesa;
          setVolverAMesa(null);
          cerrarDialogo();
          if (volver !== null && mesaCobrada.current) router.push(`/mesas?cobrada=${volver}`);
        }}
      />
    </div>
  );
}

// ─── Botones rápidos (cafeterías) ─────────────────────────────────────────

/** Un color por categoría para ubicar rápido los cuadros. Se repiten si hay más categorías. */
// Un color por categoría. Cambian con la paleta de la empresa (--categoria-N en tema.css).
const COLORES_CATEGORIA = Array.from({ length: 8 }, (_, i) => `var(--categoria-${i + 1})`);

function CuadrosRapidos({
  botones,
  lineas,
  alTocar,
}: {
  botones: BotonRapido[];
  lineas: Linea[];
  alTocar: (p: ProductoCaja) => void;
}) {
  const [filtro, setFiltro] = useState<string | null>(null);
  const categorias = useMemo(() => {
    const vistas = new Map<string, string>();
    for (const b of botones) {
      const clave = b.categoriaId ?? "";
      if (!vistas.has(clave)) vistas.set(clave, b.categoria ?? "Otros");
    }
    return [...vistas].map(([id, nombre], i) => ({ id, nombre, color: COLORES_CATEGORIA[i % COLORES_CATEGORIA.length] }));
  }, [botones]);
  const colorDe = new Map(categorias.map((c) => [c.id, c.color]));
  const cantidad = new Map(lineas.filter((l) => !l.presentacion).map((l) => [l.producto.id, l.cantidad]));
  const visibles = filtro === null ? botones : botones.filter((b) => (b.categoriaId ?? "") === filtro);
  // Si algún producto tiene foto, los que no tienen llevan un cuadro de color del mismo tamaño
  // para que la cuadrícula quede pareja.
  const conFotos = botones.some((b) => b.fotoUrl);

  return (
    <div className="space-y-3">
      {categorias.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por categoría">
          {[{ id: null, nombre: "Todos" }, ...categorias].map((c) => (
            <button
              key={c.id ?? "todos"}
              type="button"
              aria-pressed={filtro === c.id}
              onClick={() => setFiltro(c.id)}
              className={cn(
                "h-12 rounded-full border px-5 text-base font-semibold transition-colors",
                filtro === c.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card text-foreground hover:bg-muted",
              )}
            >
              {c.nombre}
            </button>
          ))}
        </div>
      )}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
        {visibles.map((b) => {
          const n = cantidad.get(b.id);
          return (
            <li key={b.id}>
              <button
                type="button"
                onClick={() => alTocar(b)}
                style={{ borderTopColor: colorDe.get(b.categoriaId ?? "") }}
                className="relative flex h-full min-h-28 w-full flex-col overflow-hidden rounded-2xl border border-t-[6px] bg-card text-left shadow-suave transition active:scale-[0.97] active:bg-accent"
              >
                {b.fotoUrl ? (
                  <FotoCuadro src={b.fotoUrl} />
                ) : (
                  conFotos && <SinFoto nombre={b.nombre} color={colorDe.get(b.categoriaId ?? "")} />
                )}
                <span className="flex flex-1 flex-col justify-between gap-2 p-3">
                  <span className={cn("line-clamp-3 text-lg leading-tight font-semibold", !b.fotoUrl && "pr-7")}>{b.nombre}</span>
                  <span className="text-lg font-bold text-primary tabular-nums">{formatearPesos(b.precioVenta)}</span>
                </span>
                {n && (
                  <span
                    className="absolute top-2 right-2 min-w-8 rounded-full bg-primary px-2 py-0.5 text-center text-base font-bold text-primary-foreground tabular-nums shadow-md"
                    aria-label={`${formatearCantidad(n)} en el pedido`}
                  >
                    {formatearCantidad(n)}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Lugar de la foto para un producto que no tiene: su inicial sobre el color de la categoría. */
function SinFoto({ nombre, color }: { nombre: string; color: string | undefined }) {
  return (
    <span
      aria-hidden
      style={{ backgroundColor: color }}
      className="flex aspect-[4/3] w-full items-center justify-center text-5xl font-bold text-white/90"
    >
      {nombre.trim().charAt(0).toUpperCase()}
    </span>
  );
}

/** Foto del cuadro. Sin internet y sin copia en el navegador, el cuadro queda solo con el nombre. */
function FotoCuadro({ src }: { src: string }) {
  const [falla, setFalla] = useState(false);
  if (falla) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" loading="lazy" onError={() => setFalla(true)} className="aspect-[4/3] w-full bg-muted object-cover" />
  );
}

/** El pedido al lado de los cuadros: renglones cortos, botones grandes para el dedo. */
function PedidoCompacto({
  nombre,
  lineas,
  totales,
  resaltado,
  alCambiar,
  alQuitar,
  alCantidad,
  alDescuento,
}: {
  /** Si la venta se retomó de "en espera", su nombre (ej. "Juan mesa 2"). */
  nombre: string | null;
  lineas: Linea[];
  totales: TotalesVenta | null;
  resaltado: string | null;
  alCambiar: (l: Linea, paso: 1 | -1) => void;
  alQuitar: (id: string) => void;
  alCantidad: (l: Linea) => void;
  alDescuento: (l: Linea) => void;
}) {
  if (!lineas.length) {
    return (
      <div className="rounded-xl border border-dashed px-4 py-8 text-center lg:flex lg:flex-1 lg:flex-col lg:justify-center">
        <p className="font-semibold">Pedido vacío</p>
        <p className="text-sm text-muted-foreground">Toca un producto para empezar.</p>
      </div>
    );
  }
  return (
    <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
      <h2 className="mb-1 truncate font-semibold">
        Pedido{nombre && <span className="text-primary"> · {nombre}</span>}
      </h2>
      <ul className="divide-y">
        {lineas.map((l, i) => {
          const calc = totales?.lineas[i];
          const uno = new Decimal(l.cantidad).lte(1);
          const clave = claveLinea(l);
          const paquete = textoPresentacion(l);
          return (
            <li
              key={clave}
              className={cn("flex items-center gap-2 py-2 transition-colors", resaltado === clave && "bg-accent/40")}
            >
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 leading-snug font-semibold">{l.producto.nombre}</p>
                {paquete && <p className="truncate text-sm font-medium text-primary">{paquete}</p>}
                <button
                  type="button"
                  onClick={() => alDescuento(l)}
                  className={cn(
                    "text-sm",
                    l.descuento ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {l.descuento ? (l.promo ? `Promo ${l.promo}` : `Descuento ${textoDescuento(l.descuento)}`) : "Descuento"}
                </button>
              </div>
              <div className="flex h-11 shrink-0 items-center overflow-hidden rounded-lg border bg-muted/40">
                <button
                  type="button"
                  onClick={() => (uno ? alQuitar(clave) : alCambiar(l, -1))}
                  aria-label={uno ? `Quitar ${l.producto.nombre}` : "Uno menos"}
                  className={cn("flex h-full w-11 items-center justify-center hover:bg-muted", uno && "text-destructive")}
                >
                  {uno ? <Trash2 className="size-4" /> : <Minus className="size-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => alCantidad(l)}
                  className="h-full min-w-10 bg-card px-1 text-lg font-semibold tabular-nums"
                  aria-label="Cambiar cantidad"
                >
                  {formatearCantidad(l.cantidad)}
                </button>
                <button
                  type="button"
                  onClick={() => alCambiar(l, 1)}
                  aria-label="Uno más"
                  className="flex h-full w-11 items-center justify-center hover:bg-muted"
                >
                  <Plus className="size-4" />
                </button>
              </div>
              <p className="w-20 shrink-0 text-right font-semibold whitespace-nowrap tabular-nums">
                {calc ? formatearPesos(calc.subtotal - calc.descuentoLinea) : "—"}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ─── Buscador ─────────────────────────────────────────────────────────────

function Buscador({
  enfocarAlAbrir = true,
  placeholder = "Escanea o escribe código o nombre…",
  refInput,
  buscarProductos,
  alElegir,
  alElegirPrenda,
  alAvisar,
  onEscapeVacio,
}: {
  enfocarAlAbrir?: boolean;
  placeholder?: string;
  refInput: React.RefObject<HTMLInputElement | null>;
  buscarProductos: (q: string) => Promise<{ exacto: ProductoCaja | null; resultados: ProductoCaja[] }>;
  alElegir: (p: ProductoCaja) => void;
  /** Una prenda con varias tallas o colores: la caja pregunta cuál. */
  alElegirPrenda: (variantes: ProductoCaja[]) => void;
  alAvisar: (mensaje: string | null) => void;
  onEscapeVacio: () => void;
}) {
  useLectorGlobal(refInput);
  const tactil = useTactil();
  const [texto, setTexto] = useState("");
  const [resultados, setResultados] = useState<ProductoCaja[]>([]);
  const [buscado, setBuscado] = useState("");
  const [indice, setIndice] = useState(0);
  const [abierto, setAbierto] = useState(false);
  const pedido = useRef(0);
  // Mientras se resuelve un Enter (lector de códigos), la búsqueda de la pausa no lo pisa.
  const conEnter = useRef(false);

  const buscar = useCallback(
    async (q: string) => {
      const n = ++pedido.current;
      let r = await buscarProductos(q);
      // Lector con teclado en inglés y computador en español: EJ'ACC01 en vez de EJ-ACC01.
      const corregido = corregirLector(q);
      if (corregido && !r.exacto && !r.resultados.length) r = await buscarProductos(corregido);
      return n === pedido.current ? r : null; // una respuesta vieja no pisa a la nueva
    },
    [buscarProductos],
  );

  // Mientras escribe a mano: busca después de una pausa corta.
  useEffect(() => {
    const q = texto.trim();
    if (!q) {
      pedido.current++;
      return;
    }
    const espera = setTimeout(async () => {
      if (conEnter.current) return;
      const r = await buscar(q);
      if (!r) return;
      setResultados(r.resultados);
      setBuscado(q);
      setIndice(0);
      setAbierto(true);
    }, 200);
    return () => clearTimeout(espera);
  }, [texto, buscar]);

  const opciones = useMemo(() => agruparPrendas(resultados), [resultados]);

  const elegir = (o: OpcionBusqueda) => {
    if (o.tipo === "producto") alElegir(o.producto);
    else if (o.variantes.length === 1) alElegir(o.variantes[0]);
    else alElegirPrenda(o.variantes);
    pedido.current++;
    setTexto("");
    setResultados([]);
    setBuscado("");
    setAbierto(false);
  };

  async function alPresionar(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!opciones.length) return;
      setAbierto(true);
      setIndice((i) => (i + (e.key === "ArrowDown" ? 1 : opciones.length - 1)) % opciones.length);
    } else if (e.key === "Escape") {
      if (texto) {
        e.preventDefault();
        setTexto("");
        setAbierto(false);
      } else {
        onEscapeVacio();
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      const q = texto.trim();
      if (!q) return;
      // El lector de código de barras escribe el código y manda Enter enseguida:
      // se busca ya, sin esperar la pausa, y si el código existe entra directo.
      if (q === buscado && opciones.length) {
        elegir(opciones[Math.min(indice, opciones.length - 1)]);
        return;
      }
      await resolver(q);
    }
  }

  /** Busca un código completo (lector USB con Enter o la cámara) y, si existe, lo agrega directo. */
  async function resolver(q: string) {
    conEnter.current = true;
    let r = await buscar(q).finally(() => (conEnter.current = false));
    if (!r) return;
    // Si con la comilla hubo resultados pero ninguno exacto, se prueba el código con guion.
    const corregido = corregirLector(q);
    if (!r.exacto && corregido) {
      conEnter.current = true;
      const otro = await buscar(corregido).finally(() => (conEnter.current = false));
      if (otro?.exacto) r = otro;
    }
    const grupos = agruparPrendas(r.resultados);
    if (r.exacto) elegir({ tipo: "producto", clave: r.exacto.id, producto: r.exacto });
    else if (grupos.length === 1) elegir(grupos[0]);
    else if (r.resultados.length) {
      setResultados(r.resultados);
      setBuscado(q);
      setIndice(0);
      setAbierto(true);
    } else {
      alAvisar(`No encontramos "${q}". Revisa el código o busca por nombre.`);
      setTexto("");
    }
  }

  const mostrar = abierto && texto.trim() && buscado === texto.trim();

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" />
      <input
        ref={refInput}
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value);
          alAvisar(null);
        }}
        onKeyDown={alPresionar}
        onFocus={() => setAbierto(true)}
        onBlur={() => setTimeout(() => setAbierto(false), 150)}
        placeholder={placeholder}
        autoComplete="off"
        autoFocus={enfocarAlAbrir}
        enterKeyHint="search"
        role="combobox"
        aria-expanded={!!mostrar}
        aria-controls="resultados-caja"
        aria-label="Buscar producto"
        className={cn(
          "h-14 w-full rounded-xl border-2 border-primary/70 bg-card shadow-suave pl-12 text-lg outline-none focus:border-primary focus:ring-4 focus:ring-ring/20",
          tactil ? "pr-36" : "pr-14",
        )}
      />
      {tactil ? (
        // Celular y tablet: la cámara lee el código de barras y lo agrega como el lector USB.
        <BotonEscanear
          className="absolute top-1/2 right-2 h-10 -translate-y-1/2"
          alLeer={(codigo) => {
            setTexto(codigo);
            alAvisar(null);
            void resolver(codigo);
          }}
        />
      ) : (
        <span className="absolute top-1/2 right-4 -translate-y-1/2">
          <Tecla>F2</Tecla>
        </span>
      )}
      {mostrar && (
        <ul
          id="resultados-caja"
          role="listbox"
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-[60vh] overflow-y-auto rounded-xl border bg-popover p-1 shadow-lg"
        >
          {opciones.length === 0 ? (
            <li className="px-4 py-3 text-muted-foreground">No encontramos productos con &quot;{buscado}&quot;.</li>
          ) : (
            opciones.map((o, i) => {
              if (o.tipo === "prenda") {
                const hay = o.variantes.filter((v) => v.controlaStock === false || new Decimal(v.stock).gt(0));
                const tallas = [...new Set(o.variantes.map((v) => v.talla).filter(Boolean))];
                const colores = [...new Set(o.variantes.map((v) => v.color).filter(Boolean))];
                const precios = [...new Set(o.variantes.map((v) => v.precioVenta))].sort((a, b) => a - b);
                return (
                  <li key={o.clave} role="option" aria-selected={i === indice}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => elegir(o)}
                      onMouseEnter={() => setIndice(i)}
                      className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left", i === indice && "bg-accent")}
                    >
                      <Miniatura src={o.variantes.find((v) => v.fotoUrl)?.fotoUrl} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{o.nombre}</p>
                        <p className={cn("truncate text-sm", hay.length ? "text-muted-foreground" : "text-destructive")}>
                          Tallas {tallas.join(", ")}
                          {colores.length > 0 && ` · ${colores.length} ${colores.length === 1 ? "color" : "colores"}`}
                          {!hay.length && " · Sin stock"}
                        </p>
                      </div>
                      <p className="font-semibold tabular-nums">
                        {precios.length > 1 ? `Desde ${formatearPesos(precios[0])}` : formatearPesos(precios[0])}
                      </p>
                    </button>
                  </li>
                );
              }
              const p = o.producto;
              const seCuenta = p.controlaStock !== false;
              const sinStock = seCuenta && new Decimal(p.stock).lte(0);
              return (
                <li key={o.clave} role="option" aria-selected={i === indice}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => elegir(o)}
                    onMouseEnter={() => setIndice(i)}
                    className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left", i === indice && "bg-accent")}
                  >
                    <Miniatura src={p.fotoUrl} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{p.nombre}</p>
                      <p className={cn("truncate text-sm", sinStock ? "text-destructive" : "text-muted-foreground")}>
                        {p.codigo}
                        {seCuenta && ` · ${sinStock ? "Sin stock" : `Quedan ${formatearCantidad(p.stock)} ${unidadCorta(p.unidad)}`}`}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold tabular-nums">{formatearPesos(p.precioVenta)}</p>
                      {p.presentaciones?.map((x) => (
                        <p key={x.id} className="text-xs text-muted-foreground tabular-nums">
                          {x.nombre}: {formatearPesos(x.precio)}
                        </p>
                      ))}
                    </div>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}

type OpcionBusqueda =
  | { tipo: "producto"; clave: string; producto: ProductoCaja }
  | { tipo: "prenda"; clave: string; nombre: string; variantes: ProductoCaja[] };

/** Junta en una sola opción las tallas y colores de cada prenda; los demás productos quedan igual. */
export function agruparPrendas(lista: ProductoCaja[]): OpcionBusqueda[] {
  const salida: OpcionBusqueda[] = [];
  const prendas = new Map<string, Extract<OpcionBusqueda, { tipo: "prenda" }>>();
  for (const p of lista) {
    if (!p.prendaId) {
      salida.push({ tipo: "producto", clave: p.id, producto: p });
      continue;
    }
    let grupo = prendas.get(p.prendaId);
    if (!grupo) {
      grupo = { tipo: "prenda", clave: `prenda-${p.prendaId}`, nombre: p.prenda ?? p.nombre, variantes: [] };
      prendas.set(p.prendaId, grupo);
      salida.push(grupo);
    }
    grupo.variantes.push(p);
  }
  return salida;
}
