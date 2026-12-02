/**
 * Colisiones baratas del paisaje: círculos (troncos, rocas) en una grilla uniforme.
 * `resolve(pos, radius)` empuja a `pos` (x,z) fuera de los círculos que toca; como se
 * llama cada cuadro con la posición ya movida, el actor DESLIZA por el borde.
 *   colliders.add(x, z, r, rank)   rank 0..1 = «orden de raleo» de la instancia: en
 *                                  calidad Baja se dibuja solo una fracción de los árboles,
 *                                  así que solo chocan los que se ven (setRankLimit).
 *   colliders.resolve(pos, rad)    → true si empujó
 *   colliders.query(x, z, rad)     → ¿hay algo? (sin mover)
 */
export function createColliders({ cell = 4, extent = 136 } = {}) {
  const n = Math.ceil((extent * 2) / cell);
  const cells = new Array(n * n).fill(null);
  const xs = []; const zs = []; const rs = []; const rk = [];
  let maxR = 0.5; let rankLimit = 1;
  const ci = (v) => Math.min(n - 1, Math.max(0, Math.floor((v + extent) / cell)));
  return {
    add(x, z, r, rank = 0) {
      const id = xs.length;
      xs.push(x); zs.push(z); rs.push(r); rk.push(rank);
      maxR = Math.max(maxR, r);
      const c = ci(x) + ci(z) * n;
      (cells[c] || (cells[c] = [])).push(id);
      return id;
    },
    setRankLimit(v) { rankLimit = v; },
    get count() { return xs.length; },
    resolve(pos, radius) {
      let pushed = false;
      const reach = radius + maxR;
      const x0 = ci(pos.x - reach); const x1 = ci(pos.x + reach);
      const z0 = ci(pos.z - reach); const z1 = ci(pos.z + reach);
      for (let pass = 0; pass < 2; pass++) {
        let any = false;
        for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
          const list = cells[cx + cz * n];
          if (!list) continue;
          for (let k = 0; k < list.length; k++) {
            const id = list[k];
            if (rk[id] > rankLimit) continue;
            const min = rs[id] + radius;
            const dx = pos.x - xs[id]; const dz = pos.z - zs[id];
            const d2 = dx * dx + dz * dz;
            if (d2 >= min * min) continue;
            const d = Math.sqrt(d2);
            if (d < 1e-4) { pos.x += min; any = true; continue; }
            const push = (min + 0.003 - d) / d; // margen: evita re-empujar por redondeo
            pos.x += dx * push; pos.z += dz * push; any = true;
          }
        }
        if (!any) break;
        pushed = true;
      }
      return pushed;
    },
    query(x, z, radius = 0) {
      const reach = radius + maxR;
      for (let cz = ci(z - reach); cz <= ci(z + reach); cz++) for (let cx = ci(x - reach); cx <= ci(x + reach); cx++) {
        const list = cells[cx + cz * n];
        if (!list) continue;
        for (const id of list) {
          if (rk[id] > rankLimit) continue;
          const m = rs[id] + radius;
          if ((x - xs[id]) ** 2 + (z - zs[id]) ** 2 < m * m) return true;
        }
      }
      return false;
    }
  };
}
