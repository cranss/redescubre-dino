/**
 * Video de fondo de las pantallas del kit (título en bucle; final una sola vez, con audio).
 * El webp de la pantalla (CSS) queda SIEMPRE debajo como respaldo y como póster: si el
 * equipo es débil, el video falla o se entrecorta, se quita el <video> y se ve el webp.
 *
 * Equipo débil (no se usa video): ?quality=low / ?q=low, calidad 'low' guardada o automática,
 * navigator.deviceMemory < 4, saveData, ≤ 2 núcleos, o «reducir movimiento».
 * Para pruebas: ?video=0 apaga, ?video=1 fuerza (ignora lo anterior).
 */
export function videoWeakReason(low = false, reduceMotion = false) {
  let q = null;
  try { q = new URLSearchParams(location.search); } catch { /* */ }
  const v = q?.get('video');
  if (v === '0' || v === 'off') return 'forzado-apagado';
  if (v === '1' || v === 'on') return null;
  if (low || q?.get('quality') === 'low' || q?.get('q') === 'low') return 'calidad-baja';
  if (reduceMotion) return 'reducir-movimiento';
  try {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return 'reducir-movimiento';
    const dm = navigator.deviceMemory; if (dm && dm < 4) return 'poca-memoria';
    if (navigator.connection?.saveData) return 'ahorro-de-datos';
    const hc = navigator.hardwareConcurrency; if (hc && hc <= 2) return 'pocos-nucleos';
  } catch { /* */ }
  return null;
}

export const bgPoster = (name) => {
  const portrait = typeof matchMedia === 'function' && matchMedia('(orientation:portrait)').matches;
  return `ui/bg/${name}-${portrait ? '1170x2532' : '1920x1080'}.webp`;
};

/**
 * Pone un <video> como primer hijo de `host`. Devuelve { el, dispose, skip, audible() }.
 * opts: src, poster, loop, audio, muted(): bool, onMute(cb)→off, position ('left'|'center'),
 *       onPlaying({audible}), onEnded(), onFail(reason), startMs, stallMs
 */
export function attachBgVideo(host, opts = {}) {
  const { src, poster, loop = false, audio = false, position = 'left', startMs = 4500, stallMs = 2500 } = opts;
  const el = document.createElement('video');
  el.className = `bgvideo bgvideo--${position}`;
  el.setAttribute('playsinline', '');
  el.setAttribute('webkit-playsinline', '');
  el.setAttribute('aria-hidden', 'true');
  el.disablePictureInPicture = true;
  el.disableRemotePlayback = true;
  el.loop = loop;
  el.preload = 'auto';
  el.tabIndex = -1;
  if (poster) el.poster = poster;
  const gameMuted = () => !!opts.muted?.();
  el.muted = !audio || gameMuted();
  el.src = src;
  host.prepend(el);

  let dead = false; let started = false; let ended = false; let audibleNow = false;
  let tStart = null; let tStall = null; let tQuality = null; let offMute = null;
  const clear = () => { clearTimeout(tStart); clearTimeout(tStall); clearInterval(tQuality); offMute?.(); };
  function fail(reason) {
    if (dead || ended) return;
    dispose();
    opts.onFail?.(reason);
  }
  function dispose() {
    if (dead) return;
    dead = true; clear();
    try { el.pause(); el.removeAttribute('src'); el.load(); } catch { /* */ }
    el.remove();
  }
  if (audio && opts.onMute) offMute = opts.onMute(() => { el.muted = gameMuted(); audibleNow = !el.muted && started; });

  el.addEventListener('error', () => fail('error'));
  el.addEventListener('stalled', () => { if (started && !ended && !tStall) tStall = setTimeout(() => fail('estancado'), stallMs); });
  el.addEventListener('waiting', () => { if (started && !ended && !tStall) tStall = setTimeout(() => fail('estancado'), stallMs); });
  el.addEventListener('playing', () => {
    clearTimeout(tStall); tStall = null;
    if (started) return;
    started = true; clearTimeout(tStart);
    audibleNow = !el.muted && audio;
    el.classList.add('is-on');
    opts.onPlaying?.({ audible: audibleNow });
    // equipo flojo: si pierde muchos cuadros, vuelve al webp
    let lastT = 0; let lastD = 0;
    tQuality = setInterval(() => {
      const q = el.getVideoPlaybackQuality?.();
      if (!q) return;
      const dt = q.totalVideoFrames - lastT; const dd = q.droppedVideoFrames - lastD;
      lastT = q.totalVideoFrames; lastD = q.droppedVideoFrames;
      if (dt >= 20 && dd / dt > 0.4) fail('cuadros-perdidos');
    }, 1500);
  });
  el.addEventListener('timeupdate', () => { clearTimeout(tStall); tStall = null; });
  el.addEventListener('ended', () => { ended = true; clear(); opts.onEnded?.(); });

  tStart = setTimeout(() => { if (!started) fail('no-arranca'); }, startMs);
  const tryPlay = () => {
    const pr = el.play();
    if (pr?.catch) pr.catch((err) => {
      if (dead) return;
      // iOS / autoplay con sonido bloqueado: reintenta en silencio (el audio de respaldo lo pone el juego)
      if (!el.muted) { el.muted = true; tryPlay(); } else fail(err?.name || 'play');
    });
  };
  tryPlay();
  return {
    el, dispose,
    audible: () => audibleNow && !el.muted,
    /** Salta al último cuadro (se queda en bg-final). */
    skip() { if (dead || ended || !started) return; try { el.currentTime = Math.max(0, (el.duration || 8) - 0.05); } catch { /* */ } }
  };
}
