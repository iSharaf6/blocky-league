/**
 * The phone apps are played online. The owner: "make sure the game forces u to play online so ads can run". So in the
 * iPhone, iPad and Android apps no match kicks off without a connection (platform/online.ts canStart), and CONNECT TO
 * PLAY (ui/connect.ts) says so and carries on by itself once there is one. Never in a browser and never on a portal.
 *
 * Is there one? `navigator.onLine` knows airplane mode and no signal, at once. It does not know a WiFi that leads
 * nowhere, or mobile data switched off for this one game in the phone's settings, and iOS has been known to leave it at
 * "offline" after the connection came back. So the app also asks for an empty page (Google's, and Apple's only when that
 * one fails), as phones themselves do. Any answer is a connection. Nothing about the player is sent.
 *
 * A match being played is never stopped: the rule is read at a kick-off only. An ad that did not load, or one that is
 * blocked, is not "offline": the player is connected, and plays.
 */
import { inNativeApp } from './native';

/** One answer is a connection for this long (ms): the hub and full time ask again after it. */
export const REACH_FRESH_MS = 60_000;
/** One request is given this long (ms), and a first "no" is asked again after a moment before it counts. */
export const REACH_WAIT_MS = 5000;
export const REACH_AGAIN_MS = 1500;
/** With no connection, how often to look for one (ms), while the game is in front. */
export const REACH_LOOK_MS = 4000;

let answer: boolean | null = null;
let answeredAt = -Infinity;
let running: Promise<boolean> | null = null;
let looking: ReturnType<typeof setTimeout> | null = null;
let last: boolean | null = null;
let wired = false;
/** Goes up when the phone reports a change: an answer from before it is out of date. */
let epoch = 0;
const subs = new Set<(up: boolean) => void>();

/** This build is only played online: the phone apps. */
export function netRule(): boolean {
  // (The literal check: a portal build carries none of this.)
  if (import.meta.env.VITE_PORTAL && import.meta.env.VITE_PORTAL !== 'none') return false;
  return inNativeApp();
}

const deviceSays = (): boolean => typeof navigator === 'undefined' || navigator.onLine !== false;

/** Is there a connection, as far as is known right now? (Always yes where the rule is not in force.) */
export function netUp(): boolean {
  if (!netRule()) return true;
  wire();
  return answer ?? deviceSays();
}

/** `fn(up)` whenever the connection comes or goes. Returns the unsubscribe. */
export function onNet(fn: (up: boolean) => void): () => void {
  if (netRule()) wire();
  subs.add(fn);
  return () => void subs.delete(fn);
}

/** Ask now. `now` false: only when the last yes is a minute old. */
export function checkNet(now = false): Promise<boolean> {
  if (!netRule()) return Promise.resolve(true);
  wire();
  if (!now && answer === true && Date.now() - answeredAt < REACH_FRESH_MS) return Promise.resolve(true);
  return running ??= ask().finally(() => {
    running = null;
    look();
  });
}

async function ask(): Promise<boolean> {
  for (;;) {
    const from = epoch;
    let up = await reach();
    // (A lift, a tunnel, a phone waking up: one "no" is asked again before it stops anybody.)
    if (!up && last !== false && deviceSays()) {
      await new Promise((r) => setTimeout(r, REACH_AGAIN_MS));
      up = await reach();
    }
    // The phone changed networks while it was asked: that answer was about the old one.
    if (from !== epoch) continue;
    answer = up;
    answeredAt = Date.now();
    tell();
    return up;
  }
}

async function reach(): Promise<boolean> {
  if (import.meta.env.VITE_PORTAL && import.meta.env.VITE_PORTAL !== 'none') return true;
  for (const url of ['https://www.gstatic.com/generate_204', 'https://captive.apple.com/hotspot-detect.html']) {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), REACH_WAIT_MS);
    try {
      await fetch(url, { mode: 'no-cors', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: stop.signal });
      return true;
    } catch {
      // No answer from this one: the next.
    } finally {
      clearTimeout(timer);
    }
  }
  return false;
}

function tell(): void {
  const up = answer ?? deviceSays();
  if (up === last) return;
  last = up;
  for (const fn of [...subs]) {
    try {
      fn(up);
    } catch {
      // One listener's error must not stop the others.
    }
  }
}

/** With no connection, look for one every few seconds while the game is in front. */
function look(): void {
  if (looking) clearTimeout(looking);
  looking = null;
  if ((answer ?? deviceSays()) || (typeof document !== 'undefined' && document.hidden)) return;
  looking = setTimeout(() => void checkNet(true), REACH_LOOK_MS);
}

function changed(): void {
  epoch++;
  answer = null;
  tell();
  // (It says there is a network: is there anything behind it?)
  if (deviceSays()) void checkNet(true);
  else look();
}

function wire(): void {
  if (wired || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  wired = true;
  last = deviceSays();
  window.addEventListener('online', changed);
  window.addEventListener('offline', changed);
  if (typeof document !== 'undefined') {
    document.addEventListener?.('visibilitychange', () => {
      if (!document.hidden) void checkNet(true);
    });
  }
  look();
}

export function _resetReachForTests(): void {
  if (looking) clearTimeout(looking);
  answer = last = looking = running = null;
  answeredAt = -Infinity;
  wired = false;
  epoch = 0;
  subs.clear();
}
