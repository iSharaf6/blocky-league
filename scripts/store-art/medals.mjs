// The Game Center achievement pictures: store-assets/game-center/<id>.png, 1024 by 1024, one per achievement in
// src/meta/achievements.ts (tests/achievements.test.ts checks that none is missing or left over).
//
//   node scripts/store-art/medals.mjs            writes them all
//   node scripts/store-art/medals.mjs --specs    prints what each is drawn from (JSON), for a page that draws its own
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { medal } from './medalDraw.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '../../store-assets/game-center');

const I = {
  ball: '..XXXXXX.. .XX.XX.XX. XX..XX..XX X.XX..XX.X XXX.XX.XXX XXX.XX.XXX X.XX..XX.X XX..XX..XX .XX.XX.XX. ..XXXXXX..',
  tick: '........XX .......XXX ......XXX. XX...XXX.. XXX.XXX... .XXXXX.... ..XXX..... ...X......',
  boot: 'XXXX...... XXXX...... XXXXoX.... XXXXXoXX.. XXXXXXXXX. XXXXXXXXXX XXXXXXXXXX XX.XX.XX.X',
  shield: 'XXXXXXXXXX XXXXXXXXXX XXXX..XXXX XXXX..XXXX XXXX..XXXX .XXX..XXX. .XXXXXXXX. ..XXXXXX.. ...XXXX... ....XX....',
  crown: 'X...XX...X XX..XX..XX XXX.XX.XXX XXXXXXXXXX XXXXXXXXXX XXXXXXXXXX X........X XXXXXXXXXX',
  fire: '.....X.... ....XXX... ...XXXXX.X ...XXXXXXX ..XXXXXXXX .XXXX.XXXX .XXX...XXX .XXX...XXX ..XXXXXXX. ...XXXXX..',
  goal: 'XXXXXXXXXXXX XooooooooooX XooooooooooX XooooXXooooX XoooXXXXoooX XoooXXXXoooX XooooXXooooX',
  chevrons: '....XX.... ...XXXX... ..XXXXXX.. .XXX..XXX. XXX....XXX ....XX.... ...XXXX... ..XXXXXX.. .XXX..XXX. XXX....XXX',
  star: '....XX.... ....XX.... ...XXXX... XXXXXXXXXX .XXXXXXXX. ..XXXXXX.. ..XXXXXX.. .XXX..XXX. XX......XX',
  head: '.oooooooo. .oooooooo. .oXXXXXXo. .XXXXXXXX. .XoXXXXoX. .XoXXXXoX. .XXXXXXXX. .XXooooXX. .XXXXXXXX.',
  whip: '.....X.... .....XX... ..XXXXXXX. .XXXXXXXXX .XX..XXXX. .XX..XX... XX...X.... XX........ XX........ XX........',
  spark: '....XX.... ....XX.... ...XXXX... ..XXXXXX.. XXXXXXXXXX XXXXXXXXXX ..XXXXXX.. ...XXXX... ....XX.... ....XX....',
  swap: '......X... ......XX.. XXXXXXXXX. ......XX.. ......X... ...X...... ..XX...... .XXXXXXXXX ..XX...... ...X......',
  heart: '.XXX..XXX. XXXXXXXXXX XXXXXXXXXX XXXXXXXXXX .XXXXXXXX. ..XXXXXX.. ...XXXX... ....XX....',
  clock: '...XXXX... ....XX.... ..XXXXXX.. .XXX.XXXX. XXXX.XXXXX XXXX....XX XXXXXXXXXX .XXXXXXXX. ..XXXXXX..',
  lock: '...XXXX... ..XX..XX.. ..X....X.. ..X....X.. .XXXXXXXX. .XXXXXXXX. .XXXX.XXX. .XXXX.XXX. .XXXXXXXX. .XXXXXXXX.',
  target: '..XXXXXX.. .X......X. X..XXXX..X X.X....X.X X.X.XX.X.X X.X.XX.X.X X.X....X.X X..XXXX..X .X......X. ..XXXXXX..',
  bolt: '......XXX. .....XXX.. ....XXX... ...XXX.... ..XXXXXXX. .....XXX.. ....XXX... ...XXX.... ..XXX..... ..XX......',
  peak: '....XXXX.. ....XXXXX. ....XXXX.. ....X..... ...XXX.... ..XXXXX... ..XXXXXXX. .XXXXXXXX. XXXXXXXXXX XXXXXXXXXX',
  guard: 'XXXXXXXXXX XXXXXXXXXX XXXXXXXXXX XXXXXXXXXX XXXXXXXXXX .XXXXXXXX. .XXXXXXXX. ..XXXXXX.. ...XXXX... ....XX....',
  snow: '....XX.... .X..XX..X. ..X.XX.X.. ...XXXX... XXXXXXXXXX XXXXXXXXXX ...XXXX... ..X.XX.X.. .X..XX..X. ....XX....',
  moon: '....XXX... ..XXXX.... .XXXX..... .XXXX..... XXXXX..... XXXXX..... .XXXXX...X .XXXXXXXXX ..XXXXXXX. ....XXX...',
  duo: '.XX....XX. .XX....XX. .......... XXXX..XXXX XXXX..XXXX XXXX..XXXX .XX....XX. .XX....XX. .XX....XX.',
  note: '...XXXXXXX ...XXXXXXX ...X.....X ...X.....X ...X.....X ...X.....X .XXX...XXX XXXX..XXXX XXXX..XXXX .XX....XX.',
  film: '.XXXXXXXX. XXXXXXXXXX XXX.XXXXXX XXX..XXXXX XXX...XXXX XXX...XXXX XXX..XXXXX XXX.XXXXXX .XXXXXXXX.',
  run: '.....XX... .....XX... ..XX.XXX.. ...XXXX.XX ....XXXX.. ....XXX... ...XX.XX.. ..XX...XX. .XX.....XX XX........',
  trophy: 'XXXXXXXXXX X.XXXXXX.X X.XXXXXX.X .XXXXXXXX. ..XXXXXX.. ...XXXX... ....XX.... ....XX.... ..XXXXXX.. ..XXXXXX..',
  days: '.XX....XX. XXXXXXXXXX XXXXXXXXXX X........X X.XX..XX.X X........X X.XX..XX.X X........X XXXXXXXXXX',
  up: '....XX.... ...XXXX... ..XXXXXX.. .XXXXXXXX. XXX.XX.XXX ....XX.... ....XX.... ....XX.... ....XX....',
  flag: '.XXXXXXX.. .XXXXXXXX. .XXXXXXX.. .XXXXXX... .XX....... .XX....... .XX....... .XX....... .XX....... XXXX......',
  globe: '..XXXXXX.. .XXoXXoXX. XXoXXXXoXX oooooooooo XXoXXXXoXX XXoXXXXoXX oooooooooo XXoXXXXoXX .XXoXXoXX. ..XXXXXX..',
  stand: '.......XXX .......XXX .....XXXXX .....XXXXX ...XXXXXXX ...XXXXXXX .XXXXXXXXX .XXXXXXXXX',
  gear: '....XX.... .X.XXXX.X. ..XXXXXX.. .XXX..XXX. XXX....XXX XXX....XXX .XXX..XXX. ..XXXXXX.. .X.XXXX.X. ....XX....',
  dome: '....XX.... ..XXXXXX.. .XXXXXXXX. XXXXXXXXXX X.X.XX.X.X X.X.XX.X.X XXXXXXXXXX XXXXXXXXXX',
  sprout: 'XXX....XXX XXXX..XXXX .XXXXXXXX. ..XXXXXX.. ....XX.... ....XX.... ..XXXXXX.. .XXXXXXXX. .XXXXXXXX.',
  portrait: 'XXXXXXXXXX XooooooooX XooXXXXooX XooXXXXooX XooXXXXooX XoooXXoooX XoXXXXXXoX XoXXXXXXoX XXXXXXXXXX',
  glass: 'XXXXXXXXXX .XXXXXXXX. ..XXXXXX.. ...XXXX... ....XX.... ...XXXX... ..XX..XX.. .XX....XX. XXXXXXXXXX',
  shirt: '..XX..XX.. XXXX..XXXX XXXXXXXXXX XXXXXXXXXX .XXXXXXXX. ..XXXXXX.. ..XXXXXX.. ..XXXXXX.. ..XXXXXX.. ..XXXXXX..',
  glove: '..X.X.X... .XX.X.X.X. .XX.X.X.X. .XXXXXXXX. XXXXXXXXX. XXXXXXXXX. .XXXXXXXX. ..XXXXXX.. ..XXXXXX.. ..XXXXXX..',
  wall: 'XXXXoXXXXX XXXXoXXXXX oooooooooo XXoXXXXoXX XXoXXXXoXX oooooooooo XXXXoXXXXX XXXXoXXXXX',
  pass: '......X... ......XX.. X.XXXXXXX. X.XXXXXXXX X.XXXXXXX. ......XX.. ......X...',
};
const F = {
  green: '3cc15a', red: 'ec4a3e', orange: 'e08a0c', purple: '8a55d8', blue: '2f7be8', slate: '6f8196', yellow: 'ffc21a',
  teal: '23b0a0', fire: 'ff6a25', pink: 'e0457f', indigo: '2b3ad8', night: '2a3a63', ice: '3a8fc4',
};

/** id: [icon, field, rim, plate]. Bronze is an easy one, silver a good one, gold a hard one, diamond the very top. */
const SPEC = {
  first_goal: ['ball', 'green', 'bronze'], first_win: ['tick', 'green', 'bronze'], basics: ['boot', 'green', 'bronze'], club_made: ['shield', 'green', 'bronze'],
  wins_10: ['crown', 'pink', 'silver', '10'], wins_50: ['crown', 'pink', 'gold', '50'], wins_100: ['crown', 'pink', 'gold', '100'], wins_250: ['crown', 'pink', 'diamond', '250'],
  streak_5: ['fire', 'fire', 'silver', '5'], streak_10: ['fire', 'fire', 'gold', '10'],
  goals_100: ['goal', 'red', 'silver', '100'], goals_500: ['goal', 'red', 'diamond', '500'],
  level_10: ['chevrons', 'yellow', 'silver', '10'], level_20: ['chevrons', 'yellow', 'gold', '20'], level_30: ['chevrons', 'yellow', 'gold', '30'],
  stars_100: ['star', 'yellow', 'silver', '100'],
  hat_trick: ['ball', 'red', 'silver', '3'], header: ['head', 'red', 'bronze'], long_range: ['whip', 'red', 'bronze'], skill_goal: ['spark', 'red', 'silver'],
  comeback: ['swap', 'fire', 'silver'], comeback_2: ['heart', 'fire', 'gold'], last_gasp: ['clock', 'fire', 'gold'],
  big_win: ['star', 'pink', 'silver', '5'], clean_sheets_10: ['lock', 'slate', 'silver', '10'], shootout: ['target', 'green', 'silver'],
  blitz_win: ['bolt', 'yellow', 'bronze'], legend_win: ['peak', 'purple', 'gold'], legend_clean: ['guard', 'purple', 'gold'],
  all_weather: ['snow', 'ice', 'silver'], night_win: ['moon', 'night', 'bronze'], derby: ['duo', 'orange', 'silver'],
  style_s: ['note', 'purple', 'gold', 'S'], style_all: ['note', 'purple', 'gold', '4'],
  moments_1: ['star', 'teal', 'bronze'], moments_5: ['film', 'teal', 'silver', '5'], moments_all: ['star', 'teal', 'gold'],
  run_3: ['run', 'indigo', 'bronze', '3'], run_champion: ['trophy', 'indigo', 'gold'], run_champion_3: ['trophy', 'indigo', 'gold', '3'],
  days_7: ['days', 'teal', 'silver', '7'],
  promoted: ['up', 'blue', 'silver'], champion: ['trophy', 'blue', 'gold', '1'], national: ['flag', 'blue', 'silver'], elite: ['star', 'blue', 'gold'],
  cup: ['trophy', 'green', 'gold'], continental: ['crown', 'green', 'gold'], world: ['globe', 'green', 'diamond'], treble: ['trophy', 'green', 'diamond', '3'],
  stand: ['stand', 'orange', 'bronze'], facilities: ['gear', 'orange', 'silver', '5'], dome: ['dome', 'orange', 'gold'],
  academy: ['sprout', 'teal', 'silver'], hall_of_fame: ['portrait', 'pink', 'silver'], legacy_5: ['glass', 'purple', 'silver', '5'], new_era: ['shield', 'fire', 'silver', '2'],
  all_rounder: ['shield', 'slate', 'silver', '5'], collector: ['shirt', 'blue', 'bronze', '10'],
};
for (const [track, icon, field] of [['finisher', 'ball', 'red'], ['playmaker', 'pass', 'blue'], ['wall', 'wall', 'slate'], ['magician', 'spark', 'purple'], ['keeper', 'glove', 'orange']]) {
  for (const [tier, rim, plate] of [[1, 'bronze', 'I'], [3, 'silver', 'III'], [5, 'gold', 'V'], [8, 'diamond', 'VIII']]) SPEC[`${track}.${tier}`] = [icon, field, rim, plate];
}
const specs = Object.fromEntries(Object.entries(SPEC).map(([id, [icon, field, rim, plate = '']]) => [`bl.ach.${id}`, { rows: I[icon].split(' '), field: F[field], rim, plate }]));

/** A grid of colours as a PNG, every cell `k` pixels across (8 bits a channel, no alpha: Apple refuses transparency). */
function png(grid, k = 8) {
  const n = grid.length * k;
  const raw = Buffer.alloc((n * 3 + 1) * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) raw.writeUIntBE(parseInt(grid[(y / k) | 0][(x / k) | 0], 16), y * (n * 3 + 1) + 1 + x * 3, 3);
  const table = Array.from({ length: 256 }, (_, i) => { let c = i; for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const chunk = (type, data) => {
    const b = Buffer.concat([Buffer.from(type), data]);
    let c = 0xffffffff;
    for (const v of b) c = table[(c ^ v) & 255] ^ (c >>> 8);
    const len = Buffer.alloc(4), crc = Buffer.alloc(4);
    len.writeUInt32BE(data.length); crc.writeUInt32BE((c ^ 0xffffffff) >>> 0);
    return Buffer.concat([len, b, crc]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(n, 0); head.writeUInt32BE(n, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

if (process.argv.includes('--specs')) console.log(JSON.stringify(specs));
else {
  mkdirSync(OUT, { recursive: true });
  for (const f of readdirSync(OUT)) if (f.endsWith('.png') && !specs[f.slice(0, -4)]) rmSync(join(OUT, f));
  for (const [id, s] of Object.entries(specs)) writeFileSync(join(OUT, `${id}.png`), png(medal(s)));
  console.log(`store-assets/game-center: ${Object.keys(specs).length} medals`);
}
