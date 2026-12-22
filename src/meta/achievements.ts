/**
 * Game Center achievements (the iPhone / iPad app: platform/gameCenter.ts reports them). Pure: each one is read
 * straight off the save, so a player who earned something before the app had Game Center still gets it, and a
 * reinstall reports nothing twice that matters (Game Center keeps the best percent).
 *
 * The ids must match App Store Connect (Distribution, Game Center, Achievements) exactly; docs/APP_STORE.md lists them
 * with titles, descriptions and points, and store-assets/game-center/ holds the pictures (scripts/store-art/medals.mjs
 * draws them). 78 of the 100 Apple allows and 900 of its 1000 points, leaving room for more later. Never rename or
 * reuse an id once it is live.
 *
 * Every one can be earned by playing: none needs a purchase or an ad.
 */
import { BASICS_STEPS } from '../core/onboarding';
import { levelOf, momentStars, showtimeBest, type SaveData, type ShowtimeMode } from '../core/save';
import type { CareerState } from './career';
import { featCount, type Feat } from './feats';
import { builtLevel, PARTS, type PartId } from './ground';
import { legacyLevel } from './legacy';
import { hasCareerHonour, MASTERY_THRESHOLDS, MASTERY_TITLES, MASTERY_TRACKS, masteryOf, masteryTier, TRACK_INFO, type MasteryTrack } from './mastery';
import { MOMENTS } from './moments';
import { RUN_ROUNDS } from './run';

export interface Achievement {
  id: string;
  title: string;
  /** What to do (Game Center's "before earning" line). */
  how: string;
  /** What was done (its "after earning" line). */
  done: string;
  points: number;
  /** Gems it pays in the game, once (meta/gemSources.ts); 0 for the easy ones. */
  gems: number;
  /** Progress towards it and the amount that completes it. */
  target: number;
  value(save: SaveData): number;
}

type Row = [id: string, title: string, how: string, done: string, points: number, gems: number, target: number, value: (s: SaveData) => number];

const flag = (on: boolean): number => (on ? 1 : 0);
/** The save's career, once a club has been made. */
const career = (s: SaveData): CareerState | null => {
  const c = s.career as CareerState | null;
  return c && typeof c === 'object' && c.club ? c : null;
};
const honour = (title: string) => (s: SaveData): number => flag(hasCareerHonour(s, title));
/** A cup counts the day it is lifted, not only once its season is over. */
const lifted = (title: string, cup: 'cup' | 'continental' | 'world') => (s: SaveData): number =>
  flag(hasCareerHonour(s, title) || career(s)?.season?.[cup]?.status === 'won');
const feat = (k: Feat) => (s: SaveData): number => featCount(s, k);
const threeStarred = (s: SaveData): number => MOMENTS.filter((m) => momentStars(s, m.id) >= 3).length;
const runsWon = (s: SaveData): number => s.run?.cleared ?? 0;
const runBest = (s: SaveData): number => (runsWon(s) > 0 ? RUN_ROUNDS : (s.run?.best ?? 0));
const MODES: readonly ShowtimeMode[] = ['quick', 'blitz', 'career', 'run'];
const sGrades = (s: SaveData): number => MODES.filter((m) => showtimeBest(s, m)?.grade === 'S').length;
const built = (s: SaveData, ids: readonly PartId[]): number => {
  const g = career(s)?.ground;
  return g?.built ? ids.filter((id) => builtLevel(g, id) > 0).length : 0;
};
const FACILITIES: readonly PartId[] = PARTS.filter((p) => p.kind === 'facility').map((p) => p.id);
const ALL_ROUND_TIER = 3;

const rows: Row[] = [
  // Getting going
  ['first_goal', 'Off the Mark', 'Score a goal.', 'You scored your first goal.', 5, 0, 1, (s) => s.record.goalsFor],
  ['first_win', 'First Win', 'Win a match.', 'You won your first match.', 5, 5, 1, (s) => s.record.won],
  ['basics', 'Boots On', 'Finish Learn the Basics.', 'You finished Learn the Basics.', 5, 0, BASICS_STEPS, (s) => s.onboarding?.basics ?? 0],
  ['club_made', 'Founder', 'Start your own club in Road to Glory.', 'You started your own club.', 5, 0, 1, (s) => flag(!!career(s) || (s.mastery?.honours ?? []).length > 0)],
  // Wins, streaks, goals, levels
  ['wins_10', 'Winning Habit', 'Win 10 matches.', 'You have won 10 matches.', 10, 0, 10, (s) => s.record.won],
  ['wins_50', 'Fifty Up', 'Win 50 matches.', 'You have won 50 matches.', 20, 15, 50, (s) => s.record.won],
  ['wins_100', 'Hundred Up', 'Win 100 matches.', 'You have won 100 matches.', 15, 5, 100, (s) => s.record.won],
  ['wins_250', 'Serial Winner', 'Win 250 matches.', 'You have won 250 matches.', 25, 5, 250, (s) => s.record.won],
  ['streak_5', 'On Fire', 'Win 5 matches in a row.', 'You won 5 matches in a row.', 10, 10, 5, (s) => s.progress.bestStreak],
  ['streak_10', 'Unstoppable', 'Win 10 matches in a row.', 'You won 10 matches in a row.', 20, 5, 10, (s) => s.progress.bestStreak],
  ['goals_100', 'Century of Goals', 'Score 100 goals.', 'Your team has scored 100 goals.', 10, 0, 100, (s) => s.record.goalsFor],
  ['goals_500', 'Goal Avalanche', 'Score 500 goals.', 'Your team has scored 500 goals.', 25, 5, 500, (s) => s.record.goalsFor],
  ['level_10', 'Rising Star', 'Reach level 10.', 'You reached level 10.', 10, 10, 10, (s) => levelOf(s.progress.xp).level],
  ['level_20', 'Big Name', 'Reach level 20.', 'You reached level 20.', 15, 5, 20, (s) => levelOf(s.progress.xp).level],
  ['level_30', 'Superstar', 'Reach level 30.', 'You reached level 30.', 20, 5, 30, (s) => levelOf(s.progress.xp).level],
  ['stars_100', 'Star Collector', 'Collect 100 match stars.', 'You collected 100 match stars.', 10, 0, 100, (s) => s.progress.stars],
  // What a match was (meta/feats.ts)
  ['hat_trick', 'Match Ball', 'Score three goals with one player in a match.', 'One of your players scored a hat trick.', 10, 0, 1, feat('hatTrick')],
  ['header', 'Head First', 'Score with a header.', 'You scored with a header.', 5, 0, 1, feat('header')],
  ['long_range', 'From Distance', 'Score from outside the box.', 'You scored from outside the box.', 5, 0, 1, feat('longGoal')],
  ['skill_goal', 'Too Easy', 'Score a skill goal: a skill move, then a goal.', 'You scored a skill goal.', 10, 0, 1, feat('skillGoal')],
  ['comeback', 'Turnaround', 'Win a match after falling behind.', 'You fell behind and still won.', 10, 0, 1, feat('comeback')],
  ['comeback_2', 'Never Say Die', 'Win a match after being two goals down.', 'You were two goals down and still won.', 15, 5, 1, feat('comeback2')],
  ['last_gasp', 'Last Gasp', 'Score the winner in the final minute.', 'You scored the winner in the final minute.', 15, 5, 1, feat('lastGasp')],
  ['big_win', 'Five Star', 'Win a match by five goals or more.', 'You won a match by five goals or more.', 10, 0, 1, feat('bigWin')],
  ['clean_sheets_10', 'Shut the Door', 'Keep 10 clean sheets.', 'You kept 10 clean sheets.', 10, 0, 10, feat('cleanSheet')],
  ['shootout', 'Nerves of Steel', 'Win a penalty shootout.', 'You won a penalty shootout.', 10, 0, 1, feat('shootout')],
  ['blitz_win', 'Blitz Winner', 'Win a Blitz match.', 'You won a Blitz match.', 5, 0, 1, feat('blitz')],
  ['legend_win', 'Giant Killer', 'Win a match on Legend.', 'You won a match on Legend.', 15, 5, 1, feat('legend')],
  ['legend_clean', 'Untouchable', 'Win on Legend without letting a goal in.', 'You won on Legend without letting a goal in.', 15, 5, 1, feat('legendClean')],
  ['all_weather', 'All Weather', 'Win in the dry, in the rain and in the snow.', 'You won in the dry, in the rain and in the snow.', 10, 0, 3,
    (s) => (['dry', 'rain', 'snow'] as const).filter((k) => featCount(s, k) > 0).length],
  ['night_win', 'Under the Lights', 'Win a match at night.', 'You won a match at night.', 5, 0, 1, feat('night')],
  ['derby', 'Derby Day', 'Beat your rival in Road to Glory.', 'You beat your rival.', 10, 0, 1, (s) => career(s)?.story?.rival?.won ?? 0],
  // Showtime, Moments, Club Run, the play streak
  ['style_s', 'Showtime', 'Earn an S style grade in a match.', 'You earned an S style grade.', 15, 5, 1, sGrades],
  ['style_all', 'Style Master', 'Earn an S grade in Quick Match, Blitz, Road to Glory and Club Run.', 'You earned an S grade in all four modes.', 20, 5, MODES.length, sGrades],
  ['moments_1', 'Perfect Moment', 'Get three stars on a Moment.', 'You got three stars on a Moment.', 5, 0, 1, threeStarred],
  ['moments_5', 'Highlight Reel', 'Get three stars on 5 Moments.', 'You got three stars on 5 Moments.', 10, 0, 5, threeStarred],
  ['moments_all', 'Moment Maker', 'Get three stars on every Moment.', 'You got three stars on every Moment.', 15, 20, MOMENTS.length, threeStarred],
  ['run_3', 'On a Run', 'Win 3 matches in one Club Run.', 'You won 3 matches in one Club Run.', 5, 0, 3, runBest],
  ['run_champion', 'Run Champion', `Win all ${RUN_ROUNDS} matches of a Club Run.`, `You won all ${RUN_ROUNDS} matches of a Club Run.`, 20, 20, RUN_ROUNDS, runBest],
  ['run_champion_3', 'Run Dynasty', 'Finish three Club Runs as champion.', 'You finished three Club Runs as champion.', 20, 5, 3, runsWon],
  ['days_7', 'Full Week', 'Reach a 7 day play streak.', 'You reached a 7 day play streak.', 10, 0, 7, (s) => s.comeback?.streak?.best ?? 0],
  // Road to Glory
  ['promoted', 'Going Up', 'Win promotion in Road to Glory.', 'You won promotion.', 10, 0, 1, honour('Promotion Pioneer')],
  ['champion', 'Champions', 'Finish top of your league.', 'You finished top of your league.', 15, 0, 1, honour('League Champion')],
  ['national', 'National Stage', 'Reach the National League.', 'You reached the National League.', 10, 0, 1, honour('National Contender')],
  ['elite', 'The Big Time', 'Reach the Elite League.', 'You reached the Elite League.', 15, 5, 1, honour('Elite Veteran')],
  ['cup', 'Cup Winners', 'Win the Blocky Cup.', 'You won the Blocky Cup.', 15, 5, 1, lifted('Cup Royalty', 'cup')],
  ['continental', 'Kings of the Continent', 'Win the Continental Cup.', 'You won the Continental Cup.', 20, 5, 1, lifted('Continental Champion', 'continental')],
  ['world', 'World Champions', 'Win the World Club Cup.', 'You won the World Club Cup.', 30, 5, 1, lifted('World Club Legend', 'world')],
  ['treble', 'The Treble', 'Win the Elite League, the Blocky Cup and the Continental Cup in one season.', 'You won all three in one season.', 30, 5, 1, honour('Treble Master')],
  ['stand', 'Home Ground', 'Build your Main Stand.', 'You built your Main Stand.', 5, 0, 1, (s) => built(s, ['main'])],
  ['facilities', 'Dream Club', 'Build all five club facilities.', 'You built all five club facilities.', 10, 0, FACILITIES.length, (s) => built(s, FACILITIES)],
  ['dome', 'The Dome', 'Build The Dome over your stadium.', 'You built The Dome.', 20, 5, 1, (s) => built(s, ['roof'])],
  ['academy', 'One of Our Own', 'Bring a youth academy player into your squad.', 'An academy player made your squad.', 10, 0, 1,
    (s) => flag((career(s)?.club?.squad ?? []).some((p) => (p as { academy?: boolean }).academy === true))],
  ['hall_of_fame', 'Hall of Fame', 'Get one of your players into the Hall of Fame.', 'One of your players is in the Hall of Fame.', 10, 0, 1, (s) => career(s)?.legacy?.legends?.length ?? 0],
  ['legacy_5', 'Living Legacy', 'Reach legacy level 5.', 'You reached legacy level 5.', 10, 0, 5, (s) => legacyLevel(career(s)?.legacy?.points ?? 0).level],
  ['new_era', 'New Era', 'Start a new club as a legend.', 'You started a new club as a legend.', 10, 0, 1, (s) => career(s)?.legacy?.gen ?? 0],
  // Badges and looks
  ['all_rounder', 'All Rounder', 'Reach tier III on all five badges.', 'You reached tier III on all five badges.', 10, 0, MASTERY_TRACKS.length,
    (s) => MASTERY_TRACKS.filter((t) => masteryTier(t, masteryOf(s).counts[t]) >= ALL_ROUND_TIER).length],
  ['collector', 'Fresh Look', 'Own 10 items from the shop.', 'You own 10 items from the shop.', 5, 0, 10, (s) => s.shop?.owned?.length ?? 0],
];

/** Mastery tiers I, III, V and VIII of each track (mastery.ts), each with its own title: [tier, points, gems]. */
const MASTERY_TIERS_SHOWN = [[1, 5, 5], [3, 5, 10], [5, 10, 20], [8, 15, 5]] as const;

const UNIT_WORDS: { readonly [k in MasteryTrack]: string } = {
  finisher: 'goals',
  playmaker: 'playmaker points (assists, and one for every 10 passes)',
  wall: 'wall points (tackles won, and 3 for a clean sheet)',
  magician: 'skill moves and men beaten',
  keeper: 'saves by your keeper',
};

const mastery: Achievement[] = MASTERY_TRACKS.flatMap((track) =>
  MASTERY_TIERS_SHOWN.map(([tier, points, gems]) => {
    const target = MASTERY_THRESHOLDS[track][tier - 1];
    const n = target.toLocaleString('en-US');
    return {
      id: `bl.ach.${track}.${tier}`,
      title: MASTERY_TITLES[track][tier - 1],
      how: `${TRACK_INFO[track].name} badge: ${n} ${UNIT_WORDS[track]}.`,
      done: `${TRACK_INFO[track].name} badge earned: ${n} ${UNIT_WORDS[track].replace(/ \(.*/, '')}.`,
      points,
      gems,
      target,
      value: (s: SaveData) => masteryOf(s).counts[track],
    };
  }),
);

export const ACHIEVEMENTS: readonly Achievement[] = [
  ...rows.map(([id, title, how, done, points, gems, target, value]) => ({ id: `bl.ach.${id}`, title, how, done, points, gems, target, value })),
  ...mastery,
];

/** Every achievement the save has made any progress on, as a whole percent (100 = earned). */
export function achievementProgress(save: SaveData): { id: string; percent: number }[] {
  const out: { id: string; percent: number }[] = [];
  for (const a of ACHIEVEMENTS) {
    const v = Number(a.value(save)) || 0;
    const percent = Math.min(100, Math.floor((Math.max(0, v) / a.target) * 100));
    if (percent > 0) out.push({ id: a.id, percent });
  }
  return out;
}
