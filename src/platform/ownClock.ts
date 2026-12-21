/**
 * The match at the screen's own 60 pictures a second on an iPhone in Low Power Mode, or a hot one.
 *
 * iOS slows a web page's refresh to 30 there, and with it requestAnimationFrame and every canvas the page shows. Measured
 * on an iPhone 15 in Low Power Mode, on battery, by looking at the screen's layers at each of its refreshes: 30 new
 * pictures a second from an ordinary canvas, 61 from one whose drawing was handed over with transferControlToOffscreen
 * (such a canvas shows each picture when it is drawn, not when the page next refreshes). So the app draws on one of
 * those, and while the page is held back a display link in the shell keeps the time (GameCenterPlugin.swift, pace).
 * The page's own things, the score bug and the buttons, still refresh 30 times a second then.
 *
 * The same clock takes a match past 60 on the iPhones whose screens go to 120 (matchRate): a web page stays near 60 there.
 */

import type { PowerState } from './device';

export type Surface = HTMLCanvasElement | OffscreenCanvas;

/**
 * What the game draws on: `canvas`'s drawing handed over where the web view can (iOS 17 and later draw 3D on one), else
 * `canvas` itself. Tried on a throwaway first: a canvas can only be handed over once, and not back.
 */
export function drawingSurface(canvas: HTMLCanvasElement): Surface {
  try {
    if (typeof OffscreenCanvas === 'undefined' || typeof canvas.transferControlToOffscreen !== 'function') return canvas;
    const trial = new OffscreenCanvas(1, 1).getContext('webgl2');
    if (!trial) return canvas;
    trial.getExtension('WEBGL_lose_context')?.loseContext();
    return canvas.transferControlToOffscreen();
  } catch {
    return canvas;
  }
}

/** No beat for this long (ms), and the page's own refresh draws again. */
const SILENT_MS = 150;
/** The shell's clock and the page's may part by this much (ms) before they are set together again. */
const DRIFT_MS = 34;

/**
 * Pictures a second for a match by the app's own clock; 0 leaves them to the page, which does 60 on a phone at ease.
 * 60 where iOS holds the page to 30. All a faster screen has (120) while the phone is at ease and has kept it up
 * (TopRate). Nothing past what iOS wants of a phone as hot as it says one gets.
 */
export function matchRate(p: PowerState, topped: boolean): number {
  if (p.thermal >= 3) return 0;
  if (p.lowPower || p.thermal >= 2) return 60;
  return p.hz > 60 && !topped ? p.hz : 0;
}

/** Under this share of a fast screen's pictures, over TOP_S seconds of play, the match goes back to an even 60. */
const TOP_SHARE = 0.85;
const TOP_S = 3;

/** Whether the phone keeps up with a screen faster than 60: an even 60 looks better than an uneven 90. */
export class TopRate {
  /** It did not, in this match. */
  topped = false;
  private n = 0;
  private t = 0;

  /** A new match: it may try again. */
  reset(): void {
    this.topped = false;
    this.n = this.t = 0;
  }

  /** A picture of live play, `dt` s after the last, at `hz` asked for. */
  frame(dt: number, hz: number): void {
    if (hz <= 60 || this.topped || !(dt > 0) || dt > 0.25) return;
    this.n++;
    this.t += dt;
    if (this.t < TOP_S) return;
    if (this.n / this.t < hz * TOP_SHARE) this.topped = true;
    this.n = this.t = 0;
  }
}

/** `ask`: has the shell beat that many times a second, or (0) stop. */
export class OwnClock {
  /** The beats asked for, a second (0: none). */
  hz = 0;
  private beatAt = -Infinity;
  private offset: number | null = null;
  private lastNow = -Infinity;

  constructor(private readonly ask: (hz: number) => void) {}

  /** Whether the game should be keeping its own time now. Asks the shell only when that changes. */
  want(hz: number): void {
    if (hz === this.hz) return;
    this.hz = hz;
    this.beatAt = -Infinity;
    this.offset = null;
    this.ask(hz);
  }

  /** The beats are coming, so the page's own refresh has nothing to draw. */
  beating(now: number): boolean {
    return this.hz > 0 && now - this.beatAt < SILENT_MS;
  }

  /**
   * A beat for the picture due at `due` (ms, the shell's clock), heard at `now` (ms, the page's). The time to draw it for
   * on the page's clock, evenly spaced however unevenly the beats were heard; null: nobody wants it (a beat of before the
   * page was loaded again).
   */
  beat(due: number, now: number): number | null {
    if (this.hz <= 0) {
      this.ask(0);
      return null;
    }
    this.beatAt = now;
    if (this.offset === null || Math.abs(due + this.offset - now) > DRIFT_MS) this.offset = now - due;
    this.lastNow = Math.max(this.lastNow, due + this.offset);
    return this.lastNow;
  }
}
