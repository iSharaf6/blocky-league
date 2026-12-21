import { mix, shade } from '../palette';
import { hash2, type Shape } from '../worldKit';

/** Things more than one world has: people, flags, stars, a bright sky's clouds. */

/** Somebody standing about, 1.9 m: `head` over the shoulders (a helmet, a hat), looking along +z. */
export function person(s: Shape, x: number, y: number, z: number, rot: number, body: number, legs: number, head: number, face: number, k = 1, armsUp = false): void {
  s.at(x, y, z, () => {
    s.box(-0.17, 0.35, 0, 0.26, 0.7, 0.3, legs);
    s.box(0.17, 0.35, 0, 0.26, 0.7, 0.3, legs);
    s.box(0, 1, 0, 0.72, 0.66, 0.42, body, { top: shade(body, 1.1) });
    for (const sx of [-1, 1]) s.box(sx * 0.48, armsUp ? 1.5 : 1, 0, 0.22, 0.62, 0.26, body);
    s.box(0, 1.68, 0, 0.72, 0.68, 0.7, head, { top: shade(head, 1.08) });
    s.box(0, 1.66, 0.36, 0.52, 0.36, 0.06, face);
  }, rot, k);
}

/** A flag on a pole: its cloth in upright strips, each leaning a little further than the one before (into a moving shape). */
export function flag(s: Shape, x: number, y: number, z: number, h: number, w: number, d: number, a: number, b: number, rot = 0, phase = 0): void {
  s.at(x, y, z, () => {
    s.box(0, h / 2, 0, 0.16 + h * 0.012, h, 0.16 + h * 0.012, 0xe8e6de);
    const n = 5;
    for (let i = 0; i < n; i++) {
      const at = (i + 0.5) * (w / n);
      s.move('sway', { speed: 2.6, phase: phase - i * 0.8, weight: 0.06 * (i + 1) * (w / 3), pivot: [at, h - d / 2, 0] }, () => {
        s.box(at, h - d / 2, 0, w / n + 0.02, d, 0.1, a);
        s.box(at, h - d / 2, 0, w / n + 0.03, d * 0.3, 0.14, b);
      });
    }
  }, rot);
}

/** A flat square of light in the sky at compass `az`, `el` up, `r` away, facing the pitch. */
export function spot(s: Shape, az: number, el: number, r: number, size: number, color: number, h = size): void {
  const x = Math.cos(az) * Math.cos(el) * r, y = Math.sin(el) * r, z = Math.sin(az) * Math.cos(el) * r;
  s.at(x, y, z, () => s.quad([[-size / 2, -h / 2, 0], [size / 2, -h / 2, 0], [size / 2, h / 2, 0], [-size / 2, h / 2, 0]], color), Math.atan2(-x, -z), 1, el);
}

/** A sky full of stars, big and small, a few of them twinkling. */
export function stars(s: Shape, n: number, colors: readonly number[], size = 1, low = 0.02): void {
  for (let i = 0; i < n; i++) {
    const az = hash2(i, 1, 11) * Math.PI * 2;
    const el = low + (hash2(i, 2, 12) ** 1.3) * 1.35;
    const q = hash2(i, 3, 13);
    const sz = (q > 0.95 ? 3.6 : q > 0.8 ? 2.4 : 1.5) * size;
    const c = colors[i % colors.length];
    if (i % 6 === 0) s.move('pulse', { speed: 1.4 + q * 2, phase: q * 40, weight: 0.75, pivot: [0, 0, 0] }, () => spot(s, az, el, 640, sz, c));
    else spot(s, az, el, 640, sz, c);
    if (q > 0.975) {
      spot(s, az, el, 638, sz * 3.4, mix(c, 0x20264a, 0.45), sz * 0.4);
      spot(s, az, el, 638, sz * 0.4, mix(c, 0x20264a, 0.45), sz * 3.4);
    }
  }
}

/** A chunky cloud, `w` metres across, about (x, y, z). */
export function cloud(s: Shape, x: number, y: number, z: number, w: number, c: number, seed: number): void {
  const under = mix(c, 0x9fb4d8, 0.22);
  const n = 4 + Math.floor(hash2(seed, 1) * 3);
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1) - 0.5;
    const bulge = 1 - Math.abs(t) * 1.3;
    const ww = w * (0.24 + 0.16 * hash2(seed, i + 2));
    const hh = w * (0.1 + 0.17 * bulge * (0.7 + 0.5 * hash2(seed, i + 20)));
    s.box(x + t * w * 0.85, y + hh / 2 - w * 0.03, z + (hash2(seed, i + 40) - 0.5) * w * 0.2, ww, hh, w * (0.24 + 0.12 * bulge), c);
  }
  s.box(x, y - w * 0.035, z, w * 0.8, w * 0.05, w * 0.3, under);
}
