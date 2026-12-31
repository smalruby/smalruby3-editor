// ルビータブ・日本語タブで、ふつうの打鍵でない入れ方（日本語の変換中・Windows の改行の貼り付け・絵文字・複数カーソル・早打ち）をしても、
// 文とカーソルが守られることの確かめ。
//   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-text-tab-input-ways.mjs <ruby|japanese>
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL.replace(/\/$/, ''); const TAB = process.argv[2] || 'ruby'; const RUBY = TAB === 'ruby'; const id = RUBY ? 'smalruby' : 'dncl';
const b = await chromium.launch(); const c = await b.newContext({ viewport: { width: 1300, height: 700 }, locale: 'ja-JP', permissions: ['clipboard-read', 'clipboard-write'] }); const p = await c.newPage(); p.setDefaultTimeout(5000);
const errs = []; p.on('pageerror', e => errs.push(e.message)); const cdp = await c.newCDPSession(p);
await p.goto(`${BASE}/?tab=${TAB}&ruby_version=2&no_beforeunload=1&class_hours=sun-sat%2000:00-24:00`, { timeout: 60000 });
await p.waitForFunction(i => window.monacoEditor?.getModel()?.getLanguageId() === i, id, { timeout: 25000 }); await p.waitForTimeout(1500);
const w = ms => p.waitForTimeout(ms); const ev = (f, a) => p.evaluate(f, a);
const st = () => ev(() => { const e = window.monacoEditor, q = e.getPosition(); return { t: e.getModel().getValue(1), l: q.lineNumber, c: q.column, line: e.getModel().getLineContent(q.lineNumber) }; });
const START = RUBY ? '# メモ\nwhen_flag_clicked do\n  say("あ")\n  say("い")\nend\n' : '# メモ\nx = "あ"\ny = "い"\n表示する(x)\n';
const [LINE, COL] = RUBY ? [3, 9] : [2, 7]; // 「あ」の後ろ
const start = async (t = START, l = LINE, col = COL) => { await ev(([t, l, col]) => { const e = window.monacoEditor; e.setValue(t); e.focus(); e.setPosition({ lineNumber: l, column: col }); }, [t, l, col]); await w(900); };
let failed = 0; const say = (name, ok, more = '') => { if (!ok) failed++; console.log(ok ? '○' : '×', TAB, name, ok ? '' : more); };
const compose = async (steps, middle = async () => {}) => { for (const s of steps) { await cdp.send('Input.imeSetComposition', { text: s, selectionStart: s.length, selectionEnd: s.length }); await w(60); } await middle(); await cdp.send('Input.insertText', { text: steps[steps.length - 1] }); await w(700); };
const want = START.replace('あ', 'あ漢字'); const near = s => JSON.stringify(s.t) + ` ${s.l}:${s.c}`;
const IME = { そのまま: async () => {}, 八秒待つ: () => w(8000), 旗: async () => { await ev(() => window.smalruby.vm.greenFlag()); await w(900); }, 別のスプライトの更新: async () => { await ev(() => window.smalruby.vm.emitTargetsUpdate()); await w(500); }, 変数の追加: async () => { await ev(() => { const { vm } = window.smalruby; vm.runtime.getTargetForStage().createVariable('v' + Date.now(), 'v', ''); vm.emitWorkspaceUpdate(); }); await w(900); } };
for (const [name, f] of Object.entries(IME)) { try { await start(); await compose(['か', 'かん', 'かんじ', '漢字'], f); const s = await st(); say(`変換中に ${name}`, s.t === want && s.l === LINE && s.c === COL + 2, near(s)); } catch (e) { say(`変換中に ${name}`, false, e.message.split('\n')[0]); } }
await start(); await p.keyboard.type('1'); await w(5); await compose(['に', '二']); await p.keyboard.type('3'); await w(700); { const s = await st(); say('打つ → すぐ変換 → 打つ', s.t === START.replace('あ', 'あ1二3'), near(s)); }
const paste = async t => { await ev(t => { const d = new DataTransfer(); d.setData('text/plain', t); const el = document.activeElement; el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, t); await w(900); };
const tail = RUBY ? '# つぎ\r\n# その次\r\n' : 'z = 3\r\nw = 4\r\n';
await start(START, 2, 1); await paste(tail); { const s = await st(); const lines = s.t.split('\n'); say('Windows の改行を貼る', !s.t.includes('\r') && s.l === 4 && s.c === 1 && lines.length === START.split('\n').length + 2, near(s)); await p.keyboard.type('#7'); await w(700); const s2 = await st(); say('貼ったあとに続けて打つ', s2.line.startsWith('#7') && s2.l === 4 && s2.c === 3, near(s2)); }
await start(START.replaceAll('\n', '\r\n')); await p.keyboard.type('1'); await w(900); await p.keyboard.type('2'); await w(900); { const s = await st(); say('Windows の改行の文で続けて打つ', s.t.replaceAll('\r', '') === START.replace('あ', 'あ12') && s.l === LINE && s.c === COL + 2, near(s)); }
await start(); await cdp.send('Input.insertText', { text: '😀' }); await w(500); await p.keyboard.type('1'); await w(700); { const s = await st(); say('絵文字のあとに打つ', s.t === START.replace('あ', 'あ😀1'), near(s)); }
await start(); await ev(([l, col]) => window.monacoEditor.setSelections([l, l + 1].map(n => ({ selectionStartLineNumber: n, selectionStartColumn: col, positionLineNumber: n, positionColumn: col }))), [LINE, COL]); for (const k of '123') { await p.keyboard.type(k); await w(450); } { const s = await st(); say('複数カーソルで打つ', s.t === START.replace('あ', 'あ123').replace('い', 'い123'), near(s)); }
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 }); await start(); await p.keyboard.type('abcdefghijklmnopqrstuvwxyz', { delay: 25 }); await w(1500); { const s = await st(); say('遅いパソコンで早打ち', s.t === START.replace('あ', 'あabcdefghijklmnopqrstuvwxyz') && s.c === COL + 26, near(s)); }
await start(); for (let i = 0; i < 12; i++) await p.keyboard.press(i % 3 === 2 ? 'Backspace' : '7'); await w(1500); { const s = await st(); say('打つと消すをまぜる', s.t === START.replace('あ', 'あ7777'), near(s)); }
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
await start(); await p.keyboard.type('1'); await w(600); await p.keyboard.press('Control+a'); await p.keyboard.press('Delete'); await w(900); await p.keyboard.press('Control+z'); await w(900); { const s = await st(); say('全部消して元に戻す', s.t === START.replace('あ', 'あ1'), near(s)); }
console.log('ページのエラー', errs.length, [...new Set(errs)].slice(0, 3)); await b.close(); process.exit(failed || errs.length ? 1 : 0);
