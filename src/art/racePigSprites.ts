import { Texture } from 'pixi.js';
import { PALETTE } from '../palette';
import type { ItemId, MoveId, PigLoadout } from '../race/loadouts';
import { PixelBuffer } from './pixelBuffer';

export interface PigRenderSpec {
  readonly moveId: MoveId;
  readonly itemId: ItemId;
  readonly accentHex: string;
  readonly accentLightHex: string;
  readonly accentDarkHex: string;
  readonly frameIdx: number;
  readonly leaping?: boolean;
  readonly gliderOpen?: boolean;
  readonly coilSnapping?: boolean;
  readonly balloonActive?: boolean;
  readonly burrowing?: boolean;
}

export interface RacerTexturePack {
  readonly baseFrames: Texture[];
  readonly leapFrame: Texture;
  readonly gliderFrames: Texture[];
  readonly coilSnapFrame: Texture;
  readonly altFrames: Texture[]; // Burrowing / Balloon-popped state
}

export interface RaceVisualAssets {
  readonly rocketFlameFrames: Texture[];
  readonly oilPuddle: Texture;
  readonly burningOilFrames: Texture[];
  readonly thermalColumnFrames: Texture[];
  readonly shockwaveRing: Texture;
  readonly particles: {
    readonly mud: Texture;
    readonly dust: Texture;
    readonly spark: Texture;
    readonly smoke: Texture;
    readonly straw: Texture;
    readonly oil: Texture;
    readonly ember: Texture;
    readonly water: Texture;
    readonly magnet: Texture;
    readonly chili: Texture;
  };
}

function makeNearestTex(buf: PixelBuffer): Texture {
  const tex = Texture.from(buf.toCanvas());
  tex.source.scaleMode = 'nearest';
  return tex;
}

/**
 * Renders a crisp 40x36 pixel-art racing pig wearing ANY of the 8 Moves + 12 Items
 * plus its player color accents and crisp #241712 dark outline.
 * Shared between live PixiJS races and the Build & Tune Barn live animated preview!
 */
export function renderPigLoadoutBuffer(spec: PigRenderSpec): PixelBuffer {
  const buf = new PixelBuffer(40, 36);
  const ox = 4;
  const oy = 4;

  const isRoll = spec.moveId === 'roll';
  const leaping = spec.leaping ?? false;
  const gliderOpen = spec.gliderOpen ?? false;
  const coilSnapping = spec.coilSnapping ?? false;
  const balloonActive = spec.balloonActive ?? spec.itemId === 'balloon';
  const burrowing = spec.burrowing ?? false;

  const bob = burrowing ? 2 : leaping ? -2 : spec.frameIdx === 1 || spec.frameIdx === 3 ? -1 : 0;
  const strideA = leaping ? 2 : spec.frameIdx === 0 ? -2 : spec.frameIdx === 2 ? 2 : 0;
  const strideB = -strideA;

  // 1) Legs / Hooves / Spring Boots / Pogo Pole
  if (spec.moveId === 'pogo') {
    const poleH = leaping ? 9 : 6;
    const px = ox + 15;
    const py = oy + 20 + bob;
    // Vertical brass/iron pogo shaft + foot crossbar + coil spring
    buf.fillRect(px, py, 3, poleH, PALETTE.bootYellow);
    buf.fillRect(px + 1, py, 1, poleH, PALETTE.bootYellowLight);
    buf.fillRect(px - 2, py + 2, 7, 2, PALETTE.ironMid);
    buf.fillRect(px - 1, py + poleH - 2, 5, 2, PALETTE.goggleRim);
    buf.fillRect(px, py + poleH, 3, 2, PALETTE.ironDark);
  } else {
    const legs: ReadonlyArray<{ x: number; y: number; back: boolean }> = isRoll
      ? [
          { x: ox + 10 + Math.round(strideB * 0.5), y: oy + 22, back: true },
          { x: ox + 13 + Math.round(strideA * 0.5), y: oy + 23, back: false },
          { x: ox + 18 + Math.round(strideB * 0.5), y: oy + 22, back: true },
          { x: ox + 20 + Math.round(strideA * 0.5), y: oy + 23, back: false },
        ]
      : [
          { x: ox + 8 + strideB, y: oy + 21, back: true },
          { x: ox + 11 + strideA, y: oy + 22, back: false },
          { x: ox + 18 + strideB, y: oy + 21, back: true },
          { x: ox + 21 + strideA, y: oy + 22, back: false },
        ];

    for (const leg of legs) {
      const lx = leg.x;
      const ly = leg.y + bob;
      if (spec.moveId === 'spring') {
        buf.fillRect(lx, ly, 3, 4, leg.back ? PALETTE.bootYellowDark : PALETTE.bootYellow);
        buf.fillRect(lx, ly + 3, 4, 2, leg.back ? PALETTE.bootYellowDark : PALETTE.bootYellow);
        if (!leg.back) {
          buf.set(lx, ly, PALETTE.bootYellowLight);
          buf.set(lx + 1, ly + 3, PALETTE.bootYellowLight);
          const coilY = ly + 5;
          buf.fillRect(lx, coilY, 3, 1, PALETTE.goggleRim);
          if (leaping) {
            buf.set(lx + 1, coilY + 1, PALETTE.ironLight);
            buf.fillRect(lx, coilY + 2, 3, 1, PALETTE.goggleRim);
          }
        }
      } else if (spec.moveId === 'burrow') {
        // Digging iron mole claws on hooves
        buf.fillRect(lx, ly, 3, 4, leg.back ? PALETTE.pigDeep : PALETTE.pigShadow);
        buf.fillRect(lx, ly + 3, 4, 2, PALETTE.ironLight);
      } else {
        buf.fillRect(lx, ly, 3, 4, leg.back ? PALETTE.pigDeep : PALETTE.pigShadow);
        buf.fillRect(lx, ly + 3, 3, 2, PALETTE.woodDeep);
      }
    }
  }

  // 2) ITEM: SKIS (Carved curved wooden runners mounted beneath the hooves!)
  if (spec.itemId === 'skis') {
    const skiY = oy + 27 + bob;
    buf.fillRect(ox + 6, skiY, 21, 2, PALETTE.woodLight);
    buf.fillRect(ox + 6, skiY + 1, 21, 1, PALETTE.woodDark);
    buf.fillRect(ox + 8, skiY, 15, 1, PALETTE.woodHighlight);
    buf.fillRect(ox + 26, skiY - 1, 3, 2, PALETTE.woodLight);
    buf.fillRect(ox + 28, skiY - 3, 2, 3, PALETTE.woodHighlight);
  }

  // 3) Curly tail
  const tailY = oy + 16 + bob + (spec.frameIdx % 2);
  buf.set(ox + (isRoll ? 6 : 5), tailY, PALETTE.pigShadow);
  buf.set(ox + (isRoll ? 5 : 4), tailY - 1, PALETTE.pigPink);
  buf.set(ox + (isRoll ? 6 : 5), tailY - 2, PALETTE.pigHighlight);
  buf.set(ox + (isRoll ? 7 : 6), tailY - 1, PALETTE.pigPink);

  // 4) Plump Pig Torso & Head
  if (isRoll) {
    buf.fillEllipse(ox + 15, oy + 17 + bob, 8, 7, PALETTE.pigPink);
    buf.fillEllipse(ox + 20, oy + 16 + bob, 5, 5, PALETTE.pigPink);
    buf.fillEllipse(ox + 15, oy + 13 + bob, 6, 2, PALETTE.pigHighlight);
    buf.fillEllipse(ox + 15, oy + 22 + bob, 7, 2, PALETTE.pigShadow);
  } else {
    buf.fillEllipse(ox + 14, oy + 17 + bob, 8, 6, PALETTE.pigPink);
    buf.fillEllipse(ox + 21, oy + 16 + bob, 5, 5, PALETTE.pigPink);
    buf.fillEllipse(ox + 14, oy + 13 + bob, 6, 2, PALETTE.pigHighlight);
    buf.fillEllipse(ox + 20, oy + 12 + bob, 3, 2, PALETTE.pigHighlight);
    buf.fillEllipse(ox + 14, oy + 21 + bob, 7, 2, PALETTE.pigShadow);
    buf.fillEllipse(ox + 20, oy + 20 + bob, 4, 2, PALETTE.pigShadow);
  }

  // 5) Snout
  const snoutX = ox + (isRoll ? 24 : 25);
  buf.fillRect(snoutX, oy + 15 + bob, 4, 4, PALETTE.pigPink);
  buf.fillRect(snoutX, oy + 15 + bob, 3, 1, PALETTE.pigHighlight);
  buf.fillRect(snoutX, oy + 18 + bob, 4, 1, PALETTE.pigShadow);

  // 6) Ears (unless covered by helmet)
  if (!isRoll && spec.moveId !== 'burrow') {
    const earDip = spec.frameIdx === 2 ? -1 : 0;
    buf.fillRect(ox + 17, oy + 10 + bob + earDip, 3, 3, PALETTE.pigPink);
    buf.set(ox + 18, oy + 11 + bob + earDip, PALETTE.pigDeep);
    buf.fillRect(ox + 21, oy + 10 + bob, 3, 3, PALETTE.pigHighlight);
    buf.set(ox + 22, oy + 11 + bob, PALETTE.pigShadow);
  }

  // 7) MOVE GEAR (All 8 Moves tinted with player's slot accent color!)
  if (spec.moveId === 'trot') {
    buf.fillRect(ox + 16, oy + 12 + bob, 5, 7, spec.accentHex);
    buf.fillRect(ox + 17, oy + 12 + bob, 3, 2, spec.accentLightHex);
    buf.fillRect(ox + 16, oy + 18 + bob, 5, 2, spec.accentDarkHex);
    const flutter = spec.frameIdx % 2;
    buf.fillRect(ox + 11, oy + 12 + bob + flutter, 5, 2, spec.accentHex);
    buf.fillRect(ox + 9, oy + 13 + bob + flutter, 3, 2, spec.accentLightHex);
  } else if (spec.moveId === 'rocket') {
    buf.fillRect(ox + 12, oy + 13 + bob, 2, 10, PALETTE.woodDark);
    buf.fillRect(ox + 17, oy + 13 + bob, 2, 10, PALETTE.woodDark);
    buf.fillRect(ox + 7, oy + 8 + bob, 11, 5, PALETTE.rocketWhite);
    buf.fillRect(ox + 7, oy + 11 + bob, 11, 2, PALETTE.rocketGrey);
    buf.fillRect(ox + 18, oy + 8 + bob, 3, 5, spec.accentHex);
    buf.fillRect(ox + 21, oy + 9 + bob, 2, 3, spec.accentLightHex);
    buf.fillRect(ox + 6, oy + 6 + bob, 3, 2, spec.accentHex);
    buf.fillRect(ox + 6, oy + 13 + bob, 3, 2, spec.accentDarkHex);
    buf.fillRect(ox + 5, oy + 9 + bob, 2, 3, PALETTE.ironDark);
  } else if (spec.moveId === 'spring') {
    buf.fillRect(ox + 12, oy + 12 + bob, 6, 9, spec.accentHex);
    buf.fillRect(ox + 13, oy + 12 + bob, 4, 2, spec.accentLightHex);
    buf.fillRect(ox + 12, oy + 19 + bob, 6, 2, spec.accentDarkHex);
    buf.fillRect(ox + 14, oy + 14 + bob, 2, 4, PALETTE.bootYellow);
  } else if (spec.moveId === 'roll') {
    buf.fillEllipse(ox + 18, oy + 12 + bob, 7, 5, spec.accentHex);
    buf.fillEllipse(ox + 18, oy + 10 + bob, 5, 2, spec.accentLightHex);
    buf.fillRect(ox + 12, oy + 13 + bob, 13, 2, spec.accentDarkHex);
    buf.fillRect(ox + 16, oy + 8 + bob, 3, 5, PALETTE.creamMid);
    buf.set(ox + 14, oy + 12 + bob, PALETTE.ironLight);
    buf.set(ox + 22, oy + 12 + bob, PALETTE.ironLight);
    buf.fillRect(ox + 19, oy + 15 + bob, 1, 5, PALETTE.woodDeep);
  } else if (spec.moveId === 'burrow') {
    // Mole Miner Helmet with bright headlamp & iron snout nose-guard
    buf.fillEllipse(ox + 20, oy + 11 + bob, 6, 4, spec.accentHex);
    buf.fillRect(ox + 14, oy + 12 + bob, 12, 2, spec.accentDarkHex);
    buf.fillRect(ox + 23, oy + 9 + bob, 4, 3, PALETTE.bootYellowLight);
    buf.fillRect(ox + 24, oy + 10 + bob, 2, 1, PALETTE.creamLight);
    // Pointed iron mole digging cone on snout
    buf.fillRect(snoutX + 2, oy + 15 + bob, 3, 4, PALETTE.ironMid);
    buf.fillRect(snoutX + 4, oy + 16 + bob, 2, 2, PALETTE.ironLight);
  } else if (spec.moveId === 'wheel') {
    // Spoked wooden farm cart wheel mounted on side flank!
    const wx = ox + 15;
    const wy = oy + 21 + bob;
    buf.fillEllipse(wx, wy, 6, 6, PALETTE.woodDark);
    buf.fillEllipse(wx, wy, 5, 5, PALETTE.woodHighlight);
    buf.fillEllipse(wx, wy, 3, 3, PALETTE.woodDeep);
    // Rotating spokes
    const diag = spec.frameIdx % 2 === 1;
    if (diag) {
      buf.drawLine(wx - 4, wy - 4, wx + 4, wy + 4, PALETTE.woodLight);
      buf.drawLine(wx - 4, wy + 4, wx + 4, wy - 4, PALETTE.woodLight);
    } else {
      buf.fillRect(wx - 4, wy, 9, 1, PALETTE.woodLight);
      buf.fillRect(wx, wy - 4, 1, 9, PALETTE.woodLight);
    }
    buf.fillRect(wx - 1, wy - 1, 3, 3, spec.accentHex);
    buf.set(wx, wy, PALETTE.ironLight);
  } else if (spec.moveId === 'pogo') {
    // Pogo rider harness & spring headband
    buf.fillRect(ox + 12, oy + 13 + bob, 6, 8, spec.accentHex);
    buf.fillRect(ox + 13, oy + 13 + bob, 4, 2, spec.accentLightHex);
    buf.fillRect(ox + 17, oy + 10 + bob, 7, 2, spec.accentHex);
  } else if (spec.moveId === 'flap') {
    // Cardboard Farm Wings flapping dynamically on back!
    const wingUp = spec.frameIdx === 1 || spec.frameIdx === 2 || leaping;
    buf.fillRect(ox + 12, oy + 13 + bob, 5, 7, spec.accentHex);
    if (wingUp) {
      buf.fillRect(ox + 8, oy + 6 + bob, 11, 5, PALETTE.hayMid);
      buf.fillRect(ox + 9, oy + 7 + bob, 9, 3, PALETTE.hayLight);
      buf.fillRect(ox + 12, oy + 6 + bob, 1, 5, PALETTE.woodDark);
      buf.fillRect(ox + 15, oy + 6 + bob, 1, 5, PALETTE.woodDark);
    } else {
      buf.fillRect(ox + 7, oy + 13 + bob, 11, 5, PALETTE.hayMid);
      buf.fillRect(ox + 8, oy + 14 + bob, 9, 2, PALETTE.hayLight);
      buf.fillRect(ox + 11, oy + 13 + bob, 1, 5, PALETTE.woodDark);
    }
  }

  // 8) ITEM GEAR (All 12 Physical Items clearly readable!)
  if (spec.itemId === 'oil') {
    buf.fillRect(ox + 7, oy + 15 + bob, 6, 7, PALETTE.oilMid);
    buf.fillRect(ox + 8, oy + 16 + bob, 2, 4, PALETTE.oilLight);
    buf.fillRect(ox + 8, oy + 14 + bob, 3, 1, PALETTE.woodLight);
    buf.fillRect(ox + 5, oy + 19 + bob, 2, 2, PALETTE.oilDark);
    if (spec.frameIdx % 2 === 0) {
      buf.fillRect(ox + 5, oy + 22 + bob, 2, 2, PALETTE.oilDark);
    }
  } else if (spec.itemId === 'flame') {
    buf.fillRect(ox + 3, oy + 14 + bob, 6, 4, PALETTE.ironMid);
    buf.fillRect(ox + 3, oy + 14 + bob, 6, 1, PALETTE.ironLight);
    buf.fillRect(ox + 3, oy + 17 + bob, 6, 1, PALETTE.ironDark);
    buf.fillRect(ox + 2, oy + 15 + bob, 2, 2, PALETTE.flameOrange);
    buf.set(ox + 2, oy + 15 + bob, PALETTE.flameYellow);
  } else if (spec.itemId === 'glider') {
    if (gliderOpen) {
      buf.fillRect(ox + 5, oy + 1 + bob, 24, 5, PALETTE.creamLight);
      buf.fillRect(ox + 7, oy + 2 + bob, 20, 3, PALETTE.creamMid);
      buf.fillRect(ox + 5, oy + 1 + bob, 24, 1, PALETTE.woodLight);
      buf.fillRect(ox + 12, oy + 2 + bob, 1, 4, PALETTE.woodMid);
      buf.fillRect(ox + 21, oy + 2 + bob, 1, 4, PALETTE.woodMid);
      buf.drawLine(ox + 14, oy + 6 + bob, ox + 14, oy + 12 + bob, PALETTE.woodDark);
      buf.drawLine(ox + 20, oy + 6 + bob, ox + 18, oy + 12 + bob, PALETTE.woodDark);
    } else {
      buf.fillRect(ox + 9, oy + 7 + bob, 10, 4, PALETTE.creamMid);
      buf.fillRect(ox + 10, oy + 7 + bob, 8, 2, PALETTE.creamLight);
      buf.fillRect(ox + 9, oy + 10 + bob, 10, 1, PALETTE.woodLight);
    }
  } else if (spec.itemId === 'bumper') {
    const px = snoutX + 3;
    buf.fillRect(px, oy + 11 + bob, 3, 12, PALETTE.ironMid);
    buf.fillRect(px + 2, oy + 13 + bob, 2, 9, PALETTE.ironLight);
    buf.fillRect(px + 1, oy + 21 + bob, 4, 2, PALETTE.ironDark);
    buf.set(px + 1, oy + 13 + bob, PALETTE.creamMid);
    buf.set(px + 1, oy + 19 + bob, PALETTE.creamMid);
  } else if (spec.itemId === 'coil') {
    const ext = coilSnapping ? 4 : 1;
    const padX = ox + 3 - ext;
    buf.fillRect(padX + 2, oy + 15 + bob, ext + 4, 1, PALETTE.goggleRim);
    buf.fillRect(padX + 2, oy + 17 + bob, ext + 4, 1, PALETTE.ironLight);
    buf.fillRect(padX + 2, oy + 19 + bob, ext + 4, 1, PALETTE.goggleRim);
    buf.fillRect(padX, oy + 13 + bob, 3, 9, PALETTE.ironMid);
    buf.fillRect(padX, oy + 14 + bob, 1, 7, PALETTE.ironLight);
  } else if (spec.itemId === 'magnet') {
    // Iron U-shaped horseshoe magnet mounted forward on back!
    buf.fillRect(ox + 13, oy + 5 + bob, 8, 2, PALETTE.barnRedLight);
    buf.fillRect(ox + 13, oy + 10 + bob, 8, 2, PALETTE.barnRed);
    buf.fillRect(ox + 12, oy + 6 + bob, 3, 5, PALETTE.barnRed);
    buf.fillRect(ox + 21, oy + 5 + bob, 3, 2, PALETTE.ironLight);
    buf.fillRect(ox + 21, oy + 10 + bob, 3, 2, PALETTE.ironLight);
  } else if (spec.itemId === 'chili') {
    // Blazing red chili pepper strapped to hip/saddle
    buf.fillRect(ox + 8, oy + 9 + bob, 7, 4, PALETTE.barnRedLight);
    buf.fillRect(ox + 6, oy + 10 + bob, 4, 3, PALETTE.flameOrange);
    buf.fillRect(ox + 15, oy + 8 + bob, 2, 3, PALETTE.grassBright);
    buf.set(ox + 9, oy + 10 + bob, PALETTE.flameYellow);
  } else if (spec.itemId === 'horn') {
    // Brass farm foghorn mounted forward above saddle
    buf.fillRect(ox + 11, oy + 7 + bob, 8, 3, PALETTE.bootYellow);
    buf.fillRect(ox + 19, oy + 5 + bob, 4, 7, PALETTE.bootYellowLight);
    buf.fillRect(ox + 22, oy + 6 + bob, 2, 5, PALETTE.woodDeep);
  } else if (spec.itemId === 'fan') {
    // Spinning wooden tail windmill propeller mounted at rear
    const spin = spec.frameIdx % 2 === 0;
    buf.fillRect(ox + 3, oy + 15 + bob, 4, 3, PALETTE.ironMid);
    if (spin) {
      buf.fillRect(ox + 1, oy + 9 + bob, 3, 14, PALETTE.woodHighlight);
      buf.fillRect(ox + 2, oy + 10 + bob, 1, 12, PALETTE.creamMid);
    } else {
      buf.fillRect(ox + 1, oy + 12 + bob, 3, 8, PALETTE.woodLight);
      buf.fillRect(ox + 0, oy + 14 + bob, 4, 4, PALETTE.creamLight);
    }
  } else if (spec.itemId === 'anchor') {
    // Heavy bolted iron ship anchor slung on rear flank
    buf.fillRect(ox + 7, oy + 12 + bob, 2, 10, PALETTE.ironMid);
    buf.fillRect(ox + 5, oy + 14 + bob, 6, 2, PALETTE.ironLight);
    buf.fillRect(ox + 4, oy + 20 + bob, 8, 2, PALETTE.ironDark);
    buf.fillRect(ox + 4, oy + 18 + bob, 2, 2, PALETTE.ironLight);
    buf.fillRect(ox + 10, oy + 18 + bob, 2, 2, PALETTE.ironLight);
  } else if (spec.itemId === 'balloon' && balloonActive) {
    // Tied buoyant piggy balloon bobbing above saddle
    const by = oy + 4 + (spec.frameIdx % 2 === 0 ? 0 : 1);
    buf.drawLine(ox + 15, by + 4, ox + 15, oy + 13 + bob, PALETTE.creamMid);
    buf.fillEllipse(ox + 15, by, 5, 4, PALETTE.barnRedLight);
    buf.fillRect(ox + 13, by - 2, 2, 2, PALETTE.pigHighlight);
  }

  // Burrowing dirt mound overlay across bottom hooves when tunneling underground!
  if (burrowing) {
    buf.fillRect(ox + 6, oy + 23, 21, 5, PALETTE.mudMid);
    buf.fillRect(ox + 8, oy + 21, 16, 3, PALETTE.mudLight);
    buf.fillRect(ox + 5, oy + 26, 23, 3, PALETTE.mudDark);
  }

  // Crisp 1px Style A dark outline around the entire pig & gear
  buf.applyOutline(PALETTE.outline);

  // Face details drawn cleanly over outline
  buf.set(snoutX + 1, oy + 16 + bob, PALETTE.outline);
  buf.set(snoutX + 3, oy + 16 + bob, PALETTE.outline);

  if (spec.moveId === 'rocket') {
    buf.fillRect(ox + 20, oy + 13 + bob, 6, 4, PALETTE.outline);
    buf.fillRect(ox + 21, oy + 14 + bob, 4, 2, PALETTE.goggleBlueLight);
    buf.set(ox + 21, oy + 14 + bob, PALETTE.creamLight);
    buf.fillRect(ox + 16, oy + 14 + bob, 4, 1, PALETTE.woodDeep);
  } else {
    const eyeX = ox + (isRoll ? 22 : 23);
    const eyeY = oy + (isRoll ? 15 : 14);
    buf.fillRect(eyeX, eyeY + bob, 2, 2, PALETTE.outline);
    buf.set(eyeX, eyeY + bob, PALETTE.creamLight);
  }

  buf.set(snoutX, oy + 19 + bob, PALETTE.outline);

  return buf;
}

export function createRacerTexturePack(
  loadout: PigLoadout,
  accentHex: string,
  accentLightHex: string,
  accentDarkHex: string,
): RacerTexturePack {
  const base = (frameIdx: number, extra?: Partial<PigRenderSpec>): Texture =>
    makeNearestTex(
      renderPigLoadoutBuffer({
        moveId: loadout.moveId,
        itemId: loadout.itemId,
        accentHex,
        accentLightHex,
        accentDarkHex,
        frameIdx,
        ...extra,
      }),
    );

  const altExtra: Partial<PigRenderSpec> =
    loadout.moveId === 'burrow'
      ? { burrowing: true }
      : loadout.itemId === 'balloon'
        ? { balloonActive: false }
        : {};

  return {
    baseFrames: [0, 1, 2, 3].map((f) => base(f)),
    leapFrame: base(1, { leaping: true }),
    gliderFrames: [0, 2].map((f) => base(f, { gliderOpen: true })),
    coilSnapFrame: base(1, { coilSnapping: true }),
    altFrames: [0, 2].map((f) => base(f, altExtra)),
  };
}

function buildRocketFlameFrame(variant: number): Texture {
  const buf = new PixelBuffer(14, 10);
  const len = variant === 0 ? 11 : variant === 1 ? 8 : 13;
  const startX = 14 - len;
  buf.fillRect(startX + 1, 2, len - 1, 6, PALETTE.flameOrange);
  buf.fillRect(startX, 3, len, 4, PALETTE.flameOrange);
  buf.fillRect(startX + 3, 3, Math.max(2, len - 4), 4, PALETTE.flameYellow);
  buf.fillRect(startX + 5, 4, Math.max(2, len - 6), 2, PALETTE.creamLight);
  buf.applyOutline(PALETTE.outline);
  return makeNearestTex(buf);
}

/** Glossy dark oil spill dropped onto track by Oil item. */
function buildOilPuddleTexture(): Texture {
  const buf = new PixelBuffer(46, 10);
  buf.fillEllipse(23, 5, 20, 3, PALETTE.oilDark);
  buf.fillEllipse(23, 5, 16, 2, PALETTE.oilMid);
  buf.fillRect(12, 4, 8, 1, PALETTE.puddleLight);
  buf.fillRect(26, 4, 6, 1, PALETTE.oilLight);
  buf.applyOutline(PALETTE.outline);
  return makeNearestTex(buf);
}

/** Ignited burning Oil puddle frames (Rocket/Flame + Oil synergy!). */
function buildBurningOilFrames(): Texture[] {
  return [0, 1].map((phase) => {
    const buf = new PixelBuffer(46, 20);
    buf.fillEllipse(23, 15, 20, 3, PALETTE.oilDark);
    buf.fillEllipse(23, 15, 16, 2, PALETTE.flameOrange);
    const flames = phase === 0 ? [10, 18, 26, 33] : [12, 21, 29, 36];
    for (const fx of flames) {
      buf.fillRect(fx, 8, 4, 7, PALETTE.flameOrange);
      buf.fillRect(fx + 1, 5, 2, 8, PALETTE.flameYellow);
      buf.set(fx + 1, 4, PALETTE.creamLight);
    }
    buf.applyOutline(PALETTE.outline);
    return makeNearestTex(buf);
  });
}

/** Rising warm pixel thermal updraft column vented by Flame item (2 animation frames). */
function buildThermalColumnFrames(): Texture[] {
  return [0, 1].map((phase) => {
    const w = 44;
    const h = 96;
    const buf = new PixelBuffer(w, h);

    const columns = [8, 17, 25, 34];
    for (let c = 0; c < columns.length; c++) {
      const cx = columns[c]!;
      for (let y = 6; y < h - 6; y += 14) {
        const wy = y + ((c * 5 + phase * 7) % 14);
        if (wy + 8 >= h) continue;
        const wobble = ((wy >> 3) + c) % 2 === 0 ? 0 : 1;
        const nearBottom = wy > h - 28;
        const hex = nearBottom
          ? PALETTE.flameOrange
          : wy > h - 56
            ? PALETTE.flameYellow
            : PALETTE.creamLight;
        const alpha = nearBottom ? 195 : wy > h - 56 ? 150 : 115;
        buf.fillRect(cx + wobble, wy, 2, 7, hex, alpha);
      }
    }

    buf.fillRect(8, h - 6, w - 16, 4, PALETTE.flameOrange, 210);
    buf.fillRect(12, h - 5, w - 24, 2, PALETTE.flameYellow, 230);
    return makeNearestTex(buf);
  });
}

/** Crisp pixel ring texture scaled smoothly for Horn shockwaves. */
function buildShockwaveRingTexture(): Texture {
  const s = 64;
  const c = 32;
  const buf = new PixelBuffer(s, s);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const d = Math.hypot(x - c, y - c);
      if (d >= 27 && d <= 30) {
        buf.set(x, y, d > 28.5 ? PALETTE.bootYellowLight : PALETTE.creamLight, 215);
      }
    }
  }
  return makeNearestTex(buf);
}

function buildChunkyParticle(
  fillHex: string,
  lightHex: string,
  outlineHex: string,
  size = 5,
): Texture {
  const buf = new PixelBuffer(size, size);
  buf.fillRect(1, 1, size - 2, size - 2, fillHex);
  buf.set(1, 1, lightHex);
  buf.applyOutline(outlineHex);
  return makeNearestTex(buf);
}

export function createRaceVisualAssets(): RaceVisualAssets {
  return {
    rocketFlameFrames: [0, 1, 2].map((v) => buildRocketFlameFrame(v)),
    oilPuddle: buildOilPuddleTexture(),
    burningOilFrames: buildBurningOilFrames(),
    thermalColumnFrames: buildThermalColumnFrames(),
    shockwaveRing: buildShockwaveRingTexture(),
    particles: {
      mud: buildChunkyParticle(PALETTE.mudDark, PALETTE.mudLight, PALETTE.outline, 5),
      dust: buildChunkyParticle(PALETTE.creamDark, PALETTE.creamLight, PALETTE.woodDark, 4),
      spark: buildChunkyParticle(PALETTE.flameOrange, PALETTE.flameYellow, PALETTE.outline, 4),
      smoke: buildChunkyParticle(PALETTE.puddleMid, PALETTE.puddleLight, PALETTE.ironDark, 5),
      straw: buildChunkyParticle(PALETTE.hayMid, PALETTE.hayLight, PALETTE.woodDeep, 5),
      oil: buildChunkyParticle(PALETTE.oilDark, PALETTE.puddleLight, PALETTE.outline, 5),
      ember: buildChunkyParticle(PALETTE.flameYellow, PALETTE.creamLight, PALETTE.flameOrange, 4),
      water: buildChunkyParticle(PALETTE.goggleBlue, PALETTE.creamLight, PALETTE.goggleBlueDark, 4),
      magnet: buildChunkyParticle(PALETTE.goggleBlueLight, PALETTE.creamLight, PALETTE.outline, 4),
      chili: buildChunkyParticle(PALETTE.barnRedLight, PALETTE.flameYellow, PALETTE.outline, 5),
    },
  };
}
