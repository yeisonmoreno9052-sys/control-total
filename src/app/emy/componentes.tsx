"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, CalendarPlus, Check, Copy, KeyRound, Plus, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { AvisoError, Campo } from "@/components/layout/campo";
import { Button } from "@/components/ui/button";
import { Dialogo } from "@/components/ui/dialogo";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { sugerirSlug } from "@/lib/catalogo/catalogo";
import { PALABRAS_TALLA } from "@/lib/catalogo/palabras";
import { FONDOS } from "@/lib/fondos";
import { PALETAS } from "@/lib/paletas";
import { cn } from "@/lib/utils";
import {
  agregarLocalAccion,
  cambiarEstadoClienteAccion,
  cambiarLimiteFotosAccion,
  cambiarFondoAccion,
  empezarDeCeroAccion,
  cambiarPaletaAccion,
  cambiarModulosAccion,
  cambiarFuncionesLocalAccion,
  crearClienteAccion,
  editarClienteAccion,
  registrarPagoAccion,
  reiniciarDemoAccion,
  restablecerContrasenaAccion,
  convertirDemoAccion,
  crearDemoClienteAccion,
  extenderDemoClienteAccion,
  type EstadoEmy,
} from "./acciones";

// ─── Credenciales: se muestran una sola vez ─────────────────────────────────

export function Credenciales({
  usuario,
  contrasena,
  titulo,
  mensaje,
}: {
  usuario: string;
  contrasena: string;
  titulo: string;
  /** Texto propio para WhatsApp; si no viene, el de siempre. */
  mensaje?: string;
}) {
  const [copiado, setCopiado] = useState(false);
  const texto = mensaje ?? `Control Total\nhttps://app.controltotalpos.com\nUsuario: ${usuario}\nContraseña temporal: ${contrasena}\n(Al entrar, el sistema te pide crear tu propia contraseña.)`;
  return (
    <div className="space-y-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5" role="status">
      <p className="font-semibold">{titulo}</p>
      <dl className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl bg-background p-3">
          <dt className="text-sm text-muted-foreground">Usuario</dt>
          <dd className="font-mono text-lg">{usuario}</dd>
        </div>
        <div className="rounded-xl bg-background p-3">
          <dt className="text-sm text-muted-foreground">Contraseña temporal</dt>
          <dd className="font-mono text-lg">{contrasena}</dd>
        </div>
      </dl>
      <p className="text-sm text-muted-foreground">
        Cópiala ahora: no se vuelve a mostrar. Al entrar, el sistema le pide crear su propia contraseña.
      </p>
      <Button
        type="button"
        variant="outline"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(texto);
            setCopiado(true);
          } catch {}
        }}
      >
        {copiado ? <Check /> : <Copy />} {copiado ? "Copiado" : "Copiar para enviar por WhatsApp"}
      </Button>
    </div>
  );
}

// ─── Datos del cliente (crear y editar) ─────────────────────────────────────

export type DatosClienteFormulario = {
  id: string;
  nombre: string;
  nit: string | null;
  telefono: string | null;
  correo: string | null;
  direccion: string | null;
  mensualidad: number;
  proximoPago: string | null;
  notasEmy: string | null;
};

function CamposDatos({ c, e }: { c?: DatosClienteFormulario; e: Record<string, string> }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Campo id="nombre" etiqueta="Nombre de la empresa" error={e.nombre} className="sm:col-span-2">
        <Input id="nombre" name="nombre" defaultValue={c?.nombre} required maxLength={120} placeholder="Ej.: Repuestos Camila" />
      </Campo>
      <Campo id="nit" etiqueta="NIT o cédula" error={e.nit}>
        <Input id="nit" name="nit" defaultValue={c?.nit ?? ""} maxLength={30} />
      </Campo>
      <Campo id="telefono" etiqueta="Teléfono / WhatsApp" error={e.telefono}>
        <Input id="telefono" name="telefono" defaultValue={c?.telefono ?? ""} maxLength={30} inputMode="tel" />
      </Campo>
      <Campo id="correo" etiqueta="Correo" error={e.correo}>
        <Input id="correo" name="correo" type="email" defaultValue={c?.correo ?? ""} maxLength={120} />
      </Campo>
      <Campo id="direccion" etiqueta="Dirección" error={e.direccion}>
        <Input id="direccion" name="direccion" defaultValue={c?.direccion ?? ""} maxLength={200} />
      </Campo>
      <Campo id="mensualidad" etiqueta="Mensualidad (pesos)" error={e.mensualidad} ayuda="Lo que el cliente paga cada mes.">
        <Input
          id="mensualidad"
          name="mensualidad"
          defaultValue={c ? String(c.mensualidad) : "120000"}
          inputMode="numeric"
          required
        />
      </Campo>
      <Campo
        id="proximoPago"
        etiqueta="Próximo pago"
        error={e.proximoPago}
        ayuda="Día en que debe pagar la siguiente mensualidad."
      >
        <Input id="proximoPago" name="proximoPago" type="date" defaultValue={c?.proximoPago ?? ""} />
      </Campo>
      <Campo
        id="notasEmy"
        etiqueta="Notas internas"
        error={e.notasEmy}
        className="sm:col-span-2"
        ayuda="Solo las ve EMY TELECOM."
      >
        <Textarea id="notasEmy" name="notasEmy" defaultValue={c?.notasEmy ?? ""} maxLength={1000} rows={3} />
      </Campo>
    </div>
  );
}

type Local = { clave: number; nombre: string; direccion: string; tipo: string };

export function FormularioNuevoCliente() {
  const [estado, accion, guardando] = useActionState<EstadoEmy, FormData>(crearClienteAccion, {});
  const [locales, setLocales] = useState<Local[]>([{ clave: 1, nombre: "", direccion: "", tipo: "" }]);
  const router = useRouter();
  const e = estado.campos ?? {};

  if (estado.credenciales) {
    return (
      <div className="max-w-2xl space-y-4">
        <Credenciales titulo="Cliente creado. Estos son los datos para entrar:" {...estado.credenciales} />
        <Button onClick={() => router.push(`/emy/${estado.credenciales!.id}`)}>Ir a la ficha del cliente</Button>
      </div>
    );
  }

  const cambiar = (clave: number, campo: keyof Omit<Local, "clave">, valor: string) =>
    setLocales((l) => l.map((x) => (x.clave === clave ? { ...x, [campo]: valor } : x)));

  return (
    <form action={accion} className="max-w-3xl space-y-8">
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">1. La empresa</h2>
        <CamposDatos e={e} />
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">2. Sus locales</h2>
        {locales.map((l, i) => (
          <div key={l.clave} className="grid gap-3 rounded-2xl border p-4 sm:grid-cols-[1fr_1fr_1fr_auto] bg-card shadow-suave">
            <Campo id={`localNombre-${l.clave}`} etiqueta={`Local ${i + 1}`}>
              <Input
                id={`localNombre-${l.clave}`}
                name="localNombre"
                value={l.nombre}
                onChange={(ev) => cambiar(l.clave, "nombre", ev.target.value)}
                required
                maxLength={80}
                placeholder="Ej.: Ferretería"
              />
            </Campo>
            <Campo id={`localDireccion-${l.clave}`} etiqueta="Dirección">
              <Input
                id={`localDireccion-${l.clave}`}
                name="localDireccion"
                value={l.direccion}
                onChange={(ev) => cambiar(l.clave, "direccion", ev.target.value)}
                maxLength={200}
              />
            </Campo>
            <Campo id={`localTipo-${l.clave}`} etiqueta="Tipo de negocio">
              <Input
                id={`localTipo-${l.clave}`}
                name="localTipo"
                value={l.tipo}
                onChange={(ev) => cambiar(l.clave, "tipo", ev.target.value)}
                maxLength={60}
                placeholder="Ej.: Ferretería"
              />
            </Campo>
            <div className="flex items-end">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Quitar local ${i + 1}`}
                disabled={locales.length === 1}
                onClick={() => setLocales((x) => x.filter((y) => y.clave !== l.clave))}
              >
                <Trash2 />
              </Button>
            </div>
          </div>
        ))}
        {e.locales && <p className="text-sm text-destructive">{e.locales}</p>}
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            setLocales((x) => [...x, { clave: Math.max(...x.map((y) => y.clave)) + 1, nombre: "", direccion: "", tipo: "" }])
          }
        >
          <Plus /> Agregar otro local
        </Button>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">3. Quién lo administra</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <Campo id="adminNombre" etiqueta="Nombre del administrador" error={e.adminNombre}>
            <Input id="adminNombre" name="adminNombre" required maxLength={80} placeholder="Ej.: Camila Pérez" />
          </Campo>
          <Campo
            id="adminUsuario"
            etiqueta="Usuario para entrar"
            error={e.adminUsuario}
            ayuda="Sin espacios ni tildes. Ej.: camila"
          >
            <Input
              id="adminUsuario"
              name="adminUsuario"
              required
              minLength={3}
              maxLength={40}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
          </Campo>
        </div>
        <p className="text-sm text-muted-foreground">
          El sistema le crea una contraseña temporal y te la muestra al guardar. Los cajeros los crea el cliente desde su
          Configuración.
        </p>
      </section>

      <AvisoError mensaje={estado.error} />
      <Button type="submit" size="lg" className="h-12 w-full sm:w-auto" disabled={guardando}>
        {guardando ? "Creando…" : "Crear cliente"}
      </Button>
    </form>
  );
}

export function FormularioEditarCliente({ cliente }: { cliente: DatosClienteFormulario }) {
  const [estado, accion, guardando] = useActionState<EstadoEmy, FormData>(editarClienteAccion, {});
  return (
    <form action={accion} className="space-y-5">
      <input type="hidden" name="id" value={cliente.id} />
      <CamposDatos c={cliente} e={estado.campos ?? {}} />
      <AvisoError mensaje={estado.error} />
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={guardando}>
          {guardando ? "Guardando…" : "Guardar cambios"}
        </Button>
        {estado.ok && !guardando && <span className="text-sm text-emerald-600">Guardado.</span>}
      </div>
    </form>
  );
}

// ─── Acciones rápidas ───────────────────────────────────────────────────────

/** Ejecuta una acción del servidor con confirmación y muestra su error. */
function useAccion() {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string>();
  const correr = (fn: () => Promise<EstadoEmy>, despues?: (r: EstadoEmy) => void) =>
    iniciar(async () => {
      setError(undefined);
      const r = await fn();
      if (r.error) setError(r.error);
      else despues?.(r);
    });
  return { pendiente, error, correr };
}

export function BotonesEstado({ id, activa, esDemo }: { id: string; activa: boolean; esDemo: boolean }) {
  const { pendiente, error, correr } = useAccion();
  const [confirmar, setConfirmar] = useState(false);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {!esDemo && activa && (
          <Button onClick={() => correr(() => registrarPagoAccion(id))} disabled={pendiente}>
            <Check /> Registrar pago del mes
          </Button>
        )}
        {activa ? (
          <Button variant="outline" className="text-destructive" onClick={() => setConfirmar(true)} disabled={pendiente}>
            Suspender
          </Button>
        ) : (
          <Button onClick={() => correr(() => cambiarEstadoClienteAccion(id, true))} disabled={pendiente}>
            Reactivar
          </Button>
        )}
      </div>
      <AvisoError mensaje={error} />
      <Dialogo abierto={confirmar} onCerrar={() => setConfirmar(false)} titulo="¿Suspender este cliente?">
        <p className="text-muted-foreground">
          Nadie de esta empresa podrá entrar y las sesiones abiertas se cierran. Sus datos no se borran: al reactivarlo, todo
          sigue como estaba.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirmar(false)}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            disabled={pendiente}
            onClick={() =>
              correr(
                () => cambiarEstadoClienteAccion(id, false),
                () => setConfirmar(false),
              )
            }
          >
            Sí, suspender
          </Button>
        </div>
      </Dialogo>
    </div>
  );
}

export function Modulos({
  id,
  activos,
  opciones,
}: {
  id: string;
  activos: string[];
  opciones: { valor: string; nombre: string }[];
}) {
  const { pendiente, error, correr } = useAccion();
  const [marcados, setMarcados] = useState(activos);
  const alternar = (valor: string) => {
    const nuevos = marcados.includes(valor) ? marcados.filter((m) => m !== valor) : [...marcados, valor];
    const antes = marcados;
    setMarcados(nuevos);
    correr(() => cambiarModulosAccion(id, nuevos).then((r) => (r.error && setMarcados(antes), r)));
  };
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        {opciones.map((m) => (
          <label
            key={m.valor}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-xl border p-3 bg-card shadow-suave",
              marcados.includes(m.valor) ? "border-primary bg-primary/5" : "hover:bg-muted/40",
            )}
          >
            <input
              type="checkbox"
              checked={marcados.includes(m.valor)}
              onChange={() => alternar(m.valor)}
              disabled={pendiente}
              className="size-5 accent-primary"
            />
            <span className="font-medium">{m.nombre}</span>
          </label>
        ))}
      </div>
      <AvisoError mensaje={error} />
    </div>
  );
}

export function LimiteFotos({ id, limite }: { id: string; limite: number }) {
  const { pendiente, error, correr } = useAccion();
  const [valor, setValor] = useState(String(limite));
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        correr(() => cambiarLimiteFotosAccion(id, valor));
      }}
    >
      <Campo id="limiteFotos" etiqueta="Facturas con foto al mes">
        <div className="flex gap-2">
          <Input
            id="limiteFotos"
            inputMode="numeric"
            value={valor}
            onChange={(e) => setValor(e.target.value.replace(/\D/g, ""))}
            className="max-w-32"
          />
          <Button type="submit" variant="outline" disabled={pendiente || valor === String(limite)}>
            {pendiente ? "Guardando…" : "Guardar"}
          </Button>
        </div>
      </Campo>
      <AvisoError mensaje={error} />
    </form>
  );
}

export function ElegirPaleta({ id, actual }: { id: string; actual: string }) {
  const { pendiente, error, correr } = useAccion();
  return (
    <div className="space-y-2">
      <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Colores">
        {PALETAS.map((p) => {
          const elegida = p.valor === actual;
          return (
            <button
              key={p.valor}
              type="button"
              role="radio"
              aria-checked={elegida}
              disabled={pendiente}
              onClick={() => !elegida && correr(() => cambiarPaletaAccion(id, p.valor))}
              className={cn(
                "flex items-center gap-3 rounded-xl border p-3 text-left transition-colors",
                elegida ? "border-primary ring-2 ring-primary/30" : "hover:bg-muted/60",
              )}
            >
              <span className="flex shrink-0 overflow-hidden rounded-lg border">
                {p.muestra.map((c) => (
                  <span key={c} className="h-10 w-5" style={{ backgroundColor: c }} />
                ))}
              </span>
              <span className="min-w-0">
                <span className="block font-medium">{p.nombre}</span>
                <span className="block text-sm text-muted-foreground">{elegida ? "En uso" : p.descripcion}</span>
              </span>
            </button>
          );
        })}
      </div>
      <AvisoError mensaje={error} />
    </div>
  );
}

export function ElegirFondo({ id, actual }: { id: string; actual: string | null }) {
  const { pendiente, error, correr } = useAccion();
  const opciones = [{ valor: null, nombre: "Sin imagen", imagen: null }, ...FONDOS];
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label="Imagen del inicio">
        {opciones.map((f) => {
          const elegida = f.valor === actual;
          return (
            <button
              key={f.valor ?? "ninguna"}
              type="button"
              role="radio"
              aria-checked={elegida}
              disabled={pendiente}
              onClick={() => !elegida && correr(() => cambiarFondoAccion(id, f.valor))}
              className={cn(
                "space-y-2 rounded-xl border p-2 text-left transition-colors",
                elegida ? "border-primary ring-2 ring-primary/30" : "hover:bg-muted/60",
              )}
            >
              {/* Muestra sobre la franja de la paleta del panel, como se verá en el inicio. */}
              <span className="relative block h-16 overflow-hidden rounded-lg bg-franja">
                {f.imagen && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={f.imagen} alt="" className="absolute right-2 top-1/2 h-[85%] -translate-y-1/2 opacity-40" />
                )}
              </span>
              <span className="block px-1 text-sm font-medium">{f.nombre}</span>
            </button>
          );
        })}
      </div>
      <AvisoError mensaje={error} />
    </div>
  );
}

export function EmpezarDeCero({ id, nombre }: { id: string; nombre: string }) {
  const { pendiente, error, correr } = useAccion();
  const [abierto, setAbierto] = useState(false);
  const [escrito, setEscrito] = useState("");
  const [listo, setListo] = useState(false);
  const cerrar = () => {
    setAbierto(false);
    setEscrito("");
  };
  return (
    <div className="space-y-2">
      <Button variant="outline" className="text-destructive" onClick={() => setAbierto(true)}>
        <Trash2 /> Borrar datos de prueba
      </Button>
      {listo && <p className="text-sm text-muted-foreground">Listo: el cliente quedó sin productos ni ventas.</p>}
      <Dialogo abierto={abierto} onCerrar={cerrar} titulo="¿Empezar de cero?">
        <div className="space-y-4">
          <p className="text-muted-foreground">
            Se borran <strong>todos</strong> los productos, fotos, categorías, ventas, cajas, clientes y proveedores de{" "}
            <strong>{nombre}</strong>. Quedan los locales, los usuarios y la configuración. No se puede deshacer desde la app.
          </p>
          <Campo id="confirmar-cero" etiqueta={`Para confirmar, escribe: ${nombre}`}>
            <Input id="confirmar-cero" value={escrito} onChange={(ev) => setEscrito(ev.target.value)} autoComplete="off" />
          </Campo>
          <AvisoError mensaje={error} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={cerrar}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={pendiente || escrito.trim() !== nombre.trim()}
              onClick={() =>
                correr(
                  () => empezarDeCeroAccion(id, escrito),
                  () => {
                    cerrar();
                    setListo(true);
                  },
                )
              }
            >
              {pendiente ? "Borrando…" : "Sí, borrar todo"}
            </Button>
          </div>
        </div>
      </Dialogo>
    </div>
  );
}

export function AgregarLocal({ empresaId }: { empresaId: string }) {
  const [abierto, setAbierto] = useState(false);
  const [estado, accion, guardando] = useActionState<EstadoEmy, FormData>(async (previo, f) => {
    const r = await agregarLocalAccion(previo, f);
    if (r.ok) setAbierto(false);
    return r;
  }, {});
  const e = estado.campos ?? {};
  return (
    <>
      <Button variant="outline" onClick={() => setAbierto(true)}>
        <Plus /> Agregar local
      </Button>
      <Dialogo abierto={abierto} onCerrar={() => setAbierto(false)} titulo="Nuevo local">
        <form action={accion} className="space-y-4">
          <input type="hidden" name="empresaId" value={empresaId} />
          <Campo id="local-nombre" etiqueta="Nombre" error={e.nombre}>
            <Input id="local-nombre" name="nombre" required maxLength={80} />
          </Campo>
          <Campo id="local-direccion" etiqueta="Dirección" error={e.direccion}>
            <Input id="local-direccion" name="direccion" maxLength={200} />
          </Campo>
          <Campo id="local-tipo" etiqueta="Tipo de negocio" error={e.tipo}>
            <Input id="local-tipo" name="tipo" maxLength={60} />
          </Campo>
          <AvisoError mensaje={estado.error} />
          <Button type="submit" disabled={guardando} className="w-full">
            {guardando ? "Guardando…" : "Agregar local"}
          </Button>
        </form>
      </Dialogo>
    </>
  );
}

export function RestablecerContrasena({
  empresaId,
  usuarioId,
  nombre,
}: {
  empresaId: string;
  usuarioId: string;
  nombre: string;
}) {
  const { pendiente, error, correr } = useAccion();
  const [credenciales, setCredenciales] = useState<EstadoEmy["credenciales"]>();
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        disabled={pendiente}
        onClick={() =>
          correr(
            () => restablecerContrasenaAccion(empresaId, usuarioId),
            (r) => setCredenciales(r.credenciales),
          )
        }
      >
        <KeyRound /> {pendiente ? "Generando…" : "Nueva contraseña"}
      </Button>
      <AvisoError mensaje={error} />
      <Dialogo abierto={!!credenciales} onCerrar={() => setCredenciales(undefined)} titulo={`Contraseña de ${nombre}`}>
        {credenciales && <Credenciales titulo="Contraseña restablecida y cuenta desbloqueada." {...credenciales} />}
      </Dialogo>
    </>
  );
}

export function BotonReiniciarDemo({ existe }: { existe: boolean }) {
  const { pendiente, error, correr } = useAccion();
  const [confirmar, setConfirmar] = useState(false);
  const [listo, setListo] = useState(false);
  const reiniciar = () =>
    correr(reiniciarDemoAccion, () => {
      setConfirmar(false);
      setListo(true);
    });
  return (
    <div className="space-y-2">
      <Button className="w-full" disabled={pendiente} onClick={() => (existe ? setConfirmar(true) : reiniciar())}>
        <RotateCcw className={cn(pendiente && "animate-spin")} />
        {pendiente ? "Armando la demo…" : existe ? "Reiniciar demo" : "Crear demo"}
      </Button>
      {pendiente && <p className="text-sm text-muted-foreground">Tarda alrededor de un minuto. No cierres la página.</p>}
      {listo && !pendiente && <p className="text-sm text-emerald-600">Demo lista, con datos hasta hoy.</p>}
      <AvisoError mensaje={error} />
      <Dialogo abierto={confirmar} onCerrar={() => !pendiente && setConfirmar(false)} titulo="¿Reiniciar la demo?">
        <p className="text-muted-foreground">
          Se borra todo lo de la demo (y solo de la demo) y se vuelve a armar con un mes de ventas hasta hoy. Los clientes reales
          no se tocan.
        </p>
        {pendiente && <p className="mt-3 text-sm text-muted-foreground">Armando la demo, alrededor de un minuto…</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirmar(false)} disabled={pendiente}>
            Cancelar
          </Button>
          <Button onClick={reiniciar} disabled={pendiente}>
            {pendiente ? "Reiniciando…" : "Sí, reiniciar"}
          </Button>
        </div>
      </Dialogo>
    </div>
  );
}

// ─── Demo para un cliente ───────────────────────────────────────────────────

/** Mensaje para mandarle al prospecto por WhatsApp con sus datos de entrada. */
function mensajeDemo(persona: string, negocio: string, usuario: string, contrasena: string, dias: number) {
  const nombre = persona.split(" ")[0];
  return [
    `Hola, ${nombre}. Te preparé una demostración de Control Total para ${negocio}, con productos y ventas de ejemplo para que la pruebes como si ya fuera tuya.`,
    "",
    "Entra aquí: https://app.controltotalpos.com",
    `Usuario: ${usuario}`,
    `Contraseña temporal: ${contrasena}`,
    "",
    `Al entrar, el sistema te pide crear tu propia contraseña. La demostración dura ${dias} días.`,
  ].join("\n");
}

export function FormularioDemoCliente({ tipos, dias }: { tipos: { clave: string; nombre: string }[]; dias: number }) {
  const [estado, accion, guardando] = useActionState<EstadoEmy, FormData>(crearDemoClienteAccion, {});
  const router = useRouter();
  const e = estado.campos ?? {};

  if (estado.credenciales && estado.demo) {
    const { usuario, contrasena, id } = estado.credenciales;
    return (
      <div className="max-w-2xl space-y-4">
        <Credenciales
          titulo={`Demo de ${estado.demo.negocio} lista. Estos son los datos para entrar:`}
          usuario={usuario}
          contrasena={contrasena}
          mensaje={mensajeDemo(estado.demo.persona, estado.demo.negocio, usuario, contrasena, dias)}
        />
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => router.push(`/emy/${id}`)}>Ver la ficha</Button>
          <Button variant="outline" onClick={() => router.push("/emy")}>
            Volver a clientes
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form action={accion} className="max-w-2xl space-y-6">
      <fieldset className="space-y-3">
        <legend className="mb-2 font-medium">¿Qué tipo de negocio tiene?</legend>
        <div className="grid grid-cols-2 gap-3">
          {tipos.map((t, i) => (
            <label
              key={t.clave}
              className="flex min-h-16 cursor-pointer items-center justify-center rounded-2xl border-2 border-border bg-card p-4 text-center font-medium transition has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:checked]:text-primary"
            >
              <input type="radio" name="tipo" value={t.clave} defaultChecked={i === 0} className="sr-only" />
              {t.nombre}
            </label>
          ))}
        </div>
        {e.tipo && <p className="text-sm text-destructive">{e.tipo}</p>}
      </fieldset>
      <div className="grid gap-5 sm:grid-cols-2">
        <Campo id="negocio" etiqueta="Nombre del negocio" error={e.negocio} className="sm:col-span-2" ayuda="Así aparece arriba en su app.">
          <Input id="negocio" name="negocio" required maxLength={80} placeholder="Ej.: Ferretería Don Pedro" />
        </Campo>
        <Campo id="persona" etiqueta="Nombre de la persona" error={e.persona} ayuda="La app lo saluda por su nombre.">
          <Input id="persona" name="persona" required maxLength={60} placeholder="Ej.: Pedro Gómez" />
        </Campo>
        <Campo id="usuario" etiqueta="Su usuario" error={e.usuario} ayuda="Sin espacios ni tildes. Ej.: pedro">
          <Input id="usuario" name="usuario" required maxLength={40} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        </Campo>
        <Campo id="telefono" etiqueta="Teléfono / WhatsApp (opcional)" error={e.telefono}>
          <Input id="telefono" name="telefono" maxLength={30} inputMode="tel" />
        </Campo>
      </div>
      <p className="text-sm text-muted-foreground">
        Se crea su propia empresa con productos y un mes de ventas de ejemplo. Dura {dias} días y no cuenta como cliente hasta
        que la conviertas.
      </p>
      <AvisoError mensaje={estado.error} />
      <Button type="submit" size="lg" disabled={guardando} className="w-full sm:w-auto">
        <Sparkles className={cn(guardando && "animate-pulse")} />
        {guardando ? "Armando su demo… (alrededor de un minuto)" : "Crear su demo"}
      </Button>
    </form>
  );
}

export function BotonesDemoCliente({ id, nombre, vencida }: { id: string; nombre: string; vencida: boolean }) {
  const { pendiente, error, correr } = useAccion();
  const [confirmar, setConfirmar] = useState(false);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setConfirmar(true)} disabled={pendiente}>
          <BadgeCheck /> Convertir en cliente
        </Button>
        <Button variant="outline" onClick={() => correr(() => extenderDemoClienteAccion(id))} disabled={pendiente}>
          <CalendarPlus /> {vencida ? "Abrirla otros 15 días" : "Darle 15 días más"}
        </Button>
      </div>
      <AvisoError mensaje={error} />
      <Dialogo abierto={confirmar} onCerrar={() => !pendiente && setConfirmar(false)} titulo={`¿${nombre} compró?`}>
        <p className="text-muted-foreground">
          Se borran los productos, ventas, compras y cierres de ejemplo. Quedan su empresa, su local y su usuario con la
          contraseña que ya creó, listos para cargar su inventario real.
        </p>
        <p className="mt-3 text-muted-foreground">Después, en Editar datos, ponle la mensualidad y el día de pago.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirmar(false)} disabled={pendiente}>
            Cancelar
          </Button>
          <Button disabled={pendiente} onClick={() => correr(() => convertirDemoAccion(id), () => setConfirmar(false))}>
            {pendiente ? "Convirtiendo…" : "Sí, convertir en cliente"}
          </Button>
        </div>
      </Dialogo>
    </div>
  );
}

// ─── Funciones de cada local ────────────────────────────────────────────────

export type FuncionesLocal = {
  id: string;
  nombre: string;
  telefono: string | null;
  botonesRapidos: boolean;
  permiteCredito: boolean;
  usaTallas: boolean;
  aceptaTarjeta: boolean;
  aceptaSistecredito: boolean;
  aceptaAddi: boolean;
  usaPac: boolean;
  catalogoActivo: boolean;
  catalogoSlug: string | null;
  catalogoWhatsapp: string | null;
  catalogoMostrarCantidad: boolean;
  palabraTalla: string;
  catalogoPaleta: string | null;
  cajaRegalo: boolean;
  catalogoEstilo: string;
  catalogoAviso: string;
  catalogoInstagram: string;
};

const INTERRUPTORES: { campo: keyof FuncionesLocal; nombre: string; ayuda: string }[] = [
  { campo: "usaTallas", nombre: "Tallas y colores", ayuda: "Ropa y calzado; en belleza, aromas o tamaños" },
  { campo: "botonesRapidos", nombre: "Botones rápidos en la caja", ayuda: "Cafeterías: tocar el producto" },
  { campo: "permiteCredito", nombre: "Ventas a crédito (fiado)", ayuda: "Deudas y abonos de clientes" },
  { campo: "aceptaTarjeta", nombre: "Pago con tarjeta", ayuda: "Aparece al cobrar" },
  { campo: "aceptaSistecredito", nombre: "Pago con Sistecrédito", ayuda: "Aparece al cobrar" },
  { campo: "aceptaAddi", nombre: "Pago con Addi", ayuda: "Aparece al cobrar" },
  { campo: "usaPac", nombre: "PAC (recargas y retiros)", ayuda: "Corresponsal con comisión" },
];

function Casilla({
  name,
  marcado,
  onChange,
  nombre,
  ayuda,
}: {
  name: string;
  marcado: boolean;
  onChange?: (v: boolean) => void;
  nombre: string;
  ayuda?: string;
}) {
  const [activo, setActivo] = useState(marcado);
  return (
    <label
      className={cn(
        "flex cursor-pointer items-center gap-3 rounded-xl border p-3 bg-card",
        activo ? "border-primary bg-primary/5" : "hover:bg-muted/40",
      )}
    >
      <input
        type="checkbox"
        name={name}
        defaultChecked={marcado}
        onChange={(e) => {
          setActivo(e.target.checked);
          onChange?.(e.target.checked);
        }}
        className="size-5 shrink-0 accent-primary"
      />
      <span className="min-w-0">
        <span className="block font-medium">{nombre}</span>
        {ayuda && <span className="block text-sm text-muted-foreground">{ayuda}</span>}
      </span>
    </label>
  );
}

export function FuncionesDeLocal({ empresaId, local }: { empresaId: string; local: FuncionesLocal }) {
  const [catalogo, setCatalogo] = useState(local.catalogoActivo);
  const [slug, setSlug] = useState(local.catalogoSlug ?? sugerirSlug(local.nombre));
  const [estado, accion, guardando] = useActionState<EstadoEmy, FormData>(cambiarFuncionesLocalAccion, {});
  const e = estado.campos ?? {};
  return (
    <form action={accion} className="space-y-3 rounded-xl border p-4">
      <input type="hidden" name="empresaId" value={empresaId} />
      <input type="hidden" name="negocioId" value={local.id} />
      <h3 className="font-semibold">{local.nombre}</h3>
      <div className="grid gap-2 sm:grid-cols-2">
        {INTERRUPTORES.map((i) => (
          <Casilla key={i.campo} name={i.campo} marcado={local[i.campo] === true} nombre={i.nombre} ayuda={i.ayuda} />
        ))}
        <Casilla
          name="catalogoActivo"
          marcado={local.catalogoActivo}
          onChange={setCatalogo}
          nombre="Catálogo en línea"
          ayuda="Página pública con pedidos por WhatsApp"
        />
      </div>
      <Campo
        id={`palabra-${local.id}`}
        etiqueta="La talla se llama"
        ayuda="En belleza: Aroma o Tamaño. Cambia las palabras en la caja, el inventario y el catálogo."
        className="max-w-xs"
      >
        <NativeSelect id={`palabra-${local.id}`} name="palabraTalla" defaultValue={local.palabraTalla}>
          {PALABRAS_TALLA.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </NativeSelect>
      </Campo>
      {catalogo ? (
        <div className="grid gap-3 rounded-xl bg-muted/50 p-3 sm:grid-cols-2">
          <Campo
            id={`slug-${local.id}`}
            etiqueta="Link del catálogo"
            error={e.catalogoSlug}
            ayuda={<span className="break-all">app.controltotalpos.com/c/{slug || "…"}</span>}
          >
            <Input
              id={`slug-${local.id}`}
              name="catalogoSlug"
              value={slug}
              onChange={(ev) => setSlug(ev.target.value.toLowerCase().replace(/\s+/g, "-"))}
              maxLength={40}
              autoCapitalize="none"
            />
          </Campo>
          <Campo
            id={`wa-${local.id}`}
            etiqueta="WhatsApp que recibe los pedidos"
            error={e.catalogoWhatsapp}
            ayuda={local.telefono ? `Si lo dejas vacío, se usa el del local: ${local.telefono}` : undefined}
          >
            <Input
              id={`wa-${local.id}`}
              name="catalogoWhatsapp"
              inputMode="tel"
              defaultValue={local.catalogoWhatsapp ?? ""}
              placeholder="300 123 4567"
              maxLength={30}
            />
          </Campo>
          <Campo id={`paleta-${local.id}`} etiqueta="Colores del catálogo" ayuda="Para un local que es otra marca.">
            <NativeSelect id={`paleta-${local.id}`} name="catalogoPaleta" defaultValue={local.catalogoPaleta ?? ""}>
              <option value="">Los mismos de la app</option>
              {PALETAS.map((p) => (
                <option key={p.valor} value={p.valor}>
                  {p.nombre}
                </option>
              ))}
            </NativeSelect>
          </Campo>
          <div className="sm:col-span-2">
            <Casilla
              name="catalogoMostrarCantidad"
              marcado={local.catalogoMostrarCantidad}
              nombre="Mostrar cuántas quedan"
              ayuda={'"Quedan 3" en vez de solo "Disponible"'}
            />
          </div>
          <Campo
            id={`estilo-${local.id}`}
            etiqueta="Estilo del catálogo"
            ayuda="Lujo editorial: portada de revista, compra por línea y por aroma, ideas de regalo en el inicio."
          >
            <NativeSelect id={`estilo-${local.id}`} name="catalogoEstilo" defaultValue={local.catalogoEstilo}>
              <option value="clasico">Clásico</option>
              <option value="editorial">Lujo editorial</option>
            </NativeSelect>
          </Campo>
          <Campo id={`ig-${local.id}`} etiqueta="Instagram (opcional)" error={e.catalogoInstagram} ayuda="Solo el usuario. Sale en el pie del catálogo.">
            <Input id={`ig-${local.id}`} name="catalogoInstagram" defaultValue={local.catalogoInstagram} placeholder="kashle_body.care" maxLength={60} autoCapitalize="none" />
          </Campo>
          <div className="sm:col-span-2">
            <Campo
              id={`aviso-${local.id}`}
              etiqueta="Franja de arriba (opcional, estilo editorial)"
              error={e.catalogoAviso}
              ayuda='Una frase corta. Por ejemplo: "Cajas de regalo con dedicatoria · Entregas en Medellín".'
            >
              <Input id={`aviso-${local.id}`} name="catalogoAviso" defaultValue={local.catalogoAviso} maxLength={80} />
            </Campo>
          </div>
          <div className="sm:col-span-2">
            <Casilla
              name="cajaRegalo"
              marcado={local.cajaRegalo}
              nombre="Arma tu caja de regalo"
              ayuda="La clienta escoge de 3 a 5 productos, con descuento y dedicatoria"
            />
          </div>
        </div>
      ) : (
        <>
          {/* Apagado: se conservan el link y el número para cuando se vuelva a prender. */}
          <input type="hidden" name="catalogoSlug" value={local.catalogoSlug ?? ""} />
          <input type="hidden" name="catalogoWhatsapp" value={local.catalogoWhatsapp ?? ""} />
          {local.catalogoMostrarCantidad && <input type="hidden" name="catalogoMostrarCantidad" value="on" />}
          <input type="hidden" name="catalogoPaleta" value={local.catalogoPaleta ?? ""} />
          {local.cajaRegalo && <input type="hidden" name="cajaRegalo" value="on" />}
          <input type="hidden" name="catalogoEstilo" value={local.catalogoEstilo} />
          <input type="hidden" name="catalogoAviso" value={local.catalogoAviso} />
          <input type="hidden" name="catalogoInstagram" value={local.catalogoInstagram} />
        </>
      )}
      <AvisoError mensaje={estado.error} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={guardando}>
          {guardando ? "Guardando…" : "Guardar cambios"}
        </Button>
        {estado.ok && !guardando && (
          <span className="flex items-center gap-1 text-sm font-medium text-primary">
            <Check className="size-4" /> Guardado. El cliente ya lo ve.
          </span>
        )}
      </div>
    </form>
  );
}
