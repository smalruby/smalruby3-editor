// 書きかえが、ほかの数にすると合わなくなったときの文（docs/lessons/README.md の「書きかえの判定」）。
import { createIntl } from 'react-intl';
import { answerMessage } from '../../../src/components/lesson-answer/answer-messages';
import { describeEdit } from '../../../src/components/lesson-answer/program-kinds';
import { ARRAY_INDEX } from '../../../src/lib/lessons/answer-problems/array-index';
import { EDIT_REASONS, checkEdit, replaceNumbers } from '../../../src/lib/lessons/answer-problems/edit-judge';
import { lines } from '../../../src/lib/lessons/answer-problems/lines';
import { findStep, goalOf, sourceOf } from '../../../src/lib/lessons/answer-problems/problem-program';
import { runProgram } from '../../../src/lib/lessons/answer-problems/run-program';
import { TRACE_TABLE } from '../../../src/lib/lessons/answer-problems/trace-table';
import { en, ja, jaHira } from '../../../src/lib/lessons/lessons.locale';
import '../../helpers/performance-marks';

const COURSES = [TRACE_TABLE, ARRAY_INDEX];
const EDITS = COURSES.flatMap((course) =>
    course.lessons
        .flatMap((lesson) => lesson.steps)
        .filter((step) => step.kind === 'edit')
        .map((step) => [step.id, course, step]),
);

const translate = (messages = ja, locale = 'ja') => {
    const intl = createIntl({ locale, messages, onError: () => {} });
    return (key, params) => intl.formatMessage(answerMessage(key), params);
};
const notesOf = (judged, t = translate()) => describeEdit(t, judged).notes;

/** 答えの直書き。元の数の行は残す（くり返しと条件の中身は、関係の無い行にする）。 */
const written = async (course, step) => {
    const rows = step.src.split('\n').filter((row) => step.alt.some(([from]) => row.includes(from)));
    const kept = rows.flatMap((row) => (row.endsWith(':') ? [row, '    mizu = 100'] : [row]));
    const first = rows.some((row) => row.includes('mizu')) ? ['mizu = 0'] : [];
    return lines(...first, ...kept, ...(await goalOf(course, step)).map((text) => `表示する("${text}")`));
};

/** まちがいの例と答えの直書きのうち、ほかの数で合わなくなるもの。 */
const brokenOf = async (course, step) => {
    const programs = [
        ...(step.traps || []).flatMap(([from, to]) =>
            [step.answer, step.src]
                .filter((program) => program.includes(from))
                .map((program) => program.replace(from, to)),
        ),
        await written(course, step),
    ];
    const broken = [];
    for (const program of programs) {
        const judged = await checkEdit(course, step, program);
        if (judged.reason === EDIT_REASONS.OTHER_NUMBERS) broken.push([program, judged]);
    }
    return broken;
};

// まちがいごとの `[変えた所, 何行めか（1 行だけの表示なら null）, いまの表示, めざす表示]`。並びは `brokenOf` と同じ
const EXPECTED = {
    'trace-table-l1-edit': [['i を 1 から 7 まで', 6, null, '合計210円']],
    'trace-table-l2-edit': [
        ['i を 1 から 3 まで', null, '600円', '800円'],
        ['i を 1 から 1 まで', null, '400円', '300円'],
        ['i を 1 から 3 まで', null, '1200円', '800円'],
    ],
    'trace-table-l3-edit': [
        ['mizu < 90', 2, '2回抜いた', '3回抜いた'],
        ['mizu < 90', 2, '5回抜いた', '3回抜いた'],
        ['mizu < 90', 1, '7分', '9分'],
    ],
    'array-index-l1-edit': [
        ['Kion = [24, 27, 23, 25, 22]', null, '4日めの25度', '2日めの27度'],
        ['Kion = [24, 27, 23, 25, 22]', null, '4日めの25度', '2日めの27度'],
        ['Kion = [24, 27, 23, 25, 22]', null, '4日めの25度', '2日めの27度'],
        ['Kion = [29, 24, 28, 29, 27]', null, '5日めの27度', '4日めの29度'],
        ['Kion = [29, 24, 28, 29, 27]', null, '5日めの27度', '4日めの29度'],
        ['Kion = [30, 21, 25, 22, 28]', null, '5日めの28度', '1日めの30度'],
        ['Kion = [30, 21, 30, 22, 30]', null, '3日めの30度', '5日めの30度'],
        ['Kion = [30, 21, 30, 22, 30]', null, '1日めの30度', '5日めの30度'],
        ['Kion = [29, 24, 28, 29, 27]', null, '5日めの27度', '4日めの29度'],
        ['Kion = [30, 21, 30, 22, 30]', null, '4日めの27度', '5日めの30度'],
    ],
    'array-index-l2-edit': [
        ['Hosu = [1, 2, 3, 4, 5]', null, '3回増えた', '4回増えた'],
        ['Hosu = [9, 8, 8, 3, 4]', null, '2回増えた', '1回増えた'],
        ['Hosu = [1, 2, 3, 4, 5]', null, '2回増えた', '4回増えた'],
    ],
    'array-index-l3-edit': [['Chumon = [4, 4, 3, 1, 3, 4, 3]', null, '売り上げ3000円', '売り上げ3700円']],
};
const ADVICE = '数を直接書いていないか、決まりどおりに計算しているかを見ましょう。';

describe.each(EDITS)('%s: a program which does not hold with the other numbers', (id, course, step) => {
    let broken = null;
    beforeAll(async () => {
        broken = await brokenOf(course, step);
    });

    test('says what was changed, what is printed and the goal', () => {
        const sentences = EXPECTED[id].map(([change, line, now, goal]) => {
            const place = line === null ? '' : `表示の ${line} 行めが、`;
            const shown = now === null ? '（なし）' : `「${now}」`;
            return `たとえば「${change}」にすると、${place}いまは${shown}、めざすのは「${goal}」です。`;
        });
        expect(broken.map(([, judged]) => notesOf(judged))).toEqual(sentences.map((text) => [text, ADVICE]));
    });

    test('is what the VM prints with those numbers', async () => {
        for (const [i, [program]] of broken.entries()) {
            const [change, line, now, goal] = EXPECTED[id][i];
            const alt = step.alt.find(([, to]) => change.endsWith(to));
            const printed = async (text) =>
                (await runProgram(sourceOf(course, replaceNumbers(text, alt)))).out[(line || 1) - 1];
            expect(replaceNumbers(program, alt)).toContain(change);
            expect([await printed(program), await printed(step.answer)]).toEqual([
                now === null ? undefined : now,
                goal,
            ]);
        }
    });
});

test('a program which stops with the other numbers says the line and why', async () => {
    const step = findStep(ARRAY_INDEX, 'array-index-l2-edit');
    const program = step.answer.replace('fueta = 0', 'fueta = 0\nx = Hosu[Hosu[1]]');
    expect(notesOf(await checkEdit(ARRAY_INDEX, step, program))).toEqual([
        'たとえば「Hosu = [9, 8, 8, 3, 4]」にすると、(03) 行目で止まりました。' +
            '配列「Hosu」の番号が 9 になりました。使える番号は 1 から 5 までです。',
        ADVICE,
    ]);
});

test('the numbers are written in 2 places: all of them were changed', async () => {
    const loop = 'i を 1 から 6 まで 1 ずつ増やしながら繰り返す:';
    const add = (limit) => [loop, `    もし i <= ${limit} ならば:`, '        ryoukin = ryoukin + 200'];
    const program = lines('ryoukin = 0', ...add(2), ...add(4), '表示する(ryoukin, "円")');
    const judged = await checkEdit(TRACE_TABLE, findStep(TRACE_TABLE, 'trace-table-l2-edit'), program);
    const first = (...args) => notesOf(judged, translate(...args))[0];
    expect(first(ja, 'ja')).toBe(
        'たとえば「i を 1 から 3 まで」のように、同じ数を 2 か所とも替えると、いまは「1000円」、めざすのは「800円」です。',
    );
    expect(first(jaHira, 'ja')).toBe(
        'たとえば「i を 1 から 3 まで」のように、おなじかずを 2 かしょともかえると、いまは「1000円」、めざすのは「800円」です。',
    );
    expect(first(en, 'en')).toBe(
        'For example, with 2 places changed like “i を 1 から 3 まで” it prints “1000円”. The goal is “800円”.',
    );
});

test('the other languages say the same', async () => {
    const judged = async (id, course) => (await brokenOf(course, findStep(course, id)))[0][1];
    const oneLine = await judged('trace-table-l2-edit', TRACE_TABLE);
    const manyLines = await judged('trace-table-l1-edit', TRACE_TABLE);
    const first = (...args) => notesOf(...args)[0];
    expect(first(oneLine, translate(jaHira, 'ja'))).toBe(
        'たとえば「i を 1 から 3 まで」にすると、いまは「600円」、めざすのは「800円」です。',
    );
    expect(first(manyLines, translate(jaHira, 'ja'))).toBe(
        'たとえば「i を 1 から 7 まで」にすると、ひょうじの 6 ぎょうめが、いまは（なし）、めざすのは「合計210円」です。',
    );
    expect(first(oneLine, translate(en, 'en'))).toBe(
        'For example, with “i を 1 から 3 まで” it prints “600円”. The goal is “800円”.',
    );
    expect(first(manyLines, translate(en, 'en'))).toBe(
        'For example, with “i を 1 から 7 まで” line 6 of the output is (none). The goal is “合計210円”.',
    );
});
