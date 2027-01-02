// 通し練習（docs/lessons/answer-problems.md の「通し練習」）の画面の確かめ: 選ぶ所・計っているあいだ・保存の止め・結果・3 つの大きさ。
//   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-lesson-practice.mjs [timed|sizes|keep]
// timed: 第 1 回を計って解く通し（めやすをこえる・保存を止める・答えていない所の知らせ・結果・もう一度・答えを見ながら）。
// sizes: 3 回分 × 3 つの大きさで、はみ出しと、下のボタンまで送る量。第 3 回の結果（まちがい 0〜2 個）も見る。
// keep: 点と途中の答えを残す・続きから開く・やめるときの確かめ・見直し・第 1 回との比べ・残せないブラウザ・送らないこと。
// 時計は、画面の Date.now を進めて早送りする。画面の画像は SHOTS（既定 tmp/lesson-practice）に出す。1 つでも外れたら exit 1。
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = (process.env.BASE_URL || 'http://localhost:8601').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || 'tmp/lesson-practice';
const PART = process.argv[2] || 'timed';
mkdirSync(SHOTS, { recursive: true });
const SIZES = [
    [1366, 650],
    [1300, 600],
    [1024, 600],
];
// 正しい答え（表は左上から順。問 3 の ク〜コ は問 2 から引き継ぐ）
const ANSWERS = {
    1: {
        table: ['8', '2', '2', '8', '3', '3', '5'],
        blank: { ク: 'notta + Ninzu[i] > teiin', ケ: 'notta = 0', コ: 'Ninzu[i]' },
        extend: { サ: 'teiin * kai - goukei', シ: 'aki < saishou', ス: 'teiin' },
        last: '10',
        why: '回数は同じで、1 回に乗れる人数だけが増えるから',
    },
    3: {
        table: ['9', '2', '4', '9', '3', '2', '3'],
        blank: { ク: 'yonda + Peiji[i] > jougen', ケ: 'hi = hi + 1', コ: 'yonda + Peiji[i]' },
        extend: { サ: 'jougen * hi - zenbu', シ: 'chiisai', ス: 'chiisai = amari' },
        last: '14',
        why: '読み終えるまでの日数が、1 日減るから',
    },
};

const byId = (name) => `[data-testid="${name}"]`;
const id = (name) => byId(`lesson-practice-${name}`);
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1366, height: 650 }, locale: 'ja-JP' });
await context.addInitScript(() => {
    const now = Date.now.bind(Date);
    const timers = new Map();
    const { setInterval: set, clearInterval: clear } = window;
    let offset = 0;
    Date.now = () => now() + offset;
    window.setInterval = (run, ms, ...rest) => {
        const timer = set(run, ms, ...rest);
        if (ms === 5000) timers.set(timer, run);
        return timer;
    };
    window.clearInterval = (timer) => {
        timers.delete(timer);
        clear(timer);
    };
    window.passMinutes = (minutes) => {
        for (let i = 0; i < minutes; i++) {
            offset += 60000;
            [...timers.values()].forEach((run) => run());
        }
    };
    // 自動操作のブラウザでは、ファイルへの保存を使わない（lib/computer-file.js）
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
    window.savedCount = 0;
    window.showSaveFilePicker = async () => {
        window.savedCount++;
        throw new DOMException('not saved in this check', 'AbortError');
    };
});
let page = await context.newPage();

let failures = 0;
const check = (name, ok, more = '') => {
    if (!ok) failures++;
    console.log(`${ok ? 'OK' : 'NG'} ${name}${ok ? '' : ` → ${JSON.stringify(more)}`}`);
};
const sent = [];
const watch = () => {
    page.setDefaultTimeout(Number(process.env.TIMEOUT) || 15000);
    page.on('pageerror', (error) => check('ページの誤りが無い', false, error.message.slice(0, 300)));
    page.on('request', (request) => sent.push(`${request.url()} ${request.postData() || ''}`));
};
watch();
const shot = (name) => page.screenshot({ path: `${SHOTS}/${name}.png` });
const text = (selector) => page.locator(selector).first().textContent();
const count = (selector) => page.locator(selector).count();
const open = async (lesson, problem = 'table') => {
    // 前の途中のものが、自分で開かないように
    await page.evaluate(() => localStorage.removeItem('smalruby:lessonPractice')).catch(() => {});
    await page.goto(
        `${BASE}/?no_beforeunload=1&locale=ja&lesson=full-practice/full-practice-l${lesson}/full-practice-l${lesson}-${problem}`,
        { waitUntil: 'domcontentloaded' },
    );
    await page.waitForSelector(id('start'), { timeout: 60000 });
    await page.waitForFunction(() => window.monacoEditor && window.monacoEditor.getValue().length > 0);
    await page.waitForTimeout(500);
};
const blankOf = (name) => page.locator(byId(`lesson-answer-blank-${name}`)).first();
const pick = async (picks) => {
    for (const [name, value] of Object.entries(picks)) await blankOf(name).selectOption(value);
};
const question = async (number) => {
    await page.click(id(`question-${number}`));
    await page.waitForSelector(`${id(`question-${number}`)}[aria-current="step"]`);
    await page.waitForSelector(number === 1 ? `${id('panel')} input[data-field]` : byId('lesson-answer-blank-ク'));
    await page.waitForTimeout(300);
};
const fillTable = async (values) => {
    const inputs = page.locator(`${id('panel')} input[data-field]`);
    for (const [i, value] of values.entries()) await inputs.nth(i).fill(value);
};
const fillLast = async ({ last, why }) => {
    await page.locator(`${id('panel')} input[data-field]`).last().fill(last);
    await page.locator(`${id('panel')} select[data-field]`).last().selectOption(why);
};
// 右の列の、横のはみ出しと、いちばん下のボタンまで送る量（px）
const measure = async (name, target) => {
    const sizes = {};
    for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(300);
        sizes[`${width}x${height}`] = await page.evaluate((selector) => {
            const last = document.querySelector(selector);
            let box = last.parentElement;
            while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
            const need = last.getBoundingClientRect().bottom + box.scrollTop - box.getBoundingClientRect().bottom;
            return {
                scroll: Math.max(0, Math.ceil(need)),
                side: Math.max(
                    box.scrollWidth - box.clientWidth,
                    document.documentElement.scrollWidth - document.documentElement.clientWidth,
                ),
            };
        }, target);
    }
    await page.setViewportSize({ width: 1366, height: 650 });
    await page.waitForTimeout(300);
    console.log(`測定 ${name}: ${Object.entries(sizes).map(([size, { scroll }]) => `${size}=${scroll}`).join(' ')}`);
    check(`${name}: 横にはみ出さない`, Object.values(sizes).every(({ side }) => side <= 0), sizes);
    return Object.values(sizes).every(({ scroll }) => scroll === 0);
};
const fits = async (name, target) => check(`${name}: 送らずに全部見える`, await measure(name, target));
const bottom = () => page.locator(id('finish')).evaluate((button) => button.scrollIntoView({ block: 'end' }));
const SAVE_STOPPED = '時間を計っているあいだ';
const pressSave = async () => {
    await page.keyboard.press('Control+s');
    await page.waitForTimeout(700);
    return page.evaluate(() => window.savedCount);
};

const timed = async () => {
    await open(1, 'extend');
    check('問 3 から開いても、選ぶ所が出る', (await count(id('start'))) === 1 && (await count(id('panel'))) === 0);
    const story = await page.evaluate(() => window.monacoEditor.getValue());
    check('エディタは題材の文だけ', story.split('\n').every((line) => line === '' || line.startsWith('#')), story);
    await open(1);
    await shot('start-1366x650');
    await fits('選ぶ所', id('open'));

    await page.click(id('timed'));
    await page.waitForSelector(`${id('panel')} input[data-field]`);
    console.log(`はじめの時計: ${await text(id('time'))}`);
    check('答え合わせ・答えを見るは無い', (await count(`${byId('lesson-answer-check')}, ${byId('lesson-answer-reveal')}`)) === 0);
    await fillTable(ANSWERS[1].table);
    await page.evaluate(() => window.passMinutes(6));
    check('6 分', (await text(id('time'))) === '6 分たちました', await text(id('time')));
    await shot('q1-timed-1366x650');
    check('保存しない', (await pressSave()) === 0);
    check('わけを知らせる', (await page.locator('body').textContent()).includes(SAVE_STOPPED));
    await shot('save-stopped');
    // お知らせを閉じて、あとの画像に残さない
    await page.getByText(SAVE_STOPPED).first().locator('xpath=ancestor::*[.//*[@role="button" or self::button]][1]//*[@role="button" or self::button]').first().click();
    await page.click(id('next'));
    await page.waitForSelector(byId('lesson-answer-blank-ク'));
    await pick({ ...ANSWERS[1].blank, ケ: 'notta = teiin - Ninzu[i]' });
    await shot('q2-timed-1366x650');
    await question(3);
    check('引き継いだ空欄は、自分の答え', (await blankOf('ケ').inputValue()) === 'notta = teiin - Ninzu[i]', await blankOf('ケ').inputValue());
    await pick(ANSWERS[1].extend);
    await shot('q3-timed-1366x650');
    await bottom();
    await shot('q3-timed-bottom-1366x650');
    await measure('問 3（第 1 回）', id('finish'));
    await page.evaluate(() => window.passMinutes(9));
    check('15 分は、まだこえない', !(await text(id('time'))).includes('こえ'), await text(id('time')));
    await page.evaluate(() => window.passMinutes(1));
    check('16 分で、こえた印', (await text(id('time'))).includes('めやすをこえました'), await text(id('time')));
    const color = await page.$eval(id('time'), (element) => getComputedStyle(element).color);
    console.log(`時計の色: ${color} / 読み上げ: ${await text(id('live'))}`);
    await page.locator(id('time')).evaluate((element) => element.scrollIntoView({ block: 'end' }));
    await shot('q3-over-1366x650');
    await measure('問 3・こえた印', id('finish'));
    await page.click(id('finish'));
    await page.waitForSelector(id('notice'));
    await page.click(id('finish'));
    check('知らせの直後の 2 度押しでは終わらない', (await count(id('result'))) === 0);
    await page.waitForTimeout(300);
    await shot('notice-1366x650');
    console.log(`知らせ: ${await text(id('notice'))}`);
    await measure('問 3・こえた印・知らせ', id('finish'));
    await page.waitForTimeout(1000);
    await page.click(id('finish'));
    await page.waitForSelector(id('result'));
    check('25 点中 18 点', (await text(id('score'))).replace(/\s/g, '').startsWith('18/25点'), await text(id('score')));
    console.log(`結果: ${await text(id('result'))}`);
    await shot('result-3-wrong-1366x650');
    await measure('結果（まちがい 3 個）', id('again'));
    check('結果では、空欄を選べない', await blankOf('ク').isDisabled());
    check('結果では、保存できる', (await pressSave()) === 1);
    await page.waitForTimeout(800);
    await page.click(id('again'));
    await page.waitForSelector(id('start'));
    await page.click(id('open'));
    await page.waitForSelector(byId('lesson-answer-check'));
    check('答えを見ながら: 欄は空・答え合わせがある', (await page.locator('input[data-field]').first().inputValue()) === '');
    await shot('open-1366x650');
};

// 第 3 回を解いて、結果を出す。wrong は、まちがえる所
const solve = async (name, minutes, wrong, blankNotes, look = async () => {}) => {
    const key = ANSWERS[3];
    await page.click(id('timed'));
    await page.waitForSelector(`${id('panel')} input[data-field]`);
    await page.evaluate((passed) => window.passMinutes(passed), minutes);
    await fillTable(wrong.table || key.table);
    await question(2);
    await pick({ ...key.blank, ...wrong.blank });
    await question(3);
    await pick({ ...key.extend, ...wrong.extend });
    await fillLast(key);
    await page.click(id('finish'));
    await page.waitForSelector(id('result'));
    console.log(`結果: ${await text(id('result'))}`);
    check(`${name}: ${blankNotes} 点`, (await text(id('score'))).replace(/\s/g, '').startsWith(`${blankNotes}/25点`), await text(id('score')));
    await shot(name);
    await fits(name, id('again'));
    await look();
    await page.waitForTimeout(1100);
    await page.click(id('again'));
    await page.waitForSelector(id('start'));
};

const sizes = async () => {
    for (const lesson of [1, 2, 3]) {
        await open(lesson);
        await fits(`第 ${lesson} 回・選ぶ所`, id('open'));
        await page.click(id('timed'));
        await page.waitForSelector(`${id('panel')} input[data-field]`);
        await fits(`第 ${lesson} 回・問 1`, id('next'));
        await question(2);
        await fits(`第 ${lesson} 回・問 2`, id('next'));
        await question(3);
        await measure(`第 ${lesson} 回・問 3`, id('finish'));
        await page.evaluate(() => window.passMinutes(16));
        await question(1);
        await fits(`第 ${lesson} 回・問 1・こえた印`, id('next'));
        await question(2);
        await fits(`第 ${lesson} 回・問 2・こえた印`, id('next'));
    }
    await open(3);
    await solve('result-1366x650', 13, { extend: { ス: 'chiisai = jougen' } }, 24);
    await solve('result-right-1366x650', 12, {}, 25);
    await solve('result-2-wrong-1366x650', 16, { table: ['8', '2', '4', '9', '3', '2', '3'], blank: { ケ: 'hi = i' } }, 21);
};

const KEY = 'smalruby:lessonPractice';
const stored = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
const loaded = (selector) => page.waitForSelector(selector, { timeout: 60000 });
const confirmButton = (name) => page.getByRole('button', { name, exact: true });
const startOther = (challengeId) => page.evaluate((other) => window.smalruby.startChallenge(other), challengeId);
const MISTAKE = 'notta = teiin - Ninzu[i]';
const atQuestion2 = async (name) => {
    await loaded(`${id('question-2')}[aria-current="step"]`);
    await page.waitForSelector(byId('lesson-answer-blank-ケ'));
    check(`${name}: 同じ問・時間・答え`, (await text(id('time'))) === '6 分たちました' && (await blankOf('ケ').inputValue()) === MISTAKE, [
        await text(id('time')),
        await blankOf('ケ').inputValue(),
    ]);
};
const solveRest = async (round, blank) => {
    await pick({ ...ANSWERS[round].blank, ...blank });
    await question(3);
    await pick(ANSWERS[round].extend);
    await fillLast(ANSWERS[round]);
    await page.click(id('finish'));
    await page.waitForSelector(id('result'));
};

const keep = async () => {
    await open(1);
    check('ふつうのブラウザでは、残せない知らせは無い', (await count(id('cannot-keep'))) === 0);
    await page.click(id('timed'));
    await page.waitForSelector(`${id('panel')} input[data-field]`);
    await fillTable(ANSWERS[1].table);
    await page.evaluate(() => window.passMinutes(6));
    await question(2);
    await pick({ ケ: MISTAKE });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await atQuestion2('再読み込み');
    await page.goto('about:blank');
    await page.goBack({ waitUntil: 'domcontentloaded' });
    await atQuestion2('戻る');
    await page.close();
    page = await context.newPage();
    watch();
    await page.goto(`${BASE}/?no_beforeunload=1&locale=ja`, { waitUntil: 'domcontentloaded' });
    await atQuestion2('タブを閉じて開き直す');
    await shot('resumed-1366x650');

    await page.click(byId('lesson-task-bar-end'));
    await confirmButton('点を残さずにやめる').waitFor();
    await page.waitForTimeout(400);
    await shot('leave-1366x650');
    await confirmButton('続ける').click();
    check('続ける: まだ計っている', (await count(id('panel'))) === 1);
    await startOther('trace-table-l1-table');
    await confirmButton('点を残さずにやめる').waitFor();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await atQuestion2('確かめが出たまま再読み込み');
    await page.click(byId('lesson-task-bar-quit'));
    await page.waitForTimeout(800);
    check('レッスン表を見るだけでは、聞かない・消えない', (await confirmButton('点を残さずにやめる').count()) === 0 && (await stored()).current.mode === 'timed');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await atQuestion2('レッスン表から再読み込み');

    await solveRest(1, { ケ: MISTAKE });
    const score = (await text(id('score'))).replace(/\s/g, '');
    check('第 1 回には、比べが無い', (await count(id('compare'))) === 0);
    check('まちがえた問だけ見直せる', (await count(id('review-2'))) === 1 && (await count(id('review-1'))) === 0);
    await page.waitForTimeout(1100);
    await page.click(id('review-2'));
    await page.waitForSelector(byId('lesson-answer-check'));
    check('見直し: 自分の答えから', (await blankOf('ケ').inputValue()) === MISTAKE, await blankOf('ケ').inputValue());
    await shot('review-1366x650');
    await pick(ANSWERS[1].blank);
    await page.click(byId('lesson-answer-check'));
    await page.getByRole('button', { name: '結果に戻る' }).waitFor();
    await page.waitForTimeout(500);
    await shot('review-right-1366x650');
    await page.getByRole('button', { name: '結果に戻る' }).click();
    await page.waitForSelector(id('result'));
    check('見直しても、点は同じ', (await text(id('score'))).replace(/\s/g, '') === score, score);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await loaded(id('result'));
    check('再読み込みしても、同じ結果', (await text(id('score'))).replace(/\s/g, '') === score, score);

    await startOther('full-practice-l3-table');
    await page.waitForSelector(id('start'));
    check('結果からは聞かずに移り、点は残る', (await stored()).current === null && Boolean((await stored()).scores['full-practice-l1']));
    await solve('result-1366x650', 13, { extend: { ス: 'chiisai = jougen' } }, 24, async () => {
        check('第 1 回とくらべる', (await count(id('compare-1'))) === 1 && (await count(id('compare-3'))) === 1);
    });
    await solve('result-again-1366x650', 12, {}, 25, async () => {
        check('2 回めも、くらべるのは初めの 24 点', (await text(id('compare-3'))).includes('24 点'), await text(id('compare-3')));
    });
    await solve('result-compare-2-wrong-1366x650', 16, { table: ['8', '2', '4', '9', '3', '2', '3'], blank: { ケ: 'hi = i' } }, 21);

    await page.click(id('timed'));
    await page.waitForSelector(`${id('panel')} input[data-field]`);
    await page.click(byId('lesson-task-bar-end'));
    await confirmButton('点を残さずにやめる').click();
    await page.waitForSelector(byId('lesson-task-bar'), { state: 'detached' });
    check('やめると、途中だけ消える', (await stored()).current === null && Object.keys((await stored()).scores).length === 2, await stored());
    await page.goto(`${BASE}/?no_beforeunload=1&locale=ja`, { waitUntil: 'domcontentloaded' });
    await loaded('#react-tabs-0, [role="tab"]');
    await page.waitForTimeout(1500);
    check('やめたあとは、自分で開かない', (await count(byId('lesson-task-bar'))) === 0);

    // 計っているあいだに、別のタブで全部消された
    await open(1);
    await page.click(id('timed'));
    await page.waitForSelector(`${id('panel')} input[data-field]`);
    await fillTable(['1']);
    const other = await context.newPage();
    await other.goto(`${BASE}/robots.txt`);
    await other.evaluate((key) => localStorage.removeItem(key), KEY);
    await other.close();
    await fillTable(['2']);
    check('別のタブで消したら、書き戻さない', (await page.evaluate((key) => localStorage.getItem(key), KEY)) === null);

    // 送らないこと
    const layer = JSON.stringify(await page.evaluate(() => window.dataLayer || []));
    const leaks = [...sent, layer].filter((each) => /notta = teiin|notta%20|"finishedAt"|"startedAt"|lessonPractice|"wrong":|"(mode|form)":"(timed|open)"/.test(each));
    check('点・時間・形・答えを送らない', leaks.length === 0, leaks.map((each) => each.slice(0, 200)));

    // 残せないブラウザ
    await page.addInitScript(() => {
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
            if (key.startsWith('smalruby:lessonPractice')) throw new DOMException('full', 'QuotaExceededError');
            set.call(this, key, value);
        };
    });
    await open(1);
    check('残せないことを、先に伝える', (await count(id('cannot-keep'))) === 1);
    await fits('選ぶ所（残せない）', id('open'));
    await shot('cannot-keep-1366x650');
    await page.click(id('timed'));
    await page.waitForSelector(`${id('panel')} input[data-field]`);
    await fillTable(ANSWERS[1].table);
    await question(2);
    await solveRest(1, {});
    check('残せなかったことを、結果に書く', (await count(id('not-kept'))) === 1);
    await shot('not-kept-1366x650');
};

try {
    await { timed, sizes, keep }[PART]();
} catch (error) {
    await shot(`error-${PART}`).catch(() => {});
    check('最後まで進む', false, error.message.slice(0, 600));
}
await context.close();
await browser.close();
console.log(failures === 0 ? '全部 OK' : `${failures} 件が NG`);
process.exit(failures === 0 ? 0 : 1);
