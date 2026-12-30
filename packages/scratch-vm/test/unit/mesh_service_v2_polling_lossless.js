const test = require('tap').test;
const minilog = require('minilog');
minilog.suggest.deny('vm', 'debug');
minilog.suggest.deny('vm', 'info');
minilog.suggest.deny('vm', 'warn');
minilog.suggest.deny('vm', 'error');
const { inWorld } = require('../fixtures/mesh-v2-boost-world');

// Issue #5237: nobody boosts in these tests.
const polling = (options) => ({ useWebSocket: false, ...options });
const names = (service) => service.played.map((event) => event.name);

// Every node sends a new message `perSecond` times a second for a while.
const sendAll = async (world, nodes, { seconds, perSecond = 1 }) => {
    const sent = [];
    nodes.forEach((node) => {
        let n = 0;
        node.script = (frame) => {
            if (frame % Math.round(30 / perSecond) !== 0) return;
            const name = `${node.meshId}-${n++}`;
            sent.push(name);
            node.fireEvent(name);
        };
    });
    await world.clock.advance(seconds * 1000);
    nodes.forEach((node) => (node.script = null));
    await world.clock.advance(10000);
    return sent;
};

// Everything the others sent, each once.
const checkAllOnce = (t, nodes, sent) =>
    nodes.forEach((node) => {
        const expected = sent.filter((name) => !name.startsWith(`${node.meshId}-`));
        t.same(names(node).sort(), expected.sort(), `${node.meshId} gets every message once`);
    });

test(
    'two nodes that keep sending get every message once, with the same number of requests',
    inWorld(polling(), async (t, world) => {
        const nodes = [world.join('a'), world.join('b')];
        const sent = await sendAll(world, nodes, { seconds: 30 });
        t.equal(sent.length, 60);
        checkAllOnce(t, nodes, sent);
        t.equal(world.count('poll', nodes[0]), 20, 'every 2 seconds');
        t.equal(world.count('record', nodes[0]), 30, 'every second');
    }),
);

test(
    'three nodes whose clocks differ get every message once',
    inWorld(polling(), async (t, world) => {
        const nodes = [world.join('a'), world.join('b'), world.join('c')];
        [0, -5000, 5000].forEach((skew, i) => {
            const generate = nodes[i]._generateOrderKey;
            nodes[i]._generateOrderKey = function (firedAt) {
                return generate.call(this, new Date(firedAt.getTime() + skew));
            };
        });
        checkAllOnce(t, nodes, await sendAll(world, nodes, { seconds: 30 }));
    }),
);

test(
    'more messages than one answer can hold are read on',
    inWorld(polling(), async (t, world) => {
        const nodes = [world.join('a'), world.join('b'), world.join('c')];
        checkAllOnce(t, nodes, await sendAll(world, nodes, { seconds: 20, perSecond: 10 }));
    }),
);

test('answers that come late or in another order do not play a message twice', async (t) => {
    const waits = [300, 9000, 300, 5000, 2500];
    let polls = 0;
    const latency = (kind) => (kind === 'poll' ? waits[polls++ % waits.length] : 180);
    await inWorld(polling({ latency }), async (st, world) => {
        const nodes = [world.join('a'), world.join('b')];
        checkAllOnce(st, nodes, await sendAll(world, nodes, { seconds: 30 }));
    })(t);
});

test('an older value of a message is not played after a newer one', async (t) => {
    let records = 0;
    // The third send reaches the server after the fourth.
    const latency = (kind) => (kind === 'record' && ++records === 3 ? 5000 : 180);
    await inWorld(polling({ latency }), async (st, world) => {
        const a = world.join('a');
        const b = world.join('b');
        let n = 0;
        a.script = (frame) => frame % 30 === 0 && n < 8 && a.fireEvent('move', String(n++));
        await world.clock.advance(15000);
        const values = b.played.map((event) => Number(event.payload));
        st.same(
            values,
            [...values].sort((x, y) => x - y),
        );
        st.equal(values[values.length - 1], 7);
    })(t);
});

test(
    'a node whose clock is ahead gets the messages after its own first one',
    inWorld(polling(), async (t, world) => {
        const a = world.join('a');
        const b = world.join('b');
        a.lastFetchTime = new Date(Date.now() + 5 * 60000).toISOString();
        a.fireEvent('hello');
        await world.clock.advance(3000);
        checkAllOnce(t, [a], await sendAll(world, [b], { seconds: 10 }));
    }),
);

// ---- Answers that arrive after leaving the group ----------------------------

const notFound = () => Object.assign(new Error('GraphQL error: Group not found'), { wait: 3000 });

[true, false].forEach((useWebSocket) => {
    const mode = useWebSocket ? 'WebSocket' : 'polling';

    [
        ['message', (service) => service.fireEvent('move')],
        ['variable', (service) => service.sendData([{ key: 'x', value: '1' }])],
        ['heartbeat of the host', (service) => Object.assign(service, { isHost: true }).renewHeartbeat()],
        ['heartbeat of a member', (service) => service.sendMemberHeartbeat()],
    ].forEach(([what, send]) => {
        test(`${mode}: a late failure of a ${what} does not disconnect from the next group`, async (t) => {
            let fail = true;
            await inWorld({ useWebSocket, latency: () => (fail ? notFound() : 100) }, async (st, world) => {
                const a = world.join('a');
                const reasons = [];
                a.setDisconnectCallback((reason) => reasons.push(reason));
                send(a);
                await world.clock.advance(1100);
                st.ok(world.requests.length > 0, 'it is on its way');
                fail = false;
                a.cleanupAndDisconnect('left');
                world.enter(a);
                await world.clock.advance(4000);
                st.same(reasons, ['left']);
                st.equal(a.groupId, 'group1');
            })(t);
        });
    });

    test(`${mode}: a message of the next group does not wait for a variable of the previous one`, async (t) => {
        let sends = 0;
        // The second variable fails long after the node has left.
        const latency = (kind) =>
            kind === 'data' && ++sends === 2 ? Object.assign(notFound(), { wait: 6000 }) : 100;
        await inWorld({ useWebSocket, latency }, async (st, world) => {
            const a = world.join('a');
            const reasons = [];
            a.setDisconnectCallback((reason) => reasons.push(reason));
            a.sendData([{ key: 'x', value: '1' }]);
            a.sendData([{ key: 'x', value: '2' }]);
            await world.clock.advance(2000);
            st.equal(sends, 2, 'the second one is on its way');
            a.cleanupAndDisconnect('left');
            world.enter(a);
            a.fireEvent('new');
            await world.clock.advance(1500);
            st.equal(world.count(useWebSocket ? 'events' : 'record'), 1, 'the message is sent');
            await world.clock.advance(6000);
            st.same(reasons, ['left']);
        })(t);
    });

    test(
        `${mode}: a message sent to the previous group is not in the history of the next one`,
        inWorld({ useWebSocket, latency: () => 3000 }, async (t, world) => {
            const a = world.join('a');
            a.fireEvent('old');
            await world.clock.advance(1100);
            t.equal(world.count(useWebSocket ? 'events' : 'record'), 1, 'it is on its way');
            a.cleanup();
            a.clearMessageHistory(); // as createGroup and joinGroup do
            world.enter(a);
            await world.clock.advance(4000);
            t.same(a.getMessageHistory(), []);
        }),
    );

    test(
        `${mode}: a message not sent yet when leaving is not sent to the next group`,
        inWorld({ useWebSocket }, async (t, world) => {
            const kind = useWebSocket ? 'events' : 'record';
            const a = world.join('a');
            const b = world.join('b');
            a.fireEvent('old', '1');
            await world.clock.advance(500);
            t.equal(world.count(kind), 0, 'it is still waiting to be sent');
            a.cleanup();
            world.enter(a);
            a.fireEvent('new', '2');
            await world.clock.advance(5000);
            t.same(names(b), ['new'], 'only the message of the next group arrives');
            t.equal(world.count(kind), 1);
        }),
    );

    test(
        `${mode}: a late answer does not hide a variable from the next group`,
        inWorld({ useWebSocket, latency: () => 400 }, async (t, world) => {
            const a = world.join('a');
            a.sendData([{ key: 'score', value: '7' }]);
            await world.clock.advance(300);
            a.cleanup();
            await world.clock.advance(50);
            world.rows = {};
            world.enter(a);
            await world.clock.advance(1000);
            a.sendData([{ key: 'score', value: '7' }], { initial: true });
            await world.clock.advance(3000);
            t.equal(world.rows.a && world.rows.a.score.value, '7');
        }),
    );
});

test(
    'messages waiting for a variable are not sent to the next group',
    inWorld(polling({ latency: () => 2000 }), async (t, world) => {
        const a = world.join('a');
        a.sendData([{ key: 'x', value: '1' }]);
        a.fireEvent('old');
        await world.clock.advance(1500);
        a.cleanup();
        world.enter(a);
        await world.clock.advance(5000);
        t.equal(world.count('record'), 0);
    }),
);

test(
    'a late heartbeat answer does not change when the next group expires',
    inWorld({}, async (t, world) => {
        const a = world.join('a');
        a.isHost = true;
        const expiresAt = new Date(Date.now() + 60000).toISOString();
        let answer;
        a.client.mutate = () => new Promise((resolve) => (answer = resolve));
        const renewed = a.renewHeartbeat();
        a.cleanup();
        world.enter(a);
        answer({ data: { renewHeartbeat: { expiresAt } } });
        await renewed;
        t.equal(a.expiresAt, null);
        t.equal(a.connectionTimer, null);
    }),
);
