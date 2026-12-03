#!/usr/bin/env node
/**
 * Optimiza los GLB descargados de Tripo3D y los cablea en data/stages.json.
 *
 *   cd tools && npm install
 *   node optimize-models.mjs [--src ../models-src] [--only id,id] [--no-meshopt] [--dry]
 *
 * Por cada <id>.glb que exista en --src (default ../models-src o $MODELS_SRC):
 *   1. weld + simplify (meshopt) hasta el presupuesto de triángulos del id
 *      (criaturas: objetivo ~6k, tope 8k, no bajar de 3k; presas: 1–2,5k),
 *   2. texturas a ≤ 1024 px (512 en presas/pequeños; jpeg si no hay alfa, png si la hay;
 *      nada de webp/ktx2 por iOS),
 *   3. prune + (opcional) compresión meshopt (el juego trae el decodificador en vendor/),
 *   4. escribe ../models/<id>.glb y pone "glb": "models/<id>.glb" en cada modelo con ese id en stages.json.
 * Al terminar imprime una tabla por modelo (tris, textura, KB).
 * Sin claves ni red: solo archivos locales.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { weld, simplify, prune, dedup, textureCompress, meshopt, resample } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i < 0 ? def : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const SRC = opt('src', process.env.MODELS_SRC || '../models-src');
const ONLY = opt('only', '') ? String(opt('only')).split(',') : null;
const DRY = !!opt('dry', false);
const USE_MESHOPT = !args.includes('--no-meshopt');
const TOTAL_BUDGET_MB = 60;

/** Objetivo por defecto, tope duro y mínimo sensible para criaturas (no presas). */
export const TRI_TARGET = 6000;
export const TRI_CAP = 8000;
export const TRI_MIN_CREATURE = 3000;

const PREY_IDS = new Set(['lizard_prey', 'insect_prey', 'shore_crab_prey', 'seed_prey']);
const isPrey = (id) => PREY_IDS.has(id) || String(id).endsWith('_prey');

/**
 * Presupuesto de triángulos por id.
 * Criaturas: 6k por defecto, 8k solo en amenazas grandes, nunca bajo 3k ni sobre 8k.
 * Presas: más bajas (el mínimo de 3k no aplica).
 */
export const TRI_BUDGET = {
  eodromaeus: 6000, herrerasaurus: 8000, saurosuchus: 8000,
  archaeopteryx: 6000, juravenator: 6000, compsognathus: 6000,
  lizard_prey: 3000, insect_prey: 1500, shore_crab_prey: 2500, seed_prey: 1000,
  asteriornis: 6000, mosasaurus: 8000,
  red_junglefowl: 6000, serpent_eagle: 6000, white_hen: 6000
};

/** Lado máximo de textura: 1024 en criaturas, 512 en presas/pequeños. */
export const TEX_BUDGET = {
  lizard_prey: 1024, insect_prey: 512, shore_crab_prey: 512, seed_prey: 512
};

export const budgetFor = (id) => {
  if (TRI_BUDGET[id] != null) return TRI_BUDGET[id];
  if (isPrey(id)) return 2500;
  return TRI_TARGET;
};

export const texFor = (id) => (TEX_BUDGET[id] ?? (isPrey(id) ? 512 : 1024));

const triCount = (doc) => {
  let t = 0;
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
    const idx = p.getIndices();
    t += idx ? idx.getCount() / 3 : (p.getAttribute('POSITION')?.getCount() || 0) / 3;
  }
  return Math.round(t);
};

const texInfo = (doc) => {
  const textures = doc.getRoot().listTextures();
  if (!textures.length) return { label: '—', max: 0, count: 0 };
  let maxW = 0, maxH = 0;
  for (const t of textures) {
    const sz = t.getSize();
    if (sz) { maxW = Math.max(maxW, sz[0]); maxH = Math.max(maxH, sz[1]); }
  }
  const label = textures.length === 1
    ? `${maxW}×${maxH}`
    : `${textures.length}× max ${maxW}×${maxH}`;
  return { label, max: Math.max(maxW, maxH), count: textures.length };
};

const pad = (s, n, right = false) => {
  s = String(s);
  return s.length >= n ? s : (right ? s + ' '.repeat(n - s.length) : ' '.repeat(n - s.length) + s);
};

const printTable = (rows, totalBytes) => {
  const cols = [
    { k: 'id', h: 'id', r: true },
    { k: 'tris', h: 'tris (src → out)', r: true },
    { k: 'tex', h: 'textura', r: true },
    { k: 'kb', h: 'KB', r: false }
  ];
  const widths = cols.map((c) => Math.max(c.h.length, ...rows.map((r) => String(r[c.k]).length)));
  const line = (cells, fill = ' ') => '│ ' + cells.map((v, i) => {
    const s = fill === ' ' ? pad(v, widths[i], cols[i].r) : fill.repeat(widths[i]);
    return s;
  }).join(' │ ') + ' │';
  const rule = (l, m, r) => l + widths.map((w) => '─'.repeat(w + 2)).join(m) + r;
  console.log('');
  console.log(rule('┌', '┬', '┐'));
  console.log(line(cols.map((c) => c.h)));
  console.log(rule('├', '┼', '┤'));
  for (const row of rows) console.log(line(cols.map((c) => row[c.k])));
  console.log(rule('└', '┴', '┘'));
  if (totalBytes != null) console.log(`Total models/: ${(totalBytes / 1048576).toFixed(2)} MB (techo ${TOTAL_BUDGET_MB} MB)`);
};

await MeshoptSimplifier.ready; await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

if (!fs.existsSync(SRC)) { console.log(`No existe ${SRC}: nada que optimizar.`); process.exit(0); }
const files = fs.readdirSync(SRC).filter((f) => f.toLowerCase().endsWith('.glb')).map((f) => f.slice(0, -4)).filter((id) => !ONLY || ONLY.includes(id));
if (!files.length) { console.log(`Sin .glb en ${SRC}.`); process.exit(0); }
fs.mkdirSync(path.join(root, 'models'), { recursive: true });

const stagesPath = path.join(root, 'data', 'stages.json');
const data = JSON.parse(fs.readFileSync(stagesPath, 'utf8'));
const models = [];
for (const st of data.stages) { models.push(st.model, ...(st.prey || []), ...(st.threats || [])); if (st.escape?.model) models.push(st.escape.model); }
if (data.ending?.model) models.push(data.ending.model);
if (data.ending?.reveal?.model) models.push(data.ending.reveal.model);

const report = [];
for (const id of files) {
  const input = path.join(SRC, `${id}.glb`);
  const out = path.join(root, 'models', `${id}.glb`);
  try {
    const doc = await io.read(input);
    const before = triCount(doc);
    const budget = Math.min(TRI_CAP, budgetFor(id));
    const floor = isPrey(id) ? 0 : TRI_MIN_CREATURE;
    const target = Math.max(floor, Math.min(budget, before));
    const ratio = Math.min(1, target / Math.max(1, before));
    const texPx = texFor(id);
    const steps = [dedup(), weld()];
    if (ratio < 0.98) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.02, lockBorder: false }));
    steps.push(textureCompress({ encoder: sharp, resize: [texPx, texPx], targetFormat: undefined, quality: isPrey(id) ? 40 : undefined }), prune());
    // meshopt+cuantización deja las posiciones en enteros en JS; rompe el skin y el ajuste de escala. Solo en mallas sin rig.
    const skinned = doc.getRoot().listSkins().length > 0;
    if (USE_MESHOPT && !skinned) steps.push(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    // clips horneados (30 fps, todos los huesos): resample quita claves redundantes y pistas constantes
    if (skinned && isPrey(id)) steps.push(resample());
    await doc.transform(...steps);
    // pesos de skin a uint8 normalizado (cada uno suma 255): -12 B/vértice sin tocar posiciones
    if (skinned && isPrey(id)) {
      for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
        const w = p.getAttribute('WEIGHTS_0'); if (!w || w.getComponentType() === 5121) continue;
        const src = w.getArray(); const n = w.getCount(); const out = new Uint8Array(n * 4);
        for (let i = 0; i < n; i++) {
          const f = [0, 1, 2, 3].map((k) => src[i * 4 + k]); const sum = f.reduce((a, b) => a + b, 0) || 1;
          const q = f.map((x) => Math.round((x / sum) * 255)); let d = 255 - q.reduce((a, b) => a + b, 0);
          q[q.indexOf(Math.max(...q))] += d; for (let k = 0; k < 4; k++) out[i * 4 + k] = q[k];
        }
        w.setArray(out).setNormalized(true);
      }
    }
    let after = triCount(doc);
    // Si el simplify se quedó sobre el tope, un segundo paso más agresivo.
    if (after > TRI_CAP) {
      const r2 = TRI_CAP / after;
      await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: r2, error: 0.04, lockBorder: false }));
      after = triCount(doc);
    }
    // Los materiales de Tripo traen PBR: sin brillo metálico exagerado en el juego.
    for (const m of doc.getRoot().listMaterials()) { m.setMetallicFactor(0); m.setRoughnessFactor(Math.max(0.7, m.getRoughnessFactor())); }
    after = triCount(doc);
    const tex = texInfo(doc);
    if (!DRY) await io.write(out, doc);
    const kb = DRY ? 0 : Math.round(fs.statSync(out).size / 1024);
    const row = { id, before, after, budget, tex: tex.label, kb };
    report.push(row);
    for (const m of models) if (m?.id === id && !DRY) m.glb = `models/${id}.glb`;
    console.log(`${id}: ${before} → ${after} tris (presupuesto ${budget}), textura ${tex.label}, ${kb} KB`);
  } catch (err) {
    console.error(`${id}: ERROR ${err.message}`);
  }
}

let total = null;
if (!DRY) {
  fs.writeFileSync(stagesPath, JSON.stringify(data, null, 2) + '\n');
  total = fs.readdirSync(path.join(root, 'models')).filter((f) => f.endsWith('.glb')).reduce((a, f) => a + fs.statSync(path.join(root, 'models', f)).size, 0);
  if (total / 1048576 > TOTAL_BUDGET_MB) console.warn('¡Sobre el techo de memoria!');
}
printTable(report.map((r) => ({
  id: r.id,
  tris: `${r.before} → ${r.after}`,
  tex: r.tex,
  kb: r.kb
})), total);
