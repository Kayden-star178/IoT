# Guía de integración con la aplicación de CONTROL

> Esta guía describe **cómo** integrar el control por gestos en la app de CONTROL
> (`websocket_iot/docs`). En esta práctica **no se modifica CONTROL**: el laboratorio vive aparte.

## Qué se reutiliza tal cual

| Módulo | Dependencias | Uso en CONTROL |
|---|---|---|
| `gesture-engine.js` | ninguna | Copiar sin cambios. |
| `command-controller.js` | `gesture-engine.js` | Copiar sin cambios. |
| `hand-tracker.js` | `config.js` (bloque `MEDIAPIPE`) | Copiar; pasar las opciones por constructor si se prefiere. |
| `camera.js` | ninguna | Copiar sin cambios. |
| `vendor/mediapipe/` | — | Copiar la carpeta. |

`api-client.js` y `ws-client.js` **no** se copian: CONTROL ya tiene su cliente REST
(`docs/js/api/vehiculo-api.js`, clase `VehiculoApi`) y su WebSocket. Se conectan con una función.

## Pasos

1. **Copiar** los módulos anteriores a `docs/js/gestos/` y la carpeta `vendor/mediapipe/` a `docs/vendor/`.
2. **CSP** de `docs/index.html`: añadir a `script-src` `https://cdn.jsdelivr.net 'wasm-unsafe-eval'`, a
   `connect-src` `https://cdn.jsdelivr.net https://storage.googleapis.com`, `worker-src 'self' blob:` y
   `media-src 'self' blob: mediastream:`.
3. **Interfaz**: una pestaña «Gestos» con `<video>` + `<canvas>`, botones Iniciar/Calibrar/Armar y el
   mismo DETENER que ya existe (debe seguir funcionando aunque la cámara falle).
4. **Conectar el canal** a una instancia propia de `VehiculoApi` con origen `WEB_CV` (CONTROL usa
   `WEB_CONTROL` para sus botones):

   ```js
   import { CanalComandos } from "./gestos/command-controller.js";
   const apiGestos = new VehiculoApi(http, idVehiculo, "WEB_CV");
   const catalogo = new Map((await apiGestos.comandos()).map((c) => [c.nombre, c.codigo]));
   const canal = new CanalComandos({
     enviar: ({ comando }) => apiGestos.enviarMovimiento(catalogo.get(comando)),
     alResultado: (r) => { if (!r.ok && r.pedido.comando !== "DETENER") desarmar("error HTTP"); },
   });
   ```

   Antes de permitir el envío real, comprobar que el catálogo contiene los 10 comandos que usa la tabla de gestos.
5. **Requisitos del envío real**: reutilizar los indicadores existentes de CONTROL (sesión, API, WSS) y
   añadir «catálogo validado» y «centro calibrado». Si cualquiera cae: `desarmar()` + DETENER.
6. **Eventos**: en el manejador WSS de CONTROL, correlacionar `movimiento_individual` por `codigo` en ≤ 3 s
   (incluyendo eventos que lleguen **antes** de la respuesta HTTP) y mostrarlo como «evento recibido», sin
   presentarlo como movimiento físico.
7. **Reconexión**: al reconectar el WSS de CONTROL, dejar el control de gestos desarmado y llamar a
   `canal.descartar()`. Nunca reenviar el último comando.
8. **Conflictos con otros modos**: desarmar gestos al iniciar una DEMO (la API responde 409 mientras corre)
   y al usar los botones manuales de movimiento.
9. **Pruebas**: copiar `tests/` y añadir a la suite de CONTROL las pruebas del motor y del controlador.
10. **Despliegue**: GitHub Pages ya sirve HTTPS; el origen `https://kayden-star178.github.io` ya está en
    `CORS_ORIGENES`.

## Lo que no cambia

- Backend, base de datos y contratos: sin cambios.
- `origen` de los gestos: `WEB_CV` (permite distinguirlos en `historial_comandos`).
- La detención física sigue dependiendo del firmware/watchdog del dispositivo.
