/**
 * GOAL SONGS (meta/shop.ts sells them, core/save.ts DECOR_SLOTS 'song'): you score, home or away, and the ground plays
 * your song while the stand claps and sings along.
 *
 * - The tunes are written in audio/songScores.ts and recorded by audio/songSynth.ts, once, as the match loads. A goal
 *   plays that recording: one voice (the last word is a second), so nothing is built in the middle of a goal.
 * - The pickup rides in on the goal's roar and the hook's first beat lands on the celebration's big moment (PEAK_S). The
 *   hook goes round for as long as the goal is on screen, softer under the replay, and the last word is played from the
 *   next beat once play is about to restart or the player taps on: it is never cut dead.
 * - The crowd's part is sung and clapped by the crowd's own voices (audio/sfx.ts singAlong), a bar at a time.
 * - DJ DROP and ROCKSTAR have a beat of their own that the team moves to: the song is recorded at that beat, and its
 *   hook comes in on the drop and on the big chord.
 * - Yours alone: your own goals, on your own device (online the other player hears their own ground). It needs MUSIC on,
 *   and CROWD for the singing. A LAST GASP goal keeps its own music (game/matchSession.ts asks for no song then).
 *
 * game/matchSession.ts calls begin, goal, follow (every frame) and end; the shop calls previewGoalSong and stopGoalSong.
 */
import type { CrowdNote, Score } from './songScores';
import type { RenderedSong } from './songSynth';
import { sfx, type Sfx, type SungNote, type Stand } from './sfx';

/** Saved and owned (core/save.ts DECOR_IDS): never rename or drop one. */
export const GOAL_SONG_IDS = ['songtrumpet', 'songchip', 'songsamba', 'songrock', 'songdisco', 'songdrop'] as const;
export type GoalSongId = (typeof GOAL_SONG_IDS)[number];
export const isGoalSong = (id: string | null | undefined): id is GoalSongId => (GOAL_SONG_IDS as readonly string[]).includes(id ?? '');

/** What the player needs from the sound engine (a stand-in in tests). */
export type SongStage = Pick<Sfx, 'songDeck' | 'songHold' | 'singAlong' | 'hushSong' | 'duck' | 'unlock' | 'musicState'>;
/** The recording desk, fetched when a song is first wanted. */
export interface SongDesk {
  record(id: GoalSongId, sampleRate: number, beat?: number): Promise<RenderedSong>;
  score(id: GoalSongId): Score;
}

/** The big moment of each celebration, in seconds from its start (render/celebration.ts): the hook lands on it. */
export const PEAK_S: { readonly [celebration: string]: number } = {
  classic: 1.5, knee: 1.5, shush: 1.6, plane: 1.5, robot: 1.5, backflip: 1.95, pile: 1.7,
  bowling: 1.75, leapfrog: 1.6, shoulders: 1.6,
  jetpack: 1.62, djdrop: 2.38, throne: 2.24, trexride: 1.78, ufolift: 1.62, racecar: 1.74, cannon: 2.74, rockstar: 2.42, surfwave: 1.56,
};
const PEAK_ANY = 1.55;
/**
 * Celebrations with a beat of their own (s): the song is played at that beat, so the jumps and the windmills are its own
 * (render/celebration.ts DJT, render/celebShows.ts RK). ROCKSTAR's guitar stays quiet for it (Sfx.showSound).
 */
export const CELEBRATION_BEAT: { readonly [celebration: string]: number } = { djdrop: 0.43, rockstar: 0.46 };

/** The roar gets this long to itself (s), and the goal's hit stop holds the picture back by this much. */
const ROAR_FIRST_S = 0.2;
const HOLD_S = 0.05;
/** Level under a replay. The song sits on the music's bus, which MUSIC and the mute already turn off. */
const UNDER_REPLAY = 0.62;
/** ...and in the shop, where there is no roar to sing over. */
const IN_SHOP = 0.5;
/** Going to the last word: how fast the loop gets out of its way (s). */
const HANDOVER_S = 0.06;
/** A goal that never moves on (it always does): the song ends itself after this long (s). */
const LONGEST_S = 24;
/** How often the crowd's part and the settings are looked at (ms), and how far ahead a bar of it is booked (s). */
const PUMP_MS = 100;
const AHEAD_S = 0.32;
/** Recordings kept while the shop is being tried out. */
const SHELF = 3;
/** How hard the stand sings next to an ordinary chant. */
const CROWD_K = 0.62;

type State = 'off' | 'on' | 'ending' | 'held';

/** One song sounding: its nodes, and the audio times it is counted from. */
interface Playing {
  ctx: AudioContext;
  rec: RenderedSong;
  score: Score;
  level: GainNode;
  gate: GainNode;
  src: AudioBufferSourceNode;
  last: AudioBufferSourceNode | null;
  /** When it is first heard, when the hook's first beat falls, the next bar for the crowd, when the last word is over. */
  from: number;
  hookAt: number;
  bar: number;
  endsAt: number;
  stand: Stand;
  preview: boolean;
}

/** (Neither the band nor its sheet music is in the page until a song is owned or tried.) */
async function realDesk(): Promise<SongDesk | null> {
  const [synth, scores] = await Promise.all([import('./songSynth'), import('./songScores')]);
  return synth.canRender() ? { record: (id, rate, beat) => synth.renderSong(id, rate, beat), score: scores.scoreOf } : null;
}

export class GoalSongPlayer {
  private desk: SongDesk | null = null;
  private readonly shelf = new Map<string, Promise<RenderedSong | null>>();
  private ready = new Map<string, RenderedSong>();
  /** The match's song and the celebration it goes with. */
  private mine: GoalSongId | null = null;
  private celebration = '';
  private now: Playing | null = null;
  private state: State = 'off';
  private under = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** The preview asked for last (one tapped while another is still being recorded wins). */
  private ask = 0;

  constructor(private readonly out: SongStage = sfx, private readonly open: () => Promise<SongDesk | null> = realDesk) {}

  // ---- the match

  /** A match starts: `id` the song worn (none: the ordinary goal music), `celebration` the scorer's move. */
  begin(id: string | undefined, celebration?: string): void {
    this.stopPreview();
    this.stop(0.1);
    this.mine = isGoalSong(id) ? id : null;
    this.celebration = celebration ?? '';
    // (What the shop was trying out is let go: a match keeps one recording.)
    this.keep(0);
    if (this.mine) void this.prepare(this.mine, CELEBRATION_BEAT[this.celebration]);
  }

  /** Another celebration chosen mid match (Settings): a song that keeps its beat is recorded again. */
  setCelebration(celebration: string | undefined): void {
    this.celebration = celebration ?? '';
    if (this.mine) void this.prepare(this.mine, CELEBRATION_BEAT[this.celebration]);
  }

  /**
   * You scored. `late`: how much later than usual the celebration starts (a goal explosion's longer look at the net,
   * s); `side`: whose fans sing. False when there is no song to play (none worn, MUSIC off, not recorded yet): the
   * goal keeps its ordinary music.
   */
  goal(late: number, side: Stand): boolean {
    const deck = this.mine ? this.out.songDeck() : null;
    const rec = this.mine ? this.ready.get(this.key(this.mine, CELEBRATION_BEAT[this.celebration])) : undefined;
    if (!deck || !rec) return false;
    this.stop(0.05);
    this.under = false;
    const now = deck.ctx.currentTime;
    const pickup = rec.hook - rec.from;
    const peak = Math.max(0, late) + HOLD_S + (PEAK_S[this.celebration] ?? PEAK_ANY);
    this.start(deck, rec, now + Math.max(ROAR_FIRST_S + pickup, peak), side, false);
    return true;
  }

  /**
   * Once a frame: is the goal still on screen, is that its replay, is the game paused? Cheap: something happens only
   * when one of them changes.
   */
  follow(goal: boolean, replay: boolean, paused: boolean): void {
    if (this.state === 'off' || this.now?.preview) return;
    if (this.state === 'held') {
      if (!goal) this.stop(0.01);
      else if (!paused) this.again();
      return;
    }
    if (paused) {
      const back = this.state === 'on' && goal;
      this.stop(0.12, back);
      return;
    }
    if (this.state !== 'on') return;
    if (!goal) this.finish();
    else if (replay !== this.under) this.duckUnder(replay);
  }

  /** The match is over and gone. */
  end(): void {
    this.mine = null;
    if (!this.now?.preview) this.stop(0.35);
  }

  // ---- the shop

  /**
   * Hear song `id` now: the pickup, the hook once round with the crowd, and the last word (about ten seconds), the
   * menu's music out of the way. False if it can't be heard (MUSIC is off, or a very old browser). Call it from the tap.
   */
  preview(id: string): boolean {
    this.stop(0.08);
    const n = ++this.ask;
    if (!isGoalSong(id)) return false;
    this.out.unlock();
    // (`true`: a context that has only just been asked to start will do; it is running by the time the song is recorded.)
    if (!this.out.songDeck(true)) return false;
    void this.prepare(id).then((rec) => {
      if (n !== this.ask || !rec) return;
      const deck = this.out.songDeck();
      if (!deck) return;
      this.stop(0.05);
      const at = deck.ctx.currentTime + 0.06;
      this.start(deck, rec, at + rec.hook - rec.from, 0, true);
      this.out.duck(0.02, rec.hook - rec.from + (rec.loopTo - rec.loopFrom) + rec.endLen);
      // (The one on the next tile, so that a tap along the shelf is answered at once.)
      const next = GOAL_SONG_IDS[GOAL_SONG_IDS.indexOf(id) + 1];
      if (next) void this.prepare(next);
    });
    return true;
  }

  /** Stop it (the shop closed, another item picked): a quick fade, and the menu's music back. */
  stopPreview(): void {
    this.ask++;
    if (!this.now?.preview) return;
    this.stop(0.25);
    this.out.duck(1, 0);
  }

  /** What is sounding, for the shop (a tile that says it is playing, a speaker that bounces) and the tests. */
  get playing(): { id: GoalSongId; preview: boolean; ending: boolean; beat: number } | null {
    const p = this.now;
    if (!p) return null;
    return { id: p.rec.id, preview: p.preview, ending: this.state === 'ending', beat: this.beatAt() };
  }

  /** Beats since the hook came in (negative in the pickup); 0 with nothing on. What a picture can dance to. */
  beatAt(): number {
    const p = this.now;
    return p ? (p.ctx.currentTime - p.hookAt) / p.rec.beat : 0;
  }

  // ---- inside

  private key(id: GoalSongId, beat?: number): string {
    return beat ? `${id}@${beat}` : id;
  }

  /** Record a song, or find it on the shelf. */
  prepare(id: GoalSongId, beat?: number): Promise<RenderedSong | null> {
    const key = this.key(id, beat);
    const had = this.shelf.get(key);
    if (had) return had;
    const job = (async (): Promise<RenderedSong | null> => {
      try {
        this.desk ??= await this.open();
        if (!this.desk) return null;
        const rec = await this.desk.record(id, this.out.songDeck(true)?.ctx.sampleRate ?? 44100, beat);
        if (this.shelf.has(key)) this.ready.set(key, rec);
        return rec;
      } catch {
        // (No song is no disaster: the goal has its ordinary music. The next match tries again.)
        this.shelf.delete(key);
        return null;
      }
    })();
    this.shelf.set(key, job);
    this.keep(SHELF, key);
    return job;
  }

  /** Only the newest `n` recordings stay (about 4 MB each), and always the match's own and `also`. */
  private keep(n: number, also = ''): void {
    const mine = this.mine ? this.key(this.mine, CELEBRATION_BEAT[this.celebration]) : '';
    for (const k of [...this.shelf.keys()]) {
      if (this.shelf.size <= n) break;
      if (k === also || k === mine) continue;
      this.shelf.delete(k);
      this.ready.delete(k);
    }
  }

  private start(deck: { ctx: AudioContext; bus: AudioNode }, rec: RenderedSong, hookAt: number, stand: Stand, preview: boolean, skipPickup = false): void {
    const { ctx, bus } = deck;
    const level = ctx.createGain();
    level.gain.value = preview ? IN_SHOP : this.under ? UNDER_REPLAY : 1;
    level.connect(bus);
    const gate = ctx.createGain();
    gate.connect(level);
    const src = ctx.createBufferSource();
    src.buffer = rec.buffer;
    src.loop = true;
    src.loopStart = rec.loopFrom;
    src.loopEnd = rec.loopTo;
    src.connect(gate);
    const from = skipPickup ? hookAt : hookAt - (rec.hook - rec.from);
    src.start(from, skipPickup ? rec.hook : rec.from);
    this.now = { ctx, rec, score: this.desk!.score(rec.id), level, gate, src, last: null, from, hookAt, bar: 0, endsAt: Infinity, stand, preview };
    this.state = 'on';
    this.out.songHold(hookAt + 1);
    this.timer ??= setInterval(() => this.pump(), PUMP_MS);
  }

  /** Back from the pause menu with the goal still on: straight into the hook. */
  private again(): void {
    const p = this.now;
    const deck = this.out.songDeck();
    this.now = null;
    this.state = 'off';
    if (p && deck) this.start(deck, p.rec, deck.ctx.currentTime + 0.08, p.stand, false, true);
  }

  private duckUnder(on: boolean): void {
    const p = this.now;
    this.under = on;
    if (p) p.level.gain.setTargetAtTime(on ? UNDER_REPLAY : 1, p.ctx.currentTime, 0.15);
  }

  /** The last word, from the next beat. */
  finish(): void {
    const p = this.now;
    if (!p || this.state !== 'on') return;
    const { ctx, rec } = p;
    const now = ctx.currentTime;
    // (Skipped before a note of it was heard: then not a note of it.)
    if (now < p.from + 0.05) {
      this.stop(0.03);
      return;
    }
    const at = p.hookAt + Math.ceil((now + 0.03 - p.hookAt) / rec.beat) * rec.beat;
    p.gate.gain.setValueAtTime(1, at);
    p.gate.gain.linearRampToValueAtTime(0, at + HANDOVER_S);
    p.src.stop(at + HANDOVER_S + 0.02);
    const last = ctx.createBufferSource();
    last.buffer = rec.buffer;
    last.connect(p.level);
    last.start(at, rec.endFrom, rec.endLen);
    p.last = last;
    p.endsAt = at + rec.endLen;
    this.state = 'ending';
    if (this.under) this.duckUnder(false);
    // The crowd leaves its line for one last shout, on the last chord.
    this.out.hushSong(at);
    const { shout } = p.score;
    this.out.singAlong(at + shout.at * rec.step, [[0, Math.min(1, rec.beat * 2), shout.midi, 'ow', '']], [0], p.stand, CROWD_K * 1.2);
    this.out.songHold(p.endsAt);
  }

  /** Off, over `fade` seconds. `hold`: the game is only paused, and the song is wanted again after it. */
  stop(fade = 0.15, hold = false): void {
    const p = this.now;
    if (!p) {
      if (!hold) this.state = 'off';
      return;
    }
    this.state = hold ? 'held' : 'off';
    if (!hold) this.now = null;
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    const t = p.ctx.currentTime;
    p.level.gain.cancelScheduledValues(t);
    p.level.gain.setValueAtTime(p.level.gain.value, t);
    p.level.gain.linearRampToValueAtTime(0, t + fade);
    for (const s of [p.src, p.last]) {
      try {
        s?.stop(t + fade + 0.02);
      } catch {
        // (Already over.)
      }
    }
    this.out.hushSong(t);
    this.out.songHold(hold ? t + 0.5 : t + fade);
  }

  /** Ten times a second while a song is on: the crowd's next bar, the settings, and is it over? */
  private pump(): void {
    const p = this.now;
    if (!p) return;
    const deck = this.out.songDeck(true);
    if (!deck || deck.ctx !== p.ctx) {
      // MUSIC turned off, or the sound was built again after a call or a trip out of the app: this one is gone.
      this.stop(0.08);
      return;
    }
    // (Somebody else's music has started in the match, a substitution's or the break's: never two tunes at once.)
    if (!p.preview && this.out.musicState !== 'off') {
      this.stop(0.35);
      return;
    }
    const now = p.ctx.currentTime;
    if (this.state === 'ending') {
      if (now > p.endsAt) this.stop(0.01);
      return;
    }
    const barS = p.rec.step * 16;
    const round = p.rec.loopTo - p.rec.loopFrom;
    // (A preview is the hook once round: the last word is asked for just before the turn, and falls on it.)
    if (now - p.hookAt > (p.preview ? round - p.rec.beat * 0.5 : LONGEST_S)) {
      this.finish();
      return;
    }
    this.out.songHold(now + 1.2);
    while (p.hookAt + p.bar * barS < now + AHEAD_S) {
      const at = p.hookAt + p.bar * barS;
      const bars = p.score.claps.length;
      const b = p.bar % bars;
      const again = p.bar >= bars;
      p.bar++;
      // (Late, after a long hitch: that bar goes unsung.)
      if (at < now - 0.02) continue;
      const step = p.rec.step;
      const line: readonly CrowdNote[] = (again ? p.score.sing : p.score.first)[b];
      const notes = line.map((n): SungNote => [n[0] * step, n[1] * step, n[2], n[3], n[4]]);
      const claps: number[] = [];
      for (let s = 0; s < p.score.claps[b].length; s++) if (p.score.claps[b][s] === 'x') claps.push(s * step);
      this.out.singAlong(at, notes, claps, p.stand, CROWD_K);
    }
  }
}

/** The one the match and the shop use. */
export const goalSongs = new GoalSongPlayer();

/** THE SHOP: hear song `id` (call it from the tap that picks it). False: it can't be heard, MUSIC is off. */
export const previewGoalSong = (id: string): boolean => goalSongs.preview(id);
/** THE SHOP: another item picked, the shop closed or a match started: quiet. Safe to call at any time. */
export const stopGoalSong = (): void => goalSongs.stopPreview();
