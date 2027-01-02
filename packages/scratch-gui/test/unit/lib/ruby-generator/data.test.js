import RubyGenerator from '../../../../src/lib/ruby-generator';
import DataBlocks from '../../../../src/lib/ruby-generator/data';

describe('RubyGenerator/Data', () => {
    beforeEach(() => {
        RubyGenerator.cache_ = {
            comments: {},
        };
        RubyGenerator.definitions_ = {};
        RubyGenerator.functionNames_ = {};
        RubyGenerator.emptyCallCache_ = {};
        RubyGenerator.currentTarget = null;
        // Default to v2 (plain $name array syntax) for the list tests below.
        // The v1 list("$name") wrapper form is covered in its own describe block.
        RubyGenerator.version = '2';
        DataBlocks(RubyGenerator);
    });

    describe('data_setvariableto', () => {
        const makeCompoundAssignmentTest = (operator, opcode, rhValue) => {
            const operatorBlock = {
                id: 'operator-block-id',
                opcode: opcode,
                inputs: {
                    NUM1: { block: 'num1-block-id' },
                    NUM2: { block: 'num2-block-id' },
                },
            };
            const readBlock = {
                id: 'num1-block-id',
                opcode: 'data_variable',
                fields: { VARIABLE: { id: 'var-id', value: 'a' } },
            };
            const block = {
                id: 'block-id',
                opcode: 'data_setvariableto',
                fields: {
                    VARIABLE: {
                        id: 'var-id',
                        value: 'a',
                    },
                },
                inputs: {
                    VALUE: {
                        block: 'operator-block-id',
                    },
                },
            };
            RubyGenerator.cache_.comments['block-id'] = { text: `@ruby:syntax:${operator}=` };
            RubyGenerator.variableName = jest.fn().mockReturnValue('@a');
            RubyGenerator.getFieldId = jest.fn().mockReturnValue('var-id');
            RubyGenerator.getBlock = jest.fn((id) => (id === 'num1-block-id' ? readBlock : operatorBlock));
            RubyGenerator.valueToCode = jest.fn().mockReturnValue(String(rhValue));
            RubyGenerator.nosToCode = jest.fn((v) => v);
            return block;
        };

        test('compound assignment -= generates variable -= value', () => {
            const block = makeCompoundAssignmentTest('-', 'operator_subtract', 1);
            expect(RubyGenerator.data_setvariableto(block)).toEqual('@a -= 1\n');
        });

        test('compound assignment *= generates variable *= value', () => {
            const block = makeCompoundAssignmentTest('*', 'operator_multiply', 2);
            expect(RubyGenerator.data_setvariableto(block)).toEqual('@a *= 2\n');
        });

        test('compound assignment /= generates variable /= value', () => {
            const block = makeCompoundAssignmentTest('/', 'operator_divide', 2);
            expect(RubyGenerator.data_setvariableto(block)).toEqual('@a /= 2\n');
        });

        test('compound assignment %= generates variable %= value', () => {
            const block = makeCompoundAssignmentTest('%', 'operator_mod', 3);
            expect(RubyGenerator.data_setvariableto(block)).toEqual('@a %= 3\n');
        });
    });

    describe('list operations - array syntax', () => {
        const makeListBlock = (opcode, extraInputs = {}) => {
            const block = {
                id: 'block-id',
                opcode: opcode,
                fields: {
                    LIST: {
                        id: 'list-id',
                        value: 'my list',
                    },
                },
                inputs: extraInputs,
            };
            return block;
        };

        beforeEach(() => {
            RubyGenerator.listName = jest.fn().mockReturnValue('@my_list');
            RubyGenerator.getFieldId = jest.fn().mockReturnValue('list-id');
            RubyGenerator.nosToCode = jest.fn((v) => v);
        });

        test('data_listcontents returns array variable name', () => {
            const block = makeListBlock('data_listcontents');
            expect(RubyGenerator.data_listcontents(block)).toEqual(['@my_list', RubyGenerator.ORDER_ATOMIC]);
        });

        test('data_addtolist generates push', () => {
            const block = makeListBlock('data_addtolist', {
                ITEM: { block: 'item-block-id' },
            });
            RubyGenerator.valueToCode = jest.fn().mockReturnValue('"thing"');
            expect(RubyGenerator.data_addtolist(block)).toEqual('@my_list.push("thing")\n');
        });

        test('data_deleteoflist generates delete_at with 0-indexed', () => {
            const block = makeListBlock('data_deleteoflist', {
                INDEX: { block: 'index-block-id' },
            });
            RubyGenerator.valueToCode = jest.fn().mockReturnValue('1');
            expect(RubyGenerator.data_deleteoflist(block)).toEqual('@my_list.delete_at(0)\n');
        });

        test('data_deletealloflist generates clear', () => {
            const block = makeListBlock('data_deletealloflist');
            expect(RubyGenerator.data_deletealloflist(block)).toEqual('@my_list.clear\n');
        });

        test('data_insertatlist generates insert with 0-indexed', () => {
            const block = makeListBlock('data_insertatlist', {
                INDEX: { block: 'index-block-id' },
                ITEM: { block: 'item-block-id' },
            });
            RubyGenerator.valueToCode = jest.fn().mockReturnValueOnce('1').mockReturnValueOnce('"thing"');
            expect(RubyGenerator.data_insertatlist(block)).toEqual('@my_list.insert(0, "thing")\n');
        });

        test('data_replaceitemoflist generates []= with 0-indexed', () => {
            const block = makeListBlock('data_replaceitemoflist', {
                INDEX: { block: 'index-block-id' },
                ITEM: { block: 'item-block-id' },
            });
            RubyGenerator.valueToCode = jest.fn().mockReturnValueOnce('1').mockReturnValueOnce('"thing"');
            expect(RubyGenerator.data_replaceitemoflist(block)).toEqual('@my_list[0] = "thing"\n');
        });

        test('data_itemoflist generates [] with 0-indexed', () => {
            const block = makeListBlock('data_itemoflist', {
                INDEX: { block: 'index-block-id' },
            });
            RubyGenerator.valueToCode = jest.fn().mockReturnValue('1');
            expect(RubyGenerator.data_itemoflist(block)).toEqual(['@my_list[0]', RubyGenerator.ORDER_FUNCTION_CALL]);
        });

        test('data_itemnumoflist generates index counted from 1', () => {
            const block = makeListBlock('data_itemnumoflist', {
                ITEM: { block: 'item-block-id' },
            });
            RubyGenerator.valueToCode = jest.fn().mockReturnValue('"thing"');
            // 1 for the first item and 0 when it is not there, as the block (issue #2125).
            expect(RubyGenerator.data_itemnumoflist(block)).toEqual([
                '(@my_list.index("thing") || -1) + 1',
                RubyGenerator.ORDER_ADDITIVE,
            ]);
        });

        test('data_lengthoflist generates length', () => {
            const block = makeListBlock('data_lengthoflist');
            expect(RubyGenerator.data_lengthoflist(block)).toEqual([
                '@my_list.length',
                RubyGenerator.ORDER_FUNCTION_CALL,
            ]);
        });

        test('data_lengthoflist with @ruby:method:empty? caches array name', () => {
            const block = makeListBlock('data_lengthoflist');
            RubyGenerator.cache_.comments['block-id'] = { text: '@ruby:method:empty?:1' };
            expect(RubyGenerator.data_lengthoflist(block)).toEqual([
                '@ruby:method:empty?:1',
                RubyGenerator.ORDER_FUNCTION_CALL,
            ]);
            expect(RubyGenerator.emptyCallCache_['1']).toEqual('@my_list');
        });

        test('data_listcontainsitem generates include?', () => {
            const block = makeListBlock('data_listcontainsitem', {
                ITEM: { block: 'item-block-id' },
            });
            RubyGenerator.valueToCode = jest.fn().mockReturnValue('"thing"');
            expect(RubyGenerator.data_listcontainsitem(block)).toEqual([
                '@my_list.include?("thing")',
                RubyGenerator.ORDER_FUNCTION_CALL,
            ]);
        });

        test('data_showlist generates show_list with quoted name', () => {
            const block = makeListBlock('data_showlist');
            expect(RubyGenerator.data_showlist(block)).toEqual('show_list("@my_list")\n');
        });

        test('data_hidelist generates hide_list with quoted name', () => {
            const block = makeListBlock('data_hidelist');
            expect(RubyGenerator.data_hidelist(block)).toEqual('hide_list("@my_list")\n');
        });
    });

    describe('list index conversion', () => {
        beforeEach(() => {
            RubyGenerator.listName = jest.fn().mockReturnValue('@my_list');
            RubyGenerator.getFieldId = jest.fn().mockReturnValue('list-id');
            RubyGenerator.nosToCode = jest.fn((v) => v);
        });

        test('literal index 1 becomes 0', () => {
            const block = {
                id: 'block-id',
                opcode: 'data_itemoflist',
                fields: { LIST: { id: 'list-id', value: 'my list' } },
                inputs: { INDEX: { block: 'index-block-id' } },
            };
            RubyGenerator.valueToCode = jest.fn().mockReturnValue('1');
            expect(RubyGenerator.data_itemoflist(block)).toEqual(['@my_list[0]', RubyGenerator.ORDER_FUNCTION_CALL]);
        });

        test('literal index 3 becomes 2', () => {
            const block = {
                id: 'block-id',
                opcode: 'data_itemoflist',
                fields: { LIST: { id: 'list-id', value: 'my list' } },
                inputs: { INDEX: { block: 'index-block-id' } },
            };
            RubyGenerator.valueToCode = jest.fn().mockReturnValue('3');
            expect(RubyGenerator.data_itemoflist(block)).toEqual(['@my_list[2]', RubyGenerator.ORDER_FUNCTION_CALL]);
        });

        test('expression index generates (expr - 1)', () => {
            const block = {
                id: 'block-id',
                opcode: 'data_itemoflist',
                fields: { LIST: { id: 'list-id', value: 'my list' } },
                inputs: { INDEX: { block: 'index-block-id' } },
            };
            RubyGenerator.valueToCode = jest.fn().mockReturnValue('@i');
            expect(RubyGenerator.data_itemoflist(block)).toEqual([
                '@my_list[@i - 1]',
                RubyGenerator.ORDER_FUNCTION_CALL,
            ]);
        });

        test('operator_add index offset pattern detected for round-trip', () => {
            // When INDEX is operator_add(x, 1) with @ruby:array:index_offset comment,
            // the generator should use x directly (not generate "(x + 1) - 1")
            const addBlock = {
                id: 'add-block-id',
                opcode: 'operator_add',
                inputs: {
                    NUM1: { block: 'num1-block-id' },
                    NUM2: { block: 'num2-block-id' },
                },
            };
            const block = {
                id: 'block-id',
                opcode: 'data_itemoflist',
                fields: { LIST: { id: 'list-id', value: 'my list' } },
                inputs: { INDEX: { block: 'add-block-id' } },
            };
            RubyGenerator.cache_.comments['add-block-id'] = { text: '@ruby:array:index_offset' };
            RubyGenerator.getBlock = jest.fn().mockReturnValue(addBlock);
            // valueToCode for NUM1 of the add block returns the 0-indexed value
            RubyGenerator.valueToCode = jest.fn().mockImplementation((b, input) => {
                if (b === addBlock && input === 'NUM1') return '@i';
                return null;
            });
            expect(RubyGenerator.data_itemoflist(block)).toEqual(['@my_list[@i]', RubyGenerator.ORDER_FUNCTION_CALL]);
        });
    });

    describe('array literal pattern', () => {
        beforeEach(() => {
            RubyGenerator.listName = jest.fn().mockReturnValue('@my_list');
            RubyGenerator.getFieldId = jest.fn().mockReturnValue('list-id');
            RubyGenerator.nosToCode = jest.fn((v) => v);
        });

        test('data_deletealloflist with @ruby:array:literal generates array literal', () => {
            const push3 = {
                id: 'push3-id',
                opcode: 'data_addtolist',
                fields: { LIST: { id: 'list-id', value: 'my_list' } },
                inputs: { ITEM: { block: 'item3-id' } },
                next: null,
            };
            const push2 = {
                id: 'push2-id',
                opcode: 'data_addtolist',
                fields: { LIST: { id: 'list-id', value: 'my_list' } },
                inputs: { ITEM: { block: 'item2-id' } },
                next: 'push3-id',
            };
            const push1 = {
                id: 'push1-id',
                opcode: 'data_addtolist',
                fields: { LIST: { id: 'list-id', value: 'my_list' } },
                inputs: { ITEM: { block: 'item1-id' } },
                next: 'push2-id',
            };
            const clearBlock = {
                id: 'clear-id',
                opcode: 'data_deletealloflist',
                fields: { LIST: { id: 'list-id', value: 'my_list' } },
                next: 'push1-id',
            };
            RubyGenerator.cache_.comments['clear-id'] = { text: '@ruby:array:literal:3' };
            RubyGenerator.cache_.comments['push1-id'] = { text: '@ruby:array:literal:element' };
            RubyGenerator.cache_.comments['push2-id'] = { text: '@ruby:array:literal:element' };
            RubyGenerator.cache_.comments['push3-id'] = { text: '@ruby:array:literal:element' };
            RubyGenerator.getBlock = jest.fn().mockImplementation((id) => {
                const blocks = {
                    'push1-id': push1,
                    'push2-id': push2,
                    'push3-id': push3,
                };
                return blocks[id] || null;
            });
            RubyGenerator.valueToCode = jest
                .fn()
                .mockReturnValueOnce('1')
                .mockReturnValueOnce('2')
                .mockReturnValueOnce('3');
            expect(RubyGenerator.data_deletealloflist(clearBlock)).toEqual('@my_list = [1, 2, 3]\n');
        });

        test('data_deletealloflist with @ruby:array:literal:0 generates empty array', () => {
            const clearBlock = {
                id: 'clear-id',
                opcode: 'data_deletealloflist',
                fields: { LIST: { id: 'list-id', value: 'my_list' } },
                next: null,
            };
            RubyGenerator.cache_.comments['clear-id'] = { text: '@ruby:array:literal:0' };
            expect(RubyGenerator.data_deletealloflist(clearBlock)).toEqual('@my_list = []\n');
        });

        test('data_addtolist of an element written in the line of the literal returns empty string', () => {
            const block = {
                id: 'push-id',
                opcode: 'data_addtolist',
                fields: { LIST: { id: 'list-id', value: 'my_list' } },
                inputs: { ITEM: { block: 'item-id' } },
            };
            RubyGenerator.cache_.comments['push-id'] = { text: '@ruby:array:literal:element' };
            RubyGenerator.valueToCode = jest.fn().mockReturnValue('"thing"');
            // data_deletealloflist, the block before it, wrote it
            RubyGenerator.setWrittenInLiteral([block]);
            expect(RubyGenerator.data_addtolist(block)).toEqual('');
        });
    });

    describe('delete_at / insert special values', () => {
        beforeEach(() => {
            RubyGenerator.listName = jest.fn().mockReturnValue('@my_list');
            RubyGenerator.getFieldId = jest.fn().mockReturnValue('list-id');
            RubyGenerator.nosToCode = jest.fn((v) => v);
        });

        test('data_deleteoflist with INDEX "last" generates delete_at(-1)', () => {
            const block = {
                id: 'block-id',
                opcode: 'data_deleteoflist',
                fields: { LIST: { id: 'list-id', value: 'my list' } },
                inputs: { INDEX: { block: 'index-block-id' } },
            };
            RubyGenerator.valueToCode = jest.fn().mockReturnValue('last');
            RubyGenerator.getBlock = jest.fn().mockReturnValue(null);
            expect(RubyGenerator.data_deleteoflist(block)).toEqual('@my_list.delete_at(-1)\n');
        });

        describe('"last" (issue #1840)', () => {
            const blocksById = {};
            const deleteBlock = (indexBlock, comment) => {
                Object.keys(blocksById).forEach((id) => delete blocksById[id]);
                blocksById[indexBlock.id] = indexBlock;
                if (comment) RubyGenerator.cache_.comments['block-id'] = { text: comment };
                return {
                    id: 'block-id',
                    opcode: 'data_deleteoflist',
                    fields: { LIST: { id: 'list-id', value: 'my list' } },
                    inputs: { INDEX: { block: indexBlock.id } },
                };
            };
            const lengthBlock = (listId) => ({
                id: 'length-id',
                opcode: 'data_lengthoflist',
                fields: { LIST: { id: listId, value: 'a list' } },
            });
            const integerBlock = (value) => ({
                id: 'integer-id',
                opcode: 'math_integer',
                fields: { NUM: { name: 'NUM', value } },
                shadow: true,
            });

            beforeEach(() => {
                RubyGenerator.getBlock = jest.fn((id) => blocksById[id] || null);
                RubyGenerator.getFieldId = jest.fn((block, name) => block.fields[name].id);
            });

            test('the length of the list is delete_at(-1)', () => {
                const block = deleteBlock(lengthBlock('list-id'), null);
                expect(RubyGenerator.data_deleteoflist(block)).toEqual('@my_list.delete_at(-1)\n');
            });

            test('the length of the list with the marker is delete_at(-1)', () => {
                const block = deleteBlock(lengthBlock('list-id'), '@ruby:array:delete_at:last');
                expect(RubyGenerator.data_deleteoflist(block)).toEqual('@my_list.delete_at(-1)\n');
            });

            test('the index 1 with the marker (the old form) is delete_at(-1)', () => {
                const block = deleteBlock(integerBlock('1'), '@ruby:array:delete_at:last');
                expect(RubyGenerator.data_deleteoflist(block)).toEqual('@my_list.delete_at(-1)\n');
            });

            test('another index put by the user with the marker is not delete_at(-1)', () => {
                const block = deleteBlock(integerBlock('3'), '@ruby:array:delete_at:last');
                RubyGenerator.valueToCode = jest.fn().mockReturnValue('3');
                expect(RubyGenerator.data_deleteoflist(block)).toEqual('@my_list.delete_at(2)\n');
            });

            test('the length of another list is not delete_at(-1)', () => {
                const block = deleteBlock(lengthBlock('other-list-id'), null);
                RubyGenerator.valueToCode = jest.fn().mockReturnValue('@other.length');
                expect(RubyGenerator.data_deleteoflist(block)).not.toEqual('@my_list.delete_at(-1)\n');
            });
        });

        test('data_deleteoflist with INDEX "random" generates delete_at(rand(...))', () => {
            const block = {
                id: 'block-id',
                opcode: 'data_deleteoflist',
                fields: { LIST: { id: 'list-id', value: 'my list' } },
                inputs: { INDEX: { block: 'index-block-id' } },
            };
            RubyGenerator.valueToCode = jest.fn().mockReturnValue('random');
            RubyGenerator.getBlock = jest.fn().mockReturnValue(null);
            expect(RubyGenerator.data_deleteoflist(block)).toEqual('@my_list.delete_at(rand(0...@my_list.length))\n');
        });

        test('data_insertatlist with INDEX "last" generates push', () => {
            const block = {
                id: 'block-id',
                opcode: 'data_insertatlist',
                fields: { LIST: { id: 'list-id', value: 'my list' } },
                inputs: {
                    INDEX: { block: 'index-block-id' },
                    ITEM: { block: 'item-block-id' },
                },
            };
            RubyGenerator.valueToCode = jest.fn().mockReturnValueOnce('last').mockReturnValueOnce('"thing"');
            expect(RubyGenerator.data_insertatlist(block)).toEqual('@my_list.push("thing")\n');
        });

        test('data_insertatlist with INDEX "random" generates insert(rand(...))', () => {
            const block = {
                id: 'block-id',
                opcode: 'data_insertatlist',
                fields: { LIST: { id: 'list-id', value: 'my list' } },
                inputs: {
                    INDEX: { block: 'index-block-id' },
                    ITEM: { block: 'item-block-id' },
                },
            };
            RubyGenerator.valueToCode = jest.fn().mockReturnValueOnce('random').mockReturnValueOnce('"thing"');
            expect(RubyGenerator.data_insertatlist(block)).toEqual(
                '@my_list.insert(rand(0..@my_list.length), "thing")\n',
            );
        });
    });

    // #839: in v1, list operations must emit the list("$name") wrapper form with
    // 1-indexed element access. The plain array syntax $name[...] (0-indexed) is
    // v2-only and is rejected by the v1 Ruby -> Blocks converter.
    describe('list operations - list() syntax (v1)', () => {
        const makeListBlock = (opcode, extraInputs = {}) => ({
            id: 'block-id',
            opcode: opcode,
            fields: { LIST: { id: 'list-id', value: 'my list' } },
            inputs: extraInputs,
        });

        beforeEach(() => {
            RubyGenerator.version = '1';
            RubyGenerator.listName = jest.fn().mockReturnValue('$my_list');
            RubyGenerator.getFieldId = jest.fn().mockReturnValue('list-id');
            RubyGenerator.quote_ = jest.fn((v) => `"${v}"`);
            RubyGenerator.nosToCode = jest.fn((v) => v);
        });

        test('data_listcontents returns list() wrapper', () => {
            const block = makeListBlock('data_listcontents');
            expect(RubyGenerator.data_listcontents(block)).toEqual([
                'list("$my_list")',
                RubyGenerator.ORDER_COLLECTION,
            ]);
        });

        test('data_addtolist generates list().push', () => {
            const block = makeListBlock('data_addtolist', { ITEM: { block: 'item-block-id' } });
            RubyGenerator.valueToCode = jest.fn().mockReturnValue('"thing"');
            expect(RubyGenerator.data_addtolist(block)).toEqual('list("$my_list").push("thing")\n');
        });

        test('data_deleteoflist keeps 1-indexed inside list()', () => {
            const block = makeListBlock('data_deleteoflist', { INDEX: { block: 'index-block-id' } });
            RubyGenerator.valueToCode = jest.fn().mockReturnValue('1');
            expect(RubyGenerator.data_deleteoflist(block)).toEqual('list("$my_list").delete_at(1)\n');
        });

        test('data_deletealloflist generates list().clear', () => {
            const block = makeListBlock('data_deletealloflist');
            expect(RubyGenerator.data_deletealloflist(block)).toEqual('list("$my_list").clear\n');
        });

        test('data_insertatlist keeps 1-indexed inside list()', () => {
            const block = makeListBlock('data_insertatlist', {
                INDEX: { block: 'index-block-id' },
                ITEM: { block: 'item-block-id' },
            });
            RubyGenerator.valueToCode = jest.fn().mockReturnValueOnce('1').mockReturnValueOnce('"thing"');
            expect(RubyGenerator.data_insertatlist(block)).toEqual('list("$my_list").insert(1, "thing")\n');
        });

        test('data_replaceitemoflist keeps 1-indexed inside list()', () => {
            const block = makeListBlock('data_replaceitemoflist', {
                INDEX: { block: 'index-block-id' },
                ITEM: { block: 'item-block-id' },
            });
            RubyGenerator.valueToCode = jest.fn().mockReturnValueOnce('1').mockReturnValueOnce('"thing"');
            expect(RubyGenerator.data_replaceitemoflist(block)).toEqual('list("$my_list")[1] = "thing"\n');
        });

        test('data_itemoflist keeps 1-indexed inside list()', () => {
            const block = makeListBlock('data_itemoflist', { INDEX: { block: 'index-block-id' } });
            RubyGenerator.valueToCode = jest.fn().mockReturnValue('2');
            expect(RubyGenerator.data_itemoflist(block)).toEqual([
                'list("$my_list")[2]',
                RubyGenerator.ORDER_FUNCTION_CALL,
            ]);
        });

        test('data_itemnumoflist generates list().index', () => {
            const block = makeListBlock('data_itemnumoflist', { ITEM: { block: 'item-block-id' } });
            RubyGenerator.valueToCode = jest.fn().mockReturnValue('"thing"');
            expect(RubyGenerator.data_itemnumoflist(block)).toEqual([
                'list("$my_list").index("thing")',
                RubyGenerator.ORDER_FUNCTION_CALL,
            ]);
        });

        test('data_lengthoflist generates list().length', () => {
            const block = makeListBlock('data_lengthoflist');
            expect(RubyGenerator.data_lengthoflist(block)).toEqual([
                'list("$my_list").length',
                RubyGenerator.ORDER_FUNCTION_CALL,
            ]);
        });

        test('data_listcontainsitem generates list().include?', () => {
            const block = makeListBlock('data_listcontainsitem', { ITEM: { block: 'item-block-id' } });
            RubyGenerator.valueToCode = jest.fn().mockReturnValue('"thing"');
            expect(RubyGenerator.data_listcontainsitem(block)).toEqual([
                'list("$my_list").include?("thing")',
                RubyGenerator.ORDER_FUNCTION_CALL,
            ]);
        });
    });
});
