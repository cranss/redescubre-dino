/**
 * Audio (música + SFX de Antapex, en audio/ogg y audio/mp3 de respaldo).
 *  - Formato: Opus en Ogg si el navegador lo reproduce; si no (Safari), mp3.
 *  - Desbloqueo en el primer toque/tecla (iOS exige un gesto); un solo <audio>
 *    para toda la música (se "bendice" una vez y luego cambia de pista).
 *  - SFX: buffers WebAudio decodificados tras el desbloqueo. Si un archivo no
 *    carga, suena un respaldo sintetizado.
 * API: installAudioUnlock(), music.play('gameplay'|'escape'|'fanfare'|null),
 *      sfx.<nombre>(), setMuted(bool).
 */
const BASE = 'audio/';
const TRACKS = { gameplay: 'mus_gameplay_loop', escape: 'mus_escape_loop', fanfare: 'mus_fanfare_chicken' };
const SFX_FILES = {
  eat: 'sfx_eat', evolve: 'sfx_evolve', hurt: 'sfx_hurt', step: 'sfx_step', roar_small: 'sfx_roar_small', roar_big: 'sfx_roar_big',
  lava_burst: 'sfx_lava_burst', volcano_rumble: 'sfx_volcano_rumble', chicken_cluck: 'sfx_chicken_cluck'
};
const SFX_VOL = { step: 0.35, eat: 0.9, hurt: 0.9, evolve: 0.9, roar_small: 0.7, roar_big: 0.9, lava_burst: 0.8, volcano_rumble: 0.6, chicken_cluck: 0.9 };
const MUSIC_VOL = { gameplay: 0.5, escape: 0.55, fanfare: 0.8 };

let ctx = null;
let master = null;
let muted = false;
let unlocked = false;
let ext = null;
let musicEl = null;
let wantTrack = null;
let loopTrack = null;
const buffers = new Map();

function pickExt() {
  if (ext) return ext;
  const a = document.createElement('audio');
  const ogg = a.canPlayType('audio/ogg; codecs="opus"') || a.canPlayType('audio/ogg; codecs=opus');
  ext = (ogg === 'probably' || ogg === 'maybe') ? 'ogg' : 'mp3';
  return ext;
}
export const audioFormat = () => pickExt();
const url = (name, e = pickExt()) => `${BASE}${e}/${name}.${e}`;

async function loadBuffer(key) {
  const name = SFX_FILES[key];
  for (const e of [pickExt(), pickExt() === 'ogg' ? 'mp3' : 'ogg']) {
    try {
      const res = await fetch(url(name, e));
      if (!res.ok) continue;
      const data = await res.arrayBuffer();
      // Safari antiguo: decodeAudioData con callbacks
      const buf = await new Promise((ok, no) => { const p = ctx.decodeAudioData(data, ok, no); if (p?.then) p.then(ok, no); });
      buffers.set(key, buf);
      return;
    } catch { /* prueba el otro formato */ }
  }
}

export function unlockAudio() {
  if (unlocked) { if (ctx?.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  unlocked = true;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 1;
  master.connect(ctx.destination);
  try { // iOS/WebKit: buffer mudo dentro del gesto
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, 22050); src.connect(ctx.destination); src.start(0);
  } catch { /* */ }
  if (ctx.state === 'suspended') ctx.resume();
  // un solo elemento de música, iniciado dentro del gesto
  musicEl = new Audio();
  musicEl.loop = true;
  musicEl.preload = 'auto';
  musicEl.playsInline = true;
  musicEl.setAttribute('playsinline', '');
  if (wantTrack) startTrack(wantTrack);
  else { musicEl.src = url(TRACKS.gameplay); musicEl.muted = true; musicEl.play().then(() => { musicEl.pause(); musicEl.muted = false; }).catch(() => { musicEl.muted = false; }); }
  Object.keys(SFX_FILES).forEach(loadBuffer);
}

/** Desbloqueo en el primer gesto (touchend es el que acepta iOS). */
export function installAudioUnlock() {
  const evs = ['touchend', 'pointerup', 'keydown', 'click'];
  const once = () => { unlockAudio(); if (unlocked) evs.forEach((e) => removeEventListener(e, once, true)); };
  evs.forEach((e) => addEventListener(e, once, true));
  document.addEventListener('visibilitychange', () => {
    if (!musicEl) return;
    if (document.hidden) musicEl.pause(); else if (loopTrack && !muted) musicEl.play().catch(() => {});
  });
}

function startTrack(name) {
  if (!musicEl) return;
  loopTrack = name;
  musicEl.loop = name !== 'fanfare';
  const src = url(TRACKS[name]);
  if (!musicEl.src.endsWith(src)) musicEl.src = src;
  musicEl.currentTime = 0;
  musicEl.volume = muted ? 0 : (MUSIC_VOL[name] ?? 0.5);
  musicEl.muted = false;
  musicEl.play().catch(() => { /* esperará el próximo gesto */ });
}

export const music = {
  /** Cambia de pista (null = silencio). Repetir la misma pista no la reinicia. */
  play(name) {
    if (name === wantTrack && (name === null || loopTrack === name)) return;
    wantTrack = name;
    if (!musicEl) return;
    if (!name) { musicEl.pause(); loopTrack = null; return; }
    startTrack(name);
  },
  current: () => wantTrack
};

export function setMuted(v) {
  muted = !!v;
  if (master) master.gain.value = muted ? 0 : 1;
  if (musicEl) musicEl.volume = muted ? 0 : (MUSIC_VOL[loopTrack] ?? 0.5);
}

// ---------- respaldo sintetizado (si falta el archivo) ----------
function tone(freq, start, dur, { type = 'square', vol = 0.4, slide = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + start;
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.02);
}
const FALLBACK = {
  eat() { tone(520, 0, 0.08); tone(780, 0.06, 0.1); },
  hurt() { tone(220, 0, 0.25, { type: 'sawtooth', slide: -140 }); },
  evolve() { [392, 494, 587, 784].forEach((f, i) => tone(f, i * 0.09, 0.18, { type: 'triangle', vol: 0.5 })); },
  volcano_rumble() { tone(60, 0, 0.6, { type: 'sawtooth', vol: 0.35, slide: -20 }); },
  lava_burst() { tone(90, 0, 0.3, { type: 'sawtooth', vol: 0.4, slide: -50 }); },
  roar_small() { tone(300, 0, 0.3, { type: 'sawtooth', vol: 0.3, slide: -150 }); },
  roar_big() { tone(120, 0, 0.5, { type: 'sawtooth', vol: 0.4, slide: -60 }); },
  chicken_cluck() { tone(700, 0, 0.1, { type: 'square', vol: 0.3, slide: 200 }); tone(600, 0.14, 0.12, { type: 'square', vol: 0.3, slide: 250 }); },
  step() {}
};

const lastPlayed = {};
function playSfx(key, { vol = 1, rate = 1, minGap = 0 } = {}) {
  if (!ctx || muted) return;
  const now = performance.now();
  if (minGap && now - (lastPlayed[key] || 0) < minGap) return;
  lastPlayed[key] = now;
  const buf = buffers.get(key);
  if (!buf) { FALLBACK[key]?.(); return; }
  const src = ctx.createBufferSource(); const g = ctx.createGain();
  src.buffer = buf; src.playbackRate.value = rate; g.gain.value = (SFX_VOL[key] ?? 0.8) * vol;
  src.connect(g); g.connect(master); src.start();
}

/** Ganchos de SFX: el juego solo llama a estos nombres. */
export const sfx = {
  eat() { playSfx('eat', { rate: 0.95 + Math.random() * 0.12 }); },
  hurt() { playSfx('hurt'); },
  evolve() { playSfx('evolve'); },
  step(vol = 1) { playSfx('step', { vol, rate: 0.9 + Math.random() * 0.2, minGap: 120 }); },
  roarSmall() { playSfx('roar_small', { minGap: 1500, rate: 0.95 + Math.random() * 0.15 }); },
  roarBig() { playSfx('roar_big', { minGap: 1500 }); },
  lavaBurst() { playSfx('lava_burst', { minGap: 250, vol: 0.8 }); },
  rumble() { playSfx('volcano_rumble', { minGap: 2500 }); },
  cluck() { playSfx('chicken_cluck'); },
  fanfare() { music.play('fanfare'); }
};
