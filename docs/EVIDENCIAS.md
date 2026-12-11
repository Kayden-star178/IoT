# Evidencias para el PDF

Haz las capturas tú misma con la app desplegada. **Antes de cada captura** revisa que no se vean
contraseñas, tokens (`ses_`, `inv_`, `wst_`), claves `dev_` ni el archivo `.env`.

| # | Captura | Qué debe verse |
|---|---|---|
| 1 | Repositorio de GitHub `cv_IoT` | Estructura de archivos y README (sin `.env`). |
| 2 | Proyecto en Vercel | Despliegue «Ready» y la URL de producción. |
| 3 | Encabezados HTTP (F12 → Network) | `content-security-policy` y `permissions-policy`. |
| 4 | Página recién abierta | Indicadores API/RDS/WSS reales, «Simulación local», «Desarmado». |
| 5 | Permiso de cámara | Diálogo del navegador pidiendo la cámara. |
| 6 | Dos manos detectadas | 21 puntos por mano y etiquetas «Izquierda» / «Derecha». |
| 7 | Calibración | Mensaje «Centro calibrado» en la consola. |
| 8 | Cada gesto (desarmado) | La «Propuesta» para ADELANTE, ATRAS, giros, brazo, cabina y LUZ. |
| 9 | Simulación armada | Líneas `[SIMULACIÓN]` en la consola. |
| 10 | Envío real | Las 4 etapas en verde: gesto, solicitud, HTTP 201, evento WSS. |
| 11 | Postman | El evento `movimiento_individual` recibido en un cliente independiente. |
| 12 | Paros | DETENER por dos puños, por quitar las manos y por la tecla Espacio. |
| 13 | Desconexión | Al apagar la red o el WSS: vuelve a simulación y queda desarmado. |
| 14 | Pruebas unitarias | Salida de `npm test` con todas aprobadas. |
| 15 | Móvil | La página en un teléfono o en el modo responsivo de Chrome. |

Termina el PDF con una conclusión breve: qué funciona, qué limita la precisión (luz, lateralidad,
profundidad) y que el evento WSS **no** es confirmación de movimiento físico.
