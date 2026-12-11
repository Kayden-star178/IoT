# Pruebas

## 1. Pruebas unitarias (geometría y control) — ejecutadas

```powershell
npm test        # = node --test "tests/**/*.test.mjs"   (Node 20+, sin dependencias)
```

| Archivo | Qué cubre |
|---|---|
| `tests/gesture-engine.test.mjs` | Ángulos, inclinación recuperada en grados, espejo, aspecto, calibración, zona muerta, histéresis (activa 25° / mantiene / libera < 15°), ejes ambiguos y dominantes, modo altura, cada postura derecha, pinza con histéresis, dos puños, conflicto, sin manos, lateralidad repetida, landmarks incompletos. |
| `tests/command-controller.test.mjs` | Inicio desarmado, 250 ms de estabilidad, parpadeo sin envío, un movimiento activo, neutro → DETENER, pérdida ≥ 200 ms → DETENER, pérdida breve sin efecto, ambiguo → DETENER, dos puños y conflicto inmediatos, pulso una vez, botón DETENER, desarmar, armar sin reproducir, tiempos ajustables; canal con una solicitud en vuelo, la última gana, DETENER no reemplazable, descartar pendientes. |
| `tests/contratos.test.mjs` | Validación de eventos WSS (unidad, tipo, JSON roto), tipos iguales a `TipoEvento` del backend, espera de reconexión 1-2-4-8-16-30-30-30 s, normalización de MediaPipe (`handedness` y `handednesses`), configuración sin secretos y `origen` válido. |

Resultado en el entorno de desarrollo: **53 de 53 pruebas aprobadas**.

Los landmarks sintéticos los genera `js/manos-sinteticas.js` (21 puntos con la convención de MediaPipe,
inclinación y postura controladas).

## 2. Prueba funcional en navegador (modo simulador) — ejecutada

Chrome sin interfaz (Playwright) contra una copia local del backend 4.3 en **modo final**
(`MODO_LEGADO=0`), con la página servida en `http://localhost:5600/?api=local&vehiculo=2&simulador=1`.
Resultado: **69 de 69 comprobaciones aprobadas**. Incluye:

- Inicio desarmado y en simulación; API y RDS reales según `/salud`; WSS desconectado sin sesión.
- Simulación: el gesto se muestra como `[SIMULACIÓN]` y **no** hay ningún `POST /movimientos`.
- Sesión: catálogo validado, WSS en línea con ticket, solo el token en `sessionStorage`.
- Envío real: `ADELANTE` sostenido 1.5 s produce **una sola** petición `{"codigo":1,"origen":"WEB_CV"}`,
  HTTP 201 y el evento `movimiento_individual` correlacionado.
- Un **cliente WSS independiente** (equivalente a Postman) recibió los eventos; RDS registró las filas con
  origen `WEB_CV`.
- Paros: dos puños, pérdida ≥ 200 ms, conflicto, mano neutra, Espacio, Esc y botón. Pinza → `LUZ` una vez.
- Desarmes: página oculta, detener cámara, cerrar sesión.
- Caída de la API/WSS (reinicio del servidor): se desarma, vuelve a simulación, intenta DETENER y,
  al reconectar, **no reenvía** ningún comando.
- Sin errores de CSP ni de JavaScript; sin desbordamiento horizontal a 390 px.

### Lo que NO se pudo probar aquí

- **Inferencia real de MediaPipe con cámara**: desde el entorno de desarrollo la descarga del modelo
  (`storage.googleapis.com`) está bloqueada. Sí se comprobó que el bundle local y el WASM 1.3.0 cargan y
  que, sin modelo, la página muestra el error y no permite armar. La prueba con cámara real se hace en tu PC
  (sección 3).
- Encabezados de `vercel.json` en Vercel (se revisan tras desplegar, sección 5).

## 3. Prueba con cámara real (en tu PC)

1. Abre la URL de Vercel en Chrome o Edge y permite la cámara.
2. Pulsa **Iniciar cámara**. Debe decir «Modelo listo (GPU)» o «(CPU)».
3. **Lateralidad**: levanta solo tu mano **izquierda**; la etiqueta verde debe decir «Izquierda». Repite
   con la derecha (azul). Si se invierten, revisa la iluminación y que la mano se vea completa.
4. Con la mano izquierda abierta y cómoda pulsa **Calibrar**. Prueba cada gesto de la tabla **desarmado**:
   la «Propuesta» debe cambiar sin enviar nada.
5. **Arma en simulación** y repite: en la consola aparecen líneas `[SIMULACIÓN]`.
6. Inicia sesión, espera API/RDS/WSS en verde, activa **Envío real**, arma y prueba de nuevo. Revisa las
   cuatro etapas del último comando.
7. Prueba los paros: dos puños, quitar las manos de la cámara, botón, Espacio y Esc.
8. Si «adelante/atrás» no es estable, cambia a **Altura** en *Ajustes* y vuelve a calibrar.

## 4. Postman: comprobar el evento WSS desde un cliente independiente

El WSS exige un **ticket de un solo uso que vence en 30 s**:

1. Abre `https://carro-iot-ketzenia.duckdns.org/docs` (Swagger), **POST /auth/login** con tu correo y
   contraseña, y copia el `token` (`ses_…`). **No lo pongas en capturas.**
2. Pulsa **Authorize** en Swagger, pega el token y ejecuta **POST /vehiculos/2/ws-ticket**.
3. En **menos de 30 s**, en Postman: **New → WebSocket**, pega el valor `websocket` de la respuesta
   (`wss://…/ws/vehiculos/2?ticket=wst_…`) y pulsa **Connect**. Llega `estado_actual`.
4. En el laboratorio, haz un gesto con envío real. En Postman debe aparecer
   `{"tipo":"movimiento_individual", …, "comando":"ADELANTE","codigo":1, …}`.
5. Para mantener la conexión puedes enviar `ping` (responde `pong`).

## 5. Revisión tras el despliegue

- En Chrome: F12 → **Network** → selecciona el documento → **Response Headers**: deben aparecer
  `content-security-policy`, `permissions-policy`, `x-content-type-options`, `referrer-policy`.
- F12 → **Console** sin errores de CSP.
- Con la API apagada o sin sesión el envío real no se puede activar.
