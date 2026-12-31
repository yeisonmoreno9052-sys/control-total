"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Ban, Banknote, CalendarCheck, Check, Expand, Timer, UtensilsCrossed } from "lucide-react";
import type { EventoVivo, PanelVivo } from "@/lib/datos/en-vivo";
import { formatearHora, formatearPesos } from "@/lib/formato";
import { verPanelEnVivo } from "./acciones";

/** Cada cuánto se piden los números nuevos. */
const CADA = 8_000;

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** Día de la jornada en Bogotá ("martes 30 de diciembre"). */
function diaJornada(iso: string) {
  const d = new Date(new Date(iso).getTime() - 5 * 3_600_000);
  return { semana: DIAS[d.getUTCDay()], texto: `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}` };
}

/** Número que sube (o baja) suave hasta el valor nuevo. */
function Contador({ valor, pesos = true }: { valor: number; pesos?: boolean }) {
  const [mostrado, setMostrado] = useState(valor);
  const desde = useRef(valor);
  useEffect(() => {
    const inicio = desde.current;
    if (inicio === valor) return;
    const t0 = performance.now();
    let cuadro = 0;
    const paso = (t: number) => {
      const k = Math.min(1, (t - t0) / 900);
      const suave = 1 - Math.pow(1 - k, 3);
      const v = Math.round(inicio + (valor - inicio) * suave);
      desde.current = v;
      setMostrado(v);
      if (k < 1) cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(cuadro);
  }, [valor]);
  return <>{pesos ? formatearPesos(mostrado) : new Intl.NumberFormat("es-CO").format(mostrado)}</>;
}

function Reloj() {
  const [ahora, setAhora] = useState<Date | null>(null);
  useEffect(() => {
    const poner = () => setAhora(new Date());
    const primera = setTimeout(poner, 0);
    const t = setInterval(poner, 15_000);
    return () => {
      clearTimeout(primera);
      clearInterval(t);
    };
  }, []);
  if (!ahora) return null;
  const [h, ampm] = formatearHora(ahora).split(/\s(?=[ap])/);
  return (
    <div className="ev-hora" aria-label="Hora">
      {h} <small>{ampm}</small>
    </div>
  );
}

export function Panel({ inicial }: { inicial: PanelVivo }) {
  const [datos, setDatos] = useState(inicial);
  const [enLinea, setEnLinea] = useState(true);
  // Lo que ya estaba en "Lo último que pasó": lo que llegue después se resalta.
  const vistos = useRef(new Set(inicial.eventos.map((e) => e.id)));
  const [nuevos, setNuevos] = useState<Set<string>>(new Set());

  useEffect(() => {
    const t = setInterval(() => {
      if (document.hidden) return;
      verPanelEnVivo().then(
        (d) => {
          setEnLinea(true);
          if (!d) return;
          const llegaron = d.eventos.filter((e) => !vistos.current.has(e.id)).map((e) => e.id);
          for (const id of llegaron) vistos.current.add(id);
          setNuevos(new Set(llegaron));
          setDatos(d);
        },
        () => setEnLinea(false),
      );
    }, CADA);
    return () => clearInterval(t);
  }, []);

  const dia = diaJornada(datos.inicioJornada);
  const cambio = datos.pasadaAEstaHora > 0 ? Math.round(((datos.vendido - datos.pasadaAEstaHora) / datos.pasadaAEstaHora) * 100) : null;
  const avance = datos.diaNormal > 0 ? Math.round((datos.vendido / datos.diaNormal) * 100) : null;
  const conMesas = !!datos.mesas;
  const maxTop = Math.max(1, ...datos.masVendidos.map((p) => p.cantidad));

  return (
    <div className="ev-fondo">
      <div className="ev-top">
        <div className="ev-marca">
          <Link href="/panel" className="ev-boton" aria-label="Volver al inicio">
            <ArrowLeft className="size-4" />
          </Link>
          <div className="ev-logo" aria-hidden>
            {datos.negocio.trim().charAt(0).toUpperCase() || "C"}
          </div>
          <div className="min-w-0">
            <h1 className="ev-titulo truncate">{datos.negocio} · Hoy</h1>
            <p className="ev-sub first-letter:uppercase">{dia.texto}</p>
          </div>
        </div>
        <div className="ev-acciones">
          <span className={`ev-vivo${enLinea ? "" : " sin-red"}`}>
            <span className="ev-punto" />
            {enLinea ? "En vivo" : "Sin conexión"}
          </span>
          <button
            type="button"
            className="ev-boton texto"
            onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())}
          >
            <Expand className="size-4" />
            <span>Pantalla completa</span>
          </button>
          <Reloj />
        </div>
      </div>

      <div className={`ev-grid ev-kpis${conMesas ? "" : " sin-mesas"}`}>
        <div className="ev-c">
          <p className="ev-et">Vendido hoy</p>
          <p className="ev-big" data-testid="vendido-hoy">
            <Contador valor={datos.vendido} />
          </p>
          {cambio !== null && (
            <p className={`ev-sube${cambio < 0 ? " baja" : ""}`}>
              {cambio >= 0 ? "▲" : "▼"} {Math.abs(cambio)} % {cambio >= 0 ? "más" : "menos"} que el {dia.semana} pasado a esta hora
            </p>
          )}
          {avance !== null && (
            <>
              <div className="ev-barra">
                <i style={{ width: `${Math.min(100, avance)}%` }} />
              </div>
              <p className="ev-sub" style={{ fontSize: 12, marginTop: 6 }}>
                {avance} % de un {dia.semana} normal ({formatearPesos(datos.diaNormal)})
              </p>
            </>
          )}
        </div>
        {datos.mesas && (
          <div className="ev-c mesas">
            <p className="ev-et">Mesas ocupadas</p>
            <p className="ev-num">
              <Contador valor={datos.mesas.ocupadas} pesos={false} /> <small>de {datos.mesas.total}</small>
            </p>
            {datos.mesas.pidieronCuenta > 0 && (
              <p className="ev-nota">
                <span style={{ color: "var(--ev-ambar)" }}>●</span> {datos.mesas.pidieronCuenta}{" "}
                {datos.mesas.pidieronCuenta === 1 ? "pidió" : "pidieron"} la cuenta
              </p>
            )}
            <div className="ev-mapa" aria-hidden>
              {datos.mesas.mapa.map((m) => (
                <i key={m.numero} className={m.estado} title={`Mesa ${m.numero}`} />
              ))}
            </div>
          </div>
        )}
        <div className="ev-c">
          <p className="ev-et">Ventas cerradas</p>
          <p className="ev-num">
            <Contador valor={datos.ventas} pesos={false} />
          </p>
          {datos.ventas > 0 && (
            <p className="ev-nota">
              Promedio por {conMesas ? "mesa" : "venta"} <b>{formatearPesos(datos.promedio)}</b>
            </p>
          )}
        </div>
        {conMesas ? (
          <div className="ev-c">
            <p className="ev-et">Propinas hoy</p>
            <p className="ev-num">
              <Contador valor={datos.propinas} />
            </p>
            <p className="ev-nota">Son de los trabajadores</p>
          </div>
        ) : (
          <div className="ev-c">
            <p className="ev-et">El {dia.semana} pasado a esta hora</p>
            <p className="ev-num">{formatearPesos(datos.pasadaAEstaHora)}</p>
          </div>
        )}
      </div>

      <div className="ev-grid ev-fila2">
        <div className="ev-c">
          <div className="ev-tit">
            <b>Cómo van las ventas, hora por hora</b>
            <div className="ev-ley">
              <span style={{ "--c": "#d9b56c" } as React.CSSProperties}>Hoy</span>
              <span style={{ "--c": "#4f6a5a" } as React.CSSProperties}>{`El ${dia.semana} pasado`}</span>
            </div>
          </div>
          <Grafica grafica={datos.grafica} />
        </div>
        <div className="ev-c">
          <div className="ev-tit">
            <b>Lo último que pasó</b>
            <span className="ev-sub" style={{ fontSize: 12 }}>
              se actualiza solo
            </span>
          </div>
          {datos.eventos.length ? (
            <ul className="ev-feed">
              {datos.eventos.slice(0, 6).map((e) => (
                <Evento key={e.id} e={e} nuevo={nuevos.has(e.id)} />
              ))}
            </ul>
          ) : (
            <p className="ev-vacio">Todavía no hay movimiento hoy. Aquí van saliendo las ventas y los pedidos.</p>
          )}
        </div>
      </div>

      <div className={`ev-grid ev-fila3${conMesas ? "" : " dos"}`}>
        {datos.cocina && datos.barra && (
          <div className="ev-c">
            <div className="ev-tit">
              <b>Cocina y barra ahora</b>
            </div>
            <div className="ev-coc">
              {(
                [
                  ["Cocina", datos.cocina, "platos"],
                  ["Barra", datos.barra, "bebidas"],
                ] as const
              ).map(([nombre, e, que]) => (
                <div key={nombre}>
                  <p className="ev-et">{nombre}</p>
                  <p className="n">{e.pendientes}</p>
                  <p className="ev-sub" style={{ fontSize: 12.5 }}>
                    {e.pendientes === 0 ? "Todo despachado" : `${que} por salir · ${e.promedio} min promedio`}
                  </p>
                </div>
              ))}
            </div>
            {[datos.cocina.masDemorado, datos.barra.masDemorado]
              .filter((d) => d !== null)
              .sort((a, b) => b.minutos - a.minutos)
              .slice(0, 1)
              .map((d) => (
                <p key="demora" className="ev-alerta">
                  <Timer className="size-4 shrink-0" />
                  <span>
                    <b>Mesa {d.mesa}</b> lleva {d.minutos} min esperando {d.nombre}
                  </span>
                </p>
              ))}
            {!datos.cocina.masDemorado && !datos.barra.masDemorado && (
              <p className="ev-bien">
                <Check className="size-4 shrink-0" /> Nada lleva más de 20 minutos esperando
              </p>
            )}
          </div>
        )}
        <div className="ev-c">
          <div className="ev-tit">
            <b>Lo más vendido hoy</b>
          </div>
          {datos.masVendidos.length ? (
            <ul className="ev-top5">
              {datos.masVendidos.map((p) => (
                <li key={p.nombre}>
                  <div className="r">
                    <span>{p.nombre}</span>
                    <b>{new Intl.NumberFormat("es-CO").format(p.cantidad)}</b>
                  </div>
                  <div className="ev-barra">
                    <i style={{ width: `${(p.cantidad / maxTop) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ev-vacio">Cuando se venda algo, aquí sale lo que más se mueve.</p>
          )}
        </div>
        <div className="ev-c ev-plata">
          <div className="ev-tit">
            <b>Dónde está la plata</b>
          </div>
          {datos.plata.length === 0 && <p className="ev-vacio">Todavía no han pagado nada hoy.</p>}
          {datos.plata.map((p) => (
            <div key={p.nombre} className="r">
              <span>{p.efectivo ? "Efectivo" : p.nombre}</span>
              <b>
                <Contador valor={p.valor} />
              </b>
            </div>
          ))}
          {datos.personas.length > 0 && (
            <>
              <p className="grupo">{datos.conMeseros ? "Por mesero" : "Por cajero"}</p>
              {datos.personas.map((p) => (
                <div key={p.nombre} className="r">
                  <span>
                    {p.nombre} · {p.ventas} {datos.conMeseros ? (p.ventas === 1 ? "mesa" : "mesas") : p.ventas === 1 ? "venta" : "ventas"}
                  </span>
                  <b>
                    <Contador valor={p.total} />
                  </b>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
      <p className="ev-pie">Control Total · Desarrollado por EMY TELECOM</p>
    </div>
  );
}

const ICONOS: Record<EventoVivo["tipo"], { icono: typeof Banknote; fondo: string; color: string }> = {
  pago: { icono: Banknote, fondo: "rgb(217 181 108 / 0.18)", color: "#e8cd92" },
  pedido: { icono: UtensilsCrossed, fondo: "rgb(143 196 154 / 0.15)", color: "#a9d3b1" },
  despacho: { icono: Check, fondo: "rgb(143 196 154 / 0.15)", color: "#a9d3b1" },
  llegada: { icono: CalendarCheck, fondo: "rgb(143 196 154 / 0.15)", color: "#a9d3b1" },
  anulada: { icono: Ban, fondo: "rgb(232 144 127 / 0.15)", color: "#e8907f" },
};

function Evento({ e, nuevo }: { e: EventoVivo; nuevo: boolean }) {
  const { icono: Icono, fondo, color } = ICONOS[e.tipo];
  return (
    <li className={nuevo ? "nuevo" : undefined}>
      <span className="h">{formatearHora(new Date(e.fecha))}</span>
      <span className="ic" style={{ background: fondo, color }}>
        <Icono />
      </span>
      <span className="tx">
        <b>{e.titulo}</b>
        <span className="d block">{e.detalle}</span>
      </span>
      {e.valor !== null && (
        <span className="v" style={{ color: e.tipo === "pago" ? "var(--ev-oro)" : e.tipo === "anulada" ? "var(--ev-rojo)" : undefined }}>
          {formatearPesos(e.valor)}
        </span>
      )}
    </li>
  );
}

function etiquetaHora(h: number) {
  if (h === 0) return "12a";
  if (h === 12) return "12p";
  return h < 12 ? `${h}a` : `${h - 12}p`;
}

/** En el celular la gráfica se dibuja más angosta para que las letras no queden diminutas. */
function useAngosto() {
  const [angosto, setAngosto] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(max-width: 640px)");
    const poner = () => setAngosto(m.matches);
    poner();
    m.addEventListener("change", poner);
    return () => m.removeEventListener("change", poner);
  }, []);
  return angosto;
}

function Grafica({ grafica }: { grafica: PanelVivo["grafica"] }) {
  const { horas, ahora } = grafica;
  const angosto = useAngosto();
  const W = angosto ? 360 : 640;
  const H = 200;
  const n = Math.max(2, horas.length);
  const tope = Math.max(1, ahora.valor, ...horas.map((h) => Math.max(h.hoy ?? 0, h.pasada)));
  // Líneas guía en valores redondos (100 mil, 500 mil, 1 millón…).
  const paso = [50_000, 100_000, 200_000, 500_000, 1_000_000, 2_000_000, 5_000_000, 10_000_000].find((p) => tope / p <= 4) ?? 20_000_000;
  const max = Math.ceil((tope * 1.08) / paso) * paso;
  const x = (i: number) => 20 + (i * (W - 70)) / (n - 1);
  const y = (v: number) => H - 10 - (v / max) * (H - 30);
  const guias = Array.from({ length: Math.floor(max / paso) }, (_, i) => (i + 1) * paso);
  const pasada = horas.map((h, i) => `${x(i)},${y(h.pasada)}`).join(" ");
  const posAhora = Math.min(n - 1, Math.max(0, ahora.posicion));
  const hoyPts = [...horas.flatMap((h, i) => (h.hoy !== null && i <= posAhora ? [`${x(i)},${y(h.hoy)}`] : [])), `${x(posAhora)},${y(ahora.valor)}`].join(" ");
  const corto = (v: number) =>
    v >= 1_000_000 ? `$ ${new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 }).format(v / 1_000_000)} M` : `$ ${v / 1000} mil`;
  return (
    <svg className="ev-graf" viewBox={`0 0 ${W} ${H + 20}`} role="img" aria-label={`Vendido hasta ahora ${formatearPesos(ahora.valor)}`}>
      <defs>
        <linearGradient id="ev-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d9b56c" stopOpacity=".35" />
          <stop offset="1" stopColor="#d9b56c" stopOpacity="0" />
        </linearGradient>
      </defs>
      {guias.map((v) => (
        <g key={v}>
          <line x1="20" x2={W - 10} y1={y(v)} y2={y(v)} stroke="#223029" />
          <text x={W - 8} y={y(v) - 4} textAnchor="end">
            {corto(v)}
          </text>
        </g>
      ))}
      {horas.map((h, i) =>
        angosto && horas.length > 8 && i % 2 ? null : (
          <text key={i} x={x(i)} y={H + 14} textAnchor="middle">
            {etiquetaHora(h.hora)}
          </text>
        ),
      )}
      <polyline points={pasada} fill="none" stroke="#4f6a5a" strokeWidth="2.5" strokeDasharray="5 5" />
      <polygon points={`${x(0)},${y(0)} ${hoyPts} ${x(posAhora)},${y(0)}`} fill="url(#ev-area)" />
      <polyline points={hoyPts} fill="none" stroke="#d9b56c" strokeWidth="3.5" strokeLinejoin="round" />
      <circle cx={x(posAhora)} cy={y(ahora.valor)} r="11" fill="#d9b56c" opacity=".25" />
      <circle cx={x(posAhora)} cy={y(ahora.valor)} r="5.5" fill="#f3e3b8" />
    </svg>
  );
}
