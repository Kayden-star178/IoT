// Orquestador: une cámara → seguimiento → motor de gestos → control seguro → API/WSS → interfaz.
import { CONFIG } from "./config.js";
import { Camara } from "./camera.js";
import { RastreadorManos } from "./hand-tracker.js";
import { MotorGestos, TABLA_GESTOS } from "./gesture-engine.js";
import { CanalComandos, ControladorComandos, PARO } from "./command-controller.js";
import { ClienteApi } from "./api-client.js";
import { ClienteWs } from "./ws-client.js";
import { FuenteSimulada } from "./simulador.js";
import * as ui from "./ui.js";

const { $ } = ui;
const COMANDOS_USADOS = [...new Set([...Object.values(TABLA_GESTOS.izquierda), ...Object.values(TABLA_GESTOS.derecha), PARO])];

const estado = {
  api: null,            // "ok" | "error"
  rds: null,            // texto reportado o null (sin verificar)
  wss: "desconectado",
  usuario: null,
  catalogoOk: false,
  real: false,          // envío real habilitado por la persona
  camara: false,
  ultimo: null,         // { comando, codigo, aceptadoEn }
};

const api = new ClienteApi();
const motor = new MotorGestos();
const control = new ControladorComandos();
const rastreador = new RastreadorManos();
const camara = new Camara($("video"));
const simulada = CONFIG.SIMULADOR ? new FuenteSimulada() : null;
const lienzo = $("lienzo");
const ctx = lienzo.getContext("2d");
let ws = null;
let bucle = null;
let ultimasManos = [];
let aspectoActual = 4 / 3;
const eventosRecientes = [];     // {codigo, t} de movimiento_individual de los últimos segundos
const fps = { cuadros: 0, desde: performance.now() };

// =================================================================== envío
const canal = new CanalComandos({
  enviar: async (pedido) => {
    // El modo se decide al PEDIR (pedido.real), no al enviar: un DETENER pedido en modo real se
    // envía aunque el WSS acabe de caer.
    ui.etapa("solicitud", "espera", `${pedido.comando}${pedido.real ? "" : " (simulado)"}`);
    if (!pedido.real) return { simulado: true };
    pedido.enviadoEn = performance.now();
    return api.enviarMovimiento(CONFIG.VEHICLE_ID, pedido.comando);
  },
  alResultado: ({ ok, pedido, respuesta, error, ms }) => {
    if (ok && respuesta?.simulado) {
      ui.etapa("solicitud", "hecho", `${pedido.comando} (simulación: no se envió)`);
      ui.etapa("http", "omitido", "no aplica en simulación");
      ui.etapa("evento", "omitido", "no aplica en simulación");
      ui.registrar(`[SIMULACIÓN] ${pedido.comando} — ${pedido.motivo}`, "aviso");
      return;
    }
    if (ok) {
      ui.etapa("solicitud", "hecho", `POST codigo ${respuesta.codigo}`);
      ui.etapa("http", "hecho", `HTTP ${respuesta.status} en ${ms} ms`);
      // El servidor puede difundir el evento ANTES de que llegue la respuesta HTTP: se busca primero
      // entre los eventos recibidos desde que salió la solicitud.
      const previo = eventosRecientes.find((e) => e.codigo === respuesta.codigo && e.t >= pedido.enviadoEn);
      if (previo) {
        ui.etapa("evento", "hecho", `movimiento_individual +${Math.round(previo.t - pedido.enviadoEn)} ms`);
        ui.registrar(`HTTP ${respuesta.status}: ${pedido.comando} aceptado por la API; su evento WSS ya había llegado. (Registro en el servidor, no confirmación física.)`, "ok");
        return;
      }
      ui.etapa("evento", "espera", "esperando movimiento_individual…");
      estado.ultimo = { comando: pedido.comando, codigo: respuesta.codigo, aceptadoEn: pedido.enviadoEn };
      const marca = estado.ultimo;
      setTimeout(() => {
        if (estado.ultimo === marca) {
          ui.etapa("evento", "error", `sin evento en ${CONFIG.CORRELACION_MS / 1000} s`);
          ui.registrar(`HTTP aceptó ${pedido.comando} pero no llegó su evento WSS en ${CONFIG.CORRELACION_MS / 1000} s.`, "aviso");
          estado.ultimo = null;
        }
      }, CONFIG.CORRELACION_MS);
      ui.registrar(`HTTP ${respuesta.status}: ${pedido.comando} aceptado por la API (${pedido.motivo}).`, "ok");
      return;
    }
    ui.etapa("solicitud", "hecho", pedido.comando);
    ui.etapa("http", "error", `${error.status || "red"}: ${error.message}`);
    ui.etapa("evento", "omitido", "—");
    ui.registrar(`Error al enviar ${pedido.comando}: ${error.message}`, "error");
    if (pedido.comando !== PARO) desarmar(`error HTTP en ${pedido.comando}`);
    if (error.status === 401) cerrarSesionLocal("La sesión venció.");
  },
});

/**
 * Movimientos y mecanismos: reales solo con «Envío real» y TODOS los requisitos.
 * DETENER: real siempre que haya sesión, API en línea y catálogo (un paro de más es seguro),
 * aunque el WSS se haya caído o la persona esté en simulación.
 */
function esReal(comando) {
  if (comando === PARO) return Boolean(estado.usuario) && estado.api === "ok" && estado.catalogoOk;
  return estado.real && requisitosReales().todos;
}

function pedir(pedido) {
  if (!pedido) return;
  pedido.real = esReal(pedido.comando);
  ui.reiniciarEtapas();
  ui.etapa("gesto", "hecho", `${pedido.comando} · ${pedido.motivo}`);
  canal.solicitar(pedido);
}

// =================================================================== armado y modos
function requisitosReales() {
  const r = {
    sesion: Boolean(estado.usuario),
    api: estado.api === "ok",
    wss: estado.wss === "conectado",
    catalogo: estado.catalogoOk,
    calibrado: motor.calibrado,
  };
  return { ...r, todos: Object.values(r).every(Boolean) };
}

function refrescarControles() {
  const req = requisitosReales();
  for (const li of document.querySelectorAll("#requisitos li")) li.classList.toggle("cumple", Boolean(req[li.dataset.req]));
  // Si un requisito se cae mientras el envío real está activo: desarmar (con DETENER) y volver a simulación.
  if (estado.real && !req.todos) {
    const faltan = Object.entries(req).filter(([k, v]) => k !== "todos" && !v).map(([k]) => k).join(", ");
    desarmar(`se perdió un requisito del envío real (${faltan})`, { sinRefrescar: true });
    estado.real = false;
    ui.registrar(`Envío real deshabilitado: falta ${faltan}. Se vuelve a simulación local.`, "error");
  }
  const sw = $("sw-real");
  sw.disabled = !req.todos || control.armado;
  sw.checked = estado.real;
  ui.indicador("ind-modo", estado.real ? "aviso" : "info", estado.real ? "Envío real" : "Simulación local");
  ui.indicador("ind-armado", control.armado ? (estado.real ? "error" : "aviso") : "neutro", control.armado ? "Armado" : "Desarmado");
  $("btn-armar").disabled = control.armado || !estado.camara;
  $("btn-desarmar").disabled = !control.armado;
  $("btn-calibrar").disabled = !estado.camara;
}

function armar() {
  if (!motor.calibrado) {
    ui.registrar("Calibra primero el centro con la mano izquierda abierta.", "aviso");
    return;
  }
  control.armar();
  canal.descartar();
  ui.registrar(estado.real ? "ARMADO con envío REAL: los gestos estables se enviarán a la API." : "Armado en simulación local: no se envía nada.", estado.real ? "error" : "aviso");
  refrescarControles();
}

/** Desarma; si había un movimiento activo, pide DETENER (por el canal real o simulado). */
function desarmar(motivo, { sinRefrescar = false } = {}) {
  canal.descartar();
  const pedido = control.desarmar(motivo);
  if (control.armado === false && pedido) {
    // DETENER se intenta por el canal aunque el modo real acabe de caer: mejor un paro de más.
    pedir(pedido);
  }
  if (motivo) ui.registrar(`Desarmado: ${motivo}.`, "aviso");
  if (!sinRefrescar) refrescarControles();
}

function detenerManual(origen) {
  const pedido = control.paroManual(origen);
  canal.descartar();
  pedir(pedido);
  ui.registrar(`${origen}: DETENER con prioridad.`, "error");
}

// =================================================================== bucle de visión
function cuadro(ahora) {
  bucle = requestAnimationFrame(cuadro);
  let manos;
  let aspecto;
  if (simulada) {
    manos = simulada.manos();
    aspecto = simulada.aspecto;
    lienzo.width = 640; lienzo.height = 480;
  } else {
    const r = rastreador.detectar($("video"), ahora);
    if (!r) return;                       // sin fotograma nuevo: no se repite la inferencia
    manos = r.manos;
    aspecto = camara.aspecto;
    const v = $("video");
    if (lienzo.width !== v.videoWidth) { lienzo.width = v.videoWidth; lienzo.height = v.videoHeight; }
  }
  ultimasManos = manos;
  aspectoActual = aspecto;
  ui.dibujarManos(ctx, manos, CONFIG.MEDIAPIPE.ESPEJO);
  const propuesta = motor.interpretar(manos, aspecto, CONFIG.MEDIAPIPE.ESPEJO);
  ui.mostrarLectura(propuesta);
  const pedido = control.actualizar(propuesta, ahora);
  ui.progreso(control.progreso(ahora));
  if (pedido) pedir(pedido);
  else if (!control.armado && propuesta.comando && control.progreso(ahora) >= 1) {
    ui.texto("propuesta", `${$("propuesta").textContent} (desarmado: no se pide)`);
  }
  fps.cuadros += 1;
  if (ahora - fps.desde >= 1000) {
    ui.texto("fps", `${Math.round((fps.cuadros * 1000) / (ahora - fps.desde))} fps`);
    fps.cuadros = 0;
    fps.desde = ahora;
  }
}
async function iniciarCamara() {
  $("btn-camara").disabled = true;
  try {
    if (!simulada) {
      ui.texto("estado-modelo", "Cargando modelo…");
      try {
        await rastreador.cargar();
      } catch (e) {
        throw new Error(`no se pudo cargar MediaPipe o el modelo de manos (${e?.message ?? e}). Revisa tu conexión a cdn.jsdelivr.net y storage.googleapis.com.`);
      }
      ui.texto("estado-modelo", `Modelo listo (${rastreador.delegado})`);
      await camara.iniciar();
      camara.alTerminar = () => apagarCamara("la cámara se desconectó");
    } else {
      ui.texto("estado-modelo", "Manos sintéticas (simulador)");
    }
    estado.camara = true;
    $("escenario").classList.add("activo");
    $("btn-apagar").disabled = false;
    ui.registrar(simulada ? "Simulador iniciado." : "Cámara iniciada. El video no se graba ni se envía.", "ok");
    cancelAnimationFrame(bucle);
    bucle = requestAnimationFrame(cuadro);
  } catch (e) {
    $("btn-camara").disabled = false;
    ui.texto("estado-modelo", "Error");
    ui.registrar(`No se pudo iniciar: ${e.message}`, "error");
  }
  refrescarControles();
}

function apagarCamara(motivo = "cámara detenida") {
  cancelAnimationFrame(bucle);
  bucle = null;
  camara.detener();
  rastreador.cerrar();
  estado.camara = false;
  ultimasManos = [];
  ctx.clearRect(0, 0, lienzo.width, lienzo.height);
  $("escenario").classList.remove("activo");
  $("btn-camara").disabled = false;
  $("btn-apagar").disabled = true;
  ui.texto("estado-modelo", "Modelo liberado");
  if (control.armado) desarmar(motivo);
  refrescarControles();
}

function calibrar() {
  const r = motor.calibrar(ultimasManos, aspectoActual, CONFIG.MEDIAPIPE.ESPEJO);
  ui.registrar(r.mensaje, r.ok ? "ok" : "aviso");
  refrescarControles();
}

// =================================================================== API, sesión y WSS
async function revisarSalud() {
  try {
    const s = await api.salud();
    estado.api = s.api === "ok" ? "ok" : "error";
    estado.rds = s.rds;
    ui.indicador("ind-api", estado.api === "ok" ? "ok" : "error", estado.api === "ok" ? "En línea" : `Respuesta: ${s.api}`);
    if (s.rds === null) ui.indicador("ind-rds", "neutro", "Sin verificar");
    else ui.indicador("ind-rds", s.rds === "ok" ? "ok" : "error", s.rds === "ok" ? "En línea" : `Error (${s.rds})`);
  } catch (e) {
    estado.api = "error";
    if (e.status === 503) {
      // La API responde pero informa que no puede consultar la base de datos.
      ui.indicador("ind-api", "aviso", "Responde (503)", e.message);
      ui.indicador("ind-rds", "error", "No disponible", e.message);
    } else {
      ui.indicador("ind-api", "error", e.status ? `Error HTTP ${e.status}` : "Sin conexión", e.message);
      ui.indicador("ind-rds", "neutro", "Sin verificar");
    }
  }
  refrescarControles();
}

function alEstadoWs({ estado: est, mensaje }) {
  const antes = estado.wss;
  estado.wss = est;
  const nivel = { conectado: "ok", conectando: "aviso", reintentando: "aviso", desconectado: "neutro", rechazado: "error", agotado: "error" }[est] ?? "neutro";
  const textoInd = { conectado: "En línea", conectando: "Conectando…", reintentando: "Reintentando", desconectado: "Desconectado", rechazado: "Rechazado", agotado: "Sin conexión" }[est] ?? est;
  ui.indicador("ind-wss", nivel, textoInd, mensaje);
  if (antes !== est) ui.registrar(mensaje, nivel === "ok" ? "ok" : nivel === "error" ? "error" : "info");
  if (antes === "conectado" && est !== "conectado" && control.armado && estado.real) {
    desarmar("se perdió el WSS");
  }
  // Al reconectar NO se reenvía nada: el control queda desarmado y hay que volver a armar.
  refrescarControles();
}

function alEvento(e) {
  if (e.tipo === "pong") return;
  const desc = `${e.tipo}${e.comando ? `: ${e.comando}` : ""}${e.codigo !== null ? ` (código ${e.codigo})` : ""}`;
  const ahora = performance.now();
  if (e.tipo === "movimiento_individual") {
    eventosRecientes.push({ codigo: e.codigo, t: ahora });
    while (eventosRecientes.length && ahora - eventosRecientes[0].t > CONFIG.CORRELACION_MS) eventosRecientes.shift();
  }
  const ultimo = estado.ultimo;
  if (e.tipo === "movimiento_individual" && ultimo && e.codigo === ultimo.codigo) {
    const ms = Math.round(performance.now() - ultimo.aceptadoEn);
    ui.etapa("evento", "hecho", `${e.tipo} +${ms} ms tras la solicitud`);
    estado.ultimo = null;
    ui.registrar(`Evento WSS recibido: ${desc}. (Registro en el servidor, no confirmación física.)`, "evento");
    return;
  }
  ui.registrar(`Evento WSS: ${desc}`, e.tipo === "error" ? "error" : "evento");
  if (e.tipo === "acceso_finalizado") cerrarSesionLocal("El servidor finalizó el acceso.");
}

async function prepararSesion(usuario) {
  estado.usuario = usuario;
  $("form-login").hidden = true;
  $("sesion-activa").hidden = false;
  ui.texto("sesion-nombre", usuario.nombre ?? usuario.email ?? "—");
  ui.texto("sesion-rol", usuario.rol ?? "—");
  ui.indicador("ind-sesion", "ok", usuario.nombre ?? "Activa");
  try {
    const { faltan } = await api.cargarCatalogo(CONFIG.VEHICLE_ID, COMANDOS_USADOS);
    estado.catalogoOk = faltan.length === 0;
    ui.registrar(faltan.length ? `El catálogo de la unidad no tiene activos: ${faltan.join(", ")}.` : "Catálogo de la unidad validado.", faltan.length ? "error" : "ok");
  } catch (e) {
    estado.catalogoOk = false;
    ui.registrar(`No se pudo cargar el catálogo: ${e.message}`, "error");
  }
  conectarWs();
  refrescarControles();
}

function conectarWs() {
  ws?.detener();
  ws = new ClienteWs({ api, idVehiculo: CONFIG.VEHICLE_ID, alEvento, alEstado: alEstadoWs });
  ws.iniciar();
}

function cerrarSesionLocal(motivo) {
  if (control.armado) desarmar(motivo);
  estado.real = false;
  ws?.detener();
  ws = null;
  api.sesion.borrar();
  estado.usuario = null;
  estado.catalogoOk = false;
  $("form-login").hidden = false;
  $("sesion-activa").hidden = true;
  ui.indicador("ind-sesion", "neutro", "Sin sesión");
  ui.indicador("ind-wss", "neutro", "Desconectado");
  estado.wss = "desconectado";
  if (motivo) ui.registrar(motivo, "aviso");
  refrescarControles();
}

// =================================================================== eventos de la interfaz
function enlazar() {
  ui.texto("unidad", String(CONFIG.VEHICLE_ID));
  $("btn-camara").addEventListener("click", iniciarCamara);
  $("btn-apagar").addEventListener("click", () => apagarCamara());
  $("btn-calibrar").addEventListener("click", calibrar);
  $("btn-armar").addEventListener("click", armar);
  $("btn-desarmar").addEventListener("click", () => desarmar("por la persona usuaria"));
  $("btn-detener").addEventListener("click", () => detenerManual("Botón DETENER"));
  $("sw-real").addEventListener("change", (ev) => {
    if (ev.target.checked && !requisitosReales().todos) { ev.target.checked = false; return; }
    estado.real = ev.target.checked;
    ui.registrar(estado.real ? "Envío real habilitado (aún desarmado)." : "Envío real deshabilitado: simulación local.", estado.real ? "aviso" : "info");
    refrescarControles();
  });

  document.addEventListener("keydown", (ev) => {
    const enCampo = ev.target instanceof HTMLElement && ev.target.closest("input, select, textarea, button");
    if (ev.key === "Escape" || (ev.code === "Space" && !enCampo)) {
      ev.preventDefault();
      detenerManual(ev.key === "Escape" ? "Tecla Esc" : "Tecla Espacio");
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && control.armado) desarmar("la página quedó oculta");
  });
  window.addEventListener("pagehide", () => { if (control.armado) desarmar("cierre de la página"); });

  $("form-login").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const email = $("email").value.trim();
    const pass = $("password");
    if (!email || !pass.value) { ui.registrar("Escribe correo y contraseña.", "aviso"); return; }
    try {
      const usuario = await api.iniciarSesion(email, pass.value);
      ui.registrar(`Sesión iniciada como ${usuario.nombre ?? usuario.email}.`, "ok");
      await prepararSesion(usuario);
    } catch (e) {
      ui.registrar(`Inicio de sesión fallido: ${e.message}`, "error");
    } finally {
      pass.value = "";
    }
  });
  $("btn-salir").addEventListener("click", async () => {
    if (control.armado) desarmar("cierre de sesión");
    await canal.esperarLibre();          // que el DETENER salga antes de revocar la sesión
    await api.cerrarSesion();
    cerrarSesionLocal("Sesión cerrada.");
  });
  $("btn-wss").addEventListener("click", () => {
    if (estado.usuario) conectarWs();
  });

  const ajustar = () => {
    control.ajustar({ estableMs: Number($("aj-estable").value), perdidaMs: Number($("aj-perdida").value) });
    const g = Number($("aj-giro").value);
    const a = Number($("aj-avance").value);
    if (g >= 10 && a >= 10) motor.ajustar({ giroActivar: g, giroLiberar: g - 10, avanceActivar: a, avanceLiberar: a - 10 });
    ui.registrar(`Ajustes: estable ${control.estableMs} ms, pérdida ${control.perdidaMs} ms, giro ${g}°, avance ${a}°.`, "info");
  };
  for (const id of ["aj-estable", "aj-perdida", "aj-giro", "aj-avance"]) $(id).addEventListener("change", ajustar);
  $("aj-modo").addEventListener("change", (ev) => {
    if (control.armado) desarmar("cambio de modo de avance");
    motor.usarModoAvance(ev.target.value);
    ui.registrar(`Adelante/atrás por ${ev.target.value}. Vuelve a calibrar.`, "aviso");
    refrescarControles();
  });

  if (simulada) {
    $("aviso-simulador").hidden = false;
    $("panel-simulador").hidden = false;
    const leer = () => {
      simulada.configurar({ izq: $("sim-izq").value, der: $("sim-der").value, giro: $("sim-giro").value, avance: $("sim-avance").value });
      ui.texto("sim-giro-v", $("sim-giro").value);
      ui.texto("sim-avance-v", $("sim-avance").value);
    };
    for (const id of ["sim-izq", "sim-der", "sim-giro", "sim-avance"]) $(id).addEventListener("input", leer);
    leer();
  }
}

async function iniciar() {
  enlazar();
  ui.reiniciarEtapas();
  ui.registrar(`Laboratorio listo. API ${CONFIG.API_BASE_URL}, unidad ${CONFIG.VEHICLE_ID}. Inicia desarmado y en simulación local.`, "info");
  refrescarControles();
  await revisarSalud();
  setInterval(revisarSalud, CONFIG.SALUD_INTERVALO_MS);
  const guardada = api.sesion.obtener();
  if (guardada) {
    try {
      const yo = await api.yo();
      if (!yo?.usuario) throw new Error("no es una sesión de usuario");
      await prepararSesion(yo.usuario);
    } catch {
      cerrarSesionLocal("La sesión guardada ya no es válida.");
    }
  }
}

iniciar();
