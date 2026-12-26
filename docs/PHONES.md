# App Store and Google Play: what is left, in order

_21 December 2026. The game side is built. What follows needs your own accounts, so nobody else can do it._

## 1. Google ads (AdMob)

AdSense is Google's product for websites and is not allowed inside an app. AdMob is the same thing for apps, and pays
into the same kind of Google account. Both apps carry the real ids.

1. Sign up at <https://admob.google.com>. Add two apps: **Blocky League (iOS)** and **Blocky League (Android)**.
2. In each app make two ad units: one **Interstitial**, one **Rewarded**.
   **iPhone: done, 23 December 2026** (app, full screen ad and rewarded ad; from build 9 on). **Android: done, 27 December 2026.**
3. Put the six ids in [`src/platform/adUnits.json`](../src/platform/adUnits.json). An app id has a `~`, an ad unit has a `/`.
   `npm run ios` and `npm run android` copy them everywhere else, and stop if any are mixed up.
4. AdMob checks you own the app with a file called `app-ads.txt` at the **root** of the website in your store listing.
   **Done:** it is live at <https://isharaf6.github.io/app-ads.txt> (repository `iSharaf6.github.io`), with the publisher
   number both apps use. AdMob checks it once the app has a store page to link to. Ads can be limited until then.

Never tap your own real ads to test them: Google closes accounts for it. To test ads on a phone, add it as a test device in AdMob
(Settings, Test devices) first. Emulators are test devices by themselves.

## 2. The 21 products

**App Store Connect: done, 22 December 2026** (all 21). Play Console: still to do, with **exactly** these ids. An id can never be reused.

| Id | Type (Apple / Google) | Price | What it is |
|---|---|---|---|
| `bl.pro` | Non-consumable / one-time | $9.99 | **No ads**, double coins for good, 600 gems |
| `bl.noads` | Non-consumable / one-time | $3.99 | No ads only |
| `bl.doubler` | Non-consumable / one-time | $4.99 | Every match pays double |
| `bl.starter` | Non-consumable / one-time | $1.99 | 2,000 coins, 300 gems, Gold ball |
| `bl.set.champion` | Non-consumable / one-time | $6.99 | Champion Set: a squad skin for the whole team, six more looks, 300 gems |
| `bl.set.galaxy` | Non-consumable / one-time | $9.99 | Galaxy Set: a stadium world (the Moon), a squad skin for the whole team, six more looks, 300 gems |
| `bl.set.neon` | Non-consumable / one-time | $9.99 | Neon Nights Set: a stadium world (Neon City), a squad skin for the whole team, six more looks, 300 gems |
| `bl.set.dino` | Non-consumable / one-time | $9.99 | Dino Set: a stadium world (Lost Island), a squad skin for the whole team, six more looks, 300 gems |
| `bl.set.deepsea` | Non-consumable / one-time | $9.99 | Deep Sea Set: a stadium world (Under The Sea), a squad skin for the whole team, six more looks, 300 gems |
| `bl.set.candy` | Non-consumable / one-time | $9.99 | Candy Set: a stadium world (Candy Land), a squad skin for the whole team, six more looks, 300 gems |
| `bl.set.castle` | Non-consumable / one-time | $9.99 | Kingdom Set: a stadium world (Castle Kingdom), a team of knights, a dragon walkout, a celebration, a goal song, 300 gems |
| `bl.set.pirate` | Non-consumable / one-time | $6.99 | Pirate Set: a team of pirates, two big celebrations, a goal song, 300 gems |
| `bl.set.alien` | Non-consumable / one-time | $6.99 | Alien Set: a team of aliens, a big celebration, a goal song, 300 gems |
| `bl.set.rock` | Non-consumable / one-time | $6.99 | Skeleton Set: a team of skeletons, a big celebration, a goal song, 300 gems |
| `bl.set.showstopper` | Non-consumable / one-time | $4.99 | Showstoppers: four big celebrations |
| `bl.pass` | Consumable / one-time | $3.99 | Club Pass, one 30 day season |
| `bl.gems.100` | Consumable / one-time | $0.99 | 100 gems |
| `bl.gems.300` | Consumable / one-time | $2.99 | 330 gems |
| `bl.gems.500` | Consumable / one-time | $4.99 | 600 gems |
| `bl.gems.1000` | Consumable / one-time | $9.99 | 1,300 gems |
| `bl.gems.2000` | Consumable / one-time | $19.99 | 3,000 gems |

The price is whatever you set in the store: the game shows the store's own price. Until a product exists there, its
card says the store isn't ready, and nothing can be charged.

**Apple:** the Paid Apps Agreement, tax and bank details must all be active first, and the first products go to review
**together with a new app version** (the version page, In-App Purchases and Subscriptions).

## 3. iPhone and iPad

The app record, bundle id and TestFlight group already exist ([TESTFLIGHT.md](TESTFLIGHT.md)). This is build **8**.

1. `npm run ios`, then open `ios/App/App.xcodeproj` in Xcode.
2. Product, Archive, Distribute App, App Store Connect.
3. Test it from TestFlight, then submit. Listing text and screenshots: [APP_STORE.md](APP_STORE.md).

For every later upload raise `phone.build` in `package.json` by one first.

## 4. Android

**The full plan, the listing words and the form answers: [GOOGLE_PLAY.md](GOOGLE_PLAY.md).**

1. A Play Console account: $25, once. **A new personal account must run a closed test with at least 12 people opted in
   for 14 days in a row before Google allows a public release.** Start this first, it is the longest wait.
2. Make the upload key once, and keep a copy somewhere safe:

   ```bash
   keytool -genkeypair -v -keystore upload.keystore -alias upload -keyalg RSA -keysize 2048 -validity 10000
   ```

3. On GitHub, Settings, Secrets and variables, Actions: `ANDROID_KEYSTORE_B64` (the file, from `base64 -i upload.keystore`)
   and `ANDROID_KEYSTORE_PASSWORD`. The **Android app** workflow then makes a signed `app-release.aab` to upload to Play.
4. Store listing art is in `store-assets/`: `google-play-icon-512.png`, `google-play-feature-1024x500.png`, `screenshots/play-phone/`
   (the same ten for the phone and both tablets).
5. Target audience: children can play, so answer the Families questions that way. The app asks for no advertising id
   and only ever requests child-directed, G-rated, non-personalised ads.

**Which phones it runs on.** Android 7 and later, with Android System WebView 111 or later. Google Play updates that by itself, so
nearly every phone has it. One that has never been updated (Android 11 and 12 as shipped) gets a screen that says what to update and a
button to Google Play (`src/boot.ts`).

**The test in the cloud.** The Android app workflow opens the game on Android 11, 14 and 15 and keeps the pictures (`android-smoke-30`,
`-34`, `-35`). It checks that the 3D picture is drawn out to its corners: on web views before 124 the captain's own small picture on
the menu once cut the stadium to a corner of the screen (`src/render/smallPicture.ts`). Look at the pictures as well as the tick.

## 5. Try on a real phone before submitting

Everything below was checked on a computer. These are the parts only a phone can show.

- [ ] Low Power Mode on: matches at 60, looking just as they do with it off.
- [ ] On a Pro iPhone (120 Hz), Low Power Mode off: smoother still, and it stays smooth for a whole match.
- [ ] Say yes to REMIND ME after the second day's gift: one notification the next day at 5 pm, gone once the game is opened.
- [ ] Swipe home in the middle of a match, wait a minute, come back: paused where you left it, sound clean.
- [ ] The same after opening several heavy apps in between.
- [ ] A phone call or an alarm during a match.
- [ ] An ad between matches: sound comes back afterwards.
- [ ] Buy each product with a sandbox / licence tester account, delete the app, reinstall, RESTORE.
