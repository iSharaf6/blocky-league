import { pixelIcon } from './pixelIcons';
import { escHtml } from './text';
import { plainName } from '../core/displayName';
import './present.css';

/** What the call is for: the plate's picture and the colour behind it. */
export type CallKind = 'offside' | 'foul' | 'penalty' | 'yellow' | 'red' | 'ball' | 'play';

/** The referee's whistle, a cell at a time (ui/pixelIcons.ts has none). */
const WHISTLE = ['...##.......', '............', '.###########', '############', '###..###....', '##....##....', '###..###....', '.######.....', '..####......'];
const whistle = (fill: string): string => `<svg class="picon" viewBox="0 0 12 9" shape-rendering="crispEdges" aria-hidden="true"><path fill="${fill}" d="${
  WHISTLE.flatMap((row, y) => [...row].map((c, x) => (c === '#' ? `M${x} ${y}h1v1h-1z` : ''))).join('')}"/></svg>`;

const CALL_ICON: { readonly [k in CallKind]: string } = {
  offside: pixelIcon('flag', '#26262e', 2),
  foul: whistle('#fbfbf4'),
  penalty: pixelIcon('ball', '#fbfbf4', 2),
  yellow: '<s></s>',
  red: '<s></s>',
  ball: pixelIcon('ball', '#26262e', 2),
  play: pixelIcon('run', '#fbfbf4', 2),
};

/** One side of the score plate. */
export interface ScoreSide {
  short: string;
  goals: number;
  /** Its crest (markup) and its shirt's colour (CSS). */
  crest: string;
  color: string;
}

/**
 * The match presentation's own captions (the session hangs this off the HUD's root, like the trainer and the skill
 * pops; ui/present.css places them):
 *
 * - the CHANT caption: a small line under the camera and pause buttons when the crowd starts a chant ("CROWD: OLE
 *   OLE OLE", with a pixel note), up for a few seconds, clear of the score bug, the HYPE bars and the live goal on the
 *   left. Off with Settings > COMMENTARY (the session only calls it when the ticker is on);
 * - the SUBSTITUTION caption, a lower third under the touchline shot: "OFF 9 CINDER" in red, "ON 14 TUFFET" in green;
 * - THE CALL: what the referee has just given, in one place (top centre, clear of the score, the buttons and the men in
 *   any close-up) and one style, whatever stopped play: OFFSIDE, FOUL and who did it, the card, CORNER. It stays up
 *   across every shot of the stoppage and only its words change, so the picture can cut and the reason never blinks;
 * - THE SCORE PLATE at the end of a half: the two crests and the score, built piece by piece as the camera lifts;
 * - the lower-third PLATE for the line-up (your club, your captain) and the MAN OF THE MATCH (his name and rating).
 *
 * No emojis (pixel icons), no monospace, no dots or dashes as separators.
 */
export class PresentHud {
  readonly root: HTMLDivElement;
  private readonly chant: HTMLDivElement;
  private readonly chantText: HTMLElement;
  private chantLeft = 0;
  private readonly sub: HTMLDivElement;
  private readonly subTag: HTMLElement;
  private readonly subOff: HTMLElement;
  private readonly subOn: HTMLElement;
  private readonly plate: HTMLDivElement;
  private readonly plateTag: HTMLElement;
  private readonly plateTitle: HTMLElement;
  private readonly plateSub: HTMLElement;
  private readonly plateArt: HTMLElement;
  private readonly callEl: HTMLDivElement;
  private readonly callIcon: HTMLElement;
  private readonly callTitle: HTMLElement;
  private readonly callLine: HTMLElement;
  private plateLeft = 0;
  private callLeft = 0;
  private readonly score: HTMLDivElement;

  constructor() {
    const root = (this.root = document.createElement('div'));
    root.className = 'hud-pz';
    root.innerHTML = `
      <div class="pz-chant" role="status" aria-live="off">${pixelIcon('note', '#ffd23a', 2, 'pz-note')}<span class="pz-chant-t"></span></div>
      <div class="pz-sub" role="status" aria-live="polite">
        <b class="pz-sub-tag">SUBSTITUTION</b>
        <div class="pz-sub-row">
          <span class="pz-off"></span>
          ${pixelIcon('swap', '#fbfbf4', 2, 'pz-swap')}
          <span class="pz-on"></span>
        </div>
      </div>
      <div class="pz-call" role="status" aria-live="polite">
        <i class="pc-icon"></i>
        <span class="pc-words"><strong class="pc-title"></strong><em class="pc-line"></em></span>
      </div>
      <div class="pz-score" role="status" aria-live="polite"></div>
      <div class="pz-plate" role="status" aria-live="polite">
        <span class="pz-art"></span>
        <span class="pz-words"><b class="pz-tag"></b><strong class="pz-title"></strong><em class="pz-line"></em></span>
      </div>`;
    const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
    this.chant = $('.pz-chant');
    this.chantText = $('.pz-chant-t');
    this.sub = $('.pz-sub');
    this.subTag = $('.pz-sub-tag');
    this.subOff = $('.pz-off');
    this.subOn = $('.pz-on');
    this.plate = $('.pz-plate');
    this.plateTag = $('.pz-tag');
    this.plateTitle = $('.pz-title');
    this.plateSub = $('.pz-line');
    this.plateArt = $('.pz-art');
    this.callEl = $('.pz-call');
    this.callIcon = $('.pc-icon');
    this.callTitle = $('.pc-title');
    this.callLine = $('.pc-line');
    this.score = $('.pz-score');
  }

  /**
   * What has just been given, up for `seconds` (or until the next one takes its place in the same plate). Up already,
   * the plate stays where it is and only the words turn over: one plate through the whole stoppage.
   */
  call(kind: CallKind, title: string, line = '', seconds = 1.6): void {
    const el = this.callEl;
    const up = el.classList.contains('on');
    if (!up || this.callTitle.textContent !== title || this.callLine.textContent !== line) {
      this.callTitle.textContent = title;
      this.callLine.textContent = line;
      this.callLine.hidden = !line;
      this.callIcon.innerHTML = CALL_ICON[kind];
      el.dataset.kind = kind;
      el.classList.remove('on', 'turn');
      void el.offsetWidth;
      el.classList.add('on');
      if (up) el.classList.add('turn');
    }
    this.callLeft = seconds;
  }

  /** The call goes (play is on, or something bigger has the picture). */
  endCall(): void {
    this.callLeft = 0;
    this.callEl.classList.remove('on', 'turn');
  }

  /** The call up now ('' when none), its line after a comma. */
  get callShown(): string {
    if (!this.callEl.classList.contains('on')) return '';
    return [this.callTitle.textContent, this.callLine.textContent].filter(Boolean).join(', ');
  }

  /** The score at the end of a half: a tag, the crests in from the sides, the numbers last. `line`: one line under it. */
  showScore(tag: string, home: ScoreSide, away: ScoreSide, line = ''): void {
    const side = (s: ScoreSide, end: string) => `<span class="ps-side ${end}" style="--c:${s.color}">${s.crest}<b>${escHtml(s.short)}</b></span>`;
    this.score.innerHTML = `<b class="ps-tag">${escHtml(tag)}</b>
      <div class="ps-row">${side(home, 'l')}<span class="ps-nums"><i>${home.goals}</i><u></u><i>${away.goals}</i></span>${side(away, 'r')}</div>
      ${line ? `<em class="ps-line">${escHtml(line)}</em>` : ''}`;
    this.score.setAttribute('aria-label', `${tag}: ${home.short} ${home.goals}, ${away.short} ${away.goals}`);
    this.score.classList.remove('on');
    void this.score.offsetWidth;
    this.score.classList.add('on');
  }

  hideScore(): void {
    this.score.classList.remove('on');
  }

  get scoreShown(): string {
    return this.score.classList.contains('on') ? this.score.getAttribute('aria-label') ?? '' : '';
  }

  /** The crowd has started a chant: its words, for `seconds`. */
  showChant(text: string, seconds = 3.4): void {
    this.chantText.textContent = text;
    this.chant.classList.remove('on');
    void this.chant.offsetWidth;
    this.chant.classList.add('on');
    this.chantLeft = seconds;
  }

  hideChant(): void {
    this.chantLeft = 0;
    this.chant.classList.remove('on');
  }

  /** The chant caption up now ('' when none): tests and the dev panel. */
  get chantShown(): string {
    return this.chant.classList.contains('on') ? this.chantText.textContent ?? '' : '';
  }

  /** A change on the touchline: who goes off, who comes on, and which change of how many this stoppage. */
  showSub(off: { number: number; name: string }, on: { number: number; name: string }, i: number, n: number): void {
    this.subTag.textContent = n > 1 ? `SUBSTITUTION ${i} OF ${n}` : 'SUBSTITUTION';
    this.subOff.innerHTML = `<b>OFF</b><i>${off.number}</i><span>${escHtml(plainName(off.name).toUpperCase())}</span>`;
    this.subOn.innerHTML = `<b>ON</b><i>${on.number}</i><span>${escHtml(plainName(on.name).toUpperCase())}</span>`;
    this.sub.setAttribute('aria-label', `Substitution: off ${off.number} ${off.name}, on ${on.number} ${on.name}`);
    this.sub.classList.remove('on');
    void this.sub.offsetWidth;
    this.sub.classList.add('on');
  }

  hideSub(): void {
    this.sub.classList.remove('on');
  }

  /** The substitution caption up now, as plain words ("OFF 9 CINDER, ON 14 TUFFET"; '' when none). */
  get subShown(): string {
    if (!this.sub.classList.contains('on')) return '';
    const words = (el: HTMLElement) => [...el.children].map((c) => c.textContent ?? '').join(' ');
    return `${words(this.subOff)}, ${words(this.subOn)}`;
  }

  /**
   * The lower-third plate: a small tag over a title and one line. `art`: markup for its left end (a crest); `accent`:
   * a CSS colour for the stripe (the club's shirt). `seconds`: it goes by itself after that (0: when it is told to).
   */
  showPlate(tag: string, title: string, line = '', art = '', accent = '', seconds = 0): void {
    this.plateLeft = seconds;
    this.plateTag.textContent = tag;
    this.plateTitle.textContent = title;
    this.plateSub.textContent = line;
    this.plateSub.hidden = !line;
    this.plateArt.innerHTML = art;
    this.plateArt.hidden = !art;
    this.plate.style.setProperty('--pz', accent || 'var(--yellow)');
    this.plate.classList.remove('on');
    void this.plate.offsetWidth;
    this.plate.classList.add('on');
  }

  hidePlate(): void {
    this.plateLeft = 0;
    this.plate.classList.remove('on');
  }

  get plateShown(): string {
    return this.plate.classList.contains('on') ? `${this.plateTag.textContent} / ${this.plateTitle.textContent}` : '';
  }

  update(dt: number): void {
    if (this.chantLeft > 0 && (this.chantLeft -= dt) <= 0) this.chant.classList.remove('on');
    if (this.callLeft > 0 && (this.callLeft -= dt) <= 0) this.endCall();
    if (this.plateLeft > 0 && (this.plateLeft -= dt) <= 0) this.hidePlate();
  }

  dispose(): void {
    this.root.remove();
  }
}
