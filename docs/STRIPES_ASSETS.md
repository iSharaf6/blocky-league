# Blue and red stripes in the art (12 December 2026)

**22 December 2026:** every store picture in `store-assets/` was made again without the stripes (`scripts/store-art/`), and the
old screenshots and `scripts/capture-app-store.mjs` are gone. What is left with the old kit is history: the October campaign and
the copies under `release/`.

FC Barcelona's lawyers, through CrazyGames, say blue and garnet vertical stripes infringe their EU trade mark
001526441. The owner: "please do remove any combo of blue and red stripes in the game".

The game itself no longer draws them (src/core/noStripeClash.ts). Stonehaven United (STO), the hero club, now wears
a **navy shirt with a gold sash, navy shorts and gold socks** (src/meta/data.ts). Its crest is a navy and gold sash
shield with a cream crown and the STO banner. The art below was made before that change and still shows the old
navy and red striped STO kit.

## To regenerate: the three CrazyGames covers

These three only, by the owner's choice. Each one was checked by eye: the striker in the foreground wears the old navy
and red stripes.

| File | Size | Scene |
| --- | --- | --- |
| `release/submission/crazygames/covers/crazygames-landscape-1920x1080.png` | 1920×1080 | Wide view: a low, close camera (0.6 m up, 44° lens) in front of the STO striker, who is in his follow-through in the left foreground and turned to the lens. The keeper dives on the right, the ball is just past his glove in the top corner, and the wordmark sits in the sky over the end stand. |
| `release/submission/crazygames/covers/crazygames-portrait-800x1200.png` | 800×1200 | Over the shoulder: the STO striker in front, the goal and the diving keeper filling the middle, the wordmark under the action. |
| `release/submission/crazygames/covers/crazygames-square-800x800.png` | 800×800 | Over the shoulder, as the portrait, with the wordmark at the bottom. |

**How they are made.** No committed script renders these covers. They were staged live on the dev build
(`npm run dev`, preview config `blocky-dev`) through the dev hooks, as docs/BRAND.md ("How it was staged on the dev
snapshot") describes:

1. Place the players with the dev hooks (`__bl`) and a seeded random; the striker is STO, the hero club.
2. Give the shot a little more lift; the keeper's dive follows it. Step the sim frame by frame (`__bl.step`) to the
   frozen instant.
3. Remove the HUD, the markers, every particle, the right end scoreboard, the floodlight masts and the pitchside
   photographers. Lift the drawn ball 0.42 m; for the wide view only, move the drawn striker to 7 m from goal facing
   the lens and shift the drawn keeper 0.8 m along the line.
4. Capture each size at its exact pixel size (DPR 1, the WebGL canvas supersampled 2× to 4×, never upscaled), with
   a camera solved for its aspect. The title is the wordmark only (src/ui/gameLogo.ts); CrazyGames allows no other
   text, icons or borders.
5. Save to `store-assets/crazygames-landscape-1920x1080.png`, `store-assets/crazygames-portrait-800x1200.png` and
   `store-assets/crazygames-square-800x800.png` (the masters), then run `npm run submission`
   (scripts/submission.mjs, lines 60 to 62) to copy them into `release/submission/crazygames/covers/`. Check each one
   shrunk to 360 px wide (`sips -Z 360`): the striker's face, the keeper and the ball must all read.

`scripts/gen-assets.mjs` (the `covers` list) is only a procedural fallback: it never overwrites an existing file, and
its striker is in red with white sleeves, not stripes. Do not use it for these covers.

With the new kit the striker will be navy with a gold sash. Check the covers at thumbnail size: the sash must read.

## Not regenerated, by the owner's choice

These files still show the old navy and red striped STO kit (found by a pixel scan for alternating blue and red
bands, not each checked by eye). They stay as they are. Copies of the same image in other folders are included in
the counts.

- **Open Graph and logo cards:** `public/og-image.png` (the same image as `store-assets/ios-product-page-1200x630.png`
  and `release/testflight/1.0-7/proof/live-site/og-image.png`), `store-assets/blocky-league-logo-1200x630.png`.
- **Other covers and key art in store-assets/:** `keyart-1920x1080.png` (the same image as the CrazyGames landscape
  cover), `google-play-feature-1024x500.png`, `poki-thumbnail-1024x1024.png`, `itch-cover-630x500.png`, the
  `gamedistribution-*` thumbnails (200x120, 512x384, 512x512, 1280x550, 1280x720), and their copies under
  `release/submission/` (poki 9, gamedistribution 13, itch 9, media 12 files, crazygames 12 files counting these
  covers and the videos).
- **Screenshots:** `store-assets/screenshots/` (ios-6.5, ios-6.9, ipad-13, play-phone, play-tablet-7: 3 each) and
  `store-assets/app-store/screenshots/` (12), made by `scripts/capture-app-store.mjs`.
- **App Store creative and previews:** `store-assets/app-store/creative/` (3), `store-assets/app-store/previews/` (3).
- **The October campaign:** `store-assets/campaign-2026-10-14/` (89 files: renderer art, illustrated art, footage,
  previews, contact sheets, the creative kit), made by `scripts/capture-campaign-art.mjs`,
  `scripts/capture-campaign-footage.mjs`, `scripts/assemble-campaign.mjs` and `scripts/package-campaign.mjs`.
- **Videos:** every gameplay video, including `release/submission/crazygames/videos/*.mp4`,
  `release/submission/media/video/*.mp4`, `release/submission/itch/trailer-for-youtube/`,
  `release/submission/poki/thumbnails/blocky-league-square-1080x1080.mp4`,
  `release/submission/gamedistribution/video-optional/` and the campaign footage.
- **Old proof and playtest captures:** `release/testflight/1.0-7/` (4), `release/playtest-2026-10-02/` (9).
- **Game Center:** `store-assets/game-center/bl.ach.streak_5.png`.
