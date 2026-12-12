import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  RAISE_S, UNVEIL_S, UNVEIL_TALL, UnveilGate, WAVE_AT_S, pickUnveil, plateSurname, plateText, unveilBeat, unveilDecision, unveilLens, unveilPlate,
  type UnveilSigning,
} from '../src/game/signingUnveil';
import { SEAM_L, SEAM_R, SHIRT_H, SHIRT_W, drapeText, shirtCell, shirtStripesBlueRed, trimColour, unveilGround } from '../src/render/unveilStage';
import { isBlueRedPair } from '../src/core/noStripeClash';
import type { Kit, PlayerDef } from '../src/sim/types';

const stats = (v: number) => ({ pace: v, shooting: v, passing: v, dribbling: v, defending: v, keeping: v, stamina: 80 });
const man = (id: string, name: string, number: number, v: number, role: PlayerDef['role'] = 'FW'): PlayerDef => ({
  id, name, number, role, stats: stats(v), look: { skin: 1, hair: 2, hairColor: 1, beard: 0, boots: 0x222222 },
});
const sign = (p: PlayerDef, coins = 12500): UnveilSigning => ({ player: p, cost: { kind: 'fee', coins } });
const READY = { renderer: true, lost: false, busy: false };

describe('signing unveil: when it plays', () => {
  it('plays for a new signing, once, and never again for the same one', () => {
    const gate = new UnveilGate();
    const s = sign(man('c41', 'Femi Okafor', 11, 70));
    const first = unveilDecision(gate, 'Blocky United', [s], READY);
    expect(first.pick?.player.id).toBe('c41');
    // A redraw, a second tap, the same signing reported again: nothing.
    expect(unveilDecision(gate, 'Blocky United', [s], READY)).toEqual({ pick: null, skip: 'seen' });
    // The next signing (a new squad id) has its own.
    expect(unveilDecision(gate, 'Blocky United', [sign(man('c42', 'Ade Bello', 9, 60))], READY).pick?.player.id).toBe('c42');
    // Another club (a new save in the same visit) with a recycled id is another signing.
    expect(unveilDecision(gate, 'Harbour Town', [s], READY).pick?.player.id).toBe('c41');
  });

  it('several at once: only the best is shown, and all of them count as unveiled', () => {
    const gate = new UnveilGate();
    const list = [sign(man('c1', 'A One', 2, 55)), sign(man('c2', 'B Two', 7, 81)), sign(man('c3', 'C Three', 4, 64))];
    expect(pickUnveil(list)?.player.id).toBe('c2');
    expect(unveilDecision(gate, 'X', list, READY).pick?.player.id).toBe('c2');
    expect(unveilDecision(gate, 'X', [list[0]], READY).skip).toBe('seen');
    expect(pickUnveil([])).toBeNull();
  });

  it('no scene when it cannot run: the old flow carries on, and the signing is not owed one later', () => {
    const gate = new UnveilGate();
    expect(unveilDecision(gate, 'X', [sign(man('c5', 'N', 5, 60))], { ...READY, renderer: false }).skip).toBe('no-renderer');
    expect(unveilDecision(gate, 'X', [sign(man('c6', 'N', 6, 60))], { ...READY, lost: true }).skip).toBe('context-lost');
    expect(unveilDecision(gate, 'X', [sign(man('c7', 'N', 7, 60))], { ...READY, busy: true }).skip).toBe('busy');
    expect(unveilDecision(gate, 'X', [sign(man('c6', 'N', 6, 60))], READY).skip).toBe('seen');
    expect(gate.take('X', '')).toBe(false);
  });
});

describe('signing unveil: the plate', () => {
  it('says WELCOME 11 OKAFOR, OVR, position and fee, then SIGNED FOR the club', () => {
    const p = man('c9', 'Femi Okafor', 11, 78);
    const plate = unveilPlate(sign(p, 12500), 'Blocky United');
    expect(plate.line).toBe('WELCOME 11 OKAFOR');
    expect(plate.chips).toEqual(['OVR 78', 'FORWARD', 'FEE 12,500']);
    expect(plate.club).toBe('SIGNED FOR BLOCKY UNITED');
    expect(unveilPlate(sign(p, 0), 'Blocky United').chips[2]).toBe('FREE TRANSFER');
    expect(unveilPlate({ player: man('c9', 'Jo Keeper', 1, 70, 'GK'), cost: { kind: 'card', rarity: 'legend' } }, 'B').chips.slice(1)).toEqual(['GOALKEEPER', 'LEGEND CARD']);
  });

  it('capitals only, no hyphens, dashes, middle dots or emoji as separators', () => {
    const names = ['Jean-Luc Zając', "Seán O'Neil", 'Ødegaard', 'Li · Wei', 'Smith—Jones 🎉'];
    for (const n of names) {
      const plate = unveilPlate(sign(man('c1', n, 8, 60)), 'Real Blocky-Town · FC');
      for (const s of [plate.line, plate.club, ...plate.chips]) {
        expect(s).toBe(s.toUpperCase());
        expect(s).not.toMatch(/[-‐-―·•]/);
        expect(s).toMatch(/^[A-Z0-9 ',.&]+$/);
      }
    }
    expect(plateSurname('Jean-Luc Zając')).toBe('ZAJAC');
    expect(plateText('Real Blocky-Town · FC')).toBe('REAL BLOCKY TOWN FC');
  });
});

describe('signing unveil: the scene', () => {
  it('is about four seconds: shirt up first, the wave after, the plate in early', () => {
    expect(UNVEIL_S).toBeGreaterThanOrEqual(3.5);
    expect(UNVEIL_S).toBeLessThanOrEqual(4.5);
    const start = unveilBeat(0);
    const held = unveilBeat(RAISE_S + 0.1);
    const waving = unveilBeat(WAVE_AT_S + 0.6);
    expect(start.raise).toBe(0);
    expect(held.raise).toBe(1);
    expect(held.wave).toBe(0);
    expect(held.alz).toBeGreaterThan(1.1);
    expect(waving.wave).toBe(1);
    expect(waving.arz).toBeGreaterThan(2.4);
    expect(unveilBeat(1).plate).toBe(1);
  });

  it('keeps him whole and in the right part of the frame at 745x290, 852x393 and 1920x945', () => {
    for (const [w, h] of [[745, 290], [852, 393], [1920, 945]]) {
      for (const t of [0, 1.2, WAVE_AT_S + 0.5, UNVEIL_S]) {
        const l = unveilLens(t, w / h);
        const cam = new THREE.PerspectiveCamera(l.fov, w / h, 0.1, 90);
        cam.position.set(l.px, l.py, l.pz);
        cam.lookAt(l.tx, l.ty, l.tz);
        cam.updateMatrixWorld(true);
        // Boots, head, the waving hand above his head, both shoulders.
        for (const [x, y] of [[0, 0], [0, UNVEIL_TALL], [-0.4, UNVEIL_TALL + 0.2], [-0.5, 1.1], [0.5, 1.1]]) {
          const v = new THREE.Vector3(x, y, 0).project(cam);
          expect(Math.abs(v.y)).toBeLessThan(0.97);
          expect(Math.abs(v.x)).toBeLessThan(0.97);
        }
        // His middle is right of the plate (the plate is the left 46% of the frame at most: x under -0.08 in NDC).
        const mid = new THREE.Vector3(0, 1, 0).project(cam);
        expect(mid.x).toBeGreaterThan(0.12);
      }
    }
  });

  it('the shirt has a crest side, sleeves and a collar, and never stripes blue and red', () => {
    expect(shirtCell(Math.floor(SHIRT_W / 2), 0)).toBe(0);
    expect(shirtCell(Math.floor(SHIRT_W / 2), 10)).toBe(1);
    expect(shirtCell(1, 6)).toBe(2);
    expect(shirtCell(SHIRT_W - 2, 6)).toBe(2);
    expect(shirtCell(Math.floor(SEAM_L), 1)).toBe(1);
    expect(shirtCell(Math.floor(SEAM_R), 1)).toBe(1);
    expect(shirtCell(5, SHIRT_H - 1)).toBe(1);
    const blueRed: Kit = { shirt: 0x2f7be8, shirt2: 0xec4a3e, pattern: 'stripes', shorts: 0xffffff, socks: 0x2f7be8, gk: 0x111111 };
    expect(shirtStripesBlueRed(blueRed)).toBe(false);
    expect(shirtStripesBlueRed({ ...blueRed, pattern: 'hoops' })).toBe(false);
    expect(isBlueRedPair(blueRed.shirt, trimColour(blueRed))).toBe(false);
  });
});

describe('signing unveil: your home ground', () => {
  it('stands in your ground as built, and never in front of an empty park: a main stand for the day if there is none', () => {
    expect(unveilGround({ level: 3, parts: { main: 2, near: 2, lights: 1 } })).toEqual({ level: 3, parts: { main: 2, near: 2, lights: 1 } });
    expect(unveilGround({ level: 0, parts: {} })).toEqual({ level: 1 });
    expect(unveilGround({ level: 0 })).toEqual({ level: 1 });
    expect(unveilGround({ level: 9 }).level).toBe(5);
  });

  it("the fans' banner cheers the club in capitals, family-friendly, with no separators", () => {
    expect(drapeText({ name: 'Dev Rovers', short: 'DEV' })).toBe('WE LOVE DEV');
    expect(drapeText({ name: 'Blocky-Town · United', short: '' })).toMatch(/^WE LOVE [A-Z0-9 ]+$/);
  });
});
