import { describe, expect, it } from 'vitest';

// This game typechecks against browser types; the source checks read files with Node 22+.
declare const process: {
  getBuiltinModule(id: 'node:fs'): { readFileSync(path: string, enc: 'utf8'): string; readdirSync(path: string, o: { recursive: true }): string[] };
};
const { readFileSync, readdirSync } = process.getBuiltinModule('node:fs');

/** Every stylesheet under src/, with its text. */
const sheets = (): [string, string][] =>
  readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.css')).map((f) => [f, readFileSync(`src/${f}`, 'utf8')]);

describe('the pixel font is always the bold face (as the pause menu and settings)', () => {
  it('ships Silkscreen in its bold face only, so the thin face can never be drawn', () => {
    const main = readFileSync('src/main.ts', 'utf8');
    expect(main).toContain("import '@fontsource/silkscreen/700.css';");
    expect(main).not.toMatch(/@fontsource\/silkscreen\/(?!700)/);
  });

  it('no stylesheet asks for the pixel font under bold', () => {
    const thin: string[] = [];
    for (const [file, css] of sheets()) {
      for (const m of css.matchAll(/font:\s*([^;]*var\(--px\)[^;]*);/g)) {
        if (!/^(700|800|900|bold)\b/.test(m[1].trim())) thin.push(`${file}: font: ${m[1]}`);
      }
    }
    expect(thin).toEqual([]);
  });

  it('the LAST GASP banner is bold pixel type, as the HUD', () => {
    const css = readFileSync('src/ui/lastGasp.css', 'utf8');
    expect(css).toMatch(/\.lg-banner \{[^}]*font: 700 [^;]*var\(--px\)/);
  });

  it('canvas text in the pixel font asks for the bold face', () => {
    for (const f of ['src/render/pixelFont.ts', 'src/render/unveilStage.ts', 'src/render/stadiumStyle.ts', 'src/render/sideStage.ts']) {
      for (const m of readFileSync(f, 'utf8').matchAll(/[`'"]([^`'"]*Silkscreen[^`'"]*)/g)) {
        if (/\dpx/.test(m[1])) expect(m[1], f).toMatch(/^700 /);
      }
    }
  });
});
