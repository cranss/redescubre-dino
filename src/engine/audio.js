/**
 * SFX sintetizados con WebAudio (sin archivos): comer, golpe, evolucionar y
 * fanfarria final. Se activa con el primer gesto del usuario (installAudioUnlock).
 * Antapex puede reemplazar `sfx` por audio propio manteniendo los nombres.
 */
let ctx = null;
let master = null;
let muted = false;

export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.35;
  master.connect(ctx.destination);
  // iOS/WebKit: un buffer mudo dentro del gesto deja el contexto desbloqueado.
  try {
    const b = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = b; src.connect(ctx.destination); src.start(0);
  } catch { /* */ }
  if (ctx.state === 'suspended') ctx.resume();
}

/** Desbloqueo en el primer gesto (touchend es el que acepta iOS). */
export function installAudioUnlock() {
  const evs = ['touchend', 'pointerdown', 'keydown', 'click'];
  const once = () => { unlockAudio(); if (ctx && ctx.state === 'running') evs.forEach((e) => removeEventListener(e, once, true)); };
  evs.forEach((e) => addEventListener(e, once, true));
}

export function setMuted(v) { muted = !!v; if (master) master.gain.value = muted ? 0 : 0.35; }

function tone(freq, start, dur, { type = 'square', vol = 0.5, slide = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + start;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g); g.connect(master);
  o.start(t0); o.stop(t0 + dur + 0.02);
}

export const sfx = {
  eat() { tone(520, 0, 0.08, { vol: 0.4 }); tone(780, 0.06, 0.1, { vol: 0.35 }); },
  hurt() { tone(220, 0, 0.25, { type: 'sawtooth', vol: 0.45, slide: -140 }); },
  evolve() { [392, 494, 587, 784].forEach((f, i) => tone(f, i * 0.09, 0.18, { type: 'triangle', vol: 0.5 })); },
  rumble() { tone(60, 0, 0.6, { type: 'sawtooth', vol: 0.35, slide: -20 }); },
  fanfare() {
    const seq = [523, 523, 523, 659, 784, 659, 784, 1047];
    seq.forEach((f, i) => tone(f, i * 0.14, i === seq.length - 1 ? 0.6 : 0.13, { type: 'square', vol: 0.4 }));
    tone(880, 1.3, 0.35, { type: 'triangle', vol: 0.3, slide: 500 }); // ¡cocoroco!
  }
};
