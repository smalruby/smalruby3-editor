// コース「二重のくり返しと回数」のデータの検査。コースによらない検査は test/helpers/answer-problem-checks.js。
//
// expected-runs-nested-loops.json は、VM とは別に、構文木から 1 行ずつ計算する道具で作った。問題のデータを変えたら、手で確かめて直す。
import { checkEdit } from '../../../../../src/lib/lessons/answer-problems/edit-judge';
import { NESTED_LOOPS } from '../../../../../src/lib/lessons/answer-problems/nested-loops';
import { countAnswers, findStep, sourceOf } from '../../../../../src/lib/lessons/answer-problems/problem-program';
import { describeProblems, problemsOf } from '../../../../helpers/answer-problem-checks';
import expected from './expected-runs-nested-loops.json';

// 「バスの間隔を決める」は、6 行ある表示を問題文では間隔だけでまとめる（全部の行は「めざす表示」に出る）
describeProblems([NESTED_LOOPS], expected, {
    'nested-loops-l5-edit': ['4・5・6・7・8・9 分の 6 行'],
});

test('there are 5 lessons and 15 problems', () => {
    expect(NESTED_LOOPS.lessons).toHaveLength(5);
    const kinds = problemsOf([NESTED_LOOPS]).map(([, , { kind }]) => kind);
    expect(['table', 'count', 'blank', 'edit'].map((kind) => kinds.filter((k) => k === kind).length)).toEqual([
        5, 4, 2, 4,
    ]);
});

test('the counts and the value on the way are those of the material', async () => {
    const counts = problemsOf([NESTED_LOOPS]).filter(([, , { kind }]) => kind === 'count');
    for (const [id, course, step] of counts) {
        expect([id, await countAnswers(course, step)]).toEqual([id, expected.counts[id]]);
    }
});

// 正しい別の書き方（A1）
const POINTS = (rows) => ['Tokuten = [5, 3, 2, 4, 6, 1]', ...rows];
const SAVING = (rows) => ['Kingaku = [300, 500, 200, 400, 600]', ...rows];
const BUS = (rows) => ['Touchaku = [2, 9, 11, 18, 20]', ...rows];

test.each([
    [
        'nested-loops-l1-edit',
        'adds 2 at a time',
        [
            'kosu = 0',
            'i を 1 から 3 まで 1 ずつ増やしながら繰り返す:',
            '    j を 1 から i まで 1 ずつ増やしながら繰り返す:',
            '        kosu = kosu + 2',
            '表示する(kosu, "個")',
        ],
    ],
    [
        'nested-loops-l1-edit',
        'goes twice through each step',
        [
            'kosu = 0',
            'i を 1 から 3 まで 1 ずつ増やしながら繰り返す:',
            '    j を 1 から i + i まで 1 ずつ増やしながら繰り返す:',
            '        kosu += 1',
            '表示する(kosu, "個")',
        ],
    ],
    [
        'nested-loops-l2-edit',
        'goes back to the start after it shows',
        POINTS([
            'n = 0',
            'goukei = 0',
            't を 1 から 3 まで 1 ずつ増やしながら繰り返す:',
            '    k を 1 から 2 まで 1 ずつ増やしながら繰り返す:',
            '        n = n + 1',
            '        goukei = goukei + Tokuten[n]',
            '    表示する(t, "組 ", goukei, "点")',
            '    goukei = 0',
        ]),
    ],
    [
        'nested-loops-l2-edit',
        'works the position out from the team',
        POINTS([
            't を 1 から 3 まで 1 ずつ増やしながら繰り返す:',
            '    goukei = Tokuten[t * 2 - 1] + Tokuten[t * 2]',
            '    表示する(t, "組 ", goukei, "点")',
        ]),
    ],
    [
        'nested-loops-l3-edit',
        'takes 1 away before it shows',
        SAVING([
            'goukei = 0',
            'i = 1',
            'i <= 5 and goukei < 1000 の間繰り返す:',
            '    goukei = goukei + Kingaku[i]',
            '    i = i + 1',
            'i = i - 1',
            '表示する(i, "日で", goukei, "円")',
        ]),
    ],
    [
        'nested-loops-l3-edit',
        'starts from 0 and adds the day first',
        SAVING([
            'goukei = 0',
            'i = 0',
            'i < 5 and goukei < 1000 の間繰り返す:',
            '    i = i + 1',
            '    goukei = goukei + Kingaku[i]',
            '表示する(i, "日で", goukei, "円")',
        ]),
    ],
    [
        'nested-loops-l5-edit',
        'sets the bus below the longest wait',
        BUS([
            'kankaku を 4 から 15 まで 1 ずつ増やしながら繰り返す:',
            '    saichou = 0',
            '    bus = kankaku',
            '    i を 1 から 5 まで 1 ずつ増やしながら繰り返す:',
            '        bus < Touchaku[i] の間繰り返す:',
            '            bus = bus + kankaku',
            '        machi = bus - Touchaku[i]',
            '        もし machi > saichou ならば:',
            '            saichou = machi',
            '    もし saichou <= 7 ならば:',
            '        表示する(kankaku, "分おき 最長", saichou, "分")',
        ]),
    ],
    [
        'nested-loops-l5-edit',
        'keeps the first line, and starts each bus from 0',
        BUS([
            'bus = 4',
            'kankaku を 4 から 15 まで 1 ずつ増やしながら繰り返す:',
            '    saichou = 0',
            '    bus = 0',
            '    i を 1 から 5 まで 1 ずつ増やしながら繰り返す:',
            '        bus < Touchaku[i] の間繰り返す:',
            '            bus = bus + kankaku',
            '        もし bus - Touchaku[i] > saichou ならば:',
            '            saichou = bus - Touchaku[i]',
            '    もし saichou < 8 ならば:',
            '        表示する(kankaku, "分おき 最長", saichou, "分")',
        ]),
    ],
])('%s: another right program is right: %s', async (id, _name, rows) => {
    const step = findStep(NESTED_LOOPS, id);
    const program = sourceOf(NESTED_LOOPS, rows.join('\n'));
    expect(await checkEdit(NESTED_LOOPS, step, program)).toMatchObject({ ok: true, reason: null });
});
