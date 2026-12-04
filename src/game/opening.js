/**
 * Apertura en video (Tarantanno): se muestra una vez, justo después del clic «Continuar» de
 * «Un hallazgo chileno» (ese gesto desbloquea el audio, así el video suena desde el primer cuadro).
 * Cualquier clic, toque o tecla (o el botón «Saltar») la corta; al terminar o saltar se pasa
 * en seco al menú. Si ui/video/opening.mp4 no existe o no puede reproducirse, se salta en silencio.
 */
export const OPENING_SRC = 'ui/video/opening.mp4';
export const OPENING_POSTER = 'ui/video/opening-poster.jpg';

export function playOpening(done, { src = OPENING_SRC, isMuted = () => false } = {}) {
  let finished = false;
  let wrap = null;
  let video = null;
  const cleanup = () => {
    removeEventListener('keydown', onKey, true);
    if (video) { try { video.pause(); } catch { /* nada */ } video.removeAttribute('src'); video.load?.(); }
    wrap?.remove();
    wrap = null; video = null;
  };
  const finish = () => {
    if (finished) return;
    finished = true;
    cleanup();
    done?.();
  };
  const onKey = (e) => { e.preventDefault(); e.stopImmediatePropagation(); finish(); };

  wrap = document.createElement('div');
  wrap.className = 'opening';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-label', 'Video de apertura');
  wrap.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#000;display:grid;place-items:center;cursor:pointer;opacity:0';
  video = document.createElement('video');
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.preload = 'auto';
  video.poster = OPENING_POSTER;
  video.muted = !!isMuted();
  video.style.cssText = 'width:100%;height:100%;object-fit:contain;background:#000';
  const skip = document.createElement('button');
  skip.type = 'button';
  skip.className = 'btn opening__skip';
  skip.textContent = 'Saltar';
  skip.style.cssText = 'position:absolute;right:max(16px,env(safe-area-inset-right));bottom:max(16px,env(safe-area-inset-bottom));z-index:1;min-width:120px;opacity:.92';
  wrap.append(video, skip);

  wrap.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopImmediatePropagation(); finish(); });
  wrap.addEventListener('click', (e) => { e.stopImmediatePropagation(); finish(); }); // clic sintético / lector de pantalla
  addEventListener('keydown', onKey, true);
  video.addEventListener('ended', finish);
  video.addEventListener('error', finish);
  video.addEventListener('playing', () => { if (wrap) wrap.style.opacity = '1'; }, { once: true });

  video.src = src;
  document.body.appendChild(wrap);
  const p = video.play();
  if (p && typeof p.catch === 'function') {
    p.catch(() => {
      // Autoplay con sonido bloqueado: probar en silencio; si tampoco, saltar.
      if (finished || !video) return;
      video.muted = true;
      video.play().catch(finish);
    });
  }
  // Seguridad: si en 4 s no arranca (archivo ausente, códec), se salta.
  setTimeout(() => { if (!finished && video && video.readyState < 2) finish(); }, 4000);
  return finish;
}
