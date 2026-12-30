/**
 * スマホの画面で開いたチャレンジ（#4936）。
 *   - 「どこでしょう？」の問いの札が、画面の左右の端とサイドレールから 16px 以上内側に収まり、問いの文が切れない。
 *   - 課題バーの課題の文が見えて、押すと全文が開く。ボタンは、バーを横に動かせば全部見えて押せる。
 *   - 名前の札どうしが重ならず、サイドレールの下に隠れない。
 *   - じゅんびチェックの札と「先にじゅんびチェックをする？」がサイドレールの右に収まり、最後の問いまで進められる（#4946）。
 * 文の幅は実際のレイアウトで決まるので、ブラウザで測る。
 */
import path from 'path';
import SeleniumHelper from '../helpers/selenium-helper';

const { findByXpath, getDriver } = new SeleniumHelper();

const uri = process.env.ROOT_URL ?? `file://${path.resolve(__dirname, '../../build/index.html')}`;

const byTestId = (testId) => `//*[@data-testid="${testId}"]`;

const PORTRAIT = [
    [320, 568],
    [375, 667],
    [414, 896],
];
const SCREENS = [...PORTRAIT, [568, 320], [667, 375], [743, 900], [844, 390]];
// 横向きのスマホで、ブラウザのアドレスバーが出ているとき
const LOW_SCREEN = [568, 232];

let driver;

const count = (testId) =>
    driver.executeScript(`return document.querySelectorAll('[data-testid="${testId}"]').length;`);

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
    await setScreen(320, 568);
    // 前の試験で「このまま使う」を押した記録を消してから開く
    await driver.get(editorUri);
    await driver.executeScript('window.localStorage.clear(); window.sessionStorage.clear();');
    await driver.get(editorUri);
    await clickByScript('mobile-orientation-gate-dismiss');
    await driver.wait(() => driver.executeScript('return Boolean(window.smalruby?.startChallenge);'), 20000);
};

const openChallenge = async (id) => {
    await driver.executeScript('window.smalruby.startChallenge(arguments[0]);', id);
    // 自動で開くヒントを閉じて、画面の部分を見えるようにする
    await findByXpath(byTestId('lesson-hint'));
    await clickByScript('lesson-task-bar-hint');
    await driver.wait(async () => (await count('lesson-hint')) === 0, 5000);
};

// 問いの札が画面とサイドレールから離れている幅と、札からはみ出した文
const measurePanel = () =>
    driver.executeScript(
        `const box = (testId) => document.querySelector('[data-testid="' + testId + '"]').getBoundingClientRect();
        const panel = box('lesson-part-quiz-panel');
        const range = document.createRange();
        range.selectNodeContents(document.querySelector('[data-testid="lesson-part-quiz-question"]'));
        const text = range.getBoundingClientRect();
        return {
            left: panel.left - box('mobile-side-rail').right,
            right: window.innerWidth - panel.right,
            textInside:
                text.left >= panel.left && text.right <= panel.right &&
                text.top >= panel.top && text.bottom <= Math.min(panel.bottom, window.innerHeight),
        };`,
    );

// 課題バーを横に動かして 1 つずつ見せたとき、全体が見えて真ん中を押せるボタン
const reachable = (testIds) =>
    driver.executeScript(
        `const rail = document.querySelector('[data-testid="mobile-side-rail"]').getBoundingClientRect();
        const bar = document.querySelector('[data-testid="lesson-task-bar"]');
        const found = arguments[0].filter((testId) => {
            const el = document.querySelector('[data-testid="' + testId + '"]');
            // 指で動かせるバーだけを動かす（overflow: hidden はスクリプトでは動くが、指では動かせない）
            if (getComputedStyle(bar).overflowX === 'auto') el.scrollIntoView({ inline: 'center', block: 'nearest' });
            const r = el.getBoundingClientRect();
            if (r.left < rail.right || r.right > window.innerWidth) return false;
            return el.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2));
        });
        bar.scrollLeft = 0;
        return found;`,
        testIds,
    );

const measureTask = () =>
    driver.executeScript(
        `const r = document.querySelector('[data-testid="lesson-task-bar-task"]').getBoundingClientRect();
        const bar = document.querySelector('[data-testid="lesson-task-bar"]').getBoundingClientRect();
        return { visible: Math.min(r.right, window.innerWidth) - r.left, barHeight: bar.height };`,
    );

// タッチと同じく、マウスでない押し方で課題の文を押す
const tapTask = () => clickByScript('lesson-task-bar-task');

const checkTaskBar = async (screen, buttons) => {
    const { visible, barHeight } = await measureTask();
    expect({ screen, taskIsVisible: visible >= 90, barHeight, reachable: await reachable(buttons) }).toEqual({
        screen,
        taskIsVisible: true,
        barHeight: 40,
        reachable: buttons,
    });
    await tapTask();
    const fullText = await driver.executeScript(
        `const el = document.querySelector('[data-testid="lesson-task-bar-full-text"]');
        const r = el.getBoundingClientRect();
        const text = el.querySelector('p').getBoundingClientRect();
        return {
            inside: r.right <= window.innerWidth,
            seen: el.contains(document.elementFromPoint(text.left + 8, text.top + 8)),
        };`,
    );
    expect({ screen, ...fullText }).toEqual({ screen, inside: true, seen: true });
    await tapTask();
    expect(await count('lesson-task-bar-full-text')).toBe(0);
};

// 名前の札は 0.5 秒ごとに置き直すので、画面の大きさを変えたあと、落ち着くまで待つ
const measureLabels = async () => {
    await driver.sleep(700);
    return driver.executeScript(
        `const rail = document.querySelector('[data-testid="mobile-side-rail"]').getBoundingClientRect();
        const labels = Array.from(document.querySelectorAll('[data-part-names-label][data-placed="true"]')).map(
            (el) => ({ name: el.getAttribute('data-part-names-label'), r: el.getBoundingClientRect() }),
        );
        return {
            names: labels.map((l) => l.name),
            outside: labels
                .filter(({ r }) => r.left < rail.right || r.right > window.innerWidth || r.bottom > window.innerHeight)
                .map((l) => l.name),
            overlapping: labels.flatMap((a, i) =>
                labels.slice(i + 1)
                    .filter((b) => a.r.left < b.r.right && b.r.left < a.r.right && a.r.top < b.r.bottom && b.r.top < a.r.bottom)
                    .map((b) => a.name + ' / ' + b.name),
            ),
        };`,
    );
};

// 問いの答えの場所のうち、画面に見えている部分の真ん中を押す
const answerQuiz = async () => {
    const answered = [];
    for (let i = 0; i < 5; i++) {
        const at = await driver.executeScript(
            `const question = document.querySelector('[data-testid="lesson-part-quiz-question"]');
            const box = (selector) => document.querySelector(selector).getBoundingClientRect();
            const rail = (key) => box('[data-testid="mobile-side-rail-' + key + '"]');
            const part = question.getAttribute('data-part');
            const palette = box('.blocklyFlyout');
            const r = {
                palette: () => palette,
                // スクリプトエリアはパレットの右。パレットが画面の端まで届くときは、右の端を押す
                codeArea: () => ({
                    left: Math.min(palette.right, window.innerWidth - 30),
                    right: window.innerWidth,
                }),
                soundsTab: () => rail('sound'),
                greenFlag: () => rail('play'),
                spriteList: () => rail('sprite'),
            }[part]();
            const right = Math.min(r.right, window.innerWidth);
            return { part, x: Math.round((r.left + right) / 2), y: Math.round(part === 'palette' || part === 'codeArea' ? window.innerHeight * 0.4 : (r.top + r.bottom) / 2) };`,
        );
        await driver.actions().move({ origin: 'viewport', x: at.x, y: at.y }).click().perform();
        answered.push(at.part);
        if ((await count('lesson-part-quiz-done')) > 0) break;
    }
    return answered;
};

// 部品がサイドレールの右・画面の中に収まっているか
const measureInside = (testId) =>
    driver.executeScript(
        `const r = document.querySelector('[data-testid="' + arguments[0] + '"]').getBoundingClientRect();
        const rail = document.querySelector('[data-testid="mobile-side-rail"]').getBoundingClientRect();
        return {
            left: r.left >= rail.right,
            right: r.right <= window.innerWidth,
            top: r.top >= 0,
            bottom: r.bottom <= window.innerHeight,
        };`,
        testId,
    );
const INSIDE = { left: true, right: true, top: true, bottom: true };

// 問いのブロックの絵のうち、右の端まで読めないもの（枠を右の端まで動かしても切れている）か、字が読める大きさ（0.55 倍）
// より小さいものの数
const countUnreadableBlocks = () =>
    driver.executeScript(
        `const area = document.querySelector('[data-testid="lesson-readiness-check-blocks"]');
        const areaRight = area.getBoundingClientRect().right;
        return Array.from(area.querySelectorAll('[data-testid="lesson-hint-blocks-frame"]')).filter((frame) => {
            const canvas = frame.querySelector('.blocklyBlockCanvas');
            const scale = Number(/scale\\(([\\d.]+)/.exec(canvas.getAttribute('transform'))[1]);
            frame.scrollLeft = frame.scrollWidth;
            const cut = canvas.getBoundingClientRect().right >
                Math.min(frame.getBoundingClientRect().right, areaRight) + 1;
            frame.scrollLeft = 0;
            return cut || scale < 0.549;
        }).length;`,
    );

// 札の中を縦に動かして見せてから、ほんとうに押せる（ほかの部品にふさがれていない）ことを確かめて押す
const tap = async (testId) => {
    const at = await driver.executeScript(
        `const el = document.querySelector('[data-testid="' + arguments[0] + '"]');
        const panel = el.closest('[data-testid="lesson-readiness-check"]');
        if (panel) {
            const p = panel.getBoundingClientRect();
            const b = el.getBoundingClientRect();
            panel.scrollTop += (b.top + b.bottom) / 2 - (p.top + p.bottom) / 2;
        }
        const r = el.getBoundingClientRect();
        const x = Math.round((r.left + r.right) / 2);
        const y = Math.round((r.top + r.bottom) / 2);
        return { x, y, seen: r.right <= window.innerWidth && el.contains(document.elementFromPoint(x, y)) };`,
        testId,
    );
    expect({ testId, seen: at.seen }).toEqual({ testId, seen: true });
    await driver.actions().move({ origin: 'viewport', x: at.x, y: at.y }).click().perform();
};

const BUTTONS = ['lesson-task-bar-hint', 'lesson-task-bar-quit', 'lesson-task-bar-end'];

describe('a challenge on a phone (#4936)', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test.each(['ja', 'ja-Hira', 'en'])('the quiz, the task bar and the name labels fit (%s)', async (locale) => {
        await openEditor(locale);
        await openChallenge('blocks-l0-where');
        for (const [width, height] of SCREENS) {
            const screen = `${width}x${height}`;
            await setScreen(width, height);
            await driver.sleep(300);
            const { left, right, textInside } = await measurePanel();
            expect({ screen, left: left >= 16, right: right >= 16, textInside }).toEqual({
                screen,
                left: true,
                right: true,
                textInside: true,
            });
            await checkTaskBar(screen, BUTTONS);
        }

        await openChallenge('blocks-l0-drag-cat');
        for (const [width, height] of SCREENS) {
            const screen = `${width}x${height}`;
            await setScreen(width, height);
            const { names, outside, overlapping } = await measureLabels();
            expect({ screen, outside, overlapping }).toEqual({ screen, outside: [], overlapping: [] });
            // 重なるからといって、みんな消していない（緑の旗は、小さくしたヒントの札と重なる幅では出さない）
            expect(names).toEqual(
                expect.arrayContaining(['codeTab', 'costumesTab', 'soundsTab', 'rubyTab', 'spriteList']),
            );
            await checkTaskBar(screen, ['lesson-task-bar-part-names', ...BUTTONS]);
        }
    });

    test('every question of the quiz can be answered, without switching the tab', async () => {
        await openEditor('ja');
        for (const [width, height] of SCREENS) {
            await setScreen(width, height);
            await openChallenge('blocks-l0-where');
            const answered = await answerQuiz();
            expect({ screen: `${width}x${height}`, answered, done: await count('lesson-part-quiz-done') }).toEqual({
                screen: `${width}x${height}`,
                answered: ['palette', 'codeArea', 'soundsTab', 'greenFlag', 'spriteList'],
                done: 1,
            });
            // 答えを押しても、タブ・スプライトの一覧・実行は動かない
            expect(await count('mobile-sprite-panel')).toBe(0);
            expect(
                await driver.executeScript(
                    `return document.querySelector('[data-testid="mobile-side-rail-code"]').getAttribute('data-active');`,
                ),
            ).toBe('true');
        }
    });

    test.each(['ja', 'ja-Hira', 'en'])('the readiness check can be finished (%s)', async (locale) => {
        await openEditor(locale);
        await driver.executeScript(`window.smalruby.startChallenge('chat-l1-sequence');`);
        await findByXpath(byTestId('lesson-readiness-offer'));
        for (const [width, height] of [...SCREENS, LOW_SCREEN]) {
            const screen = `${width}x${height}`;
            await setScreen(width, height);
            await driver.sleep(300);
            expect({ screen, ...(await measureInside('lesson-readiness-offer')) }).toEqual({ screen, ...INSIDE });
        }
        await tap('lesson-readiness-offer-yes');

        for (const [width, height] of SCREENS) {
            const screen = `${width}x${height}`;
            await setScreen(width, height);
            await driver.executeScript(`window.smalruby.startChallenge('chat-l0-readiness');`);
            for (let index = 0; index < 4; index++) {
                await findByXpath(`//*[@data-testid="lesson-readiness-check"][@data-index="${index}"]`);
                await driver.sleep(300);
                expect({ screen, index, unreadable: await countUnreadableBlocks() }).toEqual({
                    screen,
                    index,
                    unreadable: 0,
                });
                await tap('lesson-quiz-choice');
                await findByXpath(byTestId('lesson-readiness-check-next'));
                expect({ screen, index, ...(await measureInside('lesson-readiness-check')) }).toEqual({
                    screen,
                    index,
                    ...INSIDE,
                });
                await tap('lesson-readiness-check-next');
            }
            // 最後の問いを進めると札が閉じる（「できた！」は同じチャレンジを開きなおしても 1 回だけなので、ここでは見ない）
            await driver.wait(async () => (await count('lesson-readiness-check')) === 0, 5000);
        }
    });
});
