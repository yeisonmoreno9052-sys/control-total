// Service worker de Control Total: guarda la caja para que abra aunque no haya internet.
// - Archivos de la aplicación (/_next/static): se guardan y se sirven desde la copia.
// - Páginas: siempre del servidor; si no hay internet, se muestra la caja guardada.
const VERSION = "caja-v2";
const CAJA = "/ventas/sin-conexion";
// Cuándo fue la última vez que el servidor no respondió: durante un corte, las siguientes
// páginas abren la caja guardada de una vez, sin volver a esperar.
let ultimaFalla = 0;

async function guardarCaja() {
  const copia = await caches.open(VERSION);
  const respuesta = await fetch(CAJA, { credentials: "same-origin", cache: "no-store" });
  // Sin sesión el servidor manda a /ingresar: no hay nada que guardar todavía.
  if (!respuesta.ok || respuesta.redirected) return;
  const html = await respuesta.clone().text();
  // Todos los archivos de la aplicación, no solo los del HTML: la caja carga otros después
  // (la caja misma, los diálogos, el lector de códigos) y sin ellos salía "Algo salió mal".
  const enHtml = [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map((m) => m[1]);
  let todos = [];
  try {
    const lista = await fetch("/api/caja/archivos", { cache: "no-store" });
    if (lista.ok) todos = (await lista.json()).archivos || [];
  } catch {
    // Sin la lista se guardan al menos los del HTML.
  }
  const archivos = new Set([...enHtml, ...todos]);
  const yaGuardados = new Set((await copia.keys()).map((p) => new URL(p.url).pathname));
  const faltan = [...archivos].filter((url) => !yaGuardados.has(url));
  // De a pocos, para no saturar la conexión del local.
  for (let i = 0; i < faltan.length; i += 8) {
    await Promise.all(faltan.slice(i, i + 8).map((url) => copia.add(url).catch(() => undefined)));
  }
  // La página se guarda al final, cuando ya están sus archivos: así nunca queda una caja
  // guardada que pide archivos que no están.
  await copia.put(CAJA, respuesta);
  // Archivos de versiones anteriores que ya nadie usa.
  if (todos.length) {
    for (const p of await copia.keys()) {
      const ruta = new URL(p.url).pathname;
      if (ruta.startsWith("/_next/static/") && !archivos.has(ruta)) await copia.delete(p);
    }
  }
}

self.addEventListener("install", (evento) => {
  self.skipWaiting();
  evento.waitUntil(guardarCaja().catch(() => undefined));
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    (async () => {
      for (const nombre of await caches.keys()) if (nombre !== VERSION) await caches.delete(nombre);
      await self.clients.claim();
    })(),
  );
});

// La página pide refrescar la copia de la caja (por ejemplo, después de una actualización).
self.addEventListener("message", (evento) => {
  if (evento.data === "guardar-caja") evento.waitUntil(guardarCaja().catch(() => undefined));
});

self.addEventListener("fetch", (evento) => {
  const pedido = evento.request;
  if (pedido.method !== "GET") return;
  const url = new URL(pedido.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/")) {
    evento.respondWith(
      (async () => {
        const copia = await caches.open(VERSION);
        const guardada = await copia.match(pedido);
        if (guardada) return guardada;
        const respuesta = await fetch(pedido);
        if (respuesta.ok) copia.put(pedido, respuesta.clone());
        return respuesta;
      })(),
    );
    return;
  }

  if (pedido.mode === "navigate") {
    evento.respondWith(
      (async () => {
        const caja = await caches.match(CAJA);
        const red = fetch(pedido);
        red.catch(() => undefined); // si gana el reloj, el error de después no importa
        if (!caja) return red;
        const respaldo = () => (url.pathname === CAJA ? caja.clone() : Response.redirect(CAJA, 302));
        // Cuando se va la luz, a veces el router queda prendido pero sin internet: la página no
        // falla, se queda cargando para siempre. Si no responde a tiempo, abre la caja guardada.
        if (Date.now() - ultimaFalla < 30000) {
          red.then(() => (ultimaFalla = 0), () => undefined);
          return respaldo();
        }
        const deCaja = url.pathname === "/" || url.pathname === "/panel" || url.pathname.startsWith("/ventas");
        let reloj;
        const espera = new Promise((resolver) => {
          reloj = setTimeout(() => resolver("tarde"), deCaja ? 4000 : 12000);
        });
        try {
          const r = await Promise.race([red, espera]);
          if (r !== "tarde") return r;
          ultimaFalla = Date.now();
          return respaldo();
        } catch {
          ultimaFalla = Date.now();
          return respaldo();
        } finally {
          clearTimeout(reloj);
        }
      })(),
    );
  }
});

// ─── Avisos de venta (ver src/lib/datos/avisos-venta.ts) ─────────────────────────
self.addEventListener("push", (evento) => {
  let aviso = { titulo: "Control Total", cuerpo: "", url: "/ventas/historial" };
  try {
    aviso = { ...aviso, ...evento.data.json() };
  } catch {
    // Aviso sin datos: se muestra el título solo.
  }
  evento.waitUntil(
    self.registration.showNotification(aviso.titulo, {
      body: aviso.cuerpo,
      icon: "/iconos/v2/icono-192.png",
      badge: "/iconos/v2/icono-192.png",
      tag: aviso.etiqueta,
      data: { url: aviso.url },
      vibrate: [200, 100, 200],
    }),
  );
});

self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  const url = new URL(evento.notification.data?.url || "/ventas/historial", self.location.origin).href;
  evento.waitUntil(
    (async () => {
      const abiertas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const c of abiertas) {
        if (new URL(c.url).origin === self.location.origin && "focus" in c) {
          await c.focus();
          if ("navigate" in c) await c.navigate(url).catch(() => undefined);
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
