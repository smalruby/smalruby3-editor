// 日本語タブ・ルビータブで続けて打っているあいだに、カーソルが末尾へ飛んだり、打った字が消えたりしないことの確かめ。
//   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-japanese-tab-typing.mjs [japanese|ruby]
// CPU を遅くし（RATE・既定 4）、前の字の処理を待たずに、打つ間隔を変えて何回も打つ。全部通れば終了コード 0。
import { chromium } from 'playwright';

const BASE = (process.env.BASE_URL || 'http://localhost:8601').replace(/\/$/, '');
const RATE = Number(process.env.RATE || 4);
const TAB = process.argv[2] || 'japanese';
const GAPS = (process.env.GAPS || '70,80,90,100,110,120,130,140,160,180').split(',').map(Number);

const CASES = {
    japanese: {
        language: 'dncl',
        lines: [
            'Zaseki = [5, 21, 10]',
            'i を 1 から 5 まで 1 ずつ増やしながら繰り返す:',
            '    temp = Zaseki[1]',
            '    temp = ',
            'j を 0 から 2 まで 1 ずつ増やしながら繰り返す:',
            '    表示する("座席番号", j, "は出席番号", Zaseki[j])',
            '',
        ],
        line: 4,
        typed: 'Zaseki[i]',
    },
    ruby: {
        language: 'smalruby',
        lines: ['when_flag_clicked do', '  move(10)', '  x = ', '  move(20)', 'end', ''],
        line: 3,
        typed: 'abcdefghi',
    },
};
const { language, lines, line, typed } = CASES[TAB];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1300, height: 700 }, locale: 'ja-JP' });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
await page.goto(`${BASE}/?tab=${TAB}&ruby_version=2&no_beforeunload=1&class_hours=sun-sat%2000:00-24:00`);
await page.waitForFunction((id) => window.monacoEditor?.getModel()?.getLanguageId() === id, language, {
    timeout: 30000,
});
await page.waitForTimeout(2000);
const cdp = await page.context().newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });

let failed = 0;
for (const gap of GAPS) {
    await page.evaluate((text) => window.monacoEditor.setValue(text), lines.join('\n'));
    await page.waitForTimeout(1000);
    await page.evaluate((lineNumber) => {
        window.monacoEditor.focus();
        window.monacoEditor.setPosition({ lineNumber, column: 99 });
    }, line);
    const sent = [];
    for (const key of typed) {
        sent.push(cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, text: key, unmodifiedText: key }));
        sent.push(cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key }));
        await new Promise((resolve) => setTimeout(resolve, gap));
    }
    await Promise.all(sent);
    await page.waitForTimeout(1200);
    const { text, position } = await page.evaluate(() => ({
        text: window.monacoEditor.getValue(),
        position: window.monacoEditor.getPosition(),
    }));
    const want = lines.map((content, index) => (index === line - 1 ? content + typed : content)).join('\n');
    const ok = text === want && position.lineNumber === line;
    if (!ok) failed++;
    console.log(`${ok ? '○' : '×'} ${TAB} ${gap}ms: カーソル ${position.lineNumber}:${position.column}`);
    if (!ok) console.log(text.replace(/^/gm, '    | '));
}
console.log(`失敗 ${failed} / ${GAPS.length}・ページのエラー ${errors.length}`, errors.slice(0, 3));
await browser.close();
process.exit(failed > 0 || errors.length > 0 ? 1 : 0);
