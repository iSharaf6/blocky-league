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
PITCH, BEND IT IN, POWER UP. All are opaque RGB PNG. `previews/` and `index.html` are for looking at, not for upload.

## What they show

Everything in them is in the game. The celebrations, the squads and the moon are cosmetics from the shop and the club (coins
earned by playing buy them); the screenshots with buttons are the real touch layout with a phone's own safe areas. The
moments are staged with the dev hooks and shot in Chromium, not on a device. The banners are the
owner's CrazyGames cover (our striker, the keeper at full stretch, the ball going in), staged again in the real game at
each size. Apple crops its two (an upright phone shows the middle three fifths of the header), so those keep him, the keeper,
the ball and the title in the middle.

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
