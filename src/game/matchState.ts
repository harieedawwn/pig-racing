import {
  buildBotLoadout,
  DEFAULT_LOADOUTS,
  ITEM_SPECS,
  MOVE_SPECS,
  SLOT_COLORS,
  type BotStyleId,
  type ChaosMode,
  type ItemId,
  type MoveId,
  type PigLoadout,
  type RacerConfig,
} from '../race/loadouts';
import {
  ALL_MIDDLE_ZONES,
  type TerrainZoneKind,
  type TrackLengthOption,
  type TrackMode,
  type TrackShape,
} from '../race/TrackGenerator';
import type { PlayerCount } from '../ui/SignpostUI';

export type HeatCountOption = 1 | 3 | 5;

export interface GameSettings {
  heatsTotal: HeatCountOption;
  fillBots: boolean;
  chaosMode: ChaosMode;
  cooldownEnabled: boolean;
}

export interface CustomMapPrefs {
  mode: TrackMode;
  length: TrackLengthOption;
  shape: TrackShape;
  segments: TerrainZoneKind[];
}

export interface PersistedPrefs {
  playerNames: [string, string, string, string];
  settings: GameSettings;
  customMap: CustomMapPrefs;
}

export interface CupRacerStats {
  hayHits: number;
  airtimeSec: number;
  mudSec: number;
  bumpsCaused: number;
  photoFinishes: number;
}

export interface CupRacerState {
  slotIndex: number;
  name: string;
  tag: string;
  isHuman: boolean;
  botStyle: BotStyleId | null;
  accentHex: string;
  accentLightHex: string;
  accentDarkHex: string;
  points: number;
  lastHeatPoints: number;
  wins: number;
  totalFinishTimeSec: number;
  heatRanks: number[];
  lockedMoveId: MoveId | null;
  lockedItemId: ItemId | null;
  stats: CupRacerStats;
  loadout: PigLoadout;
}

export const FARM_NAMES: readonly string[] = [
  'BOAR',
  'RUNT',
  'SNORT',
  'MUD',
  'CHOP',
  'TROT',
  'HOG',
  'BARN',
  'OINK',
  'DUST',
  'PORK',
  'SWINE',
  'BRAN',
  'GRUB',
  'CLOD',
  'SNOUT',
] as const;

export const BOT_STYLE_ROTATION: readonly BotStyleId[] = ['bruiser', 'flyer', 'slick'] as const;

export const HEAT_POINTS_BY_PLACE: readonly number[] = [4, 3, 2, 1] as const;

const PREFS_STORAGE_KEY = 'swine_speedway_prefs_v1';

const DEFAULT_CUSTOM_SEGMENTS: readonly TerrainZoneKind[] = [
  'rolling_hills',
  'mud_pit',
  'jump_ramp',
  'cobble_hay',
  'oil_slope',
  'overpass',
  'wind',
  'stream',
  'jump_ramp',
  'rolling_hills',
];

const DEFAULT_PREFS: PersistedPrefs = {
  playerNames: ['BOAR', 'RUNT', 'SNORT', 'MUD'],
  settings: {
    heatsTotal: 3,
    fillBots: true,
    chaosMode: 'normal',
    cooldownEnabled: true,
  },
  customMap: {
    mode: 'random',
    length: 10,
    shape: 'normal',
    segments: [...DEFAULT_CUSTOM_SEGMENTS],
  },
};

export function createEmptyStats(): CupRacerStats {
  return {
    hayHits: 0,
    airtimeSec: 0,
    mudSec: 0,
    bumpsCaused: 0,
    photoFinishes: 0,
  };
}

export function sanitizePigName(raw: string, fallback: string): string {
  const cleaned = raw
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .trim()
    .slice(0, 8);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function rollRandomFarmName(excludeNames: readonly string[]): string {
  const excluded = new Set(excludeNames.map((n) => n.toUpperCase()));
  const pool = FARM_NAMES.filter((n) => !excluded.has(n));
  const source = pool.length > 0 ? pool : FARM_NAMES;
  return source[Math.floor(Math.random() * source.length)]!;
}

export function sanitizeCustomMap(raw: Partial<CustomMapPrefs> | null | undefined): CustomMapPrefs {
  const mode: TrackMode = raw?.mode === 'custom' ? 'custom' : 'random';
  const length: TrackLengthOption =
    raw?.length === 6 || raw?.length === 10 || raw?.length === 15 || raw?.length === 20
      ? raw.length
      : 10;
  const shape: TrackShape =
    raw?.shape === 'steep' || raw?.shape === 'crazy' ? raw.shape : 'normal';
  const validSet = new Set<string>(ALL_MIDDLE_ZONES);
  const rawSegs = Array.isArray(raw?.segments) ? raw.segments : [];
  const segments: TerrainZoneKind[] = [];
  for (let i = 0; i < length; i++) {
    const candidate = rawSegs[i];
    if (typeof candidate === 'string' && validSet.has(candidate)) {
      segments.push(candidate as TerrainZoneKind);
    } else {
      segments.push(DEFAULT_CUSTOM_SEGMENTS[i % DEFAULT_CUSTOM_SEGMENTS.length]!);
    }
  }
  return { mode, length, shape, segments };
}

export function loadPrefs(): PersistedPrefs {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return cloneDefaultPrefs();
    const parsed = JSON.parse(raw) as Partial<PersistedPrefs>;
    const names = Array.isArray(parsed.playerNames) ? parsed.playerNames : [];
    const playerNames: [string, string, string, string] = [
      sanitizePigName(String(names[0] ?? ''), DEFAULT_PREFS.playerNames[0]),
      sanitizePigName(String(names[1] ?? ''), DEFAULT_PREFS.playerNames[1]),
      sanitizePigName(String(names[2] ?? ''), DEFAULT_PREFS.playerNames[2]),
      sanitizePigName(String(names[3] ?? ''), DEFAULT_PREFS.playerNames[3]),
    ];

    const s = parsed.settings;
    const heatsTotal: HeatCountOption =
      s?.heatsTotal === 1 || s?.heatsTotal === 3 || s?.heatsTotal === 5 ? s.heatsTotal : 3;
    const fillBots = typeof s?.fillBots === 'boolean' ? s.fillBots : true;
    const rawChaos = s?.chaosMode as string | undefined;
    const chaosMode: ChaosMode =
      rawChaos === 'hyper' ? 'hyper' : rawChaos === 'wild' ? 'wild' : 'normal';
    const cooldownEnabled =
      typeof s?.cooldownEnabled === 'boolean' ? s.cooldownEnabled : true;
    const customMap = sanitizeCustomMap(parsed.customMap);

    return {
      playerNames,
      settings: { heatsTotal, fillBots, chaosMode, cooldownEnabled },
      customMap,
    };
  } catch {
    return cloneDefaultPrefs();
  }
}

export function savePrefs(prefs: PersistedPrefs): void {
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore restricted storage errors
  }
}

export function resetPrefs(): PersistedPrefs {
  const fresh = cloneDefaultPrefs();
  savePrefs(fresh);
  return fresh;
}

function cloneDefaultPrefs(): PersistedPrefs {
  return {
    playerNames: [...DEFAULT_PREFS.playerNames] as [string, string, string, string],
    settings: { ...DEFAULT_PREFS.settings },
    customMap: {
      ...DEFAULT_PREFS.customMap,
      segments: [...DEFAULT_PREFS.customMap.segments],
    },
  };
}

export function sanitizeLoadout(loadout: Partial<PigLoadout> | null | undefined): PigLoadout {
  const validMove = MOVE_SPECS.some((m) => m.id === loadout?.moveId);
  const validItem = ITEM_SPECS.some((it) => it.id === loadout?.itemId);
  const rawMoveTune = loadout?.moveTune;
  const rawItemTune = loadout?.itemTune;
  return {
    moveId: validMove ? (loadout!.moveId as MoveId) : DEFAULT_LOADOUTS[0]!.moveId,
    moveTune:
      rawMoveTune === 1 || rawMoveTune === 2 || rawMoveTune === 3 || rawMoveTune === 4 || rawMoveTune === 5
        ? rawMoveTune
        : 3,
    itemId: validItem ? (loadout!.itemId as ItemId) : DEFAULT_LOADOUTS[0]!.itemId,
    itemTune:
      rawItemTune === 1 || rawItemTune === 2 || rawItemTune === 3 || rawItemTune === 4 || rawItemTune === 5
        ? rawItemTune
        : 3,
  };
}

export function ensureUnlockedLoadout(
  loadout: PigLoadout,
  lockedMoveId: MoveId | null,
  lockedItemId: ItemId | null,
): PigLoadout {
  const safe = sanitizeLoadout(loadout);
  let moveId = safe.moveId;
  let itemId = safe.itemId;
  const validLockedMove =
    lockedMoveId && MOVE_SPECS.some((m) => m.id === lockedMoveId) ? lockedMoveId : null;
  const validLockedItem =
    lockedItemId && ITEM_SPECS.some((it) => it.id === lockedItemId) ? lockedItemId : null;

  if (validLockedMove && moveId === validLockedMove) {
    const idx = MOVE_SPECS.findIndex((m) => m.id === validLockedMove);
    moveId = MOVE_SPECS[(idx + 1) % MOVE_SPECS.length]!.id;
  }
  if (validLockedItem && itemId === validLockedItem) {
    const idx = ITEM_SPECS.findIndex((it) => it.id === validLockedItem);
    itemId = ITEM_SPECS[(idx + 1) % ITEM_SPECS.length]!.id;
  }
  return {
    moveId,
    moveTune: safe.moveTune,
    itemId,
    itemTune: safe.itemTune,
  };
}

/**
 * Builds the active Cup roster for the selected human count + Fill Bots rule.
 * Note: In 1P mode, Fill Bots is always enforced so 1P always races 3 Bots.
 */
export function createCupRoster(
  humanCount: PlayerCount,
  prefs: PersistedPrefs,
  initialSeed: number,
): CupRacerState[] {
  const effectiveFillBots = humanCount === 1 ? true : prefs.settings.fillBots;
  const totalSlots = effectiveFillBots ? 4 : humanCount;
  const racers: CupRacerState[] = [];

  for (let slot = 0; slot < totalSlots; slot++) {
    const color = SLOT_COLORS[slot]!;
    const isHuman = slot < humanCount;
    const botStyle: BotStyleId | null = isHuman
      ? null
      : BOT_STYLE_ROTATION[(slot - humanCount) % BOT_STYLE_ROTATION.length]!;
    const loadout = isHuman
      ? { ...DEFAULT_LOADOUTS[slot]! }
      : buildBotLoadout(botStyle!, initialSeed, slot);

    racers.push({
      slotIndex: slot,
      name: isHuman ? prefs.playerNames[slot]! : `BOT ${slot + 1}`,
      tag: isHuman ? `P${slot + 1}` : 'BOT',
      isHuman,
      botStyle,
      accentHex: color.hex,
      accentLightHex: color.light,
      accentDarkHex: color.dark,
      points: 0,
      lastHeatPoints: 0,
      wins: 0,
      totalFinishTimeSec: 0,
      heatRanks: [],
      lockedMoveId: null,
      lockedItemId: null,
      stats: createEmptyStats(),
      loadout,
    });
  }

  return racers;
}

/**
 * Explicit Cup Podium tie-breaker order:
 * 1. Total Points (desc)
 * 2. Most 1st-Place Wins (desc)
 * 3. Fastest Total Time (asc)
 */
export function sortCupStandings(roster: readonly CupRacerState[]): {
  ranked: CupRacerState[];
  hasPointTie: boolean;
} {
  const ranked = [...roster].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (Math.abs(a.totalFinishTimeSec - b.totalFinishTimeSec) > 0.01) {
      return a.totalFinishTimeSec - b.totalFinishTimeSec;
    }
    return a.slotIndex - b.slotIndex;
  });

  let hasPointTie = false;
  for (let i = 1; i < ranked.length; i++) {
    if (ranked[i]!.points === ranked[i - 1]!.points) {
      hasPointTie = true;
      break;
    }
  }
  return { ranked, hasPointTie };
}

/**
 * Awards 1–2 short fun 2-word English badges based on real tracked Cup stats.
 */
export function computePodiumBadges(
  roster: readonly CupRacerState[],
): Map<number, string[]> {
  const badges = new Map<number, string[]>();
  for (const r of roster) badges.set(r.slotIndex, []);

  const awardTop = (
    label: string,
    pickVal: (r: CupRacerState) => number,
    minThreshold: number,
  ): void => {
    let best: CupRacerState | null = null;
    let bestVal = minThreshold;
    for (const r of roster) {
      const v = pickVal(r);
      if (v >= bestVal) {
        bestVal = v;
        best = r;
      }
    }
    if (best) {
      const list = badges.get(best.slotIndex)!;
      if (list.length < 2) list.push(label);
    }
  };

  awardTop('PHOTO FINISH', (r) => r.stats.photoFinishes, 1);
  awardTop('HAY DOZER', (r) => r.stats.hayHits, 2);
  awardTop('SKY HOG', (r) => r.stats.airtimeSec, 3.0);
  awardTop('MUD KING', (r) => r.stats.mudSec, 1.5);
  awardTop('SCRAPPER', (r) => r.stats.bumpsCaused, 3);

  return badges;
}

export function toRacerConfigs(roster: readonly CupRacerState[]): RacerConfig[] {
  return roster.map((r) => ({
    slotIndex: r.slotIndex,
    name: r.name,
    tag: r.tag,
    isHuman: r.isHuman,
    botStyle: r.botStyle,
    accentHex: r.accentHex,
    accentLightHex: r.accentLightHex,
    accentDarkHex: r.accentDarkHex,
    loadout: { ...r.loadout },
  }));
}
