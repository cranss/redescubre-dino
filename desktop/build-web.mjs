// Offline web build: index.html that runs by double-click from file:// (no server).
// - Bundles the ES modules into ONE classic script (esbuild --format=iife).
// - Data that the game *reads* (fetch / three loaders: json, audio, glb, textures) is embedded as
//   base64 in offline/assets-N.js and served by a fetch shim + THREE.DefaultLoadingManager URL modifier
//   (blob: URLs are same-origin, so WebGL textures are not tainted).
// - DOM-only assets (css backgrounds, <img> sprites, videos) stay as plain files next to index.html.
// Usage: node build-web.mjs <gameDir(served set)> <outDir>
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const [,, GAME, OUT] = process.argv;
if (!GAME || !OUT) { console.error('usage: node build-web.mjs <gameDir> <outDir>'); process.exit(1); }
fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(GAME, OUT, { recursive: true });
fs.rmSync(path.join(OUT, 'src'), { recursive: true, force: true });
fs.rmSync(path.join(OUT, 'vendor'), { recursive: true, force: true });

const MIME = { '.json': 'application/json', '.glb': 'model/gltf-binary', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.ktx2': 'image/ktx2', '.bin': 'application/octet-stream', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2' };
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const embedRoots = ['data', 'audio', 'models', 'textures', 'ui/sprites/sprites.json'];
const files = embedRoots.flatMap((r) => { const p = path.join(GAME, r); return fs.existsSync(p) ? (fs.statSync(p).isDirectory() ? walk(p) : [p]) : []; })
  .filter((f) => MIME[path.extname(f).toLowerCase()]);
// chunk into ~8 MB scripts
const odir = path.join(OUT, 'offline'); fs.mkdirSync(odir, { recursive: true });
let chunk = [], size = 0, n = 0; const chunks = [];
const flush = () => { if (!chunk.length) return; const name = `assets-${n++}.js`; fs.writeFileSync(path.join(odir, name), 'var __OA=window.__OA||(window.__OA={});\n' + chunk.join('\n')); chunks.push(name); chunk = []; size = 0; };
for (const f of files) {
  const rel = path.relative(GAME, f).split(path.sep).join('/');
  const b64 = fs.readFileSync(f).toString('base64');
  chunk.push(`__OA[${JSON.stringify(rel)}]=[${JSON.stringify(MIME[path.extname(f).toLowerCase()])},"${b64}"];`);
  size += b64.length; if (size > 8e6) flush();
}
flush();
// embedded files are no longer needed on disk (except sprites.json is tiny; remove all embedded)
for (const f of files) fs.rmSync(path.join(OUT, path.relative(GAME, f)), { force: true });

// shim (classic script, runs before the bundle)
fs.writeFileSync(path.join(odir, 'shim.js'), `(function(){
  var OA = window.__OA || {}; var blobs = {};
  var base = location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, '');
  function key(u){ try { var s = String(u instanceof Request ? u.url : u); var a = new URL(s, location.href).href;
    if (a.indexOf(base) !== 0) return null; var k = decodeURIComponent(a.slice(base.length).replace(/[#?].*$/, '')); return OA[k] ? k : null; } catch(e){ return null; } }
  function bytes(k){ var b = atob(OA[k][1]); var u = new Uint8Array(b.length); for (var i=0;i<b.length;i++) u[i]=b.charCodeAt(i); return u; }
  window.__offlineURL = function(u){ var k = key(u); if (!k) return u; if (!blobs[k]) blobs[k] = URL.createObjectURL(new Blob([bytes(k)], { type: OA[k][0] })); return blobs[k]; };
  var of = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = function(u, o){ var k = key(u);
    if (k) return Promise.resolve(new Response(bytes(k), { status: 200, headers: { 'Content-Type': OA[k][0] } }));
    if (/^(blob:|data:)/.test(String(u && u.url || u))) return of(u, o);
    return Promise.resolve(new Response('', { status: 404, statusText: 'offline' })); };
})();\n`);

// bundle
const SRC = path.resolve(GAME, 'src');
const setup = path.join(odir, '_setup.js');
fs.writeFileSync(setup, `import { DefaultLoadingManager } from 'three';\nDefaultLoadingManager.setURLModifier((u) => window.__offlineURL(u));\n`);
const entry = path.join(odir, '_entry.js');
fs.writeFileSync(entry, `import './_setup.js';\nimport ${JSON.stringify(path.join(SRC, 'main.js'))};\n`);
const strip = { name: 'strip-v', setup(b) {
  b.onResolve({ filter: /^three$/ }, () => ({ path: path.resolve(GAME, 'vendor/three.module.js') }));
  b.onResolve({ filter: /\?/ }, (a) => ({ path: path.resolve(a.resolveDir, a.path.replace(/\?.*$/, '')) }));
} };
await esbuild.build({ entryPoints: [entry], bundle: true, format: 'iife', target: 'es2020', minify: true,
  outfile: path.join(OUT, 'game.bundle.js'), plugins: [strip], logLevel: 'warning' });
fs.rmSync(setup); fs.rmSync(entry);

// css: inline fonts as data: URIs (Firefox/Chrome are picky with file:// fonts)
const uicss = path.join(OUT, 'ui/ui.css');
let css = fs.readFileSync(uicss, 'utf8').replace(/url\((fonts\/[^)]+\.woff2)\)/g, (m, p) =>
  `url(data:font/woff2;base64,${fs.readFileSync(path.join(GAME, 'ui', p)).toString('base64')})`);
fs.writeFileSync(uicss, css);

// index.html
let html = fs.readFileSync(path.join(GAME, 'index.html'), 'utf8');
html = html.replace(/\s*<link rel="preload"[^>]*>/g, '')
  .replace(/\s*<script type="importmap">[\s\S]*?<\/script>/, '')
  .replace(/<script type="module" src="src\/main\.js[^"]*"><\/script>/,
    chunks.map((c) => `<script src="offline/${c}"></script>`).join('\n  ') + '\n  <script src="offline/shim.js"></script>\n  <script src="game.bundle.js"></script>');
fs.writeFileSync(path.join(OUT, 'index.html'), html);
console.log('web build ok:', OUT, 'chunks', chunks.length, 'embedded', files.length);
