// Configuración pública del laboratorio CV. NO contiene secretos: el token de sesión se obtiene
// al iniciar sesión y vive solo en sessionStorage (ver api-client.js).
// En Node (pruebas unitarias) no existe `location`: se usan valores por omisión.
const ubicacion = globalThis.location ?? { search: "", hostname: "" };
const params = new URLSearchParams(ubicacion.search);
const local = ubicacion.hostname === "localhost" || ubicacion.hostname === "127.0.0.1";
const apiLocal = local && params.get("api") === "local";

const API = apiLocal ? "http://localhost:8000" : "https://carro-iot-ketzenia.duckdns.org";
const idParam = Number.parseInt(params.get("vehiculo") ?? "", 10);

export const CONFIG = Object.freeze({
  API_BASE_URL: API,
  WS_BASE_URL: API.replace(/^http/, "ws"),
  SWAGGER_URL: `${API}/docs`,
  VEHICLE_ID: Number.isInteger(idParam) && idParam > 0 ? idParam : 2,   // EXC-0002 (Excavadora IoT)
  ORIGEN: "WEB_CV",                       // origen del historial: patrón ^[A-Z][A-Z0-9_]+$
  HTTP_TIMEOUT_MS: 8000,
  SALUD_INTERVALO_MS: 15000,
  WS_REINTENTO_MIN_MS: 1000,
  WS_REINTENTO_MAX_MS: 30000,
  WS_MAX_REINTENTOS: 8,
  CORRELACION_MS: 3000,                    // ventana para correlacionar solicitud HTTP y evento WSS
  CONSOLA_MAX: 60,
  SIMULADOR: params.get("simulador") === "1",   // manos sintéticas para probar sin cámara

  // MediaPipe Tasks Vision fijado (bundle, WASM y modelo compatibles).
  MEDIAPIPE: Object.freeze({
    BUNDLE: "./vendor/mediapipe/vision_bundle.mjs",   // copia local de 1.3.0 (Apache-2.0)
    WASM: "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm",
    MODELO: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
    NUM_MANOS: 2,
    CONFIANZA_DETECCION: 0.6,
    CONFIANZA_PRESENCIA: 0.6,
    CONFIANZA_SEGUIMIENTO: 0.5,
    FPS_MAX: 30,                           // límite de inferencias por segundo
    ESPEJO: true,                          // se MUESTRA en espejo; MediaPipe recibe la imagen sin espejo
  }),
});

export const ENDPOINTS = Object.freeze({
  salud: () => "/salud",
  login: () => "/auth/login",
  logout: () => "/auth/logout",
  yo: () => "/auth/yo",
  comandos: (idv) => `/vehiculos/${idv}/comandos`,
  movimientos: (idv) => `/vehiculos/${idv}/movimientos`,
  ticketWs: (idv) => `/vehiculos/${idv}/ws-ticket`,
});
