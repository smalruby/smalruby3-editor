// 答えを書く問題の画面（docs/lessons/README.md の「答えを書く問題」）を、レッスンの並びどおりに最後まで解いて確かめる。
//   node on-preview.mjs --pr <PR> verify-lesson-answer.mjs            # 1024x600・1300x600・1366x650
//   SIZE=1024x600 MODE=keyboard node on-preview.mjs --pr <PR> verify-lesson-answer.mjs
// MODE: mouse（まちがえてから正解する）/ keyboard（キーだけ。マウスを使わない）/ hiragana（ひらがなの表示で、書きかえが
// ほかの数で合わないときのヒントだけ）。既定は大きさごとに全部。4 通りずつ並べて流す。
// 画像は SHOT_DIR（既定は tmp/lesson-answer）。DOCS_SHOTS=1 で docs/lessons/screenshots も撮り直す。
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = (process.env.BASE || 'http://localhost:8601').replace(/\/$/, '');
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(ROOT, 'tmp', 'lesson-answer');
const DOCS_DIR = resolve(ROOT, 'docs/lessons/screenshots');
const DOCS_SHOTS = process.env.DOCS_SHOTS === '1';
const SIZES = (process.env.SIZE || '1024x600,1300x600,1366x650').split(',');
const MODES = (process.env.MODE || 'mouse,keyboard,hiragana').split(',');
mkdirSync(SHOT_DIR, { recursive: true });

// 答え（正しさは単体テストが本物の VM と比べている）。配列は表と回数の欄の順、`picks` は空欄で選ぶものと 1 つちがう選び方、
// `edit` は書きかえ: `line` 行目の、`from` を `to` に替える・`add` を下に足す・字下げする（`indent`）。
// `other` は、めざす表示になるが、ほかの数では合わない書きかえと、そのときの文
const COURSES = [
    {
        start: 'trace-table/trace-table-l1/trace-table-l1-table',
        challenges: [
            ['trace-table-l1-table', [30, 60, 100, 150]],
            ['trace-table-l1-count', [5, 1]],
            ['trace-table-l1-edit', { edit: [{ line: 4, indent: true }], goal: 5 }],
            ['trace-table-l2-table', [600, 800, 1000, 1100, 1200]],
            ['trace-table-l2-count', [2, 4]],
            ['trace-table-l2-blank', { picks: { ア: 'ryoukin > 1000', イ: '1000' }, wrong: ['ア', 'i > 1000'] }],
            [
                'trace-table-l2-edit',
                {
                    edit: [
                        { line: 3, text: '    もし i <= 2 ならば:' },
                        { line: 4, text: '        ryoukin = ryoukin + 300' },
                        { line: 5, text: '    そうでなくもし i <= 4 ならば:' },
                        { line: 6, text: '        ryoukin = ryoukin + 200' },
                    ],
                    other: {
                        edit: [
                            { line: 3, text: '    もし i <= 2 ならば:' },
                            { line: 5, text: '    そうでなくもし i <= 4 ならば:' },
                        ],
                        says: 'たとえば「i を 1 から 3 まで」にすると、いまは「700円」、めざすのは「800円」です。',
                    },
                    goal: 1,
                },
            ],
            ['trace-table-l3-table', [24, 31, 43, 55, 62, 74]],
            ['trace-table-l3-count', [2, 8]],
            [
                'trace-table-l3-edit',
                {
                    edit: [{ line: 8, add: 'kaisu = kaisu + 1' }],
                    other: {
                        edit: [{ line: 8, add: 'kaisu = 2' }],
                        says: 'たとえば「mizu < 90」にすると、表示の 2 行めが、いまは「2回抜いた」、めざすのは「3回抜いた」です。',
                    },
                    goal: 2,
                },
            ],
        ],
    },
    {
        start: 'array-index/array-index-l1/array-index-l1-table',
        challenges: [
            ['array-index-l1-table', [25, 2, 27, 26, 2, 27, 28, 5, 28]],
            [
                'array-index-l1-blank',
                {
                    picks: { ア: 'Kion[ichiban]', イ: 'i', ウ: 'Kion[ichiban]' },
                    wrong: ['ア', 'Kion[i - 1]'],
                },
            ],
            [
                'array-index-l1-edit',
                {
                    edit: [{ line: 4, text: '    もし Kion[i] >= Kion[ichiban] ならば:' }],
                    other: {
                        edit: [{ line: 4, text: '    もし Kion[i] >= 27 ならば:' }],
                        says: 'たとえば「Kion = [29, 24, 28, 29, 27]」にすると、いまは「5日めの27度」、めざすのは「4日めの29度」です。',
                    },
                    goal: 1,
                },
            ],
            ['array-index-l2-table', [4, 5, -1, 1, 8, 4, 4, 2, 6, 8, -2, 2]],
            [
                'array-index-l2-blank',
                {
                    picks: { ア: 'Hosu[i - 1]', イ: 'Hosu[i] - Hosu[i - 1]', ウ: 'i' },
                    wrong: ['ア', 'Hosu[1]'],
                },
            ],
            [
                'array-index-l2-edit',
                {
                    edit: [{ line: 3, text: 'i を 2 から 5 まで 1 ずつ増やしながら繰り返す:' }],
                    other: {
                        edit: [{ line: 3, text: 'i を 2 から 4 まで 1 ずつ増やしながら繰り返す:' }],
                        says: 'たとえば「Hosu = [1, 2, 3, 4, 5]」にすると、いまは「3回増えた」、めざすのは「4回増えた」です。',
                    },
                    goal: 1,
                },
            ],
            ['array-index-l3-table', [4, 0, 1, 0, 1, 4, 0, 2, 1, 2, 2, 0, 3, 1, 2]],
            [
                'array-index-l3-blank',
                { picks: { ア: 's', イ: 'Kazu[ichiban]', ウ: 'Namae[ichiban]' }, wrong: ['イ', 'Kazu[s - 1]'] },
            ],
            ['array-index-l3-edit', { edit: [{ line: 5, add: 'uriage = uriage + Nedan[s]' }], goal: 1 }],
        ],
    },
];
const DOCS = {
    'trace-table-l1-table': '1201-answer-table-1366x650.png',
    'trace-table-l1-table-wrong': '1202-answer-table-wrong-1366x650.png',
    'trace-table-l1-table-right': '1203-answer-table-right-1366x650.png',
    'trace-table-l2-count': '1204-answer-count-1366x650.png',
    'array-index-l3-table': '1205-answer-table-wide-1024x600.png',
    'array-index-l1-blank-wrong': '1206-answer-blank-wrong-1366x650.png',
    'trace-table-l1-edit': '1207-answer-edit-1366x650.png',
    'trace-table-l1-edit-wrong': '1208-answer-edit-wrong-1366x650.png',
    'trace-table-l3-edit-reveal': '1209-answer-edit-reveal-1366x650.png',
    'trace-table-l2-edit-hint': '1210-answer-edit-hint-1366x650.png',
    'trace-table-l2-edit-other': '1212-answer-edit-other-numbers-1366x650.png',
};

const problems = [];
const id = (name) => `[data-testid="lesson-answer-${name}"]`;
const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });

const run = async (size, mode, course) => {
    const [width, height] = size.split('x').map(Number);
    const context = await browser.newContext({ viewport: { width, height }, locale: 'ja-JP' });
    const page = await context.newPage();
    page.on('pageerror', (e) => problems.push(`${size} ${mode}: ${e.message}`));
    const open = (locale, place) =>
        page.goto(`${BASE}/?no_beforeunload=1&locale=${locale}&lesson=${place}`, { waitUntil: 'domcontentloaded' });
    const check = (name, ok, more = '') => {
        if (!ok) problems.push(`${size} ${mode} ${name} ${more}`);
    };
    const shot = async (name) => {
        await page.screenshot({ path: resolve(SHOT_DIR, `${size}-${mode}-${name}.png`) });
        const file = DOCS[name];
        if (DOCS_SHOTS && mode === 'mouse' && file && file.includes(size)) {
            await page.screenshot({ path: resolve(DOCS_DIR, file) });
        }
    };
    const isShown = (selector) =>
        page.$eval(selector, (el) => {
            const box = el.getBoundingClientRect();
            const panel = el.closest('[data-testid="lesson-answer-panel"]').getBoundingClientRect();
            return box.top >= panel.top - 1 && box.bottom <= panel.bottom + 1;
        });
    const tabTo = async (selector) => {
        for (let i = 0; i < 120; i++) {
            if (await page.evaluate((s) => Boolean(document.activeElement.closest(s)), selector)) return;
            await page.keyboard.press('Tab');
        }
        throw new Error(`${selector} に Tab で行けない`);
    };

    // Playwright は aria-disabled のボタンを押さずに待つので、押せないボタンを押すときは force を付ける
    const press = async (selector, options = {}) => {
        if (mode === 'mouse') {
            await page.click(selector, options);
            return;
        }
        await tabTo(selector);
        await page.keyboard.press('Enter');
    };
    const message = async () => {
        await page.waitForSelector(id('message'));
        await page.waitForTimeout(200);
        return page.textContent(id('message'));
    };
    const value = (selector) => page.$eval(selector, (el) => el.value);
    // 「1 行ずつ見る」の始まり・途中・終わりで、動けないボタンだけが押せない見た目になる。押したボタンのフォーカスは残る
    const checkFollowEnds = async (challengeId) => {
        const names = ['first', 'back', 'forward', 'last'];
        const locked = () =>
            page.evaluate(
                (all) =>
                    all
                        .map((name) => document.querySelector(`[data-testid="lesson-answer-follow-${name}"]`))
                        .filter((button) => {
                            const isLocked = button.getAttribute('aria-disabled') === 'true';
                            const isPale = getComputedStyle(button.firstElementChild).opacity !== '1';
                            if (isLocked !== isPale) throw new Error('押せない見た目が aria-disabled と合わない');
                            return isLocked;
                        })
                        .map((button) => button.dataset.testid.split('-').pop())
                        .join(),
                names,
            );
        const at = async (place, expected) => {
            const now = await locked();
            check(`${challengeId} 1 行ずつ見るの${place}`, now === expected, now);
        };
        await at('始まり', 'first,back');
        await shot(`${challengeId}-follow-start`);
        await press(id('follow-forward'));
        await at('途中', '');
        await press(id('follow-last'));
        await press(id('follow-back'));
        await press(id('follow-forward'));
        await at('終わり', 'forward,last');
        await press(id('follow-forward'), { force: true });
        const isFocused = await page.evaluate((s) => document.activeElement.matches(s), id('follow-forward'));
        check(`${challengeId} 終わりで［進む］を押してもフォーカスが残る`, isFocused);
        await shot(`${challengeId}-follow-end`);
        await press(id('follow-first'));
    };

    // どの行番号も、進む先が無くなるまで押す。最後の文が光っている行と食い違わず、いまの場所の文・光る行・プログラムの行を隠さない
    const checkLineNumbers = async (challengeId) => {
        const see = () =>
            page.evaluate(() => {
                const get = (name) => document.querySelector(`[data-testid="lesson-answer-${name}"]`);
                const code = get('program');
                const editor = get('editor') || code;
                const lit = code.querySelector('[aria-current="step"]');
                const [box, row] = [code, lit || code].map((el) => el.getBoundingClientRect());
                return {
                    place: get('follow-position').textContent,
                    note: get('follow-note').textContent,
                    lit: lit ? lit.textContent.match(/\(\d+\)/)[0] : null,
                    isLitShown: row.top >= box.top - 1 && row.bottom <= box.bottom + 1,
                    over: Math.max(code.scrollHeight - code.clientHeight, editor.scrollHeight - editor.clientHeight),
                    followOver: get('follow').scrollHeight - get('follow').clientHeight,
                };
            });
        const names = await page.$$eval('[data-testid^="lesson-answer-line-number-"]', (all) =>
            all.map((button) => button.dataset.testid.replace('lesson-answer-', '')),
        );
        const stopAt = async (name) => {
            // 何十回も押すので、画面の中でまとめて押す（描き直しは 1 回ごとに待つ）
            const isStopped = await page.evaluate(async (selector) => {
                for (let i = 0; i < 60; i++) {
                    document.querySelector(selector).click();
                    await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
                    if (document.querySelector('[data-testid="lesson-answer-follow-note"]').textContent) return true;
                }
                return false;
            }, id(name));
            if (!isStopped) throw new Error(`${challengeId} ${name} を押しても止まらない`);
            return see();
        };
        const checkNote = (name, now, isEnd) => {
            const label = `(${name.split('-').pop().padStart(2, '0')})`;
            const isLast = now.lit === label;
            const note = isLast ? `${label} が動くのは、ここが最後です` : `この先、${label} は動きません`;
            const isPlace = now.lit ? now.place.endsWith(`次に動くのは ${now.lit}`) : now.place.endsWith('終わりました');
            const isOk = now.note === note && isPlace && now.isLitShown && now.over <= 0 && now.followOver <= 0;
            check(`${challengeId} ${name}${isEnd ? '（終わり）' : ''}`, isOk, JSON.stringify(now));
        };
        for (const name of names) {
            if (await page.locator(`${id('follow-first')}[aria-disabled="false"]`).count()) await page.click(id('follow-first'));
            checkNote(name, await stopAt(name), false);
            if (name === names[0] || name === names[names.length - 1]) await shot(`${challengeId}-${name}`);
            if (await page.locator(`${id('follow-last')}[aria-disabled="false"]`).count()) await page.click(id('follow-last'));
            check(`${challengeId} 終わりへ動くと、足した文が消える`, (await see()).note === '');
            checkNote(name, await stopAt(name), true);
        }
        await page.click(id('follow-first'));
    };

    // 表・回数
    const solveFields = async (challengeId, answers) => {
        const firstField = `${id('panel')} input`;
        if (mode === 'keyboard') {
            await tabTo(firstField);
            for (const answer of answers) {
                await page.keyboard.type(String(answer));
                await page.keyboard.press('Enter');
            }
            await page.keyboard.press('Space');
            return;
        }
        const fields = page.locator(firstField);
        await page.click(id('check'));
        check(`${challengeId} 空を知らせる`, (await message()).includes('空いています'));
        for (let i = 0; i < answers.length; i++) await fields.nth(i).fill('99');
        await page.click(id('check'));
        await page.waitForTimeout(200);
        check(`${challengeId} まちがいのあと［答えを見て、まねる］が見える`, await isShown(id('reveal')));
        check(`${challengeId} まちがいの印`, (await page.locator(`${firstField}[aria-invalid="true"]`).count()) >= 1);
        await shot(`${challengeId}-wrong`);
        for (let i = 0; i < answers.length; i++) await fields.nth(i).fill(String(answers[i]));
        await page.click(id('run'));
        await page.click(id('check'));
    };

    // 空欄。キーボードでは、選択肢の番号だけ ↓ を押す
    const solveBlanks = async (challengeId, { picks, wrong }) => {
        const pick = async (name, option) => {
            const select = page.locator(id(`blank-${name}`)).first();
            if (mode === 'mouse') {
                await select.selectOption(option);
                return;
            }
            await tabTo(id(`blank-${name}`));
            const index = await select.evaluate((el, o) => [...el.options].findIndex((x) => x.value === o), option);
            for (let i = 0; i < index; i++) await page.keyboard.press('ArrowDown');
            check(`${challengeId} キーで ${name} を選ぶ`, (await select.inputValue()) === option);
        };
        if (mode === 'mouse') {
            await page.click(id('check'));
            check(`${challengeId} 空を知らせる`, (await message()).includes('選ばれていません'));
            for (const [name, option] of Object.entries({ ...picks, [wrong[0]]: wrong[1] })) await pick(name, option);
            await page.click(id('check'));
            check(`${challengeId} ちがう数`, (await message()).includes('1 か所ちがいます'));
            check(`${challengeId} 比べに「ちがう」`, (await page.textContent(id('compare'))).includes('ちがう'));
            check(`${challengeId} まちがいのあと［答えを見て、まねる］が見える`, await isShown(id('reveal')));
            await shot(`${challengeId}-wrong`);
            await pick(wrong[0], picks[wrong[0]]);
            check(`${challengeId} 選び直すと結果が消える`, (await page.locator(id('message')).count()) === 0);
            await page.click(id('run'));
            return;
        }
        for (const [name, option] of Object.entries(picks)) await pick(name, option);
        await press(id('check'));
    };

    // カーソルが書く欄にあるときに、プログラムを書きかえる
    const writeEdit = async (edit) => {
        for (const { add, indent, line, text } of edit) {
            await page.keyboard.press('Control+Home');
            for (let i = 1; i < line; i++) await page.keyboard.press('ArrowDown');
            if (indent) await page.keyboard.press('Tab');
            if (text) {
                await page.keyboard.press('Shift+End');
                await page.keyboard.insertText(text);
            }
            if (add) {
                await page.keyboard.press('End');
                await page.keyboard.press('Enter');
                await page.keyboard.insertText(add);
            }
        }
    };

    // ヒントを 1 つめから 3 つめまで開き、プログラムの行（`linesAt` があれば、そのヒントで読む行だけ）・「1 行ずつ見る」・結果の文・
    // ［答えを見て、まねる］を隠さないことを見て、閉じる
    const checkHints = async (challengeId, when, { linesAt = () => null, shotName = null } = {}) => {
        await page.click('[data-testid="lesson-task-bar-hint"]');
        await page.waitForSelector('[data-testid="lesson-hint"]');
        const title = await page.textContent('[data-testid="lesson-hint-title"]');
        check(`${challengeId} ${when} ヒント 1`, title.includes('左のプログラムを書きかえる問題です'), title);
        for (const number of [1, 2, 3]) {
            await page.waitForTimeout(400);
            const hidden = await page.evaluate((only) => {
                const find = (testId) => document.querySelector(`[data-testid="${testId}"]`);
                const hint = find('lesson-hint').getBoundingClientRect();
                const editor = find('lesson-answer-editor');
                const { fontFamily, fontSize } = getComputedStyle(editor);
                const pen = document.createElement('canvas').getContext('2d');
                pen.font = `${fontSize} ${fontFamily}`;
                const { left } = editor.getBoundingClientRect();
                // 行は、番号の高さと、書いてある文字の幅で見る
                const rows = editor.value.split('\n').map((text, i) => {
                    const { top, bottom } = find(`lesson-answer-line-${i + 1}`).getBoundingClientRect();
                    return { name: `(${i + 1})`, left, top, bottom, right: left + pen.measureText(text).width };
                });
                const parts = ['lesson-answer-follow', 'lesson-answer-message', 'lesson-answer-reveal']
                    .filter(find)
                    .map((testId) => {
                        const { bottom, left: start, right, top } = find(testId).getBoundingClientRect();
                        return { name: testId, left: start, top, bottom, right };
                    });
                return [...rows.filter((_, i) => !only || only.includes(i + 1)), ...parts]
                    .filter((other) => {
                        const isBeside = hint.right <= other.left || other.right <= hint.left;
                        // 行やボタンの下の余白に 4px までかかるのはよい（hint-targets.js の ROW_PADDING）。読む行を決めて
                        // 見るときは 5px まで（文字の下の余白は 6px ほど。trace-table-l3-edit は 4.2px かかる）
                        return !isBeside && hint.top + (only ? 5 : 4) < other.bottom && other.top < hint.bottom - 1;
                    })
                    .map(({ name }) => name);
            }, linesAt(number));
            check(`${challengeId} ${when} ヒント ${number} が隠さない`, hidden.length === 0, hidden.join(' '));
            if (number === 1 && shotName) await shot(shotName);
            await page.click(`[data-testid="lesson-hint-${number === 3 ? 'finish' : 'next'}"]`);
        }
        await page.waitForSelector('[data-testid="lesson-hint"]', { state: 'detached' });
    };

    // ほかの数で合わない書きかえを動かして、ヒントを見る
    const checkOther = async (challengeId, { edit, other }) => {
        await page.focus(id('editor'));
        await writeEdit(other.edit);
        await page.click(id('check'));
        const said = await message();
        // 文は漢字の表示だけで見る（ひらがなの文は単体テストが見ている）
        check(`${challengeId} ほかの数で合わない 1 組`, mode === 'hiragana' || said.includes(other.says), said);
        check(`${challengeId} 合わない 1 組の文が見える`, await isShown(id('message')));
        check(`${challengeId} 文のあと［答えを見て、まねる］が見える`, await isShown(id('reveal')));
        await shot(`${challengeId}-other`);
        // 右の欄が長く、行を全部は残せない。書きかえる行は読める。書き足す問題では、1 つめは足す所のすぐ上の行、
        // 2 つめからは書き足した行も読める
        const linesAt = (number) => edit.flatMap(({ add, line }) => (add && number > 1 ? [line, line + 1] : [line]));
        await checkHints(challengeId, 'ほかの数で合わないとき', { linesAt, shotName: `${challengeId}-other-hint` });
    };

    // 書きかえ。どちらのやり方でも、プログラムはキーで書く
    const solveEdit = async (challengeId, answers) => {
        const { edit, goal, other } = answers;
        const editor = id('editor');
        const count = await page.locator(`${id('compare')} tbody tr`).count();
        check(`${challengeId} めざす表示が初めから見える`, count === goal, String(count));
        if (mode === 'mouse') await checkHints(challengeId, '動かす前');
        if (mode === 'mouse' && other) {
            await checkOther(challengeId, answers);
            await page.click(id('reset'));
        }
        if (mode === 'mouse') {
            await page.click(id('check'));
            check(`${challengeId} はじめは正解ではない`, !(await message()).includes('正解です'));
            check(`${challengeId} 1 行ずつ見る`, (await page.locator(id('follow')).count()) === 1);
            check(`${challengeId} まちがいのあと［答えを見て、まねる］が見える`, await isShown(id('reveal')));
            await shot(`${challengeId}-wrong`);
            await checkHints(challengeId, '動かしたあと', { shotName: `${challengeId}-hint` });
            await page.click(id('reveal'));
            await page.waitForTimeout(200);
            check(`${challengeId} 変わる行の印`, (await page.locator('[data-changed="true"]').count()) >= 1);
            await shot(`${challengeId}-reveal`);
        }
        await tabTo(editor);
        await writeEdit(edit);
        check(`${challengeId} 書きかえると結果が消える`, (await page.locator(id('message')).count()) === 0);
        // 元に戻す・やり直す
        const written = await value(editor);
        await page.keyboard.press('Control+z');
        check(`${challengeId} 元に戻せる`, (await value(editor)) !== written);
        await page.keyboard.press('Control+Shift+z');
        check(`${challengeId} やり直せる`, (await value(editor)) === written, await value(editor));
        // Esc のあと Tab で外へ出る
        await page.keyboard.press('Escape');
        await page.keyboard.press('Tab');
        const isOut = await page.evaluate((s) => !document.activeElement.matches(s), editor);
        check(`${challengeId} Esc のあと Tab で外へ出る`, isOut && (await value(editor)) === written);
        await press(id(mode === 'mouse' ? 'run' : 'check'));
    };

    if (mode === 'hiragana') {
        for (const [challengeId, answers] of course.challenges.filter(([, { other }]) => other)) {
            const lessonId = challengeId.replace(/-edit$/, '');
            await open('ja-Hira', `${course.start.split('/')[0]}/${lessonId}/${challengeId}`);
            await page.waitForSelector(id('editor'), { timeout: 60000 });
            await page.waitForTimeout(300);
            await checkOther(challengeId, answers);
        }
        await context.close();
        return;
    }

    await open('ja', course.start);
    for (const [challengeId, answers] of course.challenges) {
        const isEdit = Boolean(answers.edit);
        await page.waitForFunction(
            // 前のチャレンジの画面から入れかわるのを待つ（その種類の欄があり、書いた答えも結果も無い）
            ([kind, count]) => {
                const all = (s) => [...document.querySelectorAll(s)];
                const inputs = all('[data-testid="lesson-answer-panel"] input');
                const blanks = all('select[data-field]');
                const isNew = !document.querySelector('[data-testid="lesson-answer-message"]');
                if (!isNew || [...inputs, ...blanks].some((field) => field.value !== '')) return false;
                if (kind === 'edit') return Boolean(document.querySelector('[data-testid="lesson-answer-editor"]'));
                return kind === 'blank' ? blanks.length > 0 : inputs.length === count;
            },
            [isEdit ? 'edit' : answers.picks ? 'blank' : 'fields', answers.length],
            { timeout: 60000 },
        );
        await page.waitForTimeout(300);
        const fit = await page.evaluate(() => {
            const over = (el) => (el ? [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight] : [0, 0]);
            const at = (name) => over(document.querySelector(`[data-testid="lesson-answer-${name}"]`));
            const table = document.querySelector('[data-testid="lesson-answer-table"]');
            return {
                page: document.documentElement.scrollWidth - window.innerWidth,
                panel: at('panel'),
                program: at('program'),
                editor: at('editor'),
                table: over(table && table.parentElement),
            };
        });
        const over = [fit.page, ...fit.panel, ...fit.program, fit.editor[0], fit.table[0]];
        check(`${challengeId} 送らずに全部見える`, Math.max(...over) <= 0, JSON.stringify(fit));
        const locked = (await page.getAttribute(id('run'), 'aria-disabled')) === 'true';
        check(`${challengeId} ▶ は${isEdit ? '押せる' : '答える前は押せない'}`, locked === !isEdit);
        await shot(challengeId);

        if (isEdit) await solveEdit(challengeId, answers);
        else if (answers.picks) await solveBlanks(challengeId, answers);
        else await solveFields(challengeId, answers);

        await page.waitForSelector(id('next'), { timeout: 15000 });
        await page.waitForTimeout(200);
        check(`${challengeId} 正解`, (await page.textContent(id('message'))).includes('正解です'));
        check(`${challengeId} ［次へ］が見える`, await isShown(id('next')));
        await shot(`${challengeId}-right`);
        if (mode === 'mouse') await checkLineNumbers(challengeId);
        if (challengeId === 'array-index-l3-table') {
            await checkFollowEnds(challengeId);
            await press(id('run'));
            const printed = await page.textContent(id('console'));
            check(`${challengeId} 何も表示しないと分かる`, printed.includes('何も表示しません'), printed);
            check(`${challengeId} ▶ のあと［次へ］が見える`, await isShown(id('next')));
            await shot(`${challengeId}-console-empty`);
        }
        await press(id('next'));
    }
    await page.waitForSelector('[data-testid="lessons-library"]', { timeout: 10000 });
    await shot(`${course.start.split('/')[0]}-library`);

    // できた印と計測。マウスではまちがえてから正解し、キーボードでは 1 回で正解する
    const courseId = course.start.split('/')[0];
    const inCourse = (name) => page.locator(`[data-testid="lessons-library-course-${courseId}"] [data-testid="lessons-library-${name}"]`);
    check(`${courseId} コースの ✓`, (await inCourse('course-done').count()) === 1);
    check(`${courseId} レッスンの ✓`, (await inCourse('lesson-done').count()) === 3);
    const events = await page.evaluate(() => (window.dataLayer || []).filter((e) => e.event === 'lessons'));
    const count = (action) => events.filter((e) => e.action === action).length;
    const total = course.challenges.length;
    // 書きかえは、マウスでは答えを見てから書くので、数えない（`other` は、見る前にまちがえる）
    const asked = course.challenges.filter(([, a]) => mode === 'keyboard' || !a.edit || a.other).length;
    const first = [count('first_answer_ok'), count('first_answer_ng')].join();
    check(`${courseId} 初めの答え`, first === (mode === 'keyboard' ? [asked, 0] : [0, asked]).join(), first);
    check(`${courseId} 7 割`, count('course_mostly_done') === 1, String(count('course_mostly_done')));
    check(`${courseId} できた`, count('challenge_complete') === total, String(count('challenge_complete')));
    const keys = ['event', 'action', 'label', 'course_id', 'lesson_id', 'challenge_id', 'from_assignment', 'page', 'seconds'];
    const extra = events.flatMap(Object.keys).filter((key) => !keys.includes(key) && !key.startsWith('gtm.'));
    check(`${courseId} 新しい項目を送らない`, extra.length === 0, [...new Set(extra)].join());

    // レッスンをおえると、元の画面（タブ・エディタ・ステージ）にもどる
    await page.keyboard.press('Escape');
    await page.click('[data-testid="lesson-task-bar-end"]');
    await page.waitForSelector(id('screen'), { state: 'detached' });
    check('おえたあと、下の画面を使える', (await page.locator('[inert]').count()) === 0);
    await page.click('[data-testid="gui-tab-ruby"]');
    await shot(`${course.start.split('/')[0]}-end`);
    await context.close();
};

// 画面は 4 枚まで並べる（コンテナ全体で 5 枚まで・.claude/rules/parallel-work.md）
const PAGES = Number(process.env.PAGES || 4);
const jobs = SIZES.flatMap((size) => MODES.flatMap((mode) => COURSES.map((course) => [size, mode, course])));
const work = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
        const [size, mode, course] = job;
        await run(size, mode, course).catch((e) => problems.push(`${size} ${mode} ${course.start}: ${e.message}`));
        console.log(`${size} ${mode} ${course.start.split('/')[0]}: 済み`);
    }
};
await Promise.all(Array.from({ length: PAGES }, work));
await browser.close();
console.log(problems.length === 0 ? 'OK' : `NG\n${problems.join('\n')}`);
process.exit(problems.length === 0 ? 0 : 1);
