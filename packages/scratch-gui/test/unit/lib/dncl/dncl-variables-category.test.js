import { getDnclVariablesCategory } from '../../../../src/lib/dncl/dncl-variables-category';

// The Japanese mode does not write the stage variables / lists (`$a`, docs/dncl/design.md), so the
// Variables flyout of the Japanese mode keeps only the variables / lists of the sprite (#2641).

const variable = (name, type, isLocal) => ({ name, type, isLocal });

const fakeWorkspace = (variables) => ({
    getVariablesOfType: jest.fn((type) => variables.filter((v) => v.type === type)),
    registerButtonCallback: jest.fn(),
});

// Same shape as scratch-blocks' getVariablesCategory: a create button, then the blocks of each variable.
const fakeGetVariablesCategory = (ws) => {
    ws.registerButtonCallback('CREATE_VARIABLE', () => {});
    return [
        'CREATE_VARIABLE',
        ...ws.getVariablesOfType('').map((v) => `variable:${v.name}`),
        'CREATE_LIST',
        ...ws.getVariablesOfType('list').map((v) => `list:${v.name}`),
    ];
};

describe('getDnclVariablesCategory', () => {
    const variables = [
        variable('変数', '', false),
        variable('x', '', true),
        variable('全体のリスト', 'list', false),
        variable('A', 'list', true),
    ];

    test('keeps only the variables and lists of the sprite', () => {
        const ws = fakeWorkspace(variables);
        expect(getDnclVariablesCategory(fakeGetVariablesCategory, ws, false)).toEqual([
            'CREATE_VARIABLE',
            'variable:x',
            'CREATE_LIST',
            'list:A',
        ]);
    });

    test('still registers the button callbacks on the real workspace', () => {
        const ws = fakeWorkspace(variables);
        getDnclVariablesCategory(fakeGetVariablesCategory, ws, false);
        expect(ws.registerButtonCallback).toHaveBeenCalledWith('CREATE_VARIABLE', expect.any(Function));
    });

    test('passes the other methods to the real workspace', () => {
        const ws = { ...fakeWorkspace(variables), getToolbox: jest.fn(() => 'toolbox') };
        const category = (w) => [w.getToolbox(), ...w.getVariablesOfType('').map((v) => v.name)];
        expect(getDnclVariablesCategory(category, ws, false)).toEqual(['toolbox', 'x']);
    });

    test('keeps the create buttons when the sprite has no variable (the default project)', () => {
        const ws = fakeWorkspace([variable('変数', '', false)]);
        expect(getDnclVariablesCategory(fakeGetVariablesCategory, ws, false)).toEqual([
            'CREATE_VARIABLE',
            'CREATE_LIST',
        ]);
    });

    test('shows nothing on the stage (every variable of the stage is a stage variable)', () => {
        const ws = fakeWorkspace(variables);
        expect(getDnclVariablesCategory(fakeGetVariablesCategory, ws, true)).toEqual([]);
    });
});
