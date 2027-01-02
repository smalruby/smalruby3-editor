// 確認の画面（モニターと iPhone の枠の中身）の、押すものの高さを測る（#6201・#6236）。
//   node tools/playwright-verify/verify-release-page-touch.mjs [直す前の template.html]
// 幅 390・320 と、iPhone を横にした形（844×390・667×375。指で押す画面）では、どの番でも 44px 以上で、横にはみ出さない。
// 直す前のテンプレートを渡すと、幅 1300・1470 の大きさと位置が同じかも比べる。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const require = createRequire(import.meta.url);
const {chromium} = require('playwright');
const {renderReleasePageHtml} = require('../autopilot/src/release-page.js');
const {MARK_RULES} = require('../autopilot/src/release-marks.js');
const NOW = fileURLToPath(new URL('../autopilot/templates/release-check/template.html', import.meta.url));
const before = process.argv[2] || null;

const MIN = 44;
const SITE = 'http://page.test';
const PIC = '/release-check/shot?issue=10&kind=now&file=';
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#0b7a75"/></svg>';
const REPO = 'https://github.com/smalruby/smalruby3-editor';
const point = (o = {}) => ({agreed: {shots: [{src: `${PIC}a.png`, caption: '合意'}], why: '', look: ''}, now: {shots: [{src: `${PIC}n.png`, file: 'n.png', round: 3, version: '1234567', caption: 'いま'}], version: '1234567', why: ''}, ...o});
const said = [{who: 'human', round: 3, text: '色が濃い', marks: 1, shots: [{src: `${PIC}n.png`, file: 'n.png', round: 3, version: '1234567', caption: 'いま', pins: [{n: 1, x: 20, y: 30}]}]}, {who: 'ai', round: 3, text: '直しました（#12）'}];
const decision = {title: '決めること', recommendation: '案 A', alternatives: ['案 B'], issue: 12, issueUrl: `${REPO}/issues/12`, pr: 13, prUrl: `${REPO}/pull/13`};
const OPEN = {key: 'human', label: '人間の番', tone: 'human', note: '', open: true};
const shut = (key, o = {}) => ({key, label: '番', tone: 'human', note: '見本の文です（#12）。', open: false, ...o});
const approve = {round: 3, pr: 9, version: 'abcdef1', words: [{k: '出すもの', v: 'PR #9（確かめた版 abcdef1）'}], asks: [], dropped: false, reason: '戻ると遅い'};
const data = (turn, monitor = {}) => ({
    schema: 2, epic: 10, round: 3, title: 'epic(gui): 見本の EPIC', repoUrl: REPO, humanRound: true, personaRound: false, aspects: null, timingDoc: 'timing/round-3',
    version: 'abcdef1', trackerUrl: `${REPO}/issues/10`, prNumber: 9, prUrl: `${REPO}/pull/9`, previewUrl: 'https://preview.smalruby.app/x/', hiddenAiDecisions: 1,
    points: [{id: 'R1', title: '並ぶ', ok: '動く', steps: '開く'}, {id: 'R2', title: '鳴る', ok: '鳴る'}, {id: 'R3', title: '前と同じ', ok: '同じ', carriedFrom: 2}],
    decisions: [{...decision, id: 'D1', tier: 'now'}, {...decision, id: 'D2', tier: 'soon'}, {...decision, id: 'D3', tier: 'any'}],
    monitor: {
        version: 'abcdef1', theme: 'light', turn, pageUrl: 'https://claude.ai/artifact/p1', marks: MARK_RULES,
        points: {R1: point({talk: said}), R2: point(), R3: point()}, ...monitor
    }
});
const merge = {type: 'autopilot:approve', result: {ok: true, link: `${REPO}/pull/9`, notes: []}};
const SCREENS = {
    '答える': {data: data(OPEN)},
    '答えたあと': {data: data(OPEN, {answers: {results: {R1: {verdict: 'ng', note: '濃い'}, R2: {verdict: 'ok', note: ''}}, decisions: {D1: {choice: 'alternative', alternative: '', note: ''}}, comment: ''}})},
    '認める': {data: data(shut('approve'), {approve}), then: merge},
    '続きを送る': {data: data(shut('answered', {resume: true}))},
    'AI が直し中': {data: data(shut('fixing', {tone: 'ai'}))},
    '済み・書きかけあり': {data: data(shut('done', {tone: 'done'}), {leftover: '送っていない言葉'})}
};
// 押せるものを、見えている順に集める。文の中の番号のリンク（「直しました（#12）」など）は、行の高さのままでよい
const measure = () => [...document.querySelectorAll('button, a, summary, select, input')].filter(e => e.getClientRects().length).map(e => {
    const r = e.getBoundingClientRect();
    return {
        name: `${e.tagName.toLowerCase()}.${e.className}「${(e.textContent || e.value || e.placeholder || '').trim().slice(0, 24)}」`,
        box: [r.x, r.y + window.scrollY, r.width, r.height].map(n => Math.round(n * 10) / 10), inline: e.tagName === 'A' && Boolean(e.closest('p')) && /^(PR )?#\d+$/.test(e.textContent)
    };
});

const executablePath = ['/usr/bin/chromium'].find(p => fs.existsSync(p));
const browser = await chromium.launch({executablePath, args: ['--no-sandbox']});
const bad = [];
let seen = 0;
let marked = 0;
try {
    const errors = [];
    // 1 枚の画面で、大きさを 1 つ受け持つ。大きさごとに同時に測る。touch なら、指で押す画面（pointer: coarse）にする
    // setViewportSize と全体の撮影（fullPage）は、指で押す画面の印を外す。大きさを替えるときは画面を開き直し、撮るのは測ったあとにする
    const open = async (width, {height = 800, touch = false} = {}) => {
        const page = await browser.newPage({viewport: {width, height}, hasTouch: touch});
        assert.equal(await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches), touch, '指で押す画面かどうか');
        page.setDefaultTimeout(5000);
        page.on('pageerror', e => errors.push(e.message));
        const shown = {page, width, html: ''};
        await page.route(`${SITE}/**`, r => r.fulfill(r.request().url().includes('/shot?') ? {contentType: 'image/svg+xml', body: SVG} : {contentType: 'text/html; charset=utf-8', body: shown.html}));
        return shown;
    };
    // 1 つの番を開き、畳んだ所を開いた形・絵を大きく出した形まで測る
    const walk = async (shown, file, screen) => {
        const {page, width} = shown;
        shown.html = renderReleasePageHtml(fs.readFileSync(file, 'utf8'), screen.data);
        await page.goto(`${SITE}/`);
        if (screen.then) await page.evaluate(m => window.postMessage(m, '*'), screen.then);
        await page.waitForTimeout(150);
        const all = [];
        const take = async where => {
            const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
            if (wide > 0) bad.push(`幅 ${width} ${where}: 横に ${wide}px はみ出す`);
            all.push(...(await page.evaluate(measure)).map(x => ({...x, where})));
        };
        await take('開いたところ');
        await page.evaluate(() => { for (const d of document.querySelectorAll('details')) d.open = true; });
        await page.waitForTimeout(50);
        await take('全部開いた');
        const pic = page.getByTestId('release-page-shot').nth(1); // R1 の「いまの画面」
        if (await pic.count() && await pic.isVisible()) {
            await pic.click();
            await page.getByTestId('release-page-viewer-close').waitFor();
            const toggle = page.locator('#viewer').getByTestId('release-page-mark-toggle');
            if (await toggle.count() && await toggle.isEnabled()) {
                await toggle.click();
                await page.locator('#viewer .pic').click({position: {x: 60, y: 40}});
                await page.locator('#viewer').getByTestId('release-page-mark-remove').waitFor();
                marked++;
            }
            await take('大きい絵');
            await page.getByTestId('release-page-viewer-close').click();
            await take('印を付けたあと');
        }
        return all;
    };
    const narrow = async (width, screenOf) => {
        const shown = await open(width, screenOf);
        for (const [name, screen] of Object.entries(SCREENS)) {
            const all = await walk(shown, NOW, screen);
            seen += all.length;
            for (const x of all) if (!x.inline && x.box[3] < MIN) bad.push(`幅 ${width} ${name}・${x.where}: ${x.name} ${x.box[3]}px`);
        }
    };
    const wide = async width => {
        const shown = await open(width);
        for (const [name, screen] of Object.entries(SCREENS)) assert.deepEqual(await walk(shown, NOW, screen), await walk(shown, before, screen), `幅 ${width} ${name}: 直す前と同じ`);
    };
    await Promise.all([narrow(390), narrow(320), narrow(844, {height: 390, touch: true}), narrow(667, {height: 375, touch: true}), ...(before ? [wide(1300), wide(1470)] : [])]);
    assert.deepEqual(errors, []);
} finally {
    await browser.close();
}
assert.ok(marked > 0, '印を付けた形も測った');
assert.deepEqual([...new Set(bad)], [], '幅の狭い画面と、横にした iPhone で、押すものは 44px 以上');
console.log(`ok  幅 390・320 と、横にした iPhone（844×390・667×375）: ${Object.keys(SCREENS).length} つの番の押すもの（のべ ${seen}）が 44px 以上で、横にはみ出さない`);
if (before) console.log('ok  幅 1300・1470: 押すものの大きさと位置が、直す前と同じ');
