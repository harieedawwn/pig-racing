export type MoveId =
  | 'trot'
  | 'rocket'
  | 'spring'
  | 'roll'
  | 'burrow'
  | 'wheel'
  | 'flap'
  | 'blink'
  | 'kart';

export type ItemId =
  | 'skis'
  | 'flame'
  | 'glider'
  | 'bumper'
  | 'coil'
  | 'magnet'
  | 'chili'
  | 'horn'
  | 'fan'
  | 'anchor'
  | 'balloon'
  | 'slime'
  | 'bomb'
  | 'lasso'
  | 'swap';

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
  readonly effectHint: string;
  readonly tuneHint: string;
  readonly tuneLeftLabel: string;
  readonly tuneRightLabel: string;
  readonly tuneLeftIcon: string;
  readonly tuneRightIcon: string;
}

export interface ItemSpec {
  readonly id: ItemId;
  readonly label: string;
  readonly effectHint: string;
  readonly tuneHint: string;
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
    effectHint: 'Trot: Steady grip in mud & hills',
    tuneHint: 'GRIP: uphill mud bite  |  PACE: faster flats',
    tuneLeftLabel: 'GRIP',
    tuneRightLabel: 'PACE',
    tuneLeftIcon: 'tune-grip',
    tuneRightIcon: 'tune-pace',
  },
  {
    id: 'rocket',
    label: 'Rocket',
    effectHint: 'Rocket: Jet bursts; water kills fuse',
    tuneHint: 'BLAST: huge burst  |  BURN: rapid chugs',
    tuneLeftLabel: 'BLAST',
    tuneRightLabel: 'BURN',
    tuneLeftIcon: 'tune-blast',
    tuneRightIcon: 'tune-burn',
  },
  {
    id: 'spring',
    label: 'Spring',
    effectHint: 'Spring: Bouncy leaps over mud & hay',
    tuneHint: 'HIGH: tall arcs  |  LONG: low quick hops',
    tuneLeftLabel: 'HIGH',
    tuneRightLabel: 'LONG',
    tuneLeftIcon: 'tune-arc',
    tuneRightIcon: 'tune-hop',
  },
  {
    id: 'roll',
    label: 'Roll',
    effectHint: 'Roll: Heavy downhill & hay crusher',
    tuneHint: 'HEAVY: bombs slopes  |  QUICK: climbs easier',
    tuneLeftLabel: 'HEAVY',
    tuneRightLabel: 'QUICK',
    tuneLeftIcon: 'tune-heavy',
    tuneRightIcon: 'tune-nimble',
  },
  {
    id: 'burrow',
    label: 'Burrow',
    effectHint: 'Burrow: Dives under hay & wind gusts',
    tuneHint: 'DEEP: longer tunnels  |  QUICK: fast bursts',
    tuneLeftLabel: 'DEEP',
    tuneRightLabel: 'QUICK',
    tuneLeftIcon: 'tune-deep',
    tuneRightIcon: 'tune-quick',
  },
  {
    id: 'wheel',
    label: 'Wheel',
    effectHint: 'Wheel: Rolls over bumps; hates mud',
    tuneHint: 'TORQUE: mud & hill pull  |  TOP: max speed',
    tuneLeftLabel: 'TORQUE',
    tuneRightLabel: 'TOP',
    tuneLeftIcon: 'tune-grip',
    tuneRightIcon: 'tune-pace',
  },
  {
    id: 'flap',
    label: 'Flap',
    effectHint: 'Flap: Low skim clears mud & roofs',
    tuneHint: 'SKIM: longer hover  |  DART: punchy swoop',
    tuneLeftLabel: 'SKIM',
    tuneRightLabel: 'DART',
    tuneLeftIcon: 'tune-glide',
    tuneRightIcon: 'tune-blast',
  },
  {
    id: 'blink',
    label: 'Blink',
    effectHint: 'Blink: Instant warp past mud & hay',
    tuneHint: 'FAR: long warps  |  QUICK: rapid hops',
    tuneLeftLabel: 'FAR',
    tuneRightLabel: 'QUICK',
    tuneLeftIcon: 'tune-reach',
    tuneRightIcon: 'tune-quick',
  },
  {
    id: 'kart',
    label: 'Kart',
    effectHint: 'Kart: Slope/ramp turbo; mud bogs down',
    tuneHint: 'TURBO: fierce bursts  |  GRIP: steady mud',
    tuneLeftLabel: 'TURBO',
    tuneRightLabel: 'GRIP',
    tuneLeftIcon: 'tune-blast',
    tuneRightIcon: 'tune-grip',
  },
] as const;

export const ITEM_SPECS: readonly ItemSpec[] = [
  {
    id: 'skis',
    label: 'Skis',
    effectHint: 'Skis: Surges on slick & creek water',
    tuneHint: 'GLIDE: max slick boost  |  CARVE: steadier hills',
    tuneLeftLabel: 'GLIDE',
    tuneRightLabel: 'CARVE',
    tuneLeftIcon: 'tune-glide',
    tuneRightIcon: 'tune-carve',
  },
  {
    id: 'flame',
    label: 'Flame',
    effectHint: 'Flame: Hot updrafts; dries slime fast',
    tuneHint: 'HOT: tall fierce heat  |  WIDE: broad plume',
    tuneLeftLabel: 'HOT',
    tuneRightLabel: 'WIDE',
    tuneLeftIcon: 'tune-hot',
    tuneRightIcon: 'tune-wide',
  },
  {
    id: 'glider',
    label: 'Glider',
    effectHint: 'Glider: Opens in air & thermals',
    tuneHint: 'LIFT: climbs high  |  DIVE: fast low swoop',
    tuneLeftLabel: 'LIFT',
    tuneRightLabel: 'DIVE',
    tuneLeftIcon: 'tune-lift',
    tuneRightIcon: 'tune-dive',
  },
  {
    id: 'bumper',
    label: 'Bumper',
    effectHint: 'Bumper: Iron plow rams pigs & hay',
    tuneHint: 'RAM: hard shove  |  GUARD: resists hits',
    tuneLeftLabel: 'RAM',
    tuneRightLabel: 'GUARD',
    tuneLeftIcon: 'tune-ram',
    tuneRightIcon: 'tune-guard',
  },
  {
    id: 'coil',
    label: 'Coil',
    effectHint: 'Coil: Slingshots off hits & drops',
    tuneHint: 'SNAP: flat shot  |  VAULT: high rebound',
    tuneLeftLabel: 'SNAP',
    tuneRightLabel: 'VAULT',
    tuneLeftIcon: 'tune-snap',
    tuneRightIcon: 'tune-vault',
  },
  {
    id: 'magnet',
    label: 'Magnet',
    effectHint: 'Magnet: Tugs toward rivals ahead',
    tuneHint: 'PULL: strong yank  |  REACH: long range',
    tuneLeftLabel: 'PULL',
    tuneRightLabel: 'REACH',
    tuneLeftIcon: 'tune-pull',
    tuneRightIcon: 'tune-reach',
  },
  {
    id: 'chili',
    label: 'Chili',
    effectHint: 'Chili: Ignites late comeback sprint',
    tuneHint: 'LATE: blazing kick  |  LONG: earlier surge',
    tuneLeftLabel: 'LATE',
    tuneRightLabel: 'LONG',
    tuneLeftIcon: 'tune-hot',
    tuneRightIcon: 'tune-burn',
  },
  {
    id: 'horn',
    label: 'Horn',
    effectHint: 'Horn: Shockwave drops flyers & rivals',
    tuneHint: 'BLAST: close shove  |  WIDE: big radius',
    tuneLeftLabel: 'BLAST',
    tuneRightLabel: 'WIDE',
    tuneLeftIcon: 'tune-blast',
    tuneRightIcon: 'tune-wide',
  },
  {
    id: 'fan',
    label: 'Fan',
    effectHint: 'Fan: Tail gust thrusts & blows back',
    tuneHint: 'PUSH: self speed  |  GUST: pushes rivals',
    tuneLeftLabel: 'PUSH',
    tuneRightLabel: 'GUST',
    tuneLeftIcon: 'tune-pace',
    tuneRightIcon: 'tune-wide',
  },
  {
    id: 'anchor',
    label: 'Anchor',
    effectHint: 'Anchor: Grips hills & snags chasers',
    tuneHint: 'GRIP: steep climb  |  SNAG: slows tailgaters',
    tuneLeftLabel: 'GRIP',
    tuneRightLabel: 'SNAG',
    tuneLeftIcon: 'tune-grip',
    tuneRightIcon: 'tune-heavy',
  },
  {
    id: 'balloon',
    label: 'Balloon',
    effectHint: 'Balloon: Floats lightly, pops on hits',
    tuneHint: 'FLOAT: high buoyancy  |  QUICK: fast refill',
    tuneLeftLabel: 'FLOAT',
    tuneRightLabel: 'QUICK',
    tuneLeftIcon: 'tune-lift',
    tuneRightIcon: 'tune-quick',
  },
  {
    id: 'slime',
    label: 'Slime',
    effectHint: 'Slime: Sticky green goo slows rivals',
    tuneHint: 'STICK: heavy drag  |  GLOB: frequent drops',
    tuneLeftLabel: 'STICK',
    tuneRightLabel: 'GLOB',
    tuneLeftIcon: 'tune-heavy',
    tuneRightIcon: 'tune-quick',
  },
  {
    id: 'bomb',
    label: 'Bomb',
    effectHint: 'Bomb: Rolling fuse blast; creek quenches',
    tuneHint: 'SHORT: close blast  |  ROLL: downhill fuse',
    tuneLeftLabel: 'SHORT',
    tuneRightLabel: 'ROLL',
    tuneLeftIcon: 'tune-blast',
    tuneRightIcon: 'tune-reach',
  },
  {
    id: 'lasso',
    label: 'Lasso',
    effectHint: 'Lasso: Yanks rival & vaults past',
    tuneHint: 'YANK: hard slingshot  |  REACH: long rope',
    tuneLeftLabel: 'YANK',
    tuneRightLabel: 'REACH',
    tuneLeftIcon: 'tune-pull',
    tuneRightIcon: 'tune-reach',
  },
  {
    id: 'swap',
    label: 'Swap',
    effectHint: 'Swap: Trades spots; 1st drops decoy log',
    tuneHint: 'NEAR: faster reuse  |  FAR: wide lock-on',
    tuneLeftLabel: 'NEAR',
    tuneRightLabel: 'FAR',
    tuneLeftIcon: 'tune-quick',
    tuneRightIcon: 'tune-reach',
  },
] as const;

export const MOVE_BY_ID: Record<MoveId, MoveSpec> = Object.fromEntries(
  MOVE_SPECS.map((m) => [m.id, m]),
) as Record<MoveId, MoveSpec>;

export const ITEM_BY_ID: Record<ItemId, ItemSpec> = Object.fromEntries(
  ITEM_SPECS.map((it) => [it.id, it]),
) as Record<ItemId, ItemSpec>;

export const DEFAULT_LOADOUTS: readonly PigLoadout[] = [
  { moveId: 'trot', moveTune: 3, itemId: 'slime', itemTune: 3 },
  { moveId: 'kart', moveTune: 3, itemId: 'lasso', itemTune: 3 },
  { moveId: 'blink', moveTune: 3, itemId: 'skis', itemTune: 3 },
  { moveId: 'roll', moveTune: 3, itemId: 'bumper', itemTune: 3 },
] as const;

/**
 * Returns a short synergy label when a pig equips one of the emergent physical synergy pairs
 * (used only for a subtle pixel spark badge inside BUILD_BARN — never mid-race text).
 */
export function getSynergyBonus(moveId: MoveId, itemId: ItemId): string | null {
  if (moveId === 'rocket' && itemId === 'bomb') return 'BLAST FUSE';
  if (moveId === 'roll' && itemId === 'bumper') return 'HAY DOZER';
  if (moveId === 'spring' && itemId === 'coil') return 'MEGA VAULT';
  if (moveId === 'kart' && itemId === 'skis') return 'SLICK TURBO';
  return null;
}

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
 * (BRUISER / FLYER / SLICK) across the 9x15 arsenal, optionally respecting Heat Cooldown locks.
 */
export function buildBotLoadout(
  style: BotStyleId,
  seed: number,
  slotIndex: number,
  lockedMoveId: MoveId | null = null,
  lockedItemId: ItemId | null = null,
): PigLoadout {
  const hash = Math.abs(Math.imul(seed ^ (slotIndex * 2654435761), 1597334677)) >>> 0;
  const pickTune = (shift: number): TuneLevel => (((hash >>> shift) % 5) + 1) as TuneLevel;

  const movePools: Record<BotStyleId, readonly MoveId[]> = {
    bruiser: ['roll', 'trot', 'burrow', 'wheel'],
    flyer: ['rocket', 'spring', 'flap', 'blink'],
    slick: ['kart', 'blink', 'wheel', 'trot'],
  };

  const itemPools: Record<BotStyleId, readonly ItemId[]> = {
    bruiser: ['bumper', 'coil', 'horn', 'anchor', 'bomb'],
    flyer: ['glider', 'flame', 'balloon', 'fan', 'swap'],
    slick: ['skis', 'magnet', 'chili', 'slime', 'lasso'],
  };

  const allowedMoves = movePools[style].filter((m) => m !== lockedMoveId);
  const allowedItems = itemPools[style].filter((i) => i !== lockedItemId);

  const movePool = allowedMoves.length > 0 ? allowedMoves : movePools[style];
  const itemPool = allowedItems.length > 0 ? allowedItems : itemPools[style];

  const moveId = movePool[hash % movePool.length]!;
  const itemId = itemPool[(hash >>> 5) % itemPool.length]!;

  return {
    moveId,
    moveTune: pickTune(9),
    itemId,
    itemTune: pickTune(13),
  };
}
