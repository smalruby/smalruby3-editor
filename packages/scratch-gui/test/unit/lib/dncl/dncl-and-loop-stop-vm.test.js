// === Smalruby: This file is Smalruby-specific (a loop that stops with `and`, when the blocks run) ===
/**
 * Programs written like the common test notation of 情報I (made by us, not the problems of the
 * test): a function the problem text prepares, written as `関数 名前(引数):`, and a counting loop
 * rewritten as a loop on a condition that stops midway with `and` (Issue #3677).
 *
 * The blocks of Scratch read both sides of `and`, so `i <= 要素数(Data) and Data[i] != x` reads
 * `Data[6]` of an array of 5 items when it stops. The program must give the right result without a
 * warning of the Japanese mode: the right side is not read when the left side decides.
 */
import VM from '@smalruby/scratch-vm';
import RuntimeChecks from '@smalruby/scratch-vm/src/smalruby/runtime-checks';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';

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

/**
 * Run the Japanese with the runtime checks on.
 * @param {VM} vm - The VM.
 * @param {string} japanese - The program.
 * @returns {Promise<{sprite: object, violations: Array<object>}>} The sprite and the warnings.
 */
const run = async (vm, japanese) => {
    await vm.loadProject({
        targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
        monitors: [],
        extensions: [],
        meta: { semver: '3.0.0' },
    });
    const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
    vm.setEditingTarget(sprite.id);
    const { ruby, errors } = dnclToRuby(japanese);
    expect(errors).toEqual([]);
    // The functions stay outside of the script, as the Japanese tab places them.
    const lines = ruby.split('\n');
    const defs = [];
    const body = [];
    let inDef = false;
    for (const line of lines) {
        if (line.startsWith('def ')) inDef = true;
        (inDef ? defs : body).push(line);
        if (inDef && line === 'end') inDef = false;
    }
    const code = [...defs, 'when_flag_clicked do', ...body.map((line) => `  ${line}`), 'end'].join('\n');
    const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
    expect(converter.errors).toEqual([]);
    await converter.apply();
    const violations = [];
    vm.runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (e) => violations.push(e));
    RuntimeChecks.of(vm.runtime).setEnabled(true);
    vm.start();
    vm.greenFlag();
    // Wait until the script ends (a fixed wait can be too short on a busy CI).
    const deadline = Date.now() + 15000;
    while (vm.runtime.threads.length > 0 && Date.now() < deadline) {
        await sleep(20);
    }
    expect(vm.runtime.threads).toEqual([]);
    RuntimeChecks.of(vm.runtime).setEnabled(false);
    return { sprite, violations };
};

const valueOf = (sprite, name) => Number(sprite.lookupVariableByNameAndType(name, '').value);

describe('a loop on a condition that stops midway with and (#3677)', () => {
    let vm;

    beforeEach(() => {
        vm = new VM();
    });

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    const search = (target) =>
        [
            '# すべての配列の添字は 1 から始まる。',
            'Data = [12, 7, 30, 7, 25]',
            `x = ${target}`,
            'i = 1',
            'i <= 要素数(Data) and Data[i] != x の間，繰り返す:',
            '⎿ i = i + 1',
            'ばんめ = i',
        ].join('\n');

    test('stops at the first item that is x', async () => {
        const { sprite, violations } = await run(vm, search(7));
        expect(valueOf(sprite, 'ばんめ')).toBe(2);
        expect(violations).toEqual([]);
    }, 20000);

    test('goes past the end without a warning when x is not in the array', async () => {
        const { sprite, violations } = await run(vm, search(99));
        expect(valueOf(sprite, 'ばんめ')).toBe(6);
        expect(violations).toEqual([]);
    }, 20000);

    test('still tells an index out of range that the left side does not guard', async () => {
        const japanese = [
            '# すべての配列の添字は 1 から始まる。',
            'Data = [12, 7, 30]',
            'i = 1',
            'Data[i] != 99 and i <= 5 の間，繰り返す:',
            '⎿ i = i + 1',
            'ばんめ = i',
        ].join('\n');
        const { sprite, violations } = await run(vm, japanese);
        expect(valueOf(sprite, 'ばんめ')).toBe(6);
        expect(violations.map((v) => [v.checkId, v.opcode])).toContainEqual(['C1', 'data_itemoflist']);
    }, 20000);
});

describe('a function the problem text prepares (#3677)', () => {
    let vm;

    beforeEach(() => {
        vm = new VM();
    });

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    test('is written as 関数 名前(引数): and used in an expression', async () => {
        const japanese = [
            '# すべての配列の添字は 1 から始まる。',
            '# 大きいほう(a, b)…a と b のうち大きいほうの値を返す。',
            '# 例えば，大きいほう(3, 8) は 8 となる。',
            '関数 大きいほう(a, b):',
            '｜ もし a > b ならば:',
            '｜ ⎿ a を返す',
            '⎿ b を返す',
            'Data = [12, 7, 30, 7, 25]',
            'saidai = Data[1]',
            'i を 2 から 要素数(Data) まで 1 ずつ増やしながら繰り返す:',
            '⎿ saidai = 大きいほう(saidai, Data[i])',
        ].join('\n');
        const { sprite, violations } = await run(vm, japanese);
        expect(valueOf(sprite, 'saidai')).toBe(30);
        expect(violations).toEqual([]);
    }, 20000);
});
