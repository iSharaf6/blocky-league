import { describe, expect, it } from 'vitest';
import { overdrawFor } from '../src/render/smallPicture';

declare const process: { getBuiltinModule(id: 'node:fs'): { readFileSync(path: string, enc: 'utf8'): string; readdirSync(path: string, o: { recursive: true }): string[] } };
const { readFileSync, readdirSync } = process.getBuiltinModule('node:fs');
const android = (v: number) => `Mozilla/5.0 (Linux; Android 14; Pixel 6; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/${v}.0.0.0 Mobile Safari/537.36`;

describe('a second 3D picture never cuts the first', () => {
  it('is drawn double size instead of smoothed only on the Android web views that cut (before 124)', () => {
    expect([101, 113, 123].map((v) => overdrawFor(android(v)))).toEqual([2, 2, 2]);
    expect([124, 133, 143].map((v) => overdrawFor(android(v)))).toEqual([1, 1, 1]);
    expect(overdrawFor('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148')).toBe(1);
    expect(overdrawFor('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/113.0.0.0 Safari/537.36')).toBe(1);
  });

  it('every renderer but the game\'s own is made by smallRenderer', () => {
    const made = readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.ts') && readFileSync(`src/${f}`, 'utf8').includes('new THREE.WebGLRenderer('));
    expect(made.sort()).toEqual(['render/smallPicture.ts', 'render/world.ts']);
  });
});
