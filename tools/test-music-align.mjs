/**
 * Prueba de alineación de beat entre variantes de música.
 * No se sirve en el sitio (tools/ da 404 en prod).
 *
 *   node tools/test-music-align.mjs
 */
import { _align as A } from '../src/engine/audio.js';

const EPS = 1e-4;
let failed = 0;
let passed = 0;

function nearly(a, b, eps = EPS) {
  return Math.abs(a - b) <= eps;
}

function check(name, cond, detail = '') {
  if (cond) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    console.error(`  FAIL  ${name}${detail ? ' — ' + detail : ''}`);
  }
}

function voice(name, { startedAt = 0, offset = 0 } = {}) {
  const dur = A.designedLoopSec(name);
  return { name, startedAt, offset, buffer: { duration: dur } };
}

console.log('constants');
check('BPM is 130', A.BPM === 130);
check('BAR is 4 beats (~1.84615 s)', nearly(A.BAR, (60 / 130) * 4) && A.BAR < A.MAX_WAIT);
check('MAX_WAIT is 2 s', A.MAX_WAIT === 2);
check('explore_a loop is 16 bars', nearly(A.designedLoopSec('explore_a') / A.BAR, 16, 1e-5));
check('explore_b loop is 16 bars', nearly(A.designedLoopSec('explore_b') / A.BAR, 16, 1e-5));
check('chase loop is 40 bars', nearly(A.designedLoopSec('chase') / A.BAR, 40, 1e-5));
check('boss loop is 32 bars', nearly(A.designedLoopSec('boss') / A.BAR, 32, 1e-5));
check('menu loop is 32 bars', nearly(A.designedLoopSec('menu') / A.BAR, 32, 1e-5));
check('fanfare has no grid', A.cueBpm('fanfare') === 0 && A.designedLoopSec('fanfare') === 0);

console.log('nextSyncTime / phaseOffset');
{
  // explore mid-bar (8 bars + 0.3 s) -> chase waits to bar 9, offset = 9*BAR (mod chase)
  const now = 8 * A.BAR + 0.3;
  const live = voice('explore_a', { startedAt: 0, offset: 0 });
  const when = A.nextSyncTime('explore_a', 'chase', now, live);
  const wait = when - now;
  check(
    'explore->chase waits for next bar, under 2 s',
    nearly(wait, A.BAR - 0.3) && wait > 0 && wait <= A.MAX_WAIT,
    `wait=${wait}`
  );
  const chaseBuf = { duration: A.designedLoopSec('chase') };
  const off = A.phaseOffset(live, when, 'chase', chaseBuf);
  check(
    'chase starts at same bar phase (9 bars into its loop)',
    nearly(off, 9 * A.BAR),
    `off=${off} expected=${9 * A.BAR}`
  );
  // at `when`, both phases coincide on a bar line
  check(
    'outgoing phase at switch is on a bar line',
    nearly(A.phaseAt(live, when) % A.BAR, 0),
    `phase=${A.phaseAt(live, when)}`
  );
}

{
  // After a full explore loop + 4 bars: phase wraps to 4*BAR, next bar = 5*BAR
  const now = 20 * A.BAR + 0.1; // 16 + 4 bars + 0.1
  const live = voice('explore_a', { startedAt: 0, offset: 0 });
  const when = A.nextSyncTime('explore_a', 'explore_b', now, live);
  check('explore_a->b waits for next bar, not the 29 s loop end', nearly(when - now, A.BAR - 0.1) && (when - now) < 2);
  const off = A.phaseOffset(live, when, 'explore_b', { duration: A.designedLoopSec('explore_b') });
  check('explore_b starts at bar 5 of its 16-bar loop', nearly(off, 5 * A.BAR), `off=${off}`);
}

{
  // Already on a bar line: almost immediate
  const now = 6 * A.BAR;
  const live = voice('explore_a');
  const when = A.nextSyncTime('explore_a', 'boss', now, live);
  check('on a bar line, switch is almost now', nearly(when, now + 0.02));
  const off = A.phaseOffset(live, when, 'boss', { duration: A.designedLoopSec('boss') });
  // when is now+0.02, so offset is 6*BAR+0.02 (wrapped); that's fine — same phase
  check('boss offset matches live phase at switch', nearly(off, A.phaseAt(live, when)));
}

{
  // Voice already started mid-loop (offset 10 bars). now = startedAt + 1.2 bars
  const startedAt = 40;
  const offset = 10 * A.BAR;
  const now = startedAt + 1.2 * A.BAR;
  const live = voice('chase', { startedAt, offset });
  const when = A.nextSyncTime('chase', 'explore_a', now, live);
  const wait = when - now;
  check('mid-offset voice waits remainder of current bar', nearly(wait, 0.8 * A.BAR), `wait=${wait}`);
  const off = A.phaseOffset(live, when, 'explore_a', { duration: A.designedLoopSec('explore_a') });
  // live phase at when = 10*BAR + 2*BAR = 12*BAR; explore is 16 bars so off = 12*BAR
  check('phase maps into shorter explore loop', nearly(off, 12 * A.BAR), `off=${off}`);
}

{
  // Late commit: schedule was at bar 4, we commit 80 ms late
  const live = voice('explore_a');
  const planned = 4 * A.BAR;
  const late = planned + 0.08;
  const off = A.phaseOffset(live, late, 'chase', { duration: A.designedLoopSec('chase') });
  check('late commit still matches live phase (no restart at 0)', nearly(off, late) && !nearly(off, 0), `off=${off}`);
}

{
  // Fanfare / unknown BPM: immediate, offset 0
  const now = 3.3;
  const live = voice('explore_a');
  const when = A.nextSyncTime('explore_a', 'fanfare', now, live);
  check('fanfare starts almost immediately (no bar wait)', nearly(when, now + 0.02));
  const off = A.phaseOffset(live, when, 'fanfare', { duration: 16.79 });
  check('fanfare offset is 0 (no shared grid)', off === 0);
}

{
  // First start (no live): immediate
  const when = A.nextSyncTime(null, 'menu', 5, null);
  check('first start is immediate', nearly(when, 5.02));
  check('first start offset is 0', A.phaseOffset(null, when, 'menu', { duration: A.designedLoopSec('menu') }) === 0);
}

{
  // Fade durations stay equal-power lengths from the brief
  check('explore->chase fade is 1 bar', nearly(A.fadeDuration('explore_a', 'chase'), A.BAR));
  check('chase->explore fade is 2 bars', nearly(A.fadeDuration('chase', 'explore_a'), 2 * A.BAR));
  check('explore_a->b fade is 0.5 bar', nearly(A.fadeDuration('explore_a', 'explore_b'), 0.5 * A.BAR));
  check('any->boss fade is 0.5 bar', nearly(A.fadeDuration('explore_a', 'boss'), 0.5 * A.BAR));
  check('menu->game fade is 1 s', A.fadeDuration('menu', 'explore_a') === 1);
}

{
  // Wait never exceeds MAX_WAIT (bar is 1.85 < 2, so unit is bar)
  for (const t of [0.01, 0.5, 1.2, 1.84, 7 * A.BAR + 1.8]) {
    const live = voice('menu');
    const wait = A.nextSyncTime('menu', 'explore_a', t, live) - t;
    if (wait > A.MAX_WAIT + EPS) {
      check(`wait at t=${t} <= MAX_WAIT`, false, `wait=${wait}`);
    }
  }
  check('all sampled waits are <= MAX_WAIT', true);
}

console.log('');
console.log(failed ? `${passed} passed, ${failed} FAILED` : `${passed} passed`);
process.exit(failed ? 1 : 0);
