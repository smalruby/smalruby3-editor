const test = require('tap').test;
const Runtime = require('../../src/engine/runtime');
const Sprite = require('../../src/sprites/sprite');
const Blocks = require('../../src/engine/blocks');
const MeshV2Blocks = require('../../src/extensions/scratch3_mesh_v2/index.js');

const makeRuntime = () => {
    const runtime = new Runtime();
    // 無いと、1 回の step でブロックが 1 つも動かない
    runtime.currentStepTime = Runtime.THREAD_STEP_INTERVAL;
    const blocks = new Blocks(runtime);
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
    const target = new Sprite(blocks, runtime).createClone();
    target.isStage = true;
    target.createVariable('m', 'hello', 'broadcast_msg');
    runtime.addTarget(target);
    const run = () => {
        runtime._pushThread('send', target);
        runtime._step();
    };
    return { runtime, run };
};

test('a message block that ran before the first connection is sent to the mesh after it', (t) => {
    const { runtime, run } = makeRuntime();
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
