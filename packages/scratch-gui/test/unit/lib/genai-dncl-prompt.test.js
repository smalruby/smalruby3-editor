import { dnclToRuby } from '../../../src/lib/dncl/dncl-to-ruby';
import { DNCL_BUILTIN_NAMES } from '../../../src/lib/dncl/ja-notation-table';
import {
    DNCL_COMMAND_EXAMPLES,
    DNCL_TAB_KINDS,
    buildDnclRewritePrompt,
    buildDnclTabPrompt,
    extractDncl,
} from '../../../src/lib/genai-dncl-prompt.js';
import { COPY_END, COPY_START, PROBLEM_KINDS } from '../../../src/lib/genai-prompt.js';
import RubyToBlocksConverter from '../../../src/lib/ruby-to-blocks-converter';

const params = {
    kindLabel: 'エラーが出る',
    text: '動かすと止まる',
    code: 'Data = [3, 1, 2]\ni を 0 から 2 まで 1 ずつ増やしながら繰り返す:\n    表示する(Data[i])\n',
    errors: ['3 行目: undefined method'],
    assignmentName: null,
};

describe('the kinds of trouble of the Japanese (DNCL) mode', () => {
    test('are the troubles of practicing the DNCL of 共通テスト', () => {
        expect(DNCL_TAB_KINDS.map((id) => PROBLEM_KINDS.find((kind) => kind.id === id).label)).toEqual([
            '答えが合わない',
            'エラーが出る',
            'どう書けばいいかわからない',
            '問題の考え方がわからない',
            '試験に近い問題で練習したい',
        ]);
    });
});

// A student studying for the test asks for a problem to practice, not a fix (#2661).
describe('buildDnclTabPrompt for practicing a problem like the exam', () => {
    const practice = {
        kindId: 'exam-practice',
        kindLabel: '試験に近い問題で練習したい',
        text: '共通テストの配列の問題のような問題で練習したい',
        code: '',
        errors: [],
        assignmentName: null,
    };
    const prompt = buildDnclTabPrompt(practice);

    test('asks for a practice problem, a program that runs and how to check it', () => {
        expect(prompt).toContain(
            '【練習したいこと】\n試験に近い問題で練習したい：\n共通テストの配列の問題のような問題で練習したい',
        );
        expect(prompt).toContain('練習問題（問題文）');
        expect(prompt).toContain('確かめ方');
        expect(prompt).toContain(
            '練習問題と、それを解く共通テスト用プログラム表記のプログラムと、確かめ方をください。',
        );
        expect(prompt).not.toContain('直したプログラムを、共通テスト用プログラム表記の形でください');
        expect(prompt).not.toContain('【困っていること】');
    });

    test('asks for a new problem like the exam, not the exam itself', () => {
        expect(prompt).toContain('試験の問題をそのまま写したり、思い出して再現したりしないでください');
    });

    test('keeps the rules of the standard form and the copy marks', () => {
        expect(prompt).toContain('Python や Ruby ではなく');
        expect(prompt).toContain('配列の添字は 0 から始まります');
        expect(prompt).toContain('「を実行する」「を繰り返す」「と定義する」の行は書かないでください');
        expect(prompt).toContain(COPY_START);
        expect(prompt).toContain(COPY_END);
        expect(prompt).not.toContain('直したプログラムは、');
        expect(prompt).not.toContain('何を変えたか');
    });

    test('passes the program in the editor only as a reference', () => {
        expect(prompt).not.toContain('【直すプログラム');
        expect(prompt).not.toContain('【いまのプログラム');
        const withCode = buildDnclTabPrompt({ ...practice, code: params.code });
        expect(withCode).toContain('【いまのプログラム（参考。練習問題には使わなくてよい）】');
    });

    test('leaves out the errors of the program in the editor', () => {
        const withErrors = buildDnclTabPrompt({ ...practice, code: params.code, errors: params.errors });
        expect(withErrors).not.toContain('【エディタに出ているエラー】');
        expect(withErrors).not.toContain(params.errors[0]);
    });

    test('other kinds keep the question of a fix', () => {
        expect(buildDnclTabPrompt({ ...params, kindId: 'how-think' })).toContain('【困っていること】');
    });
});

describe('buildDnclTabPrompt', () => {
    const prompt = buildDnclTabPrompt(params);

    test('tells that the post-test loop cannot be written (issue #1626)', () => {
        expect(prompt).toContain('後判定の繰り返し');
        expect(prompt).not.toMatch(/「を\s*〜\s*になるまで実行する」の行で閉じて/);
    });

    test('passes the program in the editor as it is', () => {
        expect(prompt).toContain(
            `【直すプログラム（生徒がいま書いている日本語のプログラム）】\n\`\`\`\n${params.code.trim()}\n\`\`\``,
        );
        expect(prompt).toContain('【エディタに出ているエラー】\n3 行目: undefined method');
    });

    test('asks for the standard form, not the DNCL of 情報関係基礎 (docs/dncl/design.md 6 章)', () => {
        expect(prompt).toContain('大学入学共通テスト「情報I」の共通テスト用プログラム表記');
        expect(prompt).toContain('Python や Ruby ではなく');
        expect(prompt).toContain('情報関係基礎の DNCL');
        expect(prompt).toContain('行番号と ｜ ⎿ の罫線は書かずに、字下げで書いてください');
        expect(prompt).toContain('直したプログラムを、共通テスト用プログラム表記の形でください');
        expect(prompt).not.toContain('DNCLv2');
    });

    test('asks for indexes from 0 unless the sentence at the top says 1', () => {
        expect(prompt).toContain('配列の添字は 0 から始まります');
        expect(prompt).toContain('「# すべての配列の添字は 1 から始まる。」のような冒頭の説明文');
        expect(prompt).toContain('説明文は消さないでください');
    });

    test('says the comment mark of the setting and the console', () => {
        expect(prompt).toContain('// は整数の割り算なので、コメントには使えません');
        expect(prompt).toContain('# 「//」から行の終わりまでは，処理の対象とならない。');
        expect(prompt).toContain('「表示する(…)」はコンソールに 1 行出し');
    });

    test('says how assignments and the ends of blocks are written', () => {
        expect(prompt).toContain('代入は「=」で書いてください');
        // The standard form (Issue #1754): blocks by indent and a `:`, no closer lines.
        expect(prompt).toContain('ブロックは字下げ（空白 4 つ）で表し');
        expect(prompt).toContain('「もし 条件 ならば:」');
        expect(prompt).toContain('「関数 名前(引数):」');
        expect(prompt).toContain('「を実行する」「を繰り返す」「と定義する」の行は書かないでください');
    });

    test('shows the examples in the standard form (Issue #1754)', () => {
        DNCL_COMMAND_EXAMPLES.forEach(({ code }) => {
            expect(code).not.toMatch(/^\s*(?:を実行する|を繰り返す|と定義する)\s*$/m);
            expect(code).not.toMatch(/\s(?:かつ|または|でない)\s/);
            expect(code).not.toMatch(/^\s*返す\s/m);
            expect(code).not.toContain('←');
        });
        const program = DNCL_COMMAND_EXAMPLES.map(({ code }) => code).join('\n');
        expect(program).toContain('ならば:\n    ');
        expect(program).toContain('繰り返す:\n    ');
        expect(program).toContain(' を返す');
        expect(program).toContain(' and ');
        expect(program).toContain('【外部からの入力】');
        expect(program).toContain('【整数を入力】');
        expect(program).toContain(' に 3 を追加する');
        expect(program).toContain('# すべての配列の添字は 1 から始まる。');
    });

    // Gemini read the error of an assignment to an argument as a matter of `=` and `←` (#1403).
    test('says an argument of a function cannot be assigned to, with the way out', () => {
        expect(prompt).toContain('関数の引数には代入できません');
        expect(prompt).toContain('「x = a」のようにほかの変数に写してから');
    });

    // All the answers to an exam-like practice wrote `関数 goukei(Data):`, which Ruby cannot take (#2660).
    test('says the names of the arguments of a function begin with a small letter', () => {
        expect(prompt).toContain('関数の引数の名前は小文字で始めてください');
        expect(prompt).toContain('「関数 goukei(data):」');
    });

    // Gemini wrote `繰り返しを抜ける`, which the Japanese tab has no sentence for (#2660).
    test('says there is no sentence to leave a loop on the way', () => {
        expect(prompt).toContain('繰り返しを途中で抜ける文はありません');
    });

    test('asks for the explanation in the words of the program, and the code between the markers', () => {
        expect(prompt).toContain('プログラムのことばで 1〜3 行で説明してください');
        expect(prompt).toContain(COPY_START);
        expect(prompt).toContain(COPY_END);
    });

    test('has no sounds, costumes, other sprites or Ruby commands', () => {
        expect(prompt).not.toContain('音:');
        expect(prompt).not.toContain('コスチューム:');
        expect(prompt).not.toContain('when_flag_clicked');
        expect(prompt).not.toContain('```ruby');
    });

    test('lists an example of every built-in function of the ja-notation table', () => {
        DNCL_BUILTIN_NAMES.forEach((name) => expect(prompt).toContain(`${name}(`));
    });

    test('says when there is no program yet', () => {
        expect(buildDnclTabPrompt({ ...params, code: '  ', errors: [] })).toContain('（まだプログラムはありません）');
    });
});

describe('DNCL_BUILTIN_NAMES', () => {
    test.each(DNCL_BUILTIN_NAMES)('%s is not left as it is in the Ruby', (name) => {
        // 含む and the frequency distribution (the array and the class width) take two.
        const args = name === '含む' ? 'a, b' : name === '度数分布を表示する' ? 'a, 1' : 'a';
        const { ruby } = dnclToRuby(`x = ${name}(${args})`);
        expect(ruby).not.toBeNull();
        expect(ruby).not.toContain(name);
    });
});

describe('DNCL_COMMAND_EXAMPLES', () => {
    test('has one example per built-in function', () => {
        expect(DNCL_COMMAND_EXAMPLES.every((example) => example && example.code && example.note)).toBe(true);
    });

    test.each(DNCL_COMMAND_EXAMPLES.map((example) => [example.note, example.code]))(
        'becomes ordinary blocks: %s',
        async (note, code) => {
            const { ruby, errors } = dnclToRuby(code);
            expect(errors).toEqual([]);
            const converter = new RubyToBlocksConverter(null, { version: '2' });
            const ok = await converter.targetCodeToBlocks(null, ruby);
            const raw = Object.values(converter.blocks).filter((block) =>
                ['ruby_statement', 'ruby_expression'].includes(block.opcode),
            );
            expect({ ok, errors: converter.errors, raw: raw.length }).toEqual({ ok: true, errors: [], raw: 0 });
        },
    );
});

describe('extractDncl', () => {
    test('takes the fenced code between the markers, whatever its language name', () => {
        const answer = `説明です。\n${COPY_START}\n\`\`\`dncl\nx ← 1\n表示する(x)\n\`\`\`\n${COPY_END}\n確かめてね`;
        expect(extractDncl(answer)).toBe('x ← 1\n表示する(x)\n');
    });

    test('takes the text between the markers without a fence', () => {
        expect(extractDncl(`${COPY_START}\nx ← 1\n${COPY_END}`)).toBe('x ← 1\n');
    });

    test('takes the plain standard form without markers or fence', () => {
        expect(extractDncl('もし x > 0 ならば:\n    表示する(x)')).toBe('もし x > 0 ならば:\n    表示する(x)\n');
    });

    test('takes plain DNCL without markers or fence, and nothing from prose', () => {
        expect(extractDncl('もし x > 0 ならば\n  表示する(x)\nを実行する')).toBe(
            'もし x > 0 ならば\n  表示する(x)\nを実行する\n',
        );
        expect(extractDncl('ごめんなさい、わかりません。')).toBeNull();
        expect(extractDncl('')).toBeNull();
    });
});

describe('buildDnclRewritePrompt', () => {
    test('asks again for the standard form with the problems and the code', () => {
        const prompt = buildDnclRewritePrompt({ code: 'x ← 1\n', problems: ['1 行目: まちがい'] });
        expect(prompt).toContain('・1 行目: まちがい');
        expect(prompt).toContain('```\nx ← 1\n```');
        expect(prompt).toContain('共通テスト用プログラム表記の書き方で');
        expect(prompt).toContain('冒頭の説明文が無ければ 0 から');
        expect(prompt).toContain(COPY_START);
    });
});
