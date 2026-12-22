# Blocky League store pictures

Made from the current game by `scripts/store-art/`: its real models, celebrations, menus, crowd and pixel font. No outside
art, no real players or brands, no awards, ratings or prices. No blue and red stripes anywhere.

## What to upload

| Where | File or folder | Size |
| --- | --- | --- |
| App Store header | `creative/universal-5244x2950.png` (or `creative/header-3840x1646.png`: one of them, not both) | 5244 x 2950 |
| App Store search | `creative/search-3840x2560.png` | 3840 x 2560 |
| iPhone, largest display | `screenshots/iphone-large/` | 2868 x 1320 |
| iPhone, medium display | `screenshots/iphone-medium/` | 2622 x 1206 |
| iPad 13 inch | `screenshots/ipad-13/` | 2752 x 2064 |
| Google Play phone and tablets | `../screenshots/play-phone/` | 1920 x 1080 |
| Google Play feature graphic | `../google-play-feature-1024x500.png` | 1024 x 500 |

Ten screenshots each, in filename order. The first three are what people see in search, so they carry the most: SCORE
SCREAMERS, PICK YOUR SQUAD, RIDE A T REX. Then WIN THE CUP, BUILD YOUR CLUB, PLAY ON THE MOON, FACE THE PRESS, SURF THE
PITCH, BEND IT IN, POWER UP. Each has its words on a coloured checker, one colour a picture, with the game under them in a
rounded frame. All are opaque RGB PNG. `previews/` and `index.html` are for looking at, not for upload.

## What they show

Everything in them is in the game. The celebrations, the squads and the moon are cosmetics from the shop and the club (coins
earned by playing buy them); the screenshots with buttons are the real touch layout with a phone's own safe areas. The
moments are staged with the dev hooks and shot in Chromium, not on a device. The web shops' and Google Play's banners are the
owner's CrazyGames cover (our striker, the keeper at full stretch, the ball going in), staged again in the real game at
each size.

Apple's three (`creative/`) are their own picture, `shots.charge`: the striker roaring, the ball on fire coming out of the
screen, two team mates charging in behind. What Apple's own Device Preview shows of them (measured 22 December 2026):

| Picture | iPhone, upright | iPad |
|---|---|---|
| Header | the middle 78% of its width, with round buttons over both top corners | the full width, but only the middle 60% of its height |
| Search results | whole | whole |

So in the header every face and the ball sit between 21% and 79% down, and there is no title: an iPad would cut it in half,
and the app's name is printed right under it.

The squads, the T Rex and the stadium worlds are only in the phone apps, so a picture for CrazyGames or Poki must never
show them: a cover must not promise what that build does not sell.

## Make them again

    npm run dev                                             # on port 5173
    export BLOCKY_ART_URL=http://localhost:5173             # and BLOCKY_ART_NODE_MODULES, BLOCKY_ART_CHROME if needed
    node scripts/store-art/make.mjs banners                 # every banner and cover
    node scripts/store-art/make.mjs shots iphone-large      # or iphone-medium, ipad-13, play-phone, all
    node scripts/store-art/make.mjs manifest                # checks every size, writes manifest.json and the previews

`stage.mjs` says which tools it needs (playwright and sharp). `shots.mjs` holds the moments, `make.mjs` the banners' cameras.

## Apple's pages

- [Creative asset specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/creative-assets-specifications)
- [Screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications)
