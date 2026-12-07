import assert from 'node:assert/strict';
import { RaceSimulation } from '../src/race/RaceSimulation.ts';

const SEEDS = [101, 2026, 4049, 7777, 9001, 13370, 42424];
const MAX_SIM_SECONDS = 65;
const TICKS_PER_SECOND = 60;

console.log(`Running headless 60Hz Matter.js physics verification across ${SEEDS.length} seeds...\n`);

const winners = new Map();
let totalStruggleHops = 0;

for (const seed of SEEDS) {
  const sim = new RaceSimulation({
    seed,
    humanPlayers: 2,
    waitForAllFinish: true,
  });

  const maxTicks = MAX_SIM_SECONDS * TICKS_PER_SECOND;
  let struggleCount = 0;

  for (let tick = 0; tick < maxTicks; tick++) {
    sim.stepFixed();
    const events = sim.drainEvents();
    for (const ev of events) {
      if (ev.kind === 'struggle_hop') {
        struggleCount += 1;
      }
    }

    // Assert zero NaN / physics explosions on every single tick
    for (const pig of sim.pigs) {
      const { x, y } = pig.body.position;
      const { x: vx, y: vy } = pig.body.velocity;
      assert.ok(
        Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(vx) && Number.isFinite(vy),
        `Seed ${seed} tick ${tick}: NaN/Infinity detected on pig ${pig.spec.id}`,
      );
      assert.ok(
        Math.abs(vx) < 25 && Math.abs(vy) < 25,
        `Seed ${seed} tick ${tick}: Physics explosion velocity (${vx}, ${vy}) on pig ${pig.spec.id}`,
      );
      assert.ok(
        y > sim.track.minY - 500 && y < sim.track.maxY + 400,
        `Seed ${seed} tick ${tick}: Pig ${pig.spec.id} escaped vertical bounds (y=${y})`,
      );
    }

    if (sim.phase === 'finished') {
      break;
    }
  }

  totalStruggleHops += struggleCount;

  assert.equal(
    sim.phase,
    'finished',
    `Seed ${seed}: Race did not finish within ${MAX_SIM_SECONDS}s! Progresses: ${sim.pigs.map((p) => `${p.spec.id}=${Math.round(sim.getPigProgress(p) * 100)}%`).join(', ')}`,
  );
  assert.equal(sim.results.length, 4, `Seed ${seed}: Expected 4 results`);

  const summary = sim.results
    .map((r) => `${r.placement}:${r.archetypeId}(${r.finishTimeSec.toFixed(2)}s)`)
    .join('  ');
  console.log(`Seed ${String(seed).padStart(5, ' ')} [len=${sim.track.finishX - sim.track.startX}u, struggles=${struggleCount}]: ${summary}`);

  // Verify all 4 pigs physically crossed finish within 15s–55s
  for (const res of sim.results) {
    assert.ok(
      res.finishedNaturally,
      `Seed ${seed}: Pig ${res.archetypeId} did not physically cross finish line`,
    );
    assert.ok(
      res.finishTimeSec >= 15 && res.finishTimeSec <= 55,
      `Seed ${seed}: Pig ${res.archetypeId} finished in ${res.finishTimeSec.toFixed(2)}s (outside 15s–55s window)`,
    );
  }

  const winner = sim.results[0].archetypeId;
  winners.set(winner, (winners.get(winner) ?? 0) + 1);
  sim.destroy();
}

// Verify determinism: re-running seed[0] produces bit-identical finish times
const detA = new RaceSimulation({ seed: SEEDS[0], humanPlayers: 2, waitForAllFinish: true });
const detB = new RaceSimulation({ seed: SEEDS[0], humanPlayers: 2, waitForAllFinish: true });
for (let t = 0; t < MAX_SIM_SECONDS * TICKS_PER_SECOND; t++) {
  if (detA.phase !== 'finished') detA.stepFixed();
  if (detB.phase !== 'finished') detB.stepFixed();
  if (detA.phase === 'finished' && detB.phase === 'finished') break;
}
assert.deepEqual(
  detA.results.map((r) => ({ id: r.archetypeId, t: r.finishTimeSec })),
  detB.results.map((r) => ({ id: r.archetypeId, t: r.finishTimeSec })),
  'Determinism check failed: identical seeds diverged!',
);
detA.destroy();
detB.destroy();

console.log('\nWinner distribution:', Object.fromEntries(winners.entries()));
console.log(`Total anti-stall struggle hops across ${SEEDS.length} races: ${totalStruggleHops}`);

assert.ok(
  winners.size >= 2,
  `Expected varied race outcomes across seeds, but only ${[...winners.keys()].join(', ')} won!`,
);

console.log('PASS: All physics sanity, finish-time (15s-55s), determinism, and outcome-variety assertions succeeded!');
