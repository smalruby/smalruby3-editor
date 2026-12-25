// The text of ② 実行する follows a run of the real VM: it runs, waits for an input, and ends.
import sb3 from '@smalruby/scratch-vm/src/serialization/sb3';
import VirtualMachine from '@smalruby/scratch-vm/src/virtual-machine';
import { act, render, screen } from '@testing-library/react';
import React, { useState } from 'react';
import { IntlProvider } from 'react-intl';
import DnclTracePrediction from '../../../../src/components/dncl-trace-table/dncl-trace-prediction.jsx';
import { DnclRunCounts } from '../../../../src/containers/ruby-tab/dncl-run-counts';
import { useRuntimeAsking } from '../../../../src/lib/dncl/use-runtime-asking';
import ja from '../../../../src/locales/ja';

// The source of the VM is read (its build may be older); jest does not read the ES module of its uuid.
jest.mock('@smalruby/scratch-vm/node_modules/uuid/dist/index.js', () => ({ v4: () => `uuid-${Math.random()}` }));

// (01) x ← 1
// (02) wait for an input
// (03) x ← 2
const LINES = { set: 1, ask: 2, again: 3 };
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
    ],
    monitors: [],
    extensions: [],
    meta: { semver: '3.0.0', vm: '0.2.0', agent: '' },
};

let vm = null;
let view = null;
let tellTrace = null;

// The wiring of ruby-tab.jsx around the panel.
const Panel = () => {
    const [trace, setTrace] = useState(null);
    tellTrace = setTrace;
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
const note = () => screen.getByTestId('dncl-trace-run-note').textContent;
const text = (name) => ja[`gui.dnclTracePrediction.${name}`];

beforeEach(async () => {
    vm = new VirtualMachine();
    const { targets, extensions } = await sb3.deserialize(JSON.parse(JSON.stringify(PROJECT)), vm.runtime);
    await vm.installTargets(targets, extensions, true);
    vm.runtime.currentStepTime = 1000 / 30;
    view = new DnclRunCounts({
        vm,
        getEditor: () => null,
        isActive: () => true,
        onTraceChange: (trace) => tellTrace(trace),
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

test('left and shown again while it waits for an input: it still waits; then, its table is not the result', async () => {
    start();
    await steps();
    act(() => view.suspend('x'));
    await steps();
    act(() => view.resume('x'));
    expect(note()).toBe(text('runNoteAsking'));
    await act(async () => void vm.runtime.emit('ANSWER', '3'));
    await steps();
    expect(note()).toBe(text('runNoteInterrupted'));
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
