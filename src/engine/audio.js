/**
 * Audio (música final de Antapex + SFX v1).
 *  - Música: Web Audio, loop de cada cue en su largo diseñado (manifest
 *    Antapex). Ogg/Opus si canPlayType lo permite; si no, mp3 (Safari
 *    antiguo). Bus a MUSIC_BUS_DB. Nunca más de 2 pistas a la vez.
 *  - Cambios entre variantes con BPM conocido (130, 4/4): se esperan al
 *    siguiente compás (máx. ~2 s; si el compás fuera más largo, al
 *    siguiente pulso) y la pista nueva arranca en la misma fase que la
 *    actual (offset = fase mód. loop), con fundido de potencia igual. Si
 *    no se conoce el BPM, se mantiene el comportamiento anterior. Carga
 *    perezosa: menú + explore_a primero.
 *  - SFX: buffers Web Audio tras el desbloqueo; si falta el archivo, tono
 *    sintetizado. Desbloqueo en el primer gesto (iOS).
 * API: installAudioUnlock(), music.play(...), music.setStage/setPaused/
 *      setField/duck, sfx.<nombre>(), setMuted(bool), MUSIC_BUS_DB.
 */
const BASE = 'audio/';
const MUSIC_FILES = {
  menu: 'mus_dg_menu_loop',
  explore_a: 'mus_dg_explore_a_loop',
  explore_b: 'mus_dg_explore_b_loop',
  chase: 'mus_dg_chase_loop',
  boss: 'mus_dg_boss_loop',
  fanfare: 'mus_fanfare_chicken'
};
const ALIAS = { gameplay: 'explore', escape: 'chase', pause: 'menu' };
const SFX_FILES = {
  eat: 'sfx_eat', evolve: 'sfx_evolve', hurt: 'sfx_hurt', step: 'sfx_step', roar_small: 'sfx_roar_small', roar_big: 'sfx_roar_big',
  lava_burst: 'sfx_lava_burst', volcano_rumble: 'sfx_volcano_rumble', chicken_cluck: 'sfx_chicken_cluck', nom: 'sfx_nom'
};
const SFX_VOL = { step: 0.35, eat: 0.9, hurt: 0.9, evolve: 0.9, roar_small: 0.7, roar_big: 0.9, lava_burst: 0.8, volcano_rumble: 0.6, chicken_cluck: 0.9, nom: 0.45 };

/** Nivel del bus de música en dB (0 = tal cual viene el archivo). Bajar 2–3 si los SFX quedan tapados. */
export const MUSIC_BUS_DB = 0;
const MUSIC_BUS_GAIN = 10 ** (MUSIC_BUS_DB / 20);
const DUCK_DB = -4;
const DUCK_SEC = 1.5;

const BPM = 130;
const BEAT = 60 / BPM;          // 0.461538... s
const BAR = BEAT * 4;           // 1.846153... s; el brief usa 1.846154
const MAX_WAIT = 2;             // no esperar más que esto a un compás

/** BPM y largo de loop diseñado (muestras @48 kHz, manifest Antapex). Fanfarria: 84 BPM, un solo, sin grilla. */
const CUE_BPM = { menu: 130, explore_a: 130, explore_b: 130, chase: 130, boss: 130 };
const LOOP_SAMPLES_48K = {
  menu: 2835692, explore_a: 1417846, explore_b: 1417846, chase: 3544615, boss: 2835692
};

const CHASE_ON = 8.5;
const CHASE_OFF = 13.5;
const CHASE_HOLD = 1.8;
const BOSS_ON = 6.2;
const BOSS_OFF = 11;
const BOSS_HOLD = 1.6;

let ctx = null;
let master = null;
let musicBus = null;
let muted = false;
let unlocked = false;
let ext = null;
const sfxBuffers = new Map();
const musBuffers = new Map();
const musLoading = new Map();

let uiMode = 'silence'; // menu | play | pause | fanfare | silence — GWE-53: silencio hasta que el juego pida música (el desbloqueo no arranca el menú)
let stageIndex = 0;
let explorePass = 0;
let danger = false;
let chaseArm = 0;
let bossArm = 0;
let chaseOn = false;
let bossOn = false;
let voices = []; // { name, source, gain, startedAt, offset, buffer, until, passes }
let xfadeUntil = 0;
let scheduled = null; // { to, when, fade } — aún no suena; se cancela si cambia el deseo
let pulsing = false;

function pickExt() {
  if (ext) return ext;
  const a = document.createElement('audio');
  const ogg = a.canPlayType('audio/ogg; codecs="opus"') || a.canPlayType('audio/ogg; codecs=opus');
  ext = (ogg === 'probably' || ogg === 'maybe') ? 'ogg' : 'mp3';
  return ext;
}
export const audioFormat = () => pickExt();
const url = (name, e = pickExt()) => `${BASE}${e}/${name}.${e}`;

function busGain() { return muted ? 0 : MUSIC_BUS_GAIN; }

// Pre-carga del sitio: los archivos de audio se bajan antes que nada (sin AudioContext, que exige un gesto).
const rawAudio = new Map(); // url -> ArrayBuffer ya descargado
/** Descarga música + SFX y llama `onProgress(hechos, total)`. Nunca rechaza (si falla un archivo, se sigue). */
export async function prefetchAudio(onProgress) {
  const e = pickExt();
  const names = [...Object.values(MUSIC_FILES), ...Object.values(SFX_FILES)];
  let done = 0;
  onProgress?.(0, names.length);
  await Promise.all(names.map(async (n) => {
    try {
      const r = await fetch(url(n, e));
      if (r.ok) rawAudio.set(url(n, e), await r.arrayBuffer());
    } catch { /* el juego igual pide el archivo después */ }
    done += 1; onProgress?.(done, names.length);
  }));
}

async function decodeFetch(name, e) {
  const u = url(name, e);
  let data = rawAudio.get(u);
  if (data) data = data.slice(0);
  else {
    const res = await fetch(u);
    if (!res.ok) throw new Error(String(res.status));
    data = await res.arrayBuffer();
  }
  return new Promise((ok, no) => { const p = ctx.decodeAudioData(data, ok, no); if (p?.then) p.then(ok, no); });
}

async function loadBuffer(map, key, file) {
  if (map.has(key) || !ctx) return map.get(key);
  if (musLoading.has(key)) return musLoading.get(key);
  const job = (async () => {
    const prefer = pickExt();
    const order = prefer === 'ogg' ? ['ogg', 'mp3'] : ['mp3', 'ogg'];
    for (const e of order) {
      // mp3 de música solo si el navegador no puede Opus; para SFX se prueba el otro como respaldo
      if (map === musBuffers && e === 'mp3' && prefer === 'ogg') continue;
      try {
        const buf = await decodeFetch(file, e);
        map.set(key, buf);
        return buf;
      } catch { /* prueba el otro (SFX) o falla */ }
    }
    return null;
  })();
  musLoading.set(key, job);
  try { return await job; } finally { musLoading.delete(key); }
}

const loadSfx = (key) => loadBuffer(sfxBuffers, key, SFX_FILES[key]);
const loadMus = (key) => loadBuffer(musBuffers, key, MUSIC_FILES[key]);

function eqCurve(fadeIn, n = 48) {
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 1 : i / (n - 1);
    a[i] = fadeIn ? Math.sin((Math.PI / 2) * t) : Math.cos((Math.PI / 2) * t);
  }
  return a;
}

function isExplore(name) { return name === 'explore_a' || name === 'explore_b'; }
function isGameCue(name) { return isExplore(name) || name === 'chase' || name === 'boss'; }

function fadeDuration(from, to) {
  if (to === 'fanfare' || to == null) return 0.5;
  if (from == null) return 0; // primer arranque (o tras silencio)
  if (from === 'menu' && isGameCue(to)) return 1.0;
  if (isGameCue(from) && (to === 'menu' || to == null)) return 0.5;
  if (from === 'menu' && to === 'menu') return 0;
  if (isExplore(from) && to === 'chase') return BAR;
  if (from === 'chase' && isExplore(to)) return 2 * BAR;
  if (to === 'boss') return 0.5 * BAR;
  if (from === 'boss' && isExplore(to)) return 2 * BAR;
  if (isExplore(from) && isExplore(to)) return 0.5 * BAR;
  if (from === 'chase' && to === 'boss') return 0.5 * BAR;
  if (from === 'boss' && to === 'chase') return BAR;
  return BAR;
}

function cueBpm(name) { return CUE_BPM[name] || 0; }

function designedLoopSec(name) {
  const n = LOOP_SAMPLES_48K[name];
  return n ? n / 48000 : 0;
}

/** Largo de loop: el diseñado si el buffer está cerca (padding del decoder); si no, el buffer. */
function loopSec(name, buf) {
  const design = designedLoopSec(name);
  const dur = buf?.duration || 0;
  if (design && dur && Math.abs(dur - design) < 0.08) return Math.min(design, dur);
  return dur;
}

function wrapOff(off, len) {
  if (!len) return 0;
  let x = off % len;
  if (x < 0) x += len;
  if (x >= len - 1e-6) x = 0;
  return x;
}

/** Posición de reproducción en el loop (s), usando el largo diseñado cuando aplica. */
function phaseAt(voice, t) {
  const dur = loopSec(voice.name, voice.buffer);
  if (!dur) return 0;
  return wrapOff((voice.offset || 0) + Math.max(0, t - voice.startedAt), dur);
}

/**
 * Cuándo arrancar el cambio. Con BPM conocido e igual en ambas pistas:
 * siguiente compás (o pulso si el compás > MAX_WAIT). Si no, lo de antes.
 */
function nextSyncTime(from, to, now, live) {
  if (to === 'fanfare' || to == null) return now + 0.02;
  if (!live || from == null) return now + 0.02;
  const bpmFrom = cueBpm(from);
  const bpmTo = cueBpm(to);
  if (!bpmFrom || !bpmTo || bpmFrom !== bpmTo) {
    // Sin grilla compartida: se mantiene el comportamiento anterior
    if ((from === 'menu' && isGameCue(to)) || (isGameCue(from) && to === 'menu')) return now + 0.02;
    if (isExplore(from) && isExplore(to)) {
      const dur = live.buffer.duration;
      const elapsed = Math.max(0, now - (live.startedAt || now));
      const rem = dur - (elapsed % dur);
      return now + (rem < 0.02 ? rem + dur : rem);
    }
    const elapsed = Math.max(0, now - (live.startedAt || now));
    const rem = BAR - (elapsed % BAR);
    return now + (rem < 0.02 ? rem + BAR : rem);
  }
  const beat = 60 / bpmFrom;
  const bar = beat * 4;
  const unit = bar <= MAX_WAIT ? bar : beat;
  const into = phaseAt(live, now) % unit;
  if (into < 0.02 || unit - into < 0.02) return now + 0.02;
  return now + (unit - into);
}

/** Offset de arranque de la pista nueva: misma fase que la que suena, mód. su loop. */
function phaseOffset(live, when, toName, toBuf) {
  if (!live || !cueBpm(live.name) || !cueBpm(toName) || cueBpm(live.name) !== cueBpm(toName)) return 0;
  const len = loopSec(toName, toBuf);
  if (!len) return 0;
  return wrapOff(phaseAt(live, when), len);
}

function exploreCue() {
  return ((stageIndex % 2) + explorePass) % 2 === 0 ? 'explore_a' : 'explore_b';
}

function desiredCue() {
  if (uiMode === 'silence') return null;
  if (uiMode === 'fanfare') return 'fanfare';
  if (uiMode === 'menu' || uiMode === 'pause') return 'menu';
  if (bossOn) return 'boss';
  if (danger || chaseOn) return 'chase';
  return exploreCue();
}

function soundingVoice(now = ctx?.currentTime || 0) {
  for (let i = voices.length - 1; i >= 0; i--) {
    const v = voices[i];
    if (v.startedAt - 0.02 > now) continue;
    if (v.until && v.until <= now + 0.02) continue;
    return v;
  }
  return null;
}

function pruneVoices(now) {
  voices = voices.filter((v) => {
    if (v.until && now >= v.until + 0.05) {
      try { v.source.stop(); } catch { /* already */ }
      try { v.source.disconnect(); v.gain.disconnect(); } catch { /* */ }
      return false;
    }
    return true;
  });
}

function startVoice(name, when, fadeInDur, buf, offset = 0) {
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const loopLen = loopSec(name, buf);
  if (name !== 'fanfare') {
    src.loop = true;
    const design = designedLoopSec(name);
    if (design && buf.duration >= design - 0.0005 && Math.abs(buf.duration - design) < 0.08) {
      src.loopStart = 0;
      src.loopEnd = Math.min(design, buf.duration);
    }
  }
  const g = ctx.createGain();
  const t0 = Math.max(when, ctx.currentTime);
  let off = offset || 0;
  if (t0 > when) off += (t0 - when);
  off = wrapOff(off, loopLen || buf.duration);
  if (fadeInDur > 0.01) {
    g.gain.setValueAtTime(0, t0);
    try { g.gain.setValueCurveAtTime(eqCurve(true), t0, fadeInDur); }
    catch { g.gain.linearRampToValueAtTime(1, t0 + fadeInDur); }
  } else {
    g.gain.setValueAtTime(1, t0);
  }
  src.connect(g); g.connect(musicBus);
  try { src.start(t0, off); }
  catch { src.start(t0); off = 0; }
  const v = { name, source: src, gain: g, startedAt: t0, offset: off, buffer: buf, until: 0, passes: 0 };
  if (name === 'fanfare') v.until = t0 + buf.duration;
  voices.push(v);
  return v;
}

function fadeOutVoice(v, when, dur) {
  const t0 = Math.max(when, ctx.currentTime);
  const g = v.gain.gain;
  try { g.cancelScheduledValues(t0); } catch { /* */ }
  let cur = 1;
  try { cur = Math.max(0.0001, g.value); } catch { /* */ }
  g.setValueAtTime(cur, t0);
  if (dur > 0.01) {
    const curve = eqCurve(false);
    for (let i = 0; i < curve.length; i++) curve[i] *= cur;
    try { g.setValueCurveAtTime(curve, t0, dur); }
    catch { g.linearRampToValueAtTime(0, t0 + dur); }
  } else g.setValueAtTime(0, t0);
  v.until = t0 + dur;
  try { v.source.stop(t0 + dur + 0.05); } catch { /* */ }
}

function commitTransition(live, want, when, fade) {
  if (want === 'fanfare') {
    if (live) fadeOutVoice(live, ctx.currentTime + 0.02, 0.5);
    const startAt = ctx.currentTime + 0.02 + 0.5;
    xfadeUntil = startAt;
    const buf = musBuffers.get('fanfare');
    if (buf) startVoice('fanfare', startAt, 0, buf);
    return;
  }
  if (want == null) {
    if (live) fadeOutVoice(live, ctx.currentTime + 0.02, fade);
    xfadeUntil = ctx.currentTime + 0.02 + fade;
    return;
  }
  const buf = musBuffers.get(want);
  if (!buf) return;
  const t0 = Math.max(when, ctx.currentTime);
  if (live) fadeOutVoice(live, t0, fade);
  startVoice(want, t0, fade, buf, phaseOffset(live, t0, want, buf));
  xfadeUntil = t0 + fade;
}

function pump() {
  if (!ctx || !unlocked) return;
  const now = ctx.currentTime;
  pruneVoices(now);
  const live = soundingVoice(now);
  const from = live ? live.name : null;
  if (isExplore(from) && uiMode === 'play' && !danger && !chaseOn && !bossOn) {
    const len = loopSec(from, live.buffer);
    const pos = (live.offset || 0) + Math.max(0, now - live.startedAt);
    const loops = Math.floor((pos + 0.02) / len);
    if (loops > (live.passes || 0)) {
      live.passes = loops;
      explorePass += 1;
    }
  }
  const want = desiredCue();
  if (scheduled && scheduled.to !== want) scheduled = null;

  // fundido ya en curso: no arrancar una tercera pista
  if (now < xfadeUntil - 0.01) return;

  if (scheduled) {
    if (now + 0.06 >= scheduled.when) {
      const job = scheduled;
      scheduled = null;
      commitTransition(live, job.to, Math.max(job.when, now), job.fade);
    }
    return;
  }

  if (want === from) return;
  if (want && !musBuffers.has(want)) {
    loadMus(want).then(() => pump());
    return;
  }
  if (want && !musBuffers.get(want)) return;
  const fade = fadeDuration(from, want);
  const when = want === 'fanfare'
    ? now + 0.02
    : nextSyncTime(from, want, now, live);
  if (when > now + 0.08 && want !== 'fanfare' && want != null) {
    scheduled = { to: want, when, fade };
    return;
  }
  commitTransition(live, want, when, fade);
}

function requestCue() {
  if (!ctx) return;
  pump();
}

function startPulse() {
  if (pulsing) return;
  pulsing = true;
  const step = () => {
    if (!pulsing) return;
    pump();
    setTimeout(step, 80);
  };
  step();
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
  musicBus = ctx.createGain();
  musicBus.gain.value = busGain();
  musicBus.connect(master);
  try {
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, 22050); src.connect(ctx.destination); src.start(0);
  } catch { /* */ }
  if (ctx.state === 'suspended') ctx.resume();
  Object.keys(SFX_FILES).forEach(loadSfx);
  // perezoso: menú + explore_a primero, el resto en segundo plano
  loadMus('menu')
    .then(() => loadMus('explore_a'))
    .then(() => { requestCue(); startPulse(); })
    .then(() => Promise.all(['explore_b', 'chase', 'boss', 'fanfare'].map(loadMus)))
    .catch(() => {});
}

/** Desbloqueo en el primer gesto (touchend es el que acepta iOS). */
export function installAudioUnlock() {
  const evs = ['touchend', 'pointerup', 'keydown', 'click'];
  const once = () => { unlockAudio(); if (unlocked) evs.forEach((e) => removeEventListener(e, once, true)); };
  evs.forEach((e) => addEventListener(e, once, true));
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) { if (ctx.state === 'running') ctx.suspend?.(); }
    else { ctx.resume?.(); requestCue(); }
  });
}

export const music = {
  play(name) {
    if (name == null) { uiMode = 'silence'; requestCue(); return; }
    const raw = ALIAS[name] || name;
    if (raw === 'fanfare') { uiMode = 'fanfare'; requestCue(); return; }
    if (raw === 'menu') { uiMode = 'menu'; danger = false; chaseOn = false; bossOn = false; requestCue(); return; }
    if (raw === 'chase') { uiMode = 'play'; danger = true; bossOn = false; requestCue(); return; }
    if (raw === 'boss') { uiMode = 'play'; bossOn = true; requestCue(); return; }
    if (raw === 'explore' || isExplore(raw) || raw === 'gameplay') {
      uiMode = 'play';
      danger = false;
      bossOn = false;
      chaseOn = false;
      if (isExplore(raw)) {
        explorePass = raw === exploreCue() ? explorePass : (raw === 'explore_b' ? (stageIndex % 2 === 0 ? 1 : 0) : 0);
      }
      requestCue();
    }
  },
  setStage(i) { stageIndex = Math.max(0, i | 0); explorePass = 0; },
  setPaused(v) {
    if (v) {
      if (uiMode === 'play') uiMode = 'pause';
    } else if (uiMode === 'pause') uiMode = 'play';
    requestCue();
  },
  setDanger(v) { danger = !!v; if (uiMode === 'play') requestCue(); },
  /**
   * Campo de amenazas (cada frame en juego). Distancias en unidades de mundo;
   * histéresis para que chase/boss no parpadeen.
   */
  setField({ huntDist = Infinity, bossDist = Infinity, danger: dang, dt = 1 / 30 } = {}) {
    if (dang != null) danger = !!dang;
    if (uiMode !== 'play') return;
    if (bossDist <= BOSS_ON) { bossArm = BOSS_HOLD; bossOn = true; }
    else if (bossDist > BOSS_OFF) { bossArm = Math.max(0, bossArm - dt); if (bossArm <= 0) bossOn = false; }
    if (huntDist <= CHASE_ON || danger) { chaseArm = CHASE_HOLD; chaseOn = true; }
    else if (huntDist > CHASE_OFF && !danger) { chaseArm = Math.max(0, chaseArm - dt); if (chaseArm <= 0) chaseOn = false; }
    requestCue();
  },
  duck(db = DUCK_DB, hold = DUCK_SEC) {
    if (!musicBus || !ctx) return;
    const now = ctx.currentTime;
    const g = MUSIC_BUS_GAIN * 10 ** (db / 20);
    const base = busGain();
    try { musicBus.gain.cancelScheduledValues(now); } catch { /* */ }
    musicBus.gain.setValueAtTime(musicBus.gain.value || base, now);
    musicBus.gain.linearRampToValueAtTime(muted ? 0 : g, now + 0.08);
    musicBus.gain.setValueAtTime(muted ? 0 : g, now + hold);
    musicBus.gain.linearRampToValueAtTime(base, now + hold + 0.3);
  },
  current: () => { const v = ctx ? soundingVoice(ctx.currentTime) : null; return v ? v.name : desiredCue(); },
  desired: () => desiredCue(),
  /** Para pruebas: voces vivas y formato. */
  debug: () => {
    const t = ctx?.currentTime || 0;
    const live = ctx ? soundingVoice(t) : null;
    const active = voices.filter((v) => !(v.until && v.until <= t + 0.02));
    return {
      format: pickExt(),
      unlocked,
      muted,
      uiMode,
      desired: desiredCue(),
      voices: active.map((v) => v.name),
      n: active.length,
      scheduled: scheduled ? { to: scheduled.to, in: Math.max(0, scheduled.when - t) } : null,
      loaded: [...musBuffers.keys()],
      bus: MUSIC_BUS_DB,
      bpm: live ? cueBpm(live.name) : 0,
      offset: live ? (live.offset || 0) : 0,
      phase: live ? phaseAt(live, t) : 0
    };
  }
};

const muteListeners = new Set();
export const isMuted = () => muted;
/** Para el audio de los videos: se llama cuando cambia el silencio. Devuelve la función para dejar de escuchar. */
export function onMuteChange(fn) { muteListeners.add(fn); return () => muteListeners.delete(fn); }

export function setMuted(v) {
  muted = !!v;
  muteListeners.forEach((fn) => { try { fn(muted); } catch { /* */ } });
  if (master) master.gain.value = muted ? 0 : 1;
  if (musicBus && ctx) {
    try { musicBus.gain.cancelScheduledValues(ctx.currentTime); } catch { /* */ }
    musicBus.gain.setValueAtTime(busGain(), ctx.currentTime);
  }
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
  nom() {},
  step() {}
};

const lastPlayed = {};
function playSfx(key, { vol = 1, rate = 1, minGap = 0 } = {}) {
  if (!ctx || muted) return;
  const now = performance.now();
  if (minGap && now - (lastPlayed[key] || 0) < minGap) return;
  lastPlayed[key] = now;
  const buf = sfxBuffers.get(key);
  if (!buf) { FALLBACK[key]?.(); return; }
  const src = ctx.createBufferSource(); const g = ctx.createGain();
  src.buffer = buf; src.playbackRate.value = rate; g.gain.value = (SFX_VOL[key] ?? 0.8) * vol;
  src.connect(g); g.connect(master); src.start();
}

/** Ganchos de SFX: el juego solo llama a estos nombres. */
export const sfx = {
  eat() { playSfx('eat', { rate: 0.95 + Math.random() * 0.12 }); },
  /** «om-nom-nom» al comer una presa (sintetizado, original). Con pausa mínima para que no sea cansador. */
  nom() { playSfx('nom', { minGap: 1400, rate: 0.96 + Math.random() * 0.1 }); },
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

/** Helpers de alineación (pruebas en tools/test-music-align.mjs). */
export const _align = {
  BPM, BEAT, BAR, MAX_WAIT, cueBpm, designedLoopSec, loopSec, wrapOff,
  phaseAt, nextSyncTime, phaseOffset, fadeDuration
};
