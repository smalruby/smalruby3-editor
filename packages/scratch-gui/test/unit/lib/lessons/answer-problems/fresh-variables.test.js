// 同じ VM で何回動かしても、毎回新しい VM で動かす記録（run-program.js）と同じ表示になる（#5815）。
import { japaneseScriptsToRun } from '../../../../../src/containers/ruby-tab/dncl-green-flag';
import { dnclToRuby } from '../../../../../src/lib/dncl/dncl-to-ruby';
import { clearVariables } from '../../../../../src/lib/lessons/answer-problems/fresh-variables';
import { lines } from '../../../../../src/lib/lessons/answer-problems/lines';
import { runProgram } from '../../../../../src/lib/lessons/answer-problems/run-program';
import { createIsolatedVm } from '../../../../../src/lib/lessons/isolated-vm';
import { targetCodeToBlocks } from '../../../../../src/lib/ruby-to-blocks-converter';
import { SMALRUBY_CONSOLE_EXTENSION_ID } from '../../../../../src/lib/smalruby-console-loaded';
import '../../../../helpers/performance-marks';

const target = (isStage, name, more = {}) => ({
    isStage,
    name,
    variables: {},
    lists: {},
    broadcasts: {},
    blocks: {},
    comments: {},
    costumes: [
        {
            name: 'costume1',
            assetId: 'cd21514d0531fdffb22204e0ec5ed84a',
            md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
            dataFormat: 'svg',
            rotationCenterX: 0,
            rotationCenterY: 0,
        },
    ],
    sounds: [],
    currentCostume: 0,
    volume: 100,
    layerOrder: isStage ? 0 : 1,
    ...more,
});

let vm = null;
const load = async (stage = {}, sprite = {}) => {
    vm = createIsolatedVm([SMALRUBY_CONSOLE_EXTENSION_ID]);
    await vm.loadProject({
        targets: [target(true, 'Stage', stage), target(false, 'Sprite1', sprite)],
        monitors: [],
        extensions: [],
        meta: { semver: '3.0.0' },
    });
    vm.setEditingTarget(vm.runtime.targets.find(({ isStage }) => !isStage).id);
};
afterEach(() => vm.quit());

// 画面と同じく、同じ作品のまま動かす
const runOnce = async (source) => {
    const { editingTarget, runtime } = vm;
    const converter = await targetCodeToBlocks(vm, editingTarget, dnclToRuby(source).ruby, null, { version: '2' });
    await converter.apply();
    const out = [];
    const print = (line) => out.push(line);
    runtime.on('SMALRUBY_CONSOLE_PRINT', print);
    clearVariables(vm);
    runtime.currentStepTime = 1000 / 30;
    for (const id of japaneseScriptsToRun(editingTarget.blocks)) {
        runtime.toggleScript(id, { target: editingTarget, stackClick: true });
        for (let i = 0; i < 100 && runtime.threads.length > 0; i++) runtime._step();
    }
    runtime.removeListener('SMALRUBY_CONSOLE_PRINT', print);
    return out;
};

test.each([
    [
        'a variable used before a value is put in it',
        lines('i を 1 から 3 まで 1 ずつ増やしながら繰り返す:', '    goukei = goukei + i', '    表示する(goukei)'),
        ['1', '3', '6'],
    ],
    ['an array added to before it is made', lines('A に 5 を追加する', '表示する(要素数(A))'), ['1']],
])('%s: the second run shows the same as the first', async (_name, source, expected) => {
    expect((await runProgram(source)).out).toEqual(expected);
    await load();
    expect(await runOnce(source)).toEqual(expected);
    expect(await runOnce(source)).toEqual(expected);
    expect(await runOnce(source)).toEqual(expected);
});

test('the variables and lists of the sprite and the stage are cleared, the messages are kept', async () => {
    await load(
        { variables: { g: ['total', 7] }, lists: { h: ['items', [1, 2]] } },
        { variables: { a: ['count', 3] }, lists: { b: ['names', ['x']] } },
    );
    vm.runtime.getTargetForStage().createVariable('m', 'message1', 'broadcast_msg');
    clearVariables(vm);
    const valuesOf = ({ variables }) => Object.fromEntries(Object.values(variables).map((v) => [v.name, v.value]));
    expect(valuesOf(vm.runtime.getTargetForStage())).toEqual({ total: 0, items: [], message1: 'message1' });
    expect(valuesOf(vm.editingTarget)).toEqual({ count: 0, names: [] });
});
