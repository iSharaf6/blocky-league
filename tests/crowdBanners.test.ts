import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { PRESET_CLUBS, randomClubSeed } from '../src/meta/data';
import { BANNER_TEMPLATES, bannerTexts } from '../src/render/stadium';

/** A template as a pattern: NAME and SHORT stand for any club's name or short name. */
const patterns = BANNER_TEMPLATES.map((t) => new RegExp(`^${t.replace(/[!.]/g, '\\$&').replace(/NAME|SHORT/g, '.+')}$`));
const BANNED = /\b(DIE|DIES|DEATH|DEAD|KILL|KILLS|HATE|HATES|WAR|BLOOD|FIGHT|SCUM|RIP)\b/;

describe('crowd banners (render/stadium.ts bannerTexts)', () => {
  const clubs: [string, string | undefined][] = [
    ...PRESET_CLUBS.map((c) => [c.name, c.short] as [string, string]),
    ...Array.from({ length: 30 }, (_, i) => {
      const s = randomClubSeed(new Rng(100 + i), i % 6);
      return [s.name, s.short] as [string, string];
    }),
    // Player-made clubs: any name, long or short, with or without a short name.
    ['Lavender Lightning', 'LVL'], ['Real Blocky Athletic Club of the North', 'RBA'], ['FC', undefined], ['Ü', 'Ü'],
    ['Stonehaven United', 'STO'], ['A', ''],
  ];

  it.each(clubs)('every banner for %s is a family-friendly cheer from the approved list', (name, short) => {
    for (const text of bannerTexts(name, short, 'Duckpond Wanderers', 'DUC')) {
      expect(patterns.some((p) => p.test(text)), text).toBe(true);
      expect(BANNED.test(text), text).toBe(false);
      expect(text.length).toBeLessThanOrEqual(22);
    }
  });
});
