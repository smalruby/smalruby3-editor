// 問題のデータの検査。どの問題も、答えが 1 つに決まり、画面の判定と合う（A3・A6・A7・A8・A12・A14）。
//
// expected-runs.json は、19 問・空欄の選び方の総当たり・書きかえの数を替えたものの、行の順・表示・止まる行・表の値。
// VM で動かした記録とは別に、構文木から 1 行ずつ計算する道具（いまは無い）で作った。問題のデータを変えたら、手で確かめて直す。
import ANSWER_PANELS from '../../../../../src/components/lesson-answer/answer-panels.jsx';
import { ARRAY_INDEX } from '../../../../../src/lib/lessons/answer-problems/array-index';
import {
    EDIT_REASONS,
    checkEdit,
    planEdit,
    replaceNumbers,
} from '../../../../../src/lib/lessons/answer-problems/edit-judge';
import { ANSWER_RESULTS } from '../../../../../src/lib/lessons/answer-problems/judge-answers';
import { judgeBlanks } from '../../../../../src/lib/lessons/answer-problems/judge-blanks';
import {
    countAnswers,
    fillBlanks,
    findStep,
    goalOf,
    programOf,
    sourceOf,
    tableOf,
} from '../../../../../src/lib/lessons/answer-problems/problem-program';
import { saysTable, validateProblemCourse } from '../../../../../src/lib/lessons/answer-problems/problem-shape';
import { runProgram } from '../../../../../src/lib/lessons/answer-problems/run-program';
import { TRACE_TABLE } from '../../../../../src/lib/lessons/answer-problems/trace-table';
import '../../../../helpers/performance-marks';
import expected from './expected-runs.json';

const COURSES = [TRACE_TABLE, ARRAY_INDEX];
const ALL = COURSES.flatMap((course) =>
    course.lessons.flatMap((lesson) => lesson.steps.map((step) => [step.id, course, step])),
);
const ofKind = (kind) => ALL.filter(([, , step]) => step.kind === kind);

/** 空欄の選び方の総当たり。 */
const allPicks = (blanks) =>
    Object.entries(blanks).reduce(
        (picks, [name, options]) => picks.flatMap((pick) => options.map((option) => ({ ...pick, [name]: option }))),
        [{}],
    );

/** 記録を、期待値の表と同じ形にする。 */
const briefOf = ({ steps, out, error }) => ({
    order: steps
        .map(({ line }) => line)
        .filter((line) => line !== null)
        .join(' '),
    out,
    ...(error ? { stop: error.line } : {}),
});

test('there are 6 lessons and 19 problems', () => {
    expect(COURSES.flatMap((course) => course.lessons)).toHaveLength(6);
    expect(['table', 'count', 'blank', 'edit'].map((kind) => ofKind(kind).length)).toEqual([6, 3, 4, 6]);
});

test.each(COURSES.map((course) => [course.id, course]))('%s has the shape of the problems', async (_id, course) => {
    expect(await validateProblemCourse(course)).toEqual([]);
});

// 名前を書きまちがえると、画面に何も出ない
test('every panel the problems ask for is there', () => {
    const missing = ALL.flatMap(([id, , { panels = [] }]) =>
        panels.filter(({ kind }) => !(kind in ANSWER_PANELS)).map(({ kind }) => `${id}: ${kind}`),
    );
    expect(missing).toEqual([]);
});

describe('the record of the VM: the lines in order, what is shown, and where it stops (A14)', () => {
    test.each([...ofKind('table'), ...ofKind('count')])('%s', async (id, course, step) => {
        expect(briefOf(await runProgram(sourceOf(course, programOf(course, step))))).toEqual(expected.programs[id]);
    });

    test.each(ofKind('edit'))(
        '%s, before and after it is written, also with the other numbers',
        async (id, course, step) => {
            const programs = {
                src: step.src,
                answer: step.answer,
                ...Object.fromEntries(step.alt.map((alt, i) => [`alt${i}`, replaceNumbers(step.answer, alt)])),
            };
            const records = {};
            for (const [name, program] of Object.entries(programs)) {
                records[name] = briefOf(await runProgram(sourceOf(course, program)));
            }
            expect(records).toEqual(expected.edits[id]);
        },
    );
});

/** 吹き出しの行の数。1 行は、全角 20 字（半角 40 字）。 */
const balloonLines = (hint) => Math.ceil(hint.replace(/[^ -~]/g, '..').length / 40);

// 1024×600 で動かしたあと、プログラムが長いこの 3 つでは、3 行以上の吹き出しがプログラムの行か右のボタンにかかる
test.each([
    ['trace-table-l2-edit', '(03)〜(06) 行目'],
    ['array-index-l2-edit', '(03) 行目'],
    ['trace-table-l3-edit', '水を抜く行'],
])('the first hint of %s tells the place to change, in two lines of the balloon', (id, place) => {
    const { hints } = ALL.find(([name]) => name === id)[2];
    expect(hints[0]).toContain(place);
    const lines = hints[0].match(/[^。]+。/g);
    expect(lines).toHaveLength(2);
    lines.forEach((line) => expect(balloonLines(line)).toBe(1));
});

// 書き足した (09) のすぐ下から吹き出しを置くので、1 行に収める
test('the later hints of trace-table-l3-edit are one line, and only the last one tells the line to write', () => {
    const { hints } = ALL.find(([name]) => name === 'trace-table-l3-edit')[2];
    expect(hints.map(balloonLines)).toEqual([2, 1, 1]);
    expect(hints.map((hint) => hint.includes('kaisu = kaisu + 1'))).toEqual([false, false, true]);
});

describe('the tables', () => {
    test.each(ofKind('table'))('%s has its values (A12)', async (id, course, step) => {
        expect((await tableOf(course, step)).rows).toEqual(expected.tables[id]);
    });

    test.each(ofKind('table'))('%s asks for at least one value in each table', async (_id, course, step) => {
        const { rows, given } = await tableOf(course, step);
        expect(given.map((row) => row.length)).toEqual(rows.map((row) => row.length));
        expect(given.flat()).toContain(0);
    });

    test.each(ALL.filter(([, , step]) => saysTable(step)))(
        '%s says 表, and the screen has one (A5)',
        async (_id, course, step) => {
            expect(await tableOf(course, step)).not.toBeNull();
        },
    );

    test.each(ALL.filter(([, , step]) => step.showTable && saysTable(step)))(
        '%s with its table taken off is told (A5)',
        async (id, course, step) => {
            const steps = course.lessons.flatMap((lesson) => lesson.steps);
            const without = steps.map((other) => (other === step ? { ...step, showTable: null } : other));
            const broken = { ...course, lessons: [{ ...course.lessons[0], steps: without }] };
            const problems = await validateProblemCourse(broken);
            expect(problems.some((problem) => problem.startsWith(`${id}: showTable`))).toBe(true);
        },
    );

    test.each(ALL.filter(([, , step]) => step.showTable && step.src))(
        '%s has the same data as the table it shows',
        (_id, course, step) => {
            const firstData = (program) => program.split('\n').find((row) => /= \[/.test(row));
            expect(firstData(step.src)).toBe(firstData(programOf(course, findStep(course, step.showTable))));
        },
    );
});

describe('the counts', () => {
    test.each(ofKind('count'))('%s has a table and whole numbers for its answers', async (_id, course, step) => {
        expect(await tableOf(course, step)).not.toBeNull();
        (await countAnswers(course, step)).forEach((n) => expect(n).toBeGreaterThan(0));
    });

    test('are those of the material', async () => {
        expect(await Promise.all(ofKind('count').map(([, course, step]) => countAnswers(course, step)))).toEqual([
            [5, 1],
            [2, 4],
            [2, 8],
        ]);
    });
});

describe('the blanks', () => {
    test.each(ofKind('blank'))('%s has just one right set of choices (A7)', async (id, course, step) => {
        Object.values(step.blanks).forEach((options) => expect(new Set(options).size).toBe(4));
        const shown = {};
        const right = [];
        for (const pick of allPicks(step.blanks)) {
            const { kind, record } = await judgeBlanks(course, step, pick);
            shown[Object.values(pick).join(' | ')] = record.error ? record.error.line : record.out.join('\n');
            if (kind === ANSWER_RESULTS.RIGHT) right.push(pick);
        }
        expect(right).toEqual([step.key]);
        // 選び方ごとの表示か、止まる行
        expect(shown).toEqual(expected.blanks[id]);
    });

    // 表示だけを見ると、配列の番号の外れるまちがいが、正解と同じ表示になる
    test('a wrong set of choices of array-index-l1-blank which would show the goal is stopped', async () => {
        const [, course, step] = ALL.find(([id]) => id === 'array-index-l1-blank');
        const wrong = { ア: 'Kion[ichiban]', イ: 'Kion[i]', ウ: 'ichiban' };
        const { kind, record } = await judgeBlanks(course, step, wrong);
        expect(kind).toBe(ANSWER_RESULTS.WRONG);
        expect(record.error).toMatchObject({ kind: 'runtime', line: 4 });
    });
});

describe('the programs to write', () => {
    const passes = async (course, step, program) => (await checkEdit(course, step, program)).ok;

    test.each(ofKind('edit'))(
        '%s: the answer is right, the program before is not (A8)',
        async (_id, course, step) => {
            expect(await checkEdit(course, step, step.answer)).toMatchObject({ ok: true, reason: null });
            const before = await checkEdit(course, step, step.src);
            expect(before.ok).toBe(false);
            expect(before.reason).toBe(before.error ? EDIT_REASONS.ERROR : EDIT_REASONS.OUTPUT);
        },
    );

    test.each(ofKind('edit'))('%s: the text says every line of the goal', async (_id, course, step) => {
        (await goalOf(course, step)).forEach((line) => expect(step.text.join('')).toContain(line));
    });

    test.each(ofKind('edit'))('%s: the other numbers change the goal', async (_id, course, step) => {
        const goals = [];
        for (const { answer } of planEdit(course, step, step.answer).runs) {
            goals.push((await runProgram(answer)).out.join('\n'));
        }
        const [goal, ...others] = goals;
        expect(others.length).toBeGreaterThan(0);
        others.forEach((other) => expect(other).not.toBe(goal));
    });

    test.each(ofKind('edit').filter(([, , step]) => step.traps))(
        '%s: the traps are not right',
        async (_id, course, step) => {
            for (const [from, to] of step.traps) {
                // まちがいは、答えを直しそこねた形か、はじめのプログラムをまちがえて直した形
                const wrong = [step.answer, step.src]
                    .filter((program) => program.includes(from))
                    .map((program) => program.replace(from, to));
                expect(wrong.length).toBeGreaterThan(0);
                for (const program of wrong) {
                    expect([program, await passes(course, step, program)]).toEqual([program, false]);
                }
            }
        },
    );

    test.each(ofKind('edit'))('%s: the goal written as it is is not right', async (_id, course, step) => {
        const shows = (await goalOf(course, step)).map((line) => `表示する("${line}")`);
        const keep = step.src.split('\n').filter((row) => step.alt.some(([from]) => row.includes(from)));
        const kept = keep.flatMap((row) => (row.endsWith(':') ? [row, '    x = 0'] : [row]));
        expect((await checkEdit(course, step, shows.join('\n'))).reason).toBe(EDIT_REASONS.MISSING_LINE);
        const withNumbers = await checkEdit(course, step, ['mizu = 100', ...kept, ...shows].join('\n'));
        expect(withNumbers.reason).toBe(EDIT_REASONS.OTHER_NUMBERS);
    });

    // 見た目だけのちがい。どの問題でも、答えのプログラムを次のように書きかえたものは正解
    const RESTYLES = [
        [
            'the variables have other names',
            (program) => program.replace(/"[^"]*"|\b[A-Za-z]\w*/g, (word) => (word[0] === '"' ? word : `${word}2`)),
        ],
        ['there are no spaces after the commas', (program) => program.replace(/, /g, ',')],
        ['there are spaces at the ends of the lines', (program) => program.replace(/$/gm, '  ')],
        [
            'there are empty lines and comments',
            (program) => program.replace(/^( *)(.*)$/gm, '\n$1# めも\n$1$2 # 1 を足す'),
        ],
        [
            'the numbers are full-width',
            (program) =>
                program.replace(/[0-9](?=[^"]*(?:"[^"]*"[^"]*)*$)/g, (n) =>
                    String.fromCharCode(n.charCodeAt(0) + 0xfee0),
                ),
        ],
    ];
    test.each(
        ofKind('edit').flatMap(([id, ...rest]) => RESTYLES.map(([name, restyle]) => [id, name, restyle, ...rest])),
    )('%s: right when %s', async (_id, _name, restyle, course, step) => {
        const program = restyle(step.answer);
        expect(program).not.toBe(step.answer);
        const { reason, error } = await checkEdit(course, step, program);
        expect({ program, reason, error }).toEqual({ program, reason: null, error: null });
    });
});

// 正しい別の書き方（A8）
const FEE = (rows) => [
    'ryoukin = 0',
    'i を 1 から 6 まで 1 ずつ増やしながら繰り返す:',
    ...rows,
    '表示する(ryoukin, "円")',
];
const KION = (rows) => ['Kion = [24, 27, 25, 27, 23]', ...rows];
const STEPS_TAKEN = (rows) => ['Hosu = [3, 5, 4, 8, 6]', ...rows];
const ORDERS = (rows) => ['Chumon = [2, 4, 2, 3, 4, 2, 1]', 'Nedan = [400, 300, 500, 600]', ...rows];
const TANK = (rows) => ['mizu = 0', 'hun = 0', 'kaisu = 0', 'mizu < 70 の間繰り返す:', ...rows];
const SHOW_TANK = ['表示する(hun, "分")', '表示する(kaisu, "回抜いた")'];

test.each([
    [
        'trace-table-l1-edit',
        'adds the line, with other spaces',
        [
            'goukei=0',
            'i を　１　から ５ まで 1 ずつ増やしながら繰り返す：',
            '  goukei += i*10',
            '  表示する("合計",goukei,"円")',
        ],
    ],
    [
        'trace-table-l1-edit',
        'shows before it adds the next',
        [
            'goukei = 0',
            'i を 1 から 5 まで 1 ずつ増やしながら繰り返す:',
            '    kyou = i * 10',
            '    goukei = kyou + goukei',
            '    表示する("合計", goukei, "円")',
        ],
    ],
    [
        'trace-table-l2-edit',
        'asks the widest first with the other sign',
        FEE([
            '    もし i > 4 ならば:',
            '        ryoukin = ryoukin + 100',
            '    そうでなくもし i > 2 ならば:',
            '        ryoukin = ryoukin + 200',
            '    そうでなければ:',
            '        ryoukin = ryoukin + 300',
        ]),
    ],
    [
        'trace-table-l2-edit',
        'keeps the order and narrows the first condition',
        FEE([
            '    もし i <= 4 and i > 2 ならば:',
            '        ryoukin = ryoukin + 200',
            '    そうでなくもし i < 3 ならば:',
            '        ryoukin = ryoukin + 300',
            '    そうでなければ:',
            '        ryoukin = ryoukin + 100',
        ]),
    ],
    [
        'trace-table-l3-edit',
        'counts before it takes the water out',
        TANK([
            '    hun = hun + 1',
            '    mizu = mizu + 12',
            '    もし hun % 3 == 0 ならば:',
            '        kaisu += 1',
            '        mizu = mizu - 5',
        ]).concat(SHOW_TANK),
    ],
    [
        'trace-table-l3-edit',
        'works the count out at the end',
        TANK([
            '    hun = hun + 1',
            '    mizu = mizu + 12',
            '    もし hun % 3 == 0 ならば:',
            '        mizu = mizu - 5',
        ]).concat('kaisu = hun ÷ 3', SHOW_TANK),
    ],
    [
        'array-index-l1-edit',
        'compares the other way round',
        KION([
            'ichiban = 1',
            'i を 2 から 5 まで 1 ずつ増やしながら繰り返す:',
            '    もし Kion[ichiban] <= Kion[i] ならば:',
            '        ichiban = i',
            '表示する(ichiban, "日めの", Kion[ichiban], "度")',
        ]),
    ],
    [
        'array-index-l1-edit',
        'goes from the last day down',
        KION([
            'ichiban = 5',
            'i を 4 から 1 まで 1 ずつ減らしながら繰り返す:',
            '    もし Kion[i] > Kion[ichiban] ならば:',
            '        ichiban = i',
            '表示する(ichiban, "日めの", Kion[ichiban], "度")',
        ]),
    ],
    [
        'array-index-l2-edit',
        'compares with the next day',
        STEPS_TAKEN([
            'fueta = 0',
            'i を 1 から 4 まで 1 ずつ増やしながら繰り返す:',
            '    もし Hosu[i + 1] > Hosu[i] ならば:',
            '        fueta = fueta + 1',
            '表示する(fueta, "回増えた")',
        ]),
    ],
    [
        'array-index-l2-edit',
        'leaves the first day out with a condition',
        STEPS_TAKEN([
            'fueta = 0',
            'i を 1 から 要素数(Hosu) まで 1 ずつ増やしながら繰り返す:',
            '    もし i > 1 ならば:',
            '        sa = Hosu[i] - Hosu[i - 1]',
            '        もし sa > 0 ならば:',
            '            fueta = fueta + 1',
            '表示する(fueta, "回増えた")',
        ]),
    ],
    [
        'array-index-l3-edit',
        'takes the price with the order at once',
        ORDERS([
            'uriage = 0',
            'i を 1 から 7 まで 1 ずつ増やしながら繰り返す:',
            '    uriage = uriage + Nedan[Chumon[i]]',
            '表示する("売り上げ", uriage, "円")',
        ]),
    ],
    [
        'array-index-l3-edit',
        'has a comment with the same numbers',
        ['# Chumon = [2, 4, 2, 3, 4, 2, 1] を使う'].concat(
            ORDERS([
                'uriage = 0',
                'i を 1 から 7 まで 1 ずつ増やしながら繰り返す:',
                '    s = Chumon[i]',
                '    nedan = Nedan[s]',
                '    uriage = uriage + nedan',
                '表示する("売り上げ", uriage, "円")',
            ]),
        ),
    ],
])('%s: another right program is right: %s', async (id, _name, rows) => {
    const [, course, step] = ALL.find(([stepId]) => stepId === id);
    expect(await checkEdit(course, step, rows.join('\n'))).toMatchObject({ ok: true });
    // 日本語タブの本文は、冒頭に約束のコメントが付いている
    expect(await checkEdit(course, step, sourceOf(course, rows.join('\r\n')))).toMatchObject({ ok: true });
});
