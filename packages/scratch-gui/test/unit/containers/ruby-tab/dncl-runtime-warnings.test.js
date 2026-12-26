/* eslint-env jest */
// The runtime warnings of the Japanese tab: from the violation of the VM to the console
// row and the wavy line of the editor (Issue #2782).
import RuntimeChecks from '@smalruby/scratch-vm/src/smalruby/runtime-checks';
import { EventEmitter } from 'events';
import { createIntl } from 'react-intl';
import {
    CLEAR_EVENT,
    GO_TO_LINE_EVENT,
    WARNING_EVENT,
} from '../../../../src/components/smalruby-console/smalruby-console.jsx';
import { DNCL_RUNTIME_WARNING_OWNER } from '../../../../src/containers/ruby-tab/constants';
import { DnclRuntimeWarnings, FLUSH_MS } from '../../../../src/containers/ruby-tab/dncl-runtime-warnings';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import ja from '../../../../src/locales/ja';
import smalrubyConsoleReducer, {
    addSmalrubyConsoleWarning,
    smalrubyConsoleInitialState,
} from '../../../../src/reducers/smalruby-console';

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

const setup = ({ japanese = PROGRAM, active = true } = {}) => {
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
    });
    const { ruby, sourceMap } = dnclToRuby(japanese);
    const sayLine = ruby.split('\n').findIndex((line) => line.includes('console.puts')) + 1;
    const converter = { getLineForBlockId: (id) => (id === 'say' ? sayLine : null) };
    const told = [];
    runtime.on(WARNING_EVENT, (warning) => told.push(warning));
    const violate = (index = 0, blockId = 'letter', stopped = false) =>
        runtime.emit(RuntimeChecks.RUNTIME_CHECK_VIOLATION, {
            stopped,
            checkId: 'C1',
            message: 'indexOutOfRange',
            opcode: 'operator_letter_of',
            blockId,
            targetId: 'sprite',
            values: { kind: 'string', operation: 'read', index, length: 3 },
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

    // The comments (the markers of the conversion) are on the sprite only, not on its clones.
    test('tells a text index on a clone as C2, as on its sprite', () => {
        const { converter, ruby, runtime, sourceMap, told, warnings } = setup();
        const original = runtime.getTargetById('sprite');
        original.isOriginal = true;
        const clone = { id: 'clone', isOriginal: false, blocks: original.blocks, comments: {} };
        clone.sprite = { clones: [original, clone] };
        runtime.getTargetById = (id) => (id === 'clone' ? clone : original);
        warnings.startRun({ converter, code: ruby, sourceMap, japanese: PROGRAM });
        runtime.emit(RuntimeChecks.RUNTIME_CHECK_VIOLATION, {
            checkId: 'C4',
            message: 'textInCalculation',
            opcode: 'operator_add',
            blockId: 'plus',
            targetId: 'clone',
            values: { operation: 'add', left: 'x', right: 1, notNumber: ['left'], result: '1' },
        });
        warnings.flush();
        expect(told).toEqual([expect.objectContaining({ key: 'C2:line:4', line: 4 })]);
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

    test('keeps the checks a run of the Ruby tab turned on when it watches no run (#2915)', () => {
        const { runtime, warnings } = setup();
        RuntimeChecks.of(runtime).enable();
        warnings.stopChecks();
        expect(RuntimeChecks.of(runtime).enabled).toBe(true);
        RuntimeChecks.of(runtime).disable();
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

    // A run that does not start (an error, or nothing to run): the warnings of the last run would be
    // taken for those of this one (Issue #4704).
    test('forgets the last run: the console is cleared, and a warning still waiting is not told', () => {
        const { converter, monaco, ruby, runtime, sourceMap, told, violate, warnings } = setup();
        const clear = jest.fn();
        runtime.on(CLEAR_EVENT, clear);
        warnings.startRun({ converter, code: ruby, sourceMap, japanese: PROGRAM, stopOnViolation: true });
        violate(0);
        warnings.forgetRun();
        expect(clear).toHaveBeenCalledTimes(1);
        expect(lastMarkers(monaco)).toEqual([]);
        expect(RuntimeChecks.of(runtime).enabled).toBe(false);
        jest.advanceTimersByTime(FLUSH_MS * 2);
        expect(told).toEqual([]);

        // The next run that starts tells its own warnings.
        warnings.startRun({ converter, code: ruby, sourceMap, japanese: PROGRAM });
        violate(0);
        warnings.flush();
        expect(told).toHaveLength(1);
        warnings.dispose();
    });

    test('forgetting clears the console with no run to forget (the checks of the Ruby tab stay)', () => {
        const { runtime, warnings } = setup();
        const clear = jest.fn();
        runtime.on(CLEAR_EVENT, clear);
        RuntimeChecks.of(runtime).enable();
        warnings.forgetRun();
        expect(clear).toHaveBeenCalledTimes(1);
        expect(RuntimeChecks.of(runtime).enabled).toBe(true);
        RuntimeChecks.of(runtime).disable();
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

    describe('stopping at a violation (a run started on the Japanese tab, Issue #4432)', () => {
        test('a run started on the Japanese tab stops at a violation it tells', () => {
            const { converter, ruby, runtime, sourceMap, warnings } = setup();
            warnings.startRun({ converter, code: ruby, sourceMap, japanese: PROGRAM, stopOnViolation: true });
            const stopWhen = RuntimeChecks.of(runtime).stopOnViolation;
            expect(typeof stopWhen).toBe('function');
            expect(
                stopWhen({
                    checkId: 'C1',
                    message: 'indexOutOfRange',
                    opcode: 'operator_letter_of',
                    blockId: 'letter',
                    targetId: 'sprite',
                    values: { kind: 'string', operation: 'read', index: 0, length: 3 },
                }),
            ).toBe(true);
            // A check without words in the Japanese mode does not stop the program without telling why.
            expect(stopWhen({ checkId: 'C99', message: 'unknown', blockId: 'letter', targetId: 'sprite' })).toBe(
                false,
            );
            warnings.dispose();
        });

        test('a run started elsewhere (the green flag on the Code tab) goes on', () => {
            const { converter, ruby, runtime, sourceMap, warnings } = setup();
            warnings.startRun({ converter, code: ruby, sourceMap, japanese: PROGRAM, stopOnViolation: true });
            warnings.startRun({ converter, code: ruby, sourceMap, japanese: PROGRAM });
            expect(RuntimeChecks.of(runtime).stopOnViolation).toBe(null);
            warnings.dispose();
        });

        test('ending the stop mode keeps the warnings told', () => {
            const { converter, ruby, runtime, sourceMap, told, violate, warnings } = setup();
            warnings.startRun({ converter, code: ruby, sourceMap, japanese: PROGRAM, stopOnViolation: true });
            warnings.endStopMode();
            expect(RuntimeChecks.of(runtime).stopOnViolation).toBe(null);
            expect(RuntimeChecks.of(runtime).enabled).toBe(true);
            violate(0);
            warnings.flush();
            expect(told).toHaveLength(1);
            warnings.dispose();
        });

        test('the warning it stopped at says it stopped there', () => {
            const { converter, ruby, sourceMap, told, violate, warnings } = setup();
            warnings.startRun({ converter, code: ruby, sourceMap, japanese: PROGRAM, stopOnViolation: true });
            violate(0, 'letter', true);
            warnings.flush();
            expect(told[0].text).toBe(
                '言う内容[-1]: 添字 -1 は範囲の外です。言う内容 は 3 文字なので、添字は 0 から 2 までです。ここで止めました。',
            );
            expect(told[0].stopped).toBe(true);
            warnings.dispose();
        });

        test('the violations after the stop mode ended are told on a row that says it goes on (#4711)', () => {
            const { converter, monaco, ruby, sourceMap, told, violate, warnings } = setup();
            warnings.startRun({ converter, code: ruby, sourceMap, japanese: PROGRAM, stopOnViolation: true });
            violate(0, 'letter', true);
            warnings.flush();
            // The user moves to the Code tab and presses the same block twice.
            warnings.endStopMode();
            violate(0);
            warnings.flush();
            violate(0);
            warnings.flush();

            const rows = told.reduce(
                (state, warning) => smalrubyConsoleReducer(state, addSmalrubyConsoleWarning(warning)),
                smalrubyConsoleInitialState,
            ).lines;
            expect(rows).toEqual([
                expect.objectContaining({
                    text: expect.stringMatching(/ここで止めました。$/),
                    label: '(04)',
                    count: 1,
                }),
                expect.objectContaining({
                    text: expect.stringMatching(/空の文字として続けます。$/),
                    label: '(04)',
                    count: 2,
                }),
            ]);
            expect(told.map(({ stopped }) => Boolean(stopped))).toEqual([true, false, false]);
            // One wavy line on the line, still saying it stopped there.
            expect(lastMarkers(monaco)).toEqual([
                expect.objectContaining({
                    startLineNumber: 4,
                    message: expect.stringMatching(/ここで止めました。$/),
                }),
            ]);
            warnings.dispose();
        });

        test('tells the stop and a violation going on before the flush apart (#4711)', () => {
            const { converter, ruby, sourceMap, told, violate, warnings } = setup();
            warnings.startRun({ converter, code: ruby, sourceMap, japanese: PROGRAM, stopOnViolation: true });
            violate(0, 'letter', true);
            warnings.endStopMode();
            violate(0);
            warnings.flush();
            expect(told.map(({ stopped, count }) => [Boolean(stopped), count])).toEqual([
                [true, 1],
                [false, 1],
            ]);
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
