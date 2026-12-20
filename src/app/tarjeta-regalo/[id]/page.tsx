import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Cormorant_Garamond, Great_Vibes, Montserrat } from "next/font/google";
import { SinPermiso } from "@/components/layout/sin-permiso";
import { obtenerEmpresa } from "@/lib/datos/empresa";
import { tarjetaRegalo } from "@/lib/datos/pedidos";
import { exigirModulo } from "@/lib/modulos";
import { obtenerContexto } from "@/lib/sesion";
import { BarraImpresion } from "../../reporte-impresion/barra";

export const metadata: Metadata = { title: "Tarjeta de regalo · Control Total" };

// Tarjeta de la caja de regalo del catálogo, para imprimir en cartulina (10 × 7 cm).
// Dos diseños: "vino" (fondo vino con letras doradas) y "foto" (foto del producto y dedicatoria).
const firma = Great_Vibes({ variable: "--tr-firma", subsets: ["latin"], weight: "400" });
const serifa = Cormorant_Garamond({ variable: "--tr-serif", subsets: ["latin"], weight: ["500"], style: ["italic"] });
const limpia = Montserrat({ variable: "--tr-sans", subsets: ["latin"], weight: ["500"] });

const DISENOS = [
  { valor: "vino", nombre: "Vino y oro" },
  { valor: "foto", nombre: "Con foto" },
] as const;
type Diseno = (typeof DISENOS)[number]["valor"];

export default function PaginaTarjeta(props: PageProps<"/tarjeta-regalo/[id]">) {
  return (
    <main className={`${firma.variable} ${serifa.variable} ${limpia.variable} min-h-dvh bg-muted/40 px-3 py-6 print:bg-white print:p-0`}>
      <style>{CSS}</style>
      <Suspense fallback={<div className="mx-auto h-72 max-w-md animate-pulse rounded bg-muted" />}>
        <Tarjeta {...props} />
      </Suspense>
    </main>
  );
}

async function Tarjeta({ params, searchParams }: PageProps<"/tarjeta-regalo/[id]">) {
  const ctx = await obtenerContexto();
  exigirModulo(ctx, "VENTAS");
  if (!ctx.negocioActivoId) return <SinPermiso />;
  const { id } = await params;
  const sp = await searchParams;
  const diseno: Diseno = sp.diseno === "foto" ? "foto" : "vino";
  const [t, empresa] = await Promise.all([tarjetaRegalo(ctx, ctx.negocioActivoId, id), obtenerEmpresa(ctx)]);
  if (!t) return <p className="mx-auto max-w-md rounded-xl bg-card p-6 text-center">Este pedido no es una caja de regalo.</p>;
  const { regalo } = t;
  const logo = empresa?.logoUrl ?? null;
  const nombre = regalo.para || "ti";
  const tamNombre = nombre.length > 24 ? "t-nom-s" : nombre.length > 13 ? "t-nom-m" : "";
  const tamMsg = regalo.mensaje.length > 130 ? "t-msg-s" : regalo.mensaje.length > 80 ? "t-msg-m" : "";

  const contenido = (
    <>
      {logo && (
        // eslint-disable-next-line @next/next/no-img-element -- logo de la empresa
        <img src={logo} alt="" className="t-logo" />
      )}
      <div className="t-para">Un regalo para</div>
      <div className={`t-nom ${tamNombre}`}>{nombre}</div>
      {regalo.mensaje && <div className={`t-msg ${tamMsg}`}>{regalo.mensaje}</div>}
      {regalo.de && <div className="t-de">Con amor, {regalo.de}</div>}
    </>
  );

  return (
    <>
      <BarraImpresion imprimir={sp.imprimir === "1"} />
      <div className="mx-auto mb-5 flex max-w-md flex-wrap items-center justify-center gap-2 print:hidden">
        <span className="text-sm text-muted-foreground">Pedido #{t.numero} · Diseño:</span>
        {DISENOS.map((d) => (
          <Link
            key={d.valor}
            href={`/tarjeta-regalo/${id}?diseno=${d.valor}`}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${diseno === d.valor ? "bg-primary text-primary-foreground" : "bg-card ring-1 ring-border"}`}
          >
            {d.nombre}
          </Link>
        ))}
      </div>
      <div className="t-hoja">
        {diseno === "vino" ? (
          <div className="t t-vino">
            <div className="t-marco" />
            {["tl", "tr", "bl", "br"].map((e) => (
              <svg key={e} className={`t-esq t-esq-${e}`} viewBox="0 0 40 40" aria-hidden="true">
                <path d="M2 38 V10 Q2 2 10 2 H38" fill="none" stroke="#d8b26a" strokeWidth="1.2" />
                <path d="M7 38 V14 Q7 7 14 7 H38" fill="none" stroke="#d8b26a" strokeWidth=".6" />
                <circle cx="12" cy="12" r="2" fill="#d8b26a" />
              </svg>
            ))}
            <div className="t-centro">{contenido}</div>
            <div className="t-pie">{t.negocio}</div>
          </div>
        ) : (
          <div className="t t-foto">
            <div className="t-img" style={t.foto ? { backgroundImage: `url(${t.foto})` } : undefined} />
            <div className="t-lado">
              {contenido}
              <div className="t-pie2">{t.negocio}</div>
            </div>
          </div>
        )}
        <p className="mt-3 text-center text-xs text-muted-foreground print:hidden">
          Tamaño real: 10 × 7 cm. Imprime en cartulina y recorta por el borde.
          {regalo.sinPrecio ? " Este regalo va sin precios." : ""}
        </p>
      </div>
    </>
  );
}

const CSS = `
@page { size: letter; margin: 12mm; }
@media print { html, body { background: #fff !important; } }
.t-hoja { display: flex; flex-direction: column; align-items: center; }
.t { width: 10cm; height: 7cm; position: relative; overflow: hidden; box-sizing: border-box; box-shadow: 0 6px 18px rgba(0,0,0,.18);
  -webkit-print-color-adjust: exact; print-color-adjust: exact; font-family: var(--tr-sans), sans-serif; }
@media print { .t { box-shadow: none; outline: .2mm dashed #bbb; outline-offset: 1mm; } }
.t-nom, .t-de { font-family: var(--tr-firma), cursive; line-height: 1; }
.t-msg { font-family: var(--tr-serif), serif; font-style: italic; line-height: 1.2; font-size: 12pt; }
.t-msg-m { font-size: 10.5pt; } .t-msg-s { font-size: 9pt; }
.t-para { font-size: 6.2pt; letter-spacing: .35em; text-transform: uppercase; }
.t-logo { border-radius: 9999px; object-fit: cover; }

.t-vino { background: radial-gradient(ellipse at 50% 30%, #6b1f37, #3a0c1c 70%, #2a0713); color: #f6e7d8; text-align: center; }
.t-vino .t-marco { position: absolute; inset: .3cm; border: .6px solid rgba(216,178,106,.55); }
.t-vino .t-esq { position: absolute; width: 1.1cm; height: 1.1cm; }
.t-esq-tl { left: .15cm; top: .15cm; } .t-esq-tr { right: .15cm; top: .15cm; transform: scaleX(-1); }
.t-esq-bl { left: .15cm; bottom: .15cm; transform: scaleY(-1); } .t-esq-br { right: .15cm; bottom: .15cm; transform: scale(-1,-1); }
.t-vino .t-centro { position: absolute; inset: 0 0 .5cm; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 0 1cm; }
.t-vino .t-logo { width: 1.1cm; height: 1.1cm; box-shadow: 0 0 0 2px #3a0c1c, 0 0 0 3px #d8b26a; margin-bottom: .18cm; }
.t-vino .t-para { color: #d8b26a; }
.t-vino .t-nom, .t-vino .t-de { background: linear-gradient(100deg,#b8893b,#f3dc9b 35%,#c9994a 55%,#f0d58e 75%,#a87a30);
  -webkit-background-clip: text; background-clip: text; color: transparent; }
.t-vino .t-nom { font-size: 30pt; margin: .02cm 0 .08cm; padding: 0 .1cm; }
.t-nom-m { font-size: 22pt !important; } .t-nom-s { font-size: 16pt !important; }
.t-vino .t-de { font-size: 17pt; margin-top: .1cm; padding: 0 .1cm; }
.t-vino .t-pie { position: absolute; bottom: .42cm; left: 0; right: 0; font-size: 5pt; letter-spacing: .32em; color: #b8935a; text-transform: uppercase; }

.t-foto { display: flex; background: #fff8f5; color: #4a1426; }
.t-foto .t-img { width: 4.1cm; height: 100%; background: #f6dfd9 center/cover no-repeat; position: relative; flex-shrink: 0; }
.t-foto .t-img::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, transparent 70%, #fff8f5); }
.t-foto .t-lado { flex: 1; display: flex; flex-direction: column; justify-content: center; padding: 0 .55cm 0 .25cm; position: relative; }
.t-foto .t-lado::before { content: ""; position: absolute; inset: .3cm .3cm .3cm 0; border: .6px solid #c6a25a; border-left: none; }
.t-foto .t-logo { width: .95cm; height: .95cm; }
.t-foto .t-para { color: #a8834a; margin-top: .16cm; }
.t-foto .t-nom { font-size: 26pt; color: #8b2c46; }
.t-foto .t-msg { margin-top: .06cm; font-size: 11pt; }
.t-foto .t-msg-m { font-size: 10pt; } .t-foto .t-msg-s { font-size: 8.5pt; }
.t-foto .t-de { font-size: 15pt; color: #8b2c46; margin-top: .06cm; }
.t-foto .t-pie2 { font-size: 4.8pt; letter-spacing: .3em; color: #a8834a; margin-top: .1cm; text-transform: uppercase; }
`;
