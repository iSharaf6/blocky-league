# App Store release: Blocky League 1.0 (iPhone and iPad)

**What is left for both stores, in order: [PHONES.md](PHONES.md)** (21 December 2026).

Everything App Store Connect asks for, ready to paste, and the order to do it in. The app uses the dedicated iOS web
build in a Capacitor shell (`ios/`, see docs/MONETIZATION.md 4.3): landscape play, optional accounts/cloud saves,
and no peer-to-peer online matches. Current provider configuration is recorded in docs/AUTH_SETUP.md; native
Apple is enabled, while Google setup and console achievements are still in progress.

- **Monetization interfaces:** Google AdMob ads (rewarded and between matches) and in-app purchases (gem packs,
  Starter Pack, NO ADS, Club Pass, Coin Doubler, PRO bundle). The design is docs/ECONOMY.md (economy v3).
- **Game Center:** 78 achievements (900 points), made in App Store Connect on 23 December 2026. Three leaderboards, made the same day: goals, wins, win streak.
- **In review:** version **1.0**, build **9**, submitted 23 December 2026 at 9:13 am Sydney time with 103 items. It goes live by itself once Apple approves it. App Store Connect, bundle id **com.calynx.blockyleague**, iOS 15 and later, iPhone and iPad.

## TestFlight testers' build: 7, 9 October 2026

App Store Connect app ID: `6819288055`. Version **1.0 (7)** is uploaded, processed and **Approved** for external
TestFlight testing. It is the only build in the private **Kareem First Beta** group, which has zero testers,
no public link and automatic notifications off. **Notify Testers** is available; manual distribution has not
started. Approved is distinct from Testing. The owner can choose **Notify Testers**, then **Testers > Add Testers**
to invite the first recipient. No tester has been added and no invitation or notification has been sent.
(This section is the October record. Version 1.0 was submitted on 23 December 2026, see below.)

Build 7 includes the final voxel football app icon, current optional-account support and privacy copy, and the
web-only SEO metadata and sitemap. Typecheck, all five release packages and 183 focused native/account/release
checks passed. All 33 bundled native web files match the synced bundle, signed archive and exported IPA.
The installed Release app's icon, title and main hub were inspected on iPhone 17 Simulator / iOS 26.5;
gameplay interaction, purchases and sign-in remain physical-device checks. Full evidence and limitations are in
[RELEASE_STATUS.md](RELEASE_STATUS.md); local release and approval records are in ignored `release/testflight/1.0-7/`.

The [live web game](https://isharaf6.github.io/blocky-league/) now serves the final branding and SEO, with current
support/privacy copy, canonical URLs, VideoGame structured data and a three-page sitemap. The
[Pages workflow](https://github.com/iSharaf6/blocky-league/actions/runs/37794780439) passed 1,524 regression checks,
typecheck, packaging and deployment. Source commit `f44befb` is preserved by `testflight-build-7-2026-10-09`;
live metadata, page copy and artwork were verified after deployment.

The previous Blocky League Playtest group and its <https://testflight.apple.com/join/ChfvkUXC> link are separate
from this private first-tester group. Build history is recorded in [RELEASE_STATUS.md](RELEASE_STATUS.md).

The beta uses Google test ad units. Supabase now accepts native Apple sign-in for `com.calynx.blockyleague`, with
manual linking and the exact native/web redirects configured. An actual device sign-in still needs verification.
Google remains disabled while its OAuth setup is underway. Browser Apple sign-in stays off until a Services ID
and OAuth secret are configured and its public build flag is enabled. Game Center definitions and native purchase
product configuration were pending in October; guest gameplay and local saving are available. Both are done since
23 December 2026.

## Submitted for review, 23 December 2026

Apple's page says **103 items, Waiting for Review**: version 1.0 (9), 21 in-app purchases, 3 leaderboards, 78 achievements.
The listing, in English (US) and English (Australia):

| Part | State |
|---|---|
| Build | **9**, uploaded 23 December 2026, attached in place of build 8 (which showed Google's test ads). Opened on the owner's iPhone 15 first: stayed running, no crash report |
| Release | Automatic after approval (it was manual before) |
| Reviewer notes and contact | In |
| Content rights | Yes, has the rights |
| Names, subtitles, promotional text, descriptions, keywords, URLs | In, the December words |
| Header and search pictures | In: the roaring striker and the ball on fire (`creative/`), checked in Apple's Device Preview on iPhone and iPad |
| Screenshots | In: ten each for iPhone medium, iPhone large and iPad 13"; Australia uses the same ones. All in the framed look: checker colour, title on top, the game in a rounded frame |
| Price and countries | Free. 174 countries, all but China mainland, which wants a security assessment and an AI declaration first |
| Privacy policy | In, both languages |
| Age rating | In: 9+ in 171 countries, 12+ Vietnam, 16+ Australia and Brazil, All in Korea |
| App Privacy | All 12 data types answered as in the tables below, published by the owner |
| Paid Apps Agreement, bank, tax | Active (seen on the Business page) |

How the submission was put together, for the next version:

1. Everything goes into one **Draft Submission** with **Add for Review**, then **Submit for Review** on the draft. New purchases,
   leaderboards and achievements go live only this way.
2. Adding many at once from the list lets one through and answers "Something went wrong" for the rest. Add them one at a time from
   their own pages.
3. Once the version is in the draft, the menu calls it "Draft iOS Submission" instead of "Draft Submission".
4. A tab that was open before a change can show the old build number. Reload before believing it.
5. Apple took about 24 minutes to process build 9. A build cannot be swapped while the version is in review without taking it out.

After approval: link the app to its store page in AdMob. That is the only step left. Already done: `app-ads.txt` is live at
<https://isharaf6.github.io/app-ads.txt> with the publisher number the app uses, and the public privacy page was updated on
23 December 2026 (one-file commit on `main`; the public game itself was not changed).

## How the app makes money

| Where | What | Rules |
|---|---|---|
| Shop, STORE tab, COINS | **FREE COINS:** watch a rewarded ad, +75 coins | Up to 5 a day; only on the player's tap |
| Shop, STORE tab, GEMS | **FREE GEMS:** watch a rewarded ad, +3 gems | Once a day; only on the player's tap |
| Full time | **Double your coins** with a rewarded ad | Optional |
| Daily gift | **Double the gift's coins** with a rewarded ad | Optional |
| A lost cup tie or decider | **Play it again** with a rewarded ad (or 50 gems) | Once a day by ad; one replay a match |
| Shop, today's deal | **A new deal today** with a rewarded ad (or 15 gems) | Once a day |
| MY CLUB, STADIUM | **One matchday off a build** with a rewarded ad | Once a day |
| Before a kick-off | A full-screen ad (interstitial) | At most every 2 breaks and 4 minutes apart; never mid-match; never in the first match or the basics |
| Shop, STORE tab | **Gem packs** US$0.99 to $19.99 (the first buy of each doubled), Starter Pack $1.99, **NO ADS $3.99**, **PRO bundle $9.99** (NO ADS, the Coin Doubler and 600 gems) | NO ADS removes the full-screen ads; rewarded ads stay (they're the player's choice). Gems never buy anything random |
| Shop, STORE tab and BADGES, JOURNEYS | **Club Pass** $3.99 per permanent selected Journey (or 600 gems): 5,560 coins, 150 gems and six identity pieces on its 30 tiers | Buying late unlocks reached tiers; nothing reached is lost |
| Shop, STORE tab | **Coin Doubler** $4.99 once: every match pays double coins | Multiplies the match coin payout; does not directly change player stats |
| After the first win | A one-time welcome offer for the Starter Pack | No timer; it stays in the shop |

**Ad request settings:** requests are configured as child-directed, with a G maximum content rating and
non-personalised ads. The app does not show an App Tracking Transparency prompt. The switch is `ADMOB_KID_SAFE`
in `src/platform/adConfig.ts`; the current beta uses test units and does not earn ad revenue.

## Public-release setup reference

Enrollment, the app record and the build 7 TestFlight upload are complete. The following setup reference also
includes earlier steps; it is not a list of actions already performed. Native purchase products, Game Center
definitions, production ad units, the live App Privacy answers, content rights and physical-device checks remain
public-release work. TestFlight approval does not approve a public App Store version.

1. **Publish the current web package.** Verify the deployed game, support and privacy pages against the release
   source and check the URLs below before a public App Store submission. Local package validation does not prove
   that the current SEO and support/privacy changes are published.
2. **Join the Apple Developer Program:** <https://developer.apple.com/programs/enroll/> with your Apple ID (two-factor
   on). US$99 a year (A$149 in Australia). As an individual the App Store shows your legal name as the seller; to
   show **Calynx**, enrol as an organisation (needs a registered business and a free D-U-N-S number).
3. **Paid Apps Agreement** (App Store Connect, Business): accept it, then add your bank account and the tax forms
   (W-8BEN for Australia). Purchases don't load until it says Active. Also apply for the **Small Business Program**
   (Apple then takes 15% instead of 30%).
4. **AdMob** (free): <https://admob.google.com>, sign in with a Google account, add payment details.
   1. Apps, Add app, iOS, "not published yet", name Blocky League.
   2. In that app, create two ad units: **Rewarded** and **Interstitial**.
   3. Put the real ids in `src/platform/adUnits.json` (done for the iPhone, 23 December 2026): `npm run ios` copies
      them everywhere else. On Google's **test** ids the app shows test ads and earns nothing.
   4. Privacy and messaging: **leave the GDPR message off.** Every request here is tagged under the age of consent
      (`ADMOB_KID_SAFE`), and Google's guide says its consent tool then asks nobody. Without a message the tool answers
      with an error, and `initApp` in `src/platform/ads.ts` goes on to load ads. If one is ever published, test Europe
      with the debug geography first: a "required" answer with no form would stop ads there.
   5. After the app is live, link it to the App Store listing in AdMob. The **app-ads.txt** file is already up at
      `https://isharaf6.github.io/app-ads.txt` (repo `iSharaf6.github.io`, branch `gh-pages`).
5. **Xcode:** Settings, Accounts, add your Apple ID. Then:
   ```bash
   npm run ios
   open ios/App/App.xcodeproj
   ```
   In Xcode:
   1. Select the App target. Under Signing and Capabilities, tick Automatically manage signing and pick your team.
      The Game Center capability is already in `App.entitlements`.
   2. Set the run destination to Any iOS Device (arm64).
   3. Product, Archive.
   4. In the Organizer: Distribute App, App Store Connect, Upload.
6. **App Store Connect** (<https://appstoreconnect.apple.com>), Apps, the + button, New App:
   - Platform iOS, the name below, primary language English (U.S.). The current app record uses this locale.
   - Bundle ID `com.calynx.blockyleague`, SKU `blocky-league-ios`.

   Then:
   - **In-App Purchases:** the 21 products below, as they stand in App Store Connect. The ids, types and prices are the game's own
     (`src/platform/iap.ts`). An id can never be changed or used again, so never delete one. The four coin packs of the old
     economy (`bl.coins.*`) are gone.

     | Product ID | Type | Price (US$) | Display name | Description |
     |---|---|---|---|---|
     | `bl.gems.100` | Consumable | 0.99 | 100 Gems | 100 gems for your club. |
     | `bl.gems.300` | Consumable | 2.99 | 330 Gems | 300 gems and 30 bonus gems. |
     | `bl.gems.500` | Consumable | 4.99 | 600 Gems | 500 gems and 100 bonus gems. |
     | `bl.gems.1000` | Consumable | 9.99 | 1,300 Gems | 1,000 gems and 300 bonus gems. |
     | `bl.gems.2000` | Consumable | 19.99 | 3,000 Gems | 2,000 gems and 1,000 bonus gems. |
     | `bl.starter` | Non-Consumable | 1.99 | Starter Pack | 2,000 coins, 300 gems and the gold ball. |
     | `bl.noads` | Non-Consumable | 3.99 | No Ads | Removes full screen ads. Reward ads stay optional. |
     | `bl.pass` | Consumable | 3.99 | Club Pass | The Club Pass awards for one 30 day season. |
     | `bl.doubler` | Non-Consumable | 4.99 | Coin Doubler | Every match pays double coins, for good. |
     | `bl.pro` | Non-Consumable | 9.99 | Pro Bundle | No ads, double match coins for good and 600 gems. |
     | `bl.set.champion` | Non-Consumable | 6.99 | Champion Set | A team of gold statues, 6 more looks and 300 gems. |
     | `bl.set.galaxy` | Non-Consumable | 9.99 | Galaxy Set | Moon stadium, astronaut team, 6 more looks, 300 gems. |
     | `bl.set.neon` | Non-Consumable | 9.99 | Neon Nights Set | Neon City stadium, robot team, 6 more looks, 300 gems. |
     | `bl.set.dino` | Non-Consumable | 9.99 | Dino Set | Volcano island, dinosaur team, 6 more looks, 300 gems. |
     | `bl.set.deepsea` | Non-Consumable | 9.99 | Deep Sea Set | Sea bed stadium, shark team, 6 more looks, 300 gems. |
     | `bl.set.candy` | Non-Consumable | 9.99 | Candy Set | Candy Land, gingerbread team, 6 more looks, 300 gems. |
     | `bl.set.castle` | Non-Consumable | 9.99 | Kingdom Set | Castle stadium, knights, dragon, throne and 300 gems. |
     | `bl.set.pirate` | Non-Consumable | 6.99 | Pirate Set | Pirate team, 2 celebrations, goal song and 300 gems. |
     | `bl.set.alien` | Non-Consumable | 6.99 | Alien Set | Alien team, celebration, goal song and 300 gems. |
     | `bl.set.rock` | Non-Consumable | 6.99 | Skeleton Set | Skeleton team, celebration, goal song and 300 gems. |
     | `bl.set.showstopper` | Non-Consumable | 4.99 | Showstoppers | T Rex ride, golden throne, DJ drop and jetpack. |

     Review notes for each gem pack: "Gems are the premium currency. They never buy anything random: every use is a
     stated outcome at a shown price (finish a stadium build, replay a lost cup tie, a Scouting Network tier, coins
     at a fixed rate, the Club Pass). The first purchase of each pack grants double."
   - **Game Center:** turn it on for the app, then add the 78 achievements and the 3 leaderboards below, each
     achievement with its image from `store-assets/game-center/<id>.png`. (All made, 23 December 2026.)
   - Fill in the fields below, pick the uploaded build, and add the in-app purchases to the version.
7. **Try it first:** the TestFlight tab, then add yourself as an internal tester and install it on your iPhone.
   Purchases there are free sandbox ones. Check:
   - a gem pack, NO ADS and RESTORE PURCHASES
   - a rewarded ad
   - the Game Center banner when you win a match
8. Once the public-release prerequisites are verified, **Add for Review**, then **Submit**. Apple's review timing varies.

## App information

| Field | Value |
|---|---|
| Name (30 max) | Blocky League: Football (English AU, 23); Blocky League: Soccer (English US, 21) |
| Subtitle (30 max) | Voxel soccer. Build your club. (English AU, 30); Voxel football. Build a club. (English US, 29) |
| Category | Games. Subcategories: Sports, then Casual (live App Store Connect picker checked 9 October 2026; Arcade is absent) |
| Content rights | Unset in live App Store Connect (dialog canceled 9 October 2026); the owner's content-rights declaration remains pending. |
| Age rating | Live questionnaire saved 22 December 2026: advertising Yes; infrequent cartoon/fantasy violence; infrequent guns or other weapons (the ninjas' swords, a cannon in one celebration); location sharing and dating No; Loot Boxes Yes for randomized scout cards. Native chat, UGC, unrestricted web access, gambling and contests No. Observed live ratings: **9+ in 171 countries**, **12+ Vietnam**, **16+ Australia and Brazil**, **All in Korea**. |
| Copyright | 2026 Calynx |
| Price | Free, 174 countries (not China mainland) |
| Sign-in required for review | No |

**Age-rating evidence:** `src/meta/shop.ts` `openPack` spends 1 Scout Ticket for a Scout Pack or 3 for an Elite Pack; `rollPack` draws a randomized functional player card. The daily free pack is also randomized. Source checks confirm that tickets come from the initial save grant, daily challenges and gifts; they cannot be purchased with money, gems or coins, and the paid Club Pass does not grant them. Odds are displayed before opening.

**Descriptor interpretation:** the saved Loot Boxes Yes answer discloses this randomized-card mechanic. Apple's [age-rating definitions](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/) describe randomized items for purchase without an explicit earned-token exemption; its [age-rating API](https://developer.apple.com/documentation/appstoreconnectapi/ageratingdeclarationupdaterequest/data-data.dictionary/attributes-data.dictionary) describes the field as covering loot boxes or other randomized virtual item mechanics. Applying that descriptor to earned-only ticket packs is our interpretation, separate from the source-verified fact that no real-money purchase buys a random card. Observed live results on 9 October 2026 were 9+ in 171 countries, 12+ in Vietnam, 16+ in Australia and Brazil, and All in Korea. These are console results rather than predictions from the code.

## Version 1.0

The source of truth for launch copy is [store-assets/app-store/metadata](../store-assets/app-store/metadata/README.md). English (Australia) is shown below; English (US) has localized sport and kit wording. Character and byte limits were checked against Apple's current documentation on 9 October 2026. These source files do not update the live App Store Connect listing.

**Promotional text** (170 max, 152 characters):

> Build your club, climb eight divisions and score with timed skill moves. Try knockout cups, short challenges and Blitz power-ups between league matches.

**Description** (4,000 max, 1331 characters):

> Blocky League brings 11-a-side football to a chunky voxel pitch. Play quick matches, pull off timed skill moves and build your own club from Park League to the top.
>
> - Road to Glory: climb eight divisions with transfers, training and promotion. Design your kit and crest, develop your players and grow your stadium.
> - Quick Match: pick from eleven original clubs and four difficulty levels, from Easy to Legend.
> - Blocky Cup: play knockout ties and settle draws with penalty shootouts.
> - Club Run: take on seven matches with one life and choose perks between wins.
> - Moments: tackle eight short challenges with three stars to earn in each.
> - Blitz: collect on-pitch power-ups including Turbo, Mega Shot and Freeze.
>
> Thread through balls, cross for a header, time a first-time finish or win the ball with a slide tackle. Celebrate your goals and watch instant replays. Play in daylight, at sunset or under floodlights, with rain and snow on the pitch.
>
> Earn coins, mastery badges and new celebrations, balls and club looks. Club Journeys keep your progress without a monthly reset.
>
> Start with three short practice drills. Landscape touch controls suit iPhone and iPad, with game controller support too.
>
> You need an internet connection to play. You do not need an account.

**Keywords** (100 bytes max, 99 ASCII bytes):

```
futbol,career,manager,goal,penalty,shootout,dribble,skills,cup,transfer,tactics,controller,striker
```

The keyword field avoids words already used in the localized name, subtitle and categories. The copy describes the native single-player build; Game Center availability is omitted until its console setup and device behavior are verified. Optional-account configuration currently permits offline guest gameplay.

**TestFlight copy:** [Beta App Description](../store-assets/app-store/metadata/testflight-beta-description.txt) and [What to Test](../store-assets/app-store/metadata/testflight-what-to-test.txt). Feedback email: `calynx@zohomail.com.au`. Check the beta description's service-status sentence against the build being invited.

| Field | Value |
|---|---|
| Support URL | https://isharaf6.github.io/blocky-league/support.html |
| Marketing URL | https://isharaf6.github.io/blocky-league/ |
| Privacy policy URL (App Information) | https://isharaf6.github.io/blocky-league/privacy.html |
| Version | 1.0 |

## Product-page artwork (store-assets/app-store)

| App Store Connect slot | Upload |
|---|---|
| Header | `creative/header-3840x1646.png` (3840 × 1646); the alternative `creative/universal-5244x2950.png` (5244 × 2950) is also valid. Upload one header. |
| Search Results | `creative/search-3840x2560.png` (3840 × 2560) |
| iPhone medium display | `screenshots/iphone-medium/` (2622 × 1206), all ten in filename order |
| iPhone largest display | `screenshots/iphone-large/` (2868 × 1320), all ten in filename order |
| iPad 13" | `screenshots/ipad-13/` (2752 × 2064), all ten in filename order |

Order: SCORE SCREAMERS, PICK YOUR SQUAD, RIDE A T REX, WIN THE CUP, BUILD YOUR CLUB, PLAY ON THE MOON, FACE THE PRESS, SURF
THE PITCH, BEND IT IN, POWER UP. All opaque RGB PNG; `node scripts/store-art/make.mjs manifest` checks every size and hash
into the [manifest](../store-assets/app-store/manifest.json). The [README](../store-assets/app-store/README.md) says how they
are made and the [gallery](../store-assets/app-store/index.html) shows everything that goes up (made by `node scripts/store-art/review.mjs`). They are staged moments of the real game in
Chromium, not captures from an iPhone, so look at the same moments in the TestFlight build before release.

The app icon comes from the build (`store-assets/ios-app-icon-1024.png`); App Store Connect takes no separate upload.

## Product Page Optimization after public launch

No experiment has been created or started. Once the app is publicly available and real impressions/downloads
support a useful test, compare the current **Score screamers** first screenshot against one treatment that moves
**Road to Glory** first, keeping the other screenshots' relative order. Keep the icon, artwork, captions and
listing copy stable so screenshot order is the tested variable.

Use App Store Connect's duration estimate before allocating traffic. Track conversion rate, impressions,
downloads and confidence against the original page; keep the control if evidence remains inconclusive.
Apply a treatment only after meaningful volume and at least 90% confidence, following Apple's
[Product Page Optimization guidance](https://developer.apple.com/app-store/product-page-optimization/).

## Native privacy manifest

`ios/App/App/PrivacyInfo.xcprivacy` is included in the app resources. It declares the app's UserDefaults access
with required reason `CA92.1` for the on-device paid receipt journal. This declaration is separate from the App
Privacy questionnaire below; it does not assert that the app or its SDKs collect no data.

## App Privacy (the questionnaire)

The native app now offers optional accounts and cloud progress saving. Players can continue locally without an
account. The live questionnaire was filled in from the two tables below on 22 December 2026 and waits for the owner to
press Publish; change it there too if these change. The account backend receives a linked user ID, game progress and, when supplied
by the chosen sign-in provider, email/display name. It is used for account access and restoring progress, not tracking.

| Account data type | Linked to the user | Used for tracking | Purpose |
|---|---|---|---|
| User ID | Yes | No | App Functionality |
| Gameplay Content (saved career, achievements and progress) | Yes | No | App Functionality |
| Email Address (when supplied for sign-in) | Yes | No | App Functionality |
| Name (optional provider display name) | Yes | No | App Functionality |
| Purchase History (owned items and transaction IDs in the synced save; no payment-card data) | Yes | No | App Functionality |

Apple's [App Privacy Details](https://developer.apple.com/app-store/app-privacy-details/) define Gameplay Content
for saved games and require disclosing optional collection as well as guest-mode behavior.

The ad SDK also collects data. The following entries come from its privacy manifest
(GoogleMobileAds.framework/PrivacyInfo.xcprivacy). Xcode's privacy report (Organizer, right-click the archive,
Generate Privacy Report) shows the same.

| Data type | Linked to the user | Used for tracking | Purposes |
|---|---|---|---|
| Coarse Location (from the IP address) | Yes | **No** | Third-Party Advertising, Developer's Advertising, Analytics |
| Device ID | Yes | **No** | Third-Party Advertising, Developer's Advertising, Analytics |
| Advertising Data | Yes | No | Third-Party Advertising, Developer's Advertising, Analytics |
| Product Interaction | Yes | No | Third-Party Advertising, Developer's Advertising, Analytics |
| Crash Data | No | No | Analytics |
| Performance Data | No | No | Third-Party Advertising, Developer's Advertising, Analytics |
| Other Diagnostic Data | No | No | Third-Party Advertising, Developer's Advertising, Analytics |

**Tracking: answer No.** Google's manifest marks the device id as possibly used for tracking: that's the IDFA,
which only exists when a player allows tracking. This app never asks (no App Tracking Transparency prompt) and
sends every request as child-directed, so nothing is tracked.

Declaring tracking without asking for permission is a common reason for rejection, so keep it No unless a later
version adds the prompt. Apple handles purchases and Game Center. When a player explicitly uses Game Center to
connect a cloud account, the backend additionally receives its verified user identity for that account; include the
linked User ID entry above. Never infer "no data collected" from guest play when the optional service exists.

## Export compliance

Already answered in the build (`ITSAppUsesNonExemptEncryption` false), so App Store Connect won't ask.

## Game Center achievements

**78 achievements, 900 points** (Apple allows 100 and 1,000: room for later updates). In App Store Connect they are under
Distribution, Game Center: English (U.S.), not hidden, achievable more than once: No, each with its picture. The ids, words and
points come from `src/meta/achievements.ts` and must match it exactly; the pictures are `store-assets/game-center/<id>.png`,
drawn by `scripts/store-art/medals.mjs`. Every one can be earned by playing alone (`tests/achievements.test.ts` earns all 78).
Once one is live it can never be removed, so never rename or reuse an id.

| ID | Title | Points | Before earning | After earning |
|---|---|---|---|---|
| `bl.ach.first_goal` | Off the Mark | 5 | Score a goal. | You scored your first goal. |
| `bl.ach.first_win` | First Win | 5 | Win a match. | You won your first match. |
| `bl.ach.basics` | Boots On | 5 | Finish Learn the Basics. | You finished Learn the Basics. |
| `bl.ach.club_made` | Founder | 5 | Start your own club in Road to Glory. | You started your own club. |
| `bl.ach.wins_10` | Winning Habit | 10 | Win 10 matches. | You have won 10 matches. |
| `bl.ach.wins_50` | Fifty Up | 20 | Win 50 matches. | You have won 50 matches. |
| `bl.ach.wins_100` | Hundred Up | 15 | Win 100 matches. | You have won 100 matches. |
| `bl.ach.wins_250` | Serial Winner | 25 | Win 250 matches. | You have won 250 matches. |
| `bl.ach.streak_5` | On Fire | 10 | Win 5 matches in a row. | You won 5 matches in a row. |
| `bl.ach.streak_10` | Unstoppable | 20 | Win 10 matches in a row. | You won 10 matches in a row. |
| `bl.ach.goals_100` | Century of Goals | 10 | Score 100 goals. | Your team has scored 100 goals. |
| `bl.ach.goals_500` | Goal Avalanche | 25 | Score 500 goals. | Your team has scored 500 goals. |
| `bl.ach.level_10` | Rising Star | 10 | Reach level 10. | You reached level 10. |
| `bl.ach.level_20` | Big Name | 15 | Reach level 20. | You reached level 20. |
| `bl.ach.level_30` | Superstar | 20 | Reach level 30. | You reached level 30. |
| `bl.ach.stars_100` | Star Collector | 10 | Collect 100 match stars. | You collected 100 match stars. |
| `bl.ach.hat_trick` | Match Ball | 10 | Score three goals with one player in a match. | One of your players scored a hat trick. |
| `bl.ach.header` | Head First | 5 | Score with a header. | You scored with a header. |
| `bl.ach.long_range` | From Distance | 5 | Score from outside the box. | You scored from outside the box. |
| `bl.ach.skill_goal` | Too Easy | 10 | Score a skill goal: a skill move, then a goal. | You scored a skill goal. |
| `bl.ach.comeback` | Turnaround | 10 | Win a match after falling behind. | You fell behind and still won. |
| `bl.ach.comeback_2` | Never Say Die | 15 | Win a match after being two goals down. | You were two goals down and still won. |
| `bl.ach.last_gasp` | Last Gasp | 15 | Score the winner in the final minute. | You scored the winner in the final minute. |
| `bl.ach.big_win` | Five Star | 10 | Win a match by five goals or more. | You won a match by five goals or more. |
| `bl.ach.clean_sheets_10` | Shut the Door | 10 | Keep 10 clean sheets. | You kept 10 clean sheets. |
| `bl.ach.shootout` | Nerves of Steel | 10 | Win a penalty shootout. | You won a penalty shootout. |
| `bl.ach.blitz_win` | Blitz Winner | 5 | Win a Blitz match. | You won a Blitz match. |
| `bl.ach.legend_win` | Giant Killer | 15 | Win a match on Legend. | You won a match on Legend. |
| `bl.ach.legend_clean` | Untouchable | 15 | Win on Legend without letting a goal in. | You won on Legend without letting a goal in. |
| `bl.ach.all_weather` | All Weather | 10 | Win in the dry, in the rain and in the snow. | You won in the dry, in the rain and in the snow. |
| `bl.ach.night_win` | Under the Lights | 5 | Win a match at night. | You won a match at night. |
| `bl.ach.derby` | Derby Day | 10 | Beat your rival in Road to Glory. | You beat your rival. |
| `bl.ach.style_s` | Showtime | 15 | Earn an S style grade in a match. | You earned an S style grade. |
| `bl.ach.style_all` | Style Master | 20 | Earn an S grade in Quick Match, Blitz, Road to Glory and Club Run. | You earned an S grade in all four modes. |
| `bl.ach.moments_1` | Perfect Moment | 5 | Get three stars on a Moment. | You got three stars on a Moment. |
| `bl.ach.moments_5` | Highlight Reel | 10 | Get three stars on 5 Moments. | You got three stars on 5 Moments. |
| `bl.ach.moments_all` | Moment Maker | 15 | Get three stars on every Moment. | You got three stars on every Moment. |
| `bl.ach.run_3` | On a Run | 5 | Win 3 matches in one Club Run. | You won 3 matches in one Club Run. |
| `bl.ach.run_champion` | Run Champion | 20 | Win all 7 matches of a Club Run. | You won all 7 matches of a Club Run. |
| `bl.ach.run_champion_3` | Run Dynasty | 20 | Finish three Club Runs as champion. | You finished three Club Runs as champion. |
| `bl.ach.days_7` | Full Week | 10 | Reach a 7 day play streak. | You reached a 7 day play streak. |
| `bl.ach.promoted` | Going Up | 10 | Win promotion in Road to Glory. | You won promotion. |
| `bl.ach.champion` | Champions | 15 | Finish top of your league. | You finished top of your league. |
| `bl.ach.national` | National Stage | 10 | Reach the National League. | You reached the National League. |
| `bl.ach.elite` | The Big Time | 15 | Reach the Elite League. | You reached the Elite League. |
| `bl.ach.cup` | Cup Winners | 15 | Win the Blocky Cup. | You won the Blocky Cup. |
| `bl.ach.continental` | Kings of the Continent | 20 | Win the Continental Cup. | You won the Continental Cup. |
| `bl.ach.world` | World Champions | 30 | Win the World Club Cup. | You won the World Club Cup. |
| `bl.ach.treble` | The Treble | 30 | Win the Elite League, the Blocky Cup and the Continental Cup in one season. | You won all three in one season. |
| `bl.ach.stand` | Home Ground | 5 | Build your Main Stand. | You built your Main Stand. |
| `bl.ach.facilities` | Dream Club | 10 | Build all five club facilities. | You built all five club facilities. |
| `bl.ach.dome` | The Dome | 20 | Build The Dome over your stadium. | You built The Dome. |
| `bl.ach.academy` | One of Our Own | 10 | Bring a youth academy player into your squad. | An academy player made your squad. |
| `bl.ach.hall_of_fame` | Hall of Fame | 10 | Get one of your players into the Hall of Fame. | One of your players is in the Hall of Fame. |
| `bl.ach.legacy_5` | Living Legacy | 10 | Reach legacy level 5. | You reached legacy level 5. |
| `bl.ach.new_era` | New Era | 10 | Start a new club as a legend. | You started a new club as a legend. |
| `bl.ach.all_rounder` | All Rounder | 10 | Reach tier III on all five badges. | You reached tier III on all five badges. |
| `bl.ach.collector` | Fresh Look | 5 | Own 10 items from the shop. | You own 10 items from the shop. |
| `bl.ach.finisher.1` | Poacher | 5 | FINISHER badge: 2 goals. | FINISHER badge earned: 2 goals. |
| `bl.ach.finisher.3` | Sharpshooter | 5 | FINISHER badge: 20 goals. | FINISHER badge earned: 20 goals. |
| `bl.ach.finisher.5` | Goal Machine | 10 | FINISHER badge: 55 goals. | FINISHER badge earned: 55 goals. |
| `bl.ach.finisher.8` | Immortal Finisher | 15 | FINISHER badge: 350 goals. | FINISHER badge earned: 350 goals. |
| `bl.ach.playmaker.1` | Link Player | 5 | PLAYMAKER badge: 5 playmaker points (assists, and one for every 10 passes). | PLAYMAKER badge earned: 5 playmaker points. |
| `bl.ach.playmaker.3` | Conductor | 5 | PLAYMAKER badge: 60 playmaker points (assists, and one for every 10 passes). | PLAYMAKER badge earned: 60 playmaker points. |
| `bl.ach.playmaker.5` | Master Architect | 10 | PLAYMAKER badge: 180 playmaker points (assists, and one for every 10 passes). | PLAYMAKER badge earned: 180 playmaker points. |
| `bl.ach.playmaker.8` | Immortal Playmaker | 15 | PLAYMAKER badge: 1,100 playmaker points (assists, and one for every 10 passes). | PLAYMAKER badge earned: 1,100 playmaker points. |
| `bl.ach.wall.1` | Stopper | 5 | WALL badge: 4 wall points (tackles won, and 3 for a clean sheet). | WALL badge earned: 4 wall points. |
| `bl.ach.wall.3` | Enforcer | 5 | WALL badge: 45 wall points (tackles won, and 3 for a clean sheet). | WALL badge earned: 45 wall points. |
| `bl.ach.wall.5` | The Wall | 10 | WALL badge: 135 wall points (tackles won, and 3 for a clean sheet). | WALL badge earned: 135 wall points. |
| `bl.ach.wall.8` | Immortal Defender | 15 | WALL badge: 850 wall points (tackles won, and 3 for a clean sheet). | WALL badge earned: 850 wall points. |
| `bl.ach.magician.1` | Showboat | 5 | MAGICIAN badge: 5 skill moves and men beaten. | MAGICIAN badge earned: 5 skill moves and men beaten. |
| `bl.ach.magician.3` | Nutmeg King | 5 | MAGICIAN badge: 60 skill moves and men beaten. | MAGICIAN badge earned: 60 skill moves and men beaten. |
| `bl.ach.magician.5` | The Magician | 10 | MAGICIAN badge: 165 skill moves and men beaten. | MAGICIAN badge earned: 165 skill moves and men beaten. |
| `bl.ach.magician.8` | Immortal Magician | 15 | MAGICIAN badge: 1,000 skill moves and men beaten. | MAGICIAN badge earned: 1,000 skill moves and men beaten. |
| `bl.ach.keeper.1` | Safe Hands | 5 | KEEPER badge: 2 saves by your keeper. | KEEPER badge earned: 2 saves by your keeper. |
| `bl.ach.keeper.3` | Cat Reflexes | 5 | KEEPER badge: 25 saves by your keeper. | KEEPER badge earned: 25 saves by your keeper. |
| `bl.ach.keeper.5` | Golden Glove | 10 | KEEPER badge: 65 saves by your keeper. | KEEPER badge earned: 65 saves by your keeper. |
| `bl.ach.keeper.8` | Immortal Keeper | 15 | KEEPER badge: 400 saves by your keeper. | KEEPER badge earned: 400 saves by your keeper. |

## Game Center leaderboards

The first three are in App Store Connect since 23 December 2026: score format Integer, submission type Best Score, sort High to Low
(src/meta/leaderboards.ts), pictures in `store-assets/game-center-boards/`. **Best Season was left out on purpose:** the permanent Club Journey
sends it no score, so it would always be empty.

| ID | Name | Type | Description | Suffix |
|---|---|---|---|---|
| `bl.lb.goals` | Goals Scored | Classic | Every goal your team has scored. | goal / goals |
| `bl.lb.wins` | Matches Won | Classic | Every match you have won. | win / wins |
| `bl.lb.streak` | Best Win Streak | Classic | Your most wins in a row. | win / wins |
| `bl.lb.season` | Best Season | Classic | Most XP earned in one monthly season. | XP / XP |

Apple has no calendar-month recurring leaderboard (its longest repeat is 30 days, which drifts off the months), so
Best Season is a Classic board of each player's best month. This is now a legacy compatibility board: permanent
Club Journey IDs submit no score to it. It was never made in App Store Connect; goals, wins and streaks are the active ones.

## Notes for the reviewer (App Review Information)

The words are in [app-review-notes.txt](../store-assets/app-store/metadata/app-review-notes.txt), written for build 9. Paste
them once the contact's name, phone and email are in.

For build 7 beta review, use the current [TestFlight review notes](../store-assets/app-store/metadata/testflight-review-notes.txt),
which also disclose earned-ticket randomized packs and the observed age ratings. Recheck service status before a
public review. Review contact name, phone and email belong to the developer, not a beta tester.

## What the app leaves out (on purpose)

The app hides three web features. `src/platform/native.ts` (`inNativeApp()`) checks for `window.Capacitor`, while
the web and itch builds still expose their browser-specific features:

- **ONLINE:** codes are swapped by hand, with no relay server. They mostly fail on mobile data, and the "this browser"
  room means nothing in an app.
- **BACKUP:** its export is a browser download. iOS backs the app's data up itself.
- **Goal clips:** WebM, which Photos can't save, and the download goes nowhere in an app.

## Later updates

- Increment the Build number for every new upload. TestFlight iterations can keep marketing version 1.0; bump the marketing version for a new App Store release.
- **More ad money, ethically:** a neutral age screen at first launch would let players 13 and over get standard
  (still untracked) ads while younger ones stay child-directed. That needs `ADMOB_KID_SAFE` per player, and the
  privacy page and the questionnaire updated to match.
- **Before you change achievements:** add new ones, never rename or reuse a live id. Apple caps points at 1000.
