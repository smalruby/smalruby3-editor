/* eslint-env jest */
// The runtime warnings of the Ruby mode, told with Ruby expressions (EPIC #2859).
import { createIntl } from 'react-intl';
import {
    describeRubyViolation,
    rubyExceptionOf,
    rubyRuntimeWarningText,
    rubyToI,
    rubyVariableName,
} from '../../../src/lib/ruby-runtime-warnings';
import en from '../../../src/locales/en';
import ja from '../../../src/locales/ja';
import jaHira from '../../../src/locales/ja-Hira';

const intlOf = (locale, messages) => createIntl({ locale, messages });
const enIntl = intlOf('en', en);
const jaIntl = intlOf('ja', ja);
const jaHiraIntl = intlOf('ja-Hira', jaHira);

// A block container like the one of a VM target.
const blocksOf = (blocks) => ({ getBlock: (id) => blocks[id] });

const stage = {
    isStage: true,
    variables: {
        g1: { id: 'g1', name: 'scores', type: 'list' },
    },
    comments: {},
};

// `@word[@i + 1]`, `"abc"[i]` and a local variable `s` (`_s_1_` with its marker).
const sprite = {
    isStage: false,
    variables: {
        v1: { id: 'v1', name: 'word', type: '' },
        v2: { id: 'v2', name: '_s_1_', type: '' },
        l1: { id: 'l1', name: 'items', type: 'list' },
        l2: { id: 'l2', name: 'a b', type: 'list' },
    },
    comments: {
        c1: { text: '@ruby:array:index' },
        c2: { text: '@ruby:lvar:s:1' },
        c3: { text: '@ruby:hash:get:sym' },
        c4: { text: 'the user comment\n@ruby:lvar:h:1,@ruby:hash:set:sym' },
    },
    blocks: blocksOf({
        letter: {
            id: 'letter',
            opcode: 'operator_letter_of',
            parent: null,
            inputs: { STRING: { block: 'var' }, LETTER: { block: 'plus' } },
        },
        var: {
            id: 'var',
            opcode: 'data_variable',
            parent: 'letter',
            fields: { VARIABLE: { id: 'v1', value: 'word' } },
        },
        plus: { id: 'plus', opcode: 'operator_add', parent: 'letter', comment: 'c1' },
        letter2: {
            id: 'letter2',
            opcode: 'operator_letter_of',
            parent: null,
            inputs: { STRING: { block: 'literal' } },
        },
        literal: { id: 'literal', opcode: 'text', parent: 'letter2', fields: { TEXT: { value: 'abc' } } },
        letter3: {
            id: 'letter3',
            opcode: 'operator_letter_of',
            parent: null,
            inputs: { STRING: { block: 'local' } },
        },
        local: {
            id: 'local',
            opcode: 'data_variable',
            parent: 'letter3',
            fields: { VARIABLE: { id: 'v2', value: '_s_1_' } },
        },
        letter4: {
            id: 'letter4',
            opcode: 'operator_letter_of',
            parent: null,
            inputs: { STRING: { block: 'quoted' } },
        },
        quoted: { id: 'quoted', opcode: 'text', parent: 'letter4', fields: { TEXT: { value: 'say "hi"' } } },
        item: {
            id: 'item',
            opcode: 'data_itemoflist',
            parent: null,
            fields: { LIST: { id: 'l1', value: 'items' } },
            inputs: { INDEX: { block: 'plus2' } },
        },
        plus2: { id: 'plus2', opcode: 'operator_add', parent: 'item', comment: 'c1' },
        // `@h[:x]` and `h[:x] = 1`: the lists of a hash.
        hashGet: {
            id: 'hashGet',
            opcode: 'data_itemoflist',
            parent: null,
            comment: 'c3',
            fields: { LIST: { id: 'l3', value: '_hash_h_values_' } },
        },
        hashSet: {
            id: 'hashSet',
            opcode: 'data_deleteoflist',
            parent: null,
            comment: 'c4',
            fields: { LIST: { id: 'l4', value: '__hash_h_values__1_' } },
        },
    }),
};

const targets = { target: sprite, stage };

const listEvent = (operation, index, length, name = 'items') => ({
    checkId: 'C1',
    message: 'indexOutOfRange',
    opcode: 'data_itemoflist',
    blockId: 'item',
    values: { kind: 'list', operation, index, length, name },
});

const text = (event, intl = enIntl) => rubyRuntimeWarningText(describeRubyViolation(event, targets), intl);

describe('rubyVariableName', () => {
    test('writes a variable or a list as the Ruby tab does', () => {
        expect(rubyVariableName(targets, { id: 'v1', type: '' })).toBe('@word');
        expect(rubyVariableName(targets, { name: 'items', type: 'list' })).toBe('@items');
        expect(rubyVariableName(targets, { name: 'scores', type: 'list' })).toBe('$scores');
        expect(rubyVariableName(targets, { name: 'a b', type: 'list' })).toBe('@a_b');
        expect(rubyVariableName(targets, { id: 'v2', type: '' })).toBe('s');
    });
});

describe('describeRubyViolation (C1)', () => {
    test('counts the index from 0 and tells that Ruby gives nil', () => {
        expect(text(listEvent('read', 6, 3))).toBe(
            '@items[5]: the index 5 is out of range. @items has 3 items, so the index goes from 0 to 2. ' +
                'It goes on with an empty value. In Ruby, it is nil.',
        );
        expect(text(listEvent('read', 6, 3), jaIntl)).toBe(
            '@items[5]: 添字 5 は範囲の外です。@items は要素が 3 個なので、添字は 0 から 2 までです。' +
                '空の値として続けます。Ruby では nil になります。',
        );
    });

    test('tells that Ruby counts a negative index from the end', () => {
        expect(text(listEvent('read', 0, 3))).toBe(
            '@items[-1]: the index -1 is out of range. @items has 3 items, so the index goes from 0 to 2. ' +
                'It goes on with an empty value. In Ruby, a negative index counts from the end ' +
                '(@items[-1] is the last item), but Smalruby does not count from the end.',
        );
        expect(text(listEvent('read', 0, 3), jaIntl)).toContain(
            'Ruby では負の添字は後ろから数えます（@items[-1] は最後の要素）が、スモウルビーでは後ろから数えません。',
        );
    });

    // `a[-4] = x` of 3 items stops in Ruby as well: it is not "counted from the end".
    test('tells that Ruby stops when it replaces or inserts below the start of an array', () => {
        expect(text(listEvent('replace', -3, 3))).toBe(
            '@items[-4]: the index -4 is out of range. @items has 3 items, so the index goes from 0 to 2. ' +
                'It goes on without doing anything. In Ruby, it stops with an IndexError.',
        );
        expect(text({ ...listEvent('insert', -4, 3), opcode: 'data_insertatlist' }, jaHiraIntl)).toMatch(
            /Ruby では IndexError で とまります。$/,
        );
        // Within the array from the end, Ruby goes on: the note of counting from the end stays.
        expect(text(listEvent('replace', -2, 3), jaIntl)).toContain('後ろから数えます');
    });

    test('tells that Ruby makes the array longer when it replaces or inserts out of range', () => {
        expect(text(listEvent('replace', 6, 3))).toMatch(
            /It goes on without doing anything\. In Ruby, the array grows/,
        );
        expect(text(listEvent('insert', 6, 3))).toMatch(/goes from 0 to 3\./);
        expect(text(listEvent('delete', 6, 3))).toMatch(/without doing anything\.$/);
    });

    test('writes a list of the stage with $', () => {
        expect(text(listEvent('read', 4, 2, 'scores'))).toMatch(/^\$scores\[3\]: /);
    });

    test('writes the string of a "letter of" block as the program does', () => {
        const event = (blockId, index) => ({
            checkId: 'C1',
            message: 'indexOutOfRange',
            blockId,
            values: { kind: 'string', operation: 'read', index, length: 3 },
        });
        expect(text(event('letter', 6))).toBe(
            '@word[5]: the index 5 is out of range. @word has 3 characters, so the index goes from 0 to 2. ' +
                'It goes on with an empty character. In Ruby, it is nil.',
        );
        expect(text(event('letter2', 0))).toMatch(/^"abc"\[-1\]: .*\("abc"\[-1\] is the last character\)/);
        expect(text(event('letter3', 4))).toMatch(/^s\[3\]: /);
        // The text is written as the Ruby tab writes it, with its quotes escaped.
        expect(text(event('letter4', 9))).toMatch(/^"say \\"hi\\""\[8\]: /);
        expect(text(event('unknown', 4))).toMatch(/^the string\[3\]: /);
    });

    test('leaves a decimal index below 0 to C2, as Ruby does not count it from the end', () => {
        expect(text(listEvent('read', 0.5, 3))).toMatch(/It goes on with an empty value\.$/);
    });

    test('says no index can be used for an empty array', () => {
        expect(text(listEvent('read', 1, 0))).toMatch(/@items has 0 items, so no index can be used\./);
    });
});

describe('describeRubyViolation (C2)', () => {
    const event = (index, used, kind = 'list') => ({
        checkId: 'C2',
        message: 'indexNotInteger',
        blockId: kind === 'list' ? 'item' : 'letter2',
        values: { kind, operation: 'read', index, used, name: 'items' },
    });

    test('tells an index that is not an integer, counted from 0', () => {
        expect(text(event(2.5, 2))).toBe(
            '@items[1.5]: the index 1.5 is not an integer. It goes on with the index 1, rounded down.',
        );
    });

    test('tells that Ruby stops when the index of an array is a string', () => {
        expect(text(event('x', 0))).toBe(
            '@items["x"]: the index "x" is not a number. It is read as 0, and it goes on with the index -1. ' +
                'In Ruby, it stops with a TypeError.',
        );
        // `"abc"["x"]` is a search in Ruby, not an error.
        expect(text(event('x', 0, 'string'))).not.toMatch(/TypeError/);
    });

    test('tells that Ruby rounds a decimal index below 0 toward 0', () => {
        expect(text(event(0.5, 0))).toBe(
            '@items[-0.5]: the index -0.5 is not an integer. It goes on with the index -1, rounded down. ' +
                'In Ruby, a decimal index is rounded toward 0, so it is @items[0].',
        );
        expect(text(event(-0.5, -1), jaIntl)).toBe(
            '@items[-1.5]: 添字 -1.5 は整数ではありません。小数点より下を切り捨てて、添字 -2 として続けます。' +
                'Ruby では小数の添字は 0 のほうへ切り捨てるので、@items[-1] になります。',
        );
        // Above 0, Ruby rounds down as well.
        expect(text(event(2.5, 2))).not.toMatch(/In Ruby/);
    });

    test('tells a text index the "+ 1" block got as the index of the array (from C4)', () => {
        const described = describeRubyViolation(
            {
                checkId: 'C4',
                message: 'textInCalculation',
                blockId: 'plus2',
                values: { operation: 'add', left: 'x', right: 1, notNumber: ['left'], result: '1' },
            },
            targets,
        );
        expect(described.checkId).toBe('C2');
        expect(rubyRuntimeWarningText(described, enIntl)).toMatch(/^@items\["x"\]: the index "x" is not a number/);
    });
});

describe('describeRubyViolation (Ruby v1)', () => {
    const v1 = { ...targets, version: '1' };
    const v1Text = (event, intl = enIntl) => rubyRuntimeWarningText(describeRubyViolation(event, v1), intl);

    test('counts the index of an array from 1 and writes it as list("@items")', () => {
        expect(v1Text(listEvent('read', 6, 3))).toBe(
            'list("@items")[6]: the index 6 is out of range. list("@items") has 3 items, ' +
                'so the index goes from 1 to 3. It goes on with an empty value. In Ruby, it is nil.',
        );
        expect(v1Text(listEvent('read', 6, 3), jaIntl)).toBe(
            'list("@items")[6]: 添字 6 は範囲の外です。list("@items") は要素が 3 個なので、添字は 1 から 3 までです。' +
                '空の値として続けます。Ruby では nil になります。',
        );
        expect(v1Text(listEvent('read', 6, 3), jaHiraIntl)).toMatch(/そえじは 1 から 3 までです。/);
        expect(v1Text(listEvent('insert', 6, 3))).toMatch(/goes from 1 to 4\./);
    });

    test('writes a list of the stage as list("$scores")', () => {
        expect(v1Text(listEvent('read', 4, 2, 'scores'))).toMatch(/^list\("\$scores"\)\[4\]: /);
    });

    test('tells a negative index of an array from 1, with the note of Ruby', () => {
        expect(v1Text(listEvent('read', 0, 3))).toMatch(/^list\("@items"\)\[0\]: .* In Ruby, it is nil\.$/);
        expect(v1Text(listEvent('read', -1, 3))).toMatch(/\(list\("@items"\)\[-1\] is the last item\)/);
    });

    test('tells an index of an array that is not an integer, counted from 1', () => {
        const event = {
            checkId: 'C2',
            message: 'indexNotInteger',
            blockId: 'item',
            values: { kind: 'list', operation: 'read', index: 2.5, used: 2, name: 'items' },
        };
        expect(v1Text(event)).toBe(
            'list("@items")[2.5]: the index 2.5 is not an integer. It goes on with the index 2, rounded down.',
        );
    });

    test('writes the array of the limit of items as list("@items")', () => {
        const event = {
            checkId: 'C8',
            message: 'listLimit',
            blockId: 'item',
            values: { operation: 'add', length: 200000, limit: 200000, name: 'items' },
        };
        expect(v1Text(event)).toMatch(/^list\("@items"\): /);
    });

    test('keeps the index of a string from 0, as the "letter of" block of v1 writes "abc"[i]', () => {
        const event = {
            checkId: 'C1',
            message: 'indexOutOfRange',
            blockId: 'letter',
            values: { kind: 'string', operation: 'read', index: 6, length: 3 },
        };
        expect(v1Text(event)).toMatch(/^@word\[5\]: .*goes from 0 to 2\./);
    });

    test('writes v2 when no version is given', () => {
        expect(text(listEvent('read', 6, 3))).toMatch(/^@items\[5\]: /);
        expect(
            rubyRuntimeWarningText(
                describeRubyViolation(listEvent('read', 6, 3), { ...targets, version: '2' }),
                enIntl,
            ),
        ).toMatch(/^@items\[5\]: /);
    });
});

describe('describeRubyViolation (C8)', () => {
    test('tells the limit of an array and that Ruby has none', () => {
        const event = {
            checkId: 'C8',
            message: 'listLimit',
            blockId: 'add',
            values: { operation: 'add', length: 200000, limit: 200000, name: 'items' },
        };
        expect(text(event)).toBe(
            '@items: an array can have up to 200000 items. @items already has 200000 items, ' +
                'so it goes on without adding. In Ruby, an array has no such limit.',
        );
    });
});

describe('describeRubyViolation (C3, C4)', () => {
    test('writes a division by 0 in Ruby and tells ZeroDivisionError', () => {
        const event = (operation, result) => ({
            checkId: 'C3',
            message: 'divisionByZero',
            blockId: 'div',
            values: { operation, left: '7', right: 0, result },
        });
        expect(text(event('divide', 'Infinity'))).toBe(
            '7 / 0: it cannot divide by 0. It goes on with Infinity as the result. ' +
                'In Ruby, / of an integer by 0 stops with ZeroDivisionError.',
        );
        expect(text(event('mod', 'NaN'), jaIntl)).toBe(
            '7 % 0: 0 で割った余りは求められません。結果を NaN として続けます。' +
                'Ruby では、整数を 0 で割った余り（%）と ZeroDivisionError で止まります。',
        );
    });

    test('tells that Ruby divides a decimal by 0 the same, not that it cannot divide (issue #4105)', () => {
        const event = (left, right, operation = 'divide', result = 'Infinity') => ({
            checkId: 'C3',
            message: 'divisionByZero',
            blockId: 'div',
            values: { operation, left, right, result },
        });
        // `7.5 / 0` and `7 / 0.0` are Infinity in Ruby too, `7.5 % 0` NaN: Ruby does not stop.
        expect(text(event('7.5', 0))).toBe(
            '7.5 / 0: it divided by 0, so the result is Infinity. In Ruby as well, / by 0 gives Infinity when a decimal is in it.',
        );
        expect(text(event('7.5', 0), jaIntl)).toBe(
            '7.5 / 0: 0 で割ったので、結果は Infinity です。Ruby でも、小数が入っていれば、0 で割る（/）と Infinity になります。',
        );
        expect(text(event(7, '0.0'), jaIntl)).toBe(
            '7 / 0.0: 0 で割ったので、結果は Infinity です。Ruby でも、小数が入っていれば、0 で割る（/）と Infinity になります。',
        );
        expect(text(event('-7.5', 0, 'divide', '-Infinity'), jaIntl)).toMatch(
            /結果は -Infinity です。.*と -Infinity になります。$/,
        );
        expect(text(event('7.5', 0, 'mod', 'NaN'), jaIntl)).toBe(
            '7.5 % 0: 0 で割った余りは NaN です。Ruby でも、小数が入っていれば、0 で割った余り（%）は NaN になります。',
        );
        expect(text(event('7.5', 0), jaHiraIntl)).toBe(
            '7.5 / 0: 0 で わったので、けっかは Infinity です。Ruby でも、しょうすうが はいって いれば、0 で わる（/）と Infinity に なります。',
        );
        for (const words of [text(event('7.5', 0)), text(event('7.5', 0), jaIntl)]) {
            expect(words).not.toMatch(/cannot|できません|ZeroDivisionError/);
        }
        expect(text(event(7, '0'))).toMatch(/ZeroDivisionError/);
        // Not a number: Ruby does not divide it as a decimal, so no word of Infinity.
        expect(text(event('abc', 0, 'divide', 'NaN'))).not.toMatch(/as well|Infinity/);
    });

    // `@inf = 7.5 / 0` then `@inf / 0`: Float::INFINITY / 0 of Ruby is Infinity and goes on (issue #4174).
    test('tells Infinity, -Infinity and NaN divided by 0 as a decimal, not that it cannot divide', () => {
        const event = (left, operation = 'divide', result = String(left)) => ({
            checkId: 'C3',
            message: 'divisionByZero',
            blockId: 'div',
            values: { operation, left, right: 0, result },
        });
        expect(text(event(Infinity), jaIntl)).toBe(
            'Infinity / 0: 0 で割ったので、結果は Infinity です。Ruby でも、小数が入っていれば、0 で割る（/）と Infinity になります。',
        );
        expect(text(event(Infinity))).toBe(
            'Infinity / 0: it divided by 0, so the result is Infinity. In Ruby as well, / by 0 gives Infinity when a decimal is in it.',
        );
        expect(text(event(Infinity), jaHiraIntl)).toBe(
            'Infinity / 0: 0 で わったので、けっかは Infinity です。Ruby でも、しょうすうが はいって いれば、0 で わる（/）と Infinity に なります。',
        );
        expect(text(event(-Infinity), jaIntl)).toMatch(/^-Infinity \/ 0: 0 で割ったので、結果は -Infinity です。/);
        expect(text(event(NaN), jaIntl)).toMatch(/^NaN \/ 0: 0 で割ったので、結果は NaN です。Ruby でも、/);
        expect(text(event(Infinity, 'mod', 'NaN'), jaIntl)).toBe(
            'Infinity % 0: 0 で割った余りは NaN です。Ruby でも、小数が入っていれば、0 で割った余り（%）は NaN になります。',
        );
        // The stop mode on: Ruby goes on, so the warning says it stopped only for the stop mode.
        const stopped = rubyRuntimeWarningText(describeRubyViolation(event(Infinity), targets), jaIntl, {
            stopped: true,
        });
        expect(stopped).toBe(
            'Infinity / 0: 0 で割ったので、結果は Infinity です。ここで止めました。' +
                '止めたのはルビーのタブで実行したからで、Ruby ではここで止まりません。' +
                'Ruby でも、小数が入っていれば、0 で割る（/）と Infinity になります。',
        );
        for (const left of [Infinity, -Infinity, NaN]) {
            for (const intl of [enIntl, jaIntl, jaHiraIntl]) {
                expect(text(event(left), intl)).not.toMatch(/cannot|できません|できない|ZeroDivisionError/);
            }
        }
    });

    // `@q = 1e400` keeps the text "Infinity" in the block and the variable, and the Ruby tab writes it as
    // `Float::INFINITY`: it is a Float of Ruby, not a string (issues #4708, #4718).
    test('tells the text of Infinity (1e400) divided by 0 as a decimal, not as a string', () => {
        const event = (left, operation = 'divide', result = left) => ({
            checkId: 'C3',
            message: 'divisionByZero',
            blockId: 'div',
            values: { operation, left, right: '0', result },
        });
        for (const operation of ['divide', 'mod']) {
            for (const [left, number] of [
                ['Infinity', Infinity],
                ['-Infinity', -Infinity],
            ]) {
                const result = operation === 'mod' ? 'NaN' : left;
                const described = describeRubyViolation(event(left, operation, result), targets);
                expect(described.rubyStops).toBe(false);
                expect(rubyExceptionOf(described)).toEqual({ name: 'RuntimeError', message: null });
                for (const intl of [enIntl, jaIntl, jaHiraIntl]) {
                    expect(text(event(left, operation, result), intl)).toBe(
                        text(event(number, operation, result), intl),
                    );
                }
            }
        }
        expect(text(event('Infinity'), jaIntl)).toBe(
            'Infinity / 0: 0 で割ったので、結果は Infinity です。Ruby でも、小数が入っていれば、0 で割る（/）と Infinity になります。',
        );
        // Other texts are strings of Ruby, as before.
        for (const left of ['abc', 'infinity', 'NaN', '']) {
            expect(describeRubyViolation(event(left), targets).note.message.id).toBe(
                'gui.rubyRuntimeWarning.rubyNoMethodError',
            );
        }
    });

    // `"abc" / 0` of Ruby is NoMethodError (a string has no /), `7 / "abc"` TypeError (issue #4129).
    test('tells that Ruby stops where a side of a division by 0 is not a number', () => {
        const event = (left, right, operation = 'divide', result = 'NaN') => ({
            checkId: 'C3',
            message: 'divisionByZero',
            blockId: 'div',
            values: { operation, left, right, result },
        });
        const stopped = (e, intl = jaIntl) =>
            rubyRuntimeWarningText(describeRubyViolation(e, targets), intl, { stopped: true });
        expect(stopped(event('abc', 0))).toBe(
            '"abc" / 0: 0 で割ることはできません。ここで止めました。' +
                'Ruby では文字列に / は無く、NoMethodError で止まります。',
        );
        expect(stopped(event('abc', 0), enIntl)).not.toMatch(/it was run on the Ruby tab/);
        expect(stopped(event(7, 'abc', 'divide', 'Infinity'))).toBe(
            '7 / "abc": 0 で割ることはできません。ここで止めました。' +
                'Ruby では文字列を数として読みません。.to_i や .to_f で数にしてから計算します。',
        );
        expect(stopped(event('7.5', 'abc', 'mod'))).not.toContain('ルビーのタブで実行したから');
        expect(describeRubyViolation(event('abc', 0), targets).rubyStops).toBe(true);
        // `"abc" % 0` of Ruby is format: it gives "abc" and goes on.
        const format = describeRubyViolation(event('abc', 0, 'mod'), targets);
        expect(format.rubyStops).toBe(false);
        expect(stopped(event('abc', 0, 'mod'))).toContain('Ruby ではここで止まりません。');
        expect(stopped(event('abc', 0, 'mod'))).not.toMatch(/Ruby でも|ZeroDivisionError/);
        // `"50%" % 0` of Ruby stops (ArgumentError) but `"%d" % 0` is "0": say neither, as C4 does (issue #4709).
        for (const intl of [jaIntl, enIntl]) {
            const words = stopped(event('50%', 0, 'mod'), intl);
            expect(words).not.toMatch(/Ruby ではここで止まりません|Ruby does not stop here|Error/);
        }
        expect(stopped(event('50%', 0, 'mod'))).toContain('0 で割った余りは求められません。ここで止めました。');
        // A number the block got is a Float of Ruby, not a string: `Float::INFINITY / 0` goes on.
        for (const left of [Infinity, NaN]) {
            const described = describeRubyViolation(event(left, 0), targets);
            expect(described.notNumber).toBeNull();
            expect(described.rubyStops).toBe(false);
            expect(stopped(event(left, 0))).not.toContain('NoMethodError');
        }
    });

    // `true / 0` of Ruby is NoMethodError (true has no /), `7 / false` TypeError (issue #4175).
    test('tells that Ruby stops where a side of a division by 0 is true or false', () => {
        const event = (left, right, operation = 'divide', result = 'Infinity') => ({
            checkId: 'C3',
            message: 'divisionByZero',
            blockId: 'div',
            values: { operation, left, right, result },
        });
        const words = (e, intl = jaIntl, stopped = true) =>
            rubyRuntimeWarningText(describeRubyViolation(e, targets), intl, { stopped });
        expect(words(event(true, 0))).toBe(
            'true / 0: 0 で割ることはできません。ここで止めました。' +
                'Ruby では true に / は無く、NoMethodError で止まります。',
        );
        expect(words(event(true, 0), enIntl)).toBe(
            'true / 0: it cannot divide by 0. It stopped here. ' +
                'In Ruby, true has no /, and it stops with NoMethodError.',
        );
        expect(words(event(true, 0), jaHiraIntl)).toContain(
            'Ruby では true に / は なく、NoMethodError で とまります。',
        );
        // `true % 0` of Ruby is NoMethodError as well: true is not a string, which has % as format.
        expect(words(event(true, 0, 'mod', 'NaN'))).toContain(
            'Ruby では true に % は無く、NoMethodError で止まります。',
        );
        expect(words(event(false, 0, 'divide', 'NaN'))).toContain('Ruby では false に / は無く');
        // Off: the same word of how Ruby does it.
        expect(words(event(true, 0), jaIntl, false)).toContain(
            'Ruby では true に / は無く、NoMethodError で止まります。',
        );
        expect(words(event(7, false))).toBe(
            '7 / false: 0 で割ることはできません。ここで止めました。' +
                'Ruby では数を false で割れず、TypeError で止まります。',
        );
        expect(words(event(7, false), enIntl)).toContain(
            'In Ruby, a number is not divided by false, and it stops with TypeError.',
        );
        expect(words(event(7, false), jaHiraIntl)).toContain(
            'Ruby では かずを false で われず、TypeError で とまります。',
        );
        for (const e of [event(true, 0), event(true, 0, 'mod', 'NaN'), event(7, false), event('7.5', false, 'mod')]) {
            expect(describeRubyViolation(e, targets).rubyStops).toBe(true);
            expect(words(e)).not.toContain('ルビーのタブで実行したから');
            expect(words(e)).not.toMatch(/Ruby でも|ZeroDivisionError/);
        }
        // A string on the left is told first: `"abc" / false` has no / either.
        expect(words(event('abc', false, 'divide', 'NaN'))).toContain('Ruby では文字列に / は無く');
    });

    // `(7.5 / 0) / 0` of Ruby is Infinity: a number Infinity or NaN is a Float, divided as a decimal (issue #4175).
    test('tells a division by 0 of Infinity and NaN as a decimal', () => {
        const event = (left, operation = 'divide', result = 'Infinity') => ({
            checkId: 'C3',
            message: 'divisionByZero',
            blockId: 'div',
            values: { operation, left, right: 0, result },
        });
        const words = (e, intl = jaIntl, stopped = true) =>
            rubyRuntimeWarningText(describeRubyViolation(e, targets), intl, { stopped });
        expect(words(event(Infinity))).toBe(
            'Infinity / 0: 0 で割ったので、結果は Infinity です。ここで止めました。' +
                '止めたのはルビーのタブで実行したからで、Ruby ではここで止まりません。' +
                'Ruby でも、小数が入っていれば、0 で割る（/）と Infinity になります。',
        );
        expect(words(event(Infinity), jaIntl, false)).not.toContain('できません');
        expect(words(event(Infinity, 'mod', 'NaN'))).toContain('0 で割った余り（%）は NaN になります。');
        expect(words(event(-Infinity, 'divide', '-Infinity'))).toContain('結果は -Infinity です。');
        expect(words(event(NaN, 'divide', 'NaN'), enIntl)).toContain('it divided by 0, so the result is NaN.');
    });

    test('tells a calculation with a string and how to make it a number in Ruby', () => {
        const event = {
            checkId: 'C4',
            message: 'textInCalculation',
            blockId: 'minus',
            values: { operation: 'subtract', left: 'abc', right: '1', notNumber: ['left'], result: '-1' },
        };
        expect(text(event)).toBe(
            '"abc" - 1: "abc" is not a number. It goes on, calculating with 0. ' +
                'In Ruby, a string has no -, and it stops with NoMethodError. ' +
                'To calculate, make it a number with .to_i or .to_f.',
        );
    });

    // Ruby does not do the same for each operator and side (issue #4709): a string has no `-` and `/`, but
    // `*` repeats it, `%` is format and `+` joins two strings.
    describe('tells what Ruby does by the operator and the side of the string', () => {
        const calculation = (operation, left, right, notNumber) => ({
            checkId: 'C4',
            message: 'textInCalculation',
            blockId: 'calculation',
            values: { operation, left, right, notNumber, result: '0' },
        });
        const stopped = (event, intl = jaIntl) =>
            rubyRuntimeWarningText(describeRubyViolation(event, targets), intl, { stopped: true });
        const exceptionOf = (event) => rubyExceptionOf(describeRubyViolation(event, targets));
        const GOES_ON = '止めたのはルビーのタブで実行したからで、Ruby ではここで止まりません。';

        test.each([
            ['subtract', '-'],
            ['divide', '/'],
        ])('a string on the left of %s is NoMethodError', (operation, operator) => {
            for (const [right, notNumber] of [
                ['2', ['left']],
                ['x', ['left', 'right']],
            ]) {
                const event = calculation(operation, 'abc', right, notNumber);
                expect(stopped(event)).toMatch(
                    /ここで止めました。Ruby では文字列に . は無く、NoMethodError で止まります。/,
                );
                expect(stopped(event)).toContain('.to_i や .to_f で数にします。');
                expect(stopped(event)).not.toContain(GOES_ON);
                expect(exceptionOf(event)).toEqual({
                    name: 'NoMethodError',
                    message: `undefined method '${operator}' for an instance of String`,
                });
            }
        });

        test.each([
            ['add', '1', 'Integer'],
            ['subtract', '1', 'Integer'],
            ['multiply', '2', 'Integer'],
            ['divide', '7.5', 'Float'],
            ['mod', '2', 'Integer'],
            ['multiply', Infinity, 'Float'],
        ])('a string on the right of %s of the number %s is TypeError', (operation, left, kind) => {
            const event = calculation(operation, left, 'abc', ['right']);
            expect(stopped(event)).toContain('ここで止めました。Ruby では文字列を数として読みません。');
            expect(stopped(event)).not.toContain(GOES_ON);
            expect(exceptionOf(event)).toEqual({
                name: 'TypeError',
                message: `String can't be coerced into ${kind}`,
            });
        });

        test.each([
            ['add', 'abc', '1', ['left'], 'no implicit conversion of Integer into String'],
            ['add', 'abc', '1.5', ['left'], 'no implicit conversion of Float into String'],
            ['add', 'abc', true, ['left'], 'no implicit conversion of true into String'],
            ['multiply', 'abc', 'x', ['left', 'right'], 'no implicit conversion of String into Integer'],
            ['multiply', 'abc', true, ['left'], 'no implicit conversion of true into Integer'],
        ])('%s of the string %s and %s is TypeError', (operation, left, right, notNumber, message) => {
            const event = calculation(operation, left, right, notNumber);
            expect(stopped(event)).toContain('ここで止めました。Ruby では文字列を数として読みません。');
            expect(stopped(event)).not.toContain(GOES_ON);
            expect(exceptionOf(event)).toEqual({ name: 'TypeError', message });
        });

        test.each([
            ['multiply', 'abc', '2', ['left'], '* は文字列をくり返すので、"abcabc" になります。'],
            ['multiply', 'abc', '2.9', ['left'], '* は文字列をくり返すので、"abcabc" になります。'],
            ['multiply', 'abc', 0, ['left'], '* は文字列をくり返すので、"" になります。'],
            ['multiply', 'abc', '-0.5', ['left'], '* は文字列をくり返すので、"" になります。'],
            ['multiply', '', '1000000000000', ['left'], '* は文字列をくり返すので、"" になります。'],
            ['mod', 'abc', '2', ['left'], '% は文字列に値をはめこむので、"abc" になります。'],
            ['mod', 'abc', 'x', ['left', 'right'], '% は文字列に値をはめこむので、"abc" になります。'],
            ['add', 'abc', 'x', ['left', 'right'], '+ は文字列をつなぐので、"abcx" になります。'],
        ])('%s of the string "%s" and %s goes on in Ruby', (operation, left, right, notNumber, words) => {
            const event = calculation(operation, left, right, notNumber);
            expect(stopped(event)).toContain(`ここで止めました。${GOES_ON}Ruby では文字列の ${words}`);
            expect(stopped(event)).not.toMatch(/Error/);
            expect(exceptionOf(event)).toEqual({ name: 'RuntimeError', message: null });
        });

        test('the result of a long repeat is cut', () => {
            const event = calculation('multiply', 'abc', '1000000000000', ['left']);
            const words = stopped(event);
            expect(words).toContain('"abcabcabc');
            expect(words).toContain('…');
            expect(words.length).toBeLessThan(250);
        });

        test('a long result is not cut in the middle of an emoji', () => {
            // The 30th character of the string is the first half of the emoji.
            const words = stopped(calculation('multiply', 'ab😀', '20', ['left']));
            expect(words).toContain('😀ab…"');
            const half = stopped(calculation('add', `${'a'.repeat(29)}😀`, 'x', ['left', 'right']));
            expect(half).toContain(`"${'a'.repeat(29)}…"`);
        });

        test('a string is not repeated a negative or endless number of times', () => {
            const negative = calculation('multiply', 'abc', '-1', ['left']);
            expect(stopped(negative)).toContain(
                'ここで止めました。Ruby では文字列を -1 回くり返せず、ArgumentError で止まります。',
            );
            expect(stopped(negative)).not.toContain(GOES_ON);
            expect(exceptionOf(negative)).toEqual({ name: 'ArgumentError', message: 'negative argument' });
            const endless = calculation('multiply', 'abc', Infinity, ['left']);
            expect(stopped(endless)).toContain('FloatDomainError で止まります。');
            expect(exceptionOf(endless)).toEqual({ name: 'FloatDomainError', message: 'Infinity' });
        });

        // `"%d" % 2` is "2" but `"50%" % 2` stops with ArgumentError: say neither.
        test('a string with % in it does not say whether Ruby stops', () => {
            const event = calculation('mod', '50%', '2', ['left']);
            expect(stopped(event)).toContain('ここで止めました。Ruby では文字列の % は文字列に値をはめこみます。');
            expect(stopped(event)).not.toContain(GOES_ON);
            expect(exceptionOf(event)).toEqual({ name: 'RuntimeError', message: null });
        });

        test('says the same in English and in hiragana', () => {
            const event = calculation('multiply', 'abc', '2', ['left']);
            expect(stopped(event, enIntl)).toBe(
                '"abc" * 2: "abc" is not a number. It stopped here. ' +
                    'It stopped because it was run on the Ruby tab: Ruby does not stop here. ' +
                    'In Ruby, * repeats a string, so it is "abcabc". ' +
                    'To calculate, make it a number with .to_i or .to_f.',
            );
            expect(stopped(event, jaHiraIntl)).toContain('Ruby では ここで とまりません。');
            expect(stopped(event, jaHiraIntl)).toContain('* は もじれつを くりかえすので、"abcabc" に なります。');
        });
    });
});

describe('describeRubyViolation (C5)', () => {
    const event = (source, value) => ({
        checkId: 'C5',
        message: 'textToInteger',
        blockId: 'floor',
        values: { source, value, result: '0' },
    });

    test('tells that .to_i of Ruby reads the digits at the start', () => {
        expect(text(event('to_i', '12abc'))).toBe(
            '"12abc".to_i: "12abc" is not a number. It goes on with 0. ' +
                'In Ruby, it reads the digits at the start and gives 12.',
        );
        expect(text(event('to_i', '12abc'), jaIntl)).toBe(
            '"12abc".to_i: "12abc" は数ではありません。0 として続けます。Ruby では先頭の数字を読んで 12 になります。',
        );
    });

    test('adds nothing when Ruby gives 0 as well', () => {
        expect(text(event('to_i', 'abc'))).toBe('"abc".to_i: "abc" is not a number. It goes on with 0.');
        expect(text(event('input', 'abc'))).toBe(
            'console.gets.to_i: the answer "abc" cannot be read as an integer. It goes on with 0.',
        );
    });

    test('tells that a string of Ruby has no floor', () => {
        expect(text(event('floor', 'abc'))).toBe(
            '"abc".floor: "abc" is not a number. It goes on with 0. ' +
                'In Ruby, a string has no floor, and it stops with NoMethodError.',
        );
    });
});

describe('rubyToI', () => {
    test('reads the digits at the start as Ruby does', () => {
        expect(rubyToI('12abc')).toBe(12);
        expect(rubyToI(' -3x')).toBe(-3);
        expect(rubyToI('1_000')).toBe(1000);
        expect(rubyToI('abc')).toBe(0);
        expect(rubyToI('')).toBe(0);
    });
});

describe('describeRubyViolation (C6, C7)', () => {
    test('writes Math.sqrt and tells Math::DomainError', () => {
        const event = {
            checkId: 'C6',
            message: 'sqrtOfNegative',
            blockId: 'sqrt',
            values: { value: -4, result: 'NaN' },
        };
        expect(text(event)).toBe(
            'Math.sqrt(-4): the square root of the negative number -4 cannot be found. It goes on with NaN. ' +
                'In Ruby, it stops with Math::DomainError.',
        );
    });

    test('writes rand(n) and tells what Ruby gives', () => {
        const event = (n, to) => ({ checkId: 'C7', message: 'randomBelowOne', blockId: 'rand', values: { n, to } });
        expect(text(event(0, -1))).toBe(
            'rand(0): in Smalruby, the n of rand(n) must be an integer of 1 or more. As n is 0, it goes on with -1 or 0. ' +
                'In Ruby, rand(0) gives a decimal from 0 up to 1.',
        );
        // The words tell what it gives, not "a random number from 0 to -1" (Issue #4048).
        expect(text(event(0, -1), jaIntl)).toBe(
            'rand(0): スモウルビーでは rand(n) の n は 1 以上の整数にします。n が 0 なので、-1 か 0 のどちらかにして続けます。' +
                'Ruby では rand(0) は 0 以上 1 未満の小数になります。',
        );
        expect(text(event(-5, -6), jaIntl)).toMatch(/n が -5 なので、-6 から 0 までのどれかの整数にして続けます。/);
        expect(text(event(0.3, -0.7), jaIntl)).toMatch(/n が 0\.3 なので、-0\.7 から 0 までの小数にして続けます。/);
        expect(text(event(-5, -6))).toMatch(/As n is -5, it goes on with an integer from -6 to 0\./);
        expect(text(event(0.3, -0.7))).toMatch(/As n is 0\.3, it goes on with a decimal from -0\.7 to 0\./);
        // n of 1 or more that is not an integer: the block picks a decimal, Ruby the integer part (#4131).
        expect(text(event(1.5, 0.5), jaIntl)).toBe(
            'rand(1.5): スモウルビーでは rand(n) の n は 1 以上の整数にします。n が 1.5 なので、0 から 0.5 までの小数にして続けます。' +
                'Ruby では rand(1.5) は 0 になります。',
        );
        expect(text(event(2.5, 1.5), jaIntl)).toBe(
            'rand(2.5): スモウルビーでは rand(n) の n は 1 以上の整数にします。n が 2.5 なので、0 から 1.5 までの小数にして続けます。' +
                'Ruby では rand(2.5) は 0 か 1 の整数になります。',
        );
        expect(text(event(3.5, 2.5), jaIntl)).toMatch(
            /0 から 2\.5 までの小数にして続けます。Ruby では rand\(3\.5\) は 0 から 2 までの整数になります。$/,
        );
        expect(text(event(1.5, 0.5))).toBe(
            'rand(1.5): in Smalruby, the n of rand(n) must be an integer of 1 or more. As n is 1.5, it goes on with a decimal from 0 to 0.5. ' +
                'In Ruby, rand(1.5) gives 0.',
        );
        expect(text(event(2.5, 1.5))).toMatch(/In Ruby, rand\(2\.5\) picks 0 or 1\.$/);
        expect(text(event(1.5, 0.5), jaHiraIntl)).toBe(
            'rand(1.5): スモウルビーでは rand(n) の n は 1 いじょうの せいすうに します。n が 1.5 なので、0 から 0.5 までの しょうすうに して つづけます。' +
                'Ruby では rand(1.5) は 0 に なります。',
        );
        // "0 to 0" is not said: an n of size 1 gives 0 (rand(-1.5) as well).
        expect(text(event(-1.5, -2.5), jaIntl)).toMatch(/Ruby では rand\(-1\.5\) は 0 になります。$/);
        // n - 1 is tidied as the check tidies n (not -0.30000000000000004).
        expect(text(event(0.7, 0.7 - 1), jaIntl)).toMatch(
            /n が 0\.7 なので、-0\.3 から 0 までの小数にして続けます。/,
        );
        expect(text(event(-5, -6))).toMatch(/In Ruby, rand\(-5\) picks an integer from 0 to 4\.$/);
        expect(text(event(0.3, -0.7), jaIntl)).toMatch(/Ruby では rand\(0\.3\) は 0 以上 1 未満の小数になります。$/);
    });
});

describe('the clone limit and a name that is not there (C9, C10)', () => {
    const nameEvent = (opcode, kind, name, result) => ({
        checkId: 'C10',
        message: 'nameNotFound',
        opcode,
        blockId: 'b',
        values: typeof result === 'undefined' ? { kind, name } : { kind, name, result },
    });

    test('C9 tells the clone limit', () => {
        const event = {
            checkId: 'C9',
            message: 'cloneLimit',
            opcode: 'control_create_clone_of',
            blockId: 'b',
            values: { name: '_myself_', limit: 300 },
        };
        expect(text(event)).toBe(
            'create_clone("_myself_"): there can be up to 300 clones, and there are already 300. ' +
                'It goes on without making a clone.',
        );
        expect(text({ ...event, values: { name: 'Cat', limit: 300 } }, jaIntl)).toBe(
            'create_clone("Cat"): クローンは 300 個までです。もう 300 個あるので、クローンを作らずに続けます。',
        );
        expect(text(event, jaHiraIntl)).toMatch(/クローンは 300 こまでです。/);
    });

    test('C9 writes clone when the block was made from clone', () => {
        const withMarker = {
            ...sprite,
            comments: { ...sprite.comments, cm: { text: '@ruby:method:clone' } },
            blocks: blocksOf({ cl: { id: 'cl', opcode: 'control_create_clone_of', comment: 'cm' } }),
        };
        const event = {
            checkId: 'C9',
            message: 'cloneLimit',
            opcode: 'control_create_clone_of',
            blockId: 'cl',
            values: { name: '_myself_', limit: 300 },
        };
        const described = describeRubyViolation(event, { target: withMarker, stage });
        expect(rubyRuntimeWarningText(described, enIntl)).toMatch(/^clone: there can be up to 300 clones/);
    });

    test('C10 tells a costume, a backdrop, a sound and a sprite that are not there', () => {
        expect(text(nameEvent('looks_switchcostumeto', 'costume', 'ない名前'))).toBe(
            'switch_costume("ない名前"): there is no costume "ない名前". It goes on without doing anything.',
        );
        expect(text(nameEvent('looks_switchcostumeto', 'costume', 'ない名前'), jaIntl)).toBe(
            'switch_costume("ない名前"): コスチューム "ない名前" はありません。何もせずに続けます。',
        );
        expect(text(nameEvent('looks_switchbackdroptoandwait', 'backdrop', 'b9'), jaIntl)).toBe(
            'switch_backdrop_and_wait("b9"): 背景 "b9" はありません。何もせずに続けます。',
        );
        expect(text(nameEvent('sound_playuntildone', 'sound', 'bark'), jaHiraIntl)).toBe(
            'play_until_done("bark"): おと "bark" は ありません。なにも せずに つづけます。',
        );
        expect(text(nameEvent('motion_glideto', 'sprite', 'Dog'))).toBe(
            'glide("Dog", secs: …): there is no sprite "Dog". It goes on without doing anything.',
        );
        expect(text(nameEvent('sensing_touchingobject', 'sprite', 'Dog', false), jaIntl)).toBe(
            'touching?("Dog"): スプライト "Dog" はありません。false として続けます。',
        );
        expect(text(nameEvent('sensing_distanceto', 'sprite', 'Dog', 10000))).toBe(
            'distance("Dog"): there is no sprite "Dog". It goes on with 10000.',
        );
        expect(text(nameEvent('sensing_of', 'sprite', 'Dog', 0))).toMatch(/^sprite\("Dog"\): there is no sprite/);
    });

    test('C10 tells a message that no script receives', () => {
        expect(text(nameEvent('event_broadcast', 'message', 'start'))).toBe(
            'broadcast("start"): no script receives the message "start". It goes on without doing anything.',
        );
        expect(text(nameEvent('event_broadcastandwait', 'message', 'start'), jaIntl)).toBe(
            'broadcast_and_wait("start"): メッセージ "start" を受け取るスクリプトがありません。何もせずに続けます。',
        );
    });
});

describe('describeRubyViolation', () => {
    test('gives null for a check without words', () => {
        expect(describeRubyViolation({ checkId: 'C9', message: 'unknown', values: {} })).toBeNull();
        expect(describeRubyViolation(null)).toBeNull();
    });

    test('gives null for the lists of a hash where it is not a mistake, or the key is not known', () => {
        // `h[:x] = 1` adds the key in Ruby as the blocks do. A read of a key not in the hash is told by its
        // own words (ruby-runtime-warnings-hash.test.js), but this one has no key written in the code.
        const read = { ...listEvent('read', 0, 2, '_hash_h_values_'), blockId: 'hashGet' };
        const set = { ...listEvent('delete', 0, 2, '__hash_h_values__1_'), blockId: 'hashSet' };
        expect(describeRubyViolation(read, targets)).toBeNull();
        expect(describeRubyViolation(set, targets)).toBeNull();
        expect(describeRubyViolation(listEvent('read', 0, 2), targets)).not.toBeNull();
    });

    test('quotes a text as Ruby does', () => {
        const event = {
            checkId: 'C5',
            message: 'textToInteger',
            blockId: 'floor',
            values: { source: 'to_i', value: 'say "hi"', result: '0' },
        };
        expect(text(event)).toBe('"say \\"hi\\"".to_i: "say \\"hi\\"" is not a number. It goes on with 0.');
    });

    test('has the words in ja-Hira', () => {
        expect(text(listEvent('read', 6, 3), jaHiraIntl)).toBe(
            '@items[5]: そえじ 5 は はんいの そとです。@items は ようそが 3 こなので、そえじは 0 から 2 までです。' +
                'からの あたいとして つづけます。Ruby では nil に なります。',
        );
    });

    test('has the same keys in en, ja and ja-Hira', () => {
        const keys = (messages) => Object.keys(messages).filter((key) => key.startsWith('gui.rubyRuntimeWarning.'));
        expect(keys(ja).sort()).toEqual(keys(en).sort());
        expect(keys(jaHira).sort()).toEqual(keys(en).sort());
        expect(keys(en)).toHaveLength(40);
    });
});

describe('rubyRuntimeWarningText (the stop mode)', () => {
    // The stop mode of a run of the Ruby tab stopped the program at the warning: the words say it stopped there,
    // not how it would go on (Issue #2945).
    const stoppedText = (event, intl = enIntl) =>
        rubyRuntimeWarningText(describeRubyViolation(event, targets), intl, { stopped: true });
    const events = {
        C1: listEvent('read', 6, 3),
        C1write: listEvent('replace', 6, 3),
        C2: {
            checkId: 'C2',
            message: 'indexNotInteger',
            blockId: 'item',
            values: { kind: 'list', operation: 'read', index: 2.5, used: 2, name: 'items' },
        },
        C2text: {
            checkId: 'C2',
            message: 'indexNotInteger',
            blockId: 'item',
            values: { kind: 'list', operation: 'read', index: 'x', used: 0, name: 'items', reason: 'notNumber' },
        },
        C3: {
            checkId: 'C3',
            message: 'divisionByZero',
            blockId: 'div',
            values: { operation: 'divide', left: '100', right: 0, result: 'Infinity' },
        },
        C4: {
            checkId: 'C4',
            message: 'textInCalculation',
            blockId: 'minus',
            values: { operation: 'subtract', left: 'abc', right: '1', notNumber: ['left'], result: '-1' },
        },
        C5: {
            checkId: 'C5',
            message: 'textToInteger',
            blockId: 'floor',
            values: { source: 'input', value: 'abc', result: '0' },
        },
        C6: { checkId: 'C6', message: 'sqrtOfNegative', blockId: 'sqrt', values: { value: -4, result: 'NaN' } },
        C7: { checkId: 'C7', message: 'randomBelowOne', blockId: 'rand', values: { n: 0, to: -1 } },
        C8: {
            checkId: 'C8',
            message: 'listLimit',
            blockId: 'add',
            values: { operation: 'add', length: 200000, limit: 200000, name: 'items' },
        },
        C9: {
            checkId: 'C9',
            message: 'cloneLimit',
            opcode: 'control_create_clone_of',
            blockId: 'b',
            values: { name: '_myself_', limit: 300 },
        },
        C10: {
            checkId: 'C10',
            message: 'nameNotFound',
            opcode: 'sensing_touchingobject',
            blockId: 'b',
            values: { kind: 'sprite', name: 'Dog', result: false },
        },
    };

    test('says it stopped there, not how it goes on, in en, ja and ja-Hira', () => {
        for (const [check, event] of Object.entries(events)) {
            const en = stoppedText(event);
            const ja = stoppedText(event, jaIntl);
            const hira = stoppedText(event, jaHiraIntl);
            expect([check, en]).toEqual([check, expect.stringContaining('It stopped here.')]);
            expect([check, en]).not.toEqual([check, expect.stringMatching(/goes on|it inserts and removes/i)]);
            expect([check, ja]).toEqual([check, expect.stringContaining('ここで止めました。')]);
            expect([check, ja]).not.toEqual([check, expect.stringContaining('続けます')]);
            expect([check, hira]).toEqual([check, expect.stringContaining('ここで とめました。')]);
            expect([check, hira]).not.toEqual([check, expect.stringContaining('つづけます')]);
        }
    });

    test('keeps what was wrong and how Ruby does it', () => {
        expect(stoppedText(events.C3, jaIntl)).toBe(
            '100 / 0: 0 で割ることはできません。ここで止めました。' +
                'Ruby では、整数を 0 で割る（/）と ZeroDivisionError で止まります。',
        );
        expect(stoppedText(events.C3)).toBe(
            '100 / 0: it cannot divide by 0. It stopped here. ' +
                'In Ruby, / of an integer by 0 stops with ZeroDivisionError.',
        );
        expect(stoppedText(events.C8, jaIntl)).toBe(
            '@items: 配列の要素は 200000 個までです。@items はもう 200000 個なので、ここで止めました。' +
                '止めたのはルビーのタブで実行したからで、Ruby ではここで止まりません。' +
                'Ruby の配列には、この上限はありません。',
        );
        expect(stoppedText(events.C7, jaHiraIntl)).toMatch(/^rand\(0\): .*n が 0 なので、ここで とめました。/);
    });

    // What Ruby does not stop at says why it stopped, so that the words do not tell
    // "it stopped" and "Ruby goes on" without a reason (Issue #4052).
    test('says the stop mode stopped it where Ruby goes on', () => {
        expect(stoppedText(events.C1, jaIntl)).toBe(
            '@items[5]: 添字 5 は範囲の外です。@items は要素が 3 個なので、添字は 0 から 2 までです。' +
                'ここで止めました。止めたのはルビーのタブで実行したからで、Ruby ではここで止まりません。' +
                'Ruby では nil になります。IndexError は、Ruby の fetch で範囲の外を指したときの例外です。',
        );
        expect(stoppedText(events.C1)).toBe(
            '@items[5]: the index 5 is out of range. @items has 3 items, so the index goes from 0 to 2. ' +
                'It stopped here. It stopped because it was run on the Ruby tab: Ruby does not stop here. ' +
                'In Ruby, it is nil. IndexError is what fetch of Ruby raises for an index out of range.',
        );
        const toI = {
            checkId: 'C5',
            message: 'textToInteger',
            blockId: 'floor',
            values: { source: 'to_i', value: '12abc', result: '0' },
        };
        expect(stoppedText(toI, jaIntl)).toBe(
            '"12abc".to_i: "12abc" は数ではありません。ここで止めました。' +
                '止めたのはルビーのタブで実行したからで、Ruby ではここで止まりません。' +
                'Ruby では先頭の数字を読んで 12 になります。',
        );
        expect(stoppedText(events.C7, jaIntl)).toBe(
            'rand(0): スモウルビーでは rand(n) の n は 1 以上の整数にします。n が 0 なので、ここで止めました。' +
                '止めたのはルビーのタブで実行したからで、Ruby ではここで止まりません。' +
                'Ruby では rand(0) は 0 以上 1 未満の小数になります。',
        );
        expect(stoppedText(events.C7, jaHiraIntl)).toContain(
            'とめたのは ルビーの タブで じっこうしたからで、Ruby では ここで とまりません。',
        );
        // No word of how Ruby goes on: it still says why it stopped.
        expect(stoppedText(events.C5, jaIntl)).toBe(
            'console.gets.to_i: 入力された "abc" は整数として読めません。ここで止めました。' +
                '止めたのはルビーのタブで実行したからで、Ruby ではここで止まりません。',
        );
    });

    test('does not say Ruby goes on where Ruby stops too', () => {
        for (const check of ['C2text', 'C3', 'C4', 'C6']) {
            expect([check, stoppedText(events[check], jaIntl)]).not.toEqual([
                check,
                expect.stringContaining('ルビーのタブで実行したから'),
            ]);
        }
        // A decimal does not stop in Ruby: 100.5 / 0 is Infinity.
        const decimal = { ...events.C3, values: { ...events.C3.values, left: '100.5' } };
        expect(stoppedText(decimal, jaIntl)).toBe(
            '100.5 / 0: 0 で割ったので、結果は Infinity です。ここで止めました。' +
                '止めたのはルビーのタブで実行したからで、Ruby ではここで止まりません。' +
                'Ruby でも、小数が入っていれば、0 で割る（/）と Infinity になります。',
        );
        // Replacing far below the start stops in Ruby as well (`a[-4] = x` of 3 items).
        expect(stoppedText(listEvent('replace', -3, 3), jaIntl)).not.toContain('ルビーのタブで実行したから');
        expect(stoppedText(listEvent('replace', -3, 3), jaIntl)).toMatch(
            /ここで止めました。Ruby では IndexError で止まります。$/,
        );
        expect(stoppedText(listEvent('replace', -2, 3), jaIntl)).toContain('Ruby ではここで止まりません。');
    });

    test('goes on as before without the stop mode', () => {
        expect(rubyRuntimeWarningText(describeRubyViolation(events.C3, targets), jaIntl, { stopped: false })).toBe(
            text(events.C3, jaIntl),
        );
        expect(text(events.C3, jaIntl)).toMatch(/結果を Infinity として続けます。/);
    });
});

describe('rubyExceptionOf (the stop mode)', () => {
    const exceptionOf = (event) => rubyExceptionOf(describeRubyViolation(event, { target: sprite, stage }));

    test('an index out of range of an array is IndexError of fetch, of a string RuntimeError (Ruby gives nil)', () => {
        expect(exceptionOf(listEvent('read', 6, 3))).toEqual({
            name: 'IndexError',
            message: 'index 5 outside of array bounds: -3...3',
        });
        expect(
            exceptionOf({
                checkId: 'C1',
                message: 'indexOutOfRange',
                blockId: 'letter',
                values: { kind: 'string', operation: 'read', index: 9, length: 3 },
            }),
        ).toEqual({ name: 'RuntimeError', message: null });
    });

    test('replacing or inserting far below the start of an array is IndexError, as Ruby stops there', () => {
        expect(exceptionOf(listEvent('replace', -3, 3))).toEqual({
            name: 'IndexError',
            message: 'index -4 too small for array; minimum: -3',
        });
        expect(exceptionOf({ ...listEvent('insert', -4, 3), opcode: 'data_insertatlist' })).toEqual({
            name: 'IndexError',
            message: 'index -5 too small for array; minimum: -4',
        });
        // Ruby writes `minimum: -0` for an empty array (`[][-1] = x`).
        expect(exceptionOf(listEvent('replace', 0, 0))).toEqual({
            name: 'IndexError',
            message: 'index -1 too small for array; minimum: -0',
        });
    });

    // `a.fetch(-1)` of Ruby is the last item: a negative index within the array is not IndexError.
    test('a negative index that Ruby counts from the end is RuntimeError, without the word of fetch', () => {
        expect(exceptionOf(listEvent('read', 0, 3))).toEqual({ name: 'RuntimeError', message: null });
        expect(exceptionOf(listEvent('replace', -2, 3))).toEqual({ name: 'RuntimeError', message: null });
        expect(exceptionOf(listEvent('read', -3, 3))).toEqual({
            name: 'IndexError',
            message: 'index -4 outside of array bounds: -3...3',
        });
        const words = rubyRuntimeWarningText(describeRubyViolation(listEvent('read', 0, 3), targets), jaIntl, {
            stopped: true,
        });
        expect(words).toContain('Ruby ではここで止まりません。');
        expect(words).not.toContain('fetch');
    });

    test('a division by 0 of a decimal is RuntimeError (Ruby gives Infinity)', () => {
        const event = {
            checkId: 'C3',
            message: 'divisionByZero',
            blockId: 'div',
            values: { operation: 'divide', left: 7.5, right: 0, result: 'Infinity' },
        };
        expect(exceptionOf(event)).toEqual({ name: 'RuntimeError', message: null });
        // `@inf = 7.5 / 0` then `@inf / 0`: Float::INFINITY / 0 of Ruby goes on as well (issue #4174).
        for (const left of [Infinity, -Infinity, NaN]) {
            expect(exceptionOf({ ...event, values: { ...event.values, left } })).toEqual({
                name: 'RuntimeError',
                message: null,
            });
        }
    });

    test('a string index of an array is TypeError, a decimal index RuntimeError', () => {
        const event = (index, used) => ({
            checkId: 'C2',
            message: 'indexNotInteger',
            blockId: 'item',
            values: { kind: 'list', operation: 'read', index, used, name: 'items' },
        });
        expect(exceptionOf(event('x', 0))).toEqual({
            name: 'TypeError',
            message: 'no implicit conversion of String into Integer',
        });
        expect(exceptionOf(event(2.5, 2))).toEqual({ name: 'RuntimeError', message: null });
    });

    test('a division by 0 of a string is NoMethodError, by a string TypeError (issue #4129)', () => {
        const event = (operation, left, right) => ({
            checkId: 'C3',
            message: 'divisionByZero',
            blockId: 'div',
            values: { operation, left, right, result: 'NaN' },
        });
        expect(exceptionOf(event('divide', 'abc', 0))).toEqual({
            name: 'NoMethodError',
            message: "undefined method '/' for an instance of String",
        });
        expect(exceptionOf(event('divide', 7, 'abc'))).toEqual({
            name: 'TypeError',
            message: "String can't be coerced into Integer",
        });
        expect(exceptionOf(event('mod', '7.5', 'abc'))).toEqual({
            name: 'TypeError',
            message: "String can't be coerced into Float",
        });
        expect(exceptionOf(event('mod', 'abc', 0))).toEqual({ name: 'RuntimeError', message: null });
        expect(exceptionOf(event('mod', '50%', 0))).toEqual({ name: 'RuntimeError', message: null });
        // A number Infinity (`(7.5 / 0) / 0`) is not a string: Ruby gives Infinity and goes on.
        expect(exceptionOf(event('divide', Infinity, 0))).toEqual({ name: 'RuntimeError', message: null });
        expect(exceptionOf(event('divide', Infinity, 'abc'))).toEqual({
            name: 'TypeError',
            message: "String can't be coerced into Float",
        });
    });

    test('a division by 0 of true is NoMethodError, by false TypeError (issue #4175)', () => {
        const event = (operation, left, right) => ({
            checkId: 'C3',
            message: 'divisionByZero',
            blockId: 'div',
            values: { operation, left, right, result: 'NaN' },
        });
        expect(exceptionOf(event('divide', true, 0))).toEqual({
            name: 'NoMethodError',
            message: "undefined method '/' for true",
        });
        expect(exceptionOf(event('mod', false, 0))).toEqual({
            name: 'NoMethodError',
            message: "undefined method '%' for false",
        });
        expect(exceptionOf(event('divide', 7, false))).toEqual({
            name: 'TypeError',
            message: "false can't be coerced into Integer",
        });
        expect(exceptionOf(event('mod', 7.5, false))).toEqual({
            name: 'TypeError',
            message: "false can't be coerced into Float",
        });
    });

    test('a division by 0 is ZeroDivisionError', () => {
        const event = {
            checkId: 'C3',
            message: 'divisionByZero',
            blockId: 'div',
            values: { operation: 'divide', left: 7, right: 0, result: 'Infinity' },
        };
        expect(exceptionOf(event)).toEqual({ name: 'ZeroDivisionError', message: 'divided by 0' });
    });

    test('a string made an integer is RuntimeError (to_i does not stop), and floor of a string NoMethodError', () => {
        const event = (source, value) => ({
            checkId: 'C5',
            message: 'textToInteger',
            blockId: 'floor',
            values: { source, value, result: '0' },
        });
        expect(exceptionOf(event('to_i', 'abc'))).toEqual({ name: 'RuntimeError', message: null });
        expect(exceptionOf(event('floor', 'abc'))).toEqual({
            name: 'NoMethodError',
            message: "undefined method 'floor' for an instance of String",
        });
    });

    test('the square root of a negative number is Math::DomainError, rand(0) RuntimeError (rand does not stop)', () => {
        expect(
            exceptionOf({
                checkId: 'C6',
                message: 'sqrtOfNegative',
                blockId: 'sqrt',
                values: { value: -4, result: 'NaN' },
            }),
        ).toEqual({ name: 'Math::DomainError', message: 'Numerical argument is out of domain - "sqrt"' });
        expect(
            exceptionOf({ checkId: 'C7', message: 'randomBelowOne', blockId: 'rand', values: { n: 0, to: -1 } }),
        ).toEqual({ name: 'RuntimeError', message: null });
    });

    test('what Ruby does not stop at is RuntimeError, as raise "..." is', () => {
        expect(
            exceptionOf({
                checkId: 'C10',
                message: 'nameNotFound',
                opcode: 'looks_switchcostumeto',
                blockId: 'b',
                values: { kind: 'costume', name: 'x' },
            }),
        ).toEqual({ name: 'RuntimeError', message: null });
    });
});
