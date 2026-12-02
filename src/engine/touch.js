/**
 * Controles del kit: d-pad analógico (esquina inferior izquierda) y botón
 * naranja de salto (hoy dispara «correr / aleteo»; el aleteo de la etapa 2
 * todavía no está implementado). También se puede arrastrar en la mitad
 * izquierda, como antes, si el toque no cae en un control del HUD.
 */
export function bindKitControls(root, input) {
  const dpad = root.querySelector('.dpad');
  const knob = root.querySelector('.dpad__knob');
  const jump = root.querySelector('.rbtn--jump');
  const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

  const setKnob = (nx, ny) => {
    if (!knob || !dpad) return;
    const max = (dpad.clientWidth || 150) * 0.22;
    knob.style.transform = `translate(${nx * max}px, ${ny * max}px)`;
  };

  const bindPad = (el) => {
    if (!el) return;
    let active = false;
    const read = (e) => {
      const t = e.touches ? e.touches[0] : e;
      if (!t) return;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      let dx = (t.clientX - cx) / (r.width / 2);
      let dy = (t.clientY - cy) / (r.height / 2);
      const l = Math.hypot(dx, dy) || 1;
      if (l > 1) { dx /= l; dy /= l; }
      setKnob(dx, dy);
      input.setStick(dx, dy);
    };
    const start = (e) => { active = true; el.setPointerCapture?.(e.pointerId); read(e); e.preventDefault(); };
    const move = (e) => { if (active) { read(e); e.preventDefault(); } };
    const end = (e) => { active = false; setKnob(0, 0); input.setStick(0, 0); e.preventDefault(); };
    el.addEventListener('pointerdown', start);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  };
  bindPad(dpad);

  if (jump) {
    const isFlap = () => jump.classList.contains('is-flap') || jump.getAttribute('data-act') === 'flap';
    const on = (e) => {
      e.preventDefault();
      if (isFlap()) { input.setFlapTouch?.(true); input.queueFlap?.(); }
      else input.setRunTouch(true);
      jump.classList.add('is-down');
    };
    const off = (e) => {
      e.preventDefault();
      if (isFlap()) input.setFlapTouch?.(false);
      input.setRunTouch(false);
      jump.classList.remove('is-down');
    };
    jump.addEventListener('pointerdown', on);
    jump.addEventListener('pointerup', off);
    jump.addEventListener('pointercancel', off);
    jump.addEventListener('pointerleave', off);
  }

  return { isTouch, show() { /* visibilidad la maneja el HUD del kit */ } };
}

/** @deprecated alias para main.js */
export const createTouchControls = bindKitControls;
