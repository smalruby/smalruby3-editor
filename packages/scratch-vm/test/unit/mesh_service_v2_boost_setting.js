const test = require('tap').test;
const minilog = require('minilog');
minilog.suggest.deny('vm', 'debug');
minilog.suggest.deny('vm', 'info');
const { inWorld } = require('../fixtures/mesh-v2-boost-world');

// Issue #5705: MESH_BOOST=off (a Variable of GitHub) turns the mesh boost mode off.

const SIGNAL = '__smalruby_mesh_boost__';
const stateOf = (service) => service.getBoostStatus().state;

// Everything a node needs to enter by itself: in an assignment, full screen, an input, busy.
const makeReady = (service) => {
    service.setBoostContext({ inAssignment: true, fullScreen: true });
    service.runtime.emit('KEY_PRESSED', 'a');
};
const makeBusy = (service) => {
    service.script = (frame) => {
        service.sendData([{ key: 'x', value: String(frame) }], { force: true });
        service.fireEvent('move', String(frame));
    };
};
const receiveSignal = (service, id, kind) =>
    service.handleBatchEvent({
        firedByNodeId: 'other',
        events: [
            {
                name: SIGNAL,
                payload: `${id}:${kind}:180000`,
                firedByNodeId: 'other',
                timestamp: new Date().toISOString(),
            },
        ],
    });

for (const setting of [undefined, '', 'on', 'false']) {
    test(
        `MESH_BOOST ${typeof setting === 'undefined' ? 'not set' : `"${setting}"`}: boosts`,
        inWorld({}, async (t, world) => {
            const a = world.join('a', setting);
            makeReady(a);
            makeBusy(a);
            await world.clock.advance(12000);
            t.equal(stateOf(a), 'boosting');
        }),
    );
}

for (const useWebSocket of [true, false]) {
    const mode = useWebSocket ? 'WebSocket' : 'polling';

    // The numbers of mesh_service_v2_boost_off.js: measured before the boost mode was added.
    test(
        `off, ${mode}: a node that would enter sends and reads as without the boost`,
        inWorld({ useWebSocket }, async (t, world) => {
            const a = world.join('a', 'off');
            world.join('b', 'off');
            makeReady(a);
            makeBusy(a);
            await world.clock.advance(20000);
            t.equal(world.count('data', a), 17);
            t.equal(world.count(useWebSocket ? 'events' : 'record', a), 18);
            t.equal(world.count('poll'), useWebSocket ? 0 : 20);
            t.equal(world.requests.length, useWebSocket ? 35 : 55, 'nothing else is sent');
            const sent = world.requests.flatMap(({ variables }) => variables.events || []);
            t.notOk(
                sent.some(({ eventName }) => eventName === SIGNAL),
                'no signal is sent',
            );
            t.equal(stateOf(a), 'idle');
            t.same(a.boostEvents, []);
        }),
    );

    test(
        `off, ${mode}: works in a group with a node that boosts`,
        inWorld({ useWebSocket }, async (t, world) => {
            const on = world.join('on');
            const off = world.join('off', 'off');
            makeReady(on);
            makeBusy(on);
            makeReady(off);
            makeBusy(off);
            await world.clock.advance(15000);
            t.equal(stateOf(on), 'boosting');
            t.equal(stateOf(off), 'idle');
            const from = world.clock.now();
            await world.clock.advance(10000);
            t.equal(world.count('poll', off, from), useWebSocket ? 0 : 5, 'reads every 2 seconds');
            const messages = useWebSocket ? 'events' : 'record';
            // 1 second from the answer (180 ms) for the variables, every second for the messages
            t.ok(world.count('data', off, from) <= 9, `variables: ${world.count('data', off, from)}`);
            t.ok(world.count(messages, off, from) <= 10, `messages: ${world.count(messages, off, from)}`);
            t.ok(world.count('data', on, from) >= 40, 'the other one is about 5 times faster');

            on.script = null;
            off.script = null;
            await world.clock.advance(3000);
            on.sendData([{ key: 'score', value: '1' }]);
            on.fireEvent('fromOn', 'v1');
            off.sendData([{ key: 'score', value: '2' }]);
            off.fireEvent('fromOff', 'v2');
            await world.clock.advance(5000);
            t.equal(off.remoteData.on.score.value, '1');
            t.equal(on.remoteData.off.score.value, '2');
            t.equal(off.played.filter(({ name }) => name === 'fromOn').length, 1);
            t.equal(on.played.filter(({ name }) => name === 'fromOff').length, 1);
            t.notOk(
                off.played.some(({ name }) => name === SIGNAL),
                'the signal is not played',
            );
            t.same(off.boostEvents, []);
        }),
    );
}

test(
    'off: neither signal nor the picture starts a boost',
    inWorld({}, async (t, world) => {
        const a = world.join('a', 'off');
        makeReady(a);
        receiveSignal(a, 'x1', 'auto');
        t.equal(stateOf(a), 'idle');
        receiveSignal(a, 'x2', 'manual');
        t.equal(stateOf(a), 'idle');
        t.equal(a.resumeBoost(), false);
        t.same(a.played, []);
        t.same(a.boostEvents, []);
    }),
);

// The node that boosts does not wait for the answers, so its older message or value may come later.
test(
    'off: what a boosted node sent earlier does not win when it arrives later',
    inWorld({}, async (t, world) => {
        const a = world.join('a', 'off');
        receiveSignal(a, 'x1', 'auto');
        const now = Date.now();
        const receive = (payload, orderKey) =>
            a.handleBatchEvent({
                firedByNodeId: 'other',
                events: [
                    {
                        name: 'move',
                        payload,
                        orderKey,
                        firedByNodeId: 'other',
                        timestamp: new Date(now).toISOString(),
                    },
                ],
            });
        const receiveData = (value, time) =>
            a.handleDataUpdate({
                nodeId: 'other',
                data: [{ key: 'x', value }],
                timestamp: new Date(time).toISOString(),
            });
        receive('new', '20261226030002-0000002');
        receive('old', '20261226030001-0000001');
        receiveData('new', now + 200);
        receiveData('old', now);
        await world.clock.advance(1000);
        t.same(
            a.played.map(({ payload }) => payload),
            ['new'],
        );
        t.equal(a.remoteData.other.x.value, 'new');
    }),
);
