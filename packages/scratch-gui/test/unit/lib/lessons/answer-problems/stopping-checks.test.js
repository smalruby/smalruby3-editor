// レッスンの画面で動かしたときも、判定の記録（run-program.js）と同じ行で止まる（文と、右の列のコンソールが食い違わない）。
import { createIntl } from 'react-intl';
import { japaneseScriptsToRun } from '../../../../../src/containers/ruby-tab/dncl-green-flag';
import { runScriptsInOrder } from '../../../../../src/containers/ruby-tab/dncl-run-in-order';
import { DnclRuntimeWarnings } from '../../../../../src/containers/ruby-tab/dncl-runtime-warnings';
import { dnclToRuby } from '../../../../../src/lib/dncl/dncl-to-ruby';
import { runProgram } from '../../../../../src/lib/lessons/answer-problems/run-program';
import { STOPPING_CHECKS } from '../../../../../src/lib/lessons/answer-problems/stopping-checks';
import { createIsolatedVm } from '../../../../../src/lib/lessons/isolated-vm';
import { targetCodeToBlocks } from '../../../../../src/lib/ruby-to-blocks-converter';
import { SMALRUBY_CONSOLE_EXTENSION_ID } from '../../../../../src/lib/smalruby-console-loaded';
import ja from '../../../../../src/locales/ja';
import '../../../../helpers/performance-marks';

const targetOf = (isStage, name) => ({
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
});

// 画面の VM の代わり。ruby-tab.jsx と同じ部品で動かす
const runOnScreen = async (source, options) => {
    const vm = createIsolatedVm([SMALRUBY_CONSOLE_EXTENSION_ID]);
    await vm.loadProject({
        targets: [targetOf(true, 'Stage'), { ...targetOf(false, 'Sprite1'), visible: false }],
        monitors: [],
        extensions: [],
        meta: { semver: '3.0.0' },
    });
    const { runtime } = vm;
    const target = runtime.targets[1];
    vm.setEditingTarget(target.id);
    const { ruby, sourceMap } = dnclToRuby(source);
    const converter = await targetCodeToBlocks(vm, target, ruby, null, { version: '2' });
    await converter.apply();
    const out = [];
    const told = [];
    runtime.on('SMALRUBY_CONSOLE_PRINT', (line) => out.push(line));
    runtime.on('SMALRUBY_CONSOLE_WARNING', ({ text, line, count }) => told.push({ text, line, count }));
    const warnings = new DnclRuntimeWarnings({
        vm,
        getEditor: () => null,
        getMonaco: () => null,
        getIntl: () => createIntl({ locale: 'ja', messages: ja }),
        isActive: () => true,
    });
    warnings.startRun({ converter, code: ruby, sourceMap, japanese: source, ...options });
    runtime.currentStepTime = 1000 / 30;
    const run = runScriptsInOrder(runtime, japaneseScriptsToRun(target.blocks), (id) =>
        runtime.toggleScript(id, { target, stackClick: true }),
    );
    for (let i = 0; i < 200 && run.isRunning(); i++) {
        runtime._step();
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
    const isRunning = run.isRunning() || runtime.threads.length > 0;
    warnings.flush();
    warnings.dispose();
    vm.quit();
    return { out, told, isRunning };
};

const PROGRAMS = {
    'an index out of range in a condition': [
        'A = [3, 5, 4]',
        'kai = 0',
        'i を 0 から 2 まで 1 ずつ増やしながら繰り返す:',
        '    もし A[i] < A[i + 1] ならば:',
        '        kai = kai + 1',
        '表示する(kai, "回")',
    ],
    'an index out of range in a calculation': ['A = [3]', 'x = 5 - A[1] - 3', '表示する(x)'],
    'an index out of range where a value is put': ['A = [3]', '表示する("a")', 'A[1] = 4', '表示する("b")'],
    'dividing by 0 after some lines': [
        'goukei = 0',
        'i を 1 から 5 まで 1 ずつ増やしながら繰り返す:',
        '    goukei = goukei + i * 10',
        '    表示する("合計", goukei / (i - 3), "円")',
    ],
    'inside a function, with a script after it': [
        '関数 f(a):',
        '    表示する(a)',
        '    1 ％ a を返す',
        'x = f(1)',
        'x = f(0)',
        '表示する("b")',
    ],
};

describe.each(Object.entries(PROGRAMS))('%s', (_name, rows) => {
    const source = rows.join('\n');

    test('the screen stops at the line of the record, with the same output', async () => {
        const record = await runProgram(source);
        expect(record.error.kind).toBe('runtime');
        const screen = await runOnScreen(source, { stopOn: STOPPING_CHECKS });
        expect(screen.out).toEqual(record.out);
        expect(screen.told).toEqual([
            { text: expect.stringMatching(/ここで止まりました。$/), line: record.error.line, count: 1 },
        ]);
        expect(screen.isRunning).toBe(false);
    });

    test('the usual Japanese tab goes on', async () => {
        const { told } = await runOnScreen(source);
        expect(told.length).toBeGreaterThan(0);
        told.forEach(({ text }) => expect(text).toMatch(/続けます。$/));
    });
});

test('the checks which do not stop the record do not stop the screen', async () => {
    const source = 'A = [3, 4]\n表示する(A[0.5])\nx = "a"\n表示する(x - 1)\n表示する("b")';
    const record = await runProgram(source);
    expect(record.error).toBeNull();
    const { out, told } = await runOnScreen(source, { stopOn: STOPPING_CHECKS });
    expect(out).toEqual(record.out);
    told.forEach(({ text }) => expect(text).toMatch(/続けます。$/));
});
