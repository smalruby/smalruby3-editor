/* eslint-env jest */
// The runtime warnings of the Japanese mode, as the GUI shows them (Issue #2782).
import { createIntl } from 'react-intl';
import {
    blockLineResolver,
    describeViolation,
    japaneseName,
    relocateLine,
    runtimeWarningKey,
    runtimeWarningText,
} from '../../../../src/lib/dncl/dncl-runtime-warnings';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

const intlOf = (locale, messages) => createIntl({ locale, messages });
const jaIntl = intlOf('ja', ja);

// A block container like the one of a VM target.
const blocksOf = (blocks) => ({ getBlock: (id) => blocks[id] });

// `言う内容[回数 - 1]`: the letter_of block reads the variable 言う内容.
const sayBlocks = blocksOf({
    say: { id: 'say', opcode: 'smalrubyConsole_puts', parent: null, inputs: { TEXT: { block: 'letter' } } },
    letter: {
        id: 'letter',
        opcode: 'operator_letter_of',
        parent: 'say',
        inputs: { STRING: { block: 'var' }, LETTER: { block: 'minus' } },
    },
    var: { id: 'var', opcode: 'data_variable', parent: 'letter', fields: { VARIABLE: { value: '言う内容' } } },
    literal: { id: 'literal', opcode: 'text', parent: 'letter2', fields: { TEXT: { value: 'abc' } } },
    letter2: { id: 'letter2', opcode: 'operator_letter_of', parent: null, inputs: { STRING: { block: 'literal' } } },
});

const stringEvent = (index, length = 3, blockId = 'letter') => ({
    checkId: 'C1',
    message: 'indexOutOfRange',
    opcode: 'operator_letter_of',
    blockId,
    values: { kind: 'string', operation: 'read', index, length },
});

const listEvent = (operation, index, length, name = '_array_A_') => ({
    checkId: 'C1',
    message: 'indexOutOfRange',
    opcode: 'data_itemoflist',
    blockId: 'item',
    values: { kind: 'list', operation, index, length, name },
});

describe('japaneseName', () => {
    test('gives the Japanese name of a Scratch variable', () => {
        expect(japaneseName('言う内容')).toBe('言う内容');
        expect(japaneseName('_array_A_')).toBe('A');
        expect(japaneseName('_var_B_')).toBe('B');
    });
});

describe('describeViolation (C1)', () => {
    test('shows the index of the string counted from 0 by default (the example of the EPIC)', () => {
        const described = describeViolation(stringEvent(0), { indexBase: 0, blocks: sayBlocks });
        expect(runtimeWarningText(described, jaIntl)).toBe(
            '言う内容[-1]: 添字 -1 は範囲の外です。言う内容 は 3 文字なので、添字は 0 から 2 までです。空の文字として続けます。',
        );
    });

    test('counts the string from 1 with the setting of the indexes from 1 (D8)', () => {
        const described = describeViolation(stringEvent(0), { indexBase: 1, blocks: sayBlocks });
        expect(runtimeWarningText(described, jaIntl)).toBe(
            '言う内容[0]: 添字 0 は範囲の外です。言う内容 は 3 文字なので、添字は 1 から 3 までです。空の文字として続けます。',
        );
    });

    test('counts the list from 1 with the setting of the indexes from 1 (D8)', () => {
        const described = describeViolation(listEvent('read', 0, 3), { indexBase: 1 });
        expect(runtimeWarningText(described, jaIntl)).toBe(
            'A[0]: 添字 0 は範囲の外です。A は要素が 3 個なので、添字は 1 から 3 までです。空の値として続けます。',
        );
    });

    test('tells that nothing is done when replacing or deleting out of range', () => {
        const replaced = describeViolation(listEvent('replace', 5, 3), { indexBase: 0 });
        expect(runtimeWarningText(replaced, jaIntl)).toBe(
            'A[4]: 添字 4 は範囲の外です。A は要素が 3 個なので、添字は 0 から 2 までです。何もせずに続けます。',
        );
    });

    test('lets insert use one past the end', () => {
        const inserted = describeViolation(listEvent('insert', 6, 3), { indexBase: 0 });
        expect(runtimeWarningText(inserted, jaIntl)).toBe(
            'A[5]: 添字 5 は範囲の外です。A は要素が 3 個なので、添字は 0 から 3 までです。何もせずに続けます。',
        );
    });

    test('tells that no index can be used on an empty string', () => {
        const described = describeViolation(stringEvent(1, 0), { indexBase: 0, blocks: sayBlocks });
        expect(runtimeWarningText(described, jaIntl)).toBe(
            '言う内容[0]: 添字 0 は範囲の外です。言う内容 は 0 文字なので、使える添字はありません。空の文字として続けます。',
        );
    });

    test('quotes a literal string and names an unknown string', () => {
        const literal = describeViolation(stringEvent(4, 3, 'letter2'), { indexBase: 0, blocks: sayBlocks });
        expect(runtimeWarningText(literal, jaIntl)).toMatch(/^"abc"\[3\]: 添字 3 は範囲の外です。"abc" は 3 文字/);
        const unknown = describeViolation(stringEvent(4, 3, 'nothing'), { indexBase: 0, blocks: sayBlocks });
        expect(runtimeWarningText(unknown, jaIntl)).toMatch(/^文字列\[3\]: /);
    });

    test('keeps an index that is not a number as it is', () => {
        const described = describeViolation(listEvent('read', 'abc', 3), { indexBase: 0 });
        expect(runtimeWarningText(described, jaIntl)).toMatch(/^A\["abc"\]: 添字 "abc" は範囲の外です。/);
    });

    test('has the words in en and ja-Hira too', () => {
        const described = describeViolation(stringEvent(0), { indexBase: 0, blocks: sayBlocks });
        expect(runtimeWarningText(described, intlOf('en', en))).toBe(
            '言う内容[-1]: the index -1 is out of range. 言う内容 has 3 characters, so the index goes from 0 to 2. It goes on with an empty character.',
        );
        expect(runtimeWarningText(described, intlOf('ja-Hira', jaHira))).toBe(
            '言う内容[-1]: そえじ -1 は はんいの そとです。言う内容 は 3 もじなので、そえじは 0 から 2 までです。からの もじとして つづけます。',
        );
    });

    test('returns null for a check it does not know', () => {
        expect(describeViolation({ checkId: 'C99', message: 'unknown', values: {} }, { indexBase: 0 })).toBeNull();
    });
});

const notIntegerEvent = (values, blockId = 'item') => ({
    checkId: 'C2',
    message: 'indexNotInteger',
    opcode: values.kind === 'string' ? 'operator_letter_of' : 'data_itemoflist',
    blockId,
    values,
});

describe('describeViolation (C2)', () => {
    test('shows the index and the index the block used, counted from 0 by default', () => {
        // A[1.5] reaches the block as 2.5, which is rounded down to 2 (A[1]).
        const described = describeViolation(
            notIntegerEvent({ kind: 'list', operation: 'read', index: 2.5, used: 2, name: '_array_A_' }),
            { indexBase: 0 },
        );
        expect(runtimeWarningText(described, jaIntl)).toBe(
            'A[1.5]: 添字 1.5 は整数ではありません。小数点より下を切り捨てて、添字 1 として続けます。',
        );
    });

    test('counts from 1 with the setting of the indexes from 1 (D8)', () => {
        const described = describeViolation(
            notIntegerEvent({ kind: 'list', operation: 'replace', index: 1.5, used: 1, name: '_array_A_' }),
            { indexBase: 1 },
        );
        expect(runtimeWarningText(described, jaIntl)).toBe(
            'A[1.5]: 添字 1.5 は整数ではありません。小数点より下を切り捨てて、添字 1 として続けます。',
        );
    });

    test('tells that a text that is not a number is read as 0', () => {
        const described = describeViolation(
            notIntegerEvent({ kind: 'string', operation: 'read', index: 'x', used: 0 }, 'letter'),
            { indexBase: 1, blocks: sayBlocks },
        );
        expect(runtimeWarningText(described, jaIntl)).toBe(
            '言う内容["x"]: 添字 "x" は数ではありません。0 として読み、添字 0 として続けます。',
        );
    });

    test('shows an empty text index in quotes', () => {
        const described = describeViolation(
            notIntegerEvent({ kind: 'list', operation: 'read', index: '', used: 0, name: '_array_A_' }),
            { indexBase: 1 },
        );
        expect(runtimeWarningText(described, jaIntl)).toBe(
            'A[""]: 添字 "" は数ではありません。0 として読み、添字 0 として続けます。',
        );
    });

    test('has the words in en and ja-Hira too', () => {
        const described = describeViolation(
            notIntegerEvent({ kind: 'list', operation: 'read', index: 2.5, used: 2, name: '_array_A_' }),
            { indexBase: 0 },
        );
        expect(runtimeWarningText(described, intlOf('en', en))).toBe(
            'A[1.5]: the index 1.5 is not an integer. It goes on with the index 1, rounded down.',
        );
        expect(runtimeWarningText(described, intlOf('ja-Hira', jaHira))).toBe(
            'A[1.5]: そえじ 1.5 は せいすうでは ありません。しょうすうてんより したを きりすてて、そえじ 1 として つづけます。',
        );
        const text = describeViolation(
            notIntegerEvent({ kind: 'list', operation: 'read', index: 'x', used: 0, name: '_array_A_' }),
            {
                indexBase: 1,
            },
        );
        expect(runtimeWarningText(text, intlOf('en', en))).toBe(
            'A["x"]: the index "x" is not a number. It is read as 0, and it goes on with the index 0.',
        );
        expect(runtimeWarningText(text, intlOf('ja-Hira', jaHira))).toBe(
            'A["x"]: そえじ "x" は かずでは ありません。0 として よみ、そえじ 0 として つづけます。',
        );
    });
});

const limitEvent = (values) => ({
    checkId: 'C8',
    message: 'listLimit',
    opcode: values.operation === 'add' ? 'data_addtolist' : 'data_insertatlist',
    blockId: 'add',
    values: { length: 200000, limit: 200000, name: '_array_A_', ...values },
});

describe('describeViolation (C8)', () => {
    test('tells that adding to a full array adds nothing', () => {
        const described = describeViolation(limitEvent({ operation: 'add' }), { indexBase: 0 });
        expect(runtimeWarningText(described, jaIntl)).toBe(
            'A: 配列の要素は 200000 個までです。A はもう 200000 個なので、追加せずに続けます。',
        );
        expect(runtimeWarningText(described, intlOf('en', en))).toBe(
            'A: an array can have up to 200000 items. A already has 200000 items, so it goes on without adding.',
        );
        expect(runtimeWarningText(described, intlOf('ja-Hira', jaHira))).toBe(
            'A: はいれつの ようそは 200000 こまでです。A は もう 200000 こなので、ついか せずに つづけます。',
        );
    });

    test('tells that inserting into a full array removes the last item', () => {
        const described = describeViolation(limitEvent({ operation: 'insert', dropped: 'last', index: 1 }), {
            indexBase: 0,
        });
        expect(runtimeWarningText(described, jaIntl)).toBe(
            'A: 配列の要素は 200000 個までです。A はもう 200000 個なので、挿入して、最後の要素を消して続けます。',
        );
        expect(runtimeWarningText(described, intlOf('en', en))).toMatch(/so it inserts and removes the last item\.$/);
        expect(runtimeWarningText(described, intlOf('ja-Hira', jaHira))).toMatch(
            /そうにゅうして、さいごの ようそを けして つづけます。$/,
        );
    });

    test('tells that inserting past the end of a full array adds nothing', () => {
        const described = describeViolation(limitEvent({ operation: 'insert', dropped: 'item', index: 200001 }), {
            indexBase: 0,
        });
        expect(runtimeWarningText(described, jaIntl)).toMatch(/なので、挿入せずに続けます。$/);
        expect(runtimeWarningText(described, intlOf('en', en))).toMatch(/so it goes on without inserting\.$/);
        expect(runtimeWarningText(described, intlOf('ja-Hira', jaHira))).toMatch(/そうにゅう せずに つづけます。$/);
    });
});

const calcEvent = (checkId, message, values, blockId = 'calc', opcode = 'operator_divide') => ({
    checkId,
    message,
    opcode,
    blockId,
    values,
});

const allLocales = (described) => [
    runtimeWarningText(described, jaIntl),
    runtimeWarningText(described, intlOf('ja-Hira', jaHira)),
    runtimeWarningText(described, intlOf('en', en)),
];

describe('describeViolation (C3)', () => {
    test('tells a division by 0 with its values', () => {
        const described = describeViolation(
            calcEvent('C3', 'divisionByZero', { operation: 'divide', left: 7, right: 0, result: 'Infinity' }),
        );
        expect(described.checkId).toBe('C3');
        expect(allLocales(described)).toEqual([
            '7 / 0: 0 で割ることはできません。結果を Infinity として続けます。',
            '7 / 0: 0 で わる ことは できません。けっかを Infinity として つづけます。',
            '7 / 0: it cannot divide by 0. It goes on with Infinity as the result.',
        ]);
    });

    test('tells a remainder by 0', () => {
        const described = describeViolation(
            calcEvent('C3', 'divisionByZero', { operation: 'mod', left: 'a', right: '0', result: 'NaN' }),
        );
        expect(allLocales(described)).toEqual([
            '"a" ％ 0: 0 で割った余りは求められません。結果を NaN として続けます。',
            '"a" ％ 0: 0 で わった あまりは もとめられません。けっかを NaN として つづけます。',
            '"a" ％ 0: the remainder of dividing by 0 cannot be found. It goes on with NaN as the result.',
        ]);
    });

    test('shows a number that reaches the block as a text (a number in a block or a variable) as the number', () => {
        const described = describeViolation(
            calcEvent('C3', 'divisionByZero', { operation: 'divide', left: '7', right: ' 0 ', result: 'Infinity' }),
        );
        expect(runtimeWarningText(described, jaIntl)).toBe(
            '7 / 0: 0 で割ることはできません。結果を Infinity として続けます。',
        );
    });
});

describe('describeViolation (C4)', () => {
    test('tells a text that is not a number in a calculation', () => {
        const described = describeViolation(
            calcEvent('C4', 'textInCalculation', {
                operation: 'subtract',
                left: '残り5',
                right: 1,
                notNumber: ['left'],
                result: '-1',
            }),
        );
        expect(described.checkId).toBe('C4');
        expect(allLocales(described)).toEqual([
            '"残り5" - 1: "残り5" は数ではありません。0 として計算して続けます。',
            '"残り5" - 1: "残り5" は かずでは ありません。0 として けいさんして つづけます。',
            '"残り5" - 1: "残り5" is not a number. It goes on, calculating with 0.',
        ]);
    });

    test('tells both sides when neither is a number', () => {
        const described = describeViolation(
            calcEvent('C4', 'textInCalculation', {
                operation: 'multiply',
                left: 'x',
                right: '',
                notNumber: ['left', 'right'],
                result: '0',
            }),
        );
        expect(runtimeWarningText(described, jaIntl)).toBe(
            '"x" * "": "x" と "" は数ではありません。0 として計算して続けます。',
        );
        expect(runtimeWarningText(described, intlOf('en', en))).toBe(
            '"x" * "": "x" and "" are not numbers. It goes on, calculating with 0.',
        );
    });

    // A["x"] with indexes from 0: the text reaches the "+ 1" the conversion puts in the index.
    const indexBlocks = blocksOf({
        item: {
            id: 'item',
            opcode: 'data_itemoflist',
            parent: null,
            inputs: { INDEX: { block: 'plus' } },
            fields: { LIST: { value: '_array_A_' } },
        },
        plus: { id: 'plus', opcode: 'operator_add', parent: 'item', comment: 'c1', inputs: {} },
        mine: { id: 'mine', opcode: 'operator_add', parent: 'item2', comment: 'c2', inputs: {} },
        item2: {
            id: 'item2',
            opcode: 'data_itemoflist',
            parent: null,
            inputs: { INDEX: { block: 'mine' } },
            fields: { LIST: { value: '_array_A_' } },
        },
    });
    const plusEvent = (blockId) =>
        calcEvent(
            'C4',
            'textInCalculation',
            { operation: 'add', left: 'x', right: 1, notNumber: ['left'], result: '1' },
            blockId,
            'operator_add',
        );

    // The "+ 1" of the conversion has the marker; a "+" of the student may have a comment of its own.
    const indexComments = {
        c1: { text: '@ruby:array:index' },
        c2: { text: 'メモ' },
    };

    test('tells a text index of an array as an index that is not a number (C2)', () => {
        const described = describeViolation(plusEvent('plus'), {
            indexBase: 0,
            blocks: indexBlocks,
            comments: indexComments,
        });
        expect(described.checkId).toBe('C2');
        expect(runtimeWarningText(described, jaIntl)).toBe(
            'A["x"]: 添字 "x" は数ではありません。0 として読み、添字 0 として続けます。',
        );
    });

    test('keeps a "+" of the student as a calculation', () => {
        const described = describeViolation(plusEvent('mine'), {
            indexBase: 0,
            blocks: indexBlocks,
            comments: indexComments,
        });
        expect(described.checkId).toBe('C4');
        expect(runtimeWarningText(described, jaIntl)).toMatch(/^"x" \+ 1: "x" は数ではありません。/);
    });

    test('reads the marker after the text of the student in the same comment', () => {
        const described = describeViolation(plusEvent('plus'), {
            indexBase: 0,
            blocks: indexBlocks,
            comments: { c1: { text: 'メモ\n@ruby:array:index' } },
        });
        expect(described.checkId).toBe('C2');
    });

    test('keeps the "+ 1" as a calculation when the indexes start at 1', () => {
        const described = describeViolation(plusEvent('plus'), {
            indexBase: 1,
            blocks: indexBlocks,
            comments: indexComments,
        });
        expect(described.checkId).toBe('C4');
    });

    test('keeps the "+" as a calculation when the comments are not known', () => {
        const described = describeViolation(plusEvent('plus'), { indexBase: 0, blocks: indexBlocks });
        expect(described.checkId).toBe('C4');
    });

    test('tells a text index of a string and of a replace as C2', () => {
        const blocks = blocksOf({
            letter: {
                id: 'letter',
                opcode: 'operator_letter_of',
                parent: null,
                inputs: { LETTER: { block: 'plusLetter' }, STRING: { block: 'str' } },
            },
            str: { id: 'str', opcode: 'text', parent: 'letter', fields: { TEXT: { value: 'abc' } } },
            plusLetter: { id: 'plusLetter', opcode: 'operator_add', parent: 'letter', comment: 'c1', inputs: {} },
            replace: {
                id: 'replace',
                opcode: 'data_replaceitemoflist',
                parent: null,
                inputs: { INDEX: { block: 'plusReplace' }, ITEM: { block: 'item' } },
                fields: { LIST: { value: '_array_A_' } },
            },
            plusReplace: { id: 'plusReplace', opcode: 'operator_add', parent: 'replace', comment: 'c1', inputs: {} },
        });
        const options = { indexBase: 0, blocks, comments: indexComments };
        expect(runtimeWarningText(describeViolation(plusEvent('plusLetter'), options), jaIntl)).toBe(
            '"abc"["x"]: 添字 "x" は数ではありません。0 として読み、添字 0 として続けます。',
        );
        expect(runtimeWarningText(describeViolation(plusEvent('plusReplace'), options), jaIntl)).toBe(
            'A["x"]: 添字 "x" は数ではありません。0 として読み、添字 0 として続けます。',
        );
    });
});

describe('describeViolation (C5)', () => {
    test('tells 整数(x) of a text that is not a number', () => {
        const described = describeViolation(
            calcEvent('C5', 'textToInteger', { source: 'to_i', value: '12abc', result: '0' }),
        );
        expect(allLocales(described)).toEqual([
            '整数("12abc"): "12abc" は数ではありません。0 として続けます。',
            '整数("12abc"): "12abc" は かずでは ありません。0 として つづけます。',
            '整数("12abc"): "12abc" is not a number. It goes on with 0.',
        ]);
    });

    test('tells 切り捨て(x) by its name', () => {
        const described = describeViolation(
            calcEvent('C5', 'textToInteger', { source: 'floor', value: 'x', result: '0' }),
        );
        expect(runtimeWarningText(described, jaIntl)).toBe(
            '切り捨て("x"): "x" は数ではありません。0 として続けます。',
        );
    });

    test('tells an answer of 【整数を入力】 without digits', () => {
        const described = describeViolation(
            calcEvent('C5', 'textToInteger', { source: 'input', value: 'abc', result: '0' }),
        );
        expect(allLocales(described)).toEqual([
            '【整数を入力】: 入力された "abc" は整数として読めません。0 として続けます。',
            '【整数を入力】: にゅうりょく された "abc" は せいすうとして よめません。0 として つづけます。',
            '【整数を入力】: the answer "abc" cannot be read as an integer. It goes on with 0.',
        ]);
    });
});

describe('describeViolation (C6)', () => {
    test('tells the square root of a negative number', () => {
        const described = describeViolation(calcEvent('C6', 'sqrtOfNegative', { value: -4, result: 'NaN' }));
        expect(allLocales(described)).toEqual([
            '平方根(-4): 負の数 -4 の平方根は求められません。NaN として続けます。',
            '平方根(-4): ふの かず -4 の へいほうこんは もとめられません。NaN として つづけます。',
            '平方根(-4): the square root of the negative number -4 cannot be found. It goes on with NaN.',
        ]);
    });
});

describe('describeViolation (C7)', () => {
    test('tells the n of 乱数(n) below 1', () => {
        const described = describeViolation(calcEvent('C7', 'randomBelowOne', { n: 0, to: -1 }));
        expect(allLocales(described)).toEqual([
            '乱数(0): 乱数(n) の n は 1 以上の整数にします。n が 0 なので、-1 か 0 のどちらかにして続けます。',
            '乱数(0): 乱数(n) の n は 1 いじょうの せいすうに します。n が 0 なので、-1 か 0 の どちらかに して つづけます。',
            '乱数(0): the n of 乱数(n) must be an integer of 1 or more. As n is 0, it goes on with -1 or 0.',
        ]);
    });

    test('tells what 乱数(n) gives when n is a negative number or a decimal (Issue #4048)', () => {
        expect(allLocales(describeViolation(calcEvent('C7', 'randomBelowOne', { n: -5, to: -6 })))).toEqual([
            '乱数(-5): 乱数(n) の n は 1 以上の整数にします。n が -5 なので、-6 から 0 までのどれかの整数にして続けます。',
            '乱数(-5): 乱数(n) の n は 1 いじょうの せいすうに します。n が -5 なので、-6 から 0 までの どれかの せいすうに して つづけます。',
            '乱数(-5): the n of 乱数(n) must be an integer of 1 or more. As n is -5, it goes on with an integer from -6 to 0.',
        ]);
        expect(allLocales(describeViolation(calcEvent('C7', 'randomBelowOne', { n: 0.5, to: -0.5 })))[0]).toBe(
            '乱数(0.5): 乱数(n) の n は 1 以上の整数にします。n が 0.5 なので、-0.5 から 0 までの小数にして続けます。',
        );
        // n of 1 or more that is not an integer: the block picks a decimal from 0 to n - 1 (#4131).
        expect(allLocales(describeViolation(calcEvent('C7', 'randomBelowOne', { n: 1.5, to: 0.5 })))).toEqual([
            '乱数(1.5): 乱数(n) の n は 1 以上の整数にします。n が 1.5 なので、0 から 0.5 までの小数にして続けます。',
            '乱数(1.5): 乱数(n) の n は 1 いじょうの せいすうに します。n が 1.5 なので、0 から 0.5 までの しょうすうに して つづけます。',
            '乱数(1.5): the n of 乱数(n) must be an integer of 1 or more. As n is 1.5, it goes on with a decimal from 0 to 0.5.',
        ]);
        // n - 1 is tidied as the check tidies n (not -0.30000000000000004).
        expect(allLocales(describeViolation(calcEvent('C7', 'randomBelowOne', { n: 0.7, to: 0.7 - 1 })))[0]).toBe(
            '乱数(0.7): 乱数(n) の n は 1 以上の整数にします。n が 0.7 なので、-0.3 から 0 までの小数にして続けます。',
        );
    });
});

describe('runtimeWarningKey', () => {
    test('groups by the line and the check (D3)', () => {
        expect(runtimeWarningKey({ checkId: 'C1', line: 4, blockId: 'a' })).toBe(
            runtimeWarningKey({ checkId: 'C1', line: 4, blockId: 'b' }),
        );
        expect(runtimeWarningKey({ checkId: 'C1', line: 4 })).not.toBe(runtimeWarningKey({ checkId: 'C2', line: 4 }));
    });

    test('groups by the block when the line is not known', () => {
        expect(runtimeWarningKey({ checkId: 'C1', line: null, blockId: 'a' })).not.toBe(
            runtimeWarningKey({ checkId: 'C1', line: null, blockId: 'b' }),
        );
    });
});

describe('blockLineResolver', () => {
    const rubyLines = new Map([
        ['say', 5],
        ['loop', 4],
    ]);
    const sourceMap = { rubyLineToDnclLine: (rubyLine) => rubyLine - 1 };
    const resolve = blockLineResolver({
        rubyLineOfBlock: (id) => rubyLines.get(id) || null,
        sourceMap,
        blocks: sayBlocks,
    });

    test('finds the Japanese line of a block, through its parents', () => {
        expect(resolve('say')).toBe(4);
        expect(resolve('letter')).toBe(4);
    });

    test('gives null when the line cannot be found', () => {
        expect(resolve('letter2')).toBeNull();
        expect(resolve(null)).toBeNull();
        expect(blockLineResolver({ rubyLineOfBlock: () => 5, sourceMap: null, blocks: sayBlocks })('say')).toBeNull();
    });
});

describe('relocateLine', () => {
    const before = ['回数 = 0', '表示する(A[1])', '回数 += 1'];

    test('keeps the line when the text is the same', () => {
        expect(relocateLine(2, before, before)).toBe(2);
    });

    test('follows the line when the program was written again with lines moved', () => {
        expect(relocateLine(2, before, ['# メモ', '回数 = 0', '  表示する(A[1])', '回数 += 1'])).toBe(3);
    });

    test('gives null when the line is gone', () => {
        expect(relocateLine(2, before, ['回数 = 0', '回数 += 1'])).toBeNull();
        expect(relocateLine(null, before, before)).toBeNull();
    });
});

describe('the clone limit and a name that is not there (C9, C10)', () => {
    // The Japanese mode cannot write these blocks, but the other sprites of a project can
    // have them: the words do not write the block in Japanese.
    test('tells them without writing the block', () => {
        const clone = describeViolation({
            checkId: 'C9',
            message: 'cloneLimit',
            blockId: 'b',
            values: { name: 'Cat', limit: 300 },
        });
        expect(runtimeWarningText(clone, jaIntl)).toBe(
            'クローンは 300 個までです。もう 300 個あるので、クローンを作らずに続けます。',
        );
        const name = describeViolation({
            checkId: 'C10',
            message: 'nameNotFound',
            blockId: 'b',
            values: { kind: 'sprite', name: 'Dog', result: false },
        });
        expect(runtimeWarningText(name, jaIntl)).toBe('スプライト "Dog" はありません。false として続けます。');
        const message = describeViolation({
            checkId: 'C10',
            message: 'nameNotFound',
            blockId: 'b',
            values: { kind: 'message', name: 'start' },
        });
        expect(runtimeWarningText(message, intlOf('en', en))).toBe(
            'No script receives the message "start". It goes on without doing anything.',
        );
        expect(runtimeWarningText(message, intlOf('ja-Hira', jaHira))).toBe(
            'メッセージ "start" を うけとる スクリプトが ありません。なにも せずに つづけます。',
        );
    });
});

describe('the words when a run of the Japanese tab stopped at a warning (Issue #4432)', () => {
    const KEYS = [
        'indexOutOfRange',
        'indexNotInteger',
        'listLimit',
        'divisionByZero',
        'textInCalculation',
        'textToInteger',
        'sqrtOfNegative',
        'randomBelowOne',
        'cloneLimit',
        'nameNotFound',
    ];
    const VALUES = {
        expression: 'A[3]',
        index: 3,
        name: 'A',
        length: 3,
        first: 0,
        last: 2,
        used: 1,
        limit: 200000,
        result: 'x',
        value: 'x',
        n: 0,
        to: 1,
        kind: 'x',
        empty: 'x',
        operation: 'read',
        reason: 'x',
        count: 'x',
        source: 'x',
        range: 'x',
    };
    const LOCALES = [
        ['ja', ja, 'ここで止めました。', '続けます'],
        ['ja-Hira', jaHira, 'ここで とめました。', 'つづけます'],
        ['en', en, 'It stopped here.', 'goes on'],
    ];

    test.each(LOCALES)('%s: says it stopped there instead of how it goes on', (locale, messages, stopped, goesOn) => {
        const intl = intlOf(locale, messages);
        for (const key of KEYS) {
            const id = `gui.dnclRuntimeWarning.${key}`;
            const text = intl.formatMessage({ id, defaultMessage: id }, { ...VALUES, stopped: 'yes' });
            expect(`${key}: ${text}`).toContain(stopped);
            expect(text).not.toContain(goesOn);
            const going = intl.formatMessage({ id, defaultMessage: id }, { ...VALUES, stopped: 'no' });
            expect(`${key}: ${going}`).not.toContain(stopped);
        }
    });

    test('runtimeWarningText puts it in words with the option stopped', () => {
        const described = describeViolation(
            calcEvent('C3', 'divisionByZero', { operation: 'divide', left: 7, right: 0, result: 'Infinity' }),
        );
        expect(runtimeWarningText(described, jaIntl, { stopped: true })).toBe(
            '7 / 0: 0 で割ることはできません。ここで止めました。',
        );
        expect(runtimeWarningText(described, jaIntl)).toBe(
            '7 / 0: 0 で割ることはできません。結果を Infinity として続けます。',
        );
    });
});
