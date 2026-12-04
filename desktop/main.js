// Dinastía — envoltorio de escritorio sin conexión (Electron).
// Sirve el juego desde la carpeta "game/" del paquete con el protocolo app://
// (file:// bloquea fetch() de .json/.glb/audio en Chromium). Sin red: se bloquea http/https.
const { app, BrowserWindow, protocol, session, Menu, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const GAME_DIR = path.join(__dirname, 'game');
const TITLE = 'Dinastía — Evolución o extinción';

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }
]);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8'
};

function resolveSafe(urlPath) {
  let rel = decodeURIComponent(urlPath.split('?')[0].split('#')[0]);
  if (rel === '/' || rel === '') rel = '/index.html';
  const abs = path.normalize(path.join(GAME_DIR, rel));
  if (!abs.startsWith(GAME_DIR + path.sep) && abs !== GAME_DIR) return null;
  return abs;
}

// Lectura en memoria (funciona dentro de app.asar); los videos se cachean para servir rangos.
const cache = new Map();
function readAll(abs) {
  if (cache.has(abs)) return cache.get(abs);
  const buf = fs.readFileSync(abs);
  if (/\.(mp4|webm)$/i.test(abs)) cache.set(abs, buf);
  return buf;
}

async function serve(req) {
  const u = new URL(req.url);
  const abs = resolveSafe(u.pathname);
  let st = null;
  try { st = abs && fs.statSync(abs); } catch { st = null; }
  if (!st || st.isDirectory()) return new Response('Not found', { status: 404 });
  const type = MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream';
  const buf = readAll(abs);
  const size = buf.length;
  const range = req.headers.get('range');
  // Rango (para <video>): responde 206 con el trozo pedido.
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    if (m) {
      const start = m[1] ? parseInt(m[1], 10) : 0;
      const end = m[2] ? Math.min(parseInt(m[2], 10), size - 1) : size - 1;
      if (start <= end && start < size) {
        const part = buf.subarray(start, end + 1);
        return new Response(part, { status: 206, headers: {
          'content-type': type, 'content-length': String(part.length), 'accept-ranges': 'bytes',
          'content-range': `bytes ${start}-${end}/${size}`
        } });
      }
    }
  }
  return new Response(buf, { status: 200, headers: { 'content-type': type, 'content-length': String(size), 'accept-ranges': 'bytes' } });
}

function createWindow() {
  const icon = path.join(__dirname, 'icon.png');
  const win = new BrowserWindow({
    width: 1366, height: 768, minWidth: 800, minHeight: 450,
    title: TITLE, backgroundColor: '#0B3B4A', autoHideMenuBar: true,
    icon: fs.existsSync(icon) ? icon : undefined,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' }
  });
  win.on('page-title-updated', (e) => { e.preventDefault(); win.setTitle(TITLE); });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11' || (input.key === 'Enter' && input.alt)) { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    else if (input.key === 'Escape' && win.isFullScreen()) { win.setFullScreen(false); }
  });
  // Enlaces externos (p. ej. fuentes/créditos) se abren en el navegador del sistema, nunca dentro del juego.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.loadURL('app://dino/index.html');
  if (process.env.DINO_SMOKE) {
    // Prueba automática: deja capturas y el log de consola y sale.
    const out = process.env.DINO_SMOKE;
    const log = [];
    win.webContents.on('console-message', (ev) => { log.push(`[${ev.level}] ${ev.message}`); });
    win.webContents.on('did-fail-load', (_e, code, desc, url) => log.push(`[fail-load] ${code} ${desc} ${url}`));
    win.webContents.on('render-process-gone', (_e, d) => log.push(`[gone] ${JSON.stringify(d)}`));
    const shot = async (name) => { const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(out, name), img.toPNG()); };
    const js = (code) => win.webContents.executeJavaScript(code, true);
    win.webContents.once('did-finish-load', async () => {
      try {
        try { await js(fs.readFileSync(path.join(__dirname, 'audio-instr.js'), 'utf8') + '; true'); } catch (e) { log.push('[instr-error] ' + e); }
        await new Promise((r) => setTimeout(r, 9000));
        log.push('[screen-1] ' + await js('document.body.dataset.screen'));
        await shot('smoke-1-intro.png');
        await js(`(document.querySelector('[data-act="intro-continue"]')||{click(){}}).click(); true`);
        await new Promise((r) => setTimeout(r, 3500));
        const op = await js(`(()=>{const v=[...document.querySelectorAll('video')].find(v=>/opening/.test(v.currentSrc||v.src));return v?JSON.stringify({t:v.currentTime,paused:v.paused,muted:v.muted,skip:!!document.querySelector('.opening__skip')}):'none'})()`);
        log.push('[opening] ' + op);
        log.push('[audio@video] music_sources_playing=' + await js('window.__musicPlaying ? __musicPlaying() : -1') + ' audible_media=' + await js('JSON.stringify(window.__mediaAudible ? __mediaAudible() : [])'));
        if (op !== 'none') { await shot('smoke-2a-opening.png'); await js(`(document.querySelector('.opening__skip')||{click(){}}).click(); true`); }
        await new Promise((r) => setTimeout(r, 2000));
        await new Promise((r) => setTimeout(r, 3000));
        log.push('[audio@title] music_sources_playing=' + await js('window.__musicPlaying ? __musicPlaying() : -1') + ' log=' + await js('JSON.stringify((window.__alog||[]).filter(l=>!/dur=0s/.test(l)))'));
        log.push('[screen-2] ' + await js('document.body.dataset.screen'));
        await shot('smoke-2-title.png');
        await js(`window.__dino.skipToStage(0); window.__dino.setDemo(true); true`);
        await new Promise((r) => setTimeout(r, 7000));
        log.push('[stage] ' + await js(`JSON.stringify({stage: window.__dino.state.stageIndex, mode: window.__dino.state.mode, prey: window.__dino.state.prey.length, threatsGlb: window.__dino.state.threats.map(a=>a.def.id+':'+!!(a.c&&a.c.glb)), eats: window.__dino.state.eats})`));
        await shot('smoke-3-stage1.png');
      } catch (err) { log.push('[smoke-error] ' + (err && err.stack || err)); }
      fs.writeFileSync(path.join(out, 'smoke-console.log'), log.join('\n') + '\n');
      app.quit();
    });
  }
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  // Sin red: todo lo que no sea app://, data: o blob: se bloquea (el juego es 100 % local).
  session.defaultSession.webRequest.onBeforeRequest((details, cb) => {
    const ok = /^(app|data|blob|devtools|chrome-extension):/.test(details.url);
    cb({ cancel: !ok });
  });
  protocol.handle('app', serve);
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => app.quit());
