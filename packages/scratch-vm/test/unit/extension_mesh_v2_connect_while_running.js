const test = require('tap').test;
const Runtime = require('../../src/engine/runtime');
const Sprite = require('../../src/sprites/sprite');
const Blocks = require('../../src/engine/blocks');
const MeshV2Blocks = require('../../src/extensions/scratch3_mesh_v2/index.js');

/**
 * @param {boolean} inPalette - the block is in the palette (clicked there), not in the scripts of the sprite.
 * @returns {{runtime: Runtime, run: function()}} runtime, and how to run the block.
 */
const makeRuntime = (inPalette) => {
    const runtime = new Runtime();
    // 無いと、1 回の step でブロックが 1 つも動かない
    runtime.currentStepTime = Runtime.THREAD_STEP_INTERVAL;
    const scripts = new Blocks(runtime);
    const blocks = inPalette ? runtime.flyoutBlocks : scripts;
    const block = (id, opcode, parent, next, more = {}) => ({
        id,
        opcode,
        parent,
        next,
        inputs: {},
        fields: {},
        shadow: false,
        topLevel: parent === null,
        ...more,
    });
    blocks.createBlock(
        block('send', 'event_broadcast', null, null, {
            inputs: { BROADCAST_INPUT: { name: 'BROADCAST_INPUT', block: 'menu', shadow: 'menu' } },
        }),
    );
    blocks.createBlock(
        block('menu', 'event_broadcast_menu', 'send', null, {
            shadow: true,
            fields: {
                BROADCAST_OPTION: {
                    name: 'BROADCAST_OPTION',
                    id: 'm',
                    value: 'hello',
                    variableType: 'broadcast_msg',
                },
            },
        }),
    );
    const target = new Sprite(scripts, runtime).createClone();
    target.isStage = true;
    target.createVariable('m', 'hello', 'broadcast_msg');
    runtime.addTarget(target);
    const run = () => {
        runtime._pushThread('send', target);
        runtime._step();
    };
    return { runtime, run };
};

[
    { where: 'in a script', inPalette: false },
    { where: 'clicked in the palette', inPalette: true },
].forEach(({ where, inPalette }) => {
    test(`a message block ${where} before the first connection is sent to the mesh after it`, (t) => {
        const { runtime, run } = makeRuntime(inPalette);
        const mesh = new MeshV2Blocks(runtime);
        const sent = [];
        mesh.meshService.fireEvent = (name) => sent.push(name);

        let ran = 0;
        const broadcast = runtime._primitives.event_broadcast;
        runtime._primitives.event_broadcast = (...args) => {
            ran++;
            return broadcast(...args);
        };
        run();
        t.equal(ran, 1, 'the block ran before connecting');
        t.same(sent, [], 'not sent before connecting');

        mesh.setOpcodeFunctionHOC();
        run();
        t.same(sent, ['hello'], 'sent after connecting');

        mesh.meshService.cleanup();
        t.end();
    });
});
