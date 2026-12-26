import Blocks from '@smalruby/scratch-vm/src/engine/blocks';
import Variable from '@smalruby/scratch-vm/src/engine/variable';
import RubyToBlocksConverter from '../../../../src/lib/ruby-to-blocks-converter';

// Issue #4550: a script still glowing when its blocks are made again (the green flag of the
// Japanese mode while the program waits after a line) must not be glowed off after it is gone:
// scratch-blocks throws for a block that does not exist, and the runtime then fails every frame.
describe('RubyToBlocksConverter/TargetApplier glow of the replaced scripts (issue #4550)', () => {
    let runtime;
    let target;
    let converter;

    const makeTarget = () => {
        const stage = {
            blocks: new Blocks(runtime),
            variables: {},
            isStage: true,
            createVariable: function (id, name, type) {
                this.variables[id] = new Variable(id, name, type);
            },
            lookupVariableByNameAndType: () => null,
        };
        runtime.getTargetForStage = () => stage;
        return {
            id: 'sprite',
            blocks: new Blocks(runtime),
            variables: {},
            comments: {},
            isStage: false,
            createVariable: function (id, name, type) {
                this.variables[id] = new Variable(id, name, type);
            },
            lookupVariableByNameAndType: () => null,
            lookupVariableById: function (id) {
                return this.variables[id] || null;
            },
            deleteVariable: function (id) {
                delete this.variables[id];
            },
            createComment: () => {},
        };
    };

    beforeEach(() => {
        // The glows of the runtime, as Runtime#_updateGlows keeps them and Runtime#quietGlow
        // takes one away (the real Runtime does not load in the GUI tests).
        runtime = {
            _scriptGlowsPreviousFrame: [],
            emitProjectChanged: () => {},
            quietGlow: jest.fn(function (id) {
                const index = this._scriptGlowsPreviousFrame.indexOf(id);
                if (index > -1) this._scriptGlowsPreviousFrame.splice(index, 1);
            }),
        };
        target = makeTarget();
        target.blocks.createBlock({
            id: 'oldmove',
            opcode: 'motion_movesteps',
            next: null,
            parent: null,
            inputs: {},
            fields: {},
            shadow: false,
            topLevel: true,
        });
        runtime._editingTarget = target;
        const vm = {
            runtime,
            emitWorkspaceUpdate: () => {},
            extensionManager: { isExtensionLoaded: () => true, loadExtensionURL: () => Promise.resolve() },
        };
        converter = new RubyToBlocksConverter(vm);
    });

    test('should not glow off a script whose blocks were made again', async () => {
        // The script glowed in the last frame; its thread was stopped (the green flag).
        runtime._scriptGlowsPreviousFrame = ['oldmove'];

        expect(await converter.targetCodeToBlocks(target, 'move(10)\n')).toBe(true);
        await converter.applyTargetBlocks(target);

        expect(target.blocks.getBlock('oldmove')).toBeUndefined();
        // Runtime#_updateGlows glows off what is left here in the next frame.
        expect(runtime.quietGlow).toHaveBeenCalledWith('oldmove');
        expect(runtime._scriptGlowsPreviousFrame).toEqual([]);
    });

    test('should keep the glow of a script of another target', async () => {
        runtime._scriptGlowsPreviousFrame = ['oldmove', 'otherscript'];

        expect(await converter.targetCodeToBlocks(target, 'move(10)\n')).toBe(true);
        await converter.applyTargetBlocks(target);

        expect(runtime._scriptGlowsPreviousFrame).toEqual(['otherscript']);
    });
});
