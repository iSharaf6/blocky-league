/**
 * A goal explosion and a trail run through once before kick-off, never drawn, so every prop either of them can ask for
 * is built by then (the fx kit makes a shape's pool the first time it is wanted, and mid-match that is a hitch).
 *
 * The show is played to its end in small steps, since some props only come with a landing or a last act, and the trail
 * is run long enough, on the grass and through the air, that a piece it throws only now and then has been thrown.
 */
import type * as THREE from 'three';
import { goalFxColors, trailColors } from '../cosmetics';
import { goalShow } from './goals';
import { TrailState, type FxKit } from './kit';
import { emitTrail } from './trails';

const SHOW_STEP_S = 1 / 20;
const TRAIL_STEPS = 48;
const TRAIL_STEP_S = 0.1;

export function rehearseLooks(kit: FxKit, camera: THREE.Camera, goalFx: string | undefined, trail: string | undefined): void {
  const show = goalShow(goalFx);
  if (show) {
    kit.play(show.run, show.dur, 0, -60, 0, 1, 0, 1, goalFxColors(goalFx, [0xffffff]), 0);
    for (let t = 0; t < show.dur + 0.5; t += SHOW_STEP_S) kit.update(SHOW_STEP_S, camera);
  }
  const st = new TrailState();
  const cols = trailColors(trail);
  for (let i = 0; i < TRAIL_STEPS; i++) {
    const air = i >= TRAIL_STEPS / 2;
    emitTrail(kit, st, trail, cols, i * 0.8, air ? 4 : 0, 0, 1, 0, 8, TRAIL_STEP_S, 1, air);
    kit.update(TRAIL_STEP_S, camera);
  }
  kit.clear();
}
