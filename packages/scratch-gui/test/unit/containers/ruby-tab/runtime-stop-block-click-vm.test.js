// === Smalruby: This file is Smalruby-specific (a block clicked on the Code tab does not stop a run) ===
/**
 * While a run of the Ruby tab or the Japanese tab goes on, a block clicked on the Code tab goes on at
 * its violation, and the run goes on too (Issue #4706). The program is converted to blocks and run in
 * a real VM. The VM comes from the source, as the GUI bundles it, not from `dist/`.
 */
import VM from '@smalruby/scratch-vm/src/virtual-machine';
import { createIntl } from 'react-intl';
import { WARNING_EVENT } from '../../../../src/components/smalruby-console/smalruby-console.jsx';
import { DnclRuntimeWarnings } from '../../../../src/containers/ruby-tab/dncl-runtime-warnings';
import { RubyRuntimeWarnings } from '../../../../src/containers/ruby-tab/ruby-runtime-warnings';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import ja from '../../../../src/locales/ja';

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

// The uuid of scratch-vm is published as ES modules, which jest does not read here.
jest.mock('../../../../../scratch-vm/node_modules/uuid/dist/index.js', () => ({ v1: () => 'run', v4: () => 'id' }));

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

// The run goes on in a loop. The script without a hat is the one clicked. A key divides in the run.
const CODE = [
    'when_flag_clicked do',
    '  loop do',
    '    @count += 1',
    '  end',
    'end',
    '',
    'when_key_pressed("space") do',
    '  @by_key = 7 / 0',
    'end',
    '',
    '@clicked = 7 / 0',
].join('\n');

describe('a block clicked on the Code tab while a run of the Ruby or Japanese tab goes on (#4706)', () => {
    let vm;
    let sprite;
    let converter;

    const options = () => ({
        vm,
        getEditor: () => null,
        getMonaco: () => null,
        getIntl: () => createIntl({ locale: 'ja', messages: ja }),
    });

    const start = () => {
        vm.start();
        vm.greenFlag();
        return sleep(100);
    };

    const click = () => {
        const { blocks } = sprite;
        const blockId = blocks.getScripts().find((id) => blocks.getBlock(id).opcode === 'data_setvariableto');
        blocks.blocklyListen({ type: 'click', targetType: 'block', blockId });
        return sleep(200);
    };

    const isRunning = () =>
        vm.runtime.threads.some(
            (thread) => sprite.blocks.getBlock(thread.topBlock).opcode === 'event_whenflagclicked',
        );

    const variable = (name) => String(sprite.lookupVariableByNameAndType(name, '').value);

    beforeEach(async () => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);
        converter = await targetCodeToBlocks(vm, sprite, CODE, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();
    });

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    test('a run of the Ruby tab goes on and tells nothing; its own violation still stops it', async () => {
        let rows = [];
        const warnings = new RubyRuntimeWarnings({
            ...options(),
            getVersion: () => '2',
            onChange: (changed) => {
                rows = changed || [];
            },
            selectTarget: () => {},
        });
        warnings.startRun({ converter, code: CODE });
        await start();

        await click();
        warnings.flush();
        expect(variable('clicked')).toBe('Infinity');
        expect(isRunning()).toBe(true);
        expect(rows).toEqual([]);

        vm.runtime.startHats('event_whenkeypressed', { KEY_OPTION: 'space' });
        await sleep(200);
        warnings.flush();
        warnings.dispose();
        expect(isRunning()).toBe(false);
        expect(rows).toEqual([expect.objectContaining({ line: 8, stopped: true })]);
    }, 20000);

    test('a run of the Japanese tab goes on and tells how the block clicked goes on', async () => {
        const told = [];
        vm.runtime.on(WARNING_EVENT, (warning) => told.push(warning));
        const warnings = new DnclRuntimeWarnings({ ...options(), isActive: () => true });
        warnings.startRun({ converter, code: CODE, sourceMap: null, japanese: '', stopOnViolation: true });
        await start();

        await click();
        warnings.flush();
        warnings.dispose();
        expect(variable('clicked')).toBe('Infinity');
        expect(isRunning()).toBe(true);
        expect(told.map(({ text }) => text)).toEqual([
            '7 / 0: 0 で割ることはできません。結果を Infinity として続けます。',
        ]);
    }, 20000);
});
