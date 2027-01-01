// 日本語タブで、かっこの中で改行した文（配列・関数の呼び出し）が 1 つの文として読まれ、続きの行に行番号が付かず、実行でき、
// 書いている途中（閉じる前）は次の行を巻きこまないことの確かめ。
//   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-japanese-wrapped-lines.mjs
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL.replace(/\/$/, '');
const b = await chromium.launch(); const c = await b.newContext({ viewport: { width: 1300, height: 760 }, locale: 'ja-JP', permissions: ['clipboard-read', 'clipboard-write'] }); const p = await c.newPage(); p.setDefaultTimeout(6000);
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto(`${BASE}/?tab=japanese&ruby_version=2&no_beforeunload=1&class_hours=sun-sat%2000:00-24:00`);
await p.waitForFunction(() => window.monacoEditor?.getModel()?.getLanguageId() === 'dncl', null, { timeout: 25000 }); await p.waitForTimeout(1500);
let failed = 0; const say = (name, ok, more) => { if (!ok) failed++; console.log(ok ? '○' : '×', name, ok ? '' : JSON.stringify(more)); };
const put = async t => { await p.evaluate(t => { const e = window.monacoEditor; e.setValue(t); e.focus(); }, t); await p.waitForTimeout(1200); };
const marks = () => p.evaluate(() => window.monaco ? window.monaco.editor.getModelMarkers({}).filter(m => m.severity === 8).map(m => `${m.startLineNumber}:${m.message}`) : [...document.querySelectorAll('.squiggly-error')].map(() => '波線'));
const numbers = () => p.evaluate(() => [...document.querySelectorAll('.monaco-editor .margin-view-overlays > div')].sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top)).map(e => (e.querySelector('.line-numbers')?.textContent || '').trim()));
const P = 'Data = [3, 18,\n        29]\nkazu = 要素数(Data)\nもし kazu > 2 ならば:\n    a = 乱数(1,\n      kazu)\nそうでなければ:\n    a = 0\nb = Data[1] + a\n';
await put(P); say('誤りが出ない', (await marks()).length === 0, await marks());
const n = await numbers(); say('続きの行に番号が付かない', n[1] === '' && n[5] === '' && /1/.test(n[0]) && /2/.test(n[2]) && /7/.test(n[8]), n);
await p.screenshot({ path: process.env.SHOT || '/tmp/wrapped.png' });
await p.locator('[data-testid="ruby-toolbar-execute"]').click(); await p.waitForTimeout(2500);
const run = { t: await p.evaluate(() => window.monacoEditor.getValue()) };
say('実行しても文が変わらない', run.t === P, run.t); 
await p.locator('[data-testid="ruby-toolbar-more-menu"]').click(); await p.locator('[data-testid="ruby-toolbar-menu-copy-problem-form"]').click(); await p.waitForTimeout(500);
const copied = await p.evaluate(() => navigator.clipboard.readText()); console.log(copied); say('問題の形のコピーも、続きの行に番号が無い', copied.split('\n').filter(l => /^\(\d+\)/.test(l)).length === 7, copied);
await put(copied); say('コピーした形を入れなおすと誤りが出ない', (await marks()).length === 0, await marks());
await put('a = 1\n表示する(a\nb = 2\n'); const m = await marks(); say('閉じ忘れは、その行の誤りになる', m.length === 1 && m[0].startsWith('2:'), m);
// 打って書く: かっこの中で改行しても、閉じる字が余らない（両方のタブ）
const typing = async (tab, before, text) => { await put(before); await p.evaluate(() => window.monacoEditor.setPosition({ lineNumber: 2, column: 1 })); for (const k of text) { if (k === '\n') await p.keyboard.press('Enter'); else await p.keyboard.type(k); await p.waitForTimeout(40); } await p.waitForTimeout(1200);
  const got = await p.evaluate(() => window.monacoEditor.getModel().getValue(1)); say(`${tab}: 打って書く ${JSON.stringify(text)}`, got.replace(/ +/g, '') === (before + text).replace(/ +/g, '') && (await marks()).length === 0, [got, await marks()]); };
await typing('日本語', 'a = 1\n', 'T = [1,\n2]\nc = T[1]'); await typing('日本語', 'a = 1\n', 'c = (1\n+ 2)\nd = "あ"');
await p.goto(`${BASE}/?tab=ruby&ruby_version=2&no_beforeunload=1&class_hours=sun-sat%2000:00-24:00`); await p.waitForFunction(() => window.monacoEditor?.getModel()?.getLanguageId() === 'smalruby', null, { timeout: 25000 }); await p.waitForTimeout(1500);
await typing('ルビー', '$a = 1\n', '$t = [1,\n2]\n$c = $t[1]');
console.log('ページのエラー', errs.length, errs.slice(0, 2)); await b.close(); process.exit(failed || errs.length ? 1 : 0);
