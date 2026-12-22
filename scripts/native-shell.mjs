#!/usr/bin/env node
// Keeps the two phone projects in step with the game. Run by `npm run ios` and `npm run android`, before `cap sync`.
//
//   node scripts/native-shell.mjs ios|android    # AdMob app id and version number into that project
//   node scripts/native-shell.mjs android-art    # the Android launcher icons, from store-assets/ios-app-icon-1024.png
//
// AdMob ids live in ONE place, src/platform/adUnits.json (the ad units go into the game's own bundle from there, the
// app id into Info.plist / strings.xml from here). The version both stores show is package.json "phone": raise
// `build` for every upload.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
/** Google's public demo publisher: its ads show and pay nothing. */
export const TEST_PUBLISHER = 'ca-app-pub-3940256099942544';

const json = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));

export function setOnce(text, pattern, value, what) {
  const hits = [...text.matchAll(new RegExp(pattern.source, `${pattern.flags.replace('g', '')}g`))];
  if (!hits.length) throw new Error(`${what} not found`);
  return text.replace(new RegExp(pattern.source, `${pattern.flags.replace('g', '')}g`), (_, before, after) => `${before}${value}${after}`);
}

/** Problems with the ids themselves: wrong shape, or an app and its units from different accounts. */
export function adProblems(units) {
  const out = [];
  for (const os of ['ios', 'android']) {
    const u = units[os] ?? {};
    if (!/^ca-app-pub-\d{16}~\d{10}$/.test(u.app ?? '')) out.push(`${os} app id is not an AdMob app id (it has a ~)`);
    for (const k of ['interstitial', 'rewarded']) {
      if (!/^ca-app-pub-\d{16}\/\d{10}$/.test(u[k] ?? '')) out.push(`${os} ${k} is not an AdMob ad unit id (it has a /)`);
    }
    const pubs = new Set([u.app, u.interstitial, u.rewarded].map((x) => String(x).slice(0, 27)));
    if (pubs.size > 1) out.push(`${os} ids come from different AdMob accounts`);
  }
  if (units.ios?.interstitial === units.android?.interstitial) out.push('iPhone and Android share an ad unit: AdMob needs one app each');
  return out;
}

function write(path, edit) {
  const file = join(ROOT, path);
  const before = readFileSync(file, 'utf8');
  const after = edit(before);
  if (after !== before) writeFileSync(file, after);
  console.log(`  ${after === before ? 'same   ' : 'updated'} ${path}`);
}

function sync(os) {
  const units = json('src/platform/adUnits.json');
  const phone = json('package.json').phone;
  const problems = adProblems(units);
  if (problems.length) throw new Error(problems.join('; '));
  if (!/^\d+\.\d+(\.\d+)?$/.test(phone?.version ?? '') || !Number.isInteger(phone?.build)) throw new Error('package.json "phone" needs { version: "1.0", build: 8 }');
  if (os === 'ios') {
    write('ios/App/App/Info.plist', (t) => setOnce(t, /(<key>GADApplicationIdentifier<\/key>\s*<string>)[^<]*(<\/string>)/, units.ios.app, 'GADApplicationIdentifier'));
    write('ios/App/App.xcodeproj/project.pbxproj', (t) => setOnce(
      setOnce(t, /(MARKETING_VERSION = )[^;]*(;)/, phone.version, 'MARKETING_VERSION'), /(CURRENT_PROJECT_VERSION = )[^;]*(;)/, phone.build, 'CURRENT_PROJECT_VERSION'));
  } else {
    write('android/app/src/main/res/values/strings.xml', (t) => setOnce(t, /(<string name="admob_app_id" translatable="false">)[^<]*(<\/string>)/, units.android.app, 'admob_app_id'));
    write('android/app/build.gradle', (t) => setOnce(
      setOnce(t, /(versionName ")[^"]*(")/, phone.version, 'versionName'), /(versionCode )\d+(\b)/, phone.build, 'versionCode'));
  }
  if (units[os].app.startsWith(TEST_PUBLISHER)) {
    console.warn(`  NOTE: ${os} is still on Google's test ads. They show, and earn nothing. Put your own ids in src/platform/adUnits.json (docs/PHONES.md)`);
  }
}

/** Launcher icons: the square ball on its flat yellow (values/colors.xml has the same one), small enough that every phone maker's mask clears them. */
async function androidArt() {
  const { default: sharp } = await import('sharp');
  const icon = join(ROOT, 'store-assets/ios-app-icon-1024.png');
  if (!existsSync(icon)) throw new Error('store-assets/ios-app-icon-1024.png is missing');
  const yellow = { r: 0xff, g: 0xd2, b: 0x3a, alpha: 1 };
  for (const [name, k] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
    const dir = join(ROOT, `android/app/src/main/res/mipmap-${name}`);
    const full = Math.round(108 * k);
    const art = Math.round(72 * k); // the ball's corners stay in the 66 dp circle no mask cuts
    const inset = Math.floor((full - art) / 2);
    await sharp({ create: { width: full, height: full, channels: 4, background: yellow } })
      .composite([{ input: await sharp(icon).resize(art, art).toBuffer(), left: inset, top: inset }]).png().toFile(join(dir, 'ic_launcher_foreground.png'));
    const size = Math.round(48 * k);
    const plain = await sharp(icon).resize(size, size).ensureAlpha().png().toBuffer();
    for (const [file, r] of [['ic_launcher', size * 0.2], ['ic_launcher_round', size / 2]]) {
      const mask = Buffer.from(`<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${r}" fill="#fff"/></svg>`);
      const src = file === 'ic_launcher_round'
        ? await sharp({ create: { width: size, height: size, channels: 4, background: yellow } })
          .composite([{ input: await sharp(icon).resize(Math.round(size * 0.86)).toBuffer(), gravity: 'centre' }]).png().toBuffer()
        : plain;
      await sharp(src).composite([{ input: mask, blend: 'dest-in' }]).png().toFile(join(dir, `${file}.png`));
    }
  }
  console.log('  updated android launcher icons');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const what = process.argv[2];
  if (what === 'android-art') await androidArt();
  else if (what === 'ios' || what === 'android') sync(what);
  else {
    console.error('usage: node scripts/native-shell.mjs ios|android|android-art');
    process.exit(2);
  }
}
