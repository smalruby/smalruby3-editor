// 通し練習（docs/lessons/answer-problems.md の「通し練習」）を、リリース確認に出せるかの確かめ。
//   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-lesson-practice-finish.mjs [keyboard|rounds|end|words] [回...]
// keyboard: キーボードだけで、選ぶ → 3 つの問 → 知らせ → 解き終わる → 結果 → 見直す → 結果へ戻る。毎回、いまの場所の枠が見えるかを見る。
// rounds: 3 回とも、計って解く（満点・全部まちがい・空・見直し・開き直し・3 つの大きさ）と、答えを見ながら解く。最後に Markdown の表を出す。
// end: 選ぶ所・計っている途中・結果・答えを見ながら・見直しで、レッスンをおえる。ほかのタブのお知らせ・スマホの案内も。
// words: 英語とにほんごの表示で、まわりの文がその言葉で出る。
// 点と途中の答えの残し方・時計・はみ出しの細かい確かめは verify-lesson-practice.mjs。画像は SHOTS（既定 tmp/lesson-practice-finish）に出す。
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { ANSWERS, byId, fillQuestion, goToQuestion, practiceId as id, problemsOf, solveTimed } from './lesson-practice-kit.mjs';

const BASE = (process.env.BASE_URL || 'http://localhost:8601').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || 'tmp/lesson-practice-finish';
const PART = process.argv[2] || 'keyboard';
const ROUNDS = process.argv.length > 3 ? process.argv.slice(3).map(Number) : [1, 2, 3];
mkdirSync(SHOTS, { recursive: true });
const SIZES = [
    [1366, 650],
    [1300, 600],
    [1024, 600],
];
const RULE = 'いまは日本語タブだけ使えます。「レッスンをおえる」を押すと、ほかのタブも使えます';

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1366, height: 650 }, locale: 'ja-JP' });
const page = await context.newPage();
page.setDefaultTimeout(Number(process.env.TIMEOUT) || 15000);

let failures = 0;
const check = (name, ok, more = '') => {
    if (!ok) failures++;
    console.log(`${ok ? 'OK' : 'NG'} ${name}${ok ? '' : ` → ${JSON.stringify(more)}`}`);
    return ok;
};
page.on('pageerror', (error) => check('ページの誤りが無い', false, error.message.slice(0, 300)));
const shot = (name) => page.screenshot({ path: `${SHOTS}/${name}.png` });
const text = (selector) => page.locator(selector).first().textContent();
const count = (selector) => page.locator(selector).count();
const program = () => page.evaluate(() => window.monacoEditor.getValue());
const selectedTab = () => text('[role="tab"][aria-selected="true"]');
const scoreNow = async () => (await text(id('score'))).replace(/\s/g, '');
const button = (name) => page.getByRole('button', { name, exact: true });
const ANSWER = (name) => byId(`lesson-answer-${name}`);
const LEAVE = '点を残さずにやめる';
const open = async (round, { kind = 'table', locale = 'ja' } = {}) => {
    await page.evaluate(() => localStorage.removeItem('smalruby:lessonPractice')).catch(() => {});
    await page.goto(
        `${BASE}/?no_beforeunload=1&locale=${locale}&lesson=full-practice/full-practice-l${round}/full-practice-l${round}-${kind}`,
        { waitUntil: 'domcontentloaded' },
    );
    await page.waitForSelector(id('start'), { timeout: 60000 });
    await page.waitForFunction(() => window.monacoEditor && window.monacoEditor.getValue().length > 0);
    await page.waitForTimeout(500);
};

// --- キーボード ---

// いまのフォーカス: 何にあるか・枠が見えるか（透明な線は数えない）・画面の中か
const focusNow = () =>
    page.evaluate(() => {
        const element = document.activeElement;
        const style = getComputedStyle(element);
        const box = element.getBoundingClientRect();
        const isClear = (color) => color === 'transparent' || /,\s*0\)$/.test(color);
        const hasOutline = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0 && !isClear(style.outlineColor);
        return {
            name: element.dataset.testid || element.dataset.field || element.tagName.toLowerCase(),
            isLost: element === document.body,
            // エディタのタブ（コード・ルビー・日本語）。枠が出ないのは、ふだんのエディタと同じ
            isEditorTab: element.getAttribute('role') === 'tab',
            isShown: hasOutline || style.boxShadow !== 'none',
            isInside: box.bottom > 0 && box.top < window.innerHeight && box.right > 0 && box.left < window.innerWidth,
        };
    });

const keyboard = async () => {
    const press = (key) => page.keyboard.press(key);
    for (const round of ROUNDS) {
        const key = ANSWERS[round];
        await open(round);
        const hidden = new Map();
        const look = async () => {
            const now = await focusNow();
            // body は、Tab がページの端を回るところ（画面が替わった直後に行方不明でないかは landed が見る）
            if (!now.isLost && !now.isEditorTab && (!now.isShown || !now.isInside)) hidden.set(now.name, now);
            return now;
        };
        // 画面が替わった直後に、フォーカスがどこにあるか
        const landed = async (when, names) => {
            await page.waitForTimeout(500);
            const now = await look();
            check(`第 ${round} 回・${when}: フォーカスが行方不明にならず、枠が見える（${now.name}）`, !now.isLost && names.includes(now.name) && now.isShown, now);
        };
        const tabTo = async (name, { back = false } = {}) => {
            for (let i = 0; i < 80; i++) {
                await press(back ? 'Shift+Tab' : 'Tab');
                if ((await look()).name === name) return;
            }
            throw new Error(`${name} へ Tab で行けない（いま ${(await focusNow()).name}）`);
        };
        // 選択肢を、矢印で選ぶ
        const choose = async (value) => {
            for (let i = 0; i < 6; i++) {
                if ((await page.evaluate(() => document.activeElement.value)) === value) return;
                await press('ArrowDown');
            }
            for (let i = 0; i < 6; i++) {
                if ((await page.evaluate(() => document.activeElement.value)) === value) return;
                await press('ArrowUp');
            }
            throw new Error(`${value} を選べない`);
        };
        // 空欄は、右の列より前（エディタの中）にある
        const pickAll = async (picks) => {
            const names = Object.keys(picks);
            await tabTo(`lesson-answer-blank-${names.at(-1)}`, { back: true });
            await choose(picks[names.at(-1)]);
            for (const name of names.slice(0, -1).reverse()) {
                await tabTo(`lesson-answer-blank-${name}`, { back: true });
                await choose(picks[name]);
            }
        };

        await landed('はじめ', ['lesson-practice-start']);
        await tabTo('lesson-practice-timed');
        if (round === 1) await shot('keyboard-start');
        await press('Enter');
        await page.waitForSelector(`${id('panel')} input[data-field]`);
        await landed('時間を計って解く', ['lesson-practice-panel']);
        await page.waitForTimeout(300);

        // 問 1: 欄から欄へは Enter、最後の欄からは［問 2 へ］へ
        const firstField = await page.locator(`${id('panel')} input[data-field]`).first().getAttribute('data-field');
        const firstName = (await page.locator(`${id('panel')} input[data-field]`).first().getAttribute('data-testid')) || firstField;
        await tabTo(firstName);
        for (const value of key.table) {
            await page.keyboard.type(value);
            await press('Enter');
            await look();
        }
        check(`第 ${round} 回・問 1: 最後の欄の Enter で［問 2 へ］`, (await focusNow()).name === 'lesson-practice-next', await focusNow());
        await press('Enter');
        await page.waitForSelector(ANSWER('blank-ク'));
        await landed('問 2 へ', ['lesson-practice-panel']);

        // 問 2: 空欄に入って、抜ける。1 つまちがえる
        const names = Object.keys(key.blank);
        const wrongOption = await page.locator(ANSWER(`blank-${names[0]}`)).first().evaluate((select, right) => [...select.options].map(({ value }) => value).find((value) => value && value !== right), key.blank[names[0]]);
        await pickAll({ ...key.blank, [names[0]]: wrongOption });
        if (round === 1) await shot('keyboard-blank');
        await tabTo('lesson-practice-next');
        await press('Space');
        await page.waitForSelector(`${id('question-3')}[aria-current="step"]`);
        await landed('問 3 へ', ['lesson-practice-panel']);

        // 問の番号で行き来する
        await tabTo('lesson-practice-question-1');
        await press('Enter');
        await page.waitForSelector(`${id('question-1')}[aria-current="step"]`);
        await landed('問 1 へ戻る', ['lesson-practice-panel']);
        await tabTo('lesson-practice-question-3');
        await press('Enter');
        await page.waitForSelector(`${id('question-3')}[aria-current="step"]`);
        await landed('問 3 へ戻る', ['lesson-practice-panel']);

        // やめるときの確かめ
        await tabTo('lesson-task-bar-end', { back: true });
        await press('Enter');
        await button(LEAVE).waitFor();
        await page.waitForTimeout(500);
        const inDialog = await page.evaluate(() => Boolean(document.activeElement.closest('[role="dialog"], [role="alertdialog"], .ReactModal__Content')));
        check(`第 ${round} 回・やめるときの確かめ: フォーカスが窓の中に入る`, inDialog, await focusNow());
        await press('Escape');
        await button(LEAVE).waitFor({ state: 'detached' });
        await landed('確かめを Esc で閉じる', ['lesson-task-bar-end']);

        // 問 3: 問いは空のまま終えようとする
        await tabTo('lesson-answer-blank-サ');
        await choose(key.extend.サ);
        await tabTo('lesson-answer-blank-シ');
        await choose(key.extend.シ);
        await tabTo('lesson-answer-blank-ス');
        await choose(key.extend.ス);
        await tabTo('lesson-practice-finish');
        await press('Enter');
        await page.waitForSelector(id('notice'));
        await landed('答えていない所の知らせ', ['lesson-practice-notice']);
        if (round === 1) await shot('keyboard-notice');
        // 知らせが出てから 1 秒は、次のボタンを受けない
        await page.waitForTimeout(600);
        const fields = page.locator(`${id('panel')} [data-field]`);
        const nameOf = async (index) => (await fields.nth(index).getAttribute('data-testid')) || fields.nth(index).getAttribute('data-field');
        await tabTo(await nameOf(1), { back: true });
        if ((await fields.nth(1).evaluate(({ tagName }) => tagName)) === 'SELECT') await choose(key.why);
        else await page.keyboard.type(key.why);
        await tabTo(await nameOf(0), { back: true });
        await page.keyboard.type(key.last);
        await tabTo('lesson-practice-finish');
        await press('Enter');
        await page.waitForSelector(id('result'));
        await landed('結果', ['lesson-practice-result']);
        check(`第 ${round} 回: 25 点中 22 点`, (await scoreNow()).startsWith('22/25点'), await scoreNow());
        await page.waitForTimeout(800);

        await tabTo('lesson-practice-review-2');
        if (round === 1) await shot('keyboard-result');
        await press('Enter');
        await page.waitForSelector(ANSWER('check'));
        await landed('見直す', ['lesson-answer-panel']);
        await tabTo(`lesson-answer-blank-${names[0]}`, { back: true });
        await choose(key.blank[names[0]]);
        await tabTo('lesson-answer-check');
        await press('Enter');
        await page.waitForSelector(ANSWER('message'));
        await landed('見直しの答え合わせ', ['lesson-answer-message']);
        check(`第 ${round} 回・見直し: 正解になる`, (await text(ANSWER('message'))).includes('正解です'));
        await tabTo('lesson-answer-next');
        await press('Enter');
        await page.waitForSelector(id('result'));
        await landed('結果へ戻る', ['lesson-practice-result']);
        check(`第 ${round} 回: 点は変わらない`, (await scoreNow()).startsWith('22/25点'));
        await page.waitForTimeout(800);
        await tabTo('lesson-practice-again');
        await press('Enter');
        await page.waitForSelector(id('start'));
        await landed('もう一度解く', ['lesson-practice-start']);
        await tabTo('lesson-practice-open');
        await press('Enter');
        await page.waitForSelector(ANSWER('check'));
        await landed('答えを見ながら解く', ['lesson-answer-panel']);
        check(`第 ${round} 回: 通ったどの場所でも（エディタのタブのほかは）、枠が画面の中に見える`, hidden.size === 0, [...hidden.values()]);
    }
};

// --- 3 回分の結果の表 ---

const rounds = async () => {
    const rows = [];
    const WRONG = (key) => ({ ...key, table: key.table.map(() => '99'), last: '99' });
    for (const round of ROUNDS) {
        const key = ANSWERS[round];
        const row = { round };
        rows.push(row);
        const note = (column, ok, more) => {
            row[column] = check(`第 ${round} 回・${column}`, ok, more) ? '✓' : '✗';
        };
        await open(round);
        const again = async () => {
            await page.waitForTimeout(1100);
            await page.click(id('again'));
            await page.waitForSelector(id('start'));
        };
        // 満点: 3 つの大きさで、途中で開き直しながら
        const full = [];
        for (const [width, height] of SIZES) {
            await page.setViewportSize({ width, height });
            await solveTimed(page, key, async (number) => {
                if (number !== 2) return;
                await page.reload({ waitUntil: 'domcontentloaded' });
                await page.waitForSelector(`${id('question-2')}[aria-current="step"]`, { timeout: 60000 });
                await page.waitForSelector(ANSWER('blank-コ'));
            });
            const side = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
            full.push([`${width}x${height}`, await scoreNow(), side]);
            await shot(`round-${round}-full-${width}x${height}`);
            await again();
        }
        note('計って解く・満点（3 つの大きさ・問 2 で開き直し）', full.every(([, score, side]) => score.startsWith('25/25点') && side <= 0), full);
        await page.setViewportSize({ width: 1366, height: 650 });

        // 全部まちがい → 3 問とも見直して正解にする
        const wrongPicks = async (number) => {
            const names = { 2: Object.keys(key.blank), 3: Object.keys(key.extend) }[number] || [];
            for (const name of names) {
                const right = (key.blank[name] || key.extend[name]);
                const select = page.locator(ANSWER(`blank-${name}`)).first();
                await select.selectOption(await select.evaluate((element, value) => [...element.options].map((option) => option.value).find((each) => each && each !== value), right));
            }
            if (number !== 3) return;
            const last = page.locator(`${id('panel')} [data-field]`).nth(1);
            if ((await last.evaluate(({ tagName }) => tagName)) === 'SELECT') await last.selectOption({ index: key.why === (await last.locator('option').nth(1).getAttribute('value')) ? 2 : 1 });
            else await last.fill('99');
        };
        await solveTimed(page, WRONG(key), wrongPicks);
        note('計って解く・全部まちがい', (await scoreNow()).startsWith('0/25点') && (await count('[data-testid^="lesson-practice-review-"]')) === 3, await scoreNow());
        await shot(`round-${round}-wrong`);
        const reviewed = [];
        for (const number of [1, 2, 3]) {
            await page.waitForTimeout(1100);
            await page.click(id(`review-${number}`));
            await page.waitForSelector(ANSWER('check'));
            // 引き継いだ空欄は、計ったときのまちがいが残っているので、問 3 では直す
            if (number === 3) {
                for (const [name, value] of Object.entries(key.blank)) {
                    const select = page.locator(ANSWER(`blank-${name}`));
                    if ((await select.count()) > 0) await select.first().selectOption(value);
                }
            }
            await fillQuestion(page, number, key);
            await page.click(ANSWER('check'));
            await page.waitForSelector(ANSWER('message'));
            await page.waitForTimeout(300);
            reviewed.push((await text(ANSWER('message'))).includes('正解です'));
            await page.click(ANSWER('next'));
            await page.waitForSelector(id('result'));
        }
        note('3 問とも見直して正解・点はそのまま', reviewed.every(Boolean) && (await scoreNow()).startsWith('0/25点'), [reviewed, await scoreNow()]);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForSelector(id('result'), { timeout: 60000 });
        note('結果を開き直しても同じ', (await scoreNow()).startsWith('0/25点'), await scoreNow());
        await again();

        await solveTimed(page, null);
        note('計って解く・全部空', (await scoreNow()).startsWith('0/25点') && (await text(id('result'))).includes('答えていません'), await text(id('result')));
        await again();

        // 答えを見ながら: 自分で書いて正解 → 次へ、を 3 問。次に、答えを見る
        for (const how of ['自分で書く', '答えを見る']) {
            await page.click(id('open'));
            const said = [];
            for (const [index, problem] of problemsOf(round).entries()) {
                await page.waitForSelector(ANSWER('check'));
                await page.waitForTimeout(400);
                if (how === '自分で書く') {
                    await fillQuestion(page, index + 1, key);
                    await page.click(ANSWER('check'));
                } else {
                    await page.click(ANSWER('reveal'));
                }
                await page.waitForSelector(ANSWER('next'));
                said.push([(await text(ANSWER('message'))).includes(how === '自分で書く' ? '正解です' : '答え'), (await text(ANSWER('next'))).trim()]);
                if (index === 2) break;
                const label = await page.getAttribute(ANSWER('panel'), 'aria-label');
                await page.click(ANSWER('next'));
                await page.waitForFunction(([selector, before]) => {
                    const panel = document.querySelector(selector);
                    return panel && panel.getAttribute('aria-label') !== before;
                }, [ANSWER('panel'), label]);
                if (problem.endsWith('-table')) await page.waitForSelector(ANSWER('blank-ク'));
            }
            note(`答えを見ながら解く・${how}`, said.length === 3 && said.every(([ok]) => ok), said);
            await shot(`round-${round}-open-${how === '答えを見る' ? 'seen' : 'own'}`);
            if (how === '答えを見る') break;
            await open(round);
        }
    }
    const columns = Object.keys(rows[0]).filter((name) => name !== 'round');
    console.log(`\n| 確かめたこと | ${rows.map(({ round }) => `第 ${round} 回`).join(' | ')} |\n|---|${rows.map(() => '---|').join('')}`);
    for (const column of columns) console.log(`| ${column} | ${rows.map((row) => row[column]).join(' | ')} |`);
};

// --- レッスンをおえる ---

const end = async () => {
    const tabs = page.locator('[role="tab"]');
    const goTab = async (index) => {
        await tabs.nth(index).click();
        await page.waitForTimeout(900);
    };
    const slotWidth = () => page.$eval(byId('smalruby-console-slot'), (element) => Math.round(element.getBoundingClientRect().width));
    await page.goto(`${BASE}/?no_beforeunload=1&locale=ja&tab=japanese`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(byId('smalruby-console-slot'), { timeout: 60000 });
    await page.waitForTimeout(800);
    const usualWidth = await slotWidth();
    // [名前, 計っているか（確かめが出る）, 空欄に答えを入れた知らせが出るか, そこまでの操作]
    const key = ANSWERS[1];
    const timed = async (number) => {
        await page.click(id('timed'));
        await page.waitForSelector(`${id('panel')} input[data-field]`);
        await page.locator(`${id('panel')} input[data-field]`).first().fill('8');
        if (number > 1) await goToQuestion(page, number);
        if (number > 1) await page.locator(ANSWER('blank-ク')).first().selectOption('notta > teiin');
    };
    const review = async (number) => {
        await solveTimed(page, null);
        await page.waitForTimeout(1100);
        await page.click(id(`review-${number}`));
        await page.waitForSelector(ANSWER('check'));
    };
    const openAt = (number) => async () => {
        await page.click(id('open'));
        await page.waitForSelector(ANSWER('check'));
        if (number > 1) await page.waitForSelector(ANSWER('blank-ク'));
    };
    const CASES = [
        ['選ぶ所', { run: async () => {} }],
        ['計っている途中・問 1', { isTimed: true, run: () => timed(1) }],
        ['計っている途中・問 2', { isTimed: true, fills: true, pick: 'notta > teiin', run: () => timed(2) }],
        ['計っている途中・問 3', { isTimed: true, fills: true, pick: 'notta > teiin', run: () => timed(3) }],
        ['結果（満点）', { pick: key.extend.サ, run: () => solveTimed(page, key) }],
        ['結果（全部空）', { fills: true, run: () => solveTimed(page, null) }],
        ['見直し・問 1', { run: () => review(1) }],
        ['見直し・問 2', { fills: true, run: () => review(2) }],
        ['答えを見ながら・問 1', { run: openAt(1) }],
        ['答えを見ながら・問 2', { kind: 'blank', fills: true, run: openAt(2) }],
        ['答えを見ながら・問 3', { kind: 'extend', fills: true, pick: key.blank.ク, run: openAt(3) }],
    ];
    for (const [name, { fills = false, isTimed = false, kind = 'table', pick = null, run }] of CASES) {
        await open(1, { kind });
        await run();
        await page.waitForTimeout(400);
        await tabs.nth(3).click();
        await page.waitForTimeout(400);
        const said = await page.locator(byId('lesson-tab-locked-alert')).allTextContents();
        check(`${name}: ほかのタブを押すと、移らずにお知らせ`, said.join() === RULE && (await selectedTab()) === '日本語', said);
        await page.click(byId('lesson-task-bar-end'));
        if (isTimed) await button(LEAVE).click();
        await page.waitForSelector(byId('lesson-task-bar'), { state: 'detached' });
        await page.waitForTimeout(900);
        const left = await program();
        const hasProgram = left.split('\n').some((row) => row.trim() && !row.startsWith('#'));
        check(`${name}: プログラムが残る`, left.includes('エレベーター') !== hasProgram && !left.includes('【') && (!pick || left.includes(pick)), left);
        const told = await page.locator(byId('lesson-notice-blanksFilled')).count();
        check(`${name}: 空欄に正しい答えを入れたときだけ知らせる`, (told === 1) === fills, told);
        check(`${name}: 右の列が、いつもの幅と中身に戻る`, (await count(`${id('panel')}, ${id('start')}, ${id('result')}, ${ANSWER('panel')}`)) === 0 && (await slotWidth()) === usualWidth, [usualWidth, await slotWidth()]);
        check(`${name}: ▶ が押せ、書ける`, (await page.getAttribute(byId('ruby-toolbar-execute'), 'aria-disabled')) !== 'true' && !(await page.evaluate(() => window.monacoEditor.getOption(window.monaco.editor.EditorOption.readOnly))));
        await shot(`end-${CASES.findIndex(([each]) => each === name) + 1}`);
        const opened = [];
        for (const [index, tab] of [[3, 'ルビー'], [0, 'コード'], [1, 'コスチューム'], [2, '音'], [4, '日本語']]) {
            await goTab(index);
            opened.push([tab, await selectedTab()]);
            if (index === 3) opened.push(hasProgram ? [true, (await program()).includes('Ninzu')] : [true, (await program()).includes('エレベーター')]);
            if (index === 0) opened.push([hasProgram, (await page.evaluate(() => Object.keys(window.smalruby.vm.editingTarget.blocks._blocks).length)) > 3]);
        }
        check(`${name}: どのタブも開け、ルビーとブロックになる`, opened.every(([want, got]) => want === got), opened);
        // コメントとプログラムは、タブを一回りしても残る
        const plain = (value) => value.replaceAll('％', '%').split('\n').map((row) => row.trim()).filter(Boolean).join('\n');
        check(`${name}: 一回りして日本語タブに戻っても、同じ`, plain(await program()) === plain(left), [left, await program()]);
    }

    // スマホの大きさでは始めない
    await page.setViewportSize({ width: 667, height: 320 });
    await page.goto(`${BASE}/?no_beforeunload=1&locale=ja&lesson=full-practice/full-practice-l1/full-practice-l1-table`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(byId('lesson-notice-largerScreen'), { timeout: 60000 });
    check('スマホ: 案内が出て、始まらない', (await text(byId('lesson-notice-largerScreen'))) === 'このレッスンは、パソコンかタブレットで開いてください' && (await count(`${id('start')}, ${byId('lesson-task-bar')}`)) === 0);
    await shot('end-phone');
};

// --- 表示の言葉 ---

const words = async () => {
    for (const locale of ['en', 'ja-Hira']) {
        await open(1, { locale });
        const check1 = async (name, selector, { allow = [] } = {}) => {
            const found = (await page.locator(selector).allTextContents()).map((each) => each.trim()).filter(Boolean);
            // 英語では日本語の字、にほんごでは漢字が、まわりの文に残っていないか
            const pattern = locale === 'en' ? /[ぁ-んァ-ヶ一-龠]/ : /[一-龠]/;
            const bad = found.filter((each) => pattern.test(allow.reduce((rest, word) => rest.replaceAll(word, ''), each)));
            check(`${locale}・${name}: まわりの文が、その言葉で出る`, found.length > 0 && bad.length === 0, bad);
            console.log(`   ${found.join(' / ').slice(0, 300)}`);
        };
        await check1('選ぶ所', `${id('start')} h2, ${id('start')} p, ${id('start')} button`);
        await shot(`words-${locale}-start`);
        await page.click(id('timed'));
        await page.waitForSelector(`${id('panel')} input[data-field]`);
        await check1('計っているあいだ', `${id('question-1')}, ${id('question-2')}, ${id('question-3')}, ${id('time')}, ${id('next')}`);
        await shot(`words-${locale}-timed`);
        await goToQuestion(page, 2);
        await goToQuestion(page, 3);
        await page.click(id('finish'));
        await page.waitForSelector(id('notice'));
        // 欄の記号（ア〜ソ）は、どの言葉でも同じ
        await check1('知らせ', `${id('notice')} strong, ${id('notice')} p`, { allow: [...'アイウエオカキクケコサシスセソ、'] });
        await shot(`words-${locale}-notice`);
        await page.click(byId('lesson-task-bar-end'));
        await page.waitForTimeout(600);
        await check1('やめるときの確かめ', '.ReactModal__Content button, .ReactModal__Content h2, .ReactModal__Content p');
        await shot(`words-${locale}-leave`);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(800);
        await page.click(id('finish'));
        await page.waitForSelector(id('result'));
        await check1('結果', `${id('score')}, ${id('result')} > p:not([class*="similar"]), ${id('result')} h2, ${id('result')} button, ${id('result')} thead th`);
        console.log(`   似た形: ${(await page.locator(`${id('result')} [class*="similar"]`).allTextContents()).join(' / ')}`);
        await shot(`words-${locale}-result`);
        await page.waitForTimeout(1100);
        await page.click(id('review-2'));
        await page.waitForSelector(ANSWER('check'));
        await check1('見直し', `${ANSWER('check')}, ${ANSWER('reveal')}`);
        await page.click(ANSWER('reveal'));
        await page.waitForSelector(ANSWER('next'));
        await check1('結果に戻る', ANSWER('next'));
        await shot(`words-${locale}-review`);
    }
};

const startedAt = Date.now();
try {
    await { end, keyboard, rounds, words }[PART]();
} catch (error) {
    await shot(`error-${PART}`).catch(() => {});
    check('最後まで進む', false, error.message.slice(0, 600));
}
await context.close();
await browser.close();
console.log(`${failures === 0 ? '全部 OK' : `${failures} 件が NG`}（${Math.round((Date.now() - startedAt) / 1000)} 秒）`);
process.exit(failures === 0 ? 0 : 1);
