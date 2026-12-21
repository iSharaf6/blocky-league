import { describe, expect, it } from 'vitest';
import { GoalNet } from '../src/render/goalNet';
import { webNetUV } from '../src/render/stadiumStyle';
import { Ball, type BallHit } from '../src/sim/ball';
import { BALL_R, GOAL_DEPTH, GOAL_H, GOAL_W, HALF_L } from '../src/sim/constants';

type V3 = [number, number, number];
const at = (net: GoalNet) => net.mesh.geometry.getAttribute('position').array as Float32Array;
const HW = GOAL_W / 2;
const DRAWN = BALL_R * 1.25;

/** The longest a strand (never a diagonal) of the drawn net has got, against how it hangs. */
function stretch(net: GoalNet, rest: Float32Array): number {
  const idx = net.mesh.geometry.getIndex()!.array, uv = net.mesh.geometry.getAttribute('uv'), p = at(net);
  const len = (a: Float32Array, i: number, j: number) => Math.hypot(a[i * 3] - a[j * 3], a[i * 3 + 1] - a[j * 3 + 1], a[i * 3 + 2] - a[j * 3 + 2]);
  let most = 0;
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) {
    const i = idx[t + k], j = idx[t + ((k + 1) % 3)];
    if (Math.abs(uv.getX(i) - uv.getX(j)) > 1e-4 && Math.abs(uv.getY(i) - uv.getY(j)) > 1e-4) continue;
    most = Math.max(most, len(p, i, j) / len(rest, i, j));
  }
  return most;
}

/** How far the furthest strand is from where it hangs (m). */
function moved(net: GoalNet, rest: Float32Array, only?: (x: number, y: number, z: number) => boolean): number {
  const p = at(net);
  let m = 0;
  for (let i = 0; i < p.length; i += 3) {
    if (only && !only(rest[i], rest[i + 1], rest[i + 2])) continue;
    m = Math.max(m, Math.hypot(p[i] - rest[i], p[i + 1] - rest[i + 1], p[i + 2] - rest[i + 2]));
  }
  return m;
}

/** How far the drawn net is past the drawn ball's middle, straight out of the panel facing `axis` (m). */
function past(net: GoalNet, b: Ball, axis: 0 | 1 | 2, dir: number): number {
  const p = at(net), n = net.mesh.geometry.getAttribute('normal');
  const c = [b.pos.x + net.give.x, b.pos.y + net.give.y, b.pos.z + net.give.z];
  const [u, v] = [0, 1, 2].filter((a) => a !== axis);
  let near = 9, d = 9;
  for (let i = 0; i < p.length; i += 3) {
    if (n.array[i + axis] === 0 || (axis === 2 && n.array[i + 2] * c[2] < 0)) continue;
    const q = Math.hypot(p[i + u] - c[u], p[i + v] - c[v]);
    if (q < d) { d = q; near = (p[i + axis] - c[axis]) * dir; }
  }
  return near;
}

interface Shot { from: V3; vel: V3; fps?: number; s?: number; sign?: number; low?: boolean; each?: (net: GoalNet, b: Ball, t: number, rest: Float32Array) => void }
/** The sim's own ball, struck, and drawn at `fps` as a match draws it (from the goal line's middle, x into the goal). */
function shoot({ from, vel, fps = 60, s = 1, sign = 1, low = false, each }: Shot) {
  const net = new GoalNet(sign, null, undefined, undefined, low);
  const rest = at(net).slice(), b = new Ball(), hits: BallHit[] = [];
  Object.assign(b.pos, { x: sign * (HALF_L + from[0]), y: from[1], z: from[2] });
  Object.assign(b.vel, { x: sign * vel[0], y: vel[1], z: vel[2] });
  net.track(b.pos.x, b.pos.y, b.pos.z, b.vel.x, b.vel.y, b.vel.z, 0, true);
  let acc = 0;
  for (let f = 1; f <= s * fps; f++) {
    acc += 1 / fps;
    while (acc > 1 / 60 - 1e-9) { b.step(1 / 60, hits); acc -= 1 / 60; }
    net.track(b.pos.x, b.pos.y, b.pos.z, b.vel.x, b.vel.y, b.vel.z, 1 / fps);
    net.update(1 / fps);
    each?.(net, b, f / fps, rest);
  }
  return { net, rest, b, hits };
}
const DRIVE = { from: [-6, 1.1, 0.4] as V3, vel: [28, 2.4, 1.5] as V3 };

describe('the goal net is cloth', () => {
  it.each([-1, 1])('a hard shot at goal %s goes on into the net, which is always round the far side of the ball, and is handed back', (sign) => {
    let deep = 0, least = 9, most = 0;
    const { net, hits, b } = shoot({ ...DRIVE, sign, s: 3.2, each: (n, ball, _t, rest) => {
      deep = Math.max(deep, (ball.pos.x + n.give.x) * sign - (HALF_L + GOAL_DEPTH - BALL_R));
      least = Math.min(least, past(n, ball, 0, sign));
      most = Math.max(most, moved(n, rest));
    } });
    expect(hits.some((h) => h.kind === 'net')).toBe(true);
    expect(deep).toBeGreaterThan(0.35);
    expect(deep).toBeLessThan(1.2);
    expect(least).toBeGreaterThan(DRAWN * 0.7);
    expect(most).toBeGreaterThan(0.4);
    expect(most).toBeLessThan(1.1);
    // (Back where the sim has it, for whoever fetches it.)
    expect(Math.hypot(net.give.x, net.give.y, net.give.z)).toBeLessThan(0.03);
    expect(b.inGoal).toBe(sign);
  });

  it('is one net: a shot into the back pulls the roof and the sides with it', () => {
    let roof = 0, side = 0;
    shoot({ from: [-6, 1.5, 2.4], vel: [27, 2.6, 0.6], s: 0.8, each: (n, _b, _t, rest) => {
      roof = Math.max(roof, moved(n, rest, (x, y, z) => y > GOAL_H - 0.2 && x < HALF_L + GOAL_DEPTH - 0.1 && Math.abs(z) < HW - 0.1));
      side = Math.max(side, moved(n, rest, (x, y, z) => z > HW - 0.05 && x < HALF_L + GOAL_DEPTH - 0.1 && y < GOAL_H - 0.1));
    } });
    expect(roof).toBeGreaterThan(0.05);
    expect(side).toBeGreaterThan(0.04);
  });

  it.each([[30, 40], [30, 28], [60, 40], [120, 40], [20, 45]])('at %i pictures a second a shot of %i m/s is never missed, nor let through', (fps, pace) => {
    let deep = 0, least = 9;
    shoot({ from: [-7, 0.9, -0.8], vel: [pace, 1.4, 0], fps, s: 1, each: (n, b) => {
      deep = Math.max(deep, n.give.x);
      least = Math.min(least, past(n, b, 0, 1));
    } });
    expect(deep).toBeGreaterThan(0.35);
    expect(least).toBeGreaterThan(DRAWN * 0.6);
  });

  it('the harder it is hit the further it goes: a slow roll only nudges the bottom', () => {
    const deepest = (vel: V3, from: V3) => {
      let m = 0, high = 0;
      shoot({ from, vel, s: 1.4, each: (n, _b, _t, rest) => { m = Math.max(m, moved(n, rest)); high = Math.max(high, moved(n, rest, (_x, y) => y > 1.6)); } });
      return [m, high];
    };
    const [roll, rollHigh] = deepest([4.4, 0, 0], [0.6, BALL_R, 0.3]);
    const [firm] = deepest([14, 1, 0], [-3, 0.9, 0.3]);
    const [hard] = deepest([32, 1.2, 0], [-6, 0.9, 0.3]);
    expect(roll).toBeGreaterThan(0.015);
    expect(roll).toBeLessThan(0.16);
    expect(rollHigh).toBeLessThan(0.03);
    expect(firm).toBeGreaterThan(roll * 1.8);
    expect(hard).toBeGreaterThan(firm * 1.15);
  });

  it('a tap in rolls on into the net, though the sim stops it dead on the line', () => {
    for (const sign of [-1, 1]) for (const fps of [30, 60, 120]) {
      let nudge = 0, back = 0, last = -9;
      const { b, net } = shoot({ from: [-1.5, BALL_R, -0.6], vel: [9, 0, 0.4], s: 3, fps, sign, each: (n, ball, t, rest) => {
        nudge = Math.max(nudge, moved(n, rest));
        const x = (ball.pos.x + n.give.x) * sign - HALF_L;
        if (t > 0.1 && t < 0.4) back = Math.max(back, last - x);
        last = x;
      } });
      expect(Math.abs(b.pos.x) - HALF_L).toBeLessThan(0.7);
      expect(last).toBeGreaterThan(GOAL_DEPTH - BALL_R - 0.05);
      expect(last).toBeLessThan(GOAL_DEPTH + 0.05);
      expect(back).toBeLessThan(0.01);
      expect(nudge).toBeGreaterThan(0.05);
      expect(nudge).toBeLessThan(0.4);
      net.track(0, BALL_R, 0, 0, 0, 0, 1 / 60, true);
      net.update(1 / 60);
      expect(Math.abs(net.give.x)).toBe(0);
    }
  });

  it('a shot into the side netting from outside dents it inwards', () => {
    let into = 0, out = 0;
    const { b } = shoot({ from: [-6, 0.8, 7.1], vel: [21, 1.4, -8.6], s: 0.7, each: (n, _b, _t, rest) => {
      const p = at(n);
      for (let i = 0; i < p.length; i += 3) if (rest[i + 2] > HW - 0.01 && rest[i] < HALF_L + GOAL_DEPTH - 0.1 && rest[i + 1] < GOAL_H - 0.1) {
        into = Math.max(into, rest[i + 2] - p[i + 2]);
      }
      if (Math.abs(b0(n)) > 0) out = 1;
    } });
    expect(b.inGoal).toBe(0);
    expect(into).toBeGreaterThan(0.12);
    expect(into).toBeLessThan(0.8);
    expect(out).toBe(1);
  });
  const b0 = (n: GoalNet) => n.give.z;

  it('a man in the net pushes it out, it follows him back, and through him it lets go', () => {
    const net = new GoalNet(1), rest = at(net).slice();
    const push = (lx: number) => {
      const side = net.man(0, HALF_L + lx, 0.5);
      if (side >= 0) for (const [y, r] of [[1.75, 0.36], [1.1, 0.33], [0.6, 0.3]]) net.sphere(HALF_L + lx, y, 0.5, r, side);
      net.update(1 / 60);
      return moved(net, rest);
    };
    for (let f = 0; f < 20; f++) push(1);
    expect(net.awake).toBe(false);
    let m = 0;
    for (let f = 0; f < 30; f++) m = push(1.5 + f * 0.03);
    expect(m).toBeGreaterThan(0.35);
    expect(net.awake).toBe(true);
    for (let f = 0; f < 15; f++) m = push(2.37 - f * 0.06);
    expect(m).toBeLessThan(0.3);
    // (Right through the back of it, as a celebration may take him.)
    let most = 0;
    for (let f = 0; f < 60; f++) most = Math.max(most, push(1.5 + f * 0.1));
    expect(most).toBeLessThan(1.4);
    for (let f = 0; f < 240; f++) push(9);
    expect(moved(net, rest)).toBeLessThan(0.01);
  });

  it('a shot off a post sends a quick shiver through it, and a save beside one does not need to', () => {
    let m = 0;
    const { hits } = shoot({ from: [-5, 1.1, HW + 0.02], vel: [27, 1, 0], s: 0.5, each: (n, _b, _t, rest) => { m = Math.max(m, moved(n, rest)); } });
    expect(hits.some((h) => h.kind === 'post')).toBe(true);
    expect(m).toBeGreaterThan(0.05);
    expect(m).toBeLessThan(0.4);
  });

  it('stays tied to the frame and pegged to the grass, stretches only so far, and never goes through the turf', () => {
    for (const shot of [DRIVE, { from: [-6, 1.4, 2.4] as V3, vel: [30, 4.4, 3.4] as V3 }, { from: [-4, 0.22, 1] as V3, vel: [38, 0, 2] as V3 }, { from: [-6, 2, 0.4] as V3, vel: [30, 3.2, 0] as V3 }]) {
      const tied = new GoalNet(1), rest0 = at(tied).slice();
      const pins: number[] = [], bars: number[] = [];
      for (let i = 0; i < rest0.length; i += 3) {
        const lx = rest0[i] - HALF_L, y = rest0[i + 1], z = Math.abs(rest0[i + 2]);
        if (lx < 0.05) pins.push(i);
        else if ((y > GOAL_H && (lx > GOAL_DEPTH - 0.01 || z > HW)) || (z > HW && lx > GOAL_DEPTH - 0.01)) bars.push(i);
      }
      expect(pins.length).toBeGreaterThan(40);
      let most = 0;
      shoot({ ...shot, s: 1.2, each: (n, _b, _t, rest) => {
        const p = at(n);
        for (const i of pins) expect(Math.hypot(p[i] - rest[i], p[i + 1] - rest[i + 1], p[i + 2] - rest[i + 2])).toBe(0);
        for (const i of bars) expect(Math.hypot(p[i] - rest[i], p[i + 1] - rest[i + 1], p[i + 2] - rest[i + 2])).toBeLessThan(0.1);
        for (let i = 0; i < p.length; i += 3) {
          if (!Number.isFinite(p[i] + p[i + 1] + p[i + 2])) throw new Error('NaN in the net');
          if (p[i + 1] < 0.01) throw new Error(`a strand through the turf: ${p[i + 1]}`);
        }
        most = Math.max(most, stretch(n, rest));
      } });
      expect(most).toBeLessThan(2.4);
      expect(most).toBeGreaterThan(1.02);
    }
  });

  it('comes to rest exactly where it hung, and a breeze keeps it moving a little', () => {
    const { net, rest, b } = shoot({ ...DRIVE, s: 2.2 });
    expect(moved(net, rest)).toBeLessThan(0.12);
    for (let f = 0; f < 180; f++) { net.track(b.pos.x, b.pos.y, b.pos.z, 0, 0, 0, 1 / 60); net.update(1 / 60); }
    expect(net.awake).toBe(false);
    expect(moved(net, rest)).toBe(0);
    for (const [wind, lo, hi] of [[0.018, 0.012, 0.06], [0.07, 0.05, 0.2]]) {
      net.setWind(wind);
      let m = 0;
      for (let f = 0; f < 600; f++) { net.update(1 / 60); m = Math.max(m, moved(net, rest)); }
      expect(net.awake).toBe(false);
      expect(m).toBeGreaterThan(lo);
      expect(m).toBeLessThan(hi);
    }
  });

  it('takes a held picture, a huge gap, a replay of the same goal and rubbish without coming apart', () => {
    const { net, rest, b } = shoot({ ...DRIVE, s: 0.36 });
    const held = at(net).slice();
    for (let f = 0; f < 10; f++) { net.track(b.pos.x, b.pos.y, b.pos.z, b.vel.x, b.vel.y, b.vel.z, 0); net.update(0); }
    expect([...at(net)]).toEqual([...held]);
    for (const dt of [0.0001, 0.1, 0.5, 1.9, 60, Number.NaN, Infinity, -1]) {
      net.punch(HALF_L + GOAL_DEPTH, 1.2, 0, 100);
      net.update(dt);
      expect(at(net).every(Number.isFinite)).toBe(true);
      expect(moved(net, rest)).toBeLessThan(1.3);
    }
    net.track(Number.NaN, 0, 0, 0, 0, 0, 1 / 60); net.punch(Number.NaN, 1, 0, 1); net.punch(HALF_L, 1, 0, Infinity); net.sphere(Number.NaN, 1, 1, 1, 1); net.shiver(Number.NaN, 1, 1, 9);
    net.update(1 / 60);
    expect(at(net).every(Number.isFinite)).toBe(true);
    net.reset();
    expect(moved(net, rest)).toBe(0);
    // The same goal again, a third of the pace: the same net.
    const deep = (fps: number, slow: number) => {
      let m = 0;
      const n = new GoalNet(1), r = at(n).slice(), ball = new Ball(), hits: BallHit[] = [];
      Object.assign(ball.pos, { x: HALF_L - 6, y: 1.1, z: 0.4 }); Object.assign(ball.vel, { x: 28, y: 2.4, z: 1.5 });
      n.track(ball.pos.x, ball.pos.y, ball.pos.z, 28, 2.4, 1.5, 0, true);
      const last = { ...ball.pos };
      for (let f = 0, u = 0; f < fps * slow; f++) {
        u += 60 / fps / slow;
        while (u >= 1) { Object.assign(last, ball.pos); ball.step(1 / 60, hits); u -= 1; }
        n.track(last.x + (ball.pos.x - last.x) * u, last.y + (ball.pos.y - last.y) * u, last.z + (ball.pos.z - last.z) * u, ball.vel.x, ball.vel.y, ball.vel.z, 1 / fps / slow);
        n.update(1 / fps / slow);
        m = Math.max(m, moved(n, r));
      }
      return m;
    };
    const live = deep(60, 1);
    expect(Math.abs(deep(60, 3) - live)).toBeLessThan(0.16);
    expect(Math.abs(deep(60, 12) - live)).toBeLessThan(0.2);
  });

  it('the shop goal is the same cloth at its own size, and a punch without a ball bulges the panel it is nearest', () => {
    const net = new GoalNet(-1, null, 0.045, { goalX: -1.12, width: 2.5, height: 1.55, depth: 0.76 });
    const base = at(net).slice();
    net.punch(-1.88, 0.8, -0.1, 1.2);
    for (let f = 0; f < 6; f++) net.update(1 / 60);
    const p = at(net), n = net.mesh.geometry.getAttribute('normal');
    let out = 0;
    for (let i = 0; i < p.length; i += 3) if (n.getX(i / 3)) out = Math.max(out, base[i] - p[i]);
    expect(out).toBeGreaterThan(0.15);
    expect(out).toBeLessThan(0.6);
    expect(net.mesh.position.length()).toBe(0);
    net.reset();
    expect([...at(net)]).toEqual([...base]);
  });

  it('is still one mesh the shop styles can colour: a weave for each panel, a normal that says which it is, the web laid on it', () => {
    const net = new GoalNet(1), g = net.mesh.geometry;
    const pos = g.getAttribute('position'), n = pos.count;
    expect(g.getAttribute('uv').count).toBe(n);
    expect(g.getAttribute('normal').count).toBe(n);
    expect(g.groups).toHaveLength(0);
    for (let i = 0; i < n; i++) expect(Math.abs(g.getAttribute('normal').getX(i)) + Math.abs(g.getAttribute('normal').getY(i)) + Math.abs(g.getAttribute('normal').getZ(i))).toBe(1);
    webNetUV(g, HALF_L, GOAL_W, GOAL_H, GOAL_DEPTH);
    const uv = g.getAttribute('uv1');
    for (let i = 0; i < n; i++) { expect(uv.getX(i)).toBeGreaterThan(-0.02); expect(uv.getX(i)).toBeLessThan(1.02); expect(uv.getY(i)).toBeLessThanOrEqual(1); }
  });

  it('costs little: both nets awake with a ball and men in them, and next to nothing asleep', () => {
    const nets = [new GoalNet(-1), new GoalNet(1)];
    for (const n of nets) n.setWind(0.02);
    const run = (awake: boolean) => {
      const t: number[] = [];
      for (let f = 0; f < 700; f++) {
        const t0 = performance.now();
        for (const n of nets) {
          if (awake) {
            const x = n.sign * (HALF_L + 1.95 + 0.03 * Math.sin(f * 0.1));
            n.track(x, 0.9, Math.sin(f * 0.05), 0, 0, 0, 1 / 60);
            for (let i = 0; i < 3; i++) if (n.man(i, n.sign * (HALF_L + 2), i - 1) >= 0) for (let q = 0; q < 7; q++) n.sphere(n.sign * (HALF_L + 2), 0.3 + q * 0.25, i - 1, 0.3, 1);
          }
          n.update(1 / 60);
        }
        if (f > 200) t.push(performance.now() - t0);
      }
      // (The quicker frames: what it costs, not what else this computer is doing.)
      return t.sort((a, b) => a - b)[t.length >> 3];
    };
    const asleep = run(false), awake = run(true);
    // (Measured 0.2 and 0.013 ms on the owner's Mac: the bound leaves room for a busy one.)
    expect(asleep).toBeLessThan(0.1);
    expect(awake).toBeLessThan(0.8);
    console.log(`both nets: awake ${awake.toFixed(3)} ms, asleep ${asleep.toFixed(3)} ms`);
  });
});
