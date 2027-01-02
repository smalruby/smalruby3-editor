// 問題のデータの検査。どの問題も、答えが 1 つに決まり、画面の判定と合う（A3・A6・A7・A8・A12・A14）。
//
// コースによらない検査は test/helpers/answer-problem-checks.js。
// expected-runs.json は、19 問・空欄の選び方の総当たり・書きかえの数を替えたものの、行の順・表示・止まる行・表の値。
// VM で動かした記録とは別に、構文木から 1 行ずつ計算する道具（リポジトリには無い）で作った。問題のデータを変えたら、手で確かめて直す。
import { ARRAY_INDEX } from '../../../../../src/lib/lessons/answer-problems/array-index';
import { checkEdit } from '../../../../../src/lib/lessons/answer-problems/edit-judge';
import { ANSWER_RESULTS } from '../../../../../src/lib/lessons/answer-problems/judge-answers';
import { judgeBlanks } from '../../../../../src/lib/lessons/answer-problems/judge-blanks';
import { countAnswers, sourceOf } from '../../../../../src/lib/lessons/answer-problems/problem-program';
import { TRACE_TABLE } from '../../../../../src/lib/lessons/answer-problems/trace-table';
import { describeProblems, problemsOf } from '../../../../helpers/answer-problem-checks';
import expected from './expected-runs.json';

const COURSES = [TRACE_TABLE, ARRAY_INDEX];
const ALL = problemsOf(COURSES);
const ofKind = (kind) => ALL.filter(([, , step]) => step.kind === kind);

describeProblems(COURSES, expected);

test('there are 6 lessons and 19 problems', () => {
    expect(COURSES.flatMap((course) => course.lessons)).toHaveLength(6);
    expect(['table', 'count', 'blank', 'edit'].map((kind) => ofKind(kind).length)).toEqual([6, 3, 4, 6]);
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

describe('the counts', () => {
    test('are those of the material', async () => {
        expect(await Promise.all(ofKind('count').map(([, course, step]) => countAnswers(course, step)))).toEqual([
            [5, 1],
            [2, 4],
            [2, 8],
        ]);
    });
});

describe('the blanks', () => {
    // 表示だけを見ると、配列の番号の外れるまちがいが、正解と同じ表示になる
    test('a wrong set of choices of array-index-l1-blank which would show the goal is stopped', async () => {
        const [, course, step] = ALL.find(([id]) => id === 'array-index-l1-blank');
        const wrong = { ア: 'Kion[ichiban]', イ: 'Kion[i]', ウ: 'ichiban' };
        const { kind, record } = await judgeBlanks(course, step, wrong);
        expect(kind).toBe(ANSWER_RESULTS.WRONG);
        expect(record.error).toMatchObject({ kind: 'runtime', line: 4 });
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
