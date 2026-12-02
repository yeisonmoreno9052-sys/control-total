"use client";

// Avisos de venta en este celular (o computador): pide permiso, se suscribe con el
// service worker (public/sw.js) y le dice al servidor a dónde mandar los avisos.
import { useEffect, useState, useTransition } from "react";
import { Bell, BellOff, BellRing } from "lucide-react";
import {
  activarAvisosAccion,
  clavePublicaAvisosAccion,
  desactivarAvisosAccion,
  estadoAvisosAccion,
  probarAvisoAccion,
} from "@/app/(app)/mi-cuenta/acciones";
import { AvisoError } from "@/components/layout/campo";
import { Button } from "@/components/ui/button";

type Estado = "cargando" | "no-soportado" | "iphone-sin-instalar" | "bloqueado" | "apagado" | "encendido";

function aBytes(base64: string) {
  const relleno = "=".repeat((4 - (base64.length % 4)) % 4);
  const b = atob((base64 + relleno).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function registro() {
  return (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
}

export function AvisosVenta() {
  const [estado, setEstado] = useState<Estado>("cargando");
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();

  useEffect(() => {
    (async () => {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      const comoApp =
        window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        return setEstado(ios && !comoApp ? "iphone-sin-instalar" : "no-soportado");
      }
      if (Notification.permission === "denied") return setEstado("bloqueado");
      const sub = await (await registro()).pushManager.getSubscription();
      setEstado(sub && (await estadoAvisosAccion(sub.endpoint)) ? "encendido" : "apagado");
    })().catch(() => setEstado("no-soportado"));
  }, []);

  const activar = () =>
    iniciar(async () => {
      setError(null);
      setMensaje(null);
      try {
        const permiso = await Notification.requestPermission();
        if (permiso !== "granted") {
          setEstado(permiso === "denied" ? "bloqueado" : "apagado");
          return setError("Para recibir los avisos tienes que tocar Permitir.");
        }
        const reg = await registro();
        await navigator.serviceWorker.ready;
        const sub =
          (await reg.pushManager.getSubscription()) ??
          (await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: aBytes(await clavePublicaAvisosAccion()),
          }));
        const r = await activarAvisosAccion(sub.toJSON());
        if (!r.ok) return setError(r.error);
        setEstado("encendido");
        setMensaje("Listo. Te mandamos un aviso de prueba: debió sonar.");
      } catch {
        setError("No se pudieron activar los avisos en este equipo. Intenta de nuevo.");
      }
    });

  const desactivar = () =>
    iniciar(async () => {
      setMensaje(null);
      const sub = await (await registro()).pushManager.getSubscription();
      if (sub) {
        await desactivarAvisosAccion(sub.endpoint);
        await sub.unsubscribe().catch(() => undefined);
      }
      setEstado("apagado");
    });

  const probar = () =>
    iniciar(async () => {
      const n = await probarAvisoAccion();
      setMensaje(n ? "Aviso de prueba enviado." : "Este equipo no tiene los avisos activados.");
    });

  return (
    <div className="space-y-3">
      {estado === "encendido" ? (
        <>
          <p className="flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-400">
            <BellRing className="size-5" /> Avisos activados en este equipo
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={probar} disabled={ocupado}>
              <Bell /> Probar
            </Button>
            <Button variant="outline" onClick={desactivar} disabled={ocupado}>
              <BellOff /> Apagar
            </Button>
          </div>
        </>
      ) : estado === "apagado" ? (
        <Button size="lg" className="w-full" onClick={activar} disabled={ocupado}>
          <Bell /> {ocupado ? "Activando…" : "Activar avisos en este equipo"}
        </Button>
      ) : estado === "bloqueado" ? (
        <p className="text-sm text-muted-foreground">
          Este equipo tiene bloqueados los avisos de Control Total. Ábrelos en la configuración del navegador (Notificaciones →
          Permitir) y vuelve a esta pantalla.
        </p>
      ) : estado === "iphone-sin-instalar" ? (
        <p className="text-sm text-muted-foreground">
          En iPhone primero instala la app (arriba, “Instalar Control Total”), ábrela desde el ícono y vuelve aquí.
        </p>
      ) : estado === "no-soportado" ? (
        <p className="text-sm text-muted-foreground">Este navegador no permite avisos. Prueba con Chrome o con la app instalada.</p>
      ) : null}
      {mensaje && <p className="text-sm text-emerald-700 dark:text-emerald-400">{mensaje}</p>}
      <AvisoError mensaje={error ?? undefined} />
    </div>
  );
}
