// ルビータブ・日本語タブで書いている途中に、いろいろなきっかけ（実行・旗・タブの往復・保存・画面の幅・拡張機能 など）が来ても、
// 文・カーソル・「元に戻す」が守られ、続きの字が同じ所に入ることの総当たり。
//   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-text-tab-keeps-writing.mjs <ruby|japanese> <a|b|c>
// きっかけを足すときは T に足す。`書き直し` に入れたきっかけは、文の書き方がそろえられてよい（カーソルと「元に戻す」は守る）。
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL.replace(/\/$/, ''); const [TAB, HALF] = process.argv.slice(2);
const C = { ruby: { id: 'smalruby', t: '# メモ\nwhen_flag_clicked do\n  move 10\n\n  # つぎ\n  $x = 12\n  say "a"\nend\n', line: 6, col: 9 }, japanese: { id: 'dncl', t: '# メモ\na = 1\nb = -整数(a)\n\n# つぎ\nx = 12\ny = x + 3\n', line: 6, col: 6 } }[TAB];
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 700 }, locale: 'ja-JP', acceptDownloads: true });
p.setDefaultTimeout(5000); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
await p.goto(`${BASE}/?tab=${TAB}&ruby_version=2&no_beforeunload=1&class_hours=sun-sat%2000:00-24:00`, { timeout: 60000 });
const ready = () => p.waitForFunction(i => window.monacoEditor?.getModel()?.getLanguageId() === i, C.id, { timeout: 25000 });
await ready(); await p.waitForTimeout(1500); await p.evaluate(() => { window.showSaveFilePicker = undefined; window.showOpenFilePicker = undefined; });
const tid = x => p.locator(`[data-testid="${x}"]`).first(); const w = ms => p.waitForTimeout(ms);
const st = () => p.evaluate(() => { const e = window.monacoEditor, c = e.getPosition(); return { t: e.getValue(), l: c.lineNumber, c: c.column, f: e.hasTextFocus(), line: e.getModel().getLineContent(c.lineNumber).trim().slice(0, 14) }; });
const ev = f => p.evaluate(f); const myTab = async () => { await tid(TAB === 'ruby' ? 'gui-tab-ruby' : 'gui-tab-japanese').click(); await w(1800); await ready(); };
const 書き直し = new Set(['コードタブと往復', '音タブと往復', 'スプライトと往復', 'スプライトの連打', '表示の言語を替えて戻す', ...(TAB === 'ruby' ? ['実行', '実行の連打'] : [])]);
// 日本語タブに戻るときは Ruby から書き直すので、「元に戻す」は始めからになる（Ruby の文に戻らないように）
const 言語が替わる = new Set(['コードタブと往復', '音タブと往復']);
// スプライトを替えると「元に戻す」は始めからになる（前のスプライトのプログラムに戻らないように）
// エディタそのものを作り直す
const 作り直す = new Set(['スマホの幅にして戻す', 'スプライトと往復', 'スプライトの連打', '表示の言語を替えて戻す']);
let failed = 0;
const T = {
  a: { 何もしない: () => w(800), 実行: async () => { await tid('ruby-toolbar-execute').click(); await w(1500); }, 旗: async () => { await ev(() => document.querySelector('[class*="green-flag_green-flag"]').click()); await w(1500); }, 旗のあと止める: async () => { await ev(() => document.querySelector('[class*="green-flag_green-flag"]').click()); await w(400); await ev(() => document.querySelector('[class*="stop-all_stop-all"]').click()); await w(900); },
    ステージを押す: async () => { const s = await p.locator('[class*="stage_stage-wrapper"], [class*="stage-wrapper_stage-canvas"]').first().boundingBox(); await p.mouse.click(s.x + s.width / 2, s.y + s.height / 2); await w(1200); },
    コンソール拡張を足す: async () => { await ev(() => window.smalruby.vm.extensionManager.loadExtensionURL('smalrubyConsole')); await w(1200); }, ペン拡張を足す: async () => { await ev(() => window.smalruby.vm.extensionManager.loadExtensionURL('pen')); await w(1200); },
    自動置換: async () => { await tid('ruby-toolbar-auto-correct').click(); await w(300); await tid('ruby-toolbar-auto-correct').click(); await w(500); }, 命令一覧: async () => { if (TAB === 'ruby') return; await tid('ruby-toolbar-command-list').click(); await w(400); await tid('ruby-toolbar-command-list').click(); await w(500); }, 字の大きさ: async () => { await tid('ruby-zoom-in').click(); await w(300); await tid('ruby-zoom-reset').click(); await w(500); } },
  b: { コードタブと往復: async () => { await tid('gui-tab-code').click().catch(() => p.locator('[role="tab"]').first().click()); await w(2500); await myTab(); }, 音タブと往復: async () => { await p.locator('[role="tab"]').nth(2).click(); await w(2500); await myTab(); },
    コンピューターに保存: async () => { await p.getByText('ファイル', { exact: true }).first().click(); await w(300); const d = p.waitForEvent('download', { timeout: 4000 }).catch(() => 0); await p.getByText('コンピューターに保存').first().click(); await d; await w(1200); },
    スマホの幅にして戻す: async () => { await p.setViewportSize({ width: 667, height: 320 }); await w(2500); await p.setViewportSize({ width: 1300, height: 700 }); await w(3000); await ready(); }, 窓を少し変える: async () => { await p.setViewportSize({ width: 1100, height: 650 }); await w(700); await p.setViewportSize({ width: 1300, height: 700 }); await w(800); },
    ステージを大きく: async () => { await ev(() => document.querySelector('[class*="stage-header"] img[alt*="全画面"], [class*="stage-header"] [title*="全画面"]')?.closest('button,span,div')?.click()); await w(900); await ev(() => document.querySelector('[data-testid="stage-header-unfullscreen"]')?.click()); await w(900); }, レッスン表を開いて閉じる: async () => { await tid('menu-bar-lessons').click(); await w(1200); await p.keyboard.press('Escape'); await w(300); await ev(() => document.querySelector('[class*="library"] [class*="back"], [class*="modal"] [class*="back"]')?.click()); await w(800); }, 六秒待つ: () => w(6500), ふりがな: async () => { if (TAB !== 'ruby') return; await tid('ruby-toolbar-mode-furigana').click(); await w(600); await tid('ruby-toolbar-mode-ruby').click(); await w(600); } },
  c: { スプライトと往復: async () => { await sprite(1); await w(1500); await sprite(0); await w(1500); }, スプライトの連打: async () => { for (let i = 0; i < 6; i++) { await sprite((i + 1) % 2); await w(60); } await w(2000); },
    実行の連打: async () => { for (let i = 0; i < 4; i++) { await tid('ruby-toolbar-execute').click({ force: true }).catch(() => 0); await w(80); } await w(2000); },
    表示の言語を替えて戻す: async () => { await locale('ja-Hira'); await w(2500); await locale('ja'); await w(2500); await ready(); },
    ほかのスプライトを動かす: async () => { await ev(() => { const { vm } = window.smalruby; vm.runtime.targets[1].setXY(30, 40); vm.emitTargetsUpdate(); }); await w(1200); },
    変数を足す: async () => { await ev(() => { const { vm } = window.smalruby; vm.runtime.getTargetForStage().createVariable('zz', '点数', ''); vm.emitWorkspaceUpdate(); }); await w(1200); } } }[HALF];
const sprite = n => p.evaluate(i => { const { vm } = window.smalruby; vm.setEditingTarget(vm.runtime.targets.filter(t => !t.isStage && t.isOriginal)[i].id); }, n);
const locale = async l => { await p.locator('[class*="settings-menu"], [data-testid="menu-bar-settings"]').first().click(); await w(300); await p.getByText('言語', { exact: true }).or(p.getByText('げんご', { exact: true })).first().click(); await w(300); await p.getByText(l === 'ja' ? '日本語' : 'にほんご', { exact: true }).first().click(); };
if (HALF === 'c') { await p.evaluate(async () => { const { vm } = window.smalruby; const { id } = vm.editingTarget; await vm.duplicateSprite(id); vm.setEditingTarget(id); }); await w(1500); }
for (const [name, f] of Object.entries(T)) { try {
  await p.evaluate(t => window.monacoEditor.setValue(t), C.t); await w(900);
  await p.evaluate(([l, c]) => { window.monacoEditor.focus(); window.monacoEditor.setPosition({ lineNumber: l, column: c }); }, [C.line, C.col]);
  await p.keyboard.type('7'); await w(700); const s0 = await st(); await f(); const s1 = await st();
  await p.evaluate(() => window.monacoEditor.focus()); await p.keyboard.type('8'); await w(500); const s2 = await st();
  for (let i = 0; i < 8; i++) { await p.keyboard.press('Control+z'); await w(120); } const s3 = await st();
  const rewrites = 書き直し.has(name); const bad = []; if (s1.t !== s0.t && !rewrites) bad.push('文が変わる'); if (s1.line !== s0.line || s1.c !== s0.c) bad.push(`カーソル ${s0.l}:${s0.c}「${s0.line}」→${s1.l}:${s1.c}「${s1.line}」`); if (!/(\$x|x) = 178?2|= 1782/.test(s2.t) || !s2.t.includes('= 1782')) bad.push('続きの字が違う所'); if (!s3.t.includes('= 12\n') && !(TAB === 'japanese' && 言語が替わる.has(name)) && !作り直す.has(name)) bad.push('元に戻せない'); if (!s3.t.includes('# つぎ')) bad.push(`元に戻すで、ほかのプログラムになる ${JSON.stringify(s3.t.slice(0, 40))}`);
  if (bad.length) failed++;
  console.log(bad.length ? '×' : '○', TAB, name, bad.join(' / ')); if (bad.includes('文が変わる')) console.log('    ' + JSON.stringify(s1.t)); } catch (e) { failed++; console.log('！', TAB, name, e.message.split('\n')[0]); await p.keyboard.press('Escape').catch(() => 0); try { await myTab(); } catch { /* */ } } }
if (HALF === 'c') { // 開いたばかりの作品（人がまだカーソルを置いていない）では、末尾にいる
  await p.evaluate(t => window.monacoEditor.setValue(t), C.t); await w(1000); await p.evaluate(async () => { const { vm } = window.smalruby; await vm.loadProject(vm.toJSON()); }); await w(3500); const s = await st(); const n = s.t.split('\n').length; const ok = s.l === n && n > 3; if (!ok) failed++; console.log(ok ? '○' : '×', TAB, '作品を読み込んだあとは末尾にいる', ok ? '' : `${s.l}:${s.c} / ${n} 行`); }
console.log('ページのエラー', errs.length, [...new Set(errs)].slice(0, 3)); await b.close();
process.exit(failed || errs.length ? 1 : 0);
