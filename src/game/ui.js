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
  card.innerHTML = '<div class="card__box"><p class="card__kicker"></p><h1 class="card__title"></h1><h2 class="card__sub"></h2><p class="card__text"></p><p class="card__extra"></p><button type="button" class="card__btn"></button><p class="card__hint"></p></div>';
  const banner = document.createElement('div');
  banner.className = 'banner is-hidden';
  root.append(hud, opts, card, banner);

  const $ = (el, sel) => el.querySelector(sel);
  let onClose = null;
  let openedAt = 0;
  const close = (force = false) => {
    if (card.classList.contains('is-hidden') || (force !== true && performance.now() - openedAt < 350)) return false;
    card.classList.add('is-hidden');
    const fn = onClose; onClose = null;
    fn?.();
    return true;
  };
  card.addEventListener('click', () => close());
  card.addEventListener('touchend', (e) => { e.preventDefault(); close(); }, { passive: false });
  let bannerTimer = 0;

  return {
    cardOpen: () => !card.classList.contains('is-hidden'),
    close,
    showCard({ kicker = '', title = '', sub = '', text = '', extra = '', button = 'Continuar', variant = '' }, cb) {
      $(card, '.card__kicker').textContent = kicker;
      $(card, '.card__title').textContent = title;
      $(card, '.card__sub').textContent = sub;
      $(card, '.card__text').textContent = text;
      $(card, '.card__extra').innerHTML = esc(extra).replace(/\n/g, '<br>');
      $(card, '.card__btn').textContent = button;
      $(card, '.card__hint').textContent = matchMedia('(pointer: coarse)').matches ? 'Toca para seguir' : 'Enter o clic para seguir';
      card.dataset.variant = variant;
      card.classList.remove('is-hidden');
      openedAt = performance.now();
      onClose = cb;
    },
    showHud(v) { hud.classList.toggle('is-hidden', !v); },
    setStage(stage) {
      $(hud, '.hud__title').textContent = stage.title;
      $(hud, '.hud__species').textContent = stage.species || '';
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
