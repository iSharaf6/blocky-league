import type { BoxBuilder } from '../voxel';
import { shade } from '../palette';

/** A row of bright little houses and shops, their fronts on the line z = 0 facing +z, from x0 for `n` houses. */
const WALLS = [0xffb7a0, 0xfff0c4, 0xa9dcc4, 0xffd98a, 0xc9d8f2, 0xf6c6dc, 0xe9e2d0];
const ROOFS = [0x9c4a3c, 0x5c6b86, 0x7a5a44, 0xb5563f, 0x4d6a5a];
export const HOUSE_W = 4;

export function houses(b: BoxBuilder, x0: number, n: number, seed = 0, flags: readonly number[] = []): void {
  for (let i = 0; i < n; i++) {
    const k = i + seed;
    const x = x0 + (i + 0.5) * HOUSE_W;
    const h = [5.4, 6.6, 4.8, 7.2, 5.8][k % 5];
    const w = WALLS[k % WALLS.length];
    const roof = ROOFS[k % ROOFS.length];
    b.box(x, h / 2, -2.5, HOUSE_W - 0.12, h, 5, w);
    // (A stepped roof, a chimney, a cornice.)
    b.box(x, h + 0.2, -2.5, HOUSE_W + 0.1, 0.4, 5.2, roof, { top: shade(roof, 1.2) });
    b.box(x, h + 0.6, -2.7, HOUSE_W - 0.9, 0.5, 4, roof, { top: shade(roof, 1.2) });
    b.box(x + 1.1, h + 1.2, -3, 0.5, 1, 0.5, shade(roof, 0.8), { top: 0x3a3a46 });
    // Windows in rows, white frames, a warm light in some.
    for (let y = 3.1; y < h - 0.6; y += 1.5) for (const dx of [-1.05, 1.05]) {
      b.box(x + dx, y, 0.03, 0.96, 1.06, 0.08, 0xffffff);
      b.box(x + dx, y, 0.08, 0.74, 0.84, 0.05, (k + Math.round(y)) % 3 ? 0x5f86a8 : 0xffe28a);
      b.box(x + dx, y - 0.6, 0.12, 1.06, 0.12, 0.24, 0xffffff);
    }
    if (k % 2) {
      // A shop: a wide window under a striped awning.
      b.box(x, 1.05, 0.04, 3.2, 1.7, 0.08, 0x4a5b70);
      b.box(x, 1.05, 0.09, 2.9, 1.4, 0.05, 0x9fd0e6);
      for (let s = 0; s < 6; s++) b.box(x - 1.45 + s * 0.58, 2.15, 0.45, 0.58, 0.16, 0.9, s % 2 ? 0xffffff : roof);
    } else {
      b.box(x - 0.8, 1.05, 0.05, 1.0, 2.1, 0.1, shade(roof, 0.9));
      b.box(x - 0.46, 1.0, 0.13, 0.08, 0.12, 0.06, 0xffd23a);
      b.box(x + 0.9, 1.35, 0.03, 1.1, 1.1, 0.08, 0xffffff);
      b.box(x + 0.9, 1.35, 0.08, 0.88, 0.88, 0.05, 0x5f86a8);
    }
    // The club's flags hung out of the windows.
    if (flags.length) {
      const c = flags[k % flags.length];
      b.box(x + (k % 2 ? 0.95 : -0.95), h - 1.7, 0.3, 0.92, 1.3, 0.05, c);
      b.box(x + (k % 2 ? 0.95 : -0.95), h - 1.7, 0.33, 0.92, 0.34, 0.03, flags[(k + 1) % flags.length]);
    }
  }
}
