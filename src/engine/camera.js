/**
 * Cámara de seguimiento: arriba-atrás, se suaviza con el tiempo y se aleja
 * con la escala del jugador. El jugador puede orbitar (yaw + pitch acotado)
 * y acercar con la rueda; el movimiento (WASD / joystick) es relativo al yaw.
 */
import * as THREE from 'three';

const PITCH_MIN = -0.45;
const PITCH_MAX = 0.72;
const USER_ZOOM_MIN = 0.65;
const USER_ZOOM_MAX = 1.85;
const ORBIT_SENS = 0.0055;
const UI_HIT = 'button, .btn, .rbtn, .dpad, .card, .kit-screen, .a11y-panel, .pause-panel, .chip, a, input, label';

export function createFollowCamera(camera, { height = 4.6, back = 6.6, lookAhead = 1.6, smooth = 6 } = {}) {
  let lookH = 0.6;
  const DEF = { height, back, lookAhead, lookH };
  const goal = new THREE.Vector3();
  const look = new THREE.Vector3();
  let zoom = 1;
  let userZoom = 1;
  let yaw = 0;
  let pitch = 0;
  return {
    setZoom(z) { zoom = z; },
    zoomBy(deltaY) {
      const k = Math.exp(deltaY * 0.0011);
      userZoom = Math.min(USER_ZOOM_MAX, Math.max(USER_ZOOM_MIN, userZoom * k));
    },
    /** Plataforma por etapa (null = la de siempre). La etapa 1 usa una más baja para ver el cielo. */
    setRig(r) {
      ({ height, back, lookAhead, lookH } = { ...DEF, ...(r || {}) });
      yaw = 0;
      pitch = 0;
    },
    orbit(dYaw, dPitch) {
      yaw += dYaw;
      pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, pitch + dPitch));
    },
    yaw() { return yaw; },
    /** Rota un vector de movimiento (x, z) al marco de la cámara. */
    applyAxis(axis) {
      if (!yaw) return axis;
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      const x = axis.x * c + axis.z * s;
      const z = -axis.x * s + axis.z * c;
      axis.x = x;
      axis.z = z;
      return axis;
    },
    snap(target) { this.update(target, 10); },
    update(target, dt) {
      const k = 1 - Math.exp(-smooth * Math.min(dt, 0.1));
      const z = zoom * userZoom;
      const distH = back * z;
      const distY = height * z;
      const radius = Math.hypot(distH, distY);
      const polar = Math.atan2(distY, distH) + pitch;
      const rh = radius * Math.cos(polar);
      const y = radius * Math.sin(polar);
      const sy = Math.sin(yaw);
      const cy = Math.cos(yaw);
      goal.set(target.x + sy * rh, target.y + y, target.z + cy * rh);
      camera.position.lerp(goal, k);
      look.set(target.x - sy * lookAhead * z, target.y + lookH * z, target.z - cy * lookAhead * z);
      camera.lookAt(look);
    }
  };
}

/**
 * Arrastre con puntero (ratón o un dedo en zona libre) y rueda para zoom.
 * Escucha en window para no perder el gesto si un adorno del HUD está encima
 * y para que un dedo en el joystick y otro orbitando convivan (pointerId).
 * No arranca sobre botones, joystick ni tarjetas. En táctil no usa
 * setPointerCapture (en iOS suele tragar el movimiento).
 */
export function bindOrbit(cam, canvas, { isActive = () => true } = {}) {
  let pid = -1;
  let lx = 0;
  let ly = 0;
  const onDown = (e) => {
    if (pid !== -1) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!isActive()) return;
    const t = e.target;
    if (t && typeof t.closest === 'function' && t.closest(UI_HIT)) return;
    pid = e.pointerId;
    lx = e.clientX;
    ly = e.clientY;
    if (e.pointerType === 'mouse') {
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      canvas.style.cursor = 'grabbing';
    }
  };
  const onMove = (e) => {
    if (e.pointerId !== pid) return;
    const dx = e.clientX - lx;
    const dy = e.clientY - ly;
    lx = e.clientX;
    ly = e.clientY;
    cam.orbit(-dx * ORBIT_SENS, dy * ORBIT_SENS);
  };
  const onUp = (e) => {
    if (e.pointerId !== pid) return;
    pid = -1;
    if (e.pointerType === 'mouse') canvas.style.cursor = 'grab';
  };
  const onWheel = (e) => {
    if (!isActive()) return;
    e.preventDefault();
    cam.zoomBy(e.deltaY);
  };
  canvas.style.cursor = 'grab';
  // Algunos entornos (CDP / WebKit) mandan touchend sin pointerup.
  const onTouchEnd = (e) => {
    if (pid === -1) return;
    if (!e.touches || e.touches.length === 0) onUp(e);
  };
  window.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  window.addEventListener('touchend', onTouchEnd, { passive: true });
  window.addEventListener('touchcancel', onTouchEnd, { passive: true });
  canvas.addEventListener('lostpointercapture', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  return () => {
    canvas.style.cursor = '';
    window.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    window.removeEventListener('touchend', onTouchEnd);
    window.removeEventListener('touchcancel', onTouchEnd);
    canvas.removeEventListener('lostpointercapture', onUp);
    canvas.removeEventListener('wheel', onWheel);
  };
}
