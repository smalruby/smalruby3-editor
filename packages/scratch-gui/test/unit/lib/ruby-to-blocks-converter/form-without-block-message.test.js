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
const HASH_CAN_USE =
    'ハッシュで使えるのは、X[:a]、X[:a] = 1、X.keys、X.values、X.length、X.empty?、X.key?(:a)、X.each do |k, v| です。';
const ARRAY_CAN_USE =
    '配列で使えるのは、X[0]、X[0] = 1、X.length、X.push(1)、X.insert(0, 1)、X.delete_at(0)、X.clear、X.empty?、X.include?(1)、X.index(1)、X.first、X.last、X.max、X.min、X.sort、X.reverse、X.join(",")、X.each do |x| です。';
const calcOfKey = (item, calc) => `代わりに ${item} = ${item} ${calc} と書きます。`;
const NIL_WITH = (name) =>
    `nil と比べることはできません。空かどうかを調べるときは、先に ${name} = "" と入れておき、${name} == "" と比べます。`;

// `X.keys` and `X.values` are not an array in the blocks: what works is `each` of the hash, and an array made in it.
const LIST_OF_HASH = (item, name = '@x') =>
    `キーと値を順に見るときは、X.each do |k, v| と書きます（k がキー、v が値）。\n配列にするときは、先に ${name} = [] と書き、X.each do |k, v| の中に ${name}.push(${item}) と書きます。`;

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
    // The rest of right Ruby without a block (issue #4922)
    ...['+', '-', '*', '/', '%'].flatMap((operator) => [
        [HASH, `X[:a] ${operator}= 1`, calcOfKey('X[:a]', `${operator} 1`)],
        [ARRAY, `X[0] ${operator}= 1`, `代わりに X[0] = X[0] ${operator} 1 と書きます。`],
    ]),
    [HASH, 'X["a"] += "b"', calcOfKey('X["a"]', '+ "b"')],
    [HASH, 'X[:a] += x', calcOfKey('X[:a]', '+ x')],
    // `X[@i] - @x - 1` would not be the same
    [ARRAY, 'X[@i + 1] -= @x - 1', '代わりに X[@i + 1] = X[@i + 1] - (@x - 1) と書きます。'],
    [HASH, 'X[:a] ||= 1', '代わりに X[:a] = 1 unless X.key?(:a) と書きます。'],
    [HASH, 'X[@k] += 1', `${ONLY_LITERAL_KEYS}（例: X[:a] = 1）。`],
    [HASH, 'say(X.size)', '代わりに X.length と書きます。'],
    [HASH, 'say(X.count)', '代わりに X.length と書きます。'],
    [HASH, 'say(X.keys.size)', '代わりに X.length と書きます。'],
    [HASH, 'say(X.keys.count)', '代わりに X.length と書きます。'],
    [HASH, 'say(1) if X.any?', '代わりに !X.empty? と書きます。'],
    [HASH, 'say(X.sum)', HASH_CAN_USE],
    [HASH, 'say(X.value?(1))', HASH_CAN_USE],
    [HASH, 'X.merge!({b: 1})', HASH_CAN_USE],
    [HASH, 'say(X.count(1))', HASH_CAN_USE],
    [HASH, 'X.shift', 'ハッシュのキーを 1 つだけ消す書き方はありません。全部を消すときは X = {} と書きます。'],
    [HASH, 'X.unshift(1)', 'ハッシュにキーと値を足すときは X[:b] = 2 のように書きます。'],
    [HASH, 'X.nil?', NIL_WITH('@x')],
    // The keys and the values of a hash (issue #4935)
    [HASH, 'say(X.keys.sum)', LIST_OF_HASH('k')],
    [HASH, 'X.values.pop', LIST_OF_HASH('v')],
    [HASH, 'X.values.push(@x)', LIST_OF_HASH('v', '@y')],
    [HASH, 'say(X.keys.index("a"))', LIST_OF_HASH('k')],
    [HASH, 'say(X.keys.index(:a))', LIST_OF_HASH('k')],
    [HASH, 'say(X.values.sample)', LIST_OF_HASH('v')],
    [HASH, 'say(X.values[0, 2])', LIST_OF_HASH('v')],
    [HASH, '@b = X.keys + [1]', LIST_OF_HASH('k')],
    [HASH, 'X.keys << "b"', LIST_OF_HASH('k')],
    [HASH, 'X.values.sort!', LIST_OF_HASH('v')],
    [HASH, 'say((X.keys).sum)', LIST_OF_HASH('k')],
    [HASH, 'say(1) if X.keys.any?', '代わりに !X.empty? と書きます。'],
    [HASH, 'say(1) if X.values.none?', '代わりに X.empty? と書きます。'],
    [HASH, 'say(X[:a].nil?)', 'ハッシュにキーがあるかを調べるときは X.key?(:a) のように書きます。'],
    [HASH, 'say(1) unless X[:a].nil?', 'ハッシュにキーがあるかを調べるときは X.key?(:a) のように書きます。'],
    [ARRAY, 'say(X.size)', '代わりに X.length と書きます。'],
    [ARRAY, 'say(X.count)', '代わりに X.length と書きます。'],
    [ARRAY, 'say(1) if X.size > 1', '代わりに X.length と書きます。'],
    [ARRAY, 'say(X.sort.size)', '代わりに X.length と書きます。'],
    [ARRAY, 'say(X.at(0))', '代わりに X[0] と書きます。'],
    [ARRAY, 'say(X.fetch(@i))', '代わりに X[@i] と書きます。'],
    [ARRAY, 'say(X.find_index(1))', '代わりに X.index(1) と書きます。'],
    [ARRAY, 'say(X.member?(1))', '代わりに X.include?(1) と書きます。'],
    [ARRAY, 'say(1) if X.any?', '代わりに !X.empty? と書きます。'],
    [ARRAY, 'say(1) if X.none?', '代わりに X.empty? と書きます。'],
    [ARRAY, 'say(X.sample)', '代わりに X[rand(X.length)] と書きます。'],
    // The blocks do not count from the end: `X[-1]` is empty, and nothing is set or inserted there
    [ARRAY, 'X[-1] += 1', '代わりに X[X.length - 1] = X[X.length - 1] + 1 と書きます。'],
    [ARRAY, 'say(X.at(-1))', '代わりに X.last と書きます。'],
    [ARRAY, 'say(X.fetch(-2))', '代わりに X[X.length - 2] と書きます。'],
    [ARRAY, 'X.insert(-1, 3, 4)', '配列に足すときは、要素を 1 つずつ足します（例: X.push(3)）。'],
    [ARRAY, 'X[0] -= @b[0]', '代わりに X[0] = X[0] - @b[0] と書きます。'],
    [ARRAY, 'X.append(1)', '代わりに X.push(1) と書きます。'],
    // A symbol is an item with `.to_s`, and an item that no block can hold is not told as another one
    [ARRAY, 'X.append(:b)', '代わりに X.push(:b.to_s) と書きます。'],
    [ARRAY, 'X.push(:b, :c)', '配列に足すときは、要素を 1 つずつ足します（例: X.push(:b.to_s)）。'],
    [ARRAY, 'X.unshift([1])', '配列に足すときは、要素を 1 つずつ足します（例: X.insert(0, 1)）。'],
    [ARRAY, 'X.unshift("b")', '代わりに X.insert(0, "b") と書きます。'],
    [ARRAY, 'X.prepend(1)', '代わりに X.insert(0, 1) と書きます。'],
    [
        ARRAY,
        'X.pop',
        '要素を 1 つ消すときは X.delete_at(-1) と書きます。消す前の値を使うときは、先に X.last を変数に入れておきます。',
    ],
    [
        ARRAY,
        '@x = X.shift',
        '要素を 1 つ消すときは X.delete_at(0) と書きます。消す前の値を使うときは、先に X.first を変数に入れておきます。',
    ],
    [ARRAY, 'X.push(1, 2)', '配列に足すときは、要素を 1 つずつ足します（例: X.push(1)）。'],
    [ARRAY, 'X.append(@x, 2)', '配列に足すときは、要素を 1 つずつ足します（例: X.push(@x)）。'],
    [ARRAY, 'X.unshift(1, 2)', '配列に足すときは、要素を 1 つずつ足します（例: X.insert(0, 2)）。'],
    [ARRAY, 'X.insert(1, 3, 4)', '配列に足すときは、要素を 1 つずつ足します（例: X.insert(1, 4)）。'],
    [ARRAY, 'X.concat([3, 4])', '配列に足すときは、要素を 1 つずつ足します（例: X.push(3)）。'],
    [ARRAY, 'X.concat(@b)', '配列に足すときは、要素を 1 つずつ足します（例: X.push(1)）。'],
    // An item that no block can hold is not in the example.
    [ARRAY, 'X.push([1], nil)', '配列に足すときは、要素を 1 つずつ足します（例: X.push(1)）。'],
    [ARRAY, 'say(X.sum)', ARRAY_CAN_USE],
    [ARRAY, 'say(X.uniq)', ARRAY_CAN_USE],
    [ARRAY, 'say(X.count(1))', ARRAY_CAN_USE],
    [ARRAY, 'say(X.first(2))', ARRAY_CAN_USE],
    [ARRAY, 'say(X[0, 2])', ARRAY_CAN_USE],
    [ARRAY, 'say(X[0..1])', ARRAY_CAN_USE],
    [ARRAY, '@b = X + [3]', ARRAY_CAN_USE],
    [ARRAY, 'say(X.nil?)', NIL_WITH('@x')],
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

    // What `instead` tells is made from the code of the student: it has to convert in every case above.
    test('every line that is told to write instead converts', async () => {
        const examples = CASES.flatMap(([setting, , hint]) => {
            const match = hint.match(/^代わりに (.*) と書きます。$/);
            return match ? [[setting, match[1]]] : [];
        });
        expect(examples.length).toBeGreaterThan(20);
        for (const [setting, example] of examples) {
            const line = / = |\.push|\.insert/.test(example) ? example : `say(${example})`;
            expect([line, await errorsOf([setting, line].map((text) => text.replace(/X/g, '@h')))]).toEqual([
                line,
                [],
            ]);
        }
    });

    // What `each` gives, also for values of one letter, is in the test of the VM (extension_smalruby_ruby_each.js).
    test.each(
        NAMES.flatMap((name) => [
            [name, '@x'],
            [name, 'x1'],
        ]),
    )('the way to make an array of the keys of %s in %s converts', async (name, array) => {
        const lines = [
            `${name} = {a: 1}`,
            `${array} = []`,
            `${name}.each do |k, v|`,
            `  ${array}.push(k)`,
            `  ${array}.push(v)`,
            'end',
            `${array}.delete_at(-1)`,
            `say(${array}.last)`,
        ];
        expect(await errorsOf(lines)).toEqual([]);
    });

    // A block goes on over more lines, so only its first line is quoted.
    describe('a block that has no loop', () => {
        const EACH_OF_HASH = 'ハッシュを順に見るときは、X.each do |k, v| と書きます（k がキー、v が値）。';
        const WITH_INDEX =
            '番号を使って順に見るときは、X.length.times do |i| と書きます。要素は X[i] で、番号は 0 からです。';

        test.each(
            casesOf([
                [HASH, 'X.each do |k|', EACH_OF_HASH],
                [HASH, 'X.each do |k, v, w|', EACH_OF_HASH],
                [HASH, 'X.each_pair do |k, v|', EACH_OF_HASH],
                [HASH, 'X.each_with_index do |k, i|', EACH_OF_HASH],
                [HASH, 'X.each_key do |k|', '代わりに X.keys.each do |k| と書きます。'],
                [HASH, 'X.each_value do |a|', '代わりに X.values.each do |a| と書きます。'],
                [HASH, 'X.map do |k, v|', HASH_CAN_USE],
                [ARRAY, 'X.each_with_index do |x, i|', WITH_INDEX],
                [ARRAY, 'X.each_index do |i|', WITH_INDEX],
                [ARRAY, 'X.reverse_each do |x|', '代わりに X.reverse.each do |x| と書きます。'],
                [ARRAY, 'X.map do |x|', ARRAY_CAN_USE],
                [HASH, 'X.keys.each_with_index do |k, i|', LIST_OF_HASH('k')],
                [HASH, 'X.values.reverse_each do |v|', LIST_OF_HASH('v')],
                // The parameters are not ones that `each` can have
                [HASH, 'X.each_with_index do |(k, v), i|', EACH_OF_HASH],
                [HASH, 'X.each_key do', '代わりに X.keys.each do |k| と書きます。'],
                [ARRAY, 'X.reverse_each do |(a, b)|', '代わりに X.reverse.each do |x| と書きます。'],
            ]),
        )('after %s, %s', async (setting, line, hint) => {
            expect(await errorsOf([setting, line, '  move(1)', 'end'])).toEqual([
                expect.objectContaining({
                    row: 2,
                    text: `「${line}...」はスモウルビーでは使えません。\n${hint}`,
                }),
            ]);
        });
    });

    // The value was told as "a value cannot be written as a command", which says nothing of `map` (issue #4935).
    describe('a block that ends with a value', () => {
        const EACH_OF_HASH = 'ハッシュを順に見るときは、X.each do |k, v| と書きます（k がキー、v が値）。';

        test.each(
            casesOf([
                [ARRAY, '@b = X.map { |x| x * 2 }', ARRAY_CAN_USE],
                [ARRAY, 'X.select { |x| x > 1 }', ARRAY_CAN_USE],
                [ARRAY, 'say(X.count { |x| x > 1 })', ARRAY_CAN_USE],
                [ARRAY, 'say(X.index { |x| x > 1 })', ARRAY_CAN_USE],
                [ARRAY, 'X.map { _1 * 2 }', ARRAY_CAN_USE],
                [ARRAY, 'X.map { it * 2 }', ARRAY_CAN_USE],
                [ARRAY, 'X.map { |x| x }.join(",")', ARRAY_CAN_USE],
                [ARRAY, 'X.reverse_each { _1 }', '代わりに X.reverse.each do |x| と書きます。'],
                [HASH, '@b = X.any? { |k, v| v > 1 }', HASH_CAN_USE],
                [HASH, 'X.sort_by { |k, v| v }', HASH_CAN_USE],
                [HASH, 'X.map { |(k, v)| v }', HASH_CAN_USE],
                [HASH, 'X.each_pair { |k, v| v }', EACH_OF_HASH],
                [HASH, 'X.keys.map { |k| k }', LIST_OF_HASH('k')],
                [HASH, 'say(X.values.sum { |v| v * 2 })', LIST_OF_HASH('v')],
            ]),
        )('after %s, %s', async (setting, line, hint) => {
            expect((await errorsOf([setting, line])).map(({ row, text }) => [row, text])).toEqual([
                [2, `「${line}」はスモウルビーでは使えません。\n${hint}`],
            ]);
        });

        test.each([
            ['@a = [1, 2]', '@a.each { |x| x * 2 }', 'x * 2'],
            ['@h = {a: 1}', '@h.each { |k, v| v }', 'v'],
            ['@h = {a: 1}', '@h.keys.each { |k| k }', 'k'],
            ['@s = 3', '@s.times { |i| i * 2 }', 'i * 2'],
            // Not right in Ruby, or nothing tells what it is
            ['@a = [1, 2]', '@a.maap { |x| x }', 'x'],
            ['@s = "abc"', '@s.map { |x| x }', 'x'],
            ['@s = 1', '@z.map { |x| x }', 'x'],
        ])('after %s, the value in %s is told as before', async (setting, line, value) => {
            const [{ text }] = await errorsOf([setting, line]);
            expect(text).toContain(`「${value}」は値なので、それだけを命令として書くことはできません。`);
        });
    });

    describe('a variable that is set to the keys or the values of a hash', () => {
        const NOT_ARRAY = (name, method, item) =>
            `${name} = X.${method} と書いても、配列にはなりません。\n代わりに ${name} = [] と書き、X.each do |k, v| の中に ${name}.push(${item}) と書いて、配列に入れます（k がキー、v が値）。`;

        test.each(
            casesOf([
                ['@a = X.keys', '@a.pop', NOT_ARRAY('@a', 'keys', 'k')],
                ['a = X.values', 'say(a.sum)', NOT_ARRAY('a', 'values', 'v')],
                ['$a = X.keys', '$a.map { |k| k }', NOT_ARRAY('$a', 'keys', 'k')],
                ['@a = X.keys', 'say(@a.size)', '代わりに X.length と書きます。'],
                ['@a = X.keys', 'say(1) if @a.any?', '代わりに !X.empty? と書きます。'],
            ]),
        )('after %s, %s', async (setting, line, hint) => {
            const name = NAMES.find((n) => setting.includes(` = ${n}.`));
            const errors = await errorsOf([`${name} = {a: 1}`, setting, line]);
            expect(errors.map(({ row, text }) => [row, text])).toEqual([
                [3, `「${line}」はスモウルビーでは使えません。\n${hint}`],
            ]);
        });

        // The argument is not the variable of the script, and its items can be deleted
        test('an argument of the same name is told as before', async () => {
            const { target, runtime } = makeSpriteTarget();
            const converter = makeConverter(target, runtime, { version: '2' });
            converter.setTranslatorFunction(createIntl({ locale: 'ja', messages: ja }).formatMessage);
            const script = inFlag(['@h = {a: 1}', 'a = @h.keys', 'say(a.first)']);
            await converter.targetCodeToBlocks(target, `${script}\n\ndef foo(a)\n  a.pop\nend`);
            expect(converter.errors.map(({ text }) => text)).toEqual([expect.stringContaining('a.delete_at(-1)')]);
        });

        test.each([
            // Set to another thing too
            [['@a = @h.keys', '@a = "abc"', '@a.pop']],
            [['@a = @h.keys', '@a += 1', '@a.pop']],
            [['@a = @h.keys', '@a = @h.values', '@a.pop']],
            // Not a hash
            [['@a = @s.keys', '@a.pop']],
            [['@a = @h.keys', '@a.pup']],
        ])('%s is told as the wrong instruction', async (lines) => {
            const errors = await errorsOf(['@h = {a: 1}', '@s = "abc"', ...lines]);
            expect(errors[errors.length - 1].text).toContain('命令がまちがっています。');
        });
    });

    // `index` has a block for an array: only the symbol is wrong
    test.each(NAMES)('%s.index(:a) still tells to write `.to_s`', async (name) => {
        const [{ text }] = await errorsOf([`${name} = [1, 2]`, `say(${name}.index(:a))`]);
        expect(text).toContain(`${name}.index(:a.to_s)`);
    });

    test.each(['@h.keys', 'say(@h.keys.first)', 'say(@h.keys.join(","))'])('%s is still converted', async (line) => {
        expect(await errorsOf(['@h = {a: 1}', line])).toEqual([]);
    });

    // It was converted without an error, but `[0..1]` was dropped: only `@h.keys` came back (#5103)
    test.each(['@h.keys[0..1]', '@h.values[0..1]'])(
        '%s by itself is told as a value, like @s[0..1]',
        async (line) => {
            const errors = await errorsOf(['@h = {a: 1}', line]);
            expect(errors.map(({ row, text }) => [row, text])).toEqual([
                [2, expect.stringContaining(`「${line}」は値なので、それだけを命令として書くことはできません。`)],
            ]);
        },
    );

    describe('nil?', () => {
        test.each([
            'say(@s.nil?)',
            'say(1) if @s.nil?',
            'say(1) unless @s.nil?',
            'say(!@s.nil?)',
            'say(1) if @x && !@s.nil?',
            'wait until @s.nil?',
        ])('%s', async (line) => {
            const errors = await errorsOf(['@s = "ab"', line]);
            expect(errors.map(({ row, text }) => [row, text])).toEqual([
                [2, `「${line}」はスモウルビーでは使えません。\n${NIL_WITH('@s')}`],
            ]);
        });

        test('it is told in version 1 too', async () => {
            const [{ text }] = await errorsOf(['say($s.nil?)'], { version: '1' });
            expect(text).toContain(NIL_WITH('$s'));
        });
    });

    describe('when', () => {
        const ONE_VALUE =
            'when に書けるのは、数・文字列・変数・式を 1 つだけです。ほかの分け方をするときは、if と elsif を使います（例: if @s == 1 || @s == 2）。';

        test.each([
            ['when nil', NIL_WITH('@s')],
            ['when 1, 2', ONE_VALUE],
            ['when 1, nil', ONE_VALUE],
            ['when 1..2', ONE_VALUE],
            ['when (1..2)', ONE_VALUE],
            ['when :a, :b', ONE_VALUE],
            [
                'when [1]',
                '配列やハッシュは、まるごと比べられません。中身を 1 つずつ比べるか（例: @a[0] == 1、@h[:a] == 1）、空かどうかを調べます（例: @a.empty?、@h.empty?）。',
            ],
            ['when Integer', '比べられるのは、数・文字列・変数・式です（例: @x == 1）。'],
        ])('%s', async (line, hint) => {
            const errors = await errorsOf(['@s = 1', 'case @s', line, '  say(1)', 'end']);
            expect(errors.map(({ row, text }) => [row, text])).toEqual([
                [3, `「${line}」はスモウルビーでは使えません。\n${hint}`],
            ]);
        });
    });

    test('size in the head of a loop is quoted by itself', async () => {
        const [{ row, text }] = await errorsOf(['@a = [1, 2]', '@a.size.times do |i|', '  say(i)', 'end']);
        expect([row, text]).toEqual([
            2,
            '「@a.size」はスモウルビーでは使えません。\n代わりに @a.length と書きます。',
        ]);
    });

    // Nothing in the code tells what `@z` is: only a method that is right for every kind is told.
    test.each([
        ['say(@z.size)', '代わりに @z.length と書きます。'],
        ['say("abc".size)', '代わりに "abc".length と書きます。'],
        ['say(answer.size)', '代わりに answer.length と書きます。'],
        ['@z[0] += 1', '代わりに @z[0] = @z[0] + 1 と書きます。'],
        ['@z[:a] += 1', calcOfKey('@z[:a]', '+ 1')],
        ['@z.unshift(1)', '代わりに @z.insert(0, 1) と書きます。'],
    ])('%s of a name that is not set', async (line, hint) => {
        expect((await errorsOf([line])).map(({ text }) => text)).toEqual([
            `「${line}」はスモウルビーでは使えません。\n${hint}`,
        ]);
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
                ['case @s', 'when 1, 2', '  say(1)', 'end'],
                ['@h = {a: 1}', '@h.each do |k|', '  say(k)', 'end'],
                ['@a.each_with_index do |x, i|', '  say(x)', 'end'],
                ['@h = {a: 1}', '@a = @h.keys', '@a.pop'],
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
        ['@a = [1, 2]', '@a.sise'],
        ['@a = [1, 2]', '@a[0] += foo.bar'],
        ['@s = 1', 'foo.nil?'],
        // Not right in Ruby: a string has no `pop`, and its `count` needs what to count
        ['@s = "abc"', '@s.pop'],
        ['@s = "abc"', 'say(@s.count)'],
        ['@s = "abc"', 'say(@s.keys.size)'],
        ['@s = 1', 'say(true.size)'],
        // No block has the operator, so there is nothing to write instead
        ['@a = [1, 2]', '@a[0] **= 2'],
        ['@a = [1, 2]', '@a[0] ||= 2'],
    ])('after %s, a typing error (%s) still tells to check the spelling', async (setting, line) => {
        const [{ text }] = await errorsOf([setting, line]);
        expect(text).toContain('命令がまちがっています。\nつづりを確認するか');
    });

    // Ruby cannot run these either: a hash and an array have no `first=` and no `to_i=`.
    test.each([
        ['@h = {a: 1}', '@h.first += 1'],
        ['@h = {a: 1}', '@h.size += 1'],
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
            // What the errors of issue #4922 tell
            '@h[:n] = 1',
            '@h[:n] = @h[:n] + 2',
            '@h[:n] = 9 unless @h.key?(:n)',
            '@h[:m] = 9 unless @h.key?(:m)',
            '@r_hash_calc = @h[:n]',
            '@r_hash_default = @h[:m]',
            '@r_hash_length = @h.length',
            '@r_hash_any = !@h.empty?',
            '@h.values.each do |v|',
            '  @r_each_value = v',
            'end',
            '@b = [5, 6, 7]',
            '@b[0] = @b[0] - (1 - 3)',
            '@r_calc = @b[0]',
            '@r_length = @b.length',
            '@r_last = @b.last',
            '@b.delete_at(-1)',
            '@r_popped = @b.join(",")',
            '@r_first = @b.first',
            '@b.delete_at(0)',
            '@r_shifted = @b.join(",")',
            '@b.insert(0, "z")',
            '@b.push(8)',
            '@r_inserted = @b.join(",")',
            '@r_index = @b.index(8)',
            '@r_include = @b.include?(8)',
            '@r_array_any = !@b.empty?',
            '@r_sample = @b.include?(@b[rand(@b.length)])',
            '@r_with_index = ""',
            '@b.length.times do |i|',
            '  @r_with_index = @r_with_index + @b[i].to_s',
            'end',
            '@r_reverse = ""',
            '@b.reverse.each do |item|',
            '  @r_reverse = @r_reverse + item.to_s',
            'end',
            '@c = [1, 2, 3]',
            '@c[@c.length - 1] = @c[@c.length - 1] + 5',
            '@r_calc_from_end = @c.join(",")',
            '@r_from_end = @c[@c.length - 2]',
            '@c.push(:b.to_s)',
            '@r_symbol = @c.last',
            '@w = 2',
            'if @w == 1 || @w == 2',
            '  @r_when = "yes"',
            'end',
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
            hash_calc: '3',
            hash_default: '9',
            hash_length: '2',
            hash_any: 'true',
            each_value: '9',
            calc: '7',
            length: '3',
            last: '7',
            popped: '7,6',
            first: '7',
            shifted: '6',
            inserted: 'z,6,8',
            index: '2',
            include: 'true',
            array_any: 'true',
            sample: 'true',
            with_index: 'z68',
            reverse: '86z',
            calc_from_end: '1,2,8',
            from_end: '2',
            symbol: 'b',
            when: 'yes',
            s_empty: 'true',
            s_not_empty: 'false',
        });
    });
});
