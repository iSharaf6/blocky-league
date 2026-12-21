/**
 * A save that is on the disk when it says so (the Android app). Chromium's localStorage answers at once but writes the
 * file later, and rations it, most of all for a page that stores a lot, which a match checkpoint every two seconds
 * does. Swipe the app away after a match, or let Android take it back, and the last minutes may never have been
 * written (seen on an emulator: killed three seconds after leaving, it came back as if it had never been left). So
 * everything in localStorage is also kept in one file of the app's own, written whole and at once by the shell
 * (DeviceStatePlugin.java Disk), and put back at launch when that file is the newer of the two.
 *
 * Which is newer: both carry the same stamp, set just before the file is written. localStorage loses its latest writes
 * together, the stamp with them, so an older stamp there means the file knows more.
 *
 * Imported first by main.ts: the save is read as the game's modules load. iOS has no such file; portal and web builds
 * fold all of this away.
 */
import { inNativeApp } from './native';

export interface Disk {
  /** The text last written, or null / '' when there is none. Synchronous. */
  read(): string | null;
  /** True once it is on the disk. */
  write(text: string): boolean;
}
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

export const STAMP_KEY = 'blocky-league-disk';

function appDisk(): Disk | null {
  if ((import.meta.env.VITE_PORTAL && import.meta.env.VITE_PORTAL !== 'none') || !inNativeApp()) return null;
  const d = (window as unknown as { BlockyDisk?: Disk }).BlockyDisk;
  return d && typeof d.read === 'function' && typeof d.write === 'function' ? d : null;
}

function keysOf(store: Store): string[] {
  const out: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k !== null) out.push(k);
  }
  return out;
}

/** Everything in `store`, on the disk, now. */
export function keepOn(disk: Disk, store: Store, now: number): boolean {
  try {
    // (Never behind the stamp already there: a clock set back must not make the next launch prefer an older copy.)
    const stamp = Math.max(now, (Number(store.getItem(STAMP_KEY)) || 0) + 1);
    store.setItem(STAMP_KEY, String(stamp));
    const all: Record<string, string> = {};
    for (const k of keysOf(store)) all[k] = store.getItem(k) ?? '';
    return disk.write(JSON.stringify({ stamp, all }));
  } catch {
    return false;
  }
}

/** At launch: put the file's copy back when it is newer than what localStorage kept. True when it did. */
export function restoreFrom(disk: Disk, store: Store): boolean {
  try {
    const text = disk.read();
    if (!text) return false;
    const { stamp, all } = JSON.parse(text) as { stamp?: unknown; all?: unknown };
    if (typeof stamp !== 'number' || typeof all !== 'object' || !all) return false;
    const entries = Object.entries(all as Record<string, unknown>);
    if (entries.some(([, v]) => typeof v !== 'string')) return false;
    if (stamp <= (Number(store.getItem(STAMP_KEY)) || 0)) return false;
    // (What was deleted since goes too: a match that was finished must not come back from the older copy.)
    for (const k of keysOf(store)) if (!Object.hasOwn(all as object, k)) store.removeItem(k);
    // (The stamp last: stopped half way, the next launch does it again.)
    for (const [k, v] of entries) if (k !== STAMP_KEY) store.setItem(k, v as string);
    store.setItem(STAMP_KEY, String(stamp));
    return true;
  } catch {
    return false;
  }
}

/** Keep everything now (leaving the app, a result banked). A no-op outside the Android app. */
export function keepSafe(): void {
  const d = appDisk();
  if (d) keepOn(d, localStorage, Date.now());
}

const atLaunch = appDisk();
if (atLaunch) restoreFrom(atLaunch, localStorage);
