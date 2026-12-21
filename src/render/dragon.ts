import { Clay } from './worldKit';

/**
 * The dragon, in voxels: awake and flying (a body and two wings, to beat apart), and asleep. Castle Kingdom's
 * (render/worlds/castle.ts) and the Dragon Flyover's (render/walkouts.ts), each at its own size and in its own colours.
 */
export interface DragonColours { skin: number; dark: number; belly: number; spine: number; web: number }
export const DRAGON_GREEN: DragonColours = { skin: 0x4fb35a, dark: 0x3f9a4c, belly: 0xf4dc8a, spine: 0xff8a3a, web: 0xffb052 };

/** The dragon, awake: body, neck and head out in front (+x), tail behind; wings apart. */
export function dragonBody(d: DragonColours): Clay {
  const { skin: GREEN, dark: DARK, belly: BELLY, spine: SPINE } = d;
  const g = new Clay(56, 22, 13);
  const C = 6.5;
  const skin = (x: number, y: number, z: number) => (y < 7 && x > 16 && x < 40 ? BELLY : (x * 5 + y * 3 + z * 7) % 13 === 0 ? DARK : GREEN);
  g.ball(26, 9, C, 9, 4.8, 4.8, skin);
  g.limb([20, 9, C], [6, 7.5, C], 3.6, 1.2, skin);
  g.limb([6, 7.5, C], [1, 9, C], 1.2, 0.7, GREEN);
  g.limb([32, 10, C], [40, 14.5, C], 3.4, 2.3, skin);
  g.ball(45, 15.6, C, 4.6, 2.9, 3, GREEN);
  g.ball(50, 14.6, C, 4, 1.9, 2.4, GREEN);
  for (let x = 46; x < 54; x++) for (let z = 4; z < 9; z++) if (g.filled(x, 13, z)) g.set(x, 13, z, 0xfff6e0);
  for (const s of [-1, 1]) {
    const z = Math.floor(C + s * 2.8);
    for (const [x, y, c] of [[46, 17, 0xffe14a], [47, 17, 0x1c2418], [46, 16, 0xffe14a], [47, 16, 0x1c2418]] as const) for (let q = 0; q < 3; q++) if (g.filled(x, y, z - s * q)) { g.set(x, y, z - s * q, c); break; }
    for (let q = 0; q < 5; q++) g.set(42 - q, 18 + Math.floor(q / 2), Math.floor(C + s * 1.8), 0xfff0d0);
    g.set(53, 16, Math.floor(C + s * 1), DARK);
    // Legs tucked up under it.
    g.limb([22, 6, C + s * 3.4], [18, 3.4, C + s * 3.8], 1.7, 1.2, GREEN);
    g.limb([32, 6, C + s * 3.2], [29, 3.8, C + s * 3.6], 1.4, 1, GREEN);
  }
  for (let x = 3; x < 42; x += 3) for (let y = 21; y > 3; y--) if (g.filled(x, y, 6)) { g.set(x, y + 1, 6, SPINE); g.set(x + 1, y + 1, 6, SPINE); if (x > 14 && x < 36) g.set(x, y + 2, 6, SPINE); break; }
  for (const d of [-1, 0, 1]) for (let q = 0; q < 3 - Math.abs(d); q++) g.set(q, 9 + d, 6 + d, SPINE);
  return g;
}
/** One wing, its root along x at z 0, reaching out along +z. */
export function dragonWing(d: DragonColours): Clay {
  const { skin: GREEN, dark: DARK, web: WEB } = d;
  const g = new Clay(17, 2, 24);
  for (let z = 0; z < 24; z++) {
    const lead = 14 - Math.max(0, z - 9) * 0.5;
    const back = z < 3 ? 6 : 1 + Math.max(0, z - 8) * 0.55 + (z % 6 < 3 ? 0 : 1.6);
    for (let x = Math.floor(back); x <= lead; x++) g.set(x, 0, z, x > lead - 2 ? GREEN : z % 6 === 0 ? DARK : WEB);
    for (let x = Math.floor(lead) - 1; x <= lead; x++) g.set(x, 1, z, GREEN);
  }
  return g;
}
/** ...and asleep: curled round, its chin on its tail, wings folded. */
export function dragonAsleep(d: DragonColours): Clay {
  const { skin: GREEN, dark: DARK, spine: SPINE, web: WEB } = d;
  const g = new Clay(28, 15, 28);
  const C = 14;
  const skin = (x: number, y: number, z: number) => ((x * 5 + y * 3 + z * 7) % 13 === 0 ? DARK : GREEN);
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    const a = -0.5 + t * 5.3;
    const r = 8.6 - t * 0.7;
    const fat = t < 0.62 ? 2.3 + Math.sin(Math.min(1, t / 0.62) * Math.PI) * 2.4 : 2.6 * (1 - (t - 0.62) / 0.42) + 0.5;
    g.ball(C + Math.cos(a) * r, Math.max(1.2, fat), C + Math.sin(a) * r, fat, fat, fat, skin);
    if (i % 5 === 0 && t < 0.86) {
      const x = Math.floor(C + Math.cos(a) * r), z = Math.floor(C + Math.sin(a) * r), y = Math.floor(fat * 2);
      g.set(x, y, z, SPINE); g.set(x, y + 1, z, SPINE);
    }
  }
  g.ball(20, 4, 9, 3.3, 2.6, 3, GREEN);
  g.ball(17.6, 3.2, 6.6, 2.4, 1.8, 2.4, GREEN);
  for (const [x, z] of [[21, 6], [23, 8]] as const) for (let y = 7; y > 2; y--) if (g.filled(x, y, z)) { g.set(x, y, z, DARK); break; }
  for (let q = 0; q < 4; q++) { g.set(22 + Math.floor(q / 2), 6 + q, 11, 0xfff0d0); g.set(20 - Math.floor(q / 2), 6 + q, 12, 0xfff0d0); }
  for (let a = 0; a < 11; a++) for (let b = 0; b < 8 - Math.abs(a - 5); b++) g.set(6 + a, 9 - Math.floor(b / 3), 12 + b, b % 3 ? WEB : DARK);
  return g;
}
