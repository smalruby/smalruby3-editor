import RubyToBlocksConverter from '../../../../src/lib/ruby-to-blocks-converter';

describe('RubyToBlocksConverter.getBlockIdForLine', () => {
    let converter;
    let target;

    beforeEach(() => {
        converter = new RubyToBlocksConverter(null, { version: '2' });
        target = {
            isStage: false,
            variables: {},
            blocks: {
                _blocks: {},
                deleteBlock: jest.fn(),
                createBlock: jest.fn(),
                getBlock: (id) => converter.blocks[id],
            },
            lookupVariableByNameAndType: jest.fn(),
            createVariable: jest.fn(),
            deleteVariable: jest.fn(),
        };
        converter.vm = {
            runtime: {
                getTargetForStage: () => ({
                    lookupVariableByNameAndType: jest.fn(),
                    createVariable: jest.fn(),
                    variables: {},
                }),
            },
            extensionManager: {
                isExtensionLoaded: () => true,
            },
            emitWorkspaceUpdate: jest.fn(),
        };
    });

    test('should return block ID for end line of if statement', async () => {
        const code = ['text = "ハロー！"', 'if text.empty?', '  say("empty")', 'end'].join('\n');

        const result = await converter.targetCodeToBlocks(target, code);
        if (!result) {
            console.error(converter.errors);
        }
        expect(result).toBeTruthy();

        const line4BlockId = converter.getBlockIdForLine(4);
        expect(line4BlockId).not.toBeNull();
        expect(line4BlockId).toBeDefined();

        // Line 2 (if) and Line 4 (end) should return the same block ID
        const line2BlockId = converter.getBlockIdForLine(2);
        expect(line2BlockId).toBe(line4BlockId);
    });

    test('should return block ID for trailing empty lines after if statement', async () => {
        const code = ['text = "ハロー！"', 'if text.empty?', '  say("true")', 'end', '', ''].join('\n');

        const result = await converter.targetCodeToBlocks(target, code);
        if (!result) {
            console.error(converter.errors);
        }
        expect(result).toBeTruthy();

        // Line 4 (end)
        const line4BlockId = converter.getBlockIdForLine(4);
        expect(line4BlockId).not.toBeNull();

        // Line 5 (empty)
        const line5BlockId = converter.getBlockIdForLine(5);
        expect(line5BlockId).toBe(line4BlockId);

        // Line 6 (empty)
        const line6BlockId = converter.getBlockIdForLine(6);
        expect(line6BlockId).toBe(line4BlockId);
    });
    // The runtime warnings of the Japanese mode find the line of the block that broke a check (#2782).
    test('getLineForBlockId gives the Ruby line of a statement and of a value block in it', async () => {
        const code = ['@s = "abc"', '@i = 0', 'while @i < 3', '  console.puts(@s[@i - 1])', '  @i += 1', 'end'].join(
            '\n',
        );
        const result = await converter.targetCodeToBlocks(target, code);
        expect(result).toBeTruthy();

        const letterOf = Object.values(converter.blocks).find((b) => b.opcode === 'operator_letter_of');
        expect(converter.getLineForBlockId(letterOf.id)).toBe(4);
        const change = Object.values(converter.blocks).find((b) => b.opcode === 'data_changevariableby');
        expect(converter.getLineForBlockId(change.id)).toBe(5);
        expect(converter.getLineForBlockId(converter.getBlockIdForLine(3))).toBe(3);
        expect(converter.getLineForBlockId('nothing')).toBeNull();
    });
});
