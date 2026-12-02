/**
 * Teclado (adaptado de Webgeons InputManager, reducido): WASD / flechas para mover.
 * ESPACIO (y el botón naranja táctil) es un solo botón de acción:
 *   toque corto  (< holdMs)  → SALTA (o aletea en las etapas de aves)
 *   mantener     (≥ holdMs)  → CORRE / impulso mientras se mueve
 * Shift o K también corren (sin esperar). Enter / Espacio cierran tarjetas.
 * El joystick táctil entra por setStick; el botón de acción por actPress / actRelease.
 * El juego da `setGate(fn)`: solo cuenta una pulsación que empezó con el juego en marcha
 * (así el Espacio que cierra una tarjeta no salta de rebote).
 */
const MOVE = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0]
};
const RUN = new Set(['ShiftLeft', 'ShiftRight', 'KeyK']);
const ACT = new Set(['Space', 'KeyJ']);
const CONFIRM = new Set(['Enter', 'Space', 'NumpadEnter']);
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function createInput(target = window, { holdMs = 170 } = {}) {
  const down = new Set();
  const stick = { x: 0, z: 0 };
  let hold = holdMs;
  let gate = () => true;
  let actAt = 0;        // instante en que empezó la pulsación de acción (0 = suelta)
  let actValid = false; // empezó con el juego en marcha
  let tapQueued = false;
  const confirmListeners = new Set();
  const hotkeys = new Map();

  // `ts` = e.timeStamp (hora real del evento): en un equipo lento el manejador puede correr tarde
  const actPress = (ts) => { if (actAt) return; actAt = ts || now() || 1; actValid = !!gate(); };
  const actRelease = (ts) => {
    if (!actAt) return;
    const held = (ts || now()) - actAt;
    actAt = 0;
    if (actValid && held < hold) tapQueued = true;
    actValid = false;
  };
  const onDown = (e) => {
    if (MOVE[e.code] || RUN.has(e.code) || CONFIRM.has(e.code) || ACT.has(e.code)) e.preventDefault();
    if (CONFIRM.has(e.code) && !e.repeat) confirmListeners.forEach((fn) => fn());
    if (ACT.has(e.code) && !e.repeat) actPress(e.timeStamp);
    if (!e.repeat && hotkeys.has(e.code)) hotkeys.get(e.code)();
    down.add(e.code);
  };
  const onUp = (e) => { down.delete(e.code); if (ACT.has(e.code)) actRelease(e.timeStamp); };
  const clear = () => { down.clear(); actAt = 0; actValid = false; };
  target.addEventListener('keydown', onDown);
  target.addEventListener('keyup', onUp);
  target.addEventListener('blur', clear);
  return {
    /** Vector de movimiento normalizado en el plano (x = derecha, z = hacia atrás). */
    axis(out = { x: 0, z: 0 }) {
      let x = 0; let z = 0;
      for (const c of down) { const m = MOVE[c]; if (m) { x += m[0]; z += m[1]; } }
      const l = Math.hypot(x, z);
      if (l) { out.x = x / l; out.z = z / l; return out; }
      // joystick: zona muerta 0,18, magnitud analógica hasta 1
      const s = Math.hypot(stick.x, stick.z);
      if (s < 0.18) { out.x = 0; out.z = 0; return out; }
      const k = Math.min(1, s) / s;
      out.x = stick.x * k; out.z = stick.z * k;
      return out;
    },
    /** ¿Correr? Shift/K de inmediato; el botón de acción tras mantenerlo `holdMs`. */
    running() {
      for (const c of RUN) if (down.has(c)) return true;
      return !!(actAt && actValid && now() - actAt >= hold);
    },
    /** Hay un toque corto de acción sin atender (salto). */
    consumeJump() { const q = tapQueued; tapQueued = false; return q; },
    queueJump() { tapQueued = true; },
    actPress, actRelease,
    /** ¿El botón de acción está presionado? (para la animación del botón) */
    actHeld() { return actAt !== 0; },
    setGate(fn) { gate = typeof fn === 'function' ? fn : () => true; },
    setHoldMs(v) { hold = v; },
    setStick(x, z) { stick.x = x; stick.z = z; },
    onHotkey(code, fn) { hotkeys.set(code, fn); },
    confirm() { confirmListeners.forEach((fn) => fn()); },
    onConfirm(fn) { confirmListeners.add(fn); return () => confirmListeners.delete(fn); },
    /** Para pruebas / video: fija teclas a mano. */
    press(code, on = true) {
      if (ACT.has(code)) { if (on) actPress(); else actRelease(); }
      if (on) down.add(code); else down.delete(code);
    },
    dispose() { target.removeEventListener('keydown', onDown); target.removeEventListener('keyup', onUp); target.removeEventListener('blur', clear); }
  };
}
