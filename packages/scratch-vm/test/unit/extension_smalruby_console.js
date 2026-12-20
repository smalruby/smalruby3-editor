const test = require('tap').test;

const Runtime = require('../../src/engine/runtime');
const SmalrubyConsoleBlocks = require('../../src/extensions/smalruby_console/index.js');

const makeRuntime = () => {
    const runtime = new Runtime();
    const blocks = new SmalrubyConsoleBlocks(runtime);
    return { runtime, blocks };
};

test('getInfo has the blocks of the console', (t) => {
    const { blocks } = makeRuntime();
    const info = blocks.getInfo();
    t.equal(info.id, 'smalrubyConsole');
    t.same(
        info.blocks.filter((b) => typeof b === 'object').map((b) => [b.opcode, b.blockType]),
        [
            ['print', 'command'],
            ['input', 'reporter'],
            ['inputInteger', 'reporter'],
            ['histogram', 'command'],
            ['chart', 'command'],
        ],
    );
    t.ok(info.translationMap.ja);
    t.ok(info.translationMap['ja-Hira']);
    t.end();
});

test('print starts with the same greeting as the say block', (t) => {
    // The say block's default text is the ASCII `!` in ja / ja-Hira, so the console matches it
    const translations = require('../../src/extensions/smalruby_console/translations.json');
    t.equal(translations.ja['smalrubyConsole.print.defaultText'], 'こんにちは!');
    t.equal(translations['ja-Hira']['smalrubyConsole.print.defaultText'], 'こんにちは!');
    t.end();
});

test('print emits the line as a string', (t) => {
    const { runtime, blocks } = makeRuntime();
    const lines = [];
    runtime.on(SmalrubyConsoleBlocks.PRINT_EVENT, (text) => lines.push(text));
    blocks.print({ TEXT: 'こんにちは' });
    blocks.print({ TEXT: 3 });
    t.same(lines, ['こんにちは', '3']);
    t.end();
});

test('input asks a question with no words and reports the answer', (t) => {
    const { runtime, blocks } = makeRuntime();
    const target = { visible: false, isStage: false };
    const questions = [];
    runtime.on('QUESTION', (question) => {
        questions.push(question);
        if (question !== null) runtime.emit('ANSWER', 'ルビー');
    });
    blocks.input({}, { target }).then((answer) => {
        t.same(questions, ['']);
        t.equal(answer, 'ルビー');
        t.equal(runtime._primitives.sensing_answer(), 'ルビー');
        t.end();
    });
});

test('inputs and questions of 聞いて待つ wait in the one queue', (t) => {
    const { runtime, blocks } = makeRuntime();
    const target = { visible: false, isStage: false };
    const questions = [];
    runtime.on('QUESTION', (question) => questions.push(question));
    const first = runtime._primitives.sensing_askandwait({ QUESTION: '名前は？' }, { target });
    const second = blocks.input({}, { target });
    t.same(questions, ['名前は？']);
    runtime.emit('ANSWER', 'a');
    t.same(questions, ['名前は？', '']);
    runtime.emit('ANSWER', 'b');
    Promise.all([first, second]).then(([, answer]) => {
        t.equal(answer, 'b');
        t.end();
    });
});

test('inputInteger reads the answer as an integer, as Ruby to_i (#2612)', (t) => {
    const cases = [
        ['41', 41],
        ['41.9', 41],
        ['-3', -3],
        ['+5', 5],
        ['  7', 7],
        ['1_000', 1000],
        ['41abc', 41],
        ['abc', 0],
        ['', 0],
        // Full-width, as typed with the IME on
        ['４１', 41],
        ['４１．９', 41],
        ['－３', -3],
        ['ー３', -3],
        ['\u2212３', -3],
        ['＋５', 5],
        ['\u3000７', 7],
    ];
    cases.forEach(([text, expected]) => {
        t.equal(SmalrubyConsoleBlocks.toInteger(text), expected, JSON.stringify(text));
    });
    t.end();
});

test('hasInteger tells whether toInteger finds digits (runtime check C5)', (t) => {
    ['0', '41abc', '  -3', '４１', 'ー３', '\u3000７'].forEach((text) =>
        t.ok(SmalrubyConsoleBlocks.hasInteger(text), text),
    );
    ['abc', '', ' ', '-', 'x1'].forEach((text) =>
        t.notOk(SmalrubyConsoleBlocks.hasInteger(text), JSON.stringify(text)),
    );
    t.end();
});

test('inputInteger asks a question with no words and reports the integer', (t) => {
    const { runtime, blocks } = makeRuntime();
    const target = { visible: false, isStage: false };
    runtime.on('QUESTION', (question) => {
        if (question !== null) runtime.emit('ANSWER', '４１');
    });
    blocks.inputInteger({}, { target }).then((value) => {
        t.equal(value, 41);
        // The answer itself (答え) stays as typed
        t.equal(runtime._primitives.sensing_answer(), '４１');
        t.end();
    });
});

test('the extension is registered as a builtin', (t) => {
    const builtins = {};
    require('../../src/extension-support/smalruby-extensions')(builtins);
    t.equal(builtins.smalrubyConsole(), SmalrubyConsoleBlocks);
    t.end();
});
