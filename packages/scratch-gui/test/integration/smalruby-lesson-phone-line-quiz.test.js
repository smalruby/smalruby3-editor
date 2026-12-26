/**
 * スマホの画面と、縦に持ったタブレットの「何行目でしょう？」（Ruby のコースの「読む」段・#4944・#4949）。
 *   - はじめて開いた画面（命令一覧の設定が無い）でも、命令一覧がプログラムを覆わない。終わったら元の開け閉めにもどる。
 *   - まちがえると、正しい行が問いの札の外で光り、その行を押して最後まで答えられる。
 *   - 問いの札とプログラムに、小さくしたヒントが重ならない。
 *   - 指でエディタを縦に動かせる。
 *   - 命令一覧がエディタに重なるタブレットでも、答えているあいだは出さない。横に並ぶ画面では出したまま。
 * 行と札の場所は実際のレイアウトで決まるので、ブラウザで測る。
 */
import path from 'path';
import SeleniumHelper from '../helpers/selenium-helper';

const { findByXpath, getDriver } = new SeleniumHelper();

const uri = process.env.ROOT_URL ?? `file://${path.resolve(__dirname, '../../build/index.html')}`;

const byTestId = (testId) => `//*[@data-testid="${testId}"]`;

// 横向きの低い画面では札が行を覆いやすい。縦向きは、いちばん小さい画面で見る
const PHONES = [
    [320, 568],
    [375, 667],
    [414, 896],
    [568, 320],
    [667, 375],
    [844, 390],
];

// 命令一覧がエディタに重なる形（引き出し）になる画面と、横に並ぶ画面
const TABLETS = [
    { width: 768, height: 1024, overlay: true },
    { width: 820, height: 1180, overlay: false },
    { width: 1024, height: 768, overlay: false },
    { width: 1300, height: 600, overlay: false },
];

let driver;

const clickByScript = async (testId) =>
    driver.executeScript('arguments[0].click();', await findByXpath(byTestId(testId)));

const setScreen = async (width, height) => {
    await driver.sendDevToolsCommand('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
    });
    await driver.wait(() => driver.executeScript('return window.innerWidth === arguments[0];', width), 5000);
};

const openEditor = async (locale) => {
    const editorUri = `${uri}?no_beforeunload=1&locale=${locale}`;
    // 縦向きで開き、横に持つ案内を先に閉じておく（出ていると、問いを押せない）
    await setScreen(320, 568);
    await driver.get(editorUri);
    await driver.executeScript('window.localStorage.clear(); window.sessionStorage.clear();');
    await driver.get(editorUri);
    await clickByScript('mobile-orientation-gate-dismiss');
    await driver.wait(() => driver.executeScript('return Boolean(window.smalruby?.startChallenge);'), 20000);
};

// 自動で開くヒントを「－」で小さくして、問いを始める
const openQuiz = async () => {
    await driver.executeScript("window.smalruby.startChallenge('ruby1-l1-read');");
    await findByXpath(byTestId('lesson-hint'));
    await clickByScript('lesson-hint-close');
    await findByXpath(byTestId('lesson-hint-minimized'));
    await driver.wait(
        () =>
            driver.executeScript(
                `const q = document.querySelector('[data-testid="lesson-part-quiz-question"]');
                const editor = window.monaco && window.monaco.editor.getEditors()[0];
                return Boolean(q && editor && editor.getModel().getLineCount() > 6 && editor.getDomNode().offsetWidth > 0);`,
            ),
        10000,
    );
    // 札の置き場は 0.3 秒ごとに測り直す
    await driver.sleep(500);
};

const measure = () =>
    driver.executeScript(
        `const rect = (testId) => {
            const el = document.querySelector('[data-testid="' + testId + '"]');
            const r = el && el.getBoundingClientRect();
            return r && r.width > 0 ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
        };
        const overlaps = (a, b) =>
            Boolean(a && b) && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        const [editor, panel, chip, reveal] = [
            'ruby-editor', 'lesson-part-quiz-panel', 'lesson-hint-minimized', 'lesson-part-quiz-reveal',
        ].map(rect);
        const list = document.querySelector('[data-testid="command-list"]');
        return {
            commandList: Boolean(list),
            chipOverPanel: overlaps(chip, panel),
            chipOverEditor: overlaps(chip, editor),
            panelInside: panel.bottom <= window.innerHeight,
            litOutsidePanel: reveal
                ? !overlaps(reveal, panel) && reveal.top >= editor.top && reveal.bottom <= editor.bottom
                : null,
            reveal,
            scrollTop: window.monaco.editor.getEditors()[0].getScrollTop(),
        };`,
    );

const shown = (testId) =>
    driver.executeScript(
        `const el = document.querySelector('[data-testid="' + arguments[0] + '"]');
        return Boolean(el) && el.getBoundingClientRect().width > 0;`,
        testId,
    );
const commandListShown = () => shown('command-list');
const toastShown = () => shown('lesson-completed-toast');

// 答えた数（全部答えると、問いの行が無くなる）
const solved = () =>
    driver.executeScript(
        `const question = document.querySelector('[data-testid="lesson-part-quiz-question"]');
        return question ? ['2', '5', '6'].indexOf(question.getAttribute('data-ruby-line')) : 3;`,
    );

const press = (x, y) =>
    driver
        .actions()
        .move({ origin: 'viewport', x: Math.round(x), y: Math.round(y) })
        .click()
        .perform();

const touch = (type, touchPoints) => driver.sendDevToolsCommand('Input.dispatchTouchEvent', { type, touchPoints });

describe('the line quiz on a phone and a tablet (#4944, #4949)', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test.each(['ja', 'ja-Hira', 'en'])('every line can be seen and answered (%s)', async (locale) => {
        await openEditor(locale);
        for (const [width, height] of PHONES) {
            const screen = `${width}x${height}`;
            await setScreen(width, height);
            await openQuiz();
            for (let i = 0; i < 3; i++) {
                const start = await measure();
                expect({ screen, i, ...start }).toMatchObject({
                    screen,
                    i,
                    commandList: false,
                    chipOverEditor: false,
                    chipOverPanel: false,
                    panelInside: true,
                });
                // エディタの外（課題バーより上の端）を押すと、まちがい
                await driver.executeScript(
                    `document.querySelector('[data-testid="lesson-part-quiz-catcher"]').dispatchEvent(
                        new PointerEvent('pointerdown', { bubbles: true, clientX: window.innerWidth - 1, clientY: 1 }));`,
                );
                await findByXpath(byTestId('lesson-part-quiz-reveal'));
                const miss = await measure();
                expect({ screen, i, ...miss }).toMatchObject({
                    screen,
                    i,
                    chipOverEditor: false,
                    chipOverPanel: false,
                    panelInside: true,
                    litOutsidePanel: true,
                });
                await press((miss.reveal.left + miss.reveal.right) / 2, (miss.reveal.top + miss.reveal.bottom) / 2);
                await driver.wait(async () => (await solved()) === i + 1, 5000, `${screen}: question ${i + 1}`);
            }
            await findByXpath(byTestId('lesson-part-quiz-done'));
            await findByXpath(byTestId('lesson-completed-toast'));
            // 設定は書きかえていないので、命令一覧は、問いのあとも次のチャレンジでも、もとのまま開いている
            expect(await commandListShown()).toBe(true);
            await driver.executeScript("window.smalruby.startChallenge('ruby1-l1-edit-say');");
            await driver.wait(async () => (await solved()) === 3 && !(await toastShown()), 5000);
            expect(await commandListShown()).toBe(true);
            expect(
                await driver.executeScript(`return window.localStorage.getItem('smalruby:commandListOpen');`),
            ).toBeNull();
        }
    });

    test('the tap that answers the last line does not press the command list that comes back', async () => {
        await openEditor('ja');
        await setScreen(375, 667);
        await openQuiz();
        const program = () => driver.executeScript('return window.monaco.editor.getEditors()[0].getValue();');
        const before = await program();
        await driver.sendDevToolsCommand('Emulation.setTouchEmulationEnabled', { enabled: true });
        for (const [i, line] of [2, 5, 6].entries()) {
            const point = await driver.executeScript(
                `const editor = window.monaco.editor.getEditors()[0];
                const box = editor.getDomNode().getBoundingClientRect();
                const row = editor.getScrolledVisiblePosition({ lineNumber: arguments[0], column: 1 });
                return { x: Math.round(box.left + 150), y: Math.round(box.top + row.top + row.height / 2) };`,
                line,
            );
            await touch('touchStart', [point]);
            await touch('touchEnd', []);
            await driver.wait(async () => (await solved()) === i + 1, 5000, `line ${line}`);
            // 続けて押すと、2 回押し（ダブルタップ）になって click が出ないことがある
            await driver.sleep(500);
        }
        await driver.sendDevToolsCommand('Emulation.setTouchEmulationEnabled', { enabled: false });
        expect(await commandListShown()).toBe(true);
        expect(await program()).toBe(before);
    });

    test('a finger scrolls the program under the question and does not answer', async () => {
        await openEditor('ja');
        await setScreen(568, 320);
        await openQuiz();
        await driver.sendDevToolsCommand('Emulation.setTouchEmulationEnabled', { enabled: true });
        await touch('touchStart', [{ x: 540, y: 200 }]);
        for (const y of [180, 160, 140]) await touch('touchMove', [{ x: 540, y }]);
        await touch('touchEnd', []);
        await driver.sendDevToolsCommand('Emulation.setTouchEmulationEnabled', { enabled: false });
        expect((await measure()).scrollTop).toBeGreaterThan(30);
        expect(
            await driver.executeScript(
                `return document.querySelectorAll('[data-testid="lesson-part-quiz-feedback"]').length;`,
            ),
        ).toBe(0);
    });

    test.each(TABLETS)(
        'the command list does not cover the lines at $width x $height',
        async ({ width, height, overlay }) => {
            const editorUri = `${uri}?no_beforeunload=1&locale=ja`;
            await setScreen(width, height);
            await driver.get(editorUri);
            await driver.executeScript('window.localStorage.clear(); window.sessionStorage.clear();');
            await driver.get(editorUri);
            await driver.wait(() => driver.executeScript('return Boolean(window.smalruby?.startChallenge);'), 20000);
            await openQuiz();
            // 出したり隠したりを繰り返さないかも見るため、少しのあいだ毎フレームの様子を集める
            const seen = await driver.executeAsyncScript(
                `const done = arguments[arguments.length - 1];
                const states = new Set();
                const start = performance.now();
                const look = () => {
                    states.add(Boolean(document.querySelector('[data-testid="command-list"]')));
                    if (performance.now() - start < 500) requestAnimationFrame(look);
                    else done(Array.from(states));
                };
                look();`,
            );
            expect(seen).toEqual([!overlay]);
            for (const [i, line] of [2, 5, 6].entries()) {
                const row = await driver.executeScript(
                    `const editor = window.monaco.editor.getEditors()[0];
                    const box = editor.getDomNode().getBoundingClientRect();
                    const at = editor.getScrolledVisiblePosition({ lineNumber: arguments[0], column: 7 });
                    const list = document.querySelector('[data-testid="command-list"]');
                    return {
                        x: box.left + at.left,
                        y: box.top + at.top + at.height / 2,
                        listRight: list ? list.getBoundingClientRect().right : 0,
                    };`,
                    line,
                );
                expect(row.x).toBeGreaterThan(row.listRight);
                await press(row.x, row.y);
                await driver.wait(async () => (await solved()) === i + 1, 5000, `line ${line}`);
            }
            await findByXpath(byTestId('lesson-part-quiz-done'));
            expect(await commandListShown()).toBe(true);
            expect(
                await driver.executeScript(`return window.localStorage.getItem('smalruby:commandListOpen');`),
            ).toBeNull();
        },
    );
});
