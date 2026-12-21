import { describe, expect, it } from 'vitest';
import { STAMP_KEY, keepOn, restoreFrom, type Disk } from '../src/platform/disk';

/** localStorage as Android's web view has it: what is set answers at once, `commit` is what reaches the file. */
function lazyStore() {
  let live = new Map<string, string>();
  let onDisk = new Map<string, string>();
  return {
    get length() { return live.size; },
    key: (i: number) => [...live.keys()][i] ?? null,
    getItem: (k: string) => live.get(k) ?? null,
    setItem: (k: string, v: string) => void live.set(k, v),
    removeItem: (k: string) => void live.delete(k),
    commit() { onDisk = new Map(live); },
    /** The process is killed and started again. */
    die() { live = new Map(onDisk); },
    all: () => Object.fromEntries(live),
  };
}
function file(): Disk & { text: string | null; full: boolean } {
  return {
    text: null,
    full: false,
    read() { return this.text; },
    write(t: string) {
      if (this.full) return false;
      this.text = t;
      return true;
    },
  };
}

describe('the Android app\'s save survives being killed before Chromium wrote it', () => {
  it('puts the lost minutes back, deletions included', () => {
    const s = lazyStore();
    const d = file();
    s.setItem('save', 'week 3');
    s.setItem('match', 'half time');
    s.commit();
    s.setItem('save', 'week 4');
    s.removeItem('match');
    expect(keepOn(d, s, 1000)).toBe(true);
    s.die();
    expect(s.getItem('save')).toBe('week 3');
    expect(restoreFrom(d, s)).toBe(true);
    expect(s.all()).toEqual({ save: 'week 4', [STAMP_KEY]: '1000' });
    // Once is enough.
    expect(restoreFrom(d, s)).toBe(false);
  });

  it('never puts an older file over a newer store', () => {
    const s = lazyStore();
    const d = file();
    s.setItem('save', 'week 4');
    keepOn(d, s, 1000);
    // (Written since, and the file could not be: a full phone.)
    d.full = true;
    s.setItem('save', 'week 5');
    expect(keepOn(d, s, 2000)).toBe(false);
    s.commit();
    s.die();
    expect(restoreFrom(d, s)).toBe(false);
    expect(s.getItem('save')).toBe('week 5');
  });

  it('a clock set back does not make the newest copy look old', () => {
    const s = lazyStore();
    const d = file();
    s.setItem('save', 'a');
    keepOn(d, s, 9_000_000);
    s.commit();
    s.setItem('save', 'b');
    keepOn(d, s, 1000);
    s.die();
    expect(restoreFrom(d, s)).toBe(true);
    expect(s.getItem('save')).toBe('b');
  });

  it('a first launch, an empty or a broken file changes nothing', () => {
    for (const text of [null, '', '{', '[]', '{"stamp":5}', '{"stamp":"5","all":{}}', '{"stamp":5,"all":{"save":7}}']) {
      const s = lazyStore();
      s.setItem('save', 'mine');
      const d = file();
      d.text = text;
      expect(restoreFrom(d, s), String(text)).toBe(false);
      expect(s.all()).toEqual({ save: 'mine' });
    }
  });
});
