/**
 * Orientación del avatar (portado de Webgeons: core/avatar/facingYaw.js + el
 * suavizado de PSXAvatarManager). El avatar mira hacia donde se mueve, sin
 * importar la cámara: yaw = ángulo_de_cámara + atan2(-x, z), con x = derecha
 * y z = adelante en el marco de la cámara. Aquí los modelos miran a -Z con
 * yaw 0 y la cámara de seguimiento (camera.js) tiene su propio `yaw`, así que
 * la fórmula queda yaw_modelo = yaw_cámara + atan2(-x, adelante).
 *
 * Con x = +1 (D / derecha) el modelo mira a la derecha de la pantalla; con
 * adelante = -1 (S) mira a la cámara. No hay strafing ni moonwalk: el cuerpo
 * gira primero y el avance se frena un poco mientras el giro es grande.
 */

/** Ejes de entrada → yaw del modelo. `ax` = derecha(+), `az` = hacia atrás(+) como en input.axis(). */
export function facingYaw(camYaw, ax, az) {
  if (!ax && !az) return null;
  return camYaw + Math.atan2(-ax, -az);
}

/** Diferencia angular más corta a→b en (-π, π]. */
export function angleDiff(a, b) {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}

/**
 * Gira `cur` hacia `target` con suavizado exponencial independiente de los FPS.
 * Devuelve { yaw, err } (err = lo que falta, en rad, antes de girar).
 */
export function turnToward(cur, target, dt, rate = 11) {
  const err = angleDiff(cur, target);
  const k = 1 - Math.exp(-rate * Math.min(Math.max(dt, 0), 0.1));
  return { yaw: cur + err * k, err };
}

/** Factor de avance según el error de giro: 1 alineado, 0.55 de espaldas (evita el moonwalk). */
export function alignSpeed(err) {
  return 0.55 + 0.45 * (Math.cos(err) * 0.5 + 0.5);
}
