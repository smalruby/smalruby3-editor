import path from 'path';
import SmalrubySequencer, { SLOW_TESTS, weightOf } from '../jest-sequencer';

const ROOT = path.resolve(__dirname, '../..');

// One context for all the tests, as jest gives; no perf cache, so the default order is by file size.
const CONTEXT = { config: { rootDir: ROOT, cache: false }, hasteFS: { getSize: () => 0 } };

const makeTest = (rel) => ({ path: path.join(ROOT, rel), context: CONTEXT });

const relOf = (test) => path.relative(ROOT, test.path).split(path.sep).join('/');

const FAST = Array.from({ length: 40 }, (_, i) => `test/unit/lib/fast-${String(i).padStart(2, '0')}.test.js`);
const TESTS = [...Object.keys(SLOW_TESTS), 'test/unit/lib/lessons/challenge-goals-new.test.js', ...FAST].map(
    makeTest,
);

describe('jest-sequencer', () => {
    const sequencer = new SmalrubySequencer({ contexts: [] });

    test('weights: measured, new lesson goal tests, and the rest', () => {
        expect(weightOf(makeTest('test/unit/lib/lessons/challenge-goals-per-locale-chat.test.js'))).toBe(100);
        expect(weightOf(makeTest('test/unit/lib/lessons/challenge-goals-new.test.js'))).toBe(30);
        expect(weightOf(makeTest('test/unit/lib/fast-00.test.js'))).toBe(1);
    });

    test('weights of integration tests: measured, and the rest', () => {
        expect(weightOf(makeTest('test/integration/sprites.test.js'))).toBe(126);
        expect(weightOf(makeTest('test/integration/new-integration.test.js'))).toBe(10);
    });

    test('every test goes to exactly one shard', () => {
        const shardCount = 4;
        const assigned = [];
        for (let shardIndex = 1; shardIndex <= shardCount; shardIndex++) {
            assigned.push(...sequencer.shard(TESTS, { shardIndex, shardCount }).map(relOf));
        }
        expect(assigned.sort()).toEqual(TESTS.map(relOf).sort());
    });

    test('the split does not depend on the order of the input', () => {
        const options = { shardIndex: 2, shardCount: 4 };
        const forward = sequencer.shard(TESTS, options).map(relOf);
        const backward = sequencer.shard([...TESTS].reverse(), options).map(relOf);
        expect(backward).toEqual(forward);
    });

    test('the heaviest files go to different shards and the loads are close', () => {
        const shardCount = 4;
        const shards = [1, 2, 3, 4].map((shardIndex) => sequencer.shard(TESTS, { shardIndex, shardCount }));
        const heaviest = [...TESTS].sort((a, b) => weightOf(b) - weightOf(a)).slice(0, shardCount);
        const shardOf = (test) => shards.findIndex((shard) => shard.includes(test));
        expect(new Set(heaviest.map(shardOf)).size).toBe(shardCount);
        const loads = shards.map((shard) => shard.reduce((sum, test) => sum + weightOf(test), 0));
        expect(Math.max(...loads) - Math.min(...loads)).toBeLessThanOrEqual(Math.max(...Object.values(SLOW_TESTS)));
    });

    test('sort runs the heavy files first', async () => {
        const sorted = await sequencer.sort([...TESTS].reverse());
        const weights = sorted.map(weightOf);
        expect(weights).toEqual([...weights].sort((a, b) => b - a));
    });
});
