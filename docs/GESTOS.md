# Gestos, geometría y umbrales

Todo el cálculo está en `js/gesture-engine.js`, sin DOM ni red, y se prueba con landmarks sintéticos.

## Coordenadas

- MediaPipe recibe la imagen **sin espejo**. Por eso su `handedness` corresponde a las manos reales de
  la persona («Left» = mano izquierda). El video se refleja solo con CSS para que se vea como un espejo.
- El motor convierte los puntos a la **vista de la persona**: `x' = (1 − x) · aspecto`, `y' = y`,
  `z' = z · aspecto`. Así «derecha» es la derecha de la persona y los ángulos no se deforman por la
  relación de aspecto de la cámara.
- Tamaño de palma = distancia 3D entre la muñeca (0) y la base del dedo medio (9). Las distancias se
  expresan en «palmas», así no dependen de lo cerca que esté la mano.

## Mano izquierda: desplazamiento

1. **Calibración**: con la mano izquierda abierta en posición cómoda se pulsa *Calibrar*. Se guarda el
   centro (inclinación lateral, inclinación hacia la cámara y altura).
2. Vector muñeca (0) → base del medio (9):
   - **Giro** = `atan2(dx, −dy)`: positivo si la mano se inclina hacia la derecha de la persona.
   - **Avance** = `atan2(−dz, √(dx² + dy²))`: positivo si los dedos se inclinan hacia la cámara.
3. Se restan los valores calibrados y se aplica **zona muerta + histéresis**:

| Eje | Activa en | Se libera bajo | Zona muerta |
|---|---|---|---|
| Giro | 25° | 15° | < 15° respecto al centro |
| Avance (inclinación) | 25° | 15° | < 15° |
| Avance (modo altura) | 0.9 palmas | 0.6 palmas | < 0.6 palmas |

4. Si los dos ejes superan su umbral, uno debe ser **1.5 veces** mayor que el otro (relativo a su umbral);
   si no, el gesto es **AMBIGUO** (y, sostenido 200 ms, produce DETENER).
5. Puño izquierdo = neutro. Mano a medio cerrar (1–2 dedos extendidos) = ambiguo. Sin calibrar = neutro.

## Mano derecha: mecanismos

Estado de cada dedo por el ángulo en la articulación PIP (180° = recto), con histéresis:

| Dedo | Extendido si ≥ | Doblado si < |
|---|---|---|
| Índice, medio, anular, meñique | 160° | 130° |
| Pulgar (ángulo en IP) | 150° | 125° (además, punta a ≥ 0.55 palmas de la base del índice) |

| Postura | Condición | Comando |
|---|---|---|
| Pinza | punta pulgar (4) – punta índice (8) < 0.22 palmas (sale > 0.32); medio, anular y meñique doblados | `LUZ` (pulso) |
| Índice | solo índice extendido, pulgar doblado | `SUBIR_BRAZO` |
| V | índice y medio extendidos, pulgar doblado | `BAJAR_BRAZO` |
| Pulgar lateral | solo pulgar; desplazamiento lateral de la punta ≥ 0.35 palmas | `GIRAR_CABINA_IZQUIERDA` / `_DERECHA` |
| Abierta / puño | 4 dedos extendidos / ninguno y pulgar doblado | neutro |
| Otra | cualquier otra combinación (p. ej. pulgar vertical) | ambiguo |

## Combinación de ambas manos (prioridad de arriba hacia abajo)

1. Dos puños → **PARO** (DETENER inmediato).
2. Dos manos con la misma lateralidad, o alguna ambigua → **AMBIGUO**.
3. Movimiento izquierdo y mecanismo derecho a la vez → **CONFLICTO** (DETENER inmediato).
4. Solo uno activo → ese comando. Ninguno → **NEUTRO**. Sin manos → **SIN_MANOS**.

## Puntuaciones que se muestran

- **Lateralidad %**: confianza del modelo al clasificar izquierda/derecha.
- **Heurística (0–1)**: qué tan claro es el gesto respecto a los umbrales. **No** es una probabilidad.

## Ajustes desde la página

En *Ajustes de sensibilidad*: tiempo de estabilidad (250 ms), tiempo de pérdida (200 ms), umbral de
giro y de avance (la liberación queda 10° por debajo) y el modo de avance (inclinación o altura).
Los demás umbrales están en `UMBRALES_DEFECTO` de `gesture-engine.js`.
