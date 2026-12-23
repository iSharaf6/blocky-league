#!/usr/bin/env node
// Asks the game's page inside the Android test build something, over the web view's debugging socket (debug builds only;
// scripts/android-smoke.sh). Prints the answer as JSON.
//
//   node scripts/webview.mjs "document.title"
//   node scripts/webview.mjs --until "!!document.querySelector('.hub-hero')" 40   # wait up to 40 s for it to be true
import { execFileSync } from 'node:child_process';

const until = process.argv[2] === '--until';
const code = process.argv[until ? 3 : 2];
const limit = Date.now() + 1000 * (until ? Number(process.argv[4] ?? 30) : 8);
const PORT = 9333;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ask() {
  const sockets = execFileSync('adb', ['shell', 'cat', '/proc/net/unix'], { encoding: 'utf8' }).match(/webview_devtools_remote_\d+/g);
  if (!sockets) throw new Error('no web view');
  execFileSync('adb', ['forward', `tcp:${PORT}`, `localabstract:${sockets.at(-1)}`]);
  const pages = await (await fetch(`http://127.0.0.1:${PORT}/json`, { signal: AbortSignal.timeout(3000) })).json();
  const page = pages.find((p) => p.type === 'page' && p.url.startsWith('https://localhost'));
  if (!page) throw new Error('no page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('no answer')), 15000);
      ws.onerror = () => reject(new Error('socket'));
      ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: code, returnByValue: true, awaitPromise: true } }));
      ws.onmessage = (m) => {
        const r = JSON.parse(m.data);
        if (r.id !== 1) return;
        clearTimeout(timer);
        if (r.result?.exceptionDetails) reject(new Error(r.result.exceptionDetails.exception?.description ?? 'threw'));
        else resolve(r.result?.result?.value ?? null);
      };
    });
  } finally {
    ws.close();
  }
}

let last = 'nothing';
for (;;) {
  try {
    const v = await ask();
    if (!until || v) {
      console.log(JSON.stringify(v));
      process.exit(0);
    }
    last = JSON.stringify(v);
  } catch (e) {
    last = String(e.message ?? e);
  }
  if (Date.now() > limit) {
    console.log(`TIMED OUT: ${last}`);
    process.exit(1);
  }
  await sleep(700);
}
