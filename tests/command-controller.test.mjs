// Pruebas del control seguro con reloj inyectado (sin esperas reales).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ControladorComandos, CanalComandos, PARO } from "../js/command-controller.js";

const mov = (comando) => ({ tipo: "MOVIMIENTO", comando, motivo: "prueba" });
const pulso = (comando) => ({ tipo: "PULSO", comando, motivo: "prueba" });
const NEUTRO = { tipo: "NEUTRO", comando: null, motivo: "neutro" };
const SIN = { tipo: "SIN_MANOS", comando: null, motivo: "sin manos" };
const AMB = { tipo: "AMBIGUO", comando: null, motivo: "ambiguo" };
const PUNOS = { tipo: "PARO", comando: PARO, motivo: "ambos puños" };
const CONF = { tipo: "CONFLICTO", comando: PARO, motivo: "conflicto" };

/** Alimenta la misma propuesta cada 33 ms (≈30 fps) y devuelve los pedidos emitidos. */
function alimentar(c, propuesta, desde, hasta, paso = 33) {
  const pedidos = [];
  for (let t = desde; t <= hasta; t += paso) {
    const p = c.actualizar(propuesta, t);
    if (p) pedidos.push({ t, ...p });
  }
  return pedidos;
}
const armado = () => { const c = new ControladorComandos(); c.armar(); return c; };

test("inicia desarmado y desarmado no pide nada", () => {
  const c = new ControladorComandos();
  assert.equal(c.armado, false);
  assert.deepEqual(alimentar(c, mov("ADELANTE"), 0, 1000), []);
  assert.deepEqual(alimentar(c, PUNOS, 1000, 1100), []);
});

test("un gesto se pide solo tras 250 ms estables, una sola vez", () => {
  const c = armado();
  const p = alimentar(c, mov("ADELANTE"), 0, 2000);
  assert.equal(p.length, 1);
  assert.equal(p[0].comando, "ADELANTE");
  assert.ok(p[0].t >= 250 && p[0].t < 300, `t=${p[0].t}`);
});

test("un gesto que parpadea antes de 250 ms no se pide", () => {
  const c = armado();
  let t = 0;
  for (let i = 0; i < 20; i++) {
    for (const x of alimentar(c, mov("ADELANTE"), t, t + 200)) assert.fail(`pidió ${x.comando}`);
    t += 233;
    for (const x of alimentar(c, mov("ATRAS"), t, t + 200)) assert.fail(`pidió ${x.comando}`);
    t += 233;
  }
});

test("cambio de movimiento: solo un movimiento activo, se pide el nuevo al estabilizarse", () => {
  const c = armado();
  alimentar(c, mov("ADELANTE"), 0, 500);
  const p = alimentar(c, mov("GIRAR_DERECHA"), 533, 1500);
  assert.deepEqual(p.map((x) => x.comando), ["GIRAR_DERECHA"]);
  assert.equal(c.activo, "GIRAR_DERECHA");
});

test("neutro estable con movimiento activo → DETENER; neutro sin movimiento no pide", () => {
  const c = armado();
  assert.deepEqual(alimentar(c, NEUTRO, 0, 1000), []);
  alimentar(c, mov("ATRAS"), 1033, 1500);
  const p = alimentar(c, NEUTRO, 1533, 2500);
  assert.deepEqual(p.map((x) => x.comando), [PARO]);
});

test("pérdida de seguimiento ≥ 200 ms con movimiento activo → DETENER", () => {
  const c = armado();
  alimentar(c, mov("ADELANTE"), 0, 400);
  const p = alimentar(c, SIN, 433, 1500);
  assert.equal(p.length, 1);
  assert.equal(p[0].comando, PARO);
  assert.ok(p[0].t - 433 >= 200 && p[0].t - 433 < 250, `a los ${p[0].t - 433} ms`);
});

test("pérdida breve (< 200 ms) no detiene ni reinicia el movimiento", () => {
  const c = armado();
  alimentar(c, mov("ADELANTE"), 0, 400);
  assert.deepEqual(alimentar(c, SIN, 433, 600), []);
  assert.deepEqual(alimentar(c, mov("ADELANTE"), 633, 1500), []);   // ya estaba activo: no se repite
  assert.equal(c.activo, "ADELANTE");
});

test("gesto ambiguo sostenido → DETENER", () => {
  const c = armado();
  alimentar(c, mov("GIRAR_IZQUIERDA"), 0, 400);
  assert.deepEqual(alimentar(c, AMB, 433, 1000).map((x) => x.comando), [PARO]);
});

test("ambos puños → DETENER inmediato (mismo fotograma), sin repetir", () => {
  const c = armado();
  alimentar(c, mov("ADELANTE"), 0, 400);
  const p = alimentar(c, PUNOS, 433, 1500);
  assert.equal(p.length, 1);
  assert.equal(p[0].t, 433);
  assert.equal(p[0].comando, PARO);
});

test("ambos puños sin movimiento activo también pide DETENER (prioridad)", () => {
  const c = armado();
  const p = alimentar(c, PUNOS, 0, 100);
  assert.deepEqual(p.map((x) => x.comando), [PARO]);
});

test("conflicto entre manos → DETENER inmediato", () => {
  const c = armado();
  alimentar(c, mov("ADELANTE"), 0, 400);
  const p = alimentar(c, CONF, 433, 600);
  assert.deepEqual(p.map((x) => [x.t, x.comando]), [[433, PARO]]);
});

test("tras un paro, el mismo movimiento se puede volver a pedir", () => {
  const c = armado();
  alimentar(c, mov("ADELANTE"), 0, 400);
  alimentar(c, PUNOS, 433, 500);
  const p = alimentar(c, mov("ADELANTE"), 533, 1200);
  assert.deepEqual(p.map((x) => x.comando), ["ADELANTE"]);
});

test("pulso (LUZ): una vez por gesto, sin cambiar el movimiento activo", () => {
  const c = armado();
  assert.deepEqual(alimentar(c, pulso("LUZ"), 0, 2000).map((x) => x.comando), ["LUZ"]);
  assert.equal(c.activo, null);
  alimentar(c, NEUTRO, 2033, 2500);
  assert.deepEqual(alimentar(c, pulso("LUZ"), 2533, 3500).map((x) => x.comando), ["LUZ"]);
});

test("botón DETENER: siempre pide, aun desarmado", () => {
  const c = new ControladorComandos();
  assert.deepEqual(c.paroManual(), { comando: PARO, motivo: "Botón DETENER" });
});

test("desarmar con movimiento activo pide DETENER; sin movimiento no pide", () => {
  const c = armado();
  assert.equal(c.desarmar("x"), null);
  c.armar();
  alimentar(c, mov("SUBIR_BRAZO"), 0, 400);
  assert.equal(c.desarmar("cámara cerrada").comando, PARO);
  assert.equal(c.armado, false);
  assert.deepEqual(alimentar(c, mov("SUBIR_BRAZO"), 433, 1500), []);
});

test("armar de nuevo no reproduce el último comando", () => {
  const c = armado();
  alimentar(c, mov("ADELANTE"), 0, 400);
  c.desarmar("reconexión");
  c.armar();
  assert.equal(c.activo, null);
  assert.deepEqual(alimentar(c, NEUTRO, 433, 1500), []);   // nada que repetir
});

test("tiempos ajustables", () => {
  const c = new ControladorComandos({ estableMs: 500, perdidaMs: 400 });
  c.armar();
  const p = alimentar(c, mov("ADELANTE"), 0, 1000);
  assert.ok(p[0].t >= 500);
  const q = alimentar(c, SIN, 1033, 2000);
  assert.ok(q[0].t - 1033 >= 400);
});

test("progreso hacia la confirmación entre 0 y 1", () => {
  const c = armado();
  c.actualizar(mov("ATRAS"), 0);
  c.actualizar(mov("ATRAS"), 125);
  assert.equal(c.progreso(125), 0.5);
  assert.equal(c.progreso(1000), 1);
});

// ------------------------------------------------------------------ canal
const diferido = () => { let ok; const p = new Promise((r) => { ok = r; }); return { p, ok }; };

test("canal: una sola solicitud en vuelo; la última pendiente gana", async () => {
  const enviados = [];
  const bloqueos = [];
  const canal = new CanalComandos({ enviar: (x) => { enviados.push(x.comando); const d = diferido(); bloqueos.push(d); return d.p; } });
  canal.solicitar({ comando: "ADELANTE" });
  canal.solicitar({ comando: "ATRAS" });
  canal.solicitar({ comando: "GIRAR_DERECHA" });
  assert.deepEqual(enviados, ["ADELANTE"]);
  bloqueos[0].ok();
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(enviados, ["ADELANTE", "GIRAR_DERECHA"]);
  bloqueos[1].ok();
  await canal.esperarLibre();
});

test("canal: DETENER pendiente no lo reemplaza un movimiento", async () => {
  const enviados = [];
  const bloqueos = [];
  const canal = new CanalComandos({ enviar: (x) => { enviados.push(x.comando); const d = diferido(); bloqueos.push(d); return d.p; } });
  canal.solicitar({ comando: "ADELANTE" });
  canal.solicitar({ comando: PARO });
  canal.solicitar({ comando: "ATRAS" });
  bloqueos[0].ok();
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(enviados, ["ADELANTE", PARO]);
  bloqueos[1].ok();
  await canal.esperarLibre();
});

test("canal: descartar() evita reproducir lo pendiente; los errores se reportan", async () => {
  const resultados = [];
  const enviados = [];
  let falla = true;
  const canal = new CanalComandos({
    enviar: async (x) => { enviados.push(x.comando); if (falla) { falla = false; throw new Error("HTTP 503"); } return {}; },
    alResultado: (r) => resultados.push(r.ok),
  });
  canal.solicitar({ comando: "ADELANTE" });
  canal.solicitar({ comando: "ATRAS" });
  canal.descartar();
  await canal.esperarLibre();
  assert.deepEqual(enviados, ["ADELANTE"]);
  assert.deepEqual(resultados, [false]);
});
