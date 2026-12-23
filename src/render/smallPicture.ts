import * as THREE from 'three';

/**
 * The renderer of a small 3D picture beside the game's own (the captain on the menu, the shop's stage, the faces, a
 * stadium card), with its edges smoothed.
 *
 * Android web views before 124 finish the game's own picture only as far as the size of a second smoothed one: the
 * stadium behind the menu, and the match after it, were cut to the captain's 330x498 corner. Measured on Android's
 * emulators: cut on 101 and 113 with the second picture smoothed, whole on both without; 124 and 133 whole either way
 * (scripts/android-smoke.sh now looks). There the small one is drawn twice as large, unsmoothed, and shrunk to size:
 * the same four samples a pixel.
 */
export function overdrawFor(userAgent: string): 1 | 2 {
  const version = /Android/.test(userAgent) ? Number(/Chrome\/(\d+)/.exec(userAgent)?.[1] ?? 0) : 0;
  return version > 0 && version < 124 ? 2 : 1;
}

/** How much larger than it is shown a small picture is drawn: divide its renderer's pixel ratio by it for the size shown. */
export const OVERDRAW = overdrawFor(typeof navigator === 'undefined' ? '' : navigator.userAgent);

export function smallRenderer(pixelRatio: number, keep = false): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ antialias: OVERDRAW === 1, alpha: true, preserveDrawingBuffer: keep });
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.setPixelRatio(pixelRatio * OVERDRAW);
  return r;
}

/** What `r` has drawn, as a PNG data URL at the size it is shown. */
export function pngOf(r: THREE.WebGLRenderer): string {
  const from = r.domElement;
  if (OVERDRAW === 1) return from.toDataURL('image/png');
  const to = document.createElement('canvas');
  to.width = Math.round(from.width / OVERDRAW);
  to.height = Math.round(from.height / OVERDRAW);
  to.getContext('2d')!.drawImage(from, 0, 0, to.width, to.height);
  return to.toDataURL('image/png');
}
