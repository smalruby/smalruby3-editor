import { createIntl } from 'react-intl';
import { checkDnclAnswer } from '../../../src/lib/genai-dncl-answer.js';
import { COPY_END, COPY_START } from '../../../src/lib/genai-prompt.js';
import RubyToBlocksConverter from '../../../src/lib/ruby-to-blocks-converter';
import ja from '../../../src/locales/ja';

const intl = createIntl({ locale: 'ja', messages: ja });

// The converter as the Ruby tab uses it (without a VM).
const convert = async (name, code) => {
    const converter = new RubyToBlocksConverter(null, { version: '2' });
    converter.setTranslatorFunction(intl.formatMessage);
    const result = await converter.targetCodeToBlocks(null, code);
    return { result, errors: converter.errors, blocks: converter.blocks };
};

const pasted = (code) => `答えです。\n${COPY_START}\n\`\`\`\n${code}\n\`\`\`\n${COPY_END}\n動かしてみてね。`;

const check = (code) => checkDnclAnswer({ answer: pasted(code), editingName: 'Abby', convert, intl });

describe('checkDnclAnswer', () => {
    test('an answer in Smalruby DNCL is ✔, and the DNCL is what goes into the editor', async () => {
        const code =
            'Data = [3, 1, 2]\ngoukei ← 0\ni を 0 から 2 まで 1 ずつ増やしながら\n  goukei = goukei + Data[i]\nを繰り返す\n表示する(goukei)';
        const result = await check(code);
        expect(result.problems).toEqual([]);
        expect(result.ok).toBe(true);
        expect(result.parts).toHaveLength(1);
        expect(result.parts[0].name).toBe('Abby');
        expect(result.parts[0].code).toBe(`${code}\n`);
    });

    test('an answer in the DNCLv2 form (line numbers, ｜ ⎿, colons) is ✔', async () => {
        const code = [
            '(1) Shincho = [128, 135, 141, 146, 150, 157, 163, 170]',
            '(2) ninzu = 要素数(Shincho)',
            '(3) 表示する("身長:")',
            '(4) sagasu = 【外部からの入力】',
            '(5) sita = 0 , ue = ninzu - 1',
            '(6) mitsuketa = 0',
            '(7) sita <= ue and mitsuketa == 0 の間繰り返す:',
            '(8) ｜ naka = (sita + ue) ÷ 2',
            '(9) ｜ もし Shincho[naka] == sagasu ならば:',
            '(10)｜ ｜ 表示する(sagasu, "cmは", naka, "番の人です")',
            '(11)｜ ｜ mitsuketa = 1',
            '(12)｜ そうでなくもし Shincho[naka] < sagasu ならば:',
            '(13)｜ ｜ sita = naka + 1',
            '(14)｜ そうでなければ:',
            '(15)⎿ ⎿ ue = naka - 1',
            '(16) もし mitsuketa == 0 ならば:',
            '(17)⎿ 表示する(sagasu, "cmの人はいませんでした")',
        ].join('\n');
        const result = await check(code);
        expect(result.problems).toEqual([]);
        expect(result.ok).toBe(true);
        // The line numbers go, as when the DNCL is pasted into the editor.
        expect(result.parts[0].code).not.toMatch(/^\(\d+\)/m);
    });

    test('a conversion error is shown on its DNCL line', async () => {
        // Line 4 of the DNCL (the 増やしながら loop makes the Ruby longer before it).
        const code = 'i を 0 から 2 まで 1 ずつ増やしながら\n  表示する(i)\nを繰り返す\nx = foo(';
        const result = await check(code);
        expect(result.ok).toBe(false);
        const errors = result.problems.filter((problem) => problem.type === 'error');
        expect(errors.length).toBeGreaterThan(0);
        expect(errors.every((problem) => problem.row === 3)).toBe(true);
    });

    test('the same error is said once, though several Ruby lines come from its DNCL line', async () => {
        const result = await check('Data = [3, 1, 2]\nfor i in range(len(Data)):\n    x = 1');
        expect(result.ok).toBe(false);
        const said = result.problems.map((problem) => `${problem.row}:${problem.text}`);
        expect(new Set(said).size).toBe(said.length);
    });

    test('a validation error (a variable with @) is shown on its DNCL line', async () => {
        const result = await check('a = 1\n@b = 2');
        expect(result.ok).toBe(false);
        expect(result.problems).toEqual([
            { type: 'error', sprite: null, row: 1, text: '日本語タブでは変数に「@」は使えません' },
        ]);
    });

    test('a missing closer is said in the words of DNCL, not as a missing end (#1419)', async () => {
        const result = await check('もし x > 0 ならば\n  表示する(x)');
        expect(result.ok).toBe(false);
        expect(result.problems).toEqual([
            {
                type: 'error',
                sprite: null,
                row: 0,
                text: '「もし〜ならば」を「を実行する」で閉じてください',
            },
        ]);
    });

    test('a `//` comment gets the hint to use #', async () => {
        const result = await check('a = 1 // 生徒番号\n表示する(a)');
        expect(result.ok).toBe(false);
        expect(result.problems[0].text).toContain('// はコメントではありません');
        expect(result.problems[0].row).toBe(0);
    });

    // The line converts now (`(1 / @生徒番号).to_i`, Issue #1711), so the hint
    // comes from how the line looks: said once, even with other errors.
    test('the `//` hint is said once per line and only where `//` looks like a comment', async () => {
        const result = await check('合計 = 7\n個数 = 2\na = 合計 // 個数\nb = 1 // 生徒番号\n表示する(a, b)');
        expect(result.ok).toBe(false);
        expect(result.problems).toEqual([
            {
                type: 'error',
                sprite: null,
                row: 3,
                text: 'スモウルビーでは // はコメントではありません（整数の割り算です）。コメントには # を使ってください。',
            },
        ]);
    });

    // The words of the Japanese tab for the same line, not those of the converter, which have the
    // names of the Ruby (`@_array_A_`) and tell the AI to write Ruby (issue #4719).
    test.each([
        [
            'A = [1, 2]\nA = A + [3]',
            1,
            '「A」は配列なので、「+」や「+=」では要素を足せません。「を追加する」で 1 つずつ足してください（例: A に 3 を追加する）。',
        ],
        [
            'A = [1, 2]\nA = 3',
            1,
            '「A」は 1 行目では配列、2 行目では変数として使われています。\n同じ名前を配列と変数の両方には使えません。どちらかの名前を変えてください。',
        ],
        [
            'a = 乱数(0)',
            0,
            '乱数(0) は使えません。乱数(n) の n は 1 以上の整数にします。小数がほしいときは 乱数() と書きます。',
        ],
        [
            'A = [1, 2]\nA += [3]',
            1,
            '「+=」では、配列に配列を足せません。要素を足すときは、「を追加する」で 1 つずつ足してください（例: A に 3 を追加する）。',
        ],
        [
            '関数 f(A):\n    A = 3\nf(1)',
            1,
            '「A」は引数なので、値を変えられません。\n別の変数に写してから、その変数を変えてください（例: x = A）。',
        ],
        [
            '関数 f(x):\n    x = x + [1]\nf(1)',
            1,
            '「x」は引数なので、値を変えられません。\n別の変数に写してから、その変数を変えてください（例: y = x）。',
        ],
        [
            'A = [1, 2]\nA += [[3]]',
            1,
            '「+=」では、配列に配列を足せません。要素を足すときは、「を追加する」で 1 つずつ足してください（例: A に 3 を追加する）。',
        ],
        [
            '表示する("残り" + 3)',
            0,
            '文字列と数を「+」でつなぐときは、数を「文字列(3)」のように文字列にしてください（例: "残り" + 文字列(3)）。数を「"残り3"」のように文字列の中に書いてもかまいません。',
        ],
        [
            'a = 1\nb = 2\na, b = b, a',
            2,
            '「,」で区切って、いくつかの変数にまとめて代入することはできません。1 つずつ代入してください（例: t = a、a = b、b = t）。',
        ],
    ])('%j is told in the words of the Japanese tab', async (code, row, text) => {
        const result = await check(code);
        expect(result.ok).toBe(false);
        expect(result.problems).toEqual([{ type: 'error', sprite: null, row, text }]);
    });

    test('the lines in the words are those of the tidied DNCL, after a loop too', async () => {
        const result = await check(
            '(1) A = [1]\n(2) i を 0 から 2 まで 1 ずつ増やしながら繰り返す:\n(3) ｜ もし i > 1 ならば:\n(4) ⎿ ⎿ A = i',
        );
        expect(result.problems).toHaveLength(1);
        expect(result.problems[0].row).toBe(3);
        expect(result.problems[0].text).toContain('「A」は 1 行目では配列、4 行目では変数');
    });

    test('an error on a line with a quotient `//` tells to use #, as the Japanese tab does', async () => {
        const result = await check('n = 7\nA = [1, 2]\nA = A + [n // 2]');
        expect(result.problems).toHaveLength(1);
        expect(result.problems[0].row).toBe(2);
        expect(result.problems[0].text).toMatch(
            /^スモウルビーでは \/\/ はコメントではありません.*\n「A」は配列なので/,
        );
    });

    test('an error on a line with a `//` comment does not say the hint twice', async () => {
        const result = await check('A = [1, 2]\nA = 3 // 生徒番号');
        const text = result.problems.map((problem) => problem.text).join('\n');
        expect(result.problems.every((problem) => problem.row === 1)).toBe(true);
        expect(text.match(/コメントではありません/g)).toHaveLength(1);
        expect(text).toContain('「A」は 1 行目では配列、2 行目では変数');
    });

    test('a quotient with Japanese names is ✔ (Issue #1711)', async () => {
        const result = await check('合計 = 7\n個数 = 2\na = 合計 ÷ 個数\nb = 合計 // 個数\n表示する(a, b)');
        expect(result.problems).toEqual([]);
        expect(result.ok).toBe(true);
    });

    test('an answer with 1-based indexes is ✔ with a note on the line (#1420)', async () => {
        const code =
            'Data = [3, 1, 2]\ngoukei ← 0\ni を 1 から 3 まで 1 ずつ増やしながら\n  goukei = goukei + Data[i]\nを繰り返す\n表示する(goukei)';
        const result = await check(code);
        expect(result.ok).toBe(true);
        expect(result.problems).toEqual([]);
        expect(result.indexHints).toEqual([
            { line: 4, access: 'Data[i]', array: 'Data', last: 2, fixed: 'Data[i - 1]' },
        ]);
    });

    test('an answer with 0-based indexes has no note', async () => {
        const code =
            'Data = [3, 1, 2]\ngoukei ← 0\ni を 0 から 2 まで 1 ずつ増やしながら\n  goukei = goukei + Data[i]\nを繰り返す\n表示する(goukei)';
        const result = await check(code);
        expect(result.ok).toBe(true);
        expect(result.indexHints).toEqual([]);
    });

    test('the note is on the line of the tidied DNCL (line numbers taken away)', async () => {
        const code = '(1) Data = [3, 1, 2]\n(2) 表示する(Data[3])';
        const result = await check(code);
        expect(result.ok).toBe(true);
        expect(result.indexHints.map((hint) => hint.line)).toEqual([2]);
        expect(result.parts[0].code.split('\n')[1]).toContain('Data[3]');
    });

    test('an answer without a program is ✗', async () => {
        const result = await checkDnclAnswer({
            answer: 'ごめんなさい、わかりません。',
            editingName: 'Abby',
            convert,
            intl,
        });
        expect(result.ok).toBe(false);
        expect(result.problems).toEqual([{ type: 'noProgram' }]);
    });
});
