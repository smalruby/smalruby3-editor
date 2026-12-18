/* eslint-env jest */
// The lines running now, lit in the editor of the Ruby tab while a program started there runs
// (Issue #2921).
import { EventEmitter } from 'events';
import { HOLD_MS, RubyRunningLines } from '../../../../src/containers/ruby-tab/ruby-running-lines';
import { blockLineFinder } from '../../../../src/lib/ruby-runtime-warning-lines';

const CAT_RUBY = [
    'when_flag_clicked do',
    '  forever do',
    '    move(10)',
    '    sleep(1)',
    '  end',
    'end',
    '',
    'when_clicked do',
    '  say("hi")',
    'end',
].join('\n');
const BALL_RUBY = ['when_start_as_a_clone do', '  sleep(2)', 'end'].join('\n');

const makeEditor = (text) => {
    let value = text;
    let version = 1;
    const model = {
        getValue: jest.fn(() => value),
        getVersionId: () => version,
    };
    const collection = { set: jest.fn(), clear: jest.fn() };
    return {
        collection,
        getModel: () => model,
        setValue: (v) => {
            value = v;
            version += 1;
        },
        createDecorationsCollection: jest.fn(() => collection),
    };
};

const makeTarget = (id, blocks, extra = {}) => ({
    id,
    isOriginal: true,
    blocks: { getBlock: (blockId) => blocks[blockId] },
    ...extra,
});

const CAT_BLOCKS = {
    flag: { id: 'flag', opcode: 'event_whenflagclicked', topLevel: true },
    forever: { id: 'forever', opcode: 'control_forever', parent: 'flag' },
    move: { id: 'move', opcode: 'motion_movesteps', parent: 'forever' },
    steps: { id: 'steps', opcode: 'math_number', parent: 'move' },
    wait: { id: 'wait', opcode: 'control_wait', parent: 'move' },
    clicked: { id: 'clicked', opcode: 'event_whenthisspriteclicked', topLevel: true },
    say: { id: 'say', opcode: 'looks_say', parent: 'clicked' },
};
const CAT_LINES = { flag: 1, forever: 2, move: 3, wait: 4, clicked: 8, say: 9 };

const setup = () => {
    const runtime = new EventEmitter();
    runtime.threads = [];
    runtime.getIsHat = (opcode) => opcode.startsWith('event_when') || opcode === 'control_start_as_clone';
    const cat = makeTarget('cat', CAT_BLOCKS);
    const ball = makeTarget('ball', {
        hat: { id: 'hat', opcode: 'control_start_as_clone', topLevel: true },
        sleep: { id: 'sleep', opcode: 'control_wait', parent: 'hat' },
    });
    const clone = { ...ball, id: 'clone', isOriginal: false, sprite: { clones: [ball] } };
    ball.sprite = clone.sprite;
    const vm = { runtime, editingTarget: cat };
    const editor = makeEditor(CAT_RUBY);
    const monaco = {
        Range: function Range(a, b, c, d) {
            Object.assign(this, { a, b, c, d });
        },
    };
    let now = 1000;
    const resolveLines = jest.fn(async (_vm, target) =>
        target.id === 'ball'
            ? { runLines: BALL_RUBY.split('\n'), lineOf: (id) => ({ hat: 1, sleep: 2 })[id] || null }
            : {
                  runLines: CAT_RUBY.split('\n'),
                  lineOf: blockLineFinder({
                      lineOf: (id) => CAT_LINES[id] || null,
                      getBlock: (id) => CAT_BLOCKS[id],
                  }),
              },
    );
    const running = new RubyRunningLines({
        vm,
        getEditor: () => editor,
        getMonaco: () => monaco,
        getVersion: () => '2',
        resolveLines,
        now: () => now,
    });
    const thread = (target, topBlock, current) => ({
        target,
        topBlock,
        isKilled: false,
        peekStack: () => current,
    });
    const step = (ms = 33) => {
        now += ms;
        runtime.emit('BEFORE_STEP');
    };
    const litLines = () => {
        const calls = editor.collection.set.mock.calls;
        if (calls.length === 0) return [];
        return calls[calls.length - 1][0].map((d) => d.range.a);
    };
    return { runtime, vm, editor, running, thread, step, litLines, cat, ball, clone, resolveLines };
};

const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('RubyRunningLines', () => {
    test('lights the line of the block each thread of the sprite runs now', async () => {
        const { runtime, running, thread, step, litLines, cat } = setup();
        running.start();
        await flushPromises();
        runtime.threads = [thread(cat, 'flag', 'wait'), thread(cat, 'clicked', 'say')];
        step();
        expect(litLines()).toEqual([4, 9]);
    });

    test('a line is lit with the background, the bar and the bold line number of the design', async () => {
        const { runtime, editor, running, thread, step, cat } = setup();
        running.start();
        await flushPromises();
        runtime.threads = [thread(cat, 'flag', 'move')];
        step();
        const [decoration] = editor.collection.set.mock.calls[0][0];
        expect(decoration.options).toEqual({
            isWholeLine: true,
            className: 'ruby-running-line',
            lineNumberClassName: 'ruby-running-line-number',
        });
    });

    test('a value inside a block is lit on the line of its block', async () => {
        const { runtime, running, thread, step, litLines, cat } = setup();
        running.start();
        await flushPromises();
        runtime.threads = [thread(cat, 'flag', 'steps')];
        step();
        expect(litLines()).toEqual([3]);
    });

    test('the decorations are set only when the lit lines change', async () => {
        const { runtime, editor, running, thread, step, cat } = setup();
        running.start();
        await flushPromises();
        runtime.threads = [thread(cat, 'flag', 'wait')];
        step();
        step();
        step();
        expect(editor.collection.set).toHaveBeenCalledTimes(1);
    });

    test('a line stays lit for a moment after its thread moves on, so a fast loop does not flicker', async () => {
        const { runtime, running, thread, step, litLines, cat } = setup();
        running.start();
        await flushPromises();
        runtime.threads = [thread(cat, 'flag', 'move')];
        step();
        runtime.threads = [thread(cat, 'flag', 'forever')];
        step(HOLD_MS / 2);
        expect(litLines()).toEqual([2, 3]);
        step(HOLD_MS);
        expect(litLines()).toEqual([2]);
    });

    test('the lines go off when the threads are done', async () => {
        const { runtime, running, thread, step, litLines, cat } = setup();
        running.start();
        await flushPromises();
        runtime.threads = [thread(cat, 'flag', 'wait')];
        step();
        runtime.threads = [];
        step(HOLD_MS + 1);
        expect(litLines()).toEqual([]);
    });

    test('a hat that waits for its event is not lit', async () => {
        const { runtime, running, thread, step, editor, cat } = setup();
        running.start();
        await flushPromises();
        runtime.threads = [thread(cat, 'clicked', 'clicked')];
        step();
        expect(editor.collection.set).not.toHaveBeenCalled();
    });

    test('killed threads and threads of other sprites are not lit', async () => {
        const { runtime, running, thread, step, editor, cat, ball } = setup();
        running.start();
        await flushPromises();
        runtime.threads = [{ ...thread(cat, 'flag', 'wait'), isKilled: true }, thread(ball, 'hat', 'sleep')];
        step();
        expect(editor.collection.set).not.toHaveBeenCalled();
    });

    test('a clone of the sprite the editor shows is lit on the lines of its sprite', async () => {
        const { runtime, vm, editor, running, thread, step, litLines, ball, clone } = setup();
        vm.editingTarget = ball;
        editor.setValue(BALL_RUBY);
        running.start();
        runtime.threads = [thread(clone, 'hat', 'sleep')];
        step();
        await flushPromises();
        step();
        expect(litLines()).toEqual([2]);
    });

    test('the run button gives the lines of the Ruby it converted', async () => {
        const { runtime, running, thread, step, litLines, cat, resolveLines } = setup();
        const converter = { getLineForBlockId: (id) => (id === 'say' ? 9 : null) };
        running.start({ converter, code: CAT_RUBY });
        runtime.threads = [thread(cat, 'clicked', 'say')];
        step();
        expect(litLines()).toEqual([9]);
        expect(resolveLines).not.toHaveBeenCalled();
    });

    test('a line moved by an edit is found again by its code', async () => {
        const { runtime, editor, running, thread, step, litLines, cat } = setup();
        running.start();
        await flushPromises();
        editor.setValue(`# a comment\n${CAT_RUBY}`);
        runtime.threads = [thread(cat, 'flag', 'wait')];
        step();
        expect(litLines()).toEqual([5]);
    });

    test('the lines of the editor are read again only when it is edited', async () => {
        const { runtime, editor, running, thread, step, cat } = setup();
        running.start();
        await flushPromises();
        runtime.threads = [thread(cat, 'flag', 'wait')];
        step();
        step();
        step();
        expect(editor.getModel().getValue).toHaveBeenCalledTimes(1);
    });

    test('stop takes the lines off and stops watching the frames', async () => {
        const { runtime, editor, running, thread, step, cat } = setup();
        running.start();
        await flushPromises();
        runtime.threads = [thread(cat, 'flag', 'wait')];
        step();
        running.stop();
        expect(editor.collection.clear).toHaveBeenCalled();
        editor.collection.set.mockClear();
        step();
        expect(editor.collection.set).not.toHaveBeenCalled();
        expect(runtime.listenerCount('BEFORE_STEP')).toBe(0);
    });

    test('nothing is lit before a run starts', () => {
        const { runtime, editor, thread, step, cat } = setup();
        runtime.threads = [thread(cat, 'flag', 'wait')];
        step();
        expect(editor.createDecorationsCollection).not.toHaveBeenCalled();
    });

    test('the editor showing another sprite drops the lit lines of the last one', async () => {
        const { runtime, vm, editor, running, thread, step, litLines, cat, ball } = setup();
        running.start();
        await flushPromises();
        runtime.threads = [thread(cat, 'flag', 'wait'), thread(ball, 'hat', 'sleep')];
        step();
        expect(litLines()).toEqual([4]);
        vm.editingTarget = ball;
        editor.setValue(BALL_RUBY);
        step();
        expect(litLines()).toEqual([]);
        await flushPromises();
        step();
        expect(litLines()).toEqual([2]);
    });

    test('nothing is lit until the editor shows the Ruby of the sprite switched to', async () => {
        const { runtime, vm, running, thread, step, litLines, cat, ball, editor, resolveLines } = setup();
        let shown = cat;
        running.getEditorTarget = () => shown;
        running.start();
        await flushPromises();
        // The Ruby of the ball has a line the Ruby of the cat has too.
        const ballRuby = ['when_start_as_a_clone do', '  move(10)', 'end'];
        resolveLines.mockImplementation(async () => ({
            runLines: ballRuby,
            lineOf: (id) => ({ hat: 1, sleep: 2 })[id] || null,
        }));
        runtime.threads = [thread(cat, 'flag', 'wait'), thread(ball, 'hat', 'sleep')];
        step();
        expect(litLines()).toEqual([4]);
        // The sprite is switched, but the editor still shows the Ruby of the cat.
        vm.editingTarget = ball;
        step();
        await flushPromises();
        step();
        expect(litLines()).toEqual([]);
        shown = ball;
        editor.setValue(ballRuby.join('\n'));
        step();
        expect(litLines()).toEqual([2]);
    });

    test('the line of a block is found once for the threads of many clones', async () => {
        const { runtime, running, thread, step, litLines, cat, resolveLines } = setup();
        running.start();
        await flushPromises();
        const resolver = await resolveLines.mock.results[0].value;
        const lineOf = jest.fn(resolver.lineOf);
        resolver.lineOf = lineOf;
        const clones = Array.from({ length: 5 }, (_, i) => ({
            ...cat,
            id: `c${i}`,
            isOriginal: false,
            sprite: { clones: [cat] },
        }));
        runtime.threads = clones.map((clone) => thread(clone, 'flag', 'move'));
        step();
        step();
        expect(litLines()).toEqual([3]);
        expect(lineOf).toHaveBeenCalledTimes(1);
    });

    test('the lines of the blocks that ran in the frame are lit: the inner lines of a fast loop', async () => {
        const { runtime, running, thread, step, litLines, cat } = setup();
        running.start();
        await flushPromises();
        // A loop without a wait: between the frames the thread is always on the loop.
        const loop = thread(cat, 'flag', 'forever');
        runtime.threads = [loop];
        runtime._smalrubyRanBlock(loop, 'forever');
        runtime._smalrubyRanBlock(loop, 'move');
        runtime._smalrubyRanBlock(loop, 'wait');
        step();
        expect(litLines()).toEqual([2, 3, 4]);
    });

    test('the blocks that ran are looked at once: the next frame lights only what ran in it', async () => {
        const { runtime, running, thread, step, litLines, cat } = setup();
        running.start();
        await flushPromises();
        const loop = thread(cat, 'flag', 'wait');
        runtime.threads = [loop];
        runtime._smalrubyRanBlock(loop, 'move');
        step();
        expect(litLines()).toEqual([3, 4]);
        // The thread waits on the wait: the move line goes off after the hold.
        step(HOLD_MS);
        expect(litLines()).toEqual([4]);
    });

    test('the blocks that ran in a frame the editor was not ready are not lit in a later frame', async () => {
        const { runtime, editor, running, thread, step, litLines, cat } = setup();
        running.start();
        await flushPromises();
        const loop = thread(cat, 'flag', 'wait');
        runtime.threads = [loop];
        const getModel = editor.getModel;
        editor.getModel = () => null;
        runtime._smalrubyRanBlock(loop, 'move');
        step();
        editor.getModel = getModel;
        step();
        expect(litLines()).toEqual([4]);
    });

    test('the blocks that ran of other sprites, the hats and the monitors are not lit', async () => {
        const { runtime, running, thread, step, editor, cat, ball } = setup();
        running.start();
        await flushPromises();
        runtime._smalrubyRanBlock(thread(ball, 'hat', 'sleep'), 'sleep');
        runtime._smalrubyRanBlock(thread(cat, 'clicked', 'clicked'), 'clicked');
        runtime._smalrubyRanBlock({ ...thread(cat, 'flag', 'move'), updateMonitor: true }, 'move');
        step();
        expect(editor.collection.set).not.toHaveBeenCalled();
    });

    test('a block a clone ran is lit on the lines of its sprite', async () => {
        const { runtime, vm, editor, running, thread, step, litLines, ball, clone } = setup();
        vm.editingTarget = ball;
        editor.setValue(BALL_RUBY);
        running.start();
        await flushPromises();
        runtime._smalrubyRanBlock(thread(clone, 'hat', 'sleep'), 'sleep');
        step();
        expect(litLines()).toEqual([2]);
    });

    test('the blocks that ran are told only while a run is watched', async () => {
        const { runtime, running } = setup();
        expect(runtime._smalrubyRanBlock).toBeUndefined();
        running.start();
        expect(typeof runtime._smalrubyRanBlock).toBe('function');
        running.stop();
        expect(runtime._smalrubyRanBlock).toBeUndefined();
    });

    test('a new project stops the lines', async () => {
        const { runtime, editor, running, thread, step, cat } = setup();
        running.start();
        await flushPromises();
        runtime.threads = [thread(cat, 'flag', 'wait')];
        runtime.emit('PROJECT_LOADED');
        step();
        expect(editor.collection.set).not.toHaveBeenCalled();
        expect(running.running).toBe(false);
    });
});
