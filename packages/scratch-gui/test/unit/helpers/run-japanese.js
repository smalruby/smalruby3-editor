// Runs a Japanese program in the VM as the Japanese tab does: Japanese → Ruby → blocks, and the
// Japanese written again from the blocks. Call `loadPrism()` before it and `stopJapanese()` after.
import VM from '@smalruby/scratch-vm';
import ExecutionTrace from '@smalruby/scratch-vm/src/smalruby/execution-trace';
import { japaneseScriptsToRun } from '../../../src/containers/ruby-tab/dncl-green-flag';
import { DnclRunCounts } from '../../../src/containers/ruby-tab/dncl-run-counts';
import { runScriptsInOrder } from '../../../src/containers/ruby-tab/dncl-run-in-order';
import { rewrittenJapaneseSource, sourceMapOfRun } from '../../../src/containers/ruby-tab/dncl-run-source';
import { rubyAfterRun, rubyInScriptOrder } from '../../../src/lib/dncl/dncl-script-order';
import { dnclToRuby } from '../../../src/lib/dncl/dncl-to-ruby';
import RubyGenerator from '../../../src/lib/ruby-generator';
import { targetCodeToBlocks } from '../../../src/lib/ruby-to-blocks-converter';

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

// A project needs a costume for each target.
const costume = {
    name: 'costume1',
    assetId: 'cd21514d0531fdffb22204e0ec5ed84a',
    md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
    dataFormat: 'svg',
    rotationCenterX: 0,
    rotationCenterY: 0,
};
const targetJson = (isStage, name) => ({
    isStage,
    name,
    variables: {},
    lists: {},
    broadcasts: {},
    blocks: {},
    comments: {},
    currentCostume: 0,
    costumes: [costume],
    sounds: [],
    volume: 100,
    layerOrder: isStage ? 0 : 1,
    ...(isStage
        ? {}
        : { visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around' }),
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let vm;

/** Stop the VM of the last run (call it in `afterEach`). */
const stopJapanese = () => {
    if (!vm) return;
    vm.stopAll();
    vm.runtime.quit();
    vm = null;
};

/**
 * Run a Japanese program as the Japanese tab does, with the switch 「実行回数とトレース」 on.
 * @param {string} ja - The Japanese program.
 * @param {object} [options] - The options.
 * @param {boolean} [options.stepping] - Whether to step one line at a time (to the end).
 * @param {boolean} [options.fromBlocks] - Whether to run the Ruby of the blocks, as when a project is
 *     opened and run before its Japanese is edited (`puts`, not `console.puts`; issue #2378).
 * @returns {Promise<{badges: Array<object>, table: object, stops: Array<number>, japanese: string}>}
 *     The badges (`{line, count}`), the trace table, the lines the steps stopped at and the Japanese
 *     the editor shows after the run started.
 */
const runJapanese = async (ja, { stepping = false, fromBlocks = false } = {}) => {
    vm = new VM();
    await vm.loadProject({
        targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
        monitors: [],
        extensions: [],
        meta: { semver: '3.0.0' },
    });
    const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
    vm.setEditingTarget(sprite.id);
    const { ruby, sourceMap, errors } = dnclToRuby(ja);
    expect(errors).toEqual([]);
    const convert = async (code) => {
        const made = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
        expect(made.errors).toEqual([]);
        await made.apply();
        return made;
    };
    let code = ruby;
    let converter = await convert(code);
    if (fromBlocks) {
        code = rubyInScriptOrder(sprite, RubyGenerator.targetToCode(sprite, { version: '2' }), '2');
        converter = await convert(code);
    }

    // The tab writes the program again from the blocks (`a = 1, b = 2` becomes 2 lines).
    const regenerated = rubyAfterRun(sprite, code, { version: '2', isJapanese: true });
    const source =
        regenerated === null
            ? { japanese: ja, sourceMap: sourceMapOfRun({ japanese: ja, sourceMap, code }) }
            : rewrittenJapaneseSource({ regenerated, code, target: sprite });

    const jaLines = source.japanese.split('\n');
    const editor = {
        getModel: () => ({
            getLineCount: () => jaLines.length,
            getLineContent: (line) => jaLines[line - 1] || '',
        }),
        createDecorationsCollection: () => ({ set: () => {}, clear: () => {}, getRanges: () => [] }),
        revealLineInCenterIfOutsideViewport: () => {},
    };
    const traces = [];
    const stops = [];
    const view = new DnclRunCounts({
        vm,
        getEditor: () => editor,
        isActive: () => true,
        onTraceChange: (value) => traces.push(value),
        onStepChange: (value) => {
            if (value) stops.push(value.line);
        },
    });
    view.setShown(true);
    view.setReadMode(true);
    view.startRun({ converter, code, sourceMap: source.sourceMap, stepping });

    vm.start();
    const scripts = japaneseScriptsToRun(sprite.blocks);
    runScriptsInOrder(vm.runtime, scripts, (topBlockId) =>
        vm.runtime.toggleScript(topBlockId, { target: sprite, stackClick: true }),
    );
    for (let i = 0; i < 400; i++) {
        await sleep(5);
        if (stepping && view.stepping && ExecutionTrace.of(vm.runtime).paused) view.step();
        if (vm.runtime.threads.length === 0 && !(stepping && view.stepping)) break;
    }
    vm.runtime.emit('PROJECT_RUN_STOP');
    const badges = view._badges.map(({ line, count }) => ({ line, count }));
    const table = traces.filter(Boolean).pop().table;
    view.dispose();
    return { badges, table, stops, japanese: source.japanese };
};

export { runJapanese, stopJapanese };
