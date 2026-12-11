# Laboratorio CV · Control por gestos del vehículo IoT

Aplicación web **independiente** que usa la cámara del navegador y **MediaPipe Hand Landmarker**
(2 manos, 21 puntos por mano) para proponer comandos del vehículo IoT a partir de gestos, y los envía
de forma **segura** al backend existente (FastAPI en AWS + Amazon RDS) usando sus contratos reales.

- HTML5, CSS3, Bootstrap 5.3.3 y JavaScript ES6+ con módulos. Sin otros frameworks ni compilación.
- **No modifica** la aplicación de CONTROL, el backend ni la base de datos. **No conecta hardware.**
- **No graba ni transmite video**: los fotogramas solo se procesan en el navegador.
- La validación concluye en el **evento WSS**: el evento confirma que el servidor registró y difundió
  el comando, **no** que el vehículo se movió.

Desarrollado por **Ketzenia Irene Godinez Olivo** · Implementación de soluciones IoT · TecNM Pachuca.

---

## 1. Arquitectura y flujo

```
Cámara (getUserMedia, local)
   │  fotogramas SIN espejo (el video se refleja solo con CSS)
   ▼
hand-tracker.js ── MediaPipe 1.3.0, modo VIDEO, numHands 2, GPU→CPU, ≤30 fps, solo fotogramas nuevos
   │  [{lateralidad, confianza, puntos[21]}]
   ▼
gesture-engine.js (PURO) ── calibración, zona muerta, histéresis, dominancia de ejes
   │  propuesta {tipo: MOVIMIENTO|PULSO|NEUTRO|AMBIGUO|SIN_MANOS|PARO|CONFLICTO, comando}
   ▼
command-controller.js (PURO) ── armado, 250 ms estable, 200 ms de pérdida → DETENER,
   │                            paro prioritario, 1 movimiento activo, envío solo en cambios
   ▼
CanalComandos ── 1 solicitud en vuelo, la última gana, DETENER no se reemplaza, nada se reproduce
   │
   ├── Simulación local (por omisión): muestra el comando, no envía nada
   └── Envío real → api-client.js ── POST /vehiculos/{id}/movimientos {codigo, origen:"WEB_CV"}
                                        │  HTTP 201 = aceptado por la API
                                        ▼
                    ws-client.js ◄── evento movimiento_individual (mismo código, ≤ 3 s)
                    (ticket de un solo uso, reconexión 1 s → 30 s, máx. 8 intentos)
```

La interfaz muestra por separado las cuatro etapas del último comando:
**1 · Gesto confirmado → 2 · Solicitud → 3 · HTTP aceptado → 4 · Evento WSS recibido.**

### Estados del control

| Estado | Qué hace |
|---|---|
| Desarmado (inicio) | Lee y dibuja gestos; **no pide** comandos. |
| Armado + simulación local | Pide comandos al canal simulado (se ven en la consola como `[SIMULACIÓN]`). |
| Armado + envío real | Envía a la API. Requiere **sesión, API en línea, WSS en línea, catálogo validado, centro calibrado** y activar el interruptor. |

El control se **desarma solo** (y pide DETENER si había un movimiento activo) al: detener la cámara,
ocultar la página, cerrar la sesión, perder el WSS o la API, o recibir un error HTTP. Tras reconectar
**no se reenvía nada**: hay que volver a habilitar el envío real y armar.

DETENER (botón, Espacio, Esc, dos puños, conflicto, pérdida) se envía **de verdad** siempre que haya
sesión, API y catálogo, aunque el WSS haya caído o se esté en simulación: un paro de más es seguro.

## 2. Estructura

```
cv_IoT/
├── index.html                 Página (cámara, lectura, control, etapas, sesión, consola, tabla)
├── assets/css/app.css         Estilos propios (responsivo, sin estilos en línea por la CSP)
├── assets/img/favicon.svg
├── js/
│   ├── config.js              URLs públicas, unidad, tiempos, opciones de MediaPipe (sin secretos)
│   ├── camera.js              Permiso, inicio y liberación de la cámara; mensajes de error
│   ├── hand-tracker.js        MediaPipe Hand Landmarker (VIDEO, 2 manos, GPU→CPU, FPS máx.)
│   ├── gesture-engine.js      Motor de gestos PURO (geometría, calibración, histéresis)
│   ├── command-controller.js  Control seguro PURO + canal de envío
│   ├── api-client.js          REST: salud, sesión, catálogo, movimientos, ticket WSS
│   ├── ws-client.js           WSS: ticket, validación de eventos, reconexión con espera creciente
│   ├── ui.js                  Indicadores, consola (60 líneas), etapas, dibujo de landmarks
│   ├── simulador.js           Fuente de manos sintéticas para ?simulador=1
│   ├── manos-sinteticas.js    Fábrica de landmarks sintéticos (pruebas y simulador)
│   └── app.js                 Orquestador
├── vendor/mediapipe/          vision_bundle.mjs 1.3.0 (Apache-2.0) servido desde el propio sitio
├── tests/                     Pruebas unitarias (node --test, sin dependencias)
├── docs/
│   ├── GESTOS.md              Tabla de gestos, geometría y umbrales ajustables
│   ├── PRUEBAS.md             Pruebas unitarias, funcionales, cámara real y Postman (WSS)
│   ├── INTEGRACION_CONTROL.md Cómo integrar el motor en la app de CONTROL (sin hacerlo aquí)
│   └── EVIDENCIAS.md          Lista de capturas para el PDF de evidencias
├── vercel.json                Encabezados de seguridad (CSP, Permissions-Policy, etc.)
├── package.json               npm test
└── .gitignore
```

## 3. Ejecutar en local

Requisitos: un navegador moderno (Chrome/Edge recomendados) y, para las pruebas, Node.js 20 o superior.

```powershell
cd "C:\Users\Ketzenia Irene\OneDrive\Escritorio\IoT\cv_IoT"
npm test                       # pruebas unitarias
npx --yes serve -l 5600 .      # o: python -m http.server 5600
```

Abre `http://localhost:5600/`. La cámara funciona en `localhost` y en HTTPS.

| URL | Uso |
|---|---|
| `http://localhost:5600/` | Cámara real + API de AWS (`carro-iot-ketzenia.duckdns.org`) |
| `?vehiculo=2` | Unidad a controlar (por omisión 2) |
| `?api=local` | Solo en localhost: usa `http://localhost:8000` |
| `?simulador=1` | Manos sintéticas con selectores (sin cámara). Para pruebas. |

> Para usar la API de AWS desde `localhost:5600` ese origen debe estar en `CORS_ORIGENES` del servidor.
> Lo normal es probar la cámara en el despliegue de Vercel (ver sección 5).

## 4. Tabla de gestos

| Mano | Gesto | Comando | Tipo |
|---|---|---|---|
| Izquierda abierta | Inclinar dedos hacia la cámara | `ADELANTE` (1) | Movimiento |
| Izquierda abierta | Inclinar dedos hacia atrás | `ATRAS` (2) | Movimiento |
| Izquierda abierta | Inclinar hacia tu izquierda | `GIRAR_IZQUIERDA` (3) | Movimiento |
| Izquierda abierta | Inclinar hacia tu derecha | `GIRAR_DERECHA` (4) | Movimiento |
| Izquierda | Abierta al centro, o puño | neutro (detiene el movimiento activo) | Neutro |
| Derecha | Solo índice | `SUBIR_BRAZO` (7) | Mecanismo |
| Derecha | Índice + medio (V) | `BAJAR_BRAZO` (8) | Mecanismo |
| Derecha | Solo pulgar hacia tu izquierda | `GIRAR_CABINA_IZQUIERDA` (13) | Mecanismo |
| Derecha | Solo pulgar hacia tu derecha | `GIRAR_CABINA_DERECHA` (14) | Mecanismo |
| Derecha | Pinza pulgar–índice | `LUZ` (9), una vez por gesto | Pulso |
| Derecha | Abierta o puño | neutro | Neutro |
| Ambas | Dos puños | `DETENER` (0) inmediato | Paro |
| Ambas | Movimiento + mecanismo a la vez | `DETENER` inmediato (conflicto) | Paro |
| — | Sin manos o gesto ambiguo ≥ 200 ms | `DETENER` | Paro |

Los códigos se toman del catálogo real de la unidad (`GET /vehiculos/{id}/comandos`) por **nombre**;
si falta alguno, el envío real queda bloqueado. `VELOCIDAD`, `ACTIVAR_SONIDO` y `DESACTIVAR_SONIDO`
no tienen gesto a propósito. Umbrales y geometría: [docs/GESTOS.md](docs/GESTOS.md).

## 5. Despliegue en Vercel

1. Sube la carpeta a un repositorio de GitHub (`cv_IoT`).
2. En Vercel: **Add New → Project → Import** el repositorio. *Framework Preset*: **Other**.
   Sin *Build Command* ni *Output Directory* (sitio estático). **Deploy**.
3. Copia la URL de producción (por ejemplo `https://cv-iot-xxxx.vercel.app`).
4. En el servidor EC2, agrega **ese origen exacto** (sin `/` final) a `CORS_ORIGENES` del `.env`,
   **conservando** los que ya existen, y reinicia la API. No se modifica código del backend.
5. Abre la URL de Vercel, inicia sesión y verifica: API, RDS y WSS en verde.

`vercel.json` aplica: CSP (solo el propio sitio, jsDelivr, el modelo de Google y tu API/WSS),
`Permissions-Policy: camera=(self)`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
`X-Frame-Options: DENY` y `frame-ancestors 'none'`.

## 6. Lista de verificación de seguridad

- [x] HTTPS y WSS en producción (Vercel + Caddy); el WSS usa **ticket de un solo uso** (30 s).
- [x] Autenticación del backend: sesión `Bearer ses_…` del inicio de sesión; nada de API keys en el código.
- [x] La contraseña no se guarda; el token vive solo en `sessionStorage` y se borra al cerrar sesión.
- [x] Sin tokens privilegiados, claves `dev_`, claves AWS ni credenciales RDS en el repositorio.
- [x] El navegador nunca accede a MySQL/RDS; solo a los endpoints públicos del contrato.
- [x] CORS: solo el origen de Vercel autorizado en el servidor.
- [x] No se envían imágenes ni video; la cámara se pide con permiso explícito y se libera al detener.
- [x] Sin `innerHTML` ni `eval` con datos remotos; los eventos WSS se validan contra el contrato.
- [x] RDS se muestra «Sin verificar» si `/salud` no lo informa. Los errores se muestran, no se ocultan.
- [x] Inicia **desarmado** y en **simulación local**; el envío real exige sesión, API, WSS, catálogo y calibración.
- [x] Paro prioritario (dos puños, botón, Espacio/Esc), 250 ms de estabilidad, 200 ms de pérdida → DETENER.
- [x] Una solicitud en vuelo; sin petición por fotograma; sin reproducir comandos al reconectar.
- [x] No se promete detención física: depende del watchdog del dispositivo (el backend solo tiene paro
      automático para invitados).
- [x] Encabezados de seguridad en `vercel.json`; Bootstrap con SRI; MediaPipe servido desde el propio sitio.

## 7. Limitaciones conocidas

- La lateralidad de MediaPipe puede invertirse con mala iluminación o manos cruzadas; por eso se
  muestra su confianza y una mano repetida se trata como ambigua.
- La profundidad `z` de MediaPipe es relativa y ruidosa; si «adelante/atrás» por inclinación no es
  estable con tu cámara, cambia a **Altura** en *Ajustes de sensibilidad*.
- El laboratorio no confirma movimiento físico ni detiene el vehículo si se pierde la red: eso
  corresponde al firmware/watchdog del dispositivo.

Pruebas y resultados: [docs/PRUEBAS.md](docs/PRUEBAS.md) · Integración: [docs/INTEGRACION_CONTROL.md](docs/INTEGRACION_CONTROL.md)
