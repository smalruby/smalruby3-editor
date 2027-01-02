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
 * Update SLOW_TESTS when a unit test file takes more than about 5 seconds on CI, or an integration
 * test file more than about 20 seconds (the start and end time of each file are in the
 * jest-results-unit-gui-shard-<N> / jest-results-integration-gui-shard-<N> artifacts).
 */
const path = require('path');
const Sequencer = require('@jest/test-sequencer').default;

// Seconds on CI (ubuntu, 3 workers, FORCE_COLOR=0), measured in December 2026. Paths are relative to packages/scratch-gui.
const SLOW_TESTS = {
    'test/unit/lib/lessons/challenge-goals-l5-partner-shimaraby.test.js': 168,
    'test/unit/lib/lessons/challenge-goals-l5-partner-shimacat.test.js': 147,
    'test/unit/lib/lessons/challenge-goals-chat-l1-l4.test.js': 145,
    'test/unit/lib/lessons/challenge-goals-chat-l5.test.js': 135,
    'test/unit/lib/lessons/challenge-goals-per-locale-region.test.js': 107,
    // Estimated: it ran the region / rhythm / catch / mbit / polygon operations again (193 s) until #3451.
    'test/unit/lib/lessons/challenge-goals-per-locale-chat.test.js': 100,
    'test/unit/lib/lessons/challenge-goals-per-locale-blocks.test.js': 88,
    'test/unit/lib/lessons/challenge-goals-per-locale-catch.test.js': 75,
    'test/unit/lib/lessons/challenge-goals-shimacat-role.test.js': 68,
    'test/unit/lib/lessons/challenge-goals-per-locale-rhythm.test.js': 57,
    'test/unit/lib/lessons/challenge-goals-per-locale-polygon.test.js': 48,
    'test/unit/lib/lessons/challenge-goals-task-parts.test.js': 6,
    // Estimated from a local run: it runs 46 programs of the course on a VM.
    'test/unit/lib/lessons/challenge-goals-programmer-parts.test.js': 52,
    'test/unit/lib/lessons/challenge-goals-chat-parts.test.js': 85,
    // Estimated from a local run: it runs programs that do not meet the goal on a VM.
    'test/unit/lib/lessons/challenge-not-yet.test.js': 8,
    'test/unit/util/project-saver-hoc.test.jsx': 38,
    // Estimated locally (--runInBand): loads the koshien extension in a VM and draws every koshien diagram in 3 locales.
    'test/unit/lib/lessons/koshien-activity-diagram.test.js': 34,
    // Estimated locally (--runInBand): loads the pen, micro:bit and koshien extensions in a VM and the Ruby converter.
    'test/unit/lib/lessons/extension-menu-diagram.test.js': 21,
    'test/unit/lib/dncl/dncl-koshien-practice-game.test.js': 10,
    'test/unit/lib/lessons/koshien-ruby-play.test.js': 15,
    // Estimated from a local run (about 7 s): it runs every answer, choice and trap of the problems on a VM.
    'test/unit/lib/lessons/answer-problems/problems.test.js': 7,
    'test/unit/lib/lessons/answer-problems/nested-loops.test.js': 8,
    'test/unit/lib/lessons/answer-problems/time-model.test.js': 6,
    // Estimated from a local run: they run the answers and the traps of the programs on a VM.
    'test/unit/components/lesson-answer-write.test.jsx': 8,
    'test/unit/components/lesson-answer-edit-words.test.js': 8,
    // Estimated from a local run (about 6 s): it runs every row of assignments/src/hs-ja-python/table.json on a VM.
    'test/unit/lib/dncl/dncl-python-table.test.js': 6,
    // Estimated from a local run (about 5 s): it runs every problem of assignments/src/hs-kyotsu-practice/ on a VM.
    'test/unit/lib/dncl/dncl-kyotsu-practice.test.js': 6,
    // Estimated from a local run (about 5 s): it runs 24 programs on a VM three times, in the two versions of Ruby.
    'test/unit/lib/ruby-roundtrip/comparison-with-two-methods.test.js': 6,
    // Estimated from a local run (about 7 s): it runs 90 short programs on a VM, twice each.
    'test/unit/lib/ruby-roundtrip/method-value-in-variable.test.js': 8,
    // Estimated from a local run (about 4 s): it runs 16 short programs on a VM, twice each.
    'test/unit/lib/ruby-roundtrip/attr-operator-write.test.js': 4,
    // Estimated from a local run (about 5 s): it runs 50 short programs on a VM, twice each.
    'test/unit/lib/ruby-roundtrip/string-method-of-method-value.test.js': 6,
    // Integration tests (Selenium), measured with 4 workers per shard.
    'test/integration/sprites.test.js': 126,
    'test/integration/blocks.test.js': 124,
    'test/integration/smalruby-lesson1-clear.test.js': 94,
    'test/integration/sounds.test.js': 92,
    'test/integration/costumes.test.js': 86,
    'test/integration/dncl-code-tab-script-order.test.js': 81,
    // Estimated: 80 s for 26 tests, and 4 more of about the same length were added (#5078).
    'test/integration/dncl-mode-validation.test.js': 92,
    // Estimated from a local run (about 41 s; it was 17 s for the tests measured as 36 s on CI).
    'test/integration/smalruby-lessons-library.test.js': 75,
    'test/integration/studuino-mode.test.js': 69,
    'test/integration/menu-bar.test.js': 66,
    'test/integration/ruby-module.test.js': 59,
    // Estimated from a local run (--runInBand).
    'test/integration/ruby-method-block-menu.test.js': 58,
    'test/integration/smalruby-lesson1-challenges-1-4.test.js': 48,
    'test/integration/smalruby-lesson1-challenges-9-11.test.js': 47,
    'test/integration/sb-file-uploader-hoc.test.js': 46,
    'test/integration/dncl-leave-untouched.test.js': 45,
    'test/integration/studuino-lesson-guard.test.js': 40,
    'test/integration/block-palette.test.js': 39,
    'test/integration/smalruby-lesson1-challenges-5-8.test.js': 39,
    'test/integration/block-display-modal.test.js': 38,
    'test/integration/backdrops.test.js': 37,
    'test/integration/smalruby-lessons-hint.test.js': 37,
    'test/integration/ruby-tab.test.js': 36,
    'test/integration/ruby-tab-completion-and-indent.test.js': 34,
    'test/integration/lesson-goal.test.js': 33,
    'test/integration/v1-detection-prompt.test.js': 33,
    'test/integration/smalruby-help-menu.test.js': 32,
    'test/integration/smalruby-lessons.test.js': 32,
    'test/integration/project-state.test.js': 31,
    'test/integration/smalruby-lesson0.test.js': 30,
    'test/integration/localization.test.js': 29,
    'test/integration/studuino-japanese-mode.test.js': 29,
    'test/integration/koshien-right-column.test.js': 37,
    'test/integration/backpack.test.js': 25,
    'test/integration/dncl-keep-error-text.test.js': 25,
    'test/integration/smalruby-lessons-en.test.js': 25,
    'test/integration/smalruby-lessons-next-challenge.test.js': 25,
    'test/integration/smalruby-lesson-task-bar-layout.test.js': 24,
    'test/integration/ruby-editor-actions.test.js': 23,
    'test/integration/dncl-problem-form.test.js': 21,
    'test/integration/dncl-typing-indent.test.js': 21,
    'test/integration/smalrubot-s1-connection-flow.test.js': 20,
    // Estimated from local runs (about 230 s): it checks seven phone screens in three locales, twice (the lesson and the readiness check).
    'test/integration/smalruby-lesson-phone.test.js': 150,
    // Estimated from a local run (about 25 s for each of the three locales, 20 s for the tablets):
    // it answers the quiz on six phone screens and four wider ones.
    'test/integration/smalruby-lesson-phone-line-quiz.test.js': 105,
    // Estimated from a local run (about 35 s): it loads the editor twice in each of the seven tests.
    'test/integration/mobile-portrait.test.js': 35,
};

// A new lesson goal test that is not in SLOW_TESTS yet: these run the VM for every locale and are slow.
const LESSON_GOALS_PATTERN = /^test\/unit\/lib\/lessons\/challenge-goals-/;
const LESSON_GOALS_WEIGHT = 30;
// Most unit test files take under a second.
const DEFAULT_WEIGHT = 1;
// An integration test file opens the GUI in a browser: the ones not in SLOW_TESTS take about 5 to 20 seconds.
const INTEGRATION_PATTERN = /^test\/integration\//;
const INTEGRATION_WEIGHT = 10;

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
    if (INTEGRATION_PATTERN.test(rel)) return INTEGRATION_WEIGHT;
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
