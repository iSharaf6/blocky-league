import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { makeTeam, PRESET_CLUBS } from '../src/meta/data';
import { BodyBones, JOINTS } from '../src/render/bodyBones';
import { Footballer, isSharedCharMaterial } from '../src/render/characters';
import { PF } from '../src/game/replay';
import { MatchView, apartOnTheMark } from '../src/render/matchView';

const team = makeTeam(PRESET_CLUBS[0]);
type Inner = { parts: THREE.Mesh[]; fused: { mesh: THREE.SkinnedMesh }[]; shades: THREE.Mesh | null };
const inner = (f: Footballer): Inner => f as unknown as Inner;

/** Bend him any old way. */
function bend(f: Footballer, k: number): void {
  const r = f.rig;
  f.group.position.set(12 + k, 0, -7);
  f.group.rotation.y = 0.7 * k;
  r.body.position.y += 0.2;
  r.body.rotation.set(0.3, -0.4, 0.2 * k);
  r.torso.rotation.set(0.1, 0.5, -0.3);
  r.torso.scale.y = 0.9;
  r.armL.rotation.set(1.1, 0.2, 2);
  r.legR.rotation.set(-0.6, 0, 0.9);
  r.head.rotation.y = 0.8;
}

describe('a footballer drawn as one piece', () => {
  it('has every vertex, in the same place, that his separate parts have', () => {
    const bones = new BodyBones(3);
    for (const slot of [0, 2]) {
      const f = new Footballer(team.players[slot + 4], team.kit, false);
      f.fuse(bones, slot);
      bend(f, slot + 1);
      f.group.updateMatrixWorld(true);
      bones.skeleton.update();
      const at = (geo: THREE.BufferGeometry, m: (i: number) => THREE.Matrix4) => {
        const p = geo.getAttribute('position');
        return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m(i)));
      };
      const apart = inner(f).parts.filter((m) => m !== inner(f).shades).flatMap((m) => at(m.geometry, () => m.matrixWorld));
      const one = inner(f).fused.flatMap(({ mesh }) => {
        const joint = mesh.geometry.getAttribute('skinIndex');
        return at(mesh.geometry, (i) => new THREE.Matrix4().fromArray(bones.skeleton.boneMatrices as Float32Array, joint.getX(i) * 16));
      });
      expect(one.length).toBe(apart.length);
      const key = (v: THREE.Vector3) => v.toArray().map((x) => x.toFixed(3).replace('-0.000', '0.000')).join();
      expect(one.map(key).sort()).toEqual(apart.map(key).sort());
      for (const v of one) expect(inner(f).fused[0].mesh.boundingSphere!.clone().applyMatrix4(f.group.matrixWorld).containsPoint(v)).toBe(true);
    }
    expect(bones.skeleton.bones.length).toBe(3 * JOINTS);
  });

  it('is never drawn twice: one piece, or part by part while he is see-through', () => {
    const f = new Footballer(team.players[5], team.kit, false);
    f.fuse(new BodyBones(1), 0);
    const camera = new THREE.Layers();
    const drawn = () => ({
      parts: inner(f).parts.filter((m) => m !== inner(f).shades && m.layers.test(camera)).length,
      one: inner(f).fused.filter((x) => x.mesh.visible).length,
    });
    expect(drawn()).toEqual({ parts: 0, one: inner(f).fused.length });
    f.setOpacity(0.4);
    expect(drawn()).toEqual({ parts: inner(f).parts.length, one: 0 });
    f.setOpacity(1);
    expect(drawn()).toEqual({ parts: 0, one: inner(f).fused.length });
    f.setFlash(true);
    expect(isSharedCharMaterial(inner(f).fused[0].mesh.material as THREE.Material)).toBe(false);
    f.setFlash(false);
    expect(isSharedCharMaterial(inner(f).fused[0].mesh.material as THREE.Material)).toBe(true);
    f.setCastShadow(false);
    expect(inner(f).fused.every((x) => !x.mesh.castShadow)).toBe(true);
  });
});

describe('the shadows on MEDIUM', () => {
  it('stay on the same six men while nobody moves (they flickered for whoever stood by the ball)', () => {
    // Everyone within a stride of the ball, where a man already casting counts as nearer than the ball itself.
    const players = Array.from({ length: 22 }, () => ({
      castsShadow: false, opacity: 1, group: { visible: true }, setCastShadow(on: boolean) { this.castsShadow = on; },
    }));
    const frame = new Float32Array(400);
    players.forEach((_, i) => { frame[i * PF] = 0.1 * i; });
    const view = {
      shadowBudget: 6, players, frame, charK: 1, budgetD: new Float32Array(23), blobs: { setMatrixAt: () => {}, instanceMatrix: {} },
      q: new THREE.Quaternion(), m4: new THREE.Matrix4(), v3: new THREE.Vector3(), s3: new THREE.Vector3(),
    };
    const step = () => (MatchView.prototype as unknown as { updateShadowBudget(this: unknown): void }).updateShadowBudget.call(view);
    step();
    const first = players.map((p) => p.castsShadow);
    expect(first.filter(Boolean).length).toBe(6);
    for (let i = 0; i < 10; i++) {
      step();
      expect(players.map((p) => p.castsShadow)).toEqual(first);
    }
  });
});

describe('two men on one mark at a kick-off', () => {
  it('are drawn a step apart, in their own half and outside the circle, and nobody else is moved', () => {
    const frame = new Float32Array(400);
    // (A 4-3-3 without the ball: its holding midfielder and its striker both 11.5 m out. Everyone else well apart.)
    for (let i = 0; i < 22; i++) { frame[i * PF] = (i < 11 ? -1 : 1) * (15 + i); frame[i * PF + 1] = 3 * (i % 11) - 15; }
    for (const i of [5, 9]) { frame[i * PF] = -11.5; frame[i * PF + 1] = 0; }
    for (const i of [16, 20]) { frame[i * PF] = 11.5; frame[i * PF + 1] = 0; }
    const off = new Float32Array(22);
    apartOnTheMark(frame, off);
    expect([...off].map((x, i) => (x ? i : -1)).filter((i) => i >= 0)).toEqual([5, 9, 16, 20]);
    const x = (i: number) => frame[i * PF] + off[i];
    for (const [deep, up] of [[5, 9], [16, 20]]) {
      expect(Math.abs(x(deep) - x(up))).toBeGreaterThan(2);
      expect(Math.abs(x(deep))).toBeGreaterThan(Math.abs(x(up)));
      expect(Math.sign(x(up))).toBe(Math.sign(frame[up * PF]));
      expect(Math.abs(x(up))).toBeGreaterThan(9.15);
    }
  });
});
