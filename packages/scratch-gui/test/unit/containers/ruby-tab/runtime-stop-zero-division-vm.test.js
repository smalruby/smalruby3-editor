// === Smalruby: This file is Smalruby-specific (an integer divided by 0 stops a run of the Ruby and Japanese tabs) ===
/**
 * `7 / 0` of Ruby stops with ZeroDivisionError, while the block of Scratch gives Infinity and goes on
 * (Issue #4433). The program is converted to blocks and run in a real VM: a run started on the Ruby tab
 * or the Japanese tab stops at the division, also when the 0 is the value of a variable, and a run
 * started on the Code tab (no run of these tabs is watched) goes on with Infinity. A division with a
 * decimal (`7 / 0.0`) is Infinity in Ruby as well, and keeps its words.
 */
import VM from '@smalruby/scratch-vm';
import { createIntl } from 'react-intl';
import { WARNING_EVENT } from '../../../../src/components/smalruby-console/smalruby-console.jsx';
import { DnclRuntimeWarnings } from '../../../../src/containers/ruby-tab/dncl-runtime-warnings';
import { RubyRuntimeWarnings } from '../../../../src/containers/ruby-tab/ruby-runtime-warnings';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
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

// After the division: 1 when the block after it ran (the run went on).
const AFTER = '@after';

describe('an integer divided by 0 stops a run of the Ruby and Japanese tabs (#4433)', () => {
    let vm;

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    const loadSprite = async () => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);
        return sprite;
    };

    const convert = async (sprite, code) => {
        const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        return converter;
    };

    const variable = (sprite, name) => {
        // A variable keeps what the block put in it: a text of a number from a number field, a number from a calculation.
        const found = sprite.lookupVariableByNameAndType(name, '');
        return found ? String(found.value) : null;
    };

    // The warnings of the Ruby tab. `rows()` gives the rows they told last.
    const rubyWarnings = (code) => {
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
        return { warnings, rows: () => rows };
    };

    // A run of the Ruby tab: the warnings watch it, as the run button and the green flag there do.
    const runOnRubyTab = async (code) => {
        const sprite = await loadSprite();
        const converter = await convert(sprite, code);
        const { warnings, rows } = rubyWarnings(code);
        warnings.startRun({ converter, code });
        vm.start();
        vm.greenFlag();
        await sleep(300);
        warnings.flush();
        warnings.dispose();
        return { sprite, rows: rows() };
    };

    // A run of the Code tab: no run of the Ruby tab is watched, so the blocks run as Scratch runs them.
    const runOnCodeTab = async (code) => {
        const sprite = await loadSprite();
        await convert(sprite, code);
        vm.start();
        vm.greenFlag();
        await sleep(300);
        return { sprite };
    };

    const program = (...lines) =>
        ['when_flag_clicked do', ...lines.map((l) => `  ${l}`), `  ${AFTER} = 1`, 'end'].join('\n');

    test('the Ruby tab stops at puts 7 / 0 and tells ZeroDivisionError on its line', async () => {
        const { sprite, rows } = await runOnRubyTab(program(`${AFTER} = 0`, 'puts 7 / 0'));
        expect(variable(sprite, 'after')).toBe('0');
        expect(vm.runtime.threads.filter((t) => !t.updateMonitor)).toHaveLength(0);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toEqual(
            expect.objectContaining({
                line: 3,
                stopped: true,
                exception: expect.objectContaining({ name: 'ZeroDivisionError' }),
            }),
        );
        expect(rows[0].text).toBe(
            '7 / 0: 0 で割ることはできません。ここで止めました。Ruby では、整数を 0 で割る（/）と ZeroDivisionError で止まります。',
        );
    }, 20000);

    test('the Ruby tab stops at a division by a variable that is 0', async () => {
        const { sprite, rows } = await runOnRubyTab(program(`${AFTER} = 0`, '@zero = 0', '@result = 7 / @zero'));
        expect(variable(sprite, 'after')).toBe('0');
        expect(rows).toHaveLength(1);
        expect(rows[0]).toEqual(
            expect.objectContaining({
                line: 4,
                stopped: true,
                exception: expect.objectContaining({ name: 'ZeroDivisionError' }),
            }),
        );
        expect(rows[0].text).toMatch(/^7 \/ 0: 0 で割ることはできません。ここで止めました。/);
    }, 20000);

    test('the Ruby tab stops at % of an integer by a variable that is 0', async () => {
        const { sprite, rows } = await runOnRubyTab(program(`${AFTER} = 0`, '@zero = 3 - 3', '@result = 7 % @zero'));
        expect(variable(sprite, 'after')).toBe('0');
        expect(rows[0].exception.name).toBe('ZeroDivisionError');
    }, 20000);

    test('the Code tab goes on with Infinity', async () => {
        const { sprite } = await runOnCodeTab(program(`${AFTER} = 0`, '@zero = 0', '@result = 7 / @zero'));
        expect(variable(sprite, 'after')).toBe('1');
        expect(variable(sprite, 'result')).toBe('Infinity');
    }, 20000);

    test('the Code tab goes on with Infinity after a run of the Ruby tab stopped at the division', async () => {
        const code = program(`${AFTER} = 0`, '@zero = 0', '@result = 7 / @zero');
        const sprite = await loadSprite();
        const converter = await convert(sprite, code);
        const { warnings, rows } = rubyWarnings(code);
        warnings.startRun({ converter, code });
        vm.start();
        vm.greenFlag();
        await sleep(300);
        warnings.flush();
        expect(variable(sprite, 'after')).toBe('0');
        expect(rows()[0].stopped).toBe(true);

        // The green flag on the Code tab forgets the run of the Ruby tab (`forgetRun` in ruby-tab.jsx),
        // so the same blocks run as Scratch runs them.
        warnings.forgetRun();
        vm.greenFlag();
        await sleep(300);
        warnings.dispose();
        expect(variable(sprite, 'after')).toBe('1');
        expect(variable(sprite, 'result')).toBe('Infinity');
        expect(rows()).toEqual([]);
    }, 20000);

    test('a decimal divided by 0 keeps its words: Ruby gives Infinity as well', async () => {
        const { rows } = await runOnRubyTab(program('@result = 7 / 0.0'));
        expect(rows).toHaveLength(1);
        expect(rows[0].exception.name).toBe('RuntimeError');
        expect(rows[0].text).toBe(
            '7 / 0.0: 0 で割ったので、結果は Infinity です。ここで止めました。止めたのはルビーのタブで実行したからで、Ruby ではここで止まりません。Ruby でも、小数が入っていれば、0 で割る（/）と Infinity になります。',
        );
    }, 20000);

    // The block reads NaN as 0, but NaN is not 0: Ruby gives NaN and does not stop (#4708).
    test.each(['7.5 / @nan', '7 / @nan', '7 % @nan', '7.5 % @nan'])(
        'the Ruby tab does not stop at %s, which is not a division by 0',
        async (expression) => {
            const { sprite, rows } = await runOnRubyTab(
                program(`${AFTER} = 0`, '@big = 1e308 * 10', '@nan = @big - @big', `@result = ${expression}`),
            );
            expect(variable(sprite, 'nan')).toBe('NaN');
            expect(rows).toEqual([]);
            expect(variable(sprite, 'after')).toBe('1');
        },
        20000,
    );

    test('1e400 divided by 0 is told as a decimal, not as a string (#4708)', async () => {
        const { rows } = await runOnRubyTab(program('@q = 1e400', '@result = @q / 0'));
        expect(rows).toHaveLength(1);
        expect(rows[0].exception.name).toBe('RuntimeError');
        expect(rows[0].text).toBe(
            'Infinity / 0: 0 で割ったので、結果は Infinity です。ここで止めました。止めたのはルビーのタブで実行したからで、Ruby ではここで止まりません。Ruby でも、小数が入っていれば、0 で割る（/）と Infinity になります。',
        );
    }, 20000);

    describe('the Japanese tab', () => {
        // A run of the Japanese tab: the warnings watch it and stop at a violation they tell.
        const runOnJapaneseTab = async (japanese, { stopOnViolation }) => {
            const sprite = await loadSprite();
            const { ruby, sourceMap } = dnclToRuby(japanese);
            const converter = await convert(sprite, ruby);
            const told = [];
            vm.runtime.on(WARNING_EVENT, (warning) => told.push(warning));
            const warnings = new DnclRuntimeWarnings({
                vm,
                getEditor: () => makeEditor(japanese),
                getMonaco: () => monaco,
                getIntl: () => jaIntl,
                isActive: () => true,
            });
            warnings.startRun({ converter, code: ruby, sourceMap, japanese, stopOnViolation });
            vm.start();
            // The program has no hat: the run button of the Japanese tab starts its scripts.
            for (const id of sprite.blocks.getScripts()) vm.runtime.toggleScript(id, { target: sprite });
            await sleep(300);
            warnings.flush();
            warnings.dispose();
            return { sprite, told };
        };

        const JAPANESE = ['後 = 0', 'ゼロ = 0', '結果 = 7 / ゼロ', '後 = 1'].join('\n');

        test('a run of the Japanese tab stops at a division by a variable that is 0', async () => {
            const { sprite, told } = await runOnJapaneseTab(JAPANESE, { stopOnViolation: true });
            expect(variable(sprite, '後')).toBe('0');
            expect(told).toHaveLength(1);
            expect(told[0]).toEqual(expect.objectContaining({ line: 3, stopped: true }));
            expect(told[0].text).toBe('7 / 0: 0 で割ることはできません。ここで止めました。');
        }, 20000);

        test('a run that does not stop at a violation goes on with Infinity', async () => {
            const { sprite, told } = await runOnJapaneseTab(JAPANESE, { stopOnViolation: false });
            expect(variable(sprite, '後')).toBe('1');
            expect(told[0].text).toBe('7 / 0: 0 で割ることはできません。結果を Infinity として続けます。');
        }, 20000);

        test.each(['/', '％'])(
            'a division (%s) by NaN is not told as a division by 0 (#4708)',
            async (operator) => {
                const japanese = ['後 = 0', '根 = 平方根(-4)', `結果 = 7 ${operator} 根`, '後 = 1'].join('\n');
                const { sprite, told } = await runOnJapaneseTab(japanese, { stopOnViolation: false });
                expect(variable(sprite, '後')).toBe('1');
                // Only the square root is told.
                expect(told.map(({ line }) => line)).toEqual([2]);
            },
            20000,
        );
    });
});
