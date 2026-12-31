const test = require('tap').test;
const minilog = require('minilog');
minilog.suggest.deny('vm', 'debug');
minilog.suggest.deny('vm', 'info');
minilog.suggest.deny('vm', 'warn');
minilog.suggest.deny('vm', 'error');
const { inWorld } = require('../fixtures/mesh-v2-boost-world');

const SIGNAL = '__smalruby_mesh_boost__';
const MINUTE = 60000;

const setVar = (service, value, key = 'x') => service.sendData([{ key, value: String(value) }], { force: true });
const press = (service) => service.runtime.emit('KEY_PRESSED', 'a');
const inClassFullScreen = (service) => service.setBoostContext({ inAssignment: true, fullScreen: true });
const stateOf = (service) => service.getBoostStatus().state;
const names = (service) => service.played.map((event) => event.name);
const everyFrame = (service) => (frame) => setVar(service, frame);

// Put a node into boost: its variable changes every frame for a while.
const boost = async (world, service) => {
    inClassFullScreen(service);
    press(service);
    service.script = everyFrame(service);
    for (let i = 0; i < 20 && stateOf(service) !== 'boosting'; i++) await world.clock.advance(1000);
    service.script = null;
    await world.clock.advance(1000);
};

// ---- Entering by itself ----------------------------------------------------

test(
    'a project that only changes a variable enters, though it is sent once a second',
    inWorld({}, async (t, world) => {
        const a = world.join('a');
        inClassFullScreen(a);
        press(a);
        a.script = everyFrame(a);
        await world.clock.advance(6000);
        t.equal(stateOf(a), 'idle', 'not yet');
        t.ok(world.count('data', a) <= 6, 'the real sends are about one a second');
        const wanted = a.getWantedSendCounts();
        t.ok(
            wanted.slice(1).every((count) => count >= 29 && count <= 31),
            `it wanted to send 30 times a second (${wanted})`,
        );
        await world.clock.advance(6000);
        t.equal(stateOf(a), 'boosting');
        t.same(a.boostEvents, ['boosting']);
    }),
);

test(
    'a project that only sends messages enters',
    inWorld({}, async (t, world) => {
        const a = world.join('a');
        inClassFullScreen(a);
        press(a);
        a.script = (frame) => a.fireEvent('move', String(frame));
        await world.clock.advance(12000);
        t.equal(stateOf(a), 'boosting');
    }),
);

test(
    'five variables changed in one frame are one wanted send',
    inWorld({}, async (t, world) => {
        const a = world.join('a');
        a.script = (frame) => {
            if (frame % 30 === 10) ['a', 'b', 'c', 'd', 'e'].forEach((key) => setVar(a, frame, key));
        };
        await world.clock.advance(5000);
        t.same([...new Set(a.getWantedSendCounts().slice(1))], [1]);
    }),
);

const staysIdle = (name, prepare) =>
    test(
        `does not enter: ${name}`,
        inWorld({}, async (t, world) => {
            const a = world.join('a');
            inClassFullScreen(a);
            press(a);
            prepare(a, world);
            await world.clock.advance(25000);
            t.equal(stateOf(a), 'idle');
        }),
    );

staysIdle('one change a second', (a) => {
    a.script = (frame) => frame % 30 === 0 && setVar(a, frame);
});
staysIdle('the same value is set every frame', (a) => {
    a.script = () => setVar(a, 'same');
});
staysIdle('the same message is sent every frame', (a) => {
    a.script = () => a.fireEvent('move', 'same');
});
staysIdle('not in full screen', (a) => {
    a.setBoostContext({ inAssignment: true, fullScreen: false });
    a.script = everyFrame(a);
});
staysIdle('not in an assignment', (a) => {
    a.setBoostContext({ inAssignment: false, fullScreen: true });
    a.script = everyFrame(a);
});
staysIdle('only the values of others change', (a, world) => {
    const b = world.join('b');
    b.script = everyFrame(b);
});

test(
    '30 seconds without input does not enter, and input enters again',
    inWorld({}, async (t, world) => {
        const a = world.join('a');
        press(a);
        a.script = everyFrame(a);
        await world.clock.advance(31000);
        inClassFullScreen(a);
        await world.clock.advance(5000);
        t.equal(stateOf(a), 'idle');
        a.runtime.ioDevices.mouse._clientX = 50;
        await world.clock.advance(2000);
        t.equal(stateOf(a), 'boosting', 'the mouse is an input too');
    }),
);

test(
    'the slider of a monitor counts, the first send of all variables does not',
    inWorld({}, async (t, world) => {
        const a = world.join('a');
        const variable = { name: 'speed', value: 0, type: '' };
        a.runtime.stage.variables.id = variable;
        a.sendAllGlobalVariables();
        await world.clock.advance(2100);
        t.same([...new Set(a.getWantedSendCounts())], [0]);
        a.script = (frame) => {
            variable.value = frame;
        };
        await world.clock.advance(3000);
        t.ok(a.getWantedSendCounts().pop() >= 29);
    }),
);

// ---- Sending faster --------------------------------------------------------

test(
    'variables and messages are sent every 0.2 seconds',
    inWorld({}, async (t, world) => {
        const a = world.join('a');
        await boost(world, a);
        a.script = (frame) => {
            setVar(a, frame);
            a.fireEvent('move', String(frame));
        };
        const from = world.clock.now();
        await world.clock.advance(10000);
        const data = world.count('data', a, from);
        const events = world.count('events', a, from);
        t.ok(data >= 49 && data <= 52, `variables: ${data}`);
        t.ok(events >= 48 && events <= 52, `messages: ${events}`);
    }),
);

test(
    'the interval holds on a slow network, and is counted from the start',
    inWorld({ latency: () => 450 }, async (t, world) => {
        const a = world.join('a');
        await boost(world, a);
        a.script = everyFrame(a);
        const from = world.clock.now();
        await world.clock.advance(10000);
        const data = world.count('data', a, from);
        t.ok(data >= 48 && data <= 52, `variables: ${data}`);
    }),
);

test(
    'the same content stays at once a second, and is not dropped',
    inWorld({}, async (t, world) => {
        const a = world.join('a');
        await boost(world, a);
        a.script = () => {
            setVar(a, 'same');
            a.fireEvent('ping', 'same');
        };
        await world.clock.advance(2000);
        const from = world.clock.now();
        await world.clock.advance(10000);
        const data = world.count('data', a, from);
        const events = world.count('events', a, from);
        t.ok(data >= 8 && data <= 11, `variables: ${data}`);
        t.ok(events >= 8 && events <= 11, `messages: ${events}`);
    }),
);

test(
    'a waiting same content rides with a changed one, without more requests',
    inWorld({}, async (t, world) => {
        const a = world.join('a');
        await boost(world, a);
        setVar(a, 'A', 'sender');
        await world.clock.advance(3000);
        a.script = (frame) => {
            setVar(a, 'A', 'sender');
            setVar(a, frame);
        };
        const from = world.clock.now();
        await world.clock.advance(5000);
        const sent = world.requests.filter((r) => r.kind === 'data' && r.at >= from);
        t.ok(sent.length <= 26, `${sent.length}`);
        t.ok(
            sent.slice(1).every((r) => r.variables.data.length === 2),
            'both are in every request',
        );
    }),
);

test(
    'a variable set before a changed message arrives before it',
    inWorld({ latency: () => 450 }, async (t, world) => {
        const a = world.join('a');
        const b = world.join('b');
        await boost(world, a);
        setVar(a, 'A', 'sender');
        await world.clock.advance(3000);
        const seen = [];
        b.broadcastEvent = (event) =>
            seen.push(`${event.payload}:${b.remoteData.a.count.value}:${b.remoteData.a.sender.timestamp}`);
        let n = 0;
        a.script = (frame) => {
            if (frame % 9 !== 0) return;
            n++;
            setVar(a, n, 'count');
            setVar(a, 'A', 'sender');
            a.fireEvent('turn', String(n));
        };
        await world.clock.advance(6000);
        t.ok(seen.length > 10, `${seen.length}`);
        seen.forEach((item) => {
            const [message, count] = item.split(':').map(Number);
            t.ok(count >= message, `count ${count} is there when message ${message} is received`);
        });
    }),
);

test('an older value does not stay when the requests pass each other', async (t) => {
    let slow = null;
    const latency = (kind, count, variables) => {
        if (kind !== 'data' || !slow) return 100;
        const item = variables.data.find(({ key }) => key === 'x');
        return item && item.value === slow ? 1000 : 100;
    };
    await inWorld({ latency }, async (st, world) => {
        const a = world.join('a');
        const b = world.join('b');
        await boost(world, a);
        await world.clock.advance(2000);
        slow = 'old';
        setVar(a, 'old');
        await world.clock.advance(210);
        a.sendData([{ key: 'x', value: 'new' }]);
        await world.clock.advance(3000);
        st.equal(world.rows.a.x.value, 'new', 'the server has the last value');
        st.equal(b.remoteData.a.x.value, 'new', 'the others have the last value');
        st.equal(a.getRemoteVariable('x'), 'new');
        st.equal(a.lastSentData.x, 'new');
        const from = world.clock.now();
        await world.clock.advance(5000);
        st.equal(world.count('data', a, from), 0, 'and it is not sent forever');
    })(t);
});

test('going back to the confirmed value while another is on its way is sent', async (t) => {
    let latencyMs = 100;
    await inWorld({ latency: () => latencyMs }, async (st, world) => {
        const a = world.join('a');
        await boost(world, a);
        a.sendData([{ key: 'x', value: '1' }]);
        await world.clock.advance(3000);
        latencyMs = 500;
        a.sendData([{ key: 'x', value: '2' }]);
        await world.clock.advance(210);
        a.sendData([{ key: 'x', value: '1' }]);
        await world.clock.advance(3000);
        st.equal(world.rows.a.x.value, '1');
    })(t);
});

test(
    'an older delivery does not replace a newer one',
    inWorld({}, async (t, world) => {
        const a = world.join('a');
        const b = world.join('b');
        await boost(world, a);
        const status = (value, ms) => ({
            nodeId: 'a',
            data: [{ key: 'x', value }],
            timestamp: new Date(Date.now() + ms).toISOString(),
        });
        b.handleDataUpdate(status('new', 200));
        b.handleDataUpdate(status('old', 0));
        t.equal(b.getRemoteVariable('x'), 'new');
        const batch = (payload, orderKey) => ({
            firedByNodeId: 'a',
            events: [{ name: 'm', payload, orderKey, firedByNodeId: 'a', timestamp: new Date().toISOString() }],
        });
        b.handleBatchEvent(batch('new', '20261226120001-0000900'));
        b.handleBatchEvent(batch('old', '20261226120000-0000899'));
        b.handleBatchEvent(batch('again', '20261226120500-0000001')); // rejoined: the number starts again
        await world.clock.advance(100);
        t.same(
            b.played.filter((e) => e.name === 'm').map((e) => e.payload),
            ['new', 'again'],
        );
    }),
);

test('requests without an answer do not pile up', async (t) => {
    let hang = false;
    await inWorld({ latency: () => (hang ? Infinity : 100) }, async (st, world) => {
        const a = world.join('a');
        await boost(world, a);
        await world.clock.advance(1000);
        hang = true;
        const before = world.pending;
        a.script = everyFrame(a);
        await world.clock.advance(20000);
        st.equal(world.pending - before, 3);
        a.cleanup();
        await world.clock.advance(5000);
        st.equal(world.pending - before, 3, 'nothing more after leaving');
    })(t);
});

test('failed sends keep the interval', async (t) => {
    let fail = false;
    await inWorld({ latency: () => (fail ? new Error('temporary failure') : 100) }, async (st, world) => {
        const a = world.join('a');
        await boost(world, a);
        fail = true;
        a.script = (frame) => {
            setVar(a, frame);
            a.fireEvent('move', String(frame));
        };
        const from = world.clock.now();
        await world.clock.advance(10000);
        st.ok(world.count('data', a, from) <= 52);
        st.ok(world.count('events', a, from) <= 52);
        fail = false;
        await world.clock.advance(1000);
        st.ok(Number(world.rows.a.x.value) > 290, 'it goes on after the failure');
    })(t);
});

test(
    'after the boost the sends are as before, one at a time',
    inWorld({ latency: () => 450 }, async (t, world) => {
        const a = world.join('a');
        await boost(world, a);
        a.script = everyFrame(a);
        await world.clock.advance(3 * MINUTE);
        t.equal(stateOf(a), 'resting');
        await world.clock.advance(2000);
        const from = world.clock.now();
        world.maxPending = 0;
        await world.clock.advance(14500);
        const data = world.count('data', a, from);
        t.ok(data >= 9 && data <= 11, `1 second + the round trip: ${data}`);
        t.equal(world.maxPending, 1);
    }),
);

// ---- The signal ------------------------------------------------------------

[true, false].forEach((useWebSocket) => {
    const mode = useWebSocket ? 'WebSocket' : 'polling';

    test(
        `${mode}: the whole group boosts and the signal is not a message`,
        inWorld({ useWebSocket }, async (t, world) => {
            const a = world.join('a');
            const b = world.join('b');
            await boost(world, a);
            await world.clock.advance(3000);
            t.equal(stateOf(b), 'boosting', 'b needs no full screen');
            const diff = Math.abs(a.getBoostStatus().remainingMs - b.getBoostStatus().remainingMs);
            t.ok(diff < 3000, `about the same time is left (${diff})`);
            a.fireEvent('hello');
            await world.clock.advance(3000);
            t.same(names(b), ['hello']);
            t.same(
                b.getMessageHistory().map((m) => m.name),
                ['hello'],
            );
            t.same(
                a.getMessageHistory().map((m) => m.name),
                ['hello'],
            );
            b.script = everyFrame(b);
            const from = world.clock.now();
            await world.clock.advance(10000);
            t.ok(world.count('data', b, from) >= 48, 'b sends faster too');
        }),
    );

    test(
        `${mode}: it ends after 3 minutes for everyone, though the signal is sent again`,
        inWorld({ useWebSocket }, async (t, world) => {
            const a = world.join('a');
            const b = world.join('b');
            await boost(world, a);
            await world.clock.advance(3000);
            const left = a.getBoostStatus().remainingMs;
            await world.clock.advance(left - 100);
            t.equal(stateOf(a), 'boosting');
            const signals = world.requests.filter(
                (r) => r.variables.events && r.variables.events.some((e) => e.eventName === SIGNAL),
            );
            t.ok(signals.length >= 3 && signals.length <= 7, `sent about once a minute (${signals.length})`);
            t.ok(
                signals.every((r) => r.nodeId === 'a'),
                'only by the one who started it',
            );
            await world.clock.advance(3000);
            t.equal(stateOf(a), 'resting');
            t.equal(stateOf(b), 'resting');
            t.same(b.boostEvents, ['boosting', 'resting']);
            await world.clock.advance(MINUTE);
            t.equal(stateOf(b), 'resting');
        }),
    );

    test(
        `${mode}: someone who joins later boosts for the rest of the time`,
        inWorld({ useWebSocket }, async (t, world) => {
            const a = world.join('a');
            await boost(world, a);
            await world.clock.advance(30000);
            const c = world.join('c');
            await world.clock.advance(MINUTE);
            t.equal(stateOf(c), 'boosting');
            const diff = c.getBoostStatus().remainingMs - a.getBoostStatus().remainingMs;
            t.ok(diff < 3000, `the time is not longer (${diff})`);
        }),
    );
});

test(
    'a message of the same name from a project does nothing',
    inWorld({}, async (t, world) => {
        const a = world.join('a');
        const b = world.join('b');
        a.fireEvent(SIGNAL, 'x1:manual:180000');
        a.fireEvent(SIGNAL);
        await world.clock.advance(3000);
        t.equal(world.count('events'), 0, 'it is not sent');
        const fromOldVersion = (payload) =>
            b.handleBatchEvent({
                firedByNodeId: 'old',
                events: [{ name: SIGNAL, payload, firedByNodeId: 'old', timestamp: new Date().toISOString() }],
            });
        ['', null, 'hello', 'x1:manual:', 'x1:other:1000', 'x1:manual:-5', 'x1:manual:1e9'].forEach(fromOldVersion);
        await world.clock.advance(1000);
        t.equal(stateOf(b), 'idle');
        t.same(b.played, []);
    }),
);

test(
    'a signal cannot be longer than 3 minutes',
    inWorld({}, async (t, world) => {
        const b = world.join('b');
        b.handleBatchEvent({
            firedByNodeId: 'a',
            events: [
                {
                    name: SIGNAL,
                    payload: 'x1:manual:999999',
                    firedByNodeId: 'a',
                    timestamp: new Date().toISOString(),
                },
            ],
        });
        t.equal(b.getBoostStatus().remainingMs, 3 * MINUTE);
    }),
);

// ---- Resting ---------------------------------------------------------------

test(
    'after a boost only the button starts the next one',
    inWorld({}, async (t, world) => {
        const a = world.join('a');
        const b = world.join('b');
        t.equal(a.resumeBoost(), false, 'nothing to resume yet');
        await boost(world, a);
        t.equal(a.resumeBoost(), false, 'already boosting');
        a.setBoostContext({ inAssignment: true, fullScreen: false });
        await world.clock.advance(MINUTE);
        t.equal(stateOf(a), 'boosting', 'leaving the full screen does not stop it');
        a.script = everyFrame(a);
        inClassFullScreen(a);
        await world.clock.advance(3 * MINUTE);
        press(a);
        await world.clock.advance(20000);
        t.equal(stateOf(a), 'resting', 'it does not enter by itself');
        a.script = null;
        await world.clock.advance(2 * MINUTE);
        t.equal(b.resumeBoost(), false, 'b is not in an assignment');
        t.equal(a.resumeBoost(), true, 'no traffic and no input is needed');
        await world.clock.advance(1000);
        t.equal(stateOf(a), 'boosting');
        t.equal(stateOf(b), 'boosting');
        await world.clock.advance(3 * MINUTE + 1000);
        t.equal(stateOf(b), 'resting');
    }),
);

test(
    'a member who joined later and enters by itself does not wake the resting ones',
    inWorld({}, async (t, world) => {
        const a = world.join('a');
        await boost(world, a);
        await world.clock.advance(3 * MINUTE);
        const c = world.join('c');
        await boost(world, c);
        t.equal(stateOf(c), 'boosting');
        t.equal(stateOf(a), 'resting');
    }),
);

test(
    'two who start at the same time still end after 3 minutes',
    inWorld({}, async (t, world) => {
        const both = [world.join('a'), world.join('b')];
        both.forEach((node) => {
            inClassFullScreen(node);
            press(node);
            node.script = everyFrame(node);
        });
        await world.clock.advance(12000);
        t.same(both.map(stateOf), ['boosting', 'boosting']);
        await world.clock.advance(3 * MINUTE);
        t.same(both.map(stateOf), ['resting', 'resting']);
        await world.clock.advance(MINUTE);
        t.same(both.map(stateOf), ['resting', 'resting']);
    }),
);

test(
    'leaving the group forgets it, and it can enter again after joining',
    inWorld({}, async (t, world) => {
        const a = world.join('a');
        await boost(world, a);
        a.cleanup();
        t.equal(stateOf(a), 'idle');
        t.same(a.boostEvents, ['boosting', 'idle']);
        await world.clock.advance(5000);
        world.enter(a);
        await boost(world, a);
        t.equal(stateOf(a), 'boosting');
    }),
);

// Several requests are on their way when a node leaves: their answers are about the previous group.
[true, false].forEach((useWebSocket) => {
    const mode = useWebSocket ? 'WebSocket' : 'polling';

    test(`${mode}: late failures disconnect once, and not from the next group`, async (t) => {
        const notFound = Object.assign(new Error('GraphQL error: Group not found'), { wait: 1000 });
        let fail = false;
        await inWorld({ useWebSocket, latency: () => (fail ? notFound : 100) }, async (st, world) => {
            const a = world.join('a');
            const reasons = [];
            a.setDisconnectCallback((reason) => reasons.push(reason));
            const failTwo = async () => {
                fail = true;
                const before = world.requests.length;
                a.fireEvent('move', `${before}`);
                await world.clock.advance(210);
                setVar(a, before);
                await world.clock.advance(10);
                fail = false;
                const kinds = world.requests.slice(before).map(({ kind }) => kind);
                st.ok(kinds.includes('data') && kinds.some((kind) => kind === 'events' || kind === 'record'));
            };
            await boost(world, a);
            await failTwo();
            a.cleanupAndDisconnect('left');
            world.enter(a);
            await world.clock.advance(3000);
            st.same(reasons, ['left'], 'it stays in the next group');
            st.equal(a.groupId, 'group1');

            await boost(world, a);
            await failTwo();
            await world.clock.advance(3000);
            st.same(reasons, ['left', 'expired'], 'one disconnection for the failures of one group');
        })(t);
    });
});

[true, false].forEach((useWebSocket) => {
    test(
        `${useWebSocket ? 'WebSocket' : 'polling'}: a boosted message not sent yet is not sent to the next group`,
        inWorld({ useWebSocket }, async (t, world) => {
            const kind = useWebSocket ? 'events' : 'record';
            const a = world.join('a');
            await boost(world, a);
            t.equal(stateOf(a), 'boosting');
            const before = world.count(kind);
            a.fireEvent('old', '1');
            a.cleanup();
            world.enter(a);
            await world.clock.advance(3000);
            t.equal(world.count(kind), before, 'nothing is sent');
        }),
    );
});

test(
    'an answer of the previous group does not hide a variable from the new one',
    inWorld({ latency: () => 400 }, async (t, world) => {
        const a = world.join('a');
        await boost(world, a);
        setVar(a, '7', 'score');
        await world.clock.advance(210);
        a.cleanup();
        await world.clock.advance(2000);
        world.rows = {};
        world.enter(a);
        a.sendData([{ key: 'score', value: '7' }], { initial: true });
        await world.clock.advance(3000);
        t.equal(world.rows.a && world.rows.a.score.value, '7');
    }),
);

// ---- Polling ---------------------------------------------------------------

test(
    'polling: every 0.4 seconds, and the messages of two busy nodes all arrive once',
    inWorld({ useWebSocket: false }, async (t, world) => {
        const nodes = [world.join('a'), world.join('b')];
        await boost(world, nodes[0]);
        await world.clock.advance(5000);
        t.equal(stateOf(nodes[1]), 'boosting');
        // The clock of b is behind: its order keys come before those of a.
        const generate = nodes[1]._generateOrderKey;
        nodes[1]._generateOrderKey = function (firedAt) {
            return generate.call(this, new Date(firedAt.getTime() - 5000));
        };
        let sent = 0;
        nodes.forEach((node) => {
            node.script = (frame) => {
                if (sent < 200 && frame % 6 === 0) node.fireEvent(`${node.meshId}${sent++}`, 'v');
            };
        });
        const from = world.clock.now();
        await world.clock.advance(10000);
        const polls = world.count('poll', nodes[0], from);
        t.ok(polls >= 24 && polls <= 26, `${polls}`);
        await world.clock.advance(13000);
        t.equal(sent, 200);
        t.equal(names(nodes[0]).length + names(nodes[1]).length, sent, 'none is lost, none is played twice');
    }),
);

test(
    'polling: when the boost ends nothing is played again',
    inWorld({ useWebSocket: false }, async (t, world) => {
        const a = world.join('a');
        const b = world.join('b');
        b.fireEvent('before');
        await world.clock.advance(4000);
        await boost(world, a);
        let n = 0;
        b.script = (frame) => frame % 60 === 0 && b.fireEvent(`m${n++}`);
        await world.clock.advance(3 * MINUTE + 20000);
        b.script = null;
        await world.clock.advance(5000);
        t.equal(stateOf(a), 'resting');
        t.equal(names(a).length, new Set(names(a)).size, 'no message is played twice');
        t.equal(names(a).length, n + 1);
    }),
);
