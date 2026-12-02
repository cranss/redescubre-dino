/**
 * Controles táctiles: joystick virtual (mitad izquierda, aparece donde tocas)
 * y botón «Correr» (abajo a la derecha). Se suman al teclado en input.js.
 * Solo se muestran en pantallas táctiles.
 */
export function createTouchControls(root, input) {
  const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  const ui = document.createElement('div');
  ui.className = 'touch-ui' + (isTouch ? ' is-on' : '');
  ui.innerHTML = '<div class="joy"><div class="joy__knob"></div></div><button class="run-btn" type="button" aria-label="Correr">Correr</button>';
  root.appendChild(ui);
  const joy = ui.querySelector('.joy');
  const knob = ui.querySelector('.joy__knob');
  const run = ui.querySelector('.run-btn');
  const R = 56;
  let id = null; let cx = 0; let cy = 0;

  const zone = (e) => e.clientX < innerWidth * 0.55;
  const setKnob = (dx, dy) => { knob.style.transform = `translate(${dx}px, ${dy}px)`; };
  const onStart = (e) => {
    for (const t of e.changedTouches) {
      if (id !== null || !zone(t) || t.target.closest?.('.run-btn, .card')) continue;
      id = t.identifier; cx = t.clientX; cy = t.clientY;
      joy.style.left = `${cx - R}px`; joy.style.top = `${cy - R}px`; joy.style.bottom = 'auto';
      joy.classList.add('is-active');
      input.setStick(0, 0);
    }
  };
  const onMove = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier !== id) continue;
      e.preventDefault();
      let dx = t.clientX - cx; let dy = t.clientY - cy;
      const l = Math.hypot(dx, dy);
      if (l > R) { dx *= R / l; dy *= R / l; }
      setKnob(dx, dy);
      input.setStick(dx / R, dy / R);
    }
  };
  const onEnd = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier !== id) continue;
      id = null; setKnob(0, 0); input.setStick(0, 0);
      joy.style.left = ''; joy.style.top = ''; joy.style.bottom = '';
      joy.classList.remove('is-active');
    }
  };
  root.addEventListener('touchstart', onStart, { passive: true });
  root.addEventListener('touchmove', onMove, { passive: false });
  root.addEventListener('touchend', onEnd);
  root.addEventListener('touchcancel', onEnd);
  const runOn = (e) => { e.preventDefault(); input.setRunTouch(true); run.classList.add('is-down'); };
  const runOff = (e) => { e.preventDefault(); input.setRunTouch(false); run.classList.remove('is-down'); };
  run.addEventListener('touchstart', runOn, { passive: false });
  run.addEventListener('touchend', runOff, { passive: false });
  run.addEventListener('touchcancel', runOff, { passive: false });
  return { isTouch, show(v) { ui.classList.toggle('is-hidden', !v); } };
}
