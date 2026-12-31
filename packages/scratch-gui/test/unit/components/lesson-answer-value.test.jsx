/* eslint-env jest */
// 「途中の値」の問い: その行が何回めかに終わった直後の、変数の値を答える。問題のデータだけで動く。
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider, createIntl } from 'react-intl';
import KINDS from '../../../src/components/lesson-answer/answer-kinds.jsx';
import { nextStepAtLine } from '../../../src/lib/lessons/answer-problems/follow-steps';
import { lines } from '../../../src/lib/lessons/answer-problems/lines';
import { NESTED_LOOPS } from '../../../src/lib/lessons/answer-problems/nested-loops';
import { TIME_MODEL } from '../../../src/lib/lessons/answer-problems/time-model';
import { en, ja, jaHira } from '../../../src/lib/lessons/lessons.locale';
import { problemsOf } from '../../helpers/answer-problem-checks';
import '../../helpers/performance-marks';

const TABLE = {
    id: 'v-table',
    kind: 'table',
    src: lines('x = 0', 'i を 1 から 3 まで 1 ずつ増やしながら繰り返す:', '    x = x + 2', '    x = x * 2'),
    probe: { line: 4, cols: ['i', 'x'] },
    given: [
        [1, 1],
        [1, 0],
        [1, 0],
    ],
};
const STEP = {
    id: 'v-count',
    kind: 'count',
    srcOf: 'v-table',
    showTable: 'v-table',
    questions: [
        { text: '何回', of: 'count', line: 3 },
        { text: '何人', of: 'value', line: 3, time: 2, col: 'x', unit: '人' },
        { text: 'いくつ', of: 'value', line: 4, time: 2, col: 'x', unit: '' },
    ],
};
const COURSE = { id: 'v', lessons: [{ id: 'v-l1', steps: [TABLE, STEP] }] };
const RIGHT = { 0: '3', 1: '6', 2: '12' };
const INTLS = [
    ['ja', ja],
    ['ja', jaHira],
    ['en', en],
].map(([locale, messages]) => createIntl({ locale, messages }));

const { Fields, check, prepare } = KINDS.count;
const checkIn = async (intl, values) => check({ intl, model: await prepare(COURSE, STEP), values });

test('the unit comes from the data: 回 only after a count, and nothing when the unit is empty', async () => {
    const model = await prepare(COURSE, STEP);
    render(
        <IntlProvider locale="ja" messages={ja}>
            <Fields model={model} values={{}} wrongKeys={[]} onChange={() => {}} />
        </IntlProvider>,
    );
    const after = ['0', '1', '2'].map((key) =>
        screen.getByTestId(`lesson-answer-field-${key}`).parentElement.textContent.trim(),
    );
    expect(after).toEqual(['何回 回', '何人 人', 'いくつ']);
});

test('the value just after the line is right; the last value and the value before the line are not', async () => {
    const [intl] = INTLS;
    expect((await checkIn(intl, RIGHT)).kind).toBe('right');
    for (const wrong of ['28', '4', '12']) {
        expect(await checkIn(intl, { ...RIGHT, 1: wrong })).toMatchObject({ kind: 'wrong', keys: ['1'] });
    }
});

// 行番号を押した所では、その行はまだ動いていない。文のとおり［進む］を押すと、答えの値になる
test('the value on the way is one step after the place a line number goes to', async () => {
    const step = TIME_MODEL.lessons[2].steps[1];
    const { fields, questions, record } = await prepare(TIME_MODEL, step);
    const { line, time, col } = questions[1];
    let position = 0;
    for (let i = 0; i < time; i++) position = nextStepAtLine(record.steps, position, line);
    expect(record.steps[position].vars[col]).not.toBe(fields[1].expected);
    expect(record.steps[position + 1].vars[col]).toBe(fields[1].expected);
});

const COUNT_WORDS = '「次に動く」になる回数を数えましょう';
test('a wrong value is told to go on to the place and to read the variable, not to count', async () => {
    const outcomes = await Promise.all(INTLS.map((intl) => checkIn(intl, { ...RIGHT, 1: '28' })));
    expect(outcomes.map(({ title, notes }) => [title, ...notes])).toEqual([
        [
            '2 番めがちがいます',
            '左の「1 行ずつ見る」で、聞かれている所まで進めて、x の値を読みましょう。行番号を押すと、その行が動く直前まで進みます。動いたあとの値は、［進む］で見ます。',
        ],
        [
            '2 ばんめがちがいます',
            'ひだりの「1 ぎょうずつみる」で、きかれているところまですすめて、x のあたいをよみましょう。ぎょうばんごうをおすと、そのぎょうがうごくちょくぜんまですすみます。うごいたあとのあたいは、［すすむ］でみます。',
        ],
        [
            'Not right yet: question 2',
            'With “Follow line by line” on the left, go on to the place the question asks about and read the value of x. Press a line number to stop just before that line runs, then press “Forward” to see the value after it.',
        ],
    ]);
    // 正しい値は出さない
    outcomes.forEach(({ title, notes }) => expect([title, ...notes].join('')).not.toContain('6'));
});

test('a wrong count is told to count, as before; with both wrong, both are told', async () => {
    const [intl] = INTLS;
    const count = await checkIn(intl, { ...RIGHT, 0: '9' });
    expect(count.notes).toHaveLength(1);
    expect(count.notes[0]).toContain(COUNT_WORDS);
    const both = await checkIn(intl, { 0: '9', 1: '9', 2: '9' });
    expect(both.title).toBe('1 番めと 2 番めと 3 番めがちがいます');
    expect(both.notes).toHaveLength(2);
    expect(both.notes[0]).toContain(COUNT_WORDS);
    expect(both.notes[1]).toContain('x の値を読みましょう');
});

const ALL = problemsOf([NESTED_LOOPS, TIME_MODEL]);
const ofKind = (kind) => ALL.filter(([, , step]) => step.kind === kind);

// どの欄をまちがえても、上から何行めかと、はじめから埋まっている列の値だけが出る。生徒が書く列の正しい値は出さない（A3）
test.each(ofKind('table'))(
    '%s: a wrong cell is told by its row and the filled columns only',
    async (_id, course, step) => {
        const [intl] = INTLS;
        const model = await KINDS.table.prepare(course, step);
        const { fields, table } = model;
        const right = Object.fromEntries(fields.map(({ key, expected }) => [key, String(expected)]));
        expect(KINDS.table.check({ intl, model, values: right }).kind).toBe('right');
        fields.forEach(({ key, row, col }, i) => {
            const { keys, notes, title } = KINDS.table.check({ intl, model, values: { ...right, [key]: '9999' } });
            expect(keys).toEqual([key]);
            expect(title).toBe(`上から ${row + 1} 行めの「${table.names[col]}」で、初めてずれました`);
            const filled = table.names
                .map((name, c) => (table.given[row][c] ? `「${name}」が ${table.rows[row][c]} の行です。` : ''))
                .join('');
            const before = i === 0 ? '' : 'その前までは合っています。';
            expect(notes[0]).toBe(`${filled}書いた答えは 9999 です。${before}`);
        });
    },
);

// 続きのチャレンジでは、正しく埋まった表が、問いと同じ欄に出る（A6）
test.each(ofKind('count'))('%s shows the filled table with the questions', async (_id, course, step) => {
    const model = await prepare(course, step);
    const table = course.lessons.flatMap(({ steps }) => steps).find(({ id }) => id === step.showTable);
    expect(model.filledTable.rows).toHaveLength(table.given.length);
    expect(model.fields).toHaveLength(step.questions.length);
});
