// === Smalruby: This file is Smalruby-specific (a call on the array that another call gives) ===
/**
 * `@a.sort` / `@h.keys` give an array, which is one text ("3 8") when the blocks run. `@a.sort.length` was the
 * number of its letters, `@a.sort[1]` one letter, `@a.sort.include?("1")` true for "10", and `@a.sort.reverse`
 * turned the letters over, all with no error (issue #4931). `reverse` is now the one of an array; the others
 * are errors that tell what to write instead, and what they tell to write works. The text is not compared or
 * calculated with either: `@a.sort == @a` was false for `[1, 2, 3]`, and `@a.sort + @a.reverse` was 0 (issue #4937).
 */
import VM from '@smalruby/scratch-vm/src/virtual-machine';
import { createIntl } from 'react-intl';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';
import {
    makeConverter,
    makeSpriteTarget,
    rubyToBlocksToRuby,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

// The VM comes from the source, not from `dist/`. Its uuid is published as ES modules, which jest does not read here.
jest.mock('../../../../../scratch-vm/node_modules/uuid/dist/index.js', () => ({ v1: () => 'run', v4: () => 'id' }));

const LOCALES = { en: ['en', en], ja: ['ja', ja], 'ja-Hira': ['ja', jaHira] };
const inFlag = (lines) => `when_flag_clicked do\n${lines.map((line) => `  ${line}`).join('\n')}\nend`;

const errorsOf = async (lines, locale = 'ja', version = '2') => {
    const { target, runtime } = makeSpriteTarget();
    const converter = makeConverter(target, runtime, { version });
    const [name, messages] = LOCALES[locale];
    const intl = createIntl({
        locale: name,
        messages,
        onError: (error) => {
            throw error;
        },
    });
    converter.setTranslatorFunction(intl.formatMessage);
    await converter.targetCodeToBlocks(target, version === '1' ? lines.join('\n') : inFlag(lines));
    return converter.errors;
};

const ARRAY = 'X = [30, 1, 10]';
const HASH = 'X = {"a" => 1, "b" => 10}';
const TEXT = 'X = "ab cd"';
const instead = (example) => `代わりに ${example} と書きます。`;
const each = (array) => `要素を順に見るときは、${array}.each do |x| と書きます。`;
const item = (array) =>
    `取り出せるのは ${array}.first と ${array}.last です。ほかの要素も見るときは、${array}.each do |x| と書きます。`;
const value = (array, call) => `配列の要素を 1 つ取り出して使います（例: ${array}.first.${call}）。`;

// `X` is the name of the variable.
const CASES = [
    [ARRAY, 'X.sort.length', instead('X.length')],
    [ARRAY, 'X.reverse.length', instead('X.length')],
    [ARRAY, '(X.sort).length', instead('X.length')],
    [ARRAY, 'X.sort.reverse.length', instead('X.length')],
    [HASH, 'X.keys.length', instead('X.length')],
    [HASH, 'X.values.length', instead('X.length')],
    [HASH, 'X.keys.sort.length', instead('X.length')],
    [TEXT, 'X.lines.length', each('X.lines')],
    [ARRAY, 'X.sort[0]', instead('X.sort.first')],
    [HASH, 'X.keys[-1]', instead('X.keys.last')],
    [ARRAY, 'X.sort[1]', item('X.sort')],
    [HASH, 'X.values[@i]', item('X.values')],
    [TEXT, 'X.lines[1]', item('X.lines')],
    [ARRAY, 'X.sort.include?(1)', instead('X.include?(1)')],
    [HASH, 'X.keys.include?("a")', instead('X.key?("a")')],
    [HASH, 'X.keys.sort.include?(:a)', instead('X.key?(:a)')],
    [HASH, 'X.keys.include?(1)', each('X.keys')],
    // `include?(nil)` and `key?(nil)` are errors
    [ARRAY, 'X.sort.include?(nil)', each('X.sort')],
    [HASH, 'X.keys.include?(nil)', each('X.keys')],
    [HASH, 'X.values.include?(1)', each('X.values')],
    [TEXT, 'X.lines.sort.include?("ab")', each('X.lines.sort')],
    [ARRAY, 'X.sort.to_i', value('X.sort', 'to_i')],
    [HASH, 'X.keys.upcase', value('X.keys', 'upcase')],
    [HASH, 'X.keys.gsub("a", "b")', value('X.keys', 'gsub("a", "b")')],
    [HASH, 'X.keys.delete("a")', each('X.keys')],
    [
        ARRAY,
        'X.sort.keys',
        'keys と values はハッシュで使います。配列の要素を順に見るときは X.sort.each do |x| を使います。',
    ],
];
const casesOf = (cases) =>
    ['@v', '$v', 'v'].flatMap((name) => cases.map((texts) => texts.map((text) => text.replace(/X/g, name))));

describe('a call on the array that another call gives (issue #4931)', () => {
    test.each(casesOf(CASES))('after %s, %s is an error', async (setting, call, hint) => {
        for (const line of [`say(${call})`, `@x = ${call}`]) {
            expect(await errorsOf([setting, line])).toEqual([
                expect.objectContaining({
                    row: 2,
                    text: `「${line}」はスモウルビーでは使えません。\n${hint}`,
                }),
            ]);
        }
    });

    // `@b` is the text of the array: `@b.length` would be the number of its letters
    test.each(['@b', '$b', 'b'])('for %s set to an array result, its own `length` is not told', async (name) => {
        for (const call of ['length', 'include?(1)', 'reverse.length']) {
            const errors = await errorsOf(['@a = [1, 2]', `${name} = @a.sort`, `say(${name}.sort.${call})`]);
            const array = call === 'reverse.length' ? `${name}.sort.reverse` : `${name}.sort`;
            expect(errors.map(({ text }) => text.split('\n')[1])).toEqual([each(array)]);
        }
    });

    test('for an argument and the value of a method', async () => {
        const hintOf = async (value) => {
            const { target, runtime } = makeSpriteTarget();
            const converter = makeConverter(target, runtime, { version: '2' });
            converter.setTranslatorFunction(createIntl({ locale: 'ja', messages: ja }).formatMessage);
            await converter.targetCodeToBlocks(target, `def foo(x)\n  say(${value}.sort.length)\nend`);
            return converter.errors.map(({ text }) => text.split('\n')[1]);
        };
        expect(await hintOf('x')).toEqual([instead('x.length')]);
        expect(await hintOf('bar')).toEqual([each('bar.sort')]);
    });

    test('it is told in a condition too, not as a condition that is not a boolean', async () => {
        for (const [call, hint] of [
            ['@a.sort.include?(1)', instead('@a.include?(1)')],
            ['@a.sort.length > 1', instead('@a.length')],
        ]) {
            const [{ text }] = await errorsOf(['@a = [1, 2]', `say(1) if ${call}`]);
            expect(text).toBe(`「say(1) if ${call}」はスモウルビーでは使えません。\n${hint}`);
        }
    });

    // Every message is in the three languages: with no message, `onError` throws.
    test.each(Object.keys(LOCALES))('the words in %s have the values filled in', async (locale) => {
        for (const [setting, call] of CASES) {
            const [{ text }] = await errorsOf(
                [setting, `say(${call})`].map((s) => s.replace(/X/g, '@v')),
                locale,
            );
            expect(text).not.toContain('命令がまちがっています');
            expect(text).not.toMatch(/\{ ?[A-Z]+ ?\}/);
        }
    });

    test('a symbol for an array still tells to write `.to_s`', async () => {
        const [{ text }] = await errorsOf(['@a = ["a"]', 'say(@a.sort.include?(:a))']);
        expect(text).toContain('@a.sort.include?(:a.to_s)');
    });

    test('a typing error still tells to check the spelling', async () => {
        const [{ text }] = await errorsOf(['@a = [1]', 'say(@a.sort.lenght)']);
        expect(text).toContain('つづりを確認するか');
    });

    // These give one value or a string, or work with the text of the array.
    test.each([
        '@s.reverse.length',
        '@s.upcase[0]',
        '"abc".reverse.include?("a")',
        '@a.join(",").length',
        '@a.first.length',
        '@a.sort.first.length',
        '@h.keys.first.upcase',
        '@a.sort.empty?',
        '@a.sort.reverse',
        '@h.keys.reverse.join(",")',
        '@s.lines.reverse.first',
    ])('%s still comes back as written', async (call) => {
        const { target, runtime } = makeSpriteTarget();
        setupRubyGenerator();
        const converter = makeConverter(target, runtime, { version: '2' });
        const code = inFlag(['@a = [1, 2]', '@h = {"a" => 1}', '@s = "abc"', `say(${call})`]);
        expect((await rubyToBlocksToRuby(converter, target, code)).trim()).toBe(code);
    });
});

const COMPARE_WHOLE =
    '配列やハッシュは、まるごと比べられません。中身を 1 つずつ比べるか（例: @a[0] == 1、@h[:a] == 1）、空かどうかを調べます（例: @a.empty?、@h.empty?）。';
const calculate = (array, name = '@x') =>
    `配列は、まるごと足したり、かけたりできません。\n文字列にしてつなぐときは、${array}.join(",") を使います。配列にまとめるときは、先に ${name} = [] と書き、${array}.each do |x| の中に ${name}.push(x) と書きます。`;

// [the line that sets X, the value, what the error tells]
const OPERATOR_CASES = [
    ...['==', '!=', '<', '>', '<=', '>='].map((operator) => [ARRAY, `X.sort ${operator} X`, COMPARE_WHOLE]),
    [ARRAY, 'X == X.sort', COMPARE_WHOLE],
    [ARRAY, '(X.sort) == X', COMPARE_WHOLE],
    [ARRAY, 'X.sort == X.reverse', COMPARE_WHOLE],
    [ARRAY, 'X.sort == [1]', COMPARE_WHOLE],
    [ARRAY, '[1] == X.sort', COMPARE_WHOLE],
    [ARRAY, 'X.sort == "1"', COMPARE_WHOLE],
    [ARRAY, 'X.sort == :a', COMPARE_WHOLE],
    [ARRAY, ':a == X.sort', COMPARE_WHOLE],
    [HASH, 'X.keys == X.values', COMPARE_WHOLE],
    [TEXT, 'X.lines == X', COMPARE_WHOLE],
    ...['+', '-', '*', '/', '%'].map((operator) => [ARRAY, `X.sort ${operator} 2`, calculate('X.sort')]),
    [ARRAY, 'X.sort + X.reverse', calculate('X.sort')],
    [ARRAY, 'X.sort + [1]', calculate('X.sort')],
    [ARRAY, 'X.sort + :a', calculate('X.sort')],
    [ARRAY, '1 + (X.sort)', calculate('X.sort')],
    [ARRAY, '"a" + X.sort', calculate('X.sort')],
    [ARRAY, '"a" + "b" + X.reverse', calculate('X.reverse')],
    [HASH, 'X.keys * 2', calculate('X.keys')],
    [HASH, '1 + X.values', calculate('X.values')],
    [TEXT, 'X.lines + X.lines', calculate('X.lines')],
];

describe('the array that a call gives, compared or calculated (issue #4937)', () => {
    test.each(casesOf(OPERATOR_CASES))('after %s, %s is an error', async (setting, call, hint) => {
        const line = `@b = ${call}`;
        expect(await errorsOf([setting, line])).toEqual([
            expect.objectContaining({ row: 2, text: `「${line}」はスモウルビーでは使えません。\n${hint}` }),
        ]);
    });

    test.each(['say(1) if @a.sort == @a', 'wait until @a == @a.sort', 'say(1) if @x && @a.sort == @a'])(
        '%s is told in a condition too',
        async (line) => {
            const [{ text }] = await errorsOf(['@a = [1, 2]', line]);
            expect(text).toBe(`「${line}」はスモウルビーでは使えません。\n${COMPARE_WHOLE}`);
        },
    );

    test.each(['+', '-', '*', '/', '%'])('for %s= too', async (operator) => {
        for (const [setting, name] of [
            ['@b = 0', '@b'],
            ['@b = ""', '@b'],
            ['$b = 0', '$b'],
            ['b = 0', 'b'],
            ['@b = 0', 'self.size'],
        ]) {
            const line = `${name} ${operator}= @a.sort`;
            const errors = await errorsOf(['@a = [1, 2]', setting, line]);
            expect(errors.map(({ text }) => text)).toEqual([
                `「${line}」はスモウルビーでは使えません。\n${calculate('@a.sort')}`,
            ]);
        }
    });

    // `@a[0] = @a[0] + @a.sort` would be an error too
    test.each(['@a[0] += @a.sort', '@h[:a] -= @a.sort'])(
        'for %s, an item is not told to be calculated',
        async (line) => {
            const errors = await errorsOf(['@a = [1, 2]', '@h = {a: 1}', line]);
            expect(errors.map(({ text }) => text)).toEqual([
                `「${line}」はスモウルビーでは使えません。\n${calculate('@a.sort')}`,
            ]);
        },
    );

    test('for the value of case and of when', async () => {
        const errorOfCase = async (subject, value) => {
            const errors = await errorsOf(['@a = [1, 2]', `case ${subject}`, `when ${value}`, '  say(1)', 'end']);
            return errors.map(({ text }) => text);
        };
        const told = (head) => [`「${head}」はスモウルビーでは使えません。\n${COMPARE_WHOLE}`];
        expect(await errorOfCase('@a.sort', '@a')).toEqual(told('case @a.sort'));
        expect(await errorOfCase('@a', '@a.sort')).toEqual(told('when @a.sort'));
    });

    test('the variable to make an array in is one that the code does not use', async () => {
        const [{ text }] = await errorsOf(['@a = [1, 2]', '@x = @a.sort + @a.reverse']);
        expect(text).toContain(calculate('@a.sort', '@y'));
    });

    test('in Ruby version 1, nothing that only version 2 has is told', async () => {
        for (const [call, hint] of [
            ['list("@a").sort == list("@a")', '比べられるのは、数・文字列・変数・式です（例: @x == 1）。'],
            ['list("@a").sort + 1', each('list("@a").sort')],
        ]) {
            const [{ text }] = await errorsOf([`say(${call})`], 'ja', '1');
            expect(text).toBe(`「say(${call})」はスモウルビーでは使えません。\n${hint}`);
        }
    });

    test('in Ruby version 1, a method of an array on a variable tells that only version 2 has it', async () => {
        const errors = await errorsOf(['@a.sort'], 'ja', '1');
        expect(errors.map(({ text }) => text)).toEqual([
            ja['gui.smalruby3.rubyToBlocksConverter.arraySyntaxNotAvailableInV1'],
        ]);
    });

    test('a comparison with nil is told as one with a whole array', async () => {
        const [{ text }] = await errorsOf(['@a = [1, 2]', 'say(@a.sort == nil)']);
        expect(text).toContain('配列やハッシュは、まるごと比べられません');
    });

    test.each(Object.keys(LOCALES))('the words in %s have the values filled in', async (locale) => {
        for (const line of ['@b = @v.sort == @v', '@b = @v.sort + @v.reverse']) {
            const [{ text }] = await errorsOf(['@v = [1, 2]', line], locale);
            expect(text).toContain(`${line}`);
            expect(text).not.toMatch(/\{ ?[A-Z]+ ?\}/);
        }
    });

    // One value or a string
    test.each([
        '@a.sort.first == 1',
        '@a.sort.join(",") == "1,2"',
        '@a.sort.max + 1',
        '"a" + @a.sort.join(",")',
        '@s.reverse == @s',
        '@s.reverse + "a"',
        '@a.length + @h.length',
    ])('%s still comes back as written', async (call) => {
        const { target, runtime } = makeSpriteTarget();
        setupRubyGenerator();
        const converter = makeConverter(target, runtime, { version: '2' });
        const code = inFlag(['@a = [1, 2]', '@h = {"a" => 1}', '@s = "abc"', `say(${call})`]);
        expect((await rubyToBlocksToRuby(converter, target, code)).trim()).toBe(code);
    });
});

describe('when the blocks run', () => {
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
    });
    let vm;

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    test('reverse of an array result, and what the errors tell to write, give the values of Ruby', async () => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        const sprite = vm.runtime.targets.find((t) => !t.isStage);
        vm.setEditingTarget(sprite.id);
        const expected = [
            ['@a.sort.reverse.join(",")', '30,10,1'],
            ['@a.sort.reverse.first', '30'],
            ['@h.keys.reverse.join(",")', 'cd,ab'],
            ['@h.values.reverse.first', '10'],
            ['@s.lines.reverse.first', 'cd'],
            ['@a.length', 3],
            ['@h.length', 2],
            ['@a.sort.first', '1'],
            ['@h.keys.last', 'cd'],
            ['@a.include?(3)', false],
            ['@a.include?(10)', true],
            ['@h.key?("ab")', true],
            ['@h.key?("a")', false],
            ['@a.sort.last.to_i', 30],
            ['@h.keys.first.upcase', 'AB'],
            ['@o.keys.reverse.join(",")', 'a,b'],
            ['@o.values.reverse.first', '2'],
            ['@o.keys.first', 'b'],
            ['@o.values.last', '2'],
            ['@o.values.max', '2'],
        ];
        const lines = [
            '@a = [30, 1, 10]',
            '@h = {"ab" => 1, "cd" => 10}',
            '@s = "ab\\ncd"',
            // The text of these keys and values is "ba" and "12", which cannot be split
            '@o = {"b" => 1, "a" => 2}',
            ...expected.map(([call], i) => `@r${i} = ${call}`),
            '@each = ""',
            '@a.sort.each do |x|',
            '  @each = @each + x + ","',
            'end',
            '@o.keys.each do |x|',
            '  @each = @each + x + ","',
            'end',
            // Two arrays put together as the error of `@a.sort + @o.keys` tells, with the names it uses
            '@x = []',
            '@a.sort.each do |x|',
            '  @x.push(x)',
            'end',
            '@o.keys.each do |x|',
            '  @x.push(x)',
            'end',
        ];
        const converter = await targetCodeToBlocks(vm, sprite, inFlag(lines), null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        vm.start();
        vm.greenFlag();
        for (let i = 0; i < 20; i++) vm.runtime._step();

        const valueOf = (name) => {
            const result = sprite.lookupVariableByNameAndType(name, '').value;
            return typeof result === 'string' ? result.trim() : result;
        };
        expect(expected.map(([call], i) => [call, valueOf(`r${i}`)])).toEqual(expected);
        expect(valueOf('each')).toBe('1,10,30,b,a,');
        expect(sprite.lookupVariableByNameAndType('x', 'list').value.map(String)).toEqual([
            '1',
            '10',
            '30',
            'b',
            'a',
        ]);
    }, 20000);
});
