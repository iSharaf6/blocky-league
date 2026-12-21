/**
 * The phone round the game (the iPhone / iPad and Android apps only): leaving and coming back, Low Power Mode, heat,
 * memory warnings, Android's back button. The owner, on his iPhone: "low power mode is broken when used, when u turn it
 * off its still very choppy", "a lot of audio craches when i quit the app and come back", "game craches when i leave app
 * and join back". What each of those was, and what answers it:
 *
 * - LEAVING. A web page only hears `visibilitychange` once iOS has already taken the sound away. The shell says so
 *   earlier (`appStateChange`, as the app stops being active): the match pauses, everything is saved and the sound fades
 *   out while there is still time (audio/sfx.ts), and it comes back on a fresh audio graph.
 * - KILLED WHILE AWAY. iOS takes the page's process back when memory is short; the shell loads it again
 *   (ios/App/App/GameCenterPlugin.swift PageWatch), which looked like a crash: splash, title, TAP TO PLAY. A visit that
 *   starts soon after the last one ended goes straight back to where it was (quickReturn): the saved match, paused.
 * - LOW POWER MODE. iOS holds every web view at 30 frames a second in it, and no app can lift that. So the game settles
 *   there instead of fighting it (a lighter picture that never misses a frame: World.setSaver), says so once, and when
 *   it is switched off goes back to full at once. If the web view stays at 30 all the same, PaceWatch has the shell
 *   put it back on screen, which starts its clock again (`kick`).
 *
 * Portal and web builds never load any of this: watchDevice is behind the literal VITE_PORTAL check.
 */
import { inNativeApp } from './native';

/** iOS thermalState: 0 nominal, 1 fair, 2 serious (the system is slowing the phone down), 3 critical. */
export type Thermal = 0 | 1 | 2 | 3;
export interface PowerState {
  lowPower: boolean;
  thermal: Thermal;
}
export const FULL_POWER: Readonly<PowerState> = { lowPower: false, thermal: 0 };

/** What the shell sent, made safe (an older shell, a missing field: full power). */
export function readPower(v: unknown): PowerState {
  const o = (typeof v === 'object' && v ? v : {}) as { lowPower?: unknown; thermal?: unknown };
  const t = typeof o.thermal === 'number' && Number.isFinite(o.thermal) ? Math.max(0, Math.min(3, Math.round(o.thermal))) : 0;
  return { lowPower: o.lowPower === true, thermal: t as Thermal };
}

/** The lighter picture: in Low Power Mode, and while the phone is hot enough for the system to slow it down. */
export function saverWanted(p: PowerState): boolean {
  return p.lowPower || p.thermal >= 2;
}

// ------------------------------------------------------------------ leaving and coming back

/**
 * One "left" and one "back" per trip, whatever order the shell and the page say them in (resigning active, the
 * background, `visibilitychange` and `pagehide` all come for one swipe home).
 */
export class Trip {
  private leftAt: number | null = null;

  get away(): boolean {
    return this.leftAt !== null;
  }

  /** True the first time only. */
  leave(now: number): boolean {
    if (this.leftAt !== null) return false;
    this.leftAt = now;
    return true;
  }

  /** How long the trip was (ms), or null when the app never left. */
  back(now: number): number | null {
    if (this.leftAt === null) return null;
    const ms = Math.max(0, now - this.leftAt);
    this.leftAt = null;
    return ms;
  }
}

/** A visit that starts this soon after the last one ended carries straight on (ms). */
export const QUICK_RETURN_MS = 30 * 60_000;
export const LAST_SEEN_KEY = 'blocky-league-last-seen';

/** Skip the splash and the title: the last visit ended a moment ago, or a match is waiting to be finished. */
export function quickReturn(lastSeen: string | null, now: number, matchWaiting: boolean): boolean {
  if (matchWaiting) return true;
  const at = Number(lastSeen);
  return !!lastSeen && Number.isFinite(at) && at <= now && now - at < QUICK_RETURN_MS;
}

// ------------------------------------------------------------------ the web view's own pace

/** Under this (Hz) with nothing holding it back, the web view is still on Low Power Mode's clock. */
const STUCK_HZ = 40;
/** For this long (s) before anything is done about it, and at most this many times per switch-off. */
const STUCK_S = 3;
const KICKS = 2;
/** This long (s) at a proper pace and it is over: one quick frame alone says nothing. */
const FINE_S = 0.8;

/**
 * After Low Power Mode goes off (or the phone cools), the web view should be back at the screen's own pace within a
 * second. `frame` answers true when it is not and the shell should put the view back on screen. Only asked for after
 * a switch-off: a phone that is slow for its own reasons is never kicked.
 */
export class PaceWatch {
  private left = 0;
  private slow = 0;
  private fine = 0;

  /** The saver has just gone off. */
  arm(): void {
    this.left = KICKS;
    this.slow = this.fine = 0;
  }

  disarm(): void {
    this.left = 0;
  }

  /** `hz`: the display's pace as measured (World.governor); `calm`: nothing live is on screen, so a blink goes unseen. */
  frame(dt: number, hz: number, calm: boolean): boolean {
    if (this.left <= 0 || !(hz > 0) || dt > 0.25) return false;
    if (hz >= STUCK_HZ) {
      this.fine += dt;
      if (this.fine >= FINE_S) this.left = 0;
      return false;
    }
    this.fine = 0;
    this.slow += dt;
    if (this.slow < STUCK_S || !calm) return false;
    this.slow = 0;
    this.left--;
    return true;
  }
}

// ------------------------------------------------------------------ frames actually dropping

/** Under this many frames a second of live play (averaged over STRAIN_TAU s) the phone is not keeping up. */
export const STRAIN_FPS = 26;
const STRAIN_TAU = 1.5;
/** For this long (s) before the lighter picture goes on, and this long of keeping up before it may come off. */
const STRAIN_S = 1.5;
const EASE_S = 45;

/**
 * Low Power Mode is not the only thing that slows a phone down: heat, iOS's own Adaptive Power, a busy app behind the
 * game, an old battery. None of them has to say so. So the frames themselves are watched, and the lighter picture
 * (World.lite) goes on when they drop, whatever the reason. It stays for a good while: on and off again would be worse.
 */
export class StrainWatch {
  on = false;
  private ms = 1000 / 60;
  private bad = 0;
  private good = 0;

  /** One frame of live play took `dt` s. */
  frame(dt: number): boolean {
    // (One long hitch is not a pace: it counts as one slow frame, no more.)
    const d = Math.min(0.12, Math.max(0, dt));
    this.ms += (d * 1000 - this.ms) * (1 - Math.exp(-d / STRAIN_TAU));
    if (1000 / this.ms < STRAIN_FPS) {
      this.bad += d;
      this.good = 0;
      if (this.bad >= STRAIN_S) this.on = true;
    } else {
      this.bad = 0;
      this.good += d;
      if (this.good >= EASE_S) this.on = false;
    }
    return this.on;
  }
}

// ------------------------------------------------------------------ the frame rate off the pitch

/** Two frames of a 60 Hz screen, less a little for jitter (ms). */
const HALF_RATE_MS = 27;
/** The menus in the lighter mode: about twenty a second (ms). */
const MENU_LITE_MS = 45;
/** A paused match is a still picture: drawn again a few times a second, for a screen turned or a setting changed (ms). */
const STILL_MS = 180;

/**
 * The menus draw their live pitch every other frame, and a paused match (`still`) hardly at all: nobody is steering anything, and it halves
 * the heat and battery of the screens players leave open. (The buttons are the page's own and stay at full speed.)
 */
export function skipFrame(sinceLastMs: number, live: boolean, still = false, lite = false): boolean {
  return !live && sinceLastMs >= 0 && sinceLastMs < (still ? STILL_MS : lite ? MENU_LITE_MS : HALF_RATE_MS);
}

// ------------------------------------------------------------------ the shell

export interface DeviceHooks {
  /** The app is no longer in front: pause, save, quiet. */
  leave(): void;
  /** It is again, after `ms` away. */
  back(ms: number): void;
  power(p: PowerState): void;
  /** The system is short of memory: let go of what can be made again. */
  memory(): void;
  /** Android's back button or gesture. */
  backButton(): void;
}

interface DeviceStateNative {
  get(): Promise<unknown>;
  kick(): Promise<void>;
  addListener(name: 'power' | 'memory', fn: (v: unknown) => void): Promise<{ remove(): Promise<void> }>;
}

let kickView: (() => void) | null = null;

/** Have the shell put the web view back on screen, so its frame clock starts afresh (PaceWatch). */
export function kickWebView(): void {
  kickView?.();
}

/** Leave Android's app as its home button does (back on the hub). A no-op elsewhere. */
export async function minimizeApp(): Promise<void> {
  if ((import.meta.env.VITE_PORTAL && import.meta.env.VITE_PORTAL !== 'none') || !inNativeApp()) return;
  try {
    const { App } = await import('@capacitor/app');
    await App.minimizeApp();
  } catch {
    /* (iOS has no such call: its home gesture is the system's.) */
  }
}

/** Listen to the shell. Quiet when there is none, and each half works without the other (an older shell). */
export async function watchDevice(hooks: DeviceHooks): Promise<void> {
  if ((import.meta.env.VITE_PORTAL && import.meta.env.VITE_PORTAL !== 'none') || !inNativeApp()) return;
  const trip = new Trip();
  const leave = (): void => {
    if (trip.leave(Date.now())) hooks.leave();
  };
  const back = (): void => {
    const ms = trip.back(Date.now());
    if (ms !== null) hooks.back(ms);
  };
  try {
    const { App } = await import('@capacitor/app');
    await App.addListener('appStateChange', (s) => (s.isActive ? back() : leave()));
    await App.addListener('pause', leave);
    await App.addListener('backButton', () => hooks.backButton());
  } catch {
    /* no lifecycle events: the page's own visibility events still pause and save */
  }
  try {
    const core = await import('@capacitor/core');
    // (Used straight off the registration, never through a promise: a plugin proxy answers `then` too.)
    const d = core.registerPlugin<DeviceStateNative>('DeviceState');
    kickView = () => void d.kick().catch(() => {});
    await d.addListener('power', (v) => hooks.power(readPower(v)));
    await d.addListener('memory', () => hooks.memory());
    hooks.power(readPower(await d.get()));
  } catch {
    /* an older shell: full power is assumed */
  }
}
