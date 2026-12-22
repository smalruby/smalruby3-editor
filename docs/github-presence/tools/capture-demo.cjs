// Capture the frames of the README demo (type Ruby -> switch to blocks -> run).
// Usage: node docs/github-presence/tools/capture-demo.cjs <out-dir> [en|ja] [base-url]
// See docs/github-presence/README.md for the whole procedure.
const fs = require('fs');
const {chromium} = require('playwright');

const [outDir, lang = 'en', baseUrl = 'https://preview.smalruby.app/develop/'] = process.argv.slice(2);
const TEXT = {
    en: {codeTab: 'Code', rubyTab: 'Ruby', hello: 'Hello, Ruby!', locale: 'en-US'},
    ja: {codeTab: 'コード', rubyTab: 'ルビー', hello: 'こんにちは、Ruby!', locale: 'ja-JP'}
}[lang];
if (!outDir || !TEXT) {
    console.error('Usage: node capture-demo.cjs <out-dir> [en|ja] [base-url]');
    process.exit(2);
}
fs.mkdirSync(outDir, {recursive: true});
const W = 1280;
const H = 800;
const CODE = [
    'when_flag_clicked do',
    `  say("${TEXT.hello}")`,
    '  loop do',
    '    move(10)',
    '    bounce_if_on_edge',
    '  end',
    'end'
];

(async () => {
    const proxy = process.env.HTTPS_PROXY ? {server: process.env.HTTPS_PROXY} : undefined;
    const browser = await chromium.launch({proxy});
    const page = await browser.newPage({viewport: {width: W, height: H}, locale: TEXT.locale});
    await page.goto(`${baseUrl}?no_beforeunload=1&locale=${lang}&tab=ruby`, {waitUntil: 'networkidle', timeout: 120000});
    await page.waitForTimeout(4000);
    // The welcome balloon may appear late, so hide it with CSS.
    await page.addStyleTag({content: '[data-testid=welcome-tooltip]{display:none !important}'});
    await page.mouse.move(W - 5, H - 5);

    let n = 0;
    const shot = async (hold = 1) => {
        for (let i = 0; i < hold; i++) {
            await page.screenshot({path: `${outDir}/f${String(n++).padStart(3, '0')}.png`});
        }
    };

    await shot(4);
    // setValue avoids Monaco's auto-indent and auto-close.
    for (let i = 1; i <= CODE.length; i++) {
        await page.evaluate(text => {
            const editor = window.monaco.editor.getEditors()[0];
            editor.setValue(text);
            editor.setPosition({lineNumber: 999, column: 999});
        }, `${CODE.slice(0, i).join('\n')}\n`);
        await page.waitForTimeout(150);
        await shot(2);
    }
    await shot(8);

    await page.getByRole('tab', {name: TEXT.codeTab}).click();
    await page.waitForTimeout(2500);
    await page.mouse.move(W - 5, H - 5);
    await shot(10);

    await page.locator('img[title="Go"], [class*=green-flag]').first().click();
    for (let i = 0; i < 40; i++) {
        await page.waitForTimeout(60);
        await shot(1);
    }
    await page.locator('img[title="Stop"], [class*=stop-all]').first().click();
    await page.waitForTimeout(300);
    await page.screenshot({path: `${outDir}/still-blocks.png`});

    await page.getByRole('tab', {name: TEXT.rubyTab}).click();
    await page.waitForTimeout(1500);
    await page.screenshot({path: `${outDir}/still-ruby.png`});
    await browser.close();
    console.log('frames', n);
})().catch(e => {
    console.error(e);
    process.exit(1);
});
