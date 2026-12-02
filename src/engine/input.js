/**
 * Teclado (adaptado de Webgeons InputManager, reducido): WASD / flechas para
 * mover, Shift (o K) para correr, Enter / Espacio para avanzar tarjetas.
 * En juego, Espacio o J aletea (etapa 2). El joystick táctil entra por setStick / setRunTouch.
 * El botón de aletear usa setFlapTouch / queueFlap.
 */
const MOVE = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0]
};
const RUN = new Set(['ShiftLeft', 'ShiftRight', 'KeyK']);
const CONFIRM = new Set(['Enter', 'Space', 'NumpadEnter']);

export function createInput(target = window) {
  const down = new Set();
  const stick = { x: 0, z: 0 };
  let runTouch = false;
  let flapTouch = false;
  let flapQueued = false;
  const confirmListeners = new Set();
  const onDown = (e) => {
    if (MOVE[e.code] || RUN.has(e.code) || CONFIRM.has(e.code)) e.preventDefault();
    if (CONFIRM.has(e.code) && !e.repeat) confirmListeners.forEach((fn) => fn());
    if ((e.code === 'Space' || e.code === 'KeyJ') && !e.repeat) flapQueued = true;
    down.add(e.code);
  };
  const onUp = (e) => down.delete(e.code);
  const clear = () => down.clear();
  target.addEventListener('keydown', onDown);
  target.addEventListener('keyup', onUp);
  target.addEventListener('blur', clear);
  return {
    /** Vector de movimiento normalizado en el plano (x, z). */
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
    running() { if (runTouch) return true; for (const c of RUN) if (down.has(c)) return true; return false; },
    setStick(x, z) { stick.x = x; stick.z = z; },
    setRunTouch(v) { runTouch = !!v; },
    setFlapTouch(v) { flapTouch = !!v; if (v) flapQueued = true; },
    queueFlap() { flapQueued = true; },
    consumeFlap() { const q = flapQueued; flapQueued = false; return q; },
    flapping() { return flapTouch || down.has('Space') || down.has('KeyJ'); },
    confirm() { confirmListeners.forEach((fn) => fn()); },
    onConfirm(fn) { confirmListeners.add(fn); return () => confirmListeners.delete(fn); },
    /** Para pruebas / video: fija teclas a mano. */
    press(code, on = true) { if (on) down.add(code); else down.delete(code); },
    dispose() { target.removeEventListener('keydown', onDown); target.removeEventListener('keyup', onUp); target.removeEventListener('blur', clear); }
  };
}
