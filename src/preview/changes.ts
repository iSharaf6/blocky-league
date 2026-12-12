/**
 * THE V1.2.0 PREVIEW (preview.html only, built by `npm run build:preview` into dist-preview/): the real game with a
 * small solid panel, V1.2.0 CHANGES, one button per change. A button reloads the page with ?go=<id> (every scene from a
 * clean start, never a match left running under the next one), then jumps straight to that change with the dev hooks
 * (window.__bl, __road, __unveil, __blaudio: import.meta.env.DEV only, which the preview build turns on).
 *
 * Nothing imports this file but preview.html, so none of it is in index.html or the web, CrazyGames, Poki, itch or iOS
 * builds. Game modules are only reached through the hooks or a dynamic import after the game has booted (the same
 * module the game already runs, never a second copy), and read through loose shapes, so a change to their types never
 * breaks the release typecheck. A change whose code has not landed yet shows COMING and says so in the console.
 */

type Vec = { x: number; y: number; z: number };
interface Ball { pos: Vec; vel: Vec; spin?: Vec; owner: number; held: boolean; lastTouch: number; lastTouchSide: number; inGoal: number }
interface Plr { idx: number; pos: { x: number; z: number } }
interface Match {
  phase: string;
  half: number;
  clock: number;
  score: number[];
  kickId: number;
  shooter: number;
  shotSide: number;
  shotKick: number;
  shotClock: number;
  shotWasOnTarget: boolean;
  cfg: { halfLength: number; humanSide: number };
  ball: Ball;
  attackDir(side: number): number;
  teamPlayers(side: number): Plr[];
  keeperOf(side: number): Plr | undefined;
}
interface Session { match: Match; paused: boolean; continueSecondHalf(): void }
interface Save { settings: { difficulty: number; halfMinutes: number }; career?: unknown }
interface App { save: Save; persist(): void; startMatch(req: object): void; mainMenu(): void }
interface Bl {
  readonly session: Session | null;
  app: App;
  world: { renderer: { getContext(): WebGLRenderingContext } };
  key(code: string, down: boolean): void;
  score(mine: number, theirs: number): boolean;
  stability?: { readonly lost: boolean };
}
interface Road { found(name?: string): void; statsSeason(my?: number, their?: number): void; open(): void }
type Kit = Record<string, unknown> & { shirt: number; shirt2: number; pattern: string };
interface Seed { name: string; short: string; kit: Kit }
interface Team { kit: Kit }
interface Club { name: string; short: string; kit: Kit; squad: (Record<string, unknown> & { id: string; role: string })[] }
interface Career { club?: Club | null; season?: { winter?: unknown } | null; ground?: unknown }
interface Win {
  __bl?: Bl;
  __road?: Road;
  __unveil?: { play: unknown };
  __blaudio?: { toHalftime(): string };
  __tifo?: { play?: () => unknown };
}

const w = window as unknown as Win;
const RECOVERY_KEY = 'blockyleague.match.v1';
const COMING_KEY = 'bl-preview-coming';

// ------------------------------------------------------------------ the game's own modules, once it has booted

// (Only modules with no CSS: importing a screen's module from here would split its CSS into a chunk of its own and
// could change the cascade from the real game's. The screens are reached by the hooks and their own buttons instead.)
const dataMod = async () =>
  (await import('../meta/data')) as unknown as { PRESET_CLUBS: Seed[]; KIT_COLORS: Record<string, number>; makeTeam(seed: Seed): Team; resolveKitClash(a: Kit, b: Kit): Kit };
const pitchMod = async () => (await import('../sim/constants')) as unknown as { HALF_L: number; BALL_R?: number };
/** TIFO (another engineer's, landing): present once src/game/tifoShow.ts exists (an empty glob until then, never a build error). */
const tifoFiles = import.meta.glob('../game/tifoShow.ts');

// ------------------------------------------------------------------ the changes

interface Change {
  id: string;
  label: string;
  /** False: its code has not landed in this build yet (the button shows COMING). */
  ready?: () => boolean;
  run: (bl: Bl) => Promise<string>;
}

const CHANGES: Change[] = [
  { id: 'sto', label: 'NEW STO KIT', run: stoKit },
  { id: 'kit', label: 'KIT EDITOR', run: kitEditor },
  { id: 'awards', label: 'AWARDS NIGHT', ready: () => typeof w.__road?.statsSeason === 'function', run: awardsNight },
  { id: 'unveil', label: 'SIGNING UNVEIL', ready: () => typeof w.__unveil?.play === 'function', run: signingUnveil },
  { id: 'gasp', label: 'LAST GASP', run: lastGasp },
  { id: 'winter', label: 'WINTER CUP', run: winterCup },
  { id: 'crowdlow', label: 'LOW DIVISION CROWD', run: (bl) => crowd(bl, false) },
  { id: 'crowdtop', label: 'TOP DIVISION CROWD', run: (bl) => crowd(bl, true) },
  { id: 'restart', label: 'KICK OFF AFTER GOAL', run: kickOffAfterGoal },
  { id: 'half', label: 'HALF TIME', ready: () => typeof w.__blaudio?.toHalftime === 'function', run: halfTime },
  { id: 'pad', label: 'CONTROLLER MENUS', run: controllerMenus },
  { id: 'crash', label: 'CRASH RECOVERY', run: crashRecovery },
  { id: 'tifo', label: 'TIFO', ready: () => Object.keys(tifoFiles).length > 0, run: tifo },
  { id: 'giant', label: 'TIFO CAPTAIN GIANT', ready: () => Object.keys(tifoFiles).length > 0, run: (bl) => tifoAs(bl, 'figure') },
  { id: 'cloth', label: 'TIFO CAPTAIN CLOTH', ready: () => Object.keys(tifoFiles).length > 0, run: (bl) => tifoAs(bl, 'unroll') },
  { id: 'pass', label: 'CLUB PASS EVERY 30 DAYS', run: clubPass },
];

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Poll until `fn` gives something (every 100 ms), or throw after `ms`. */
async function waitFor<T>(fn: () => T | null | undefined | false, ms: number, what: string): Promise<T> {
  const end = performance.now() + ms;
  for (;;) {
    let v: T | null | undefined | false = null;
    try {
      v = fn();
    } catch {
      v = null;
    }
    if (v) return v;
    if (performance.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(100);
  }
}

/** A quick match: Stonehaven United (STO, the new navy and gold sash) at home against the AI, in daylight. */
async function quick(bl: Bl, o: { level?: number; attendance?: number; intro?: boolean; knockout?: boolean } = {}): Promise<Session> {
  const d = await dataMod();
  const sto = d.PRESET_CLUBS.find((c) => c.short === 'STO') ?? d.PRESET_CLUBS[0];
  const rival = d.PRESET_CLUBS.find((c) => c.short === 'FOX') ?? d.PRESET_CLUBS.find((c) => c.short !== sto.short) ?? d.PRESET_CLUBS[1];
  const home = d.makeTeam(sto);
  const away = d.makeTeam(rival);
  const s = bl.app.save.settings;
  bl.app.startMatch({
    kind: 'quick', home, away, kits: [home.kit, d.resolveKitClash(home.kit, away.kit)], humanSide: 0,
    difficulty: s.difficulty, halfMinutes: s.halfMinutes, attendance: o.attendance ?? 0.9, stadiumLevel: o.level ?? 5,
    timeOfDay: 'day', weather: 'clear', skipIntro: !o.intro, knockout: !!o.knockout,
    reward: () => ({ coins: 0, label: 'PREVIEW MATCH' }), onDone: () => bl.app.mainMenu(),
  });
  return waitFor(() => bl.session, 15000, 'the match');
}

/** Wait for open play (the kick-off taken: by the AI, by itself, or a SPACE press for the human's). */
async function waitPlay(bl: Bl, ms = 40000): Promise<Match> {
  const end = performance.now() + ms;
  let pressedAt = performance.now();
  for (;;) {
    const m = bl.session?.match;
    if (m && m.phase === 'play' && !bl.session?.paused) return m;
    if (performance.now() > end) throw new Error('timed out waiting for open play');
    // (Paused by itself while the scene was being set up, a window without focus: its own RESUME.)
    if (bl.session?.paused) {
      const resume = [...document.querySelectorAll<HTMLElement>('#ui button')].find((b) => b.offsetParent !== null && (b.textContent ?? '').trim() === 'RESUME');
      if (resume) {
        resume.click();
        await sleep(400);
        continue;
      }
    }
    if (m && m.phase === 'kickoff' && performance.now() - pressedAt > 3500) {
      pressedAt = performance.now();
      bl.key('Space', true);
      await sleep(90);
      bl.key('Space', false);
    }
    await sleep(100);
  }
}

/** A clean strike into the far corner by the human's striker from six yards out (the keeper caught on the other post). */
async function strike(bl: Bl): Promise<boolean> {
  const s = bl.session;
  if (!s) return false;
  const m = s.match;
  const { HALF_L } = await pitchMod();
  const hs = m.cfg.humanSide === 1 ? 1 : 0;
  const ad = m.attackDir(hs);
  const gx = ad * HALF_L;
  const keeper = m.keeperOf(hs === 0 ? 1 : 0);
  if (keeper) {
    keeper.pos.x = gx - ad * 1.2;
    keeper.pos.z = 3.1;
  }
  const team = m.teamPlayers(hs);
  const striker = team[team.length - 1];
  const b = m.ball;
  b.owner = -1;
  b.held = false;
  b.inGoal = 0;
  b.pos.x = gx - ad * 5.5;
  b.pos.y = 0.2;
  b.pos.z = -0.8;
  if (striker) {
    striker.pos.x = b.pos.x - ad * 1.6;
    striker.pos.z = b.pos.z + 0.4;
  }
  b.vel.x = ad * 22;
  b.vel.y = 2.4;
  b.vel.z = -7;
  if (b.spin) b.spin.x = b.spin.y = b.spin.z = 0;
  if (striker) {
    b.lastTouch = striker.idx;
    b.lastTouchSide = hs;
    m.kickId++;
    m.shooter = striker.idx;
    m.shotSide = hs;
    m.shotKick = m.kickId;
    m.shotClock = 0;
    m.shotWasOnTarget = true;
  }
  try {
    await waitFor(() => m.phase === 'goal', 2500, 'the goal');
    return true;
  } catch {
    // (Blocked on the way in: the goal is given as the sim gives one, so the scene still plays.)
    console.info('[preview] the strike was stopped on its way in: the goal is given directly');
    (m as unknown as { goal(side: number): void }).goal(hs);
    return m.phase === 'goal';
  }
}

async function stoKit(bl: Bl): Promise<string> {
  await quick(bl, { intro: true });
  return 'STONEHAVEN UNITED IN THE NEW NAVY AND GOLD SASH. THE LINE UP SHOWS THE KIT, THEN PLAY ON';
}

/**
 * A Road to Glory club founded fresh for this scene (so no other scene's season, summary or ceremony is in the way),
 * as the live CareerState: __road.found keeps it in the save.
 */
async function founded(bl: Bl): Promise<Career & { club: Club }> {
  const road = await waitFor(() => w.__road, 8000, '__road');
  bl.app.save.career = undefined;
  bl.app.persist();
  road.found('Preview Rovers');
  return waitFor(() => {
    const st = bl.app.save.career as Career | undefined;
    return st?.club ? (st as Career & { club: Club }) : null;
  }, 5000, 'the club');
}

/** Press a game button as a tap would, once it is on screen. */
async function press(selector: string, what: string, ms = 6000): Promise<void> {
  const el = await waitFor(() => document.querySelector<HTMLElement>(`#ui ${selector}`), ms, what);
  el.click();
  await sleep(250);
}

async function kitEditor(bl: Bl): Promise<string> {
  const st = await founded(bl);
  const d = await dataMod();
  // Blue and red, in the sash every banned stripe becomes: the stripes, hoops and halves picks show greyed.
  st.club.kit = { ...st.club.kit, shirt: d.KIT_COLORS.blue, shirt2: d.KIT_COLORS.red, pattern: 'sash' };
  bl.app.persist();
  // MY CLUB on the hub, then its KIT tab.
  bl.app.mainMenu();
  await press('[data-a="club"]', 'MY CLUB');
  await press('[data-a="tab"][data-v="kit"]', 'the KIT tab');
  return 'A BLUE AND RED KIT. STRIPES, HOOPS AND HALVES ARE GREYED. TAP STRIPES TO SEE WHY';
}

async function awardsNight(bl: Bl): Promise<string> {
  const road = await waitFor(() => w.__road, 8000, '__road');
  const st = await founded(bl);
  // (This season without the Winter Cup: __road.statsSeason plays league and cup matches only, and a Winter Cup tie
  // would stop it at the first one. null is a season the event has passed by: meta/winterCup.ts joinWinter.)
  if (st.season) st.season.winter = null;
  bl.app.persist();
  await sleep(200);
  road.statsSeason(3, 1);
  // The season's own cards come first (a cup won, each objective done): tapped through, as a player would, up to the
  // ceremony. Only a card's go-on button, never one that leaves the season (START SEASON 2 and the like).
  const onward = new Set(['CONTINUE', 'NEXT', 'GREAT!', 'COLLECT', 'OK', 'NICE!', 'CLAIM']);
  const end = performance.now() + 30000;
  while (!document.querySelector('.an-wrap') && performance.now() < end) {
    const btns = [...document.querySelectorAll<HTMLElement>('#ui button')].filter((b) => b.offsetParent !== null && onward.has((b.textContent ?? '').trim()));
    btns[btns.length - 1]?.click();
    await sleep(700);
  }
  if (!document.querySelector('.an-wrap')) throw new Error('the ceremony did not start');
  return 'A WHOLE SEASON PLAYED. THE SEASON REVIEW AND THE AWARDS CEREMONY FOLLOW THE SUMMARY';
}

async function signingUnveil(bl: Bl): Promise<string> {
  const st = await founded(bl);
  await sleep(300);
  const club = st.club;
  const base = club.squad.find((p) => p.role === 'FW') ?? club.squad[club.squad.length - 1];
  const player = { ...base, id: `preview${Date.now().toString(36)}` };
  const play = w.__unveil?.play as ((club: Club, list: object[], where?: object) => boolean) | undefined;
  const ok = !!play?.(club, [{ player, cost: { kind: 'fee', coins: 1250 } }], { ground: st.ground });
  if (!ok) throw new Error('the unveil could not start');
  return 'A NEW SIGNING UNVEILED IN YOUR GROUND. TAP OR SPACE SKIPS IT';
}

async function lastGasp(bl: Bl): Promise<string> {
  const audio = await waitFor(() => w.__blaudio, 8000, '__blaudio');
  const s = await quick(bl);
  await waitPlay(bl);
  audio.toHalftime();
  await waitFor(() => s.match.phase === 'halftime', 3000, 'half time');
  s.continueSecondHalf();
  const m = await waitPlay(bl);
  // 89:00 and level: the clock chip pulses red, then the winner goes in.
  m.clock = m.cfg.halfLength * (44 / 45) + 0.2;
  bl.score(1, 1);
  await sleep(350);
  await strike(bl);
  return 'LEVEL AT 89 MINUTES, THEN THE WINNER. THE HOLD, THE SLOW MOTION AND THE LAST GASP BANNER';
}

async function winterCup(bl: Bl): Promise<string> {
  const st = await founded(bl);
  await sleep(300);
  if (!st.season?.winter) {
    coming('winter', 'the season has no Winter Cup in this build (meta/winterCup.ts joinWinter did not add one)');
    return 'WINTER CUP IS COMING. IT IS NOT IN THIS BUILD YET';
  }
  // The Road to Glory hub, then its CUPS tab.
  await press('[data-a="tab"][data-v="cup"]', 'the CUPS tab');
  return 'ROAD TO GLORY, CUPS TAB. THE WINTER CUP IN THE SNOW, ITS ROUNDS AND PRIZES';
}

async function crowd(bl: Bl, top: boolean): Promise<string> {
  await quick(bl, top ? { level: 5, attendance: 0.98, intro: true } : { level: 1, attendance: 0.47, intro: true });
  return top
    ? 'A TOP DIVISION BOWL ALL BUT SOLD OUT. EVERY FAN A LITTLE BLOCKY PERSON'
    : 'A LOW DIVISION GROUND ABOUT HALF FULL. THE FRONT ROWS AND THE MIDDLE FILL FIRST';
}

async function kickOffAfterGoal(bl: Bl): Promise<string> {
  await quick(bl);
  await waitPlay(bl);
  await sleep(800);
  await strike(bl);
  return 'A GOAL, ITS REPLAY, THEN THE KICK OFF. WATCH THE NET, THE POSTS AND THE CENTRE CIRCLE';
}

async function halfTime(bl: Bl): Promise<string> {
  const audio = await waitFor(() => w.__blaudio, 8000, '__blaudio');
  await quick(bl);
  await waitPlay(bl);
  await sleep(1200);
  audio.toHalftime();
  return 'THE HALF TIME WHISTLE, THE TUNNEL AND THE HALF TIME SCREEN. SPACE STARTS THE SECOND HALF';
}

/** A virtual standard pad on top of any real one (navigator.getGamepads): the panel's pad buttons press it. */
let padPress: ((button: number) => void) | null = null;
function installPad(): (button: number) => void {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
  const pad = { id: 'PREVIEW PAD (STANDARD GAMEPAD)', index: 3, connected: true, mapping: 'standard', timestamp: performance.now(), axes: [0, 0, 0, 0], buttons, hapticActuators: [], vibrationActuator: null };
  const nav = navigator as unknown as { getGamepads?: () => (Gamepad | null)[] | null };
  const real = typeof nav.getGamepads === 'function' ? nav.getGamepads.bind(navigator) : null;
  Object.defineProperty(navigator, 'getGamepads', {
    configurable: true,
    value: () => {
      let list: (Gamepad | null)[] = [];
      try {
        list = real ? Array.from(real() ?? []) : [];
      } catch {
        list = [];
      }
      return [...list, pad as unknown as Gamepad];
    },
  });
  return (i: number) => {
    const b = buttons[i];
    if (!b) return;
    b.pressed = b.touched = true;
    b.value = 1;
    pad.timestamp = performance.now();
    setTimeout(() => {
      b.pressed = b.touched = false;
      b.value = 0;
      pad.timestamp = performance.now();
    }, 280);
  };
}

async function controllerMenus(_bl: Bl): Promise<string> {
  padPress = installPad();
  const pad = document.querySelector<HTMLElement>('.pv-pad');
  if (pad) pad.hidden = false;
  return 'A PAD WORKS IN EVERY MENU. USE THE PAD BELOW OR PLUG ONE IN. ARROWS MOVE, A PRESSES, B GOES BACK';
}

async function crashRecovery(bl: Bl): Promise<string> {
  await quick(bl);
  await sleep(1500);
  const gl = bl.world.renderer.getContext();
  const ext = gl.getExtension('WEBGL_lose_context');
  if (!ext) throw new Error('this browser cannot simulate a lost graphics context');
  ext.loseContext();
  status('GRAPHICS CONTEXT LOST ON PURPOSE. THE GAME HOLDS AND SAYS GRAPHICS RESTARTING');
  await sleep(2500);
  ext.restoreContext();
  await waitFor(() => bl.stability?.lost === false || !gl.isContextLost(), 8000, 'the restore');
  return 'GRAPHICS LOST AND RESTORED MID MATCH. THE MATCH WAITS ON THE PAUSE MENU, NOTHING LOST';
}

async function tifo(bl: Bl): Promise<string> {
  // (Wired loosely until the cutscene's own entry is known: a home big match, sold out, from the walk out, plus the
  // cutscene's dev hook if it has one.) A fresh preview save would make it the tutorial match, which never has one.
  (bl.app.save as { seenTutorial?: boolean }).seenTutorial = true;
  await quick(bl, { level: 5, attendance: 1, intro: true });
  if (typeof w.__tifo?.play === 'function') w.__tifo.play();
  return 'A HOME BIG MATCH, SOLD OUT. THE TIFO GOES UP AS THE TEAMS WALK OUT';
}

/** One tifo design for sure (the dev hook game/tifoShow.ts reads): the captain raised as a giant, or on the cloth. */
async function tifoAs(bl: Bl, design: 'figure' | 'unroll'): Promise<string> {
  (window as unknown as { __tifoForce?: string }).__tifoForce = design;
  await tifo(bl);
  return design === 'figure'
    ? 'THE HOME END RAISES A GIANT OF ITS CAPTAIN, THE REAL PLAYER MODEL IN THE CLUB KIT, THE CREST ON TWO POLES'
    : 'THE HOME END UNROLLS A CLOTH PAINTED WITH ITS CAPTAIN, DRAWN FROM THE REAL PLAYER MODEL';
}

async function clubPass(bl: Bl): Promise<string> {
  // The hub's CLUB PASS tile: this season, its days left, its two headline awards (PREVIEW shows each) and the tiers.
  bl.app.mainMenu();
  await press('[data-a="season"]', 'the CLUB PASS tile');
  return 'THE CLUB PASS. A NEW SEASON EVERY 30 DAYS FOR EACH PLAYER, TWO HEADLINE AWARDS FROM A POOL OF 40, REACHED REWARDS ARE KEPT';
}

// ------------------------------------------------------------------ the panel

function comingSet(): Set<string> {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(COMING_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

/** A change that isn't callable in this build: its button says COMING, and the console says why. */
function coming(id: string, why: string): void {
  console.info(`[preview] ${id} is COMING: ${why}`);
  const set = comingSet();
  set.add(id);
  try {
    sessionStorage.setItem(COMING_KEY, JSON.stringify([...set]));
  } catch {
    // (Private mode: the mark lasts this page only.)
  }
  document.querySelector(`.pv-go[data-go="${id}"]`)?.classList.add('coming');
}

function status(text: string): void {
  const el = document.querySelector('.pv-status');
  if (el) el.textContent = text;
}

function panel(active: string | null): void {
  const box = document.createElement('aside');
  box.className = 'pv';
  box.setAttribute('aria-label', 'V1.2.0 changes');
  box.innerHTML = `<div class="pv-head"><b>V1.2.0 CHANGES</b><button class="pv-hide" type="button" tabindex="-1">HIDE</button></div>
    <div class="pv-grid">${CHANGES.map((c) => `<button class="pv-go${c.id === active ? ' on' : ''}" type="button" tabindex="-1" data-go="${c.id}">${c.label}</button>`).join('')}</div>
    <p class="pv-status" role="status">${active ? 'LOADING' : 'PICK A CHANGE. EACH ONE STARTS FROM A FRESH LOAD'}</p>
    <div class="pv-pad" hidden>
      <span></span><button type="button" tabindex="-1" data-pad="12">UP</button><span></span>
      <button type="button" tabindex="-1" data-pad="14">LEFT</button><button class="pv-a" type="button" tabindex="-1" data-pad="0">A</button><button type="button" tabindex="-1" data-pad="15">RIGHT</button>
      <button class="pv-b" type="button" tabindex="-1" data-pad="1">B</button><button type="button" tabindex="-1" data-pad="13">DOWN</button><span></span>
    </div>`;
  const tab = document.createElement('button');
  tab.className = 'pv-tab';
  tab.type = 'button';
  tab.tabIndex = -1;
  tab.textContent = 'V1.2.0';
  tab.hidden = true;
  // (Never takes the focus: SPACE and the pad stay the game's, and the game's focused button stays focused.)
  for (const el of [box, tab]) {
    el.addEventListener('mousedown', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.addEventListener('keydown', (e) => e.preventDefault());
  }
  box.addEventListener('click', (e) => {
    e.stopPropagation();
    const t = (e.target as HTMLElement).closest('button');
    if (!t) return;
    t.blur();
    if (t.classList.contains('pv-hide')) {
      box.hidden = true;
      tab.hidden = false;
      return;
    }
    const padBtn = t.getAttribute('data-pad');
    if (padBtn !== null) {
      padPress?.(Number(padBtn));
      return;
    }
    const id = t.getAttribute('data-go');
    if (!id || t.classList.contains('coming')) return;
    location.assign(`${location.pathname}?go=${encodeURIComponent(id)}`);
  });
  tab.addEventListener('click', (e) => {
    e.stopPropagation();
    tab.hidden = true;
    box.hidden = false;
  });
  document.body.append(box, tab);
  for (const id of comingSet()) box.querySelector(`.pv-go[data-go="${id}"]`)?.classList.add('coming');
}

async function start(): Promise<void> {
  const go = new URLSearchParams(location.search).get('go');
  const change = CHANGES.find((c) => c.id === go) ?? null;
  // (A match left by the last scene is never brought back over this one.)
  if (change) {
    try {
      localStorage.removeItem(RECOVERY_KEY);
    } catch {
      // (No storage: nothing to bring back either.)
    }
  }
  panel(change?.id ?? null);
  const bl = await waitFor(() => w.__bl, 60000, 'the game');
  // Past the title screen, as TAP TO PLAY does.
  const title = await waitFor(() => document.querySelector<HTMLElement>('#ui [data-a="start"]') ?? (bl.session ? document.body : null), 30000, 'the title');
  if (title !== document.body) title.click();
  await sleep(500);
  // The hooks the dev modules add as they load.
  await sleep(400);
  for (const c of CHANGES) {
    if (c.ready && !c.ready()) coming(c.id, c.id === 'tifo' ? 'src/game/tifoShow.ts has not landed yet' : `its dev hook is missing in this build`);
  }
  if (!change) return;
  if (document.querySelector(`.pv-go[data-go="${change.id}"]`)?.classList.contains('coming')) {
    status(`${change.label} IS COMING. IT IS NOT IN THIS BUILD YET`);
    return;
  }
  status(`LOADING ${change.label}`);
  try {
    status(await change.run(bl));
    console.info(`[preview] ${change.id} ready`);
    // Out of the way once the scene is up (the V1.2.0 tab brings it back); the pad scene keeps its pad on screen.
    if (change.id !== 'pad') {
      setTimeout(() => {
        const box = document.querySelector<HTMLElement>('.pv');
        const tab = document.querySelector<HTMLElement>('.pv-tab');
        if (box && tab && !box.hidden) {
          box.hidden = true;
          tab.hidden = false;
        }
      }, 2500);
    }
  } catch (e) {
    console.warn(`[preview] ${change.id} could not run:`, e);
    status(`${change.label} COULD NOT RUN HERE. PRESS IT AGAIN`);
  }
}

void start();
