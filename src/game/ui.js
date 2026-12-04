/**
 * UI del kit Dinastía v1.3 (Botdolf). Todo el texto es HTML vivo, sale de
 * data/copy.es-CL.json, data/stages.json y data/sourcesList. Nunca se hornea.
 */
import { loadAtlas, spritesForStage, findSprite, applySprite, figureHtml } from './sprites.js?v=dep1203h';
import { attachBgVideo, videoWeakReason, bgPoster } from './bgvideo.js?v=dep1203h';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = (s) => String(s ?? '').replace(/\s*\[VERIFICAR[^\]]*\]/gi, '').trim();
const $ = (el, sel) => el.querySelector(sel);

const artCreditHtml = (opts = {}) => {
  const raw = clean(opts.credit || '');
  if (!raw) return '';
  const file = opts.creditUrl || '';
  const lic = opts.licenseUrl || '';
  const artist = clean(opts.creditArtist || '');
  let html = esc(raw);
  if (file && artist && html.includes(esc(artist))) {
    html = html.replace(esc(artist), `<a href="${esc(file)}" target="_blank" rel="noopener">${esc(artist)}</a>`);
  }
  if (lic && html.includes('CC BY-SA 4.0')) {
    html = html.replace('CC BY-SA 4.0', `<a href="${esc(lic)}" target="_blank" rel="noopener">CC BY-SA 4.0</a>`);
  }
  if (file && html.includes('Wikimedia Commons')) {
    html = html.replace('Wikimedia Commons', `<a href="${esc(file)}" target="_blank" rel="noopener">Wikimedia Commons</a>`);
  }
  return `<p class="card__credit">${html}</p>`;
};


const I = {
  play: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48" fill="none" aria-hidden="true"><path fill="currentColor" d="M14 8L40 24L14 40Z" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/></svg>',
  book: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48" fill="none" aria-hidden="true"><path fill="currentColor" d="M4 10C11 7 18 8 23 12V40C18 36 11 35 4 38Z"/><path fill="currentColor" d="M44 10C37 7 30 8 25 12V40C30 36 37 35 44 38Z"/></svg>',
  a11y: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48" fill="none" aria-hidden="true"><g fill="currentColor"><circle cx="24" cy="9" r="4.5"/><path d="M8 17H40V22H29.5V28L34 42H28.5L24 32L19.5 42H14L18.5 28V22H8Z"/></g></svg>',
  pause: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48" fill="none" aria-hidden="true"><g fill="currentColor"><rect x="11" y="9" width="9" height="30" rx="3"/><rect x="28" y="9" width="9" height="30" rx="3"/></g></svg>',
  jump: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48" fill="none" aria-hidden="true"><path fill="currentColor" d="M24 6L40 24H30V42H18V24H8Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  flap: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48" fill="none" aria-hidden="true"><defs><mask id="mfFlapHud" maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48"><rect width="48" height="48" fill="#fff"/><path d="M10 34C15 24 25 15 38 11M16 38C21 30 30 23 41 20M24 40C28 35 34 31 41 29" stroke="#000" stroke-width="2.4" stroke-linecap="round" fill="none"/></mask></defs><path fill="currentColor" mask="url(#mfFlapHud)" d="M4 38C4 20 20 6 44 6C42 10 40 12 36.5 14.5C40.5 13.5 44 14.5 46.5 16C44.5 20 41 22 37 23.5C40.5 23.5 43.5 25.5 45 28C42.5 31.5 38.5 33 33.5 33.5C36.5 34.5 38.5 36.5 38.5 39C30 43 14 45 4 38Z"/></svg>',
  check: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48" fill="none" aria-hidden="true"><path d="M10 25L20 35L38 13" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  refresh: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48" fill="none" aria-hidden="true"><path d="M38 24A14 14 0 1 1 30 11.5" stroke="currentColor" stroke-width="6" stroke-linecap="round"/><path fill="currentColor" d="M26 4L40 8L32 20Z"/></svg>',
  external: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48" fill="none" aria-hidden="true"><path d="M20 10H10a3 3 0 0 0-3 3v25a3 3 0 0 0 3 3h25a3 3 0 0 0 3-3V28M28 7h13v13M41 7L22 26" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  copy: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48" fill="none" aria-hidden="true"><rect x="14" y="14" width="26" height="28" rx="4" stroke="currentColor" stroke-width="4"/><path d="M34 10V8a3 3 0 0 0-3-3H11a3 3 0 0 0-3 3v26a3 3 0 0 0 3 3h3" stroke="currentColor" stroke-width="4"/></svg>',
  bone: '<img src="ui/svg/icon-bone.svg" alt="" width="30" height="30">',
  hourglass: '<img src="ui/svg/icon-hourglass.svg" alt="" width="30" height="30">',
  eggFull: '<img src="ui/svg/icon-egg-full.svg" alt="" width="34" height="34">',
  eggEmpty: '<img src="ui/svg/icon-egg-empty.svg" alt="" width="34" height="34">',
  close: '<img src="ui/svg/icon-close.svg" alt="" width="28" height="28">'
};

export function createUI(root, data = {}) {
  const copy = data.copy || {};
  const tCopy = copy.title || {};
  const hCopy = copy.hud || {};
  const dCopy = copy.datoReal || {};
  const sCopy = copy.sourcesScreen || {};
  const fCopy = copy.final || {};
  const howCopy = copy.howto || {};
  const inCopy = copy.intro || {};
  const atlas = loadAtlas(data.sprites || data);

  const ui = document.createElement('div');
  ui.className = 'ui-root';
  ui.dataset.screen = 'title';
  document.body.dataset.screen = 'title';
  ui.innerHTML = `
    <div class="kit-screen screen title" data-role="screen" hidden></div>
    <div class="dim is-hidden" data-role="dim"></div>
    <article class="card is-hidden" data-role="card" role="dialog" aria-modal="true" hidden></article>
    <div class="hud is-hidden" data-role="hud"></div>
    <div class="toast is-hidden" data-role="toast"></div>
    <div class="a11y-panel is-hidden" data-role="a11y" hidden></div>
    <div class="pause-panel is-hidden" data-role="pause" hidden></div>
  `;
  root.appendChild(ui);
  const screen = $(ui, '[data-role="screen"]');
  const dim = $(ui, '[data-role="dim"]');
  const card = $(ui, '[data-role="card"]');
  const hud = $(ui, '[data-role="hud"]');
  const toast = $(ui, '[data-role="toast"]');
  const a11y = $(ui, '[data-role="a11y"]');
  const pause = $(ui, '[data-role="pause"]');

  hud.innerHTML = `
    <div class="hud-top">
      <span class="chip hud-points">${I.bone}<span data-hud="points">0</span></span>
      <div class="meter" style="--p:0">
        <div class="meter__portrait" data-hud="portrait" style="background-image:url(ui/hud/portrait-s1-eodromaeus.webp)"></div>
        <div class="meter__bar">
          <div class="meter__fill"></div>
          <i class="meter__notch"></i><i class="meter__notch"></i><i class="meter__notch"></i>
          <div class="meter__branches" aria-hidden="true"><span><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="18" height="18" fill="none" aria-hidden="true"><path fill="currentColor" d="M24 3L35 18H29L38 31H27V43H21V31H10L19 18H13Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg></span><span><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="18" height="18" fill="none" aria-hidden="true"><path fill="currentColor" d="M24 3L35 18H29L38 31H27V43H21V31H10L19 18H13Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg></span><span><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="18" height="18" fill="none" aria-hidden="true"><path fill="currentColor" d="M24 3L35 18H29L38 31H27V43H21V31H10L19 18H13Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg></span><span><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="18" height="18" fill="none" aria-hidden="true"><path fill="currentColor" d="M24 3L35 18H29L38 31H27V43H21V31H10L19 18H13Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg></span></div>
        </div>
      </div>
      <span class="chip chip--orange hud-timer" data-hud="timer-wrap" hidden>${I.hourglass}<span data-hud="timer">0 s</span></span>
      <button class="rbtn rbtn--a11y a11y" type="button" data-act="a11y" aria-label="${esc(tCopy.a11yLabel || 'Accesibilidad')}">${I.a11y}</button>
    </div>
    <div class="hud-sub">
      <span class="badge-stage" data-hud="badge">Etapa 1 de 4</span>
      <div class="eggs" data-hud="eggs"></div>
    </div>
    <div class="ctrl-left">
      <div class="dpad" role="application" aria-label="${esc(howCopy.move || 'Mover')}">
        <img class="dpad__base" src="ui/hud/dpad-base.svg" alt="">
        <img class="dpad__knob" src="ui/hud/dpad-knob.svg" alt="">
      </div>
      <button class="rbtn rbtn--pause" type="button" data-act="pause" aria-label="${esc(hCopy.pause || 'Pausa')}">${I.pause}</button>
    </div>
    <div class="ctrl-right">
      <div class="impulse is-hidden" data-hud="impulse" role="status" aria-live="polite"><span data-hud="impulse-text"></span><i class="impulse__bar"><b data-hud="impulse-fill"></b></i></div>
      <button class="rbtn rbtn--jump" type="button" data-act="jump" aria-label="${esc(hCopy.jump || 'Saltar')}">${I.jump}</button>
    </div>
    <button class="btn btn--primary rex-offer is-hidden" type="button" data-hud="offer"></button>
    <div class="threat is-hidden" data-hud="threat">
      <div class="threat__artwrap"><img data-hud="threat-sprite" alt="" hidden></div>
      <div class="threat__edge"><img src="ui/hud/threat-edge-arrow.svg" alt=""></div>
      <div class="threat__label ring">
        <span class="threat__hdr">${esc(hCopy.threatHeader || 'Amenaza')}</span>
        <span class="threat__name" data-hud="threat-name"></span>
      </div>
    </div>
  `;

  a11y.innerHTML = `
    <h2>${esc(tCopy.a11yLabel || 'Accesibilidad')}</h2>
    <div class="a11y-row"><span>Menos movimiento</span><button class="btn btn--sm" type="button" data-a11y="motion">No</button></div>
    <div class="a11y-row"><span>Calidad</span><button class="btn btn--sm" type="button" data-a11y="quality">Alta</button></div>
    <div class="a11y-row"><span>Sonido</span><button class="btn btn--sm" type="button" data-a11y="sound">Sí</button></div>
    <button class="btn btn--primary btn--block" type="button" data-act="a11y-close" style="margin-top:12px">Cerrar</button>
  `;
  pause.innerHTML = `
    <h2>${esc(hCopy.pause || 'Pausa')}</h2>
    <button class="btn btn--primary btn--block" type="button" data-act="resume" style="margin-top:8px">Continuar</button>
  `;

  let onClose = null;
  let openedAt = 0;
  let lockMs = 0;
  let lockTimer = 0;
  let lockTick = 0;
  let toastTimer = 0;
  let current = 'title';
  let reduceMotion = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion) document.documentElement.classList.add('ui-reduce-motion');
  const optionFns = { quality: null, sound: null };
  let pauseCb = { on: null, off: null };

  const setScreen = (name) => {
    current = name;
    ui.dataset.screen = name; document.body.dataset.screen = name;
  };

  const hideModals = () => {
    dropBgVideo();
    clearLock();
    card.classList.add('is-hidden');
    card.hidden = true;
    dim.classList.add('is-hidden');
    screen.style.background = '';
    screen.hidden = true;
    screen.classList.add('is-hidden');
    a11y.classList.add('is-hidden'); a11y.hidden = true;
    pause.classList.add('is-hidden'); pause.hidden = true;
  };

  const lockButtons = (root) => {
    if (!root) return [];
    if (root.nodeType === 1 && root.matches?.('.btn, [data-act="continue"], .cont')) return [root];
    if (root.length != null && !root.tagName) return [...root].filter(Boolean);
    return [...(root.querySelectorAll?.('.btn, [data-act="continue"], .cont') || [])];
  };

  const clearLock = () => {
    clearTimeout(lockTimer);
    clearInterval(lockTick);
    lockTimer = 0;
    lockTick = 0;
  };

  const isLocked = () => performance.now() - openedAt < lockMs;

  const nudgeLocked = () => {
    for (const btn of ui.querySelectorAll('.btn.is-locked')) {
      btn.classList.remove('is-nudge');
      void btn.offsetWidth;
      btn.classList.add('is-nudge');
    }
  };

  const openLock = (ms, btns) => {
    openedAt = performance.now();
    lockMs = ms || 0;
    clearLock();
    const list = lockButtons(btns);
    const apply = (locked, left) => {
      for (const btn of list) {
        btn.classList.toggle('is-locked', locked);
        if (locked) btn.setAttribute('aria-disabled', 'true');
        else {
          btn.removeAttribute('aria-disabled');
          btn.classList.remove('is-nudge');
        }
        if (locked && lockMs > 1000 && left > 0) btn.dataset.wait = String(left);
        else delete btn.dataset.wait;
      }
    };
    if (!lockMs || !list.length) {
      apply(false, 0);
      return;
    }
    const tick = () => {
      const leftMs = lockMs - (performance.now() - openedAt);
      if (leftMs <= 0) { clearLock(); apply(false, 0); return; }
      apply(true, Math.max(1, Math.ceil(leftMs / 1000)));
    };
    tick();
    lockTick = setInterval(tick, 200);
  };

  const prefetchBg = (bg) => {
    if (!bg) return;
    const land = `ui/bg/${bg}-1920x1080.webp`;
    const port = `ui/bg/${bg}-1170x2532.webp`;
    [land, port].forEach((href) => { const l = document.createElement('link'); l.rel = 'prefetch'; l.as = 'image'; l.href = href; document.head.appendChild(l); });
  };

  // ---- videos de fondo (título / final): el webp del CSS es el respaldo
  const VIDEO = { title: 'ui/video/dinastia-title-loop-v1.mp4', final: 'ui/video/dinastia-final-gallina-v1.mp4' };
  let bgv = null;
  let videoPolicy = () => ({ low: false });
  const dropBgVideo = () => { bgv?.dispose(); bgv = null; };
  // En vertical (retrato) un video 16:9 con cover deja ver ~25 % del cuadro (dino/gallina cortados): ahí se usa el webp vertical.
  const wideEnough = () => (window.innerWidth || 1) / (window.innerHeight || 1) >= 1.1;
  const videoOk = () => wideEnough() && !videoWeakReason(!!videoPolicy().low, reduceMotion);

  const showKitScreen = (cls, html) => {
    dropBgVideo();
    hideModals();
    hud.classList.add('is-hidden');
    screen.style.background = '';
    screen.className = `kit-screen screen ${cls}`;
    screen.innerHTML = html;
    screen.hidden = false;
    screen.classList.remove('is-hidden');
    dim.classList.add('is-hidden');
  };

  const showOverlayCard = (cls, html, { lock = 0, bg = '', dimStyle = '' } = {}) => {
    hideModals();
    if (bg) {
      screen.style.background = '';
      screen.className = `kit-screen screen ${bg}`;
      screen.innerHTML = dimStyle
        ? `<div class="dim" style="${dimStyle}"></div>`
        : '<div class="dim"></div>';
      screen.hidden = false;
      screen.classList.remove('is-hidden');
    } else {
      screen.hidden = true;
      screen.classList.add('is-hidden');
      dim.classList.remove('is-hidden');
    }
    card.className = `card ${cls}`;
    card.innerHTML = html;
    card.classList.remove('is-hidden');
    card.hidden = false;
    openLock(lock, card);
    card.querySelectorAll('[data-act="continue"], .cont').forEach((b) => {
      b.addEventListener('click', (e) => { e.stopPropagation(); api.close(); });
    });
    card.querySelectorAll('a[href]').forEach((a) => {
      a.addEventListener('click', (e) => e.stopPropagation());
    });
  };

  const api = {
    root: ui,
    setVideoPolicy(fn) { videoPolicy = fn; },
    /** ¿Se puede usar el video del final? (devuelve su descripción o null → usar webp + fanfarria) */
    endVideo() { return videoOk() ? { src: VIDEO.final, poster: bgPoster('bg-final') } : null; },
    cardOpen() { if (current === 'play') return false; return !card.classList.contains('is-hidden') || (screen && !screen.hidden); },
    close(force = false) {
      if (!force && isLocked()) { nudgeLocked(); return false; }
      hideModals();
      const cb = onClose; onClose = null;
      cb?.();
      return true;
    },
    showHud(v) {
      hud.classList.toggle('is-hidden', !v);
      if (v) { setScreen('play'); hideModals(); hud.classList.remove('is-hidden'); }
    },
    setStage(stage, n = 4) {
      const i = (stage.n || 1);
      const badge = hCopy.stageBadge ? hCopy.stageBadge.replace('{n}', String(i)) : `Etapa ${i} de ${n}`;
      const el = $(hud, '[data-hud="badge"]');
      if (el) el.textContent = badge;
      const port = stage.ui?.portrait || `ui/hud/portrait-s${i}-eodromaeus.webp`;
      const p = $(hud, '[data-hud="portrait"]');
      if (p) p.style.backgroundImage = `url(${port})`;
      prefetchBg(stage.ui?.bg);
      const useFlap = !!stage.fly;
      const btn = $(hud, '.rbtn--jump');
      if (btn) {
        btn.dataset.act = useFlap ? 'flap' : 'jump';
        btn.classList.toggle('is-flap', useFlap);
        btn.setAttribute('aria-label', useFlap ? (hCopy.flap || 'Aletear') : (hCopy.jump || 'Saltar'));
        btn.innerHTML = useFlap ? I.flap : I.jump;
      }
    },
    update({ label, progress, lives, maxLives, score, time, timer, impulse } = {}) {
      if (impulse) {
        const el = $(hud, '[data-hud="impulse"]');
        let txt = '';
        if (impulse.bursting) txt = hCopy.impulseGo || '¡Impulso!';
        else if (impulse.cd > 0.001) txt = (hCopy.impulseIn || 'Impulso en {n} s').replace('{n}', String(Math.ceil(impulse.cd)));
        else if (impulse.broke) txt = hCopy.impulseReady || 'Sin puntos · impulso listo';
        if (el) {
          el.classList.toggle('is-hidden', !txt);
          el.classList.toggle('is-ready', !impulse.cd && !!txt);
          el.classList.toggle('is-pulse', !!impulse.pulse);
          if (txt) {
            const tx = $(hud, '[data-hud="impulse-text"]'); if (tx.textContent !== txt) tx.textContent = txt;
            $(hud, '[data-hud="impulse-fill"]').style.width = `${Math.round((impulse.total ? 1 - Math.min(1, impulse.cd / impulse.total) : 1) * 100)}%`;
          }
        }
      }
      const pts = $(hud, '[data-hud="points"]');
      if (pts) pts.textContent = score ?? 0;
      const meter = $(hud, '.meter');
      if (meter != null && progress != null) {
        meter.style.setProperty('--p', String(Math.max(0, Math.min(1, progress))));
        const fill = $(hud, '.meter__fill');
        if (fill) fill.style.width = `calc((100% - 6px) * ${Math.max(0, Math.min(1, progress))})`;
      }
      const eggs = $(hud, '[data-hud="eggs"]');
      if (eggs && lives != null) {
        const max = maxLives ?? 3;
        eggs.innerHTML = Array.from({ length: max }, (_, i) => (i < lives ? I.eggFull : I.eggEmpty)).join('');
      }
      const wrap = $(hud, '[data-hud="timer-wrap"]');
      if (wrap) {
        if (timer == null || timer === false) wrap.hidden = true;
        else {
          wrap.hidden = false;
          const sec = typeof timer === 'number' ? timer : timer.seconds;
          $(hud, '[data-hud="timer"]').textContent = `${Math.max(0, Math.ceil(sec))} ${hCopy.timerUnit || 's'}`;
          wrap.classList.toggle('is-pulse', sec <= 5);
        }
      }
    },
    setThreat({ name, suffix = '', visible = false, rot = 0, mirror = false, stage } = {}) {
      const el = $(hud, '[data-hud="threat"]');
      if (!el) return;
      el.classList.toggle('is-hidden', !visible);
      if (visible) {
        el.style.setProperty('--rot', `${rot}deg`);
        $(hud, '[data-hud="threat-name"]').innerHTML = `<i>${esc(name)}</i>${suffix ? `<span>${esc(suffix)}</span>` : ''}`;
        const img = $(hud, '[data-hud="threat-sprite"]');
        const def = findSprite(atlas, { species: name, stage, role: 'threat' });
        if (img && def) { applySprite(img, def, { mirror, height: 56 }); img.hidden = false; }
        else if (img) img.hidden = true;
      }
    },
    /** Oferta de evolución alternativa (árbol de habilidades). null = oculta. */
    setOffer(o) {
      const b = $(hud, '[data-hud="offer"]');
      if (!b) return;
      if (!o) { if (!b.classList.contains('is-hidden')) b.classList.add('is-hidden'); b.dataset.key = ''; return; }
      const key = `${o.id}|${o.ready}|${o.missing}`;
      if (b.dataset.key === key) return;
      b.dataset.key = key; b.dataset.id = o.id;
      b.classList.remove('is-hidden');
      b.classList.toggle('is-off', !o.ready);
      b.setAttribute('aria-disabled', o.ready ? 'false' : 'true');
      b.textContent = o.ready ? `${o.label} · ${o.cost} pts` : `${o.label} · ${o.cost} pts (faltan ${o.missing})`;
    },
    bindOffer(fn) {
      const b = $(hud, '[data-hud="offer"]');
      b?.addEventListener('click', () => fn(b.dataset.id));
    },
    banner(text, ms = 1500) {
      toast.textContent = clean(text);
      toast.classList.remove('is-hidden');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toast.classList.add('is-hidden'), ms);
    },
    floatPoints(x, y, text = '+10') {
      const el = document.createElement('div');
      el.className = 'float-points';
      el.textContent = text;
      el.style.left = `${x}px`; el.style.top = `${y}px`;
      ui.appendChild(el);
      setTimeout(() => el.remove(), 450);
    },
    bindOptions({ quality, sound }) {
      optionFns.quality = quality;
      optionFns.sound = sound;
      const paint = () => {
        const q = $(a11y, '[data-a11y="quality"]');
        const s = $(a11y, '[data-a11y="sound"]');
        const m = $(a11y, '[data-a11y="motion"]');
        if (q && quality) q.textContent = quality.get() === 'high' ? 'Alta' : 'Baja';
        if (s && sound) s.textContent = sound.get() ? 'Sí' : 'No';
        if (m) m.textContent = reduceMotion ? 'Sí' : 'No';
      };
      a11y.addEventListener('click', (e) => {
        const b = e.target.closest('[data-a11y]');
        if (!b) return;
        const k = b.dataset.a11y;
        if (k === 'quality') quality?.toggle();
        if (k === 'sound') sound?.toggle();
        if (k === 'motion') {
          reduceMotion = !reduceMotion;
          document.documentElement.classList.toggle('ui-reduce-motion', reduceMotion);
          if (data.settings) data.settings.reduceMotion = reduceMotion;
        }
        paint();
      });
      paint();
      return paint;
    },
    bindPause(on, off) { pauseCb = { on, off }; },
    isReducedMotion() { return reduceMotion; },

    /** GWE-49: pantalla previa al título con el hallazgo chileno. El clic en «Continuar» es el gesto que desbloquea la música. */
    showPrologue({ onContinue } = {}) {
      setScreen('intro');
      onClose = null;
      showKitScreen('title intro', `
        <div class="card intro-card" role="dialog" aria-modal="true" aria-labelledby="intro-title">
          <h2 class="card__species" id="intro-title">${esc(inCopy.title || 'Un hallazgo chileno')}</h2>
          <p class="card__body">${esc(inCopy.p1 || '')}</p>
          <p class="card__body">${esc(inCopy.p2 || '')}</p>
          ${inCopy.sourceChip ? `<div class="card__foot"><span class="chip-source">${I.check}${esc(inCopy.sourceChip)}</span></div>` : ''}
          <button class="btn btn--primary btn--block" type="button" data-act="intro-continue">${esc(inCopy.button || copy.continue || 'Continuar')}</button>
        </div>
      `);
      openLock(0);
      screen.querySelector('[data-act="intro-continue"]').addEventListener('click', (e) => {
        e.stopPropagation();
        onContinue?.();
      });
    },

    showTitle({ onPlay, onSources } = {}) {
      setScreen('title');
      onClose = onPlay;
      showKitScreen('title', `
        <img class="wordmark" src="ui/wordmark/wordmark-dinastia.svg" alt="${esc(tCopy.wordmark || 'Dinastía')} — ${esc(tCopy.subtitle || 'Evolución o extinción')}">
        <div class="stack">
          <button class="btn btn--primary btn--block" type="button" data-act="play">${I.play}${esc(tCopy.play || 'Jugar')}</button>
          <button class="btn btn--block" type="button" data-act="sources">${I.book}${esc(tCopy.sources || 'Fuentes')}</button>
        </div>
        <button class="rbtn rbtn--a11y a11y" type="button" data-act="a11y" aria-label="${esc(tCopy.a11yLabel || 'Accesibilidad')}">${I.a11y}</button>
        <div class="foot">${esc(tCopy.footer || 'Concurso Chile Re-Descubre')}</div>
      `);
      screen.querySelector('[data-act="play"]').addEventListener('click', () => api.close(true));
      screen.querySelector('[data-act="sources"]').addEventListener('click', () => onSources?.());
      if (videoOk()) bgv = attachBgVideo(screen, { src: VIDEO.title, poster: bgPoster('bg-title'), loop: true, position: 'left' });
      openLock(0);
    },

    showHowto(cb) {
      setScreen('howto');
      onClose = cb;
      showOverlayCard('howto', `
        <h2 class="card__species">${esc(howCopy.title || 'Cómo jugar')}</h2>
        <p class="card__body">${esc(howCopy.text || '')}</p>
        <div class="howto-row"><img src="ui/hud/dpad-base.svg" alt="" width="64" height="64"><span>${esc(howCopy.move || 'Mueve')}</span></div>
        <div class="howto-row"><span class="howto-acts"><button class="rbtn rbtn--pause" type="button" tabindex="-1" style="background:var(--orange);--pause:56px" aria-hidden="true">${I.jump}</button><button class="rbtn rbtn--pause" type="button" tabindex="-1" style="background:var(--orange);--pause:56px" aria-hidden="true">${I.flap}</button></span><span>${esc(howCopy.jump || 'Salta o aletea')}</span></div>
        <div class="howto-row kbd-row"><span><kbd>←</kbd> <kbd>↑</kbd> <kbd>→</kbd> <kbd>↓</kbd> ${esc(howCopy.keys || 'Flechas o WASD')}</span><span><kbd>${esc(howCopy.space || 'Espacio')}</kbd></span></div>
        <button class="btn btn--primary btn--block" type="button" data-act="continue">${esc(howCopy.go || '¡Vamos!')}</button>
      `, { lock: 800, bg: 'bg-s1' });
    },

    showStageCard(opts, cb) {
      setScreen('card');
      onClose = cb;
      const name = clean(opts.species || opts.title || '');
      const italic = opts.italic !== false;
      const src = clean(opts.source || '');
      const illu = opts.illustration;
      const note = clean(opts.note || '');
      const bg = opts.bg || 'bg-s1';
      const stageN = opts.stageN || 0;
      const pack = (opts.sprites || (stageN ? spritesForStage(atlas, stageN) : [])).filter((sp) =>
        (sp.role === 'player' || sp.role === 'threat') && !String(sp.id || '').includes('-flap')
      );
      const castHtml = pack.length
        ? `<div class="card__cast">${pack.map((sp) => figureHtml(sp, { height: 54, caption: esc(clean(sp.species || '')), italic: sp.role === 'player' })).join('')}</div>`
        : '';
      showOverlayCard('stagecard', `
        <div class="card__chips">
          ${opts.period ? `<span class="chip chip--paper ring-s">${esc(clean(opts.period))}</span>` : ''}
          ${opts.place ? `<span class="chip chip--paper ring-s">${esc(clean(opts.place))}</span>` : ''}
        </div>
        <div class="card__illu">${illu ? `<img src="${esc(illu)}" alt="">` : ''}<span class="tag">${esc(opts.caption || hCopy.caption || 'Ilustración / reconstrucción artística')}</span></div>
        <div class="card__txt">
          <h2 class="card__species">${italic ? `<i>${esc(name)}</i>` : esc(name)}</h2>
          <p class="card__body">${esc(clean(opts.text || ''))}</p>
          ${note ? `<p class="card__note">${esc(note)}</p>` : ''}
          <div class="card__foot">${src ? `<span class="chip-source">${I.check}${esc(src)}</span>` : ''}</div>
          <button class="btn btn--primary btn--block cont" type="button" data-act="continue">${esc(opts.button || copy.continue || 'Continuar')}</button>
        </div>
        ${castHtml}
      `, { lock: opts.lock ?? 3000, bg });
    },

    showBridge(opts, cb) {
      setScreen('bridge');
      onClose = cb;
      showKitScreen('', `
        <div class="safe" style="display:grid;place-items:center;text-align:center;background:#0B3B4A">
          <p style="font-family:var(--font-display);font-weight:800;font-size:calc(var(--fs-stage-title)*1.1);color:var(--cream);max-width:20ch;margin:0">${esc(clean(opts.text || copy.bridge?.text || ''))}</p>
        </div>
      `);
      screen.style.background = '#0B3B4A';
      openLock(opts.lock ?? 2000, screen);
      // auto-advance after lock on demo; click also works (no once: un clic durante el candado no debe consumir el listener)
      const onBridge = () => { if (api.close()) screen.removeEventListener('click', onBridge); };
      screen.addEventListener('click', onBridge);
    },

    showFinal(opts, cb) {
      setScreen('final');
      onClose = cb;
      const line1 = clean(opts.line1 || fCopy.line1 || '');
      const line2 = clean(opts.line2 || fCopy.line2 || '');
      const vid = opts.video && videoOk() ? opts.video : null;
      showKitScreen(`bg-final${vid ? ' fin-pre' : ''}`, `
        <div class="panel-ink fin-panel"><span class="l1">${esc(line1)}</span><span class="l2">${esc(line2)}</span></div>
        <div class="bubble fin-bubble"><svg class="bubble__tail" viewBox="0 0 30 44" aria-hidden="true"><path class="tail-fill" d="M30 3L2 22L30 41Z"/><rect class="tail-fill" x="26" y="5" width="4" height="34"/><path class="tail-line" d="M28.5 3.5L2 22L28.5 40.5"/></svg>${esc(opts.cluck || fCopy.cluck || '¡Coc, coc!')}</div>
        <div class="fin-btns">
          <button class="btn" type="button" data-act="again">${I.refresh}${esc(fCopy.again || 'Jugar de nuevo')}</button>
          <button class="btn btn--primary" type="button" data-act="fact">${esc(fCopy.seeFact || 'Ver el dato real')}</button>
        </div>
      `);
      screen.querySelector('[data-act="fact"]').addEventListener('click', () => {
        if (isLocked()) { nudgeLocked(); return; }
        const fn = onClose; onClose = null; fn?.('fact');
      });
      screen.querySelector('[data-act="again"]').addEventListener('click', () => {
        if (isLocked()) { nudgeLocked(); return; }
        const fn = opts.onAgain; onClose = null; hideModals(); fn?.();
      });
      const guarded = [...screen.querySelectorAll('.fin-panel, .fin-bubble, .fin-btns')];
      let revealed = false;
      const reveal = () => {
        if (revealed) return;
        revealed = true;
        guarded.forEach((g) => { g.inert = false; });
        screen.classList.add('is-reveal');
        opts.onReveal?.();
        openLock(800, screen);
      };
      if (!vid) { reveal(); return; }
      // video: se ve completo (con su audio), queda en el último cuadro (= bg-final) y entonces aparecen los textos
      guarded.forEach((g) => { g.inert = true; });
      bgv = attachBgVideo(screen, {
        src: vid.src, poster: vid.poster, loop: false, audio: true, position: 'center',
        muted: vid.isMuted, onMute: vid.onMute,
        onPlaying: (info) => opts.onVideoStart?.(info),
        onEnded: reveal,
        onFail: (why) => { bgv = null; reveal(); opts.onVideoFail?.(why); }
      });
      // toque / Espacio / Enter durante el video: salta al último cuadro
      const skip = () => { if (!revealed) bgv?.skip(); };
      screen.addEventListener('pointerdown', skip, { once: true });
    },

    showDatoReal(opts, cb) {
      setScreen('dato');
      onClose = cb;
      showOverlayCard('dato-card', `
        <div class="dato-head"><span class="badge">${esc(dCopy.badge || 'Dato real: sale del huevo')}</span></div>
        <div class="embryo">
          <img src="ui/end/embryo-egg.webp" alt="Embrión de pollo dentro del huevo; el peroné está resaltado en naranja">
          <div class="lab">
            <svg class="arrow" viewBox="0 0 120 60" aria-hidden="true"><path d="M114 30H18M18 30l16-14M18 30l16 14" stroke="#D94A00" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
            <span class="embryo__label">${esc(dCopy.label || 'peroné')}</span>
          </div>
        </div>
        <p class="card__body dtext">${esc(clean(opts.text || dCopy.text || ''))}</p>
        <div class="card__foot">
          <span class="chip-source">${I.check}${esc(dCopy.sourceChip || 'Fuente: Botelho et al., 2016, Evolution')}</span>
          <span class="chip-source" style="box-shadow:none;background:transparent">${esc(dCopy.caption || 'Ilustración artística')}</span>
        </div>
        <div class="dbtns">
          <button class="btn btn--primary" type="button" data-act="sources">${I.book}${esc(dCopy.seeSources || 'Ver fuentes')}</button>
          <button class="btn" type="button" data-act="again">${I.refresh}${esc(dCopy.again || 'Jugar de nuevo')}</button>
        </div>
      `, { lock: opts.lock ?? 2000, bg: 'bg-final dato-bg', dimStyle: 'background:rgba(11,59,74,.35);backdrop-filter:none' });
      card.querySelector('[data-act="sources"]').addEventListener('click', () => { if (isLocked()) { nudgeLocked(); return; } const fn = onClose; onClose = null; fn?.('sources'); });
      card.querySelector('[data-act="again"]').addEventListener('click', () => { if (isLocked()) { nudgeLocked(); return; } const fn = opts.onAgain; onClose = null; hideModals(); fn?.(); });
    },

    showSources(cb) {
      setScreen('sources');
      onClose = cb;
      const items = data.sourcesList?.items || [];
      const rows = items.map((it) => {
        const apa = clean(it.apa || '');
        const doi = it.doi || '';
        const used = esc(it.usedBy || '');
        const ver = it.verified ? ` · ${esc(sCopy.verified || 'verificado')}` : '';
        const openLbl = it.openLabel || sCopy.open || 'Abrir DOI';
        const open = doi ? `<a class="btn btn--sm" href="${esc(doi)}" target="_blank" rel="noopener">${I.external}${esc(openLbl)}</a>` : '';
        return `<div class="src"><div class="src__stage">${used}${ver}</div><p class="src__apa">${esc(apa)}</p><div class="src__row">${open}<button class="btn btn--sm btn--primary" type="button" data-copy="${esc(apa)}">${I.copy}${esc(sCopy.copy || 'Copiar')}</button></div></div>`;
      }).join('');
      showOverlayCard('sources-card', `
        <h2 class="card__species">${esc(sCopy.title || 'Fuentes')}</h2>
        <p class="card__body">${esc(sCopy.intro || '')}</p>
        <div class="src-wrap">${rows}</div>
        <div class="qr-placeholder">
          <div class="qrbox">QR</div>
          <p><span class="ph">Placeholder</span>${esc(sCopy.qrNote || 'QR al documento completo de fuentes (por definir)')}</p>
        </div>
        <p class="card__note">${esc(sCopy.credits || '')}</p>
        ${(sCopy.artCredits || []).map((c) => artCreditHtml(c)).join('')}
        <button class="btn btn--primary btn--block" type="button" data-act="continue">${esc(sCopy.back || 'Volver')}</button>
      `, { lock: 350, bg: 'bg-title' });
      card.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async (e) => {
        e.stopPropagation();
        try { await navigator.clipboard.writeText(b.getAttribute('data-copy') || ''); b.classList.add('is-copied'); } catch {}
      }));
    },

    showDeath(opts, cb) {
      setScreen('dead');
      onClose = cb;
      showOverlayCard('simple', `
        <h2 class="card__species">${esc(clean(opts.title || '¡Te atraparon!'))}</h2>
        <p class="card__body">${esc(clean(opts.text || 'Pasa en la naturaleza. Inténtalo de nuevo.'))}</p>
        <button class="btn btn--primary btn--block" type="button" data-act="continue">${I.refresh}${esc(opts.button || 'Reintentar')}</button>
      `, { lock: opts.lock ?? 350, bg: opts.bg || '' });
    },

    /**
     * Compatibilidad con el motor: despacha a la pantalla del kit según variant.
     */
    showCard(opts = {}, cb) {
      const v = opts.variant || 'card';
      if (v === 'sources') return api.showSources(cb);
      if (v === 'bridge') return api.showBridge(opts, cb);
      if (v === 'dead') return api.showDeath(opts, cb);
      if (v === 'howto') return api.showHowto(cb);
      if (v === 'fanfare' || v === 'reveal' || v === 'ending') {
        return api.showFinal({ line1: opts.text, line2: opts.extra, onAgain: opts.onAgain }, cb);
      }
      if (v === 'fact') return api.showDatoReal(opts, cb);
      if (v === 'cameo' || !opts.illustration) {
        setScreen(v === 'cameo' ? 'cameo' : 'card');
        onClose = cb;
        const illu = opts.illustration;
        const alt = clean(opts.illustrationAlt || opts.title || '');
        showOverlayCard(illu ? 'simple simple--illu' : 'simple', `
          ${illu ? `<figure class="card__illu-wrap"><div class="card__illu card__illu--contain"><img src="${esc(illu)}" alt="${esc(alt)}"></div>${artCreditHtml(opts)}</figure>` : artCreditHtml(opts)}
          <div class="card__txt">
            ${opts.kicker ? `<p class="card__note">${esc(clean(opts.kicker))}</p>` : ''}
            ${opts.title ? `<h2 class="card__species">${esc(clean(opts.title))}</h2>` : ''}
            <p class="card__body">${esc(clean(opts.text || ''))}</p>
            ${opts.note ? `<p class="card__note">${esc(clean(opts.note))}</p>` : ''}
            ${opts.sources ? `<div class="card__foot"><span class="chip-source">${I.check}${esc(Array.isArray(opts.sources) ? opts.sources.join(' · ') : opts.sources)}</span></div>` : ''}
            <button class="btn btn--primary btn--block" type="button" data-act="continue">${esc(opts.button || copy.continue || 'Continuar')}</button>
          </div>
        `, { lock: opts.lock ?? 3000, bg: opts.bg || '' });
        return;
      }
      return api.showStageCard(opts, cb);
    }
  };

  // Delegated continue / close
  ui.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="continue"], .cont')) { api.close(); return; }
    if (e.target.closest('[data-act="a11y"]')) {
      const open = a11y.classList.contains('is-hidden');
      a11y.classList.toggle('is-hidden', !open); a11y.hidden = !open;
      return;
    }
    if (e.target.closest('[data-act="a11y-close"]')) { a11y.classList.add('is-hidden'); a11y.hidden = true; return; }
    if (e.target.closest('[data-act="pause"]') && current === 'play') {
      pause.classList.remove('is-hidden'); pause.hidden = false;
      dim.classList.remove('is-hidden');
      pauseCb.on?.();
      return;
    }
    if (e.target.closest('[data-act="resume"]')) {
      pause.classList.add('is-hidden'); pause.hidden = true;
      dim.classList.add('is-hidden');
      pauseCb.off?.();
    }
  });

  return api;
}
