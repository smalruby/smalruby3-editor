// 通し練習（docs/lessons/answer-problems.md の「通し練習」）の確かめが共有する、3 回分の正しい答えと、計って解く操作。
// verify-lesson-practice.mjs・verify-lesson-practice-finish.mjs・verify-lesson-answer-class.mjs が使う。

// 表は左上から順。問 3 の、引き継いだ空欄は書かない
export const ANSWERS = {
    1: {
        table: ['8', '2', '2', '8', '3', '3', '5'],
        blank: { ク: 'notta + Ninzu[i] > teiin', ケ: 'notta = 0', コ: 'Ninzu[i]' },
        extend: { サ: 'teiin * kai - goukei', シ: 'aki < saishou', ス: 'teiin' },
        last: '10',
        why: '回数は同じで、1 回に乗れる人数だけが増えるから',
    },
    2: {
        table: ['4', '6', '6', '4', '3', '7', '2'],
        blank: { ク: 'Kashi[i]', ケ: 'Dai[sukunai]', コ: 's' },
        extend: { サ: 'Dai[s] < Saitei[s]', シ: 'Saitei[s] = Dai[s]', ス: 'Saitei[s]' },
        last: '17',
        why: '2',
    },
    3: {
        table: ['9', '2', '4', '9', '3', '2', '3'],
        blank: { ク: 'yonda + Peiji[i] > jougen', ケ: 'hi = hi + 1', コ: 'yonda + Peiji[i]' },
        extend: { サ: 'jougen * hi - zenbu', シ: 'chiisai', ス: 'chiisai = amari' },
        last: '14',
        why: '読み終えるまでの日数が、1 日減るから',
    },
};

export const byId = (name) => `[data-testid="${name}"]`;
export const practiceId = (name) => byId(`lesson-practice-${name}`);
export const problemsOf = (round) => ['table', 'blank', 'extend'].map((kind) => `full-practice-l${round}-${kind}`);

/**
 * 欄を 1 つ埋める。問いの欄は、数を書くものと、選ぶものがある。
 * @param {object} field - 欄（Playwright の locator）。
 * @param {string} value - 答え。
 */
export const fillField = async (field, value) => {
    if ((await field.evaluate(({ tagName }) => tagName)) === 'SELECT') await field.selectOption(value);
    else await field.fill(value);
};

/**
 * いま開いている問に、答えを入れる（計っているあいだ・答えを見ながら・見直しの、どれでも同じ）。
 * @param {object} page - 画面。
 * @param {number} number - 問の番号（1 から）。
 * @param {object} key - ANSWERS の 1 回分（まちがいを入れるときは、替えたもの）。
 */
export const fillQuestion = async (page, number, key) => {
    const panel = page.locator(`${practiceId('panel')}, ${byId('lesson-answer-panel')}`);
    await panel.first().waitFor();
    if (number === 1) {
        await panel.locator('[data-field]').first().waitFor();
        for (const [index, value] of key.table.entries()) await panel.locator('[data-field]').nth(index).fill(value);
        return;
    }
    for (const [name, value] of Object.entries(number === 2 ? key.blank : key.extend)) {
        await page.locator(byId(`lesson-answer-blank-${name}`)).first().selectOption(value);
    }
    if (number === 3) {
        await fillField(panel.locator('[data-field]').nth(0), key.last);
        await fillField(panel.locator('[data-field]').nth(1), key.why);
    }
};

/**
 * 計っているあいだに、ほかの問へ移る。
 * @param {object} page - 画面。
 * @param {number} number - 問の番号（1 から）。
 */
export const goToQuestion = async (page, number) => {
    await page.click(practiceId(`question-${number}`));
    await page.waitForSelector(`${practiceId(`question-${number}`)}[aria-current="step"]`);
    await page.waitForSelector(number === 1 ? `${practiceId('panel')} input[data-field]` : byId('lesson-answer-blank-ク'));
    await page.waitForTimeout(300);
};

/**
 * 選ぶ所から、計って最後まで解く。結果が出たら終わる。
 * @param {object} page - 画面。
 * @param {object} key - 入れる答え。無ければ、全部空のまま終える。
 * @param {function(number): Promise<void>} [look] - 問ごとに、答えを入れたあとにすること。
 */
export const solveTimed = async (page, key, look = async () => {}) => {
    await page.click(practiceId('timed'));
    for (const number of [1, 2, 3]) {
        if (number > 1) await goToQuestion(page, number);
        if (key) await fillQuestion(page, number, key);
        await look(number);
    }
    await page.click(practiceId('finish'));
    if (!key) {
        await page.waitForSelector(practiceId('notice'));
        await page.waitForTimeout(1100);
        await page.click(practiceId('finish'));
    }
    await page.waitForSelector(practiceId('result'));
};
