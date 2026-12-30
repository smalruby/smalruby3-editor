/**
 * Integration tests for the first screen of a lesson challenge（始めた画面に写るスクリプト・#4898）.
 * 始めからスクリプトがいくつも入っているチャレンジで、ヒント 1 が直すように言うスクリプトの頭が、スクリプトエリアに写り、
 * 吹き出しに隠れない（左の端の 40px まで）。パレットを指すヒントの吹き出しは、いつも画面の右下に出る（#5085）。生徒が動かした位置は、タブを切りかえてもどっても変わらない。
 */
import path from 'path';
import SeleniumHelper from '../helpers/selenium-helper';

const { findByXpath, getDriver, loadUri, waitForLoadingFinished } = new SeleniumHelper();

const uri = path.resolve(__dirname, '../../build/index.html');

const BALLOON_EDGE = 40;

let driver;

// スクリプトの頭（ハット・定義の形）と、パレットを除いたスクリプトエリアと、吹き出しの位置
const measure = (opcode, text) =>
    driver.executeScript(
        `const rect = e => { const r = e.getBoundingClientRect(); return {l: r.left, t: r.top, r: r.right, b: r.bottom}; };
        const blocks = '[class*="blocks_blocks_"]';
        const script = Array.from(document.querySelectorAll(
            blocks + ' .blocklySvg > .blocklyWorkspace > .blocklyBlockCanvas > .blocklyBlock.' + arguments[0]))
            .find(e => e.textContent.replace(/\\u00a0/g, ' ').includes(arguments[1]));
        const balloon = document.querySelector('[data-testid="lesson-hint"]');
        if (!script || !balloon) return null;
        const svg = rect(document.querySelector(blocks + ' .blocklySvg'));
        const flyout = rect(document.querySelector(blocks + ' .blocklyFlyout'));
        return {head: rect(script.querySelector(':scope > path')), area: {...svg, l: flyout.r}, balloon: rect(balloon)};`,
        opcode,
        text,
    );

const isHeadShown = (m) => {
    if (!m) return false;
    const { head, area, balloon } = m;
    const inArea = head.l >= area.l && head.r <= area.r && head.t >= area.t && head.b <= area.b;
    const offBalloon =
        balloon.r - head.l <= BALLOON_EDGE || balloon.l >= head.r || balloon.t >= head.b || balloon.b <= head.t;
    return inArea && offBalloon;
};

const startAndWait = async (id, opcode, text, size = { width: 1300, height: 900 }) => {
    await loadUri(`${uri}?no_beforeunload=1`);
    await driver.manage().window().setRect(size);
    await waitForLoadingFinished();
    await driver.executeScript(`window.smalruby.startChallenge(${JSON.stringify(id)})`);
    await findByXpath('//*[@data-testid="lesson-hint"]');
    let last = null;
    await driver
        .wait(async () => {
            last = await measure(opcode, text);
            return isHeadShown(last);
        }, 15000)
        .catch(() => {});
    return last;
};

describe('Smalruby Lessons: the script of hint 1 is on the first screen', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('1-4 shows the script of the robot, and keeps where the student scrolled to over the tabs', async () => {
        const m = await startAndWait('lm-l1-random', 'event_whenthisspriteclicked', 'when this sprite clicked');
        expect({ shown: isHeadShown(m), m }).toEqual({ shown: true, m });

        const scroll = () =>
            driver.executeScript(
                `const s = window.smalruby.vm && document.querySelector(
                    '[class*="blocks_blocks_"] .blocklySvg > .blocklyWorkspace > .blocklyBlockCanvas');
                return s.getAttribute('transform');`,
            );
        const started = await scroll();
        // 生徒がホイールで動かす
        await driver.executeScript(
            `document.querySelector('[class*="blocks_blocks_"] .blocklySvg .blocklyMainBackground').dispatchEvent(
                new WheelEvent('wheel', {deltaY: -150, bubbles: true, cancelable: true}));`,
        );
        await driver.wait(async () => (await scroll()) !== started, 5000, 'the wheel did not scroll the code area');
        const moved = await scroll();
        await driver.executeScript(`document.querySelector('[data-testid="gui-tab-ruby"]').click()`);
        await findByXpath('//*[@data-testid="ruby-editor"]');
        await driver.sleep(1000);
        await driver.executeScript(`document.querySelectorAll('[class*="gui_tab_"]')[0].click()`);
        await driver.sleep(2000);
        expect(await scroll()).toBe(moved);
    });

    test('2-3 shows the definition to change', async () => {
        const m = await startAndWait('lm-l2-learn', 'procedures_definition', 'learn');
        expect({ shown: isHeadShown(m), m }).toEqual({ shown: true, m });
    });

    test('2-2 on a low screen keeps the balloon at the bottom right of the screen on both pages', async () => {
        // 授業のパソコンの 1300×600 と同じくらいの画面の中身にする
        const chrome = await driver.executeScript('return window.outerHeight - window.innerHeight;');
        const size = { width: 1300, height: 600 + chrome };
        const m = await startAndWait('lm-l2-pairs', 'procedures_definition', 'learn', size);
        expect({ shown: isHeadShown(m), m }).toEqual({ shown: true, m });
        expect(m.balloon.l).toBeGreaterThanOrEqual(m.area.r);

        // 2 ページ目も右下のまま。直しているスクリプトを隠さない
        await driver.executeScript(`document.querySelector('[data-testid="lesson-hint-next"]').click();`);
        await driver.sleep(1000);
        const next = await measure('procedures_definition', 'learn');
        expect({ shown: isHeadShown(next), next }).toEqual({ shown: true, next });
        expect(next.balloon.l).toBeGreaterThanOrEqual(next.area.r);
    });
});
