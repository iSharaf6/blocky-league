/**
 * THE PRESS CONFERENCE (the owner: "when you press play maybe there's a conference that happens before the match asking
 * you questions and you have the choice to respond fiercely, cool or balanced, similar to FIFA 17, and how you respond
 * based on your context makes you better"). Before some of your matches the reporters ask two or three questions about
 * what is really going on at your club, and each has three answers: FIERCE, COOL and BALANCED.
 *
 * HOW IT IS READ: every question leaves your captain in one of four moods, and you see it on him (sweat, steam, stars,
 * a rain cloud: render/pressStage.ts). One tone is right for each mood, one is fine, one falls flat (FIT):
 *   NERVOUS needs a spark (fierce), ANGRY wants you to fight his corner (fierce), CARRIED AWAY needs cooling down
 *   (cool), DOWN needs steady words (balanced).
 *
 * WHAT IT PAYS: a right answer lifts everybody, and something of its own: fierce fills the stands, cool relaxes the
 * rivals (or takes the weight off your young players), balanced pleases the sponsors. Two right answers and every
 * player is a point better in the match. Some answers promise a win: back it up and it pays.
 *
 * THE RULES (tests/pressRoom.test.ts pins them):
 * - Nothing said here ever leaves you worse off than skipping: a flat answer gives nothing and takes nothing, and a
 *   promise you don't keep takes back no more than the answer gave.
 * - Before a big match, about every fourth ordinary one, never before your fifth, never where it is switched off, and
 *   never on top of another scene before the same kick off.
 * - Small change: well under 40 coins a match, whoever answers.
 * - Kid-safe and plain: no insults, nothing about anyone's looks, no emoji, no dash or slash between words.
 *
 * Pure rules and state, no DOM: game/pressRoom.ts is the running order, render/pressStage.ts the room, ui/pressRoom.ts
 * runs it. Runtime import cycle with career.ts and events.ts: bindings from them are only used inside functions.
 */
import { Rng, hashString } from '../core/rng';
import { rotaBusy } from '../game/scenes/rota';
import { plateText } from '../game/signingUnveil';
import { overall } from '../sim/types';
import {
  CLUBS_PER_DIVISION, MATCHDAYS, YOU, clubRating, leagueTable, userFixture, type CareerState, type NextMatch, type Wallet,
} from './career';
import { addTimeline, isBigMatch } from './events';
import { captainOf } from './life';
import { playerAge, townOf, type MetaPlayer } from './market';
import { addMorale, isInjured } from './morale';
import { addMoment, isDerby, storyTag } from './story';

export type PressTone = 'fierce' | 'cool' | 'balanced';
export const TONES: readonly PressTone[] = ['fierce', 'cool', 'balanced'];
export type PressMood = 'nervous' | 'angry' | 'buzzing' | 'down';
export type Fit = 'best' | 'fine' | 'flat';
export type PressSetting = 'on' | 'big' | 'off';
export const PRESS_SETTINGS: readonly PressSetting[] = ['on', 'big', 'off'];

/** The one thing to learn: which tone each mood wants. */
export const FIT: { readonly [m in PressMood]: { readonly [t in PressTone]: Fit } } = {
  nervous: { fierce: 'best', balanced: 'fine', cool: 'flat' },
  angry: { fierce: 'best', cool: 'fine', balanced: 'flat' },
  buzzing: { cool: 'best', balanced: 'fine', fierce: 'flat' },
  down: { balanced: 'best', cool: 'fine', fierce: 'flat' },
};

/** What the scene says of the captain, beside the thing over his head. */
export const MOOD_TEXT: { readonly [m in PressMood]: string } = {
  nervous: 'LOOKS NERVOUS', angry: 'IS FUMING', buzzing: 'IS GETTING CARRIED AWAY', down: 'LOOKS DOWN',
};

// ------------------------------------------------------------------ the situation

export type PressStage = 'derby' | 'final' | 'semi' | 'cup' | 'title' | 'promotion' | 'survival' | 'league';

/** What is going on at the club, read off the career as it stands. */
export interface PressContext {
  stage: PressStage;
  big: boolean;
  /** Your overall minus theirs. */
  gap: number;
  odds: 'favourites' | 'underdogs' | 'even';
  /** League place (0: nobody has played yet), and league matchdays played. */
  pos: number;
  md: number;
  /** The run you are on, newest last: how many wins, or defeats, in a row. */
  wins: number;
  losses: number;
  lastMark: 'W' | 'D' | 'L' | null;
  /** The last league result's margin (yours minus theirs). */
  margin: number;
  /** Lost to them earlier this season; lost a derby to them ever. */
  owed: boolean;
  derbyLost: boolean;
  home: boolean;
  neutral: boolean;
  winter: boolean;
  abroad: boolean;
  /** Names, in the scene's capitals. */
  rival: string;
  captain: string;
  signing: string;
  injured: string;
}

const surname = (name: string): string => plateText(name).split(' ').filter(Boolean).pop() ?? '';

/** Your captain in the room: the man the CLUB tab names as captain (meta/life.ts), whatever his position. */
export function pressCaptain(state: CareerState) {
  return state.club ? captainOf(state.club) : undefined;
}

/** A match with a conference of its own, always: a derby, any cup tie but an early Winter Cup round, a decider. */
export function pressBig(state: CareerState, nm: NextMatch): boolean {
  if (nm.competition === 'winter') return nm.cupRound >= 2;
  return nm.competition === 'cup' || isBigMatch(state, nm);
}

export function pressContext(state: CareerState, nm: NextMatch): PressContext {
  const club = state.club!;
  const season = state.season!;
  const tag = storyTag(state, nm)?.tag ?? '';
  const derby = isDerby(state, nm.rival.id);
  const last = nm.stage === 'final' || (nm.competition === 'winter' ? nm.cupRound === 3 : nm.cupRound === 2);
  const semi = nm.stage === 'sf' || (nm.competition === 'winter' ? nm.cupRound === 2 : nm.competition === 'cup' && nm.cupRound === 1);
  const stage: PressStage = nm.competition !== 'league' && last ? 'final'
    : nm.competition !== 'league' && semi ? 'semi'
    : /TITLE/.test(tag) ? 'title'
    : /PROMOTION/.test(tag) ? 'promotion'
    : /SURVIVAL|RELEGATION/.test(tag) ? 'survival'
    : derby ? 'derby'
    : nm.competition === 'cup' || (nm.competition === 'winter' || nm.stage === 'sf') ? 'cup' : 'league';
  const gap = Math.round(clubRating(club) - nm.rival.rating);
  const form = state.story.form;
  const run = (mark: string): number => {
    let n = 0;
    for (let i = form.length - 1; i >= 0 && form[i] === mark; i--) n++;
    return n;
  };
  const table = leagueTable(state);
  const md = season.matchday;
  const prev = md > 0 ? userFixture(season, md - 1) : undefined;
  const margin = prev && prev.hg !== null && prev.ag !== null ? (prev.home === YOU ? prev.hg - prev.ag : prev.ag - prev.hg) : 0;
  const owed = nm.competition === 'league' && season.fixtures.some((f) => {
    if (f.hg === null || f.ag === null) return false;
    return (f.home === YOU && f.away === nm.rival.id && f.hg < f.ag) || (f.away === YOU && f.home === nm.rival.id && f.ag < f.hg);
  });
  const fresh = club.squad
    .filter((p) => (p as MetaPlayer).boughtSeason === season.number && ((p as { apps?: number }).apps ?? 0) <= 3)
    .sort((a, b) => overall(b) - overall(a))[0];
  const hurt = club.squad.filter(isInjured).sort((a, b) => overall(b) - overall(a))[0];
  const cap = pressCaptain(state);
  return {
    stage, big: pressBig(state, nm), gap, odds: gap >= 4 ? 'favourites' : gap <= -4 ? 'underdogs' : 'even',
    pos: md > 0 ? table.findIndex((r) => r.id === YOU) + 1 : 0, md,
    wins: run('W'), losses: run('L'), lastMark: form[form.length - 1] ?? null, margin,
    owed, derbyLost: derby && (state.story.rival?.lost ?? 0) > 0,
    home: nm.userHome && !nm.neutral, neutral: nm.neutral, winter: nm.competition === 'winter', abroad: nm.competition === 'continental' || nm.competition === 'world',
    rival: plateText(townOf(nm.rival.name)) || 'THEY', captain: cap ? surname(cap.name) : 'YOUR CAPTAIN',
    signing: fresh ? surname(fresh.name) : '', injured: hurt ? surname(hurt.name) : '',
  };
}

// ------------------------------------------------------------------ the questions

export interface PressQuestion {
  /** Saved in the "asked lately" list: never rename one. */
  id: string;
  /** What it leaves your captain feeling (and so which answer fits). */
  mood: PressMood;
  ask: string;
  fierce: string;
  cool: string;
  balanced: string;
  /** This answer promises the win. */
  vow?: PressTone;
  when: (c: PressContext) => boolean;
  /** How much the reporters want to ask it: 3 it is what the match is about, 2 it is news, 1 it can be asked any day. */
  heat: 1 | 2 | 3;
}

const q = (
  id: string, heat: 1 | 2 | 3, mood: PressMood, when: (c: PressContext) => boolean, ask: string, fierce: string, cool: string, balanced: string, vow?: PressTone,
): PressQuestion => ({ id, heat, mood, when, ask, fierce, cool, balanced, ...(vow ? { vow } : {}) });

const at = (...s: PressStage[]) => (c: PressContext): boolean => s.includes(c.stage);
const plain = (c: PressContext): boolean => c.stage === 'league';

/** {RIVAL} their town, {CAP} your captain, {NEW} the new signing, {INJ} the injured man, {N} the number it is about. */
export const QUESTIONS: readonly PressQuestion[] = [
  // ---- derby day
  q('derby-kick', 3, 'nervous', at('derby'), '{RIVAL} SAY YOU WILL NOT GET A KICK ON DERBY DAY. WELL?', 'TELL THEM TO BRING EARPLUGS!', 'WHO? OH, THEM. NICE BUS', 'WE RESPECT THEM. THEN WE PLAY'),
  q('derby-gnomes', 3, 'angry', at('derby'), 'THEIR BOSS CALLED YOUR TEAM GARDEN GNOMES. ANY REPLY?', 'NOBODY GETS PAST A GNOME!', 'I LIKE GNOMES. LOVELY HATS', 'WE ANSWER ON THE PITCH'),
  q('derby-paint', 3, 'buzzing', at('derby'), 'YOUR FANS HAVE PAINTED THE WHOLE TOWN. IS THE DERBY WON?', 'YES! START THE PARADE NOW!', 'LET THE PAINT DRY FIRST', 'PAINT IS NICE. POINTS ARE BETTER'),
  q('derby-song', 3, 'down', (c) => c.stage === 'derby' && c.derbyLost, 'THEY WON A DERBY AND STILL SING ABOUT IT. DOES IT HURT?', 'IT WILL HURT THEM NEXT!', 'I HAD IT ON MUTE', 'A BIT. SO WE WORKED HARD'),
  q('derby-win', 3, 'nervous', at('derby'), 'THE WHOLE TOWN HAS ONE QUESTION. WILL YOU WIN THE DERBY?', 'YES! WRITE THAT DOWN!', 'ASK ME AFTER. I WILL BE SMILING', 'WE WILL GIVE IT EVERYTHING', 'fierce'),
  q('derby-scarf', 3, 'buzzing', at('derby'), 'YOUR FANS TIED A SCARF TO THEIR TEAM BUS. A BIT TOO SURE?', 'WE WILL TIE ONE TO THEIR GOAL!', 'I HOPE THE BUS IS WARM NOW', 'FUN IS FUN. NOW WE WORK'),
  q('derby-quiet', 3, 'down', at('derby'), 'YOUR TEAM WAS VERY QUIET IN TRAINING. IS IT THE DERBY?', 'QUIET? NOT ANY MORE!', 'IT WAS LIBRARY DAY', 'QUIET MEANS READY. I LIKE IT'),
  q('derby-gran', 3, 'angry', at('derby'), 'MY GRAN SUPPORTS {RIVAL}. SHE SAYS YOU ARE TOO SOFT', 'TELL GRAN TO HOLD ON TO HER HAT!', 'SEND HER A BISCUIT FROM ME', 'GRANS ARE WISE. WE WILL SHOW HER'),
  // ---- the final
  q('final-jelly', 3, 'nervous', at('final'), 'IT IS THE FINAL! DO YOUR LEGS FEEL LIKE JELLY?', 'WE ARE MADE OF BRICKS. WE WIN!', 'I LIKE JELLY. I LIKE CUPS MORE', 'NERVES ARE NORMAL. WE ARE READY', 'fierce'),
  q('final-shelf', 3, 'buzzing', at('final'), 'HAVE YOU MADE SPACE ON THE SHELF FOR THE CUP YET?', 'WE BUILT A WHOLE NEW SHELF!', 'THE SHELF CAN WAIT. SO CAN WE', 'FIRST THE MATCH. THEN THE SHELF'),
  q('final-dance', 3, 'buzzing', at('final'), 'YOUR PLAYERS HAVE A VICTORY DANCE READY. IS THAT WISE?', 'IT HAS A BACKFLIP IN IT!', 'BREATHE FIRST. DANCE LATER', 'IT STAYS IN THE BAG FOR NOW'),
  q('final-talk', 3, 'nervous', at('final'), 'ONLY ONE TEAM GOES HOME HAPPY. WHAT DO YOU TELL YOURS?', 'TAKE IT! IT IS OURS!', 'SAME AS ANY DAY. TEA FIRST', 'ENJOY IT AND DO YOUR JOB', 'fierce'),
  // ---- a semi final, a cup tie
  q('semi-loud', 3, 'nervous', at('semi'), 'ONE WIN FROM THE FINAL. HOW LOUD IS THE DRESSING ROOM?', 'SO LOUD THE ROOF MOVED!', 'SOMEONE IS ASLEEP IN THERE', 'JUST LOUD ENOUGH', 'fierce'),
  q('semi-hotel', 3, 'buzzing', at('semi'), 'IS IT TRUE YOU BOOKED THE HOTEL FOR THE FINAL ALREADY?', 'THE WHOLE HOTEL! WITH A SLIDE!', 'I ONLY BOOKED BREAKFAST', 'WE BOOK IT WHEN WE EARN IT'),
  q('cup-out', 3, 'nervous', at('cup', 'semi'), 'LOSE THIS ONE AND YOU ARE OUT OF THE CUP. SCARED?', 'THEY SHOULD BE! WE GO THROUGH!', 'OUT? I ONLY JUST GOT HERE', 'IT IS A CUP TIE. WE PREPARED', 'fierce'),
  q('cup-mug', 3, 'buzzing', at('cup'), 'SOMEBODY IS SELLING CUP WINNERS MUGS WITH YOUR FACE ON. HM?', 'BUY TWO! BUY TEN!', 'ONLY IF THEY HOLD TEA', 'WE HAVE NOT WON A THING YET'),
  q('cup-park', 3, 'buzzing', (c) => c.stage === 'cup' && c.odds !== 'underdogs', 'EVERYONE SAYS THIS TIE IS A WALK IN THE PARK. IS IT?', 'WE WILL SPRINT THROUGH THAT PARK!', 'PARKS HAVE PUDDLES. EYES DOWN', 'NO CUP TIE IS EASY'),
  q('cup-pens', 2, 'nervous', at('cup', 'semi', 'final'), 'IF IT GOES TO PENALTIES, WHO HIDES FIRST?', 'NOBODY! WE WIN BEFORE THAT!', 'ME. I HAVE A NAP PLANNED', 'NOBODY. WE HAVE A LIST READY'),
  // ---- the title, promotion, the drop
  q('title-today', 3, 'nervous', at('title'), 'THE TITLE IS SO CLOSE. CAN YOU REALLY WIN IT?', 'YES! NEXT QUESTION!', 'IT IS ONLY A SHINY CUP', 'ONE MATCH. ONE JOB. EYES OPEN', 'fierce'),
  q('title-cake', 3, 'buzzing', at('title'), 'A BAKER HAS MADE YOUR CHAMPIONS CAKE ALREADY. TOO SOON?', 'NOT SOON ENOUGH! CUT IT!', 'PUT IT IN THE FRIDGE', 'WE EARN THE CAKE FIRST'),
  q('title-chase', 2, 'angry', at('title'), 'THE OTHER TEAMS SAY YOU GOT LUCKY ALL SEASON. TRUE?', 'LUCKY? WATCH US TODAY!', 'VERY. I FOUND A COIN AS WELL', 'THE TABLE DOES NOT LIE'),
  q('up-step', 3, 'nervous', at('promotion'), 'YOU ARE ONE STEP FROM GOING UP. ARE THEY READY?', 'WE ARE JUMPING THAT STEP!', 'I ALREADY LIKE THE VIEW', 'READY. ONE STEP AT A TIME', 'fierce'),
  q('up-party', 3, 'buzzing', at('promotion'), 'THE OPEN TOP BUS IS PARKED OUTSIDE. WHO CALLED IT?', 'I DID! GET ON!', 'IT CAN WAIT. IT HAS A HANDBRAKE', 'SEND IT HOME UNTIL WE WIN'),
  q('drop-mood', 3, 'down', at('survival'), 'THE DROP IS RIGHT BEHIND YOU. HOW IS THE MOOD?', 'NOBODY SAYS THAT WORD IN HERE!', 'WHAT DROP? I SEE A HILL', 'WE STICK TOGETHER. WE CLIMB OUT'),
  q('drop-scarf', 3, 'nervous', at('survival'), 'YOUR FANS ARE HIDING BEHIND THEIR SCARVES. ANY MESSAGE?', 'SCARVES UP! WE WIN THIS ONE!', 'IT IS COLD OUT. SCARVES ARE SMART', 'THANK YOU FOR STICKING WITH US', 'fierce'),
  // ---- how the last ones went
  q('beat-wrong', 3, 'down', (c) => c.margin <= -3 && c.lastMark === 'L', 'YOU LOST BY {N} LAST TIME. WHAT WENT WRONG?', 'EVERYTHING! NO PUDDING FOR A WEEK!', 'I THOUGHT WE WERE PLAYING GOLF', 'WE TALKED. WE FIXED TWO THINGS'),
  q('beat-early', 3, 'down', (c) => c.margin <= -3 && c.lastMark === 'L', 'SOME FANS WENT HOME EARLY LAST TIME. DO THEY BELIEVE?', 'THEN WE MAKE THEM STAY!', 'THEY MISSED THE TRAFFIC. CLEVER', 'WE OWE THEM A GOOD DAY. IT IS TODAY'),
  q('beat-keeper', 2, 'down', (c) => c.margin <= -3 && c.lastMark === 'L', 'IS YOUR KEEPER ALRIGHT AFTER THE LAST MATCH?', 'HE IS CATCHING EVERYTHING NOW!', 'HE HAS TAKEN UP KNITTING', 'HE IS FINE. WE DEFEND TOGETHER'),
  q('lost-row', 3, 'down', (c) => c.losses >= 2, 'THAT IS {N} DEFEATS IN A ROW. ARE YOU LOSING SLEEP?', 'I AM LOSING MY PATIENCE!', 'I SLEEP LIKE A BRICK', 'THE WORK IS GOOD. IT WILL TURN'),
  q('lost-sock', 2, 'nervous', (c) => c.losses >= 2, 'YOUR KIT MAN BURIED A LUCKY SOCK IN THE PITCH. HELPING?', 'WE NEED GOALS, NOT SOCKS!', 'THAT WAS MY SOCK, ACTUALLY', 'HARD WORK FIRST. SOCKS SECOND'),
  q('lost-one', 2, 'down', (c) => c.lastMark === 'L', 'THE LAST ONE GOT AWAY. DID YOU WATCH IT AGAIN?', 'NO! I THREW OUT THE TELLY!', 'I WATCHED CARTOONS', 'TWICE. WE KNOW WHAT TO CHANGE'),
  q('won-row', 3, 'buzzing', (c) => c.wins >= 3, '{N} WINS IN A ROW! CAN ANYBODY STOP YOU?', 'NOBODY! SEND TWO TEAMS!', 'MY ALARM CLOCK, MAYBE', 'YES, IF WE STOP WORKING'),
  q('won-song', 2, 'buzzing', (c) => c.wins >= 2, 'THE FANS WROTE A SONG ABOUT YOU. ARE YOU GETTING BIG HEADED?', 'SING IT AGAIN! LOUDER!', 'IT RHYMED WITH CABBAGE. I AM FINE', 'NICE TUNE. THE PLAYERS EARNED IT'),
  q('won-statue', 2, 'buzzing', (c) => c.wins >= 2, 'SOMEONE WANTS TO BUILD A STATUE OF {CAP}. GOOD IDEA?', 'MAKE IT TALLER THAN THE STAND!', 'THE PIGEONS WILL LOVE IT', 'LET HIM FINISH THE SEASON FIRST'),
  q('won-big', 3, 'buzzing', (c) => c.margin >= 3 && c.lastMark === 'W', 'YOU WON BY {N} LAST TIME. THE SAME AGAIN TODAY?', 'DOUBLE IT! TRIPLE IT!', 'NEW DAY. NEW BALL. SAME FACE', 'THAT ONE IS DONE. BACK TO ZERO'),
  q('drew-nap', 2, 'angry', (c) => c.lastMark === 'D', 'A FAN SAYS YOUR LAST MATCH PUT HIM TO SLEEP. WELL?', 'WE WILL WAKE THE WHOLE TOWN!', 'NAPS ARE GOOD FOR YOU', 'FAIR. WE WILL BE BRAVER'),
  // ---- who should win
  q('fav-easy', 3, 'buzzing', (c) => c.odds === 'favourites', 'EVERYONE SAYS YOU WIN THIS EASILY. WHY EVEN PLAY IT?', 'BECAUSE I WANT TEN GOALS!', 'I LIKE THE WALK FROM THE TUNNEL', 'THE BALL DOES NOT READ PAPERS'),
  q('fav-selfie', 2, 'buzzing', (c) => c.odds === 'favourites', 'YOUR PLAYERS ARE TAKING WINNERS SELFIES ALREADY. HM?', 'WE LOOK LIKE CHAMPIONS!', 'PHONES AWAY. SHADES ON', 'THE PHONES ARE IN A BUCKET NOW'),
  q('fav-van', 2, 'buzzing', (c) => c.odds === 'favourites' && c.home, '{RIVAL} CAME IN ONE SMALL VAN. ARE YOU WORRIED?', 'WE WILL WAVE IT OFF EARLY!', 'SMALL VANS CAN BE QUICK', 'WE TREAT EVERY TEAM THE SAME'),
  q('dog-nobody', 3, 'nervous', (c) => c.odds === 'underdogs', 'NOBODY IN THIS ROOM THINKS YOU CAN WIN. CAN YOU?', 'GOOD! WATCH US WIN!', 'I LOVE A SURPRISE PARTY', 'IT IS ELEVEN AGAINST ELEVEN', 'fierce'),
  q('dog-striker', 2, 'nervous', (c) => c.odds === 'underdogs', 'THEIR STRIKER COST MORE THAN YOUR GROUND. ANY PLAN?', 'ELEVEN HUNGRY DEFENDERS!', 'ASK HIM FOR A LOAN', 'ONE PRESSES HIM. ONE COVERS'),
  q('dog-tall', 2, 'nervous', (c) => c.odds === 'underdogs', 'THEY LOOK TWICE THE SIZE OF YOUR LOT. HOW DO YOU COPE?', 'BIG TREES FALL LOUDER!', 'WE PASS IT UNDER THEM', 'KEEP IT LOW. KEEP IT MOVING'),
  // ---- the table
  q('top-view', 2, 'buzzing', (c) => c.pos === 1 && c.md >= 3, 'TOP OF THE TABLE! HOW IS THE VIEW FROM UP THERE?', 'WE ARE NEVER COMING DOWN!', 'WINDY. BRING A COAT', 'IT ONLY COUNTS AT THE END'),
  q('low-news', 2, 'down', (c) => c.pos >= CLUBS_PER_DIVISION - 1 && c.md >= 3, 'YOU ARE NEAR THE BOTTOM OF THE TABLE. ANY GOOD NEWS?', 'WE ARE ANGRY! THAT IS THE NEWS!', 'IT IS VERY QUIET DOWN HERE', 'WE GET BETTER EVERY WEEK'),
  q('owed-them', 3, 'angry', (c) => c.owed, '{RIVAL} BEAT YOU LAST TIME. HAVE YOU FORGOTTEN?', 'NOT FOR ONE SECOND! TODAY WE WIN!', 'REMIND ME. WHO ARE THEY?', 'WE LEARNED FROM IT', 'fierce'),
  // ---- the squad
  q('new-ready', 3, 'nervous', (c) => !!c.signing, '{NEW} JUST ARRIVED. IS HE READY FOR A DAY LIKE THIS?', 'HE SLEPT IN HIS BOOTS!', 'HE IS CALMER THAN I AM', 'WE WILL HELP HIM SETTLE IN'),
  q('new-money', 2, 'angry', (c) => !!c.signing, 'WAS {NEW} REALLY WORTH THE MONEY?', 'EVERY COIN! WATCH HIM!', 'I PAID IN BISCUITS', 'ASK ME AT THE END OF THE SEASON'),
  q('hurt-out', 3, 'down', (c) => !!c.injured, '{INJ} IS OUT HURT. HOW DO YOU COPE WITHOUT HIM?', 'WE RUN TWICE AS HARD!', 'HE HAS MY SOFA AND MY REMOTE', 'SOMEONE ELSE STEPS UP. WE TRUST HIM'),
  q('cap-past', 1, 'angry', () => true, 'SOME SAY {CAP} HAS LOST A YARD OF PACE. HAS HE?', 'HE COULD BEAT YOU IN FLIPPERS!', 'HE CHECKED. IT WAS IN HIS BAG', 'HE LEADS BY EXAMPLE EVERY DAY'),
  // ---- the calendar and the ground
  q('open-high', 2, 'buzzing', (c) => c.md <= 1, 'A NEW SEASON! HOW HIGH CAN YOU FINISH?', 'FIRST! AND THEN HIGHER!', 'LET US FIND THE CAR PARK FIRST', 'ONE MATCH. THEN WE COUNT'),
  q('late-legs', 2, 'down', (c) => c.md >= MATCHDAYS - 5, 'IT HAS BEEN A LONG SEASON. ARE THE LEGS TIRED?', 'TIRED LEGS CAN STILL KICK!', 'MINE ARE. I SIT ALL DAY', 'WE REST WELL AND SHARE THE RUNS'),
  q('home-full', 1, 'nervous', (c) => c.home, 'THE HOME FANS EXPECT A SHOW TODAY. PRESSURE?', 'NOISE! WE WANT MORE NOISE!', 'I WAVED AT MY MUM. THAT IS ALL', 'THEY HELP US. WE HELP THEM'),
  q('away-pies', 1, 'nervous', (c) => !c.home && !c.neutral, 'LONG TRIP, LOUD GROUND, COLD PIES. HOW DO YOU WIN HERE?', 'BY BEING LOUDER THAN THEM!', 'I BROUGHT MY OWN PIE', 'KEEP THE BALL. QUIET THE CROWD'),
  q('snow-feet', 3, 'nervous', (c) => c.winter, 'IT IS SNOWING OUT THERE. ANYONE GOT COLD FEET?', 'WE WILL MELT THE PITCH!', 'SNOW SUITS ME', 'WARM SOCKS. WARM UP. READY'),
  q('far-belong', 3, 'nervous', (c) => c.abroad, 'THE BEST CLUBS IN THE WORLD ARE HERE. DO YOU BELONG?', 'WE DID NOT COME FOR PHOTOS!', 'I LIKE THE BREAKFAST', 'WE EARNED OUR PLACE', 'fierce'),
  // ---- any day at all
  q('any-pies', 1, 'buzzing', () => true, 'IS IT TRUE {CAP} ATE ELEVEN PIES FOR BREAKFAST?', 'TWELVE! AND HE STILL SCORED!', 'HE SHARED. HE IS A GOOD LAD', 'ONE PIE. A SENSIBLE ONE'),
  q('any-dog', 1, 'angry', () => true, 'MY DOG PICKED {RIVAL} TO WIN. HE IS NEVER WRONG', 'WE WILL PROVE THAT DOG WRONG!', 'GOOD DOG. WRONG BOWL', 'WE TRUST OUR TRAINING'),
  q('any-school', 1, 'buzzing', plain, 'HELLO, I AM FROM THE SCHOOL PAPER. IS FOOTBALL EASY?', 'IT IS A ROARING DRAGON!', 'IT IS WHEN YOU SMILE', 'PRACTISE A LITTLE EVERY DAY'),
  q('any-boots', 1, 'angry', plain, '{CAP}, DID YOU BORROW THOSE BOOTS FROM YOUR LITTLE BROTHER?', 'THESE BOOTS SCORE GOALS!', 'YES. HE WANTS THEM BACK', 'WE TALK FOOTBALL IN HERE'),
  q('any-bus', 1, 'down', plain, 'THE TEAM BUS BROKE DOWN AND YOU ALL WALKED. TIRED?', 'WALKED? WE RAN! BACKWARDS!', 'NICE WALK. WE SAW A DUCK', 'A BIT. WE TOOK OUR TIME TODAY'),
  q('any-rain', 1, 'down', (c) => c.stage === 'league' && !c.winter, 'IT MIGHT RAIN ALL MATCH. DOES THAT RUIN YOUR PLAN?', 'LET IT POUR! QUACK!', 'I HAVE A TINY UMBRELLA', 'WE HAVE A PLAN FOR ANY WEATHER'),
  q('any-mum', 1, 'nervous', (c) => c.home, 'YOUR MUM IS IN THE STAND WITH A BANNER. ANY PRESSURE?', 'MUM! THIS ONE IS FOR YOU!', 'SHE SPELLED MY NAME WRONG', 'I WANT TO MAKE HER PROUD'),
  q('any-lost', 1, 'down', plain, 'YOUR MASCOT IS LOST AGAIN. IS EVERYONE WORRIED?', 'CHECK EVERY CUPBOARD NOW!', 'HE KNOWS WHERE THE SNACKS ARE', 'TWO OF US ARE LOOKING. ALL FINE'),
];

export const QUESTION_BY_ID: ReadonlyMap<string, PressQuestion> = new Map(QUESTIONS.map((x) => [x.id, x]));

/** The words with this match's names in them. */
export function fillPress(text: string, c: PressContext, id = ''): string {
  const n = /^(won-row)$/.test(id) ? c.wins : id === 'lost-row' ? c.losses : Math.abs(c.margin);
  return text
    .replace('{RIVAL}', c.rival).replace('{CAP}', c.captain).replace('{NEW}', c.signing).replace('{INJ}', c.injured)
    .replace('{N}', String(n));
}

/** Two questions; three before a derby, a cup tie, a final or a decider. */
export function pressCount(c: PressContext): number {
  return c.big ? 3 : 2;
}

/** Question ids kept in mind so the same one is not heard again for a long while. */
export const ASKED_MAX = 18;

/**
 * What they ask today: what the match is about first, then the news, then anything; nothing asked lately while there is
 * something else, two different moods next to each other wherever the day allows it, and one chance to promise a win at
 * most. The same match always gets the same questions (seeded).
 */
export function pressQuestions(c: PressContext, asked: readonly string[], seed: string): PressQuestion[] {
  const rng = new Rng(hashString(`${seed}|press`));
  const n = pressCount(c);
  const pool = QUESTIONS.filter((x) => x.when(c)).map((x) => ({ x, k: rng.next() }));
  const out: PressQuestion[] = [];
  const score = (e: { x: PressQuestion; k: number }): number => {
    const i = asked.indexOf(e.x.id);
    const prev = out[out.length - 1];
    // (The first one is what the day is about. After that the news and the daft ones get a look in.)
    let s = out.length ? e.x.heat * 6 + e.k * 13 : e.x.heat * 10 + e.k * 9;
    // (Heard lately: the longer ago the better, and never while something else fits.)
    if (i >= 0) s -= 60 - i;
    if (prev && prev.mood === e.x.mood) s -= 25;
    if (out.some((o) => o.mood === e.x.mood)) s -= 8;
    if (e.x.vow && out.some((o) => o.vow)) s -= 200;
    // (The last one can be a daft one: the room needs a laugh.)
    if (out.length === n - 1 && e.x.heat === 1) s += 12;
    return s;
  };
  while (out.length < n && pool.length) {
    let best = 0;
    for (let i = 1; i < pool.length; i++) if (score(pool[i]) > score(pool[best])) best = i;
    out.push(pool.splice(best, 1)[0].x);
  }
  return out;
}

// ------------------------------------------------------------------ what an answer does

/** Everybody's morale after a right answer, the eleven's after a fair one. */
export const BEST_MORALE = 3;
export const FINE_MORALE = 1;
/** A right COOL answer away from a derby: the young players feel lighter. */
export const YOUNG_MORALE = 3;
/** A right BALANCED answer: what the sponsors chip in, and the board's trust. */
export const SPONSOR_COINS = 10;
export const BOARD_TRUST = 2;
/** A promise kept, at an ordinary match and at a big one; broken, what it takes back (never more than it gave). */
export const VOW_COINS = 40;
export const VOW_COINS_BIG = 60;
export const VOW_COST = 2;
/** Right answers for a point more on the pitch. */
export const LIFT_FROM = 2;

export interface PressAnswer {
  id: string;
  tone: PressTone;
}

/** What one answer was worth, for the card that says so. */
export interface PressGain {
  fit: Fit;
  morale: number;
  /** One word of its own: what that tone brings. */
  extra: 'fans' | 'rivals' | 'young' | 'coins' | null;
  coins: number;
  vow: number;
}

export function pressGain(qn: PressQuestion, tone: PressTone, c: PressContext): PressGain {
  const fit = FIT[qn.mood][tone];
  const best = fit === 'best';
  return {
    fit,
    morale: best ? BEST_MORALE : fit === 'fine' ? FINE_MORALE : 0,
    extra: !best ? null : tone === 'fierce' ? 'fans' : tone === 'balanced' ? 'coins' : c.stage === 'derby' ? 'rivals' : 'young',
    coins: best && tone === 'balanced' ? SPONSOR_COINS : 0,
    vow: qn.vow === tone && fit !== 'flat' ? (c.big ? VOW_COINS_BIG : VOW_COINS) : 0,
  };
}

/** Why it went the way it did, a line for each mood and tone ({CAP}: the captain). */
export const WHY: { readonly [m in PressMood]: { readonly [t in PressTone]: readonly string[] } } = {
  nervous: {
    fierce: ['{CAP} NEEDED A SPARK', 'CHESTS OUT. NERVES GONE'],
    balanced: ['CALM WORDS. IT HELPED A LITTLE', '{CAP} NODS, STILL A BIT PALE'],
    cool: ['{CAP} NEEDED MORE THAN A JOKE', 'NOBODY LAUGHED. STILL NERVOUS'],
  },
  angry: {
    fierce: ['YOU STOOD UP FOR THE TEAM', '{CAP} WANTED YOU TO SAY THAT'],
    cool: ['{CAP} NEARLY SMILED', 'FUNNY. HE COOLED DOWN A BIT'],
    balanced: ['TOO POLITE. {CAP} IS STILL FUMING', 'HE WANTED YOU TO FIGHT BACK'],
  },
  buzzing: {
    cool: ['FEET BACK ON THE GROUND', 'COOL HEADS WIN MATCHES'],
    balanced: ['SENSIBLE. THEY HALF LISTENED', 'GOOD POINT. {CAP} HALF HEARD IT'],
    fierce: ['THEIR HEADS GOT EVEN BIGGER', '{CAP} IS NOW FLOATING'],
  },
  down: {
    balanced: ['STEADY WORDS. HEADS UP AGAIN', '{CAP} BELIEVES YOU'],
    cool: ['A SMALL LAUGH. IT HELPED A BIT', 'THE CLOUD GOT SMALLER'],
    fierce: ['TOO LOUD. HEADS WENT DOWN', 'SHOUTING DID NOT HELP'],
  },
};

export const VERDICT: { readonly [f in Fit]: readonly string[] } = {
  best: ['NAILED IT!', 'PERFECT!', 'THEY LOVED IT!'],
  fine: ['NOT BAD', 'FAIR ENOUGH', 'IT WILL DO'],
  flat: ['TUMBLEWEED', 'CRICKETS', 'AWKWARD'],
};

/** The line for the `i`th answer of the `n`th conference: never the same twice running. */
export function pressLine(list: readonly string[], n: number, i: number): string {
  return list[(n + i) % list.length];
}

// ------------------------------------------------------------------ MANAGER STYLE

/** Points in a tone for level 1, 2 and 3 of it; what an answer adds (right, fair, flat). */
export const STYLE_AT = [10, 35, 80] as const;
export const STYLE_POINTS: { readonly [f in Fit]: number } = { best: 3, fine: 2, flat: 1 };
export const STYLE_TITLES: { readonly [t in PressTone]: readonly [string, string, string] } = {
  fierce: ['SPARK', 'FIREBALL', 'VOLCANO'],
  cool: ['ICE CUBE', 'ICEBERG', 'GLACIER'],
  balanced: ['CALM HEAD', 'WISE HEAD', 'PROFESSOR'],
};
/** What each level is worth: a win lifts the eleven this much more, a defeat hurts them this much less, coins a league match. */
export const PERK_WIN = [0, 1, 2, 3] as const;
export const PERK_LOSS = [0, 1, 2, 3] as const;
export const PERK_COINS = [0, 3, 6, 10] as const;

export interface PressState {
  /** Conferences held. */
  n: number;
  /** Your matches played (events.played) when the last one was held; -9 for never. */
  at: number;
  /** The match it was held for: one a match, however often PLAY is tapped. */
  key: string;
  /** Question ids asked lately, newest first. */
  asked: string[];
  /** MANAGER STYLE: points in each tone. */
  fierce: number;
  cool: number;
  balanced: number;
  /** Every player a point better in the next match. */
  lift: 0 | 1;
  /** "We will win": what it pays if you do, and what it takes back from the eleven if you don't. */
  vow: { coins: number; cost: number } | null;
}

export function defaultPress(): PressState {
  return { n: 0, at: -9, key: '', asked: [], fierce: 0, cool: 0, balanced: 0, lift: 0, vow: null };
}

/** The career's press state, made if the save is from before it. */
export function pressOf(state: CareerState): PressState {
  return (state.events.press ??= defaultPress());
}

export const levelAt = (points: number): 0 | 1 | 2 | 3 => (points >= STYLE_AT[2] ? 3 : points >= STYLE_AT[1] ? 2 : points >= STYLE_AT[0] ? 1 : 0);

export interface StyleView {
  tone: PressTone;
  points: number;
  level: 0 | 1 | 2 | 3;
  /** How far to the next level, 0..1 (1 at the top). */
  k: number;
  title: string;
  /** What the level is worth, or what the first one will be. */
  perk: string;
}

export function perkText(tone: PressTone, level: number): string {
  const l = Math.max(1, Math.min(3, level));
  return tone === 'fierce' ? `WINS GIVE +${PERK_WIN[l]} EXTRA MORALE` : tone === 'cool' ? `DEFEATS COST ${PERK_LOSS[l]} LESS MORALE` : `+${PERK_COINS[l]} COINS EVERY LEAGUE MATCH`;
}

export function styleView(p: PressState, tone: PressTone): StyleView {
  const points = p[tone];
  const level = levelAt(points);
  const from = level ? STYLE_AT[level - 1] : 0;
  const to = level < 3 ? STYLE_AT[level as 0 | 1 | 2] : from;
  return {
    tone, points, level, k: level >= 3 ? 1 : (points - from) / Math.max(1, to - from),
    title: level ? STYLE_TITLES[tone][level - 1] : tone.toUpperCase(), perk: perkText(tone, level),
  };
}

/** The tone you are known for: the most points (null before your first conference). */
export function managerStyle(p: PressState | undefined): StyleView | null {
  if (!p || !(p.fierce + p.cool + p.balanced)) return null;
  let best: PressTone = 'fierce';
  for (const t of TONES) if (p[t] > p[best]) best = t;
  return styleView(p, best);
}

/** The hub's one line: the name the reporters have for you (one for each level) and what it is worth; null before the first conference. */
export function styleLine(state: CareerState): { title: string; perk: string; tone: PressTone } | null {
  const s = managerStyle(state.events?.press);
  if (!s) return null;
  return s.level
    ? { tone: s.tone, title: s.title, perk: s.perk }
    : { tone: s.tone, title: s.tone.toUpperCase(), perk: `${STYLE_AT[0] - s.points} MORE TO LEVEL 1` };
}

// ------------------------------------------------------------------ when

export const pressKey = (state: CareerState, nm: NextMatch): string => `${state.season?.number ?? 0}:${nm.competition}:${nm.md}:${nm.cupRound}`;

/** Matches of yours played before the first conference of a career: it comes before the fifth at the earliest. */
export const PRESS_FROM = 4;
/** Matches from one conference to the next ordinary one: three whole matches go by without one. */
export const PRESS_GAP = 4;

/** The league match after this one is the derby: an ordinary conference would come right before that one's. */
function derbySoon(state: CareerState, nm: NextMatch): boolean {
  if (nm.competition !== 'league' || !state.season?.derby) return false;
  const f = userFixture(state.season, nm.md + 1);
  return !!f && (f.home === state.season.derby || f.away === state.season.derby);
}

/**
 * Is there a conference before this match? For a big one (an early cup round straight after another conference waits),
 * otherwise about every fourth match; never before a club's fifth match, never twice for one match, never in a portal's
 * first visit, and never when the setting says so. And never on top of another scene: whatever has played since the last
 * match (the cup draw, a lap of honour, a team talk) was this kick off's story (game/scenes/rota.ts).
 */
export function pressDue(state: CareerState, nm: NextMatch | null, setting: PressSetting = 'on', firstVisit = false): boolean {
  if (!nm || !state.club || !state.season || state.summary || setting === 'off' || firstVisit) return false;
  const played = state.events.played;
  if (played < PRESS_FROM || rotaBusy(state)) return false;
  const p = pressOf(state);
  if (p.key === pressKey(state, nm)) return false;
  const since = played - p.at;
  if (pressBig(state, nm)) return since >= 2 || p.n === 0 || !(nm.competition === 'cup' && nm.cupRound === 0);
  if (setting === 'big') return false;
  return since >= PRESS_GAP && !derbySoon(state, nm);
}

// ------------------------------------------------------------------ the answers go in

export interface PressResult {
  gains: PressGain[];
  /** Added up for the last card. */
  morale: number;
  coins: number;
  fans: boolean;
  rivals: boolean;
  young: boolean;
  lift: boolean;
  vow: number;
  right: number;
  /** The tone you leaned on, before and after, and whether it went up a level. */
  style: StyleView;
  was: StyleView;
  levelUp: StyleView | null;
}

/**
 * The conference is over (or skipped part way: what was answered counts, what wasn't costs nothing). Everything it
 * does happens here, once, and the match is marked as talked about.
 */
export function finishPress(state: CareerState, wallet: Wallet, nm: NextMatch, c: PressContext, answers: readonly PressAnswer[], asked: readonly string[] = []): PressResult | null {
  const club = state.club;
  const p = pressOf(state);
  p.key = pressKey(state, nm);
  p.at = state.events.played;
  p.n++;
  p.asked = [...new Set([...answers.map((a) => a.id), ...asked, ...p.asked])].slice(0, ASKED_MAX);
  p.lift = 0;
  p.vow = null;
  if (!club || !answers.length) return null;
  const before = { fierce: p.fierce, cool: p.cool, balanced: p.balanced };
  const gains: PressGain[] = [];
  const said = { fierce: 0, cool: 0, balanced: 0 };
  let morale = 0, coins = 0, vow = 0, right = 0;
  for (const a of answers) {
    const qn = QUESTION_BY_ID.get(a.id);
    if (!qn) continue;
    const g = pressGain(qn, a.tone, c);
    gains.push(g);
    said[a.tone]++;
    p[a.tone] = Math.min(9999, p[a.tone] + STYLE_POINTS[g.fit]);
    if (g.fit === 'best') right++;
    morale += g.morale;
    coins += g.coins;
    if (g.vow && !vow) {
      vow = g.vow;
      p.vow = { coins: g.vow, cost: Math.min(VOW_COST, g.morale) };
    }
    for (const x of g.fit === 'best' ? club.squad : club.squad.slice(0, 11)) if (g.morale) addMorale(x, g.morale);
  }
  const has = (e: PressGain['extra']): boolean => gains.some((g) => g.extra === e);
  if (has('young')) for (const x of club.squad) if (playerAge(x) <= 21) addMorale(x, YOUNG_MORALE);
  if (has('rivals')) state.events.rivalFire = Math.min(state.events.rivalFire, -1);
  if (has('fans')) {
    const f = state.events.fans;
    state.events.fans = f && f.d > 0 ? { d: f.d, left: Math.min(4, f.left + 1) } : { d: 1, left: 1 };
  }
  if (has('coins')) state.board.confidence = Math.min(100, state.board.confidence + BOARD_TRUST);
  wallet.coins += coins;
  if (right >= LIFT_FROM) p.lift = 1;
  // The tone you leaned on today is the bar on the card, unless another went up a level.
  let tone: PressTone = answers[answers.length - 1].tone;
  for (const t of TONES) if (said[t] > said[tone]) tone = t;
  const up = TONES.find((t) => levelAt(p[t]) > levelAt(before[t]));
  if (up) tone = up;
  const style = styleView(p, tone);
  const was = styleView({ ...p, ...before }, tone);
  if (up) addTimeline(state, `The reporters have a new name for you: the ${STYLE_TITLES[up][levelAt(p[up]) - 1].toLowerCase()}`, 'chat', 'good', true);
  else addTimeline(state, vow ? `You promised a win against ${titled(c.rival)}` : `You met the reporters before the match against ${titled(c.rival)}`, 'chat', right >= LIFT_FROM ? 'good' : 'info');
  return { gains, morale, coins, fans: has('fans'), rivals: has('rivals'), young: has('young'), lift: p.lift === 1, vow, right, style, was, levelUp: up ? style : null };
}

const titled = (s: string): string => s.toLowerCase().replace(/\b\w/g, (x) => x.toUpperCase());

/** A match of yours is over (events.ts afterAnyMatch): the point on the pitch is spent, the promise kept or broken. */
export function settlePress(state: CareerState, won: boolean): void {
  const p = state.events.press;
  if (!p) return;
  p.lift = 0;
  const v = p.vow;
  p.vow = null;
  if (!v) return;
  if (won) {
    // (Into the wallet with its card on the hub, as every promise to the board is: meta/board.ts payBoard.)
    state.board.owed += v.coins;
    addMoment(state, { kind: 'board', icon: 'chat', title: 'PROMISE KEPT', text: 'YOU TOLD THE REPORTERS YOU WOULD WIN. YOU DID', coins: v.coins });
    addTimeline(state, 'You told the reporters you would win, and you did', 'chat', 'good', true);
    return;
  }
  if (v.cost) for (const x of state.club?.squad.slice(0, 11) ?? []) addMorale(x, -v.cost);
  addTimeline(state, 'You told the reporters you would win. Not this time', 'chat', 'bad');
}

/** A league matchday of the MANAGER STYLE perks (meta/week.ts weekTick, straight after its morale). */
export function pressWeek(state: CareerState, wallet: Wallet, res: { my: number; their: number; forfeit?: boolean }): void {
  const p = state.events.press;
  const club = state.club;
  if (!p || !club || res.forfeit) return;
  const win = PERK_WIN[levelAt(p.fierce)];
  const loss = PERK_LOSS[levelAt(p.cool)];
  if (win && res.my > res.their) for (const x of club.squad.slice(0, 11)) addMorale(x, win);
  if (loss && res.my < res.their) for (const x of club.squad.slice(0, 11)) addMorale(x, loss);
  wallet.coins += PERK_COINS[levelAt(p.balanced)];
}

/** Stat points for every player of yours in the next match (life.ts matchLift). */
export function pressLift(state: CareerState): number {
  return state.events?.press?.lift ? 1 : 0;
}

// ------------------------------------------------------------------ save

export function readPress(v: unknown): PressState {
  const p = defaultPress();
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return p;
  const o = v as Record<string, unknown>;
  const int = (x: unknown, lo: number, hi: number, d: number): number => (typeof x === 'number' && Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : d);
  p.n = int(o.n, 0, 1e6, 0);
  p.at = int(o.at, -9, 1e6, -9);
  p.key = typeof o.key === 'string' ? o.key.slice(0, 40) : '';
  if (Array.isArray(o.asked)) p.asked = o.asked.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 24)).slice(0, ASKED_MAX);
  for (const t of TONES) p[t] = int(o[t], 0, 9999, 0);
  p.lift = o.lift === 1 ? 1 : 0;
  const w = o.vow;
  if (typeof w === 'object' && w !== null && !Array.isArray(w)) p.vow = { coins: int((w as Record<string, unknown>).coins, 0, VOW_COINS_BIG, 0), cost: int((w as Record<string, unknown>).cost, 0, VOW_COST, 0) };
  return p;
}
