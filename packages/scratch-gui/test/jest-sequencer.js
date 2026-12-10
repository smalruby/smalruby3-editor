// === Smalruby: This file is Smalruby-specific (test order and CI shards by known test duration) ===
/**
 * The order of the test files and the split into CI shards (`--shard=i/n`).
 *
 * CI has no jest cache, so the default sequencer runs the largest files first. The heavy lesson
 * tests keep their body in test/helpers and the files themselves are a few lines long, so they
 * were run last and one worker kept running them for minutes after the others had finished.
 * The default `--shard` splits by a hash of the path, which can put the heavy files in one shard.
 *
 * This sequencer gives each file a weight (the seconds it took on CI, or a guess), runs the
 * heaviest files first and splits the files into shards of about the same total weight.
 * Update SLOW_TESTS when a test file takes more than about 5 seconds on CI
 * (jest prints "(N s)" after such a file in the log of unit-test-gui).
 */
const path = require('path');
const Sequencer = require('@jest/test-sequencer').default;

// Seconds on CI (ubuntu, 3 workers), measured in December 2026. Paths are relative to packages/scratch-gui.
const SLOW_TESTS = {
    'test/unit/lib/lessons/challenge-goals-per-locale-chat.test.js': 157,
    'test/unit/lib/lessons/challenge-goals-chat-l1-l4.test.js': 131,
    'test/unit/lib/lessons/challenge-goals-l5-partner-shimaraby.test.js': 107,
    'test/unit/lib/lessons/challenge-goals-l5-partner-shimacat.test.js': 107,
    'test/unit/lib/lessons/challenge-goals-chat-l5.test.js': 107,
    'test/unit/lib/lessons/challenge-goals-per-locale-region.test.js': 69,
    'test/unit/lib/lessons/challenge-goals-per-locale-blocks.test.js': 43,
    'test/unit/util/project-saver-hoc.test.jsx': 36,
    'test/unit/lib/lessons/challenge-goals-shimacat-role.test.js': 29,
    'test/unit/lib/lessons/challenge-goals-per-locale-rhythm.test.js': 20,
    'test/unit/lib/lessons/courses.test.js': 18,
    'test/unit/lib/ruby-to-blocks-converter/class.test.js': 16,
    'test/unit/lib/dncl/dncl-koshien-practice-game.test.js': 13,
    'test/unit/lib/lessons/hint-pictures.test.js': 12,
    'test/unit/lib/lessons/challenge-goals-per-locale-catch.test.js': 12,
    'test/unit/lib/ruby-generator/file-output-patterns.test.js': 10,
    'test/unit/components/genai-answer-steps-words.test.jsx': 7,
    'test/unit/lib/lessons/challenge-goals-per-locale-microbit.test.js': 6,
};

// A new lesson goal test that is not in SLOW_TESTS yet: these run the VM for every locale and are slow.
const LESSON_GOALS_PATTERN = /^test\/unit\/lib\/lessons\/challenge-goals-/;
const LESSON_GOALS_WEIGHT = 30;
// Most files take under a second.
const DEFAULT_WEIGHT = 1;

/**
 * The path of a test file relative to its project root, with `/` as the separator.
 * @param {object} test - A jest test.
 * @returns {string} The relative path.
 */
const relativePath = (test) => path.relative(test.context.config.rootDir, test.path).split(path.sep).join('/');

/**
 * The expected seconds of a test file on CI.
 * @param {object} test - A jest test.
 * @returns {number} The weight.
 */
const weightOf = (test) => {
    const rel = relativePath(test);
    if (Object.prototype.hasOwnProperty.call(SLOW_TESTS, rel)) return SLOW_TESTS[rel];
    if (LESSON_GOALS_PATTERN.test(rel)) return LESSON_GOALS_WEIGHT;
    return DEFAULT_WEIGHT;
};

/**
 * Compare two tests: heavier first, then by path so every shard job computes the same order.
 * @param {object} a - A jest test.
 * @param {object} b - A jest test.
 * @returns {number} The order.
 */
const heavierFirst = (a, b) => {
    const diff = weightOf(b) - weightOf(a);
    if (diff !== 0) return diff;
    const pa = relativePath(a);
    const pb = relativePath(b);
    if (pa < pb) return -1;
    return pa > pb ? 1 : 0;
};

class SmalrubySequencer extends Sequencer {
    /**
     * Split the tests into shards of about the same total weight (longest processing time first).
     * @param {Array<object>} tests - All the test files.
     * @param {{shardIndex: number, shardCount: number}} options - The 1-based shard and the count.
     * @returns {Array<object>} The tests of this shard.
     */
    shard(tests, { shardIndex, shardCount }) {
        const loads = new Array(shardCount).fill(0);
        const shards = loads.map(() => []);
        [...tests].sort(heavierFirst).forEach((test) => {
            let target = 0;
            for (let i = 1; i < shardCount; i++) {
                if (loads[i] < loads[target]) target = i;
            }
            loads[target] += weightOf(test);
            shards[target].push(test);
        });
        return shards[shardIndex - 1];
    }

    /**
     * Run the heavy files first. Files of the same weight keep the order of the default sequencer
     * (failed last time, then the largest files).
     * @param {Array<object>} tests - The test files of this run.
     * @returns {Promise<Array<object>>} The ordered tests.
     */
    async sort(tests) {
        const base = await super.sort(tests);
        return [...base].sort((a, b) => weightOf(b) - weightOf(a));
    }
}

module.exports = SmalrubySequencer;
module.exports.weightOf = weightOf;
module.exports.SLOW_TESTS = SLOW_TESTS;
