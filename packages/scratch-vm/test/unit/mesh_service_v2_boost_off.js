const test = require('tap').test;
const minilog = require('minilog');
minilog.suggest.deny('vm', 'debug');
minilog.suggest.deny('vm', 'info');
const { inWorld } = require('../fixtures/mesh-v2-boost-world');

// Issue #5221: these numbers were measured before the boost mode was added.
// While nobody boosts, the requests must stay exactly the same.
const busyScript = (service) => (frame) => {
    service.sendData([{ key: 'x', value: String(frame) }], { force: true });
    service.fireEvent('move', String(frame));
};

test(
    'without boost, WebSocket sends as before',
    inWorld({}, async (t, world) => {
        const a = world.join('a');
        const b = world.join('b');
        a.script = busyScript(a);
        await world.clock.advance(20000);
        t.equal(world.count('data', a), 17, 'the interval is counted from the answer');
        t.equal(world.count('events', a), 18, 'the last two are waiting for the variables');
        t.equal(world.requests.length, 35, 'nothing else is sent');
        t.equal(b.played.length, 18);
    }),
);

test(
    'without boost, polling sends as before',
    inWorld({ useWebSocket: false }, async (t, world) => {
        const a = world.join('a');
        world.join('b');
        a.script = busyScript(a);
        await world.clock.advance(20000);
        t.equal(world.count('data', a), 17);
        t.equal(world.count('record', a), 18);
        t.equal(world.count('poll', a), 10);
        t.equal(world.count('poll'), 20);
        t.equal(world.requests.length, 55, 'nothing else is sent');
    }),
);
