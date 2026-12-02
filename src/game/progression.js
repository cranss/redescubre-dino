/**
 * Modelo de datos del árbol de habilidades / evoluciones (data/progression.json → skills).
 * Ganchos abiertos: cada nodo es una evolución alternativa ('evolution', cambia de especie y
 * lleva a un final) o un rasgo ('trait', modificadores). Se compran con puntos de evolución.
 * Este módulo no sabe de pantallas ni de three.js: solo estado y reglas.
 */
export function createProgression(data = {}) {
  const nodes = (data.skills?.nodes || []).filter((n) => n && n.id);
  const owned = new Set();
  const byId = (id) => nodes.find((n) => n.id === id) || null;
  const requiresOk = (n) => (n.requires || []).every((r) => owned.has(r));
  return {
    nodes,
    node: byId,
    owns: (id) => owned.has(id),
    /** Nodos ofrecidos en la etapa `stageIndex` (activos, no comprados, con requisitos cumplidos). */
    offers(stageIndex) {
      return nodes.filter((n) => n.enabled !== false && (n.stages || []).includes(stageIndex) && !owned.has(n.id) && requiresOk(n));
    },
    canAfford: (id, points) => { const n = byId(id); return !!n && points + 1e-6 >= (n.cost || 0); },
    /** Compra: devuelve el nodo (o null) y descuenta nada por sí solo (el juego resta los puntos). */
    buy(id, points, stageIndex) {
      const n = byId(id);
      if (!n || n.enabled === false || owned.has(id) || !requiresOk(n)) return null;
      if (stageIndex != null && !(n.stages || []).includes(stageIndex)) return null;
      if (points + 1e-6 < (n.cost || 0)) return null;
      owned.add(id);
      return n;
    },
    /** Multiplicadores de los rasgos comprados (los de evolución no aportan). */
    modifiers() {
      const m = { runDrainMul: 1, jumpCostMul: 1, speedMul: 1 };
      for (const id of owned) {
        const n = byId(id);
        if (n?.kind !== 'trait') continue;
        for (const [k, v] of Object.entries(n.effects || {})) if (k in m) m[k] *= v;
      }
      return m;
    },
    reset() { owned.clear(); }
  };
}
