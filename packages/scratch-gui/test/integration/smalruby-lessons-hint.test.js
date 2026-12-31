/**
 * Integration tests for the lesson hint balloon (ヒントの吹き出し).
 * レッスンモードに入る → ヒントの 1 ページ目が自動で開く → 吹き出しに本物のブロックが描かれ、指す場所と初回だけの
 * スポットライトがある → 進める → 最後に「正解のプログラムを確認する」→ 確認（やめるで何もしない／正解のプログラムにするで入れる）
 * → 2 回目はスポットライト無し。吹き出しはヘッダーをドラッグして動かせる（画面の外には出ない）・「おわり」で閉じる。
 */
import path from 'path';
import SeleniumHelper from '../helpers/selenium-helper';

const { findByXpath, getDriver, getLogs, loadUri, waitForLoadingFinished } = new SeleniumHelper();

const uri = path.resolve(__dirname, '../../build/index.html');

const CHALLENGE_ID = 'blocks-l1-click-say';
const SPOTLIGHT_SEEN_KEY = 'smalruby:lessonSpotlightSeen';

const byTestId = (testId) => `//*[@data-testid="${testId}"]`;

let driver;

const startChallenge = (d, challengeId) =>
    d.executeScript(`window.smalruby.startChallenge(${JSON.stringify(challengeId)})`);

const clickByTestId = (d, testId) => d.executeScript(`document.querySelector('[data-testid="${testId}"]').click()`);

const countByTestId = (d, testId) =>
    d.executeScript(`return document.querySelectorAll('[data-testid="${testId}"]').length`);

const textByTestId = (d, testId) =>
    d.executeScript(`return document.querySelector('[data-testid="${testId}"]').textContent`);

const attrByTestId = (d, testId, attr) =>
    d.executeScript(
        `return document.querySelector('[data-testid="${testId}"]').getAttribute(${JSON.stringify(attr)})`,
    );

// 吹き出しの中の Blockly の読み取り専用ワークスペースに描かれたブロック（SVG）の数
const hintBlockCount = (d) =>
    d.executeScript(
        `return document.querySelectorAll('[data-testid="lesson-hint-blocks"] .blocklyBlockCanvas g[data-id]').length`,
    );

// Blockly はラベルの空白を \u00a0 で描くので、ふつうの空白にそろえる
const hintBlockText = (d) =>
    d.executeScript(
        `const canvas = document.querySelector('[data-testid="lesson-hint-blocks"] .blocklyBlockCanvas');
        return canvas ? canvas.textContent.replace(/\\u00a0/g, ' ') : '';`,
    );

const waitForHintBlocks = (d) =>
    d.wait(async () => (await hintBlockCount(d)) > 0, 20000, 'hint blocks did not render');

const editingTargetOpcodes = (d) =>
    d.executeScript(`const blocks = window.smalruby.vm.editingTarget.blocks._blocks;
        return Object.values(blocks).filter(b => !b.shadow).map(b => b.opcode).sort();`);

describe('Smalruby Lessons: hint balloon', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('shows real blocks, points at the target, spotlights only the first time, and inserts the program', async () => {
        await loadUri(`${uri}?no_beforeunload=1`);
        await waitForLoadingFinished();
        // はじめて開くチャレンジにする
        await driver.executeScript(`window.localStorage.removeItem(${JSON.stringify(SPOTLIGHT_SEEN_KEY)})`);

        await startChallenge(driver, CHALLENGE_ID);
        await findByXpath(byTestId('lesson-task-bar'));
        // ヒントボタンを押さなくても、1 ページ目が自動で開く
        await findByXpath(byTestId('lesson-hint'));

        // ヒント 1: コスチュームタブを指す（spotlight ではない）
        expect(await textByTestId(driver, 'lesson-hint-position')).toBe('Hint 1 of 9');
        expect(await attrByTestId(driver, 'lesson-hint', 'data-target')).toBe('costumes-tab');
        expect(await attrByTestId(driver, 'lesson-hint', 'data-side')).toBe('bottom');
        expect(await countByTestId(driver, 'lesson-hint-spotlight')).toBe(0);
        expect(await countByTestId(driver, 'lesson-hint-blocks')).toBe(0);

        // ヒント 4: パレットを指し、はじめてなのでスポットライト。本物のブロック（SVG）が描かれる
        for (let i = 1; i < 4; i++) await clickByTestId(driver, 'lesson-hint-next');
        expect(await textByTestId(driver, 'lesson-hint-position')).toBe('Hint 4 of 9');
        expect(await attrByTestId(driver, 'lesson-hint', 'data-target')).toBe('palette');
        // 押す場所（パレット）に輪が付き、見る場所（スクリプトエリア）と吹き出しも明るく残る
        expect(await countByTestId(driver, 'lesson-hint-dim')).toBe(1);
        expect(await countByTestId(driver, 'lesson-hint-press-ring')).toBe(1);
        await waitForHintBlocks(driver);
        expect(await hintBlockText(driver)).toContain('when this sprite clicked');
        // パレットのグループの置き場所（画面の右下）
        expect(await attrByTestId(driver, 'lesson-hint', 'data-side')).toBe('right-bottom');

        // ヒント 5: 「言う」ブロック（CI の en では、en の課題の文言どおり "Hello!" と言う）
        await clickByTestId(driver, 'lesson-hint-next');
        await driver.wait(
            async () => (await hintBlockText(driver)).includes('Hello!'),
            20000,
            'the say block did not render',
        );
        expect(await hintBlockText(driver)).toContain('say');

        // もどる → 進める で同じヒントにもどれる
        await clickByTestId(driver, 'lesson-hint-prev');
        expect(await textByTestId(driver, 'lesson-hint-position')).toBe('Hint 4 of 9');
        await clickByTestId(driver, 'lesson-hint-next');
        expect(await textByTestId(driver, 'lesson-hint-position')).toBe('Hint 5 of 9');

        // 最後のページ: うまく動かないときは + 正解のプログラムを確認する
        for (let i = 0; i < 4; i++) await clickByTestId(driver, 'lesson-hint-next');
        expect(await textByTestId(driver, 'lesson-hint-position')).toBe('Hint 9 of 9');
        expect(await countByTestId(driver, 'lesson-hint-debug-title')).toBe(1);
        expect(
            await driver.executeScript(
                `return document.querySelectorAll('[data-testid="lesson-hint-debug"] li').length`,
            ),
        ).toBe(2);
        // 「進める」の代わりに「おわり」
        expect(await countByTestId(driver, 'lesson-hint-next')).toBe(0);
        expect(await textByTestId(driver, 'lesson-hint-finish')).toBe('Finish');

        // 押すと確認が出る。「やめる」では何も変わらない
        expect(await textByTestId(driver, 'lesson-hint-insert-code')).toBe('See the correct program');
        await clickByTestId(driver, 'lesson-hint-insert-code');
        await findByXpath(byTestId('lesson-hint-insert-code-confirm'));
        expect(await textByTestId(driver, 'lesson-hint-insert-code-confirm')).toContain(
            'Replace your program with the correct program?',
        );
        await clickByTestId(driver, 'lesson-hint-insert-code-no');
        await driver.sleep(500);
        expect(await countByTestId(driver, 'lesson-hint-insert-code-confirm')).toBe(0);
        expect(await countByTestId(driver, 'lesson-hint')).toBe(1);
        expect(await editingTargetOpcodes(driver)).toEqual([]);

        // 「正解のプログラムにする」で今までの「プログラムを入れる」と同じ（ブロックが入って吹き出しが閉じる）
        await clickByTestId(driver, 'lesson-hint-insert-code');
        await clickByTestId(driver, 'lesson-hint-insert-code-yes');
        await driver.wait(
            async () => (await editingTargetOpcodes(driver)).includes('looks_nextcostume'),
            20000,
            'the program was not inserted',
        );
        expect(await editingTargetOpcodes(driver)).toEqual([
            'event_whenthisspriteclicked',
            'looks_nextcostume',
            'looks_sayforsecs',
        ]);
        // 入れたら吹き出しは閉じる。課題バーは残る（レッスンモードのまま）
        expect(await countByTestId(driver, 'lesson-hint')).toBe(0);
        expect(await countByTestId(driver, 'lesson-task-bar')).toBe(1);

        // 2 回目に開いたチャレンジでは、spotlight のヒントでも周りを暗くしない
        await clickByTestId(driver, 'lesson-task-bar-quit');
        await driver.sleep(500);
        // プログラムを入れたので作品に変更がある → 置きかえの確認が出る。決めるまで始まらない
        await startChallenge(driver, CHALLENGE_ID);
        await findByXpath(byTestId('confirm-dialog'));
        expect(await countByTestId(driver, 'lesson-task-bar')).toBe(0);
        await clickByTestId(driver, 'confirm-dialog-confirm');
        await findByXpath(byTestId('lesson-task-bar'));
        // 2 回目も 1 ページ目が自動で開く
        await findByXpath(byTestId('lesson-hint'));
        expect(await textByTestId(driver, 'lesson-hint-position')).toBe('Hint 1 of 9');
        for (let i = 1; i < 4; i++) await clickByTestId(driver, 'lesson-hint-next');
        expect(await textByTestId(driver, 'lesson-hint-position')).toBe('Hint 4 of 9');
        expect(await countByTestId(driver, 'lesson-hint-dim')).toBe(0);
        await waitForHintBlocks(driver);

        // 「－」で小さくする（閉じない）。課題バーの近くに、いまのページの番号の札が残る（#2131）
        await clickByTestId(driver, 'lesson-hint-close');
        expect(await countByTestId(driver, 'lesson-hint')).toBe(0);
        await findByXpath(byTestId('lesson-hint-minimized'));
        expect(await textByTestId(driver, 'lesson-hint-minimized-position')).toBe('Hint 4/9');
        // 札は課題バーのすぐ下で、画面の中
        const tag = await driver.executeScript(`
            const t = document.querySelector('[data-testid="lesson-hint-minimized"]').getBoundingClientRect();
            const bar = document.querySelector('[data-testid="lesson-task-bar"]').getBoundingClientRect();
            return {top: t.top, right: t.right, barBottom: bar.bottom, vw: window.innerWidth};`);
        expect(tag.top).toBeGreaterThanOrEqual(tag.barBottom);
        expect(tag.top - tag.barBottom).toBeLessThan(20);
        expect(tag.right).toBeLessThanOrEqual(tag.vw);
        // 札を押すと同じページで元の大きさにもどる
        await clickByTestId(driver, 'lesson-hint-minimized');
        await findByXpath(byTestId('lesson-hint'));
        expect(await textByTestId(driver, 'lesson-hint-position')).toBe('Hint 4 of 9');
        expect(await countByTestId(driver, 'lesson-hint-minimized')).toBe(0);
        // 課題バーの「ヒント」でも同じページで開き直せる（#1528）
        await clickByTestId(driver, 'lesson-hint-close');
        await clickByTestId(driver, 'lesson-task-bar-hint');
        await findByXpath(byTestId('lesson-hint'));
        expect(await textByTestId(driver, 'lesson-hint-position')).toBe('Hint 4 of 9');
        await clickByTestId(driver, 'lesson-hint-close');
        expect(await countByTestId(driver, 'lesson-hint')).toBe(0);
        // やめると吹き出しの状態も、小さくした札も消える
        await clickByTestId(driver, 'lesson-task-bar-quit');
        await driver.sleep(500);
        expect(await countByTestId(driver, 'lesson-hint')).toBe(0);
        expect(await countByTestId(driver, 'lesson-hint-minimized')).toBe(0);

        // 既知の無害なログ (Google Drive の初期化失敗など) は getLogs() が除く
        expect(await getLogs()).toEqual([]);
    });

    test('the balloon can be dragged by its header, stays on screen and on the next page; Finish closes it', async () => {
        await loadUri(`${uri}?no_beforeunload=1`);
        await driver.manage().window().setRect({ width: 1300, height: 800 });
        await waitForLoadingFinished();
        await startChallenge(driver, CHALLENGE_ID);
        await findByXpath(byTestId('lesson-task-bar'));
        await findByXpath(byTestId('lesson-hint'));
        await driver.sleep(500);

        const rectOf = () =>
            driver.executeScript(`const r = document.querySelector('[data-testid="lesson-hint"]').getBoundingClientRect();
                return {left: r.left, top: r.top, right: r.right, bottom: r.bottom,
                    vw: window.innerWidth, vh: window.innerHeight};`);
        const before = await rectOf();
        expect(await attrByTestId(driver, 'lesson-hint', 'data-dragged')).toBe('false');
        // ヒント 1 はコスチュームタブを指す（しっぽがある）
        expect(
            await driver.executeScript(
                `return document.querySelectorAll('[data-testid="lesson-hint"] [data-balloon-arrow]').length`,
            ),
        ).toBe(1);

        // ヘッダーをマウスでドラッグして動かす
        const handle = await driver.findElement({ css: '[data-testid="lesson-hint-drag-handle"]' });
        await driver
            .actions()
            .move({ origin: handle, x: -40, y: 0 })
            .press()
            .move({ origin: handle, x: 60, y: 150 })
            .release()
            .perform();
        await driver.sleep(300);
        const moved = await rectOf();
        expect(Math.round(moved.left - before.left)).toBe(100);
        expect(Math.round(moved.top - before.top)).toBe(150);
        expect(await attrByTestId(driver, 'lesson-hint', 'data-dragged')).toBe('true');
        // 動かしたあとはしっぽを出さない
        expect(
            await driver.executeScript(
                `return document.querySelectorAll('[data-testid="lesson-hint"] [data-balloon-arrow]').length`,
            ),
        ).toBe(0);

        // 画面の外へは出ない（右下の角までドラッグする）
        await driver
            .actions()
            .move({ origin: handle, x: -40, y: 0 })
            .press()
            .move({ x: Math.floor(moved.vw) - 2, y: Math.floor(moved.vh) - 2 })
            .release()
            .perform();
        await driver.sleep(300);
        const clamped = await rectOf();
        expect(clamped.right).toBeLessThanOrEqual(clamped.vw);
        expect(clamped.bottom).toBeLessThanOrEqual(clamped.vh);
        expect(clamped.left).toBeGreaterThanOrEqual(0);
        expect(clamped.top).toBeGreaterThanOrEqual(0);

        // 次のページでも動かした位置のまま（画面の内側に収め直す）
        await clickByTestId(driver, 'lesson-hint-next');
        await driver.sleep(500);
        expect(await attrByTestId(driver, 'lesson-hint', 'data-dragged')).toBe('true');
        const next = await rectOf();
        expect(next.right).toBeLessThanOrEqual(next.vw);
        expect(next.bottom).toBeLessThanOrEqual(next.vh);

        // 最後のページの「おわり」で閉じる。ヒントで開き直すと、元の置き方にもどり、1 ページ目から（#1528）
        for (let i = 0; i < 10 && (await countByTestId(driver, 'lesson-hint-finish')) === 0; i++) {
            await clickByTestId(driver, 'lesson-hint-next');
        }
        await clickByTestId(driver, 'lesson-hint-finish');
        await driver.sleep(300);
        expect(await countByTestId(driver, 'lesson-hint')).toBe(0);
        // 「おわり」では札も残らない
        expect(await countByTestId(driver, 'lesson-hint-minimized')).toBe(0);
        await clickByTestId(driver, 'lesson-task-bar-hint');
        await findByXpath(byTestId('lesson-hint'));
        expect(await attrByTestId(driver, 'lesson-hint', 'data-dragged')).toBe('false');
        expect(await textByTestId(driver, 'lesson-hint-position')).toBe('Hint 1 of 9');
        await clickByTestId(driver, 'lesson-task-bar-quit');

        // 既知の無害なログ (Google Drive の初期化失敗など) は getLogs() が除く
        expect(await getLogs()).toEqual([]);
    });

    test('a page to press the flag keeps the flag, the stage and the hint lit, and the screen still works (#4975)', async () => {
        await loadUri(`${uri}?no_beforeunload=1`);
        await driver.manage().window().setRect({ width: 1300, height: 800 });
        await waitForLoadingFinished();
        await driver.executeScript(`window.localStorage.removeItem(${JSON.stringify(SPOTLIGHT_SEEN_KEY)})`);
        // ヒント 13 が「緑の旗を押して、マウスでネズミをにがそう」（旗を指し、照らすページ）
        await startChallenge(driver, 'blocks-l3-catch');
        await findByXpath(byTestId('lesson-hint'));
        for (let i = 0; i < 12; i++) await clickByTestId(driver, 'lesson-hint-next');
        expect(await attrByTestId(driver, 'lesson-hint', 'data-target')).toBe('green-flag');
        await findByXpath(byTestId('lesson-hint-press-ring'));
        await driver.sleep(500);

        const seen = await driver.executeScript(`
            const rect = (selector) => {
                const r = document.querySelector(selector).getBoundingClientRect();
                return {left: r.left, top: r.top, right: r.right, bottom: r.bottom};
            };
            const flag = rect('[class*="green-flag_green-flag_"]');
            const stage = rect('[class*="stage_stage-wrapper_"]');
            const hint = rect('[data-testid="lesson-hint"]');
            const ring = rect('[data-testid="lesson-hint-press-ring"]');
            const holes = Array.from(document.querySelectorAll('[data-testid="lesson-hint-dim"] [data-hole]'), (el) => {
                const r = {left: Number(el.getAttribute('x')), top: Number(el.getAttribute('y'))};
                return {...r, right: r.left + Number(el.getAttribute('width')), bottom: r.top + Number(el.getAttribute('height'))};
            });
            // 点を押したときに受け取るのが、暗い幕・輪でないか
            const at = (x, y) => {
                const el = document.elementFromPoint(x, y);
                return Boolean(el) && !el.closest('[data-testid="lesson-hint-dim"], [data-testid="lesson-hint-press-ring"]');
            };
            const area = rect('[class*="blocks_blocks_"]');
            return {flag, stage, hint, ring, holes, vh: window.innerHeight,
                darkPress: at(area.right - 40, area.top + 60),
                flagPress: at((flag.left + flag.right) / 2, (flag.top + flag.bottom) / 2)};`);
        const contains = (outer, inner) =>
            outer.left <= inner.left &&
            outer.top <= inner.top &&
            outer.right >= inner.right &&
            outer.bottom >= inner.bottom;
        const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        expect(contains(seen.ring, seen.flag)).toBe(true);
        expect(seen.holes.some((hole) => contains(hole, seen.flag))).toBe(true);
        expect(seen.holes.some((hole) => contains(hole, seen.stage))).toBe(true);
        // 吹き出しは左下で、旗にもステージにも重ならない
        expect(Math.round(seen.hint.left)).toBe(8);
        expect(Math.round(seen.vh - seen.hint.bottom)).toBe(8);
        expect(overlaps(seen.hint, seen.flag)).toBe(false);
        expect(overlaps(seen.hint, seen.stage)).toBe(false);
        expect(seen.darkPress).toBe(true);
        expect(seen.flagPress).toBe(true);

        // 暗いあいだに、暗い所のタブを本当に押せる
        const dark = await driver.findElement({ css: '[class*="gui_tab_"]:nth-child(2)' });
        await driver.actions().move({ origin: dark }).click().perform();
        await driver.wait(
            () => driver.executeScript(`return document.querySelectorAll('[class*="selector_wrapper_"]').length > 0`),
            10000,
            'the costumes tab did not open under the dark part',
        );
        expect(await countByTestId(driver, 'lesson-hint-dim')).toBe(1);
        await clickByTestId(driver, 'lesson-task-bar-quit');

        expect(await getLogs()).toEqual([]);
    });

    test('the blocks beside the Ruby are shrunk to fit, and their right end is not cut off (#5217)', async () => {
        await loadUri(`${uri}?no_beforeunload=1&locale=ja`);
        await driver.manage().window().setRect({ width: 1300, height: 800 });
        await waitForLoadingFinished();
        // それぞれのヒント 1 のプログラムだけにあるブロック
        const pages = { 'ruby1-l1-read': 'こんにちは！', 'ruby1-l2-read': 'さわった！' };
        for (const [challengeId, text] of Object.entries(pages)) {
            await startChallenge(driver, challengeId);
            await driver.wait(
                async () => (await hintBlockText(driver)).includes(text),
                20000,
                `the hint blocks of ${challengeId} did not render`,
            );
            expect(await attrByTestId(driver, 'lesson-hint', 'data-compare')).toBe('true');
            await driver.sleep(500);
            const seen = await driver.executeScript(`
                const frame = document.querySelector('[data-testid="lesson-hint-blocks"]');
                const paths = Array.from(frame.querySelectorAll('.blocklyBlockCanvas .blocklyPath'));
                return {frameRight: frame.getBoundingClientRect().right,
                    blocksRight: Math.max(...paths.map((path) => path.getBoundingClientRect().right))};`);
            expect(seen.blocksRight).toBeLessThanOrEqual(seen.frameRight);
        }
        // 狭い画面（768px 以下）では縦に重ねる。絵の枠も吹き出しの幅で止まり、吹き出しは横にスクロールしない
        await driver.manage().window().setRect({ width: 700, height: 800 });
        await driver.sleep(1000);
        const overflow = await driver.executeScript(`
            const body = document.querySelector('[data-testid="lesson-hint-compare"]').parentElement;
            return body.scrollWidth - body.clientWidth;`);
        expect(overflow).toBe(0);
        await clickByTestId(driver, 'lesson-task-bar-quit');

        expect(await getLogs()).toEqual([]);
    });

    test('blocks that are too wide keep a readable size, and scroll sideways to their right end (#5304)', async () => {
        await loadUri(`${uri}?no_beforeunload=1&locale=ja`);
        await driver.manage().window().setRect({ width: 1300, height: 800 });
        await waitForLoadingFinished();
        const measure = () =>
            driver.executeScript(`
                const frame = document.querySelector('[data-testid="lesson-hint-blocks-frame"]');
                const canvas = frame && frame.querySelector('.blocklyBlockCanvas');
                const scale = canvas && /scale\\(([\\d.]+)/.exec(canvas.getAttribute('transform') || '');
                if (!scale || !canvas.querySelector('.blocklyPath')) return null;
                frame.scrollLeft = frame.scrollWidth;
                frame.scrollTop = frame.scrollHeight;
                const cutBelow = Math.max(...Array.from(canvas.querySelectorAll('.blocklyPath'))
                    .map((path) => path.getBoundingClientRect().bottom)) - frame.getBoundingClientRect().top -
                    frame.clientHeight;
                const compare = document.querySelector('[data-testid="lesson-hint-compare"]');
                const paths = Array.from(canvas.querySelectorAll('.blocklyPath'));
                const flyout = document.querySelector('[class*="blocks_blocks_"] .blocklyFlyout');
                const balloon = document.querySelector('[data-testid="lesson-hint"]');
                const board = document.querySelector('[data-testid="studuino-practice-board"]');
                const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
                    Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
                const where = (el) => el && ['left', 'top', 'right', 'bottom']
                    .map((side) => Math.round(el.getBoundingClientRect()[side])).join();
                return {scale: Number(scale[1]),
                    page: Number(document.querySelector('[data-testid="lesson-hint-position"]')
                        .textContent.match(/\\d+/)[0]),
                    where: 'balloon ' + where(balloon) + ' palette ' + where(flyout) + ' board ' + where(board) +
                        ' window ' + innerWidth + 'x' + innerHeight,
                    boardLeft: board && board.getBoundingClientRect().left,
                    overBoard: board ? overlap(board.getBoundingClientRect(), balloon.getBoundingClientRect()) : null,
                    overPalette: flyout ? flyout.getBoundingClientRect().right -
                        balloon.getBoundingClientRect().left : null,
                    roomy: document.querySelector('[data-testid="lesson-hint"]').getAttribute('data-roomy'),
                    stacked: compare && compare.getAttribute('data-stacked'),
                    scrolls: frame.scrollWidth > frame.clientWidth,
                    scrollsDown: frame.scrollHeight > frame.clientHeight,
                    cutBelow,
                    cut: Math.max(...paths.map((path) => path.getBoundingClientRect().right)) -
                        frame.getBoundingClientRect().right};`);
        // パレットにかかっていなければ true。かかっているとき・パレットが見つからないとき（null）は、落ちたときに分かるよう、それぞれの場所
        const offPalette = (seen) => (seen.overPalette !== null && seen.overPalette <= 0) || seen.where;
        const openPage = async (challengeId, page) => {
            // 前のチャレンジのヒントが残っているうちにめくらないよう、やめてから始め、1 ページ目が出るのを待つ
            if ((await countByTestId(driver, 'lesson-task-bar-quit')) > 0) {
                await clickByTestId(driver, 'lesson-task-bar-quit');
                await driver.wait(async () => (await countByTestId(driver, 'lesson-hint')) === 0, 10000);
            }
            await startChallenge(driver, challengeId);
            await driver.wait(
                async () =>
                    (await countByTestId(driver, 'lesson-hint-position')) > 0 &&
                    /^\D*1\D/.test(await textByTestId(driver, 'lesson-hint-position')),
                20000,
                `the hint of ${challengeId} did not open`,
            );
            for (let i = 1; i < page; i++) await clickByTestId(driver, 'lesson-hint-next');
            await driver.wait(async () => {
                const seen = await measure();
                return Boolean(seen) && seen.page === page && seen.roomy === 'true';
            }, 20000);
            await driver.sleep(500);
            return measure();
        };
        // ステージの左に出るページ: 500px に広げるとパレットのブロックが隠れるので、パレットの手前までにする
        const besideStage = await openPage('ctrl-l5-hallway', 3);
        expect(besideStage.scale).toBeGreaterThanOrEqual(0.549);
        expect(besideStage.cut).toBeLessThanOrEqual(0);
        expect(offPalette(besideStage)).toBe(true);
        // 画面の右下に出るページ: 500px に広げると、読みながら操作する練習用の基板が隠れるので、基板の手前までにする（#5564）
        // 窓が高いと基板の下に収まるので、授業のパソコンに近い高さで見る
        await driver.manage().window().setRect({ width: 1300, height: 650 });
        const besideBoard = await openPage('ctrl-l1-threshold', 4);
        expect(besideBoard.scale).toBeGreaterThanOrEqual(0.549);
        expect(besideBoard.cut).toBeLessThanOrEqual(0);
        expect(besideBoard.boardLeft).toBeGreaterThan(0);
        expect(besideBoard.overBoard).toBe(0);
        expect(besideBoard.scrollsDown).toBe(false);
        // ステージを小さくすると、ふつうの幅でも基板に重なる。高くしてもっと隠さないよう、枠の中を縦にも動かして読む（#5600）
        const setStageSize = async (title) => {
            await driver.executeScript(`document.querySelector('button[title="${title}"]').click()`);
            await driver.wait(
                () =>
                    driver.executeScript(
                        `return document.querySelector('button[title="${title}"]').getAttribute('aria-pressed') === 'true'`,
                    ),
                10000,
                `the stage did not change its size: ${title}`,
            );
            // 広げる・狭める動きと、吹き出しの測り直し（300ms ごと）が済むまで
            await driver.sleep(1000);
        };
        await setStageSize('小さいステージに切り替える');
        const overBoard = await openPage('ctrl-l5-slow-car', 3);
        expect(overBoard.scale).toBeGreaterThanOrEqual(0.549);
        expect(overBoard.overBoard).toBeGreaterThan(0);
        expect(overBoard.scrollsDown).toBe(true);
        expect(overBoard.cut).toBeLessThanOrEqual(0);
        expect(overBoard.cutBelow).toBeLessThanOrEqual(0);
        await setStageSize('中サイズのステージに切り替える');
        await driver.manage().window().setRect({ width: 1300, height: 800 });
        // 甲子園の拡張機能が残るとステージが隠れ、練習用の基板が画面の外に置かれるので、基板のページのあとに開く
        // ブロックの絵だけのページ: 吹き出しを広げても入らないので、枠の中を横にスクロールする
        const alone = await openPage('koshien-l7-nearest', 3);
        expect(alone.scale).toBeGreaterThanOrEqual(0.549);
        expect(alone.scrolls).toBe(true);
        expect(alone.cut).toBeLessThanOrEqual(0);
        expect(offPalette(alone)).toBe(true);
        // Ruby と並べるページ: 縦に重ねる
        const beside = await openPage('ruby3-l2-read', 1);
        expect(beside.scale).toBeGreaterThanOrEqual(0.549);
        expect(beside.stacked).toBe('true');
        expect(beside.cut).toBeLessThanOrEqual(0);
        await clickByTestId(driver, 'lesson-task-bar-quit');

        expect(await getLogs()).toEqual([]);
    });

    // 画面の写真の 1 点の色（[r, g, b]）。幕は pointer-events: none で elementFromPoint に出ないので、描かれた色で見る
    const colorAt = async (x, y) => {
        const png = await driver.takeScreenshot();
        return driver.executeAsyncScript(
            `const [png, x, y, done] = arguments;
            const image = new Image();
            image.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = image.width;
                canvas.height = image.height;
                const context = canvas.getContext('2d');
                context.drawImage(image, 0, 0);
                const scale = image.width / window.innerWidth;
                done(Array.from(context.getImageData(x * scale, y * scale, 1, 1).data).slice(0, 3));
            };
            image.src = 'data:image/png;base64,' + png;`,
            png,
            x,
            y,
        );
    };

    test.each([
        ['the cover with holes', 'blocks-l0-snap', 'lesson-hint-dim'],
        ['the spotlight on one place', 'blocks-l0-tabs', 'lesson-hint-spotlight'],
    ])('the task bar and the full text are not darkened by %s (#5294)', async (name, challengeId, darkTestId) => {
        await loadUri(`${uri}?no_beforeunload=1`);
        await driver.manage().window().setRect({ width: 1300, height: 800 });
        await waitForLoadingFinished();
        await startChallenge(driver, challengeId);
        await findByXpath(byTestId(darkTestId));
        await driver.sleep(500);
        const bar = await driver.executeScript(`
            const r = document.querySelector('[data-testid="lesson-task-bar"]').getBoundingClientRect();
            return {left: r.left, top: r.top, bottom: r.bottom, color: getComputedStyle(
                document.querySelector('[data-testid="lesson-task-bar"]')).backgroundColor.match(/\\d+/g).map(Number)};`);
        // バーの左の余白（字もボタンも無い所）の上から下まで、もとの地の色のまま（描くときの丸めで 1 ずれることがある）
        const farthest = (color) => Math.max(...color.map((value, i) => Math.abs(value - bar.color[i])));
        expect(farthest(await colorAt(bar.left + 4, bar.top + 2))).toBeLessThanOrEqual(2);
        expect(farthest(await colorAt(bar.left + 4, bar.bottom - 2))).toBeLessThanOrEqual(2);
        // バーのすぐ下（タブの行の左の端）は、これまでどおり暗い
        expect(Math.max(...(await colorAt(bar.left + 2, bar.bottom + 4)))).toBeLessThan(160);

        // マウスを乗せて出した全文のパネルも白いまま（文にも、「ガイド」の札にもかからない所で見る）
        const textColor = () =>
            driver
                .executeScript(
                    `const r = document.querySelector('[data-testid="lesson-task-bar-full-text"]').getBoundingClientRect();
                    return [r.left + r.width * 0.7, r.top + 6];`,
                )
                .then(([x, y]) => colorAt(x, y));
        const task = await driver.findElement({ css: '[data-testid="lesson-task-bar-task"]' });
        await driver.actions().move({ origin: task }).perform();
        await findByXpath(byTestId('lesson-task-bar-full-text'));
        expect(await countByTestId(driver, darkTestId)).toBe(1);
        expect(await textColor()).toEqual([255, 255, 255]);
        await driver.actions().move({ x: 600, y: 400 }).perform();
        await driver.wait(async () => (await countByTestId(driver, 'lesson-task-bar-full-text')) === 0, 5000);

        // タップ（マウスではない押し方）で開いたままにすると、ヒントが小さくなって幕も消える（幕と一緒には出ない）
        await clickByTestId(driver, 'lesson-task-bar-task');
        await findByXpath(byTestId('lesson-task-bar-full-text'));
        expect(await countByTestId(driver, darkTestId)).toBe(0);
        expect(await textColor()).toEqual([255, 255, 255]);
        await clickByTestId(driver, 'lesson-task-bar-quit');

        expect(await getLogs()).toEqual([]);
    });

    test('completing the challenge closes the balloon so it does not cover "You did it!" (#1528)', async () => {
        await loadUri(`${uri}?no_beforeunload=1`);
        await driver.manage().window().setRect({ width: 1300, height: 600 });
        await waitForLoadingFinished();
        await startChallenge(driver, CHALLENGE_ID);
        await findByXpath(byTestId('lesson-task-bar'));
        await findByXpath(byTestId('lesson-hint'));
        await clickByTestId(driver, 'lesson-hint-next');
        expect(await textByTestId(driver, 'lesson-hint-position')).toBe('Hint 2 of 9');

        await driver.executeScript(`window.smalruby.lessonGoal.markCompleted(${JSON.stringify(CHALLENGE_ID)})`);
        await findByXpath(byTestId('lesson-completed-toast'));
        await driver.wait(
            async () => (await countByTestId(driver, 'lesson-hint')) === 0,
            5000,
            'the hint balloon did not close when the challenge was completed',
        );

        // 開き直すと、閉じたときのページ（×で閉じたときと同じ）
        await clickByTestId(driver, 'lesson-task-bar-hint');
        await findByXpath(byTestId('lesson-hint'));
        expect(await textByTestId(driver, 'lesson-hint-position')).toBe('Hint 2 of 9');
        await clickByTestId(driver, 'lesson-task-bar-quit');

        // 既知の無害なログ (Google Drive の初期化失敗など) は getLogs() が除く
        expect(await getLogs()).toEqual([]);
    });
});
