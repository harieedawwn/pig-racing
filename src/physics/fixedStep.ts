import Matter from 'matter-js';

/**
 * Deterministic fixed 60Hz timestep physics harness for Matter.js.
 * Prepared in Milestone 1 so 60Hz mobile screens and 144Hz desktop monitors
 * execute identical simulation steps in Milestone 2+.
 */
export const FIXED_DT_MS = 1000 / 60;
const MAX_FRAME_DELTA_MS = 100;

export class FixedPhysicsWorld {
  public readonly engine: Matter.Engine;
  private accumulatorMs = 0;

  constructor() {
    this.engine = Matter.Engine.create({
      gravity: { x: 0, y: 1, scale: 0.001 },
    });
  }

  public advance(
    frameDeltaMs: number,
    onBeforeStep?: (dtMs: number) => void,
    onAfterStep?: (dtMs: number) => void,
  ): number {
    const clampedDelta = Math.min(Math.max(frameDeltaMs, 0), MAX_FRAME_DELTA_MS);
    this.accumulatorMs += clampedDelta;

    let steps = 0;
    while (this.accumulatorMs >= FIXED_DT_MS) {
      if (onBeforeStep) {
        onBeforeStep(FIXED_DT_MS);
      }
      Matter.Engine.update(this.engine, FIXED_DT_MS);
      if (onAfterStep) {
        onAfterStep(FIXED_DT_MS);
      }
      this.accumulatorMs -= FIXED_DT_MS;
      steps++;
    }
    return steps;
  }

  public reset(): void {
    Matter.World.clear(this.engine.world, false);
    Matter.Engine.clear(this.engine);
    this.accumulatorMs = 0;
  }
}
