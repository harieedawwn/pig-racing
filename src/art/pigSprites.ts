import { Texture } from 'pixi.js';
import { PALETTE } from '../palette';
import { PixelBuffer } from './pixelBuffer';

export type PigGearType = 'rocket' | 'boots' | 'goggles' | 'bandana';

export const TITLE_PIG_FRAME_COUNT = 8;

export interface PigSpriteSet {
  frames: Record<PigGearType, Texture[]>;
  mudParticle: Texture;
  dustParticle: Texture;
  sparkParticle: Texture;
}

function makeTex(buf: PixelBuffer): Texture {
  const tex = Texture.from(buf.toCanvas());
  tex.source.scaleMode = 'nearest';
  return tex;
}

/**
 * 8-frame true diagonal quadruped pig trot hoof trajectory (dx, dy):
 * Front-Left + Hind-Right move in phase; Front-Right + Hind-Left move 180° opposite.
 */
const TROT_HOOF_PATH: ReadonlyArray<readonly [number, number]> = [
  [2, 0],   // 0: contact / strike
  [1, 0],   // 1: mid-stance weight bearing
  [-1, 0],  // 2: rear push-off
  [-2, -1], // 3: toe-off lift
  [-1, -2], // 4: early swing tuck
  [0, -2],  // 5: mid-swing passing
  [2, -1],  // 6: forward reach
  [3, 0],   // 7: pre-contact extend
];

/** Subtle 1px double-stance torso bob across 8 frames. */
const TROT_BOB = [0, 0, -1, -1, 0, 0, -1, -1] as const;

/** 1-frame delayed floppy ear lag responding to torso vertical momentum. */
const TROT_EAR_DY = [0, 1, 0, -1, 0, 1, 0, -1] as const;

/** Playful curly tail wag across the 8-frame trot cycle. */
const TROT_TAIL_DY = [0, 0, -1, -1, 0, 1, 1, 0] as const;

/**
 * Generates one crisp 32x32 pixel-art pig frame facing RIGHT using true 8-frame
 * diagonal quadruped biomechanics while keeping the cute, cozy 16-bit style intact.
 */
function buildPigFrame(gear: PigGearType, frameIdx: number): Texture {
  const buf = new PixelBuffer(32, 32);
  const f = ((frameIdx % TITLE_PIG_FRAME_COUNT) + TITLE_PIG_FRAME_COUNT) % TITLE_PIG_FRAME_COUNT;

  const bob = TROT_BOB[f]!;
  const earDy = TROT_EAR_DY[f]!;
  const tailDy = TROT_TAIL_DY[f]!;

  // Diagonal quadruped gait pairs:
  // Pair A = near-front (front-left) + far-hind (hind-right)
  // Pair B = far-front (front-right) + near-hind (hind-left), 180° out of phase
  const [ax, ay] = TROT_HOOF_PATH[f]!;
  const [bx, by] = TROT_HOOF_PATH[(f + 4) % TITLE_PIG_FRAME_COUNT]!;

  // Ground contact shadow directly beneath hooves
  buf.fillEllipse(15, 29, 9, 2, PALETTE.outline, 105);

  // 1) Far-side legs drawn behind torso (far-hind = Pair A, far-front = Pair B)
  const drawLeg = (lx: number, ly: number, back: boolean): void => {
    const legY = ly + bob;
    if (gear === 'boots') {
      buf.fillRect(lx, legY, 3, 4, back ? PALETTE.bootYellowDark : PALETTE.bootYellow);
      buf.fillRect(lx, legY + 3, 4, 2, back ? PALETTE.bootYellowDark : PALETTE.bootYellow);
      if (!back) {
        buf.set(lx, legY, PALETTE.bootYellowLight);
        buf.set(lx + 1, legY + 3, PALETTE.bootYellowLight);
      }
    } else {
      buf.fillRect(lx, legY, 3, 4, back ? PALETTE.pigDeep : PALETTE.pigShadow);
      buf.fillRect(lx, legY + 3, 3, 2, PALETTE.woodDeep);
    }
  };

  drawLeg(9 + ax, 23 + ay, true);   // Hind-right (far, Pair A)
  drawLeg(18 + bx, 23 + by, true);  // Front-right (far, Pair B)

  // 2) Curly pig tail on rear-left
  buf.set(6, 17 + bob + tailDy, PALETTE.pigShadow);
  buf.set(5, 16 + bob + tailDy, PALETTE.pigPink);
  buf.set(6, 15 + bob + tailDy, PALETTE.pigHighlight);
  buf.set(7, 16 + bob + tailDy, PALETTE.pigPink);

  // 3) Plump cute pig torso & head
  buf.fillEllipse(14, 19 + bob, 8, 6, PALETTE.pigPink);
  buf.fillEllipse(21, 17 + bob, 5, 5, PALETTE.pigPink);

  // Warm sunlit top highlight along back & forehead
  buf.fillEllipse(14, 15 + bob, 6, 2, PALETTE.pigHighlight);
  buf.fillEllipse(20, 14 + bob, 3, 2, PALETTE.pigHighlight);

  // Belly & under-jaw shading
  buf.fillEllipse(14, 23 + bob, 7, 2, PALETTE.pigShadow);
  buf.fillEllipse(20, 21 + bob, 4, 2, PALETTE.pigShadow);
  buf.fillRect(10, 23 + bob, 8, 1, PALETTE.pigDeep);

  // Near-side legs drawn overlapping lower belly rim (near-hind = Pair B, near-front = Pair A)
  drawLeg(11 + bx, 24 + by, false); // Hind-left (near, Pair B)
  drawLeg(20 + ax, 24 + ay, false); // Front-left (near, Pair A)

  // 4) Cute pink snout on right
  buf.fillRect(25, 16 + bob, 4, 4, PALETTE.pigPink);
  buf.fillRect(25, 16 + bob, 3, 1, PALETTE.pigHighlight);
  buf.fillRect(25, 19 + bob, 4, 1, PALETTE.pigShadow);

  // 5) Floppy ears with 1-frame delayed bounce
  buf.fillRect(17, 11 + bob + earDy, 3, 3, PALETTE.pigPink);
  buf.set(18, 12 + bob + earDy, PALETTE.pigDeep);
  buf.fillRect(21, 11 + bob + (earDy < 0 ? -1 : 0), 3, 3, PALETTE.pigHighlight);
  buf.set(22, 12 + bob + (earDy < 0 ? -1 : 0), PALETTE.pigShadow);

  // 6) Slim, readable gear bolted onto back/neck without obscuring cute pig silhouette
  if (gear === 'rocket') {
    buf.fillRect(13, 15 + bob, 1, 9, PALETTE.woodDark);
    buf.fillRect(8, 9 + bob, 10, 4, PALETTE.rocketWhite);
    buf.fillRect(8, 12 + bob, 10, 1, PALETTE.rocketGrey);
    buf.fillRect(18, 9 + bob, 3, 4, PALETTE.barnRed);
    buf.fillRect(21, 10 + bob, 2, 2, PALETTE.barnRedLight);
    buf.fillRect(7, 8 + bob, 2, 1, PALETTE.barnRed);
    buf.fillRect(7, 13 + bob, 2, 1, PALETTE.barnRedDark);
    buf.fillRect(6, 10 + bob, 2, 2, PALETTE.ironDark);
    const flameLen = f % 2 === 0 ? 4 : 3;
    buf.fillRect(6 - flameLen, 10 + bob, flameLen, 2, PALETTE.flameOrange);
    buf.fillRect(7 - flameLen, 10 + bob, Math.max(1, flameLen - 2), 1, PALETTE.flameYellow);
  } else if (gear === 'goggles') {
    buf.fillRect(12, 15 + bob, 1, 9, PALETTE.woodDark);
    buf.fillRect(10, 10 + bob, 6, 4, PALETTE.ironMid);
    buf.fillRect(11, 10 + bob, 4, 1, PALETTE.ironLight);
    buf.set(11, 9 + bob, PALETTE.goggleRim);
    buf.set(14, 9 + bob, PALETTE.goggleRim);
  } else if (gear === 'bandana') {
    buf.fillRect(16, 14 + bob, 4, 4, PALETTE.grassLight);
    buf.fillRect(17, 14 + bob, 2, 1, PALETTE.grassBright);
    buf.fillRect(16, 17 + bob, 4, 1, PALETTE.grassDark);
    const flutter = f % 4 < 2 ? 0 : 1;
    buf.fillRect(12, 13 + bob + flutter, 4, 2, PALETTE.grassLight);
    buf.set(11, 14 + bob + flutter, PALETTE.grassDark);
  }

  // Crisp 1px Style A dark outline
  buf.applyOutline(PALETTE.outline);

  // Crisp face details over outline pass
  buf.set(26, 17 + bob, PALETTE.outline);
  buf.set(28, 17 + bob, PALETTE.outline);

  if (gear === 'goggles') {
    buf.fillRect(21, 14 + bob, 5, 4, PALETTE.outline);
    buf.fillRect(22, 15 + bob, 3, 2, PALETTE.goggleLens);
    buf.set(22, 15 + bob, PALETTE.creamLight);
    buf.set(21, 15 + bob, PALETTE.goggleRim);
    buf.set(25, 15 + bob, PALETTE.goggleRim);
    buf.fillRect(17, 15 + bob, 4, 1, PALETTE.woodDeep);
  } else {
    buf.fillRect(23, 15 + bob, 2, 2, PALETTE.outline);
    buf.set(23, 15 + bob, PALETTE.creamLight);
  }

  // Cheeky smile
  buf.set(25, 20 + bob, PALETTE.outline);

  return makeTex(buf);
}

function buildParticleTexture(mainHex: string, rimHex: string): Texture {
  const buf = new PixelBuffer(4, 4);
  buf.fillRect(1, 1, 2, 2, mainHex);
  buf.set(1, 0, rimHex);
  buf.set(2, 3, rimHex);
  return makeTex(buf);
}

export function createPigSpriteSet(): PigSpriteSet {
  const gears: readonly PigGearType[] = ['rocket', 'boots', 'goggles', 'bandana'];
  const frames = {} as Record<PigGearType, Texture[]>;

  for (const gear of gears) {
    frames[gear] = Array.from({ length: TITLE_PIG_FRAME_COUNT }, (_, idx) => buildPigFrame(gear, idx));
  }

  return {
    frames,
    mudParticle: buildParticleTexture(PALETTE.mudDark, PALETTE.outline),
    dustParticle: buildParticleTexture(PALETTE.creamDark, PALETTE.roofMid),
    sparkParticle: buildParticleTexture(PALETTE.flameYellow, PALETTE.flameOrange),
  };
}
