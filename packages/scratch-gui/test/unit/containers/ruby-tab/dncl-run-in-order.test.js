// The Japanese program runs its top-level scripts one by one, in the written order (Issue #2647).
import EventEmitter from 'events';
import {
    isScriptRunning,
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
            toggleScript: jest.fn((topBlockId) => {
                const thread = runtime.threads.find((t) => t.topBlock === topBlockId);
                if (thread) thread.isKilled = true;
            }),
            stopForTarget: jest.fn(),
        };
    });

    test('stops the whole Japanese program, the questions of its sprite too', () => {
        runtime.threads = [{ topBlock: 'a', target, status: THREAD_STATUS_RUNNING }];
        stopFromToolbar(runtime, target, 'a', { wholeProgram: true });
        expect(runtime.stopForTarget).toHaveBeenCalledWith(target);
        expect(runtime.toggleScript).not.toHaveBeenCalled();
    });

    test('stops the Japanese program even when the script it started last is done', () => {
        stopFromToolbar(runtime, target, 'a', { wholeProgram: true });
        expect(runtime.stopForTarget).toHaveBeenCalledWith(target);
    });

    test('stops one script of the Ruby tab and drops the questions when nothing else runs', () => {
        runtime.threads = [{ topBlock: 'a', target, status: THREAD_STATUS_RUNNING }];
        stopFromToolbar(runtime, target, 'a', { wholeProgram: false });
        expect(runtime.toggleScript).toHaveBeenCalledWith('a', { target, stackClick: true });
        expect(runtime.stopForTarget).toHaveBeenCalledWith(target);
    });

    test('keeps the other scripts of the sprite running, with their questions', () => {
        runtime.threads = [
            { topBlock: 'a', target, status: THREAD_STATUS_RUNNING },
            { topBlock: 'b', target, status: THREAD_STATUS_RUNNING },
        ];
        stopFromToolbar(runtime, target, 'a', { wholeProgram: false });
        expect(runtime.toggleScript).toHaveBeenCalledWith('a', { target, stackClick: true });
        expect(runtime.stopForTarget).not.toHaveBeenCalled();
    });

    test('a script of another sprite does not keep the questions', () => {
        runtime.threads = [
            { topBlock: 'a', target, status: THREAD_STATUS_RUNNING },
            { topBlock: 'x', target: other, status: THREAD_STATUS_RUNNING },
        ];
        stopFromToolbar(runtime, target, 'a', { wholeProgram: false });
        expect(runtime.stopForTarget).toHaveBeenCalledWith(target);
    });
});
