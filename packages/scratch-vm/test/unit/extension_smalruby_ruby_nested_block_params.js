const test = require('tap').test;

const BlocksExecuteCache = require('../../src/engine/blocks-execute-cache');
const Runtime = require('../../src/engine/runtime');
const Sprite = require('../../src/sprites/sprite');
const RenderedTarget = require('../../src/sprites/rendered-target');
const SmalrubyRuby = require('../../src/extensions/smalruby_ruby/index');
const Variable = require('../../src/engine/variable');

/**
 * A sprite with a script, whose blocks are run by the real sequencer.
 * @returns {object} The harness.
 */
const setup = () => {
    const runtime = new Runtime();
    // `start` sets it; without it the sequencer has no time to run
    runtime.currentStepTime = Runtime.THREAD_STEP_INTERVAL;
    const extension = new SmalrubyRuby(runtime);
    const log = [];
    ['blockParam', 'arrayMethodWithBlock', 'hashMethodWithBlock', 'numberMethodWithBlock'].forEach((name) => {
        runtime._primitives[`smalrubyRuby_${name}`] = (args, util) => extension[name](args, util);
    });
    runtime._primitives.test_log = (args) => {
        log.push(['A', 'B'].filter((name) => name in args).map((name) => args[name]));
    };
    const sprite = new Sprite(null, runtime);
    const target = new RenderedTarget(sprite, runtime);
    sprite.clones.push(target);
    runtime.addTarget(target);

    let count = 0;
    const add = (opcode, { inputs = {}, fields = {}, comment = null } = {}) => {
        count += 1;
        const id = `b${count}`;
        const blockInputs = {};
        Object.entries(inputs).forEach(([name, block]) => {
            blockInputs[name] = { name, block, shadow: null };
        });
        const blockFields = {};
        Object.entries(fields).forEach(([name, value]) => {
            blockFields[name] = { name, value };
        });
        target.blocks._blocks[id] = {
            id,
            opcode,
            inputs: blockInputs,
            fields: blockFields,
            next: null,
            parent: null,
            topLevel: false,
            shadow: false,
        };
        if (comment) {
            target.createComment(`c${id}`, id, comment, 0, 0, 100, 100, true);
            target.blocks._blocks[id].comment = `c${id}`;
        }
        return id;
    };
    const chain = (...ids) => {
        ids.slice(1).forEach((id, i) => {
            target.blocks._blocks[ids[i]].next = id;
        });
        return ids[0];
    };
    const number = (value) => add('math_number', { fields: { NUM: value } });
    const param = (index, name) =>
        add('smalrubyRuby_blockParam', {
            fields: { PARAM: `_${index}` },
            comment: name ? `memo\n@ruby:lvar:${name}:1` : null,
        });
    const times = (receiver, name, body) =>
        add('smalrubyRuby_numberMethodWithBlock', {
            inputs: { RECEIVER: receiver, SUBSTACK: body },
            fields: { METHOD: 'times' },
            comment: name ? `@ruby:block_param:1:${name}` : null,
        });
    const each = (receiver, name, body) =>
        add('smalrubyRuby_arrayMethodWithBlock', {
            inputs: { RECEIVER: receiver, SUBSTACK: body },
            fields: { METHOD: 'each' },
            comment: name ? `@ruby:block_param:1:${name}` : null,
        });
    const logOf = (a, b) => add('test_log', { inputs: b ? { A: a, B: b } : { A: a } });
    const run = (topId, runTarget = target) => {
        const thread = runtime._pushThread(topId, runTarget);
        for (let i = 0; i < 200 && runtime.threads.includes(thread); i++) runtime._step();
        return log;
    };
    return { runtime, sprite, target, add, chain, number, param, times, each, logOf, run };
};

test('the parameter of the outer loop is read in the inner loop', (t) => {
    const { number, param, times, logOf, run } = setup();
    const inner = times(number(2), 'j', logOf(param(1, 'i'), param(1, 'j')));
    t.same(run(times(number(2), 'i', inner)), [
        [0, 0],
        [0, 1],
        [1, 0],
        [1, 1],
    ]);
    t.end();
});

test('the marker of a loop can have other markers after it on its line', (t) => {
    const { number, param, times, logOf, run } = setup();
    // The loops in the body of `begin ... end while`
    const inner = times(number(2), 'j,@ruby:begin_loop_body', logOf(param(1, 'i'), param(1, 'j')));
    t.same(run(times(number(2), 'i,@ruby:begin_loop_body', inner)), [
        [0, 0],
        [0, 1],
        [1, 0],
        [1, 1],
    ]);
    t.end();
});

test('the parameter of the outer loop is read after the inner loop', (t) => {
    const { chain, number, param, times, logOf, run } = setup();
    const inner = times(number(3), 'j', logOf(param(1, 'j')));
    // Without a marker: the inner loop is over, so it is of the outer one
    const top = times(number(2), 'i', chain(inner, logOf(param(1, 'i')), logOf(param(1))));
    t.same(run(top), [[0], [1], [2], [0], [0], [0], [1], [2], [1], [1]]);
    t.end();
});

test('the receiver of the inner loop is the parameter of the outer one, also from its second time', (t) => {
    const { number, param, times, logOf, run } = setup();
    // `i.times do |i|`: the receiver is of the outer loop
    const inner = times(param(1, 'i'), 'i', logOf(param(1, 'i')));
    t.same(run(times(number(4), 'i', inner)), [[0], [0], [1], [0], [1], [2]]);
    t.end();
});

test('a loop that has no parameter does not hide the one of the outer loop', (t) => {
    const { add, number, param, times, each, logOf, run } = setup();
    const inner = each(add('text', { fields: { TEXT: 'x y' } }), null, logOf(param(1, 'i')));
    t.same(run(times(number(2), 'i', inner)), [[0], [0], [1], [1]]);
    t.end();
});

test('a parameter without a marker, or with a name that no loop has, is of the nearest loop', (t) => {
    const { number, param, times, logOf, run } = setup();
    const inner = times(number(2), 'j', logOf(param(1), param(1, 'x')));
    t.same(run(times(number(1), 'i', inner)), [
        [0, 0],
        [1, 1],
    ]);
    t.end();
});

test('blocks without markers in one loop work as before', (t) => {
    const { chain, number, param, times, logOf, run } = setup();
    // After the loop, the last value stays
    t.same(run(chain(times(number(2), null, logOf(param(1))), logOf(param(1)))), [[0], [1], [1]]);
    t.end();
});

test('each of a hash whose lists have ids with a colon', (t) => {
    const { add, target, param, logOf, run } = setup();
    // The ids are random, and have a `:` in about a third of the hashes
    const lists = { KEYS: ['a:b:', '_hash_h_keys_', ['p', 'q']], VALUES: [':c', '_hash_h_values_', [5, 6]] };
    const markers = Object.entries(lists).map(([key, [id, name, items]]) => {
        target.variables[id] = new Variable(id, name, Variable.LIST_TYPE, false);
        target.variables[id].value = items;
        return `@ruby:list_ref:${key}:${id}:${name}`;
    });
    const top = add('smalrubyRuby_hashMethodWithBlock', {
        inputs: { SUBSTACK: logOf(param(1, 'k'), param(2, 'v')) },
        fields: { METHOD: 'each' },
        comment: [...markers, '@ruby:block_param:1:k', '@ruby:block_param:2:v'].join('\n'),
    });
    t.same(run(top), [
        ['p', 5],
        ['q', 6],
    ]);
    t.end();
});

test('each of a hash put from the palette, with a list of the hash in it (issue #5345)', (t) => {
    const names = (kind) => [`_hash_h_${kind}_`, `__hash_h_${kind}__1_`];
    const { add, target, param, logOf, run } = setup();
    [...names('keys').map((name) => [name, ['p', 'q']]), ...names('values').map((name) => [name, [5, 6]])].forEach(
        ([name, items]) => {
            target.variables[name] = new Variable(name, name, Variable.LIST_TYPE, false);
            target.variables[name].value = items;
        },
    );
    const eachOf = (name) => {
        const receiver = add('data_listcontents', { fields: { LIST: name } });
        return add('smalrubyRuby_hashMethodWithBlock', {
            inputs: { RECEIVER: receiver, SUBSTACK: logOf(param(1), param(2)) },
            fields: { METHOD: 'each' },
        });
    };
    const pairs = [
        ['p', 5],
        ['q', 6],
    ];
    t.same(run(eachOf('_hash_h_keys_')), pairs);
    t.same(run(eachOf('__hash_h_values__1_')), [...pairs, ...pairs]);
    // Not a list of a hash, and a hash whose other list is not there
    target.variables.a = new Variable('a', 'a', Variable.LIST_TYPE, false);
    target.variables.a.value = [1];
    delete target.variables._hash_h_values_;
    t.same(run(eachOf('a')).length, 4);
    t.same(run(eachOf('_hash_h_keys_')).length, 4);
    t.end();
});

test('a clone reads the parameters in the same way', (t) => {
    const { runtime, target, number, param, times, logOf, run } = setup();
    const top = times(number(2), 'i', times(number(2), 'j', logOf(param(1, 'i'))));
    // The clone has no comments of its own
    const clone = target.makeClone();
    runtime.addTarget(clone);
    t.same(clone.comments, {});
    t.same(run(top, clone), [[0], [0], [1], [1]]);
    t.end();
});

test('a parameter read when the cache of the blocks is gone does not break the script', (t) => {
    const { target, number, param, times, logOf, run } = setup();
    const { getCached } = BlocksExecuteCache;
    const inner = times(number(1), 'j', logOf(param(1, 'j')));
    BlocksExecuteCache.getCached = (...args) => {
        const cached = getCached(...args);
        target.blocks.resetCache();
        return cached;
    };
    t.teardown(() => {
        BlocksExecuteCache.getCached = getCached;
    });
    t.same(run(times(number(2), 'i', inner)), [[0], [0]]);
    t.end();
});
