// 問題のデータの検査。どの問題も、答えが 1 つに決まり、本物の VM と同じに動く。
import { ARRAY_INDEX } from '../../../../../src/lib/lessons/answer-problems/array-index';
import {
    judgeEditByTrace,
    planEdit,
    replaceNumbers,
} from '../../../../../src/lib/lessons/answer-problems/edit-judge';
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
import { traceProgram } from '../../../../../src/lib/lessons/answer-problems/trace-program';
import { TRACE_TABLE } from '../../../../../src/lib/lessons/answer-problems/trace-table';
import '../../../../helpers/to-match-vm';
import { traceJaOnVm } from '../../../../helpers/trace-ja-on-vm';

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

/** 問題の、正しく動くプログラム。 */
const rightProgram = (course, step) => {
    if (step.kind === 'edit') return step.answer;
    if (step.kind === 'blank') return fillBlanks(step.src, step.key);
    return programOf(course, step);
};

test('there are 6 lessons and 19 problems', () => {
    expect(COURSES.flatMap((course) => course.lessons)).toHaveLength(6);
    expect(['table', 'count', 'blank', 'edit'].map((kind) => ofKind(kind).length)).toEqual([6, 3, 4, 6]);
});

test.each(COURSES.map((course) => [course.id, course]))('%s has the shape of the problems', (_id, course) => {
    expect(validateProblemCourse(course)).toEqual([]);
});

describe('the trace is the same as the VM (A14)', () => {
    test.each(ALL)('%s', async (_id, course, step) => {
        const source = sourceOf(course, rightProgram(course, step));
        const trace = traceProgram(source);
        expect(trace.error).toBeNull();
        expect(trace).toMatchVm(await traceJaOnVm(source));
    });

    test.each(ofKind('edit'))('%s before it is written', async (_id, course, step) => {
        const source = sourceOf(course, step.src);
        const trace = traceProgram(source);
        // 配列の番号が外れると、実行器はその行で止まる。VM は空の値で続けるので、止まった行までをくらべる
        const until = trace.error ? trace.steps.length : null;
        expect(trace).toMatchVm(await traceJaOnVm(source), { until });
    });

    test.each(ofKind('edit'))('%s with the other numbers', async (_id, course, step) => {
        for (const alt of step.alt) {
            const source = sourceOf(course, replaceNumbers(step.answer, alt));
            expect(traceProgram(source)).toMatchVm(await traceJaOnVm(source));
        }
    });
});

// 問題の文は「(04) 行目で止まります」。VM は配列の番号が外れても空の値で続けるので、そのまま動かすと止まらない。
// 画面は、実行器の誤り（行と文）を使って伝える。
test('array-index-l2-edit stops at (04) in the trace, and goes on in the VM', async () => {
    const [, course, step] = ALL.find(([id]) => id === 'array-index-l2-edit');
    const source = sourceOf(course, step.src);
    expect(traceProgram(source).error).toEqual({
        kind: 'runtime',
        line: 4,
        message: '配列「Hosu」の番号が 0 になりました。使える番号は 1 から 5 までです。',
    });
    expect((await traceJaOnVm(source)).out).toEqual(['3回増えた']);
});

// 空欄のまちがいは、VM では正解と同じ表示になることがある。空欄は実行器で判定する。
test('a wrong set of choices of array-index-l1-blank shows the goal in the VM, and stops in the trace', async () => {
    const [, course, step] = ALL.find(([id]) => id === 'array-index-l1-blank');
    const wrong = sourceOf(course, fillBlanks(step.src, { ア: 'Kion[ichiban]', イ: 'Kion[i]', ウ: 'ichiban' }));
    expect((await traceJaOnVm(wrong)).out).toEqual(goalOf(course, step));
    expect(traceProgram(wrong).error).toMatchObject({ kind: 'runtime', line: 4 });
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
    /** 表の行が終わった所に、表の値を表示する行を足す。 */
    const showRows = (program, { line, cols }) => {
        const rows = program.split('\n');
        const depth = (row) => row.match(/^ */)[0].length;
        const indent = depth(rows[line - 1]);
        let end = line;
        while (
            end < rows.length &&
            (depth(rows[end]) > indent || (depth(rows[end]) === indent && /^ *そうでな/.test(rows[end])))
        ) {
            end++;
        }
        const show = `${' '.repeat(indent)}表示する("@", ${cols.join(', "|", ')})`;
        return [...rows.slice(0, end), show, ...rows.slice(end)].join('\n');
    };

    test.each(ofKind('table'))('%s has the values the VM shows', async (_id, course, step) => {
        const { rows } = tableOf(course, step);
        const vm = await traceJaOnVm(sourceOf(course, showRows(step.src, step.probe)));
        const shown = vm.out.filter((text) => text.startsWith('@')).map((text) => text.slice(1).split('|'));
        expect(rows.map((row) => row.map(String))).toEqual(shown);
    });

    test.each(ofKind('table'))('%s asks for at least one value in each table', (_id, course, step) => {
        const { rows, given } = tableOf(course, step);
        expect(given.map((row) => row.length)).toEqual(rows.map((row) => row.length));
        expect(given.flat()).toContain(0);
    });

    test.each(ALL.filter(([, , step]) => saysTable(step)))(
        '%s says 表, and the screen has one (A5)',
        (_id, course, step) => {
            expect(tableOf(course, step)).not.toBeNull();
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
    test.each(ofKind('count'))('%s has a table and whole numbers for its answers', (_id, course, step) => {
        expect(tableOf(course, step)).not.toBeNull();
        countAnswers(course, step).forEach((n) => expect(n).toBeGreaterThan(0));
    });

    test('are those of the material', () => {
        expect(ofKind('count').map(([, course, step]) => countAnswers(course, step))).toEqual([
            [5, 1],
            [2, 4],
            [2, 8],
        ]);
    });
});

describe('the blanks', () => {
    test.each(ofKind('blank'))('%s has just one right set of choices (A7)', (_id, course, step) => {
        const goal = goalOf(course, step);
        const right = allPicks(step.blanks).filter((pick) => {
            const { out, error } = traceProgram(sourceOf(course, fillBlanks(step.src, pick)));
            return !error && out.join('\n') === goal.join('\n');
        });
        expect(right).toEqual([step.key]);
    });
});

describe('the programs to write', () => {
    const passes = (course, step, program) => judgeEditByTrace(course, step, program).ok;

    test.each(ofKind('edit'))('%s: the answer is right, the program before is not (A8)', (_id, course, step) => {
        expect(judgeEditByTrace(course, step, step.answer)).toMatchObject({ ok: true, reason: null });
        expect(passes(course, step, step.src)).toBe(false);
    });

    test.each(ofKind('edit'))('%s: the text says every line of the goal', (_id, course, step) => {
        goalOf(course, step).forEach((line) => expect(step.text.join('')).toContain(line));
    });

    test.each(ofKind('edit'))('%s: the other numbers change the goal', (_id, course, step) => {
        const [goal, ...others] = planEdit(course, step, step.answer).runs.map((run) => run.goal.join('\n'));
        expect(others.length).toBeGreaterThan(0);
        others.forEach((other) => expect(other).not.toBe(goal));
    });

    test.each(ofKind('edit').filter(([, , step]) => step.traps))(
        '%s: the traps are not right',
        (_id, course, step) => {
            step.traps.forEach(([from, to]) => {
                // まちがいは、答えを直しそこねた形か、はじめのプログラムをまちがえて直した形
                const wrong = [step.answer, step.src]
                    .filter((program) => program.includes(from))
                    .map((program) => program.replace(from, to));
                expect(wrong.length).toBeGreaterThan(0);
                wrong.forEach((program) =>
                    expect([program, passes(course, step, program)]).toEqual([program, false]),
                );
            });
        },
    );

    test.each(ofKind('edit'))('%s: the goal written as it is is not right', (_id, course, step) => {
        const shows = goalOf(course, step).map((line) => `表示する("${line}")`);
        const keep = step.src.split('\n').filter((row) => step.alt.some(([from]) => row.includes(from)));
        const kept = keep.flatMap((row) => (row.endsWith(':') ? [row, '    x = 0'] : [row]));
        expect(passes(course, step, shows.join('\n'))).toBe(false);
        expect(passes(course, step, ['mizu = 100', ...kept, ...shows].join('\n'))).toBe(false);
        expect(judgeEditByTrace(course, step, shows.join('\n')).reason).toBe('missing-line');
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
    expect(judgeEditByTrace(course, step, rows.join('\n'))).toMatchObject({ ok: true });
    // 本物のスモウルビーでも動く
    const vm = await traceJaOnVm(sourceOf(course, rows.join('\n')));
    expect(vm.out).toEqual(goalOf(course, step));
    // 日本語タブの本文は、冒頭に約束のコメントが付いている
    expect(judgeEditByTrace(course, step, sourceOf(course, rows.join('\r\n')))).toMatchObject({ ok: true });
});
