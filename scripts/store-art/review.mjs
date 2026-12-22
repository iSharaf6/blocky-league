#!/usr/bin/env node
// The one page to look the App Store listing over before it goes up: store-assets/app-store/index.html, made from the very
// files that are uploaded (pictures, words, the icon) and the product list in docs/PHONES.md, so it never tells another story.
//
//   node scripts/store-art/review.mjs
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const APP = join(ROOT, 'store-assets/app-store');
const read = (p) => readFileSync(join(APP, 'metadata', p), 'utf8').trim();
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const font = readFileSync(join(ROOT, 'node_modules/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff2')).toString('base64');
// (Inside the page: a preview may only read the page's own folder.)
const icon = readFileSync(join(ROOT, 'store-assets/ios-app-icon-1024.png')).toString('base64');
const phone = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).phone;
const title = (f) => f.replace(/^\d+-|\.png$/g, '').replace(/-/g, ' ').toUpperCase();
const shots = (set) => readdirSync(join(APP, 'screenshots', set)).filter((f) => f.endsWith('.png')).sort()
  .map((f, i) => `<figure><a href="screenshots/${set}/${f}" target="_blank"><img src="screenshots/${set}/${f}" alt="${title(f)}" loading="lazy"></a><figcaption><b>${i + 1}</b>${title(f)}</figcaption></figure>`).join('');
const words = (lang, name) => `<section><h2>${name}</h2><dl>
  <dt>NAME</dt><dd class="big">${esc(read(`${lang}/name.txt`))}</dd><dt>SUBTITLE</dt><dd>${esc(read(`${lang}/subtitle.txt`))}</dd>
  <dt>TOP LINE</dt><dd>${esc(read(`${lang}/promotional-text.txt`))}</dd><dt>SEARCH WORDS</dt><dd>${esc(read(`${lang}/keywords.txt`)).replace(/,/g, ', ')}</dd>
  <dt>DESCRIPTION</dt><dd class="long">${esc(read(`${lang}/description.txt`))}</dd></dl></section>`;
const products = [...readFileSync(join(ROOT, 'docs/PHONES.md'), 'utf8').matchAll(/^\| `(bl\.[^`]+)` \| [^|]+ \| (\$[\d.]+) \| (.+?) \|$/gm)]
  .map(([, , price, what]) => `<tr><td>${esc(what.replace(/\*\*/g, ''))}</td><td class="price">${price}</td></tr>`);

writeFileSync(join(APP, 'index.html'), `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Blocky League on the App Store</title>
<style>
@font-face{font-family:L;src:url(data:font/woff2;base64,${font})}
*{box-sizing:border-box}body{margin:0;background:#fbfbf4;color:#26262e;font:17px/1.5 system-ui,sans-serif}
h1,h2,b,button,dt,.price,.big,figcaption{font-family:L,sans-serif;font-weight:400;letter-spacing:.4px}
header{display:flex;align-items:center;gap:20px;padding:20px 28px;background:#5cc8f5;border-bottom:6px solid #26262e}
header img{width:104px;border-radius:23px}h1{font-size:34px;line-height:1.1;margin:0}header p{margin:4px 0 0;font-size:18px}
nav{display:flex;gap:10px;padding:14px 28px;position:sticky;top:0;background:#fbfbf4;z-index:2;flex-wrap:wrap}
button{font-size:17px;padding:9px 16px;background:#fff;color:#26262e;border:3px solid #26262e;border-bottom-width:6px;cursor:pointer}
button[aria-pressed=true]{background:#ffd23a}button:focus-visible{outline:3px solid #2f7de1;outline-offset:2px}
main{padding:4px 28px 40px;max-width:1500px}main>div[hidden]{display:none}h2{font-size:22px;margin:18px 0 10px}
.top{display:grid;gap:18px;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));align-items:start}
.shots{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(270px,1fr))}
figure{margin:0}img{display:block;width:100%;border:3px solid #26262e}header img{border:0}
figcaption{padding:7px 0;font-size:17px}figcaption b{display:inline-block;min-width:26px;margin-right:9px;text-align:center;background:#26262e;color:#ffd23a}
.two{display:grid;gap:28px;grid-template-columns:repeat(auto-fit,minmax(270px,1fr))}dl{margin:0}dt{color:#1d6fd0;margin-top:12px}dd{margin:0;overflow-wrap:anywhere}
.big{font-size:24px}.long{white-space:pre-line}table{border-collapse:collapse;width:100%;max-width:900px}td{padding:9px 12px;border-bottom:2px solid #dedbd0}.price{font-size:20px;text-align:right}
</style>
<header><img src="data:image/png;base64,${icon}" alt="The app icon"><div><h1>${esc(read('en-US/name.txt'))}</h1><p>${esc(read('en-US/subtitle.txt'))}</p><p>Version ${phone.version}, build ${phone.build}. Free.</p></div></header>
<nav aria-label="Parts">${[['page', 'PICTURES'], ['ipad', 'IPAD'], ['words', 'WORDS'], ['buy', 'PURCHASES'], ['apple', 'NOTE TO APPLE']].map(([id, t], i) => `<button data-p="${id}" aria-pressed="${i === 0}">${t}</button>`).join('')}</nav>
<main>
<div id="page"><div class="top"><figure><img src="creative/header-3840x1646.png" alt="Header"><figcaption>HEADER</figcaption></figure><figure><img src="creative/search-3840x2560.png" alt="Search picture"><figcaption>SEARCH PICTURE</figcaption></figure></div>
<h2>IPHONE SCREENSHOTS, IN ORDER</h2><div class="shots">${shots('iphone-large')}</div></div>
<div id="ipad" hidden><h2>IPAD SCREENSHOTS, IN ORDER</h2><div class="shots">${shots('ipad-13')}</div></div>
<div id="words" hidden><div class="two">${words('en-US', 'UNITED STATES')}${words('en-AU', 'AUSTRALIA')}</div></div>
<div id="buy" hidden><h2>${products.length} PURCHASES, PRICES IN US DOLLARS</h2><table>${products.join('')}</table></div>
<div id="apple" hidden><h2>WHAT THE REVIEWER IS TOLD</h2><p class="long" style="max-width:900px">${esc(read('app-review-notes.txt'))}</p></div>
</main>
<script>
const all=[...document.querySelectorAll('nav button')];
for(const b of all)b.addEventListener('click',()=>{for(const o of all){o.setAttribute('aria-pressed',String(o===b));document.getElementById(o.dataset.p).hidden=o!==b}scrollTo(0,0)});
</script></html>
`);
console.log(`store-assets/app-store/index.html: ${products.length} products`);
