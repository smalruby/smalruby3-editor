/**
 * Integration tests for lesson 1 challenges 5-8 (もし〜なら / 聞いて答えよう / クイズを作ろう / 数えよう).
 * チャレンジを開く → ヒントを最後まで進めて「プログラムを入れる」→ 課題の操作（旗・マウス・ネコを押す・
 * 答えを入力する）→「できた！」の toast。
 *
 * チャレンジは子どもと同じく、メニューバーの「レッスン」→ レッスン表のチャレンジを押して開く。
 */
import path from 'path';
import { Key, Origin } from 'selenium-webdriver';
import SeleniumHelper from '../helpers/selenium-helper';

const { clickBlocksCategory, clickButton, clickText, findByXpath, getDriver, loadUri, waitForLoadingFinished } =
    new SeleniumHelper();

const uri = path.resolve(__dirname, '../../build/index.html');

const byTestId = (testId) => `//*[@data-testid="${testId}"]`;

let driver;

const clickByTestId = (testId) => driver.executeScript(`document.querySelector('[data-testid="${testId}"]').click()`);

// ヒントの吹き出しはチャレンジを始めると自動で開く。閉じているときだけ課題バーの「ヒント」で開き直す
const openHint = async () => {
    const open = await driver.executeScript(`return document.querySelectorAll('[data-testid="lesson-hint"]').length`);
    if (open === 0) await clickByTestId('lesson-task-bar-hint');
    await findByXpath('//*[@data-testid="lesson-hint"]');
};

// 最後のページの「正解のプログラムを確認する」→ 確認の「正解のプログラムにする」（今までの「プログラムを入れる」と同じ動き）
const confirmInsertCode = async () => {
    await clickByTestId('lesson-hint-insert-code');
    await findByXpath('//*[@data-testid="lesson-hint-insert-code-yes"]');
    await clickByTestId('lesson-hint-insert-code-yes');
};

const textByTestId = (testId) =>
    driver.executeScript(`return document.querySelector('[data-testid="${testId}"]').textContent`);

const editingTargetOpcodes = () =>
    driver.executeScript(`const blocks = window.smalruby.vm.editingTarget.blocks._blocks;
        return Object.values(blocks).filter(b => !b.shadow).map(b => b.opcode).sort();`);

const stageCanvas = () => driver.findElement({ css: '[class*="stage_stage-wrapper_"] canvas' });

// マウスをステージの上で動かす（x, y はネコからのずれ）。座標は決め打ちせず、ステージの canvas の矩形と
// ネコ（スプライト）の x / y から画面の座標を出す。move({origin: element}) は画面に見えている部分の
// 真ん中を起点にするので、ステージの右端が少しでも画面の外に出ると起点がネコからずれる
const moveMouseOnStage = async (x, y) => {
    const point = await driver.executeScript(`
        const rect = document.querySelector('[class*="stage_stage-wrapper_"] canvas').getBoundingClientRect();
        const cat = window.smalruby.vm.runtime.targets.find(t => t.isOriginal && !t.isStage);
        return {
            x: Math.round(rect.left + rect.width / 2 + (cat.x * rect.width) / 480),
            y: Math.round(rect.top + rect.height / 2 - (cat.y * rect.height) / 360),
        };`);
    await driver
        .actions()
        .move({ origin: Origin.VIEWPORT, x: point.x + x, y: point.y + y })
        .perform();
};

// ステージの真ん中（ネコ）を押す
const clickCat = async () => {
    await driver
        .actions()
        .move({ origin: await stageCanvas(), x: 0, y: 0 })
        .press()
        .release()
        .perform();
};

const clickGreenFlag = () => driver.findElement({ css: '[class*="green-flag_green-flag_"]' }).click();

// 「聞いて待つ」の入力らんに書いて Enter
const answerQuestion = async (text) => {
    const input = await driver.wait(
        async () => {
            const inputs = await driver.findElements({ css: '[class*="question_question-input_"] input' });
            return inputs.length > 0 ? inputs[0] : null;
        },
        10000,
        'the question input did not appear',
    );
    await input.sendKeys(text, Key.ENTER);
};

const waitForCompletedToast = async () => {
    await driver.wait(
        async () => (await driver.findElements({ css: '[data-testid="lesson-completed-toast"]' })).length > 0,
        20000,
        'the completed toast did not appear',
    );
    // チャレンジの名前は出さない（課題バーに出ている）ので、できたチャレンジは data-challenge-id で見る
    return driver.executeScript(
        `return document.querySelector('[data-testid="lesson-completed-toast"]').getAttribute('data-challenge-id');`,
    );
};

const countCompletedToasts = async () =>
    (await driver.findElements({ css: '[data-testid="lesson-completed-toast"]' })).length;

// チャレンジを開いて、ヒントを最後まで進め、「プログラムを入れる」で code を入れる
const openChallengeAndInsertCode = async (challengeId, { hintCount, firstTarget, hatOpcode, beforeInsert }) => {
    await loadUri(`${uri}?no_beforeunload=1`);
    // 授業のパソコンの大きさ。既定の幅ではステージが画面の外にはみ出してネコを押せない
    await driver.manage().window().setRect({ width: 1300, height: 600 });
    await waitForLoadingFinished();
    await findByXpath(byTestId('menu-bar-lessons'));
    await clickByTestId('menu-bar-lessons');
    await findByXpath(byTestId(`lessons-library-challenge-${challengeId}`));
    await clickByTestId(`lessons-library-challenge-${challengeId}`);
    await findByXpath(byTestId('lesson-task-bar'));
    await driver.sleep(1000);

    await openHint();
    await findByXpath(byTestId('lesson-hint'));
    expect(await textByTestId('lesson-hint-position')).toBe(`Hint 1 of ${hintCount}`);
    expect(
        await driver.executeScript(
            `return document.querySelector('[data-testid="lesson-hint"]').getAttribute('data-target')`,
        ),
    ).toBe(firstTarget);

    if (beforeInsert) {
        await clickByTestId('lesson-hint-close');
        await beforeInsert();
        await openHint();
        await findByXpath(byTestId('lesson-hint'));
    }
    for (let i = 1; i < hintCount; i++) await clickByTestId('lesson-hint-next');
    expect(await textByTestId('lesson-hint-position')).toBe(`Hint ${hintCount} of ${hintCount}`);
    await confirmInsertCode();
    await driver.wait(
        async () => (await editingTargetOpcodes()).includes(hatOpcode),
        20000,
        'the program was not inserted',
    );
    await driver.sleep(500);
    expect(await countCompletedToasts()).toBe(0);
};

describe('Smalruby Lessons: lesson 1 challenges 5-8', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('5 もし〜なら: the line changes when the mouse touches the cat and leaves it', async () => {
        await openChallengeAndInsertCode('blocks-l1-if', {
            hintCount: 9,
            firstTarget: 'palette',
            hatOpcode: 'event_whenflagclicked',
        });
        expect(await editingTargetOpcodes()).toEqual([
            'control_forever',
            'control_if_else',
            'event_whenflagclicked',
            'looks_say',
            'looks_say',
            'sensing_touchingobject',
        ]);

        // マウスをネコからはなしたまま旗 →「さわってみて」だけでは「できた」にならない
        await moveMouseOnStage(-150, -100);
        await clickGreenFlag();
        await driver.sleep(1500);
        expect(await countCompletedToasts()).toBe(0);

        // ネコに重ねる →「くすぐったい！」も出たので「できた」
        await moveMouseOnStage(0, 0);
        expect(await waitForCompletedToast()).toBe('blocks-l1-if');
        await driver.executeScript('window.smalruby.vm.stopAll();');
    });

    test('6 聞いて答えよう: clicking the cat, typing a name, and the answer and the seconds are said', async () => {
        await openChallengeAndInsertCode('blocks-l1-ask-answer', {
            hintCount: 11,
            firstTarget: 'palette',
            hatOpcode: 'event_whenthisspriteclicked',
        });
        expect(await editingTargetOpcodes()).toEqual(
            expect.arrayContaining([
                'event_whenthisspriteclicked',
                'operator_join',
                'sensing_answer',
                'sensing_askandwait',
                'sensing_resettimer',
                'sensing_timer',
            ]),
        );

        await driver.executeScript(`window.__lessonSays = [];
            window.smalruby.vm.runtime.on('SAY', (target, type, text) => { if (text) window.__lessonSays.push(String(text)); });`);
        await clickCat();
        await answerQuestion('たろう');
        // 秒数（2 秒）→ 答え（2 秒）を言ったら「できた」
        expect(await waitForCompletedToast()).toBe('blocks-l1-ask-answer');
        // 言った文字（スプライトの「聞いて待つ」は質問も吹き出しで言う）: 質問・「<小数の秒数> seconds」・名前。
        // UI は en なので、code も en の課題の文言（"What's your name?" / " seconds"）。秒数は四捨五入しない
        const says = await driver.executeScript('return window.__lessonSays;');
        expect([says[0], says[2]]).toEqual(["What's your name?", 'たろう']);
        expect(says[1]).toMatch(/^\d+(\.\d+)? seconds$/);
    });

    test('7 クイズを作ろう: 7 says Correct, another number says Wrong (the en code), then it is done', async () => {
        await openChallengeAndInsertCode('blocks-l1-quiz', {
            hintCount: 10,
            firstTarget: 'palette',
            hatOpcode: 'event_whenthisspriteclicked',
        });

        await clickCat();
        await answerQuestion('7');
        // 「Correct」（正解）だけでは「できた」にならない
        await driver.sleep(2500);
        expect(await countCompletedToasts()).toBe(0);

        await clickCat();
        await answerQuestion('5');
        expect(await waitForCompletedToast()).toBe('blocks-l1-quiz');
    });

    test('8 数えよう: a variable made with "Make a Variable", the flag, and 3 clicks on the cat', async () => {
        await openChallengeAndInsertCode('blocks-l1-count', {
            hintCount: 9,
            firstTarget: 'palette',
            hatOpcode: 'event_whenthisspriteclicked',
            // ヒント 1 のとおり「変数を作る」で「count」を作る（en の名前。既定 = すべてのスプライト用）
            beforeInsert: async () => {
                await clickBlocksCategory('Variables');
                await clickText('Make a Variable');
                const input = await findByXpath("//input[@name='New variable name:']");
                await input.sendKeys('count');
                await clickButton('OK');
                await driver.sleep(500);
            },
        });

        // Ruby の `$count` は「変数を作る」で作ったステージの変数と同じもの（2 つにならない）
        const variables = await driver.executeScript(`
            return window.smalruby.vm.runtime.targets
                .filter(t => t.isOriginal)
                .flatMap(t => Object.values(t.variables)
                    .filter(v => v.name === 'count')
                    .map(v => ({ isStage: t.isStage, type: v.type })));
        `);
        expect(variables).toEqual([{ isStage: true, type: '' }]);

        await clickGreenFlag();
        await driver.sleep(500);
        await clickCat();
        await driver.sleep(300);
        await clickCat();
        await driver.sleep(300);
        expect(await countCompletedToasts()).toBe(0);
        await clickCat();
        expect(await waitForCompletedToast()).toBe('blocks-l1-count');
        const count = await driver.executeScript(`
            const stage = window.smalruby.vm.runtime.getTargetForStage();
            return stage.lookupVariableByNameAndType('count', '').value;
        `);
        expect(Number(count)).toBe(3);
    });
});
