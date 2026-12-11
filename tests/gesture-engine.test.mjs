// Pruebas unitarias del motor de gestos con landmarks SINTÉTICOS (node --test, sin dependencias).
import { test } from "node:test";
import assert from "node:assert/strict";
import { MotorGestos, angulo, inclinacion, tamanoPalma, aVistaUsuario, TABLA_GESTOS } from "../js/gesture-engine.js";
import { crearMano, POSTURAS, izquierdaInclinada } from "../js/manos-sinteticas.js";

const A = 16 / 9;
const motorCalibrado = (opciones) => {
  const m = new MotorGestos(opciones);
  assert.equal(m.calibrar([izquierdaInclinada(0, 0)], A).ok, true);
  return m;
};
const leer = (m, manos) => m.interpretar(manos, A);
const mano = (nombre, extra = {}) => crearMano({ ...POSTURAS[nombre], aspecto: A, ...extra });

test("geometría: ángulo recto, colineal y degenerado", () => {
  assert.equal(Math.round(angulo({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 })), 90);
  assert.equal(Math.round(angulo({ x: -1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })), 180);
  assert.equal(angulo({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 }), 180);
});

test("geometría: la inclinación sintética se recupera en grados", () => {
  for (const [g, a] of [[0, 0], [30, 0], [-40, 0], [0, 30], [0, -30]]) {
    const pts = aVistaUsuario(izquierdaInclinada(g, a).puntos, A);
    const i = inclinacion(pts);
    assert.ok(Math.abs(i.giro - g) < 1, `giro ${i.giro} ≠ ${g}`);
    assert.ok(Math.abs(i.avance - a) < 1, `avance ${i.avance} ≠ ${a}`);
  }
});

test("geometría: el tamaño de palma no depende de la relación de aspecto", () => {
  const p1 = tamanoPalma(aVistaUsuario(crearMano({ aspecto: 4 / 3 }).puntos, 4 / 3));
  const p2 = tamanoPalma(aVistaUsuario(crearMano({ aspecto: 16 / 9 }).puntos, 16 / 9));
  assert.ok(Math.abs(p1 - p2) < 1e-9);
});

test("espejo: el giro a la derecha de la persona se mide positivo con y sin espejo", () => {
  const conEspejo = crearMano({ ...POSTURAS.izquierda_abierta, giro: 30, espejo: true });
  const sinEspejo = crearMano({ ...POSTURAS.izquierda_abierta, giro: 30, espejo: false });
  assert.ok(inclinacion(aVistaUsuario(conEspejo.puntos, A, true)).giro > 25);
  assert.ok(inclinacion(aVistaUsuario(sinEspejo.puntos, A, false)).giro > 25);
});

test("calibración: exige una sola mano izquierda abierta", () => {
  const m = new MotorGestos();
  assert.equal(m.calibrar([], A).ok, false);
  assert.equal(m.calibrar([mano("derecha_abierta")], A).ok, false);
  assert.equal(m.calibrar([mano("izquierda_puno")], A).ok, false);
  assert.equal(m.calibrado, false);
  assert.equal(m.calibrar([izquierdaInclinada(10, 5)], A).ok, true);
  assert.equal(m.calibrado, true);
});

test("sin calibrar, la mano izquierda abierta no propone movimiento", () => {
  const r = leer(new MotorGestos(), [izquierdaInclinada(40, 0)]);
  assert.equal(r.comando, null);
  assert.equal(r.manos[0].gesto, "SIN_CALIBRAR");
});

test("mano izquierda: cuatro inclinaciones → cuatro comandos de desplazamiento", () => {
  const casos = [[[0, 35], "ADELANTE"], [[0, -35], "ATRAS"], [[-35, 0], "GIRAR_IZQUIERDA"], [[35, 0], "GIRAR_DERECHA"]];
  for (const [[g, a], esperado] of casos) {
    const r = leer(motorCalibrado(), [izquierdaInclinada(g, a)]);
    assert.equal(r.tipo, "MOVIMIENTO", `${g},${a}`);
    assert.equal(r.comando, esperado);
  }
});

test("calibración: los ángulos se miden respecto al centro calibrado", () => {
  const m = new MotorGestos();
  m.calibrar([izquierdaInclinada(20, 0)], A);          // la persona sostiene la mano algo inclinada
  assert.equal(leer(m, [izquierdaInclinada(20, 0)]).tipo, "NEUTRO");
  assert.equal(leer(m, [izquierdaInclinada(30, 0)]).tipo, "NEUTRO");   // solo 10° respecto al centro
  assert.equal(leer(m, [izquierdaInclinada(50, 0)]).comando, "GIRAR_DERECHA");
});

test("zona muerta: inclinaciones pequeñas son neutras", () => {
  const m = motorCalibrado();
  for (const [g, a] of [[10, 0], [-15, 0], [0, 12], [8, -8]]) assert.equal(leer(m, [izquierdaInclinada(g, a)]).tipo, "NEUTRO");
});

test("histéresis: activa en 25°, se mantiene en 20°, se libera bajo 15°", () => {
  const m = motorCalibrado();
  assert.equal(leer(m, [izquierdaInclinada(20, 0)]).tipo, "NEUTRO");            // aún no activa
  assert.equal(leer(m, [izquierdaInclinada(27, 0)]).comando, "GIRAR_DERECHA");   // activa
  assert.equal(leer(m, [izquierdaInclinada(20, 0)]).comando, "GIRAR_DERECHA");   // se mantiene
  assert.equal(leer(m, [izquierdaInclinada(16, 0)]).comando, "GIRAR_DERECHA");
  assert.equal(leer(m, [izquierdaInclinada(12, 0)]).tipo, "NEUTRO");             // se libera
  assert.equal(leer(m, [izquierdaInclinada(20, 0)]).tipo, "NEUTRO");             // hay que volver a 25°
});

test("histéresis: se reinicia al perder la mano", () => {
  const m = motorCalibrado();
  assert.equal(leer(m, [izquierdaInclinada(27, 0)]).comando, "GIRAR_DERECHA");
  leer(m, []);
  assert.equal(leer(m, [izquierdaInclinada(20, 0)]).tipo, "NEUTRO");
});

test("dos ejes parecidos → AMBIGUO; un eje dominante gana", () => {
  const m = motorCalibrado();
  assert.equal(leer(m, [izquierdaInclinada(32, 30)]).tipo, "AMBIGUO");
  m.reiniciar();
  assert.equal(leer(m, [izquierdaInclinada(55, 26)]).comando, "GIRAR_DERECHA");
  m.reiniciar();
  assert.equal(leer(m, [izquierdaInclinada(26, 55)]).comando, "ADELANTE");
});

test("modo altura: subir/bajar la mano respecto al centro", () => {
  const m = new MotorGestos({ modoAvance: "altura" });
  const base = { ...POSTURAS.izquierda_abierta, aspecto: A };
  m.calibrar([crearMano({ ...base, centro: { x: 0.3, y: 0.6 } })], A);
  assert.equal(leer(m, [crearMano({ ...base, centro: { x: 0.3, y: 0.6 } })]).tipo, "NEUTRO");
  assert.equal(leer(m, [crearMano({ ...base, centro: { x: 0.3, y: 0.35 } })]).comando, "ADELANTE");
  m.reiniciar();
  assert.equal(leer(m, [crearMano({ ...base, centro: { x: 0.3, y: 0.85 } })]).comando, "ATRAS");
});

test("mano izquierda en puño es neutra", () => {
  const r = leer(motorCalibrado(), [mano("izquierda_puno")]);
  assert.equal(r.tipo, "NEUTRO");
  assert.equal(r.manos[0].gesto, "PUNO");
});

test("mano derecha: cada postura produce su mecanismo", () => {
  const casos = {
    derecha_indice: ["MOVIMIENTO", "SUBIR_BRAZO"],
    derecha_v: ["MOVIMIENTO", "BAJAR_BRAZO"],
    derecha_pulgar_izq: ["MOVIMIENTO", "GIRAR_CABINA_IZQUIERDA"],
    derecha_pulgar_der: ["MOVIMIENTO", "GIRAR_CABINA_DERECHA"],
    derecha_pinza: ["PULSO", "LUZ"],
    derecha_abierta: ["NEUTRO", null],
    derecha_puno: ["NEUTRO", null],
  };
  for (const [nombre, [tipo, comando]] of Object.entries(casos)) {
    const r = leer(new MotorGestos(), [mano(nombre)]);
    assert.equal(r.tipo, tipo, nombre);
    assert.equal(r.comando, comando, nombre);
  }
});

test("mano derecha: los mecanismos no requieren calibración", () => {
  assert.equal(leer(new MotorGestos(), [mano("derecha_indice")]).comando, "SUBIR_BRAZO");
});

test("mano derecha: posturas fuera de la tabla son AMBIGUO", () => {
  // índice + meñique (sin medio): no está en la tabla
  const r = leer(new MotorGestos(), [crearMano({ lado: "Derecha", aspecto: A, dedos: { indice: true, menique: true }, pulgar: "doblado" })]);
  assert.equal(r.tipo, "AMBIGUO");
});

test("ambos puños → PARO inmediato con DETENER", () => {
  const r = leer(motorCalibrado(), [mano("izquierda_puno"), mano("derecha_puno")]);
  assert.equal(r.tipo, "PARO");
  assert.equal(r.comando, TABLA_GESTOS.paro);
});

test("movimiento + mecanismo a la vez → CONFLICTO con DETENER", () => {
  const r = leer(motorCalibrado(), [izquierdaInclinada(0, 35), mano("derecha_indice")]);
  assert.equal(r.tipo, "CONFLICTO");
  assert.equal(r.comando, "DETENER");
});

test("izquierda neutra + mecanismo derecho → mecanismo", () => {
  const r = leer(motorCalibrado(), [izquierdaInclinada(0, 0), mano("derecha_v")]);
  assert.equal(r.comando, "BAJAR_BRAZO");
});

test("izquierda moviendo + derecha abierta → movimiento", () => {
  const r = leer(motorCalibrado(), [izquierdaInclinada(-35, 0), mano("derecha_abierta")]);
  assert.equal(r.comando, "GIRAR_IZQUIERDA");
});

test("sin manos y manos con la misma lateralidad", () => {
  assert.equal(leer(new MotorGestos(), []).tipo, "SIN_MANOS");
  assert.equal(leer(new MotorGestos(), [mano("derecha_indice"), mano("derecha_v")]).tipo, "AMBIGUO");
});

test("landmarks incompletos se ignoran", () => {
  const rota = { lateralidad: "Derecha", confianza: 0.9, puntos: [{ x: 0, y: 0, z: 0 }] };
  assert.equal(leer(new MotorGestos(), [rota]).tipo, "SIN_MANOS");
});

/** Mano derecha con el pulgar (4) a `d` palmas de la punta del índice (8), en el eje x. */
function pinzaA(d) {
  const m = mano("derecha_pinza");
  const pts = aVistaUsuario(m.puntos, A);
  const palma = tamanoPalma(pts);
  const p8 = m.puntos[8];
  m.puntos[4] = { x: p8.x + (d * palma) / A, y: p8.y, z: p8.z };   // en crudo: x/aspecto
  return m;
}

test("pinza con histéresis: entra < 0.22 palmas y sale > 0.32", () => {
  const m = new MotorGestos();
  assert.notEqual(leer(m, [pinzaA(0.27)]).comando, "LUZ");    // zona intermedia sin pinza previa: no entra
  assert.equal(leer(m, [pinzaA(0.15)]).comando, "LUZ");       // entra
  assert.equal(leer(m, [pinzaA(0.27)]).comando, "LUZ");       // zona intermedia: se mantiene
  assert.notEqual(leer(m, [pinzaA(0.40)]).comando, "LUZ");    // sale
});

test("puntuación heurística acotada a [0, 1]", () => {
  const r = leer(motorCalibrado(), [izquierdaInclinada(0, 80), mano("derecha_abierta")]);
  for (const l of r.manos) assert.ok(l.puntuacionHeuristica >= 0 && l.puntuacionHeuristica <= 1);
});
