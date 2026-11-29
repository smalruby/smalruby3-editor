// === Smalruby: Lock-in tests for the Block ↔ Ruby ↔ DNCL "display" matrix ===
//
// Issue #650 / #2623: codify the design of `表示する` / `puts` / `say`.
//
// Block ↔ Ruby ↔ DNCL の変換マトリクス (本テストで検証する設計):
//
//   方向                                     出力
//   ─────────────────────────────────────────────────────────────────
//   Block say(args, n)            → Ruby   say(args, n)        (現状通り)
//   Block say(args, n)            → DNCL   誤り（日本語タブでは使えないブロック）
//   Block ask + answer            → DNCL   誤り（日本語タブでは使えないブロック）
//   DNCL  表示する(args)          → Ruby   console.puts(args)
//   DNCL  表示する(args)          → Block  smalrubyConsole_print (コンソールの拡張機能)
//
// 「言う」（Ruby の `say` / `puts` / `print` / `p`）と「聞いて待つ」「答え」は、日本語タブでは
// 使えない（#2623）。`表示する` と `【外部からの入力】` はコンソールだけの意味にして、同じ言葉が
// 2 つの意味を持たないようにする。人間が作ったブロックのプログラムを黙って変えないため、
// 日本語にせずに誤りにする（ブロックは変えない）。
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { UNSUPPORTED_COMMAND_ERROR_ID } from '../../../../src/lib/dncl/dncl-validator';
import { rubyToDncl } from '../../../../src/lib/dncl/ruby-to-dncl';
import { loadPrism } from '../../../../src/lib/prism-parser';

beforeAll(() => loadPrism());

const dToR = (src) => dnclToRuby(src).ruby;
const rToD = (src) => rubyToDncl(src).dncl;
const errorsOf = (src) => rubyToDncl(src).errors;

const SAY_MESSAGE = '「言う」は日本語タブでは使えないブロックです。コンソールの「(…) を表示する」を使ってください。';
const ASK_MESSAGE =
    '「聞いて待つ」と「答え」は日本語タブでは使えないブロックです。コンソールの「入力する」を使ってください。';

describe('Display matrix: the say block is an error in the Japanese tab (#2623)', () => {
    test.each([
        ['say(@a, 2)', 'say'],
        ['say(@a)', 'say'],
        ['puts(@a)', 'puts'],
        ['print(@a)', 'print'],
        ['p(@a)', 'p'],
    ])('%s is told as the say block', (ruby, name) => {
        expect(errorsOf(ruby)).toEqual([
            { line: 1, column: 1, id: UNSUPPORTED_COMMAND_ERROR_ID, name, message: SAY_MESSAGE },
        ]);
    });

    test('the say block inside a loop is told on its line', () => {
        const errors = errorsOf('3.times do\n  say("a", 2)\nend');
        expect(errors.map((e) => [e.line, e.name, e.message])).toEqual([[2, 'say', SAY_MESSAGE]]);
    });
});

describe('Input matrix: ask and answer are errors in the Japanese tab (#2623)', () => {
    test('ask("") and the answer on the next line', () => {
        const errors = errorsOf('ask("")\n@x = answer');
        expect(errors.length).toBeGreaterThan(0);
        expect(errors.every((e) => e.message === ASK_MESSAGE)).toBe(true);
        expect(errors[0]).toMatchObject({ line: 1, id: UNSUPPORTED_COMMAND_ERROR_ID, name: 'ask' });
    });

    test('ask with a question', () => {
        expect(errorsOf('ask("名前は?")')).toEqual([
            { line: 1, column: 1, id: UNSUPPORTED_COMMAND_ERROR_ID, name: 'ask', message: ASK_MESSAGE },
        ]);
    });
});

describe('Display matrix: the console stays 表示する / 【外部からの入力】', () => {
    test('表示する(a) → console.puts(@a)', () => {
        expect(dToR('表示する(a)')).toBe('console.puts(@a)');
    });

    test('表示する(a, "は", b) → console.puts(@a.to_s + "は" + @b.to_s)', () => {
        expect(dToR('表示する(a, "は", b)')).toBe('console.puts(@a.to_s + "は" + @b.to_s)');
    });

    test('Ruby console.puts(@a) → DNCL → Ruby stable as console.puts(@a)', () => {
        const ruby1 = 'console.puts(@a)';
        expect(rToD(ruby1)).toBe('表示する(a)');
        expect(dToR(rToD(ruby1))).toBe(ruby1);
    });

    test('Ruby console.gets → 【外部からの入力】', () => {
        expect(rToD('@x = console.gets')).toBe('x = 【外部からの入力】');
        expect(rToD('@n = console.gets.to_i')).toBe('n = 【整数を入力】');
    });
});

describe('Japanese typed with the Ruby name of the say block (#2623)', () => {
    test('say("a") in the Japanese tells the say block', () => {
        const { ruby, errors } = dnclToRuby('say("a")');
        expect(ruby).toBeNull();
        expect(errors.map((e) => [e.id, e.name, e.message])).toEqual([
            [UNSUPPORTED_COMMAND_ERROR_ID, 'say', SAY_MESSAGE],
        ]);
    });
});
