// 答えを書く問題（docs/lessons/README.md の「答えを書く問題」）の画面の確かめ: 表・回数。
//   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-lesson-answer.mjs [basic|run|sizes|start|languages|studuino|baseline]
// 画面の画像は SHOTS（既定 tmp/lesson-answer）に出す。basic: 答える前・タブ・読むだけ・答え合わせ / run: ▶ と旗・コンソール・止める /
// sizes: 表と回数の 9 問 × 3 つの大きさ / start: 作品があるときの始め方・おえたとき・もとの幅。
// languages: 表示の言語を替えたとき・英語の表示で始めたとき。
// studuino: 途中で「書きこんで動かす」に替えようとしたとき・その作品を開いたとき。
// baseline: くらべる元にする、ほかのコースとふだんの日本語タブの画面を撮るだけ。
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = (process.env.BASE_URL || 'http://localhost:8601').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || 'tmp/lesson-answer';
const PART = process.argv[2] || 'basic';
mkdirSync(SHOTS, { recursive: true });

const RULE = 'いまは日本語タブだけ使えます。「レッスンをおえる」を押すと、ほかのタブも使えます';
const TABLES = ['trace-table-l1', 'trace-table-l2', 'trace-table-l3', 'array-index-l1', 'array-index-l2', 'array-index-l3'];
const COUNTS = ['trace-table-l1', 'trace-table-l2', 'trace-table-l3'];
const PROBLEMS = [...TABLES.map((lesson) => `${lesson}-table`), ...COUNTS.map((lesson) => `${lesson}-count`)];
const pathOf = (problem) => {
    const lesson = problem.replace(/-[a-z]+$/, '');
    return `${lesson.replace(/-l\d$/, '')}/${lesson}/${problem}`;
};

const byId = (name) => `[data-testid="${name}"]`;
const id = (name) => byId(`lesson-answer-${name}`);
const RUN = byId('ruby-toolbar-execute');
const CONSOLE = `${id('panel')} ${byId('smalruby-console-lines')}`;

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1366, height: 650 }, locale: 'ja-JP' });
const page = await context.newPage();
page.setDefaultTimeout(15000);

let failures = 0;
const check = (name, ok, more = '') => {
    if (!ok) failures++;
    console.log(`${ok ? 'OK' : 'NG'} ${name}${ok ? '' : ` → ${JSON.stringify(more)}`}`);
};
page.on('pageerror', (error) => check('ページの誤りが無い', false, error.message.slice(0, 300)));
const shot = (name) => page.screenshot({ path: `${SHOTS}/${name}.png` });
const program = () => page.evaluate(() => window.monacoEditor.getValue());
const goto = (query) => page.goto(`${BASE}/?no_beforeunload=1&locale=ja&${query}`, { waitUntil: 'domcontentloaded' });
const ready = () => page.waitForSelector(id('check'), { timeout: 60000 });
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
    for (const gone of ['stage-size-toggle-group', 'smalruby-console-button', 'ruby-toolbar-command-list']) {
        check(`${gone} が見えない`, !(await page.locator(byId(gone)).first().isVisible().catch(() => false)));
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

const sizes = async () => {
    await open(PROBLEMS[0]);
    for (const problem of PROBLEMS) {
        if (problem !== PROBLEMS[0]) await open(problem);
        const line = [];
        for (const [width, height] of [[1366, 650], [1300, 600], [1024, 600]]) {
            await page.setViewportSize({ width, height });
            await page.waitForTimeout(250);
            const before = await page.evaluate(() => {
                const panel = document.querySelector('[data-testid="lesson-answer-panel"]');
                panel.scrollTop = 0;
                const button = document.querySelector('[data-testid="lesson-answer-check"]').getBoundingClientRect();
                const { bottom } = panel.getBoundingClientRect();
                return { wide: panel.scrollWidth - panel.clientWidth, page: document.documentElement.scrollWidth - window.innerWidth, left: Math.round(bottom - button.bottom) };
            });
            if (before.wide > 0 || before.page > 0 || before.left < 0) line.push({ width, height, ...before });
            if (width === 1024) await shot(`1024-${problem}`);
        }
        check(`${problem}: 答える前、横にはみ出さず、［答え合わせ］まで見える`, line.length === 0, line);
        const after = [];
        await page.click(id('reveal'));
        await page.waitForTimeout(900);
        for (const [width, height] of [[1024, 600], [1300, 600], [1366, 650]]) {
            await page.setViewportSize({ width, height });
            if (width !== 1024) {
                await page.click(id('again'));
                await page.click(id('reveal'));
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

// 途中で表示の言語を替えても、続きから解ける。英語の表示のまま始めてもよい（日本語タブは、日本語の表示のときだけのもの）
const languages = async () => {
    const choose = async (name) => {
        const menu = page.locator(byId('settings-menu'));
        await menu.locator('[class*="dropdown-label"]').click();
        await menu.locator('[class*="submenu-label"]').first().click();
        await menu.locator('[class*="language-menu-item"]', { hasText: name }).first().click();
        await page.waitForTimeout(2500);
    };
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
    check('英語の表示でおえると、同じプログラムがルビータブに残る',
        (await selectedTab()) === 'Ruby' && (await program()).includes('goukei') && !(await program()).includes('繰り返す'), await program());
    await page.goto(`${BASE}/?no_beforeunload=1&locale=en&lesson=${pathOf('trace-table-l1-count')}`, { waitUntil: 'domcontentloaded' });
    await ready();
    await page.waitForTimeout(1500);
    check('英語の表示で始めても、日本語タブに問題のプログラムが出る', (await selectedTab()) === 'Japanese' && (await program()) === source, await program());
    await shot('language-start-en');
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

// ほかのコース・ふだんの画面（あとで、この画像とくらべる）
const baseline = async () => {
    for (const [name, query] of [
        ['code', 'tab=code'],
        ['ruby', 'tab=ruby&ruby_version=2'],
        ['japanese', 'tab=japanese'],
        ['library', 'lesson=kyou-kara-programmer'],
        ['lesson-blocks', 'lesson=kyou-kara-programmer/blocks-l1/blocks-l1-click-say'],
        ['lesson-ruby', 'lesson=kyou-kara-programmer-ruby/ruby1-l1/ruby1-l1-read'],
        ['lesson-koshien', 'lesson=koshien-ni-chousen/koshien-l1/koshien-l1-connect'],
    ]) {
        for (const [width, height] of [[1366, 650], [1024, 600]]) {
            await page.setViewportSize({ width, height });
            await goto(query);
            await page.waitForSelector('[role="tab"]', { timeout: 60000 });
            await page.waitForTimeout(3000);
            await shot(`baseline-${name}-${width}`);
        }
    }
};

await { baseline, basic, languages, run, sizes, start, studuino }[PART]();
await browser.close();
console.log(failures === 0 ? 'すべて OK' : `NG ${failures} 件`);
process.exit(failures === 0 ? 0 : 1);
