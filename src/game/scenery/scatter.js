/**
 * Dispersión instanciada con recorte (culling) y LOD, genérica para todas las etapas.
 *  - cada especie = InstancedMesh por nivel de detalle (un draw call por especie y LOD);
 *  - las matrices de TODAS las instancias se calculan una vez; cada tanto (cámara ~0,3 m)
 *    se vuelven a elegir las visibles: lejos, fuera del frustum o «raleadas» se descartan
 *    (cada instancia tiene un rango fijo → el raleo es estable, sin parpadeo);
 *  - Alta/Baja escala densidad y alcance (y las sombras, que solo proyectan los árboles cercanos);
 *  - colisión: las especies con `collide: (escala) => radio` registran un círculo por instancia
 *    en `colliders` (con su rango de raleo: en Baja solo chocan los que se ven).
 */
import * as THREE from 'three';
import { mulberry32, createNoise2D, fbm2 } from '../../engine/noise.js?v=315faec-music';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const M = new THREE.Matrix4(); const Q = new THREE.Quaternion(); const V = new THREE.Vector3(); const E = new THREE.Euler();

/**
 * @param {object} o
 * @param {object} o.field        { heightAt, normalAt, ...extras para `info` }
 * @param {Function} o.info       (x, z) → { h, slope, r, ...} que usan los `accept` de cada especie
 * @param {Array} o.defs          especies: { id, lods:[{geo, upTo:[alta,baja]}], count, scale:[min,max], radius, height, maxDist:[alta,baja], thin, cast, mat, near, accept(i,x,z), sink?, squash?, tint?(rand), collide?(sc), yaw?:false, tilt?:number }
 * @param {object} o.preset
 * @param {object} [o.colliders]
 * @param {object} [o.spawn]      {x,z} (solo informativo)
 */
export function createScatter({ field, info, defs, seed = 1, preset, colliders = null, name = 'scatter', zone = 30, reach = 108, tintBase = [0.96, 1, 0.94] }) {
  const rand = mulberry32(seed ^ 0xbeef);
  const group = new THREE.Group();
  group.name = name;
  const disposables = [];
  const tint = new THREE.Color();
  const species = defs.map((d) => {
    const n = d.count;
    const s = { ...d, n, M: new Float32Array(n * 16), C: new Float32Array(n * 3), P: new Float32Array(n * 4), rank: new Float32Array(n), kept: 0, meshes: [] };
    let k = 0;
    for (let tries = 0; tries < n * 40 && k < n; tries++) {
      // 'near'% de los intentos caen cerca de donde se juega (r<zone), el resto hasta el horizonte
      const nearZone = rand() < d.near;
      const r = nearZone ? Math.sqrt(rand()) * zone : zone + Math.sqrt(rand()) * (reach - zone);
      const a = rand() * Math.PI * 2;
      const x = Math.cos(a) * r; const z = Math.sin(a) * r;
      const inf = info(x, z);
      if (rand() > d.accept(inf, x, z)) continue;
      const sc = d.scale[0] + (d.scale[1] - d.scale[0]) * rand() ** 1.3;
      const squash = d.squash ? d.squash[0] + rand() * (d.squash[1] - d.squash[0]) : 0.9 + rand() * 0.25;
      // suelo = el más bajo alrededor (la malla lejana es más gruesa que `heightAt`: así nada flota)
      const off = 0.5 + 0.025 * inf.r;
      const gy = Math.min(inf.h, field.heightAt(x + off, z), field.heightAt(x - off, z), field.heightAt(x, z + off), field.heightAt(x, z - off));
      const y = gy - (d.sink || 0) * sc;
      const tilt = d.tilt ?? 0.06;
      Q.setFromEuler(E.set((rand() - 0.5) * tilt, rand() * Math.PI * 2, (rand() - 0.5) * tilt, 'YXZ'));
      M.compose(V.set(x, y, z), Q, new THREE.Vector3(sc, sc * squash, sc));
      M.toArray(s.M, k * 16);
      if (d.tint) { d.tint(rand, tint); } else { const b = 0.82 + rand() * 0.34; tint.setRGB(b * (tintBase[0] + rand() * 0.08), b * tintBase[1], b * (tintBase[2] + rand() * 0.1)); }
      s.C[k * 3] = tint.r; s.C[k * 3 + 1] = tint.g; s.C[k * 3 + 2] = tint.b;
      s.P[k * 4] = x; s.P[k * 4 + 1] = y + d.height * sc * 0.5; s.P[k * 4 + 2] = z; s.P[k * 4 + 3] = Math.max(d.radius, d.height * 0.5) * sc * 1.05;
      s.rank[k] = rand();
      if (colliders && d.collide) { const cr = d.collide(sc); if (cr > 0) colliders.add(x, z, cr, s.rank[k]); }
      k++;
    }
    s.kept = k;
    for (const lod of d.lods) {
      const mesh = new THREE.InstancedMesh(lod.geo, d.mat, Math.max(1, k));
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, k) * 3), 3);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false; // el recorte lo hago yo, instancia por instancia
      mesh.count = 0;
      mesh.name = `veg-${d.id}`;
      mesh.userData.castPolicy = d.cast && lod === d.lods[0] ? 'cast' : 'none';
      mesh.castShadow = !!preset.shadows && mesh.userData.castPolicy === 'cast';
      group.add(mesh);
      s.meshes.push(mesh);
      disposables.push(lod.geo);
    }
    return s;
  });

  const q = { density: 1, dist: 1, lodIdx: 0 };
  const last = { x: 1e9, y: 0, z: 0, fx: 0, fz: 0, force: true, t: 0 };
  function setQuality(p) {
    const low = p.name === 'low';
    q.density = low ? 0.36 : 1;
    q.dist = low ? 1 : 0;
    q.lodIdx = low ? 1 : 0;
    for (const s of species) for (const m of s.meshes) m.castShadow = !!p.shadows && m.userData.castPolicy === 'cast';
    colliders?.setRankLimit(q.density);
    last.force = true;
  }

  const frustum = new THREE.Frustum(); const pv = new THREE.Matrix4(); const inv = new THREE.Matrix4();
  const sph = new THREE.Sphere(); const fw = new THREE.Vector3();
  const stats = { visible: 0, bySpecies: {} };

  function cull(camera, player) {
    camera.updateMatrixWorld();
    inv.copy(camera.matrixWorld).invert();
    pv.multiplyMatrices(camera.projectionMatrix, inv);
    frustum.setFromProjectionMatrix(pv);
    const cx = camera.position.x; const cy = camera.position.y; const cz = camera.position.z;
    const px = player ? player.x : cx; const pz = player ? player.z : cz;
    const li = q.lodIdx;
    stats.visible = 0;
    const t0 = performance.now();
    for (const s of species) {
      const maxD = s.maxDist[li]; const maxD2 = maxD * maxD;
      const fadeFrom = maxD * 0.4;
      const split = s.lods.length > 1 ? s.lods[0].upTo[li] : Infinity;
      let kNear = 0; let kFar = 0;
      const mNear = s.meshes[0]; const mFar = s.meshes[1];
      for (let i = 0; i < s.kept; i++) {
        const x = s.P[i * 4]; const y = s.P[i * 4 + 1]; const z = s.P[i * 4 + 2]; const rad = s.P[i * 4 + 3];
        const dx = x - cx; const dy = y - cy; const dz = z - cz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > maxD2) continue;
        const d = Math.sqrt(d2);
        const dens = q.density * (1 - s.thin * smooth(fadeFrom, maxD, d));
        if (s.rank[i] > dens) continue;
        // cerca del jugador siempre se evalúa (para que su sombra entre al mapa de sombras)
        const pdx = x - px; const pdz = z - pz;
        const nearPlayer = pdx * pdx + pdz * pdz < 18 * 18;
        if (!nearPlayer || d > 22) {
          sph.center.set(x, y, z); sph.radius = rad + 2.5; // margen: no hay «pop» entre recortes
          if (!frustum.intersectsSphere(sph)) continue;
        }
        const dst = d < split ? mNear : mFar;
        const k = dst === mNear ? kNear++ : kFar++;
        dst.instanceMatrix.array.set(s.M.subarray(i * 16, i * 16 + 16), k * 16);
        dst.instanceColor.array[k * 3] = s.C[i * 3]; dst.instanceColor.array[k * 3 + 1] = s.C[i * 3 + 1]; dst.instanceColor.array[k * 3 + 2] = s.C[i * 3 + 2];
      }
      mNear.count = kNear; mNear.instanceMatrix.needsUpdate = true; mNear.instanceColor.needsUpdate = true;
      if (mFar) { mFar.count = kFar; mFar.instanceMatrix.needsUpdate = true; mFar.instanceColor.needsUpdate = true; }
      stats.bySpecies[s.id] = kNear + kFar;
      stats.visible += kNear + kFar;
    }
    stats.cullMs = performance.now() - t0;
    stats.cullMsMax = Math.max(stats.cullMsMax || 0, stats.cullMs);
  }

  setQuality(preset);
  return {
    group,
    stats,
    setQuality,
    /** Llamar cada frame: re-elige visibles solo si la cámara se movió/giró o cada 0,5 s. */
    update(camera, player, dt) {
      last.t += dt;
      camera.getWorldDirection(fw);
      const moved = Math.hypot(camera.position.x - last.x, camera.position.z - last.z) + Math.abs(camera.position.y - last.y);
      const turned = Math.abs(fw.x - last.fx) + Math.abs(fw.z - last.fz);
      if (last.force || moved > 0.3 || turned > 0.04 || last.t > 0.5) {
        cull(camera, player);
        last.x = camera.position.x; last.y = camera.position.y; last.z = camera.position.z; last.fx = fw.x; last.fz = fw.z; last.force = false; last.t = 0;
      }
    },
    totalInstances: () => species.reduce((a, s) => a + s.kept, 0),
    counts: () => Object.fromEntries(species.map((s) => [s.id, s.kept])),
    /** Posiciones (x,y,z,escala) de las instancias de una especie: pruebas y capturas. */
    positionsOf: (id) => { const s = species.find((q) => q.id === id); if (!s) return []; const o = []; for (let i = 0; i < s.kept; i++) o.push({ x: s.M[i * 16 + 12], y: s.M[i * 16 + 13], z: s.M[i * 16 + 14], s: Math.hypot(s.M[i * 16], s.M[i * 16 + 1], s.M[i * 16 + 2]) }); return o; },
    dispose() { for (const s of species) for (const m of s.meshes) m.dispose(); disposables.forEach((d) => d.dispose?.()); }
  };
}
export { smooth, createNoise2D, fbm2, mulberry32 };
