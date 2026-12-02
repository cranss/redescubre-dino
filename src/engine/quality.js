/**
 * Calidad: low / high (meta: notebook normal de 4 GB o iPhone 13 Pro).
 * Orden: ?quality= > localStorage > 'high'. Si el FPS medio cae bajo 40 los
 * primeros segundos, baja sola a 'low'. Look limpio de navegador (no PSX):
 * ACES, sRGB, filtrado lineal con mipmaps, cielo degradé y niebla.
 * - high: sombra direccional real (PCF suave, 1024), pixelRatio hasta 2, AA.
 * - low: sin sombras reales (sombra blob, un draw call), pixelRatio hasta 1,25.
 */
export const QUALITY_LEVELS = Object.freeze(['low', 'high']);
export const DEFAULT_QUALITY = 'high';
const KEY = 'dino_quality';

export const QUALITY_PRESETS = Object.freeze({
  low: Object.freeze({ name: 'low', antialias: false, maxPixelRatio: 1.25, shadows: false, shadowMapSize: 0, blobShadows: true, far: 80, fog: [24, 70], decor: 70 }),
  high: Object.freeze({ name: 'high', antialias: true, maxPixelRatio: 2, shadows: true, shadowMapSize: 1024, blobShadows: false, far: 110, fog: [30, 95], decor: 160 })
});

export function parseQuality(raw) {
  const v = String(raw ?? '').trim().toLowerCase();
  return QUALITY_LEVELS.includes(v) ? v : null;
}

export function resolveQuality(search = (typeof location !== 'undefined' ? location.search : '')) {
  let fromUrl = null;
  try { const sp = new URLSearchParams(search); fromUrl = parseQuality(sp.get('quality') ?? sp.get('q')); } catch { /* */ }
  let stored = null;
  try { stored = parseQuality(localStorage.getItem(KEY)); } catch { /* */ }
  return { level: fromUrl ?? stored ?? DEFAULT_QUALITY, explicit: !!(fromUrl || stored) };
}

export function saveQuality(level) {
  try { localStorage.setItem(KEY, level); } catch { /* */ }
}

export function presetFor(level) {
  return QUALITY_PRESETS[level] || QUALITY_PRESETS[DEFAULT_QUALITY];
}
