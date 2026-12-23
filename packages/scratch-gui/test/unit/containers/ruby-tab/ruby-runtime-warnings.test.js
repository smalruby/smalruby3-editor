/* eslint-env jest */
// The runtime warnings of the Ruby tab: from the violation of the VM to the rows of the panel and
// the wavy lines of the editor (Issue #2915).
import RuntimeChecks from '@smalruby/scratch-vm/src/smalruby/runtime-checks';
import { EventEmitter } from 'events';
import { createIntl } from 'react-intl';
import { RUBY_RUNTIME_WARNING_OWNER } from '../../../../src/containers/ruby-tab/constants';
import { FLUSH_MS, RubyRuntimeWarnings } from '../../../../src/containers/ruby-tab/ruby-runtime-warnings';
import en from '../../../../src/locales/en';

const CAT_RUBY = ['when_flag_clicked do', '  forever do', '    say(7 / 0)', '  end', 'end'].join('\n');
const BALL_RUBY = ['when_start_as_a_clone do', '  think(rand(1..0))', 'end'].join('\n');

const makeEditor = (text) => {
    let value = text;
    const lines = () => value.split('\n');
    const model = {
        getValue: () => value,
        getLineCount: () => lines().length,
        getLineFirstNonWhitespaceColumn: (n) => lines()[n - 1].search(/\S/) + 1,
        getLineMaxColumn: (n) => lines()[n - 1].length + 1,
    };
    const zones = new Map();
    let nextZone = 0;
    const accessor = {
        addZone: (zone) => {
            nextZone += 1;
            zones.set(`zone${nextZone}`, zone);
            return `zone${nextZone}`;
        },
        removeZone: (id) => zones.delete(id),
    };
    return {
        zones,
        changeViewZones: (callback) => callback(accessor),
        getModel: () => model,
        setValue: (v) => {
            value = v;
        },
        revealLineInCenter: jest.fn(),
        setPosition: jest.fn(),
        focus: jest.fn(),
    };
};

const makeTarget = (id, name, blocks) => ({
    id,
    isOriginal: true,
    isStage: false,
    getName: () => name,
    blocks: { getBlock: (blockId) => blocks[blockId] },
    comments: {},
    variables: {},
});

const setup = ({ version = '2', isPhone = true } = {}) => {
    const runtime = new EventEmitter();
    runtime._primitives = { operator_divide: () => Infinity, operator_random: () => 0 };
    const cat = makeTarget('cat', 'Cat', { divide: { id: 'divide', parent: 'say' }, say: { id: 'say' } });
    const ball = makeTarget('ball', 'Ball', { random: { id: 'random', parent: 'think' }, think: { id: 'think' } });
    ball.sprite = { clones: [ball] };
    const clone = { ...ball, id: 'clone', isOriginal: false };
    ball.sprite.clones.push(clone);
    const targets = { cat, ball, clone };
    runtime.getTargetById = (id) => targets[id] || null;
    runtime.getTargetForStage = () => null;
    const vm = { runtime, editingTarget: cat };
    const editor = makeEditor(CAT_RUBY);
    const monaco = { MarkerSeverity: { Warning: 4 }, editor: { setModelMarkers: jest.fn() } };
    const changes = [];
    const resolveLines = jest.fn(async (_vm, target) =>
        target.id === 'ball'
            ? { runLines: BALL_RUBY.split('\n'), lineOf: (id) => (id === 'random' || id === 'think' ? 2 : null) }
            : { runLines: CAT_RUBY.split('\n'), lineOf: (id) => (id === 'divide' ? 3 : null) },
    );
    const selectTarget = jest.fn((id) => {
        vm.editingTarget = targets[id];
        editor.setValue(id === 'ball' ? BALL_RUBY : CAT_RUBY);
    });
    const warnings = new RubyRuntimeWarnings({
        vm,
        getEditor: () => editor,
        getMonaco: () => monaco,
        getIntl: () => createIntl({ locale: 'en', messages: en }),
        getVersion: () => version,
        isPhone: () => isPhone,
        onChange: (rows) => changes.push(rows),
        selectTarget,
        resolveLines,
    });
    const divideByZero = (targetId = 'cat', stopped = false) =>
        runtime.emit(RuntimeChecks.RUNTIME_CHECK_VIOLATION, {
            stopped,
            checkId: 'C3',
            message: 'divisionByZero',
            opcode: 'operator_divide',
            blockId: 'divide',
            targetId,
            values: { operation: 'divide', left: '7', right: '0', result: 'Infinity' },
        });
    const randomBelowOne = (targetId, stopped = false) =>
        runtime.emit(RuntimeChecks.RUNTIME_CHECK_VIOLATION, {
            stopped,
            checkId: 'C7',
            message: 'randomBelowOne',
            opcode: 'operator_random',
            blockId: 'random',
            targetId,
            values: { n: '0', to: '0' },
        });
    return {
        changes,
        divideByZero,
        editor,
        monaco,
        randomBelowOne,
        resolveLines,
        runtime,
        selectTarget,
        stop,
        vm,
        warnings,
    };
};

const settle = async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
};

describe('RubyRuntimeWarnings', () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    test('turns the checks on for a run and off when stopped', () => {
        const { runtime, warnings } = setup();
        warnings.startRun();
        expect(RuntimeChecks.of(runtime).enabled).toBe(true);
        expect(warnings.running).toBe(true);
        warnings.stopChecks();
        expect(RuntimeChecks.of(runtime).enabled).toBe(false);
        expect(warnings.running).toBe(false);
    });

    test('tells nothing before a run of the Ruby tab', async () => {
        const { changes, divideByZero, warnings } = setup();
        divideByZero();
        await settle();
        jest.advanceTimersByTime(FLUSH_MS);
        expect(changes).toEqual([]);
        expect(warnings.rows).toEqual([]);
    });

    test('puts the same check on the same line on one row with a count', async () => {
        const { changes, divideByZero, monaco, warnings } = setup();
        warnings.startRun();
        divideByZero();
        divideByZero();
        await settle();
        divideByZero();
        jest.advanceTimersByTime(FLUSH_MS);
        const rows = changes[changes.length - 1];
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ targetId: 'cat', spriteName: 'Cat', line: 3, count: 3, expression: '7 / 0' });
        expect(rows[0].text).toMatch(/^7 \/ 0: /);
        expect(monaco.editor.setModelMarkers).toHaveBeenLastCalledWith(
            expect.anything(),
            RUBY_RUNTIME_WARNING_OWNER,
            [expect.objectContaining({ startLineNumber: 3, severity: 4 })],
        );
    });

    test('writes an array of Ruby v1 as list("@a"), with its indexes from 1', async () => {
        const { changes, runtime, warnings } = setup({ version: '1' });
        warnings.startRun();
        runtime.emit(RuntimeChecks.RUNTIME_CHECK_VIOLATION, {
            stopped: false,
            checkId: 'C1',
            message: 'indexOutOfRange',
            opcode: 'data_itemoflist',
            blockId: 'divide',
            targetId: 'cat',
            values: { kind: 'list', operation: 'read', index: 6, length: 3, name: 'items' },
        });
        await settle();
        jest.advanceTimersByTime(FLUSH_MS);
        const rows = changes[changes.length - 1];
        expect(rows[0].text).toMatch(/^list\("@items"\)\[6\]: .*goes from 1 to 3\./);
    });

    test('keeps the values of the first time a row is told, and asks the VM only for them', async () => {
        const { changes, runtime, warnings } = setup();
        const snapshotOf = (value) =>
            jest.fn(() => ({
                values: [{ kind: 'variable', id: 'shotsId', name: 'shots', value, truncated: false }],
                calls: [],
                topBlockId: null,
            }));
        const first = snapshotOf('0');
        const later = snapshotOf('1');
        const divide = (snapshot) =>
            runtime.emit(RuntimeChecks.RUNTIME_CHECK_VIOLATION, {
                stopped: false,
                checkId: 'C3',
                message: 'divisionByZero',
                opcode: 'operator_divide',
                blockId: 'divide',
                targetId: 'cat',
                values: { operation: 'divide', left: '7', right: '0', result: 'Infinity' },
                snapshot,
            });
        warnings.startRun();
        divide(first);
        divide(later);
        await settle();
        divide(later);
        jest.advanceTimersByTime(FLUSH_MS);
        const rows = changes[changes.length - 1];
        expect(rows[0].details).toEqual({ values: [{ name: '@shots', value: '0', length: null }], callers: [] });
        expect(first).toHaveBeenCalledTimes(1);
        expect(later).not.toHaveBeenCalled();
    });

    test('a row has no values when the VM gives none', async () => {
        const { changes, divideByZero, warnings } = setup();
        warnings.startRun();
        divideByZero();
        await settle();
        jest.advanceTimersByTime(FLUSH_MS);
        expect(changes[changes.length - 1][0].details).toBeNull();
    });

    test('tells a clone on the line of its sprite, without a wavy line in the editor of another sprite', async () => {
        const { changes, monaco, randomBelowOne, resolveLines, warnings } = setup();
        warnings.startRun();
        randomBelowOne('clone');
        randomBelowOne('ball');
        await settle();
        jest.advanceTimersByTime(FLUSH_MS);
        const rows = changes[changes.length - 1];
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ targetId: 'ball', spriteName: 'Ball', line: 2, count: 2 });
        expect(resolveLines).toHaveBeenCalledTimes(1);
        expect(monaco.editor.setModelMarkers).not.toHaveBeenCalled();
    });

    test('uses the converter of the run button for the editing target', async () => {
        const { changes, divideByZero, resolveLines, warnings } = setup();
        warnings.startRun({ converter: { getLineForBlockId: (id) => (id === 'say' ? 3 : null) }, code: CAT_RUBY });
        divideByZero();
        await settle();
        jest.advanceTimersByTime(FLUSH_MS);
        expect(resolveLines).not.toHaveBeenCalled();
        expect(changes[changes.length - 1][0].line).toBe(3);
    });

    test('a new run clears the rows', async () => {
        const { changes, divideByZero, warnings } = setup();
        warnings.startRun();
        divideByZero();
        await settle();
        warnings.startRun();
        expect(changes[changes.length - 1]).toEqual([]);
        expect(warnings.rows).toEqual([]);
    });

    test('going to a row of another sprite selects it and shows the line', async () => {
        const { editor, randomBelowOne, selectTarget, warnings } = setup();
        warnings.startRun();
        randomBelowOne('clone');
        await settle();
        const [row] = warnings.rows;
        await warnings.goToRow(row.key);
        expect(selectTarget).toHaveBeenCalledWith('ball');
        expect(editor.revealLineInCenter).toHaveBeenCalledWith(2);
        expect(editor.setPosition).toHaveBeenCalledWith({ lineNumber: 2, column: 1 });
        expect(editor.focus).toHaveBeenCalled();
    });

    // A badge on the stage is pressed while a game runs (#4054): the keys stay with the game.
    test('going to a row without the focus shows the line and leaves the keys where they are', async () => {
        const { editor, randomBelowOne, warnings } = setup();
        warnings.startRun();
        randomBelowOne('clone');
        await settle();
        const [row] = warnings.rows;
        await warnings.goToRow(row.key, { focus: false });
        expect(editor.revealLineInCenter).toHaveBeenCalledWith(2);
        expect(editor.focus).not.toHaveBeenCalled();
    });

    test('going to a row without a line only selects its sprite', async () => {
        const { editor, runtime, selectTarget, warnings } = setup();
        warnings.startRun();
        runtime.emit(RuntimeChecks.RUNTIME_CHECK_VIOLATION, {
            checkId: 'C7',
            message: 'randomBelowOne',
            opcode: 'operator_random',
            blockId: 'unpaired',
            targetId: 'ball',
            values: { n: '0', to: '0' },
        });
        await settle();
        const [row] = warnings.rows;
        expect(row.line).toBeNull();
        await warnings.goToRow(row.key);
        expect(selectTarget).toHaveBeenCalledWith('ball');
        expect(editor.revealLineInCenter).not.toHaveBeenCalled();
    });

    test('loading another project stops the checks and takes the panel away', async () => {
        const { changes, divideByZero, monaco, runtime, warnings } = setup();
        warnings.startRun();
        divideByZero();
        await settle();
        runtime.emit('PROJECT_LOADED');
        expect(RuntimeChecks.of(runtime).enabled).toBe(false);
        expect(warnings.rows).toEqual([]);
        expect(changes[changes.length - 1]).toBeNull();
        expect(monaco.editor.setModelMarkers).toHaveBeenLastCalledWith(
            expect.anything(),
            RUBY_RUNTIME_WARNING_OWNER,
            [],
        );
        jest.advanceTimersByTime(FLUSH_MS);
        expect(changes[changes.length - 1]).toBeNull();
    });

    // A run on another tab or a run that did not start (an error of the conversion) is not the run
    // the rows tell: they go, so they are not taken for the warnings of that run (Issue #4049).
    test('forgetting the run takes the rows, the wavy lines and the panel away', async () => {
        const { changes, divideByZero, monaco, runtime, warnings } = setup();
        warnings.startRun();
        divideByZero();
        await settle();
        jest.advanceTimersByTime(FLUSH_MS);
        expect(changes[changes.length - 1]).toHaveLength(1);
        warnings.forgetRun();
        expect(RuntimeChecks.of(runtime).enabled).toBe(false);
        expect(warnings.running).toBe(false);
        expect(warnings.rows).toEqual([]);
        expect(changes[changes.length - 1]).toBeNull();
        expect(monaco.editor.setModelMarkers).toHaveBeenLastCalledWith(
            expect.anything(),
            RUBY_RUNTIME_WARNING_OWNER,
            [],
        );
    });

    test('a warning whose line is found after the run is forgotten adds no row', async () => {
        const { changes, divideByZero, warnings } = setup();
        warnings.startRun();
        divideByZero();
        warnings.forgetRun();
        await settle();
        jest.advanceTimersByTime(FLUSH_MS);
        expect(warnings.rows).toEqual([]);
        expect(changes[changes.length - 1]).toBeNull();
    });

    test('forgetting the run takes the exception of the stop mode away', async () => {
        const { divideByZero, editor, warnings } = setup();
        warnings.startRun();
        divideByZero('cat', true);
        await settle();
        await settle();
        expect(editor.zones.size).toBe(1);
        warnings.forgetRun();
        expect(editor.zones.size).toBe(0);
    });

    test('going to a row of a deleted sprite does nothing', async () => {
        const { randomBelowOne, runtime, selectTarget, warnings } = setup();
        warnings.startRun();
        randomBelowOne('ball');
        await settle();
        const [row] = warnings.rows;
        const getTargetById = runtime.getTargetById;
        runtime.getTargetById = (id) => (id === 'ball' ? null : getTargetById(id));
        await warnings.goToRow(row.key);
        expect(selectTarget).not.toHaveBeenCalled();
    });

    test('editing takes the wavy lines off', async () => {
        const { divideByZero, monaco, warnings } = setup();
        warnings.startRun();
        divideByZero();
        await settle();
        warnings.clearMarkers();
        expect(monaco.editor.setModelMarkers).toHaveBeenLastCalledWith(
            expect.anything(),
            RUBY_RUNTIME_WARNING_OWNER,
            [],
        );
    });

    describe('stopping at a violation (a run started on the Ruby tab)', () => {
        const zonesOf = (editor) => [...editor.zones.values()];

        test('a run stops at a violation the Ruby tab tells', () => {
            const { runtime, warnings } = setup();
            warnings.startRun();
            const stopWhen = RuntimeChecks.of(runtime).stopOnViolation;
            expect(typeof stopWhen).toBe('function');
            expect(
                stopWhen({
                    checkId: 'C3',
                    message: 'divisionByZero',
                    blockId: 'divide',
                    targetId: 'cat',
                    values: {},
                }),
            ).toBe(true);
            // A check without words in the Ruby tab does not stop the program without telling why.
            expect(
                stopWhen({ checkId: 'C99', message: 'unknown', blockId: 'divide', targetId: 'cat', values: {} }),
            ).toBe(false);
        });

        test('every run of the Ruby tab stops at a violation: there is no switch (Issue #4432)', () => {
            const { runtime, warnings } = setup();
            warnings.startRun();
            expect(typeof RuntimeChecks.of(runtime).stopOnViolation).toBe('function');
            expect(warnings.setStopOnViolation).toBeUndefined();
        });

        test('stopping the checks ends the stop mode: a run on another tab goes on', () => {
            const { runtime, warnings } = setup();
            warnings.startRun();
            warnings.stopChecks();
            expect(RuntimeChecks.of(runtime).stopOnViolation).toBe(null);
        });

        test('puts the exception under the line it stopped at', async () => {
            const { changes, divideByZero, editor, warnings } = setup();
            warnings.startRun();
            divideByZero('cat', true);
            await settle();
            await settle();
            jest.advanceTimersByTime(FLUSH_MS);
            const rows = changes[changes.length - 1];
            expect(rows[0]).toMatchObject({
                stopped: true,
                exception: { name: 'ZeroDivisionError', message: 'divided by 0' },
            });
            const zones = zonesOf(editor);
            expect(zones).toHaveLength(1);
            expect(zones[0].afterLineNumber).toBe(3);
            const node = zones[0].domNode;
            expect(node.getAttribute('data-testid')).toBe('ruby-runtime-stop');
            expect(node.querySelector('strong').textContent).toBe('ZeroDivisionError');
            expect(node.textContent).toContain('divided by 0');
            expect(node.textContent).toContain('(Cat, line 3)');
            expect(node.textContent).toContain('7 / 0: it cannot divide by 0.');
            expect(editor.revealLineInCenter).toHaveBeenCalledWith(3);
        });

        test('the words of the row it stopped at say it stopped there, not how it goes on', async () => {
            const { changes, divideByZero, editor, monaco, warnings } = setup();
            warnings.startRun();
            divideByZero('cat', true);
            await settle();
            await settle();
            jest.advanceTimersByTime(FLUSH_MS);
            const stopped =
                '7 / 0: it cannot divide by 0. It stopped here. ' +
                'In Ruby, / of an integer by 0 stops with ZeroDivisionError.';
            // The list of the warnings, the exception under the line and the marker of the line (Issue #2945).
            expect(changes[changes.length - 1][0].text).toBe(stopped);
            const node = zonesOf(editor)[0].domNode;
            expect(node.querySelector('.ruby-runtime-stop-text').textContent).toBe(stopped);
            expect(node.textContent).not.toContain('It goes on');
            const calls = monaco.editor.setModelMarkers.mock.calls;
            expect(calls[calls.length - 1][2].map((marker) => marker.message)).toEqual([stopped]);
        });

        test('a row that goes on keeps the words of how it goes on', async () => {
            const { changes, divideByZero, warnings } = setup();
            warnings.startRun();
            divideByZero('cat');
            await settle();
            await settle();
            jest.advanceTimersByTime(FLUSH_MS);
            expect(changes[changes.length - 1][0].text).toMatch(/It goes on with Infinity as the result\./);
        });

        test('stopping in another sprite selects it and puts the exception under its line', async () => {
            const { editor, randomBelowOne, selectTarget, warnings } = setup();
            warnings.startRun();
            randomBelowOne('clone', true);
            await settle();
            await settle();
            expect(selectTarget).toHaveBeenCalledWith('ball');
            const zones = zonesOf(editor);
            expect(zones).toHaveLength(1);
            expect(zones[0].afterLineNumber).toBe(2);
            expect(zones[0].domNode.querySelector('strong').textContent).toBe('RuntimeError');
        });

        test('the exception goes when the editor shows another sprite, and comes back with it', async () => {
            const { divideByZero, editor, selectTarget, warnings } = setup();
            warnings.startRun();
            divideByZero('cat', true);
            await settle();
            await settle();
            selectTarget('ball');
            warnings.showMarkers();
            expect(zonesOf(editor)).toHaveLength(0);
            selectTarget('cat');
            warnings.showMarkers();
            expect(zonesOf(editor)).toHaveLength(1);
        });

        test('a later stop of the same run, such as of a key pressed after it stopped, moves the exception', async () => {
            const { changes, divideByZero, editor, randomBelowOne, selectTarget, warnings } = setup();
            warnings.startRun();
            divideByZero('cat', true);
            await settle();
            await settle();
            randomBelowOne('clone', true);
            await settle();
            await settle();
            expect(selectTarget).toHaveBeenLastCalledWith('ball');
            const zones = zonesOf(editor);
            expect(zones).toHaveLength(1);
            expect(zones[0].afterLineNumber).toBe(2);
            expect(zones[0].domNode.querySelector('strong').textContent).toBe('RuntimeError');
            jest.advanceTimersByTime(FLUSH_MS);
            expect(changes[changes.length - 1].map((row) => row.stopped)).toEqual([true, true]);
        });

        test('the same row stopping again keeps the one exception under its line', async () => {
            const { divideByZero, editor, warnings } = setup();
            warnings.startRun();
            divideByZero('cat', true);
            await settle();
            await settle();
            divideByZero('cat', true);
            await settle();
            await settle();
            expect(zonesOf(editor)).toHaveLength(1);
            expect(editor.revealLineInCenter).toHaveBeenCalledTimes(1);
        });

        describe('the panel changes the height of the editor (Issue #4703)', () => {
            const LINE_HEIGHT = 20;
            // Line 3 is at 40, and the exception under it ends at 120.
            const stopAtLine3 = async ({ height, nextHeight, scrollTop, isPhone }) => {
                const result = setup({ isPhone });
                const { divideByZero, editor, monaco, warnings } = result;
                monaco.editor.EditorOption = { lineHeight: 'lineHeight' };
                let current = height;
                let next = height;
                Object.assign(editor, {
                    getOption: () => LINE_HEIGHT,
                    getTopForLineNumber: (line) => (line - 1) * LINE_HEIGHT,
                    getLayoutInfo: () => ({ height: current }),
                    getScrollTop: () => scrollTop,
                    setScrollTop: jest.fn(),
                    layout: jest.fn(() => {
                        current = next;
                    }),
                });
                warnings.startRun();
                divideByZero('cat', true);
                await settle();
                await settle();
                next = nextHeight;
                return result;
            };

            test('stopping in a low editor shows the exception under the line too', async () => {
                const { editor } = await stopAtLine3({ height: 100, nextHeight: 100, scrollTop: 0 });
                expect(editor.revealLineInCenter).toHaveBeenCalledWith(3);
                expect(editor.setScrollTop).toHaveBeenCalledWith(30);
            });

            test('stopping in an editor with room only centers the line', async () => {
                const { editor } = await stopAtLine3({ height: 200, nextHeight: 200, scrollTop: 0 });
                expect(editor.setScrollTop).not.toHaveBeenCalled();
            });

            test('the line it stopped at and its exception stay in view in a lower editor', async () => {
                const { editor, warnings } = await stopAtLine3({ height: 200, nextHeight: 100, scrollTop: 0 });
                warnings.keepStopInView();
                expect(editor.layout).toHaveBeenCalled();
                // The 80px of the two are in the middle of the 100px.
                expect(editor.setScrollTop).toHaveBeenCalledWith(30);
            });

            test('the line comes first in an editor too low for both', async () => {
                const { editor, warnings } = await stopAtLine3({ height: 200, nextHeight: 50, scrollTop: 0 });
                warnings.keepStopInView();
                expect(editor.setScrollTop).toHaveBeenCalledWith(40);
            });

            test('does not scroll while both are in view', async () => {
                const { editor, warnings } = await stopAtLine3({ height: 200, nextHeight: 120, scrollTop: 0 });
                warnings.keepStopInView();
                expect(editor.setScrollTop).not.toHaveBeenCalled();
            });

            test('does not bring back a line the user scrolled away from', async () => {
                const { editor, warnings } = await stopAtLine3({ height: 200, nextHeight: 100, scrollTop: 300 });
                warnings.keepStopInView();
                expect(editor.layout).toHaveBeenCalled();
                expect(editor.setScrollTop).not.toHaveBeenCalled();
            });

            test('leaves the editor of a PC or an iPad as it is', async () => {
                const { editor, warnings } = await stopAtLine3({
                    height: 100,
                    nextHeight: 60,
                    scrollTop: 0,
                    isPhone: false,
                });
                warnings.keepStopInView();
                expect(editor.revealLineInCenter).toHaveBeenCalledWith(3);
                expect(editor.layout).not.toHaveBeenCalled();
                expect(editor.setScrollTop).not.toHaveBeenCalled();
            });

            test('only fits the editor when no program stopped', () => {
                const { editor, warnings } = setup();
                Object.assign(editor, { layout: jest.fn(), setScrollTop: jest.fn() });
                warnings.keepStopInView();
                expect(editor.layout).toHaveBeenCalled();
                expect(editor.setScrollTop).not.toHaveBeenCalled();
            });
        });

        test('a new run, editing and loading a project take the exception away', async () => {
            const { divideByZero, editor, runtime, warnings } = setup();
            const stopOnce = async () => {
                warnings.startRun();
                divideByZero('cat', true);
                await settle();
                await settle();
                expect(zonesOf(editor)).toHaveLength(1);
            };
            await stopOnce();
            warnings.startRun();
            expect(zonesOf(editor)).toHaveLength(0);
            await stopOnce();
            warnings.clearMarkers();
            expect(zonesOf(editor)).toHaveLength(0);
            await stopOnce();
            runtime.emit('PROJECT_LOADED');
            expect(zonesOf(editor)).toHaveLength(0);
        });
    });
});
