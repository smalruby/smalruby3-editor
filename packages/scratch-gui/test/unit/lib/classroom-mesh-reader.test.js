/* eslint-env jest */
/**
 * 課題ごとに 1 つを共有する、メッシュの読み手 (#5763・A8・A9)。
 */
import meshReader, { createMeshReader } from '../../../src/lib/classroom-mesh-reader.js';
import { clearTeacherSession } from '../../../src/lib/classroom-teacher-session.js';

const mockFetch = jest.fn();
jest.mock('../../../src/lib/classroom-mesh-nodes.js', () => ({
    fetchConnectedNodes: (...args) => mockFetch(...args),
}));

const INTERVAL = 30000;

const setVisibility = (state) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
};
const flush = async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
};
const advance = async (ms) => {
    jest.advanceTimersByTime(ms);
    await flush();
};
const deferred = () => {
    const d = {};
    d.promise = new Promise((resolve, reject) => Object.assign(d, { resolve, reject }));
    return d;
};

describe('createMeshReader', () => {
    let read;
    let reader;

    beforeEach(() => {
        jest.useFakeTimers();
        setVisibility('visible');
        read = jest.fn().mockResolvedValue([{ id: 'as01' }]);
        reader = createMeshReader({ read, intervalMs: INTERVAL });
    });

    afterEach(() => {
        reader.reset();
        jest.useRealTimers();
    });

    test('reads at once, then every interval', async () => {
        const listener = jest.fn();
        reader.subscribe('abc', listener);
        await flush();
        expect(read).toHaveBeenCalledTimes(1);
        expect(read).toHaveBeenCalledWith('abc');
        expect(reader.getSnapshot('abc')).toEqual({ nodes: [{ id: 'as01' }], readAt: Date.now(), failed: false });
        expect(listener).toHaveBeenCalled();
        await advance(INTERVAL - 1);
        expect(read).toHaveBeenCalledTimes(1);
        await advance(1);
        expect(read).toHaveBeenCalledTimes(2);
    });

    test('three screens of one assignment read once; another assignment has its own read', async () => {
        const stops = [1, 2, 3].map(() => reader.subscribe('abc', jest.fn()));
        await flush();
        reader.subscribe('abc', jest.fn());
        reader.subscribe('xyz', jest.fn());
        await flush();
        expect(read.mock.calls).toEqual([['abc'], ['xyz']]);
        stops[0]();
        stops[1]();
        await advance(INTERVAL);
        expect(read.mock.calls.slice(2).sort()).toEqual([['abc'], ['xyz']]);
    });

    test('stops when no screen is left, and closing and opening again does not read more often', async () => {
        const stop = reader.subscribe('abc', jest.fn());
        await flush();
        await advance(10000);
        stop();
        await advance(5000);
        reader.subscribe('abc', jest.fn());
        await flush();
        expect(read).toHaveBeenCalledTimes(1);
        expect(reader.getSnapshot('abc').nodes).toHaveLength(1);
        await advance(15000);
        expect(read).toHaveBeenCalledTimes(2);
    });

    test('does not read again after the last screen closes', async () => {
        reader.subscribe('abc', jest.fn())();
        await advance(INTERVAL * 5);
        expect(read).toHaveBeenCalledTimes(1);
    });

    test('stops while the tab is hidden and reads at once on coming back after the interval', async () => {
        reader.subscribe('abc', jest.fn());
        await flush();
        setVisibility('hidden');
        await advance(INTERVAL * 5);
        expect(read).toHaveBeenCalledTimes(1);
        setVisibility('visible');
        await flush();
        expect(read).toHaveBeenCalledTimes(2);
    });

    test('a screen opened in a hidden tab waits until the tab is shown', async () => {
        setVisibility('hidden');
        reader.subscribe('abc', jest.fn());
        await advance(INTERVAL);
        expect(read).not.toHaveBeenCalled();
        setVisibility('visible');
        await flush();
        expect(read).toHaveBeenCalledTimes(1);
    });

    test('a failed read keeps the last nodes and says so; the next good read clears it (A8)', async () => {
        reader.subscribe('abc', jest.fn());
        await flush();
        read.mockRejectedValueOnce(new Error('down'));
        const { readAt } = reader.getSnapshot('abc');
        await advance(INTERVAL);
        expect(reader.getSnapshot('abc')).toEqual({ nodes: [{ id: 'as01' }], readAt, failed: true });
        read.mockResolvedValueOnce([]);
        await advance(INTERVAL);
        expect(reader.getSnapshot('abc')).toEqual({ nodes: [], readAt: Date.now(), failed: false });
    });

    test('a read that throws at once counts as failed', async () => {
        read.mockImplementationOnce(() => {
            throw new Error('no client');
        });
        reader.subscribe('abc', jest.fn());
        await flush();
        expect(reader.getSnapshot('abc')).toEqual({ nodes: null, readAt: null, failed: true });
    });

    test('refresh reads now, joins a read that goes on, and starts the interval again', async () => {
        reader.subscribe('abc', jest.fn());
        await reader.refresh('abc');
        expect(read).toHaveBeenCalledTimes(1);
        await advance(20000);
        await reader.refresh('abc');
        expect(read).toHaveBeenCalledTimes(2);
        await advance(20000);
        expect(read).toHaveBeenCalledTimes(2);
        await advance(10000);
        expect(read).toHaveBeenCalledTimes(3);
    });

    test('refresh does nothing for an assignment no screen shows', async () => {
        await reader.refresh('abc');
        expect(read).not.toHaveBeenCalled();
    });

    test('reset forgets the nodes, stops, and drops an answer asked for before it', async () => {
        const answer = deferred();
        read.mockReturnValueOnce(answer.promise);
        const listener = jest.fn();
        const stop = reader.subscribe('abc', listener);
        reader.reset();
        answer.resolve([{ id: 'as09' }]);
        await advance(INTERVAL * 3);
        expect(read).toHaveBeenCalledTimes(1);
        expect(reader.getSnapshot('abc')).toEqual({ nodes: null, readAt: null, failed: false });
        stop();
        // the next teacher
        reader.subscribe('abc', jest.fn());
        await flush();
        expect(read).toHaveBeenCalledTimes(2);
        expect(reader.getSnapshot('abc').nodes).toEqual([{ id: 'as01' }]);
    });

    test('an answer of the teacher before does not end or replace the read of the next one', async () => {
        const before = deferred();
        const after = deferred();
        read.mockReturnValueOnce(before.promise).mockReturnValueOnce(after.promise);
        reader.subscribe('abc', jest.fn())();
        reader.reset();
        reader.subscribe('abc', jest.fn());
        before.resolve([{ id: 'as09' }]);
        await flush();
        expect(reader.getSnapshot('abc').nodes).toBeNull();
        after.resolve([{ id: 'as02' }]);
        await flush();
        expect(reader.getSnapshot('abc').nodes).toEqual([{ id: 'as02' }]);
        expect(read).toHaveBeenCalledTimes(2);
    });

    test('the snapshot is the same object until something changes', async () => {
        expect(reader.getSnapshot('abc')).toBe(reader.getSnapshot('xyz'));
        reader.subscribe('abc', jest.fn());
        await flush();
        expect(reader.getSnapshot('abc')).toBe(reader.getSnapshot('abc'));
    });
});

describe('the reader all screens share', () => {
    test('a logout forgets what was read', async () => {
        setVisibility('visible');
        mockFetch.mockResolvedValue([{ id: 'as01' }]);
        const stop = meshReader.subscribe('abc', jest.fn());
        await flush();
        expect(meshReader.getSnapshot('abc').nodes).toHaveLength(1);
        clearTeacherSession();
        expect(meshReader.getSnapshot('abc').nodes).toBeNull();
        stop();
    });
});
