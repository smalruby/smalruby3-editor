// The Japanese program runs its top-level scripts one by one, in the written order (Issue #2647).
import EventEmitter from 'events';
import {
    findGlowingRun,
    isGlowingRunGone,
    isScriptRunning,
    nextGlow,
    runScriptsInOrder,
    stopFromToolbar,
} from '../../../../src/containers/ruby-tab/dncl-run-in-order';

const THREAD_STATUS_RUNNING = 0;
const THREAD_STATUS_DONE = 4;

describe('isScriptRunning', () => {
    test('is running while a thread of the script is not done', () => {
        expect(isScriptRunning([{ topBlock: 'a', status: THREAD_STATUS_RUNNING }], 'a')).toBe(true);
    });

    test('is not running when the thread is done, killed or missing', () => {
        expect(isScriptRunning([{ topBlock: 'a', status: THREAD_STATUS_DONE }], 'a')).toBe(false);
        expect(isScriptRunning([{ topBlock: 'a', status: THREAD_STATUS_RUNNING, isKilled: true }], 'a')).toBe(false);
        expect(isScriptRunning([{ topBlock: 'b', status: THREAD_STATUS_RUNNING }], 'a')).toBe(false);
    });
});

// Making the blocks again quiets the glow of the old scripts, so SCRIPT_GLOW_OFF never comes for
// them and the button of the toolbar kept saying it stops the run (Issue #4803).
describe('isGlowingRunGone', () => {
    const targetOf = (tops) => ({ blocks: { getTopLevelScript: (id) => tops[id] || null } });

    test('is not gone while a thread of the script runs, even with its blocks taken away', () => {
        const threads = [{ topBlock: 'a', status: THREAD_STATUS_RUNNING, target: targetOf({}) }];
        expect(isGlowingRunGone(threads, 'a')).toBe(false);
    });

    test('is not gone while the script runs under another stack it was put in', () => {
        const threads = [
            { topBlock: 'a', blockGlowInFrame: 'a2', status: THREAD_STATUS_RUNNING, target: targetOf({ a2: 'b' }) },
        ];
        expect(isGlowingRunGone(threads, 'b')).toBe(false);
    });

    test('is gone when no thread of the script is left', () => {
        const other = { topBlock: 'x', blockGlowInFrame: 'x', target: targetOf({ x: 'x' }) };
        expect(isGlowingRunGone([], 'a')).toBe(true);
        expect(isGlowingRunGone([{ ...other, status: THREAD_STATUS_RUNNING }], 'a')).toBe(true);
        expect(isGlowingRunGone([{ topBlock: 'a', status: THREAD_STATUS_DONE }], 'a')).toBe(true);
        expect(isGlowingRunGone([{ topBlock: 'a', status: THREAD_STATUS_RUNNING, isKilled: true }], 'a')).toBe(true);
    });
});

// The glow of a run inside a method is the one of the `def` (Issue #4829).
describe('findGlowingRun', () => {
    const target = { blocks: { getTopLevelScript: (id) => ({ body: 'method', loop: 'main' })[id] || null } };
    const threadAt = (topBlock, blockGlowInFrame) => ({
        topBlock,
        blockGlowInFrame,
        target,
        status: THREAD_STATUS_RUNNING,
    });

    test('finds the run that is inside the method that glows', () => {
        const run = threadAt('main', 'body');
        expect(findGlowingRun([threadAt('other', 'other'), run], 'method')).toBe(run);
    });

    test('finds the run that lit the glow among those inside the same method', () => {
        const lit = threadAt('main', 'body');
        expect(findGlowingRun([threadAt('other', 'body'), lit], 'method', lit)).toBe(lit);
    });

    test('finds another run that glows when the one that lit it has left the method', () => {
        const inside = threadAt('other', 'body');
        const lit = threadAt('main', 'loop');
        expect(findGlowingRun([lit, inside], 'method', lit)).toBe(inside);
    });

    test('finds the run that lit the glow when its blocks are gone, until it ends', () => {
        const lit = threadAt('main', 'gone');
        expect(findGlowingRun([lit], 'method', lit)).toBe(lit);
        expect(findGlowingRun([], 'method', lit)).toBeNull();
        expect(findGlowingRun([{ ...lit, isKilled: true }], 'method')).toBeNull();
    });

    // A clone shares the blocks of its sprite; only the sprite that is open glows (Issue #4841).
    test('takes the run of the sprite that glows, not the one of its clone', () => {
        const clone = { blocks: target.blocks };
        const cloneRun = { ...threadAt('main', 'body'), target: clone };
        const run = threadAt('main', 'body');
        expect(findGlowingRun([cloneRun, run], 'method', null, target)).toBe(run);
        expect(findGlowingRun([cloneRun], 'method', null, target)).toBeNull();
        expect(findGlowingRun([cloneRun], 'method', run)).toBeNull();
        expect(isGlowingRunGone([cloneRun], 'method', run)).toBe(true);
        expect(isGlowingRunGone([cloneRun], 'method', null, target)).toBe(true);
    });
});

// The glow the button of the toolbar follows, when the one it followed goes off (Issue #4902).
describe('nextGlow', () => {
    const target = { blocks: { getTopLevelScript: (id) => ({ body: 'method', a1: 'a', b1: 'b' })[id] || null } };
    const threadAt = (topBlock, blockGlowInFrame, rest) => ({
        topBlock,
        blockGlowInFrame,
        target,
        status: THREAD_STATUS_RUNNING,
        requestScriptGlowInFrame: true,
        ...rest,
    });

    test('follows the run that lit the glow into the method, before the other scripts', () => {
        const lit = threadAt('a', 'body');
        expect(nextGlow([lit, threadAt('b', 'b1')], 'a', lit, target)).toEqual({ id: 'method', thread: lit });
    });

    test('takes the script of the sprite that glows last in the order of the threads', () => {
        const b = threadAt('b', 'b1');
        expect(nextGlow([threadAt('x', 'body'), b], 'a', null, target)).toEqual({ id: 'b', thread: b });
    });

    test('takes no run that does not glow', () => {
        const others = [
            threadAt('b', 'b1', { status: THREAD_STATUS_DONE }),
            threadAt('b', 'b1', { isKilled: true }),
            threadAt('b', 'b1', { target: { blocks: target.blocks } }),
            threadAt('b', 'b1', { requestScriptGlowInFrame: false }),
            threadAt('b', 'gone'),
            threadAt('a', 'a1'),
        ];
        expect(nextGlow(others, 'a', null, target)).toBeNull();
    });

    test('takes a run started from the editor, which glows while it waits', () => {
        const run = threadAt('b', 'b1', { requestScriptGlowInFrame: false, stackClick: true });
        expect(nextGlow([run], 'a', null, target)).toEqual({ id: 'b', thread: run });
    });

    // The Japanese tab runs its scripts one by one: it keeps to the run it started.
    test('looks for no other script without the sprite', () => {
        const lit = threadAt('a', 'body');
        expect(nextGlow([threadAt('b', 'b1')], 'a', null, null)).toBeNull();
        expect(nextGlow([lit, threadAt('b', 'b1')], 'a', lit, null)).toEqual({ id: 'method', thread: lit });
    });
});

describe('runScriptsInOrder', () => {
    let runtime;
    let started;
    const start = (topBlockId) => {
        started.push(topBlockId);
        runtime.threads.push({ topBlock: topBlockId, status: THREAD_STATUS_RUNNING });
    };
    const finish = (topBlockId) => {
        runtime.threads = runtime.threads.filter((thread) => thread.topBlock !== topBlockId);
    };
    const step = () => runtime.emit('BEFORE_STEP');

    beforeEach(() => {
        runtime = new EventEmitter();
        runtime.threads = [];
        started = [];
    });

    test('starts only the first script at first', () => {
        runScriptsInOrder(runtime, ['a', 'b', 'c'], start);
        expect(started).toEqual(['a']);
    });

    test('starts the next script after the thread of the last one is done', () => {
        runScriptsInOrder(runtime, ['a', 'b', 'c'], start);
        step();
        expect(started).toEqual(['a']);
        finish('a');
        step();
        expect(started).toEqual(['a', 'b']);
        step();
        expect(started).toEqual(['a', 'b']);
        finish('b');
        step();
        expect(started).toEqual(['a', 'b', 'c']);
    });

    test('tells the script it has started last', () => {
        const run = runScriptsInOrder(runtime, ['a', 'b'], start);
        expect(run.current()).toBe('a');
        finish('a');
        step();
        expect(run.current()).toBe('b');
    });

    test('lets go of the runtime after the last script', () => {
        const run = runScriptsInOrder(runtime, ['a'], start);
        finish('a');
        step();
        expect(run.isRunning()).toBe(false);
        expect(runtime.listenerCount('BEFORE_STEP')).toBe(0);
        expect(runtime.listenerCount('PROJECT_STOP_ALL')).toBe(0);
    });

    test('does not start the rest when everything is stopped', () => {
        const run = runScriptsInOrder(runtime, ['a', 'b'], start);
        runtime.emit('PROJECT_STOP_ALL');
        runtime.threads = [];
        step();
        expect(started).toEqual(['a']);
        expect(run.isRunning()).toBe(false);
        expect(runtime.listenerCount('BEFORE_STEP')).toBe(0);
    });

    test('does not start the rest after it is stopped', () => {
        const run = runScriptsInOrder(runtime, ['a', 'b'], start);
        run.stop();
        finish('a');
        step();
        expect(started).toEqual(['a']);
    });

    test('ends when the blocks of the rest are gone', () => {
        const blocks = new Set(['a', 'b', 'c']);
        const run = runScriptsInOrder(runtime, ['a', 'b', 'c'], start, (id) => blocks.has(id));
        blocks.clear();
        finish('a');
        step();
        expect(started).toEqual(['a']);
        expect(run.isRunning()).toBe(false);
        expect(runtime.listenerCount('BEFORE_STEP')).toBe(0);
    });

    test('passes over a script whose blocks are gone', () => {
        const blocks = new Set(['a', 'c']);
        runScriptsInOrder(runtime, ['a', 'b', 'c'], start, (id) => blocks.has(id));
        finish('a');
        step();
        expect(started).toEqual(['a', 'c']);
    });

    test('does nothing for no scripts', () => {
        const run = runScriptsInOrder(runtime, [], start);
        expect(started).toEqual([]);
        expect(run.isRunning()).toBe(false);
        expect(runtime.listenerCount('BEFORE_STEP')).toBe(0);
    });
});

// The stop button of the toolbar drops the question of `入力する` that waits in the console
// (Issue #2655): stopping a thread alone left it in the queue, and the next run asked twice.
describe('stopFromToolbar', () => {
    let runtime;
    const target = { id: 'sprite' };
    const other = { id: 'other' };

    beforeEach(() => {
        runtime = {
            threads: [],
            toggleScript: jest.fn(),
            sequencer: { retireThread: jest.fn() },
            stopForTarget: jest.fn(),
        };
    });

    test('stops the whole Japanese program, the questions of its sprite too', () => {
        runtime.threads = [{ topBlock: 'a', target, stackClick: true, status: THREAD_STATUS_RUNNING }];
        stopFromToolbar(runtime, target, 'a', { wholeProgram: true });
        expect(runtime.stopForTarget).toHaveBeenCalledWith(target);
        expect(runtime.toggleScript).not.toHaveBeenCalled();
    });

    test('stops the Japanese program even when the script it started last is done', () => {
        stopFromToolbar(runtime, target, 'a', { wholeProgram: true });
        expect(runtime.stopForTarget).toHaveBeenCalledWith(target);
    });

    test('stops one script of the Ruby tab and drops the questions when nothing else runs', () => {
        runtime.threads = [{ topBlock: 'a', target, stackClick: true, status: THREAD_STATUS_RUNNING }];
        stopFromToolbar(runtime, target, 'a', { wholeProgram: false });
        expect(runtime.sequencer.retireThread.mock.calls).toEqual([[runtime.threads[0]]]);
        expect(runtime.threads[0].isKilled).toBe(true);
        expect(runtime.stopForTarget).toHaveBeenCalledWith(target);
    });

    test('keeps the other scripts of the sprite running, with their questions', () => {
        runtime.threads = [
            { topBlock: 'a', target, stackClick: true, status: THREAD_STATUS_RUNNING },
            { topBlock: 'b', target, stackClick: true, status: THREAD_STATUS_RUNNING },
        ];
        stopFromToolbar(runtime, target, 'a', { wholeProgram: false });
        expect(runtime.sequencer.retireThread.mock.calls).toEqual([[runtime.threads[0]]]);
        expect(runtime.threads[0].isKilled).toBe(true);
        expect(runtime.stopForTarget).not.toHaveBeenCalled();
    });

    test('a script of another sprite does not keep the questions', () => {
        runtime.threads = [
            { topBlock: 'a', target, stackClick: true, status: THREAD_STATUS_RUNNING },
            { topBlock: 'x', target: other, status: THREAD_STATUS_RUNNING },
        ];
        stopFromToolbar(runtime, target, 'a', { wholeProgram: false });
        expect(runtime.stopForTarget).toHaveBeenCalledWith(target);
    });

    test('starts nothing when no run is left to stop', () => {
        stopFromToolbar(runtime, target, 'a', { wholeProgram: false });
        expect(runtime.toggleScript).not.toHaveBeenCalled();
        expect(runtime.stopForTarget).toHaveBeenCalledWith(target);
    });

    test('drops the questions of the sprite that runs, not of the one shown now', () => {
        runtime.threads = [{ topBlock: 'x', target: other, stackClick: true, status: THREAD_STATUS_RUNNING }];
        stopFromToolbar(runtime, target, 'x', { wholeProgram: false, litThread: runtime.threads[0] });
        expect(runtime.stopForTarget).toHaveBeenCalledWith(other);
    });
});
