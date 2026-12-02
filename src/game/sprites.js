/**
 * Sprites 2D del kit v1.4. Misma escala para todos (jugadores ≈ 440 px de alto).
 * No normalizar por ancho. Hyperodapedon se omite a propósito.
 */
export const PLAYER_REF_H = 440;

export function loadAtlas(data) {
  const list = (data?.sprites || data?.atlas?.sprites || []).filter(
    (s) => s && s.role !== 'obstacle' && !String(s.id || '').includes('hyperodapedon')
  );
  return { version: data?.version || '1.2', sprites: list };
}

export function spriteUrl(def) {
  const w = def?.files?.webp || def?.webp || '';
  if (!w) return '';
  return w.startsWith('ui/') || w.startsWith('/') ? w : `ui/${w}`;
}

export function spritesForStage(atlas, stage) {
  const n = Number(stage);
  return (atlas?.sprites || []).filter((s) => Number(s.stage) === n);
}

export function findSprite(atlas, { id, species, stage, role, pose } = {}) {
  const list = atlas?.sprites || [];
  if (id) return list.find((s) => s.id === id) || null;
  const name = String(species || '').toLowerCase();
  const hits = list.filter((s) => {
    if (stage != null && Number(s.stage) !== Number(stage)) return false;
    if (role && s.role !== role) return false;
    if (name && String(s.species || '').toLowerCase() !== name) return false;
    return true;
  });
  if (pose && hits.length > 1) {
    const tagged = hits.find((s) => String(s.id).includes(pose));
    if (tagged) return tagged;
  }
  return hits[0] || null;
}

/** Aplica marco, ancla y espejo. `height` es la altura de un jugador de referencia (440 px). */
export function applySprite(img, def, { mirror = false, height = 72 } = {}) {
  if (!img || !def) return;
  const fw = def.frame?.w || 1;
  const fh = def.frame?.h || 1;
  const sc = height / PLAYER_REF_H;
  const ax = def.anchor?.x ?? 0.5;
  const ay = def.anchor?.y ?? 1;
  img.src = spriteUrl(def);
  img.alt = '';
  img.width = Math.max(1, Math.round(fw * sc));
  img.height = Math.max(1, Math.round(fh * sc));
  img.style.width = `${fw * sc}px`;
  img.style.height = `${fh * sc}px`;
  img.style.transformOrigin = `${ax * 100}% ${ay * 100}%`;
  img.style.transform = mirror ? 'scaleX(-1)' : 'scaleX(1)';
  img.dataset.mode = def.mode || 'ground';
  img.dataset.ax = String(ax);
  img.dataset.ay = String(ay);
}

export function figureHtml(def, { mirror = false, height = 72, caption = '', italic = false } = {}) {
  if (!def) return '';
  const fw = def.frame?.w || 1;
  const fh = def.frame?.h || 1;
  const sc = height / PLAYER_REF_H;
  const w = fw * sc;
  const h = fh * sc;
  const ax = def.anchor?.x ?? 0.5;
  const ay = def.anchor?.y ?? 1;
  const mx = mirror ? -1 : 1;
  const src = spriteUrl(def);
  const mode = def.mode || 'ground';
  // El ancla se sienta sobre la línea de suelo (abajo de la caja). En aire/agua, el centro queda un poco más alto.
  const baseline = mode === 'ground' ? 0 : h * 0.22;
  const name = caption
    ? `<figcaption>${italic ? `<i>${caption}</i>` : caption}</figcaption>`
    : '';
  return `<figure class="cast" data-mode="${mode}">
    <div class="cast__box" style="width:${w}px;height:${Math.max(h, h * ay + baseline)}px">
      <img src="${src}" alt="" width="${Math.round(w)}" height="${Math.round(h)}"
        style="width:${w}px;height:${h}px;left:0;bottom:${baseline}px;transform-origin:${ax * 100}% ${ay * 100}%;transform:scaleX(${mx})">
    </div>
    ${name}
  </figure>`;
}
