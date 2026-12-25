// === Smalruby: This file is Smalruby-specific (the words of the errors of right Ruby without a block) ===
/**
 * `@h[@k]`, `@h.delete(:a)`, `@a.delete(1)` and `@s == nil` are right in Ruby and have no block. "The wrong
 * instruction, check the spelling" made a student look for a typing error: the words tell that Smalruby
 * cannot use it and what to write instead, and what they tell to write works (issue #4909).
 */
import VM from '@smalruby/scratch-vm';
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

const LOCALES = { en: ['en', en], ja: ['ja', ja], 'ja-Hira': ['ja', jaHira] };
const inFlag = (lines) => `when_flag_clicked do\n${lines.map((line) => `  ${line}`).join('\n')}\nend`;

/**
 * The errors of the lines in a language of the editor.
 * @param {Array<string>} lines - The lines of the script.
 * @param {object} [options] - The options.
 * @param {string} [options.locale] - The locale.
 * @param {string} [options.version] - The version of Ruby.
 * @param {object} [options.project] - The `target` and `runtime` of a project.
 * @returns {Promise<Array<object>>} The errors.
 */
const errorsOf = async (lines, { locale = 'ja', version = '2', project = makeSpriteTarget() } = {}) => {
    const converter = makeConverter(project.target, project.runtime, { version });
    const [name, messages] = LOCALES[locale];
    const intl = createIntl({
        locale: name,
        messages,
        onError: (error) => {
            throw error;
        },
    });
    converter.setTranslatorFunction(intl.formatMessage);
    await converter.targetCodeToBlocks(project.target, inFlag(lines));
    return converter.errors;
};

const HASH = 'X = {a: 1}';
const ARRAY = 'X = [1, 2]';
const ONLY_LITERAL_KEYS = '[ ] の中に書けるキーは、:a や "a" のように直接書いたものだけです';

// [the line that sets X, the wrong line, what the error tells after "cannot be used in Smalruby"]
const CASES = [
    [
        HASH,
        'say(X[@k])',
        `${ONLY_LITERAL_KEYS}（例: X[:a]）。\n全部を順に見るときは、X.each do |k, v| を使います（k がキー、v が値）。`,
    ],
    [
        HASH,
        'say(X[0])',
        `${ONLY_LITERAL_KEYS}（例: X[:a]）。\n全部を順に見るときは、X.each do |k, v| を使います（k がキー、v が値）。`,
    ],
    [HASH, 'X[@k] = 2', `${ONLY_LITERAL_KEYS}（例: X[:a] = 1）。`],
    [HASH, 'X.delete(:a)', 'ハッシュのキーを 1 つだけ消す書き方はありません。全部を消すときは X = {} と書きます。'],
    [HASH, 'X.delete("a")', 'ハッシュのキーを 1 つだけ消す書き方はありません。全部を消すときは X = {} と書きます。'],
    [HASH, 'X.clear', 'ハッシュの中身を全部消すときは X = {} と書きます。'],
    [HASH, 'X.push(1)', 'ハッシュにキーと値を足すときは X[:b] = 2 のように書きます。'],
    [HASH, 'X << 1', 'ハッシュにキーと値を足すときは X[:b] = 2 のように書きます。'],
    [HASH, 'say(X.include?("a"))', 'ハッシュにキーがあるかを調べるときは X.key?(:a) のように書きます。'],
    [HASH, 'say(X.has_key?(:a))', 'ハッシュにキーがあるかを調べるときは X.key?(:a) のように書きます。'],
    [HASH, 'say(X.has_key?("a"))', 'ハッシュにキーがあるかを調べるときは X.key?(:a) のように書きます。'],
    [HASH, 'X.store("b", 2)', 'ハッシュにキーと値を足すときは X[:b] = 2 のように書きます。'],
    [HASH, 'say(X.first)', 'ハッシュは、キーだけか値だけにして使います（例: X.keys.first や X.values.first）。'],
    [HASH, 'X.sort!', 'ハッシュは、キーだけか値だけにして使います（例: X.keys.sort や X.values.sort）。'],
    [
        HASH,
        'X.join(",")',
        'ハッシュは、キーだけか値だけにして使います（例: X.keys.join(",") や X.values.join(",")）。',
    ],
    [HASH, 'X.upcase', 'ハッシュの値を 1 つ取り出して使います（例: X[:a].upcase）。'],
    [HASH, 'X.gsub!("a", "b")', 'ハッシュの値を 1 つ取り出して使います（例: X[:a].gsub("a", "b")）。'],
    [HASH, 'say(X.to_i)', 'ハッシュの値を 1 つ取り出して使います（例: X[:a].to_i）。'],
    [
        HASH,
        'say(X.fetch(:a))',
        'ハッシュで使えるのは、X[:a]、X[:a] = 1、X.keys、X.values、X.length、X.empty?、X.key?(:a)、X.each do |k, v| です。',
    ],
    [
        HASH,
        'say(X.fetch("a"))',
        'ハッシュで使えるのは、X[:a]、X[:a] = 1、X.keys、X.values、X.length、X.empty?、X.key?(:a)、X.each do |k, v| です。',
    ],
    [
        ARRAY,
        'X.delete(1)',
        '配列から、値を指定して消す書き方はありません。番号で消すときは X.delete_at(0) のように書きます。',
    ],
    [
        ARRAY,
        'X.delete(:a)',
        '配列から、値を指定して消す書き方はありません。番号で消すときは X.delete_at(0) のように書きます。',
    ],
    [ARRAY, 'X.upcase', '配列の要素を 1 つ取り出して使います（例: X[0].upcase）。'],
    [ARRAY, 'say(X.to_i)', '配列の要素を 1 つ取り出して使います（例: X[0].to_i）。'],
    [
        ARRAY,
        'say(X.keys)',
        'keys と values はハッシュで使います。配列の要素を順に見るときは X.each do |x| を使います。',
    ],
];
const NAMES = ['@h', '$h', 'h'];
const casesOf = (cases) =>
    NAMES.flatMap((name) => cases.map((texts) => texts.map((text) => text.replace(/X/g, name))));

describe('the error of right Ruby that has no block', () => {
    test.each(casesOf(CASES))('after %s, %s', async (setting, line, hint) => {
        expect(await errorsOf([setting, line])).toEqual([
            expect.objectContaining({
                row: 2,
                text: `「${line}」はスモウルビーでは使えません。\n${hint}`,
            }),
        ]);
    });

    describe('a comparison', () => {
        const NIL = (name, operator) =>
            `nil と比べることはできません。空かどうかを調べるときは、先に ${name} = "" と入れておき、${name} ${operator} "" と比べます。`;
        const WHOLE =
            '配列やハッシュは、まるごと比べられません。中身を 1 つずつ比べるか（例: @a[0] == 1、@h[:a] == 1）、空かどうかを調べます（例: @a.empty?、@h.empty?）。';
        const OTHER = '比べられるのは、数・文字列・変数・式です（例: @x == 1）。';

        test.each([
            ['@s == nil', NIL('@s', '==')],
            ['nil == $s', NIL('$s', '==')],
            ['@s != nil', NIL('@s', '!=')],
            ['@a[5] == nil', NIL('@x', '==')],
            ['@s > nil', OTHER],
            ['@s == [1]', WHOLE],
            ['{a: 1} != @s', WHOLE],
            ['@s == self', OTHER],
            ['@s == Integer', OTHER],
        ])('%s', async (condition, hint) => {
            for (const line of [`say(${condition})`, `say(1) if ${condition}`]) {
                const errors = await errorsOf([line]);
                expect(errors.map(({ text }) => text)).toEqual([
                    `「${line}」はスモウルビーでは使えません。\n${hint}`,
                ]);
            }
        });

        // `@h = ""` would make one name a hash and a string, and an argument cannot be changed.
        test('nil and a name that cannot be set to "" is told with another name', async () => {
            for (const lines of [
                ['@h = {a: 1}', 'say(@h == nil)'],
                ['@a = [1]', 'say(@a == nil)'],
                ['@a.push(1)', 'say(@a == nil)'],
            ]) {
                expect((await errorsOf(lines))[0].text).toContain('@x = ""');
            }
        });

        // `@h[:a] == nil` asks whether the hash has the key, which has its own block.
        test.each(
            casesOf([
                ['X = {a: 1}', 'say(X[:b] == nil)'],
                ['X = {"a" => 1}', 'say(nil != X["b"])'],
            ]),
        )('after %s, %s tells to use key?', async (setting, line) => {
            const name = setting.split(' ')[0];
            expect((await errorsOf([setting, line])).map(({ text }) => text)).toEqual([
                `「${line}」はスモウルビーでは使えません。\n` +
                    `ハッシュにキーがあるかを調べるときは ${name}.key?(:a) のように書きます。`,
            ]);
        });

        test('a comparison with no other side is still an error of the line', async () => {
            const [{ text }] = await errorsOf(['say(nil.==)']);
            expect(text).toContain('「say(nil.==)」は命令がまちがっています。');
        });

        // Version 1 has no `@a[0]` and no `@a.empty?`.
        test('an array in version 1 is not told with Ruby that version 1 cannot use', async () => {
            const [{ text }] = await errorsOf(['say($s == [1])'], { version: '1' });
            expect(text).toContain(OTHER);
        });
    });

    // Every message of these errors is in the three languages: with no message, `onError` throws.
    describe.each(Object.keys(LOCALES))('in %s', (locale) => {
        const CANNOT = {
            en: 'cannot be used in Smalruby.',
            ja: 'はスモウルビーでは使えません。',
            'ja-Hira': 'はスモウルビーではつかえません。',
        }[locale];

        test('the words tell that Smalruby cannot use it, with the values filled in', async () => {
            const lines = [
                ...CASES.map(([setting, line]) => [setting, line].map((text) => text.replace(/X/g, '@h'))),
                ...['@s == nil', '@s == [1]', '@s == self'].map((condition) => [`say(${condition})`]),
            ];
            for (const code of lines) {
                const [{ text }] = await errorsOf(code, { locale });
                expect(text).toContain(CANNOT);
                expect(text).not.toMatch(/\{ ?[A-Z]+ ?\}/);
            }
        });
    });

    test.each([
        ['@h = {a: 1}', 'say(@h.lenght)'],
        ['@h = {a: 1}', '@h.claer'],
        ['@a = [1, 2]', '@a.delite_at(0)'],
        ['@s = 1', 'mvoe(10)'],
    ])('after %s, a typing error (%s) still tells to check the spelling', async (setting, line) => {
        const [{ text }] = await errorsOf([setting, line]);
        expect(text).toContain('命令がまちがっています。\nつづりを確認するか');
    });

    // Ruby cannot run these either: a hash and an array have no `first=` and no `to_i=`.
    test.each([
        ['@h = {a: 1}', '@h.first += 1'],
        ['@a = [1, 2]', '@a.to_i += 1'],
    ])('after %s, %s is still the wrong instruction', async (setting, line) => {
        const [{ text }] = await errorsOf([setting, line]);
        expect(text).toContain(`「${line}」は命令がまちがっています。`);
    });

    test('a symbol given to a method of a string still tells to write `.to_s`', async () => {
        const [{ text }] = await errorsOf(['@s = "abc"', '@s.delete(:a)']);
        expect(text).toContain('@s.delete(:a.to_s) と書いてください。');
    });

    describe('a hash that the stage sets, used in a sprite', () => {
        // `$h` was read before the stage set the hash, so the project has the variable `h` too. A method of a
        // string is kept for such a name, but a symbol is given only to a method of a hash.
        const projectWithVariableToo = async () => {
            setupRubyGenerator();
            const project = makeSpriteTarget();
            const { target, stage, runtime } = project;
            await rubyToBlocksToRuby(makeConverter(target, runtime, { version: '2' }), target, inFlag(['say($h)']));
            await rubyToBlocksToRuby(makeConverter(stage, runtime, { version: '2' }), stage, inFlag(['$h = {a: 1}']));
            return project;
        };

        test('$h.delete(:a) does not tell to write `.to_s`, which does not work', async () => {
            const project = await projectWithVariableToo();
            const [{ text }] = await errorsOf(['$h.delete(:a)'], { project });
            expect(text).toBe(
                '「$h.delete(:a)」はスモウルビーでは使えません。\n' +
                    'ハッシュのキーを 1 つだけ消す書き方はありません。全部を消すときは $h = {} と書きます。',
            );
        });

        // `$h = ""` would make the hash of the stage a string.
        test('nil is not told with the name of the hash', async () => {
            const project = await projectWithVariableToo();
            const [{ text }] = await errorsOf(['say($h == nil)'], { project });
            expect(text).toContain('@x = ""');
        });

        test('a name that this code sets to a string or an array is not told as a hash', async () => {
            const project = await projectWithVariableToo();
            for (const setting of ['$h = "abc"', '$h = [1]']) {
                const [{ text }] = await errorsOf([setting, '$h.include?(:a)'], { project });
                expect(text).toContain('.to_s');
            }
        });
    });
});

describe('what the errors tell to write works', () => {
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
    let vm;

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    test('the values are right when the blocks run', async () => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);
        const lines = [
            '@h = {"a" => 12, a: "xay"}',
            '@h[:b] = 2',
            '@r_key = @h.key?(:b)',
            '@r_keys_first = @h.keys.first',
            '@r_values_first = @h.values.first',
            '@r_values_join = @h.values.join(",")',
            '@r_upcase = @h[:a].upcase',
            '@r_gsub = @h[:a].gsub("a", "b")',
            '@r_to_i = @h["a"].to_i',
            // What `each` gives is in the test of the VM (extension_smalruby_ruby_each.js)
            '@h.each do |k, v|',
            '  @last = v',
            'end',
            '@h = {}',
            '@r_empty = @h.empty?',
            '@a = ["p", "q"]',
            '@r_item = @a[0].upcase',
            '@a.delete_at(0)',
            '@r_rest = @a.join(",")',
            '@r_whole = @a[0] == "q"',
            '@s = ""',
            '@r_s_empty = @s == ""',
            '@r_s_not_empty = @s != ""',
        ];
        const converter = await targetCodeToBlocks(vm, sprite, inFlag(lines), null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();

        vm.start();
        vm.greenFlag();
        await sleep(300);

        const results = Object.fromEntries(
            Object.values(sprite.variables)
                .filter(({ name }) => name.startsWith('r_'))
                .map(({ name, value }) => [name.slice(2), String(value)]),
        );
        expect(results).toEqual({
            key: 'true',
            keys_first: 'a',
            values_first: '12',
            values_join: '12,xay,2',
            upcase: 'XAY',
            gsub: 'xby',
            to_i: '12',
            empty: 'true',
            item: 'P',
            rest: 'q',
            whole: 'true',
            s_empty: 'true',
            s_not_empty: 'false',
        });
    });
});
