// ルビータブ・日本語タブで、［実行］の直後・処理の途中に打っても、カーソルが飛ばず、打った字が消えないことの確かめ。
//   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-text-tab-run-typing.mjs [ruby|japanese]
// 実行すると書き方がそろえられるプログラム（Ruby は `move 10` → `move(10)`。日本語は `-整数(a)` の Ruby のかっこが変わる）を使い、CPU を遅くして打つ。
import { chromium } from 'playwright';

const BASE = (process.env.BASE_URL || 'http://localhost:8601').replace(/\/$/, '');
const TAB = process.argv[2] || 'ruby';
const CASES = {
    ruby: { language: 'smalruby', text: 'when_flag_clicked do\n  move 10\n  $x = 1\nend\n', line: 3, key: '$x = 1' },
    japanese: { language: 'dncl', text: 'a = 1\nb = -整数(a)\nx = 1\ny = x + 3\n', line: 3, key: 'x = 1' },
};
const { language, text, line, key } = CASES[TAB];
const TYPED = '23456';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1300, height: 700 }, locale: 'ja-JP' });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
await page.goto(`${BASE}/?tab=${TAB}&ruby_version=2&no_beforeunload=1&class_hours=sun-sat%2000:00-24:00`);
await page.waitForFunction((id) => window.monacoEditor?.getModel()?.getLanguageId() === id, language, {
    timeout: 30000,
});
await page.waitForTimeout(1500);
const cdp = await page.context().newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.RATE || 4) });
const editor = () =>
    page.evaluate(() => {
        const { lineNumber, column } = window.monacoEditor.getPosition();
        return {
            text: window.monacoEditor.getValue(),
            before: window.monacoEditor
                .getModel()
                .getLineContent(lineNumber)
                .slice(0, column - 1),
        };
    });

let failed = 0;
for (const wait of [0, 20, 60, 150, 400, 2500]) {
    await page.evaluate((program) => window.monacoEditor.setValue(program), text);
    await page.waitForTimeout(1200);
    await page.evaluate((lineNumber) => {
        window.monacoEditor.focus();
        window.monacoEditor.setPosition({ lineNumber, column: 99 });
        document.querySelector('[data-testid="ruby-toolbar-execute"]').click();
    }, line);
    if (wait) await page.waitForTimeout(wait);
    await page.evaluate(() => window.monacoEditor.focus());
    const sent = [];
    for (const digit of TYPED) {
        sent.push(
            cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: digit, text: digit, unmodifiedText: digit }),
        );
        sent.push(cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: digit }));
        await new Promise((resolve) => setTimeout(resolve, 30));
    }
    await Promise.all(sent);
    await page.waitForTimeout(2000);
    const after = await editor();
    const ok =
        after.text.split('\n').some((content) => content.trim() === key + TYPED) && after.before.trim() === key + TYPED;
    if (!ok) failed++;
    console.log(`${ok ? '○' : '×'} ${TAB} 実行の ${wait}ms あとに打つ`, ok ? '' : JSON.stringify(after));
}
console.log(`失敗 ${failed} / 6・ページのエラー ${errors.length}`, errors.slice(0, 3));
await browser.close();
process.exit(failed > 0 || errors.length > 0 ? 1 : 0);
