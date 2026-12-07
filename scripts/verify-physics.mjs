import assert from 'node:assert/strict';
import {
  ITEM_SPECS,
  MOVE_SPECS,
  SLOT_COLORS,
} from '../src/race/loadouts.ts';
import { SeededRNG } from '../src/race/prng.ts';
import { RaceSimulation } from '../src/race/RaceSimulation.ts';

const SEEDS = [101, 2026, 4049, 7777, 9001, 13370, 24680, 31415, 42424, 88888];
const MAX_SIM_SECONDS = 65;
const TICKS_PER_SECOND = 60;

console.log(
  `Running headless 60Hz Matter.js physics & counter-item verification across ${SEEDS.length} seeded races...\n`,
);

const moveWinners = new Map();
const itemWinners = new Map();
const totalCounters = {
  oilDrops: 0,
  oilSlips: 0,
  skisOnOil: 0,
  flameVents: 0,
  flameJostles: 0,
  gliderInThermal: 0,
  gliderAirborne: 0,
  bumperRams: 0,
  coilRebounds: 0,
};

let totalStruggleHops = 0;

function makeSeededRacers(seed, index) {
  const rng = new SeededRNG(seed ^ 0x77129a);
  const moves = rng.shuffle(MOVE_SPECS.map((m) => m.id));
  // Ensure every counter pair gets thoroughly exercised across the 10 seeds
  const pairPresets = [
    ['oil', 'skis', 'flame', 'glider'],
    ['bumper', 'coil', 'oil', 'skis'],
    ['flame', 'glider', 'bumper', 'coil'],
  ];
  const items =
    index < 6
      ? pairPresets[index % pairPresets.length]
      : rng.shuffle(ITEM_SPECS.map((it) => it.id)).slice(0, 4);

  return [0, 1, 2, 3].map((slotIndex) => {
    const color = SLOT_COLORS[slotIndex];
    return {
      slotIndex,
      name: `PIG${slotIndex + 1}`,
      tag: slotIndex < 2 ? `P${slotIndex + 1}` : 'BOT',
      isHuman: slotIndex < 2,
      botStyle: null,
      accentHex: color.hex,
      accentLightHex: color.light,
      accentDarkHex: color.dark,
      loadout: {
        moveId: moves[slotIndex],
        moveTune: rng.int(1, 5),
        itemId: items[slotIndex],
        itemTune: rng.int(1, 5),
      },
    };
  });
}

for (let idx = 0; idx < SEEDS.length; idx++) {
  const seed = SEEDS[idx];
  const racers = makeSeededRacers(seed, idx);
  const chaosMode = idx % 3 === 2 ? 'wild' : 'std';

  const sim = new RaceSimulation({
    seed,
    racers,
    chaosMode,
    waitForAllFinish: true,
  });

  const maxTicks = MAX_SIM_SECONDS * TICKS_PER_SECOND;
  let struggleCount = 0;

  for (let tick = 0; tick < maxTicks; tick++) {
    sim.stepFixed();
    const events = sim.drainEvents();
    for (const ev of events) {
      if (ev.kind === 'struggle_hop') struggleCount += 1;
    }

    for (const pig of sim.pigs) {
      const { x, y } = pig.body.position;
      const { x: vx, y: vy } = pig.body.velocity;
      assert.ok(
        Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(vx) && Number.isFinite(vy),
        `Seed ${seed} tick ${tick}: NaN/Infinity on ${pig.name}`,
      );
      assert.ok(
        Math.abs(vx) < 25 && Math.abs(vy) < 25,
        `Seed ${seed} tick ${tick}: Physics explosion velocity (${vx}, ${vy}) on ${pig.name}`,
      );
      assert.ok(
        y > sim.track.minY - 500 && y < sim.track.maxY + 400,
        `Seed ${seed} tick ${tick}: Pig ${pig.name} escaped vertical bounds (y=${y})`,
      );
    }

    if (sim.phase === 'finished') break;
  }

  totalStruggleHops += struggleCount;

  assert.equal(
    sim.phase,
    'finished',
    `Seed ${seed}: Race did not finish within ${MAX_SIM_SECONDS}s! Progresses: ${sim.pigs.map((p) => `${p.loadout.moveId}+${p.loadout.itemId}=${Math.round(sim.getPigProgress(p) * 100)}%`).join(', ')}`,
  );
  assert.equal(sim.results.length, 4, `Seed ${seed}: Expected 4 results`);

  for (const key of Object.keys(totalCounters)) {
    totalCounters[key] += sim.counterStats[key];
  }

  const summary = sim.results
    .map(
      (r) =>
        `${r.placement}:${r.moveId}+${r.itemId}(${r.finishTimeSec.toFixed(1)}s)`,
    )
    .join('  ');
  console.log(
    `Seed ${String(seed).padStart(5, ' ')} [${chaosMode.padEnd(4, ' ')} struggles=${struggleCount}]: ${summary}`,
  );

  for (const res of sim.results) {
    assert.ok(
      res.finishedNaturally,
      `Seed ${seed}: ${res.moveId}+${res.itemId} did not physically cross finish`,
    );
    assert.ok(
      res.finishTimeSec >= 18 && res.finishTimeSec <= 55,
      `Seed ${seed}: ${res.moveId}+${res.itemId} finished in ${res.finishTimeSec.toFixed(2)}s (outside 18s–55s window)`,
    );
  }

  const winner = sim.results[0];
  moveWinners.set(winner.moveId, (moveWinners.get(winner.moveId) ?? 0) + 1);
  itemWinners.set(winner.itemId, (itemWinners.get(winner.itemId) ?? 0) + 1);
  sim.destroy();
}

// Determinism check on identical seed + loadouts
const detRacers = makeSeededRacers(SEEDS[0], 0);
const detA = new RaceSimulation({ seed: SEEDS[0], racers: detRacers, waitForAllFinish: true });
const detB = new RaceSimulation({ seed: SEEDS[0], racers: detRacers, waitForAllFinish: true });
for (let t = 0; t < MAX_SIM_SECONDS * TICKS_PER_SECOND; t++) {
  if (detA.phase !== 'finished') detA.stepFixed();
  if (detB.phase !== 'finished') detB.stepFixed();
  if (detA.phase === 'finished' && detB.phase === 'finished') break;
}
assert.deepEqual(
  detA.results.map((r) => ({ move: r.moveId, item: r.itemId, t: r.finishTimeSec })),
  detB.results.map((r) => ({ move: r.moveId, item: r.itemId, t: r.finishTimeSec })),
  'Determinism check failed: identical seed + loadouts diverged!',
);
detA.destroy();
detB.destroy();

// Pure 2-pig race sanity test (BOTS: OFF mode)
const duoSim = new RaceSimulation({
  seed: 2026,
  racers: makeSeededRacers(2026, 0).slice(0, 2),
  waitForAllFinish: true,
});
for (let t = 0; t < MAX_SIM_SECONDS * TICKS_PER_SECOND; t++) {
  duoSim.stepFixed();
  if (duoSim.phase === 'finished') break;
}
assert.equal(duoSim.phase, 'finished', 'Pure 2-pig race did not finish');
assert.equal(duoSim.results.length, 2, 'Pure 2-pig race should return 2 results');
duoSim.destroy();

console.log('\nMove winner distribution:', Object.fromEntries(moveWinners.entries()));
console.log('Item winner distribution:', Object.fromEntries(itemWinners.entries()));
console.log('Physical Counter/Item Telemetry across 10 races:', totalCounters);
console.log(`Total anti-stall struggle hops across 10 races: ${totalStruggleHops}`);

assert.ok(moveWinners.size >= 2, 'Expected varied winning Moves across seeds');
assert.ok(totalCounters.oilDrops > 0, 'Expected Oil item to drop puddles');
assert.ok(totalCounters.skisOnOil > 0, 'Expected Skis to surge on Oil');
assert.ok(totalCounters.flameVents > 0, 'Expected Flame to vent thermal updrafts');
assert.ok(
  totalCounters.gliderInThermal > 0 && totalCounters.gliderAirborne > 0,
  'Expected Glider to catch Flame thermals and glide airborne',
);
assert.ok(totalCounters.bumperRams > 0, 'Expected Bumper to ram rivals/hay');
assert.ok(totalCounters.coilRebounds > 0, 'Expected Coil to trigger billiard/landing rebounds');

console.log(
  '\nPASS: All 10 seeded races, determinism, 2P-no-bots mode, 18s-55s finish bounds, and all 3 physical counter pairs verified!',
);
