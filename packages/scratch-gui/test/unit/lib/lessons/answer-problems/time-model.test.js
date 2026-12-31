// コース「時間のモデル」のデータの検査。コースによらない検査は test/helpers/answer-problem-checks.js。
//
// expected-runs-time-model.json は、VM とは別に、構文木から 1 行ずつ計算する道具で作った。問題のデータを変えたら、手で確かめて直す。
import { checkEdit } from '../../../../../src/lib/lessons/answer-problems/edit-judge';
import { NESTED_LOOPS } from '../../../../../src/lib/lessons/answer-problems/nested-loops';
import { countAnswers, findStep, sourceOf } from '../../../../../src/lib/lessons/answer-problems/problem-program';
import { TIME_MODEL } from '../../../../../src/lib/lessons/answer-problems/time-model';
import { describeProblems, problemsOf } from '../../../../helpers/answer-problem-checks';
import expected from './expected-runs-time-model.json';

describeProblems([TIME_MODEL], expected);

test('there are 3 lessons and 9 problems', () => {
    expect(TIME_MODEL.lessons).toHaveLength(3);
    const kinds = problemsOf([TIME_MODEL]).map(([, , { kind }]) => kind);
    expect(['table', 'count', 'blank', 'edit'].map((kind) => kinds.filter((k) => k === kind).length)).toEqual([
        3, 1, 2, 3,
    ]);
});

test('the count and the value on the way are those of the material', async () => {
    const step = findStep(TIME_MODEL, 'time-model-l3-count');
    expect(await countAnswers(TIME_MODEL, step)).toEqual([1, 8]);
    expect(expected.counts).toEqual({ [step.id]: [1, 8] });
});

describe('the edit problems of both courses', () => {
    const edits = problemsOf([NESTED_LOOPS, TIME_MODEL]).filter(([, , { kind }]) => kind === 'edit');

    // 同じ形を、題材を変えて 3 回出す（A8）
    test('back to the start each time the outer loop goes on: three problems, told in the same words', () => {
        const again = edits
            .filter(([, , { hints }]) => /変わるたびに、初めに戻します。だから、\w+ のくり返しの中/.test(hints[1]))
            .map(([id]) => id);
        expect(again).toEqual(['nested-loops-l2-edit', 'nested-loops-l5-edit', 'time-model-l3-edit']);
    });

    test.each(edits)(
        '%s: the first hint tells to change the program on the left, and where (A9)',
        (_id, _c, step) => {
            expect(step.hints[0]).toMatch(/^左のプログラムを書きかえる問題です。/);
            expect(step.hints[0]).toMatch(/変えるのは(「|\s?\()|くり返しに足します/);
        },
    );

    // 1024×600 で動かしたあと、3 行以上の吹き出しは、この 2 つでは書きかえる行を隠す。1 行は、全角 20 字（半角 40 字）
    test.each(['nested-loops-l3-edit', 'time-model-l1-edit'])(
        '%s: each hint is in two lines of the balloon',
        (id) => {
            const { hints } = edits.find(([name]) => name === id)[2];
            const linesOf = (hint) => Math.ceil(hint.replace(/[^ -~]/g, '..').length / 40);
            expect(hints.filter((hint) => linesOf(hint) > 2)).toEqual([]);
        },
    );
});

// 正しい別の書き方（A1）
const WASH = (rows) => ['Kita = [2, 3, 4, 28]', 'Nagasa = [10, 5, 8, 6]', ...rows];
const LANES = (rows) => ['Nagasa = [3, 5, 4, 6, 2]', ...rows];
const RIDE = (rows) => ['Kita = [9, 2, 7, 1]', ...rows];

test.each([
    [
        'time-model-l1-edit',
        'adds the start less the end before',
        WASH([
            'owari = 0',
            'aki = 0',
            'i を 1 から 4 まで 1 ずつ増やしながら繰り返す:',
            '    hajime = owari',
            '    もし Kita[i] > owari ならば:',
            '        hajime = Kita[i]',
            '    aki = aki + hajime - owari',
            '    owari = hajime + Nagasa[i]',
            '表示する("空き", aki, "分")',
        ]),
    ],
    [
        'time-model-l1-edit',
        'takes the time in use away from the last end',
        WASH([
            'owari = 0',
            'tsukau = 0',
            'i を 1 から 4 まで 1 ずつ増やしながら繰り返す:',
            '    hajime = owari',
            '    もし Kita[i] > owari ならば:',
            '        hajime = Kita[i]',
            '    owari = hajime + Nagasa[i]',
            '    tsukau = tsukau + Nagasa[i]',
            '表示する("空き", owari - tsukau, "分")',
        ]),
    ],
    [
        'time-model-l2-edit',
        'takes the number of lanes from the array',
        LANES([
            'Aku = [0, 0, 0]',
            'dai = 要素数(Aku)',
            'i を 1 から 5 まで 1 ずつ増やしながら繰り返す:',
            '    r = 1',
            '    k を 2 から dai まで 1 ずつ増やしながら繰り返す:',
            '        もし Aku[k] < Aku[r] ならば:',
            '            r = k',
            '    Aku[r] = Aku[r] + Nagasa[i]',
            'saigo = 0',
            'k を 1 から dai まで 1 ずつ増やしながら繰り返す:',
            '    もし Aku[k] > saigo ならば:',
            '        saigo = Aku[k]',
            '表示する(saigo, "分に終わる")',
        ]),
    ],
    [
        'time-model-l2-edit',
        'looks for the last end from the first lane',
        LANES([
            'Aku = [0, 0, 0]',
            'dai = 3',
            'i を 1 から 5 まで 1 ずつ増やしながら繰り返す:',
            '    r = 1',
            '    k を 1 から 3 まで 1 ずつ増やしながら繰り返す:',
            '        もし Aku[r] > Aku[k] ならば:',
            '            r = k',
            '    Aku[r] = Nagasa[i] + Aku[r]',
            'saigo = Aku[1]',
            'k を 2 から 3 まで 1 ずつ増やしながら繰り返す:',
            '    もし Aku[k] >= saigo ならば:',
            '        saigo = Aku[k]',
            '表示する(saigo, "分に終わる")',
        ]),
    ],
    [
        'time-model-l3-edit',
        'goes back to the start after it shows',
        RIDE([
            'retsu = 0',
            'teiin を 3 から 8 まで 1 ずつ増やしながら繰り返す:',
            '    i を 1 から 4 まで 1 ずつ増やしながら繰り返す:',
            '        retsu = retsu + Kita[i]',
            '        noru = teiin',
            '        もし retsu < teiin ならば:',
            '            noru = retsu',
            '        retsu = retsu - noru',
            '    もし retsu == 0 ならば:',
            '        表示する("定員", teiin, "人")',
            '    retsu = 0',
        ]),
    ],
    [
        'time-model-l3-edit',
        'takes the seats away, and not below 0',
        RIDE([
            'teiin を 3 から 8 まで 1 ずつ増やしながら繰り返す:',
            '    retsu = 0',
            '    i を 1 から 4 まで 1 ずつ増やしながら繰り返す:',
            '        retsu = retsu + Kita[i] - teiin',
            '        もし retsu < 0 ならば:',
            '            retsu = 0',
            '    もし retsu < 1 ならば:',
            '        表示する("定員", teiin, "人")',
        ]),
    ],
])('%s: another right program is right: %s', async (id, _name, rows) => {
    const step = findStep(TIME_MODEL, id);
    const program = sourceOf(TIME_MODEL, rows.join('\n'));
    expect(await checkEdit(TIME_MODEL, step, program)).toMatchObject({ ok: true, reason: null });
});
