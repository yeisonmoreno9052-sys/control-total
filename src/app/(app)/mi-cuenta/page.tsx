import type { Metadata } from "next";
import { LogOut } from "lucide-react";
import { AvisosVenta } from "@/components/cuenta/avisos-venta";
import { InstalarApp } from "@/components/cuenta/instalar-app";
import { FormularioContrasena } from "@/components/cuenta/formulario-contrasena";
import { PreferenciaTeclado } from "@/components/cuenta/preferencia-teclado";
import { EncabezadoPagina } from "@/components/layout/encabezado-pagina";
import { Button } from "@/components/ui/button";
import { listarNegocios } from "@/lib/datos/negocios";
import { ROLES, type RolEmpresa } from "@/lib/datos/usuarios";
import { puedeGestionar } from "@/lib/permisos";
import { obtenerContexto } from "@/lib/sesion";
import { salir } from "../acciones";
import { cambiarMiContrasenaAccion } from "./acciones";

export const metadata: Metadata = { title: "Mi cuenta · Control Total" };

export default async function MiCuenta() {
  const ctx = await obtenerContexto();
  const negocios = await listarNegocios(ctx);
  const rol = ROLES[ctx.rol as RolEmpresa];

  return (
    <div className="max-w-xl space-y-6">
      <EncabezadoPagina titulo="Mi cuenta" />
      <section className="flex items-center gap-4 rounded-2xl bg-gradient-to-br from-destacado-desde to-destacado-hasta p-5 text-white shadow-lg shadow-indigo-500/20">
        <div
          className="flex size-14 shrink-0 items-center justify-center rounded-full bg-white/15 text-xl font-semibold ring-1 ring-white/30"
          aria-hidden
        >
          {ctx.nombre.trim().charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold">{ctx.nombre}</p>
          <p className="text-sm text-white/75">
            {rol?.nombre ?? ctx.rol} · {negocios.map((n) => n.nombre).join(", ")}
          </p>
        </div>
      </section>
      <section className="space-y-4 rounded-2xl border border-primary/20 bg-accent/50 p-5 md:p-6">
        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/iconos/v2/icono-192.png" alt="" className="size-14 shrink-0 rounded-2xl shadow-md shadow-indigo-500/30" />
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">Instalar Control Total</h2>
            <p className="text-sm text-muted-foreground">
              Queda como una aplicación más: con su ícono en el escritorio o en el celular, y abre sin la barra del navegador.
            </p>
          </div>
        </div>
        <InstalarApp />
      </section>
      {puedeGestionar(ctx) && (
        <section className="space-y-4 rounded-2xl border p-5 md:p-6 bg-card shadow-suave">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">Avisos de venta</h2>
            <p className="text-sm text-muted-foreground">
              Cada vez que alguien registre una venta o una operación del PAC, te suena un aviso en este celular con el
              valor y quién la hizo. Y al cerrar la caja te llega el resumen del día: ventas, egresos y si cuadró.
              Actívalo en cada celular donde los quieras.
            </p>
          </div>
          <AvisosVenta />
        </section>
      )}
      <section className="space-y-4 rounded-2xl border p-5 md:p-6 bg-card shadow-suave">
        <h2 className="text-lg font-semibold">Cambiar mi contraseña</h2>
        <FormularioContrasena accion={cambiarMiContrasenaAccion} pedirActual textoBoton="Cambiar contraseña" />
      </section>
      <section className="space-y-4 rounded-2xl border p-5 md:p-6 bg-card shadow-suave">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Teclado de números en la caja</h2>
          <p className="text-sm text-muted-foreground">Para pantallas táctiles: se toca en pantalla en vez de usar el teclado.</p>
        </div>
        <PreferenciaTeclado />
      </section>
      <form action={salir}>
        <Button type="submit" variant="outline" size="lg" className="w-full">
          <LogOut /> Salir del sistema
        </Button>
      </form>
    </div>
  );
}
