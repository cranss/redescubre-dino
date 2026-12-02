/**
 * UI en DOM (la reemplaza / viste Botdolf): tarjetas de texto (título, intro
 * de etapa, muerte, final) y HUD (puntos, vidas, energía, tiempo).
 * Tarjeta: Enter / Espacio / tocar en cualquier parte la cierra.
 */
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createUI(root) {
  const hud = document.createElement('div');
  hud.className = 'hud is-hidden';
  hud.innerHTML = `
    <div class="hud__stage"><b class="hud__title"></b><span class="hud__species"></span></div>
    <div class="hud__goal"><span class="hud__label"></span><div class="bar"><i class="bar__fill hud__progress"></i></div></div>
    <div class="hud__row"><span class="hud__lives"></span><span class="hud__score"></span><span class="hud__time"></span></div>
    <div class="hud__stamina"><span>Energía</span><div class="bar bar--thin"><i class="bar__fill hud__energy"></i></div></div>`;
  const opts = document.createElement('div');
  opts.className = 'opts';
  opts.innerHTML = '<button type="button" class="opt opt--quality"></button><button type="button" class="opt opt--sound"></button>';
  const card = document.createElement('div');
  card.className = 'card is-hidden';
  card.innerHTML = '<div class="card__box"><p class="card__kicker"></p><h1 class="card__title"></h1><div class="card__chips"></div><p class="card__text"></p><p class="card__extra"></p><p class="card__note"></p><div class="card__src"></div><div class="card__btns"><button type="button" class="card__btn card__btn--2"></button><button type="button" class="card__btn card__btn--1"></button></div><p class="card__hint"></p></div>';
  const banner = document.createElement('div');
  banner.className = 'banner is-hidden';
  root.append(hud, opts, card, banner);

  const $ = (el, sel) => el.querySelector(sel);
  let onClose = null;
  let openedAt = 0;
  let lockMs = 350;
  let onSecondary = null;
  const btn1 = card.querySelector('.card__btn--1');
  const btn2 = card.querySelector('.card__btn--2');
  let lockTimer = 0;
  const close = (force = false) => {
    if (card.classList.contains('is-hidden') || (force !== true && performance.now() - openedAt < lockMs)) return false;
    card.classList.add('is-hidden');
    const fn = onClose; onClose = null;
    fn?.();
    return true;
  };
  // tocar en cualquier parte sigue; el botón secundario (Fuentes) no cierra
  card.addEventListener('click', (e) => { if (e.target.closest('.card__btn--2')) { e.stopPropagation(); onSecondary?.(); return; } close(); });
  card.addEventListener('touchend', (e) => { if (e.target.closest('.card__btn--2')) return; e.preventDefault(); close(); }, { passive: false });
  let bannerTimer = 0;

  return {
    cardOpen: () => !card.classList.contains('is-hidden'),
    close,
    showCard({ kicker = '', title = '', chips = [], text = '', extra = '', note = '', sources = [], button = 'Continuar', secondary = null, variant = '', lock = 350, hint = null }, cb) {
      $(card, '.card__kicker').textContent = kicker;
      $(card, '.card__title').textContent = title;
      const chipsEl = $(card, '.card__chips');
      chipsEl.replaceChildren(...chips.filter(Boolean).map((c) => { const b = document.createElement('span'); b.className = 'chip'; b.textContent = c; return b; }));
      $(card, '.card__text').textContent = text;
      $(card, '.card__extra').innerHTML = esc(extra).replace(/\n/g, '<br>');
      $(card, '.card__note').textContent = note;
      const srcEl = $(card, '.card__src');
      srcEl.replaceChildren(...sources.map((c) => { const b = document.createElement('span'); b.className = 'chip chip--src'; b.textContent = `Fuente: ${c}`; return b; }));
      btn1.textContent = button;
      btn2.textContent = secondary?.label || '';
      btn2.classList.toggle('is-hidden', !secondary);
      onSecondary = secondary?.onClick || null;
      $(card, '.card__hint').textContent = hint ?? (matchMedia('(pointer: coarse)').matches ? 'Toca para seguir' : 'Enter o clic para seguir');
      card.dataset.variant = variant;
      card.classList.remove('is-hidden');
      openedAt = performance.now();
      lockMs = lock;
      btn1.classList.toggle('is-locked', lock > 1000);
      clearTimeout(lockTimer);
      if (lock > 1000) lockTimer = setTimeout(() => btn1.classList.remove('is-locked'), lock);
      onClose = cb;
    },
    showHud(v) { hud.classList.toggle('is-hidden', !v); },
    setStage(stage, n = 4) {
      $(hud, '.hud__title').textContent = `${stage.title} de ${n} · ${stage.name}`;
      $(hud, '.hud__species').textContent = stage.chips?.period || '';
    },
    update({ label, progress, lives, maxLives, score, time, energy }) {
      $(hud, '.hud__label').textContent = label;
      $(hud, '.hud__progress').style.transform = `scaleX(${Math.max(0, Math.min(1, progress))})`;
      $(hud, '.hud__lives').textContent = '♥'.repeat(Math.max(0, lives)) + '♡'.repeat(Math.max(0, maxLives - lives));
      $(hud, '.hud__score').textContent = `Puntaje ${score}`;
      $(hud, '.hud__time').textContent = `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`;
      $(hud, '.hud__energy').style.transform = `scaleX(${Math.max(0, Math.min(1, energy))})`;
    },
    banner(text, ms = 1200) {
      banner.textContent = text;
      banner.classList.remove('is-hidden');
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(() => banner.classList.add('is-hidden'), ms);
    },
    bindOptions({ quality, sound }) {
      const q = $(opts, '.opt--quality');
      const s = $(opts, '.opt--sound');
      const paint = () => { q.textContent = `Calidad: ${quality.get() === 'high' ? 'Alta' : 'Baja'}`; s.textContent = sound.get() ? 'Sonido: Sí' : 'Sonido: No'; };
      q.addEventListener('click', (e) => { e.stopPropagation(); quality.toggle(); paint(); });
      s.addEventListener('click', (e) => { e.stopPropagation(); sound.toggle(); paint(); });
      paint();
      return paint;
    }
  };
}
