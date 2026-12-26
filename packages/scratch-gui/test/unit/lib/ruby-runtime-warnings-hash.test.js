/* eslint-env jest */
// The runtime warnings of the Ruby mode in a hash (`@h[:x]`, `@h[:x] = 1`): Scratch has no hash, so the
// conversion makes it of a list of keys and a list of values (docs/ruby-editor/bridging-patterns.md, P5),
// and a key that is not in the hash reaches their blocks as the index 0 (issue #4434).
import { createIntl } from 'react-intl';
import {
    describeRubyViolation,
    rubyExceptionOf,
    rubyRuntimeWarningText,
} from '../../../src/lib/ruby-runtime-warnings';
import en from '../../../src/locales/en';
import ja from '../../../src/locales/ja';
import jaHira from '../../../src/locales/ja-Hira';

const enIntl = createIntl({ locale: 'en', messages: en });
const jaIntl = createIntl({ locale: 'ja', messages: ja });
const jaHiraIntl = createIntl({ locale: 'ja-Hira', messages: jaHira });

// A block container like the one of a VM target (`getBlock` and the blocks by id).
const blocksOf = (blocks) => ({ _blocks: blocks, getBlock: (id) => blocks[id] });

const listField = (id, value) => ({ LIST: { name: 'LIST', id, value } });

// `@h[<key>]` as the conversion makes it (variable-hash-ops.js `convertHashGet`): the item of the values
// list at the place of the key in the keys list.
const hashGet = (id, { keys, values, key, comment }) => ({
    [id]: {
        id,
        opcode: 'data_itemoflist',
        parent: null,
        comment,
        fields: listField(values.id, values.name),
        inputs: { INDEX: { name: 'INDEX', block: `${id}Num`, shadow: `${id}Shadow` } },
    },
    [`${id}Shadow`]: { id: `${id}Shadow`, opcode: 'math_integer', shadow: true, parent: id, fields: {} },
    [`${id}Num`]: {
        id: `${id}Num`,
        opcode: 'data_itemnumoflist',
        parent: id,
        fields: listField(keys.id, keys.name),
        inputs: { ITEM: { name: 'ITEM', block: `${id}Key`, shadow: `${id}Key` } },
    },
    [`${id}Key`]: {
        id: `${id}Key`,
        opcode: 'text',
        shadow: true,
        parent: `${id}Num`,
        fields: { TEXT: { value: key } },
    },
});

// The push of the key of `@h[<key>] = 1` (`convertHashSet`).
const hashPushKey = (id, { keys, key, comment }) => ({
    [id]: {
        id,
        opcode: 'data_addtolist',
        parent: null,
        comment,
        fields: listField(keys.id, keys.name),
        inputs: { ITEM: { name: 'ITEM', block: `${id}Key`, shadow: `${id}Key` } },
    },
    [`${id}Key`]: { id: `${id}Key`, opcode: 'text', shadow: true, parent: id, fields: { TEXT: { value: key } } },
});

const KEYS = { id: 'k1', name: '_hash_h_keys_' };
const VALUES = { id: 'v1', name: '_hash_h_values_' };
const LOCAL_KEYS = { id: 'k2', name: '__hash_g_keys__1_' };
const LOCAL_VALUES = { id: 'v2', name: '__hash_g_values__1_' };
// `@a` is never made a hash: `@a = 5` then `@a[:x]`. `@n` is never set at all: `@n[:x]` (`@n = {}` is forgotten).
const A_KEYS = { id: 'k3', name: '_hash_a_keys_' };
const A_VALUES = { id: 'v3', name: '_hash_a_values_' };
const A_VARIABLE = { id: 'a1', name: 'a', type: '' };
const N_KEYS = { id: 'k4', name: '_hash_n_keys_' };
const N_VALUES = { id: 'v4', name: '_hash_n_values_' };
const N_VARIABLE = { id: 'n1', name: 'n', type: '' };

const listsOf = (...lists) => Object.fromEntries(lists.map((list) => [list.id, { ...list, type: 'list' }]));

const sprite = {
    isStage: false,
    variables: {
        ...listsOf(KEYS, VALUES, LOCAL_KEYS, LOCAL_VALUES, A_KEYS, A_VALUES, N_KEYS, N_VALUES),
        a1: A_VARIABLE,
        n1: N_VARIABLE,
    },
    comments: {
        cGet: { text: '@ruby:hash:get:sym' },
        cGetStr: { text: '@ruby:hash:get:str' },
        cLocal: { text: '@ruby:lvar:g:1,@ruby:hash:get:sym' },
        cLiteral: { text: '@ruby:hash:literal:1' },
        cSetFirst: { text: '@ruby:hash:set:sym' },
        cDeleteValue: { text: '@ruby:hash:set:delete:value' },
        cDeleteKey: { text: '@ruby:hash:set:delete:key' },
        cPushKey: { text: '@ruby:hash:set:push:key' },
        cPushValue: { text: '@ruby:hash:set:push:value' },
        cLocalLiteral: { text: '@ruby:lvar:g:1,@ruby:hash:literal:0' },
    },
    blocks: blocksOf({
        // `@h = {a: 1}`: the keys list is made (and the hash with it).
        literal: {
            id: 'literal',
            opcode: 'data_deletealloflist',
            parent: null,
            comment: 'cLiteral',
            fields: listField(KEYS.id, KEYS.name),
        },
        // `g = {}` in a script.
        localLiteral: {
            id: 'localLiteral',
            opcode: 'data_deletealloflist',
            parent: null,
            comment: 'cLocalLiteral',
            fields: listField(LOCAL_KEYS.id, LOCAL_KEYS.name),
        },
        ...hashGet('get', { keys: KEYS, values: VALUES, key: ':x', comment: 'cGet' }),
        ...hashGet('getStr', { keys: KEYS, values: VALUES, key: 'x', comment: 'cGetStr' }),
        ...hashGet('getLocal', { keys: LOCAL_KEYS, values: LOCAL_VALUES, key: ':x', comment: 'cLocal' }),
        ...hashGet('getA', { keys: A_KEYS, values: A_VALUES, key: ':x', comment: 'cGet' }),
        ...hashGet('getN', { keys: N_KEYS, values: N_VALUES, key: ':x', comment: 'cGet' }),
        ...hashGet('getQuoted', { keys: KEYS, values: VALUES, key: ':a b', comment: 'cGet' }),
        // `@a = 5`.
        setA: {
            id: 'setA',
            opcode: 'data_setvariableto',
            parent: null,
            fields: { VARIABLE: { name: 'VARIABLE', id: A_VARIABLE.id, value: 'a' } },
        },
        // `@h[:y] = 1`: delete the old pair, then push the key and the value.
        setFirst: {
            id: 'setFirst',
            opcode: 'data_deleteoflist',
            parent: null,
            comment: 'cSetFirst',
            fields: listField(VALUES.id, VALUES.name),
        },
        deleteKey: {
            id: 'deleteKey',
            opcode: 'data_deleteoflist',
            parent: 'setFirst',
            comment: 'cDeleteKey',
            fields: listField(KEYS.id, KEYS.name),
        },
        ...hashPushKey('pushKey', { keys: KEYS, key: ':y', comment: 'cPushKey' }),
        pushValue: {
            id: 'pushValue',
            opcode: 'data_addtolist',
            parent: 'pushKey',
            comment: 'cPushValue',
            fields: listField(VALUES.id, VALUES.name),
        },
    }),
};

const stage = { isStage: true, variables: {}, comments: {}, blocks: blocksOf({}) };
const targets = { target: sprite, stage };

const readEvent = (blockId, name = VALUES.name, length = 1) => ({
    checkId: 'C1',
    message: 'indexOutOfRange',
    opcode: 'data_itemoflist',
    blockId,
    values: { kind: 'list', operation: 'read', index: 0, length, name },
});

const text = (event, intl = enIntl, options = {}) =>
    rubyRuntimeWarningText(describeRubyViolation(event, targets), intl, options);

describe('describeRubyViolation in a hash', () => {
    test('tells a key that is not in the hash (`@h[:x]`), which is nil in Ruby', () => {
        expect(text(readEvent('get'))).toBe(
            '@h[:x]: @h has no key :x. It goes on with an empty value. In Ruby, it is nil.',
        );
        expect(text(readEvent('get'), jaIntl)).toBe(
            '@h[:x]: @h に :x のキーはありません。空の値として続けます。Ruby では nil になります。',
        );
        expect(text(readEvent('get'), jaHiraIntl)).toBe(
            '@h[:x]: @h に :x の キーは ありません。からの あたいとして つづけます。Ruby では nil に なります。',
        );
    });

    test('writes a string key in quotes and a local hash by its own name', () => {
        expect(text(readEvent('getStr'))).toBe(
            '@h["x"]: @h has no key "x". It goes on with an empty value. In Ruby, it is nil.',
        );
        expect(text(readEvent('getLocal', LOCAL_VALUES.name))).toBe(
            'g[:x]: g has no key :x. It goes on with an empty value. In Ruby, it is nil.',
        );
    });

    test('says that the run of the Ruby tab stopped it, and names KeyError, the exception of fetch', () => {
        const described = describeRubyViolation(readEvent('get'), targets);
        expect(described.rubyStops).toBe(false);
        expect(rubyExceptionOf(described)).toEqual({ name: 'KeyError', message: 'key not found: :x' });
        expect(text(readEvent('get'), jaIntl, { stopped: true })).toBe(
            '@h[:x]: @h に :x のキーはありません。ここで止めました。' +
                '止めたのはルビーのタブで実行したからで、Ruby ではここで止まりません。Ruby では nil になります。' +
                'KeyError は、Ruby の fetch で無いキーを指したときの例外です。',
        );
    });

    test('tells a variable that is never made a hash (`@a = 5` then `@a[:x]`), where Ruby stops', () => {
        const event = readEvent('getA', A_VALUES.name, 0);
        expect(text(event, jaIntl)).toBe(
            '@a[:x]: @a にはハッシュが入っていません（@a = {} のように入れます）。空の値として続けます。' +
                'Ruby では、ハッシュでない値（配列・数・nil など）にキーを使うと、TypeError か NoMethodError で止まります。',
        );
        expect(text(event)).toBe(
            '@a[:x]: no hash is put in @a (put one in such as @a = {}). It goes on with an empty value. ' +
                'In Ruby, a key used on a value that is not a hash (an array, a number, nil, ...) stops with TypeError or NoMethodError.',
        );
        const described = describeRubyViolation(event, targets);
        expect(described.rubyStops).toBe(true);
        expect(rubyExceptionOf(described)).toEqual({ name: 'TypeError', message: null });
    });

    test('names NoMethodError for a variable that is never set (`@n[:x]` without `@n = {}`): it is nil[:x]', () => {
        const event = readEvent('getN', N_VALUES.name, 0);
        expect(text(event)).toBe(
            '@n[:x]: no hash is put in @n (put one in such as @n = {}). It goes on with an empty value. ' +
                'In Ruby, a key used on a value that is not a hash (an array, a number, nil, ...) stops with TypeError or NoMethodError.',
        );
        const described = describeRubyViolation(event, targets);
        expect(described.rubyStops).toBe(true);
        expect(rubyExceptionOf(described)).toEqual({
            name: 'NoMethodError',
            message: "undefined method '[]' for nil",
        });
    });

    describe('a string key of a variable with a string in it (`@a = "abc"` then `@a["x"]`)', () => {
        // The sprite with other blocks that set `@a`, and the value `@a` has now.
        const spriteWith = (setters, value) => ({
            ...sprite,
            variables: { ...sprite.variables, a1: { ...A_VARIABLE, value } },
            comments: {
                ...sprite.comments,
                cSymbol: { text: '@ruby:symbol:abc' },
                cNumber: { text: '@ruby:number:VALUE' },
            },
            blocks: blocksOf({
                ...hashGet('getA', { keys: A_KEYS, values: A_VALUES, key: ':x', comment: 'cGet' }),
                ...hashGet('getAStr', { keys: A_KEYS, values: A_VALUES, key: 'x', comment: 'cGetStr' }),
                ...Object.fromEntries(
                    setters.flatMap(({ setComment, ...setter }, i) => [
                        [
                            `set${i}`,
                            {
                                id: `set${i}`,
                                opcode: 'data_setvariableto',
                                parent: null,
                                comment: setComment,
                                fields: { VARIABLE: { name: 'VARIABLE', id: A_VARIABLE.id, value: 'a' } },
                                inputs: { VALUE: { name: 'VALUE', block: `value${i}`, shadow: null } },
                            },
                        ],
                        [`value${i}`, { id: `value${i}`, parent: `set${i}`, fields: {}, ...setter }],
                    ]),
                ),
            }),
        });
        const literal = (value) => ({ opcode: 'text', fields: { TEXT: { name: 'TEXT', value } } });
        // `@a = 1e400`: the text "Infinity" and the mark of a number on the block (issue #4718).
        const tooBig = (value) => ({ ...literal(value), setComment: 'cNumber' });
        const describe1 = (blockId, target) =>
            describeRubyViolation(readEvent(blockId, A_VALUES.name, 0), { target, stage });

        test('does not say that Ruby stops, and names no exception of Ruby', () => {
            const described = describe1('getAStr', spriteWith([literal('abc')], 'abc'));
            expect(described.rubyStops).toBe(false);
            expect(rubyExceptionOf(described)).toEqual({ name: 'RuntimeError', message: null });
            expect(rubyRuntimeWarningText(described, jaIntl)).toBe(
                '@a["x"]: @a にはハッシュが入っていません（@a = {} のように入れます）。空の値として続けます。' +
                    'Ruby では、文字列に文字列のキーを使うと、その文字が入っていればその文字に、無ければ nil になります。',
            );
            expect(rubyRuntimeWarningText(described, jaIntl, { stopped: true })).toBe(
                '@a["x"]: @a にはハッシュが入っていません（@a = {} のように入れます）。ここで止めました。' +
                    '止めたのはルビーのタブで実行したからで、Ruby ではここで止まりません。' +
                    'Ruby では、文字列に文字列のキーを使うと、その文字が入っていればその文字に、無ければ nil になります。',
            );
            expect(rubyRuntimeWarningText(described, enIntl)).toBe(
                '@a["x"]: no hash is put in @a (put one in such as @a = {}). It goes on with an empty value. ' +
                    'In Ruby, a string key used on a string gives that text when the string has it, and nil when it does not.',
            );
            expect(rubyRuntimeWarningText(described, jaHiraIntl)).toBe(
                '@a["x"]: @a には ハッシュが はいって いません（@a = {} のように いれます）。からの あたいとして つづけます。' +
                    'Ruby では、もじれつに もじれつの キーを つかうと、その もじが はいって いれば その もじに、なければ nil に なります。',
            );
        });

        test.each([
            ['a symbol key of a string', 'getA', [literal('abc')], 'abc'],
            ['a string key of a number', 'getAStr', [literal('5')], '5'],
            ['a string key of a number that a calculation gave', 'getAStr', [{ opcode: 'operator_add' }], 3],
            ['a string key when the number is the last put in', 'getAStr', [literal('abc'), literal('5')], '5'],
            ['a string key of a number too big for a Float', 'getAStr', [tooBig('Infinity')], 'Infinity'],
            ['a string key of a negative one', 'getAStr', [tooBig('-Infinity')], '-Infinity'],
            ['one that is the last put in', 'getAStr', [literal('abc'), tooBig('Infinity')], 'Infinity'],
            ['one that comes from another variable', 'getAStr', [{ opcode: 'data_variable' }], 'Infinity'],
        ])('keeps TypeError for %s', (_name, blockId, setters, value) => {
            const described = describe1(blockId, spriteWith(setters, value));
            expect(described.rubyStops).toBe(true);
            expect(rubyExceptionOf(described)).toEqual({ name: 'TypeError', message: null });
        });

        test.each([
            ['answer, also when it is a number', [{ opcode: 'sensing_answer' }], '5'],
            ['an empty string', [literal('')], ''],
            ['the string "Infinity"', [literal('Infinity')], 'Infinity'],
            ['a symbol', [{ opcode: 'data_itemnumoflist', comment: 'cSymbol' }], 1],
            ['another variable with a string in it', [{ opcode: 'data_variable' }], 'abc'],
            ['the string that is the last put in', [literal('5'), literal('abc')], 'abc'],
        ])('does not say that Ruby stops for %s', (_name, setters, value) => {
            expect(describe1('getAStr', spriteWith(setters, value)).rubyStops).toBe(false);
        });
    });

    test('writes a symbol that needs quotes as Ruby does (`:"a b"`)', () => {
        expect(text(readEvent('getQuoted'))).toBe(
            '@h[:"a b"]: @h has no key :"a b". It goes on with an empty value. In Ruby, it is nil.',
        );
    });

    test.each([
        [':+', '@h[:+]'],
        [':a=', '@h[:a=]'],
        [':😀', '@h[:😀]'],
        [':a-b', '@h[:"a-b"]'],
    ])('writes the symbol %s as the Ruby tab writes its code', (key, expression) => {
        const target = {
            ...sprite,
            blocks: blocksOf({
                literal: sprite.blocks._blocks.literal,
                ...hashGet('get', { keys: KEYS, values: VALUES, key, comment: 'cGet' }),
            }),
        };
        expect(describeRubyViolation(readEvent('get'), { target, stage }).expression).toBe(expression);
    });

    test('takes a hash of the stage (`$h`) as made: another sprite can make it', () => {
        const gKeys = { id: 'gk', name: '_hash_h_keys_' };
        const gValues = { id: 'gv', name: '_hash_h_values_' };
        const onStage = { ...stage, variables: listsOf(gKeys, gValues) };
        const ranOn = {
            ...sprite,
            variables: {},
            blocks: blocksOf(hashGet('get', { keys: gKeys, values: gValues, key: ':x', comment: 'cGet' })),
        };
        const described = describeRubyViolation(readEvent('get'), { target: ranOn, stage: onStage });
        expect(rubyRuntimeWarningText(described, enIntl)).toBe(
            '$h[:x]: $h has no key :x. It goes on with an empty value. In Ruby, it is nil.',
        );
    });

    test('tells nothing for `@h[:y] = 1` of a key not in it: Ruby adds the key, and so do the blocks', () => {
        const remove = (blockId, name) => ({
            ...readEvent(blockId, name),
            opcode: 'data_deleteoflist',
            values: { kind: 'list', operation: 'delete', index: 0, length: 1, name },
        });
        expect(describeRubyViolation(remove('setFirst', VALUES.name), targets)).toBeNull();
        expect(describeRubyViolation(remove('deleteKey', KEYS.name), targets)).toBeNull();
    });

    test('tells a key that the hash has no room for, once for the key and not for its value', () => {
        const full = (blockId, name) => ({
            checkId: 'C8',
            message: 'listLimit',
            opcode: 'data_addtolist',
            blockId,
            values: { operation: 'add', length: 200000, limit: 200000, name },
        });
        expect(text(full('pushKey', KEYS.name), jaIntl)).toBe(
            '@h[:y] = …: ハッシュのキーは 200000 個までです。@h はもう 200000 個なので、:y を足さずに続けます。' +
                'Ruby のハッシュには、この上限はありません。',
        );
        expect(text(full('pushKey', KEYS.name))).toBe(
            '@h[:y] = …: a hash can have up to 200000 keys. @h already has 200000 keys, so it goes on without adding :y. ' +
                'In Ruby, a hash has no such limit.',
        );
        expect(text(full('pushKey', KEYS.name), jaHiraIntl)).toBe(
            '@h[:y] = …: ハッシュの キーは 200000 こまでです。@h は もう 200000 こなので、:y を たさずに つづけます。' +
                'Ruby の ハッシュには、この じょうげんは ありません。',
        );
        expect(describeRubyViolation(full('pushValue', VALUES.name), targets)).toBeNull();
    });

    test('takes the kind of the key of `@h[...] = 1` from the marker of its first block', () => {
        const chain = (setComment, key) => ({
            ...sprite,
            comments: { ...sprite.comments, cSetStr: { text: '@ruby:hash:set:str' } },
            blocks: blocksOf({
                setFirst: { ...sprite.blocks._blocks.setFirst, comment: setComment },
                deleteKey: sprite.blocks._blocks.deleteKey,
                ...hashPushKey('pushKey', { keys: KEYS, key, comment: 'cPushKey' }),
            }),
        });
        const event = {
            checkId: 'C8',
            message: 'listLimit',
            opcode: 'data_addtolist',
            blockId: 'pushKey',
            values: { operation: 'add', length: 200000, limit: 200000, name: KEYS.name },
        };
        const pushedUnder = (target) => {
            target.blocks._blocks.deleteKey = { ...target.blocks._blocks.deleteKey, parent: 'setFirst' };
            target.blocks._blocks.pushKey.parent = 'deleteKey';
            return rubyRuntimeWarningText(describeRubyViolation(event, { target, stage }), enIntl);
        };
        // `@h[":y"] = 2`: a string that looks like a symbol.
        expect(pushedUnder(chain('cSetStr', ':y'))).toMatch(/^@h\[":y"\] = …: /);
        // `@h[:"a b"] = 1`.
        expect(pushedUnder(chain('cSetFirst', ':a b'))).toMatch(/^@h\[:"a b"\] = …: /);
    });

    describe('the blocks that add the value first (#4930)', () => {
        const chainOf = (setComment, key) => {
            const pushed = hashPushKey('pushKey', { keys: KEYS, key, comment: 'cPushKey' });
            const { setFirst, deleteKey } = sprite.blocks._blocks;
            return {
                ...sprite,
                comments: { ...sprite.comments, cSetStr: { text: '@ruby:hash:set:str' } },
                blocks: blocksOf({
                    ...pushed,
                    setFirst: { ...setFirst, opcode: 'data_addtolist', comment: setComment },
                    deleteValue: { ...setFirst, id: 'deleteValue', parent: 'setFirst', comment: 'cDeleteValue' },
                    deleteKey: { ...deleteKey, parent: 'deleteValue' },
                    pushKey: { ...pushed.pushKey, parent: 'deleteKey' },
                }),
            };
        };
        const full = (blockId, name) => ({
            checkId: 'C8',
            message: 'listLimit',
            opcode: 'data_addtolist',
            blockId,
            values: { operation: 'add', length: 200000, limit: 200000, name },
        });

        test('takes the kind of the key from the marker of the first block', () => {
            const words = (target) =>
                rubyRuntimeWarningText(describeRubyViolation(full('pushKey', KEYS.name), { target, stage }), enIntl);
            expect(words(chainOf('cSetStr', ':y'))).toMatch(/^@h\[":y"\] = …: /);
            expect(words(chainOf('cSetFirst', ':a b'))).toMatch(/^@h\[:"a b"\] = …: /);
        });

        test('tells nothing for the value, nor for the delete of a key not in the hash', () => {
            const target = chainOf('cSetFirst', ':y');
            expect(describeRubyViolation(full('setFirst', VALUES.name), { target, stage })).toBeNull();
            const remove = {
                ...readEvent('deleteValue'),
                opcode: 'data_deleteoflist',
                values: { kind: 'list', operation: 'delete', index: 0, length: 1, name: VALUES.name },
            };
            expect(describeRubyViolation(remove, { target, stage })).toBeNull();
        });
    });

    test('keeps the words of an array that is not a hash', () => {
        const items = { id: 'l1', name: 'items', type: 'list' };
        const ranOn = {
            ...sprite,
            variables: { l1: items },
            blocks: blocksOf({
                item: { id: 'item', opcode: 'data_itemoflist', parent: null, fields: listField('l1', 'items') },
            }),
        };
        const described = describeRubyViolation(readEvent('item', 'items', 3), { target: ranOn, stage });
        expect(rubyRuntimeWarningText(described, enIntl)).toBe(
            '@items[-1]: the index -1 is out of range. @items has 3 items, so the index goes from 0 to 2. ' +
                'It goes on with an empty value. In Ruby, a negative index counts from the end (@items[-1] is the last item), ' +
                'but Smalruby does not count from the end.',
        );
    });
});
