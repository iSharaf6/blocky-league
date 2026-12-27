# Google Play release: Blocky League 1.0

_23 December 2026. The Android app is built and tested in the cloud (the **Android app** workflow). Package name
`com.calynx.blockyleague`, version 1.0, build number from `phone.build` in `package.json`._

## The order

| # | Step | Who |
|---|---|---|
| 1 | Play Console account, $25 once: <https://play.google.com/console/signup> | Done, 27 December 2026 |
| 2 | Device check in the Play Console app on a real Android phone (a borrowed one is fine, once) | Owner |
| 3 | Payments profile with bank and tax details | Owner |
| 4 | Upload key, stored as the repository secrets `ANDROID_KEYSTORE_B64` and `ANDROID_KEYSTORE_PASSWORD` | Done, 27 December 2026 (the owner's backup is on the Mac, outside this repository) |
| 5 | AdMob: an Android app with one interstitial and one rewarded unit, ids into `src/platform/adUnits.json` | Done, 27 December 2026 |
| 6 | App record, listing, forms below, first upload to internal testing | Done, 27 December 2026: 12 of 12 dashboard steps. Build 9 is still a draft in internal testing |
| 7 | The 21 products ([PHONES.md](PHONES.md), section 2). The One-time products page is locked until step 3 is done | After step 3 |
| 8 | **Closed test: 12 people opted in for 14 days in a row**, then Apply for production | **Live since 28 December 2026** (approved the same day it was sent, with the owner's yes): build 9, all countries, store page and forms. Testers join through the public Google Group `blocky-league-testers@googlegroups.com` (anyone can join, only the owner sees members or posts). The post to find them is `store-assets/google-play/tester-post.md`; the Play links work only once Google has published the test |

Google's own pages: [testing rule](https://support.google.com/googleplay/android-developer/answer/14151465),
[device check](https://support.google.com/googleplay/android-developer/answer/14316361),
[account types](https://support.google.com/googleplay/android-developer/answer/13634885),
[what is shown publicly](https://support.google.com/googleplay/android-developer/answer/13628312). A personal account that
sells things shows its **full address** on Google Play. An organisation account shows legal name, address, phone and email and needs
a D-U-N-S number (free, up to 30 days); the 12 tester rule is written for personal accounts only.

## The listing

Words: `store-assets/google-play/` (title, short and full description). Pictures: `store-assets/google-play-icon-512.png`,
`store-assets/google-play-feature-1024x500.png`, and the ten in `store-assets/screenshots/play-phone/` for phone and tablets.

| Field | Answer |
|---|---|
| App or game, free or paid | Game, Free |
| Category | Sports |
| Tags | Arcade, Football, Sports, Sports management |
| Contact email | The studio's public address, as on the support page. Phone and website left empty (both optional) |
| Privacy policy | <https://isharaf6.github.io/blocky-league/privacy.html> |
| Pictures | Google takes eight, so 07 (press) and 09 (free kick) are left out, on phone and both tablet sizes |
| AI label on the pictures | Not needed: they are the game drawn by its own engine. The older Imagegen posters in `store-assets/campaign-*` are not used |
| Contains ads | Yes |
| In-app purchases | Yes, $0.99 to $19.99 |
| App access | No sign-in details needed: everything is open without an account |
| Advertising ID | No. The permission is taken out of the app, with the two ad services ones (`AD_ID`, `TOPICS`) |
| Government, financial, health | None |
| Trader (EU) | Yes |

## Data safety

Collected data is encrypted in transit: **Yes**. People can ask for deletion: **Yes**, in the game and at
<https://isharaf6.github.io/blocky-league/support.html#delete-account>.

| Data | Collected | Shared | Why | Optional |
|---|---|---|---|---|
| Approximate location (from the IP address) | Yes | Yes, Google ads | Advertising, analytics, fraud prevention | No |
| App interactions | Yes | Yes, Google ads | Advertising, analytics, fraud prevention | No |
| Crash logs, diagnostics | Yes | Yes, Google ads | Advertising, analytics, fraud prevention | No |
| Device or other IDs (never the advertising id: the permission is taken out) | Yes | Yes, Google ads | Advertising, analytics, fraud prevention | No |
| User IDs | Yes | No | App functionality, account management | Yes, backup only |
| Purchase history | Yes | No | App functionality | Yes, backup only |
| Other user-generated content (the club's name), other actions (the saved game) | Yes | No | App functionality | Yes, backup only |

**Email and name are not ticked, because Google sign-in is off.** Android's only account is the backup with no name, email or
password. If Google sign-in is ever switched on in Supabase, add email and name here first, and change the account method.

The ad rows follow [Google's list for its ad SDK](https://developers.google.com/admob/android/privacy/play-data-disclosure).

## Content rating and audience

- Questionnaire: a game. No violence beyond slide tackles, no fear, sex, language, drugs or gambling. Players cannot talk or share
  content with each other (the apps have no online matches). Digital purchases: **Yes**. Nothing random can be bought.
- The owner completed it on 27 December 2026 (No to everything except Purchases of digital goods). Ratings given: Australia G, North
  America Everyone, Europe PEGI 3, Germany all ages, South Korea all ages, Taiwan general, Saudi Arabia 3, Indonesia 3+, Brazil 14+, 3+
  elsewhere.
- Two judgement calls. Violence is No because nobody fights and the ninjas' swords stay on their backs (Apple's form says infrequent
  cartoon violence). Random items is No because scout tickets are only earned (Apple's form says Yes, as a disclosure). **If tickets or
  packs are ever sold for money, coins or gems, the questionnaire must be answered again.**
- Target audience: **9 to 12 and every older group**, which matches Apple's 9+. This puts the game under Google's Families policy: every
  ad request is already child-directed, G rated and non-personalised, and the app asks for no advertising id.
- Saved 27 December 2026: ages 9 and up, ads suitable for children Yes (AdMob is on Google's certified list from SDK 19.0.0; the app
  uses 25.4), not in the Expert Approved programme (optional).
