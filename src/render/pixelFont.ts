/**
 * The game's blocky pixel face (the HUD's CSS var(--px): Silkscreen, bold) for canvas text, and a way to be sure a
 * canvas is drawn in it. A canvas doesn't wait for a web font: text drawn before the face has loaded comes out in the
 * fallback system sans and stays that way. So `drawWithPixelFont` draws now and, when the face isn't in yet, asks for
 * it (document.fonts.load) and draws again the moment it arrives.
 */

/** The pixel face as canvas text wants it, at `size` px. */
export function pxFont(size: number): string {
  return `700 ${size}px "Silkscreen", "Lilita One", sans-serif`;
}

const PROBE = '700 32px "Silkscreen"';
let loading: Promise<boolean> | null = null;

function fontSet(): FontFaceSet | undefined {
  return typeof document !== 'undefined' ? document.fonts : undefined;
}

/** True when canvas text in pxFont() comes out in the pixel face now (or there is no font loading to wait for). */
export function pixelFontReady(): boolean {
  const fonts = fontSet();
  if (!fonts?.check) return true;
  try {
    return fonts.check(PROBE);
  } catch {
    return true;
  }
}

/** Ask for the pixel face (once); resolves true when it is in. */
export function loadPixelFont(): Promise<boolean> {
  const fonts = fontSet();
  if (!fonts?.load) return Promise.resolve(true);
  loading ??= fonts.load(PROBE).then(
    () => pixelFontReady(),
    () => false,
  );
  return loading;
}

/** Run `draw` now and, if the pixel face wasn't loaded yet, once more as soon as it is (never when it can't load). */
export function drawWithPixelFont(draw: () => void): void {
  draw();
  if (pixelFontReady()) return;
  void loadPixelFont().then((ok) => {
    if (ok) draw();
  });
}
