/**
 * The SHOP's rules (no DOM: ui/shop.ts draws it):
 *
 * - Cosmetics: goal celebrations and ball looks (the level ladder's items: bought with coins OR earned free at
 *   their level, whichever comes first), goal explosion themes and sprint trails (coins only). Owned, equipped
 *   into Settings, drawn in every match (render/cosmetics.ts, game/matchSession.ts).
 * - SCOUT PACKS: earned-only Scout Tickets open a random player card for MY CLUB (meta/career.ts ClubState, the club
 *   PLAY NOW and CAREER field), with the odds on show. A card signs into the squad (squad limit and all) or is sold on.
 *
 * Where coins come from: playing (matches, challenges, the daily gift), rewarded ads on the web portals (FREE
 * COINS below: a few a day) and, in the iOS and Android apps only, store purchases (platform/iap.ts). Cosmetics
 * are looks, and ONLINE friendlies use the preset clubs, so nothing bought here wins a match against a friend.
 * Coins and gems never buy Scout Tickets or random cards; every pack's odds are still always on show.
 * Everything persists in SaveData.shop and SaveData.iap (core/save.ts normalizeShop / normalizeIap) and Settings.
 */
import { Rng, hashString } from '../core/rng';
import {
  AWARD_BALL_IDS, AWARD_CELEBRATION_IDS, BALL_SKIN_IDS, BALL_SKIN_LEVEL, BALL_SKIN_NAMES, SHOP_BALL_IDS, SHOP_CELEBRATION_IDS, CELEBRATION_IDS, EVENT_BALL_IDS, CELEBRATION_LEVEL, CELEBRATION_NAMES,
  DECOR_IDS, DECOR_SLOT_OF, GOAL_FX_IDS, KIT_IDS, LOOK_IDS, LOOK_SLOT_OF, PASS_IDS, TRAIL_IDS, levelOf, normalizeIap, normalizeShop,
  type AwardDecorId, type AwardGoalFxId, type AwardKitId, type AwardLookId, type AwardTrailId, type DecorId, type DecorSlot, type IapState, type LookId,
  type LookSlot, type PassId, type PassDecorId, type SaveData, type ShopState,
} from '../core/save';
import { PASS_AWARDS } from './passAwards';
import { SEASON_THEMES, passItemId } from './season';
import { FORMATIONS } from '../sim/formations';
import { overall, type PlayerDef, type Role } from '../sim/types';
import {
  BOTTOM_DIVISION, SQUAD_MAX, SQUAD_MIN, clonePlayer, clubRating, divisionLevel, freeNumber, sellPlayer, swapPlayers, tuneToOverall,
  type CareerState, type ClubState, type Wallet,
} from './career';
import { makePlayer, surnameOf } from './data';
import { pinMeta, quickSaleValue, squadWages, wageOf, type MetaPlayer } from './market';

// ------------------------------------------------------------------ catalogue

export type ShopCat = 'celebration' | 'ball' | 'goalfx' | 'trail' | 'kit' | 'look' | 'decor';
export const SHOP_CATS: readonly ShopCat[] = ['celebration', 'ball', 'goalfx', 'trail', 'kit', 'look', 'decor'];
/** Categories worn one per SLOT (player looks: hair, headgear...; stadium style: pitch, nets...), not one in all. */
export type SlotCat = 'look' | 'decor';
export const isSlotCat = (cat: ShopCat): cat is SlotCat => cat === 'look' || cat === 'decor';

export interface ShopItem {
  cat: ShopCat;
  id: string;
  /** Player looks and stadium style: the slot it fills (one look per slot is worn at once). */
  slot?: LookSlot | DecorSlot;
  /** Shown name (no hyphens: the pixel font draws them badly). */
  name: string;
  /** Coins; 0 = a starter unless `pass` is true (signature items require a permanent grant). */
  price: number;
  /** The level that earns it free (the unlock ladder: celebrations and balls); undefined = coins only. */
  level?: number;
  /** One line for the showcase. */
  blurb: string;
  /** A signature item: earned through its Club Pass or bought in a permanent gem collection; never sold for coins. */
  pass?: true;
  /**
   * An event prize (meta/winterCup.ts): earned only by playing that event, never sold for coins or gems. It also
   * carries `pass`, so every rule that keeps signature looks off sale (and out of the list until owned) holds for it.
   */
  event?: string;
  /**
   * A CLUB PASS AWARD (meta/passAwards.ts): one of the 30-day pass's two headline looks, earned only on that pass. It
   * also carries `pass` (price 0, never sold for coins, never in a deal, a set or the featured shelf).
   */
  award?: true;
}

/**
 * Ordinary prices stay accessible: a Normal quick win pays 110 + 12 per goal (up to three); draws 60, losses 35,
 * with the same capped streak boost, daily gifts (100-400) and challenges (100-220 each). The ladder (docs/ECONOMY.md):
 * COMMON something new every two to four matches early on (250-450); RARE and EPIC a few days to a week of play
 * (500-2800); LEGENDARY a few weeks for a free player (4500-7500), the looks to aim at and the reason a coin pack is
 * ever worth it. Club Pass looks are never on sale for coins.
 */
const CELEB_PRICE: { readonly [k in (typeof CELEBRATION_IDS)[number]]: number } = {
  classic: 0, knee: 300, shush: 450, plane: 600, robot: 800, backflip: 1200, pile: 1800,
};
const CELEB_BLURB: { readonly [k in (typeof CELEBRATION_IDS)[number]]: string } = {
  classic: 'Arms up and mobbed by your mates.',
  knee: 'Sprint away and slide in on your knees.',
  shush: 'Finger to the lips. Silence the away end.',
  plane: 'Arms out, banking round the pitch.',
  robot: 'Stiff, snappy and a little bit silly.',
  backflip: 'A full backflip. Stick the landing.',
  pile: 'Hit the deck and the whole team piles on.',
};
// Every look is its own thing, not a recolour: shapes and patterns for the balls (render/characters.ts BALL_LOOK),
// a scripted show for each goal explosion (render/fx/goals.ts) and an emitter for each trail (render/fx/trails.ts).
// The rarer it is, the bigger the show: LEGENDARY is the most spectacular in each category.
const BALL_PRICE: { readonly [k in (typeof BALL_SKIN_IDS)[number]]: number } = {
  classic: 0, retro: 250, beach: 400, melon: 450, blaze: 600, hoops: 700, eight: 800, ice: 900, neon: 1000, moon: 1200, disco: 1800,
  gold: 2500, planet: 4500, diamond: 7500,
};
const BALL_BLURB: { readonly [k in (typeof BALL_SKIN_IDS)[number]]: string } = {
  classic: 'The match ball.',
  retro: 'Old brown leather, stitched panels and laces.',
  beach: 'Six bright stripes, straight off the beach.',
  melon: 'A striped watermelon, stalk and all.',
  blaze: 'Cracked rock with lava glowing through.',
  hoops: 'A basketball that thinks it is a football.',
  eight: 'Black and glossy with the 8 on it.',
  ice: 'Frozen solid, icicles sticking out.',
  neon: 'A black ball with glowing grid lines.',
  moon: 'Grey, cratered and out of this world.',
  disco: 'Mirror tiles that catch the floodlights.',
  gold: 'Polished gold. For legends only.',
  planet: 'A tiny world with oceans and a ring round it.',
  diamond: 'A cut gem. The rarest ball in the game.',
};
type Look = { name: string; price: number; blurb: string };
/** The showpiece celebrations: nobody's level earns them (core/save.ts SHOP_CELEBRATION_IDS). */
const SHOP_CELEB: { readonly [k in (typeof SHOP_CELEBRATION_IDS)[number]]: Look } = {
  jetpack: { name: 'Jetpack', price: 4500, blurb: 'Blast off, loop the loop over the box and land it.' },
  djdrop: { name: 'DJ Drop', price: 5000, blurb: 'Decks rise out of the pitch and the whole team jumps to the beat.' },
  throne: { name: 'Golden Throne', price: 5500, blurb: 'Your mates carry you past the crowd on a golden throne.' },
  trexride: { name: 'T Rex Ride', price: 6500, blurb: 'Whistle for your T Rex, jump on and ride it past the stands.' },
  ufolift: { name: 'Beam Me Up', price: 6500, blurb: 'A saucer beams you up, mates and all, then spits you out.' },
  racecar: { name: 'Victory Lap', price: 6000, blurb: 'Burn a smoking donut on a race car, then spray the podium.' },
  cannon: { name: 'Human Cannonball', price: 5500, blurb: 'Climb in, light the fuse and fly head first into the hay.' },
  rockstar: { name: 'Rock Concert', price: 5500, blurb: 'Shred a golden guitar, then dive off the stage.' },
  surfwave: { name: 'Surf\'s Up', price: 6000, blurb: 'Surf a giant wave across the pitch. Mind the shark.' },
};
/** The balls no level earns (core/save.ts SHOP_BALL_IDS). */
const SHOP_BALL: { readonly [k in (typeof SHOP_BALL_IDS)[number]]: Look } = {
  dinoegg: { name: 'Dino Egg', price: 2200, blurb: 'A speckled egg, cracked open. Something is peeking out.' },
  pearl: { name: 'Pearl', price: 2800, blurb: 'A giant pearl, still sitting in its coral shell.' },
  donut: { name: 'Donut', price: 2000, blurb: 'Pink icing, sprinkles and a hole in the middle.' },
};
const GOAL_FX: { readonly [k in Exclude<(typeof GOAL_FX_IDS)[number], PassId | AwardGoalFxId>]: Look } = {
  club: { name: 'Club Colours', price: 0, blurb: 'A burst and confetti in your kit colours.' },
  shockwave: { name: 'Shockwave', price: 300, blurb: 'A ring of force rolls out over the grass.' },
  balloons: { name: 'Balloon Party', price: 350, blurb: 'A bunch of balloons floats up out of the net.' },
  confetti: { name: 'Confetti Cannons', price: 450, blurb: 'Two cannons pop up and blast the box with confetti.' },
  popcorn: { name: 'Popcorn', price: 600, blurb: 'A bucket pops up and the kernels go everywhere.' },
  gold: { name: 'Gold Rush', price: 700, blurb: 'A geyser of gold coins out of the net.' },
  ice: { name: 'Frostbite', price: 800, blurb: 'The goal freezes solid, then shatters.' },
  pinata: { name: 'Pinata', price: 900, blurb: 'Whack, whack! It bursts into sweets.' },
  fire: { name: 'Inferno', price: 1200, blurb: 'Flame jets go off along the goal line.' },
  rainbow: { name: 'Rainbow', price: 1400, blurb: 'A voxel rainbow arches out of the goal.' },
  neon: { name: 'Neon Disco', price: 1800, blurb: 'A mirror ball, lasers and a dance floor.' },
  fireworks: { name: 'Fireworks', price: 2200, blurb: 'Rockets launch from behind the net and burst in the sky.' },
  volcano: { name: 'Volcano', price: 2500, blurb: 'A volcano bursts out of the box and erupts.' },
  lightning: { name: 'Thunderbolt', price: 2800, blurb: 'Lightning strikes the goal mouth three times.' },
  galaxy: { name: 'Black Hole', price: 4500, blurb: 'A vortex swallows the stars, then bursts.' },
  meteor: { name: 'Meteor Strike', price: 5000, blurb: 'A flaming meteor craters the goal mouth.' },
  diamond: { name: 'Diamond Rain', price: 6000, blurb: 'A giant diamond shatters and it rains gems.' },
  candyrain: { name: 'Candy Rain', price: 4500, blurb: 'A giant gumball machine bursts and it rains sweets.' },
  kraken: { name: 'Kraken', price: 5000, blurb: 'Huge tentacles burst out of the box, curl over the goal and slam down.' },
  trex: { name: 'T Rex', price: 5500, blurb: 'A T Rex smashes out behind the goal and roars.' },
  supernova: { name: 'Supernova', price: 7500, blurb: 'A star gathers light over the box, then goes off.' },
};
const TRAILS: { readonly [k in Exclude<(typeof TRAIL_IDS)[number], PassId | AwardTrailId>]: Look } = {
  white: { name: 'Chalk', price: 0, blurb: 'Clean white speed lines.' },
  toon: { name: 'Toon Dash', price: 300, blurb: 'Cartoon dust puffs and inky speed lines.' },
  hearts: { name: 'Hearts', price: 350, blurb: 'Little hearts float up behind you.' },
  pink: { name: 'Bubblegum', price: 400, blurb: 'Bubbles drift up behind you and pop.' },
  popcorn: { name: 'Popcorn', price: 450, blurb: 'Kernels pop off your heels and bounce.' },
  notes: { name: 'Music Notes', price: 600, blurb: 'Notes bob up behind you in a wavy line.' },
  lime: { name: 'Slime', price: 650, blurb: 'Goo drips off your boots and splats.' },
  ice: { name: 'Ice Trail', price: 750, blurb: 'Frozen boot prints and falling snow.' },
  fire: { name: 'Afterburner', price: 900, blurb: 'Pixel flames lick off your heels.' },
  gold: { name: 'Golden Boots', price: 1200, blurb: 'Gold coins spill off your heels.' },
  glitch: { name: 'Glitch', price: 1500, blurb: 'You break up into flickering pixels.' },
  rainbow: { name: 'Rainbow Ribbon', price: 2000, blurb: 'A rainbow ribbon streams out behind you.' },
  lightning: { name: 'Lightning', price: 4500, blurb: 'Bolts crackle off your heels and arc round you.' },
  sprinkles: { name: 'Sprinkles', price: 1600, blurb: 'Sprinkles and little sweets bounce out behind you.' },
  dinoprints: { name: 'Dino Stomp', price: 1800, blurb: 'Three toed prints stamp into the grass with every step.' },
  fishschool: { name: 'Fish School', price: 2400, blurb: 'A shoal of little fish swims along behind you.' },
  comet: { name: 'Comet Tail', price: 6000, blurb: 'A blazing tail of stardust and stars.' },
};

/**
 * PREMIUM KITS: each its own design painted voxel by voxel (render/kitDesigns.ts): a pattern, its own collar, cuffs,
 * socks and shorts, and the dearest a material too (gold foil that catches the light, trim that glows at night, a
 * sheen that shifts colour). Your club plays in it; 'club' is the club's own kit.
 */
const KITS: { readonly [k in Exclude<(typeof KIT_IDS)[number], PassId | 'winter' | AwardKitId>]: Look } = {
  club: { name: 'Club Kit', price: 0, blurb: 'Your club\'s own colours and pattern.' },
  zigzag: { name: 'Zigzag', price: 300, blurb: 'Tangerine with a navy zigzag across the chest.' },
  checker: { name: 'Checkerboard', price: 400, blurb: 'Bold red and white checks, top to socks.' },
  camo: { name: 'Arctic Camo', price: 600, blurb: 'Snow camo in white, ice and slate.' },
  tiger: { name: 'Tiger', price: 700, blurb: 'Orange with black tiger stripes. Roar.' },
  fade: { name: 'Sunset Fade', price: 850, blurb: 'Pink to orange to gold, like a summer sky.' },
  retro: { name: 'Retro 80s', price: 1100, blurb: 'White with teal, pink and yellow shapes. Totally rad.' },
  crest: { name: 'Big Crest', price: 1300, blurb: 'Your club colours with a giant crest across the chest.' },
  inferno: { name: 'Inferno', price: 1600, blurb: 'Pixel flames lick up the shirt. They glow at night.' },
  bolt: { name: 'Thunder', price: 1900, blurb: 'Electric blue, a lightning bolt and glowing trim.' },
  iceking: { name: 'Ice King', price: 2200, blurb: 'Frost crystals with a sheen that shifts like ice.' },
  holo: { name: 'Hologram', price: 2600, blurb: 'Pearl white that shimmers every colour as you run.' },
  galaxy: { name: 'Galaxy', price: 4500, blurb: 'Deep space and twinkling stars. They glow at night.' },
  candy: { name: 'Candy', price: 2800, blurb: 'Pink and cream swirls, with sprinkles all over.' },
  dino: { name: 'Dino', price: 4500, blurb: 'Scales, a pale belly and spikes down the back.' },
  deepsea: { name: 'Deep Sea', price: 4800, blurb: 'Dark water and jellyfish that glow at night.' },
  pinstripe: { name: 'Gold Pinstripe', price: 5000, blurb: 'Navy pinstripes, gold foil trim that catches the light.' },
  neonglow: { name: 'Glow In The Dark', price: 6000, blurb: 'Neon lines that light up under the floodlights.' },
  goldfoil: { name: 'Gold Foil', price: 7500, blurb: 'Solid gold, head to toe. The champion\'s kit.' },
};

/** PLAYER LOOKS (render/looks.ts): your captain's hair and headgear, the team's boots, your keepers' gloves. */
const LOOKS: { readonly [k in Exclude<LookId, PassId | AwardLookId>]: Look } = {
  squadginger: { name: 'Gingerbread Squad', price: 6500, blurb: 'Your whole team baked fresh, icing and buttons on every one.' },
  squadrobot: { name: 'Robot Squad', price: 6500, blurb: 'Eleven robots with glowing eyes. No two are the same.' },
  squadastro: { name: 'Astronaut Squad', price: 7000, blurb: 'Your whole team in space helmets and moon boots.' },
  squaddino: { name: 'Dino Squad', price: 7000, blurb: 'Eleven dinosaurs in your kit, snouts, spikes and all.' },
  squadshark: { name: 'Shark Squad', price: 7000, blurb: 'Eleven sharks with fins and teeth. Swim at them.' },
  squadgold: { name: 'Golden Squad', price: 7500, blurb: 'Your whole team as living gold statues that catch the light.' },
  squadninja: { name: 'Ninja Squad', price: 6500, blurb: 'Eleven masked ninjas with swords on their backs. One is a fox, one is a cat.' },
  squadpanda: { name: 'Panda Squad', price: 6500, blurb: 'Eleven round pandas with full bellies. One is red, one is fast asleep.' },
  squadknight: { name: 'Knight Squad', price: 7000, blurb: 'Shining armour, giant plumes and your number on every shield.' },
  squadpirate: { name: 'Pirate Squad', price: 7000, blurb: 'Beards, hooks and parrots, and the biggest hat of all for your captain.' },
  squadalien: { name: 'Alien Squad', price: 7500, blurb: 'One eye, three eyes, glowing antennae. Your keeper has six arms.' },
  squadskeleton: { name: 'Skeleton Squad', price: 7500, blurb: 'Eleven cheerful skeletons whose bones light up at night.' },
  bun: { name: 'Top Bun', price: 350, blurb: 'Your captain ties it all up on top.' },
  tips: { name: 'Frosted Tips', price: 450, blurb: 'Spiky hair with icy dyed tips.' },
  mohawk: { name: 'Mohawk', price: 600, blurb: 'A tall red mohawk. Everyone sees you coming.' },
  afro: { name: 'Big Afro', price: 750, blurb: 'The biggest hair on the pitch.' },
  spikes: { name: 'Super Spikes', price: 1600, blurb: 'Golden spiky hair that shines in the light.' },
  flamehair: { name: 'Flame Hair', price: 2600, blurb: 'Hair made of fire. It glows at night.' },
  headband: { name: 'Headband', price: 300, blurb: 'A neon headband with tails that flap as you run.' },
  sweatband: { name: 'Sweatbands', price: 400, blurb: 'Retro striped head and wrist bands.' },
  halo: { name: 'Halo', price: 2000, blurb: 'A glowing golden ring floats over your head.' },
  icecrown: { name: 'Ice Crown', price: 2400, blurb: 'A crown of ice crystals that shimmers.' },
  icecreamhat: { name: 'Ice Cream Hat', price: 1800, blurb: 'Someone dropped a cone on your captain\'s head.' },
  dinohood: { name: 'Dino Hood', price: 2200, blurb: 'A dinosaur hood with teeth, eyes and spikes.' },
  diverhelm: { name: 'Diving Helmet', price: 2800, blurb: 'An old brass diving helmet with a round window.' },
  crown: { name: 'Crown', price: 6000, blurb: 'A gold crown set with gems. Royalty.' },
  armband: { name: 'Captain Armband', price: 250, blurb: 'The classic C on your captain\'s arm.' },
  armrainbow: { name: 'Rainbow Armband', price: 650, blurb: 'Every colour on your captain\'s arm.' },
  armgold: { name: 'Gold Armband', price: 1400, blurb: 'A gold armband that catches the light.' },
  bootneon: { name: 'Neon Boots', price: 500, blurb: 'Hot pink and cyan boots for the whole team.' },
  bootgold: { name: 'Gold Boots', price: 2400, blurb: 'Shining gold boots for the whole team.' },
  bootlight: { name: 'Light Up Boots', price: 4800, blurb: 'Boots that glow and flash with every step.' },
  glovepro: { name: 'Pro Gloves', price: 300, blurb: 'Big white and black keeper gloves.' },
  glovefire: { name: 'Fire Gloves', price: 800, blurb: 'Keeper gloves with flames on the palms.' },
  glovegold: { name: 'Gold Gloves', price: 1800, blurb: 'Golden gloves for a golden keeper.' },
  shades: { name: 'Shades', price: 500, blurb: 'Cool black shades go on to celebrate.' },
  shadestar: { name: 'Star Shades', price: 900, blurb: 'Pink star glasses for the party.' },
  shadegold: { name: 'Gold Shades', price: 1500, blurb: 'Mirrored gold shades for every goal.' },
};

/** STADIUM STYLE (render/stadiumStyle.ts): your home ground dressed up, every home match. */
const DECOR: { readonly [k in Exclude<DecorId, PassDecorId | AwardDecorId>]: Look } = {
  mowchecks: { name: 'Mown Checks', price: 300, blurb: 'The lawn mown in a big chessboard.' },
  mowdiag: { name: 'Diagonal Stripes', price: 450, blurb: 'Sharp diagonal mowing stripes.' },
  mowcircle: { name: 'Mown Circles', price: 800, blurb: 'Rings mown out from the centre spot.' },
  mowcrest: { name: 'Centre Crest', price: 1500, blurb: 'Your own crest mown into the centre circle.' },
  netclub: { name: 'Club Nets', price: 300, blurb: 'Goal nets striped in your club colours.' },
  nethex: { name: 'Hex Nets', price: 600, blurb: 'Honeycomb nets like the big stadiums.' },
  netrainbow: { name: 'Rainbow Nets', price: 900, blurb: 'Every goal hits a rainbow.' },
  netglow: { name: 'Neon Nets', price: 2000, blurb: 'Nets that glow under the floodlights.' },
  flagclub: { name: 'Club Flags', price: 250, blurb: 'Corner flags in your club colours.' },
  flagcheck: { name: 'Chequered Flags', price: 400, blurb: 'Racing chequered corner flags.' },
  flagfire: { name: 'Flame Flags', price: 700, blurb: 'Corner flags that flicker like fire.' },
  flagcandy: { name: 'Lollipop Flags', price: 900, blurb: 'Giant swirly lollipops on every corner.' },
  seatname: { name: 'Name In The Seats', price: 1200, blurb: 'Your club\'s name spelt out in the seats.' },
  tifoflags: { name: 'Flag Wave', price: 600, blurb: 'Fans wave your colours and a giant flag surfs over the home end.' },
  tifobig: { name: 'Giant Tifo', price: 1800, blurb: 'A giant banner of your crest, and a card mosaic in the top tier.' },
  kickconfetti: { name: 'Confetti Cannons', price: 600, blurb: 'Confetti cannons at kick off and behind the goal when you score.' },
  kickfire: { name: 'Fireworks Show', price: 2000, blurb: 'Fireworks off the roof at kick off, on your goals and when you win.' },
  kickpyro: { name: 'Pyro Show', price: 4500, blurb: 'Flame jets behind the boards, and a ring of fire round the goal when you score.' },
  lightclub: { name: 'Club Floodlights', price: 700, blurb: 'An LED strip round the pitch and searchlights in your colours.' },
  lightshow: { name: 'Light Show', price: 2500, blurb: 'Spotlights sweep the stands in every colour, and GOAL on the big screen.' },
  mascotbear: { name: 'Bear Mascot', price: 1500, blurb: 'A big bear by your dugout who drums for the crowd.' },
  mascotrobot: { name: 'Robo Mascot', price: 2500, blurb: 'A robot by your dugout that does the robot when you score.' },
  mascotdino: { name: 'Dino Mascot', price: 2800, blurb: 'A baby T Rex by your dugout who stomps and roars when you score.' },
  mascotshark: { name: 'Shark Mascot', price: 2900, blurb: 'A shark on two legs who snaps along to the crowd.' },
  mascotdragon: { name: 'Dragon Mascot', price: 5000, blurb: 'A dragon by your dugout that breathes fire into the air.' },
  // (WORLDS, render/worlds.ts: everything outside the pitch, at every home match.)
  worldmoon: { name: 'Moon Base', price: 9000, blurb: 'Play on the moon with Earth in the sky, and a rocket that launches when you score.' },
  worldreef: { name: 'Under The Sea', price: 9000, blurb: 'Play on the sea floor with a sunken ship, and a giant whale that leaps over the stand when you score.' },
  worldcandy: { name: 'Candy Land', price: 8500, blurb: 'Gingerbread houses, a chocolate river, and giant gummy bears that jump when you score.' },
  worlddino: { name: 'Lost Island', price: 9500, blurb: 'Long necks walk past the stand, and the volcano erupts when you score.' },
  worldcastle: { name: 'Castle Kingdom', price: 8500, blurb: 'Your own castle in club colours, with a dragon that wakes and flies a lap when you score.' },
  worldneon: { name: 'Neon City', price: 9000, blurb: 'Flying cars, giant screens with your crest, and fireworks between the towers when you score.' },
  // (WALKOUTS, render/walkouts.ts.)
  kickparachute: { name: 'Parachute Drop', price: 4500, blurb: 'Your team float down on parachutes in your colours and land in line.' },
  kickjets: { name: 'Jet Flyover', price: 4500, blurb: 'Five jets roar over your team and paint the sky in your colours.' },
  kickdragon: { name: 'Dragon Flyover', price: 5500, blurb: 'A dragon breathes a ring of fire and your team walk out through it.' },
  // (GOAL SONGS, audio/goalSongs.ts: every goal of yours, home or away, with the crowd joining in.)
  songtrumpet: { name: 'Trumpet Fanfare', price: 1500, blurb: 'Trumpets and marching drums blast out at every goal you score, home or away.' },
  songchip: { name: '8 Bit Hero', price: 1500, blurb: 'You score and the stadium turns into an arcade. High score!' },
  songsamba: { name: 'Samba Party', price: 1800, blurb: 'Whistles, drums and a tune the whole crowd sings LA LA LA to.' },
  songrock: { name: 'Stadium Rock', price: 2000, blurb: 'Loud guitars, huge drums and thousands of fans singing OH.' },
  songdisco: { name: 'Disco Fever', price: 2000, blurb: 'Funky strings and a bouncing bass. The whole ground starts to dance.' },
  songdrop: { name: 'The Drop', price: 2500, blurb: 'The beat builds, goes quiet, then drops as you celebrate.' },
};

/** Event prizes (meta/winterCup.ts): earned by playing the event, never sold. */
const EVENT_LOOKS: { readonly [key: string]: { name: string; blurb: string } } = {
  'ball:winter': { name: 'Winter', blurb: 'Winter Cup prize: snow white with icy blue patches and a snowflake.' },
  'kit:winter': { name: 'Winter Kit', blurb: 'Winter Cup prize: snow white with ice blue snowflake trim.' },
};

/** Club Journey kits and looks by stable theme index, on top of the month's goal explosion and trail. */
const PASS_KIT_BLURB = [
  'A white knit with snowflakes and frosty trim.', 'Mud splatted all over. Proper football.', 'Pink blossom over spring white.',
  'Raindrops on stormy blue.', 'White and gold, with a trophy on the chest.', 'Beach stripes in sunset colours.',
  'A heat haze from red to gold.', 'A teal training bib over the shirt.', 'A cosy harvest plaid in gold and brown.',
  'Purple with lines that glow at night.', 'Embers and sparks that glow at night.', 'A festive knit, red and white.',
];
const PASS_LOOK: readonly { name: string; blurb: string }[] = [
  { name: 'Bobble Hat', blurb: 'A woolly hat with a big pom pom.' },
  { name: 'Mud Stompers', blurb: 'Brown boots with gold studs for the whole team.' },
  { name: 'Flower Crown', blurb: 'A ring of spring flowers.' },
  { name: 'Rainbow Shades', blurb: 'Rainbow glasses for every goal.' },
  { name: 'Trophy Armband', blurb: 'A gold armband with a little trophy.' },
  { name: 'Surf Shades', blurb: 'Orange mirrored shades for the party.' },
  { name: 'Sun Visor', blurb: 'A bright red visor for the heatwave.' },
  { name: 'Camp Gloves', blurb: 'Teal keeper gloves from training camp.' },
  { name: 'Harvest Curls', blurb: 'Big ginger curls for your captain.' },
  { name: 'Floodlight Boots', blurb: 'Purple boots that glow at night.' },
  { name: 'Sparkler Gloves', blurb: 'Keeper gloves that fizz and glow.' },
  { name: 'Winter Hat', blurb: 'A red festive hat with a white bobble.' },
];

/** What each month's Club Pass looks do (January first): its own goal explosion and trail, not a colourway. */
const PASS_BLURB: { readonly [k in 'goalfx' | 'trail']: readonly string[] } = {
  goalfx: [
    'A snow tornado spins up out of the goal.', 'A giant ball of mud splats the whole box.', 'Flowers burst up all over the box.',
    'Rain clouds roll in and it pours.', 'A giant trophy rises out of the goal.', 'A big wave crashes out of the net.',
    'A grinning sun rises over the goal.', 'Footballs pour out of the net.', 'A gust of autumn leaves and pumpkins.',
    'Searchlights sweep the night sky.', 'Catherine wheels spin on the posts.', 'A big present bursts open into gifts.',
  ],
  trail: [
    'A flurry of snowflakes whirls off you.', 'Muddy boot prints and flying mud.', 'Flowers spring up in your footsteps.',
    'Your own little rain cloud follows you.', 'Gold stars and ticker tape.', 'Every step splashes.',
    'Little suns spin up off you.', 'Training cones pop up in a slalom.', 'Autumn leaves kicked up behind you.',
    'A neon light line painted behind you.', 'A sparkler fizzing off you.', 'Tiny presents bounce out behind you.',
  ],
};

/** What each CLUB PASS AWARD is, in a line (meta/passAwards.ts names them): `cat:id`. */
const AWARD_BLURB: { readonly [key: string]: string } = {
  'kit:circuit': 'A circuit board, gold tracks and chips that glow at night.',
  'goalfx:ufo': 'A flying saucer beams up the ball and zooms away.',
  'celebration:bowling': 'Bowl it down the pitch and your mates go down like pins.',
  'ball:puffer': 'A spiky puffer fish, fins, eyes and all.',
  'trail:butterfly': 'Butterflies flutter up off your heels.',
  'decor:flagpinwheel': 'Corner flags that spin like windmills.',
  'goalfx:dominoes': 'A ring of giant dominoes topples round the box.',
  'look:propeller': 'A cap with a little propeller on top.',
  'kit:paintsplat': 'White, with paint splats and drips in every colour.',
  'trail:fireflies': 'Glowing fireflies drift and blink behind you.',
  'ball:ladybird': 'Red with black spots and a little head.',
  'decor:kickballoons': 'Hot air balloons in your colours lift off at kick off.',
  'goalfx:jackbox': 'A giant box springs open in the goal. Boing!',
  'look:jetboots': 'Boots with heel jets that flicker, for the whole team.',
  'kit:scales': 'Dragon scales with a sheen that shifts as you run.',
  'celebration:leapfrog': 'Your mates crouch in a line and you leap over every one.',
  'trail:helix': 'Two strands of light twist round each other behind you.',
  'ball:yarn': 'A ball of wool, loose ends and all.',
  'goalfx:planes': 'A flock of paper planes loops out of the net.',
  'decor:netweb': 'Goal nets woven like a giant spider web.',
  'kit:halftone': 'Comic book dots, big at the hem, tiny at the top.',
  'look:bearpaws': 'Furry keeper gloves with pink paw pads.',
  'ball:peppermint': 'A red and white swirl, like a giant mint.',
  'trail:rings': 'Puffy cloud rings roll off you as you run.',
  'goalfx:beanstalk': 'A giant beanstalk shoots up out of the goal.',
  'decor:mowwaves': 'The lawn mown in rolling waves.',
  'celebration:shoulders': 'Your mates lift you up on their shoulders.',
  'kit:argyle': 'Diamonds and fine crossed lines, smart as a jumper.',
  'look:cybervisor': 'A wraparound visor with a glowing scan line.',
  'trail:bees': 'A little swarm of bees buzzes after you.',
  'goalfx:whale': 'A giant whale leaps out behind the goal. Splash!',
  'ball:robo': 'Steel panels, rivets and one glowing eye.',
  'kit:patchwork': 'A quilt of patches, stitched together by hand.',
  'decor:lightfairy': 'Strings of fairy lights round the stands.',
  'look:pompadour': 'A huge swept up quiff for your captain.',
  'trail:feathers': 'Soft feathers float down behind you.',
  'goalfx:ghosts': 'Friendly little ghosts float out of the net.',
  'ball:monster': 'A fuzzy monster with big eyes and a grin.',
  'kit:topo': 'Contour lines like a hiking map.',
  'decor:tifobeach': 'Giant beach balls bounce round the home end.',
};

/** A CLUB PASS AWARD as a shop item (null: `id` is not one in `cat`). */
function awardItem(cat: ShopCat, id: string): ShopItem | null {
  const a = PASS_AWARDS.find((x) => x.cat === cat && x.id === id);
  if (!a) return null;
  const slot = cat === 'look' ? LOOK_SLOT_OF[id as LookId] : cat === 'decor' ? DECOR_SLOT_OF[id as DecorId] : undefined;
  return { cat, id, ...(slot ? { slot } : {}), name: a.name, price: 0, blurb: AWARD_BLURB[`${cat}:${id}`] ?? '', pass: true, award: true };
}

/** A Club Pass look of the season theme at index `m` (January 0): its goal explosion, trail, kit or player look. */
const passLook = (cat: 'goalfx' | 'trail' | 'kit' | 'look', m: number): Look => ({
  name: cat === 'look' ? PASS_LOOK[m].name : SEASON_THEMES[m].name,
  price: 0,
  blurb: `Signature collection: ${cat === 'kit' ? PASS_KIT_BLURB[m] : cat === 'look' ? PASS_LOOK[m].blurb : PASS_BLURB[cat][m]}`,
});
const isPass = (id: string): id is PassId => (PASS_IDS as readonly string[]).includes(id);

/** Shop order within a category: the free one, then cheapest first, the Club Pass looks last (by month). */
const byPrice = (list: ShopItem[]): ShopItem[] => list.sort((a, b) => (a.pass ? 1 : 0) - (b.pass ? 1 : 0) || a.price - b.price);

/** Slot order for the slot categories (the shop lists a slot's looks together, cheapest first). */
const LOOK_ORDER: readonly LookSlot[] = ['squad', 'hair', 'head', 'arm', 'boots', 'gloves', 'shades'];
const DECOR_ORDER: readonly DecorSlot[] = ['world', 'pitch', 'net', 'flags', 'seats', 'tifo', 'kickoff', 'song', 'lights', 'mascot'];
const bySlot = <S extends string>(order: readonly S[]) => (list: ShopItem[]): ShopItem[] =>
  list.sort((a, b) => (a.pass ? 1 : 0) - (b.pass ? 1 : 0) || order.indexOf(a.slot as S) - order.indexOf(b.slot as S) || a.price - b.price);

const ON_PORTAL = import.meta.env.VITE_PORTAL === 'crazygames' || import.meta.env.VITE_PORTAL === 'poki';
/** The phone apps' own looks: their three sets, the squad skins and the showpiece celebrations (tests hold this to PHONE_SETS below). */
export const PHONE_PARTS: readonly string[] = [
  'kit:candy', 'ball:donut', 'trail:sprinkles', 'goalfx:candyrain', 'look:icecreamhat', 'decor:flagcandy',
  'kit:dino', 'ball:dinoegg', 'trail:dinoprints', 'goalfx:trex', 'look:dinohood', 'decor:mascotdino',
  'look:squadginger', 'look:squadrobot', 'look:squadastro', 'look:squaddino', 'look:squadshark', 'look:squadgold',
  'look:squadknight', 'look:squadninja', 'look:squadpirate', 'look:squadpanda', 'look:squadalien', 'look:squadskeleton',
  'celebration:jetpack', 'celebration:djdrop', 'celebration:throne', 'celebration:trexride',
  'celebration:ufolift', 'celebration:racecar', 'celebration:cannon', 'celebration:rockstar', 'celebration:surfwave',
  'kit:deepsea', 'ball:pearl', 'trail:fishschool', 'goalfx:kraken', 'look:diverhelm', 'decor:mascotshark',
  'decor:worldmoon', 'decor:worldreef', 'decor:worldcandy', 'decor:worlddino', 'decor:worldcastle', 'decor:worldneon',
  'decor:kickparachute', 'decor:kickjets', 'decor:kickdragon',
  // (Goal songs.)
  'decor:songtrumpet', 'decor:songchip', 'decor:songsamba', 'decor:songrock', 'decor:songdisco', 'decor:songdrop',
];
/** The looks a build lists and sells. */
export const soldHere = (all: readonly ShopItem[], portal: boolean): readonly ShopItem[] =>
  portal ? all.filter((it) => !PHONE_PARTS.includes(`${it.cat}:${it.id}`)) : all;

/** Every look there is, whatever this build sells: a save may wear one from another build. */
const EVERY_ITEM: readonly ShopItem[] = [
  ...CELEBRATION_IDS.map((id): ShopItem => ({
    cat: 'celebration', id, name: CELEBRATION_NAMES[id].replace(/-/g, ' '), price: CELEB_PRICE[id], level: CELEBRATION_LEVEL[id], blurb: CELEB_BLURB[id],
  })),
  ...byPrice(SHOP_CELEBRATION_IDS.map((id): ShopItem => ({ cat: 'celebration', id, ...SHOP_CELEB[id] }))),
  ...AWARD_CELEBRATION_IDS.map((id) => awardItem('celebration', id)!),
  ...byPrice([
    ...BALL_SKIN_IDS.map((id): ShopItem => ({
      cat: 'ball', id, name: BALL_SKIN_NAMES[id], price: BALL_PRICE[id], level: BALL_SKIN_LEVEL[id], blurb: BALL_BLURB[id],
    })),
    ...SHOP_BALL_IDS.map((id): ShopItem => ({ cat: 'ball', id, ...SHOP_BALL[id] })),
  ]),
  ...byPrice(GOAL_FX_IDS.map((id): ShopItem => awardItem('goalfx', id)
    ?? (isPass(id) ? { cat: 'goalfx', id, ...passLook('goalfx', PASS_IDS.indexOf(id)), pass: true } : { cat: 'goalfx', id, ...GOAL_FX[id as keyof typeof GOAL_FX] }))),
  ...byPrice(TRAIL_IDS.map((id): ShopItem => awardItem('trail', id)
    ?? (isPass(id) ? { cat: 'trail', id, ...passLook('trail', PASS_IDS.indexOf(id)), pass: true } : { cat: 'trail', id, ...TRAILS[id as keyof typeof TRAILS] }))),
  ...byPrice(EVENT_BALL_IDS.map((id): ShopItem => ({ cat: 'ball', id, ...EVENT_LOOKS[`ball:${id}`], price: 0, pass: true, event: 'WINTER CUP' }))),
  ...AWARD_BALL_IDS.map((id) => awardItem('ball', id)!),
  ...byPrice(KIT_IDS.map((id): ShopItem => awardItem('kit', id) ?? (isPass(id) ? { cat: 'kit', id, ...passLook('kit', PASS_IDS.indexOf(id)), pass: true }
    : id === 'winter' ? { cat: 'kit', id, ...EVENT_LOOKS['kit:winter'], price: 0, pass: true, event: 'WINTER CUP' } : { cat: 'kit', id, ...KITS[id as keyof typeof KITS] }))),
  ...bySlot(LOOK_ORDER)(LOOK_IDS.map((id): ShopItem => awardItem('look', id) ?? ({
    cat: 'look', id, slot: LOOK_SLOT_OF[id], ...(isPass(id) ? { ...passLook('look', PASS_IDS.indexOf(id)), pass: true as const } : LOOKS[id as keyof typeof LOOKS]),
  }))),
  ...bySlot(DECOR_ORDER)(DECOR_IDS.map((id): ShopItem => {
    const award = awardItem('decor', id);
    if (award) return award;
    const signature = /^(net|kick)pass(\d{2})$/.exec(id);
    if (signature) {
      const theme = SEASON_THEMES[Number(signature[2]) - 1].name;
      return { cat: 'decor', id, slot: DECOR_SLOT_OF[id], price: 0, pass: true,
        name: `${theme} ${signature[1] === 'net' ? 'Signature Nets' : 'Star Ceremony'}`,
        blurb: signature[1] === 'net' ? 'Signature collection: luminous diamond weave in the theme colours, around both goals.'
          : 'Signature collection: a constellation assembles over the stand at walkout, scoring and victory. Yours for good.' };
    }
    return { cat: 'decor', id, slot: DECOR_SLOT_OF[id], ...DECOR[id as Exclude<DecorId, PassDecorId | AwardDecorId>] };
  })),
].map((it) => (it.price === 0 ? { ...it, level: undefined } : it));
const ITEMS: readonly ShopItem[] = soldHere(EVERY_ITEM, ON_PORTAL);

/** The Club Journey looks of receipt `id` (legacy "2026-10" or "journey-10"): its goal explosion, trail, premium kit and player look. */
export function seasonPassItems(id: string): { goalfx: ShopItem; trail: ShopItem; kit: ShopItem; look: ShopItem; nets: ShopItem; entrance: ShopItem } {
  const theme = passItemId(id);
  return {
    goalfx: shopItem('goalfx', theme)!, trail: shopItem('trail', theme)!, kit: shopItem('kit', theme)!, look: shopItem('look', theme)!,
    nets: shopItem('decor', `net${theme}`)!, entrance: shopItem('decor', `kick${theme}`)!,
  };
}

// ------------------------------------------------------------------ rarity (status: shown on every tile)

export type ItemTier = 'common' | 'rare' | 'epic' | 'legendary' | 'season' | 'event' | 'award';
export const ITEM_TIER_NAMES: { readonly [k in ItemTier]: string } = {
  common: 'COMMON', rare: 'RARE', epic: 'EPIC', legendary: 'LEGENDARY', season: 'CLUB PASS', event: 'WINTER CUP', award: 'PASS AWARD',
};

/** An item's rarity, by price (the free starters are common); Club Pass looks, event prizes and pass awards are their own tiers. */
export function itemTier(it: Pick<ShopItem, 'price' | 'pass' | 'event' | 'award'>): ItemTier {
  if (it.award) return 'award';
  if (it.event) return 'event';
  if (it.pass) return 'season';
  return it.price >= 3000 ? 'legendary' : it.price >= 1000 ? 'epic' : it.price >= 500 ? 'rare' : 'common';
}

/** Every item in a category (all of them without one), in shop order (cheapest first after the free one). */
export function shopItems(cat?: ShopCat): readonly ShopItem[] {
  return cat ? ITEMS.filter((it) => it.cat === cat) : ITEMS;
}

export function shopItem(cat: ShopCat, id: string): ShopItem | undefined {
  return EVERY_ITEM.find((it) => it.cat === cat && it.id === id);
}

/** The key an item is stored under in ShopState.owned / seen (and the unlock ladder's: 'ball:retro'). */
export const itemKey = (cat: ShopCat, id: string): string => `${cat}:${id}`;

/** What each category is, in a line ("NOW IN REACH: BACKFLIP goal celebration"). */
export const CAT_LABEL: { readonly [k in ShopCat]: string } = {
  celebration: 'goal celebration', ball: 'ball look', goalfx: 'goal explosion', trail: 'sprint trail', kit: 'premium kit', look: 'player look',
  decor: 'stadium style',
};

/** What each slot is, in a word or two (the shop's slot chips and the detail line). */
export const SLOT_LABEL: { readonly [k in LookSlot | DecorSlot]: string } = {
  squad: 'squad skin', hair: 'hair', head: 'headgear', arm: 'armband', boots: 'boots', gloves: 'keeper gloves', shades: 'shades',
  world: 'world', pitch: 'pitch', net: 'nets', flags: 'corner flags', seats: 'seats', tifo: 'crowd', kickoff: 'shows', song: 'goal song', lights: 'floodlights', mascot: 'mascot',
};

/** Who wears a player look in a match (the detail pane says so in a line). */
export const LOOK_WHO: { readonly [k in LookSlot]: string } = {
  squad: 'YOUR WHOLE TEAM, KEEPER AND ALL', hair: 'YOUR CAPTAIN', head: 'YOUR CAPTAIN AND THE MAN YOU CONTROL', arm: 'YOUR CAPTAIN', boots: 'THE WHOLE TEAM', gloves: 'YOUR KEEPERS',
  shades: 'EVERYONE WHO CELEBRATES',
};

/**
 * The item everyone owns from the start in each category (what "nothing equipped" means). The slot categories have
 * none: an empty slot simply wears nothing extra.
 */
export const DEFAULT_ID: { readonly [k in ShopCat]: string } = { celebration: 'classic', ball: 'classic', goalfx: 'club', trail: 'white', kit: 'club', look: '', decor: '' };

/** Which Settings field each one-of-a-kind category equips into (the slot categories go by slot: see equipItem). */
const SETTING: { readonly [k in Exclude<ShopCat, SlotCat>]: 'celebration' | 'ballSkin' | 'goalFx' | 'trail' | 'kit' } = {
  celebration: 'celebration', ball: 'ballSkin', goalfx: 'goalFx', trail: 'trail', kit: 'kit',
};

/** The slot map a slot category equips into (Settings.looks / Settings.decor), made whole first. */
function slotMap(save: Pick<SaveData, 'settings'>, cat: SlotCat): { [slot: string]: string | undefined } {
  if (cat === 'look') return (save.settings.looks ??= {}) as { [slot: string]: string | undefined };
  return (save.settings.decor ??= {}) as { [slot: string]: string | undefined };
}

// ------------------------------------------------------------------ owning, buying, equipping

/** The save's shop state, made whole in place first if it isn't (a save from any path: storage, a file, the cloud). */
export function shopOf(save: Pick<SaveData, 'shop'>): ShopState {
  const s = save.shop;
  if (!s || !Array.isArray(s.owned) || !Array.isArray(s.seen) || typeof s.freePack !== 'string' || !Number.isFinite(s.packs) || s.pending === undefined) {
    save.shop = normalizeShop(s);
  }
  return save.shop!;
}

/** The save's store-purchase state, made whole in place first if it isn't (like shopOf). */
export function iapOf(save: Pick<SaveData, 'iap'>): IapState {
  const s = save.iap;
  if (!s || !Array.isArray(s.owned) || !Array.isArray(s.applied) || !s.freeAds || typeof s.freeAds.day !== 'string' || !Number.isFinite(s.freeAds.count)) {
    save.iap = normalizeIap(s);
  }
  return save.iap!;
}

/** Whole coins in the wallet (a damaged number counts as none). */
function wallet(save: Pick<SaveData, 'coins'>): number {
  return Number.isFinite(save.coins) ? Math.max(0, Math.floor(save.coins)) : 0;
}

/** Bought in the shop (not counting level unlocks or the free items). */
export function bought(save: Pick<SaveData, 'shop'>, cat: ShopCat, id: string): boolean {
  return shopOf(save).owned.includes(itemKey(cat, id));
}

/** Yours to equip: free from the start, earned by level (the ladder) or bought. */
export function owns(save: Pick<SaveData, 'shop' | 'progress'>, cat: ShopCat, id: string): boolean {
  const it = shopItem(cat, id);
  if (!it) return false;
  // (A Club Pass look is free of coins but never a starter: owned only once its pass track hands it over.)
  if (it.pass) return bought(save, cat, id);
  if (it.price === 0) return true;
  if (it.level !== undefined && levelOf(save.progress.xp).level >= it.level) return true;
  return bought(save, cat, id);
}

// ------------------------------------------------------------------ today's deal

/** Today's deal: one look a day at this much off (honest: it rotates daily, and every look comes round again). */
export const DEAL_OFF = 25;

/**
 * Today's deal for this save on local `day`: a look it doesn't own yet (never a Club Pass one), at DEAL_OFF % off.
 * Picked once per day and kept in the save, so buying it (or anything else) doesn't swap it for another; null when
 * there is nothing left to sell.
 */
export function dailyDeal(save: Pick<SaveData, 'shop' | 'progress'>, day: string): { item: ShopItem; price: number } | null {
  const shop = shopOf(save);
  if (shop.deal?.day !== day) {
    const pool = ITEMS.filter((it) => it.price > 0 && !it.pass && !owns(save, it.cat, it.id));
    const pick = pool.length ? pool[hashString(`deal|${day}`) % pool.length] : null;
    shop.deal = pick ? { day, key: itemKey(pick.cat, pick.id) } : null;
  }
  if (!shop.deal) return null;
  const [cat, id] = shop.deal.key.split(':') as [ShopCat, string];
  const item = shopItem(cat, id);
  if (!item || item.pass || item.price <= 0) return null;
  return { item, price: Math.round((item.price * (100 - DEAL_OFF)) / 100 / 10) * 10 };
}

/**
 * The exact next deal, without changing the save. A gem-spend confirmation must show this item's name and coin
 * price before charging: a paid refresh buys a known discount, never an undisclosed draw. Null when none remain.
 */
export function nextDeal(save: Pick<SaveData, 'shop' | 'progress'>, day: string): { item: ShopItem; price: number } | null {
  // Preview on a copy: rendering a gem-spend confirmation must not advance or create today's saved deal.
  const preview = { progress: save.progress, shop: normalizeShop(save.shop) };
  const cur = dailyDeal(preview, day);
  const pool = ITEMS.filter((it) => it.price > 0 && !it.pass && !owns(preview, it.cat, it.id) && !(cur && it.cat === cur.item.cat && it.id === cur.item.id));
  if (!pool.length) return null;
  const pick = pool[hashString(`deal|${day}|again|${preview.shop.deal?.key ?? ''}`) % pool.length];
  return { item: pick, price: Math.round((pick.price * (100 - DEAL_OFF)) / 100 / 10) * 10 };
}

/** Replace today's deal with the exact item shown by `nextDeal`; null leaves it unchanged when none remains. */
export function rerollDeal(save: Pick<SaveData, 'shop' | 'progress'>, day: string): { item: ShopItem; price: number } | null {
  const next = nextDeal(save, day);
  if (!next) return null;
  shopOf(save).deal = { day, key: itemKey(next.item.cat, next.item.id) };
  return next;
}

/** What `it` costs on `day` (today's deal price for the deal look, else its price). */
export function priceOn(save: Pick<SaveData, 'shop' | 'progress'>, it: ShopItem, day?: string): number {
  if (!day) return it.price;
  const deal = dailyDeal(save, day);
  return deal && deal.item.cat === it.cat && deal.item.id === it.id ? deal.price : it.price;
}

// ------------------------------------------------------------------ sets (bundles) and the featured shelf

/**
 * THEMED SETS: a kit, a ball, a trail, a goal explosion, a celebration or player look and a stadium touch that belong
 * together, sold at BUNDLE_OFF % off what the parts cost on their own. Honest by construction: every part is also
 * sold alone at its shown price, the set's price is worked out from the parts you don't own yet (so COMPLETE THE SET
 * never charges for what you have), and there is no timer.
 */
export interface Bundle {
  id: string;
  name: string;
  blurb: string;
  /** Hero card colours (CSS hex): its background and its accent. */
  bg: string;
  accent: string;
  parts: readonly { cat: ShopCat; id: string }[];
}

export const BUNDLE_OFF = 40;

/**
 * PHONES ONLY: the sets made for the apps. A portal build (CrazyGames, Poki) neither sells nor names them, so its shop is
 * whole without them; everywhere else each part also costs coins, like any other look.
 */
export const PHONE_SETS: readonly string[] = ['candy', 'dino', 'deepsea', 'showstopper', 'castle', 'pirate', 'alien', 'rock'];

const ALL_BUNDLES: readonly Bundle[] = [
  {
    id: 'retro', name: 'Retro Set', blurb: 'Rad 80s kit, leather ball, toon trail, confetti, the robot and checks.', bg: '#2bb5a8', accent: '#ff5cb0',
    parts: [{ cat: 'kit', id: 'retro' }, { cat: 'ball', id: 'retro' }, { cat: 'trail', id: 'toon' }, { cat: 'goalfx', id: 'confetti' }, { cat: 'celebration', id: 'robot' }, { cat: 'decor', id: 'mowchecks' }],
  },
  {
    id: 'inferno', name: 'Inferno Set', blurb: 'Flame kit, magma ball, afterburner, flame jets, a backflip and fire flags.', bg: '#c4261a', accent: '#ffd23a',
    parts: [{ cat: 'kit', id: 'inferno' }, { cat: 'ball', id: 'blaze' }, { cat: 'trail', id: 'fire' }, { cat: 'goalfx', id: 'fire' }, { cat: 'celebration', id: 'backflip' }, { cat: 'decor', id: 'flagfire' }],
  },
  {
    id: 'iceking', name: 'Ice King Set', blurb: 'Frost kit, ice ball, ice trail, Frostbite, an ice crown and mown circles.', bg: '#2f7be8', accent: '#d6f3ff',
    parts: [{ cat: 'kit', id: 'iceking' }, { cat: 'ball', id: 'ice' }, { cat: 'trail', id: 'ice' }, { cat: 'goalfx', id: 'ice' }, { cat: 'look', id: 'icecrown' }, { cat: 'decor', id: 'mowcircle' }],
  },
  {
    id: 'neon', name: 'Neon Nights Set', blurb: 'Neon City round your ground, a team of robots, glow kit, neon ball, glitch trail, the disco and light up boots.', bg: '#3a1f7a', accent: '#3cf7ff',
    parts: [{ cat: 'look', id: 'squadrobot' }, { cat: 'kit', id: 'neonglow' }, { cat: 'ball', id: 'neon' }, { cat: 'trail', id: 'glitch' }, { cat: 'goalfx', id: 'neon' }, { cat: 'look', id: 'bootlight' }, { cat: 'decor', id: 'netglow' }, { cat: 'decor', id: 'worldneon' }],
  },
  {
    id: 'galaxy', name: 'Galaxy Set', blurb: 'Your ground on the Moon, a team of astronauts, starfield kit, planet ball, comet tail, the black hole and a halo.', bg: '#24124f', accent: '#ff5cf0',
    parts: [{ cat: 'look', id: 'squadastro' }, { cat: 'kit', id: 'galaxy' }, { cat: 'ball', id: 'planet' }, { cat: 'trail', id: 'comet' }, { cat: 'goalfx', id: 'galaxy' }, { cat: 'look', id: 'halo' }, { cat: 'decor', id: 'lightshow' }, { cat: 'decor', id: 'worldmoon' }],
  },
  {
    id: 'showstopper', name: 'Showstoppers', blurb: 'Four celebrations the whole ground will talk about.', bg: '#5a2fb0', accent: '#ffe08a',
    parts: [{ cat: 'celebration', id: 'trexride' }, { cat: 'celebration', id: 'throne' }, { cat: 'celebration', id: 'djdrop' }, { cat: 'celebration', id: 'jetpack' }],
  },
  {
    id: 'candy', name: 'Candy Set', blurb: 'Candy Land round your ground, a gingerbread team, swirly kit, a donut ball, sprinkles, candy rain and an ice cream hat.', bg: '#e0559a', accent: '#fff0c8',
    parts: [{ cat: 'look', id: 'squadginger' }, { cat: 'kit', id: 'candy' }, { cat: 'ball', id: 'donut' }, { cat: 'trail', id: 'sprinkles' }, { cat: 'goalfx', id: 'candyrain' }, { cat: 'look', id: 'icecreamhat' }, { cat: 'decor', id: 'flagcandy' }, { cat: 'decor', id: 'worldcandy' }],
  },
  {
    id: 'dino', name: 'Dino Set', blurb: 'A volcano island round your ground, a team of dinosaurs, scaly kit, an egg ball, giant prints, a T Rex and a mascot.', bg: '#7a4a1c', accent: '#ffd76a',
    parts: [{ cat: 'look', id: 'squaddino' }, { cat: 'kit', id: 'dino' }, { cat: 'ball', id: 'dinoegg' }, { cat: 'trail', id: 'dinoprints' }, { cat: 'goalfx', id: 'trex' }, { cat: 'look', id: 'dinohood' }, { cat: 'decor', id: 'mascotdino' }, { cat: 'decor', id: 'worlddino' }],
  },
  {
    id: 'deepsea', name: 'Deep Sea Set', blurb: 'Your ground on the sea bed, a team of sharks, glowing kit, a pearl ball, a shoal of fish, the kraken and a mascot.', bg: '#0f4a63', accent: '#7ff0e0',
    parts: [{ cat: 'look', id: 'squadshark' }, { cat: 'kit', id: 'deepsea' }, { cat: 'ball', id: 'pearl' }, { cat: 'trail', id: 'fishschool' }, { cat: 'goalfx', id: 'kraken' }, { cat: 'look', id: 'diverhelm' }, { cat: 'decor', id: 'mascotshark' }, { cat: 'decor', id: 'worldreef' }],
  },
  // (Nothing small in these: each part is a whole team, a whole world or a scene of its own.)
  {
    id: 'castle', name: 'Kingdom Set', blurb: 'A castle round your ground, a team of knights, a dragon walkout, the golden throne and a fanfare for every goal.', bg: '#5b6f8f', accent: '#ffe08a',
    parts: [{ cat: 'look', id: 'squadknight' }, { cat: 'decor', id: 'worldcastle' }, { cat: 'decor', id: 'kickdragon' }, { cat: 'celebration', id: 'throne' }, { cat: 'decor', id: 'songtrumpet' }],
  },
  {
    id: 'pirate', name: 'Pirate Set', blurb: 'A pirate crew, a human cannonball, surfing after a goal and a samba party.', bg: '#7a2f2a', accent: '#ffd76a',
    parts: [{ cat: 'look', id: 'squadpirate' }, { cat: 'celebration', id: 'cannon' }, { cat: 'celebration', id: 'surfwave' }, { cat: 'decor', id: 'songsamba' }],
  },
  {
    id: 'alien', name: 'Alien Set', blurb: 'A team from another planet, a flying saucer after a goal and an 8 bit goal song.', bg: '#2f6b4a', accent: '#c9ff8a',
    parts: [{ cat: 'look', id: 'squadalien' }, { cat: 'celebration', id: 'ufolift' }, { cat: 'decor', id: 'songchip' }],
  },
  {
    id: 'rock', name: 'Skeleton Rock Set', blurb: 'A skeleton band for a team, a rock concert after a goal and stadium rock.', bg: '#3a2f55', accent: '#ff8a5c',
    parts: [{ cat: 'look', id: 'squadskeleton' }, { cat: 'celebration', id: 'rockstar' }, { cat: 'decor', id: 'songrock' }],
  },
  {
    id: 'champion', name: 'Champion Set', blurb: 'A team of gold statues, gold foil kit, gold ball, golden boots, gold rush, the crown and fireworks.', bg: '#a8740c', accent: '#fff0b0',
    parts: [{ cat: 'look', id: 'squadgold' }, { cat: 'kit', id: 'goldfoil' }, { cat: 'ball', id: 'gold' }, { cat: 'trail', id: 'gold' }, { cat: 'goalfx', id: 'gold' }, { cat: 'look', id: 'crown' }, { cat: 'decor', id: 'kickfire' }],
  },
];
export const BUNDLES: readonly Bundle[] = forThisBuild(ALL_BUNDLES, ON_PORTAL);

/** The sets this build has. */
export function forThisBuild(all: readonly Bundle[], portal: boolean): readonly Bundle[] {
  // (A portal's own sets come without the squad skin the apps put in theirs.)
  return portal ? all.filter((b) => !PHONE_SETS.includes(b.id)).map((b) => ({ ...b, parts: b.parts.filter((p) => !PHONE_PARTS.includes(`${p.cat}:${p.id}`)) })) : all;
}

export function bundleOf(id: string): Bundle | undefined {
  return BUNDLES.find((b) => b.id === id);
}

/** A set's parts as shop items. */
export function bundleItems(b: Bundle): ShopItem[] {
  return b.parts.map((p) => shopItem(p.cat, p.id)).filter((x): x is ShopItem => !!x);
}

/** What the parts cost on their own (the struck-through number on the card). */
export function bundleValue(b: Bundle, items: readonly ShopItem[] = bundleItems(b)): number {
  return items.reduce((n, it) => n + it.price, 0);
}

/** The parts you don't own yet. */
export function bundleMissing(save: Pick<SaveData, 'shop' | 'progress'>, b: Bundle): ShopItem[] {
  return bundleItems(b).filter((it) => !owns(save, it.cat, it.id));
}

/** The set's price for this save: the missing parts at BUNDLE_OFF % off, down to a round 50 (0 = you own it all). */
export function bundlePrice(save: Pick<SaveData, 'shop' | 'progress'>, b: Bundle): number {
  const full = bundleValue(b, bundleMissing(save, b));
  return Math.floor((full * (100 - BUNDLE_OFF)) / 100 / 50) * 50;
}

export type BundleResult = { ok: true; bundle: Bundle; items: ShopItem[]; price: number; coins: number } | { ok: false; reason: 'unknown' | 'owned' | 'no-coins'; short: number };

/** Buy a set: what you don't own yet, at the set price. Owned for good; nothing is equipped (the shop does that). */
export function buyBundle(save: Pick<SaveData, 'shop' | 'progress' | 'coins'>, id: string): BundleResult {
  const b = bundleOf(id);
  if (!b) return { ok: false, reason: 'unknown', short: 0 };
  const missing = bundleMissing(save, b);
  if (!missing.length) return { ok: false, reason: 'owned', short: 0 };
  const price = bundlePrice(save, b);
  const coins = wallet(save);
  if (coins < price) return { ok: false, reason: 'no-coins', short: price - coins };
  save.coins = coins - price;
  for (const it of missing) grantItem(save, it.cat, it.id);
  return { ok: true, bundle: b, items: missing, price, coins: save.coins };
}

/** Sets you have started (some parts owned, not all), the closest to done first: COMPLETE THE SET. */
export function setsInProgress(save: Pick<SaveData, 'shop' | 'progress'>): { bundle: Bundle; owned: number; total: number; price: number }[] {
  return BUNDLES.map((b) => {
    const total = b.parts.length;
    const owned = total - bundleMissing(save, b).length;
    return { bundle: b, owned, total, price: bundlePrice(save, b) };
  }).filter((x) => x.owned > 0 && x.owned < x.total).sort((a, b) => b.owned / b.total - a.owned / a.total || a.price - b.price);
}

/** The Monday (YYYY-MM-DD) of the week `day` is in: the featured shelf changes on Mondays. */
export function weekOf(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(y || 2026, (m || 1) - 1, d || 1, 12);
  t.setDate(t.getDate() - ((t.getDay() + 6) % 7));
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

/**
 * This week's FEATURED shelf (the same for everyone, new every Monday): one set as the hero and four looks, a kit, a
 * player look, a stadium style and an effect. Honest rotation: everything on it is in its own tab all the time, at
 * the same price, so the shelf is a showcase, never a countdown.
 */
/** The cheapest look the featured shelf shows. */
export const FEATURED_MIN = 1200;
export function featuredShelf(day: string): { week: string; bundle: Bundle; items: ShopItem[] } {
  const week = weekOf(day);
  const h = hashString(`featured|${week}`);
  const pick = (list: readonly ShopItem[], salt: number) => list[(h >>> salt) % list.length];
  // (Something worth stopping for: the small change, an armband, a pair of plain gloves, stays on its own shelf.)
  const sold = (cat: ShopCat) => ITEMS.filter((it) => it.cat === cat && it.price >= FEATURED_MIN && !it.pass);
  const fx = [...sold('goalfx'), ...sold('trail')];
  return {
    week,
    bundle: BUNDLES[h % BUNDLES.length],
    items: [pick(sold('kit'), 3), pick(sold('look'), 7), pick(sold('decor'), 11), pick(fx, 15)],
  };
}

export type BuyResult = { ok: true; item: ShopItem; coins: number } | { ok: false; reason: 'unknown' | 'owned' | 'no-coins' | 'pass'; short: number };

/**
 * Buy an item: the price comes out of the wallet (never below zero: short of it, nothing changes and `short`
 * says by how much), it is owned for good and marked seen. Equipping is separate (equipItem). With `day`, today's
 * deal price applies to the deal look. Club Pass looks aren't for sale.
 */
export function buyItem(save: Pick<SaveData, 'shop' | 'progress' | 'coins'>, cat: ShopCat, id: string, day?: string): BuyResult {
  const it = shopItem(cat, id);
  if (!it) return { ok: false, reason: 'unknown', short: 0 };
  if (owns(save, cat, id)) return { ok: false, reason: 'owned', short: 0 };
  if (it.pass) return { ok: false, reason: 'pass', short: 0 };
  const price = priceOn(save, it, day);
  const coins = wallet(save);
  if (coins < price) return { ok: false, reason: 'no-coins', short: price - coins };
  save.coins = coins - price;
  const shop = shopOf(save);
  const key = itemKey(cat, id);
  shop.owned.push(key);
  if (!shop.seen.includes(key)) shop.seen.push(key);
  return { ok: true, item: it, coins: save.coins };
}

/** Coins into the wallet (never a negative or damaged amount); the new total. */
export function creditCoins(save: Pick<SaveData, 'coins'>, amount: number): number {
  save.coins = wallet(save) + (Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0);
  return save.coins;
}

/**
 * An item handed over without coins (a store purchase's bundle, e.g. the Starter Pack's Gold ball): owned for
 * good and marked seen. False, and nothing changes, when it is already in the bought list or isn't an item.
 */
export function grantItem(save: Pick<SaveData, 'shop'>, cat: ShopCat, id: string): boolean {
  if (!shopItem(cat, id)) return false;
  const shop = shopOf(save);
  const key = itemKey(cat, id);
  if (shop.owned.includes(key)) return false;
  shop.owned.push(key);
  if (!shop.seen.includes(key)) shop.seen.push(key);
  return true;
}

/**
 * Put an owned item on (into Settings, where the match reads it): a player look or stadium style goes into its
 * slot, replacing what was there. False, and nothing changes, when it isn't yours.
 */
export function equipItem(save: Pick<SaveData, 'shop' | 'progress' | 'settings'>, cat: ShopCat, id: string): boolean {
  if (!owns(save, cat, id)) return false;
  if (isSlotCat(cat)) {
    const it = shopItem(cat, id)!;
    slotMap(save, cat)[it.slot!] = id;
    return true;
  }
  save.settings[SETTING[cat]] = id;
  return true;
}

/** The save as it would be with `it` owned and on: a look lent for one match (TRY TODAY). Nothing in `save` changes. */
export function lent<S extends Pick<SaveData, 'shop' | 'progress' | 'settings'>>(save: S, it: Pick<ShopItem, 'cat' | 'id'>): S {
  const copy = { ...save, shop: { ...shopOf(save), owned: [...shopOf(save).owned], seen: [...shopOf(save).seen] }, settings: { ...save.settings, looks: { ...save.settings.looks }, decor: { ...save.settings.decor } } };
  grantItem(copy, it.cat, it.id);
  equipItem(copy, it.cat, it.id);
  return copy;
}

/** Take a player look or stadium style off (its slot goes empty). False when it wasn't on. */
export function unequipItem(save: Pick<SaveData, 'settings'>, cat: ShopCat, id: string): boolean {
  if (!isSlotCat(cat)) return false;
  const it = shopItem(cat, id);
  const map = slotMap(save, cat);
  if (!it?.slot || map[it.slot] !== id) return false;
  delete map[it.slot];
  return true;
}

/** What is on in a category: the Settings choice while it is still yours, else the free default ('' for a slot category). */
export function equippedId(save: Pick<SaveData, 'shop' | 'progress' | 'settings'>, cat: ShopCat): string {
  if (isSlotCat(cat)) return '';
  const id = save.settings[SETTING[cat]];
  return id && owns(save, cat, id) ? id : DEFAULT_ID[cat];
}

/** What is worn in one slot of a slot category ('' = nothing), while it is still yours. */
export function equippedIn(save: Pick<SaveData, 'shop' | 'progress' | 'settings'>, cat: SlotCat, slot: string): string {
  const id = slotMap(save, cat)[slot];
  return id && owns(save, cat, id) ? id : '';
}

/** Is this item on (equipped in its category, or worn in its slot)? */
export function isEquipped(save: Pick<SaveData, 'shop' | 'progress' | 'settings'>, cat: ShopCat, id: string): boolean {
  if (isSlotCat(cat)) {
    const it = shopItem(cat, id);
    return !!it?.slot && equippedIn(save, cat, it.slot) === id;
  }
  return equippedId(save, cat) === id;
}

/** Everything worn in a slot category, slot by slot (owned only): what the match reads (meta/style.ts). */
export function equippedSlots(save: Pick<SaveData, 'shop' | 'progress' | 'settings'>, cat: SlotCat): { [slot: string]: string } {
  const out: { [slot: string]: string } = {};
  for (const [slot, id] of Object.entries(slotMap(save, cat))) if (id && owns(save, cat, id)) out[slot] = id;
  return out;
}

// ------------------------------------------------------------------ nudges (sparing: see newInShop / inReach)

/** Items you don't own yet that the wallet covers, dearest first. */
export function affordable(save: Pick<SaveData, 'shop' | 'progress' | 'coins'>): ShopItem[] {
  const coins = wallet(save);
  return ITEMS.filter((it) => it.price > 0 && it.price <= coins && !owns(save, it.cat, it.id)).sort((a, b) => b.price - a.price);
}

/** The next free scout pack waits for a later local day; a backward clock never reopens a claimed day. */
export function freePackReady(save: Pick<SaveData, 'shop'>, day: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && day > shopOf(save).freePack;
}

/**
 * The count on the menu's SHOP button: affordable items the shop hasn't shown you since they became affordable,
 * plus the free pack when it is waiting. 0 = no badge.
 */
export function newInShop(save: Pick<SaveData, 'shop' | 'progress' | 'coins'>, day: string): number {
  const seen = shopOf(save).seen;
  return affordable(save).filter((it) => !seen.includes(itemKey(it.cat, it.id))).length + (freePackReady(save, day) ? 1 : 0);
}

/** The shop showed a category: what you could buy there (or own) is no longer NEW. */
export function markSeen(save: Pick<SaveData, 'shop' | 'progress' | 'coins'>, cat: ShopCat): void {
  const shop = shopOf(save);
  const coins = wallet(save);
  for (const it of shopItems(cat)) {
    const key = itemKey(it.cat, it.id);
    if ((it.price <= coins || owns(save, it.cat, it.id)) && !shop.seen.includes(key)) shop.seen.push(key);
  }
}

/**
 * The dearest item this match's coins brought into reach (`before` < its price <= `after`), for one line at full
 * time; null when nothing crossed the line (so it shows only when there is news).
 */
export function inReach(save: Pick<SaveData, 'shop' | 'progress'>, before: number, after: number): ShopItem | null {
  const hit = ITEMS.filter((it) => it.price > before && it.price <= after && !owns(save, it.cat, it.id)).sort((a, b) => b.price - a.price);
  return hit[0] ?? null;
}

// ------------------------------------------------------------------ free coins (rewarded ads, web portals)

/** Coins a watched rewarded ad pays in the shop's FREE COINS card, and how many a local day can be watched. */
export const FREE_AD_COINS = 75;
/** The same ad in the phone apps, at the top of the leagues. */
export const FREE_AD_COINS_TOP = 200;

/** A watched ad's coins in the phone apps: more in every division up, as a match's pay is (75 in the lowest to 200). */
export function freeAdCoins(division: number): number {
  const up = Math.max(0, Math.min(1, (BOTTOM_DIVISION - division) / (BOTTOM_DIVISION - 1)));
  return Math.round((FREE_AD_COINS + (FREE_AD_COINS_TOP - FREE_AD_COINS) * up) / 5) * 5;
}
export const FREE_AD_DAILY_CAP = 5;

/** Free-coin ads still open today. Only a later day resets the cap; old dates grant nothing. */
export function freeAdsLeft(save: Pick<SaveData, 'iap'>, day: string): number {
  const f = iapOf(save).freeAds;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < f.day) return 0;
  return f.day === day ? Math.max(0, FREE_AD_DAILY_CAP - f.count) : FREE_AD_DAILY_CAP;
}

export type FreeAdResult = { ok: true; coins: number; left: number } | { ok: false; reason: 'cap' };

/**
 * One watched ad's coins into the wallet, counted against today's cap. Call it only once the ad was watched
 * through (platform/ads.ts rewarded() resolved true); a sixth ad in a day pays nothing.
 */
export function claimFreeAd(save: Pick<SaveData, 'iap' | 'coins'>, day: string, pay: number = FREE_AD_COINS): FreeAdResult {
  if (freeAdsLeft(save, day) <= 0) return { ok: false, reason: 'cap' };
  const f = iapOf(save).freeAds;
  if (day > f.day) {
    f.day = day;
    f.count = 0;
  }
  f.count++;
  return { ok: true, coins: creditCoins(save, pay), left: FREE_AD_DAILY_CAP - f.count };
}

// ------------------------------------------------------------------ scout packs

export type PackKind = 'scout' | 'elite';

/**
 * What each pack costs in Scout Tickets (the legacy storage field is core/save.ts ShopState.tokens). Earned only, one for every daily
 * challenge done, and never sold: coins (which the app's store sells) can't buy a random card. Apple and PEGI
 * treat paid random items as loot boxes (age ratings, and bans for minors in some countries): this keeps the game
 * random cards separate from paid currency, while the free daily pack and the transfer market's chosen signings stay as they were.
 */
export const PACK_TOKENS: { readonly [k in PackKind]: number } = { scout: 1, elite: 3 };

/** Scout Tickets in hand; the internal field/function name stays stable for older saves. */
export function scoutTokens(save: Pick<SaveData, 'shop'>): number {
  return shopOf(save).tokens;
}

/** Add earned Scout Tickets (a daily challenge done); the new count. */
export function earnTokens(save: Pick<SaveData, 'shop'>, n: number): number {
  const shop = shopOf(save);
  shop.tokens = Math.min(999, shop.tokens + Math.max(0, Math.floor(Number.isFinite(n) ? n : 0)));
  return shop.tokens;
}
export type Rarity = 'common' | 'rare' | 'epic' | 'legend';
export const RARITIES: readonly Rarity[] = ['common', 'rare', 'epic', 'legend'];
/** Scout Tickets reward squad building; a newly drawn card has a small resale credit until six league starts. */
export const SCOUT_RESALE: Readonly<Record<Rarity, number>> = { common: 75, rare: 100, epic: 150, legend: 250 };

/** The packs on sale: base price (for a club rated PACK_BASE) and the odds of each rarity, in %, as shown. */
export const PACKS: { readonly [k in PackKind]: { name: string; price: number; odds: readonly [number, number, number, number] } } = {
  scout: { name: 'SCOUT PACK', price: 350, odds: [62, 28, 8, 2] },
  elite: { name: 'ELITE PACK', price: 1200, odds: [0, 55, 35, 10] },
};

/** A card's overall against the level it is drawn at (packLevel), by rarity (inclusive): a common is squad depth, a legend a star. */
export const RARITY_OVR: { readonly [k in Rarity]: readonly [number, number] } = {
  common: [-3, 1], rare: [2, 5], epic: [6, 10], legend: [11, 16],
};
export const PACK_OVR_CAP = 95;
/**
 * The level a card is drawn at (economy v8, 16 October 2026): the DIVISION's, not the club's own eleven.
 * BEFORE: `base` was the club's own XI average, so every card that started lifted the next one: four free cards a
 * day kept the model's regular player 7 to 20 OVR over his division's par and he spent 0 coins on players in 180
 * days (docs/ECONOMY.md, 15 October 2026, check squad-sink).
 * AFTER: the division's level (career.ts divisionLevel: 34 in the Park League, 88 in the Elite League) plus PACK_LIFT.
 * A division's average eleven plays 5 over its level (divisionPar), so with the rarity ranges above a common is 8 to
 * 4 under par (squad depth), a rare 3 under to par (a starter for a side that has just come up), an epic 1 to 5 over
 * (a little over) and a legend 6 to 11 over (a star: one division up, never two). On cards alone the model's manager
 * now sits 0 to 4 over par instead of 7 to 20: cards keep a club at its level; the market and training get it ahead.
 * PACK_LIFT is the one number to move if cards should be worth more or less (each point is a point of every card).
 */
export const PACK_LIFT = 0;
/**
 * A new club still finds its feet on its scouts: while its division's level is under this, a card is drawn against
 * the club's own eleven as before, counted up to this rating and no further. It is the old PACK_BASE (the rating "a
 * new club's base prices hold up to"). The Park, District and Sunday Leagues are under it (levels 34, 38, 42), so the
 * first three divisions play as they did; the County League's level is 51, and from the National League (60) the
 * division alone sets the draw.
 */
export const PACK_OWN_CAP = 52;

/** The level a pack is drawn at for a club rated `rating` (its XI average) playing in `division`. */
export function packLevel(division: number, rating = 0): number {
  return Math.max(divisionLevel(division) + PACK_LIFT, Math.min(Math.round(rating), PACK_OWN_CAP));
}
/** The club rating the base prices hold up to (a new club is ~51); a stronger club's scouts cost more (packPrice). */
export const PACK_BASE = 52;

const ROLE_WEIGHTS: readonly [Role, number][] = [['GK', 10], ['DF', 30], ['MF', 30], ['FW', 30]];

/**
 * What a pack costs a club rated `rating`: the base price up to PACK_BASE, then with the square of the rating
 * (the scale player values follow, meta/career.ts playerPrice), so a card never resells for more than the pack.
 */
export function packPrice(kind: PackKind, rating: number): number {
  const k = Math.max(1, Math.min(4, (Math.max(0, rating) / PACK_BASE) ** 2));
  return Math.round((PACKS[kind].price * k) / 10) * 10;
}

export interface PackCard {
  player: MetaPlayer;
  rarity: Rarity;
  ovr: number;
}

/**
 * One card from a `kind` pack drawn at the level `base` (packLevel: the division's; a pack waiting in an older save
 * keeps the level it was opened at): pure, so the same seed always draws the same card. Surnames in `avoid` (the
 * squad's) are never drawn.
 */
export function rollPack(kind: PackKind, base: number, seed: number, avoid: Iterable<string> = []): PackCard {
  const rng = new Rng(hashString(`pack|${kind}|${seed >>> 0}`));
  const odds = PACKS[kind].odds;
  let roll = rng.next() * 100;
  let ri = 0;
  while (ri < 3 && roll >= odds[ri]) roll -= odds[ri++];
  const rarity = RARITIES[ri];
  const [lo, hi] = RARITY_OVR[rarity];
  const target = Math.max(30, Math.min(PACK_OVR_CAP, Math.round(base) + lo + rng.int(hi - lo + 1)));
  let w = rng.next() * 100;
  let role: Role = 'FW';
  for (const [r, p] of ROLE_WEIGHTS) {
    if (w < p) {
      role = r;
      break;
    }
    w -= p;
  }
  const names = new Set<string>([...avoid].map(surnameOf));
  const p = makePlayer(rng, role, target - 4, 0, `pack${seed >>> 0}`, names);
  tuneToOverall(p, target);
  // The better the card, the more likely he is in his prime; a young common one may still grow. Scouted players
  // sign one-year deals. Their temporary resale credit stays bounded even in a high-rated club.
  const age = rarity === 'common' ? 18 + rng.int(15) : rarity === 'rare' ? 20 + rng.int(12) : 23 + rng.int(8);
  const potential = age <= 23 ? 1 + rng.int(rarity === 'common' ? 3 : 5) : 0;
  const player = pinMeta(p, { age, potential, contract: 1 });
  player.scoutResale = SCOUT_RESALE[rarity];
  return { player, rarity, ovr: overall(player) };
}

export type PackResult = { ok: true; card: PackCard; price: number; free: boolean } | { ok: false; reason: 'no-club' | 'no-tokens' | 'free-used'; short: number };

/**
 * Open a pack for `club`: its Scout Tickets (PACK_TOKENS, or nothing for the day's free scout pack) are spent,
 * never below zero; `price` is the card's coin value (packPrice at the club's rating), and the card is drawn from the save's own pack count (so a reload draws
 * the same card again: no rerolling). The card is not signed yet: see signCard / sellCard.
 * `division` is the league the club plays in: the card is drawn at its level (packLevel), not at the club's own.
 */
export function openPack(
  save: Pick<SaveData, 'shop' | 'coins'>, club: ClubState | null, kind: PackKind, day: string, free = false, division = BOTTOM_DIVISION,
): PackResult {
  if (!club) return { ok: false, reason: 'no-club', short: 0 };
  const shop = shopOf(save);
  const rating = clubRating(club);
  const level = packLevel(division, rating);
  let price = 0;
  if (free) {
    if (kind !== 'scout' || !freePackReady(save, day)) return { ok: false, reason: 'free-used', short: 0 };
    shop.freePack = day;
  } else {
    const cost = PACK_TOKENS[kind];
    if (shop.tokens < cost) return { ok: false, reason: 'no-tokens', short: cost - shop.tokens };
    shop.tokens -= cost;
    // Retained as the legacy acquisition basis. New cards carry their smaller rarity resale credit separately.
    price = packPrice(kind, rating);
  }
  const seed = hashString(`${club.short}|${club.name}|${shop.packs}`);
  shop.packs++;
  // Kept until the card is signed or sold (settlePack): a closed tab mid-reveal brings the same card back.
  const card = rollPack(kind, level, seed, club.squad.map((p) => p.name));
  shop.pending = { kind, seed, base: level, price, scoutResale: card.player.scoutResale };
  return { ok: true, card, price, free };
}

/** The card of a pack opened but not yet signed or sold (pendingPack in the save), drawn again; null when none. */
export function pendingCard(save: Pick<SaveData, 'shop'>, club: ClubState | null): { card: PackCard; price: number } | null {
  const p = shopOf(save).pending;
  if (!p || !club) return null;
  const card = rollPack(p.kind, p.base, p.seed, club.squad.map((q) => q.name));
  // A pack already opened before resale credits shipped keeps the value its reveal originally quoted.
  if (typeof p.scoutResale === 'number') card.player.scoutResale = p.scoutResale;
  else delete card.player.scoutResale;
  return { card, price: p.price };
}

/** The open pack's card has been signed or sold: nothing is waiting any more. */
export function settlePack(save: Pick<SaveData, 'shop'>): void {
  shopOf(save).pending = null;
}

export type SignResult =
  | { ok: true; player: MetaPlayer; starter: boolean; replaced?: PlayerDef; ovrFrom: number; ovrTo: number }
  | { ok: false; reason: 'squad-full' | 'wages' };

/** What a card needs from the wage budget and what is spare: the reveal's line when he does not fit. */
export function cardWageRoom(club: ClubState, card: PackCard, budget: number): { wage: number; spare: number; fits: boolean } {
  const wage = wageOf(card.player);
  const spare = Math.max(0, Math.floor(budget - squadWages(club)));
  return { wage, spare, fits: squadWages(club) + wage <= budget };
}

/**
 * Sign a card into the squad (never past SQUAD_MAX): a fresh squad id and a free shirt number; straight into the
 * XI when he beats the weakest starter in a slot of his role (that man drops to the bench), else on the bench.
 * The cloned scoutResale credit survives signing; paid/season preserve legacy market protection for old cards.
 * `budget` is the club's wage budget (market.ts clubWageBudget). Economy v8 (16 October 2026): a card obeys it like
 * any signing. BEFORE: the market refused a signing over the budget and a card signed anyway, so a collector's wage
 * drain reached 190% of what his league matchdays brought. AFTER: 'wages', nothing changes, and the card waits
 * (shop.pending) until a player is let go or the card is sold.
 */
export function signCard(club: ClubState, card: PackCard, paid = 0, season = 1, budget = Infinity): SignResult {
  if (club.squad.length >= SQUAD_MAX) return { ok: false, reason: 'squad-full' };
  if (!cardWageRoom(club, card, budget).fits) return { ok: false, reason: 'wages' };
  const ovrFrom = clubRating(club);
  const src = card.player;
  const p = pinMeta({ ...clonePlayer(src), id: `c${club.nextId++}`, number: freeNumber(club.squad, src.role) }, {
    age: src.age, potential: src.potential, contract: src.contract,
  });
  p.paid = paid;
  p.boughtSeason = season;
  p.starts = 0;
  club.squad.push(p);
  const slots = FORMATIONS[club.formation];
  let worst = -1;
  for (let i = 0; i < Math.min(11, club.squad.length - 1); i++) {
    if (slots[i]?.role !== p.role) continue;
    if (worst < 0 || overall(club.squad[i]) < overall(club.squad[worst])) worst = i;
  }
  let replaced: PlayerDef | undefined;
  if (worst >= 0 && overall(club.squad[worst]) < overall(p)) {
    replaced = club.squad[worst];
    swapPlayers(club, worst, club.squad.length - 1);
  }
  return { ok: true, player: p, starter: !!replaced, replaced, ovrFrom, ovrTo: clubRating(club) };
}

/** Sell a card on instead of signing him: the same bounded resale credit shown on his reveal. */
export function sellCard(save: Pick<SaveData, 'coins'>, card: PackCard): number {
  const v = quickSaleValue(card.player);
  save.coins = wallet(save) + v;
  return v;
}

/**
 * Who goes when the squad is full and a card wants his place: the weakest bench player, never the last keeper
 * (and never below SQUAD_MIN). Index into the squad, or -1 when nobody can go.
 */
export function releaseCandidate(club: ClubState): number {
  if (club.squad.length <= SQUAD_MIN) return -1;
  const keepers = club.squad.filter((p) => p.role === 'GK').length;
  let best = -1;
  for (let i = 11; i < club.squad.length; i++) {
    const p = club.squad[i];
    if (p.role === 'GK' && keepers <= 1) continue;
    if (best < 0 || overall(p) < overall(club.squad[best])) best = i;
  }
  return best;
}

/** Let the release candidate go for his quick-sale value (career.ts sellPlayer: the career's own rules). */
export function makeRoom(state: CareerState, save: Wallet): { ok: true; player: PlayerDef; coins: number } | { ok: false } {
  const club = state.club;
  if (!club) return { ok: false };
  const i = releaseCandidate(club);
  const p = club.squad[i];
  if (!p) return { ok: false };
  const r = sellPlayer(state, save, p.id);
  return r.ok ? { ok: true, player: p, coins: r.delta } : { ok: false };
}
