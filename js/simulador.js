// Modo simulador (?simulador=1): sustituye cámara + MediaPipe por manos SINTÉTICAS controladas con
// selectores. Sirve para probar el control, los tiempos y la integración REST/WSS sin cámara.
// Solo se activa con el parámetro en la URL y se indica claramente en pantalla.
import { crearMano, POSTURAS } from "./manos-sinteticas.js";

export class FuenteSimulada {
  #izq = "ninguna";
  #der = "ninguna";
  #giro = 0;
  #avance = 0;
  #aspecto = 4 / 3;

  get aspecto() { return this.#aspecto; }

  configurar({ izq, der, giro, avance } = {}) {
    if (izq !== undefined) this.#izq = izq;
    if (der !== undefined) this.#der = der;
    if (giro !== undefined) this.#giro = Number(giro) || 0;
    if (avance !== undefined) this.#avance = Number(avance) || 0;
  }

  manos() {
    const lista = [];
    if (this.#izq !== "ninguna") {
      const base = this.#izq === "puno" ? POSTURAS.izquierda_puno : POSTURAS.izquierda_abierta;
      lista.push(crearMano({ ...base, aspecto: this.#aspecto, giro: this.#izq === "puno" ? 0 : this.#giro, avance: this.#izq === "puno" ? 0 : this.#avance }));
    }
    if (this.#der !== "ninguna") {
      const base = POSTURAS[`derecha_${this.#der}`];
      if (base) lista.push(crearMano({ ...base, aspecto: this.#aspecto }));
    }
    return lista;
  }
}
