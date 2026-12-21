import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FxKit } from '../src/render/fx/kit';
import { drawOnce } from '../src/render/warm';

/** A renderer that only notes what it was asked to draw, and how. */
function fake(fail = false) {
  const seen: { drawn: string[]; lamps: string[]; scissor: number[]; test: boolean }[] = [];
  let box = new THREE.Vector4(1, 2, 3, 4);
  let test = false;
  let waited = 0;
  const r = {
    getScissor: (v: THREE.Vector4) => v.copy(box),
    getScissorTest: () => test,
    setScissor: (x: number | THREE.Vector4, y = 0, w = 0, h = 0) => { box = typeof x === 'number' ? new THREE.Vector4(x, y, w, h) : x.clone(); },
    setScissorTest: (on: boolean) => { test = on; },
    // (Reading the pixel back holds the page until the chip has finished: only after the picture is drawn.)
    getContext: () => ({ RGBA: 6408, UNSIGNED_BYTE: 5121, readPixels: () => { waited = seen.length; } }),
    render: (scene: THREE.Scene) => {
      const drawn: string[] = [], lamps: string[] = [];
      scene.traverseVisible((o) => {
        if ((o as THREE.Light).isLight) lamps.push(o.name);
        else if ((o as THREE.Mesh).isMesh && !o.frustumCulled && (o as THREE.InstancedMesh).count !== 0) drawn.push(o.name);
      });
      seen.push({ drawn, lamps, scissor: box.toArray(), test });
      if (fail) throw new Error('context lost');
    },
  };
  return { r: r as unknown as THREE.WebGLRenderer, seen, state: () => ({ box: box.toArray(), test }), waited: () => waited };
}

function stage() {
  const scene = new THREE.Scene();
  const mesh = (name: string) => Object.assign(new THREE.Mesh(), { name });
  const shown = mesh('shown'), hidden = mesh('hidden'), inside = mesh('inside');
  const group = new THREE.Group();
  group.visible = false;
  const lamp = Object.assign(new THREE.DirectionalLight(), { name: 'lamp off with its group' });
  group.add(inside, lamp);
  hidden.visible = false;
  const pool = Object.assign(new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 5), { name: 'pool' });
  pool.count = 0;
  const sun = Object.assign(new THREE.DirectionalLight(), { name: 'sun' });
  scene.add(shown, hidden, group, pool, sun);
  const all = [shown, hidden, inside, group, lamp, pool, sun];
  return { scene, pool, state: () => all.map((o) => [o.visible, o.frustumCulled, (o as THREE.InstancedMesh).count]) };
}

describe('everything drawn once before a match', () => {
  it('draws the hidden things too, in one pixel, with the same lamps lit', () => {
    const { r, seen, waited } = fake();
    drawOnce(r, stage().scene, new THREE.PerspectiveCamera());
    // (And the page waits for the chip, after the drawing: or a phone's first scene froze in the middle.)
    expect(waited()).toBe(1);
    expect(seen).toEqual([{ drawn: ['shown', 'hidden', 'inside', 'pool'], lamps: ['sun'], scissor: [0, 0, 1, 1], test: true }]);
  });

  it('puts everything back as it was, even when the graphics are lost half way', () => {
    for (const fail of [false, true]) {
      const { r, state } = fake(fail);
      const s = stage();
      const before = [s.state(), state()];
      try { drawOnce(r, s.scene, new THREE.PerspectiveCamera()); } catch { /* (as World.warmShaders does) */ }
      expect([s.state(), state()]).toEqual(before);
    }
  });

  it('has every look of the goal effects there to draw, before any of them is played', () => {
    const kit = new FxKit();
    kit.prepare();
    const looks = new Set<string>();
    kit.group.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) looks.add(`${m.transparent}/${m.blending}`); });
    expect(looks).toEqual(new Set([`false/${THREE.NormalBlending}`, `true/${THREE.NormalBlending}`, `true/${THREE.AdditiveBlending}`]));
    kit.dispose();
  });
});
