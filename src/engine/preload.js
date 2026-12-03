/**
 * Pantallas de carga (español de Chile, estilo del kit: papel/teal/naranja).
 *  1) del sitio: baja música + SFX antes que nada (index.html trae el marco; main.js la llena)
 *  2) de la partida: baja modelos, texturas y video de las 4 etapas antes de jugar
 * Solo calienta la caché HTTP (fetch hasta el final); nunca rechaza: un archivo que falla no frena el juego.
 */
const el = (id) => document.getElementById(id);

export function setBootProgress(done, total, label) {
  const bar = el('boot-bar'); const txt = el('boot-pct'); const lab = el('boot-label');
  const p = total ? Math.round((done / total) * 100) : 0;
  if (bar) bar.style.width = p + '%';
  if (txt) txt.textContent = p + '%';
  if (lab && label) lab.textContent = label;
}

export function hideBoot() {
  const b = el('boot-loader');
  if (!b) return;
  b.classList.add('is-done');
  setTimeout(() => b.remove(), 450);
}

/** Descarga `urls` (en paralelo, tope 4) con progreso por archivo. */
export async function fetchAll(urls, onProgress) {
  const list = [...new Set(urls.filter(Boolean))];
  let done = 0; let i = 0;
  onProgress?.(0, list.length);
  const worker = async () => {
    while (i < list.length) {
      const u = list[i++];
      try { const r = await fetch(u); if (r.ok) await r.arrayBuffer(); } catch { /* sigue */ }
      done += 1; onProgress?.(done, list.length);
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
}

/** Pantalla "Preparando la etapa…" sobre todo; devuelve una promesa cuando termina. */
export function gamePreload(urls, label = 'Preparando el mundo…') {
  const root = document.createElement('div');
  root.className = 'preloader preloader--game';
  root.setAttribute('role', 'status');
  root.innerHTML = `<div class="preloader__box"><div class="preloader__title">${label}</div><div class="preloader__track"><div class="preloader__bar" id="game-bar"></div></div><div class="preloader__pct" id="game-pct">0%</div><div class="preloader__hint">Cargando modelos, texturas y video</div></div>`;
  document.body.appendChild(root);
  const bar = root.querySelector('#game-bar'); const pct = root.querySelector('#game-pct');
  const done = () => { root.classList.add('is-done'); setTimeout(() => root.remove(), 450); };
  const timeout = new Promise((r) => setTimeout(r, 20000)); // tope: si la red es muy lenta, se sigue igual
  return Promise.race([fetchAll(urls, (d, t) => { const p = t ? Math.round((d / t) * 100) : 100; bar.style.width = p + '%'; pct.textContent = p + '%'; }), timeout]).then(done, done);
}
