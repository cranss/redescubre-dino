(() => {
  const L = (window.__alog = []); const T = () => +(performance.now() / 1000).toFixed(2);
  const act = (window.__asrc = []);
  const st = AudioBufferSourceNode.prototype.start, sp = AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.start = function (...a) {
    const d = this.buffer ? +this.buffer.duration.toFixed(1) : 0;
    const rec = { d, ctx: this.context, ended: false, stopAt: Infinity, startAt: a[0] || 0 };
    act.push(rec); this._r = rec; this.addEventListener('ended', () => { rec.ended = true; });
    L.push(`${T()} WA start dur=${d}s${d > 5 ? ' [MUSIC]' : ''}`); return st.apply(this, a);
  };
  AudioBufferSourceNode.prototype.stop = function (...a) {
    if (this._r) this._r.stopAt = a[0] || 0; L.push(`${T()} WA stop dur=${this._r?.d}s at=${a[0] ?? 0}`); return sp.apply(this, a);
  };
  const mp = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...a) {
    L.push(`${T()} MEDIA play ${(this.currentSrc || this.src || [...this.querySelectorAll('source')].map(s => s.src).join('|')).split('/').pop()} muted=${this.muted}`); return mp.apply(this, a);
  };
  window.__musicPlaying = () => act.filter(r => r.d > 5 && !r.ended && r.stopAt > r.ctx.currentTime && r.ctx.state === 'running').length;
  window.__mediaAudible = () => [...document.querySelectorAll('video,audio')].filter(v => !v.paused && !v.muted).map(v => (v.currentSrc || '').split('/').pop());
})();
