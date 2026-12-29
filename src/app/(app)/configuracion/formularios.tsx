"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { ImageUp, Plus } from "lucide-react";
import { AvisoError, Campo } from "@/components/layout/campo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { PALABRAS_TALLA } from "@/lib/catalogo/palabras";
import { MAX_CUENTAS, type Cuenta } from "@/lib/catalogo/pago";
import type { DatosNegocio, PreferenciasVenta } from "@/lib/datos/negocios";
import { IVAS } from "@/lib/inventario/unidades";
import { guardarCuentasAccion, guardarLogoAccion, guardarNegocioAccion, guardarPreferenciasVentaAccion, type EstadoConfig } from "./acciones";

function Guardado({ ok }: { ok?: boolean }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!ok) return;
    const mostrar = setTimeout(() => setVisible(true), 0);
    const ocultar = setTimeout(() => setVisible(false), 3000);
    return () => {
      clearTimeout(mostrar);
      clearTimeout(ocultar);
    };
  }, [ok]);
  return visible ? (
    <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400">
      Guardado
    </span>
  ) : null;
}

export function FormularioNegocio({ negocio }: { negocio: DatosNegocio }) {
  const [estado, accion, guardando] = useActionState<EstadoConfig, FormData>(guardarNegocioAccion, {});
  const e = estado.campos ?? {};
  const campo = (id: keyof DatosNegocio, etiqueta: string, ayuda?: string, max = 200) => (
    <Campo id={id} etiqueta={etiqueta} error={e[id]} ayuda={ayuda}>
      <Input id={id} name={id} defaultValue={negocio[id] ?? ""} maxLength={max} />
    </Campo>
  );
  return (
    <form action={accion} className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        {campo("nombre", "Nombre del negocio", "Así aparece en el menú y en el recibo.", 100)}
        {campo("razonSocial", "Razón social (opcional)", undefined, 150)}
        {campo("nit", "NIT (opcional)", undefined, 30)}
        {campo("regimen", "Régimen (opcional)", "Ej.: No responsable de IVA", 80)}
        {campo("direccion", "Dirección (opcional)")}
        {campo("telefono", "Teléfono (opcional)", undefined, 40)}
      </div>
      {campo("mensajeRecibo", "Mensaje al pie del recibo (opcional)", "Ej.: ¡Gracias por su compra! Cambios dentro de los 8 días.")}
      <AvisoError mensaje={estado.error} />
      <div className="flex items-center gap-3">
        <Button type="submit" size="lg" disabled={guardando}>
          {guardando ? "Guardando…" : "Guardar datos"}
        </Button>
        <Guardado ok={estado.ok} />
      </div>
    </form>
  );
}

export function FormularioPreferenciasVenta({ preferencias }: { preferencias: PreferenciasVenta }) {
  const [estado, accion, guardando] = useActionState<EstadoConfig, FormData>(guardarPreferenciasVentaAccion, {});
  const e = estado.campos ?? {};
  return (
    <form
      // Con action={accion}, React reinicia el formulario al guardar y la lista volvía
      // a mostrar el IVA con que se abrió la página (19 %) aunque se hubiera guardado 0 %.
      onSubmit={(ev) => {
        ev.preventDefault();
        const datos = new FormData(ev.currentTarget);
        startTransition(() => accion(datos));
      }}
      className="space-y-4"
    >
      <Campo
        id="ivaPorDefecto"
        etiqueta="IVA de los productos nuevos"
        error={e.ivaPorDefecto}
        ayuda="Si el negocio no cobra IVA, déjalo en 0 %. Los productos que ya existen no cambian."
        className="max-w-xs"
      >
        <NativeSelect id="ivaPorDefecto" name="ivaPorDefecto" defaultValue={String(preferencias.ivaPorDefecto)}>
          {IVAS.map((v) => (
            <option key={v} value={v}>
              {v} %
            </option>
          ))}
        </NativeSelect>
      </Campo>
      <label className="flex items-start gap-3 rounded-lg border p-3">
        <input
          type="checkbox"
          name="botonesRapidos"
          defaultChecked={preferencias.botonesRapidos}
          className="mt-0.5 size-5 accent-[var(--primary)]"
        />
        <span>
          <span className="font-medium">Usar botones rápidos en la caja</span>
          <span className="block text-sm text-muted-foreground">
            Para cafeterías y negocios sin código de barras: los productos que marques como &quot;botón rápido&quot; salen
            en la caja como cuadros grandes para tocar.
          </span>
        </span>
      </label>
      <label className="flex items-start gap-3 rounded-lg border p-3">
        <input
          type="checkbox"
          name="permiteCredito"
          defaultChecked={preferencias.permiteCredito}
          className="mt-0.5 size-5 accent-[var(--primary)]"
        />
        <span>
          <span className="font-medium">Permitir ventas a crédito (fiar)</span>
          <span className="block text-sm text-muted-foreground">
            Al cobrar aparece &quot;Fiado&quot;: se anota a quién se le fía y cuánto debe. En Ventas → Créditos se ve quién debe
            y se registran los abonos.
          </span>
        </span>
      </label>
      <label className="flex items-start gap-3 rounded-lg border p-3">
        <input
          type="checkbox"
          name="usaTallas"
          defaultChecked={preferencias.usaTallas}
          className="mt-0.5 size-5 accent-[var(--primary)]"
        />
        <span>
          <span className="font-medium">Vender por tallas y colores</span>
          <span className="block text-sm text-muted-foreground">
            Para almacenes de ropa y calzado: en Inventario aparece &quot;Nueva prenda&quot;, donde se crea la prenda una vez con
            sus tallas y colores. En la caja se escoge la talla y el color con botones.
          </span>
        </span>
      </label>
      <Campo
        id="palabraTalla"
        etiqueta="La talla se llama"
        ayuda="Para tiendas de belleza: Aroma (mango, coco…) o Tamaño (250 ml, 500 ml). Cambia las palabras en la caja, el inventario y el catálogo."
        className="max-w-xs"
      >
        <NativeSelect id="palabraTalla" name="palabraTalla" defaultValue={preferencias.palabraTalla}>
          {PALABRAS_TALLA.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </NativeSelect>
      </Campo>
      <label className="flex items-start gap-3 rounded-lg border p-3">
        <input
          type="checkbox"
          name="aceptaTarjeta"
          defaultChecked={preferencias.aceptaTarjeta}
          className="mt-0.5 size-5 accent-[var(--primary)]"
        />
        <span>
          <span className="font-medium">Cobrar con datáfono (tarjeta)</span>
          <span className="block text-sm text-muted-foreground">
            Al cobrar aparece &quot;Datáfono&quot;. En el cierre de caja sale aparte, porque esa plata la paga el banco.
          </span>
        </span>
      </label>
      <label className="flex items-start gap-3 rounded-lg border p-3">
        <input
          type="checkbox"
          name="aceptaSistecredito"
          defaultChecked={preferencias.aceptaSistecredito}
          className="mt-0.5 size-5 accent-[var(--primary)]"
        />
        <span>
          <span className="font-medium">Cobrar con Sistecrédito</span>
          <span className="block text-sm text-muted-foreground">
            Al cobrar aparece &quot;Sistecrédito&quot;. En el cierre de caja sale aparte, porque esa plata la paga Sistecrédito.
          </span>
        </span>
      </label>
      <label className="flex items-start gap-3 rounded-lg border p-3">
        <input
          type="checkbox"
          name="aceptaAddi"
          defaultChecked={preferencias.aceptaAddi}
          className="mt-0.5 size-5 accent-[var(--primary)]"
        />
        <span>
          <span className="font-medium">Cobrar con Addi</span>
          <span className="block text-sm text-muted-foreground">
            Al cobrar aparece &quot;Addi&quot;. En el cierre de caja sale aparte, porque esa plata la paga Addi.
          </span>
        </span>
      </label>
      <label className="flex items-start gap-3 rounded-lg border p-3">
        <input
          type="checkbox"
          name="usaPac"
          defaultChecked={preferencias.usaPac}
          className="mt-0.5 size-5 accent-[var(--primary)]"
        />
        <span>
          <span className="font-medium">Usar PAC (recargas y retiros)</span>
          <span className="block text-sm text-muted-foreground">
            En Ventas aparece &quot;PAC&quot; para anotar recargas y retiros con su comisión. No cuentan como venta ni en la
            utilidad, y en el cierre de caja salen aparte.
          </span>
        </span>
      </label>
      <AvisoError mensaje={estado.error} />
      <div className="flex items-center gap-3">
        <Button type="submit" size="lg" disabled={guardando}>
          {guardando ? "Guardando…" : "Guardar"}
        </Button>
        <Guardado ok={estado.ok} />
      </div>
    </form>
  );
}

export function FormularioLogo({ logoUrl }: { logoUrl: string | null }) {
  const [estado, accion, guardando] = useActionState<EstadoConfig, FormData>(guardarLogoAccion, {});
  const [vista, setVista] = useState<string | null>(null);
  return (
    <form action={accion} className="space-y-4">
      <div className="flex items-center gap-4">
        <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-white">
          {vista || logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={vista ?? logoUrl!} alt="Logo" className="max-h-full max-w-full object-contain" />
          ) : (
            <ImageUp className="size-8 text-muted-foreground" />
          )}
        </div>
        <div className="min-w-0 space-y-2">
          <Input
            name="logo"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-label="Elegir logo"
            onChange={(ev) => {
              const archivo = ev.target.files?.[0];
              setVista(archivo ? URL.createObjectURL(archivo) : null);
            }}
            className="h-auto py-2"
          />
          <p className="text-sm text-muted-foreground">PNG, JPG o WEBP de máximo 300 KB. Sale en el menú y en los recibos.</p>
        </div>
      </div>
      <AvisoError mensaje={estado.error} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" disabled={guardando || !vista}>
          {guardando ? "Subiendo…" : "Guardar logo"}
        </Button>
        {logoUrl && (
          <Button type="submit" name="quitar" value="1" variant="ghost" disabled={guardando}>
            Quitar logo
          </Button>
        )}
        <Guardado ok={estado.ok} />
      </div>
    </form>
  );
}

/** Cuentas a las que le transfieren al negocio. Son las mismas del catálogo en línea. */
export function FormularioCuentas({ cuentas }: { cuentas: Cuenta[] }) {
  const [estado, accion, guardando] = useActionState<EstadoConfig, FormData>(guardarCuentasAccion, {});
  const [filas, setFilas] = useState(() => Math.min(MAX_CUENTAS, Math.max(1, cuentas.length)));
  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        const datos = new FormData(ev.currentTarget);
        startTransition(() => accion(datos));
      }}
      className="space-y-3"
    >
      {Array.from({ length: filas }, (_, i) => (
        <div key={i} className="grid grid-cols-2 gap-2">
          <Input
            name="cuentaBanco"
            aria-label={`Banco o app ${i + 1}`}
            defaultValue={cuentas[i]?.banco ?? ""}
            maxLength={40}
            placeholder={["Bancolombia", "Nequi", "Llave", "Daviplata"][i]}
          />
          <Input name="cuentaNumero" aria-label={`Número ${i + 1}`} defaultValue={cuentas[i]?.numero ?? ""} maxLength={40} placeholder="Número" />
        </div>
      ))}
      {filas < MAX_CUENTAS && (
        <Button type="button" variant="outline" size="sm" onClick={() => setFilas((n) => n + 1)}>
          <Plus className="size-4" /> Agregar otra cuenta
        </Button>
      )}
      <p className="text-sm text-muted-foreground">Deja vacía una fila para quitarla.</p>
      <AvisoError mensaje={estado.error} />
      <div className="flex items-center gap-3">
        <Button type="submit" size="lg" disabled={guardando}>
          {guardando ? "Guardando…" : "Guardar cuentas"}
        </Button>
        <Guardado ok={estado.ok} />
      </div>
    </form>
  );
}
