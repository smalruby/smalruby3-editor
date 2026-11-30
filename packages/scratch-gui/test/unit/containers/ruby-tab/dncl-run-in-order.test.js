// The Japanese program runs its top-level scripts one by one, in the written order (Issue #2647).
import EventEmitter from 'events';
import { isScriptRunning, runScriptsInOrder } from '../../../../src/containers/ruby-tab/dncl-run-in-order';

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
