// 答えを書く問題（docs/lessons/README.md の「答えを書く問題」）の画面の確かめ: 表・回数・空欄・書きかえ。
//   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-lesson-answer.mjs [basic|blank|edit|keyboard|save|submit|open|run|sizes|value|wrong|bands|start|languages|english|studuino|end|phone|counts|task|wrapped|baseline]
// 画面の画像は SHOTS（既定 tmp/lesson-answer）に出す。basic: 答える前・タブ・読むだけ・答え合わせ / run: ▶ と旗・コンソール・止める /
// blank・edit: 空欄を選ぶ・書きかえる / keyboard: キーボードだけで全部の問題 / save: 途中の保存と自動保存（4 種類 × 3 つの時点）/
// submit: 課題のレッスンの途中での提出（API は代わりのもの）/ open: 途中でほかの作品を開いたとき /
// sizes: 全部の問題 × 3 つの大きさ / value: 「途中の値」の問い / wrong: 全部の問題でまちがえる / start: 作品があるときの始め方・おえたとき・もとの幅。
// bands: 時間の帯の図と、同意した絵（EPIC #5634 の screens/）と同じ場面の画像。
// languages: 表示の言語を替えたとき・英語の表示で始めたとき・止まった理由の文（英語・にほんご）。
// english [library|lesson|leave|switch]: 英語の表示で、コースの出し分け / 課題から始める・おえる・タブを移る・読み直す / コースを開かずにクラスから出る /
//   コースを開かずに日本語から英語へ替える。
// studuino: 途中で「書きこんで動かす」に替えようとしたとき・その作品を開いたとき。
// end [table|count|blank|edit]: 途中とできたあとに、レッスンをおえる（ルビーとブロックで動かした表示と変数の値・くり返しの重なりも見る） / phone: スマホで始めない / counts: 計測 / task: 課題のレッスンのできた印。
// wrapped: 書きかえで、はじめからある配列をかっこの中で改行したもの（正解・直書き・数を変えたもの）。
// baseline [usual|answers]: 変える前と後でくらべるために、ほかのコース・ふだんの日本語タブと、コース 1〜4 で同じ操作をして撮る。
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = (process.env.BASE_URL || 'http://localhost:8601').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || 'tmp/lesson-answer';
const PART = process.argv[2] || 'basic';
mkdirSync(SHOTS, { recursive: true });

const RULE = 'いまは日本語タブだけ使えます。「レッスンをおえる」を押すと、ほかのタブも使えます';
// レッスン → 問題の種類（並びの順）
const LESSONS = {
    'trace-table-l1': ['table', 'count', 'edit'],
    'trace-table-l2': ['table', 'count', 'blank', 'edit'],
    'trace-table-l3': ['table', 'count', 'edit'],
    'array-index-l1': ['table', 'blank', 'edit'],
    'array-index-l2': ['table', 'blank', 'edit'],
    'array-index-l3': ['table', 'blank', 'edit'],
    'nested-loops-l1': ['table', 'count', 'edit'],
    'nested-loops-l2': ['table', 'blank', 'edit'],
    'nested-loops-l3': ['table', 'count', 'edit'],
    'nested-loops-l4': ['table', 'count', 'blank'],
    'nested-loops-l5': ['table', 'count', 'edit'],
    'time-model-l1': ['table', 'blank', 'edit'],
    'time-model-l2': ['table', 'blank', 'edit'],
    'time-model-l3': ['table', 'count', 'edit'],
    'full-practice-l1': ['table', 'blank', 'extend'],
    'full-practice-l2': ['table', 'blank', 'extend'],
    'full-practice-l3': ['table', 'blank', 'extend'],
};
// COURSE=nested-loops-l1,time-model のように、keyboard・sizes・wrong を流すコースかレッスンをしぼれる（分けて並べて流すため）。
// 通し練習（full-practice）は「答えを見ながら解く」で見る。keyboard・sizes・wrong・counts・phone だけ（ほかは verify-lesson-practice*.mjs）。
// end は COURSE=nested-loops-l5 のようにレッスン 1 つを、counts と phone は COURSE=time-model のようにコース 1 つを選べる（既定は「表で追う」）
const ONLY = (process.env.COURSE || '').split(',').filter(Boolean);
const PROBLEMS = Object.entries(LESSONS)
    .filter(([lesson]) => ONLY.length === 0 || ONLY.includes(lesson) || ONLY.includes(lesson.replace(/-l\d$/, '')))
    .flatMap(([lesson, kinds]) => kinds.map((kind) => `${lesson}-${kind}`));
const pathOf = (problem) => {
    const lesson = problem.replace(/-[a-z]+$/, '');
    return `${lesson.replace(/-l\d$/, '')}/${lesson}/${problem}`;
};

const byId = (name) => `[data-testid="${name}"]`;
const id = (name) => byId(`lesson-answer-${name}`);
const STAGE_SIZES = '[class*="stage-size-toggle-group"]';
const RUN = byId('ruby-toolbar-execute');
const CONSOLE = `${id('panel')} ${byId('smalruby-console-lines')}`;

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1366, height: 650 }, locale: 'ja-JP' });
const page = await context.newPage();
// 混んでいるコンテナでは TIMEOUT（ms）で延ばす
page.setDefaultTimeout(Number(process.env.TIMEOUT) || 15000);

let failures = 0;
const check = (name, ok, more = '') => {
    if (!ok) failures++;
    console.log(`${ok ? 'OK' : 'NG'} ${name}${ok ? '' : ` → ${JSON.stringify(more)}`}`);
};
page.on('pageerror', (error) => check('ページの誤りが無い', false, error.message.slice(0, 300)));
const shot = (name) => page.screenshot({ path: `${SHOTS}/${name}.png` });
const program = () => page.evaluate(() => window.monacoEditor.getValue());
const goto = (query) => page.goto(`${BASE}/?no_beforeunload=1&locale=ja&${query}`, { waitUntil: 'domcontentloaded' });
const OPEN = byId('lesson-practice-open');
// 通し練習の選ぶ所では、「答えを見ながら解く」を選ぶ
const ready = async (choose = () => page.click(OPEN)) => {
    await page.waitForSelector(`${id('check')}, ${OPEN}`, { timeout: 60000 });
    if ((await page.locator(OPEN).count()) > 0) await choose();
    await page.waitForSelector(id('check'), { timeout: 60000 });
};
// 空欄を、プログラムの中で選ぶ問題か
const hasBlanks = (kind) => ['blank', 'extend'].includes(kind);
const open = async (problem) => {
    await goto(`lesson=${pathOf(problem)}`);
    await ready();
    await page.waitForFunction(() => window.monacoEditor && window.monacoEditor.getValue().length > 0);
    await page.waitForTimeout(500);
};
const attribute = (selector, name) => page.getAttribute(selector, name);
const locked = async () => [await attribute(RUN, 'aria-disabled'), await attribute(id('flag'), 'aria-disabled')];
const message = () => page.textContent(id('message'));
const inputs = () => page.locator(`${id('panel')} input[data-field]`);
const fillAll = async (value) => {
    for (const input of await inputs().all()) await input.fill(value);
};
const consoleLines = () => page.locator(`${CONSOLE} ${byId('smalruby-console-line')}`).allTextContents();
const selectedTab = () => page.textContent('[role="tab"][aria-selected="true"]');

const basic = async () => {
    await open('trace-table-l1-table');
    await shot('table');
    const source = await program();
    check('日本語タブに、問題のプログラムだけが入る', source.startsWith('goukei = 0') && source.split('\n').length === 4, source);
    const width = await page.$eval(id('panel'), (element) => element.getBoundingClientRect().width);
    check('右の列は 480px', Math.abs(width - 482) <= 1, width);
    for (const gone of [STAGE_SIZES, byId('smalruby-console-button'), byId('ruby-toolbar-command-list')]) {
        check(`${gone} が見えない`, !(await page.locator(gone).first().isVisible().catch(() => false)));
    }
    const numbers = (await page.locator('.monaco-editor .line-numbers').allTextContents()).sort();
    check('行番号は (01) から', numbers.join() === '(01),(02),(03),(04)', numbers);

    // 答える前
    check('答える前は、▶ と旗を押せない', (await locked()).join() === 'true,true');
    check('理由がツールチップに出る', (await attribute(RUN, 'title')).includes('答え合わせ') && (await attribute(`${id('flag')} img`, 'title')).includes('答え合わせ'));
    await page.click(RUN, { force: true });
    await page.click(id('flag'), { force: true });
    await page.waitForTimeout(300);
    check('押しても動かない', (await page.locator(`${id('console')}, ${id('follow')}`).count()) === 0);

    // 書きかえられない
    await page.locator('.monaco-editor .view-line').first().click();
    await page.keyboard.type('abc');
    await page.waitForTimeout(300);
    const reason = (await page.locator('.monaco-editor-overlaymessage').allTextContents()).join();
    check('打つと、書きかえられない理由が出る', reason.includes('このプログラムは書きかえられません'), reason);
    await shot('read-only');
    const keys = ['Enter', 'Backspace', 'Delete', 'Control+Shift+K', 'Shift+Alt+ArrowDown', 'Control+x', 'Control+v'];
    for (const key of [...keys, ...Array(5).fill('Control+z'), ...Array(5).fill('Control+y')]) await page.keyboard.press(key);
    await page.evaluate(() => {
        window.monacoEditor.trigger('keyboard', 'paste', { text: 'xx' });
        window.monacoEditor.trigger('menu', 'undo');
        window.monacoEditor.trigger('menu', 'editor.action.formatDocument');
    });
    check('打つ・消す・貼る・元に戻すで変わらない', (await program()) === source, await program());
    check('エディタを押しても、行番号と罫線の読む形のまま', (await page.locator('.dncl-rule-end').count()) > 0);

    // ほかのタブ
    const tabs = page.locator('[role="tab"]');
    const alert = byId('lesson-tab-locked-alert');
    for (let i = 0; i < 4; i++) {
        await tabs.nth(i).click();
        await page.waitForTimeout(200);
        const said = await page.locator(alert).allTextContents();
        check(`タブ ${i + 1} を押すと、日本語タブのままお知らせ`, said.join() === RULE && (await selectedTab()) === '日本語', said);
        if (i === 1) await shot('tab-alert');
    }
    await tabs.nth(4).focus();
    for (const key of ['ArrowLeft', 'Enter', 'Space', 'ArrowRight', 'Home']) {
        await page.keyboard.press(key);
        check(`タブの列で ${key} を押しても、日本語タブのまま`, (await selectedTab()) === '日本語');
    }

    await page.locator('[class*="alert_alert-close-button-container"]').last().locator('> *').click();
    await page.waitForTimeout(300);
    check('お知らせを閉じられる', (await page.locator(alert).count()) === 0);

    // 答え合わせ
    await page.click(id('check'));
    check('空を知らせて、その欄へ移る。▶ は押せないまま',
        (await message()).includes('空いています') &&
            (await page.evaluate(() => document.activeElement.dataset.field)) === '1-1' &&
            (await locked()).join() === 'true,true');
    await inputs().first().focus();
    const steps = [];
    for (let i = 0; i < 4; i++) {
        await page.keyboard.type('９９');
        await page.keyboard.press('Enter');
        steps.push(await page.evaluate(() => document.activeElement.dataset.field || document.activeElement.dataset.testid));
    }
    check('Enter で次の欄へ、最後は［答え合わせ］へ', steps.join() === '2-1,3-1,4-1,lesson-answer-check', steps);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    const said = await message();
    check('初めてずれた 1 か所だけを知らせ、正解の値は出さない', said.includes('上から 2 行めの「goukei」で、初めてずれました') && !said.includes('30'), said);
    check('印は 1 か所', (await page.locator(`${id('panel')} [aria-invalid="true"]`).count()) === 1);
    check('「1 行ずつ見る」は、エディタの下の端', await page.locator(`${id('program-area')} ${id('follow')}`).isVisible());
    await shot('table-wrong');
    const position = () => page.textContent(id('follow-position'));
    await page.click(id('follow-first'));
    await page.locator('.monaco-editor .line-numbers', { hasText: '(03)' }).first().click();
    check('行番号を押すと、次にその行が動く所まで進む', (await position()).includes('(03)'), await position());
    check('答えたあとは、▶ と旗を押せる', (await locked()).join() === 'false,false');

    // 答えを見て、まねる → もう一度
    await page.click(id('reveal'));
    check('答えが欄に入り、「答えを見ました」', (await message()).includes('答えを見ました') && (await inputs().last().inputValue()) === '150');
    await page.waitForTimeout(700);
    await shot('table-seen');
    await page.click(id('again'));
    check('もう一度は、空から。答えのボタンも次へも残る',
        (await inputs().first().inputValue()) === '' && (await page.locator(`${id('reveal')}, ${id('next')}`).count()) === 2);
    await page.click(id('next'));
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="lesson-answer-panel"] input').length === 2);
    await page.waitForTimeout(800);
    await shot('count');
    check('続きのチャレンジに確認が出ず、埋めた表が出る', (await page.locator(id('table')).count()) === 1);
    check('前のチャレンジの結果が残らない', (await page.locator(`${id('message')}, ${id('console')}, ${id('follow')}`).count()) === 0);
};

const run = async () => {
    await open('trace-table-l1-table');
    await page.evaluate(() => {
        window.ranThreads = 0;
        window.smalruby.vm.runtime.on('SMALRUBY_CONSOLE_PRINT', () => window.ranThreads++);
    });
    await fillAll('99');
    await page.click(id('check'));
    await page.click(RUN);
    await page.waitForTimeout(700);
    check('▶ で、画面の VM が動き、いつものコンソールに出る', (await consoleLines()).join() === '合計150円', await consoleLines());
    check('画面の VM が 1 回だけ表示した', (await page.evaluate(() => window.ranThreads)) === 1);
    await shot('table-run');
    await page.click(id('flag'));
    await page.waitForTimeout(700);
    check('旗でも同じ（前の表示は消える）', (await consoleLines()).join() === '合計150円', await consoleLines());
    check('コンソールは 1 つで、右の列の中', (await page.locator(byId('smalruby-console')).count()) === 1);
    check('動かしても、プログラムは変わらない', (await program()).split('\n').length === 4, await program());
    const values = ['30', '60', '100', '150'];
    for (const [i, input] of (await inputs().all()).entries()) await input.fill(values[i]);
    await page.click(id('check'));
    await page.waitForTimeout(800);
    check('正解のあと、表示が出る', (await message()).includes('正解です') && (await consoleLines()).join() === '合計150円');
    await shot('table-right');

    // 前の問題の本文が、元に戻すで出てこない。URL の `tab=ruby` でも日本語タブで開く
    await open('trace-table-l1-edit');
    await page.evaluate(() => window.monacoEditor.setValue('mae = 1'));
    await page.evaluate(() => window.smalruby.startChallenge('array-index-l1-table'));
    await page.waitForFunction(() => window.monacoEditor.getValue().startsWith('Kion'));
    await ready();
    await page.locator('.monaco-editor .view-line').first().click();
    const kion = await program();
    for (let i = 0; i < 5; i++) await page.keyboard.press('Control+z');
    check('元に戻すで、前の問題が出てこない', (await program()) === kion, await program());
    await goto(`tab=ruby&lesson=${pathOf('array-index-l2-table')}`);
    await ready();
    await page.waitForTimeout(800);
    check('tab=ruby の URL でも、日本語タブで始まる', (await selectedTab()) === '日本語', await selectedTab());
    await page.click(id('reveal'));
    await page.waitForTimeout(800);
    const shownLines = await consoleLines();
    check('約束のある問題も動き、見張りの知らせは出ない',
        shownLines.length > 0 && (await page.locator(byId('smalruby-console-warning')).count()) === 0, shownLines);

    // 終わらないくり返し（書きかえの問題で書く）。画面の VM は、止めるボタンで止まる
    await open('trace-table-l3-edit');
    await page.evaluate(() => window.monacoEditor.setValue('a = 0\na < 1 の間繰り返す:\n    b = 1\n表示する(a)'));
    await page.waitForTimeout(400);
    await page.click(RUN);
    await page.waitForSelector(id('message'), { timeout: 20000 });
    await page.waitForTimeout(600);
    const threads = () => page.evaluate(() => window.smalruby.vm.runtime.threads.length);
    check('終わらないくり返しが、画面の VM で動いている', (await threads()) > 0);
    check('理由が出る', (await message()).includes('くり返しが終わりません'), await message());
    await page.locator('[class*="stop-all_stop-all"]').first().click();
    await page.waitForTimeout(400);
    check('止めるボタンで止まる', (await threads()) === 0, await threads());
};

// --- 空欄・書きかえ ---

// 開いているページのまま、ほかの問題へ移る（毎回ページを開きなおすより速い）
const go = async (problem) => {
    await page.evaluate((challenge) => {
        window.smalruby.startChallenge(challenge);
    }, problem);
    await page.waitForTimeout(1300);
    await ready();
    await page.waitForTimeout(300);
};
const write = async (text) => {
    await page.evaluate((value) => {
        const { monacoEditor: editor } = window;
        editor.pushUndoStop();
        editor.executeEdits('test', [{ range: editor.getModel().getFullModelRange(), text: value }]);
        editor.pushUndoStop();
    }, text);
    await page.waitForTimeout(400);
};
// 右に出た答えのプログラム（印と行番号を外す）
const answerProgram = async () =>
    (await page.locator(id('answer-line')).allTextContents()).map((text) => text.replace(/^[^(]*\(\d+\) /, '')).join('\n');
const blankOf = (name) => page.locator(id(`blank-${name}`));
const compareRows = () =>
    page.locator(`${id('compare')} tbody tr`).evaluateAll((rows) => rows.map((row) => [...row.cells].map((cell) => cell.textContent)));
const leftovers = () => page.locator(`${id('message')}, ${id('follow')}, ${id('panel')} tr[data-same], ${id('console')}`).count();

// 動かしているあいだの知らせの波線が付いた行
const runtimeMarks = () =>
    page.evaluate(() =>
        window.monaco.editor
            .getModelMarkers({ owner: 'smalruby-dncl-runtime-warning' })
            .map(({ startLineNumber }) => startLineNumber));
// 画面に描かれている波線の数（印があっても、エディタの設定で描かれないことがある）
const drawnWaves = () => page.locator('.monaco-editor .squiggly-warning').count();

// 「(NN) 行目で止まりました」の文・「いまの表示」・コンソールが同じか（コンソールの知らせは「ここで止まりました」の 1 つだけ）
const checkStopped = async (name, line, shown) => {
    await page.waitForSelector(id('message'));
    await page.waitForTimeout(1000);
    const said = await message();
    const now = (await compareRows()).map(([text]) => text.replace(/ちがう|✓|（なし）/g, '').trim()).filter(Boolean);
    const lines = await consoleLines();
    const warnings = await page.locator(`${CONSOLE} ${byId('smalruby-console-warning')}`).allTextContents();
    check(`${name}: 文・いまの表示・コンソールが同じ所で止まる`,
        said.includes(`(${line}) 行目で止まりました`) && now.join() === shown.join() && lines.join() === shown.join() &&
            warnings.length === 1 && warnings[0].includes('ここで止まりました') && !warnings[0].includes('続けます'),
        { said, now, lines, warnings });
    const marks = await runtimeMarks();
    const drawn = await drawnWaves();
    check(`${name}: コンソールの行番号と波線が、文と同じ行`,
        warnings.length === 1 && warnings[0].includes(`(${line})`) && marks.join() === String(Number(line)) && drawn > 0, { warnings, marks, drawn });
    await page.evaluate(() => window.monacoEditor.setPosition({ lineNumber: 1, column: 1 }));
    await page.locator(`${CONSOLE} ${byId('smalruby-console-warning-line')}`).click();
    const at = await page.evaluate(() => window.monacoEditor.getPosition().lineNumber);
    check(`${name}: コンソールの行番号を押すと、その行へ移る`, at === Number(line), at);
    const rest = await page.evaluate(() => window.smalruby.vm.runtime.threads.length);
    const label = await page.getAttribute(RUN, 'aria-label');
    check(`${name}: 止まったあと、動いているものが残らず、▶ がまた押せる`,
        rest === 0 && (await locked()).join() === 'false,false' && label === runLabel, { rest, label });
};
let runLabel = null;
const noWarnings = async () => (await page.locator(`${CONSOLE} ${byId('smalruby-console-warning')}`).count()) === 0;

// つづけて動かしても、文・「いまの表示」・コンソールが同じか（前に動かしたときの変数の値が残らない）
const checkShown = async (name, shown) => {
    await page.waitForSelector(id('message'));
    await page.waitForTimeout(1000);
    const now = (await compareRows()).map(([text]) => text.replace(/ちがう|✓|（なし）/g, '').trim()).filter(Boolean);
    const lines = await consoleLines();
    check(`${name}: 最後まで動き、いまの表示とコンソールが同じ`,
        !(await message()).includes('止まりました') && now.join() === shown.join() && lines.join() === shown.join() && (await noWarnings()),
        { said: await message(), now, lines });
};

const blank = async () => {
    await open('array-index-l3-blank');
    await shot('blank');
    const source = await program();
    const a = blankOf('ア');
    check('空欄は、プログラムの中のドロップダウン（4 つから選ぶ）', (await a.count()) === 2 && (await a.first().locator('option').count()) === 5);
    await a.first().selectOption('i');
    check('埋めた表が、問いといっしょに見える', await page.locator(id('table')).isVisible());
    check('同じ記号は一度に変わる', (await a.nth(1).inputValue()) === 'i' && (await blankOf('イ').inputValue()) === '');
    await a.nth(1).selectOption('s');
    check('もう片方から選んでも同じ', (await a.first().inputValue()) === 's');
    await page.locator('.monaco-editor .view-line').first().click();
    for (const key of ['x', 'Backspace', 'Delete', 'Enter', 'Control+x', 'Control+v', 'Control+Shift+K', 'Control+z', 'Control+y']) await page.keyboard.press(key);
    await page.evaluate(() => window.monacoEditor.trigger('keyboard', 'paste', { text: 'xx' }));
    const reason = (await page.locator('.monaco-editor-overlaymessage').allTextContents()).join();
    check('ほかの所は変えられず、理由が出る', (await program()) === source && (await a.first().inputValue()) === 's' && reason.includes('選ぶ所だけ'), reason);
    // 空欄が、いつも自分の行の、プログラムの文字と重ならない所にある
    const placed = () =>
        page.evaluate(() => {
            const { monacoEditor: editor } = window;
            const top = editor.getDomNode().getBoundingClientRect();
            const wrong = [];
            editor.getModel().getLinesContent().forEach((text, index) => {
                for (const match of text.matchAll(/【(.)】/g)) {
                    const at = editor.getScrolledVisiblePosition({ lineNumber: index + 1, column: match.index + 1 });
                    const after = editor.getScrolledVisiblePosition({ lineNumber: index + 1, column: match.index + 4 });
                    const boxes = [...document.querySelectorAll(`[data-testid="lesson-answer-blank-${match[1]}"]`)].map((select) => select.getBoundingClientRect());
                    const found = boxes.find((box) => at && Math.abs(box.left - top.left - at.left) < 3 && Math.abs(box.top - top.top - at.top) < 4);
                    if (at && at.top >= 0 && at.top < editor.getLayoutInfo().height - at.height && !found) wrong.push([match[1], index + 1, at, boxes.map(({ left, top: y }) => [left - top.left, y - top.top])]);
                    if (found && after && after.left > 0 && found.right - top.left > after.left + 400) wrong.push(['wide', match[1]]);
                }
            });
            return wrong;
        });
    check('空欄は、自分の行にある', (await placed()).length === 0, await placed());
    for (const width of [1024, 1366]) {
        await page.setViewportSize({ width, height: 650 });
        await page.waitForTimeout(400);
        await page.evaluate(() => window.monacoEditor.setScrollTop(60));
        await page.waitForTimeout(200);
        check(`幅 ${width} にして送っても、空欄が行に付いてくる。選んだものは残る`, (await placed()).length === 0 && (await a.first().inputValue()) === 's', await placed());
        if (width === 1024) await shot('blank-1024');
        await page.evaluate(() => window.monacoEditor.setScrollTop(0));
    }
    await page.click(id('check'));
    check('選んでいない空欄を知らせ、そこへ移る。▶ は押せないまま',
        (await page.evaluate(() => document.activeElement.dataset.field)) === 'イ' && (await locked()).join() === 'true,true', await message());

    // 思いちがいの組
    await open('array-index-l1-blank');
    await blankOf('ア').selectOption('Kion[i - 1]');
    await blankOf('イ').selectOption('i');
    await blankOf('ウ').selectOption('Kion[ichiban]');
    await page.click(id('check'));
    await page.waitForSelector(id('message'));
    await page.waitForTimeout(800);
    const said = await message();
    const table = await compareRows();
    await shot('blank-wrong');
    check('ちがう数と、思いちがいの理由が出る。正しいものは名指ししない', said.includes('1') && said.length > 20 && !said.includes('Kion[ichiban]'), said);
    check('いまの表示とめざす表示が並び、印が文字で付く', table.length > 0 && table.every(([now]) => /ちがう|✓/.test(now)), table);
    await blankOf('ア').selectOption('Kion[1]');
    await page.waitForTimeout(300);
    check('選び直すと、前の結果・比べ・行の光りが消える', (await leftovers()) === 0 && (await page.locator('.lesson-current-line').count()) === 0, await leftovers());
    // 番号の外れる組は、表示が正解と同じでも正解にしない（A14）
    await blankOf('ア').selectOption('Kion[ichiban]');
    await blankOf('イ').selectOption('Kion[i]');
    await blankOf('ウ').selectOption('ichiban');
    await page.click(id('check'));
    await page.waitForSelector(id('message'));
    check('番号の外れる組は正解にならず、止まった行を知らせる', !(await message()).includes('正解です') && (await message()).includes('行目で止まりました'), await message());
    await blankOf('イ').selectOption('i');
    await blankOf('ウ').selectOption('Kion[ichiban]');
    runLabel = await page.getAttribute(RUN, 'aria-label');
    await page.click(RUN);
    await page.waitForSelector(id('next'));
    await page.waitForTimeout(800);
    check('▶ でも確かめる。正解', (await message()).includes('正解です') && (await consoleLines()).length > 0, await message());
    await shot('blank-right');
    await page.click(id('again'));
    check('もう一度は空から。答えのボタンも残る', (await blankOf('ア').inputValue()) === '' && (await page.locator(id('reveal')).count()) === 1);
    await page.click(id('reveal'));
    await page.waitForTimeout(800);
    check('答えを見ると、プログラムの中に入る', (await blankOf('イ').inputValue()) === 'i' && (await message()).includes('答えを見ました'));

    // 食堂でいちばん売れたもの: 番号の外れで止まる
    await open('array-index-l3-blank');
    for (const [name, value] of Object.entries({ ア: 'i', イ: 'Kazu[ichiban]', ウ: 'Namae[ichiban]' })) {
        await blankOf(name).first().selectOption(value);
    }
    await page.click(id('check'));
    await checkStopped('空欄', '06', []);
    await shot('blank-stopped');
    for (const [name, button] of [['▶', RUN], ['旗', id('flag')]]) {
        await blankOf('ア').first().selectOption('s');
        await page.waitForTimeout(300);
        check(`${name} の前: 選び直すと、波線が消える`, (await runtimeMarks()).length === 0 && (await drawnWaves()) === 0, await runtimeMarks());
        await blankOf('ア').first().selectOption('i');
        await page.click(button);
        await checkStopped(`空欄（${name}）`, '06', []);
    }
    await page.click(id('check'));
    await checkStopped('空欄（そのまま、もう一度）', '06', []);
    await go('array-index-l1-blank');
    check('ほかの問題へ移ると、波線が消える', (await runtimeMarks()).length === 0 && (await drawnWaves()) === 0, await runtimeMarks());
    await go('array-index-l3-blank');
    await page.click(id('check'));
    await checkStopped('空欄（もどって、もう一度）', '06', []);

    // 値を入れる前に使う変数が、2 回めも 0 から始まる（#5815）
    await open('array-index-l3-blank');
    for (const [name, value] of Object.entries({ ア: 'ichiban', イ: 'Kazu[ichiban]', ウ: 'Namae[ichiban]' })) {
        await blankOf(name).first().selectOption(value);
    }
    await page.click(id('check'));
    await checkStopped('値の無い変数（1 回め）', '06', []);
    await blankOf('ア').first().selectOption('s');
    await page.click(id('check'));
    await checkShown('値の無い変数（正しい組）', ['1位はうどん']);
    for (const [name, button] of [['［動かして確かめる］', id('check')], ['▶', RUN], ['旗', id('flag')]]) {
        await blankOf('ア').first().selectOption('ichiban');
        await page.click(button);
        await checkStopped(`値の無い変数（正しい組のあと、${name}）`, '06', []);
        await blankOf('ア').first().selectOption('s');
        await page.click(button);
        await checkShown(`値の無い変数（また正しい組、${name}）`, ['1位はうどん']);
    }
    await go('array-index-l1-blank');
    await go('array-index-l3-blank');
    await blankOf('ア').first().selectOption('ichiban');
    await page.click(id('check'));
    await checkStopped('値の無い変数（ほかの問題から戻って）', '06', []);
    await page.click(id('reveal'));
    await checkShown('値の無い変数（答えを見たあと）', ['1位はうどん']);
    await page.click(RUN);
    await checkShown('値の無い変数（答えを見て、▶）', ['1位はうどん']);
    await blankOf('ア').first().selectOption('i');
    await page.click(id('check'));
    await checkStopped('おえる前', '06', []);
    await page.click(byId('lesson-task-bar-end'));
    await page.waitForTimeout(1000);
    check('レッスンをおえると、波線が消える', (await runtimeMarks()).length === 0 && (await drawnWaves()) === 0, await runtimeMarks());
};

const edit = async () => {
    await open('trace-table-l1-edit');
    await shot('edit');
    const first = await program();
    check('動かす前から、めざす表示が見え、▶ も押せる', (await compareRows()).length === 5 && (await locked()).join() === 'false,false');
    const list = byId('command-list');
    const listShown = () => page.locator(list).isVisible().catch(() => false);
    check('命令一覧は、初めは閉じている', !(await listShown()));
    await page.click(byId('ruby-toolbar-command-list'));
    await page.waitForTimeout(500);
    check('命令一覧を開ける', await listShown());
    await shot('edit-command-list');
    await page.click(byId('ruby-toolbar-command-list'));
    await page.click(byId('ruby-toolbar-search'));
    await page.waitForTimeout(400);
    check('検索が使える', (await page.locator('.find-widget.visible').count()) === 1);
    await page.keyboard.press('Escape');
    await page.click(RUN);
    await page.waitForSelector(id('message'));
    await page.waitForTimeout(900);
    const rows = await compareRows();
    check('まず動かすと、行ごとに「ちがう」と ✓ が付く', rows.length === 5 && rows[0][0].includes('合計150円') && rows[0][0].includes('ちがう') && rows[4][0].includes('ちがう'), rows);
    check('画面の VM で動いて、コンソールに出る', (await consoleLines()).join() === '合計150円', await consoleLines());
    await shot('edit-wrong');

    // ヒントの 3 つめのとおりに、ほんもののキーで書く
    await page.evaluate(() => window.monacoEditor.setPosition({ lineNumber: 4, column: 1 }));
    await page.evaluate(() => window.monacoEditor.focus());
    await page.keyboard.press('Tab');
    await page.waitForTimeout(300);
    check('Tab で字下げが入る', (await program()).split('\n')[3] === '    表示する("合計", goukei, "円")', await program());
    check('書きかえると、前の結果・比べ・行の光りが消える', (await leftovers()) === 0 && (await page.locator('.lesson-current-line').count()) === 0, await leftovers());
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(300);
    check('元に戻す', (await program()) === first, await program());
    await page.click(RUN);
    await page.waitForSelector(id('message'));
    await page.click(byId('ruby-toolbar-redo'));
    await page.waitForTimeout(300);
    check('やり直すでも、前の結果が消える', (await leftovers()) === 0);
    await page.click(id('flag'));
    await page.waitForSelector(id('next'));
    await page.waitForTimeout(900);
    check('旗でも判定する。正解', (await message()).includes('正解です') && (await consoleLines()).length === 5, await message());
    await shot('edit-right');

    // 読めない行の印（ふだんの日本語タブと同じ）
    const marked = () => page.evaluate(() => window.monaco.editor.getModelMarkers({}).filter(({ resource }) => resource.toString() === window.monacoEditor.getModel().uri.toString()).map(({ startLineNumber, message }) => `${startLineNumber} ${message}`));
    await write(`${first}\nb = @`);
    await page.waitForTimeout(1200);
    const marks = await marked();
    check('読めない行に、印が付く', marks.length > 0 && marks.every((mark) => mark.startsWith('5 ')), marks);
    await shot('edit-marker');
    await write(first);
    await page.waitForTimeout(1200);
    check('直すと、印が消える', (await marked()).length === 0, await marked());

    // 冒頭に約束の行を貼っても、コンソールの番号は、文・余白の番号と同じ（約束の行は数えない）
    await write(`# すべての配列の添字は 1 から始まる。\n${first}\n表示する(1 / 0)`);
    await page.click(id('check'));
    await page.waitForSelector(byId('smalruby-console-warning-line'));
    const numbered = [await message(), await page.locator(byId('smalruby-console-warning-line')).allTextContents(), await runtimeMarks()];
    check('約束の行を貼っても、コンソールの番号が文と同じ', numbered[0].includes('(05) 行目で止まりました') && numbered[1].join() === '(05)' && numbered[2].join() === '6', numbered);

    // 答えの直書き・行を消す・正しい別の書き方・自動置換
    await write('i を 1 から 5 まで 1 ずつ増やしながら繰り返す:\n    a = 0\n表示する("合計10円")\n表示する("合計30円")\n表示する("合計60円")\n表示する("合計100円")\n表示する("合計150円")');
    await page.click(id('check'));
    await page.waitForSelector(id('message'));
    check('答えの直書きは、正解にならず理由が出る', !(await message()).includes('正解です') && (await message()).length > 20, await message());
    await write('表示する("合計10円")\n表示する("合計30円")\n表示する("合計60円")\n表示する("合計100円")\n表示する("合計150円")');
    await page.click(id('check'));
    await page.waitForSelector(id('message'));
    check('元の数の行を消すと、正解にならず理由が出る', !(await message()).includes('正解です') && (await message()).includes('から 5 まで'), await message());
    await write('sum = 0\n\ni を 1 から 5 まで 1 ずつ増やしながら繰り返す:\n    sum = i * 10 + sum\n    # 表示\n    表示する("合計", sum, "円")  ');
    await page.click(id('check'));
    await page.waitForSelector(id('next'));
    await page.waitForTimeout(300);
    check('正しい別の書き方は正解', (await message()).includes('正解です'), await message());
    await write('');
    await page.evaluate(() => window.monacoEditor.focus());
    await page.keyboard.type('ａ = １', { delay: 30 });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    check('自動置換が働く', (await program()).startsWith('a = 1'), await program());
    await page.click(id('reset'));
    await page.waitForTimeout(300);
    check('はじめのプログラムに戻せる', (await program()) === first, await program());

    // 答えのプログラム
    await page.click(id('reveal'));
    await page.waitForTimeout(400);
    await shot('edit-answer');
    check('答えのプログラムが右に出て、変わる行に印。左は変わらない',
        (await page.locator(`${id('answer-line')}[data-changed="true"]`).count()) === 1 && (await program()) === first);
    await page.click(RUN);
    await page.waitForTimeout(900);
    check('▶ のあとも、答えのボタンが残る', (await page.locator(id('reveal')).count()) === 1);

    // ヒント
    const hint = byId('lesson-hint');
    if (!(await page.locator(hint).isVisible().catch(() => false))) await page.click(byId('lesson-task-bar-hint'));
    await page.waitForTimeout(700);
    await shot('edit-hint');
    const hintText = await page.textContent(hint);
    check('ヒントは 1 つずつ出て、1 つめに「書きかえる問題」とある', hintText.includes('書きかえる問題') && !hintText.includes('Tab キー'), hintText);

    // 動かすと止まるまちがい（0 での割り算・番号の外れ）。どこから動かしても同じ
    await open('trace-table-l1-edit');
    runLabel = await page.getAttribute(RUN, 'aria-label');
    const divided = first.replace(/表示する\(.*\)/, '    表示する("合計", goukei / (i - 3), "円")');
    for (const [name, button] of [['［動かす］', id('check')], ['▶', RUN], ['旗', id('flag')]]) {
        await write(divided);
        await page.click(button);
        await checkStopped(`0 での割り算（${name}）`, '04', ['合計-5円', '合計-30円']);
        await write(first);
    }
    await write(divided);
    await page.click(RUN);
    await page.waitForSelector(id('message'));
    await shot('edit-stopped');
    await write('sum = 0\ni を 1 から 5 まで 1 ずつ増やしながら繰り返す:\n    sum = i * 10 + sum\n    表示する("合計", sum, "円")');
    await page.click(RUN);
    await page.waitForSelector(id('next'));
    await page.waitForTimeout(900);
    check('直して動かすと正解になり、止まった知らせが消える', (await message()).includes('正解です') && (await noWarnings()) && (await consoleLines()).length === 5, await message());

    // はじめの値を入れる行が無くても、配列に足すだけでも、何回動かしても同じ（#5815）
    const sums = ['合計10円', '合計30円', '合計60円', '合計100円', '合計150円'];
    await open('trace-table-l1-edit');
    const noStart = 'i を 1 から 5 まで 1 ずつ増やしながら繰り返す:\n    goukei = goukei + i * 10\n    表示する("合計", goukei, "円")';
    await write(noStart);
    for (const [name, button] of [['［動かす］', id('check')], ['［動かす］をもう一度', id('check')], ['▶', RUN], ['旗', id('flag')]]) {
        await page.click(button);
        await checkShown(`はじめの値が無い（${name}）`, sums);
    }
    await write('A に 5 を追加する\n表示する(要素数(A))');
    for (const count of ['1 回め', '2 回め', '3 回め']) {
        await page.click(RUN);
        await checkShown(`配列に足すだけ（${count}）`, ['1']);
    }
    // おえたあとは、ふだんの日本語タブと同じく、値が残る
    await write(noStart);
    await page.click(RUN);
    await checkShown('はじめの値が無い（おえる前）', sums);
    await page.click(byId('lesson-task-bar-end'));
    await page.waitForTimeout(1000);
    for (const [name, last] of [['1 回め', '合計300円'], ['2 回め', '合計450円']]) {
        await page.click(RUN);
        await page.waitForTimeout(1500);
        const usual = await page.locator(byId('smalruby-console-line')).allTextContents();
        check(`おえたあとは、前の値から続ける（${name}）`, usual.length === 5 && usual.at(-1) === last, usual);
    }
    await open('trace-table-l1-edit');

    // おえたあとは、ふだんの日本語タブ。知らせて続ける
    await write(divided);
    await page.click(byId('lesson-task-bar-end'));
    await page.waitForTimeout(1000);
    await page.click(RUN);
    await page.waitForTimeout(1500);
    const told = await page.locator(byId('smalruby-console-warning')).allTextContents();
    const after = await page.locator(byId('smalruby-console-line')).allTextContents();
    check('おえたあとは、いままでどおり知らせて続ける', told.length === 1 && told[0].includes('続けます') && after.length === 5, { told, after });

    // おえてすぐに、コードタブでブロックを押す（日本語タブの ▶ を通らない実行）
    await open('trace-table-l1-edit');
    await write(divided);
    await page.click(RUN);
    await page.waitForSelector(id('message'));
    await page.waitForTimeout(800);
    await page.click(byId('lesson-task-bar-end'));
    await page.waitForTimeout(1000);
    await page.locator('[role="tab"]').first().click();
    await page.waitForTimeout(2000);
    const printed = await page.evaluate(async () => {
        const { vm } = window.smalruby;
        const lines = [];
        vm.runtime.on('SMALRUBY_CONSOLE_PRINT', (line) => lines.push(line));
        vm.runtime.toggleScript(vm.editingTarget.blocks.getScripts()[0], { target: vm.editingTarget, stackClick: true });
        await new Promise((resolve) => setTimeout(resolve, 1500));
        return lines;
    });
    check('おえてすぐにコードタブで押したブロックも、止まらずに続ける', printed.length === 5, printed);

    await open('array-index-l2-edit');
    runLabel = await page.getAttribute(RUN, 'aria-label');
    await page.click(RUN);
    await checkStopped('番号の外れ（そのまま ▶）', '04', []);
};

// マウスを使わずに、全部の問題を最後まで（答えは［答えを見て、まねる］で知り、［もう一度］で自分で書く）
const keyboard = async () => {
    await open(PROBLEMS[0]);
    const active = () => page.evaluate(() => document.activeElement.dataset.testid || document.activeElement.dataset.field || document.activeElement.className);
    // エディタの、文字を打つ所にいるか（空欄は入れない）
    const isWriting = () => page.evaluate(() => Boolean(document.activeElement.closest('.monaco-editor')) && document.activeElement.tagName !== 'SELECT');
    // フォーカスが見えるか（枠の線・影・枠の色のどれかがある）
    const visible = () =>
        page.evaluate(() => {
            const style = getComputedStyle(document.activeElement);
            return (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== 'none';
        });
    const tabTo = async (name, { back = false, escape = false } = {}) => {
        for (let i = 0; i < 60; i++) {
            if ([`lesson-answer-${name}`, name].includes(await active())) return;
            if (escape) await page.keyboard.press('Escape');
            await page.keyboard.press(back ? 'Shift+Tab' : 'Tab');
        }
        throw new Error(`${name} へ Tab で行けない（いま ${await active()}）`);
    };
    const jumps = [];
    for (const [index, problem] of PROBLEMS.entries()) {
        const kind = problem.split('-').at(-1);
        const notes = [];
        try {
            await page.waitForFunction((label) => document.querySelector('[data-testid="lesson-answer-panel"]')?.getAttribute('aria-label') !== label, jumps.last || null);
            await ready(async () => {
                await tabTo('lesson-practice-open');
                await page.keyboard.press('Enter');
            });
            await page.waitForTimeout(500);
            jumps.last = await page.getAttribute(id('panel'), 'aria-label');
            if (kind === 'edit') {
                await tabTo('reveal', { escape: true });
                await page.keyboard.press('Enter');
                await page.waitForTimeout(300);
                const answer = await answerProgram();
                // エディタへ戻る（Shift + Tab）
                for (let i = 0; i < 60 && !(await isWriting()); i++) await page.keyboard.press('Shift+Tab');
                await page.keyboard.press('Control+a');
                await page.evaluate((text) => window.monacoEditor.trigger('keyboard', 'type', { text }), 'x');
                await page.keyboard.press('Backspace');
                // 打つと字下げが自動で足されるので、写して貼るのと同じに入れる（貼っても正解・M23）
                await page.evaluate((text) => window.monacoEditor.trigger('keyboard', 'paste', { text }), answer);
                await page.waitForTimeout(300);
                await page.keyboard.press('Tab');
                if (!(await isWriting())) notes.push('Tab で字下げが入らずに外へ出た');
                await page.keyboard.press('Backspace');
                await page.keyboard.press('Escape');
                await page.keyboard.press('Tab');
                if (await isWriting()) notes.push('Esc のあと Tab で外へ出られない');
                await tabTo('check', { escape: true });
                await page.keyboard.press('Enter');
            } else {
                await tabTo('reveal');
                if (!(await visible())) notes.push('フォーカスが見えない');
                await page.keyboard.press('Space');
                await page.waitForSelector(id('again'));
                await page.waitForTimeout(500);
                const fields = page.locator(hasBlanks(kind) ? `.monaco-editor select[data-field], ${id('panel')} [data-field]` : `${id('panel')} input[data-field]`);
                const valuesOf = async () => Object.fromEntries(await fields.evaluateAll((elements) => elements.map((element) => [element.dataset.field, element.value])));
                const values = await valuesOf();
                await tabTo('again');
                await page.keyboard.press('Enter');
                await page.waitForTimeout(300);
                // 前の問から引き継いだ空欄は、初めから入っている
                for (const [name, value] of Object.entries(await valuesOf())) if (value === values[name]) delete values[name];
                const field = () => page.evaluate(() => document.activeElement.dataset.field);
                if (hasBlanks(kind)) {
                    const done = new Set();
                    for (let i = 0; i < 60 && done.size < Object.keys(values).length; i++) {
                        const name = await field();
                        if (name && name in values && !done.has(name)) {
                            if (!(await visible())) notes.push('空欄のフォーカスが見えない');
                            if (await page.evaluate(() => document.activeElement.tagName === 'INPUT')) await page.keyboard.type(values[name]);
                            for (let j = 0; j < 5 && (await page.evaluate(() => document.activeElement.value)) !== values[name]; j++) await page.keyboard.press('ArrowDown');
                            done.add(name);
                        }
                        await page.keyboard.press('Tab');
                    }
                    await tabTo('check');
                } else {
                    for (let i = 0; i < Object.keys(values).length; i++) {
                        await page.keyboard.type(values[await field()]);
                        await page.keyboard.press('Enter');
                    }
                    if ((await active()) !== 'lesson-answer-check') notes.push(`最後の欄から［答え合わせ］へ移らない（${await active()}）`);
                }
                await page.keyboard.press('Enter');
            }
            await page.waitForSelector(id('message'));
            await page.waitForTimeout(700);
            if (!(await message()).includes('正解です')) notes.push(await message());
            // 「1 行ずつ見る」で、行を選んで進む（プログラムの無い問題には出ない）
            if ((await page.locator(id('follow-line')).count()) > 0) {
                await tabTo('follow-line', { back: true, escape: kind === 'edit' });
                if (index === 0) await shot('keyboard-jump');
                await page.keyboard.press('ArrowDown');
                await page.keyboard.press('Tab');
                await page.keyboard.press('Enter');
                const position = await page.textContent(id('follow-position'));
                if (!position.includes('(02)')) notes.push(`(02) へ進まない: ${position}`);
            } else if (!problem.startsWith('full-practice')) {
                notes.push('「1 行ずつ見る」が無い');
            }
            await tabTo('next', { escape: kind === 'edit' });
            if (!(await visible())) notes.push('［次］のフォーカスが見えない');
            await page.keyboard.press('Enter');
        } catch (error) {
            notes.push(error.message.split('\n')[0]);
        }
        check(`${problem}: キーボードだけで解いて、次へ進む`, notes.length === 0, notes);
        // コースの最後の問題のあとは、レッスン表が開く
        const next = PROBLEMS[index + 1];
        const endsCourse = next && next.split('-l')[0] !== problem.split('-l')[0];
        if (endsCourse) {
            await page.waitForTimeout(800);
            check(`${problem} のあとは、レッスン表が開く`, (await page.locator('[class*="lessons-library"]').count()) > 0);
            await page.keyboard.press('Escape');
        }
        if (next && (notes.length > 0 || endsCourse)) {
            jumps.last = null;
            await go(next);
        }
    }
    await page.waitForTimeout(1000);
    check('最後の問題のあとは、レッスン表が開く', (await page.locator('[class*="lessons-library"]').count()) > 0);
};

// --- 途中の保存 ---

// 「コンピューターに保存」の、保存するファイルの代わり。書いた中身を window.savedFiles に残す
const fakeFile = () =>
    page.addInitScript(() => {
        // 自動操作のブラウザでは、ファイルへの保存を使わない（lib/computer-file.js）
        Object.defineProperty(navigator, 'webdriver', { get: () => false });
        window.savedFiles = [];
        let parts = [];
        let bytes = new Uint8Array();
        let lastModified = 1;
        const handle = {
            kind: 'file',
            name: 'lesson.sb3',
            isSameEntry: () => Promise.resolve(true),
            queryPermission: () => Promise.resolve('granted'),
            requestPermission: () => Promise.resolve('granted'),
            getFile: () => Promise.resolve(new File([bytes], 'lesson.sb3', { lastModified })),
            createWritable: () => {
                parts = [];
                return Promise.resolve({
                    write: (data) => Promise.resolve(parts.push(data)),
                    abort: () => Promise.resolve(),
                    close: async () => {
                        bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
                        lastModified += 1000;
                        window.savedFiles.push(bytes);
                    },
                });
            },
        };
        window.showSaveFilePicker = () => Promise.resolve(handle);
        window.showOpenFilePicker = () => Promise.resolve([handle]);
    });
const savedCount = () => page.evaluate(() => window.savedFiles.length);
const lastSaved = () => page.evaluate(() => [...window.savedFiles.at(-1)]);
const waitSaved = (count) => page.waitForFunction((n) => window.savedFiles.length >= n, count, { timeout: 15000 });

// 保存した作品を、別のページで開いて、日本語タブで読む
const reader = { page: null };
const readSaved = async (bytes) => {
    if (!reader.page) {
        reader.page = await context.newPage();
        await reader.page.goto(`${BASE}/?no_beforeunload=1&locale=ja&tab=code`, { waitUntil: 'domcontentloaded' });
        await reader.page.waitForFunction(() => window.smalruby && window.smalruby.startChallenge && document.querySelectorAll('[role="tab"]').length === 5, null, { timeout: 60000 });
        await reader.page.locator('[role="tab"]').nth(4).click();
        await reader.page.waitForFunction(() => window.monacoEditor && window.smalruby.vm);
        await reader.page.waitForTimeout(800);
    }
    await reader.page.bringToFront();
    await reader.page.locator('[role="tab"]').nth(0).click();
    await reader.page.evaluate((data) => window.smalruby.vm.loadProject(new Uint8Array(data).buffer), bytes);
    await reader.page.waitForTimeout(1200);
    await reader.page.locator('[role="tab"]').nth(4).click();
    await reader.page.waitForTimeout(1500);
    const text = await reader.page.evaluate(() => window.monacoEditor.getValue());
    await page.bringToFront();
    return text;
};
// 作品から日本語にもどすと、余りの % は全角になる（ふだんの日本語タブも同じ）
const plain = (text) => text.replaceAll('％', '%').split('\n').filter((row) => !/^\s*(#|$)/.test(row)).map((row) => row.trimEnd()).join('\n');

const save = async () => {
    await fakeFile();
    const press = async () => {
        const before = await savedCount();
        await page.keyboard.press('Control+s');
        await waitSaved(before + 1);
        await page.waitForTimeout(500);
    };
    const look = async () => ({
        program: await program(),
        values: await page.locator('[data-field]').evaluateAll((fields) => fields.map((field) => field.value)),
        message: await page.locator(id('message')).allTextContents(),
        console: await consoleLines(),
        follow: await page.locator(id('follow-position')).allTextContents(),
        compare: await compareRows(),
        locked: await locked(),
        tab: await selectedTab(),
    });
    const verify = async (name, expected) => {
        const before = await look();
        await press();
        const after = await look();
        check(`${name}: 保存しても、レッスンの画面は変わらない`, JSON.stringify(before) === JSON.stringify(after), { before, after });
        const text = await readSaved(await lastSaved());
        check(`${name}: 見えているプログラムが作品に入る`, plain(text) === plain(expected), { text, expected });
    };
    await open('trace-table-l1-table');
    await page.click('body', { position: { x: 5, y: 640 } });
    const source = await program();
    await inputs().first().fill('30');
    await verify('表・動かす前', source);
    await page.click(id('reveal'));
    await page.waitForTimeout(900);
    await verify('表・動かしたあと', source);
    await go('trace-table-l1-count');
    await verify('回数・動かす前', source);
    await page.click(id('reveal'));
    await page.waitForTimeout(900);
    await verify('回数・動かしたあと', source);

    await go('array-index-l1-blank');
    const withBlanks = await program();
    const fill = (picks) => withBlanks.replace(/【(.)】/g, (_, name) => picks[name]);
    const right = { ア: 'Kion[ichiban]', イ: 'i', ウ: 'Kion[ichiban]' };
    await verify('空欄・動かす前（残りは正しい答え）', fill(right));
    await blankOf('ア').selectOption('Kion[1]');
    await verify('空欄・1 つだけ選んだ', fill({ ...right, ア: 'Kion[1]' }));
    check('正しい答えは、画面に出ない', (await blankOf('イ').inputValue()) === '');
    await blankOf('イ').selectOption('ichiban');
    await blankOf('ウ').selectOption('i');
    await page.click(id('check'));
    await page.waitForSelector(id('message'));
    await page.waitForTimeout(900);
    await verify('空欄・動かしたあと', fill({ ア: 'Kion[1]', イ: 'ichiban', ウ: 'i' }));

    await go('trace-table-l3-edit');
    const first = await program();
    await verify('書きかえ・動かす前', first);
    const mine = first.replace('    mizu = mizu + 12', '    mizu = mizu + 13');
    await write(mine);
    await verify('書きかえ・書いて動かしていない', mine);
    await page.click(RUN);
    await page.waitForSelector(id('message'));
    await page.waitForTimeout(900);
    await verify('書きかえ・動かしたあと', mine);
    // 自動保存（タブが隠れたとき）
    const later = mine.replace('+ 13', '+ 14');
    await write(later);
    const count = await savedCount();
    await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitSaved(count + 1);
    await page.evaluate(() => {
        delete document.visibilityState;
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
    });
    check('自動保存にも、書いたものが入る', plain(await readSaved(await lastSaved())) === plain(later));
    check('自動保存のあとも、レッスンが続く', (await program()) === later && (await page.locator(id('panel')).isVisible()));
    // 動いているあいだの保存で、止まらない
    await write('a = 0\na < 1 の間繰り返す:\n    b = 1\n表示する(a)');
    await page.click(RUN);
    await page.waitForSelector(id('message'), { timeout: 20000 });
    await page.waitForTimeout(600);
    await press();
    check('動いているあいだに保存しても、止まらない', (await page.evaluate(() => window.smalruby.vm.runtime.threads.length)) > 0);
    // 変換の誤りの印は、書きかえて読めない行になったら消える（前の誤りの文を残さない）
    const converted = () => page.evaluate(() => window.monaco.editor.getModelMarkers({ owner: 'smalruby' }).length);
    await write('x = "a" + 1');
    await page.keyboard.press('Control+s');
    await page.waitForTimeout(1200);
    check('ブロックにできない行があると、印が付く', (await converted()) === 1, await converted());
    await write('もし 1 ならば');
    check('読めない行に書きかえると、前の誤りの印が消える', (await converted()) === 0, await converted());
    // 読めない行
    await write('a = @');
    const kept = await savedCount();
    await page.keyboard.press('Control+s');
    await page.waitForTimeout(1500);
    await shot('save-error');
    const alerts = (await page.locator('[class*="alert_alert-message"]').allTextContents()).join();
    check('読めない行があると、保存せずに知らせる（ふだんと同じ）', (await savedCount()) === kept && alerts.length > 0, alerts);
    await page.click(id('reset'));
    // 次の問題へ移っても、書いたものも誤りの知らせも持ちこまない
    await write('a = @');
    await go('array-index-l1-edit');
    const kion = await program();
    check('次の問題へ移っても、誤りの知らせが増えない', !(await page.locator('[class*="alert_alert-message"]').allTextContents()).join().includes('ブロック'), await page.locator('[class*="alert_alert-message"]').allTextContents());
    await verify('次の問題', kion);
    // おえたあとに残るものと同じ
    await page.click(byId('lesson-task-bar-end'));
    await page.waitForTimeout(1200);
    check('おえると、同じものが残る', plain(await program()) === plain(kion), await program());
    await press();
    check('おえたあとの保存', plain(await readSaved(await lastSaved())) === plain(kion));
};

// レッスンの課題の途中で提出する（クラスの API は、ここで返す代わりのもの）
const submit = async () => {
    const lesson = { courseId: 'trace-table', challengeIds: ['trace-table-l1-table', 'trace-table-l1-count', 'trace-table-l1-edit'], requiredChallengeIds: [], completion: { type: 'count', count: 1 }, submitWork: true, scoring: null };
    let uploaded = null;
    const json = (route, body) => route.fulfill({ json: body });
    await page.route('**/classrooms/verify-session', (route) => json(route, { valid: true, hasAssignment: true, submission: null }));
    await page.route('**/continuable-submissions', (route) => json(route, {}));
    await page.route('**/classrooms/c1/assignment', (route) => json(route, { assignment: null, lesson }));
    await page.route('**/lesson-progress', (route) => json(route, { challenges: {}, current: null, updatedAt: null }));
    await page.route('**/classrooms/c1/submissions', (route) =>
        json(route, { uploadUrl: 'https://upload.invalid/project', thumbnailUploadUrl: 'https://upload.invalid/thumb', screenshotUploadUrls: Array.from({ length: 10 }, (_, i) => `https://upload.invalid/shot${i}`), submissionId: 'sub-1', submittedAt: new Date().toISOString() }));
    await page.route('**/classrooms/c1/submissions/*/complete', (route) => json(route, { submissionId: 'sub-1', status: 'submitted', submittedAt: new Date().toISOString() }));
    await page.route('https://upload.invalid/**', (route) => {
        if (route.request().url().endsWith('/project')) uploaded = [...route.request().postDataBuffer()];
        return route.fulfill({ status: 200, body: '', headers: { 'access-control-allow-origin': '*' } });
    });
    await page.addInitScript((stored) => {
        if (window.location.protocol !== 'https:' && window.location.protocol !== 'http:') return;
        window.localStorage.setItem('smalruby:classroom', JSON.stringify(stored));
    }, { role: 'student', classroomId: 'c1', className: '1 年 1 組', assignmentName: '表で追う', joinCode: 'abc234', seatNumber: 7, memberId: 'seat-07', sessionToken: 'stub', joinedAt: new Date().toISOString(), submissionStatus: null, lastSubmittedAt: null, studentLesson: lesson });
    // 提出するボタンは、課題の条件（1 つ）を満たすと出る
    await open('trace-table-l1-table');
    await page.click(id('reveal'));
    await page.waitForTimeout(1500);
    await go('trace-table-l1-edit');
    const mine = (await program()).replace('i * 10', 'i * 20');
    await write(mine);
    await shot('submit-before');
    await page.locator(byId('classroom-menu-submit')).click();
    await page.locator(byId('classroom-submit-confirm')).click();
    await page.locator(byId('classroom-phase-submit-done')).waitFor({ timeout: 60000 });
    await shot('submitted');
    check('提出した作品に、書いたものが入る', uploaded !== null && plain(await readSaved(uploaded)) === plain(mine), uploaded && (await readSaved(uploaded)));
    await page.locator(byId('classroom-submit-done-continue')).click();
    await page.waitForTimeout(500);
    check('提出しても、書いたものはそのまま', (await program()) === mine, await program());
};

// 途中で、ほかの作品を開く
const openAnother = async () => {
    await goto('tab=japanese');
    await page.waitForFunction(() => window.monacoEditor && window.smalruby && window.smalruby.vm, null, { timeout: 60000 });
    await page.waitForTimeout(800);
    await page.evaluate(() => window.monacoEditor.setValue('mae = 5\n表示する(mae)'));
    await page.waitForTimeout(500);
    await page.click(RUN);
    await page.waitForTimeout(900);
    const bytes = await page.evaluate(async () => [...new Uint8Array(await (await window.smalruby.vm.saveProjectSb3()).arrayBuffer())]);
    for (const text of [null, 'a = 9', 'a = @']) {
        await open('trace-table-l1-edit');
        if (text) await write(text);
        await page.evaluate((data) => window.smalruby.vm.loadProject(new Uint8Array(data).buffer), bytes);
        await page.waitForTimeout(2000);
        const alerts = (await page.locator('[class*="alert_alert-message"]').allTextContents()).join();
        if ((await selectedTab()) !== '日本語') await page.locator('[role="tab"]').nth(4).click();
        await page.waitForTimeout(1500);
        await shot(`open-${text === null ? 'first' : text.length}`);
        check(`${text === null ? '開いただけ' : text} で、ほかの作品を開くと、その作品になる`,
            (await page.locator(id('panel')).count()) === 0 && plain(await program()) === 'mae = 5\n表示する(mae)' && alerts === '', [await program(), alerts]);
    }
};

const sizes = async () => {
    await open(PROBLEMS[0]);
    for (const problem of PROBLEMS) {
        if (problem !== PROBLEMS[0]) await go(problem);
        const marks = await page.evaluate(() => window.monaco.editor.getModelMarkers({}).map(({ message }) => message));
        if (marks.length > 0) check(`${problem}: 初めのプログラムに、誤りの印が無い`, false, marks);
        const line = [];
        for (const [width, height] of [[1366, 650], [1300, 600], [1024, 600]]) {
            await page.setViewportSize({ width, height });
            await page.waitForTimeout(250);
            const before = await page.evaluate(() => {
                const panel = document.querySelector('[data-testid="lesson-answer-panel"]');
                panel.scrollTop = 0;
                const { bottom } = panel.getBoundingClientRect();
                // ［答え合わせ］と、その下の［答えを見て、まねる］の、欄の下の端までの余り
                const buttons = ['check', 'reveal'].map((name) => document.querySelector(`[data-testid="lesson-answer-${name}"]`).getBoundingClientRect().bottom);
                return { wide: panel.scrollWidth - panel.clientWidth, page: document.documentElement.scrollWidth - window.innerWidth, left: Math.round(bottom - Math.max(...buttons)) };
            });
            // 通し練習の問 3 だけは、縦に送ってよい（送る量は verify-lesson-practice.mjs の sizes が出す）
            const fits = before.left >= 0 || problem.endsWith('-extend');
            if (before.wide > 0 || before.page > 0 || !fits) line.push({ width, height, ...before });
            if (width === 1024) await shot(`1024-${problem}`);
        }
        check(`${problem}: 答える前、横にはみ出さず、［答え合わせ］と［答えを見て、まねる］まで見える`, line.length === 0, line);
        const after = [];
        const isEdit = problem.endsWith('-edit');
        const solve = async () => {
            if (isEdit) {
                await page.click(id('check'));
                return;
            }
            await page.click(id('reveal'));
        };
        if (isEdit) {
            await page.click(id('reveal'));
            const answer = await answerProgram();
            await write(answer);
        }
        await solve();
        await page.waitForSelector(id('next'));
        await page.waitForTimeout(900);
        for (const [width, height] of [[1024, 600], [1300, 600], [1366, 650]]) {
            await page.setViewportSize({ width, height });
            if (width !== 1024) {
                if (!isEdit) await page.click(id('again'));
                await solve();
            }
            await page.waitForTimeout(800);
            const seen = await page.evaluate(() => {
                const panel = document.querySelector('[data-testid="lesson-answer-panel"]');
                const { top, bottom } = panel.getBoundingClientRect();
                const inside = (name) => {
                    const box = document.querySelector(`[data-testid="lesson-answer-${name}"]`).getBoundingClientRect();
                    return box.top >= top - 1 && box.bottom <= bottom + 1;
                };
                return { wide: panel.scrollWidth - panel.clientWidth, message: inside('message'), next: inside('next') };
            });
            if (seen.wide > 0 || !seen.message || !seen.next) after.push({ width, height, ...seen });
            if (width === 1024) await shot(`1024-${problem}-seen`);
        }
        check(`${problem}: 答えたあと、結果と［次のチャレンジ］が見える所まで送る`, after.length === 0, after);
    }
};

// 全部の問題でまちがえる。「正解」も［次のチャレンジ］も出ない
const wrong = async () => {
    await open(PROBLEMS[0]);
    for (const [index, problem] of PROBLEMS.entries()) {
        if (index > 0) await go(problem);
        const kind = problem.split('-').at(-1);
        if (hasBlanks(kind)) {
            await fillAll('987');
            for (const choice of await page.locator(`${id('panel')} select[data-field]`).all()) await choice.selectOption({ index: 1 });
            // 初めの組は、全部 1 つめの選択肢。それで正解になる問題は無い（正解なら NG になる）
            const names = await page.locator('.monaco-editor select[data-field]').evaluateAll((all) => [...new Set(all.map((element) => element.dataset.field))]);
            for (const name of names) await page.locator(`.monaco-editor select[data-field="${name}"]`).first().selectOption({ index: 1 });
        } else if (kind !== 'edit') {
            await fillAll('987');
        }
        await page.click(id('check'));
        await page.waitForSelector(id('message'));
        await page.waitForTimeout(500);
        const said = await message();
        // 空欄と書きかえは、ちがう行の比べ（いまの表示・めざす表示）か、止まった所が理由になる
        const isShown = ['blank', 'edit', 'extend'].includes(kind)
            ? said.includes('止まりました') || (await compareRows()).some((cells) => cells.join().includes('ちがう'))
            : said.includes('ずれました') || said.includes('ちがいます');
        check(`${problem}: まちがいは正解にならず、どこがちがうかが出る`, !said.includes('正解です') && isShown && (await page.locator(id('next')).count()) === 0, said);
        await shot(`wrong-${problem}`);
        console.log(`   ${said.slice(0, 120)}`);
    }
};

// 「途中の値」を答える問い（回数の問題の中）
const value = async () => {
    for (const [problem, right, last, unit, name] of [
        ['nested-loops-l1-count', ['6', '3'], '6', '', 'kosu'],
        ['time-model-l3-count', ['1', '8'], '0', '人', 'retsu'],
    ]) {
        await page.setViewportSize({ width: 1024, height: 600 });
        await open(problem);
        const units = await inputs().evaluateAll((all) => all.map((input) => (input.nextSibling ? input.parentElement.lastChild.textContent.trim() : '')));
        check(`${problem}: 単位は「回」と「${unit}」`, units.join() === `回,${unit}`, units);
        const usesArray = problem === 'time-model-l3-count';
        check(`${problem}: 配列の約束の帯は、配列のあるプログラムだけに出る`, ((await page.locator(id('promise')).count()) > 0) === usesArray);
        const answer = async (...values) => {
            for (const [i, input] of (await inputs().all()).entries()) await input.fill(values[i]);
            await page.click(id('check'));
            await page.waitForTimeout(500);
            return message();
        };
        const wrong = await answer(right[0], last);
        await shot(`value-${problem}-wrong`);
        check(`${problem}: 最後の値はまちがい。数え方ではなく、値の読み方を言う`,
            wrong.includes('2 番めがちがいます') && wrong.includes(`${name} の値を読みましょう`) && !wrong.includes('回数を数え'), wrong);
        const both = await answer('99', '99');
        await shot(`value-${problem}-both`);
        const fits = await page.evaluate(() => {
            const panel = document.querySelector('[data-testid="lesson-answer-panel"]');
            const box = document.querySelector('[data-testid="lesson-answer-message"]').getBoundingClientRect();
            const { top, bottom } = panel.getBoundingClientRect();
            return box.top >= top - 1 && box.bottom <= bottom + 1 && panel.scrollWidth <= panel.clientWidth;
        });
        check(`${problem}: 2 つともまちがえると両方を言い、1024×600 でも文が全部見える`, both.includes('回数を数え') && both.includes('値を読みましょう') && fits, [both, fits]);
        check(`${problem}: 正しい値で正解`, (await answer(...right)).includes('正解です'));
    }
};

// 帯・点線・時刻の場所（図の左の端から。px）と、図の外へのはみ出し
const bandsNow = () =>
    page.$eval(id('bands'), (figure) => {
        const { left, right } = figure.getBoundingClientRect();
        const parts = [...figure.querySelectorAll('[data-testid^="lesson-answer-band"] , [data-testid="lesson-answer-band"] > span')];
        const boxes = parts.map((part) => part.getBoundingClientRect()).filter(({ width }) => width > 0);
        return {
            labels: [...figure.querySelectorAll('[data-testid="lesson-answer-band"]')].map((band) => band.textContent),
            waits: figure.querySelectorAll('[data-testid="lesson-answer-band-wait"]').length,
            inside: boxes.every((box) => box.left >= left - 1 && box.right <= right + 1),
            row: Math.round(figure.children[1].getBoundingClientRect().height),
            // 時刻の字が、帯の中に入り切っているか
            cut: [...figure.querySelectorAll('[data-testid="lesson-answer-band"] > span')].filter((band) => band.scrollWidth > band.clientWidth + 1 && band.textContent).length,
            name: figure.getAttribute('aria-label'),
        };
    });
const bands = async () => {
    const ALL = '0〜10,10〜15,15〜23,25〜31';
    const cell = (key) => page.locator(id(`field-${key}`));
    await open('time-model-l1-table');
    await cell('1-2').fill('10');
    await cell('1-3').fill('15');
    await cell('2-2').fill('15');
    await page.evaluate(() => document.activeElement.blur());
    await shot('c4l1-1-band-1366x650');
    const now = await bandsNow();
    check('書いた行だけに帯が出て、待ちは点線。1 行は 18px', now.labels.join() === '0〜10,10〜15' && now.waits === 1 && now.inside && now.row === 18 && now.cut === 0, now);
    for (const [name, from, to, labels] of [
        ['narrow', '10', '11', '0〜10,10〜11'],
        ['over', '100', '115', '0〜10,100〜115'],
        ['long', '1', '99999999', '0〜10,1〜99999999'],
        ['back', '15', '10', '0〜10'],
        ['word', '10', 'あ', '0〜10'],
    ]) {
        await cell('1-2').fill(from);
        await cell('1-3').fill(to);
        await shot(`band-${name}`);
        const drawn = await bandsNow();
        check(`${from} から ${to}: 図の外へはみ出さず、字が切れない`, drawn.labels.join() === labels && drawn.inside && drawn.cut === 0, drawn);
    }
    await page.click(id('reveal'));
    await page.waitForTimeout(600);
    check('答えを見ると、全部の帯が出る', (await bandsNow()).labels.join() === ALL, await bandsNow());
    await shot('band-seen');
    await page.click(id('again'));
    check('もう一度、自分で解くと、はじめの行だけに戻る', (await bandsNow()).labels.join() === '0〜10');
    await go('time-model-l1-blank');
    check('続きの問題では、埋まった表と同じ欄に、全部の帯が見える（A6）', (await bandsNow()).labels.join() === ALL);
    await shot('band-blank');
    await go('time-model-l1-edit');
    check('別の日の 4 人の問題には、図が無い', (await page.locator(id('bands')).count()) === 0);
    await go('nested-loops-l1-count');
    await shot('c3l1-2-count-1366x650');
    await page.setViewportSize({ width: 1024, height: 600 });
    await go('nested-loops-l5-edit');
    await shot('c3l5-3-edit-1024x600');
};

const start = async () => {
    // ふだんの日本語タブで書いたプログラムがある
    await goto('tab=japanese');
    await page.waitForFunction(() => window.monacoEditor && window.smalruby, null, { timeout: 60000 });
    await page.waitForTimeout(800);
    const column = () => page.$eval(byId('smalruby-console-slot'), (element) => Math.round(element.getBoundingClientRect().width));
    const usual = await column();
    await page.evaluate(() => window.monacoEditor.setValue('mae = 5\n表示する(mae)'));
    await page.waitForTimeout(500);
    await page.click(RUN);
    await page.waitForTimeout(700);
    await shot('usual-japanese');
    const mine = await program();
    const begin = () => page.evaluate(() => window.smalruby.startChallenge('trace-table-l1-table'));
    await begin();
    await page.waitForSelector(byId('confirm-dialog'));
    await shot('start-confirm');
    await page.click(byId('confirm-dialog-cancel'));
    await page.waitForTimeout(500);
    check('やめると、何も変わらない', (await program()) === mine && (await page.locator(id('panel')).count()) === 0, await program());
    await begin();
    await page.click(byId('confirm-dialog-confirm'));
    await ready();
    await page.waitForTimeout(800);
    check('進むと、問題のプログラムだけになる', (await program()).startsWith('goukei = 0') && !(await program()).includes('mae'), await program());
    check('前の作品の表示が混ざらない', (await page.locator(byId('smalruby-console')).count()) === 0);

    await page.click(byId('lesson-task-bar-end'));
    await page.waitForTimeout(1200);
    await shot('ended');
    check('おえると、プログラムが日本語タブに残る', (await program()).includes('goukei = goukei + i * 10'), await program());
    check('右の列は、もとの幅にもどる', (await column()) === usual, [usual, await column()]);
    await page.locator('.monaco-editor .view-line').first().click();
    await page.keyboard.press('End');
    await page.keyboard.type(' + 1');
    check('書きかえられるようになる', (await program()).startsWith('goukei = 0 + 1'), await program());
    await page.click(RUN);
    await page.waitForTimeout(900);
    check('ふだんの ▶ で動き、コンソールに出る', (await consoleLinesOf(byId('smalruby-console'))).join() === '合計151円', await consoleLinesOf(byId('smalruby-console')));
    const tabs = page.locator('[role="tab"]');
    await tabs.nth(3).click();
    await page.waitForTimeout(1000);
    check('ほかのタブへ移れる', (await selectedTab()) === 'ルビー', await selectedTab());
};

// レッスンをおえる（A27）: 4 種類の問題の、途中とできたあと。引数で種類を選ぶ（end table のように。2 本までなら並べて流してよい）
const end = async () => {
    const problems = ONLY.length > 0 ? PROBLEMS : ['trace-table-l1-table', 'trace-table-l1-count', 'trace-table-l2-blank', 'trace-table-l1-edit'];
    const kindOf = (problem) => problem.split('-').at(-1);
    // 書きかえの途中の形（元の書き方 → 書きかえたあと）
    const HALFWAY = { 'trace-table-l1': ['i * 10', 'i * 20'], 'nested-loops-l5': ['bus = 4', 'bus = 5'], 'time-model-l1': ['aki = 0', 'aki = 1'] };
    // 画面の VM を動かして、表示した文と、終わったときの変数の値を返す。「表示する」の無いプログラムもあるので、表示だけではくらべない。
    // 前に動かした値が残らないよう、先に仮の値を入れておく。10 秒待っても動かなければ null
    const outcomeOf = async (start) => {
        await page.evaluate(() => {
            const { vm } = window.smalruby;
            if (!window.printed) vm.runtime.on('SMALRUBY_CONSOLE_PRINT', (line) => window.printed.push(typeof line === 'object' ? String(line.text ?? JSON.stringify(line)) : String(line)));
            window.printed = [];
            window.valuesNow = () =>
                vm.runtime.targets.flatMap((target) => Object.values(target.variables)).filter(({ type }) => type === '' || type === 'list').map(({ name, value }) => `${name}=${value}`).sort();
            for (const variable of vm.runtime.targets.flatMap((target) => Object.values(target.variables))) {
                if (variable.type === '') variable.value = 'まだ';
                if (variable.type === 'list') variable.value = [];
            }
            window.valuesBefore = window.valuesNow().join();
            window.idleSince = null;
        });
        await start();
        const hasRun = await page
            .waitForFunction(() => {
                const isIdle = window.valuesNow().join() !== window.valuesBefore && window.smalruby.vm.runtime.threads.every(({ updateMonitor }) => updateMonitor);
                window.idleSince = isIdle ? (window.idleSince ?? Date.now()) : null;
                return isIdle && Date.now() - window.idleSince > 300;
            }, null, { timeout: 10000, polling: 50 })
            .then(() => true, () => false);
        return hasRun ? page.evaluate(() => ({ printed: window.printed, values: window.valuesNow() })) : null;
    };
    const isSameOutcome = (one, other) => one !== null && JSON.stringify(one) === JSON.stringify(other);
    const pressRun = () => page.click(RUN);
    // コードのタブで、かたまりを押したのと同じ（帽子のブロックは無いので、旗では動かない。ふだんの日本語タブと同じ）
    const pressBlocks = () =>
        page.evaluate(() => {
            const { vm } = window.smalruby;
            vm.runtime.toggleScript(vm.editingTarget.blocks._scripts[0], { target: vm.editingTarget, stackClick: true });
        });
    const tabs = page.locator('[role="tab"]');
    const goTab = async (index) => {
        await tabs.nth(index).click();
        await page.waitForTimeout(900);
    };
    const stageWidth = () => page.$eval('[class*="stage_stage-wrapper"]', (element) => Math.round(element.getBoundingClientRect().width));
    const slotWidth = () => page.$eval(byId('smalruby-console-slot'), (element) => Math.round(element.getBoundingClientRect().width));
    // 始める前: ステージは小、日本語タブの命令一覧を、はじめと逆にしておく
    await goto('tab=code');
    await page.waitForFunction(() => window.smalruby && window.smalruby.startChallenge && document.querySelectorAll('[role="tab"]').length === 5, null, { timeout: 60000 });
    await page.waitForTimeout(800);
    await page.locator(`${STAGE_SIZES} button`).first().click();
    await page.waitForTimeout(300);
    const usualStage = await stageWidth();
    await goTab(4);
    await page.waitForFunction(() => window.monacoEditor);
    const list = () => attribute(byId('ruby-toolbar-command-list'), 'aria-checked');
    await page.click(byId('ruby-toolbar-command-list'));
    const usual = [await list(), await slotWidth()];
    for (const problem of problems.filter((name) => !process.argv[3] || kindOf(name) === process.argv[3])) {
        const kind = kindOf(problem);
        for (const isDone of [false, true]) {
            const name = `${problem}（${isDone ? 'できたあと' : '途中'}）`;
            await page.evaluate((challenge) => {
                window.smalruby.startChallenge(challenge);
            }, problem);
            await page.waitForTimeout(700);
            const confirm = page.locator(byId('confirm-dialog-confirm'));
            if (await confirm.isVisible().catch(() => false)) await confirm.click();
            await page.waitForTimeout(900);
            await ready();
            await page.waitForTimeout(400);
            await tabs.nth(3).click();
            await page.waitForTimeout(300);
            const said = await page.locator(byId('lesson-tab-locked-alert')).allTextContents();
            check(`${name}: ルビーのタブを押すと、日本語タブのままお知らせ`, said.join() === RULE && (await selectedTab()) === '日本語', said);
            if (kind === 'edit' && isDone) {
                await page.click(id('reveal'));
                await write(await answerProgram());
            } else if (kind === 'edit') {
                await write((await program()).replace(...HALFWAY[problem.replace('-edit', '')]));
            }
            // 途中では 1 つだけ選び、残りを空けておく
            const picked = kind === 'blank' && !isDone;
            if (picked) await blankOf('ア').first().selectOption({ index: 1 });
            const choice = picked && (await blankOf('ア').first().inputValue());
            if (isDone) {
                await page.click(id(kind === 'edit' ? 'check' : 'reveal'));
                await page.waitForSelector(id('next'));
                await page.waitForTimeout(700);
                if (kind === 'edit') check(`${name}: 正解になってから、おえる`, (await message()).includes('正解です'), await message());
            }
            const shown = await program();
            await page.click(byId('lesson-task-bar-end'));
            await page.waitForTimeout(900);
            const left = await program();
            const told = await page.locator(byId('lesson-notice-blanksFilled')).allTextContents();
            await shot(`end-${problem}-${isDone ? 'done' : 'middle'}`);
            const same = kind === 'blank' ? !left.includes('【') && (!choice || left.includes(choice)) : plain(left) === plain(shown);
            check(`${name}: 書いた・選んだプログラムが、日本語タブに残る`, same && (await selectedTab()) === '日本語' && (await page.locator(id('panel')).count()) === 0, left);
            check(`${name}: 空欄に正しい答えを入れたときだけ知らせる`, told.join() === (picked ? '選んでいなかった空欄には、正しい答えを入れました' : ''), told);
            check(`${name}: 命令一覧の開け閉めと、右の列の幅がもどる`, [await list(), await slotWidth()].join() === usual.join(), [usual, await list(), await slotWidth()]);
            const traces = await page.evaluate(() => {
                const { EditorOption } = window.monaco.editor;
                return {
                    marks: document.querySelectorAll('.lesson-current-line, .lesson-marked-line, .lesson-line-number, .lesson-blank-text').length,
                    readOnly: window.monacoEditor.getOption(EditorOption.readOnly),
                };
            });
            check(`${name}: 行の光りと、読むだけの状態が残らない`, traces.marks === 0 && !traces.readOnly, traces);
            const usualRun = await outcomeOf(pressRun);
            await goTab(3);
            const ruby = await program();
            const variables = [...new Set([...left.matchAll(/^\s*([a-z]+) = /gm)].map(([, variable]) => variable))];
            check(`${name}: ルビーのタブで開ける`, (await selectedTab()) === 'ルビー' && variables.length > 0 && variables.every((variable) => ruby.includes(variable)) && !ruby.includes('繰り返す'), ruby);
            // ルビーのタブの ▶ は、カーソルのある行を動かす。1 行めが「# すべての配列の添字は…」だと動かないので、プログラムの行に移す
            await page.evaluate((row) => window.monacoEditor.setPosition({ lineNumber: row, column: 1 }), ruby.split('\n').findIndex((row) => row.trim() && !row.startsWith('#')) + 1);
            const byRuby = await outcomeOf(pressRun);
            check(`${name}: ルビーのタブの ▶ でも、表示と変数の値が同じ`, isSameOutcome(usualRun, byRuby), { byRuby, usualRun });
            await goTab(0);
            // くり返しの深さ（二重のくり返しは 2 以上）を、日本語のプログラムの字下げとくらべる
            const { blocks, depth } = await page.evaluate(() => {
                const all = window.smalruby.vm.editingTarget.blocks._blocks;
                const isLoop = ({ opcode }) => /repeat|forever|for_each|while/.test(opcode);
                // くり返しの次につながるブロックは中ではないので、くり返しのブロックは「中（SUBSTACK）にいるか」で数える
                const inside = (block) => {
                    const parent = block && all[block.parent];
                    if (!parent) return 0;
                    return inside(parent) + (isLoop(parent) && parent.next !== block.id ? 1 : 0);
                };
                const loops = Object.values(all).filter(isLoop);
                return { blocks: Object.keys(all).length, depth: Math.max(0, ...loops.map((block) => inside(block) + 1)) };
            });
            const loopStack = [];
            let expectedDepth = 0;
            for (const row of left.split('\n').filter((text) => text.trim())) {
                const indent = row.search(/\S/);
                while (loopStack.length > 0 && loopStack.at(-1) >= indent) loopStack.pop();
                if (row.includes('繰り返す:')) loopStack.push(indent);
                expectedDepth = Math.max(expectedDepth, loopStack.length);
            }
            check(`${name}: コードのタブに、ブロックで出る。くり返しの重なり（${expectedDepth}）も同じ`, (await selectedTab()) === 'コード' && blocks > 3 && depth === expectedDepth, { blocks, depth, expectedDepth });
            const byBlocks = await outcomeOf(pressBlocks);
            check(`${name}: ブロックを動かしても、表示と変数の値が同じ（${[...(usualRun?.printed ?? []), ...(usualRun?.values ?? [])].join(' / ')}）`, isSameOutcome(usualRun, byBlocks), { byBlocks, usualRun });
            check(`${name}: ステージの大きさがもどる`, (await stageWidth()) === usualStage, [usualStage, await stageWidth()]);
            if (kind === 'blank' && !isDone) await shot('end-code');
            await goTab(1);
            const costumes = await selectedTab();
            await goTab(2);
            check(`${name}: コスチュームと音のタブも開ける`, costumes === 'コスチューム' && (await selectedTab()) === '音', [costumes, await selectedTab()]);
            await goTab(4);
            check(`${name}: 日本語タブに戻っても、中身が同じ`, (await selectedTab()) === '日本語' && plain(await program()) === plain(left), [left, await program()]);
        }
    }
    if (process.argv[3] && process.argv[3] !== 'table') return;
    // ほかのコースへ移ると、制限も、日本語のプログラムも残らない
    await page.evaluate(() => {
        window.smalruby.startChallenge('trace-table-l2-blank');
    });
    await page.waitForTimeout(700);
    await page.locator(byId('confirm-dialog-confirm')).click().catch(() => {});
    await ready();
    await page.evaluate(() => {
        window.smalruby.startChallenge('blocks-l1-click-say');
    });
    await page.waitForTimeout(2500);
    check('ほかのコースへ移ると、そのコースのコードのタブになり、空欄の知らせは出ない',
        (await selectedTab()) === 'コード' && (await page.locator(`${id('panel')}, ${byId('lesson-notice-blanksFilled')}`).count()) === 0, await selectedTab());
    check('ほかのコースの作品に、問題のプログラムが入らない', !(await page.evaluate(() => window.smalruby.vm.toJSON())).includes('ryoukin'));
    await shot('end-other-course');
};

// スマホ（667×320）では始めない。いまの作品も消さない（A32）
const phone = async () => {
    const LARGER = 'このレッスンは、パソコンかタブレットで開いてください';
    const notice = byId('lesson-notice-largerScreen');
    const projectText = () => page.evaluate(() => window.smalruby.vm.toJSON());
    const nothingStarted = async () => (await page.locator(`${id('panel')}, ${byId('lesson-task-bar')}`).count()) === 0;
    const problem = PROBLEMS[0];
    const course = problem.replace(/-l\d-.*$/, '');
    await page.setViewportSize({ width: 667, height: 320 });
    await goto(`lesson=${pathOf(problem)}`);
    await page.waitForSelector(notice, { timeout: 60000 });
    await shot('phone-url');
    check('URL から: 案内が出て、始まらない', (await page.textContent(notice)) === LARGER && (await nothingStarted()));

    await goto(`tab=ruby&lesson=${course}`);
    const card = byId(`lessons-library-challenge-${problem}`);
    await page.waitForSelector(card, { timeout: 60000 });
    await page.waitForFunction(() => window.smalruby && window.smalruby.vm);
    // いまの作品に印を付けて（変更あり）、消えないことを見る
    await page.evaluate(() => window.smalruby.vm.renameSprite(window.smalruby.vm.editingTarget.id, 'ぼくのネコ'));
    const mine = await projectText();
    await page.locator(card).click();
    await page.waitForSelector(notice);
    await page.waitForTimeout(500);
    await shot('phone-library');
    check('レッスン表から: 案内が出て、始まらない。いまの作品も変わらない',
        (await nothingStarted()) && mine.includes('ぼくのネコ') && (await projectText()) === mine && (await page.locator(byId('confirm-dialog-confirm')).count()) === 0);
    await page.evaluate(() => {
        window.smalruby.startChallenge('blocks-l1-click-say');
    });
    await page.locator(byId('confirm-dialog-confirm')).click({ timeout: 4000 }).catch(() => {});
    await page.waitForSelector(byId('lesson-task-bar'));
    check('ほかのコースは、スマホでも始まる', true);

    // 途中で窓が小さくなったとき
    await page.setViewportSize({ width: 1366, height: 650 });
    await open(problem);
    const given = await program();
    await inputs().first().fill('30');
    await page.setViewportSize({ width: 667, height: 320 });
    const shrunk = byId('lesson-notice-screenShrunk');
    await page.waitForSelector(shrunk);
    await shot('phone-shrunk');
    check('途中で小さくすると、もどせば続けられると出る',
        (await page.textContent(shrunk)) === '画面が小さいので、答える欄を出せません。もとにもどすと、続きから解けます' && (await page.locator(notice).count()) === 0);
    await page.setViewportSize({ width: 1366, height: 650 });
    await ready();
    await page.waitForTimeout(1500);
    check('もどすと続きから解ける', (await inputs().first().inputValue()) === '30' && (await selectedTab()) === '日本語' && (await program()) === given, await program());
};

// 計測（A16）: dataLayer に入るもの
const counts = async () => {
    const sent = (...actions) =>
        page.evaluate((names) => (window.dataLayer || []).filter((e) => e.event === 'lessons' && names.includes(e.action)), actions);
    const first = () => sent('first_answer_ok', 'first_answer_ng');
    const course = PROBLEMS[0].replace(/-l\d-.*$/, '');
    const problems = PROBLEMS.filter((problem) => problem.startsWith(`${course}-l`));
    const goal = Math.ceil((problems.length * 7) / 10);
    // 「途中の値」の問いがある問題は、自分で書いて正解にする
    const RIGHT = { 'nested-loops-l1-count': ['6', '3'], 'time-model-l3-count': ['1', '8'] };
    const solved = problems.filter((problem) => RIGHT[problem]);
    // 通し練習は、初めの答えが合ったかを送らない
    const sendsFirst = course !== 'full-practice';
    await open(problems[0]);
    await page.click(id('check'));
    await fillAll('9');
    await page.click(id('check'));
    await page.click(id('reveal'));
    check(`初めにまちがえると first_answer_ng が ${sendsFirst ? '1 回だけ' : '出ない'}`, (await first()).map((e) => e.action).join() === (sendsFirst ? 'first_answer_ng' : ''), await first());
    let doneAt = null;
    for (const [index, problem] of problems.entries()) {
        if (index > 0) {
            await go(problem);
            if (RIGHT[problem]) {
                for (const [at, input] of (await inputs().all()).entries()) await input.fill(RIGHT[problem][at]);
                await page.click(id('check'));
            } else {
                await page.click(id('reveal'));
            }
            if (problem.endsWith('-edit')) {
                await write(await answerProgram());
                await page.click(id('check'));
            }
            await page.waitForSelector(id('next'));
            await page.waitForTimeout(300);
        }
        if (doneAt === null && (await sent('course_mostly_done')).length > 0) doneAt = index + 1;
    }
    const done = await sent('course_mostly_done');
    check(`${course} の ${goal} 問め（${problems.length} 問の 7 割）で、course_mostly_done を 1 回だけ`, doneAt === goal && done.length === 1 && done[0].course_id === course && done[0].label === course, [doneAt, done]);
    check(`初めの答えに数えるのは、自分で答えた問題だけ（途中の値の問い: ${solved.join() || '無し'}）`,
        (await first()).map((e) => `${e.action} ${e.challenge_id}`).join() === [...(sendsFirst ? [`first_answer_ng ${problems[0]}`] : []), ...solved.map((problem) => `first_answer_ok ${problem}`)].join(), await first());
    const completed = (await sent('challenge_complete')).map((e) => e.challenge_id);
    check('challenge_complete が、全部の問題で 1 回ずつ', completed.join() === problems.join(), completed);
    const keys = [...new Set([...(await first()), ...done, ...(await sent('challenge_complete'))].flatMap(Object.keys))].sort().join();
    check('新しい項目を足していない', keys.split(',').filter((key) => !['action', 'challenge_id', 'course_id', 'event', 'from_assignment', 'gtm.uniqueEventId', 'label', 'lesson_id', 'page', 'seconds'].includes(key)).length === 0, keys);
    // 記録を消して、もう一度
    await page.evaluate(() => window.localStorage.removeItem('smalruby:lessonProgress'));
    await open(problems[0]);
    for (const problem of problems.filter((name) => !name.endsWith('-edit'))) {
        await go(problem);
        await page.click(id('reveal'));
        await page.waitForTimeout(300);
    }
    check('同じ端末で、もう一度は送らない', (await sent('first_answer_ok', 'first_answer_ng', 'course_mostly_done')).length === 0);
};

// 課題のレッスンとして解く（クラスの API は、ここで返す代わりのもの）
const task = async () => {
    const challengeIds = ['trace-table-l1-table', 'trace-table-l1-count', 'trace-table-l1-edit'];
    const lesson = { courseId: 'trace-table', challengeIds, requiredChallengeIds: [challengeIds[0]], completion: { type: 'all' }, submitWork: false, scoring: null };
    const puts = [];
    const json = (route, body) => route.fulfill({ json: body });
    await page.route('**/classrooms/verify-session', (route) => json(route, { valid: true, hasAssignment: true, submission: null }));
    await page.route('**/continuable-submissions', (route) => json(route, {}));
    await page.route('**/classrooms/c1/assignment', (route) => json(route, { assignment: null, lesson }));
    await page.route('**/lesson-progress', (route) => {
        if (route.request().method() === 'PUT') puts.push(route.request().postDataJSON());
        return json(route, { challenges: {}, current: null, updatedAt: null });
    });
    await page.addInitScript((stored) => {
        if (window.location.protocol !== 'https:' && window.location.protocol !== 'http:') return;
        window.localStorage.setItem('smalruby:classroom', JSON.stringify(stored));
    }, { role: 'student', classroomId: 'c1', className: '1 年 1 組', assignmentName: '表で追う', joinCode: 'abc234', seatNumber: 7, memberId: 'seat-07', sessionToken: 'stub', joinedAt: new Date().toISOString(), submissionStatus: null, lastSubmittedAt: null, studentLesson: lesson });
    await goto('lesson=trace-table');
    const card = (problem) => byId(`lessons-library-challenge-${problem}`);
    await page.waitForSelector(card(challengeIds[0]), { timeout: 60000 });
    await shot('task-library');
    check('レッスン表に、必須の印が付く', (await page.locator(`${card(challengeIds[0])} ${byId('lessons-library-challenge-required')}`).count()) === 1);
    await page.locator(card(challengeIds[0])).click();
    await ready();
    await page.waitForTimeout(500);
    // 1 問めは自分で解き、2 問めは答えを見る
    for (const [index, value] of ['30', '60', '100', '150'].entries()) await inputs().nth(index).fill(value);
    await page.click(id('check'));
    await page.click(id('next'));
    await page.waitForTimeout(1800);
    await ready();
    await page.click(id('reveal'));
    await page.waitForTimeout(4000);
    await shot('task-band');
    const ids = [...new Set(puts.flatMap(({ challenges }) => Object.keys(challenges || {})))];
    check('先生の画面に、自分で解いた分も答えを見た分も送る', ids.sort().join() === challengeIds.slice(0, 2).sort().join(), puts);
    await goto('lesson=trace-table');
    await page.waitForSelector(card(challengeIds[0]), { timeout: 60000 });
    const marked = await Promise.all(challengeIds.map((problem) => page.locator(`${card(problem)} ${byId('lessons-library-challenge-done')}`).count()));
    check('読み直しても、できた印が残る', marked.join() === '1,1,0', marked);
};

// 設定のメニューで、表示の言語を替える
const choose = async (name) => {
    const menu = page.locator(byId('settings-menu'));
    await menu.locator('[class*="dropdown-label"]').click();
    await menu.locator('[class*="submenu-label"]').first().click();
    await menu.locator('[class*="language-menu-item"]', { hasText: name }).first().click();
    await page.waitForTimeout(2500);
};

// 止まった理由の文が、表示の言葉で出る。[プログラム, 英語, にほんご]
const STOPS = [
    ['表示する(1 / 0)', 'It cannot divide by 0.', '0 でわることはできません。'],
    ['L = [1, 2]\n表示する(L[5])', 'The index 5 of the array “L” is out of range. The index goes from 0 to 1.', 'はいれつ「L」のばんごうが 5 になりました。つかえるばんごうは 0 から 1 までです。'],
    ['L = []\n表示する(L[0])', 'No value can be taken out of the array “L”', 'はいれつ「L」はからなので、'],
    ['s = "abc"\n表示する(s[9])', 'The index 9 of the string is out of range.', 'もじれつのばんごうが 9 になりました。'],
    ['x = "あ" * 3', 'It is written in a way which cannot be used in this problem.', 'このもんだいではつかえないかきかたです。'],
    // 次の 2 つは、画面のプログラムが動き続けるので、最後に、開き直してから動かす
    ['x = 0\nx < 1 の間繰り返す:\n    y = 1', 'The loop does not end.', 'くりかえしがおわりません。'],
    ['x = 【外部からの入力】', 'Commands which wait for an input cannot be used in this problem.', 'にゅうりょくをまつめいれいはつかえません。'],
];
const stopWords = async () => {
    const openIn = async (locale, problem) => {
        await page.goto(`${BASE}/?no_beforeunload=1&locale=${locale}&lesson=${pathOf(problem)}`, { waitUntil: 'domcontentloaded' });
        await ready();
        await page.waitForFunction(() => window.monacoEditor && window.monacoEditor.getValue().length > 0);
        await page.waitForTimeout(500);
    };
    for (const [locale, at, other] of [['en', 1, /[\p{Script=Han}ぁ-ヶ]/u], ['ja-Hira', 2, /\p{Script=Han}/u]]) {
        await openIn(locale, 'trace-table-l1-edit');
        for (const [index, stop] of STOPS.entries()) {
            if (index >= STOPS.length - 2) await openIn(locale, 'trace-table-l1-edit');
            await write(stop[0]);
            await page.click(id('check'));
            await page.waitForSelector(id('message'));
            const told = await message();
            check(`${locale}: 止まった理由が、その言葉で出る（${stop[at]}）`, told.includes(stop[at]) && !other.test(told), told);
            if (index === 1) await shot(`language-stop-${locale}`);
        }
        await openIn(locale, 'array-index-l1-blank');
        for (const [name, value] of [['ア', 'Kion[ichiban]'], ['イ', 'Kion[i]'], ['ウ', 'ichiban']]) await blankOf(name).first().selectOption(value);
        await page.click(id('check'));
        await page.waitForSelector(id('message'));
        const told = await message();
        const words = { en: 'of the array “Kion” is out of range. The index goes from 1 to 5.', 'ja-Hira': 'つかえるばんごうは 1 から 5 までです。' }[locale];
        check(`${locale}: 空欄の問題でも、止まった理由がその言葉で出る`, told.includes(words), told);
    }
};

// 途中で表示の言語を替えても、続きから解ける。英語の表示のまま始めてもよい
const languages = async () => {
    // 言語を替えると画面の全部が描き直される。URL の `tab=ruby` があっても、日本語タブの問題のまま続く
    await goto(`tab=ruby&lesson=${pathOf('trace-table-l1-table')}`);
    await ready();
    await page.waitForFunction(() => window.monacoEditor && window.monacoEditor.getValue().startsWith('goukei'));
    await page.waitForTimeout(500);
    const source = await program();
    await inputs().first().fill('30');
    for (const [name, tab] of [['にほんご', 'にほんご'], ['English', 'Japanese']]) {
        await choose(name);
        await shot(`language-${tab}`);
        check(`${name} に替えても、日本語タブのまま続く`,
            (await selectedTab().catch(() => null)) === tab && (await program()) === source && (await inputs().first().inputValue()) === '30');
    }
    await page.click(id('reveal'));
    await page.waitForTimeout(1000);
    check('英語の表示でも、答え合わせと表示の出力が動く', (await consoleLines()).join() === '合計150円', await consoleLines());
    await page.click(byId('lesson-task-bar-end'));
    await page.waitForTimeout(2000);
    check('英語の表示でおえても、日本語タブに同じプログラムが残る',
        (await selectedTab()) === 'Japanese' && (await program()).includes('繰り返す'), await program());
    await choose('日本語');
    check('日本語の表示に戻しても、日本語タブのまま残る', (await selectedTab()) === '日本語' && (await program()).includes('繰り返す'), await program());
    await choose('English');
    check('もう一度英語にしても、日本語タブのまま残る', (await selectedTab()) === 'Japanese' && (await program()).includes('繰り返す'), await program());
    await page.goto(`${BASE}/?no_beforeunload=1&locale=en&lesson=${pathOf('trace-table-l1-count')}`, { waitUntil: 'domcontentloaded' });
    await ready();
    await page.waitForTimeout(1500);
    check('英語の表示で始めても、日本語タブに問題のプログラムが出る', (await selectedTab()) === 'Japanese' && (await program()) === source, await program());
    await shot('language-start-en');
    await stopWords();
};

// 英語の表示の生徒（A33）。クラスの API は、ここで返す代わりのもの
const english = async () => {
    const json = (route, body) => route.fulfill({ json: body });
    const lessonOf = (courseId, ...challengeIds) => ({ courseId, challengeIds, requiredChallengeIds: [], completion: { type: 'all' }, submitWork: false, scoring: null });
    const japanese = lessonOf('trace-table', 'trace-table-l1-table', 'trace-table-l1-edit');
    let lesson = japanese;
    await page.route('**/classrooms/verify-session', (route) => json(route, { valid: true, hasAssignment: true, submission: null }));
    await page.route('**/continuable-submissions', (route) => json(route, {}));
    await page.route('**/classrooms/c1/assignment', (route) => json(route, { assignment: null, lesson }));
    await page.route('**/lesson-progress', (route) => json(route, { challenges: {}, current: null, updatedAt: null }));
    await page.route('**/classrooms/c1/members/**', (route) => json(route, {}));
    const tab = (name) => page.locator('[role="tab"]').nth({ code: 0, ruby: 3, japanese: 4 }[name]);
    const hasJapanese = async () => (await tab('japanese').isVisible()) && (await tab('japanese').getAttribute('aria-disabled')) !== 'true';
    // 前の表示の跡を消し、課題に入った（null なら入っていない）英語の画面を開く
    const openEnglish = async (query, joined) => {
        await page.goto(`${BASE}/version.json`);
        lesson = joined;
        await page.evaluate((stored) => {
            window.localStorage.clear();
            if (stored) window.localStorage.setItem('smalruby:classroom', JSON.stringify(stored));
        }, joined && { role: 'student', classroomId: 'c1', className: 'Class 1', assignmentName: 'Trace', joinCode: 'abc234', seatNumber: 7, memberId: 'seat-07', sessionToken: 'stub', joinedAt: new Date().toISOString(), submissionStatus: null, lastSubmittedAt: null, studentLesson: joined });
        await page.goto(`${BASE}/?no_beforeunload=1&locale=en&${query}`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('[role="tab"]', { timeout: 60000 });
        await page.waitForTimeout(3000);
    };
    const goTab = async (name) => {
        await tab(name).click();
        await page.waitForTimeout(1500);
    };
    const dnclCourses = () => page.locator(byId('lessons-library-tab-dncl')).count();
    const leaveClass = async () => {
        await page.click(byId('classroom-menu-button'));
        await page.locator(byId('classroom-leave')).click();
        await page.locator(byId('classroom-leave-confirm')).click();
        await page.waitForTimeout(1500);
        await page.locator('[class*="header-item-close"] [role="button"]').click();
        await page.keyboard.press('Escape');
        await page.waitForTimeout(500);
    };
    const writeUsual = async (text) => {
        await page.evaluate((value) => {
            const editor = window.monacoEditor;
            editor.executeEdits('test', [{ range: editor.getModel().getFullModelRange(), text: value }]);
        }, text);
        await page.waitForTimeout(800);
    };

    const part = process.argv[3];
    if (!part || part === 'library') {
        await openEnglish('lesson=kyou-kara-programmer', null);
        check('課題に入っていない英語の画面: 日本語タブも、日本語のコースも無い', !(await hasJapanese()) && (await dnclCourses()) === 0);
        await shot('english-library-none');
        await openEnglish('tab=japanese', null);
        check('課題に入っていない英語の画面: URL で日本語タブを開いても、ルビータブに移る', (await selectedTab()) === 'Ruby', await selectedTab());
        await openEnglish('lesson=chat-wo-tsukurou', lessonOf('chat-wo-tsukurou', 'chat-l1-ask-answer'));
        check('日本語のコースの無い課題: 日本語タブも、日本語のコースも無い', !(await hasJapanese()) && (await dnclCourses()) === 0);

        await openEnglish('lesson=kyou-kara-programmer', japanese);
        check('日本語のコースの課題: 日本語タブと、その課題のコースが出る', (await hasJapanese()) && (await dnclCourses()) === 1);
        await page.click(byId('lessons-library-tab-dncl'));
        check('課題に付いていない日本語のコースは出ない', (await page.locator(byId('lessons-library-course-array-index')).count()) === 0);
        await shot('english-library');
    }
    if (!part || part === 'lesson') {
        await openEnglish('lesson=trace-table', japanese);
        await page.click(byId('lessons-library-challenge-trace-table-l1-edit'));
        await ready();
        await page.waitForTimeout(1000);
        const mine = (await program()).replace('i * 10', 'i * 20');
        await write(mine);
        await shot('english-lesson');
        await page.click(byId('lesson-task-bar-end'));
        await page.waitForTimeout(1500);
        const left = await program();
        check('途中でおえても、書いたプログラムが日本語タブに残る', (await selectedTab()) === 'Japanese' && left.includes('i * 20'), left);
        await goTab('ruby');
        check('ルビータブで見られる', (await program()).includes('i * 20') && !(await program()).includes('繰り返す'), await program());
        await goTab('japanese');
        check('日本語タブに戻れる', (await program()) === left, await program());
        await goTab('code');
        check('コードタブで見られる', (await selectedTab()) === 'Code' && (await page.locator('.blocklyDraggable').count()) > 0, await selectedTab());
        await shot('english-code');
        await goTab('japanese');
        check('コードタブからも戻れる', plain(await program()) === plain(left), await program());
        await leaveClass();
        check('クラスから出ても、開いたページでは日本語タブに残る', (await selectedTab()) === 'Japanese' && plain(await program()) === plain(left), [await selectedTab(), await program()]);
        await goTab('code');
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForSelector('[role="tab"]', { timeout: 60000 });
        await page.waitForTimeout(3000);
        check('読み直すと、日本語タブは無く、ブロックも絞られない', !(await hasJapanese()) && (await page.locator(byId('dncl-mode-notice-exit-button')).count()) === 0);

    }
    if (!part || part === 'switch') {
        const openJapanese = async (query) => {
            await page.goto(`${BASE}/version.json`);
            await page.evaluate(() => window.localStorage.clear());
            await page.goto(`${BASE}/?no_beforeunload=1&locale=ja&${query}`, { waitUntil: 'domcontentloaded' });
            await page.waitForSelector('[role="tab"]', { timeout: 60000 });
            await page.waitForTimeout(3000);
        };
        const narrowed = () => page.locator(byId('dncl-mode-notice-exit-button')).count();
        await openJapanese('tab=ruby');
        await goTab('japanese');
        await writeUsual('a = 5\n表示する(a)\n');
        await goTab('code');
        check('日本語の表示: コードタブのブロックは絞られる', (await narrowed()) === 1);
        await choose('English');
        check('英語に替えると、日本語タブが消え、絞ったブロックも全部に戻る', !(await hasJapanese()) && (await narrowed()) === 0, await narrowed());
        await goTab('ruby');
        check('書いたプログラムはルビータブに残る', (await program()).includes('5') && !(await program()).includes('表示する'), await program());
        await openJapanese('tab=japanese');
        await writeUsual('もし 1 ならば\n');
        await choose('English');
        check('読めない行があれば、英語に替えても日本語タブに残る', (await selectedTab()) === 'Japanese' && (await program()) === 'もし 1 ならば\n', [await selectedTab(), await program()]);
        await shot('english-switch-kept');
        await choose('日本語');
        check('日本語に戻しても残る', (await selectedTab()) === '日本語' && (await program()) === 'もし 1 ならば\n', [await selectedTab(), await program()]);
    }
    if (part && part !== 'leave') return;
    // コースを開かずに、日本語タブで書いて、クラスから出る
    for (const [name, text, expected] of [
        ['書いたプログラム', 'a = 5\n表示する(a)\n', 'Ruby'],
        ['読めない行', 'もし 1 ならば\n', 'Japanese'],
        ['ブロックにできない行', 'x = "a" + 1\n', 'Japanese'],
    ]) {
        await openEnglish('tab=japanese', japanese);
        check(`${name}: 課題に入っていれば、日本語タブで始まる`, (await selectedTab()) === 'Japanese', await selectedTab());
        await writeUsual(text);
        await leaveClass();
        const settled = [];
        for (let i = 0; i < 5; i++) {
            settled.push(await selectedTab());
            await page.waitForTimeout(200);
        }
        await shot(`english-left-${expected}-${text.length}`);
        const kept = await program();
        check(`${name}: クラスから出ると ${expected} のタブに落ち着き、失わない`,
            settled.every((label) => label === expected) && (expected === 'Ruby' ? /a = 5/.test(kept) : kept === text), [settled, kept]);
    }
};

// アーテックロボを足したあとのレッスンで、「書きこんで動かす」（日本語タブを使えないモード）に替えようとしたとき・その作品を開いたとき
const studuino = async () => {
    await goto('tab=code');
    await page.waitForFunction(() => window.smalruby && window.smalruby.startChallenge, null, { timeout: 60000 });
    await page.waitForTimeout(1000);
    await page.evaluate(() => {
        window.smalruby.startChallenge('trace-table-l1-table');
    });
    await ready();
    await page.waitForFunction(() => window.smalruby.vm);
    await page.evaluate(() => window.smalruby.vm.extensionManager.loadExtensionURL('smalrubotS1'));
    await page.waitForTimeout(800);
    const choose = async () => {
        await page.click(byId('menu-smalrubot-s1'));
        await page.locator('[role="menuitemradio"]', { hasText: '書きこんで動かす' }).click();
        await page.waitForTimeout(800);
    };
    await choose();
    await shot('studuino-guard');
    check('先にレッスンをおえるよう知らせ、替えない',
        (await page.locator(byId('studuino-lesson-guard-dialog')).count()) === 1 && (await selectedTab()) === '日本語');
    await page.click(byId('studuino-lesson-guard-cancel'));
    await page.waitForTimeout(500);
    check('やめると、レッスンが続く', await page.locator(id('panel')).isVisible());
    const loadError = await page.evaluate(async () => {
        const { vm } = window.smalruby;
        const json = JSON.parse(vm.toJSON());
        json.extensions = ['smalrubotS1'];
        json.extensionStorage = { smalrubotS1: { version: 1, mode: 'studuino', ports: {} } };
        return vm.loadProject(JSON.stringify(json)).then(() => null, (error) => String(error));
    });
    await page.waitForTimeout(2000);
    await shot('studuino-loaded');
    check('途中でその作品を開くと、レッスンがおわって使える',
        loadError === null && (await page.locator(id('panel')).count()) === 0 && (await selectedTab()) === 'コード', [loadError, await selectedTab()]);
};
const consoleLinesOf = (scope) => page.locator(`${scope} ${byId('smalruby-console-line')}`).allTextContents();

// 書きかえで、はじめからある配列をかっこの中で改行したもの
const wrapped = async () => {
    const run = async (text) => {
        await write(text);
        const squiggles = await page.locator('.squiggly-error').count();
        await page.click(RUN);
        await page.waitForSelector(id('message'));
        await page.waitForTimeout(500);
        return { said: await message(), squiggles };
    };
    // 配列の行を、カンマの後ろの n か所で改行する
    const breakLine = (text, places) => {
        let left = places;
        const [first, ...rest] = text.split('\n');
        return [first.replace(/, /g, (comma) => (left-- > 0 ? ',\n    ' : comma)), ...rest].join('\n');
    };
    // 初めに戻す行を、くり返しの中に移す
    for (const [problem, from, before, to] of [
        ['nested-loops-l2-edit', 'goukei = 0\n', '    k を', '    goukei = 0\n'],
        ['nested-loops-l5-edit', 'bus = 4\n', '    saichou = 0', '    bus = kankaku\n'],
        ['time-model-l3-edit', 'retsu = 0\n', '    i を', '    retsu = 0\n'],
    ]) {
        await open(problem);
        const answer = (await program()).replace(from, '').replace(before, `${to}${before}`);
        for (const places of [1, 2, 9]) {
            const { said, squiggles } = await run(breakLine(answer, places));
            check(`${problem}: 配列を ${places === 9 ? '1 つずつ' : `${places} 回`}改行しても正解`, said.includes('正解です') && squiggles === 0, [said, squiggles]);
        }
        await shot(`wrapped-${problem}`);
    }
    await open('nested-loops-l2-edit');
    const data = 'Tokuten = [5, 3, 2,\n    4, 6, 1]\n';
    const shows = ['1組 8点', '2組 6点', '3組 7点'].map((line) => `表示する("${line}")`).join('\n');
    const direct = await run(data + shows);
    check('答えを直接書くと、「たとえば」の文が 1 行で読める', direct.said.includes('Tokuten = [1, 9, 9, 2, 7, 7]') && !direct.said.includes('正解です'), direct);
    await shot('wrapped-direct');
    const changed = await run(data.replace('5, 3', '3, 5') + shows);
    check('元の数を変えると、そのまま残すように言う', changed.said.includes('Tokuten = [5, 3, 2, 4, 6, 1]') && !changed.said.includes('正解です'), changed);
    await shot('wrapped-changed');
};

// ほかのコース・コース 1〜4・ふだんの画面で、同じ操作をして撮る（変える前と後の画像をくらべる）。baseline usual・baseline answers に分けられる
const baseline = async () => {
    const both = async (name) => {
        for (const [width, height] of [[1024, 600], [1366, 650]]) {
            await page.setViewportSize({ width, height });
            await page.mouse.move(0, height - 1);
            await page.waitForTimeout(500);
            await shot(`baseline-${name}-${width}`);
        }
    };
    const usual = [
        ['code', 'tab=code'],
        ['ruby', 'tab=ruby&ruby_version=2'],
        ['japanese', 'tab=japanese'],
        ['library', 'lesson=kyou-kara-programmer'],
        ['lesson-blocks', 'lesson=kyou-kara-programmer/blocks-l1/blocks-l1-click-say'],
        ['lesson-ruby', 'lesson=kyou-kara-programmer-ruby/ruby1-l1/ruby1-l1-read'],
        ['lesson-koshien', 'lesson=koshien-ni-chousen/koshien-l1/koshien-l1-connect'],
        ['lesson-chat', 'lesson=chat-wo-tsukurou/chat-l1/chat-l1-ask-answer'],
    ];
    for (const [name, query] of process.argv[3] === 'answers' ? [] : usual) {
        await goto(query);
        await page.waitForSelector('[role="tab"]', { timeout: 60000 });
        await page.waitForTimeout(3000);
        await both(name);
        if (name !== 'japanese') continue;
        // ふだんの日本語タブ: 書いて、▶ で動かす
        await write('a = 3\ni を 1 から 3 まで 1 ずつ増やしながら繰り返す:\n    a = a + i\n表示する(a)');
        await page.click(RUN);
        await page.waitForTimeout(2500);
        const printed = await page.locator(byId('smalruby-console-line')).allTextContents();
        check('ふだんの日本語タブ: 書いて ▶ で動く', printed.join() === '9', printed);
        await both('japanese-run');
    }
    const answers = ['trace-table-l1-table', 'trace-table-l1-count', 'trace-table-l2-blank', 'array-index-l3-edit', 'nested-loops-l4-count', 'time-model-l1-table'];
    for (const problem of process.argv[3] === 'usual' ? [] : answers) {
        await open(problem);
        await page.waitForTimeout(700);
        await both(problem);
        await page.click(id('reveal'));
        await page.waitForTimeout(1500);
        await both(`${problem}-seen`);
        await page.click(byId('lesson-task-bar-end'));
        await page.waitForTimeout(1200);
        await both(`${problem}-end`);
    }
};

await { bands, baseline, basic, blank, counts, edit, end, english, keyboard, languages, open: openAnother, phone, run, save, sizes, start, studuino, submit, task, value, wrapped, wrong }[PART]();
await browser.close();
console.log(failures === 0 ? 'すべて OK' : `NG ${failures} 件`);
process.exit(failures === 0 ? 0 : 1);
