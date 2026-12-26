import {Blocks} from '../../../src/containers/blocks.jsx';
import {installDnclVariableMenu, setDnclVariableMenuNarrowed} from '../../../src/lib/dncl/dncl-variable-menu';

describe('Blocks container onWorkspaceUpdate', () => {
    let instance;

    beforeEach(() => {
        // Minimal mock instance — just enough for onWorkspaceUpdate to run
        instance = {
            getToolboxXML: jest.fn().mockReturnValue(null),
            onWorkspaceMetricsChange: jest.fn(),
            toolboxUpdateChangeListener: jest.fn(),
            props: {
                vm: {editingTarget: null},
                workspaceMetrics: {targets: {}},
                updateToolboxState: jest.fn()
            },
            workspace: {
                removeChangeListener: jest.fn(),
                addChangeListener: jest.fn(),
                clearUndo: jest.fn()
            },
            ScratchBlocks: {
                Events: {
                    disable: jest.fn(),
                    enable: jest.fn()
                },
                utils: {
                    xml: {
                        textToDom: jest.fn().mockReturnValue(document.createElement('xml'))
                    }
                },
                clearWorkspaceAndLoadFromXml: jest.fn()
            }
        };
    });

    test('Events.enable() is called after a successful workspace load', () => {
        Blocks.prototype.onWorkspaceUpdate.call(instance, {xml: '<xml/>'});

        expect(instance.ScratchBlocks.Events.disable).toHaveBeenCalled();
        expect(instance.ScratchBlocks.Events.enable).toHaveBeenCalled();
    });

    test('Events.enable() is called even when clearWorkspaceAndLoadFromXml throws', () => {
        instance.ScratchBlocks.clearWorkspaceAndLoadFromXml.mockImplementation(() => {
            throw new Error('workspace load failed');
        });

        Blocks.prototype.onWorkspaceUpdate.call(instance, {xml: '<xml/>'});

        expect(instance.ScratchBlocks.Events.disable).toHaveBeenCalled();
        expect(instance.ScratchBlocks.Events.enable).toHaveBeenCalled();
    });

    test('Events.enable() is called even when textToDom throws', () => {
        instance.ScratchBlocks.utils.xml.textToDom.mockImplementation(() => {
            throw new Error('XML parse failed');
        });

        Blocks.prototype.onWorkspaceUpdate.call(instance, {xml: 'invalid xml'});

        expect(instance.ScratchBlocks.Events.disable).toHaveBeenCalled();
        expect(instance.ScratchBlocks.Events.enable).toHaveBeenCalled();
    });
});

// === Smalruby: Start of studuino mode palette ===
describe('Blocks container getDynamicCategoryAllowedIds (#2801)', () => {
    const {DNCL_ALLOWED_BLOCKS} = jest.requireActual('../../../src/lib/dncl/dncl-block-filter');
    const {STUDUINO_ALLOWED_BLOCKS} = jest.requireActual('../../../src/lib/studuino-mode');
    const allowedIds = props => Blocks.prototype.getDynamicCategoryAllowedIds.call({
        props,
        getTutorialAllowedBlockIds: Blocks.prototype.getTutorialAllowedBlockIds
    });

    test('the Studuino mode has priority over the Japanese mode', () => {
        expect(allowedIds({studuinoMode: true, dnclMode: true})).toEqual(STUDUINO_ALLOWED_BLOCKS);
    });

    test('the Japanese mode narrows the flyouts when the Studuino mode is off', () => {
        expect(allowedIds({studuinoMode: false, dnclMode: true})).toBe(DNCL_ALLOWED_BLOCKS);
    });

    test('no narrowing without a mode or a lesson', () => {
        expect(allowedIds({studuinoMode: false, dnclMode: false})).toBeNull();
    });
});
// === Smalruby: End of studuino mode palette ===

// === Smalruby: Start of DNCL stage variables in the palette ===
describe('Blocks container getVariablesCategory (#2641)', () => {
    const variables = [
        {name: 'stage', type: '', isLocal: false},
        {name: 'sprite', type: '', isLocal: true}
    ];
    const workspace = {
        getVariablesOfType: type => variables.filter(v => v.type === type),
        registerButtonCallback: () => {}
    };
    const getVariablesCategory = ws => ws.getVariablesOfType('').map(v => v.name);
    const category = (props, isStage = false) => Blocks.prototype.getVariablesCategory.call({
        props: {vm: {editingTarget: {isStage}}, ...props},
        ScratchBlocks: {ScratchVariables: {getVariablesCategory}}
    }, workspace);

    test('the Japanese mode shows only the sprite variables', () => {
        expect(category({dnclMode: true, studuinoMode: false})).toEqual(['sprite']);
    });

    test('the Japanese mode shows nothing on the stage', () => {
        expect(category({dnclMode: true, studuinoMode: false}, true)).toEqual([]);
    });

    test('the Studuino mode and the other modes keep the upstream flyout', () => {
        expect(category({dnclMode: true, studuinoMode: true})).toEqual(['stage', 'sprite']);
        expect(category({dnclMode: false, studuinoMode: false})).toEqual(['stage', 'sprite']);
    });
});
// === Smalruby: End of DNCL stage variables in the palette ===

// === Smalruby: Start of DNCL variable menu ===
describe('Blocks container and the menus of the variables (#3540)', () => {
    class FieldVariable {
        getOptions () {
            return [['stage', 'stage-id'], ['sprite', 'sprite-id']];
        }
        getValue () {
            return 'sprite-id';
        }
        getSourceBlock () {
            const getVariableById = id => ({getType: () => '', isLocal: id === 'sprite-id'});
            return {workspace: {getVariableMap: () => ({getVariableById})}};
        }
    }
    const menuAfterUpdate = ({dnclMode, studuinoMode}) => {
        const props = {dnclMode, studuinoMode, isVisible: true};
        Blocks.prototype.componentDidUpdate.call({props}, props);
        return new FieldVariable().getOptions(false).map(option => option[0]);
    };

    beforeAll(() => installDnclVariableMenu({Blocks: {}, FieldVariable}, {editingTarget: {isStage: false}}));
    afterAll(() => setDnclVariableMenuNarrowed(false));

    test('the Japanese mode leaves the stage variables out', () => {
        expect(menuAfterUpdate({dnclMode: true, studuinoMode: false})).toEqual(['sprite']);
    });

    test('the Studuino mode and the other modes keep the upstream menu', () => {
        expect(menuAfterUpdate({dnclMode: true, studuinoMode: true})).toEqual(['stage', 'sprite']);
        expect(menuAfterUpdate({dnclMode: false, studuinoMode: false})).toEqual(['stage', 'sprite']);
    });
});
// === Smalruby: End of DNCL variable menu ===
