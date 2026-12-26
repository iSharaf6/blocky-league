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
| 6 | App record, listing, forms below, first upload to internal testing | |
| 7 | The 21 products ([PHONES.md](PHONES.md), section 2). They need an uploaded build first | |
| 8 | **Closed test: 12 people opted in for 14 days in a row**, then Apply for production | Owner finds the people |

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
| Website, privacy policy | <https://isharaf6.github.io/blocky-league/>, <https://isharaf6.github.io/blocky-league/privacy.html> |
| Contains ads | Yes |
| In-app purchases | Yes, $0.99 to $19.99 |
| App access | Everything is open without an account |

## Data safety

Collected data is encrypted in transit: **Yes**. People can ask for deletion: **Yes**, in the game and at
<https://isharaf6.github.io/blocky-league/support.html#delete-account>.

| Data | Collected | Shared | Why | Optional |
|---|---|---|---|---|
| Approximate location (from the IP address) | Yes | Yes, Google ads | Advertising, analytics, fraud prevention | No |
| App interactions | Yes | Yes, Google ads | Advertising, analytics, fraud prevention | No |
| Crash logs, diagnostics | Yes | Yes, Google ads | Advertising, analytics, fraud prevention | No |
| Device or other IDs (never the advertising id: the permission is taken out) | Yes | Yes, Google ads | Advertising, analytics, fraud prevention | No |
| Email, name, user IDs | Yes | No | App functionality, account management | Yes, sign-in only |
| Purchase history | Yes | No | App functionality | Yes, sign-in only |
| Other user content (the saved game) | Yes | No | App functionality | Yes, sign-in only |

Check the ad rows against [Google's list for its ad SDK](https://developers.google.com/admob/android/privacy/play-data-disclosure)
on the day the form is filled in.

## Content rating and audience

- Questionnaire: a game. No violence beyond slide tackles, no fear, sex, language, drugs or gambling. Players cannot talk or share
  content with each other (the apps have no online matches). Digital purchases: **Yes**. Nothing random can be bought.
- Target audience: **9 to 12 and every older group**, which matches Apple's 9+. This puts the game under Google's Families policy: every
  ad request is already child-directed, G rated and non-personalised, and the app asks for no advertising id.
