/* eslint-env jest */
// The run counts of the Japanese tab: how many times each line ran, as a badge right of its line
// number (docs/dncl/design.md, "8. トレースと実行回数" の「実行回数」).
import ExecutionTrace from '@smalruby/scratch-vm/src/smalruby/execution-trace';
import { EventEmitter } from 'events';
import {
    DnclRunCounts,
    RUN_COUNT_CLASS,
    RUN_COUNT_HIDDEN_CLASS,
    RUN_COUNT_STALE_CLASS,
    RUN_COUNT_ZERO_CLASS,
} from '../../../../src/containers/ruby-tab/dncl-run-counts';
import { DnclSourceMap } from '../../../../src/lib/dncl/dncl-source-map';

// Japanese             Ruby
// (1) goukei ← 0       1: @goukei = 0
// (2) 3 回繰り返す:     2: 3.times do
// (3) ｜goukei ← 1     3:   @goukei = 1
// (4) 表示する(goukei)  4: end
//                      5: puts @goukei
const ja = ['goukei ← 0', '3 回繰り返す:', '｜goukei ← 1', '表示する(goukei)'].join('\n');
const ruby = ['@goukei = 0', '3.times do', '  @goukei = 1', 'end', 'puts @goukei'].join('\n');
const sourceMap = new DnclSourceMap([1, 2, 3, 2, 4], 4, { ja, ruby });
const RUBY_LINES = { set: 1, repeat: 2, change: 3, say: 5 };

const blocksOf = (extra = {}) => {
    const all = {
        set: { id: 'set', opcode: 'data_setvariableto', parent: null },
        repeat: { id: 'repeat', opcode: 'control_repeat', parent: 'set' },
        change: { id: 'change', opcode: 'data_setvariableto', parent: 'repeat' },
        times: { id: 'times', opcode: 'math_whole_number', parent: 'repeat', shadow: true },
        say: { id: 'say', opcode: 'smalrubyConsole_puts', parent: 'repeat' },
        ...extra,
    };
    return { _blocks: all, getBlock: (id) => all[id], resetCache: () => {} };
};

const makeEditor = () => {
    const sets = [];
    let current = [];
    return {
        sets,
        current: () => current,
        createDecorationsCollection: () => ({
            set: (decorations) => {
                current = decorations;
                sets.push(decorations);
            },
            clear: () => {
                current = [];
            },
            getRanges: () => current.map((d) => d.range),
        }),
    };
};

const setup = ({ active = true, extraBlocks } = {}) => {
    const runtime = new EventEmitter();
    runtime.targets = [];
    runtime.getIsHat = (opcode) => opcode === 'event_whenflagclicked';
    const target = { id: 'sprite', blocks: blocksOf(extraBlocks), variables: {} };
    runtime.targets = [target];
    const vm = { runtime, editingTarget: target };
    const editor = makeEditor();
    const view = new DnclRunCounts({ vm, getEditor: () => editor, isActive: () => active });
    const converter = { getLineForBlockId: (id) => RUBY_LINES[id] || null };
    const trace = ExecutionTrace.of(runtime);
    const run = () => view.startRun({ converter, code: ruby, sourceMap });
    // The blocks that ran, as the VM counts them.
    const ran = (counts) => {
        for (const [id, count] of Object.entries(counts)) trace.counts.set(id, count);
        runtime.emit('PROJECT_RUN_STOP');
    };
    const badges = () =>
        editor
            .current()
            .map((d) => ({ line: d.range.startLineNumber, className: d.options.linesDecorationsClassName }));
    return { runtime, view, editor, trace, run, ran, badges };
};

const classOf = (count, ...more) => [RUN_COUNT_CLASS, `${RUN_COUNT_CLASS}-${count}`, ...more].join(' ');

afterEach(() => {
    document.head.querySelectorAll('style[data-dncl-run-counts]').forEach((el) => el.remove());
});

describe('DnclRunCounts', () => {
    test('records nothing and shows nothing while the switch is off', () => {
        const { view, trace, run, ran, badges } = setup();
        view.setReadMode(true);
        run();
        expect(trace.enabled).toBe(false);
        ran({ set: 1 });
        expect(badges()).toEqual([]);
    });

    test('shows the count of each line of the program right of its line number, in the read mode', () => {
        const { view, trace, run, ran, badges } = setup();
        view.setShown(true);
        view.setReadMode(true);
        run();
        expect(trace.enabled).toBe(true);
        // Before anything ran, every line of the program is 0 (the shadow and the else have no badge).
        ran({ set: 1, repeat: 3, change: 3 });
        expect(badges()).toEqual([
            { line: 1, className: classOf(1) },
            { line: 2, className: classOf(3) },
            { line: 3, className: classOf(3) },
            { line: 4, className: classOf(0, RUN_COUNT_ZERO_CLASS) },
        ]);
    });

    test('writes the numbers of the badges in a style sheet', () => {
        const { view, run, ran } = setup();
        view.setShown(true);
        view.setReadMode(true);
        run();
        ran({ set: 1, repeat: 12 });
        const css = document.head.querySelector('style[data-dncl-run-counts]').textContent;
        expect(css).toContain(`.${RUN_COUNT_CLASS}-12::before { content: "12"; }`);
        expect(css).toContain(`.${RUN_COUNT_CLASS}-1::before { content: "1"; }`);
        expect(css).toContain(`.${RUN_COUNT_CLASS}-0::before { content: "0"; }`);
    });

    test('a hat is not a line that runs', () => {
        const { view, run, ran, badges } = setup({
            extraBlocks: { hat: { id: 'hat', opcode: 'event_whenflagclicked', parent: null } },
        });
        RUBY_LINES.hat = 1;
        try {
            view.setShown(true);
            view.setReadMode(true);
            run();
            ran({});
            expect(badges().map((b) => b.line)).toEqual([1, 2, 3, 4]);
        } finally {
            delete RUBY_LINES.hat;
        }
    });

    test('hides the badges in the write mode and shows them again in the read mode', () => {
        const { view, run, ran, badges } = setup();
        view.setShown(true);
        view.setReadMode(true);
        run();
        ran({ set: 1 });
        view.setReadMode(false);
        expect(badges()[0]).toEqual({ line: 1, className: classOf(1, RUN_COUNT_HIDDEN_CLASS) });
        view.setReadMode(true);
        expect(badges()[0]).toEqual({ line: 1, className: classOf(1) });
    });

    test('an edit in the write mode moves the hidden badges with their lines', () => {
        const { view, editor, run, ran, badges } = setup();
        view.setShown(true);
        view.setReadMode(true);
        run();
        ran({ set: 1, repeat: 3 });
        view.setReadMode(false);
        // The editor moved the decorations with the lines (a line was put in at the top).
        const moved = editor.current().map((d) => ({
            ...d,
            range: {
                ...d.range,
                startLineNumber: d.range.startLineNumber + 1,
                endLineNumber: d.range.endLineNumber + 1,
            },
        }));
        editor.createDecorationsCollection().set(moved);
        view.textChanged({ isFlush: false });
        view.setReadMode(true);
        expect(badges()[0]).toEqual({ line: 2, className: classOf(1, RUN_COUNT_STALE_CLASS) });
    });

    test('the badges keep the lines where the editor moved them after more than one edit', () => {
        const { view, editor, run, ran, badges } = setup();
        view.setShown(true);
        view.setReadMode(true);
        run();
        ran({ set: 1, repeat: 3 });
        view.setReadMode(false);
        // Two edits, each putting a line in at the top: the editor moves the decorations each time.
        const moveDown = () =>
            editor.createDecorationsCollection().set(
                editor.current().map((d) => ({
                    ...d,
                    range: {
                        ...d.range,
                        startLineNumber: d.range.startLineNumber + 1,
                        endLineNumber: d.range.endLineNumber + 1,
                    },
                })),
            );
        moveDown();
        view.textChanged({ isFlush: false });
        moveDown();
        view.textChanged({ isFlush: false });
        // Drawn again in the read mode, the badges stay on the lines they moved to.
        view.setReadMode(true);
        expect(badges()[0]).toEqual({ line: 3, className: classOf(1, RUN_COUNT_STALE_CLASS) });
    });

    test('follows the counts while the program runs', () => {
        const { runtime, view, trace, run, badges } = setup();
        view.setShown(true);
        view.setReadMode(true);
        run();
        trace.counts.set('change', 2);
        view.refresh();
        expect(badges()[2]).toEqual({ line: 3, className: classOf(2) });
        trace.counts.set('change', 3);
        runtime.emit('PROJECT_RUN_STOP');
        expect(badges()[2]).toEqual({ line: 3, className: classOf(3) });
    });

    test('the stop of the whole program takes the counts away and stops recording', () => {
        const { runtime, view, trace, run, ran, badges } = setup();
        view.setShown(true);
        view.setReadMode(true);
        run();
        ran({ set: 1 });
        runtime.emit('PROJECT_STOP_ALL');
        expect(badges()).toEqual([]);
        expect(trace.enabled).toBe(false);
    });

    test('a new run starts the counts over', () => {
        const { view, trace, run, ran, badges } = setup();
        view.setShown(true);
        view.setReadMode(true);
        run();
        ran({ set: 1, repeat: 3 });
        run();
        expect(trace.counts.size).toBe(0);
        expect(badges()[1]).toEqual({ line: 2, className: classOf(0, RUN_COUNT_ZERO_CLASS) });
    });

    test('an edit of the program keeps the counts of the last run, faint, where the lines went', () => {
        const { view, editor, trace, run, ran, badges } = setup();
        view.setShown(true);
        view.setReadMode(true);
        run();
        ran({ set: 1, repeat: 3 });
        // The editor moved the decorations with the lines (a line was put in at the top).
        const moved = editor.current().map((d) => ({
            ...d,
            range: {
                ...d.range,
                startLineNumber: d.range.startLineNumber + 1,
                endLineNumber: d.range.endLineNumber + 1,
            },
        }));
        editor.createDecorationsCollection().set(moved);
        view.textChanged({ isFlush: false });
        expect(view.stale).toBe(true);
        expect(badges()[0]).toEqual({ line: 2, className: classOf(1, RUN_COUNT_STALE_CLASS) });
        // The run goes on with the old blocks; the faint badges stay as they are.
        trace.counts.set('set', 5);
        view.refresh();
        expect(badges()[0]).toEqual({ line: 2, className: classOf(1, RUN_COUNT_STALE_CLASS) });
        run();
        expect(view.stale).toBe(false);
    });

    test('a program put in whole (another sprite) takes the counts away', () => {
        const { view, run, ran, badges } = setup();
        view.setShown(true);
        view.setReadMode(true);
        run();
        ran({ set: 1 });
        view.textChanged({ isFlush: true });
        expect(badges()).toEqual([]);
    });

    test('turning the switch off stops recording and takes the badges away', () => {
        const { view, trace, run, ran, badges } = setup();
        view.setShown(true);
        view.setReadMode(true);
        run();
        ran({ set: 1 });
        view.setShown(false);
        expect(trace.enabled).toBe(false);
        expect(badges()).toEqual([]);
    });

    test('stopRecording stops the trace (the Ruby tab runs, the Japanese mode is left)', () => {
        const { view, trace, run, ran, badges } = setup();
        view.setShown(true);
        view.setReadMode(true);
        run();
        ran({ set: 1 });
        view.stopRecording();
        expect(trace.enabled).toBe(false);
        expect(badges()).toEqual([]);
    });

    test('outside the Japanese mode a run records nothing', () => {
        const { view, trace, run } = setup({ active: false });
        view.setShown(true);
        view.setReadMode(true);
        run();
        expect(trace.enabled).toBe(false);
    });

    test('the lines of another Ruby (the definitions put in the written order) give no badge', () => {
        const { view, ran, badges, trace } = setup();
        view.setShown(true);
        view.setReadMode(true);
        view.startRun({ converter: { getLineForBlockId: () => 1 }, code: 'other', sourceMap });
        expect(trace.enabled).toBe(true);
        ran({ set: 1 });
        expect(badges()).toEqual([]);
    });

    test('dispose stops listening and recording', () => {
        const { runtime, view, trace, run } = setup();
        view.setShown(true);
        view.setReadMode(true);
        run();
        view.dispose();
        expect(trace.enabled).toBe(false);
        expect(runtime.listenerCount('PROJECT_STOP_ALL')).toBe(0);
        expect(runtime.listenerCount('BEFORE_STEP')).toBe(0);
        expect(document.head.querySelector('style[data-dncl-run-counts]')).toBeNull();
    });
});
