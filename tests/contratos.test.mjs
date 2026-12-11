// Validación de eventos WSS, espera de reconexión y normalización de MediaPipe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { validarEvento, esperaReintento, TIPOS_EVENTO } from "../js/ws-client.js";
import { normalizar } from "../js/hand-tracker.js";
import { CONFIG } from "../js/config.js";

const evento = (extra = {}) => ({
  tipo: "movimiento_individual", id_vehiculo: 2, comando: "ADELANTE", codigo: 1,
  marca_temporal: "2026-12-11T10:00:00.000+00:00", datos: { origen: "WEB_CV" }, ...extra,
});

test("evento válido del contrato", () => {
  const e = validarEvento(JSON.stringify(evento()), 2);
  assert.equal(e.tipo, "movimiento_individual");
  assert.equal(e.codigo, 1);
  assert.equal(e.comando, "ADELANTE");
});

test("eventos de otra unidad, tipo desconocido o JSON roto se descartan", () => {
  assert.equal(validarEvento(JSON.stringify(evento({ id_vehiculo: 3 })), 2), null);
  assert.equal(validarEvento(JSON.stringify(evento({ tipo: "inventado" })), 2), null);
  assert.equal(validarEvento("{no json", 2), null);
  assert.equal(validarEvento("null", 2), null);
});

test("campos con tipo incorrecto se normalizan a null", () => {
  const e = validarEvento(evento({ codigo: "1", comando: 5, datos: "x" }), 2);
  assert.equal(e.codigo, null);
  assert.equal(e.comando, null);
  assert.equal(e.datos, null);
});

test("los tipos coinciden con TipoEvento del backend", () => {
  for (const t of ["estado_actual", "movimiento_individual", "conexion_actualizada", "detener", "pong", "error", "acceso_finalizado"]) {
    assert.ok(TIPOS_EVENTO.has(t), t);
  }
});

test("espera de reconexión creciente con tope", () => {
  const esperas = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => esperaReintento(i));
  assert.deepEqual(esperas, [1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
  assert.equal(CONFIG.WS_MAX_REINTENTOS, 8);
});

test("normalizar: traduce lateralidad y acepta handednesses (obsoleto)", () => {
  const puntos = Array.from({ length: 21 }, (_, i) => ({ x: i / 21, y: 0.5, z: 0, visibility: 0 }));
  const r1 = normalizar({ landmarks: [puntos], handedness: [[{ categoryName: "Left", score: 0.93 }]] });
  assert.equal(r1[0].lateralidad, "Izquierda");
  assert.equal(r1[0].confianza, 0.93);
  assert.equal(r1[0].puntos.length, 21);
  assert.deepEqual(Object.keys(r1[0].puntos[0]), ["x", "y", "z"]);
  const r2 = normalizar({ landmarks: [puntos], handednesses: [[{ categoryName: "Right", score: 0.8 }]] });
  assert.equal(r2[0].lateralidad, "Derecha");
  assert.deepEqual(normalizar(undefined), []);
});

test("configuración pública sin secretos", () => {
  const texto = JSON.stringify(CONFIG);
  assert.ok(!/ses_|inv_|dev_|wst_|password|AKIA/i.test(texto));
  assert.equal(CONFIG.ORIGEN, "WEB_CV");
  assert.match(CONFIG.ORIGEN, /^[A-Z][A-Z0-9_]+$/);
  assert.ok(CONFIG.API_BASE_URL.startsWith("https://"));
});
