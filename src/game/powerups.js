/**
 * Power-ups: recoger un objeto → efecto con tiempo. Registro de efectos abierto
 * (data/progression.json → powerups.catalog); hoy hay una muestra: `speed_boost`.
 * Apagado por defecto (enabled:false). Para probar: __dino.powerups.setEnabled(true) / spawn('speed_boost').
 *
 * Efectos soportados (se multiplican): speedMul, runDrainMul, jumpCostMul.
 * Se pueden registrar más con register(id, def) sin tocar el bucle del juego.
 */
import * as THREE from 'three';

export function createPowerups({ data = {}, world, rand = Math.random, getPlayer, getArenaRadius, getMinZ = () => -Infinity, onPickup } = {}) {
  const cfg = data.powerups || {};
  const catalog = { ...(cfg.catalog || {}) };
  let enabled = !!cfg.enabled;
  let timer = 0;
  const pickups = [];
  const active = new Map(); // id → { left, def }
  const geo = new THREE.OctahedronGeometry(0.42, 0);
  const between = ([a, b] = [30, 60]) => a + rand() * (b - a);
  timer = between(cfg.firstDelay);

  function pickId() {
    const ids = Object.keys(catalog);
    if (!ids.length) return null;
    const total = ids.reduce((s, id) => s + (catalog[id].weight ?? 1), 0);
    let r = rand() * total;
    for (const id of ids) { r -= catalog[id].weight ?? 1; if (r <= 0) return id; }
    return ids[0];
  }
  function spawn(id = pickId(), at = null) {
    const def = catalog[id];
    if (!def || !world) return null;
    const R = (getArenaRadius?.() || 20) - 3;
    const p = at ? at.clone() : new THREE.Vector3();
    if (!at) {
      for (let k = 0; k < 12; k++) {
        const r = Math.sqrt(rand()) * R; const t = rand() * Math.PI * 2;
        p.set(Math.cos(t) * r, 0, Math.sin(t) * r);
        if (p.z > getMinZ() + 2) break;
      }
    }
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: def.color || '#ffd23f' }));
    mesh.position.set(p.x, 0.9, p.z);
    world.add(mesh);
    const pk = { id, mesh, t: rand() * 6, life: 40 };
    pickups.push(pk);
    return pk;
  }
  function drop(pk) {
    world.remove(pk.mesh); pk.mesh.material.dispose();
    const i = pickups.indexOf(pk); if (i >= 0) pickups.splice(i, 1);
  }
  function apply(id) {
    const def = catalog[id];
    if (!def) return;
    active.set(id, { left: def.duration || 5, def });
    onPickup?.(id, def);
  }
  return {
    register(id, def) { catalog[id] = def; },
    catalog: () => catalog,
    setEnabled(v) { enabled = !!v; if (!enabled) this.clear(); },
    isEnabled: () => enabled,
    spawn, apply,
    active: () => [...active.entries()].map(([id, a]) => ({ id, left: a.left })),
    onField: () => pickups.length,
    update(dt, playing) {
      for (const [id, a] of active) { a.left -= dt; if (a.left <= 0) active.delete(id); }
      if (!enabled || !playing) return;
      const pl = getPlayer?.();
      timer -= dt;
      if (timer <= 0) { timer = between(cfg.every); if (pickups.length < (cfg.maxOnField ?? 1)) spawn(); }
      for (let i = pickups.length - 1; i >= 0; i--) {
        const pk = pickups[i];
        pk.t += dt; pk.life -= dt;
        pk.mesh.rotation.y += dt * 2.4;
        pk.mesh.position.y = 0.9 + Math.sin(pk.t * 3) * 0.15;
        if (pk.life <= 0) { drop(pk); continue; }
        if (pl && pl.distanceTo(pk.mesh.position) < 1.4) { apply(pk.id); drop(pk); }
      }
    },
    /** Producto de los multiplicadores de los efectos activos. */
    modifiers() {
      const m = { speedMul: 1, runDrainMul: 1, jumpCostMul: 1 };
      for (const a of active.values()) for (const [k, v] of Object.entries(a.def.effects || {})) if (k in m) m[k] *= v;
      return m;
    },
    clear() { for (const pk of [...pickups]) drop(pk); active.clear(); }
  };
}
