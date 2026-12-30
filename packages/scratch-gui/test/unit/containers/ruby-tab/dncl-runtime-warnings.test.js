/* eslint-env jest */
// The runtime warnings of the Japanese tab: from the violation of the VM to the console
// row and the wavy line of the editor (Issue #2782).
import RuntimeChecks from '@smalruby/scratch-vm/src/smalruby/runtime-checks';
import { EventEmitter } from 'events';
import { createIntl } from 'react-intl';
import { GO_TO_LINE_EVENT, WARNING_EVENT } from '../../../../src/components/smalruby-console/smalruby-console.jsx';
import { DNCL_RUNTIME_WARNING_OWNER } from '../../../../src/containers/ruby-tab/constants';
import { DnclRuntimeWarnings, FLUSH_MS } from '../../../../src/containers/ruby-tab/dncl-runtime-warnings';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import ja from '../../../../src/locales/ja';

const PROGRAM = [
    '回数 = 0',
    '言う内容 = 【外部からの入力】',
    'j を 1 から 要素数(言う内容) まで 1 ずつ増やしながら繰り返す:',
    '    表示する(言う内容[回数 - 1])',
    '    回数 += 1',
].join('\n');

const blocks = {
    say: { id: 'say', opcode: 'smalrubyConsole_puts', parent: 'loop', inputs: { TEXT: { block: 'letter' } } },
    letter: {
        id: 'letter',
        opcode: 'operator_letter_of',
        parent: 'say',
        inputs: { STRING: { block: 'var' }, LETTER: { block: 'plus' } },
    },
    var: { id: 'var', opcode: 'data_variable', parent: 'letter', fields: { VARIABLE: { value: '言う内容' } } },
    // The "+ 1" the conversion puts into an index counted from 0.
    plus: { id: 'plus', opcode: 'operator_add', parent: 'letter', comment: 'c1', inputs: {} },
    loop: { id: 'loop', opcode: 'control_while', parent: null },
};

const makeEditor = (text) => {
    let value = text;
    const lines = () => value.split('\n');
    const model = {
        getValue: () => value,
        getLineCount: () => lines().length,
        getLineFirstNonWhitespaceColumn: (n) => lines()[n - 1].search(/\S/) + 1,
        getLineMaxColumn: (n) => lines()[n - 1].length + 1,
    };
    return {
        getModel: () => model,
        setValue: (v) => {
            value = v;
        },
        revealLineInCenter: jest.fn(),
        setPosition: jest.fn(),
        focus: jest.fn(),
    };
};

const setup = ({ japanese = PROGRAM, active = true, unnumbered = 0 } = {}) => {
    const runtime = new EventEmitter();
    runtime._primitives = { operator_letter_of: () => '' };
    runtime.targets = [];
    const target = {
        id: 'sprite',
        blocks: { getBlock: (id) => blocks[id] },
        comments: { c1: { text: '@ruby:array:index' } },
    };
    runtime.getTargetById = (id) => (id === 'sprite' ? target : null);
    const vm = { runtime, editingTarget: target };
    const editor = makeEditor(japanese);
    const monaco = { MarkerSeverity: { Warning: 4 }, editor: { setModelMarkers: jest.fn() } };
    const warnings = new DnclRuntimeWarnings({
        vm,
        getEditor: () => editor,
        getMonaco: () => monaco,
        getIntl: () => createIntl({ locale: 'ja', messages: ja }),
        isActive: () => active,
        getUnnumberedLineCount: () => unnumbered,
    });
    const { ruby, sourceMap } = dnclToRuby(japanese);
    const sayLine = ruby.split('\n').findIndex((line) => line.includes('console.puts')) + 1;
    const converter = { getLineForBlockId: (id) => (id === 'say' ? sayLine : null) };
    const told = [];
    runtime.on(WARNING_EVENT, (warning) => told.push(warning));
    const violate = (index = 0, blockId = 'letter', stopped = false) =>
        runtime.emit(RuntimeChecks.RUNTIME_CHECK_VIOLATION, {
            checkId: 'C1',
            message: 'indexOutOfRange',
            opcode: 'operator_letter_of',
            blockId,
            targetId: 'sprite',
            values: { kind: 'string', operation: 'read', index, length: 3 },
            stopped,
        });
    return { converter, editor, monaco, ruby, runtime, sourceMap, told, violate, warnings };
};

const lastMarkers = (monaco) => {
    const calls = monaco.editor.setModelMarkers.mock.calls.filter((c) => c[1] === DNCL_RUNTIME_WARNING_OWNER);
    return calls.length ? calls[calls.length - 1][2] : [];
};

describe('DnclRuntimeWarnings', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    test('tells the example of the EPIC on line (04), once with a count, and draws a wavy line', () => {
        const { converter, monaco, ruby, runtime, sourceMap, told, violate, warnings } = setup();
        warnings.startRun({ converter, code: ruby, sourceMap, japanese: PROGRAM });
        expect(RuntimeChecks.of(runtime).enabled).toBe(true);

        violate(0);
        violate(0);
        jest.advanceTimersByTime(FLUSH_MS);
        violate(0);
        warnings.flush();

        expect(told).toEqual([
            {
                key: 'C1:line:4',
                text: '言う内容[-1]: 添字 -1 は範囲の外です。言う内容 は 3 文字なので、添字は 0 から 2 までです。空の文字として続けます。',
                line: 4,
                // The line number as the editor shows it (padded to 2 digits).
                label: '(04)',
                count: 2,
            },
            expect.objectContaining({ key: 'C1:line:4', count: 1 }),
        ]);
        expect(lastMarkers(monaco)).toEqual([
            expect.objectContaining({ startLineNumber: 4, startColumn: 5, endLineNumber: 4, severity: 4 }),
        ]);
        warnings.dispose();
    });

    test('tells a text index that reaches the "+ 1" of the conversion as C2 (#2824)', () => {
        const { converter, ruby, runtime, sourceMap, told, warnings } = setup();
        warnings.startRun({ converter, code: ruby, sourceMap, japanese: PROGRAM });
        runtime.emit(RuntimeChecks.RUNTIME_CHECK_VIOLATION, {
            checkId: 'C4',
            message: 'textInCalculation',
            opcode: 'operator_add',
            blockId: 'plus',
            targetId: 'sprite',
            values: { operation: 'add', left: 'x', right: 1, notNumber: ['left'], result: '1' },
        });
        warnings.flush();
        expect(told).toEqual([
            expect.objectContaining({
                key: 'C2:line:4',
                text: '言う内容["x"]: 添字 "x" は数ではありません。0 として読み、添字 0 として続けます。',
                line: 4,
            }),
        ]);
        warnings.dispose();
    });

    test('counts from 1 with the setting of the indexes from 1 (D8)', () => {
        const japanese = `# すべての配列の添字は 1 から始まる。\n${PROGRAM}`;
        const { converter, ruby, sourceMap, told, violate, warnings } = setup({ japanese });
        warnings.startRun({ converter, code: ruby, sourceMap, japanese });
        violate(0);
        warnings.flush();
        expect(told[0].text).toMatch(/^言う内容\[0\]: 添字 0 は範囲の外です。.*添字は 1 から 3 までです。/);
        expect(told[0].line).toBe(5);
        warnings.dispose();
    });

    test('tells a warning without a line when the source map is of another Ruby', () => {
        const { converter, ruby, sourceMap, told, violate, warnings } = setup();
        warnings.startRun({ converter, code: `${ruby}\n@x = 1`, sourceMap, japanese: PROGRAM });
        violate(0);
        warnings.flush();
        expect(told).toEqual([expect.objectContaining({ key: 'C1:block:letter', line: null, label: null })]);
        warnings.dispose();
    });

    test('tells nothing in the Ruby mode or before a run, and stops the checks', () => {
        const ruby = setup({ active: false });
        ruby.warnings.startRun({
            converter: ruby.converter,
            code: ruby.ruby,
            sourceMap: ruby.sourceMap,
            japanese: PROGRAM,
        });
        ruby.violate(0);
        ruby.warnings.flush();
        expect(ruby.told).toEqual([]);
        ruby.warnings.stopChecks();
        expect(RuntimeChecks.of(ruby.runtime).enabled).toBe(false);
        ruby.warnings.dispose();

        const notRun = setup();
        notRun.violate(0);
        notRun.warnings.flush();
        expect(notRun.told).toEqual([]);
        notRun.warnings.dispose();
    });

    // The blocks run without `startRun` after a lesson ended: a script pressed in the code tab
    test('goOn: the checks no longer stop the program, and the same block is told in the usual words', () => {
        const { converter, monaco, ruby, runtime, sourceMap, told, violate, warnings } = setup();
        const setStopOn = jest.spyOn(RuntimeChecks.of(runtime), 'setStopOn');
        warnings.goOn();
        expect(setStopOn).not.toHaveBeenCalled();
        warnings.startRun({ converter, code: ruby, sourceMap, japanese: PROGRAM, stopOn: ['C1'] });
        expect(setStopOn).toHaveBeenLastCalledWith(['C1']);
        violate(0, 'letter', true);
        warnings.flush();
        warnings.goOn();
        expect(setStopOn).toHaveBeenLastCalledWith([]);
        expect(RuntimeChecks.of(runtime).enabled).toBe(true);
        expect(lastMarkers(monaco)).toEqual([]);
        violate(0);
        warnings.flush();
        expect(told.map(({ text }) => text)).toEqual([
            expect.stringMatching(/ここで止まりました。$/),
            expect.stringMatching(/続けます。$/),
        ]);
        expect(lastMarkers(monaco)).toEqual([expect.objectContaining({ message: told[1].text })]);
        warnings.dispose();
    });

    test('takes the wavy lines off when cleared and draws them again on the next violation', () => {
        const { converter, monaco, ruby, sourceMap, violate, warnings } = setup();
        warnings.startRun({ converter, code: ruby, sourceMap, japanese: PROGRAM });
        violate(0);
        warnings.clearMarkers();
        expect(lastMarkers(monaco)).toEqual([]);
        violate(0);
        expect(lastMarkers(monaco)).toHaveLength(1);
        // Running again takes them off.
        warnings.startRun({ converter, code: ruby, sourceMap, japanese: PROGRAM });
        expect(lastMarkers(monaco)).toEqual([]);
        warnings.dispose();
    });

    test('draws the wavy line again on the line of the code when the program is edited while it runs', () => {
        const { converter, editor, monaco, ruby, sourceMap, violate, warnings } = setup();
        warnings.startRun({ converter, code: ruby, sourceMap, japanese: PROGRAM });
        violate(0);
        expect(lastMarkers(monaco)).toEqual([expect.objectContaining({ startLineNumber: 4 })]);
        // A line is put on the top: editing takes the wavy line off.
        editor.setValue(`x = 1\n${PROGRAM}`);
        warnings.clearMarkers();
        violate(0);
        expect(lastMarkers(monaco)).toEqual([expect.objectContaining({ startLineNumber: 5 })]);
        warnings.dispose();
    });

    // A lesson runs the program with the choices in its blanks and the rules of the course on its top; the editor keeps
    // showing the blanks (#5808)
    describe('a lesson which shows another text than it runs', () => {
        const RULE = '# すべての配列の添字は 0 から始まる。';
        const FILLED = '    表示する(言う内容[回数 - 1])';
        const runBlanks = (after = []) => {
            const rows = [...PROGRAM.split('\n'), ...after];
            const shown = rows.map((row, i) => (i === 3 ? '    表示する(【ア】)' : row)).join('\n');
            const japanese = [RULE, ...rows].join('\n');
            const lesson = setup({ japanese });
            lesson.editor.setValue(shown);
            const { converter, ruby, sourceMap, warnings } = lesson;
            warnings.startRun({ converter, code: ruby, sourceMap, japanese, shown });
            return { ...lesson, japanese };
        };

        test.each([
            ['stops', true],
            ['goes on', false],
        ])('tells the line of a blank when the program %s', (_name, stopped) => {
            const { monaco, told, violate, warnings } = runBlanks();
            violate(0, 'letter', stopped);
            warnings.flush();
            expect(told).toEqual([expect.objectContaining({ key: 'C1:line:4', line: 4, label: '(04)' })]);
            expect(lastMarkers(monaco)).toEqual([expect.objectContaining({ startLineNumber: 4 })]);
            warnings.dispose();
        });

        test('does not take another line with the same code as the choice', () => {
            const { told, violate, warnings } = runBlanks([FILLED]);
            violate(0);
            warnings.flush();
            expect(told).toEqual([expect.objectContaining({ line: 4 })]);
            warnings.dispose();
        });

        // The editor gives no number to the rules the student pasted on the top: (01) is the line after them
        test('tells the number the editor shows, and marks the line under the rules', () => {
            const japanese = `${RULE}\n${PROGRAM}`;
            const { converter, monaco, ruby, sourceMap, told, violate, warnings } = setup({
                japanese,
                unnumbered: 1,
            });
            warnings.startRun({ converter, code: ruby, sourceMap, japanese, shown: japanese });
            violate(0);
            warnings.flush();
            expect(told).toEqual([expect.objectContaining({ line: 5, label: '(04)' })]);
            expect(lastMarkers(monaco)).toEqual([expect.objectContaining({ startLineNumber: 5 })]);
            warnings.dispose();
        });

        test('finds the line by its code once the lesson ended and the editor has the choices', () => {
            const { editor, japanese, monaco, violate, warnings } = runBlanks();
            editor.setValue(japanese);
            violate(0);
            expect(lastMarkers(monaco)).toEqual([expect.objectContaining({ startLineNumber: 5 })]);
            warnings.dispose();
        });
    });

    test('moves the editor to the line pressed in the console', () => {
        const { editor, runtime, warnings } = setup();
        runtime.emit(GO_TO_LINE_EVENT, 4);
        expect(editor.revealLineInCenter).toHaveBeenCalledWith(4);
        expect(editor.setPosition).toHaveBeenCalledWith({ lineNumber: 4, column: 1 });
        expect(editor.focus).toHaveBeenCalled();
        warnings.dispose();
    });
});
