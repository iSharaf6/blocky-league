import type { Device } from '../core/input';

/**
 * Our kick-off, when the keys are not getting through (players on CrazyGames: "the game is bugging and i cant kickoff.
 * up 4-1 dont want to forfeit", "it wont let me pass the ball at halftime"). On a portal the game sits in a frame and
 * an ad is drawn by the host page, which keeps the keyboard when it ends: SPACE then scrolls the host page instead of
 * kicking off. Three safety nets (game/matchSession.ts):
 *  - whenever live play resumes the game asks for the keyboard back (core/input.ts reclaimKeyboard; LiveEdge here);
 *  - while our kick-off waits, a click or tap on the pitch kicks off too (a click also gives the frame the keyboard);
 *  - the prompt asks louder (kickPrompt): CLICK OR PRESS SPACE, pulsing bigger, at once when the page has no keyboard
 *    focus, and after KICK_NUDGE_S of waiting whatever the reason.
 */

/** Our kick-off has waited this long (s) with nothing reaching the game: the prompt pulses bigger. */
export const KICK_NUDGE_S = 12;

export interface KickPrompt {
  /** The words before the key cap: PRESS, TAP, or CLICK OR PRESS. */
  verb: string;
  /** Pulse bigger (Hud.setKickoff `nudge`). */
  nudge: boolean;
}

/**
 * The kick-off prompt's verb and size for the device in hand, how long (s) our kick-off has waited with no input, and
 * whether the page has the keyboard. Touch says TAP; a pad says PRESS (its buttons never need the keyboard); keys say
 * CLICK OR PRESS once the nudge is on, since a click is what gives a frame the keyboard back.
 */
export function kickPrompt(device: Device, waitedS: number, focused: boolean): KickPrompt {
  const long = waitedS >= KICK_NUDGE_S;
  if (device === 'touch') return { verb: 'TAP', nudge: long };
  if (device === 'gamepad') return { verb: 'PRESS', nudge: long };
  const nudge = long || !focused;
  return { verb: nudge ? 'CLICK OR PRESS' : 'PRESS', nudge };
}

/** Does this page have the keyboard? (True where the browser can't say: never a false alarm.) */
export function pageHasFocus(): boolean {
  try {
    return typeof document === 'undefined' || typeof document.hasFocus !== 'function' || document.hasFocus();
  } catch {
    return true;
  }
}

/** True on the frame play becomes live (the session then takes the keyboard back), false otherwise. */
export class LiveEdge {
  private was = false;

  rose(live: boolean): boolean {
    const r = live && !this.was;
    this.was = live;
    return r;
  }
}
