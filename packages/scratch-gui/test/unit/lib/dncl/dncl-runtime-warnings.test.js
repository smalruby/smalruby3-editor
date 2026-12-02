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
