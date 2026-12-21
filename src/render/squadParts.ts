import type { Cell } from './kitDesigns';
import { VoxelGrid } from './voxel';

/**
 * What every squad skin is painted with (render/squadSkins.ts says what they are; the second six are in
 * render/squadSkinsMore.ts): a part's cells and how far it may reach, and what a skin knows of the man inside it.
 */

export const INK = 0x16161c;
export const WHITE = 0xffffff;

/** A part's voxels, and where the part's own (0, 0, 0) is in them. */
export interface SquadPart {
  g: VoxelGrid;
  o: readonly [number, number, number];
}

export type Box = readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];
/** How far each part may reach (first cell to last, in the part's own coordinates). */
export const PAD: { readonly [k in 'head' | 'torso' | 'arm' | 'leg']: Box } = {
  head: [-5, 0, -4, 14, 15, 12],
  // (Past his shoulders and over them: a shield's rim, a parrot, the hilt of a sword.)
  torso: [-7, 0, -6, 6, 12, 13],
  arm: [-3, -2, -2, 3, 4, 3],
  leg: [-1, 0, -1, 4, 4, 3],
};

/** Paint cell (x, y, z) of a part: a colour, or a colour and its fx (null clears it). */
export type Put = (x: number, y: number, z: number, c: Cell | null) => void;

export function partOf(kind: keyof typeof PAD, base?: VoxelGrid): { part: SquadPart; put: Put; has: (x: number, y: number, z: number) => boolean } {
  const [x0, y0, z0, x1, y1, z1] = PAD[kind];
  const g = new VoxelGrid(x1 - x0 + 1, y1 - y0 + 1, z1 - z0 + 1);
  const put: Put = (x, y, z, c) => {
    if (c === null) g.set(x - x0, y - y0, z - z0, null);
    else if (typeof c === 'number') g.set(x - x0, y - y0, z - z0, c);
    else g.set(x - x0, y - y0, z - z0, c[0], c[1]);
  };
  if (base) {
    for (let x = 0; x < base.nx; x++) for (let y = 0; y < base.ny; y++) for (let z = 0; z < base.nz; z++) {
      const v = base.get(x, y, z);
      if (v) put(x, y, z, [v & 0xffffff, base.fx(x, y, z)]);
    }
  }
  return { part: { g, o: [-x0, -y0, -z0] }, put, has: (x, y, z) => g.filled(x - x0, y - y0, z - z0) };
}

/** A box of cells, corners included. */
export function fill(put: Put, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: Cell | null): void {
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) put(x, y, z, c);
}

/** What sets one man of a squad apart from the next: three draws from his number (see squadVariant) and his own hash. */
export interface SquadVariant {
  /** 0..4, 0..4 and 0..5: never all three the same for two different numbers from 0 to 99. */
  a: number;
  b: number;
  c: number;
  /** A colour draw, 0..5, from the man himself. */
  d: number;
}

/** What a part takes from the man it is painted for: his kit's colours, his own skin and hair, and who he is. */
export interface SquadKit {
  shirt: number;
  shirt2: number;
  skin: number;
  hair: number;
  /** The captain (the pirates' has the biggest hat). */
  captain: boolean;
  keeper: boolean;
}
