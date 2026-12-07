export type PigArchetypeId = 'trotter' | 'rocket' | 'hopper' | 'roller';

export interface PigArchetypeSpec {
  readonly id: PigArchetypeId;
  readonly index: number;
  readonly shortName: string;
  readonly accentHex: string;
  readonly accentLightHex: string;
  readonly accentDarkHex: string;
  /** Rigid body dimensions */
  readonly bodyWidth: number;
  readonly bodyHeight: number;
  readonly chamferRadius: number;
  /** Matter.js physical properties */
  readonly density: number;
  readonly friction: number;
  readonly frictionAir: number;
  readonly restitution: number;
  /** Steady movement / locomotion tuning */
  readonly baseTargetSpeed: number;
  readonly driveStrength: number;
  readonly mudResistance: number;
  readonly uphillStrength: number;
  readonly selfRightingStrength: number;
}

/**
 * Four distinct Milestone 2 starter physics archetypes proving genuine locomotion variety:
 * 1. Red Bandana (Trotter): steady high-traction leg impulse stride, climbs & muds cleanly.
 * 2. Blue Goggles (Rocket Burst): periodic rear thrust impulse bursts, fast on straights/ramps.
 * 3. Yellow Boots (Spring Hopper): rhythmic angled spring-bounce leaps clearing mud & hay.
 * 4. Green Helmet (Heavy Roller): heavier mass + rolling torque, unstoppable downhill momentum.
 */
export const PIG_ARCHETYPES: readonly PigArchetypeSpec[] = [
  {
    id: 'trotter',
    index: 0,
    shortName: 'TROT',
    accentHex: '#9E3B33',
    accentLightHex: '#B4493E',
    accentDarkHex: '#6E241F',
    bodyWidth: 26,
    bodyHeight: 16,
    chamferRadius: 7.5,
    density: 0.0028,
    friction: 0,
    frictionAir: 0.005,
    restitution: 0.14,
    baseTargetSpeed: 3.19,
    driveStrength: 0.00058,
    mudResistance: 0.86,
    uphillStrength: 1.5,
    selfRightingStrength: 0.065,
  },
  {
    id: 'rocket',
    index: 1,
    shortName: 'JET',
    accentHex: '#4F7E99',
    accentLightHex: '#76A4BD',
    accentDarkHex: '#33556B',
    bodyWidth: 26,
    bodyHeight: 16,
    chamferRadius: 7.5,
    density: 0.0025,
    friction: 0,
    frictionAir: 0.0046,
    restitution: 0.18,
    baseTargetSpeed: 2.48,
    driveStrength: 0.00043,
    mudResistance: 0.34,
    uphillStrength: 0.94,
    selfRightingStrength: 0.052,
  },
  {
    id: 'hopper',
    index: 2,
    shortName: 'HOP',
    accentHex: '#D49E2A',
    accentLightHex: '#EBBE46',
    accentDarkHex: '#996D1B',
    bodyWidth: 25,
    bodyHeight: 16,
    chamferRadius: 7.5,
    density: 0.0024,
    friction: 0,
    frictionAir: 0.0042,
    restitution: 0.34,
    baseTargetSpeed: 2.34,
    driveStrength: 0.00041,
    mudResistance: 0.45,
    uphillStrength: 0.98,
    selfRightingStrength: 0.068,
  },
  {
    id: 'roller',
    index: 3,
    shortName: 'ROLL',
    accentHex: '#557335',
    accentLightHex: '#79994D',
    accentDarkHex: '#374D23',
    bodyWidth: 22,
    bodyHeight: 20,
    chamferRadius: 9.5,
    density: 0.0048,
    friction: 0.05,
    frictionAir: 0.0036,
    restitution: 0.16,
    baseTargetSpeed: 3.12,
    driveStrength: 0.00066,
    mudResistance: 0.58,
    uphillStrength: 0.92,
    selfRightingStrength: 0.0,
  },
] as const;

export function getPlayerTag(pigIndex: number, humanCount: number): string {
  return pigIndex < humanCount ? `P${pigIndex + 1}` : 'BOT';
}
