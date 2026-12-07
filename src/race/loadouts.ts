export type MoveId = 'trot' | 'rocket' | 'spring' | 'roll';
export type ItemId = 'oil' | 'skis' | 'flame' | 'glider' | 'bumper' | 'coil';
export type TuneLevel = 1 | 2 | 3 | 4 | 5;
export type ChaosMode = 'std' | 'wild';
export type BotStyleId = 'bruiser' | 'flyer' | 'slick';

export interface PigLoadout {
  readonly moveId: MoveId;
  readonly moveTune: TuneLevel;
  readonly itemId: ItemId;
  readonly itemTune: TuneLevel;
}

export interface RacerConfig {
  readonly slotIndex: number;
  readonly name: string;
  readonly tag: string;
  readonly isHuman: boolean;
  readonly botStyle: BotStyleId | null;
  readonly accentHex: string;
  readonly accentLightHex: string;
  readonly accentDarkHex: string;
  readonly loadout: PigLoadout;
}

export interface MoveSpec {
  readonly id: MoveId;
  readonly label: string;
  readonly tuneLeftLabel: string;
  readonly tuneRightLabel: string;
  readonly tuneLeftIcon: string;
  readonly tuneRightIcon: string;
}

export interface ItemSpec {
  readonly id: ItemId;
  readonly label: string;
  readonly tuneLeftLabel: string;
  readonly tuneRightLabel: string;
  readonly tuneLeftIcon: string;
  readonly tuneRightIcon: string;
}

export const SLOT_COLORS: ReadonlyArray<{
  readonly hex: string;
  readonly light: string;
  readonly dark: string;
}> = [
  { hex: '#9E3B33', light: '#B4493E', dark: '#6E241F' }, // Slot 0: Barn Red
  { hex: '#4F7E99', light: '#76A4BD', dark: '#33556B' }, // Slot 1: Dusk Blue
  { hex: '#D49E2A', light: '#EBBE46', dark: '#996D1B' }, // Slot 2: Boot Yellow
  { hex: '#557335', light: '#79994D', dark: '#374D23' }, // Slot 3: Pasture Green
] as const;

export const MOVE_SPECS: readonly MoveSpec[] = [
  {
    id: 'trot',
    label: 'Trot',
    tuneLeftLabel: 'GRIP',
    tuneRightLabel: 'PACE',
    tuneLeftIcon: 'tune-grip',
    tuneRightIcon: 'tune-pace',
  },
  {
    id: 'rocket',
    label: 'Rocket',
    tuneLeftLabel: 'BLAST',
    tuneRightLabel: 'BURN',
    tuneLeftIcon: 'tune-blast',
    tuneRightIcon: 'tune-burn',
  },
  {
    id: 'spring',
    label: 'Spring',
    tuneLeftLabel: 'ARC',
    tuneRightLabel: 'HOP',
    tuneLeftIcon: 'tune-arc',
    tuneRightIcon: 'tune-hop',
  },
  {
    id: 'roll',
    label: 'Roll',
    tuneLeftLabel: 'HEAVY',
    tuneRightLabel: 'NIMBLE',
    tuneLeftIcon: 'tune-heavy',
    tuneRightIcon: 'tune-nimble',
  },
] as const;

export const ITEM_SPECS: readonly ItemSpec[] = [
  {
    id: 'oil',
    label: 'Oil',
    tuneLeftLabel: 'EARLY',
    tuneRightLabel: 'LATE',
    tuneLeftIcon: 'tune-early',
    tuneRightIcon: 'tune-late',
  },
  {
    id: 'skis',
    label: 'Skis',
    tuneLeftLabel: 'GLIDE',
    tuneRightLabel: 'CARVE',
    tuneLeftIcon: 'tune-glide',
    tuneRightIcon: 'tune-carve',
  },
  {
    id: 'flame',
    label: 'Flame',
    tuneLeftLabel: 'HOT',
    tuneRightLabel: 'WIDE',
    tuneLeftIcon: 'tune-hot',
    tuneRightIcon: 'tune-wide',
  },
  {
    id: 'glider',
    label: 'Glider',
    tuneLeftLabel: 'LIFT',
    tuneRightLabel: 'DIVE',
    tuneLeftIcon: 'tune-lift',
    tuneRightIcon: 'tune-dive',
  },
  {
    id: 'bumper',
    label: 'Bumper',
    tuneLeftLabel: 'RAM',
    tuneRightLabel: 'GUARD',
    tuneLeftIcon: 'tune-ram',
    tuneRightIcon: 'tune-guard',
  },
  {
    id: 'coil',
    label: 'Coil',
    tuneLeftLabel: 'SNAP',
    tuneRightLabel: 'VAULT',
    tuneLeftIcon: 'tune-snap',
    tuneRightIcon: 'tune-vault',
  },
] as const;

export const MOVE_BY_ID: Record<MoveId, MoveSpec> = {
  trot: MOVE_SPECS[0]!,
  rocket: MOVE_SPECS[1]!,
  spring: MOVE_SPECS[2]!,
  roll: MOVE_SPECS[3]!,
};

export const ITEM_BY_ID: Record<ItemId, ItemSpec> = {
  oil: ITEM_SPECS[0]!,
  skis: ITEM_SPECS[1]!,
  flame: ITEM_SPECS[2]!,
  glider: ITEM_SPECS[3]!,
  bumper: ITEM_SPECS[4]!,
  coil: ITEM_SPECS[5]!,
};

export const DEFAULT_LOADOUTS: readonly PigLoadout[] = [
  { moveId: 'trot', moveTune: 3, itemId: 'oil', itemTune: 3 },
  { moveId: 'rocket', moveTune: 3, itemId: 'glider', itemTune: 3 },
  { moveId: 'spring', moveTune: 3, itemId: 'skis', itemTune: 3 },
  { moveId: 'roll', moveTune: 3, itemId: 'bumper', itemTune: 3 },
] as const;

export function createDefaultRacers(humanPlayers: number): RacerConfig[] {
  const names = ['BOAR', 'RUNT', 'SNORT', 'MUD'];
  const botStyles: readonly BotStyleId[] = ['bruiser', 'flyer', 'slick', 'bruiser'];
  return [0, 1, 2, 3].map((slotIndex) => {
    const color = SLOT_COLORS[slotIndex]!;
    const isHuman = slotIndex < humanPlayers;
    return {
      slotIndex,
      name: isHuman ? names[slotIndex]! : `BOT ${slotIndex + 1}`,
      tag: isHuman ? `P${slotIndex + 1}` : 'BOT',
      isHuman,
      botStyle: isHuman ? null : botStyles[slotIndex]!,
      accentHex: color.hex,
      accentLightHex: color.light,
      accentDarkHex: color.dark,
      loadout: { ...DEFAULT_LOADOUTS[slotIndex]! },
    };
  });
}

/**
 * Deterministic Bot loadout builder based on its visible Bot Style icon
 * (BRUISER / FLYER / SLICK) so 1P players can read & counter bots strategically.
 */
export function buildBotLoadout(style: BotStyleId, seed: number, slotIndex: number): PigLoadout {
  const hash = Math.abs(Math.imul(seed ^ (slotIndex * 2654435761), 1597334677)) >>> 0;
  const pickTune = (shift: number): TuneLevel => ((hash >>> shift) % 5 + 1) as TuneLevel;

  if (style === 'bruiser') {
    const moveId: MoveId = (hash & 1) === 0 ? 'roll' : 'trot';
    const itemId: ItemId = (hash & 2) === 0 ? 'bumper' : 'coil';
    return { moveId, moveTune: pickTune(3), itemId, itemTune: pickTune(7) };
  }
  if (style === 'flyer') {
    const moveId: MoveId = (hash & 1) === 0 ? 'rocket' : 'spring';
    const itemId: ItemId = (hash & 2) === 0 ? 'glider' : 'flame';
    return { moveId, moveTune: pickTune(3), itemId, itemTune: pickTune(7) };
  }
  // slick
  const moveId: MoveId = (hash & 1) === 0 ? 'trot' : 'rocket';
  const itemId: ItemId = (hash & 2) === 0 ? 'oil' : 'skis';
  return { moveId, moveTune: pickTune(3), itemId, itemTune: pickTune(7) };
}
