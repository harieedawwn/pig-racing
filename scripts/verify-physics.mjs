import assert from 'node:assert/strict';
import {
  ITEM_SPECS,
  MOVE_SPECS,
  SLOT_COLORS,
} from '../src/race/loadouts.ts';
import { SeededRNG } from '../src/race/prng.ts';
import { RaceSimulation } from '../src/race/RaceSimulation.ts';
import {
  buildPresetSegments,
  getZoneShortLabel,
  MAP_PRESETS,
  sampleHeightAt,
  TRACK_LENGTH_OPTIONS,
  TRACK_SHAPE_OPTIONS,
} from '../src/race/TrackGenerator.ts';

const SEEDS = [
  101, 202, 303, 404, 505, 606, 707, 808, 909, 1001,
  1011, 2026, 3037, 4049, 5059, 6067, 7777, 8888, 9001, 11111,
  13370, 24680, 31415, 42424, 55555, 65432, 77777, 88888, 91919, 99991,
];
const MAX_SIM_SECONDS = 68;
const TICKS_PER_SECOND = 60;

// Assert exact 9 Moves & 14 Items with ZERO stale pogo/oil/horn references
assert.equal(MOVE_SPECS.length, 9, `Expected 9 Moves, got ${MOVE_SPECS.length}`);
assert.equal(ITEM_SPECS.length, 14, `Expected 14 Items, got ${ITEM_SPECS.length}`);
assert.ok(!MOVE_SPECS.some((m) => m.id === 'pogo'), 'Stale pogo Move still present!');
assert.ok(!ITEM_SPECS.some((it) => it.id === 'oil'), 'Stale oil Item still present!');
assert.ok(!ITEM_SPECS.some((it) => it.id === 'horn'), 'Stale horn Item still present!');

console.log(
  `Running headless 60Hz Matter.js Milestone 9A physics & meta-balance verification across ${SEEDS.length} seeded races (9 Moves x 14 Items)...\n`,
);

const moveWinners = new Map();
const itemWinners = new Map();
const moveAppearances = new Map();
const itemAppearances = new Map();
const seenZones = new Set();
const totalCounters = {
  skisOnSlick: 0,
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
  blinkWarps: 0,
  kartTurbos: 0,
  magnetTugs: 0,
  chiliIgnites: 0,
  fanGusts: 0,
  anchorSnags: 0,
  balloonPops: 0,
  slimeDrops: 0,
  slimeLobs: 0,
  slimeHits: 0,
  bombDrops: 0,
  bombBlasts: 0,
  bombQuenches: 0,
  lassoYanks: 0,
  swapTriggers: 0,
  swapLogs: 0,
  photoFinishes: 0,
};

let totalStruggleHops = 0;
let rocketRaces = 0;
let rocketWins = 0;
let blinkRaces = 0;
let blinkWins = 0;

function makeSeededRacers(seed, index) {
  const rng = new SeededRNG(seed ^ 0x77129a);
  const allMoves = MOVE_SPECS.map((m) => m.id);
  const allItems = ITEM_SPECS.map((it) => it.id);

  // Rotate cleanly so EVERY one of the 9 Moves & 14 Items gets broad coverage across 30 races!
  const moves = [];
  const items = [];
  for (let s = 0; s < 4; s++) {
    moves.push(allMoves[(index * 4 + s) % allMoves.length]);
    items.push(allItems[(index * 4 + s) % allItems.length]);
  }
  const shuffledMoves = rng.shuffle(moves);
  const shuffledItems = rng.shuffle(items);

  return [0, 1, 2, 3].map((slotIndex) => {
    const color = SLOT_COLORS[slotIndex];
    const moveId = shuffledMoves[slotIndex];
    const itemId = shuffledItems[slotIndex];
    moveAppearances.set(moveId, (moveAppearances.get(moveId) ?? 0) + 1);
    itemAppearances.set(itemId, (itemAppearances.get(itemId) ?? 0) + 1);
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
        moveId,
        moveTune: rng.int(1, 5),
        itemId,
        itemTune: rng.int(1, 5),
      },
    };
  });
}

for (let idx = 0; idx < SEEDS.length; idx++) {
  const seed = SEEDS[idx];
  const racers = makeSeededRacers(seed, idx);
  const chaosMode = idx % 5 === 4 ? 'wild' : 'normal';

  if (racers.some((r) => r.loadout.moveId === 'rocket')) rocketRaces += 1;
  if (racers.some((r) => r.loadout.moveId === 'blink')) blinkRaces += 1;

  const sim = new RaceSimulation({
    seed,
    racers,
    chaosMode,
    waitForAllFinish: true,
  });

  // Verify dead-even spawn X & true bitmask ghost start initializes all 6 unordered pairs for 4 pigs
  const spawnX0 = sim.pigs[0].body.position.x;
  for (const pig of sim.pigs) {
    assert.equal(
      pig.body.position.x,
      spawnX0,
      `Seed ${seed}: Pig ${pig.name} did not spawn at identical X (${pig.body.position.x} vs ${spawnX0})`,
    );
    assert.equal(
      pig.body.collisionFilter.mask & 0x001e,
      0,
      `Seed ${seed}: Pig ${pig.name} should exclude all CAT_PIG bits at spawn`,
    );
  }
  assert.equal(sim.getActiveStartPassThroughCount(), 6, `Seed ${seed}: expected 6 start pass-through pairs`);

  for (const z of sim.track.zones) seenZones.add(z.kind);

  const maxTicks = MAX_SIM_SECONDS * TICKS_PER_SECOND;
  let struggleCount = 0;
  let verifiedSolidCollisionEnabled = false;

  for (let tick = 0; tick < maxTicks; tick++) {
    sim.stepFixed();
    const events = sim.drainEvents();
    for (const ev of events) {
      if (ev.kind === 'struggle_hop') struggleCount += 1;
    }

    const inGhostWindow = sim.phase === 'countdown' || sim.raceElapsedSec < 3.45;
    if (inGhostWindow) {
      assert.equal(
        sim.getActiveStartPassThroughCount(),
        6,
        `Seed ${seed} t=${sim.raceElapsedSec.toFixed(2)}s: ghost pairs cleared before 3.5s!`,
      );
    }

    if (
      !verifiedSolidCollisionEnabled &&
      sim.phase === 'racing' &&
      sim.raceElapsedSec >= 3.5 &&
      sim.getActiveStartPassThroughCount() === 0
    ) {
      const activePigs = sim.pigs.filter((p) => !p.finished);
      if (activePigs.length >= 2) {
        const a = activePigs[0];
        const b = activePigs[1];
        if (
          (a.body.collisionFilter.mask & b.body.collisionFilter.category) !== 0 &&
          (b.body.collisionFilter.mask & a.body.collisionFilter.category) !== 0
        ) {
          verifiedSolidCollisionEnabled = true;
        }
      }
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
        `Seed ${seed} tick ${tick}: Explosion velocity (${vx}, ${vy}) on ${pig.name} (${pig.loadout.moveId}+${pig.loadout.itemId})`,
      );
      const groundY = sampleHeightAt(sim.track.samples, sim.track.sampleStep, x);
      if (inGhostWindow) {
        assert.equal(
          pig.body.collisionFilter.mask & 0x001e,
          0,
          `Seed ${seed} t=${sim.raceElapsedSec.toFixed(2)}s: Pig ${pig.name} enabled CAT_PIG mask during 3.5s ghost window`,
        );
      }
      if (sim.phase === 'countdown') {
        const expectedRestY = groundY - pig.bodyHeight * 0.5;
        assert.ok(
          Math.abs(y - expectedRestY) < 6,
          `Seed ${seed} tick ${tick}: Pig ${pig.name} stacked/lifted during countdown (y=${y.toFixed(1)}, expected=${expectedRestY.toFixed(1)})`,
        );
      }
      if (sim.phase === 'racing' && sim.raceElapsedSec > 0 && sim.raceElapsedSec < 0.75) {
        assert.ok(
          vx >= -0.35,
          `Seed ${seed} t=${sim.raceElapsedSec.toFixed(2)}s: Pig ${pig.name} popped backward off the line (vx=${vx.toFixed(2)})`,
        );
      }
      assert.ok(
        y < groundY + 26,
        `Seed ${seed} tick ${tick}: Pig ${pig.name} (${pig.loadout.moveId}+${pig.loadout.itemId}) clipped into ground (y=${y.toFixed(1)}, groundY=${groundY.toFixed(1)})`,
      );
      assert.ok(
        y > sim.track.minY - 500 && y < sim.track.maxY + 400,
        `Seed ${seed} tick ${tick}: Pig ${pig.name} escaped bounds (y=${y})`,
      );
      if (!pig.finished) {
        const pct = Math.min(99, Math.floor(sim.getPigProgress(pig) * 100));
        assert.ok(pct <= 99, `Seed ${seed}: Unfinished pig printed ${pct}% (> 99%)`);
      }
    }

    if (sim.phase === 'finished') break;
  }

  totalStruggleHops += struggleCount;
  assert.equal(
    sim.phase,
    'finished',
    `Seed ${seed}: Race did not finish within ${MAX_SIM_SECONDS}s! Progress: ${sim.pigs
      .map((p) => `${p.loadout.moveId}+${p.loadout.itemId}=${Math.min(99, Math.floor(sim.getPigProgress(p) * 100))}%`)
      .join(', ')}`,
  );
  assert.equal(
    sim.getActiveStartPassThroughCount(),
    0,
    `Seed ${seed}: Start pass-through pairs did not cleanly separate!`,
  );
  assert.ok(
    verifiedSolidCollisionEnabled,
    `Seed ${seed}: Solid pig-to-pig collision bits were never re-enabled after 3.5s separation!`,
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
    `Seed ${String(seed).padStart(5, ' ')} [${chaosMode.padEnd(6, ' ')} str=${struggleCount}]: ${summary}`,
  );

  for (const res of sim.results) {
    assert.ok(res.finishedNaturally && res.finishTimeSec !== null, `Seed ${seed}: ${res.moveId}+${res.itemId} DNF`);
    assert.ok(
      res.finishTimeSec >= 16 && res.finishTimeSec <= 56,
      `Seed ${seed}: ${res.moveId}+${res.itemId} time ${res.finishTimeSec.toFixed(2)}s out of 16s-56s`,
    );
  }

  const winner = sim.results[0];
  moveWinners.set(winner.moveId, (moveWinners.get(winner.moveId) ?? 0) + 1);
  itemWinners.set(winner.itemId, (itemWinners.get(winner.itemId) ?? 0) + 1);
  if (winner.moveId === 'rocket') rocketWins += 1;
  if (winner.moveId === 'blink') blinkWins += 1;

  sim.destroy();
}

// ---------------------------------------------------------------------------
// 1) Blink FAR vs QUICK Warp Distance Audit
// ---------------------------------------------------------------------------
const blinkTestRacers = [
  { moveId: 'blink', moveTune: 1, itemId: 'bumper', itemTune: 3 }, // FAR
  { moveId: 'blink', moveTune: 5, itemId: 'bumper', itemTune: 3 }, // QUICK
  { moveId: 'trot', moveTune: 3, itemId: 'skis', itemTune: 3 },
  { moveId: 'wheel', moveTune: 3, itemId: 'anchor', itemTune: 3 },
].map((loadout, slotIndex) => ({
  slotIndex,
  name: `BLK${slotIndex + 1}`,
  tag: `P${slotIndex + 1}`,
  isHuman: true,
  botStyle: null,
  accentHex: SLOT_COLORS[slotIndex].hex,
  accentLightHex: SLOT_COLORS[slotIndex].light,
  accentDarkHex: SLOT_COLORS[slotIndex].dark,
  loadout,
}));

const blinkSim = new RaceSimulation({
  seed: 1234,
  racers: blinkTestRacers,
  forcedModules: [
    'overpass', 'cobble_hay', 'overpass', 'cobble_hay', 'overpass',
    'cobble_hay', 'overpass', 'cobble_hay', 'overpass', 'cobble_hay',
  ],
  waitForAllFinish: true,
});
const farDists = [];
const quickDists = [];
const seenTrailIds = new Set();
for (let t = 0; t < MAX_SIM_SECONDS * TICKS_PER_SECOND; t++) {
  blinkSim.stepFixed();
  for (const bt of blinkSim.blinkTrails) {
    if (seenTrailIds.has(bt.id)) continue;
    seenTrailIds.add(bt.id);
    const dist = bt.toX - bt.fromX;
    if (bt.accentHex === SLOT_COLORS[0].hex) farDists.push(dist);
    else if (bt.accentHex === SLOT_COLORS[1].hex) quickDists.push(dist);
  }
  if (blinkSim.phase === 'finished') break;
}
const avgFar = farDists.reduce((a, b) => a + b, 0) / Math.max(1, farDists.length);
const avgQuick = quickDists.reduce((a, b) => a + b, 0) / Math.max(1, quickDists.length);
console.log(
  `\nBLINK FAR vs QUICK Audit: FAR avg warp=${avgFar.toFixed(1)}u (${farDists.length} warps) vs QUICK avg warp=${avgQuick.toFixed(1)}u (${quickDists.length} warps)`,
);
assert.ok(farDists.length >= 3 && quickDists.length >= 4, 'Expected both FAR and QUICK Blink warps');
assert.ok(avgFar >= 135, `Expected Blink FAR avg warp >= 135u on flat track, got ${avgFar.toFixed(1)}u`);
assert.ok(avgFar > avgQuick * 1.9, `Expected Blink FAR (${avgFar.toFixed(1)}u) >> QUICK (${avgQuick.toFixed(1)}u)`);
blinkSim.destroy();

// ---------------------------------------------------------------------------
// 2) Kart MUD Steadiness Audit
// ---------------------------------------------------------------------------
const kartMudRacers = [
  { moveId: 'kart', moveTune: 1, itemId: 'bumper', itemTune: 3 }, // TURBO in MUD
  { moveId: 'kart', moveTune: 5, itemId: 'bumper', itemTune: 3 }, // GRIP in MUD
  { moveId: 'trot', moveTune: 1, itemId: 'anchor', itemTune: 3 },
  { moveId: 'burrow', moveTune: 3, itemId: 'slime', itemTune: 3 },
].map((loadout, slotIndex) => ({
  slotIndex,
  name: `KRT${slotIndex + 1}`,
  tag: `P${slotIndex + 1}`,
  isHuman: true,
  botStyle: null,
  accentHex: SLOT_COLORS[slotIndex].hex,
  accentLightHex: SLOT_COLORS[slotIndex].light,
  accentDarkHex: SLOT_COLORS[slotIndex].dark,
  loadout,
}));

const kartMudSim = new RaceSimulation({
  seed: 5555,
  racers: kartMudRacers,
  forcedModules: [
    'mud_pit', 'rolling_hills', 'mud_pit', 'mud_pit', 'cobble_hay',
    'mud_pit', 'rolling_hills', 'mud_pit', 'oil_slope', 'mud_pit',
  ],
  waitForAllFinish: true,
});
let kartMudStruggles = 0;
for (let t = 0; t < MAX_SIM_SECONDS * TICKS_PER_SECOND; t++) {
  kartMudSim.stepFixed();
  for (const ev of kartMudSim.drainEvents()) {
    if (ev.kind === 'struggle_hop' && (ev.pigIndex === 0 || ev.pigIndex === 1)) {
      kartMudStruggles += 1;
    }
  }
  if (kartMudSim.phase === 'finished') break;
}
assert.equal(kartMudSim.phase, 'finished', 'Kart MUD test did not finish');
const kartTurboRes = kartMudSim.results.find((r) => r.slotIndex === 0);
const kartGripRes = kartMudSim.results.find((r) => r.slotIndex === 1);
console.log(
  `KART MUD Audit: TURBO=${kartTurboRes.finishTimeSec.toFixed(1)}s (#${kartTurboRes.placement}), GRIP=${kartGripRes.finishTimeSec.toFixed(1)}s (#${kartGripRes.placement}), struggles=${kartMudStruggles}`,
);
assert.ok(kartTurboRes.finishTimeSec <= 48, `Kart TURBO stalled too long in MUD (${kartTurboRes.finishTimeSec.toFixed(1)}s)`);
assert.ok(kartGripRes.finishTimeSec <= 46, `Kart GRIP stalled too long in MUD (${kartGripRes.finishTimeSec.toFixed(1)}s)`);
assert.ok(kartMudStruggles <= 2, `Kart had too many struggle hops in MUD (${kartMudStruggles})`);
kartMudSim.destroy();

// ---------------------------------------------------------------------------
// 3) HYPER Mode 15-Segment Track Audit (5 seeds)
// ---------------------------------------------------------------------------
const HYPER_SEEDS = [101, 2026, 4242, 7777, 99991];
console.log('\nHYPER Mode 15-Segment Track Audit:');
for (let h = 0; h < HYPER_SEEDS.length; h++) {
  const seed = HYPER_SEEDS[h];
  const racers = makeSeededRacers(seed, h + 10);
  const hSim = new RaceSimulation({
    seed,
    racers,
    chaosMode: 'hyper',
    waitForAllFinish: true,
  });
  // 15 middle segments + start_barn + finish_arch = 17 zones
  assert.equal(hSim.track.zones.length, 17, `HYPER seed ${seed}: expected 17 total zones (15 middle), got ${hSim.track.zones.length}`);
  for (let tick = 0; tick < MAX_SIM_SECONDS * TICKS_PER_SECOND; tick++) {
    hSim.stepFixed();
    for (const pig of hSim.pigs) {
      const { x, y } = pig.body.position;
      const { x: vx, y: vy } = pig.body.velocity;
      assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(vx) && Number.isFinite(vy), `HYPER NaN on seed ${seed}`);
      assert.ok(Math.abs(vx) < 25 && Math.abs(vy) < 25, `HYPER explosion velocity on seed ${seed}`);
      const groundY = sampleHeightAt(hSim.track.samples, hSim.track.sampleStep, x);
      assert.ok(y < groundY + 26, `HYPER ground clip on seed ${seed}`);
    }
    if (hSim.phase === 'finished') break;
  }
  assert.equal(hSim.phase, 'finished', `HYPER seed ${seed} did not finish within ${MAX_SIM_SECONDS}s`);
  assert.equal(hSim.getActiveStartPassThroughCount(), 0, `HYPER seed ${seed}: start pass-through did not clear`);
  const times = hSim.results.map((r) => `${r.placement}:${r.moveId}+${r.itemId}(${r.finishTimeSec.toFixed(1)}s)`).join('  ');
  console.log(`  HYPER Seed ${String(seed).padStart(5, ' ')} [15 segs, finishX=${hSim.track.finishX}]: ${times}`);
  for (const res of hSim.results) {
    assert.ok(res.finishTimeSec >= 18 && res.finishTimeSec <= 56, `HYPER seed ${seed} finish time out of bounds: ${res.finishTimeSec.toFixed(1)}s`);
  }
  hSim.destroy();
}

// ---------------------------------------------------------------------------
// 4) Rocket STREAM Counter & BLAST vs BURN Audit
// ---------------------------------------------------------------------------
const rocketStreamModules = [
  'stream', 'mud_pit', 'stream', 'wind', 'overpass',
  'stream', 'rolling_hills', 'stream', 'mud_pit', 'rolling_hills',
];
const rocketCounterRacers = [
  { moveId: 'rocket', moveTune: 1, itemId: 'bumper', itemTune: 3 }, // BLAST
  { moveId: 'rocket', moveTune: 5, itemId: 'bumper', itemTune: 3 }, // BURN
  { moveId: 'trot', moveTune: 2, itemId: 'skis', itemTune: 3 },
  { moveId: 'blink', moveTune: 3, itemId: 'lasso', itemTune: 3 },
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

const rStreamSim = new RaceSimulation({
  seed: 4242,
  racers: rocketCounterRacers,
  forcedModules: rocketStreamModules,
  waitForAllFinish: true,
});
let streamSputters = 0;
for (let t = 0; t < MAX_SIM_SECONDS * TICKS_PER_SECOND; t++) {
  rStreamSim.stepFixed();
  for (const ev of rStreamSim.drainEvents()) {
    if (ev.kind === 'rocket_sputter') streamSputters += 1;
  }
  if (rStreamSim.phase === 'finished') break;
}
assert.equal(rStreamSim.phase, 'finished', 'Rocket STREAM counter race did not finish');
const blastRes = rStreamSim.results.find((r) => r.slotIndex === 0);
const burnRes = rStreamSim.results.find((r) => r.slotIndex === 1);
const blastBursts = rStreamSim.pigs[0].rocketBurstCount;
const burnBursts = rStreamSim.pigs[1].rocketBurstCount;
console.log(
  `\nROCKET STREAM+MUD+OVERPASS Counter Test: ${rStreamSim.results
    .map((r) => `${r.placement}:${r.moveId}+${r.itemId}(${r.finishTimeSec?.toFixed(1)}s)`)
    .join('  ')}  [sputters=${streamSputters}, BLAST bursts=${blastBursts}, BURN bursts=${burnBursts}]`,
);
assert.ok(streamSputters > 0, 'Expected STREAM water to drench Rocket fuse and emit rocket_sputter');
assert.ok(blastRes.placement > 1 && burnRes.placement > 1, 'Expected ROCKET to lose on STREAM+MUD+OVERPASS track!');
assert.ok(burnBursts >= blastBursts * 1.8, `Expected BURN bursts (${burnBursts}) >= 1.8x BLAST (${blastBursts})`);
rStreamSim.destroy();

// ---------------------------------------------------------------------------
// 5) Determinism Check
// ---------------------------------------------------------------------------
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

const rocketWinRate = rocketRaces > 0 ? rocketWins / rocketRaces : 0;
const blinkWinRate = blinkRaces > 0 ? blinkWins / blinkRaces : 0;
console.log('\nSeen terrain zones:', [...seenZones].sort());
console.log('Move winner distribution:', Object.fromEntries(moveWinners.entries()));
console.log('Item winner distribution:', Object.fromEntries(itemWinners.entries()));
console.log(
  `ROCKET win rate on mixed tracks: ${rocketWins}/${rocketRaces} (${(rocketWinRate * 100).toFixed(1)}%)`,
);
console.log(
  `BLINK  win rate on mixed tracks: ${blinkWins}/${blinkRaces} (${(blinkWinRate * 100).toFixed(1)}%)`,
);
console.log('Telemetry across 30 races:', totalCounters);
console.log(`Total anti-stall struggle hops across 30 races: ${totalStruggleHops}`);

const maxMoveWins = Math.max(...moveWinners.values());
const maxItemWins = Math.max(...itemWinners.values());
assert.ok(
  rocketWinRate <= 0.3,
  `ROCKET win rate too high: ${(rocketWinRate * 100).toFixed(1)}% (> 30%)`,
);
assert.ok(
  blinkWinRate <= 0.3,
  `BLINK win rate too high: ${(blinkWinRate * 100).toFixed(1)}% (> 30%)`,
);
assert.ok(
  maxMoveWins / SEEDS.length <= 0.35,
  `Single Move dominated > 35% of 30 races (${maxMoveWins}/${SEEDS.length})`,
);
assert.ok(
  maxItemWins / SEEDS.length <= 0.35,
  `Single Item dominated > 35% of 30 races (${maxItemWins}/${SEEDS.length})`,
);

assert.equal(seenZones.size, 10, `Expected all 10 TerrainZoneKind types exercised, got ${seenZones.size}`);
assert.ok(totalCounters.blinkWarps > 0, 'Expected Blink warps to activate!');
assert.ok(totalCounters.kartTurbos > 0, 'Expected Kart mini-turbos to activate!');
assert.ok(totalCounters.slimeDrops > 0, 'Expected Slime drop-behind mode (1st-2nd) to activate!');
assert.ok(totalCounters.slimeLobs > 0, 'Expected Slime lob-ahead mode (3rd-4th) to activate!');
assert.ok(totalCounters.slimeHits > 0, 'Expected Slime hits!');
assert.ok(totalCounters.bombDrops > 0 && totalCounters.bombBlasts > 0, 'Expected Bomb drops & blasts!');
assert.ok(totalCounters.lassoYanks > 0, 'Expected Lasso yanks to activate!');
assert.ok(totalCounters.swapTriggers > 0, 'Expected Swap spatial trades to activate!');

// ---------------------------------------------------------------------------
// 6) Milestone 9B — Custom Lengths (6/10/15/20), Shapes (NORMAL/STEEP/CRAZY) & 5 Presets Audit
// ---------------------------------------------------------------------------
assert.equal(getZoneShortLabel('oil_slope'), 'SLICK', 'Expected oil_slope short label to be SLICK');

console.log('\nCustom & Wild Track Audit (4 lengths x 3 shapes + 5 presets):');

const customTestCases = [];
// Cover all 4 lengths x all 3 shapes
for (let li = 0; li < TRACK_LENGTH_OPTIONS.length; li++) {
  const length = TRACK_LENGTH_OPTIONS[li];
  for (let si = 0; si < TRACK_SHAPE_OPTIONS.length; si++) {
    const shape = TRACK_SHAPE_OPTIONS[si];
    const preset = MAP_PRESETS[(li * 3 + si) % MAP_PRESETS.length];
    customTestCases.push({
      label: `len=${length} shape=${shape} preset=${preset.label}`,
      length,
      shape,
      segments: buildPresetSegments(preset.id, length),
      seed: 8000 + li * 100 + si * 17,
    });
  }
}
// Explicitly verify all 5 presets on CRAZY shape at 10 segments
for (let pi = 0; pi < MAP_PRESETS.length; pi++) {
  const preset = MAP_PRESETS[pi];
  customTestCases.push({
    label: `CRAZY preset=${preset.label} (10 segs)`,
    length: 10,
    shape: 'crazy',
    segments: buildPresetSegments(preset.id, 10),
    seed: 9500 + pi * 31,
  });
}

let customPassed = 0;
for (let ci = 0; ci < customTestCases.length; ci++) {
  const tc = customTestCases[ci];
  const racers = makeSeededRacers(tc.seed, ci + 20);
  const cSim = new RaceSimulation({
    seed: tc.seed,
    racers,
    chaosMode: 'normal',
    forcedModules: tc.segments,
    trackShape: tc.shape,
    segmentCount: tc.length,
    preserveModuleOrder: true,
    waitForAllFinish: true,
  });

  // Verify exact segment count & order preservation
  assert.equal(
    cSim.track.zones.length,
    tc.length + 2,
    `${tc.label}: expected ${tc.length + 2} zones, got ${cSim.track.zones.length}`,
  );
  for (let z = 0; z < tc.length; z++) {
    assert.equal(
      cSim.track.zones[z + 1].kind,
      tc.segments[z],
      `${tc.label}: segment ${z + 1} order mismatch`,
    );
  }

  // Scale max sim seconds proportionally for 20-segment tracks
  const maxCustomSec = Math.max(68, Math.round(tc.length * 6.5));
  const maxCustomTicks = maxCustomSec * TICKS_PER_SECOND;
  for (let tick = 0; tick < maxCustomTicks; tick++) {
    cSim.stepFixed();
    for (const pig of cSim.pigs) {
      const { x, y } = pig.body.position;
      const { x: vx, y: vy } = pig.body.velocity;
      assert.ok(
        Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(vx) && Number.isFinite(vy),
        `${tc.label} tick ${tick}: NaN/Infinity on ${pig.name}`,
      );
      assert.ok(
        Math.abs(vx) < 25 && Math.abs(vy) < 25,
        `${tc.label} tick ${tick}: Explosion velocity (${vx.toFixed(1)}, ${vy.toFixed(1)}) on ${pig.name}`,
      );
      const groundY = sampleHeightAt(cSim.track.samples, cSim.track.sampleStep, x);
      assert.ok(
        y < groundY + 28,
        `${tc.label} tick ${tick}: Pig ${pig.name} clipped into ground (y=${y.toFixed(1)}, groundY=${groundY.toFixed(1)})`,
      );
      assert.ok(
        y > cSim.track.minY - 600 && y < cSim.track.maxY + 450,
        `${tc.label} tick ${tick}: Pig ${pig.name} escaped bounds (y=${y.toFixed(1)})`,
      );
    }
    if (cSim.phase === 'finished') break;
  }

  assert.equal(
    cSim.phase,
    'finished',
    `${tc.label}: did not finish within ${maxCustomSec}s! Progress: ${cSim.pigs
      .map((p) => `${p.loadout.moveId}+${p.loadout.itemId}=${Math.min(99, Math.floor(cSim.getPigProgress(p) * 100))}%`)
      .join(', ')}`,
  );
  for (const res of cSim.results) {
    assert.ok(res.finishedNaturally && res.finishTimeSec !== null, `${tc.label}: ${res.moveId}+${res.itemId} DNF`);
  }
  const win = cSim.results[0];
  const last = cSim.results[cSim.results.length - 1];
  console.log(
    `  PASS [${tc.label.padEnd(36, ' ')}]: 1st=${win.moveId}+${win.itemId}(${win.finishTimeSec.toFixed(1)}s) .. 4th=${last.moveId}+${last.itemId}(${last.finishTimeSec.toFixed(1)}s)`,
  );
  customPassed += 1;
  cSim.destroy();
}

console.log(
  `\nPASS: All Milestone 9B checks passed (30 seeded mixed races, ${customPassed} custom/steep/crazy/preset races across 6/10/15/20 segments, SLICK label, zero NaN/explosions/wedging, and determinism)!`,
);
