/**
 * The six GOAL SONGS as sheet music (audio/goalSongs.ts plays them, audio/songSynth.ts turns them into sound). All of
 * them were written for this game: a hook a kid can hum after two goals, out of one short rhythm said again and again,
 * over a groove that gets people jumping. tests/goalSongs.test.ts keeps the hooks apart from each other and from the
 * tunes every football ground already knows.
 *
 * Every song has three parts, counted in sixteenth notes:
 * - pickup: the way in, over the goal's roar (a drum roll, a run up the scale, a build), ending on the hook's first beat;
 * - loop: four bars, the hook, round and round for as long as the celebration lasts;
 * - end: the last word, played from the next beat whenever the game has to get on: a turn and one big final chord.
 *
 * Tunes are written as "NOTE:LENGTH" ("G5:3" is a G for three sixteenths, ".:2" a rest). The bass is always played on
 * instruments with plenty of overtones: a phone's speaker has nothing under about 150 Hz.
 */

import type { GoalSongId } from './goalSongs';

/** What plays a note (audio/songSynth.ts VOICE_LEVEL has how loud each is at velocity 1). */
export type Inst =
  // Tunes and chords.
  | 'trumpet' | 'bone' | 'tuba' | 'horn' | 'pulse' | 'pulse2' | 'arp' | 'tri' | 'cavaco' | 'flute' | 'sbass'
  | 'leadgtr' | 'power' | 'rbass' | 'strings' | 'stab' | 'clav' | 'dbass' | 'super' | 'pad' | 'reese' | 'whistle' | 'riser' | 'pew' | 'blip'
  // Drums (their pitch is only used where they have one).
  | 'kick' | 'bigkick' | 'snare' | 'march' | 'bigsnare' | 'clap' | 'hat' | 'openhat' | 'crash' | 'tom' | 'timp' | 'cymbal'
  | 'chipkick' | 'chipsnare' | 'chiphat' | 'surdo' | 'surdolo' | 'tamborim' | 'agogo' | 'shaker' | 'caixa' | 'boom';

export interface Note {
  /** Sixteenths from the start of its part, and how many it lasts. */
  at: number;
  len: number;
  inst: Inst;
  midi: number;
  /** How hard: 0..1. */
  v: number;
}

/** One of a song's three parts. */
export interface Part {
  steps: number;
  notes: readonly Note[];
}

/** A line for the crowd: [sixteenth in the loop, length, MIDI, vowel, consonant] (audio/sfx.ts sings it). */
export type CrowdNote = readonly [at: number, len: number, midi: number, vowel: string, on?: string];

export interface Score {
  id: GoalSongId;
  bpm: number;
  /** The tune, bar by bar: what everyone hums. */
  hook: readonly string[];
  pickup: Part;
  loop: Part;
  end: Part;
  /** The stand's own part, a list a bar: what they sing the first time round, and every time after. */
  first: readonly (readonly CrowdNote[])[];
  sing: readonly (readonly CrowdNote[])[];
  /** Where they clap, a string a bar (x: a clap). */
  claps: readonly string[];
  /** What they shout on the last chord (which sixteenth of `end` it lands on). */
  shout: { at: number; midi: number };
}

export const STEPS_BAR = 16;

const NAMES: { readonly [n: string]: number } = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "F#4" to its MIDI number. */
export function noteNumber(s: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(s);
  if (!m) throw new Error(`goal song: not a note: ${s}`);
  return 12 * (Number(m[3]) + 1) + NAMES[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

/** "G5:3 .:1 E5:2" to [step, length, MIDI] from step `at`. */
export function tune(line: string, at = 0): [number, number, number][] {
  const out: [number, number, number][] = [];
  let s = at;
  for (const w of line.trim().split(/\s+/)) {
    const [n, l] = w.split(':');
    const len = Number(l);
    if (n !== '.') out.push([s, len, noteNumber(n)]);
    s += len;
  }
  return out;
}

/** How long a line is, in sixteenths. */
export const lineSteps = (line: string): number => line.trim().split(/\s+/).reduce((n, w) => n + Number(w.split(':')[1]), 0);

/** A song's hook as MIDI numbers, in order. */
export const hookNotes = (s: Pick<Score, 'hook'>): number[] => s.hook.flatMap((bar) => tune(bar).map((n) => n[2]));
/** ...and as the steps between them: the tune whatever key it is in. */
export const hookIntervals = (s: Pick<Score, 'hook'>): number[] => {
  const n = hookNotes(s);
  return n.slice(1).map((x, i) => x - n[i]);
};

/** Pencil and paper: a part being written. */
class Sheet {
  readonly notes: Note[] = [];
  constructor(readonly steps: number) {}

  add(inst: Inst, at: number, len: number, midi: number, v: number): this {
    this.notes.push({ at, len, inst, midi, v });
    return this;
  }

  /** A line of music from step `at`, up `up` semitones, each note held `hold` of its length. */
  line(inst: Inst, at: number, text: string, v = 1, up = 0, hold = 0.95): this {
    for (const [s, len, m] of tune(text, at)) this.add(inst, s, len * hold, m + up, v);
    return this;
  }

  /** Bars of a line, one after the other. */
  bars(inst: Inst, text: readonly string[], v = 1, up = 0, hold = 0.95): this {
    text.forEach((b, i) => this.line(inst, i * STEPS_BAR, b, v, up, hold));
    return this;
  }

  /** The notes of a chord together. */
  chord(inst: Inst, at: number, len: number, notes: readonly number[], v: number): this {
    for (const m of notes) this.add(inst, at, len, m, v);
    return this;
  }

  /**
   * Drums as text from step `at`: X hard, x ordinary, o soft, anything else a rest (spaces are for reading). `midi`: the
   * drum's pitch, where it has one.
   */
  hits(inst: Inst, at: number, text: string, v = 1, midi = 60): this {
    let s = at;
    for (const c of text) {
      if (c === ' ') continue;
      const k = c === 'X' ? 1 : c === 'x' ? 0.72 : c === 'o' ? 0.4 : 0;
      if (k) this.add(inst, s, 1, midi, v * k);
      s++;
    }
    return this;
  }

  /** The same drum bar `n` times. */
  groove(inst: Inst, bars: number, text: string, v = 1, midi = 60): this {
    for (let b = 0; b < bars; b++) this.hits(inst, b * STEPS_BAR, text, v, midi);
    return this;
  }

  done(): Part {
    return { steps: this.steps, notes: [...this.notes].sort((a, b) => a.at - b.at) };
  }
}

/** A crowd line from a tune: every note the same word. */
const sung = (line: string, vowel: string, on = '', up = 0, at = 0): CrowdNote[] =>
  tune(line, at).map(([s, len, m]) => [s, Math.max(1, len * 0.94), m + up, len >= 4 && vowel === 'o' ? 'ow' : vowel, on] as const);

const N = noteNumber;

// ------------------------------------------------------------------ TRUMPET FANFARE

/** A marching band at full tilt: G, 126 to the minute. "DAA, da da, DAA DA" down the chord, and home. */
function trumpet(): Score {
  const hook = [
    'G5:4 G5:2 E5:2 D5:4 B4:4',
    'C5:4 C5:2 D5:2 E5:6 .:2',
    'G5:4 G5:2 E5:2 D5:4 B4:4',
    'A4:2 B4:2 C5:2 A4:2 G4:6 .:2',
  ];
  const under = [
    'D5:4 D5:2 C5:2 B4:4 G4:4',
    'G4:4 G4:2 B4:2 C5:6 .:2',
    'D5:4 D5:2 C5:2 B4:4 G4:4',
    'F#4:2 G4:2 A4:2 F#4:2 D4:6 .:2',
  ];
  const pickup = new Sheet(12);
  pickup.line('trumpet', 0, 'D4:2 D4:1 D4:1 G4:2 B4:2 D5:4').line('trumpet', 4, 'D4:2 G4:2 B4:4', 0.7);
  pickup.line('bone', 4, 'G3:2 D3:2 G3:4', 0.8);
  for (let i = 0; i < 12; i++) pickup.add('march', i, 1, 60, 0.3 + i * 0.05);
  for (let i = 8; i < 12; i++) pickup.add('march', i + 0.5, 1, 60, 0.35 + i * 0.05);
  pickup.hits('timp', 0, 'x...x.x.X.XX', 0.9, N('D2')).hits('cymbal', 0, '....x...x...', 0.6);

  const loop = new Sheet(64);
  loop.bars('trumpet', hook, 1, 0, 0.86).bars('trumpet', under, 0.6, 0, 0.86).bars('bone', hook, 0.55, -12, 0.9);
  // (The low brass goes oom, the horns go pah.)
  const oom = [[43, 38], [48, 43], [43, 38], [50, 43]] as const;
  const pah = [[59, 62, 67], [60, 64, 67], [59, 62, 67], [57, 60, 66]] as const;
  for (let b = 0; b < 4; b++) {
    const at = b * 16;
    const last = b === 3;
    loop.add('tuba', at, 3, oom[b][0], 1).add('tuba', at + 4, 2.4, last ? 45 : oom[b][1], 0.8);
    loop.add('tuba', at + 8, 3, last ? 43 : oom[b][0], 1).add('tuba', at + 12, 2.4, last ? 38 : oom[b][1], 0.8);
    for (const s of [2, 6, 10, 14]) loop.chord('horn', at + s, 1.4, last && s >= 8 ? pah[0] : pah[b], s === 14 ? 0.7 : 0.85);
  }
  // (Trombones answer into the gap at the end of the second line, with the crowd.)
  loop.line('bone', 26, 'G3:2 A3:2 B3:2', 0.95).line('bone', 58, 'B3:2 C4:2 D4:2', 0.8);
  loop.groove('march', 3, 'X.ox x.x. X.ox x.xx', 0.8).hits('march', 48, 'X.ox x.x. X.xx xxXX', 0.85);
  loop.groove('kick', 4, 'X... x... X... x...', 0.85).groove('cymbal', 4, '.... x... .... x...', 0.45);
  loop.hits('crash', 0, 'X', 0.9).hits('crash', 32, 'X', 0.6).hits('timp', 56, 'X.x.X.XX', 0.7, N('G2'));

  const end = new Sheet(14);
  end.line('trumpet', 0, 'D5:1 D5:1 D5:2 G5:9').line('trumpet', 0, 'B4:1 B4:1 C5:2 D5:9', 0.7).line('trumpet', 4, 'B4:9', 0.6);
  end.line('bone', 0, 'G3:1 G3:1 F#3:2 G3:9', 0.9).line('tuba', 0, 'G2:1 G2:1 D2:2 G2:8', 1);
  end.hits('march', 0, 'XXXxX', 0.9).hits('timp', 0, 'x.X.X', 0.9, N('G2')).hits('crash', 4, 'X').hits('kick', 0, 'X.X.X');

  const oh = (at: number, s: string): CrowdNote[] => sung(s, 'o', '', 0, at);
  return {
    id: 'songtrumpet', bpm: 126, hook, pickup: pickup.done(), loop: loop.done(), end: end.done(),
    first: [[], oh(10, 'G3:2 A3:2 B3:2'), oh(0, 'D4:8 B3:8'), oh(0, 'C4:4 A3:4 B3:7')],
    sing: [oh(0, 'B3:8 D4:8'), oh(0, 'C4:9 .:1 G3:2 A3:2 B3:2'), oh(0, 'D4:8 B3:8'), oh(0, 'C4:4 A3:4 B3:7')],
    claps: ['....x.......x...', '....x.......x...', '....x.......x...', '....x...x...x...'],
    shout: { at: 4, midi: 59 },
  };
}

// ------------------------------------------------------------------ 8 BIT HERO

/** An arcade cabinet the size of a stadium: A minor charging up into A major, 150 to the minute. */
function chip(): Score {
  const hook = [
    'A4:2 .:1 E5:2 .:1 D5:2 C5:2 D5:2 E5:4',
    'F5:2 .:1 E5:2 .:1 C5:2 A4:4 C5:2 D5:2',
    'B4:2 .:1 G5:2 .:1 F5:2 E5:2 F5:2 G5:4',
    'A5:3 E5:3 C#5:2 E5:2 A5:6',
  ];
  const under = [
    'E4:2 .:1 C5:2 .:1 B4:2 A4:2 B4:2 C5:4',
    'A4:2 .:1 C5:2 .:1 A4:2 F4:4 A4:2 B4:2',
    'G4:2 .:1 D5:2 .:1 D5:2 C5:2 D5:2 D5:4',
    'C#5:3 C#5:3 A4:2 C#5:2 E5:6',
  ];
  const chords = [[57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67], [57, 61, 64, 69]] as const;
  const pickup = new Sheet(12);
  // (Powering up: three chords climbing, a note a sixteenth, then twice as fast.)
  const up = [57, 60, 64, 69, 59, 62, 67, 71, 64, 68, 71, 76];
  up.forEach((m, i) => pickup.add('pulse', i, 0.9, m + 12, 0.55 + i * 0.03).add('arp', i + 0.5, 0.5, m + 24, 0.5 + i * 0.04));
  pickup.line('tri', 0, 'A2:4 G2:4 E2:4', 1, 0, 0.9);
  pickup.hits('chipkick', 0, 'X...X...X.X.', 0.9).hits('chipsnare', 0, '........oxxX', 0.9).add('riser', 0, 12, 60, 0.5);

  const loop = new Sheet(64);
  loop.bars('pulse', hook, 1, 0, 0.95).bars('pulse2', under, 0.5, 0, 0.95);
  // (The echo of the tune, three sixteenths behind it: the oldest trick in the cartridge.)
  hook.forEach((b, i) => tune(b, i * 16).forEach(([s, len, m]) => { if (s + 3 < 64) loop.add('pulse2', s + 3, len * 0.7, m, 0.3); }));
  for (let b = 0; b < 4; b++) {
    const c = chords[b];
    const at = b * 16;
    for (let s = 0; s < 16; s++) loop.add('arp', at + s, 0.8, c[[0, 1, 2, 3, 2, 1][s % 6]] + 12, s % 4 === 0 ? 0.65 : 0.45);
    const r = c[0] - 12;
    for (const [s, d, l] of [[0, 0, 2.6], [3, 0, 2.6], [6, 12, 1.8], [8, 0, 1.8], [10, 0, 1.8], [12, 7, 1.8], [14, 12, 1.8]] as const) loop.add('tri', at + s, l, r + d, 1);
  }
  loop.groove('chipkick', 3, 'X..x ..X. X.x. ....', 1).hits('chipkick', 48, 'X..x ..X. X.X. X.X.', 1);
  loop.groove('chipsnare', 3, '.... X... .... X..o', 1).hits('chipsnare', 48, '.... X... .... XoxX', 1);
  loop.groove('chiphat', 4, 'x.o. x.o. x.o. x.oo', 0.8).hits('crash', 0, 'X', 0.55);
  // (Coins, because you scored.)
  loop.add('blip', 59, 1, N('E6'), 0.6).add('blip', 60, 3, N('A6'), 0.6);

  const end = new Sheet(14);
  end.line('pulse', 0, 'E5:1 G#5:1 B5:1 D6:1 A5:9').line('pulse2', 0, 'B4:1 E5:1 G#5:1 B5:1 E5:9', 0.7).line('pulse2', 4, 'C#5:9', 0.6);
  end.line('tri', 0, 'E2:4 A2:8').hits('chipkick', 0, 'X.X.X').hits('chipsnare', 0, 'xxxXX').hits('crash', 4, 'X', 0.7);
  end.add('blip', 8, 1, N('E6'), 0.7).add('blip', 9, 4, N('A6'), 0.75);

  const oh = (at: number, s: string): CrowdNote[] => sung(s, 'o', '', 0, at);
  return {
    id: 'songchip', bpm: 150, hook, pickup: pickup.done(), loop: loop.done(), end: end.done(),
    first: [[], oh(8, 'A3:4'), oh(12, 'B3:4'), oh(0, 'C#4:6 .:4 C#4:6')],
    sing: [oh(0, 'A3:6 .:6 C4:4'), oh(0, 'C4:6 .:2 A3:4'), oh(0, 'B3:6 .:6 D4:4'), oh(0, 'C#4:6 .:4 C#4:6')],
    claps: ['....x.......x...', '....x.......x.x.', '....x.......x...', '....x...x...x.x.'],
    shout: { at: 4, midi: 61 },
  };
}

// ------------------------------------------------------------------ SAMBA PARTY

/** A whole street of drums: C, 128 to the minute. The top note changes, the rest of the tune never does. */
function samba(): Score {
  const hook = [
    'G5:3 E5:3 C5:4 D5:2 E5:4',
    'A5:3 E5:3 C5:4 D5:2 E5:4',
    'F5:3 D5:3 C5:4 B4:2 D5:4',
    'G5:3 F5:3 D5:2 B4:2 C5:5 .:1',
  ];
  const under = [
    'E5:3 C5:3 G4:4 B4:2 C5:4',
    'E5:3 C5:3 A4:4 B4:2 C5:4',
    'D5:3 A4:3 A4:4 G4:2 B4:4',
    'D5:3 D5:3 B4:2 G4:2 E4:5 .:1',
  ];
  const chords = [[60, 64, 67], [60, 64, 69], [57, 62, 65], [59, 62, 65]] as const;
  const roots = [48, 45, 50, 43] as const;
  const pickup = new Sheet(12);
  pickup.line('whistle', 0, 'C6:1 .:1 C6:1 C6:1 .:1 C6:1 .:1 C6:1 C6:4', 0.9);
  pickup.hits('surdo', 0, 'X...X...X.X.', 0.9).hits('caixa', 0, 'ooxoxoxxxXXX', 0.9).hits('tamborim', 0, '......x.xxxx', 0.9);
  pickup.hits('agogo', 0, 'x..x..x.x...', 0.7, 84).hits('timp', 8, 'x.XX', 0.5, N('G2'));

  const loop = new Sheet(64);
  loop.bars('cavaco', hook, 1).bars('cavaco', under, 0.62).bars('flute', hook, 0.85, 0, 0.9).bars('flute', hook, 0.45, 12, 0.9);
  for (let b = 0; b < 4; b++) {
    const at = b * 16;
    const home = b === 3;
    // (The strum: off the beat, off the beat, on it.)
    for (const s of [2, 5, 7, 10, 13, 15]) {
      const c = home && s >= 10 ? chords[0] : chords[b];
      c.forEach((m, i) => loop.add('cavaco', at + s + i * 0.08, 1, m + 12, 0.36));
    }
    const r = roots[b];
    loop.add('sbass', at, 2.6, r, 1).add('sbass', at + 3, 2.6, r + (r > 46 ? -5 : 7), 0.75);
    loop.add('sbass', at + 6, 3.4, r, 0.9).add('sbass', at + 10, 2.6, home ? 48 : r + 12, 0.9).add('sbass', at + 14, 1.8, home ? 43 : [43, 45, 50, 48][(b + 1) % 4] + (b === 1 ? -5 : 0), 0.8);
  }
  // (Horns shout the answer at the end of each pair of lines.)
  loop.chord('stab', 28, 1.6, [60, 64, 69], 0.7).chord('stab', 30, 1.6, [62, 65, 69], 0.7).chord('stab', 58, 3, [60, 64, 67, 72], 0.8);
  loop.groove('surdolo', 4, '.... X... .... X..x', 1).groove('surdo', 4, 'x... .... x... ..x.', 0.7);
  loop.groove('caixa', 4, 'Xoox oXox Xoox oXox', 0.62).groove('tamborim', 4, 'x.x. xx.x .x.x x.x.', 0.75);
  loop.groove('shaker', 4, 'xoXo xoXo xoXo xoXo', 0.8).groove('kick', 4, 'x... x... x... x...', 0.55);
  for (let b = 0; b < 4; b++) loop.hits('agogo', b * 16, 'x..x .... x... ....', 0.6, 84).hits('agogo', b * 16, '.... ..x. ...x x.x.', 0.6, 79);
  loop.hits('crash', 0, 'X', 0.5).add('whistle', 60, 1, N('C6'), 0.5).add('whistle', 62, 2, N('C6'), 0.6);

  const end = new Sheet(14);
  // (Three hits everybody knows are coming: cha, cha, CHA.)
  end.line('flute', 0, 'B4:3 D5:3 C5:7', 0.95).line('cavaco', 0, 'B4:3 D5:3 C5:7').line('flute', 0, 'B5:3 D6:3 C6:7', 0.5);
  end.chord('stab', 0, 2, [59, 62, 65], 0.9).chord('stab', 3, 2, [59, 65, 67], 0.95).chord('stab', 6, 5, [60, 64, 67, 72], 1);
  end.line('sbass', 0, 'G2:3 G2:3 C3:6').hits('surdolo', 0, 'X..X..X').hits('caixa', 0, 'XooXooXxxxo').hits('kick', 0, 'X..X..X').hits('agogo', 0, 'x..x..x', 0.7, 84);
  end.hits('crash', 6, 'X', 0.8).add('whistle', 6, 3, N('C6'), 0.7);

  const la = (at: number, s: string, k = -24): CrowdNote[] => sung(s, 'a', 'l', k, at);
  return {
    id: 'songsamba', bpm: 128, hook, pickup: pickup.done(), loop: loop.done(), end: end.done(),
    first: [[], [], la(0, hook[2]), la(0, hook[3])],
    sing: hook.map((b) => la(0, b)),
    claps: ['....x.......x...', '....x.......x...', '....x.......x...', '....x.....x.x.x.'],
    shout: { at: 6, midi: 60 },
  };
}

// ------------------------------------------------------------------ STADIUM ROCK

/** Two guitars and a drum kit in a tunnel: A, 118 to the minute. "da da DAAA, da da", each time from somewhere new. */
function rock(): Score {
  const hook = [
    'A4:2 A4:2 E5:6 D5:2 C#5:4',
    'G4:2 G4:2 D5:6 C5:2 B4:4',
    'A4:2 A4:2 F#5:6 E5:2 D5:4',
    'C#5:3 B4:3 G4:2 A4:7 .:1',
  ];
  const under = [
    'E4:2 E4:2 C#5:6 B4:2 A4:4',
    'D4:2 D4:2 B4:6 A4:2 G4:4',
    'D4:2 D4:2 D5:6 C#5:2 A4:4',
    'A4:3 G4:3 D4:2 E4:7 .:1',
  ];
  const pickup = new Sheet(12);
  pickup.hits('bigsnare', 0, 'x.xx..xxX.XX', 0.75).hits('kick', 0, 'X...X...X.X.', 1);
  [[2, 50], [4, 50], [5, 48], [9, 45], [10, 43]].forEach(([s, m]) => pickup.add('tom', s, 1.5, m, 0.9));
  pickup.add('power', 0, 3.5, 45, 0.8).add('power', 4, 3.5, 43, 0.85).add('power', 8, 3.8, 40, 1).line('leadgtr', 8, 'E4:1 G4:1 A4:1 B4:1', 0.8);

  const loop = new Sheet(64);
  loop.bars('leadgtr', hook, 1, 0, 0.98).bars('leadgtr', under, 0.55, 0, 0.98);
  const riff = [[45, 45, 45, 45], [43, 43, 43, 43], [50, 50, 50, 50], [45, 43, 45, 45]] as const;
  riff.forEach((r, b) => {
    const at = b * 16;
    if (b < 3) loop.add('power', at, 2.7, r[0], 1).add('power', at + 3, 2.7, r[1], 0.85).add('power', at + 6, 3.7, r[2], 1).add('power', at + 10, 5.6, r[3], 0.95);
    else loop.add('power', at, 2.7, r[0], 1).add('power', at + 3, 2.7, r[1], 0.95).add('power', at + 6, 1.7, r[1], 0.9).add('power', at + 8, 7.6, r[2], 1);
    for (let s = 0; s < 16; s += 2) loop.add('rbass', at + s, 1.8, b === 3 ? (s >= 3 && s < 8 ? 43 : 45) : r[0] > 46 ? 38 : r[0], s % 4 === 0 ? 1 : 0.8);
  });
  loop.groove('kick', 3, 'X..x ..X. X..x ....', 1).hits('kick', 48, 'X..x ..X. X..X ....', 1);
  loop.groove('bigsnare', 3, '.... X... .... X...', 1).hits('bigsnare', 48, '.... X... .... X.xX', 1);
  loop.hits('tom', 58, 'X', 0.8, 50).hits('tom', 59, 'X', 0.8, 47).hits('tom', 61, 'X', 0.8, 43);
  loop.groove('openhat', 4, 'X... x... x... x...', 0.8).groove('hat', 4, '..x. ..x. ..x. ..x.', 0.8);
  loop.hits('crash', 0, 'X', 0.8).hits('crash', 32, 'X', 0.65);

  const end = new Sheet(16);
  end.line('leadgtr', 0, 'C#5:2 B4:1 G4:1 A4:11').line('leadgtr', 4, 'E5:11', 0.55);
  end.add('power', 0, 1.8, 43, 1).add('power', 2, 1.8, 43, 1).add('power', 4, 11, 45, 1).line('rbass', 0, 'G2:2 G2:2 A2:10');
  end.hits('kick', 0, 'X.X.X').hits('bigsnare', 0, 'X.xXX', 1).hits('crash', 4, 'X', 1);

  const oh = (at: number, s: string, up = -12): CrowdNote[] => sung(s, 'o', '', up, at);
  return {
    id: 'songrock', bpm: 118, hook, pickup: pickup.done(), loop: loop.done(), end: end.done(),
    first: [[], oh(4, 'B4:6 A4:2 G4:4'), oh(4, 'D5:6 C#5:2 B4:4'), oh(0, 'C#5:3 B4:3 G4:2 A4:7')],
    sing: [oh(0, 'A4:2 A4:2 C#5:6 B4:2 A4:4'), oh(0, 'G4:2 G4:2 B4:6 A4:2 G4:4'), oh(0, 'A4:2 A4:2 D5:6 C#5:2 B4:4'), oh(0, 'C#5:3 B4:3 G4:2 A4:7')],
    claps: ['....x.......x...', '....x.......x...', '....x.......x...', '....x.......x...'],
    shout: { at: 4, midi: 57 },
  };
}

// ------------------------------------------------------------------ DISCO FEVER

/** A mirror ball over the centre circle: D minor, 122 to the minute. Strings ask, brass answers, the bass never sits down. */
function disco(): Score {
  const hook = [
    'D5:3 C5:3 A4:2 C5:3 D5:5',
    'F5:3 E5:3 D5:2 B4:4 .:4',
    'D5:3 F5:3 D5:2 F5:3 G5:5',
    'A5:3 G5:3 E5:2 C#5:4 .:4',
  ];
  const pickup = new Sheet(12);
  // (The harp glissando of every good disco record: up the scale and over the top.)
  ['A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'B5', 'C6', 'C#6', 'E6'].forEach((n, i) => pickup.add('strings', i, 1.3, N(n), 0.45 + i * 0.04).add('strings', i, 1.3, N(n) - 12, 0.3 + i * 0.03));
  pickup.groove('kick', 1, 'X...X...X...', 1).hits('openhat', 0, '..x...x...x.', 0.9).hits('clap', 0, '....x...x.xX', 0.8);
  pickup.add('pew', 6, 3, 72, 0.7).add('pew', 9, 3, 67, 0.7).line('dbass', 0, 'A2:2 A3:2 A2:2 A3:2 A2:1 B2:1 C3:1 C#3:1');

  const loop = new Sheet(64);
  loop.bars('strings', hook, 1, 0, 0.97).bars('strings', hook, 0.75, -12, 0.97).bars('flute', hook, 0.35, 0, 0.9);
  // Dm7, G7, Bb, A7.
  const chops = [[65, 69, 72], [65, 67, 71], [65, 70, 74], [64, 67, 73]] as const;
  const roots = [38, 43, 46, 45] as const;
  for (let b = 0; b < 4; b++) {
    const at = b * 16;
    const r = roots[b];
    for (let s = 0; s < 16; s += 2) loop.add('dbass', at + s, s % 4 === 0 ? 1.5 : 1.7, s % 4 === 0 ? r : r + 12, s % 4 === 0 ? 1 : 0.85);
    loop.add('dbass', at + 15, 0.9, [42, 45, 44, 37][b], 0.75);
    for (const [s, v] of [[1, 0.5], [2, 0.8], [4, 0.45], [6, 0.85], [7, 0.5], [9, 0.5], [10, 0.8], [13, 0.55], [14, 0.8]] as const) loop.chord('clav', at + s, 0.7, chops[b], v);
    loop.chord('pad', at, 15.5, chops[b], 0.5);
  }
  loop.chord('stab', 26, 1.4, [65, 71, 74, 79], 0.85).chord('stab', 28, 2.6, [67, 71, 74, 79], 1);
  loop.chord('stab', 58, 1.4, [64, 69, 73, 79], 0.85).chord('stab', 60, 2.6, [67, 73, 76, 81], 1);
  loop.groove('kick', 4, 'X... X... X... X...', 1).groove('clap', 3, '.... X... .... X...', 1).hits('clap', 48, '.... X... .... X.xX', 1);
  loop.groove('openhat', 4, '..X. ..X. ..X. ..X.', 0.95).groove('hat', 4, 'xo.o xo.o xo.o xo.o', 0.8);
  loop.hits('crash', 0, 'X', 0.55).add('pew', 30, 2, 70, 0.55).add('pew', 62, 2, 74, 0.55);

  const end = new Sheet(14);
  end.line('strings', 0, 'A5:1 G5:1 E5:1 C#5:1 D5:9').line('strings', 0, 'A4:1 G4:1 E4:1 C#4:1 D4:9', 0.8).line('strings', 4, 'A5:9', 0.5);
  end.line('dbass', 0, 'A2:1 G2:1 E2:1 C#2:1 D2:2 .:1 D3:1 D2:5').chord('stab', 4, 2, [65, 69, 72, 76], 1).chord('stab', 7, 5, [65, 69, 72, 77], 1);
  end.hits('kick', 0, 'X...X..X').hits('clap', 0, '..x.X..X', 1).hits('crash', 4, 'X', 0.9).add('pew', 8, 3, 72, 0.6);

  const oh = (at: number, s: string, up = -24): CrowdNote[] => sung(s, 'o', '', up, at);
  return {
    id: 'songdisco', bpm: 122, hook, pickup: pickup.done(), loop: loop.done(), end: end.done(),
    first: [[], oh(10, 'G3:2 B3:4', 0), oh(0, hook[2]), oh(0, 'A5:3 G5:3 E5:2 C#5:4')],
    sing: [oh(0, hook[0]), oh(0, 'F5:3 E5:3 D5:2 B4:4'), oh(0, hook[2]), oh(0, 'A5:3 G5:3 E5:2 C#5:4')],
    claps: ['....x.......x...', '....x.......x.x.', '....x.......x...', '....x.......x.xx'],
    shout: { at: 4, midi: 62 },
  };
}

// ------------------------------------------------------------------ THE DROP

/** Hands up, wait, NOW: G minor, 128 to the minute. The hook bounces three, three, two against the kick drum. */
function drop(): Score {
  const hook = [
    'G5:2 .:1 G5:2 .:1 F5:2 D5:2 .:1 F5:2 .:1 G5:2',
    'A5:2 .:1 A5:2 .:1 G5:2 F5:2 .:1 D5:2 .:1 C5:2',
    'G5:2 .:1 G5:2 .:1 F5:2 D5:2 .:1 F5:2 .:1 G5:2',
    'Bb5:2 .:1 Bb5:2 .:1 A5:2 F5:2 .:1 G5:4 .:1',
  ];
  const under = [
    'Eb5:2 .:1 Eb5:2 .:1 D5:2 Bb4:2 .:1 D5:2 .:1 Eb5:2',
    'F5:2 .:1 F5:2 .:1 F5:2 C5:2 .:1 A4:2 .:1 A4:2',
    'D5:2 .:1 D5:2 .:1 D5:2 Bb4:2 .:1 D5:2 .:1 D5:2',
    'F5:2 .:1 F5:2 .:1 F5:2 D5:2 .:1 D5:4 .:1',
  ];
  const pads = [[55, 58, 63, 67], [57, 60, 65, 69], [55, 58, 62, 67], [58, 62, 65, 70]] as const;
  const roots = [39, 41, 43, 46] as const;
  const pickup = new Sheet(16);
  pickup.add('riser', 0, 14, 60, 1);
  for (let i = 0; i < 4; i++) pickup.add('snare', i, 1, 60, i % 2 ? 0.3 : 0.45);
  for (let i = 8; i < 24; i++) pickup.add('snare', 4 + (i - 8) * 0.5, 0.5, 60, 0.35 + (i - 8) * 0.03);
  for (let i = 0; i < 8; i++) pickup.add('snare', 12 + i * 0.25, 0.25, 60, 0.7 + i * 0.03);
  pickup.hits('kick', 0, 'X...X...X.X.', 0.8);
  // (The chord climbs with it, then everything stops for half a beat but the crowd.)
  [58, 60, 62, 63, 65, 67, 69].forEach((m, i) => pickup.add('super', i * 2, 1.7, m, 0.25 + i * 0.07).add('super', i * 2, 1.7, m + 12, 0.2 + i * 0.06));

  const loop = new Sheet(64);
  loop.bars('super', hook, 1, 0, 1).bars('super', under, 0.38, 0, 1).bars('super', hook, 0.35, -12, 1);
  for (let b = 0; b < 4; b++) {
    const at = b * 16;
    loop.chord('pad', at, 15.6, pads[b], 0.8);
    // (Between the kicks: the bass you feel in your seat, the growl you hear on a phone.)
    for (const s of [2, 6, 10, 14]) loop.add('reese', at + s, 1.9, roots[b], 1);
    for (const s of [3, 7, 11]) loop.add('reese', at + s + 0.5, 0.5, roots[b] + 12, 0.6);
  }
  loop.groove('bigkick', 3, 'X... X... X... X...', 1).hits('bigkick', 48, 'X... X... X... X.X.', 1);
  loop.groove('clap', 3, '.... X... .... X...', 1).hits('clap', 48, '.... X... .... X.xX', 1);
  loop.groove('openhat', 4, '..X. ..X. ..X. ..X.', 0.8).groove('hat', 4, 'o..o o..o o..o o..o', 0.8);
  loop.hits('crash', 0, 'X', 0.9).hits('crash', 32, 'X', 0.5).hits('boom', 0, 'X', 0.8);

  const end = new Sheet(16);
  end.line('super', 0, 'D5:1 F5:1 A5:2 G5:10').line('super', 0, 'Bb4:1 D5:1 F5:2 D5:10', 0.6).line('super', 4, 'Bb4:10', 0.6).line('super', 4, 'G4:10', 0.6);
  end.chord('pad', 4, 10, [55, 58, 62, 67], 1).add('reese', 0, 1.8, 41, 1).add('reese', 2, 1.8, 38, 1).add('reese', 4, 7, 43, 1);
  end.hits('bigkick', 0, 'X.X.X').hits('clap', 0, 'xxxXX', 1).hits('crash', 4, 'X', 1).hits('boom', 4, 'X', 1);

  const oh = (at: number, s: string, up = -24): CrowdNote[] => sung(s, 'o', '', up, at);
  return {
    id: 'songdrop', bpm: 128, hook, pickup: pickup.done(), loop: loop.done(), end: end.done(),
    first: [oh(0, 'G5:2'), oh(0, 'A5:2'), oh(0, hook[2]), oh(0, hook[3])],
    sing: hook.map((b) => oh(0, b)),
    claps: ['x...x...x...x...', 'x...x...x...x...', 'x...x...x...x...', 'x...x...x...x.x.'],
    shout: { at: 4, midi: 55 },
  };
}

const WRITE: { readonly [k in GoalSongId]: () => Score } = {
  songtrumpet: trumpet, songchip: chip, songsamba: samba, songrock: rock, songdisco: disco, songdrop: drop,
};
const written = new Map<GoalSongId, Score>();

/** A song's sheet music (written out once). */
export function scoreOf(id: GoalSongId): Score {
  let s = written.get(id);
  if (!s) written.set(id, (s = WRITE[id]()));
  return s;
}
