#!/usr/bin/env node
// Measures the game on a real iPhone plugged into this Mac. It installs a copy of its own, "Blocky LAB", with the dev
// hooks on (window.__bl), so the player's game and save are never touched.
//
//   node scripts/phone-lab.mjs build                          # build and install the lab copy
//   node scripts/phone-lab.mjs run probe.js "quick=1" [secs]  # open it with that query, run the script, print its answer
//   SCREEN=1 node scripts/phone-lab.mjs run ...               # and, each second, how many new pictures the screen showed
//   node scripts/phone-lab.mjs shot out.png                   # the phone's screen, as it is
//   node scripts/phone-lab.mjs remove                         # take the lab copy off the phone
//
// The script is the body of an async function in the page: `return` what to print (ios/App/App/GameCenterPlugin.swift Lab).
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LAB = 'com.calynx.blockyleague.lab';
const [what, ...rest] = process.argv.slice(2);
const sh = (cmd, args, o = {}) => execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e9, ...o });

function phone() {
  const line = sh('xcrun', ['devicectl', 'list', 'devices']).split('\n').find((l) => /iPhone|iPad/.test(l) && !/unavailable/.test(l));
  const id = line?.match(/[0-9A-F]{8}-[0-9A-F]{16}/)?.[0];
  if (!id) throw new Error('no iPhone: plug it in and unlock it');
  return id;
}

/** Sign `app` with the wildcard development profile already on this Mac. */
function sign(app) {
  const dir = join(homedir(), 'Library/Developer/Xcode/UserData/Provisioning Profiles');
  for (const f of readdirSync(dir)) {
    const text = sh('security', ['cms', '-D', '-i', join(dir, f)], { stdio: ['ignore', 'pipe', 'ignore'] });
    const team = text.match(/<key>application-identifier<\/key>\s*<string>([A-Z0-9]+)\.\*<\/string>/)?.[1];
    if (!team || !/<key>get-task-allow<\/key>\s*<true\/>/.test(text)) continue;
    copyFileSync(join(dir, f), join(app, 'embedded.mobileprovision'));
    const ents = join(ROOT, 'dist-lab-xcode/lab.entitlements');
    writeFileSync(ents, `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>application-identifier</key><string>${team}.${LAB}</string>`
      + `<key>com.apple.developer.team-identifier</key><string>${team}</string><key>get-task-allow</key><true/></dict></plist>`);
    const id = sh('security', ['find-identity', '-v', '-p', 'codesigning']).match(/\) ([0-9A-F]{40}) "Apple Development/)?.[1];
    if (!id) throw new Error('no Apple Development certificate');
    const inner = [];
    try { inner.push(...readdirSync(join(app, 'Frameworks')).map((x) => join(app, 'Frameworks', x))); } catch { /* none */ }
    for (const x of readdirSync(app)) if (/\.(dylib|framework)$/.test(x)) inner.push(join(app, x));
    for (const x of inner) sh('codesign', ['-f', '-s', id, x], { stdio: 'ignore' });
    sh('codesign', ['-f', '-s', id, '--entitlements', ents, app], { stdio: 'ignore' });
    return;
  }
  throw new Error('no wildcard development profile on this Mac');
}

function build() {
  const env = { ...process.env, NODE_ENV: 'development' };
  sh('npx', ['vite', 'build', '--mode', 'development', '--outDir', 'dist-lab', '--emptyOutDir', '--logLevel', 'error'], { env, stdio: 'inherit' });
  sh('npx', ['cap', 'copy', 'ios'], { env: { ...process.env, BL_WEBDIR: 'dist-lab' } });
  const plist = join(ROOT, 'ios/App/App/Info.plist');
  const lab = join(ROOT, 'ios/App/App/Info-lab.plist');
  copyFileSync(plist, lab);
  writeFileSync(lab, readFileSync(lab, 'utf8').replace('<string>Blocky League</string>', '<string>Blocky LAB</string>'));
  const app = join(ROOT, 'dist-lab-xcode/Build/Products/Debug-iphoneos/App.app');
  try {
    // Built unsigned, then signed here with the team's wildcard development profile: no new app id is registered, and
    // Game Center and Sign in with Apple stay with the real app.
    const out = sh('xcodebuild', ['-project', 'App.xcodeproj', '-scheme', 'App', '-configuration', 'Debug', '-destination', 'generic/platform=iOS',
      '-derivedDataPath', join(ROOT, 'dist-lab-xcode'), `PRODUCT_BUNDLE_IDENTIFIER=${LAB}`, 'INFOPLIST_FILE=App/Info-lab.plist',
      'CODE_SIGNING_ALLOWED=NO', 'build'], { cwd: join(ROOT, 'ios/App'), stdio: ['ignore', 'pipe', 'pipe'] });
    console.log(out.match(/\*\* BUILD \w+ \*\*/)?.[0] ?? 'no result');
    sign(app);
  } catch (e) {
    console.log(String(e.stdout ?? e).split('\n').filter((l) => /error:|FAILED/.test(l)).slice(0, 12).join('\n'));
    process.exit(1);
  } finally {
    rmSync(lab, { force: true });
    // (The real app's own bundle goes back where it was.)
    sh('npx', ['cap', 'copy', 'ios']);
  }
  sh('xcrun', ['devicectl', 'device', 'install', 'app', '--device', phone(), app]);
  console.log('Blocky LAB is on the phone');
}

function run(file, query = 'quick=1', secs = '90') {
  const env = JSON.stringify({ BLOCKY_LAB: readFileSync(file, 'utf8'), BLOCKY_LAB_QUERY: query, ...(process.env.SCREEN ? { BLOCKY_LAB_SCREEN: '1' } : {}) });
  const child = spawn('xcrun', ['devicectl', 'device', 'process', 'launch', '--console', '--terminate-existing', '--device', phone(), '--environment-variables', env, LAB], { cwd: ROOT });
  const stop = (code) => {
    child.kill('SIGINT');
    setTimeout(() => process.exit(code), 300);
  };
  const timer = setTimeout(() => {
    console.log('TIMED OUT');
    stop(1);
  }, 1000 * Number(secs));
  let rest = '';
  const read = (d) => {
    rest += d;
    const lines = rest.split('\n');
    rest = lines.pop();
    for (const l of lines) {
      if (/LAB |\[perf\]|\[lab\]|JS Eval error|Uncaught|ERROR:/.test(l)) console.log(l.slice(0, 1500));
      if (l.includes('LAB DONE') || l.includes('never came up') || l.includes('failed to launch')) {
        clearTimeout(timer);
        stop(0);
      }
    }
  };
  child.stdout.on('data', read);
  child.stderr.on('data', read);
}

if (what === 'build') build();
else if (what === 'run' && rest[0]) run(...rest);
else if (what === 'shot' && rest[0]) sh('xcrun', ['devicectl', 'device', 'capture', 'screenshot', '--device', phone(), '--destination', rest[0]]);
else if (what === 'remove') sh('xcrun', ['devicectl', 'device', 'uninstall', 'app', '--device', phone(), LAB]);
else {
  console.error('usage: node scripts/phone-lab.mjs build | run <script.js> [query] [seconds] | shot <out.png> | remove');
  process.exit(2);
}
