// The text of ② 実行する follows a run of the real VM: it runs, waits for an input, and ends.
import sb3 from '@smalruby/scratch-vm/src/serialization/sb3';
import ExecutionTrace from '@smalruby/scratch-vm/src/smalruby/execution-trace';
import VirtualMachine from '@smalruby/scratch-vm/src/virtual-machine';
import { act, render, screen } from '@testing-library/react';
import React, { useState } from 'react';
import { IntlProvider } from 'react-intl';
import DnclTracePrediction from '../../../../src/components/dncl-trace-table/dncl-trace-prediction.jsx';
import { DnclRunCounts } from '../../../../src/containers/ruby-tab/dncl-run-counts';
import { runScriptsInOrder } from '../../../../src/containers/ruby-tab/dncl-run-in-order';
import { useRuntimeAsking } from '../../../../src/lib/dncl/use-runtime-asking';
import ja from '../../../../src/locales/ja';

// The source of the VM is read (its build may be older); jest does not read the ES module of its uuid.
jest.mock('@smalruby/scratch-vm/node_modules/uuid/dist/index.js', () => ({ v4: () => `uuid-${Math.random()}` }));

// (01) x ← 1
// (02) wait for an input
// (03) x ← 2
// (04) sets x, in a script of its own (`startBothScripts`)
const LINES = { set: 1, ask: 2, again: 3, later: 4 };
const setX = (value, extra) => ({
    opcode: 'data_setvariableto',
    next: null,
    inputs: { VALUE: [1, [10, value]] },
    fields: { VARIABLE: ['x', 'xId'] },
    shadow: false,
    topLevel: false,
    ...extra,
});
const PROJECT = {
    targets: [
        {
            isStage: true,
            name: 'Stage',
            variables: { xId: ['x', 0] },
            lists: {},
            broadcasts: {},
            blocks: {
                set: setX('1', { next: 'ask', parent: null, topLevel: true, x: 0, y: 0 }),
                ask: {
                    opcode: 'sensing_askandwait',
                    next: 'again',
                    parent: 'set',
                    inputs: { QUESTION: [1, [10, '']] },
                    fields: {},
                    shadow: false,
                    topLevel: false,
                },
                again: setX('2', { parent: 'ask' }),
            },
            comments: {},
            currentCostume: 0,
            costumes: [],
            sounds: [],
            volume: 100,
        },
        // Another sprite, whose script goes on longer than the tests.
        {
            isStage: false,
            name: 'Other',
            variables: {},
            lists: {},
            broadcasts: {},
            blocks: {
                wait: {
                    opcode: 'control_wait',
                    next: null,
                    parent: null,
                    inputs: { DURATION: [1, [5, '1000']] },
                    fields: {},
                    shadow: false,
                    topLevel: true,
                    x: 0,
                    y: 0,
                },
            },
            comments: {},
            currentCostume: 0,
            costumes: [],
            sounds: [],
            volume: 100,
        },
    ],
    monitors: [],
    extensions: [],
    meta: { semver: '3.0.0', vm: '0.2.0', agent: '' },
};

let vm = null;
let view = null;
let tellTrace = null;
let lastTrace = null;
let scriptsRun = null;

// The wiring of ruby-tab.jsx around the panel.
const Panel = () => {
    const [trace, setTrace] = useState(null);
    tellTrace = setTrace;
    lastTrace = trace;
    return (
        <DnclTracePrediction
            phase="run"
            prediction={null}
            trace={trace}
            asking={useRuntimeAsking(vm)}
            stepping={!!(view && view.stepState)}
            onChange={jest.fn()}
            onMake={jest.fn()}
            onPhase={jest.fn()}
            onPickLine={jest.fn()}
        />
    );
};

const steps = async (count = 5) => {
    for (let i = 0; i < count; i++) {
        await act(async () => {
            vm.runtime._step();
            view.refresh();
        });
    }
};
const start = (options = {}) =>
    act(() => {
        view.startRun({
            converter: { getLineForBlockId: (id) => LINES[id] || null },
            code: '',
            sourceMap: { isOfRuby: () => true, rubyLineToDnclLine: (line) => line },
            ...options,
        });
        vm.runtime.toggleScript('set', { target: vm.editingTarget, stackClick: true });
    });
// The program is two scripts, run one by one as ruby-tab.jsx does.
const startBothScripts = () =>
    act(() => {
        const target = vm.editingTarget;
        target.blocks.createBlock({
            id: 'later',
            opcode: 'data_setvariableto',
            next: null,
            parent: null,
            inputs: {},
            fields: { VARIABLE: { name: 'VARIABLE', id: 'xId', value: 'x' } },
            shadow: false,
            topLevel: true,
        });
        view.startRun({
            converter: { getLineForBlockId: (id) => LINES[id] || null },
            code: '',
            sourceMap: { isOfRuby: () => true, rubyLineToDnclLine: (line) => line },
        });
        scriptsRun = runScriptsInOrder(vm.runtime, ['set', 'later'], (id) =>
            vm.runtime.toggleScript(id, { target, stackClick: true }),
        );
    });
const answer = () => act(async () => void vm.runtime.emit('ANSWER', '3'));
const startOtherSprite = () =>
    act(() => {
        const other = vm.runtime.targets.find((target) => target.sprite.name === 'Other');
        vm.runtime.toggleScript('wait', { target: other, stackClick: true });
    });
const badges = () => view._badges.map(({ line, count }) => [line, count]);
// The values the lines of the table show.
const values = () => lastTrace.table.rows.map((row) => JSON.stringify(row));
const note = () => screen.getByTestId('dncl-trace-run-note').textContent;
const text = (name) => ja[`gui.dnclTracePrediction.${name}`];

beforeEach(async () => {
    scriptsRun = null;
    vm = new VirtualMachine();
    const { targets, extensions } = await sb3.deserialize(JSON.parse(JSON.stringify(PROJECT)), vm.runtime);
    await vm.installTargets(targets, extensions, true);
    vm.setEditingTarget(vm.runtime.getTargetForStage().id);
    vm.runtime.currentStepTime = 1000 / 30;
    view = new DnclRunCounts({
        vm,
        getEditor: () => null,
        isActive: () => true,
        onTraceChange: (trace) => tellTrace(trace),
        hasScriptsLeft: () => !!scriptsRun && scriptsRun.isRunning(),
    });
    view.setShown(true);
    render(
        <IntlProvider locale="ja" messages={ja}>
            <Panel />
        </IntlProvider>,
    );
});

afterEach(() => {
    view.dispose();
    vm.quit();
});

test('press ▶, it runs, it waits for an input, and the result after the answer', async () => {
    expect(note()).toBe(text('runNoteNoPrediction'));
    start();
    expect(note()).toBe(text('runNoteRunningNoPrediction'));
    await steps();
    expect(note()).toBe(text('runNoteAsking'));
    await act(async () => void vm.runtime.emit('ANSWER', '3'));
    await steps();
    expect(note()).toBe(text('runNoteRanNoPrediction'));
});

test('a program changed while it waits for an input: after its end, press ▶ again', async () => {
    start();
    await steps();
    act(() => view.textChanged({ isFlush: false }));
    expect(note()).toBe(text('runNoteAsking'));
    await act(async () => void vm.runtime.emit('ANSWER', '3'));
    await steps();
    expect(note()).toBe(text('runNoteNoPrediction'));
});

test('stopped while it waits for an input: press ▶ again', async () => {
    start();
    await steps();
    act(() => vm.stopAll());
    await steps();
    expect(note()).toBe(text('runNoteNoPrediction'));
});

describe('left while it waits for an input: the run goes on, and is recorded to its end', () => {
    let whole = null;
    const leave = async () => {
        start();
        await steps();
        act(() => view.suspend('x'));
        await steps();
    };
    const comeBack = () => act(() => view.resume('x'));

    beforeEach(async () => {
        start();
        await steps();
        await answer();
        await steps();
        whole = { badges: badges(), values: values() };
    });

    test('shown again before the answer: it still waits; then, the whole result', async () => {
        await leave();
        comeBack();
        expect(note()).toBe(text('runNoteAsking'));
        await answer();
        await steps();
        expect(note()).toBe(text('runNoteRanNoPrediction'));
        expect({ badges: badges(), values: values() }).toEqual(whole);
    });

    test('ended outside: the whole result is there when it is shown again', async () => {
        await leave();
        await answer();
        await steps();
        expect(ExecutionTrace.of(vm.runtime).enabled).toBe(false);
        comeBack();
        expect(note()).toBe(text('runNoteRanNoPrediction'));
        expect({ badges: badges(), values: values() }).toEqual(whole);
    });

    test('ended outside while another sprite goes on: the whole result, and nothing more is recorded', async () => {
        startOtherSprite();
        await leave();
        await answer();
        await steps();
        expect(ExecutionTrace.of(vm.runtime).enabled).toBe(false);
        comeBack();
        expect(note()).toBe(text('runNoteRanNoPrediction'));
        expect({ badges: badges(), values: values() }).toEqual(whole);
    });

    test('ended outside with a later script of the program: that one is recorded too', async () => {
        startBothScripts();
        await steps();
        act(() => view.suspend('x'));
        await answer();
        await steps();
        expect(ExecutionTrace.of(vm.runtime).enabled).toBe(false);
        comeBack();
        expect(note()).toBe(text('runNoteRanNoPrediction'));
        expect(badges()).toEqual([1, 2, 3, 4].map((line) => [line, 1]));
    });

    test('the green flag outside ends it midway, and its own run is not counted', async () => {
        await leave();
        const midway = badges();
        await act(async () => {
            vm.greenFlag();
            vm.runtime.toggleScript('set', { target: vm.editingTarget, stackClick: true });
        });
        await steps();
        await answer();
        await steps();
        comeBack();
        expect(note()).toBe(text('runNoteInterrupted'));
        expect(badges()).toEqual(midway);
    });

    test('its script clicked to stop in the Code tab: it ended midway', async () => {
        await leave();
        act(() => vm.runtime.toggleScript('set', { target: vm.editingTarget, stackClick: true }));
        await steps();
        comeBack();
        expect(note()).toBe(text('runNoteInterrupted'));
    });

    test('its blocks made again while another sprite goes on: it ended midway', async () => {
        startOtherSprite();
        start();
        await steps();
        act(() => {
            vm.editingTarget.blocks.deleteAllBlocks();
            view.suspend('x');
        });
        await steps();
        await answer();
        await steps();
        comeBack();
        expect(note()).toBe(text('runNoteInterrupted'));
    });
});

test('left after it ended while another sprite goes on: it is the result', async () => {
    startOtherSprite();
    start();
    await steps();
    await answer();
    await steps();
    // In the Japanese tab too: the program ended, not the project.
    expect(note()).toBe(text('runNoteRanNoPrediction'));
    act(() => view.suspend('x'));
    await steps();
    act(() => view.resume('x'));
    expect(note()).toBe(text('runNoteRanNoPrediction'));
});

test('stopped and left while it waits after a line: the run ended midway, until it is run again', async () => {
    start({ stepping: true });
    await steps();
    expect(note()).toBe(text('runNoteSteppingNoPrediction'));
    act(() => {
        vm.runtime.stopForTarget(vm.editingTarget);
        view.suspend('x');
    });
    await steps();
    act(() => view.resume('x'));
    expect(note()).toBe(text('runNoteInterrupted'));
    start();
    await steps();
    await act(async () => void vm.runtime.emit('ANSWER', '3'));
    await steps();
    expect(note()).toBe(text('runNoteRanNoPrediction'));
});

test('left after it ended: it is still the result', async () => {
    start();
    await steps();
    await act(async () => void vm.runtime.emit('ANSWER', '3'));
    await steps();
    act(() => view.suspend('x'));
    await steps();
    act(() => view.resume('x'));
    expect(note()).toBe(text('runNoteRanNoPrediction'));
});

test('a program whose blocks have no line of the Japanese: no badge, and the text tells it (#5123)', async () => {
    start({ sourceMap: { isOfRuby: () => false, rubyLineToDnclLine: (line) => line } });
    await steps();
    await answer();
    await steps();
    expect(badges()).toEqual([]);
    expect(note()).toBe(text('runNoteRanWithoutLines'));
    // The next run with its lines tells the result as usual.
    start();
    await steps();
    await answer();
    await steps();
    expect(badges()).not.toEqual([]);
    expect(note()).toBe(text('runNoteRanNoPrediction'));
});
