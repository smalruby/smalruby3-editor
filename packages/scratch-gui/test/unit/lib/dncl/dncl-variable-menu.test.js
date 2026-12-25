// Issue #3540: in the Japanese mode, the menus that choose the variable / list of a block do not
// have the stage variables / lists (the Japanese cannot write them, docs/dncl/design.md).
import { installDnclVariableMenu, setDnclVariableMenuNarrowed } from '../../../../src/lib/dncl/dncl-variable-menu';

const ScratchBlocks = require('scratch-blocks');
ScratchBlocks.ScratchMsgs.setLocale('en');
// scratch-blocks registers its own variable fields at the start of inject, which then fails
// without a container. The blocks below use those fields, as in the editor.
expect(() => ScratchBlocks.inject(null, {})).toThrow();

const VARIABLES = [
    ['stage variable', '', 'stage-variable', false],
    ['other stage variable', '', 'other-stage-variable', false],
    ['x', '', 'x', true],
    ['y', '', 'y', true],
    ['stage list', 'list', 'stage-list', false],
    ['A', 'list', 'A', true],
    ['message', 'broadcast_msg', 'message', false],
    ['message 2', 'broadcast_msg', 'message2', false],
];

const COMMANDS = [ScratchBlocks.RENAME_VARIABLE_ID, ScratchBlocks.DELETE_VARIABLE_ID];

const namesOf = (type, skipStage) =>
    VARIABLES.filter((variable) => variable[1] === type && (variable[3] || !skipStage)).map(([name]) => name);

const vmEditing = (isStage) => ({ editingTarget: { isStage, getAllVariableNamesInScopeByType: namesOf } });

const makeBlock = (opcode, fieldName, id) => {
    const workspace = new ScratchBlocks.Workspace();
    VARIABLES.forEach(([name, type, variableId, isLocal]) => {
        workspace.getVariableMap().createVariable(name, type, variableId).isLocal = isLocal;
    });
    // The create event would save the block before its variable is set, which makes a new variable.
    ScratchBlocks.Events.disable();
    try {
        const block = workspace.newBlock(opcode);
        block.getField(fieldName).setValue(id);
        return block;
    } finally {
        ScratchBlocks.Events.enable();
    }
};

const menuIds = (block, fieldName) =>
    block
        .getField(fieldName)
        .getOptions(false)
        .map((option) => option[1]);

const contextMenu = (block) => {
    const options = [];
    block.customContextMenu(options);
    return options;
};

beforeEach(() => installDnclVariableMenu(ScratchBlocks, vmEditing(false)));
afterEach(() => setDnclVariableMenuNarrowed(false));

describe('the ▼ of a block (#3540)', () => {
    test('has the stage variables outside the Japanese mode', () => {
        const block = makeBlock('data_setvariableto', 'VARIABLE', 'x');
        expect(menuIds(block, 'VARIABLE')).toEqual(['other-stage-variable', 'stage-variable', 'x', 'y', ...COMMANDS]);
    });

    test('has only the variables of the sprite in the Japanese mode', () => {
        const block = makeBlock('data_setvariableto', 'VARIABLE', 'x');
        setDnclVariableMenuNarrowed(true);
        expect(menuIds(block, 'VARIABLE')).toEqual(['x', 'y', ...COMMANDS]);
    });

    test('has only the lists of the sprite in the Japanese mode', () => {
        const block = makeBlock('data_addtolist', 'LIST', 'A');
        setDnclVariableMenuNarrowed(true);
        expect(menuIds(block, 'LIST')).toEqual(['A', ...COMMANDS]);
    });

    test('keeps the stage variable the block already has, and does not change the block', () => {
        const block = makeBlock('data_setvariableto', 'VARIABLE', 'stage-variable');
        setDnclVariableMenuNarrowed(true);
        expect(menuIds(block, 'VARIABLE')).toEqual(['stage-variable', 'x', 'y', ...COMMANDS]);
        expect(block.getField('VARIABLE').getValue()).toBe('stage-variable');
        expect(block.getField('VARIABLE').getText()).toBe('stage variable');
    });

    test('loads a block with a stage variable in the Japanese mode', () => {
        setDnclVariableMenuNarrowed(true);
        const block = makeBlock('data_setvariableto', 'VARIABLE', 'stage-variable');
        expect(block.getField('VARIABLE').getValue()).toBe('stage-variable');
    });

    test('keeps every message (messages belong to the stage and the Japanese writes them)', () => {
        const block = makeBlock('event_whenbroadcastreceived', 'BROADCAST_OPTION', 'message');
        const before = menuIds(block, 'BROADCAST_OPTION');
        setDnclVariableMenuNarrowed(true);
        expect(before).toEqual(expect.arrayContaining(['message', 'message2']));
        expect(menuIds(block, 'BROADCAST_OPTION')).toEqual(before);
    });

    test('is the upstream menu while the stage is edited', () => {
        const block = makeBlock('data_setvariableto', 'VARIABLE', 'stage-variable');
        installDnclVariableMenu(ScratchBlocks, vmEditing(true));
        setDnclVariableMenuNarrowed(true);
        expect(menuIds(block, 'VARIABLE')).toEqual(
            expect.arrayContaining(['stage-variable', 'other-stage-variable']),
        );
    });
});

describe('the context menu of the variable / list reporter (#3540)', () => {
    test('has the stage variables outside the Japanese mode', () => {
        const block = makeBlock('data_variable', 'VARIABLE', 'x');
        expect(contextMenu(block).map((option) => option.text)).toEqual([
            'other stage variable',
            'stage variable',
            'y',
        ]);
    });

    test('has only the variables of the sprite in the Japanese mode, and they still work', () => {
        const block = makeBlock('data_variable', 'VARIABLE', 'stage-variable');
        setDnclVariableMenuNarrowed(true);
        const options = contextMenu(block);
        expect(options.map((option) => option.text)).toEqual(['x', 'y']);
        options[1].callback();
        expect(block.getField('VARIABLE').getValue()).toBe('y');
    });

    test('has only the lists of the sprite in the Japanese mode', () => {
        const block = makeBlock('data_listcontents', 'LIST', 'A');
        expect(contextMenu(block).map((option) => option.text)).toEqual(['stage list']);
        setDnclVariableMenuNarrowed(true);
        expect(contextMenu(block)).toEqual([]);
    });
});

// The koshien blocks choose a variable / list by its name, from a menu of the extension.
describe('the ▼ of a koshien block (#3540)', () => {
    const defineKoshienBlock = (opcode, args0) => {
        ScratchBlocks.Blocks[opcode] = {
            init() {
                this.jsonInit({ message0: args0.map((arg, index) => `%${index + 1}`).join(' '), args0 });
            },
        };
    };
    const nameField = (name, type) => ({
        type: 'field_dropdown',
        name,
        options: () => [' ', ...namesOf(type)].map((option) => [option, option]),
    });
    const values = (field) => field.getOptions(false).map((option) => option[1]);

    beforeAll(() => {
        defineKoshienBlock('koshien_calcRoute', [nameField('EXCEPT_CELLS', 'list'), nameField('RESULT', 'list')]);
        defineKoshienBlock('koshien_mapFrom', [nameField('MAP', '')]);
        defineKoshienBlock('other_block', [nameField('RESULT', 'list')]);
    });
    afterAll(() => {
        ['koshien_calcRoute', 'koshien_mapFrom', 'other_block'].forEach((opcode) => {
            delete ScratchBlocks.Blocks[opcode];
        });
    });

    const koshienField = (opcode, name) => new ScratchBlocks.Workspace().newBlock(opcode).getField(name);

    test('has the stage lists outside the Japanese mode', () => {
        expect(values(koshienField('koshien_calcRoute', 'RESULT'))).toEqual([' ', 'stage list', 'A']);
    });

    test.each(['EXCEPT_CELLS', 'RESULT'])('has only the lists of the sprite in the Japanese mode (%s)', (name) => {
        const field = koshienField('koshien_calcRoute', name);
        setDnclVariableMenuNarrowed(true);
        expect(values(field)).toEqual([' ', 'A']);
    });

    test('has only the variables of the sprite in the Japanese mode', () => {
        const field = koshienField('koshien_mapFrom', 'MAP');
        setDnclVariableMenuNarrowed(true);
        expect(values(field)).toEqual([' ', 'x', 'y']);
    });

    test('loads a block with a stage list in the Japanese mode, and keeps it in the menu', () => {
        setDnclVariableMenuNarrowed(true);
        const field = koshienField('koshien_calcRoute', 'RESULT');
        field.loadState('stage list');
        expect(field.getValue()).toBe('stage list');
        expect(values(field)).toEqual([' ', 'stage list', 'A']);
    });

    test('is not narrowed while the stage is edited', () => {
        const field = koshienField('koshien_calcRoute', 'RESULT');
        installDnclVariableMenu(ScratchBlocks, vmEditing(true));
        setDnclVariableMenuNarrowed(true);
        expect(values(field)).toEqual([' ', 'stage list', 'A']);
    });

    test('the menus of the other blocks are not touched', () => {
        const field = koshienField('other_block', 'RESULT');
        setDnclVariableMenuNarrowed(true);
        expect(values(field)).toEqual([' ', 'stage list', 'A']);
    });
});

describe('installDnclVariableMenu', () => {
    test('installing twice does not wrap twice', () => {
        const init = ScratchBlocks.Blocks.data_variable.init;
        installDnclVariableMenu(ScratchBlocks, vmEditing(false));
        expect(ScratchBlocks.Blocks.data_variable.init).toBe(init);
    });

    // genai-block-diff.js reads the JSON of a definition by calling its init with a stand-in.
    test('the init works with a stand-in that has no context menu', () => {
        const probe = { jsonInit: jest.fn() };
        expect(() => ScratchBlocks.Blocks.data_variable.init.call(probe)).not.toThrow();
        expect(probe.jsonInit).toHaveBeenCalled();
    });

    test('does nothing when the field and the blocks are not there', () => {
        expect(() => installDnclVariableMenu({ Blocks: {} }, vmEditing(false))).not.toThrow();
    });
});
