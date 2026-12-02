/**
 * Arena de la Etapa 1: Ischigualasto, Triásico tardío (~230 Ma).
 * Terreno procedural por capas + vegetación sin pasto + cielo/nubes + ciclo día/noche; todo vive ahora en
 * arenaScenery.js (genérico por época). Este archivo se mantiene por compatibilidad.
 *
 * URL:  ?tod=0..24   hora del día (0 = medianoche, 6 amanecer, 12 mediodía, 18 atardecer).
 *                    Con ?tod el reloj queda quieto (para capturas); agrega &cycle=1 para que avance.
 *       (sin ?tod)   parte a las 9:00 y el día pasa lento: 24 h en ~8 min.
 */
import { buildLandscapeArena, DAY_SECONDS } from './arenaScenery.js?v=315faec-music';

export { DAY_SECONDS };
export function buildTriassicArena(stage, preset, rand, ctx = {}) {
  return buildLandscapeArena('ischigualasto', stage, preset, rand, ctx);
}
