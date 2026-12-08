import { Texture } from 'pixi.js';
import { PALETTE } from '../palette';
import type { ItemId, MoveId, PigLoadout } from '../race/loadouts';
import { PixelBuffer } from './pixelBuffer';

export const RACE_PIG_FRAME_COUNT = 8;

export type PigAnimPose =
  | 'trot'
  | 'gallop'
  | 'mud'
  | 'air_rise'
  | 'air_fall'
  | 'slide'
  | 'daze'
  | 'burrow'
  | 'roll_tuck';

export interface PigRenderSpec {
  readonly moveId: MoveId;
  readonly itemId: ItemId;
  readonly accentHex: string;
  readonly accentLightHex: string;
  readonly accentDarkHex: string;
  readonly frameIdx: number;
  readonly pose?: PigAnimPose;
  readonly leaping?: boolean;
  readonly gliderOpen?: boolean;
  readonly coilSnapping?: boolean;
  readonly balloonActive?: boolean;
  readonly burrowing?: boolean;
  readonly chiliHot?: boolean;
  /** Optional crisp 1px outer player-color matte pixel rim (zero blur/glow) */
  readonly rimHex?: string;
}

export interface RacerTexturePack {
  readonly trotFrames: Texture[];
  readonly gallopFrames: Texture[];
  readonly mudFrames: Texture[];
  readonly airRiseFrames: Texture[];
  readonly airFallFrames: Texture[];
  readonly slideFrame: Texture;
  readonly dazeFrames: Texture[];
  readonly gliderFrames: Texture[];
  readonly coilSnapFrames: Texture[];
  readonly burrowFrames: Texture[];
  readonly rollTuckFrames: Texture[];
  readonly poppedTrotFrames: Texture[];
  readonly poppedGallopFrames: Texture[];
  readonly chiliTrotFrames: Texture[];
  readonly chiliGallopFrames: Texture[];
  readonly chiliMudFrames: Texture[];
  readonly chiliAirRiseFrames: Texture[];
  readonly chiliAirFallFrames: Texture[];
  readonly chiliBurrowFrames: Texture[];
  readonly chiliRollTuckFrames: Texture[];
}

export interface RaceVisualAssets {
  readonly rocketFlameFrames: Texture[];
  readonly slimePatch: Texture;
  readonly bombFrames: Texture[];
  readonly bombExplosionFrames: Texture[];
  readonly decoyLog: Texture;
  readonly thermalColumnFrames: Texture[];
  readonly shockwaveRing: Texture;
  readonly particles: {
    readonly mud: Texture;
    readonly dust: Texture;
    readonly spark: Texture;
    readonly smoke: Texture;
    readonly steam: Texture;
    readonly straw: Texture;
    readonly slime: Texture;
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
 * Maps each player slot's rustic accent color to a crisp, earthy matte 1px pixel rim tone
 * (Red #D44A3E, Blue #4A8BC4, Yellow/Gold #D9A73B, Green #5DA34A).
 */
export function resolvePlayerRimHex(accentHex: string, fallbackHex?: string): string {
  switch (accentHex.toUpperCase()) {
    case '#9E3B33':
      return '#D44A3E';
    case '#4F7E99':
      return '#4A8BC4';
    case '#D49E2A':
      return '#D9A73B';
    case '#557335':
      return '#5DA34A';
    default:
      return fallbackHex ?? accentHex;
  }
}

/**
 * Applies a subtle, crisp 1px cardinal-neighbor (4-way) matte pixel rim outside the
 * existing #241712 dark silhouette outline — ZERO blur, ZERO glow, pure nearest-neighbor pixels.
 */
function applyOuterColorRim(buf: PixelBuffer, rimHex: string): void {
  const toRim: Array<[number, number]> = [];
  for (let y = 0; y < buf.height; y++) {
    for (let x = 0; x < buf.width; x++) {
      if (buf.getAlpha(x, y) > 0) continue;
      if (
        buf.getAlpha(x - 1, y) > 0 ||
        buf.getAlpha(x + 1, y) > 0 ||
        buf.getAlpha(x, y - 1) > 0 ||
        buf.getAlpha(x, y + 1) > 0
      ) {
        toRim.push([x, y]);
      }
    }
  }
  for (const [x, y] of toRim) {
    buf.set(x, y, rimHex, 232);
  }
}

/**
 * 8-frame true diagonal quadruped pig TROT hoof path (dx, dy):
 * Pair A (Front-Left + Hind-Right) runs in phase;
 * Pair B (Front-Right + Hind-Left) runs 180° opposite (phase + 4).
 */
const TROT_PATH: ReadonlyArray<readonly [number, number]> = [
  [2, 0],   // 0: contact / strike
  [1, 0],   // 1: mid-stance bearing weight
  [-1, 0],  // 2: rear push-off
  [-2, -1], // 3: toe-off lift
  [-1, -2], // 4: early swing tuck
  [0, -2],  // 5: mid-swing passing
  [2, -1],  // 6: forward reach
  [3, 0],   // 7: pre-contact extend
];

/**
 * 8-frame asymmetric pig SPRINT / GALLOP hoof paths:
 * Front hooves reach far forward & pull under; hind hooves coil forward & kick powerfully
 * with a brief airborne suspension beat on frame 7!
 */
const GALLOP_FRONT_PATH: ReadonlyArray<readonly [number, number]> = [
  [3, -1],  // 0: full forward reach
  [2, 0],   // 1: lead strike
  [0, 0],   // 2: pulling under chest
  [-2, 0],  // 3: push-off under belly
  [-2, -2], // 4: tucked gather
  [0, -2],  // 5: lifting forward
  [2, -2],  // 6: extending airborne
  [3, -2],  // 7: suspension reach!
];

const GALLOP_HIND_PATH: ReadonlyArray<readonly [number, number]> = [
  [2, -1],  // 0: coiled forward under belly
  [2, 0],   // 1: hind strike
  [0, 0],   // 2: mid drive
  [-2, 0],  // 3: powerful push-off
  [-3, -1], // 4: kicking back
  [-3, -2], // 5: airborne kick extension!
  [-1, -2], // 6: swinging forward
  [1, -2],  // 7: suspension gather
];

/** 8-frame exaggerated high-stepping mud / water slog path. */
const MUD_SLOG_PATH: ReadonlyArray<readonly [number, number]> = [
  [1, 1],   // 0: heavy squelch plant
  [0, 1],   // 1: deep mud drag
  [-1, 1],  // 2: pulling out of muck
  [-1, -1], // 3: freeing hoof
  [0, -3],  // 4: high knee slog lift!
  [1, -3],  // 5: reaching high over muck
  [2, -2],  // 6: swinging down
  [2, 0],   // 7: stepping back in
];

const TROT_BOB = [0, 0, -1, -1, 0, 0, -1, -1] as const;
const GALLOP_BOB = [0, 0, -1, 0, -1, -2, -2, -1] as const;
const MUD_BOB = [1, 1, 0, 0, 1, 1, 0, 0] as const;

/** 1-frame delayed ear bounce relative to body bob for authentic organic secondary motion. */
const TROT_EAR_DY = [0, 1, 0, -1, 0, 1, 0, -1] as const;
const GALLOP_EAR_DY = [-1, 0, 1, 0, -1, -1, 0, -1] as const;
const TAIL_WAG_DY = [0, 0, -1, -1, 0, 1, 1, 0] as const;

/** Smooth 8-frame cardboard Flap wing tip offset (dy from shoulder) for 6 distinct angles. */
const FLAP_WING_OFFSETS = [-6, -4, -1, 2, 4, 2, -1, -4] as const;

/**
 * Renders a crisp 46x42 pixel-art racing pig wearing ANY of the 8 Moves + 12 Items
 * with true 8-frame quadruped locomotion biomechanics while keeping the cute pink
 * snout, expressive eye, floppy front ear, plump pink belly, and curly tail unmistakably
 * readable on every single loadout!
 */
export function renderPigLoadoutBuffer(spec: PigRenderSpec): PixelBuffer {
  const buf = new PixelBuffer(46, 42);
  const ox = 7;
  const oy = 7;

  const f = ((spec.frameIdx % RACE_PIG_FRAME_COUNT) + RACE_PIG_FRAME_COUNT) % RACE_PIG_FRAME_COUNT;
  const gliderOpen = spec.gliderOpen ?? false;
  const coilSnapping = spec.coilSnapping ?? false;
  const balloonActive = spec.balloonActive ?? spec.itemId === 'balloon';
  const burrowing = spec.burrowing ?? spec.pose === 'burrow';
  const chiliHot = spec.chiliHot ?? false;

  // Dynamic skin palette: normal cute pig pink vs flushed chili-red when CHILI overheats!
  const skinHighlight = chiliHot ? '#F28672' : PALETTE.pigHighlight;
  const skinMain = chiliHot ? '#E05646' : PALETTE.pigPink;
  const skinShadow = chiliHot ? '#B5332A' : PALETTE.pigShadow;
  const skinDeep = chiliHot ? '#821D1A' : PALETTE.pigDeep;

  // Resolve active animation pose
  const pose: PigAnimPose =
    spec.pose ??
    (burrowing ? 'burrow' : spec.leaping ? 'air_rise' : 'trot');

  const isRollTuck = pose === 'roll_tuck';
  const isAirRise = pose === 'air_rise';
  const isAirFall = pose === 'air_fall';
  const isSlide = pose === 'slide';
  const isDaze = pose === 'daze';
  const isGallop = pose === 'gallop';
  const isMud = pose === 'mud';

  // Biomechanical torso bob, head offset, ear lag & tail wag
  let bob = 0;
  let headDx = 0;
  let headDy = 0;
  let earDy = 0;
  let earDx = 0;
  let tailDy: number = TAIL_WAG_DY[f]!;

  if (pose === 'trot') {
    bob = TROT_BOB[f]!;
    earDy = TROT_EAR_DY[f]!;
  } else if (isGallop) {
    bob = GALLOP_BOB[f]!;
    headDx = 1;
    earDx = -1; // Forward sprint airflow sweeps ears slightly back/forward lean
    earDy = GALLOP_EAR_DY[f]!;
  } else if (isMud) {
    bob = MUD_BOB[f]!;
    headDy = bob > 0 ? 1 : 0;
    earDy = f % 4 < 2 ? 1 : 0;
  } else if (isAirRise) {
    bob = -2;
    headDy = -1;
    earDx = -1;
    earDy = 1; // Ears swept back during ascent
    tailDy = 1;
  } else if (isAirFall) {
    bob = -1;
    headDy = 1;
    earDx = -1;
    earDy = -1; // Ears lifted up by falling airflow
    tailDy = -1;
  } else if (isSlide) {
    bob = 1;
    headDx = -1; // Leaned back bracing on downhill slide
    earDx = -1;
    earDy = 0;
  } else if (isDaze) {
    bob = f % 2 === 0 ? -1 : 1;
    earDy = f % 2 === 0 ? -1 : 1;
    tailDy = f % 2 === 0 ? -1 : 1;
  } else if (burrowing) {
    bob = 2 + (f % 2);
    headDx = 1;
    headDy = 2; // Nose-down digging posture!
    earDy = f % 2 === 0 ? 0 : 1;
  } else if (isRollTuck) {
    bob = f % 2 === 0 ? 0 : -1;
    headDx = -1;
    headDy = 1;
    earDy = 0;
  }

  // Compute exact 4-hoof biomechanical offsets (farHind, nearHind, farFront, nearFront)
  let fhDx = 0;
  let fhDy = 0;
  let nhDx = 0;
  let nhDy = 0;
  let ffDx = 0;
  let ffDy = 0;
  let nfDx = 0;
  let nfDy = 0;

  if (pose === 'trot') {
    const [ax, ay] = TROT_PATH[f]!;
    const [bx, by] = TROT_PATH[(f + 4) % 8]!;
    // True diagonal quadruped gait: (Near-Front + Far-Hind) = Pair A; (Far-Front + Near-Hind) = Pair B
    nfDx = ax;
    nfDy = ay;
    fhDx = ax;
    fhDy = ay;
    ffDx = bx;
    ffDy = by;
    nhDx = bx;
    nhDy = by;
  } else if (isGallop) {
    const [nfx, nfy] = GALLOP_FRONT_PATH[f]!;
    const [ffx, ffy] = GALLOP_FRONT_PATH[(f + 1) % 8]!;
    const [nhx, nhy] = GALLOP_HIND_PATH[f]!;
    const [fhx, fhy] = GALLOP_HIND_PATH[(f + 1) % 8]!;
    nfDx = nfx;
    nfDy = nfy;
    ffDx = ffx;
    ffDy = ffy;
    nhDx = nhx;
    nhDy = nhy;
    fhDx = fhx;
    fhDy = fhy;
  } else if (isMud) {
    const [ax, ay] = MUD_SLOG_PATH[f]!;
    const [bx, by] = MUD_SLOG_PATH[(f + 4) % 8]!;
    nfDx = ax;
    nfDy = ay;
    fhDx = ax;
    fhDy = ay;
    ffDx = bx;
    ffDy = by;
    nhDx = bx;
    nhDy = by;
  } else if (isAirRise) {
    // Front legs tucked/reaching upward on jump launch, hind legs trailing down-back
    nfDx = 2;
    nfDy = -2;
    ffDx = 1;
    ffDy = -1;
    nhDx = -2;
    nhDy = 1;
    fhDx = -3;
    fhDy = 0;
  } else if (isAirFall) {
    // Legs stretched downward bracing for landing!
    nfDx = 2;
    nfDy = 2;
    ffDx = 1;
    ffDy = 1;
    nhDx = -1;
    nhDy = 2;
    fhDx = -2;
    fhDy = 1;
  } else if (isSlide) {
    // Downhill slide brace: front hooves planted forward, hind legs tucked
    nfDx = 3;
    nfDy = 0;
    ffDx = 2;
    ffDy = 0;
    nhDx = -2;
    nhDy = 0;
    fhDx = -3;
    fhDy = 0;
  } else if (isDaze) {
    // Splayed startled tumble legs
    const s = f % 2 === 0 ? 1 : -1;
    nfDx = 2;
    nfDy = -1 + s;
    ffDx = 1;
    ffDy = -2 - s;
    nhDx = -2;
    nhDy = -1 - s;
    fhDx = -3;
    fhDy = s;
  } else if (burrowing) {
    // Front digging claws churning fast while hind hooves push
    const dig = f % 2 === 0 ? 2 : 0;
    nfDx = 2 + dig;
    nfDy = f % 2 === 0 ? 0 : -2;
    ffDx = 2 - dig;
    ffDy = f % 2 === 0 ? -2 : 0;
    nhDx = -1;
    nhDy = 0;
    fhDx = -2;
    fhDy = 0;
  } else if (isRollTuck) {
    // Cute tucked hooves hugging underside during roll
    nfDx = 0;
    nfDy = -1;
    ffDx = 0;
    ffDy = -1;
    nhDx = 1;
    nhDy = -1;
    fhDx = 1;
    fhDy = -1;
  }

  // Helper for drawing a cute pig leg/hoof (or spring boot / mole claw)
  const drawLeg = (lx: number, ly: number, back: boolean): void => {
    const legY = ly + bob;
    if (spec.moveId === 'spring') {
      buf.fillRect(lx, legY, 3, 4, back ? PALETTE.bootYellowDark : PALETTE.bootYellow);
      buf.fillRect(lx, legY + 3, 4, 2, back ? PALETTE.bootYellowDark : PALETTE.bootYellow);
      if (!back) {
        buf.set(lx, legY, PALETTE.bootYellowLight);
        buf.set(lx + 1, legY + 3, PALETTE.bootYellowLight);
        // Compact brass coil ring under boot (stretches visibly during ascent!)
        const coilY = legY + 5;
        buf.fillRect(lx, coilY, 3, 1, PALETTE.goggleRim);
        if (isAirRise) {
          buf.set(lx + 1, coilY + 1, PALETTE.ironLight);
          buf.fillRect(lx, coilY + 2, 3, 1, PALETTE.goggleRim);
        }
      }
    } else if (spec.moveId === 'burrow') {
      buf.fillRect(lx, legY, 3, 4, back ? skinDeep : skinShadow);
      buf.fillRect(lx, legY + 3, 4, 2, PALETTE.ironLight);
      buf.set(lx + 3, legY + 4, PALETTE.creamLight);
    } else {
      buf.fillRect(lx, legY, 3, 4, back ? skinDeep : skinShadow);
      buf.fillRect(lx, legY + 3, 3, 2, PALETTE.woodDeep);
    }
  };

  // ---------------------------------------------------------------------------
  // 1) FAR-SIDE LEGS (drawn cleanly behind the plump pink torso; hidden inside Kart chassis)
  // ---------------------------------------------------------------------------
  if (spec.moveId !== 'kart') {
    drawLeg(ox + 9 + fhDx, oy + 21 + fhDy, true);   // Far-Hind (Hind-Right)
    drawLeg(ox + 18 + ffDx, oy + 21 + ffDy, true);  // Far-Front (Front-Right)
  }

  // ---------------------------------------------------------------------------
  // 2) ITEM: SKIS (Slim wooden runners tucked neatly beneath hooves)
  // ---------------------------------------------------------------------------
  if (spec.itemId === 'skis') {
    const skiY = oy + 27 + bob;
    buf.fillRect(ox + 6, skiY, 21, 2, PALETTE.woodLight);
    buf.fillRect(ox + 6, skiY + 1, 21, 1, PALETTE.woodDark);
    buf.fillRect(ox + 8, skiY, 15, 1, PALETTE.woodHighlight);
    buf.fillRect(ox + 26, skiY - 1, 3, 2, PALETTE.woodLight);
    buf.fillRect(ox + 28, skiY - 3, 2, 3, PALETTE.woodHighlight);
  }

  // ---------------------------------------------------------------------------
  // 3) REAR-MOUNTED ITEMS BEHIND THE BODY (Flame nozzle, Coil bumper, Fan blades)
  // ---------------------------------------------------------------------------
  if (spec.itemId === 'flame') {
    // Compact iron exhaust vent below the curly tail (never overlaps tail or back)
    buf.fillRect(ox + 2, oy + 19 + bob, 6, 3, PALETTE.ironMid);
    buf.fillRect(ox + 2, oy + 19 + bob, 6, 1, PALETTE.ironLight);
    buf.fillRect(ox + 1, oy + 20 + bob, 2, 2, PALETTE.flameOrange);
    if (f % 2 === 0) buf.set(ox + 1, oy + 20 + bob, PALETTE.flameYellow);
  } else if (spec.itemId === 'coil') {
    const ext = coilSnapping ? 4 : 1;
    const padX = ox + 3 - ext;
    buf.fillRect(padX + 2, oy + 17 + bob, ext + 4, 1, PALETTE.goggleRim);
    buf.fillRect(padX + 2, oy + 19 + bob, ext + 4, 1, PALETTE.ironLight);
    buf.fillRect(padX + 2, oy + 21 + bob, ext + 4, 1, PALETTE.goggleRim);
    buf.fillRect(padX, oy + 16 + bob, 3, 7, PALETTE.ironMid);
    buf.fillRect(padX, oy + 17 + bob, 1, 5, PALETTE.ironLight);
  } else if (spec.itemId === 'fan') {
    // Compact spinning 4-blade wooden pinwheel mounted on a short tail-boom behind rump
    const hubX = ox + 3;
    const hubY = oy + 17 + bob;
    buf.fillRect(hubX, hubY - 1, 5, 3, PALETTE.ironMid);
    const phase4 = f % 4;
    if (phase4 === 0) {
      buf.fillRect(hubX - 1, hubY - 6, 2, 13, PALETTE.woodHighlight);
      buf.fillRect(hubX, hubY - 5, 1, 11, PALETTE.creamLight);
    } else if (phase4 === 1) {
      buf.fillRect(hubX - 2, hubY - 5, 3, 11, PALETTE.woodLight);
      buf.fillRect(hubX - 1, hubY - 3, 2, 7, PALETTE.creamMid);
    } else if (phase4 === 2) {
      buf.fillRect(hubX - 2, hubY - 3, 3, 7, PALETTE.woodHighlight);
      buf.fillRect(hubX - 3, hubY - 1, 4, 3, PALETTE.creamLight);
    } else {
      buf.fillRect(hubX - 2, hubY - 5, 3, 11, PALETTE.woodHighlight);
      buf.fillRect(hubX - 1, hubY - 2, 2, 5, PALETTE.creamLight);
    }
  }

  // ---------------------------------------------------------------------------
  // 4) CURLY PIG TAIL (always visible on the rear-left!)
  // ---------------------------------------------------------------------------
  const tailX = ox + (isRollTuck ? 6 : 5);
  const tailY = oy + 16 + bob + tailDy;
  buf.set(tailX, tailY, skinShadow);
  buf.set(tailX - 1, tailY - 1, skinMain);
  buf.set(tailX, tailY - 2, skinHighlight);
  buf.set(tailX + 1, tailY - 1, skinMain);

  // ---------------------------------------------------------------------------
  // 5) PLUMP, COZY CUTE PIG TORSO & HEAD (Protected sacred silhouette!)
  // ---------------------------------------------------------------------------
  const torsoRx = isRollTuck ? 7 : 8;
  const torsoRy = isRollTuck ? 7 : 6;
  const headX = ox + (isRollTuck ? 20 : 21) + headDx;
  const headY = oy + 16 + bob + headDy;

  buf.fillEllipse(ox + 14, oy + 17 + bob, torsoRx, torsoRy, skinMain);
  buf.fillEllipse(headX, headY, 5, 5, skinMain);

  // Warm top sunlight highlights along back & forehead
  buf.fillEllipse(ox + 14, oy + 13 + bob, 6, 2, skinHighlight);
  buf.fillEllipse(headX - 1, headY - 4, 3, 2, skinHighlight);

  // Plump belly & cheek shading
  buf.fillEllipse(ox + 14, oy + 21 + bob, 7, 2, skinShadow);
  buf.fillEllipse(headX - 1, headY + 4, 4, 2, skinShadow);
  buf.fillRect(ox + 10, oy + 22 + bob, 8, 1, skinDeep);

  // Near-side legs drawn overlapping lower belly rim for true 3D depth!
  if (spec.moveId !== 'kart') {
    drawLeg(ox + 11 + nhDx, oy + 22 + nhDy, false); // Near-Hind (Hind-Left)
    drawLeg(ox + 20 + nfDx, oy + 22 + nfDy, false); // Near-Front (Front-Left)
  }

  // ---------------------------------------------------------------------------
  // 6) CUTE SNOUT (ALWAYS uncovered and unmistakably readable!)
  // ---------------------------------------------------------------------------
  const snoutX = headX + 4;
  const snoutY = headY - 1;
  buf.fillRect(snoutX, snoutY, 4, 4, skinMain);
  buf.fillRect(snoutX, snoutY, 3, 1, skinHighlight);
  buf.fillRect(snoutX, snoutY + 3, 4, 1, skinShadow);

  // ---------------------------------------------------------------------------
  // 7) FLOPPY EARS (Front ear ALWAYS visible — never buried under helmets!)
  // ---------------------------------------------------------------------------
  const backEarX = headX - 4 + earDx;
  const backEarY = headY - 6 + earDy;
  const frontEarX = headX + earDx;
  const frontEarY = headY - 6 + (earDy < 0 ? -1 : earDy > 0 ? 1 : 0);

  // Back ear (drawn when not covered by small back cap)
  if (spec.moveId !== 'roll' && spec.moveId !== 'burrow') {
    buf.fillRect(backEarX, backEarY, 3, 3, skinMain);
    buf.set(backEarX + 1, backEarY + 1, skinDeep);
  }
  // Front floppy ear — ALWAYS visible on ALL 9 moves!
  buf.fillRect(frontEarX, frontEarY, 3, 3, skinHighlight);
  buf.set(frontEarX + 1, frontEarY + 1, skinShadow);

  // ---------------------------------------------------------------------------
  // 8) SLIM, READABLE MOVE GEAR (All 9 Moves — keeping face, ear & belly clear!)
  // ---------------------------------------------------------------------------
  if (spec.moveId === 'trot') {
    // Cozy knotted farm bandana around neck + fluttering ribbon tail
    buf.fillRect(ox + 16, oy + 14 + bob, 4, 5, spec.accentHex);
    buf.fillRect(ox + 17, oy + 14 + bob, 2, 1, spec.accentLightHex);
    buf.fillRect(ox + 16, oy + 18 + bob, 4, 1, spec.accentDarkHex);
    const flutter = f % 4 < 2 ? 0 : 1;
    buf.fillRect(ox + 11, oy + 13 + bob + flutter, 5, 2, spec.accentHex);
    buf.fillRect(ox + 9, oy + 14 + bob + flutter, 3, 1, spec.accentLightHex);
  } else if (spec.moveId === 'rocket') {
    // Slim bottle-rocket mounted cleanly along the upper rear saddle behind the ears
    buf.fillRect(ox + 13, oy + 14 + bob, 1, 9, PALETTE.woodDark);
    buf.fillRect(ox + 7, oy + 8 + bob, 10, 4, PALETTE.rocketWhite);
    buf.fillRect(ox + 7, oy + 11 + bob, 10, 1, PALETTE.rocketGrey);
    buf.fillRect(ox + 17, oy + 8 + bob, 3, 4, spec.accentHex);
    buf.fillRect(ox + 20, oy + 9 + bob, 2, 2, spec.accentLightHex);
    buf.fillRect(ox + 6, oy + 7 + bob, 2, 1, spec.accentHex);
    buf.fillRect(ox + 6, oy + 12 + bob, 2, 1, spec.accentDarkHex);
    buf.fillRect(ox + 5, oy + 9 + bob, 2, 2, PALETTE.ironDark);
  } else if (spec.moveId === 'spring') {
    // Neat slim saddle ribbon (hero visual is the bright yellow spring boots!)
    buf.fillRect(ox + 12, oy + 12 + bob, 5, 4, spec.accentHex);
    buf.fillRect(ox + 13, oy + 12 + bob, 3, 1, spec.accentLightHex);
    buf.fillRect(ox + 13, oy + 14 + bob, 3, 1, PALETTE.bootYellow);
  } else if (spec.moveId === 'roll') {
    // Compact ribbed armadillo shell-cap curving along the UPPER BACK only —
    // belly, snout, expressive eye, and front floppy ear remain 100% clear!
    buf.fillEllipse(ox + 14, oy + 11 + bob, 7, 3, spec.accentHex);
    buf.fillEllipse(ox + 14, oy + 10 + bob, 5, 2, spec.accentLightHex);
    buf.fillRect(ox + 8, oy + 12 + bob, 12, 2, spec.accentDarkHex);
    // Crisp center stripe & brass rivets on back shell
    buf.fillRect(ox + 13, oy + 8 + bob, 2, 5, PALETTE.creamMid);
    buf.set(ox + 10, oy + 12 + bob, PALETTE.ironLight);
    buf.set(ox + 17, oy + 12 + bob, PALETTE.ironLight);
    // Tiny slim chinstrap
    buf.fillRect(headX - 2, headY + 2, 1, 3, PALETTE.woodDark);
  } else if (spec.moveId === 'burrow') {
    // Compact miner helmet perched cleanly behind the front floppy ear + tiny bright headlamp
    buf.fillEllipse(headX - 3, headY - 6, 4, 3, spec.accentHex);
    buf.fillRect(headX - 7, headY - 5, 8, 2, spec.accentDarkHex);
    buf.fillRect(headX + 1, headY - 7, 3, 3, PALETTE.bootYellowLight);
    buf.set(headX + 2, headY - 6, PALETTE.creamLight);
    // Re-draw front floppy ear slightly overlapping helmet rim so it stays unmistakably cute!
    buf.fillRect(frontEarX, frontEarY + 1, 3, 3, skinHighlight);
    buf.set(frontEarX + 1, frontEarY + 2, skinShadow);
  } else if (spec.moveId === 'wheel') {
    // Compact spoked wooden side-cart wheel mounted LOW on rear-mid flank so torso & head stay pink!
    const wx = ox + 13;
    const wy = oy + 23 + bob;
    buf.fillEllipse(wx, wy, 4, 4, PALETTE.woodDark);
    buf.fillEllipse(wx, wy, 3, 3, PALETTE.woodHighlight);
    buf.fillEllipse(wx, wy, 2, 2, PALETTE.woodDeep);
    // Smooth 4-step rotating spokes across 8 frames
    const spokePhase = f % 4;
    if (spokePhase === 0) {
      buf.fillRect(wx - 3, wy, 7, 1, PALETTE.woodLight);
      buf.fillRect(wx, wy - 3, 1, 7, PALETTE.woodLight);
    } else if (spokePhase === 1) {
      buf.drawLine(wx - 3, wy - 1, wx + 3, wy + 1, PALETTE.woodLight);
      buf.drawLine(wx - 1, wy + 3, wx + 1, wy - 3, PALETTE.woodLight);
    } else if (spokePhase === 2) {
      buf.drawLine(wx - 2, wy - 2, wx + 2, wy + 2, PALETTE.woodLight);
      buf.drawLine(wx - 2, wy + 2, wx + 2, wy - 2, PALETTE.woodLight);
    } else {
      buf.drawLine(wx - 3, wy + 1, wx + 3, wy - 1, PALETTE.woodLight);
      buf.drawLine(wx - 1, wy - 3, wx + 1, wy + 3, PALETTE.woodLight);
    }
    buf.fillRect(wx - 1, wy - 1, 3, 3, spec.accentHex);
    buf.set(wx, wy, PALETTE.ironLight);
    // Slim axle harness strap on back
    buf.fillRect(wx, oy + 14 + bob, 2, 6, spec.accentDarkHex);
  } else if (spec.moveId === 'flap') {
    // Cute compact cardboard farm wings hinged high on the UPPER BACK (never hides belly or face!)
    const wingTipDy = isAirRise ? -6 : isAirFall ? -3 : FLAP_WING_OFFSETS[f]!;
    const hingeX = ox + 14;
    const hingeY = oy + 13 + bob;
    // Tiny harness loop
    buf.fillRect(hingeX - 1, hingeY, 3, 4, spec.accentHex);
    // Articulated wing silhouette pivoting cleanly from upper shoulder
    const tipX = ox + 6;
    const tipY = hingeY + wingTipDy;
    const wingPoly: Array<[number, number]> = [
      [hingeX + 2, hingeY - 1],
      [tipX + 1, tipY - 2],
      [tipX, tipY + 2],
      [hingeX + 1, hingeY + 2],
    ];
    buf.fillPolygon(wingPoly, PALETTE.hayMid);
    buf.drawLine(hingeX + 1, hingeY - 1, tipX + 1, tipY - 1, PALETTE.hayLight);
    buf.drawLine(Math.round((hingeX + tipX) * 0.5), Math.round((hingeY + tipY) * 0.5) - 1, Math.round((hingeX + tipX) * 0.5), Math.round((hingeY + tipY) * 0.5) + 2, PALETTE.woodDark);
  } else if (spec.moveId === 'blink') {
    // Crisp anime martial-arts headband with long fluttering twin tails behind the ears!
    buf.fillRect(headX - 4, headY - 4, 7, 2, PALETTE.creamLight);
    buf.fillRect(headX - 3, headY - 4, 5, 1, spec.accentHex);
    const wave = f % 4 < 2 ? 0 : 1;
    buf.fillRect(headX - 10, headY - 5 + wave, 6, 2, spec.accentLightHex);
    buf.fillRect(headX - 13, headY - 4 - wave, 4, 1, PALETTE.creamLight);
    // Crisp white belt sash around waist
    buf.fillRect(ox + 13, oy + 12 + bob, 3, 10, PALETTE.creamLight);
    buf.fillRect(ox + 14, oy + 13 + bob, 1, 8, spec.accentHex);
  } else if (spec.moveId === 'kart') {
    // Compact rustic wood/iron mini farm kart framing the lower body — snout, eyes & floppy ears stay 100% clear above the hood!
    const ky = oy + 19 + bob;
    // Wooden plank body + iron nose guard
    buf.fillRect(ox + 6, ky, 22, 6, PALETTE.woodMid);
    buf.fillRect(ox + 7, ky, 20, 2, PALETTE.woodHighlight);
    buf.fillRect(ox + 6, ky + 4, 22, 2, PALETTE.woodDark);
    // Player-colored racing side stripe
    buf.fillRect(ox + 8, ky + 2, 16, 2, spec.accentHex);
    buf.fillRect(ox + 10, ky + 2, 8, 1, spec.accentLightHex);
    // Slanted front hood + tiny iron steering wheel in front of pig chest
    buf.fillRect(ox + 26, ky - 1, 3, 5, PALETTE.ironMid);
    buf.fillRect(ox + 27, ky, 2, 2, PALETTE.ironLight);
    buf.fillRect(ox + 22, ky - 3, 2, 3, PALETTE.ironDark);
    buf.fillRect(ox + 21, ky - 4, 4, 1, PALETTE.ironLight);
    // Two chunky spinning rubber/iron kart wheels!
    const drawKartWheel = (wx: number, wy: number): void => {
      buf.fillEllipse(wx, wy, 4, 4, PALETTE.ironDark);
      buf.fillEllipse(wx, wy, 2, 2, PALETTE.ironLight);
      const sp = f % 4;
      if (sp === 0 || sp === 2) {
        buf.set(wx - 1, wy, PALETTE.creamLight);
        buf.set(wx + 1, wy, PALETTE.creamLight);
      } else {
        buf.set(wx, wy - 1, PALETTE.creamLight);
        buf.set(wx, wy + 1, PALETTE.creamLight);
      }
      buf.set(wx, wy, spec.accentHex);
    };
    drawKartWheel(ox + 10, ky + 6);
    drawKartWheel(ox + 24, ky + 6);
  }

  // ---------------------------------------------------------------------------
  // 9) SLIM, NON-OCCLUDING ITEM GEAR (All remaining items in dedicated clean slots!)
  // ---------------------------------------------------------------------------
  if (spec.itemId === 'slime') {
    // Chunky green goo jar slung on rear hip with animated dripping slime glob
    buf.fillRect(ox + 7, oy + 15 + bob, 5, 6, '#3D6B2A');
    buf.fillRect(ox + 8, oy + 16 + bob, 3, 4, '#6DB83E');
    buf.fillRect(ox + 8, oy + 16 + bob, 1, 2, '#A4E058');
    buf.fillRect(ox + 8, oy + 14 + bob, 3, 1, PALETTE.woodLight);
    if (f % 4 < 2) {
      buf.fillRect(ox + 5, oy + 20 + bob, 2, 2, '#6DB83E');
    }
  } else if (spec.itemId === 'bomb') {
    // Compact round black iron bomb with sizzling spark fuse slung at rear hip
    buf.fillEllipse(ox + 8, oy + 17 + bob, 3, 3, PALETTE.ironDark);
    buf.set(ox + 7, oy + 16 + bob, PALETTE.ironLight);
    buf.fillRect(ox + 7, oy + 13 + bob, 2, 2, PALETTE.ironMid);
    buf.set(ox + 6, oy + 12 + bob, PALETTE.hayLight);
    buf.set(ox + 5, oy + 11 + bob, f % 2 === 0 ? PALETTE.flameYellow : PALETTE.flameOrange);
  } else if (spec.itemId === 'lasso') {
    // Coiled hemp farm lasso rope hung cleanly on the saddle flank
    buf.fillRect(ox + 9, oy + 11 + bob, 6, 5, PALETTE.hayMid);
    buf.fillRect(ox + 10, oy + 12 + bob, 4, 3, skinMain);
    buf.fillRect(ox + 9, oy + 11 + bob, 6, 1, PALETTE.hayLight);
    buf.fillRect(ox + 10, oy + 15 + bob, 4, 1, PALETTE.hayDark);
  } else if (spec.itemId === 'swap') {
    // Crisp pure-white & iron spatial swap talisman tag on upper back harness
    buf.fillRect(ox + 10, oy + 8 + bob, 5, 5, '#FFFFFF');
    buf.fillRect(ox + 11, oy + 9 + bob, 3, 3, PALETTE.ironDark);
    buf.set(ox + 12, oy + 10 + bob, '#FFFFFF');
  } else if (spec.itemId === 'glider') {
    if (gliderOpen) {
      // Crisp canvas & wood hang-glider floating cleanly OVERHEAD (y = 3..8) — zero face/ear overlap!
      const gy = 3 + Math.min(0, bob);
      buf.fillRect(ox + 5, gy, 24, 5, PALETTE.creamLight);
      buf.fillRect(ox + 7, gy + 1, 20, 3, PALETTE.creamMid);
      buf.fillRect(ox + 5, gy, 24, 1, PALETTE.woodLight);
      buf.fillRect(ox + 12, gy + 1, 1, 4, PALETTE.woodMid);
      buf.fillRect(ox + 21, gy + 1, 1, 4, PALETTE.woodMid);
      // Slim wood struts down to upper back harness
      buf.drawLine(ox + 13, gy + 5, ox + 13, oy + 12 + bob, PALETTE.woodDark);
      buf.drawLine(ox + 19, gy + 5, ox + 17, oy + 12 + bob, PALETTE.woodDark);
    } else {
      // Compact folded cloth pack neatly tucked along rear upper back
      buf.fillRect(ox + 8, oy + 9 + bob, 8, 3, PALETTE.creamMid);
      buf.fillRect(ox + 9, oy + 9 + bob, 6, 1, PALETTE.creamLight);
      buf.fillRect(ox + 8, oy + 11 + bob, 8, 1, PALETTE.woodLight);
    }
  } else if (spec.itemId === 'bumper') {
    // Slim curved iron cowcatcher plow mounted LOW ON THE CHEST beneath the snout —
    // pink snout, nostrils, smile & eye stay 100% unobstructed above it!
    const px = snoutX + 1;
    const py = snoutY + 4;
    buf.fillRect(px, py, 3, 7, PALETTE.ironMid);
    buf.fillRect(px + 2, py + 2, 2, 5, PALETTE.ironLight);
    buf.fillRect(px + 1, py + 6, 4, 2, PALETTE.ironDark);
    buf.set(px + 1, py + 1, PALETTE.creamMid);
  } else if (spec.itemId === 'magnet') {
    // Small U-magnet perched on a rear saddle bracket clearly BEHIND the ears!
    buf.fillRect(ox + 11, oy + 6 + bob, 6, 2, PALETTE.barnRedLight);
    buf.fillRect(ox + 11, oy + 10 + bob, 6, 2, PALETTE.barnRed);
    buf.fillRect(ox + 10, oy + 7 + bob, 2, 4, PALETTE.barnRed);
    buf.fillRect(ox + 17, oy + 6 + bob, 2, 2, PALETTE.ironLight);
    buf.fillRect(ox + 17, oy + 10 + bob, 2, 2, PALETTE.ironLight);
  } else if (spec.itemId === 'chili') {
    // Cute curved red chili pepper tucked cleanly at the rear saddle hip
    buf.fillRect(ox + 7, oy + 11 + bob, 6, 3, PALETTE.barnRedLight);
    buf.fillRect(ox + 6, oy + 12 + bob, 3, 2, PALETTE.flameOrange);
    buf.fillRect(ox + 13, oy + 10 + bob, 2, 2, PALETTE.grassBright);
    buf.set(ox + 9, oy + 11 + bob, PALETTE.flameYellow);
  } else if (spec.itemId === 'horn') {
    // Small brass farm bugle perched neatly on upper back behind ears
    buf.fillRect(ox + 9, oy + 8 + bob, 6, 2, PALETTE.bootYellow);
    buf.fillRect(ox + 15, oy + 6 + bob, 3, 6, PALETTE.bootYellowLight);
    buf.fillRect(ox + 17, oy + 7 + bob, 1, 4, PALETTE.woodDeep);
  } else if (spec.itemId === 'anchor') {
    // Neat compact iron anchor slung low on rear hip (torso & head stay pink!)
    buf.fillRect(ox + 8, oy + 14 + bob, 2, 8, PALETTE.ironMid);
    buf.fillRect(ox + 6, oy + 16 + bob, 6, 1, PALETTE.ironLight);
    buf.fillRect(ox + 5, oy + 21 + bob, 8, 2, PALETTE.ironDark);
    buf.fillRect(ox + 5, oy + 19 + bob, 2, 2, PALETTE.ironLight);
    buf.fillRect(ox + 11, oy + 19 + bob, 2, 2, PALETTE.ironLight);
  } else if (spec.itemId === 'balloon' && balloonActive) {
    // Cheerful glossy farm-red balloon floating HIGH OVERHEAD on a crisp 1px taut string!
    const by = 6 + (f % 4 < 2 ? 0 : 1);
    buf.drawLine(ox + 14, by + 4, ox + 14, oy + 12 + bob, PALETTE.creamMid);
    buf.fillEllipse(ox + 14, by, 5, 4, PALETTE.barnRedLight);
    buf.fillRect(ox + 12, by - 2, 2, 2, PALETTE.pigHighlight);
  }

  // Animated churning dirt mound ripple across lower hooves during active Burrow!
  if (burrowing) {
    const wave = f % 2;
    buf.fillRect(ox + 6, oy + 24, 21, 4, PALETTE.mudMid);
    buf.fillRect(ox + 8 + wave, oy + 22, 15, 3, PALETTE.mudLight);
    buf.fillRect(ox + 5, oy + 27, 23, 3, PALETTE.mudDark);
  }

  // Crisp 1px Style A dark outline around the entire pig & gear
  buf.applyOutline(PALETTE.outline);

  // Subtle crisp 1px player-color outer matte pixel rim (zero blur/glow) for instant pack readability!
  if (spec.rimHex) {
    applyOuterColorRim(buf, spec.rimHex);
  }

  // ---------------------------------------------------------------------------
  // 10) CRISP EXPRESSIVE FACE DETAILS (Drawn cleanly OVER outline pass!)
  // ---------------------------------------------------------------------------
  // Nostrils on pink snout
  buf.set(snoutX + 1, snoutY + 1, PALETTE.outline);
  buf.set(snoutX + 3, snoutY + 1, PALETTE.outline);

  // Rosy cheek pixel (deep flush when chiliHot)
  buf.set(headX + 1, headY + 2, chiliHot ? skinDeep : skinShadow);

  const eyeX = headX + 2;
  const eyeY = headY - 2;

  if (isDaze) {
    // Cute comical startled/dizzy blink on overpass bonk or tumble!
    if (f % 2 === 0) {
      buf.fillRect(eyeX - 1, eyeY, 3, 3, PALETTE.creamLight);
      buf.set(eyeX, eyeY + 1, PALETTE.outline);
    } else {
      buf.set(eyeX - 1, eyeY, PALETTE.outline);
      buf.set(eyeX + 1, eyeY, PALETTE.outline);
      buf.set(eyeX, eyeY + 1, PALETTE.outline);
      buf.set(eyeX - 1, eyeY + 2, PALETTE.outline);
      buf.set(eyeX + 1, eyeY + 2, PALETTE.outline);
    }
  } else if (spec.moveId === 'rocket') {
    // Sleek small aviator goggles pushed slightly onto brow so cute face still reads!
    buf.fillRect(eyeX - 1, eyeY - 1, 5, 3, PALETTE.outline);
    buf.fillRect(eyeX, eyeY, 3, 1, PALETTE.goggleBlueLight);
    buf.set(eyeX, eyeY, PALETTE.creamLight);
    buf.fillRect(eyeX - 4, eyeY, 3, 1, PALETTE.woodDeep);
  } else {
    // Expressive dark pig eye with warm cream specular sparkle
    buf.fillRect(eyeX, eyeY, 2, 2, PALETTE.outline);
    buf.set(eyeX, eyeY, PALETTE.creamLight);
    if (chiliHot) {
      // Cute determined furrowed brow pixel when overheated!
      buf.set(eyeX, eyeY - 1, PALETTE.outline);
      buf.set(eyeX + 1, eyeY - 1, skinDeep);
    }
  }

  // Crisp 1-2px rhythmic snout & ear steam specks right on the sprite while CHILI is red-hot!
  if (chiliHot) {
    const puffUp = f % 2 === 0 ? 0 : 1;
    // Tiny white steam puff popping from snout nostril
    buf.fillRect(snoutX + 4, snoutY - 1 - puffUp, 2, 2, '#F5EFE2');
    buf.set(snoutX + 5, snoutY - 2 - puffUp, PALETTE.flameOrange);
    // Tiny alternating steam wisp above front ear
    if (f % 4 < 2) {
      buf.fillRect(frontEarX + 1, frontEarY - 3, 2, 2, '#F5EFE2');
    } else {
      buf.set(frontEarX + 2, frontEarY - 4, '#F5EFE2');
      buf.set(frontEarX + 1, frontEarY - 3, PALETTE.flameYellow);
    }
  }

  // Cheeky pig smile pixel
  buf.set(snoutX, snoutY + 4, PALETTE.outline);

  return buf;
}

export function createRacerTexturePack(
  loadout: PigLoadout,
  accentHex: string,
  accentLightHex: string,
  accentDarkHex: string,
): RacerTexturePack {
  const rimHex = resolvePlayerRimHex(accentHex, accentLightHex);
  const bake = (frameIdx: number, extra: Partial<PigRenderSpec> = {}): Texture =>
    makeNearestTex(
      renderPigLoadoutBuffer({
        moveId: loadout.moveId,
        itemId: loadout.itemId,
        accentHex,
        accentLightHex,
        accentDarkHex,
        rimHex,
        frameIdx,
        ...extra,
      }),
    );

  const all8 = [0, 1, 2, 3, 4, 5, 6, 7] as const;

  const trotFrames = all8.map((f) => bake(f, { pose: 'trot' }));
  const gallopFrames = all8.map((f) => bake(f, { pose: 'gallop' }));
  const mudFrames = all8.map((f) => bake(f, { pose: 'mud' }));
  const airRiseFrames = [0, 2].map((f) => bake(f, { pose: 'air_rise' }));
  const airFallFrames = [0, 2].map((f) => bake(f, { pose: 'air_fall' }));
  const slideFrame = bake(0, { pose: 'slide' });
  const dazeFrames = [0, 1].map((f) => bake(f, { pose: 'daze' }));

  const gliderFrames =
    loadout.itemId === 'glider'
      ? [0, 2, 4, 6].map((f) => bake(f, { pose: 'air_rise', gliderOpen: true }))
      : [];
  const coilSnapFrames =
    loadout.itemId === 'coil'
      ? [0, 2].map((f) => bake(f, { pose: 'air_rise', coilSnapping: true }))
      : [];
  const burrowFrames =
    loadout.moveId === 'burrow'
      ? [0, 1, 2, 3].map((f) => bake(f, { pose: 'burrow', burrowing: true }))
      : [];
  const rollTuckFrames =
    loadout.moveId === 'roll'
      ? [0, 1, 2, 3].map((f) => bake(f, { pose: 'roll_tuck' }))
      : [];
  const poppedTrotFrames =
    loadout.itemId === 'balloon'
      ? all8.map((f) => bake(f, { pose: 'trot', balloonActive: false }))
      : [];
  const poppedGallopFrames =
    loadout.itemId === 'balloon'
      ? all8.map((f) => bake(f, { pose: 'gallop', balloonActive: false }))
      : [];

  const isChili = loadout.itemId === 'chili';
  const chiliTrotFrames = isChili
    ? all8.map((f) => bake(f, { pose: 'trot', chiliHot: true }))
    : [];
  const chiliGallopFrames = isChili
    ? all8.map((f) => bake(f, { pose: 'gallop', chiliHot: true }))
    : [];
  const chiliMudFrames = isChili
    ? all8.map((f) => bake(f, { pose: 'mud', chiliHot: true }))
    : [];
  const chiliAirRiseFrames = isChili
    ? [0, 2].map((f) => bake(f, { pose: 'air_rise', chiliHot: true }))
    : [];
  const chiliAirFallFrames = isChili
    ? [0, 2].map((f) => bake(f, { pose: 'air_fall', chiliHot: true }))
    : [];
  const chiliBurrowFrames =
    isChili && loadout.moveId === 'burrow'
      ? [0, 1, 2, 3].map((f) => bake(f, { pose: 'burrow', burrowing: true, chiliHot: true }))
      : [];
  const chiliRollTuckFrames =
    isChili && loadout.moveId === 'roll'
      ? [0, 1, 2, 3].map((f) => bake(f, { pose: 'roll_tuck', chiliHot: true }))
      : [];

  return {
    trotFrames,
    gallopFrames,
    mudFrames,
    airRiseFrames,
    airFallFrames,
    slideFrame,
    dazeFrames,
    gliderFrames,
    coilSnapFrames,
    burrowFrames,
    rollTuckFrames,
    poppedTrotFrames,
    poppedGallopFrames,
    chiliTrotFrames,
    chiliGallopFrames,
    chiliMudFrames,
    chiliAirRiseFrames,
    chiliAirFallFrames,
    chiliBurrowFrames,
    chiliRollTuckFrames,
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

/** Chunky sticky green slime glob splattered onto track by Slime item. */
function buildSlimePatchTexture(): Texture {
  const buf = new PixelBuffer(46, 12);
  buf.fillEllipse(23, 6, 20, 4, '#3D6B2A');
  buf.fillEllipse(23, 5, 16, 3, '#6DB83E');
  buf.fillRect(12, 4, 7, 1, '#A4E058');
  buf.fillRect(26, 4, 6, 1, '#A4E058');
  buf.fillEllipse(15, 3, 3, 2, '#6DB83E');
  buf.set(14, 2, '#A4E058');
  buf.fillEllipse(31, 4, 2, 2, '#6DB83E');
  buf.applyOutline(PALETTE.outline);
  return makeNearestTex(buf);
}

/** Round black pixel iron bomb with animated sparkling fuse (2 frames). */
function buildBombFrames(): Texture[] {
  return [0, 1].map((phase) => {
    const buf = new PixelBuffer(18, 18);
    buf.fillEllipse(9, 11, 5, 5, PALETTE.ironDark);
    buf.fillEllipse(8, 10, 3, 3, PALETTE.ironMid);
    buf.fillRect(6, 8, 2, 2, PALETTE.ironLight);
    // Fuse neck + wick
    buf.fillRect(8, 5, 3, 2, PALETTE.ironMid);
    buf.drawLine(9, 5, 12, 2, PALETTE.hayMid);
    // Animated spark star
    if (phase === 0) {
      buf.fillRect(11, 1, 3, 3, PALETTE.flameOrange);
      buf.set(12, 2, PALETTE.flameYellow);
    } else {
      buf.fillRect(12, 1, 3, 2, PALETTE.flameYellow);
      buf.set(13, 2, '#FFFFFF');
      buf.set(11, 3, PALETTE.flameOrange);
    }
    buf.applyOutline(PALETTE.outline);
    return makeNearestTex(buf);
  });
}

/** Crisp pixel bomb explosion burst frames (3 frames, zero blur/glow). */
function buildBombExplosionFrames(): Texture[] {
  return [0, 1, 2].map((phase) => {
    const buf = new PixelBuffer(44, 44);
    const c = 22;
    if (phase === 0) {
      buf.fillEllipse(c, c, 12, 12, PALETTE.flameOrange);
      buf.fillEllipse(c, c, 8, 8, PALETTE.flameYellow);
      buf.fillEllipse(c, c, 4, 4, '#FFFFFF');
    } else if (phase === 1) {
      buf.fillEllipse(c, c, 17, 17, PALETTE.barnRedLight);
      buf.fillEllipse(c - 5, c - 4, 7, 7, PALETTE.flameOrange);
      buf.fillEllipse(c + 5, c + 3, 7, 7, PALETTE.flameOrange);
      buf.fillEllipse(c, c, 10, 10, PALETTE.flameYellow);
      buf.fillEllipse(c, c, 5, 5, PALETTE.creamLight);
    } else {
      buf.fillEllipse(c - 8, c - 6, 6, 6, PALETTE.puddleMid);
      buf.fillEllipse(c + 7, c - 5, 5, 5, PALETTE.puddleLight);
      buf.fillEllipse(c - 5, c + 7, 5, 5, PALETTE.puddleMid);
      buf.fillEllipse(c + 8, c + 6, 6, 6, PALETTE.ironMid);
      buf.fillEllipse(c, c, 7, 7, PALETTE.flameOrange);
    }
    buf.applyOutline(PALETTE.outline);
    return makeNearestTex(buf);
  });
}

/** Physical wooden log chunk left behind by 1st-place Swap substitution. */
function buildDecoyLogTexture(): Texture {
  const buf = new PixelBuffer(22, 14);
  buf.fillRect(2, 2, 18, 10, PALETTE.woodMid);
  buf.fillRect(3, 3, 16, 2, PALETTE.woodHighlight);
  buf.fillRect(2, 9, 18, 3, PALETTE.woodDark);
  // Bark texture & cut wood rings on right face
  buf.fillRect(6, 5, 5, 1, PALETTE.woodDeep);
  buf.fillRect(10, 7, 4, 1, PALETTE.woodDeep);
  buf.fillEllipse(18, 7, 2, 4, PALETTE.creamMid);
  buf.set(18, 7, PALETTE.woodDark);
  buf.applyOutline(PALETTE.outline);
  return makeNearestTex(buf);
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
    slimePatch: buildSlimePatchTexture(),
    bombFrames: buildBombFrames(),
    bombExplosionFrames: buildBombExplosionFrames(),
    decoyLog: buildDecoyLogTexture(),
    thermalColumnFrames: buildThermalColumnFrames(),
    shockwaveRing: buildShockwaveRingTexture(),
    particles: {
      mud: buildChunkyParticle(PALETTE.mudDark, PALETTE.mudLight, PALETTE.outline, 5),
      dust: buildChunkyParticle(PALETTE.creamDark, PALETTE.creamLight, PALETTE.woodDark, 4),
      spark: buildChunkyParticle(PALETTE.flameOrange, PALETTE.flameYellow, PALETTE.outline, 4),
      smoke: buildChunkyParticle(PALETTE.puddleMid, PALETTE.puddleLight, PALETTE.ironDark, 5),
      steam: buildChunkyParticle('#F5EFE2', '#FFFFFF', '#585D66', 5),
      straw: buildChunkyParticle(PALETTE.hayMid, PALETTE.hayLight, PALETTE.woodDeep, 5),
      slime: buildChunkyParticle('#6DB83E', '#A4E058', '#241712', 5),
      ember: buildChunkyParticle(PALETTE.flameYellow, PALETTE.creamLight, PALETTE.flameOrange, 4),
      water: buildChunkyParticle(PALETTE.goggleBlue, PALETTE.creamLight, PALETTE.goggleBlueDark, 4),
      magnet: buildChunkyParticle(PALETTE.goggleBlueLight, PALETTE.creamLight, PALETTE.outline, 4),
      chili: buildChunkyParticle(PALETTE.barnRedLight, PALETTE.flameYellow, PALETTE.outline, 5),
    },
  };
}
