#!/usr/bin/env node
/**
 * Optimiza los GLB descargados de Tripo3D y los cablea en data/stages.json.
 *
 *   cd tools && npm install
 *   node optimize-models.mjs [--src ../models-src] [--only id,id] [--no-meshopt] [--dry]
 *
 * Por cada <id>.glb que exista en --src (default ../models-src o $MODELS_SRC):
 *   1. weld + simplify (meshopt) hasta el presupuesto de triángulos del id,
 *   2. texturas a ≤ 1024 px (jpeg si no hay alfa, png si la hay; nada de webp/ktx2 por iOS),
 *   3. prune + (opcional) compresión meshopt (el juego trae el decodificador en vendor/),
 *   4. escribe ../models/<id>.glb y pone "glb": "models/<id>.glb" en cada modelo con ese id en stages.json.
 * Sin claves ni red: solo archivos locales.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { weld, simplify, prune, dedup, textureCompress, meshopt, getSceneVertexCount } from '@gltf-transform/functions';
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
const TEX = 1024;
const TOTAL_BUDGET_MB = 60;

/** Presupuesto de triángulos por modelo (ver tripo-models.md). Id desconocido → 8000. */
export const TRI_BUDGET = {
  eodromaeus: 9000, herrerasaurus: 10000, saurosuchus: 10000,
  archaeopteryx: 9000, juravenator: 8000, compsognathus: 6000,
  lizard_prey: 2500, insect_prey: 1500, shore_crab_prey: 2500,
  asteriornis: 8000, mosasaurus: 12000,
  red_junglefowl: 9000, serpent_eagle: 9000, white_hen: 8000
};

const triCount = (doc) => {
  let t = 0;
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
    const idx = p.getIndices();
    t += idx ? idx.getCount() / 3 : (p.getAttribute('POSITION')?.getCount() || 0) / 3;
  }
  return Math.round(t);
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
    const budget = TRI_BUDGET[id] || 8000;
    const ratio = Math.min(1, budget / Math.max(1, before));
    const steps = [dedup(), weld()];
    if (ratio < 0.98) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.02, lockBorder: false }));
    steps.push(textureCompress({ encoder: sharp, resize: [TEX, TEX], targetFormat: undefined }), prune());
    if (USE_MESHOPT) steps.push(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    await doc.transform(...steps);
    // los materiales de Tripo traen PBR: sin brillo metálico exagerado en el juego
    for (const m of doc.getRoot().listMaterials()) { m.setMetallicFactor(0); m.setRoughnessFactor(Math.max(0.7, m.getRoughnessFactor())); }
    const after = triCount(doc);
    if (!DRY) await io.write(out, doc);
    const kb = DRY ? 0 : Math.round(fs.statSync(out).size / 1024);
    report.push({ id, before, after, budget, kb });
    for (const m of models) if (m?.id === id && !DRY) m.glb = `models/${id}.glb`;
    console.log(`${id}: ${before} → ${after} tris (presupuesto ${budget}), ${kb} KB`);
  } catch (err) {
    console.error(`${id}: ERROR ${err.message}`);
  }
}
if (!DRY) {
  fs.writeFileSync(stagesPath, JSON.stringify(data, null, 2) + '\n');
  const total = fs.readdirSync(path.join(root, 'models')).filter((f) => f.endsWith('.glb')).reduce((a, f) => a + fs.statSync(path.join(root, 'models', f)).size, 0);
  console.log(`Total models/: ${(total / 1048576).toFixed(2)} MB (techo ${TOTAL_BUDGET_MB} MB)`);
  if (total / 1048576 > TOTAL_BUDGET_MB) console.warn('¡Sobre el techo de memoria!');
}
