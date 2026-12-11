// Fábrica de manos SINTÉTICAS (21 landmarks con la misma convención que MediaPipe).
// La usan las pruebas unitarias y el modo ?simulador=1 para probar todo sin cámara.
// Se construye la mano en la vista del usuario (espejo, unidades de alto de imagen) y se convierte
// a coordenadas de cámara SIN espejo, que es lo que entrega MediaPipe.

const rad = (g) => (g * Math.PI) / 180;
const sumar = (a, ...vs) => vs.reduce((p, [v, k]) => ({ x: p.x + v.x * k, y: p.y + v.y * k, z: p.z + v.z * k }), a);

/**
 * @param {{
 *   lado?: "Izquierda"|"Derecha", centro?: {x:number,y:number}, palma?: number, aspecto?: number,
 *   giro?: number, avance?: number,
 *   dedos?: {indice?: boolean, medio?: boolean, anular?: boolean, menique?: boolean},
 *   pulgar?: "doblado"|"extendido"|"izquierda"|"derecha"|"pinza", confianza?: number, espejo?: boolean
 * }} o
 */
export function crearMano({
  lado = "Derecha", centro = { x: 0.5, y: 0.75 }, palma = 0.22, aspecto = 16 / 9,
  giro = 0, avance = 0, dedos = {}, pulgar = "extendido", confianza = 0.97, espejo = true,
} = {}) {
  const S = palma;
  const g = rad(giro);
  const a = rad(avance);
  // d: dirección muñeca→dedos; l: lateral hacia la derecha de la persona; n: hacia la cámara.
  const d = { x: Math.sin(g) * Math.cos(a), y: -Math.cos(g) * Math.cos(a), z: -Math.sin(a) };
  const l = { x: Math.cos(g), y: Math.sin(g), z: 0 };
  const n = { x: 0, y: 0, z: -1 };                    // hacia la cámara (z negativo)
  const ladoPulgar = lado === "Derecha" ? -1 : 1;      // en espejo: el pulgar derecho apunta a la izquierda
  const C = { x: centro.x * aspecto, y: centro.y, z: 0 };

  const pts = new Array(21);
  pts[0] = C;
  const base = { indice: [5, 0.95, 0.30], medio: [9, 1.0, 0], anular: [13, 0.92, -0.25], menique: [17, 0.82, -0.48] };
  const largos = { indice: 1, medio: 1.08, anular: 1, menique: 0.8 };
  for (const [nombre, [i, largo, lat]] of Object.entries(base)) {
    const mcp = sumar(C, [d, largo * S], [l, lat * ladoPulgar * S]);
    pts[i] = mcp;
    const k = largos[nombre] * S;
    if (dedos[nombre]) {
      pts[i + 1] = sumar(mcp, [d, 0.4 * k]);
      pts[i + 2] = sumar(pts[i + 1], [d, 0.25 * k]);
      pts[i + 3] = sumar(pts[i + 2], [d, 0.22 * k]);
    } else {
      pts[i + 1] = sumar(mcp, [d, 0.35 * k]);
      pts[i + 2] = sumar(pts[i + 1], [d, -0.1 * k], [n, 0.12 * k]);
      pts[i + 3] = sumar(pts[i + 1], [d, -0.25 * k], [n, 0.15 * k]);
    }
  }

  pts[1] = sumar(C, [d, 0.25 * S], [l, 0.25 * ladoPulgar * S]);
  pts[2] = sumar(pts[1], [d, 0.15 * S], [l, 0.2 * ladoPulgar * S]);
  if (pulgar === "pinza") {
    const punta = pts[8];
    pts[4] = sumar(punta, [l, 0.03 * ladoPulgar * S]);
    pts[3] = { x: (pts[2].x + pts[4].x) / 2 + l.x * 0.05 * ladoPulgar * S, y: (pts[2].y + pts[4].y) / 2, z: (pts[2].z + pts[4].z) / 2 };
  } else if (pulgar === "doblado") {
    pts[3] = sumar(pts[2], [d, 0.15 * S], [l, -0.05 * ladoPulgar * S]);
    pts[4] = sumar(pts[3], [l, -0.22 * ladoPulgar * S], [n, 0.1 * S]);
  } else {
    // extendido (hacia afuera de la palma) o apuntando a la izquierda/derecha de la persona
    const dir = pulgar === "derecha" ? 1 : pulgar === "izquierda" ? -1 : ladoPulgar;
    pts[3] = sumar(pts[2], [l, 0.25 * dir * S]);
    pts[4] = sumar(pts[3], [l, 0.22 * dir * S]);
  }

  const crudos = pts.map((p) => ({
    x: espejo ? 1 - p.x / aspecto : p.x / aspecto,
    y: p.y,
    z: p.z / aspecto,
  }));
  return { lateralidad: lado, confianza, puntos: crudos };
}

/** Posturas con nombre para el simulador y las pruebas. */
export const POSTURAS = Object.freeze({
  izquierda_abierta: { lado: "Izquierda", centro: { x: 0.3, y: 0.7 }, dedos: { indice: true, medio: true, anular: true, menique: true } },
  izquierda_puno: { lado: "Izquierda", centro: { x: 0.3, y: 0.7 }, dedos: {}, pulgar: "doblado" },
  derecha_abierta: { lado: "Derecha", centro: { x: 0.7, y: 0.7 }, dedos: { indice: true, medio: true, anular: true, menique: true } },
  derecha_puno: { lado: "Derecha", centro: { x: 0.7, y: 0.7 }, dedos: {}, pulgar: "doblado" },
  derecha_indice: { lado: "Derecha", centro: { x: 0.7, y: 0.7 }, dedos: { indice: true }, pulgar: "doblado" },
  derecha_v: { lado: "Derecha", centro: { x: 0.7, y: 0.7 }, dedos: { indice: true, medio: true }, pulgar: "doblado" },
  derecha_pulgar_izq: { lado: "Derecha", centro: { x: 0.7, y: 0.7 }, dedos: {}, pulgar: "izquierda" },
  derecha_pulgar_der: { lado: "Derecha", centro: { x: 0.7, y: 0.7 }, dedos: {}, pulgar: "derecha" },
  derecha_pinza: { lado: "Derecha", centro: { x: 0.7, y: 0.7 }, dedos: { indice: true }, pulgar: "pinza" },
});

/** Mano izquierda abierta inclinada (grados respecto a la vertical / hacia la cámara). */
export function izquierdaInclinada(giro = 0, avance = 0) {
  return crearMano({ ...POSTURAS.izquierda_abierta, giro, avance });
}
