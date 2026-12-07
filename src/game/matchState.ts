import {
  buildBotLoadout,
  DEFAULT_LOADOUTS,
  SLOT_COLORS,
  type BotStyleId,
  type ChaosMode,
  type PigLoadout,
  type RacerConfig,
} from '../race/loadouts';
import type { PlayerCount } from '../ui/SignpostUI';

export type HeatCountOption = 1 | 3 | 5;

export interface GameSettings {
  heatsTotal: HeatCountOption;
  fillBots: boolean;
  chaosMode: ChaosMode;
}

export interface PersistedPrefs {
  playerNames: [string, string, string, string];
  settings: GameSettings;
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

const DEFAULT_PREFS: PersistedPrefs = {
  playerNames: ['BOAR', 'RUNT', 'SNORT', 'MUD'],
  settings: {
    heatsTotal: 3,
    fillBots: true,
    chaosMode: 'std',
  },
};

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
    const chaosMode: ChaosMode = s?.chaosMode === 'wild' ? 'wild' : 'std';

    return {
      playerNames,
      settings: { heatsTotal, fillBots, chaosMode },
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
      loadout,
    });
  }

  return racers;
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
