// === Smalruby: This file is Smalruby-specific (a wrong key of a hash stops a run of the Ruby tab) ===
/**
 * The program is converted to blocks, written back as Ruby (what the run button does) and run in a real
 * VM, twice: the code must stay the same, and the run must stop on the line of the key (Issue #4707).
 */
import VM from '@smalruby/scratch-vm';
import { createIntl } from 'react-intl';
import { RubyRuntimeWarnings } from '../../../../src/containers/ruby-tab/ruby-runtime-warnings';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import ja from '../../../../src/locales/ja';

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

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
    costumes: [costume],
    sounds: [],
    currentCostume: 0,
    volume: 100,
    layerOrder: isStage ? 0 : 1,
    ...(isStage
        ? {}
        : { visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around' }),
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const jaIntl = createIntl({ locale: 'ja', messages: ja });

const makeEditor = (text) => {
    const lines = () => text.split('\n');
    const model = {
        getValue: () => text,
        getLineCount: () => lines().length,
        getLineFirstNonWhitespaceColumn: (n) => lines()[n - 1].search(/\S/) + 1,
        getLineMaxColumn: (n) => lines()[n - 1].length + 1,
    };
    return {
        changeViewZones: (callback) => callback({ addZone: () => 'zone', removeZone: () => {} }),
        getModel: () => model,
        revealLineInCenter: () => {},
        setPosition: () => {},
        focus: () => {},
    };
};
const monaco = { MarkerSeverity: { Warning: 4 }, editor: { setModelMarkers: () => {} } };

describe('a wrong key of a hash in a run of the Ruby tab (#4707)', () => {
    let vm;

    beforeEach(async () => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        vm.setEditingTarget(vm.runtime.targets.find((t) => t.isOriginal && !t.isStage).id);
    });

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    const run = async (code) => {
        const sprite = vm.editingTarget;
        const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        let rows = [];
        const warnings = new RubyRuntimeWarnings({
            vm,
            getEditor: () => makeEditor(code),
            getMonaco: () => monaco,
            getIntl: () => jaIntl,
            getVersion: () => '2',
            onChange: (changed) => {
                rows = changed || [];
            },
            selectTarget: () => {},
        });
        warnings.startRun({ converter, code });
        vm.start();
        vm.greenFlag();
        await sleep(300);
        warnings.flush();
        warnings.dispose();
        RubyGenerator.currentTarget = sprite;
        return { rows, written: RubyGenerator.targetToCode(sprite, { version: '2' }).trim() };
    };

    const program = (...lines) => ['when_flag_clicked do', ...lines.map((line) => `  ${line}`), 'end'].join('\n');

    test.each([
        ['@h = {"a-b": 1}', 'say(@h[:"a b"])', '@h[:"a b"]', 'KeyError'],
        ['@h = {a: 1}', 'say(@h[:x])', '@h[:x]', 'KeyError'],
        ['@h = {"a\\"b" => 1}', 'say(@h["x\\"y"])', '@h["x\\"y"]', 'KeyError'],
        ['@a = "abc"', 'say(@a[:x])', '@a[:x]', 'TypeError'],
        ['@a = "abc"', 'say(@a["x"])', '@a["x"]', 'RuntimeError'],
    ])('%s then %s: every run stops on line 3 and the code stays', async (first, second, expression, exception) => {
        const code = program(first, second);
        let current = code;
        for (let i = 0; i < 2; i++) {
            const { rows, written } = await run(current);
            expect(rows).toHaveLength(1);
            expect(rows[0]).toMatchObject({ line: 3, stopped: true, expression, exception: { name: exception } });
            expect(written).toBe(code);
            current = written;
        }
    });

    test.each([
        ['@h = {"a-b": 1}', 'say(@h[:"a-b"])'],
        ['@h = {}', '@h[:"a b"] = 1'],
        ['@h = {}', 'say(@h.key?(:"a b"))'],
    ])('%s then %s: nothing is told', async (first, second) => {
        const code = program(first, second);
        const { rows, written } = await run(code);
        expect(rows).toEqual([]);
        expect(written).toBe(code);
    });
});
