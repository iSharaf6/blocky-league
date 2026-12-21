/**
 * SHORT SCENES (the owner: "please make more cutscenes": the team talk, a forfeit, a player sold, going up, going
 * down, a new stand, the cup): three to six seconds each, one story beat with a wind-up, a hit and a funny finish.
 *
 * This folder is the timing, the words and who does what when, with no drawing in it, so the tests can check them:
 * core.ts the rules every scene shares (the setting, once per event, easing, camera cuts), scripts.ts each scene's
 * clock and cues, talk.ts the team talk's choice and its reward. render/sceneStage.ts draws them, ui/scenes.ts runs
 * them. Presentation only: whatever a scene is about has already happened, and been saved, before it starts.
 */

/** SCENES in Settings: the whole scene, just its big moment, or none. */
export type SceneMode = 'on' | 'short' | 'off';
export const SCENE_MODES: readonly SceneMode[] = ['on', 'short', 'off'];

export type SceneKind = 'talk' | 'forfeit' | 'sold' | 'parade' | 'relegation' | 'stand' | 'cupwon' | 'finallost';

/** The setting as saved (a save from before it: ON). */
export function sceneMode(v: unknown): SceneMode {
  return v === 'short' || v === 'off' ? v : 'on';
}

/** The next one round, as a tap on the settings row does. */
export function nextSceneMode(v: unknown): SceneMode {
  return SCENE_MODES[(SCENE_MODES.indexOf(sceneMode(v)) + 1) % SCENE_MODES.length];
}

/** A sound (or a buzz in the hand) at a moment of a scene: ui/scenes.ts knows what each one is. */
export type CueId =
  | 'whistle' | 'boo' | 'groan' | 'gasp' | 'cheer' | 'roar' | 'applause' | 'clap1' | 'thud' | 'flop' | 'whoosh' | 'whip' | 'coin' | 'coins' | 'horn'
  | 'splash' | 'snip' | 'clunk' | 'squeak' | 'clang' | 'post' | 'pop' | 'fanfare' | 'trophy' | 'hope' | 'laugh' | 'kick';

export interface Cue {
  at: number;
  id: CueId;
}

/** One length of a scene: how long it runs, where in the full scene it starts, and what is heard. */
export interface SceneCut {
  /** Seconds on screen. */
  seconds: number;
  /** The second of the full scene it opens on (SHORT opens just before the big moment). */
  from: number;
}

export interface SceneScript {
  /** SceneKind, or the id of a scene from game/scenes/more*.ts. */
  kind: string;
  full: SceneCut;
  short: SceneCut;
  cues: readonly Cue[];
  /** The hits: the picture is held for HOLD_S on each, so it lands. */
  holds?: readonly number[];
}

/** How long a hit is held (s). */
export const HOLD_S = 0.075;

/** A scene's clock: it stops for HOLD_S on every hit, never misses one, and never runs past `end`. */
export class SceneClock {
  t: number;
  private hold = 0;

  constructor(from: number, readonly end: number, private readonly holds: readonly number[] = []) {
    // (A hair before, so a cue on the first frame is still a cue.)
    this.t = from - 1e-4;
  }

  /** Move on by `dt`; returns where it was. */
  step(dt: number): number {
    const was = this.t;
    if (this.hold > 0) {
      const spent = Math.min(this.hold, dt);
      this.hold -= spent;
      dt -= spent;
    }
    const next = this.t + dt;
    const hit = this.holds.find((h) => h > was && h <= next);
    if (hit !== undefined) {
      this.t = hit;
      this.hold = HOLD_S - Math.min(HOLD_S, next - hit);
    } else this.t = Math.min(this.end, next);
    return was;
  }

  get done(): boolean {
    return this.t >= this.end;
  }
}

/** How a scene plays in this mode (null: not at all). `quick`: the short cut whatever the setting (a second sale in a row). */
export function cutFor(s: SceneScript, mode: SceneMode, quick = false): SceneCut | null {
  if (mode === 'off') return null;
  return mode === 'short' || quick ? s.short : s.full;
}

/**
 * Once per event: a key that says which event it was (the club, the season, the part, the player) is taken once and
 * never plays again, however often its screen is drawn.
 */
export class SceneGate {
  private readonly seen = new Set<string>();

  take(key: string): boolean {
    if (!key || this.seen.has(key)) return false;
    this.seen.add(key);
    return true;
  }
}

export type SceneSkip = 'off' | 'seen' | 'no-renderer' | 'context-lost' | 'busy';

/**
 * Does it play? The event is marked as had whatever the answer (a scene missed for a lost graphics context is not owed
 * later), except when scenes are switched off: nothing was missed then.
 */
export function sceneDecision(gate: SceneGate, key: string, mode: SceneMode, now: { renderer: boolean; lost: boolean; busy: boolean }): SceneSkip | null {
  if (mode === 'off') return 'off';
  if (!gate.take(key)) return 'seen';
  if (!now.renderer) return 'no-renderer';
  if (now.lost) return 'context-lost';
  if (now.busy) return 'busy';
  return null;
}

/** The cues between two moments of a scene (`from` excluded, `to` included). */
export function cuesIn(cues: readonly Cue[], from: number, to: number): Cue[] {
  return cues.filter((c) => c.at > from && c.at <= to);
}

// ------------------------------------------------------------------ easing

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
/** 0 before `a`, 1 after `b`, straight between. */
export const ramp = (a: number, b: number, t: number): number => clamp01((t - a) / (b - a));
/** ...and eased at both ends. */
export const smooth = (a: number, b: number, t: number): number => {
  const k = ramp(a, b, t);
  return k * k * (3 - 2 * k);
};
/** Fast in, easing to a stop. */
export const easeOut = (a: number, b: number, t: number): number => 1 - (1 - ramp(a, b, t)) ** 3;
/** Slow in, fast out: a fall. */
export const easeIn = (a: number, b: number, t: number): number => ramp(a, b, t) ** 2;
/** Past the mark and back on to it. */
export const overshoot = (a: number, b: number, t: number, s = 1.7): number => {
  const k = ramp(a, b, t) - 1;
  return t <= a ? 0 : 1 + (s + 1) * k * k * k + s * k * k;
};
/** A drop that bounces twice and lies still. */
export const bounce = (a: number, b: number, t: number): number => {
  let k = ramp(a, b, t);
  if (k < 1 / 2.75) return 7.5625 * k * k;
  if (k < 2 / 2.75) return 7.5625 * (k -= 1.5 / 2.75) * k + 0.75;
  if (k < 2.5 / 2.75) return 7.5625 * (k -= 2.25 / 2.75) * k + 0.9375;
  return Math.min(1, 7.5625 * (k -= 2.625 / 2.75) * k + 0.984375);
};
/** Up and back down over `d` seconds from `at` (0 outside). */
export const bump = (at: number, d: number, t: number): number => (t <= at || t >= at + d ? 0 : Math.sin(((t - at) / d) * Math.PI));
/** A knock that rings and dies: the camera's, a hit sign's. */
export const ring = (at: number, t: number, hz = 11, fade = 7): number => (t < at ? 0 : Math.sin((t - at) * hz * Math.PI * 2) * Math.exp(-(t - at) * fade));
