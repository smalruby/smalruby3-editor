// プログラムが止まった理由の文が、表示の言葉で出るか（docs/lessons/README.md の「VM での記録」）。
import { createIntl } from 'react-intl';
import { PROGRAM_KEY, blankKind, editKind } from '../../../src/components/lesson-answer/program-kinds';
import { ARRAY_INDEX } from '../../../src/lib/lessons/answer-problems/array-index';
import { lines } from '../../../src/lib/lessons/answer-problems/lines';
import { findStep } from '../../../src/lib/lessons/answer-problems/problem-program';
import { TRACE_TABLE } from '../../../src/lib/lessons/answer-problems/trace-table';
import { en, ja, jaHira } from '../../../src/lib/lessons/lessons.locale';
import '../../helpers/performance-marks';

const INTLS = [
    ['ja', ja],
    ['ja', jaHira],
    ['en', en],
].map(([locale, messages]) => createIntl({ locale, messages }));

const EDIT = findStep(TRACE_TABLE, 'trace-table-l1-edit');

// 書きかえの問題で動かしたときの、見出しと理由（ja・ja-Hira・en の順）
const wordsOf = (program) =>
    Promise.all(
        INTLS.map(async (intl) => {
            const values = { [PROGRAM_KEY]: program };
            const { title, notes } = await editKind.check({ course: TRACE_TABLE, intl, step: EDIT, values });
            return [title, ...notes];
        }),
    );

test.each([
    [
        'a division by 0',
        '表示する(1 / 0)',
        ['(01) 行目で止まりました', '0 で割ることはできません。'],
        ['(01) ぎょうめでとまりました', '0 でわることはできません。'],
        ['It stopped at line (01)', 'It cannot divide by 0.'],
    ],
    [
        'an index out of an array',
        lines('L = [1, 2]', '表示する(L[5])'),
        ['(02) 行目で止まりました', '配列「L」の番号が 5 になりました。使える番号は 0 から 1 までです。'],
        [
            '(02) ぎょうめでとまりました',
            'はいれつ「L」のばんごうが 5 になりました。つかえるばんごうは 0 から 1 までです。',
        ],
        ['It stopped at line (02)', 'The index 5 of the array “L” is out of range. The index goes from 0 to 1.'],
    ],
    [
        'an index of an empty array',
        lines('L = []', '表示する(L[0])'),
        ['(02) 行目で止まりました', '配列「L」は空なので、値を取り出せません。'],
        ['(02) ぎょうめでとまりました', 'はいれつ「L」はからなので、あたいをとりだせません。'],
        ['It stopped at line (02)', 'No value can be taken out of the array “L”, because it is empty.'],
    ],
    [
        'an index out of a string',
        lines('s = "abc"', '表示する(s[9])'),
        ['(02) 行目で止まりました', '文字列の番号が 9 になりました。使える番号は 0 から 2 までです。'],
        [
            '(02) ぎょうめでとまりました',
            'もじれつのばんごうが 9 になりました。つかえるばんごうは 0 から 2 までです。',
        ],
        ['It stopped at line (02)', 'The index 9 of the string is out of range. The index goes from 0 to 2.'],
    ],
    [
        'an index of an empty string',
        lines('s = ""', '表示する(s[0])'),
        ['(02) 行目で止まりました', '文字列は空なので、値を取り出せません。'],
        ['(02) ぎょうめでとまりました', 'もじれつはからなので、あたいをとりだせません。'],
        ['It stopped at line (02)', 'No value can be taken out of the string, because it is empty.'],
    ],
    [
        'a loop without an end',
        lines('x = 0', 'x < 1 の間繰り返す:', '    y = 1'),
        ['(02) 行目で止まりました', 'くり返しが終わりません。止まる条件を見直しましょう。'],
        ['(02) ぎょうめでとまりました', 'くりかえしがおわりません。とまるじょうけんをみなおしましょう。'],
        ['It stopped at line (02)', 'The loop does not end. Check the condition which stops it.'],
    ],
    [
        'a function which calls itself without an end',
        lines('関数 f(a):', '    f(a + 1)', 'f(1)'),
        ['(02) 行目で止まりました', 'プログラムが終わりません。止まる条件を見直しましょう。'],
        ['(02) ぎょうめでとまりました', 'プログラムがおわりません。とまるじょうけんをみなおしましょう。'],
        ['It stopped at line (02)', 'The program does not end. Check the condition which stops it.'],
    ],
    [
        'what makes no blocks',
        lines('A = [1]', 'A[0] += 1'),
        ['(02) 行目を読めませんでした', 'この問題では使えない書き方です。'],
        ['(02) ぎょうめをよめませんでした', 'このもんだいではつかえないかきかたです。'],
        ['Line (02) could not be read', 'It is written in a way which cannot be used in this problem.'],
    ],
    [
        'a command which waits for an answer',
        'x = 【外部からの入力】',
        ['プログラムを読めませんでした', 'この問題では、入力を待つ命令は使えません。'],
        ['プログラムをよめませんでした', 'このもんだいでは、にゅうりょくをまつめいれいはつかえません。'],
        ['The program could not be read', 'Commands which wait for an input cannot be used in this problem.'],
    ],
])('%s: the title and the reason are in the language of the screen', async (_name, program, ...words) => {
    expect(await wordsOf(program)).toEqual(words);
});

test('the reason is in the language of the screen also after the choices of the blanks', async () => {
    const step = findStep(ARRAY_INDEX, 'array-index-l1-blank');
    const values = { ア: 'Kion[ichiban]', イ: 'Kion[i]', ウ: 'ichiban' };
    const model = await blankKind.prepare(ARRAY_INDEX, step);
    const notes = await Promise.all(
        INTLS.map(
            async (intl) => (await blankKind.check({ course: ARRAY_INDEX, intl, model, step, values })).notes[0],
        ),
    );
    expect(notes).toEqual([
        expect.stringMatching(
            /^\(\d\d\) 行目で止まりました。配列「Kion」の番号が \d+ になりました。使える番号は 1 から 5 までです。$/,
        ),
        expect.stringMatching(
            /^\(\d\d\) ぎょうめでとまりました。はいれつ「Kion」のばんごうが \d+ になりました。つかえるばんごうは 1 から 5 までです。$/,
        ),
        expect.stringMatching(
            /^It stopped at line \(\d\d\)\. The index \d+ of the array “Kion” is out of range\. The index goes from 1 to 5\.$/,
        ),
    ]);
});

test('the reason is in the language of the screen also when it stops with the other numbers', async () => {
    const step = findStep(ARRAY_INDEX, 'array-index-l2-edit');
    const values = { [PROGRAM_KEY]: step.answer.replace('fueta = 0', 'fueta = 0\nx = Hosu[Hosu[1]]') };
    const [, hira, english] = await Promise.all(
        INTLS.map(async (intl) => (await editKind.check({ course: ARRAY_INDEX, intl, step, values })).notes[0]),
    );
    expect(hira).toBe(
        'たとえば「Hosu = [9, 8, 8, 3, 4]」にすると、(03) ぎょうめでとまりました。' +
            'はいれつ「Hosu」のばんごうが 9 になりました。つかえるばんごうは 1 から 5 までです。',
    );
    expect(english).toBe(
        'For example, with “Hosu = [9, 8, 8, 3, 4]”: It stopped at line (03). ' +
            'The index 9 of the array “Hosu” is out of range. The index goes from 1 to 5.',
    );
});
