import { describe, expect, it } from 'vitest';
// @ts-expect-error (a plain Node script, shared with the npm commands)
import { adProblems, setOnce } from '../scripts/native-shell.mjs';
import units from '../src/platform/adUnits.json';

// This game typechecks against browser types; the source checks read files with Node 22+.
declare const process: { getBuiltinModule(id: 'node:fs'): { readFileSync(path: string, enc: 'utf8'): string } };
const { readFileSync } = process.getBuiltinModule('node:fs');

/** The two phone projects (ios/, android/): what a store build must carry, and that both agree with the game. */
const read = (path: string) => readFileSync(path, 'utf8');
const pkg = JSON.parse(read('package.json')) as { phone: { version: string; build: number } };
const plist = read('ios/App/App/Info.plist');
const swift = read('ios/App/App/GameCenterPlugin.swift');
const manifest = read('android/app/src/main/AndroidManifest.xml');
const gradle = read('android/app/build.gradle');
const activity = read('android/app/src/main/java/com/calynx/blockyleague/MainActivity.java');

describe('AdMob ids: one place for both phones', () => {
  it('are well formed, and the app id in each project is the one in adUnits.json', () => {
    expect(adProblems(units)).toEqual([]);
    expect(plist).toContain(`<string>${units.ios.app}</string>`);
    expect(read('android/app/src/main/res/values/strings.xml')).toContain(`>${units.android.app}<`);
    expect(manifest).toContain('com.google.android.gms.ads.APPLICATION_ID');
  });

  it('a pasted mix-up is caught: a unit where the app id goes, two accounts, one unit for both phones', () => {
    const good = {
      ios: { app: 'ca-app-pub-1111111111111111~2222222222', interstitial: 'ca-app-pub-1111111111111111/3333333333', rewarded: 'ca-app-pub-1111111111111111/4444444444' },
      android: { app: 'ca-app-pub-1111111111111111~5555555555', interstitial: 'ca-app-pub-1111111111111111/6666666666', rewarded: 'ca-app-pub-1111111111111111/7777777777' },
    };
    expect(adProblems(good)).toEqual([]);
    expect(adProblems({ ...good, ios: { ...good.ios, app: good.ios.rewarded } })).toHaveLength(1);
    expect(adProblems({ ...good, ios: { ...good.ios, rewarded: 'ca-app-pub-9999999999999999/4444444444' } })).toHaveLength(1);
    expect(adProblems({ ...good, android: { ...good.android, interstitial: good.ios.interstitial } })).toHaveLength(1);
  });

  it('writes a value between its marks, and says so when they are gone', () => {
    expect(setOnce('versionCode 7\n', /(versionCode )\d+(\b)/, 8, 'versionCode')).toBe('versionCode 8\n');
    expect(() => setOnce('nothing', /(versionCode )\d+(\b)/, 8, 'versionCode')).toThrow('versionCode not found');
  });
});

describe('both phones are the same game', () => {
  it('carry the one version number', () => {
    expect(read('ios/App/App.xcodeproj/project.pbxproj').match(/CURRENT_PROJECT_VERSION = (\d+);/g)).toEqual(Array(2).fill(`CURRENT_PROJECT_VERSION = ${pkg.phone.build};`));
    expect(gradle).toContain(`versionCode ${pkg.phone.build}`);
    expect(gradle).toContain(`versionName "${pkg.phone.version}"`);
  });

  it('are landscape only', () => {
    expect(plist).not.toContain('UIInterfaceOrientationPortrait');
    expect(manifest).toContain('android:screenOrientation="sensorLandscape"');
  });

  it('answer the same plugin calls (platform/device.ts, haptics.ts, review.ts)', () => {
    for (const [name, calls] of [['DeviceState', ['get', 'kick']], ['Haptics', ['impact', 'pattern', 'selection', 'notify', 'prepare']], ['AppReview', ['request']]] as const) {
      const java = read(`android/app/src/main/java/com/calynx/blockyleague/${name}Plugin.java`);
      expect(java).toContain(`@CapacitorPlugin(name = "${name}")`);
      expect(activity).toContain(`registerPlugin(${name}Plugin.class);`);
      expect(swift).toContain(`public let jsName = "${name}"`);
      for (const c of calls) {
        expect(java, `${name}.${c} on Android`).toMatch(new RegExp(`@PluginMethod\\s+public void ${c}\\(PluginCall call\\)`));
        expect(swift, `${name}.${c} on iPhone`).toContain(`CAPPluginMethod(name: "${c}"`);
      }
    }
    // (Registered before the bridge is made, or they are never there.)
    expect(activity.indexOf('registerPlugin(')).toBeLessThan(activity.indexOf('super.onCreate('));
  });

  it('bring the game back when the system takes the page away', () => {
    expect(activity).toMatch(/onRenderProcessGone[\s\S]*recreate\(\)[\s\S]*return true;/);
    expect(swift).toContain('pageWatch.start(self)');
    expect(read('src/main.ts')).toContain('__blAlive = true');
  });
});

describe('kid safe on Android too', () => {
  it('asks for no advertising id, and for nothing but the network and the motor', () => {
    for (const p of ['com.google.android.gms.permission.AD_ID', 'android.permission.ACCESS_ADSERVICES_AD_ID', 'android.permission.ACCESS_ADSERVICES_TOPICS']) {
      expect(manifest).toContain(`"${p}" tools:node="remove"`);
    }
    expect(manifest).toMatch(/SCHEDULE_EXACT_ALARM"\s+tools:node="remove"/);
    expect([...manifest.matchAll(/uses-permission android:name="([^"]+)" \/>/g)].map((m) => m[1])).toEqual(['android.permission.INTERNET', 'android.permission.VIBRATE']);
  });

  it('keeps the upload key out of Git', () => {
    const ignore = read('android/.gitignore');
    for (const line of ['*.jks', '*.keystore', 'keystore.properties']) expect(ignore.split('\n')).toContain(line);
  });
});
