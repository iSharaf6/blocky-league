/**
 * AdMob in the iPhone / iPad and Android apps (platform/ads.ts, provider 'app'): Google's ads for apps (AdSense is its
 * websites-only sister, and is not allowed inside one). The ids are in adUnits.json, the one place to change them:
 * until the owner's own are there they are Google's TEST ids, whose ads show and earn nothing. The app ids in it reach
 * Info.plist and strings.xml through scripts/native-shell.mjs. See docs/PHONES.md.
 */
import units from './adUnits.json';
import { nativePlatform } from './native';

export interface AdUnits {
  interstitial: string;
  rewarded: string;
}

/** This phone's ad units (AdMob gives each store's app its own). */
export function adUnits(): AdUnits {
  return nativePlatform() === 'android' ? units.android : units.ios;
}

/** Still on Google's test ids (a test build: fine to play, earns nothing). */
export function adTestIds(): boolean {
  return adUnits().rewarded.startsWith('ca-app-pub-3940256099942544/');
}

/**
 * Kid-safe ads. Blocky League is made to appeal to kids, so every request is child-directed (COPPA) and under the
 * age of consent (GDPR): family-rated (G) ads only, never personalised, no tracking prompt. It earns less per ad
 * than tracked ads, and it is the line for a game kids play. A neutral age screen could lift it for older players
 * later.
 */
export const ADMOB_KID_SAFE = true;
