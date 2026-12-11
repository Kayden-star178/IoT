// Interfaz: solo textContent / atributos (nunca innerHTML con datos remotos), indicadores,
// consola limitada, etapas gesto → solicitud → HTTP aceptado → evento WSS, y dibujo de landmarks.
import { CONFIG } from "./config.js";
import { CONEXIONES } from "./gesture-engine.js";

export const $ = (id) => document.getElementById(id);

const CLASES = { ok: "ind-ok", error: "ind-error", aviso: "ind-aviso", neutro: "ind-neutro", info: "ind-info" };

/** @param {string} id  @param {"ok"|"error"|"aviso"|"neutro"|"info"} nivel */
export function indicador(id, nivel, texto, detalle = "") {
  const caja = $(id);
  if (!caja) return;
  caja.classList.remove(...Object.values(CLASES));
  caja.classList.add(CLASES[nivel] ?? CLASES.neutro);
  caja.querySelector(".ind-valor").textContent = texto;
  caja.title = detalle || texto;
  caja.dataset.nivel = nivel;
}

export function texto(id, valor) {
  const e = $(id);
  if (e) e.textContent = valor;
}

// ---------------------------------------------------------------- consola
export function registrar(mensaje, nivel = "info") {
  const lista = $("consola");
  if (!lista) return;
  const li = document.createElement("li");
  li.className = `con-${nivel}`;
  const hora = document.createElement("time");
  hora.textContent = new Date().toLocaleTimeString("es-MX", { hour12: false });
  const cuerpo = document.createElement("span");
  cuerpo.textContent = mensaje;
  li.append(hora, cuerpo);
  lista.prepend(li);
  while (lista.children.length > CONFIG.CONSOLA_MAX) lista.lastElementChild.remove();
}

// ---------------------------------------------------------------- etapas
const ETAPAS = ["gesto", "solicitud", "http", "evento"];

/** Marca una etapa del último comando: estado "hecho" | "error" | "espera" | "omitido". */
export function etapa(nombre, estado, detalle) {
  const li = document.querySelector(`[data-etapa="${nombre}"]`);
  if (!li) return;
  li.dataset.estado = estado;
  li.querySelector(".etapa-detalle").textContent = detalle;
}

export function reiniciarEtapas(desde = "gesto") {
  for (const n of ETAPAS.slice(ETAPAS.indexOf(desde))) etapa(n, "pendiente", "—");
}

// ---------------------------------------------------------------- gestos
export function mostrarLectura(propuesta) {
  const izq = propuesta.manos.find((m) => m.lateralidad === "Izquierda");
  const der = propuesta.manos.find((m) => m.lateralidad === "Derecha");
  const describir = (m) => m
    ? `${m.gesto}${m.comando ? ` → ${m.comando}` : ""} · heurística ${m.puntuacionHeuristica.toFixed(2)} · lateralidad ${(m.confianzaLateralidad * 100).toFixed(0)}%`
    : "no detectada";
  texto("lectura-izq", describir(izq));
  texto("lectura-der", describir(der));
  texto("propuesta", `${propuesta.tipo}${propuesta.comando ? `: ${propuesta.comando}` : ""} — ${propuesta.motivo}`);
  $("propuesta").dataset.tipo = propuesta.tipo;
  const dg = izq?.metricas?.dGiro;
  const da = izq?.metricas?.dAvance;
  texto("metricas-izq", Number.isFinite(dg) ? `Δgiro ${dg.toFixed(0)}° · Δavance ${da.toFixed(da > -5 && da < 5 ? 1 : 0)}` : "—");
}

export function progreso(valor) {
  const barra = $("barra-estable");
  barra.style.width = `${Math.round(valor * 100)}%`;
  barra.parentElement.setAttribute("aria-valuenow", String(Math.round(valor * 100)));
}

// ---------------------------------------------------------------- dibujo
/**
 * Dibuja los 21 puntos y conexiones de cada mano en la VISTA DEL USUARIO (espejo).
 * @param {CanvasRenderingContext2D} ctx
 */
export function dibujarManos(ctx, manos, espejo = true) {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  const colores = { Izquierda: "#22c55e", Derecha: "#38bdf8", Desconocida: "#f59e0b" };
  for (const mano of manos) {
    const px = (p) => [(espejo ? 1 - p.x : p.x) * w, p.y * h];
    const color = colores[mano.lateralidad] ?? colores.Desconocida;
    ctx.lineWidth = Math.max(2, w / 320);
    ctx.strokeStyle = color;
    ctx.beginPath();
    for (const [a, b] of CONEXIONES) {
      const [x1, y1] = px(mano.puntos[a]);
      const [x2, y2] = px(mano.puntos[b]);
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();
    ctx.fillStyle = "#fff";
    for (const p of mano.puntos) {
      const [x, y] = px(p);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(3, w / 200), 0, Math.PI * 2);
      ctx.fill();
    }
    const [mx, my] = px(mano.puntos[0]);
    const etiqueta = `${mano.lateralidad} ${(mano.confianza * 100).toFixed(0)}%`;
    ctx.font = `600 ${Math.max(14, Math.round(w / 40))}px system-ui, sans-serif`;
    const ancho = ctx.measureText(etiqueta).width + 12;
    ctx.fillStyle = "rgba(0,0,0,.65)";
    ctx.fillRect(mx - ancho / 2, my + 10, ancho, Math.max(22, w / 28));
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(etiqueta, mx, my + 14);
  }
}
