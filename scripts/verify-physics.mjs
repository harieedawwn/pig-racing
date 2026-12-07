import assert from 'node:assert/strict';
import {
  ITEM_SPECS,
  MOVE_SPECS,
  SLOT_COLORS,
} from '../src/race/loadouts.ts';
import { SeededRNG } from '../src/race/prng.ts';
import { RaceSimulation } from '../src/race/RaceSimulation.ts';

const SEEDS = [
  101, 202, 303, 404, 505, 606, 707, 808,
  1011, 2026, 3037, 4049, 5059, 6067, 7777, 8888,
  9001, 13370, 24680, 31415, 42424, 55555, 77777, 88888,
];
const MAX_SIM_SECONDS = 65;
const TICKS_PER_SECOND = 60;

console.log(
  `Running headless 60Hz Matter.js Milestone 4 physics & meta-balance verification across ${SEEDS.length} seeded races...\n`,
);

const moveWinners = new Map();
const itemWinners = new Map();
const seenZones = new Set();
const totalCounters = {
  oilDrops: 0,
  oilIgnites: 0,
  oilSlips: 0,
  skisOnOil: 0,
  flameVents: 0,
  flameJostles: 0,
  gliderInThermal: 0,
  gliderAirborne: 0,
  bumperRams: 0,
  coilRebounds: 0,
  overpassBonks: 0,
  windDrags: 0,
  streamSplashes: 0,
  burrowDives: 0,
  magnetTugs: 0,
  chiliIgnites: 0,
  hornBlasts: 0,
  fanGusts: 0,
  anchorSnags: 0,
  balloonPops: 0,
  photoFinishes: 0,
};

let totalStruggleHops = 0;
let springGliderRaces = 0;
let springGliderWins = 0;

function makeSeededRacers(seed, index) {
  const rng = new SeededRNG(seed ^ 0x77129a);
  const allMoves = MOVE_SPECS.map((m) => m.id);
  const allItems = ITEM_SPECS.map((it) => it.id);

  // Rotate cleanly so EVERY one of the 8 Moves and 12 Items gets broad coverage,
  // and pit SPRING+GLIDER directly against ground/new builds on half the mixed races!
  const includeSpringGlider = index % 2 === 0;
  const moves = [];
  const items = [];

  if (includeSpringGlider) {
    moves.push('spring');
    items.push('glider');
    const restMoves = rng.shuffle(allMoves.filter((m) => m !== 'spring')).slice(0, 3);
    const restItems = rng.shuffle(allItems.filter((it) => it !== 'glider')).slice(0, 3);
    moves.push(...restMoves);
    items.push(...restItems);
  } else {
    // Rotate starting offsets to guarantee every Move & Item runs multiple times
    const rotatedMoves = [...allMoves.slice((index * 2) % allMoves.length), ...allMoves.slice(0, (index * 2) % allMoves.length)];
    const rotatedItems = [...allItems.slice((index * 3) % allItems.length), ...allItems.slice(0, (index * 3) % allItems.length)];
    moves.push(...rotatedMoves.slice(0, 4));
    items.push(...rotatedItems.slice(0, 4));
  }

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
  const chaosMode = idx % 4 === 3 ? 'wild' : 'std';

  const hasSpringGlider = racers.some(
    (r) => r.loadout.moveId === 'spring' && r.loadout.itemId === 'glider',
  );
  if (hasSpringGlider) springGliderRaces += 1;

  const sim = new RaceSimulation({
    seed,
    racers,
    chaosMode,
    waitForAllFinish: true,
  });

  for (const z of sim.track.zones) seenZones.add(z.kind);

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
        `Seed ${seed} tick ${tick}: Explosion velocity (${vx}, ${vy}) on ${pig.name}`,
      );
      assert.ok(
        y > sim.track.minY - 500 && y < sim.track.maxY + 400,
        `Seed ${seed} tick ${tick}: Pig ${pig.name} escaped bounds (y=${y})`,
      );
    }

    if (sim.phase === 'finished') break;
  }

  totalStruggleHops += struggleCount;
  assert.equal(
    sim.phase,
    'finished',
    `Seed ${seed}: Race did not finish within ${MAX_SIM_SECONDS}s! Progress: ${sim.pigs
      .map((p) => `${p.loadout.moveId}+${p.loadout.itemId}=${Math.round(sim.getPigProgress(p) * 100)}%`)
      .join(', ')}`,
  );

  for (const key of Object.keys(totalCounters)) {
    totalCounters[key] += sim.counterStats[key];
  }

  const summary = sim.results
    .map(
      (r) =>
        `${r.placement}:${r.moveId}+${r.itemId}(${r.finishTimeSec !== null ? `${r.finishTimeSec.toFixed(1)}s` : 'DNF'})`,
    )
    .join('  ');
  console.log(
    `Seed ${String(seed).padStart(5, ' ')} [${chaosMode.padEnd(4, ' ')} str=${struggleCount}]: ${summary}`,
  );

  for (const res of sim.results) {
    assert.ok(res.finishedNaturally && res.finishTimeSec !== null, `Seed ${seed}: ${res.moveId}+${res.itemId} DNF in waitForAllFinish`);
    assert.ok(
      res.finishTimeSec >= 18 && res.finishTimeSec <= 52,
      `Seed ${seed}: ${res.moveId}+${res.itemId} time ${res.finishTimeSec.toFixed(2)}s out of 18s-52s`,
    );
  }

  const winner = sim.results[0];
  moveWinners.set(winner.moveId, (moveWinners.get(winner.moveId) ?? 0) + 1);
  itemWinners.set(winner.itemId, (itemWinners.get(winner.itemId) ?? 0) + 1);
  if (winner.moveId === 'spring' && winner.itemId === 'glider') {
    springGliderWins += 1;
  }

  sim.destroy();
}

// Anti-Aerial Counter Check: SPRING + GLIDER must lose clearly on heavy OVERPASS + WIND track!
const antiAirModules = [
  'overpass',
  'wind',
  'rolling_hills',
  'overpass',
  'wind',
  'stream',
  'overpass',
  'wind',
  'cobble_hay',
  'overpass',
];
const counterTestRacers = [
  { moveId: 'spring', moveTune: 2, itemId: 'glider', itemTune: 2 },
  { moveId: 'burrow', moveTune: 3, itemId: 'bumper', itemTune: 3 },
  { moveId: 'flap', moveTune: 4, itemId: 'skis', itemTune: 3 },
  { moveId: 'wheel', moveTune: 3, itemId: 'chili', itemTune: 3 },
].map((loadout, slotIndex) => ({
  slotIndex,
  name: `TEST${slotIndex + 1}`,
  tag: `P${slotIndex + 1}`,
  isHuman: true,
  botStyle: null,
  accentHex: SLOT_COLORS[slotIndex].hex,
  accentLightHex: SLOT_COLORS[slotIndex].light,
  accentDarkHex: SLOT_COLORS[slotIndex].dark,
  loadout,
}));

const antiAirSim = new RaceSimulation({
  seed: 4242,
  racers: counterTestRacers,
  forcedModules: antiAirModules,
  waitForAllFinish: true,
});
for (let t = 0; t < MAX_SIM_SECONDS * TICKS_PER_SECOND; t++) {
  antiAirSim.stepFixed();
  if (antiAirSim.phase === 'finished') break;
}
assert.equal(antiAirSim.phase, 'finished', 'Anti-air counter race did not finish');
const sgResult = antiAirSim.results.find((r) => r.moveId === 'spring' && r.itemId === 'glider');
console.log(
  `\nOVERPASS+WIND Counter Test: ${antiAirSim.results
    .map((r) => `${r.placement}:${r.moveId}+${r.itemId}(${r.finishTimeSec?.toFixed(1)}s)`)
    .join('  ')}  [bonks=${antiAirSim.counterStats.overpassBonks}, windDrags=${antiAirSim.counterStats.windDrags}]`,
);
assert.ok(sgResult && sgResult.placement > 1, 'Expected SPRING+GLIDER to lose on OVERPASS+WIND track!');
assert.ok(antiAirSim.counterStats.overpassBonks > 0, 'Expected OVERPASS beam bonks on aerial pig!');
assert.ok(antiAirSim.counterStats.windDrags > 0, 'Expected WIND drag on aerial pig!');
antiAirSim.destroy();

// Milestone 6 Check: ROCKET BLAST (notch 1) vs ROCKET BURN (notch 5) cadence, speed & STREAM wet sputter!
const rocketTestSeeds = [101, 202, 505, 808];
let totalBlastBursts = 0;
let totalBurnBursts = 0;
let totalRocketSputters = 0;
let blastTimeSum = 0;
let burnTimeSum = 0;
let burnWinsVsBlast = 0;

for (const rSeed of rocketTestSeeds) {
  const rocketRacers = [
    { moveId: 'rocket', moveTune: 1, itemId: 'bumper', itemTune: 3 }, // BLAST
    { moveId: 'rocket', moveTune: 5, itemId: 'bumper', itemTune: 3 }, // BURN
    { moveId: 'pogo', moveTune: 3, itemId: 'oil', itemTune: 3 },
    { moveId: 'wheel', moveTune: 3, itemId: 'horn', itemTune: 3 },
  ].map((loadout, slotIndex) => ({
    slotIndex,
    name: `RKT${slotIndex + 1}`,
    tag: `P${slotIndex + 1}`,
    isHuman: true,
    botStyle: null,
    accentHex: SLOT_COLORS[slotIndex].hex,
    accentLightHex: SLOT_COLORS[slotIndex].light,
    accentDarkHex: SLOT_COLORS[slotIndex].dark,
    loadout,
  }));

  const rSim = new RaceSimulation({
    seed: rSeed,
    racers: rocketRacers,
    waitForAllFinish: true,
  });

  for (let t = 0; t < MAX_SIM_SECONDS * TICKS_PER_SECOND; t++) {
    rSim.stepFixed();
    for (const ev of rSim.drainEvents()) {
      if (ev.kind === 'rocket_sputter') totalRocketSputters += 1;
    }
    if (rSim.phase === 'finished') break;
  }
  assert.equal(rSim.phase, 'finished', `Rocket head-to-head seed ${rSeed} did not finish`);

  const blastPig = rSim.pigs[0];
  const burnPig = rSim.pigs[1];
  const blastRes = rSim.results.find((r) => r.slotIndex === 0);
  const burnRes = rSim.results.find((r) => r.slotIndex === 1);
  totalBlastBursts += blastPig.rocketBurstCount;
  totalBurnBursts += burnPig.rocketBurstCount;
  blastTimeSum += blastRes.finishTimeSec;
  burnTimeSum += burnRes.finishTimeSec;
  if (burnRes.finishTimeSec <= blastRes.finishTimeSec) burnWinsVsBlast += 1;
  rSim.destroy();
}

const avgBlastTime = blastTimeSum / rocketTestSeeds.length;
const avgBurnTime = burnTimeSum / rocketTestSeeds.length;
const cadenceRatio = totalBurnBursts / Math.max(1, totalBlastBursts);
console.log(
  `\nROCKET BLAST vs BURN (${rocketTestSeeds.length} seeds): ` +
    `BLAST avg=${avgBlastTime.toFixed(2)}s (${(totalBlastBursts / rocketTestSeeds.length).toFixed(1)} bursts/race) | ` +
    `BURN avg=${avgBurnTime.toFixed(2)}s (${(totalBurnBursts / rocketTestSeeds.length).toFixed(1)} bursts/race, ${cadenceRatio.toFixed(2)}x cadence) | ` +
    `BURN won ${burnWinsVsBlast}/${rocketTestSeeds.length} | STREAM wet sputters=${totalRocketSputters}`,
);

assert.ok(
  cadenceRatio >= 2.0,
  `Expected ROCKET BURN cadence >= 2.0x BLAST, got ${cadenceRatio.toFixed(2)}x`,
);
assert.ok(
  Math.abs(avgBurnTime - avgBlastTime) <= 3.0,
  `Expected ROCKET BURN avg time (${avgBurnTime.toFixed(2)}s) competitive with BLAST (${avgBlastTime.toFixed(2)}s)`,
);
assert.ok(
  totalRocketSputters > 0,
  'Expected STREAM water to trigger rocket_sputter wet-fuse events',
);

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
  'Determinism check failed!',
);
detA.destroy();
detB.destroy();

const sgWinRate = springGliderRaces > 0 ? springGliderWins / springGliderRaces : 0;
console.log('\nSeen terrain zones:', [...seenZones].sort());
console.log('Move winner distribution:', Object.fromEntries(moveWinners.entries()));
console.log('Item winner distribution:', Object.fromEntries(itemWinners.entries()));
console.log(
  `SPRING+GLIDER win rate on mixed tracks: ${springGliderWins}/${springGliderRaces} (${(sgWinRate * 100).toFixed(1)}%)`,
);
console.log('Telemetry across 24 races:', totalCounters);
console.log(`Total anti-stall struggle hops across 24 races: ${totalStruggleHops}`);

const maxMoveWins = Math.max(...moveWinners.values());
const maxItemWins = Math.max(...itemWinners.values());
assert.ok(
  maxMoveWins / SEEDS.length <= 0.4,
  `Single Move dominated > 40% of 24 races (${maxMoveWins}/${SEEDS.length})`,
);
assert.ok(
  maxItemWins / SEEDS.length <= 0.4,
  `Single Item dominated > 40% of 24 races (${maxItemWins}/${SEEDS.length})`,
);

assert.equal(seenZones.size, 10, `Expected all 10 TerrainZoneKind types exercised, got ${seenZones.size}`);
assert.ok(sgWinRate <= 0.4, `SPRING+GLIDER win rate too high: ${(sgWinRate * 100).toFixed(1)}% (> 40%)`);
assert.ok(moveWinners.size >= 6, `Expected >= 6 distinct winning Moves, got ${moveWinners.size}`);
assert.ok(itemWinners.size >= 8, `Expected >= 8 distinct winning Items, got ${itemWinners.size}`);
assert.ok(totalCounters.overpassBonks > 0 && totalCounters.windDrags > 0 && totalCounters.streamSplashes > 0, 'Expected all 3 new terrain counters to fire');

console.log(
  '\nPASS: All 24 seeded races, 10 terrain zones, 8x12 arsenal balance, ROCKET BLAST vs BURN cadence + STREAM sputter, OVERPASS+WIND counter test, and determinism verified!',
);
