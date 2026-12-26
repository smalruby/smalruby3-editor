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
    STEP_CURRENT_CLASS,
    TRACE_PICK_CLASS,
} from '../../../../src/containers/ruby-tab/dncl-run-counts';
import { stopKeepingTrace } from '../../../../src/lib/dncl/dncl-keep-trace';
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

// Each collection of decorations keeps its own: the first is the one of the badges.
const makeEditor = () => {
    const sets = [];
    const collections = [];
    const revealed = [];
    return {
        sets,
        revealed,
        collections,
        current: () => (collections[0] ? collections[0].decorations : []),
        getModel: () => ({ getLineContent: (line) => ja.split('\n')[line - 1] || '' }),
        revealLineInCenterIfOutsideViewport: (line) => revealed.push(line),
        createDecorationsCollection: () => {
            const collection = {
                decorations: [],
                set: (decorations) => {
                    collection.decorations = decorations;
                    if (collection === collections[0]) sets.push(decorations);
                },
                clear: () => {
                    collection.decorations = [];
                },
                getRanges: () => collection.decorations.map((d) => d.range),
            };
            collections.push(collection);
            return collection;
        },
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
    const traces = [];
    const stepStates = [];
    const view = new DnclRunCounts({
        vm,
        getEditor: () => editor,
        isActive: () => active,
        onTraceChange: (value) => traces.push(value),
        onStepChange: (value) => stepStates.push(value),
    });
    const converter = { getLineForBlockId: (id) => RUBY_LINES[id] || null };
    const trace = ExecutionTrace.of(runtime);
    const run = ({ stepping = false } = {}) => view.startRun({ converter, code: ruby, sourceMap, stepping });
    // The blocks that ran, as the VM counts them.
    const ran = (counts) => {
        for (const [id, count] of Object.entries(counts)) trace.counts.set(id, count);
        runtime.emit('PROJECT_RUN_STOP');
    };
    const badges = () =>
        editor
            .current()
            .map((d) => ({ line: d.range.startLineNumber, className: d.options.linesDecorationsClassName }));
    return { runtime, target, view, editor, trace, run, ran, badges, traces, stepStates };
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
        editor.collections[0].set(moved);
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
            editor.collections[0].set(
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

    test('a stop that keeps the trace (the ■ of the small screen after the run) leaves the counts', () => {
        const { runtime, view, trace, run, ran, badges, traces } = setup();
        view.setShown(true);
        view.setReadMode(true);
        run();
        ran({ set: 1, repeat: 1, change: 3, say: 1 });
        const vm = { runtime, stopAll: jest.fn(() => runtime.emit('PROJECT_STOP_ALL')) };
        stopKeepingTrace(vm);
        expect(vm.stopAll).toHaveBeenCalledTimes(1);
        expect(badges()[2]).toEqual({ line: 3, className: classOf(3) });
        expect(traces[traces.length - 1]).not.toBeNull();
        // The next stop is the stop of the PC again: it takes the counts away.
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
        editor.collections[0].set(moved);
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

    test('tells the trace table of the run, with the lines of the Japanese program', () => {
        const { view, trace, run, ran, traces } = setup();
        view.setShown(true);
        run();
        const goukei = (value, previous) => ({
            targetId: 'sprite',
            id: 'g',
            name: 'goukei',
            type: '',
            value,
            previous,
        });
        trace.records.push(
            {
                blockId: 'set',
                opcode: 'data_setvariableto',
                targetId: 'sprite',
                inputs: {},
                branch: null,
                loop: false,
                changes: [goukei(0, null)],
            },
            {
                blockId: 'repeat',
                opcode: 'control_repeat',
                targetId: 'sprite',
                inputs: {},
                branch: 1,
                loop: true,
                changes: [],
            },
            {
                blockId: 'change',
                opcode: 'data_setvariableto',
                targetId: 'sprite',
                inputs: {},
                branch: null,
                loop: false,
                changes: [goukei(1, 0)],
            },
        );
        ran({ set: 1, repeat: 1, change: 1 });
        const last = traces[traces.length - 1];
        expect(last.stale).toBe(false);
        expect(last.truncated).toBe(false);
        expect(last.table.mode).toBe('iteration');
        expect(last.table.rows.map((r) => [r.label.kind, r.line, r.cells['var:sprite:g'].text])).toEqual([
            ['start', 1, '0'],
            ['iteration', 3, '1'],
        ]);
    });

    test('does not tell the table again while the records grow without changing it', () => {
        const { view, trace, run, ran, traces } = setup();
        view.setShown(true);
        run();
        const record = (blockId, changes) => ({
            blockId,
            opcode: 'data_setvariableto',
            targetId: 'sprite',
            inputs: {},
            branch: null,
            loop: false,
            changes,
        });
        const goukei = (value) => ({ targetId: 'sprite', id: 'g', name: 'goukei', type: '', value, previous: null });
        trace.records.push(record('set', [goukei(0)]));
        ran({ set: 1 });
        const told = traces.length;
        // A block that changed nothing (a wait, a check) is a record, but not a row of the table.
        trace.records.push(record('set', []));
        ran({ set: 2 });
        expect(traces.length).toBe(told);
        trace.records.push(record('set', [goukei(1)]));
        ran({ set: 3 });
        expect(traces.length).toBe(told + 1);
        expect(traces[traces.length - 1].table.rows).toHaveLength(2);
    });

    test('tells whether the run goes on, also when its table has no row', () => {
        const { view, run, runtime, traces } = setup();
        view.setShown(true);
        run();
        expect(traces[traces.length - 1].table.rows).toHaveLength(0);
        expect(traces[traces.length - 1].running).toBe(true);
        runtime.emit('PROJECT_RUN_STOP');
        expect(traces[traces.length - 1].running).toBe(false);
        // A later script of the program runs on.
        runtime.emit('PROJECT_RUN_START');
        expect(traces[traces.length - 1].running).toBe(true);
    });

    test('an edit keeps the table of the last run, marked as stale; stopping takes it away', () => {
        const { view, trace, run, ran, traces } = setup();
        view.setShown(true);
        run();
        trace.records.push({
            blockId: 'set',
            opcode: 'data_setvariableto',
            targetId: 'sprite',
            inputs: {},
            branch: null,
            loop: false,
            changes: [{ targetId: 'sprite', id: 'g', name: 'goukei', type: '', value: 0, previous: null }],
        });
        ran({ set: 1 });
        const table = traces[traces.length - 1].table;
        view.textChanged({ isFlush: false });
        expect(traces[traces.length - 1]).toEqual({ table, stale: true, truncated: false, running: false });
        view.stopRecording();
        expect(traces[traces.length - 1]).toBeNull();
    });

    test('a program changed while it runs is told to go on, and to have ended', () => {
        const { view, run, runtime, traces } = setup();
        view.setShown(true);
        run();
        const table = traces[traces.length - 1].table;
        view.textChanged({ isFlush: false });
        expect(traces[traces.length - 1]).toEqual({ table, stale: true, truncated: false, running: true });
        runtime.emit('PROJECT_RUN_STOP');
        expect(traces[traces.length - 1]).toEqual({ table, stale: true, truncated: false, running: false });
    });

    test('highlights the line of a row of the table, and the next run takes it away', () => {
        const { view, editor, run } = setup();
        view.setShown(true);
        run();
        view.highlightLine(3);
        const picked = editor.collections.find((c) => c.decorations.some((d) => d.options.className));
        expect(picked.decorations).toEqual([
            {
                range: { startLineNumber: 3, startColumn: 1, endLineNumber: 3, endColumn: 1 },
                options: { isWholeLine: true, className: TRACE_PICK_CLASS },
            },
        ]);
        expect(editor.revealed).toEqual([3]);
        run();
        expect(picked.decorations).toEqual([]);
    });
    describe('stepping one line at a time (docs/dncl/design.md の「1 行ずつ進める」)', () => {
        // The lit line of the editor: the collection of the current line has the class.
        const currentLines = (editor) =>
            editor.collections
                .flatMap((c) => c.decorations)
                .filter((d) => d.options.className === STEP_CURRENT_CLASS)
                .map((d) => d.range.startLineNumber);

        test('a run to step makes the VM wait after each line', () => {
            const { view, trace, run } = setup();
            view.setShown(true);
            run({ stepping: true });
            expect(trace.stepping).toBe(true);
            expect(view.stepping).toBe(true);
            run();
            expect(trace.stepping).toBe(false);
            view.stepFromNow();
            expect(trace.stepping).toBe(true);
            expect(view.stepping).toBe(true);
        });

        test('waits when the next block is on another line, or after a loop checked its condition', () => {
            const { view, trace, run } = setup({
                extraBlocks: { change2: { id: 'change2', opcode: 'data_setvariableto', parent: 'repeat' } },
            });
            RUBY_LINES.change2 = 3;
            try {
                view.setShown(true);
                run({ stepping: true });
                const { shouldPause } = trace._stepping;
                expect(shouldPause({ blockId: 'set' }, { blockId: 'repeat', again: false })).toBe(true);
                expect(shouldPause({ blockId: 'change' }, { blockId: 'change2', again: false })).toBe(false);
                expect(shouldPause({ blockId: 'change' }, { blockId: 'repeat', again: true })).toBe(true);
                expect(shouldPause({ blockId: 'nothing' }, { blockId: 'set', again: false })).toBe(false);
            } finally {
                delete RUBY_LINES.change2;
            }
        });

        test('the step of a counting loop waits once, after the check of its header line', () => {
            // `i を 1 から 3 まで 1 ずつ増やしながら繰り返す:`: the step (on the header line) is the
            // last block of the body, and the loop checks again on the same line.
            const { view, trace, run } = setup({
                extraBlocks: { step: { id: 'step', opcode: 'data_changevariableby', parent: 'change' } },
            });
            RUBY_LINES.step = 2;
            try {
                view.setShown(true);
                run({ stepping: true });
                const { shouldPause } = trace._stepping;
                expect(shouldPause({ blockId: 'step' }, { blockId: 'repeat', again: true })).toBe(false);
                expect(shouldPause({ blockId: 'repeat', loop: true }, { blockId: 'change', again: false })).toBe(
                    true,
                );
                // A check on the line of its first block (a loop on one line) waits too.
                expect(shouldPause({ blockId: 'repeat', loop: true }, { blockId: 'step', again: false })).toBe(true);
            } finally {
                delete RUBY_LINES.step;
            }
        });

        test('a stop lights up the line that ran and tells it with the number of the step', () => {
            const { view, trace, run, editor, stepStates } = setup();
            view.setShown(true);
            run({ stepping: true });
            const refresh = jest.spyOn(view, 'refresh');
            trace._stepping.onPause({ blockId: 'set' });
            trace._stepping.onPause({ blockId: 'change' });
            expect(stepStates).toEqual([
                { line: 1, count: 1 },
                { line: 3, count: 2 },
            ]);
            expect(view.stepState).toEqual({ line: 3, count: 2 });
            expect(currentLines(editor)).toEqual([3]);
            // In front of the light of the running program (executing-line) on the same line.
            const current = editor.collections
                .flatMap((c) => c.decorations)
                .find((d) => d.options.className === STEP_CURRENT_CLASS);
            expect(current.options.zIndex).toBeGreaterThan(0);
            expect(refresh).toHaveBeenCalledTimes(2);
        });

        test('step lets the VM run on; to the end stops stepping and takes the light away', () => {
            const { view, trace, run, editor, stepStates } = setup();
            view.setShown(true);
            run({ stepping: true });
            const step = jest.spyOn(trace, 'step');
            trace._stepping.onPause({ blockId: 'set' });
            view.step();
            expect(step).toHaveBeenCalledTimes(1);
            view.runToEnd();
            expect(trace.stepping).toBe(false);
            expect(view.stepping).toBe(false);
            expect(view.stepState).toBe(null);
            expect(stepStates[stepStates.length - 1]).toBe(null);
            expect(currentLines(editor)).toEqual([]);
        });

        test('the end of the program and the stop take the light away', () => {
            const { view, trace, run, runtime, editor } = setup();
            view.setShown(true);
            run({ stepping: true });
            trace._stepping.onPause({ blockId: 'set' });
            runtime.emit('PROJECT_RUN_STOP');
            expect(view.stepState).toBe(null);
            expect(view.stepping).toBe(false);
            expect(trace.stepping).toBe(false);
            expect(currentLines(editor)).toEqual([]);
            run({ stepping: true });
            trace._stepping.onPause({ blockId: 'set' });
            runtime.emit('PROJECT_STOP_ALL');
            expect(view.stepState).toBe(null);
            expect(view.stepping).toBe(false);
        });
    });

    describe('outside the Japanese tab (the Code, Costumes and Sounds tabs)', () => {
        const runWithTable = () => {
            const s = setup();
            s.view.setShown(true);
            s.view.setReadMode(true);
            s.run();
            s.trace.records.push({
                blockId: 'set',
                opcode: 'data_setvariableto',
                targetId: 'sprite',
                inputs: {},
                branch: null,
                loop: false,
                changes: [{ targetId: 'sprite', id: 'g', name: 'goukei', type: '', value: 0, previous: null }],
            });
            s.ran({ set: 1, repeat: 3, change: 3 });
            return s;
        };
        const shownBadges = [
            { line: 1, className: classOf(1) },
            { line: 2, className: classOf(3) },
            { line: 3, className: classOf(3) },
            { line: 4, className: classOf(0, RUN_COUNT_ZERO_CLASS) },
        ];

        test('the badges and the table of the last run are kept, and nothing outside is counted', () => {
            const { view, trace, runtime, badges, traces } = runWithTable();
            const told = traces.length;
            view.suspend(ja);
            expect(view.suspended).toBe(true);
            // The green flag of the Code tab is not counted (docs/dncl/README.md).
            expect(trace.enabled).toBe(false);
            expect(badges()).toEqual([]);
            // The green flag and the stop of the Code tab, and the editor written in Ruby and in
            // Japanese again on the way back, take nothing away.
            runtime.emit('PROJECT_STOP_ALL');
            runtime.emit('PROJECT_RUN_STOP');
            view.textChanged({ isFlush: true });
            view.textChanged({ isFlush: false });
            view.resume(ja);
            expect(view.suspended).toBe(false);
            expect(badges()).toEqual(shownBadges);
            expect(view.stale).toBe(false);
            // The table was not taken away, and it is not told again (as a new run).
            expect(traces.length).toBe(told);
        });

        test('the program changed in the Code tab keeps the badges and the table, faint', () => {
            const { view, badges, traces } = runWithTable();
            const table = traces[traces.length - 1].table;
            view.suspend(ja);
            view.resume(`${ja}\n表示する(1)`);
            expect(view.stale).toBe(true);
            expect(badges()).toEqual(
                shownBadges.map((b) => ({ ...b, className: `${b.className} ${RUN_COUNT_STALE_CLASS}` })),
            );
            expect(traces[traces.length - 1]).toEqual({ table, stale: true, truncated: false, running: false });
        });

        test('the counts are not read again after coming back: the run is over', () => {
            const { view, trace, runtime, badges } = runWithTable();
            view.suspend(ja);
            view.resume(ja);
            trace.counts.clear();
            runtime.emit('PROJECT_RUN_STOP');
            view.refresh();
            expect(badges()).toEqual(shownBadges);
        });

        test('stopRecording takes them away (the Ruby tab, the Japanese mode left, another sprite)', () => {
            const { view, badges, traces } = runWithTable();
            view.suspend(ja);
            view.stopRecording();
            expect(view.suspended).toBe(false);
            expect(traces[traces.length - 1]).toBeNull();
            view.resume(ja);
            expect(badges()).toEqual([]);
        });

        test('a run stepped one line at a time stops stepping; its table is kept', () => {
            const { view, trace, run, editor, stepStates, traces } = setup();
            view.setShown(true);
            run({ stepping: true });
            trace._stepping.onPause({ blockId: 'set' });
            view.suspend(ja);
            expect(view.stepping).toBe(false);
            expect(trace.stepping).toBe(false);
            expect(stepStates[stepStates.length - 1]).toBe(null);
            expect(
                editor.collections
                    .flatMap((c) => c.decorations)
                    .filter((d) => d.options.className === STEP_CURRENT_CLASS),
            ).toEqual([]);
            expect(traces[traces.length - 1]).not.toBeNull();
        });

        test('a run that ends outside is told to have ended, with the same table; a run outside is not told', () => {
            const { view, run, runtime, traces } = setup();
            view.setShown(true);
            run({ stepping: true });
            const { table, running } = traces[traces.length - 1];
            expect(running).toBe(true);
            view.suspend(ja);
            // The caller stops the scripts of the run: the VM tells it in its next step.
            runtime.emit('PROJECT_RUN_STOP');
            expect(traces[traces.length - 1].running).toBe(false);
            // The same table: the page does not take it for a new run.
            expect(traces[traces.length - 1].table).toBe(table);
            const told = traces.length;
            runtime.emit('PROJECT_RUN_START');
            view.resume(ja);
            expect(traces.length).toBe(told);
        });

        const last = (traces) => traces[traces.length - 1];

        test('left while the program runs: it is recorded to its end, then nothing more', () => {
            const { view, trace, run, runtime, traces, badges } = setup();
            view.setShown(true);
            view.setReadMode(true);
            run();
            view.suspend(ja);
            expect(trace.enabled).toBe(true);
            expect(last(traces)).toMatchObject({ running: true });
            trace.counts.set('set', 1);
            trace.counts.set('change', 3);
            runtime.emit('PROJECT_RUN_STOP');
            expect(trace.enabled).toBe(false);
            expect(badges()).toEqual([]);
            // The green flag on the Code tab.
            trace.counts.set('change', 9);
            runtime.emit('PROJECT_RUN_START');
            runtime.emit('PROJECT_RUN_STOP');
            view.resume(ja);
            expect(badges()[2]).toEqual({ line: 3, className: classOf(3) });
            expect(last(traces)).toMatchObject({ running: false, stale: false });
            expect(last(traces).interrupted).toBeFalsy();
        });

        test('left while the program runs: the table is headed by the Japanese left, not the Ruby of the editor', () => {
            const { view, trace, run, runtime, editor, traces } = setup();
            view.setShown(true);
            run();
            view.suspend(['goukei ← 0', '3 回繰り返す:', '｜もし goukei > 1 ならば:'].join('\n'));
            // The editor is written in Ruby for a moment on the way back.
            editor.getModel = () => ({ getLineContent: () => 'if @goukei > 1' });
            const record = { targetId: 'sprite', inputs: {}, branch: 1, loop: false, changes: [] };
            trace.records.push(
                { ...record, blockId: 'repeat', opcode: 'control_repeat', loop: true },
                { ...record, blockId: 'change', opcode: 'control_if', inputs: { CONDITION: true } },
            );
            runtime.emit('PROJECT_RUN_STOP');
            expect(last(traces).table.columns.find(({ kind }) => kind === 'condition').name).toBe('goukei > 1');
        });

        test('stopped outside while it is recorded: cut midway, until the next run', () => {
            const { view, trace, run, ran, runtime, traces } = setup();
            view.setShown(true);
            run();
            view.suspend(ja);
            runtime.emit('PROJECT_STOP_ALL');
            expect(trace.enabled).toBe(false);
            runtime.emit('PROJECT_RUN_STOP');
            view.resume(ja);
            expect(last(traces)).toMatchObject({ running: false, stale: false, interrupted: true });
            run();
            expect(last(traces).interrupted).toBeFalsy();
            ran({ set: 1 });
            expect(last(traces)).toMatchObject({ running: false });
            expect(last(traces).interrupted).toBeFalsy();
        });

        test('left while it waits after a line: the table is told to be of a run cut midway', () => {
            const { view, trace, run, runtime, traces } = setup();
            view.setShown(true);
            run({ stepping: true });
            trace._stepping.onPause({ blockId: 'set' });
            view.suspend(ja);
            runtime.emit('PROJECT_RUN_STOP');
            view.resume(ja);
            expect(last(traces)).toMatchObject({ running: false, interrupted: true });
        });

        test('the blocks made again on the way out end the run before the tab is left: cut midway too', () => {
            const { view, target, run, runtime, traces } = setup();
            view.setShown(true);
            run();
            target.blocks._blocks = { again: { id: 'again', opcode: 'data_setvariableto', parent: null } };
            target.blocks.getBlock = (id) => target.blocks._blocks[id];
            runtime.emit('PROJECT_RUN_STOP');
            expect(last(traces)).toMatchObject({ running: false, interrupted: true });
            view.suspend(ja);
            view.resume(ja);
            expect(last(traces)).toMatchObject({ running: false, interrupted: true });
        });

        test('left after the run ended: not cut, also when a run outside starts and ends', () => {
            const { view, runtime, target, traces } = runWithTable();
            target.blocks._blocks = {};
            target.blocks.getBlock = () => null;
            view.suspend(ja);
            runtime.emit('PROJECT_RUN_START');
            runtime.emit('PROJECT_RUN_STOP');
            view.resume(ja);
            expect(last(traces).running).toBe(false);
            expect(last(traces).interrupted).toBeFalsy();
        });

        test('left again while a run started outside goes on: the table kept is still of the run that ended', () => {
            const { view, runtime, traces } = runWithTable();
            view.suspend(ja);
            // The green flag on the Code tab; the Japanese tab is shown and left before it ends.
            runtime.emit('PROJECT_RUN_START');
            view.resume(ja);
            view.suspend(ja);
            runtime.emit('PROJECT_RUN_STOP');
            view.resume(ja);
            expect(last(traces).running).toBe(false);
            expect(last(traces).interrupted).toBeFalsy();
        });

        test('a new run after coming back starts the counts over', () => {
            const { view, trace, run, ran, badges } = runWithTable();
            view.suspend(ja);
            view.resume(ja);
            run();
            expect(trace.enabled).toBe(true);
            ran({ set: 1 });
            expect(badges()[0]).toEqual({ line: 1, className: classOf(1) });
            expect(badges()[1]).toEqual({ line: 2, className: classOf(0, RUN_COUNT_ZERO_CLASS) });
        });

        test('suspend without a run does nothing', () => {
            const { view } = setup();
            view.setShown(true);
            view.suspend(ja);
            expect(view.suspended).toBe(false);
        });
    });

    test('tells the sprite of the run (another sprite takes the counts away)', () => {
        const { view, run } = setup();
        expect(view.runTargetId).toBe(null);
        view.setShown(true);
        run();
        expect(view.runTargetId).toBe('sprite');
        view.stopRecording();
        expect(view.runTargetId).toBe(null);
    });
});
