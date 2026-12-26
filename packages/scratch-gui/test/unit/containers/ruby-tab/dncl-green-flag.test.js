// The green flag runs the Japanese program in the Japanese mode, on any tab (Issues #2552, #2858).
import {
    japaneseGreenFlagRun,
    japaneseRunStart,
    japaneseRunToKeep,
    japaneseScriptsToRun,
    japaneseScriptsToStart,
} from '../../../../src/containers/ruby-tab/dncl-green-flag';
import { BLOCKS_TAB_INDEX, JAPANESE_TAB_INDEX, RUBY_TAB_INDEX } from '../../../../src/reducers/editor-tab';

describe('japaneseGreenFlagRun', () => {
    test('makes the blocks from the Japanese and runs them on the Japanese tab', () => {
        expect(japaneseGreenFlagRun({ dnclMode: true, activeTabIndex: JAPANESE_TAB_INDEX })).toBe('japanese');
    });

    test('runs the blocks as they are on the other tabs, as if they had a green flag hat (Issue #2858)', () => {
        expect(japaneseGreenFlagRun({ dnclMode: true, activeTabIndex: BLOCKS_TAB_INDEX })).toBe('blocks');
        expect(japaneseGreenFlagRun({ dnclMode: true, activeTabIndex: 1 })).toBe('blocks');
        expect(japaneseGreenFlagRun({ dnclMode: true, activeTabIndex: RUBY_TAB_INDEX })).toBe('blocks');
    });

    test('does not run when the program is not in Japanese', () => {
        expect(japaneseGreenFlagRun({ dnclMode: false, activeTabIndex: JAPANESE_TAB_INDEX })).toBe(null);
        expect(japaneseGreenFlagRun({ dnclMode: false, activeTabIndex: BLOCKS_TAB_INDEX })).toBe(null);
        expect(japaneseGreenFlagRun({ dnclMode: false, activeTabIndex: RUBY_TAB_INDEX })).toBe(null);
    });
});

const makeBlocks = (opcodes) => ({
    getScripts: () => Object.keys(opcodes),
    getBlock: (id) => ({ id, opcode: opcodes[id] }),
    getOpcode: (block) => block.opcode,
});

describe('japaneseScriptsToRun', () => {
    test('runs the top-level scripts, in the written order', () => {
        const blocks = makeBlocks({ a: 'data_setvariableto', b: 'control_repeat' });
        expect(japaneseScriptsToRun(blocks)).toEqual(['a', 'b']);
    });

    test('does not run the body of a defined function (Issue #2609)', () => {
        const blocks = makeBlocks({ d: 'procedures_definition', a: 'smalrubyConsole_print' });
        expect(japaneseScriptsToRun(blocks)).toEqual(['a']);
    });
});

describe('japaneseScriptsToStart', () => {
    const makeRuntime = (runningTopBlocks = []) => ({
        getIsHat: (opcode) => opcode === 'event_whenflagclicked' || opcode === 'event_whenkeypressed',
        threads: runningTopBlocks.map((topBlock) => ({ topBlock, status: 0 })),
    });

    test('starts the scripts without a hat, in the written order', () => {
        const blocks = makeBlocks({ a: 'data_setvariableto', b: 'control_repeat' });
        expect(japaneseScriptsToStart(blocks, makeRuntime())).toEqual(['a', 'b']);
    });

    test('leaves the hat scripts to the green flag itself', () => {
        const blocks = makeBlocks({ a: 'data_setvariableto', f: 'event_whenflagclicked', k: 'event_whenkeypressed' });
        expect(japaneseScriptsToStart(blocks, makeRuntime())).toEqual(['a']);
    });

    test('does not run the body of a defined function (Issue #2609)', () => {
        const blocks = makeBlocks({ d: 'procedures_definition', a: 'smalrubyConsole_print' });
        expect(japaneseScriptsToStart(blocks, makeRuntime())).toEqual(['a']);
    });

    test('does not stop a script that is already running', () => {
        const blocks = makeBlocks({ a: 'data_setvariableto', b: 'control_repeat' });
        expect(japaneseScriptsToStart(blocks, makeRuntime(['b']))).toEqual(['a']);
    });

    test('starts a script again when its thread is done', () => {
        const blocks = makeBlocks({ a: 'data_setvariableto' });
        const runtime = makeRuntime();
        runtime.threads = [{ topBlock: 'a', status: 4 }];
        expect(japaneseScriptsToStart(blocks, runtime)).toEqual(['a']);
    });
});

// Issue #3068: leaving the Japanese tab while another way converts the same Ruby gives the
// converter that made no blocks. Keeping it broke the runtime warnings of the next green flag.
describe('japaneseRunToKeep', () => {
    const run = (converter) => ({ targetId: 'sprite1', converter, code: 'x', sourceMap: null, japanese: '' });

    test('keeps the run of the converter that made the blocks', () => {
        const kept = run({ result: true, apply: () => Promise.resolve(), getLineForBlockId: () => 1 });
        expect(japaneseRunToKeep(kept)).toBe(kept);
    });

    test('keeps nothing when the HOC gave the converter that made no blocks', () => {
        expect(japaneseRunToKeep(run({ result: true, errors: [], apply: () => Promise.resolve() }))).toBe(null);
    });
});

describe('japaneseRunStart', () => {
    test('starts the scripts of the Japanese program when there are some', () => {
        expect(japaneseRunStart({ greenFlag: true, scriptCount: 2, restartKoshien: false })).toBe('run');
        expect(japaneseRunStart({ greenFlag: false, scriptCount: 1, restartKoshien: false })).toBe('run');
    });

    test('starts the koshien game over even without a script to start', () => {
        expect(japaneseRunStart({ greenFlag: true, scriptCount: 0, restartKoshien: true })).toBe('run');
    });

    test('watches the scripts of the other sprites the green flag started, with no program in the editing sprite (Issue #4128)', () => {
        expect(japaneseRunStart({ greenFlag: true, scriptCount: 0, restartKoshien: false })).toBe('watch');
    });

    test('tells that nothing can be run when the run button finds no script', () => {
        expect(japaneseRunStart({ greenFlag: false, scriptCount: 0, restartKoshien: false })).toBe('cannot');
    });
});
