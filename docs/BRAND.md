# Blocky League brand and store art

## The square ball (22 December 2026)

The mark is now the SQUARE BALL: a football that is a block, drawn by the owner. It replaces the round voxel ball on
its square of pitch everywhere (what older sections below say about that mark is history). It is flat shapes in
`src/ui/gameLogo.ts` (`BALL_FACES`): an ink silhouette `#14151c`, then the top `#ffffff`, the front `#fffdf5` and the
side `#cdced1`. It carries its own ink outline, so it sits on any background, the title's green pitch included.

- **App icon:** the square ball on the game's sky blue `#5cc8f5`, 80% of the width. Android's launcher icons come from
  the same picture (`node scripts/native-shell.mjs android-art`; the blue is also in `values/colors.xml`).
- **Lockups:** the square ball beside or above the unchanged wordmark, on sky (the icon's own blue).
- **After any change:** `npm run assets:brand`, then `node scripts/native-shell.mjs android-art`.

## The files

The logo, the icons, the portal covers and the app store screenshots for Blocky League (a Calynx game). This file
covers the design, the palette, every file (where it is, its size, and the rule it meets) and each platform's
rules, with the page each rule came from and the date it was read.

**The iOS and iPad app exists; the Android app doesn't yet.** `ios/` is the Capacitor shell (`capacitor.config.ts`):
the itch.io web build, landscape only on iPhone and iPad. The Google Play files here (icon, feature graphic,
screenshots) are ready ahead of an Android build. Every store screenshot is landscape, as the app runs. They are
of the web game in a phone or tablet touch emulation, not of the native build; the iPhone and iPad ones carry the
device's landscape safe areas, so the HUD sits where the app puts it. Re-shoot them from the native build if its
layout ends up different.

## The design

The art style is Crossy Road's: chunky voxels, flat saturated colours, hard shadows, no gradients on the objects.

- **The mark.** The square ball: a football that is a block, flat shapes with one ink outline (see the top of this
  file).
- **The wordmark.** "BLOCKY" in cream over "LEAGUE" in yellow. It uses Silkscreen Bold's own pixel grid (the glyph
  bitmaps were read back from the game's font), with a dark outline and a chunky drop, like the title screen.
- **The lockups.** Stacked (mark above the wordmark), horizontal (mark left, wordmark right), and the mark alone.
- **One source.** Everything is crisp SVG built in `src/ui/gameLogo.ts` (`logoSvg`, `wordmarkSvg`, `markSvg`). It
  has no font dependency. The in-game title (`src/ui/menus.ts` `title()`) and every store file come from these same
  functions.
- **Pixel-exact type.** The wordmark always starts on a whole cell of the lockup. Store art sizes the lockup at a
  whole multiple of 4 px per cell, so every letter edge lands on a pixel.

### Palette

| Token | Hex | Use |
|---|---|---|
| `LOGO_INK` | `#26262e` | The wordmark's outline and drop, caption shadow |
| `LOGO_CREAM` | `#fbfbf4` | "BLOCKY", the touchline, caption words |
| `LOGO_YELLOW` | `#ffd23a` | "LEAGUE", a caption's last word |
| `LOGO_SKY` | `#5cc8f5` | Behind the lockups, caption strip, the game's `theme-color` |
| Square ball | `#14151c` / `#ffffff` / `#fffdf5` / `#cdced1` | Ink / top / front / side |

### Rules

- Keep the mark and the wordmark together in the lockups. The icons use the mark alone, and the covers and
  thumbnails the wordmark alone (see below).
- Put the logo on sky, on the game's own scenes (over the stands or the sky), or on transparent. Never put a flat
  dark band behind it; its own drop and outline give it the contrast.
- No taglines on the covers. Screenshot captions are three words or fewer, in the game's pixel type, with no dot or
  dash separators.

## Files

Every store and portal file is in the tracked `store-assets/` folder. Web icons are in `public/`. All were checked
with a Python PNG header read on 29 and 30 Sep 2026 (the wide covers re-checked on 30 Sep): exact size, colour type (2 = RGB, 6 = RGBA), bit depth 8, file size.
The icon safe zones were measured from the pixels (the content's bounding box or its radius over the flat sky).

### Logo (`store-assets/logo/`)

| File | Size | Notes |
|---|---|---|
| `blocky-league-logo-stacked.png` / `.svg` | 1296×1096 RGBA, 42.5 KB / 62.6 KB | Transparent; 32 px per cell |
| `blocky-league-logo-horizontal.png` / `.svg` | 1904×424 RGBA, 29.3 KB / 62.6 KB | Transparent; 32 px per cell |
| `blocky-league-wordmark.png` / `.svg` | 1296×424 RGBA, 3.7 KB / 21.4 KB | Transparent |
| `blocky-league-mark.png` / `.svg` | 1291×1024 RGBA, 49.7 KB / 41.2 KB | Transparent |
| `blocky-league-logo-stacked-on-sky-1600x1600.png` | 1600×1600 RGB, 49.1 KB | On `#5cc8f5` |
| `blocky-league-logo-horizontal-on-sky-2400x800.png` | 2400×800 RGB, 39.5 KB | On `#5cc8f5` |
| `blocky-league-mark-on-sky-1024.png` | 1024×1024 RGB, 38.7 KB | On `#5cc8f5` |
| `../blocky-league-logo-1200x630.png` | 1200×630 RGB | The poster, as a card |

The SVGs are standalone (`xmlns`, a `viewBox`, `role="img"`) and scale to any size.

### Icons

| File | Size | Spec met |
|---|---|---|
| `store-assets/ios-app-icon-1024.png` | 1024×1024 RGB, no alpha | Apple: 1024×1024, square corners (the system masks them), opaque. The square ball is 80% of the width, centred |
| `store-assets/google-play-icon-512.png` | 512×512 RGB, no alpha | Play: 512×512, 1024 KB or less, full-bleed square (Play applies the mask and shadow). The square ball is 75% of the width, centred |
| `public/icons/icon-192.png`, `icon-512.png` | 192², 512² RGB | PWA "any" icons: the mark in the central 84% |
| `public/icons/maskable-192.png`, `maskable-512.png` | 192², 512² RGB | PWA "maskable": the farthest mark pixel is 0.386 to 0.388 of the side from the centre, inside the 0.40 safe circle |
| `public/apple-touch-icon.png` | 180×180 RGB | iOS home screen (web): mark in the central 84% |
| `public/favicon.ico` (16, 32, 48) and `favicon-16/32/48.png` | RGBA, transparent | The mark itself (the voxel ball on its pitch tile, `store-assets/logo/blocky-league-mark.png`), squared and area-averaged down, as the owner asked (30 Sep 2026) |

`index.html` links `favicon.ico`, `favicon-32.png` and `favicon-16.png` (the old inline data-URI icon is gone).
It also links `apple-touch-icon.png` and `manifest.webmanifest`. The manifest points at the four `icons/` files.
All of these paths are unchanged. Vite rewrites them to `./` paths in every build. The favicons sit outside the
web-only block, so the portal zips carry them too (four files, 1.2 KB).

### Covers and thumbnails (`store-assets/`)

One poster in every shape (22 Dec 2026, `scripts/store-art/poster.mjs`): the square ball on fire in front, kicked by our
striker, with the shark, the robot, the astronaut, the pirate and a T Rex with his rider behind it, in the real stadium.
Every character is the game's own model, posed and cut out (`store-assets/characters/`). The wordmark is the only text, and
the pictures that must carry none (Poki, and the 200x120 where it could not be read) have the cast fill the frame.

The three `crazygames-*` covers are the ones live on CrazyGames (the striker and the keeper, navy and gold) and were left
alone. `store-assets/covers/` holds the new poster in the same three sizes, ready if they are to be swapped. Those and Poki's
show regular players only: the squads and the T Rex are not sold in the portal builds.

| File | Size | Title | Spec met |
|---|---|---|---|
| `crazygames-landscape-1920x1080.png` | 1920×1080 RGB | Wordmark | CrazyGames 16:9; the title is the only text; no icons, logos or borders |
| `crazygames-portrait-800x1200.png` | 800×1200 RGB | Wordmark | CrazyGames 2:3 (same rules); the action fills the middle, the title overlaps the stand |
| `crazygames-square-800x800.png` | 800×800 RGB | Wordmark | CrazyGames 1:1 (same rules) |
| `poki-thumbnail-1024x1024.png` | 1024×1024 RGB | None | Poki: full-bleed square of 628 px or more, no text, a key gameplay moment filling the frame |
| `google-play-feature-1024x500.png` | 1024×500 RGB (24-bit, no alpha) | Wordmark | Play feature graphic 1024×500, JPEG or 24-bit PNG, no alpha |
| `ios-product-page-1200x630.png` | 1200×630 RGB | Wordmark | Product page and social card |
| `keyart-1920x1080.png` | 1920×1080 RGB | Wordmark | Key art |
| `itch-cover-630x500.png` | 630×500 RGB | Wordmark | itch.io cover 630×500 |
| `gamedistribution-512x512.png`, `-512x384.png`, `-200x120.png` | RGB | Wordmark | GameDistribution's mandatory thumbnails |
| `gamedistribution-1280x720.png`, `-1280x550.png` | RGB | Wordmark | GameDistribution's optional banners |
| `public/og-image.png` | 1200×630 RGB | Wordmark | `og:image` / `twitter:image` (same file as the product page) |

The in-world sponsor boards (calynx, CUBE COLA, HOP HOP, VOXEL BANK) are part of the scene.

### Store screenshots

Ten per device, landscape, as the app runs: `store-assets/app-store/README.md` has the folders, sizes, order and how to make
them again. Captions are the game's Silkscreen Bold in the wordmark's outline and slab, the last word yellow, four short
words at the most, no hyphens, dashes or dots.

## How the files are made, and `npm run assets`

The logo and icons come from `src/ui/gameLogo.ts` through `npm run assets:brand` (and `node scripts/native-shell.mjs
android-art` for Android's launcher icons). The posters and screenshots come from the running game through
`scripts/store-art/make.mjs`.

`scripts/gen-assets.mjs` (`npm run assets`) is only a procedural fallback, a tiny voxel ray caster, and **it never
overwrites the designed files.** Each output (`public/icons/*`, `public/apple-touch-icon.png`,
`public/og-image.png`, `store-assets/*.png`) is written only if that file does not exist yet. An existing file is
reported as "kept" and left alone. `node scripts/gen-assets.mjs --out <dir>` writes every fallback under `<dir>`
instead and touches nothing in the repo.

`npm run submission` copies the covers and thumbnails from `store-assets/` into `release/submission/<portal>/`
and checks their sizes. That includes GameDistribution's two optional banners, which it used to take from
`release/submission/media/extra-sizes/`.

## Platform rules (sources and dates read)

| Platform | Rule | Source (read 29 Sep 2026) |
|---|---|---|
| Apple app icon | 1024×1024 layout. Square: "the system applies masking to produce rounded corners". Background "full-bleed and opaque". "Keep primary content centered to avoid truncation" | <https://developer.apple.com/design/human-interface-guidelines/app-icons> (read through its JSON: `developer.apple.com/tutorials/data/design/human-interface-guidelines/app-icons.json`) |
| Apple screenshots | 6.9": 1260×2736, 1290×2796 or 1320×2868 portrait, or 2736×1260, 2796×1290 or 2868×1320 landscape. 6.5": 1284×2778 or 1242×2688 portrait, 2778×1284 or 2688×1242 landscape. iPad 13": 2064×2752 or 2048×2732 portrait, 2752×2064 or 2732×2048 landscape (the landscape sizes re-read 3 Oct 2026). 1 to 10 per set; .png, .jpg or .jpeg; RGB with no alpha. 6.5" is required for iPhone apps unless 6.9" is provided; 13" is required if the app runs on iPad | <https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications> |
| Google Play icon | 512×512, 32-bit PNG, sRGB, 1024 KB or less, full square. Play applies the corner mask (30% radius) and the shadow; avoid transparency; keylines are guidelines | <https://developer.android.com/distribute/google-play/resources/icon-design-specifications> |
| Google Play feature graphic and screenshots | Feature graphic: 1024×500, JPEG or 24-bit PNG, no alpha. Screenshots: JPEG or 24-bit PNG, no alpha, 320 to 3840 px, the long side no more than twice the short side, at least 2 (up to 8 per device type). Recommended (re-read 3 Oct 2026): at least four at 1080 px or more, "16:9 for landscape (minimum 1920x1080px)" or 9:16 for portrait; games "at least three 16:9 landscape screenshots (minimum 1920x1080px)" or three 9:16 portrait. Tablets: at least 4 screenshots, 1080 to 7680 px, 16:9 landscape or 9:16 portrait | <https://support.google.com/googleplay/android-developer/answer/9866151> |
| CrazyGames covers | 16:9 1920×1080, 2:3 800×1200, 1:1 800×800. "Don't write anything else other than your game's title". "Don't put icons or store logos in the visuals". No borders; nothing blurry or pixelated | <https://docs.crazygames.com/requirements/game-covers/> |
| Poki thumbnail | Full-bleed square, at least 628×628; avoid text and titles; no borders or padding; show the main character and a key gameplay element; avoid colours close to #83FFE7 | <https://developers.poki.com/guide/game-thumbnail> |
| GameDistribution | 512×512, 512×384 and 200×120 mandatory; 1280×720 and 1280×550 optional. From a search summary: the official guide could not be read (see docs/SUBMIT.md) | <https://static.gamedistribution.com/developer/developers-guidelines.html> |

### Open points

- **Play tablets** use the `play-phone/` pictures: 16:9 with a 1080 px short side is inside Google's range for both.
- **Native builds.** Every App Store and Google Play screenshot shows the web build in emulation, with the iPhone's
  and iPad's landscape safe areas (see the top of this file). The iOS app wraps that same build; there is no
  Android build yet.
