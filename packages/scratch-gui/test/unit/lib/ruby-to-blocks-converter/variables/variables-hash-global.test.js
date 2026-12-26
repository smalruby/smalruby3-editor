// === Smalruby: This file is Smalruby-specific (Ruby hash syntax for Scratch lists) ===
import RubyToBlocksConverter from '../../../../../src/lib/ruby-to-blocks-converter';
import { convertAndExpectToEqualBlocks, expectedInfo } from '../../../../helpers/expect-to-equal-blocks';

describe('RubyToBlocksConverter/Variables/HashSyntax', () => {
    let converter;
    let target;

    beforeEach(() => {
        converter = new RubyToBlocksConverter(null, { version: '2' });
        target = null;
    });

    describe('$a - global hash with symbol keys', () => {
        const varName = '$a';

        test('hash literal $a = {name: "Alice", age: 30} generates clear + push blocks', async () => {
            const code = `${varName} = {name: "Alice", age: 30}`;
            const expected = [
                {
                    opcode: 'data_deletealloflist',
                    fields: [
                        {
                            name: 'LIST',
                            list: '$_hash_a_keys_',
                        },
                    ],
                    comment: { text: '@ruby:hash:literal:2', minimized: true },
                    next: {
                        opcode: 'data_deletealloflist',
                        fields: [
                            {
                                name: 'LIST',
                                list: '$_hash_a_values_',
                            },
                        ],
                        comment: { text: '@ruby:hash:literal:values', minimized: true },
                        next: {
                            opcode: 'data_addtolist',
                            fields: [
                                {
                                    name: 'LIST',
                                    list: '$_hash_a_keys_',
                                },
                            ],
                            inputs: [
                                {
                                    name: 'ITEM',
                                    block: expectedInfo.makeText(':name'),
                                },
                            ],
                            comment: { text: '@ruby:hash:literal:key:sym', minimized: true },
                            next: {
                                opcode: 'data_addtolist',
                                fields: [
                                    {
                                        name: 'LIST',
                                        list: '$_hash_a_values_',
                                    },
                                ],
                                inputs: [
                                    {
                                        name: 'ITEM',
                                        block: expectedInfo.makeText('Alice'),
                                    },
                                ],
                                comment: { text: '@ruby:hash:literal:value', minimized: true },
                                next: {
                                    opcode: 'data_addtolist',
                                    fields: [
                                        {
                                            name: 'LIST',
                                            list: '$_hash_a_keys_',
                                        },
                                    ],
                                    inputs: [
                                        {
                                            name: 'ITEM',
                                            block: expectedInfo.makeText(':age'),
                                        },
                                    ],
                                    comment: { text: '@ruby:hash:literal:key:sym', minimized: true },
                                    next: {
                                        opcode: 'data_addtolist',
                                        fields: [
                                            {
                                                name: 'LIST',
                                                list: '$_hash_a_values_',
                                            },
                                        ],
                                        inputs: [
                                            {
                                                name: 'ITEM',
                                                block: expectedInfo.makeText('30'),
                                            },
                                        ],
                                        comment: { text: '@ruby:hash:literal:value', minimized: true },
                                    },
                                },
                            },
                        },
                    },
                },
            ];
            await convertAndExpectToEqualBlocks(converter, target, code, expected);
        });

        test('empty hash literal $a = {} generates clear blocks only', async () => {
            const code = `${varName} = {}`;
            const expected = [
                {
                    opcode: 'data_deletealloflist',
                    fields: [
                        {
                            name: 'LIST',
                            list: '$_hash_a_keys_',
                        },
                    ],
                    comment: { text: '@ruby:hash:literal:0', minimized: true },
                    next: {
                        opcode: 'data_deletealloflist',
                        fields: [
                            {
                                name: 'LIST',
                                list: '$_hash_a_values_',
                            },
                        ],
                        comment: { text: '@ruby:hash:literal:values', minimized: true },
                    },
                },
            ];
            await convertAndExpectToEqualBlocks(converter, target, code, expected);
        });

        test('hash literal with string keys $a = {"foo" => "bar"}', async () => {
            const code = `${varName} = {"foo" => "bar"}`;
            const expected = [
                {
                    opcode: 'data_deletealloflist',
                    fields: [
                        {
                            name: 'LIST',
                            list: '$_hash_a_keys_',
                        },
                    ],
                    comment: { text: '@ruby:hash:literal:1', minimized: true },
                    next: {
                        opcode: 'data_deletealloflist',
                        fields: [
                            {
                                name: 'LIST',
                                list: '$_hash_a_values_',
                            },
                        ],
                        comment: { text: '@ruby:hash:literal:values', minimized: true },
                        next: {
                            opcode: 'data_addtolist',
                            fields: [
                                {
                                    name: 'LIST',
                                    list: '$_hash_a_keys_',
                                },
                            ],
                            inputs: [
                                {
                                    name: 'ITEM',
                                    block: expectedInfo.makeText('foo'),
                                },
                            ],
                            comment: { text: '@ruby:hash:literal:key:str', minimized: true },
                            next: {
                                opcode: 'data_addtolist',
                                fields: [
                                    {
                                        name: 'LIST',
                                        list: '$_hash_a_values_',
                                    },
                                ],
                                inputs: [
                                    {
                                        name: 'ITEM',
                                        block: expectedInfo.makeText('bar'),
                                    },
                                ],
                                comment: { text: '@ruby:hash:literal:value', minimized: true },
                            },
                        },
                    },
                },
            ];
            await convertAndExpectToEqualBlocks(converter, target, code, expected);
        });

        test('hash literal with hash rocket symbol key $a = {:name => "Alice"}', async () => {
            const code = `${varName} = {:name => "Alice"}`;
            const expected = [
                {
                    opcode: 'data_deletealloflist',
                    fields: [
                        {
                            name: 'LIST',
                            list: '$_hash_a_keys_',
                        },
                    ],
                    comment: { text: '@ruby:hash:literal:1', minimized: true },
                    next: {
                        opcode: 'data_deletealloflist',
                        fields: [
                            {
                                name: 'LIST',
                                list: '$_hash_a_values_',
                            },
                        ],
                        comment: { text: '@ruby:hash:literal:values', minimized: true },
                        next: {
                            opcode: 'data_addtolist',
                            fields: [
                                {
                                    name: 'LIST',
                                    list: '$_hash_a_keys_',
                                },
                            ],
                            inputs: [
                                {
                                    name: 'ITEM',
                                    block: expectedInfo.makeText(':name'),
                                },
                            ],
                            comment: { text: '@ruby:hash:literal:key:sym', minimized: true },
                            next: {
                                opcode: 'data_addtolist',
                                fields: [
                                    {
                                        name: 'LIST',
                                        list: '$_hash_a_values_',
                                    },
                                ],
                                inputs: [
                                    {
                                        name: 'ITEM',
                                        block: expectedInfo.makeText('Alice'),
                                    },
                                ],
                                comment: { text: '@ruby:hash:literal:value', minimized: true },
                            },
                        },
                    },
                },
            ];
            await convertAndExpectToEqualBlocks(converter, target, code, expected);
        });
    });

    describe('$a - hash read with symbol key', () => {
        test('$a[:name] generates data_itemoflist with data_itemnumoflist', async () => {
            const code = '$a = {name: "Alice"}\nsay($a[:name])';
            const res = await converter.targetCodeToBlocks(target, code);
            expect(converter.errors).toHaveLength(0);
            expect(res).toBeTruthy();

            const blockIds = Object.keys(converter.blocks);
            const blocks = blockIds.map((id) => converter.blocks[id]);

            // Find data_itemoflist block (hash get)
            const itemBlock = blocks.find((b) => b.opcode === 'data_itemoflist');
            expect(itemBlock).toBeTruthy();

            // Verify it has @ruby:hash:get:sym comment
            const itemComment = converter._context.comments[itemBlock.comment];
            expect(itemComment.text).toBe('@ruby:hash:get:sym');

            // Verify it references the values list
            expect(itemBlock.fields.LIST.value).toBe('_hash_a_values_');

            // Find data_itemnumoflist block (key lookup)
            const numBlock = blocks.find((b) => b.opcode === 'data_itemnumoflist');
            expect(numBlock).toBeTruthy();
            // Verify it references the keys list
            expect(numBlock.fields.LIST.value).toBe('_hash_a_keys_');
        });

        test('$a["foo"] generates data_itemoflist with string key', async () => {
            const code = '$a = {"foo" => "bar"}\nsay($a["foo"])';
            const res = await converter.targetCodeToBlocks(target, code);
            expect(converter.errors).toHaveLength(0);
            expect(res).toBeTruthy();

            const blockIds = Object.keys(converter.blocks);
            const blocks = blockIds.map((id) => converter.blocks[id]);

            const itemBlock = blocks.find((b) => b.opcode === 'data_itemoflist');
            expect(itemBlock).toBeTruthy();

            const itemComment = converter._context.comments[itemBlock.comment];
            expect(itemComment.text).toBe('@ruby:hash:get:str');
        });
    });

    describe('$a - hash write (upsert) with symbol key', () => {
        test('$a[:name] = "Bob" adds the value before it deletes the old pair (#4930)', async () => {
            const code = '$a = {name: "Alice"}\n$a[:name] = "Bob"';
            const res = await converter.targetCodeToBlocks(target, code);
            expect(converter.errors).toHaveLength(0);
            expect(res).toBeTruthy();

            const markerOf = (b) => (b.comment ? converter._context.comments[b.comment].text : null);
            let block = Object.values(converter.blocks).find((b) => markerOf(b) === '@ruby:hash:set:sym');
            const chain = [];
            while (block) {
                chain.push([block.opcode, block.fields.LIST.value, markerOf(block)]);
                block = converter.blocks[block.next];
            }
            expect(chain).toEqual([
                ['data_addtolist', '_hash_a_values_', '@ruby:hash:set:sym'],
                ['data_deleteoflist', '_hash_a_values_', '@ruby:hash:set:delete:value'],
                ['data_deleteoflist', '_hash_a_keys_', '@ruby:hash:set:delete:key'],
                ['data_addtolist', '_hash_a_keys_', '@ruby:hash:set:push:key'],
            ]);
        });

        test('$a["foo"] = "baz" marks a string key', async () => {
            const code = '$a = {"foo" => "bar"}\n$a["foo"] = "baz"';
            const res = await converter.targetCodeToBlocks(target, code);
            expect(converter.errors).toHaveLength(0);
            expect(res).toBeTruthy();

            const blockIds = Object.keys(converter.blocks);
            const blocks = blockIds.map((id) => converter.blocks[id]);

            const setBlock = blocks.find((b) => {
                const c = converter._context.comments[b.comment];
                return c && c.text === '@ruby:hash:set:str';
            });
            expect(setBlock).toBeTruthy();
        });
    });

    describe('v1 version gating', () => {
        let v1Converter;

        beforeEach(() => {
            v1Converter = new RubyToBlocksConverter(null, { version: '1' });
        });

        test('hash literal in v1 throws error', async () => {
            const code = '$a = {name: "Alice"}';
            await v1Converter.targetCodeToBlocks(null, code);
            expect(v1Converter.errors).toHaveLength(1);
            expect(v1Converter.errors[0].text).toMatch(/Hash syntax is only available in Ruby version 2/);
        });

        test('hash read in v1 throws error', async () => {
            const code = '$a[:name]';
            await v1Converter.targetCodeToBlocks(null, code);
            expect(v1Converter.errors).toHaveLength(1);
            expect(v1Converter.errors[0].text).toMatch(/Hash syntax is only available in Ruby version 2/);
        });

        test('hash write in v1 throws error', async () => {
            const code = '$a[:name] = "Bob"';
            await v1Converter.targetCodeToBlocks(null, code);
            expect(v1Converter.errors).toHaveLength(1);
            expect(v1Converter.errors[0].text).toMatch(/Hash syntax is only available in Ruby version 2/);
        });
    });

    describe('@a - instance hash', () => {
        test('hash literal @a = {x: 1} generates correct list names', async () => {
            const code = '@a = {x: 1}';
            const expected = [
                {
                    opcode: 'data_deletealloflist',
                    fields: [
                        {
                            name: 'LIST',
                            list: '@_hash_a_keys_',
                        },
                    ],
                    comment: { text: '@ruby:hash:literal:1', minimized: true },
                    next: {
                        opcode: 'data_deletealloflist',
                        fields: [
                            {
                                name: 'LIST',
                                list: '@_hash_a_values_',
                            },
                        ],
                        comment: { text: '@ruby:hash:literal:values', minimized: true },
                        next: {
                            opcode: 'data_addtolist',
                            fields: [
                                {
                                    name: 'LIST',
                                    list: '@_hash_a_keys_',
                                },
                            ],
                            inputs: [
                                {
                                    name: 'ITEM',
                                    block: expectedInfo.makeText(':x'),
                                },
                            ],
                            comment: { text: '@ruby:hash:literal:key:sym', minimized: true },
                            next: {
                                opcode: 'data_addtolist',
                                fields: [
                                    {
                                        name: 'LIST',
                                        list: '@_hash_a_values_',
                                    },
                                ],
                                inputs: [
                                    {
                                        name: 'ITEM',
                                        block: expectedInfo.makeText('1'),
                                    },
                                ],
                                comment: { text: '@ruby:hash:literal:value', minimized: true },
                            },
                        },
                    },
                },
            ];
            await convertAndExpectToEqualBlocks(converter, target, code, expected);
        });
    });
});
