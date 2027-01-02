// 問題のデータの形。この 19 問に無い形（文字の値・7 列・添字が 0 から）でも使える。
import { checkEdit } from '../../../../../src/lib/lessons/answer-problems/edit-judge';
import {
    ANSWER_RESULTS,
    judgeFields,
    tableFields,
} from '../../../../../src/lib/lessons/answer-problems/judge-answers';
import { judgeBlanks } from '../../../../../src/lib/lessons/answer-problems/judge-blanks';
import { limitsOf } from '../../../../../src/lib/lessons/answer-problems/lesson-limits';
import {
    countAnswers,
    fillBlanks,
    goalOf,
    sourceOf,
    tableOf,
} from '../../../../../src/lib/lessons/answer-problems/problem-program';
import { validateProblemCourse } from '../../../../../src/lib/lessons/answer-problems/problem-shape';
import '../../../../helpers/performance-marks';

const text = { title: 't', task: 'k', text: ['x'], note: 'n' };
const table = {
    id: 'w-table',
    kind: 'table',
    ...text,
    src: 'Iro = ["赤", "青"]\nmae = "なし"\ni を 0 から 1 まで 1 ずつ増やしながら繰り返す:\n    ima = Iro[i]\n    mae = ima',
    probe: { line: 5, cols: ['i', 'Iro[i]', 'Iro[0]', 'Iro[1]', 'ima', 'mae', 'i + 1'] },
    given: [
        [1, 0, 1, 1, 0, 0, 1],
        [1, 0, 1, 1, 0, 0, 1],
    ],
};
const count = {
    id: 'w-count',
    kind: 'count',
    ...text,
    srcOf: 'w-table',
    showTable: 'w-table',
    questions: [{ text: 'q', of: 'count', line: 4 }],
};
const VALUE = { text: 'q', of: 'value', line: 4, time: 1, col: 'ima', unit: '色' };
const value = { ...count, id: 'w-value', questions: [VALUE] };
const blank = {
    id: 'w-blank',
    kind: 'blank',
    ...text,
    src: 'x = 【ア】\n表示する(x + 【ア】)',
    blanks: { ア: ['1', '2'] },
    key: { ア: '2' },
    why: { ア: { 1: '1 は小さすぎます。' } },
};
const edit = {
    id: 'w-edit',
    kind: 'edit',
    ...text,
    src: 'x = 3',
    answer: 'x = 3\n表示する(x)',
    alt: [['x = 3', 'x = 4']],
    hints: ['書きかえる問題です。', 'b', 'c'],
};
const limits = { tabs: ['japanese'], commandList: false };
const courseOf = (...steps) => ({
    id: 'w',
    title: 't',
    about: 'a',
    limits,
    lessons: [{ id: 'w-l1', title: 't', steps }],
});
const course = courseOf(table, count, blank, edit);

describe('the common shape', () => {
    test('takes tables of any size, with values that are not numbers', async () => {
        expect(await validateProblemCourse(course)).toEqual([]);
        expect(await tableOf(course, table)).toMatchObject({
            names: table.probe.cols,
            given: table.given,
            rows: [
                [0, '赤', '赤', '青', '赤', '赤', 1],
                [1, '青', '赤', '青', '青', '青', 2],
            ],
        });
        expect((await tableOf(course, count)).rows).toHaveLength(2);
        expect(await tableOf(course, blank)).toBeNull();
    });

    test('judges a table of seven columns with texts, and a blank of one', async () => {
        const fields = tableFields(await tableOf(course, table));
        const right = Object.fromEntries(fields.map(({ key, expected }) => [key, String(expected)]));
        expect(fields.map(({ key }) => key)).toEqual(['0-1', '0-4', '0-5', '1-1', '1-4', '1-5']);
        expect(judgeFields(fields, right)).toEqual({ kind: ANSWER_RESULTS.RIGHT });
        expect(judgeFields(fields, { ...right, '1-4': '赤' })).toEqual({ kind: ANSWER_RESULTS.WRONG, keys: ['1-4'] });
        expect(await judgeBlanks(course, blank, { ア: '1' })).toMatchObject({
            kind: ANSWER_RESULTS.WRONG,
            wrongCount: 1,
            reasons: ['1 は小さすぎます。'],
            rows: [{ now: '2', goal: '4', same: false }],
        });
    });

    test('gives the answers of each kind', async () => {
        expect(await countAnswers(course, count)).toEqual([2]);
        expect(await goalOf(course, blank)).toEqual(['4']);
        expect(await goalOf(course, edit)).toEqual(['3']);
        expect((await checkEdit(course, edit, edit.answer)).ok).toBe(true);
    });

    test('writes no promise for indexes from 0', () => {
        expect(sourceOf(course, 'x = 1')).toBe('x = 1');
    });

    test('a choice goes into every blank of its name, and a blank not chosen stays', () => {
        expect(fillBlanks('【ア】 + 【イ】 + 【ア】', { ア: '1' })).toBe('1 + 【イ】 + 1');
    });
});

describe('validateProblemCourse tells what is wrong, with the id of the problem', () => {
    const without = (step, key) => {
        const copy = { ...step };
        delete copy[key];
        return copy;
    };
    test.each([
        ['an unknown kind', { ...table, kind: 'quiz' }, 'kind'],
        ['no task', { ...table, task: '' }, 'task'],
        ['no text', { ...table, text: [] }, 'text'],
        ['no program', without(table, 'src'), 'src'],
        ['a program that stops', { ...table, src: 'x = 1 / 0' }, 'src'],
        ['no probe', without(table, 'probe'), 'probe'],
        ['a probe line that is never reached', { ...table, probe: { line: 99, cols: ['i'] } }, 'given'],
        [
            'a column that stops the program',
            { ...table, probe: { line: 5, cols: ['i', 'Iro[i + 1]'] }, given: [[1, 0]] },
            'probe',
        ],
        ['given with fewer rows than the table', { ...table, given: [table.given[0]] }, 'given'],
        ['given with fewer columns', { ...table, given: [[1], [0]] }, 'given'],
        ['given with nothing to write', { ...table, given: table.given.map((r) => r.map(() => 1)) }, 'given'],
        ['names for other columns', { ...table, names: ['i'] }, 'names'],
        ['the table of no problem', { ...blank, showTable: 'nothing' }, 'showTable'],
        ['the text says 表 with no table', { ...blank, text: ['表を見ましょう。'] }, 'showTable'],
        ['the text says 表 in another way', { ...blank, text: ['上の表と同じです。'] }, 'showTable'],
        [
            'a hint says 表 with no table',
            { ...edit, hints: ['書きかえる問題です。', '表に書きます。', 'c'] },
            'showTable',
        ],
        ['a count with no questions', { ...count, questions: [] }, 'questions'],
        ['a count with no table', without(count, 'showTable'), 'showTable'],
        [
            'a question about a line that never runs',
            { ...count, questions: [{ text: 'q', of: 'count', line: 9 }] },
            'questions',
        ],
        [
            'a question about something else',
            { ...count, questions: [{ text: 'q', of: 'steps', line: 4 }] },
            'questions',
        ],
        ['a value with no time', { ...value, questions: [without(VALUE, 'time')] }, 'questions'],
        ['a value with no column', { ...value, questions: [without(VALUE, 'col')] }, 'questions'],
        ['a value with no unit', { ...value, questions: [without(VALUE, 'unit')] }, 'questions'],
        ['a value at a time that never comes', { ...value, questions: [{ ...VALUE, time: 3 }] }, 'questions'],
        ['a value of a column that stops', { ...value, questions: [{ ...VALUE, col: 'Iro[9]' }] }, 'questions'],
        [
            'a value which is the same as the last one',
            { ...value, questions: [{ ...VALUE, time: 2 }] },
            'questions に、最後の値と同じ',
        ],
        // 式では、最後の値と同じかを確かめられない
        ['a value of an expression', { ...value, questions: [{ ...VALUE, col: 'Iro[1]' }] }, 'questions の col'],
        ['a value of an array', { ...value, questions: [{ ...VALUE, col: 'Iro' }] }, 'questions の col'],
        ['a blank with no choices', { ...blank, blanks: {}, key: {} }, 'blanks'],
        ['a key that is not a choice', { ...blank, key: { ア: '3' } }, 'key'],
        ['the same choice twice', { ...blank, blanks: { ア: ['2', '2'] } }, 'blanks'],
        ['a reason for no choice', { ...blank, why: { ア: { 9: 'x' } } }, 'why'],
        ['no answer', without(edit, 'answer'), 'answer'],
        ['no other numbers', { ...edit, alt: [] }, 'alt'],
        ['other numbers not in the program', { ...edit, alt: [['x = 9', 'x = 4']] }, 'alt'],
        ['two hints', { ...edit, hints: ['書きかえる問題です。', 'b'] }, 'hints'],
        ['a first hint that does not say to write', { ...edit, hints: ['a', 'b', 'c'] }, 'hints'],
        ['a trap not in the program', { ...edit, traps: [['zzz', 'x']] }, 'traps'],
        ['no note', { ...edit, note: '' }, 'note'],
    ])('%s', async (_name, step, field) => {
        // 表の問題は、ほかの問題から指されているので、いつもはじめに置く
        const steps = step.id === table.id ? [step] : [table, step];
        const problems = await validateProblemCourse(courseOf(...steps));
        expect(problems.some((problem) => problem.startsWith(`${step.id}: ${field}`))).toBe(true);
    });

    test('a value on the way, which may be a text and may have no unit', async () => {
        expect(await countAnswers(courseOf(table, value), value)).toEqual(['赤']);
        const plain = { ...value, questions: [{ ...VALUE, unit: '' }, ...count.questions] };
        expect(await validateProblemCourse(courseOf(table, plain))).toEqual([]);
        expect(await countAnswers(courseOf(table, plain), plain)).toEqual(['赤', 2]);
    });

    test('表示 and 代表 are not a table', async () => {
        const step = { ...blank, text: ['「2」と表示します。代表の値を表します。'] };
        expect(await validateProblemCourse(courseOf(step))).toEqual([]);
    });

    test('the same id twice', async () => {
        expect(await validateProblemCourse(courseOf(table, table))).toContain('w-table: id が 2 つあります');
    });
});

describe('what can be used during a lesson (limits)', () => {
    const problemsOf = (step) => validateProblemCourse(courseOf({ ...table, ...step }));
    const TABS =
        'w-table: limits.tabs に、使えるタブ（code・costumes・sounds・ruby・japanese）が要ります。japanese は必ず入れます';

    test.each([
        ['the limits of the course', {}, []],
        ['a problem with more tabs', { limits: { tabs: ['japanese', 'ruby'] } }, []],
        ['without the Japanese tab, where the program is', { limits: { tabs: ['ruby'] } }, [TABS]],
        ['a tab which does not exist', { limits: { tabs: ['japanese', 'block'] } }, [TABS]],
        [
            'the command list not told',
            { limits: { commandList: null } },
            ['w-table: limits.commandList に、命令一覧を開けるか（true / false）が要ります'],
        ],
    ])('%s', async (_name, step, problems) => {
        expect(await problemsOf(step)).toEqual(problems);
    });

    test('a problem changes only what it writes', () => {
        expect(limitsOf({ limits }, { limits: { commandList: true } })).toEqual({
            tabs: ['japanese'],
            commandList: true,
        });
    });
});

// 右の列に足す図や道具（components/lesson-answer/answer-panels.jsx）
test.each([
    ['named panels', [{ kind: 'other', unit: '分' }], []],
    ['a panel without its name', [{ unit: '分' }], ['w-table: panels に、右の列に足すものの名前（kind）が要ります']],
])('the panels of the right column: %s', async (_, panels, problems) => {
    expect(await validateProblemCourse(courseOf({ ...table, panels }))).toEqual(problems);
});

describe('the figure of the bands of time', () => {
    const bands = { kind: 'timeBands', name: 0, mark: 2, from: 3, to: 6, markWord: '来た' };
    const COLUMNS =
        'panels の timeBands に、いっしょに見せる表の列の番号（name・mark・from・to）と、markWord が要ります';

    test.each([
        ['under its table', { ...table, panels: [bands] }, []],
        ['under the table it shows', { ...count, panels: [bands] }, []],
        ['without a column', { ...table, panels: [{ ...bands, to: null }] }, [`w-table: ${COLUMNS}`]],
        ['of a column the table has not', { ...table, panels: [{ ...bands, to: 7 }] }, [`w-table: ${COLUMNS}`]],
        ['without its word', { ...table, panels: [{ ...bands, markWord: '' }] }, [`w-table: ${COLUMNS}`]],
        ['without a table', { ...edit, panels: [bands] }, [`w-edit: ${COLUMNS}`]],
    ])('%s', async (_, step, problems) => {
        const steps = step.kind === 'table' ? [step] : [table, step];
        expect(await validateProblemCourse(courseOf(...steps))).toEqual(problems);
    });

    test('a table without its columns is told, not thrown', async () => {
        const broken = { ...table, probe: { line: table.probe.line }, panels: [bands] };
        expect(await validateProblemCourse(courseOf(broken))).toEqual([
            `w-table: ${COLUMNS}`,
            'w-table: probe に、行の番号（line）と列の式（cols）が要ります',
        ]);
    });
});

// 1 つの問に、表か空欄と、問いをいっしょに出す形（コース「通し練習」）
describe('a table or blanks asked together with questions', () => {
    const LAST = { key: 'イ', text: 'q', of: 'last', col: 'x', unit: '人' };
    const PICK = { key: 'ウ', text: 'q', of: 'written', answer: 'a', options: ['a', 'b'] };
    const first = { ...blank, questions: [LAST], points: { ア: 2, イ: 3 } };
    const traced = {
        ...table,
        id: 'w-traced',
        src: '# 題材の文',
        probeOf: 'w-blank',
        probe: { line: 2, cols: ['x', 'x + 1'] },
        given: [[1, 0]],
        labels: ['ア'],
        questions: [{ ...PICK, key: 'イ', answer: 3, options: null, unit: '人' }, PICK],
        points: { ア: 1, イ: 1, ウ: 1 },
    };
    const next = {
        ...blank,
        id: 'w-next',
        src: 'x = 【ア】\ny = 【エ】\n表示する(x + 【ア】 + y)',
        blanks: { ...blank.blanks, エ: ['3', '4'] },
        key: { ...blank.key, エ: '4' },
        carried: { from: 'w-blank', names: ['ア'] },
        points: { エ: 1 },
    };
    const problemsOf = (step) => validateProblemCourse(courseOf(...(step.id === first.id ? [step] : [first, step])));

    test.each([
        ['blanks', first],
        ['a table traced from the blanks', traced],
        ['blanks carried from before', next],
    ])('%s: nothing is wrong', async (_name, step) => {
        expect(await problemsOf(step)).toEqual([]);
    });

    test.each([
        ['the same name twice', { ...first, questions: [{ ...LAST, key: 'ア' }], points: null }, 'labels・blanks'],
        ['a field without its points', { ...first, points: { ア: 2 } }, 'points'],
        ['points of no field', { ...first, points: { ア: 2, イ: 3, エ: 1 } }, 'points'],
        ['points of 0', { ...first, points: { ア: 2, イ: 0 } }, 'points'],
        ['points of a carried blank', { ...next, points: { ア: 1, エ: 1 } }, 'points'],
        ['a question without its name', { ...first, questions: [{ ...LAST, key: '' }], points: null }, 'questions'],
        ['a question of another kind', { ...first, questions: [{ ...LAST, of: 'count' }] }, 'questions'],
        ['a question without its unit', { ...first, questions: [{ ...LAST, unit: undefined }] }, 'questions'],
        [
            'a written answer that is no number',
            { ...traced, questions: [traced.questions[0], { ...PICK, options: null }] },
            'questions',
        ],
        [
            'an answer which cannot be chosen',
            { ...traced, questions: [traced.questions[0], { ...PICK, answer: 'c' }] },
            'questions',
        ],
        ['a question about no variable', { ...first, questions: [{ ...LAST, col: 'z' }] }, 'questions の col'],
        ['a question about the end of no program', { ...traced, questions: [LAST, PICK] }, 'questions の col'],
        ['the table of no blanks', { ...traced, probeOf: 'w-table' }, 'probeOf'],
        ['a traced table that shows a program', { ...traced, src: 'x = 1' }, 'src'],
        ['names for other fields', { ...traced, labels: ['ア', 'エ'] }, 'labels の数'],
        ['carried from nowhere', { ...next, carried: { from: 'nothing', names: ['ア'] } }, 'carried'],
        ['carried with another key', { ...next, key: { ア: '1', エ: '4' } }, 'carried'],
        ['carried with other choices', { ...next, blanks: { ア: ['2', '9'], エ: ['3', '4'] } }, 'carried'],
    ])('%s', async (_name, step, field) => {
        const problems = await problemsOf(step);
        expect(problems.filter((problem) => problem.startsWith(`${step.id}: ${field}`))).toHaveLength(1);
    });
});

describe('a course with the practice (通し練習)', () => {
    const practice = { minutes: 15, about: 'a' };
    const scored = { ...blank, points: { ア: 1 }, similar: 'trace-table-l1' };
    const check = (step, settings = practice) =>
        validateProblemCourse({
            id: 'w',
            title: 't',
            about: 'a',
            limits,
            settings: { indexBase: 1 },
            practice: settings,
            lessons: [{ id: 'w-l1', title: 't', steps: [step] }],
        });

    test('needs the points, a lesson of the same form and no hints', async () => {
        expect(await check(scored)).toEqual([]);
        expect(await check(blank)).toEqual(['w-blank: practice のコースでは、points と similar が要ります']);
        expect(await check({ ...scored, hints: ['a'] })).toEqual([
            'w-blank: practice のコースでは、hints を書きません',
        ]);
    });

    test('a round is compared only with an earlier round of the course', async () => {
        const course = (first, second) =>
            validateProblemCourse({
                id: 'w',
                title: 't',
                about: 'a',
                limits,
                settings: { indexBase: 1 },
                practice,
                lessons: [
                    { id: 'w-l1', title: 't', steps: [scored], ...first },
                    { id: 'w-l2', title: 't', steps: [{ ...scored, id: 'w-blank2' }], ...second },
                ],
            });
        expect(await course({}, { compareWith: 'w-l1' })).toEqual([]);
        expect(await course({ compareWith: 'w-l2' }, {})).toEqual([
            'w-l1: compareWith は、同じコースの前のレッスンにします',
        ]);
    });

    test('needs the minutes and a word about it', async () => {
        expect(await check(scored, { minutes: 0, about: 'a' })).toEqual([
            'w: practice に、めやすの分（minutes）と、ひとこと（about）が要ります',
        ]);
    });
});
