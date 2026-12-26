// === Smalruby: This file is Smalruby-specific (string methods on a return value, issue #4974) ===
/**
 * A method cannot return an array or a hash, so `bar[1]` on the return value of `bar` is a letter of a
 * string. It was read as an item of a list named after the variable that keeps the return value, and the
 * error (or the Ruby that came back) had `@_return_bar_`, which the student did not write.
 */
import VM from '@smalruby/scratch-vm';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import { setupRubyGenerator } from '../../helpers/ruby-roundtrip-helper';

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
const targetJson = (isStage, name, lists = {}) => ({
    isStage,
    name,
    variables: {},
    lists,
    broadcasts: {},
    blocks: {},
    comments: {},
    costumes: [costume],
    sounds: [],
    currentCostume: 0,
    volume: 100,
    layerOrder: isStage ? 0 : 1,
});

const BAR = 'def bar\n  return "abc"\nend\n\n';
const FOO = 'def foo(s)\n  return s\nend\n\n';
const main = (...lines) => `when_flag_clicked do\n${lines.map((line) => `  ${line}`).join('\n')}\nend`;

describe('Ruby Roundtrip: string methods on the return value of a method (#4974)', () => {
    let vm;

    const sprite = () => vm.runtime.targets.find((t) => !t.isStage);

    const load = async (lists) => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1', lists)],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        vm.setEditingTarget(sprite().id);
    };

    beforeEach(() => load());

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    const convert = (code, version = '2') => targetCodeToBlocks(vm, sprite(), code, null, { version });

    const apply = async (code, version) => {
        const converter = await convert(code, version);
        expect(converter.errors).toEqual([]);
        await converter.apply();
    };

    const saveAndOpen = () => vm.loadProject(JSON.parse(JSON.stringify(vm.toJSON())));

    const toRuby = () => {
        setupRubyGenerator();
        RubyGenerator.currentTarget = sprite();
        return RubyGenerator.targetToCode(sprite(), { version: '2' }).trim();
    };

    // The value of `@x` after the scripts of the green flag end.
    const xAfterRun = () => {
        vm.runtime.currentStepTime = 33; // the runtime is stepped by hand
        expect(vm.runtime.startHats('event_whenflagclicked', null, sprite())).toHaveLength(1);
        for (let i = 0; i < 50 && vm.runtime.threads.length > 0; i++) vm.runtime._step();
        expect(vm.runtime.threads).toHaveLength(0);
        return sprite().lookupVariableByNameAndType('x', '').value;
    };

    const opcodes = () => Object.values(sprite().blocks._blocks).map(({ opcode }) => opcode);
    const listNames = () =>
        Object.values(sprite().variables)
            .filter(({ type }) => type === 'list')
            .map(({ name }) => name);

    test.each([
        ['bar[1]', BAR + main('@x = bar[1]'), 'operator_letter_of', 'b'],
        ['bar[@i]', BAR + main('@i = 2', '@x = bar[@i]'), 'operator_letter_of', 'c'],
        ['bar.length', BAR + main('@x = bar.length'), 'operator_length', 3],
        ['bar.include?("b")', BAR + main('@x = bar.include?("b")'), 'operator_contains', true],
        ['bar.include?("d")', BAR + main('@x = bar.include?("d")'), 'operator_contains', false],
        ['bar.empty?', BAR + main('@x = bar.empty?'), 'operator_length', false],
        ['an empty string', FOO + main('@x = foo("").empty?'), 'operator_length', true],
        ['an argument', FOO + main('@x = foo("xyz")[0]'), 'operator_letter_of', 'x'],
        // The first call keeps its value in `_return_foo_1_`
        ['two calls in a line', FOO + main('@x = foo("ab").length + foo("xyz").length'), 'operator_length', 5],
        ['a number', `def bar\n  return 123\nend\n\n${main('@x = bar[1]')}`, 'operator_letter_of', '2'],
        ['the last value', `def bar\n  "abc"\nend\n\n${main('@x = bar[1]')}`, 'operator_letter_of', 'b'],
    ])('runs on the letters and comes back as it was: %s', async (_name, code, opcode, expected) => {
        await apply(code);
        expect(opcodes()).toContain(opcode);
        expect(listNames()).toEqual([]);
        expect(toRuby()).toBe(code);
        expect(xAfterRun()).toBe(expected);

        await saveAndOpen();
        expect(toRuby()).toBe(code);
        expect(xAfterRun()).toBe(expected);
    });

    // What `split` and `sort` give is a text of the items joined with a space when it is returned, as when it
    // is put in a variable: `[1]` is a letter, not an item (told in the language spec)
    test.each([
        ['split', 'def bar\n  return "ab,cd".split(",")\nend\n\n', 'b'],
        ['sort', 'def bar\n  @a = [30, 10]\n  return @a.sort\nend\n\n', '0'],
    ])('the value of %s is read as letters', async (_name, definition, letter) => {
        const code = definition + main('@x = bar[1]', '@y = bar.length');
        await apply(code);
        expect(toRuby()).toBe(code);
        expect(xAfterRun()).toBe(letter);
        expect(sprite().lookupVariableByNameAndType('y', '').value).toBe(5);
    });

    test('a method defined after the call', async () => {
        await apply(`${main('@x = bar[1]')}\n\n${BAR.trim()}`);
        expect(xAfterRun()).toBe('b');
    });

    test('Ruby version 1', async () => {
        const DEF = 'def self.bar\n  return "abc"\nend\n\n';
        await apply(`${DEF}self.when(:flag_clicked) do\n  @x = bar[1]\nend`, '1');
        expect(xAfterRun()).toBe('b');
    });

    // `bar[:key]` used to make these lists in the project
    test('the lists of a hash named after the return value are not used', async () => {
        await load({ k: ['_hash__return_bar__keys_', []], v: ['_hash__return_bar__values_', []] });
        await apply(BAR + main('@x = bar.length'));
        expect(xAfterRun()).toBe(3);
        expect(toRuby()).toContain('@x = bar.length');
    });

    const NO_BLOCK_LINES = [
        ...['bar[1] = "x"', 'bar[@i] = 1', 'bar[:a] = "x"', 'bar["a"] = 1', 'bar[1] += 1', 'bar[:a] ||= 1'],
        ...['@x = bar[:key]', '@x = bar["key"]', '@x = bar[0..1]', '@x = bar[0, 2]'],
        ...['bar.push(1)', 'bar.push(:a)', 'bar.push(@y.foo)', 'bar.push("a", "b")', 'bar << 1', 'bar&.push(1)'],
        ...['bar.insert(0, 1)', 'bar.delete_at(0)', 'bar.clear', '@x = bar.pop', 'bar.shift', 'bar.concat([1])'],
        ...['@x = bar.first', '@x = bar.last', '@x = bar.max', '@x = bar.min', '@x = bar.sort', '@x = bar.sum'],
        ...['@x = bar.join', '@x = bar.join(",")', '@x = bar.index("b")', '@x = bar.count'],
        ...['@x = bar.keys', '@x = bar.values', '@x = bar.key?(:a)', '@x = bar.key?("a")', '@x = bar.fetch(:a)'],
        ...['bar.sort!', 'bar.reverse!', 'bar.delete!("a")', 'bar.gsub!("a", "b")', 'bar.upcase!'],
        ...['bar.each do |x|\n    say(x)\n  end', 'bar.each do |k, v|\n    say(k)\n  end', 'bar.each do\n  end'],
        ...['@x = bar.map { |x| x }', 'bar.each_with_index do |x, i|\n    say(x)\n  end'],
    ];

    test.each(NO_BLOCK_LINES)('is an error that tells the name of the method: %s', async (line) => {
        const { errors } = await convert(BAR + main(line));
        expect(errors).toHaveLength(1);
        expect(errors[0].row).toBe(5);
        expect(errors[0].text).toContain('cannot be used in Smalruby');
        expect(errors[0].text).toContain('bar.length');
        expect(errors[0].text).not.toContain('_return_');
    });

    test('the error quotes the call as it is written', async () => {
        const { errors } = await convert(FOO + main('@x = foo("a").first'));
        expect(errors.map(({ text }) => text)).toEqual([
            '"@x = foo("a").first" cannot be used in Smalruby.\n' +
                'What foo("a") returns is a number or a string, not an array or a hash.\n' +
                'What it can use is foo("a")[0], foo("a").length, foo("a").include?("a"), foo("a").empty? and so on.',
        ]);
    });

    test('is the same error in Ruby version 1', async () => {
        const { errors } = await convert(
            'def self.bar\n  return "abc"\nend\n\nself.when(:flag_clicked) do\n  bar.push(1)\nend',
            '1',
        );
        expect(errors).toHaveLength(1);
        expect(errors[0].text).toContain('What bar returns');
    });

    test('the return value of super', async () => {
        const code = (line) =>
            `module M\n  def bar\n    return "abc"\n  end\nend\n\nclass Sprite1\n  include M\n\n` +
            `  def bar\n    @x = ${line}\n  end\n\n  when_flag_clicked do\n    bar\n  end\nend`;
        const { errors } = await convert(code('super.first'));
        expect(errors).toHaveLength(1);
        expect(errors[0].text).toContain('What super returns');
        await apply(code('super[1]'));
        expect(toRuby()).toContain('@x = super[1]');
        expect(xAfterRun()).toBe('b');
    });

    test.each([
        ['@x = bar.reverse', 'cba'],
        ['@x = bar.upcase', 'ABC'],
        ['@x = bar.delete("b")', 'ac'],
        ['@x = bar.gsub("a", "z")', 'zbc'],
        ['@x = bar + "d"', 'abcd'],
    ])('a method that a string has a block for works as before: %s', async (line, expected) => {
        await apply(BAR + main(line));
        expect(toRuby()).toBe(BAR + main(line));
        expect(xAfterRun()).toBe(expected);
    });
});
