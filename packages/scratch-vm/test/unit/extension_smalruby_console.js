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
            ['makeTable', 'command'],
            ['tableItem', 'reporter'],
            ['setTableItem', 'command'],
            ['tableColumns', 'reporter'],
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

// The table blocks (issue #3675): one list read as rows of the same number of columns.
const makeTableRuntime = () => {
    const { runtime, blocks } = makeRuntime();
    const Sprite = require('../../src/sprites/sprite');
    const RenderedTarget = require('../../src/sprites/rendered-target');
    const stage = new RenderedTarget(new Sprite(null, runtime), runtime);
    stage.isStage = true;
    const sprite = new RenderedTarget(new Sprite(null, runtime), runtime);
    runtime.targets = [stage, sprite];
    runtime.setEditingTarget(sprite);
    stage.createVariable('list-id', '点数', 'list');
    const list = stage.lookupVariableById('list-id');
    return { runtime, blocks, util: { target: sprite }, list };
};

test('makeTable makes one row of zeros and remembers the columns', (t) => {
    const { blocks, util, list } = makeTableRuntime();
    list.value = [1, 2];
    blocks.makeTable({ LIST: '点数', COLUMNS: 3 }, util);
    t.same(list.value, [0, 0, 0]);
    t.equal(blocks.tableColumns({ LIST: '点数' }, util), 3);
    t.end();
});

test('tableItem reads the row and the column of the rows of the list', (t) => {
    const { blocks, util, list } = makeTableRuntime();
    blocks.makeTable({ LIST: '点数', COLUMNS: 3 }, util);
    list.value = [80, 72, 91, 65, 88, 70];
    t.equal(blocks.tableItem({ LIST: '点数', ROW: 2, COLUMN: 3 }, util), 70);
    t.equal(blocks.tableItem({ LIST: '点数', ROW: 1, COLUMN: 1 }, util), 80);
    t.end();
});

test('tableItem is empty out of the table, or before makeTable', (t) => {
    const { blocks, util, list } = makeTableRuntime();
    list.value = [80, 72, 91];
    t.equal(blocks.tableItem({ LIST: '点数', ROW: 1, COLUMN: 1 }, util), '');
    blocks.makeTable({ LIST: '点数', COLUMNS: 3 }, util);
    list.value = [80, 72, 91];
    t.equal(blocks.tableItem({ LIST: '点数', ROW: 1, COLUMN: 4 }, util), '');
    t.equal(blocks.tableItem({ LIST: '点数', ROW: 2, COLUMN: 1 }, util), '');
    t.equal(blocks.tableItem({ LIST: '点数', ROW: 0, COLUMN: 1 }, util), '');
    t.equal(blocks.tableItem({ LIST: 'ない', ROW: 1, COLUMN: 1 }, util), '');
    t.end();
});

test('setTableItem writes in the table and does nothing out of it', (t) => {
    const { blocks, util, list } = makeTableRuntime();
    blocks.makeTable({ LIST: '点数', COLUMNS: 2 }, util);
    list.value = [0, 0, 0, 0];
    blocks.setTableItem({ LIST: '点数', ROW: 2, COLUMN: 1, VALUE: 5 }, util);
    t.same(list.value, [0, 0, 5, 0]);
    blocks.setTableItem({ LIST: '点数', ROW: 3, COLUMN: 1, VALUE: 9 }, util);
    blocks.setTableItem({ LIST: '点数', ROW: 1, COLUMN: 3, VALUE: 9 }, util);
    t.same(list.value, [0, 0, 5, 0]);
    t.end();
});

test('the list menu has the lists of the sprite and the stage', (t) => {
    const { blocks, runtime } = makeTableRuntime();
    runtime.getEditingTarget().createVariable('own-id', 'メモ', 'list');
    t.same(blocks.getListMenu(), ['メモ', '点数']);
    t.end();
});
