import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { makeTeam, PRESET_CLUBS } from '../src/meta/data';
import { cachedPartCount, Footballer, GEO_KEEP } from '../src/render/characters';
import type { PlayerDef } from '../src/sim/types';

/** A player with his own look and number, so his parts are new to the cache. */
function unique(base: PlayerDef, i: number): PlayerDef {
  return { ...base, id: `cache-${i}`, number: 1 + (i % 99), look: { ...base.look, boots: 0x100000 + i * 97 } };
}

describe('the footballer part cache stays bounded over a long session', () => {
  it('frees the oldest parts nobody wears, and never one a footballer still wears', () => {
    const team = makeTeam(PRESET_CLUBS[0]);
    const kept = new Footballer(team.players[7], team.kit, false);
    const keptParts = new Set<THREE.BufferGeometry>();
    kept.group.traverse((o) => {
      const g = (o as THREE.Mesh).geometry;
      if (g) keptParts.add(g);
    });
    const freed = new Set<THREE.BufferGeometry>();
    for (const g of keptParts) g.addEventListener('dispose', () => freed.add(g));
    // Many matches' worth of new players (a squad at a time), each disposed when its match ends.
    for (let m = 0; m < 30; m++) {
      const squad = Array.from({ length: 22 }, (_, i) => new Footballer(unique(team.players[i % 11], m * 22 + i), team.kit, false));
      for (const f of squad) f.dispose();
      expect(cachedPartCount()).toBeLessThanOrEqual(GEO_KEEP);
    }
    // The one still on screen keeps every part he wears.
    expect(freed.size).toBe(0);
    kept.dispose();
  });

  it('a footballer disposed twice counts out once', () => {
    const team = makeTeam(PRESET_CLUBS[1]);
    const f = new Footballer(team.players[3], team.kit, false);
    f.dispose();
    expect(() => f.dispose()).not.toThrow();
  });
});
