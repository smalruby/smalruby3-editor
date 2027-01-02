const tap = require('tap');
const test = tap.test;
const minilog = require('minilog');
['debug', 'info', 'warn', 'error'].forEach((level) => minilog.suggest.deny('vm', level));

process.env.MESH_NETWORK_FILTER = 'false';
// つなぎ直したときの変数のまとめ送りを、1 秒待たせない
process.env.MESH_DATA_UPDATE_INTERVAL_MS = '100';

const EventEmitter = require('events');
const MeshV2Blocks = require('../../src/extensions/scratch3_mesh_v2/index.js');
const Variable = require('../../src/engine/variable');

// 1 回の接続だけに効くドメイン (#6022)
const CLASS_DOMAIN = 'class01';
const ONE_TIME_DOMAIN = 'one-time-abc123';
const STORAGE_KEY = 'mesh_v2_domain';
const MINUTE = 60 * 1000;
const LOST = 'PERIPHERAL_CONNECTION_LOST_ERROR';

tap.teardown(() => {
    delete global.window;
});

const tick = async () => {
    for (let i = 0; i < 30; i++) await Promise.resolve();
    await new Promise((resolve) => setImmediate(resolve));
};

const waitForAnswer = async (blocks) => {
    for (let i = 0; i < 100 && blocks.connectionState === 'connecting'; i++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
};

const graphQLError = (errorType) => Object.assign(new Error(errorType), { graphQLErrors: [{ errorType }] });

const createRuntime = () => {
    const runtime = new EventEmitter();
    runtime.events = [];
    const emit = runtime.emit.bind(runtime);
    runtime.emit = (name, ...args) => {
        runtime.events.push(name);
        return emit(name, ...args);
    };
    const stage = {
        variables: { v1: { id: 'v1', name: 'score', value: 42, type: Variable.SCALAR_TYPE } },
        lookupOrCreateVariable: () => ({}),
        createVariable: () => {},
        setVariableValue: () => {},
        renameVariable: () => {},
    };
    Object.assign(runtime, {
        registerPeripheralExtension: () => {},
        getOpcodeFunction: () => () => {},
        createNewGlobalVariable: () => {},
        _primitives: {},
        getTargetForStage: () => stage,
    });
    [
        'PERIPHERAL_LIST_UPDATE',
        'PERIPHERAL_CONNECTED',
        'PERIPHERAL_DISCONNECTED',
        'PERIPHERAL_REQUEST_ERROR',
        LOST,
    ].forEach((name) => {
        runtime.constructor[name] = name;
    });
    return runtime;
};

/**
 * 本物の拡張とサービスに、代役のサーバーをつなぐ。
 * @param {object} t - tap の文脈。
 * @param {object} [options] - 端末の様子。
 * @param {?string} [options.domain] - 端末が覚えているドメイン。
 * @param {boolean} [options.polling] - ポーリングでつなぐか。
 * @returns {object} 道具。
 */
const setUp = (t, { domain = CLASS_DOMAIN, polling = false } = {}) => {
    const stored = domain ? { [STORAGE_KEY]: domain } : {};
    const storageLog = [];
    global.window = {
        location: { search: '' },
        localStorage: {
            getItem: (key) => (key in stored ? stored[key] : null),
            setItem: (key, value) => {
                storageLog.push(['set', key, value]);
                stored[key] = value;
            },
            removeItem: (key) => {
                storageLog.push(['remove', key]);
                delete stored[key];
            },
        },
    };
    const blocks = new MeshV2Blocks(createRuntime());
    const service = blocks.meshService;
    const sent = [];
    const server = { groups: [], nodes: [], answers: {}, expiresInMs: 35 * MINUTE, subscribers: [] };
    const expiresAt = () => new Date(Date.now() + server.expiresInMs).toISOString();
    const defaults = {
        CreateDomain: () => ({ createDomain: 'ip-domain' }),
        CreateGroup: (v) => ({
            createGroup: {
                id: `group-of-${v.domain}`,
                name: v.name,
                domain: v.domain,
                expiresAt: expiresAt(),
                useWebSocket: v.useWebSocket,
            },
        }),
        JoinGroup: (v) => ({ joinGroup: { domain: v.domain, expiresAt: expiresAt(), useWebSocket: !polling } }),
        ListGroupsByDomain: (v) => ({ listGroupsByDomain: server.groups.filter((g) => g.domain === v.domain) }),
        ListNodesInGroup: () => ({ listNodesInGroup: server.nodes.map((id) => ({ id })) }),
        ListGroupStatuses: () => ({ listGroupStatuses: [] }),
        PollGroupData: () => ({ pollGroupData: { events: [], nodeStatuses: [] } }),
        ReportDataByNode: () => ({ reportDataByNode: { nodeStatus: { data: [] } } }),
        FireEventsByNode: () => ({}),
        RecordEventsByNode: () => ({ recordEventsByNode: { recordedCount: 1 } }),
        RenewHeartbeat: () => ({ renewHeartbeat: { expiresAt: service.expiresAt } }),
        SendMemberHeartbeat: () => ({ sendMemberHeartbeat: {} }),
        LeaveGroup: () => ({}),
        DissolveGroup: () => ({}),
    };
    const request = async (document, variables = {}) => {
        const name = document.definitions[0].name.value.replace('CreateUnlistedGroup', 'CreateGroup');
        sent.push({ name, variables });
        const answer = server.answers[name] || defaults[name];
        return { data: await answer(variables) };
    };
    service.client = {
        mutate: ({ mutation, variables }) => request(mutation, variables),
        query: ({ query, variables }) => request(query, variables),
        subscribe: ({ variables }) => ({
            subscribe: (observer) => {
                sent.push({ name: 'Subscribe', variables });
                server.subscribers.push(observer);
                return { unsubscribe: () => {} };
            },
        }),
    };
    service.testWebSocket = () => Promise.resolve(!polling);
    t.teardown(() => {
        blocks.disconnect();
        service.cleanup();
    });
    const of = (name) => sent.filter((item) => item.name === name).map((item) => item.variables);
    const addGroup = (values = {}) => {
        server.groups.push({
            id: 'g1',
            domain: ONE_TIME_DOMAIN,
            name: 'abcdef',
            hostId: 'abcdef',
            expiresAt: expiresAt(),
            ...values,
        });
    };
    return { blocks, service, runtime: blocks.runtime, sent, of, server, stored, storageLog, addGroup };
};

/**
 * 元どおりか: ドメイン・席・localStorage と、connect() がクラスのドメインでつなぐこと。
 * @param {object} t - tap の文脈。
 * @param {object} w - setUp の返り値。
 * @param {?string} domain - 元のドメイン。
 */
const checkRestored = async (t, w, domain = CLASS_DOMAIN) => {
    const { blocks, service, of, stored, storageLog } = w;
    t.equal(blocks.domain, domain, '拡張のドメインが元どおり');
    t.equal(service.domain, domain, 'サービスのドメインが元どおり');
    t.equal(service.meshId, `${blocks.nodeId}s07`, '席が元どおり');
    t.equal(service.groupId, null, 'グループに残っていない');
    t.same(storageLog, [], 'localStorage を書いていない');
    t.equal(stored[STORAGE_KEY], domain || undefined);
    const before = of('CreateGroup').length;
    blocks.connect('meshV2_host');
    await waitForAnswer(blocks);
    t.equal(blocks.connectionState, 'connected', 'ふつうの接続ができる');
    const created = of('CreateGroup')[before];
    t.equal(created.domain, domain || 'ip-domain', 'クラスのドメインでつながる');
    t.equal(created.name, `${blocks.nodeId}s07|host=7`, 'グループの名前に席が戻る');
    t.notOk('unlisted' in created, 'ふつうのグループは、いままでの形で作る');
};

const seat7 = { seat: 7, teacher: false };

for (const polling of [false, true]) {
    const mode = polling ? 'ポーリング' : 'WebSocket';
    for (const domain of [CLASS_DOMAIN, null]) {
        test(`作って、自分で切る (${mode}・${domain})`, async (t) => {
            const w = setUp(t, { domain, polling });
            w.blocks.setClassroomSeat(seat7);
            t.same(await w.blocks.createOneTimeGroup(ONE_TIME_DOMAIN), { result: 'connected', errorType: null });
            t.equal(w.blocks.connectionState, 'connected');
            t.equal(w.service.useWebSocket, !polling);
            const [created] = w.of('CreateGroup');
            t.equal(created.domain, ONE_TIME_DOMAIN);
            t.equal(created.unlisted, true, '名前の索引に載せない');
            t.equal(w.blocks.domain, domain, 'つながっているあいだも、クラスのドメインは変わらない');

            w.blocks.disconnect();
            await tick();
            t.match(w.of('DissolveGroup'), [{ domain: ONE_TIME_DOMAIN, hostId: created.hostId }]);
            t.equal(w.blocks.getOneTimeStatus().endReason, 'user');
            t.notOk(w.runtime.events.includes(LOST));
            await checkRestored(t, w, domain);
        });
    }

    test(`入って、自分で切る (${mode})`, async (t) => {
        const w = setUp(t, { polling });
        w.blocks.setClassroomSeat(seat7);
        w.addGroup();
        t.same(await w.blocks.joinOneTimeGroup(ONE_TIME_DOMAIN), { result: 'connected', errorType: null });
        t.match(w.of('JoinGroup'), [{ domain: ONE_TIME_DOMAIN, groupId: 'g1', nodeId: w.blocks.nodeId }]);
        t.equal(w.service.groupHostId, 'abcdef');
        w.blocks.disconnect();
        await tick();
        t.match(w.of('LeaveGroup'), [{ domain: ONE_TIME_DOMAIN, nodeId: w.blocks.nodeId }]);
        await checkRestored(t, w);
    });

    test(`期限が来ると切れる (${mode})`, async (t) => {
        const w = setUp(t, { polling });
        w.blocks.setClassroomSeat(seat7);
        w.server.expiresInMs = 60;
        await w.blocks.createOneTimeGroup(ONE_TIME_DOMAIN);
        w.server.expiresInMs = 35 * MINUTE;
        await new Promise((resolve) => setTimeout(resolve, 100));
        t.equal(w.blocks.getOneTimeStatus().endReason, 'timeLimit');
        t.match(w.of('DissolveGroup'), [{ domain: ONE_TIME_DOMAIN }]);
        await checkRestored(t, w);
    });

    test(`送る通信のどの項目にも、席の印と参加コードが無い (${mode})`, async (t) => {
        const w = setUp(t, { polling });
        for (const info of [seat7, { seat: null, teacher: true }]) {
            w.blocks.setClassroomSeat(info);
            w.addGroup();
            for (const start of ['createOneTimeGroup', 'joinOneTimeGroup']) {
                await w.blocks[start](ONE_TIME_DOMAIN);
                w.service.fireEvent('hello', 'x');
                await w.service.fireEventsBatch([{ eventName: 'hello', payload: 'x', firedAt: Date.now() }]);
                await w.service.sendData([{ key: 'score', value: '1' }], { force: true });
                await (w.service.isHost ? w.service.renewHeartbeat() : w.service.sendMemberHeartbeat());
                await w.service.listNodesInGroup();
                w.blocks.disconnect();
                await tick();
            }
        }
        t.ok(w.of('ReportDataByNode').length > 0);
        t.ok(w.of(polling ? 'RecordEventsByNode' : 'FireEventsByNode').length > 0);
        w.sent.forEach(({ name, variables }) => {
            const text = JSON.stringify(variables);
            t.notMatch(text, /s07|teacher|host=|seats=/, `${name} に席の印が無い`);
            t.notOk(text.includes(CLASS_DOMAIN), `${name} に参加コードが無い`);
        });
    });
}

test('ホストが解散すると、入った側は「相手がいなくなった」で切れる', async (t) => {
    const w = setUp(t);
    w.blocks.setClassroomSeat(seat7);
    w.addGroup();
    await w.blocks.joinOneTimeGroup(ONE_TIME_DOMAIN);
    w.server.subscribers[0].next({ data: { onMessageInGroup: { groupDissolve: { message: 'x' } } } });
    t.equal(w.blocks.getOneTimeStatus().endReason, 'peerLeft');
    await checkRestored(t, w);
});

test('ポーリングでは、解散の前に合図を書き、入った側は次の読み取りで切れる', async (t) => {
    const host = setUp(t, { polling: true });
    await host.blocks.createOneTimeGroup(ONE_TIME_DOMAIN);
    const [{ hostId }] = host.of('CreateGroup');
    host.blocks.disconnect();
    await tick();
    t.same(
        host.sent.map(({ name }) => name).filter((name) => /Record|Dissolve/.test(name)),
        ['RecordEventsByNode', 'DissolveGroup'],
    );
    const [{ events, nodeId, domain }] = host.of('RecordEventsByNode');
    t.same([nodeId, domain, events.length], [hostId, ONE_TIME_DOMAIN, 1]);

    const poll = async (w, firedByNodeId) => {
        const event = { name: events[0].eventName, payload: '', firedByNodeId, cursor: `EVENT#${firedByNodeId}` };
        w.server.answers.PollGroupData = () => ({ pollGroupData: { events: [event], nodeStatuses: [] } });
        await w.service.pollEvents();
    };
    const w = setUp(t, { polling: true });
    w.blocks.setClassroomSeat(seat7);
    w.addGroup({ hostId });
    await w.blocks.joinOneTimeGroup(ONE_TIME_DOMAIN);
    await poll(w, 'someone');
    t.equal(w.blocks.getOneTimeStatus().state, 'connected', 'ほかの端末からの合図では切れない');
    await poll(w, hostId);
    t.equal(w.blocks.getOneTimeStatus().endReason, 'peerLeft');
    await checkRestored(t, w);
});

test('ポーリングでは、入ったのと同じ 1 秒のうちにホストが抜けても、合図を読める', async (t) => {
    const w = setUp(t, { polling: true });
    w.addGroup({ hostId: 'host' });
    await w.blocks.joinOneTimeGroup(ONE_TIME_DOMAIN);
    await w.service.pollEvents();
    const [{ since }] = w.of('PollGroupData');
    // サーバーは、秒の単位の時刻で並べたキーが since より大きいものだけを返す
    t.ok(`EVENT#${since.slice(0, 19)}+00:00#` > `EVENT#${since}`, since);
});

test('合図を書けなくても、解散する。WebSocket とふつうの接続では合図を書かない', async (t) => {
    const w = setUp(t, { polling: true });
    w.server.answers.RecordEventsByNode = () => Promise.reject(new Error('boom'));
    await w.blocks.createOneTimeGroup(ONE_TIME_DOMAIN);
    w.blocks.disconnect();
    await tick();
    t.equal(w.of('DissolveGroup').length, 1);
    w.blocks.connect('meshV2_host');
    await waitForAnswer(w.blocks);
    w.blocks.disconnect();
    await tick();
    t.equal(w.of('DissolveGroup').length, 2);
    t.equal(w.of('RecordEventsByNode').length, 1);

    const ws = setUp(t);
    await ws.blocks.createOneTimeGroup(ONE_TIME_DOMAIN);
    ws.blocks.disconnect();
    await tick();
    t.same(ws.of('RecordEventsByNode'), []);
});

test('期限のころにホストが解散したときは、期限で切れたことにする', async (t) => {
    const w = setUp(t);
    w.addGroup();
    w.server.expiresInMs = 5000;
    await w.blocks.joinOneTimeGroup(ONE_TIME_DOMAIN);
    w.server.subscribers[0].next({ data: { onMessageInGroup: { groupDissolve: { message: 'x' } } } });
    t.equal(w.blocks.getOneTimeStatus().endReason, 'timeLimit');
});

test('合図の失敗で切れたわけ', async (t) => {
    const cases = [
        ['createOneTimeGroup', 'RenewHeartbeat', 'GroupNotFound', 'network'],
        ['joinOneTimeGroup', 'SendMemberHeartbeat', 'GroupNotFound', 'peerLeft'],
        ['joinOneTimeGroup', 'SendMemberHeartbeat', 'NodeNotFound', 'network'],
    ];
    for (const [start, operation, errorType, reason] of cases) {
        const w = setUp(t);
        w.blocks.setClassroomSeat(seat7);
        w.addGroup();
        await w.blocks[start](ONE_TIME_DOMAIN);
        w.server.answers[operation] = () => Promise.reject(graphQLError(errorType));
        await (w.service.isHost ? w.service.renewHeartbeat() : w.service.sendMemberHeartbeat());
        t.equal(w.blocks.getOneTimeStatus().endReason, reason, `${start} ${errorType}`);
        t.ok(w.runtime.events.includes(LOST), 'いつもの切れたときの知らせが出る');
        await checkRestored(t, w);
    }
});

test('グループが無いときは「まだ無い」と分かり、つなぐ知らせも失敗の知らせも出ない', async (t) => {
    const w = setUp(t);
    w.blocks.setClassroomSeat(seat7);
    w.addGroup({ domain: CLASS_DOMAIN });
    w.addGroup({ expiresAt: new Date(Date.now() - 1000).toISOString() });
    t.same(await w.blocks.joinOneTimeGroup(ONE_TIME_DOMAIN), { result: 'noGroup', errorType: null });
    t.same(w.of('ListGroupsByDomain'), [{ domain: ONE_TIME_DOMAIN }]);
    t.notOk(w.runtime.events.includes('PERIPHERAL_REQUEST_ERROR'));
    t.equal(w.blocks.connectionState, 'disconnected');
    await checkRestored(t, w);
});

test('グループが 2 つ見えるときは、あとから作ったほうに入る', async (t) => {
    const w = setUp(t);
    w.addGroup({ id: 'old', expiresAt: new Date(Date.now() + 10 * MINUTE).toISOString() });
    w.addGroup({ id: 'new' });
    w.addGroup({ id: 'older', expiresAt: new Date(Date.now() + 5 * MINUTE).toISOString() });
    await w.blocks.joinOneTimeGroup(ONE_TIME_DOMAIN);
    t.equal(w.service.groupId, 'new');
});

test('つなぐ途中で失敗したとき', async (t) => {
    const blocked = Object.assign(new Error('Network error'), { networkError: { statusCode: 503 } });
    const cases = [
        ['createOneTimeGroup', 'CreateGroup', new Error('boom'), null],
        ['createOneTimeGroup', 'CreateGroup', blocked, 'networkFilter'],
        ['joinOneTimeGroup', 'ListGroupsByDomain', blocked, 'networkFilter'],
        ['joinOneTimeGroup', 'JoinGroup', graphQLError('GroupNotFound'), null],
    ];
    for (const [start, operation, error, errorType] of cases) {
        const w = setUp(t);
        w.blocks.setClassroomSeat(seat7);
        w.addGroup();
        w.server.answers[operation] = () => Promise.reject(error);
        t.same(await w.blocks[start](ONE_TIME_DOMAIN), { result: 'failed', errorType }, `${start} ${operation}`);
        t.equal(w.blocks.getOneTimeStatus().endReason, null);
        delete w.server.answers[operation];
        await checkRestored(t, w);
    }
});

test('購読ができないときは、使い捨てのドメインあてに解散して失敗にする', async (t) => {
    const w = setUp(t);
    w.blocks.setClassroomSeat(seat7);
    const start = w.service.startSubscriptions;
    w.service.startSubscriptions = () => Promise.resolve(false);
    t.same(await w.blocks.createOneTimeGroup(ONE_TIME_DOMAIN), { result: 'failed', errorType: null });
    await tick();
    t.match(w.of('DissolveGroup'), [{ domain: ONE_TIME_DOMAIN }]);
    w.service.startSubscriptions = start;
    await checkRestored(t, w);
});

test('つなぐ途中でやめると、あとからできたグループを片づけ、つながらない', async (t) => {
    const cases = [
        ['createOneTimeGroup', 'CreateGroup', 'DissolveGroup'],
        ['joinOneTimeGroup', 'JoinGroup', 'LeaveGroup'],
        ['joinOneTimeGroup', 'ListGroupsByDomain', null],
    ];
    for (const [start, operation, tidy] of cases) {
        const w = setUp(t);
        w.blocks.setClassroomSeat(seat7);
        w.addGroup();
        let answer;
        w.server.answers[operation] = (v) =>
            new Promise((resolve) => {
                answer = () =>
                    resolve({
                        createGroup: { id: 'late', name: v.name, domain: v.domain, useWebSocket: true },
                        joinGroup: { domain: v.domain, useWebSocket: true },
                        listGroupsByDomain: w.server.groups,
                    });
            });
        const connecting = w.blocks[start](ONE_TIME_DOMAIN);
        await tick();
        t.equal(w.blocks.getOneTimeStatus().state, 'connecting');
        w.blocks.disconnect();
        t.same(await connecting, { result: 'cancelled', errorType: null }, '返事を待たずに終わる');
        delete w.server.answers[operation];
        await checkRestored(t, w);

        // 次のクラスの接続のあとで、前の返事が届く
        answer();
        await tick();
        t.equal(w.service.domain, CLASS_DOMAIN, '遅れた返事で、いまの接続は変わらない');
        t.equal(w.service.groupId, `group-of-${CLASS_DOMAIN}`);
        t.equal(w.blocks.connectionState, 'connected');
        if (tidy) t.match(w.of(tidy), [{ domain: ONE_TIME_DOMAIN }]);
        else t.same(w.of('JoinGroup'), []);
    }
});

test('通信の種類を調べているあいだにやめると、グループを作らない', async (t) => {
    const w = setUp(t);
    w.blocks.setClassroomSeat(seat7);
    const original = w.service.testWebSocket;
    let answer;
    w.service.testWebSocket = () => new Promise((resolve) => (answer = resolve));
    const connecting = w.blocks.createOneTimeGroup(ONE_TIME_DOMAIN);
    await tick();
    w.blocks.disconnect();
    t.equal((await connecting).result, 'cancelled');
    answer(true);
    await tick();
    t.same(w.of('CreateGroup'), []);
    w.service.testWebSocket = original;
    await checkRestored(t, w);
});

test('ふつうにつながっているあいだは、つながずに busy を返す', async (t) => {
    const w = setUp(t);
    w.blocks.connect('meshV2_host');
    await tick();
    t.equal((await w.blocks.createOneTimeGroup(ONE_TIME_DOMAIN)).result, 'busy');
    t.equal((await w.blocks.joinOneTimeGroup(ONE_TIME_DOMAIN)).result, 'busy');
    t.equal(w.service.domain, CLASS_DOMAIN);
    t.equal(w.blocks.connectionState, 'connected');
});

test('つなぐ途中でやめたふつうの接続が、あとからできても混ざらない', async (t) => {
    const w = setUp(t);
    w.blocks.setClassroomSeat(seat7);
    let answer;
    w.server.answers.CreateGroup = (v) => {
        if (v.domain === ONE_TIME_DOMAIN) return { createGroup: { id: 'one', name: v.name, domain: v.domain } };
        return new Promise((resolve) => {
            answer = () => resolve({ createGroup: { id: 'class', name: v.name, domain: v.domain } });
        });
    };
    w.blocks.connect('meshV2_host');
    await tick();
    w.blocks.disconnect();
    const connecting = w.blocks.createOneTimeGroup(ONE_TIME_DOMAIN);
    await tick();
    answer();
    t.equal((await connecting).result, 'connected');
    t.equal(w.service.groupId, 'one');
    t.match(w.of('DissolveGroup'), [{ groupId: 'class', domain: CLASS_DOMAIN }]);
    w.blocks.disconnect();
    delete w.server.answers.CreateGroup;
    await checkRestored(t, w);
});

test('つないでいるあいだに課題を移ると、切れたあとは新しいクラスのドメインと席になる', async (t) => {
    const w = setUp(t);
    w.blocks.setClassroomSeat(seat7);
    await w.blocks.createOneTimeGroup(ONE_TIME_DOMAIN);
    t.equal(w.blocks.setDomain('class02'), null);
    t.equal(w.blocks.setClassroomSeat({ seat: 12, teacher: false }), false);
    t.equal(w.service.domain, ONE_TIME_DOMAIN, 'いまの接続は変わらない');
    t.notMatch(w.service.meshId, /s12/);
    t.equal(w.stored[STORAGE_KEY], 'class02');
    w.blocks.disconnect();
    t.equal(w.service.domain, 'class02');
    t.equal(w.service.meshId, `${w.blocks.nodeId}s12`);
    t.match(w.of('DissolveGroup'), [{ domain: ONE_TIME_DOMAIN }]);

    // クラスから出た
    await w.blocks.createOneTimeGroup(ONE_TIME_DOMAIN);
    w.blocks.setDomain(null);
    w.blocks.setClassroomSeat(null);
    w.blocks.disconnect();
    t.equal(w.service.domain, null);
    t.equal(w.service.meshId, w.blocks.nodeId);
});

test('切れた知らせの中で setDomain・setClassroomSeat を呼んでも、解散は使い捨てのドメインあて', async (t) => {
    const w = setUp(t);
    w.blocks.setClassroomSeat(seat7);
    await w.blocks.createOneTimeGroup(ONE_TIME_DOMAIN);
    w.runtime.on('PERIPHERAL_DISCONNECTED', () => {
        w.blocks.setDomain('class02');
        w.blocks.setClassroomSeat({ seat: 12, teacher: false });
    });
    w.blocks.disconnect();
    await tick();
    const [dissolved] = w.of('DissolveGroup');
    t.equal(dissolved.domain, ONE_TIME_DOMAIN);
    t.notMatch(dissolved.hostId, /s\d+$/);
    t.equal(w.service.domain, 'class02');
});

test('つないでいるあいだの「出席番号でつながる」の一覧は、クラスのドメインを読む', async (t) => {
    for (const domain of [CLASS_DOMAIN, null]) {
        const w = setUp(t, { domain });
        await w.blocks.createOneTimeGroup(ONE_TIME_DOMAIN);
        await w.blocks.listSeatGroups();
        t.same(w.of('ListGroupsByDomain'), [{ domain: domain || 'ip-domain' }]);
        t.equal(w.service.domain, ONE_TIME_DOMAIN);
    }
});

test('つないだまま connect() を呼ぶと、先に切ってからクラスのドメインでつなぐ', async (t) => {
    const w = setUp(t);
    w.blocks.setClassroomSeat(seat7);
    await w.blocks.createOneTimeGroup(ONE_TIME_DOMAIN);
    w.blocks.connect('meshV2_host');
    await tick();
    t.match(w.of('DissolveGroup'), [{ domain: ONE_TIME_DOMAIN }]);
    t.equal(w.of('CreateGroup')[1].domain, CLASS_DOMAIN);
    t.equal(w.service.groupId, `group-of-${CLASS_DOMAIN}`);
});

test('名前でさがした別のドメインのグループにいたあとでも、終わるとクラスのドメインに戻る', async (t) => {
    const w = setUp(t);
    w.blocks.setClassroomSeat(seat7);
    w.blocks.discoveredGroups = [{ id: 'friend', domain: 'other-domain', name: 'abcdef' }];
    w.blocks.connect('friend');
    await waitForAnswer(w.blocks);
    t.equal(w.service.domain, 'other-domain');
    w.blocks.disconnect();
    await w.blocks.createOneTimeGroup(ONE_TIME_DOMAIN);
    w.blocks.disconnect();
    await checkRestored(t, w);
});

test('使えないドメインでは、つながない', async (t) => {
    const w = setUp(t);
    for (const domain of ['', null, 'だめ', 'a'.repeat(257)]) {
        t.equal((await w.blocks.createOneTimeGroup(domain)).result, 'failed');
    }
    t.same(w.sent, []);
});

test('画面が使う値: 台数・期限・状態', async (t) => {
    const w = setUp(t);
    const counts = [];
    w.runtime.on('MESH_V2_ONE_TIME_CHANGED', () => counts.push(w.blocks.getOneTimeStatus().deviceCount));
    t.same(w.blocks.getOneTimeStatus(), {
        state: 'idle',
        isHost: false,
        deviceCount: 0,
        expiresAt: null,
        endReason: null,
    });
    const before = Date.now();
    await w.blocks.createOneTimeGroup(ONE_TIME_DOMAIN);
    const status = w.blocks.getOneTimeStatus();
    t.equal(status.state, 'connected');
    t.equal(status.isHost, true);
    t.equal(status.deviceCount, 1);
    t.ok(new Date(status.expiresAt).getTime() >= before + 35 * MINUTE - 1000);

    w.server.nodes = ['phone'];
    await w.blocks.oneTime.updateDeviceCount(Date.now() + 5000);
    t.equal(w.blocks.getOneTimeStatus().deviceCount, 2);
    w.server.nodes = [];
    await w.blocks.oneTime.updateDeviceCount(Date.now() + 10000);
    t.equal(w.blocks.getOneTimeStatus().deviceCount, 2, '相手がいるあいだは 30 秒に 1 回だけ聞く');
    await w.blocks.oneTime.updateDeviceCount(Date.now() + 36000);
    t.equal(w.blocks.getOneTimeStatus().deviceCount, 1);
    t.same(counts.slice(-2), [2, 1], '変わったときに知らせる');
    w.blocks.disconnect();
    t.equal(w.blocks.getOneTimeStatus().deviceCount, 0);
});

test('台数を聞く回数は、35 分で 100 回まで', async (t) => {
    const w = setUp(t);
    await w.blocks.createOneTimeGroup(ONE_TIME_DOMAIN);
    const start = Date.now();
    for (let ms = 5000; ms <= 35 * MINUTE; ms += 5000) await w.blocks.oneTime.updateDeviceCount(start + ms);
    t.ok(w.of('ListNodesInGroup').length <= 101, `${w.of('ListNodesInGroup').length} 回`);
});

test('状態と履歴のウィンドウは、この接続を「クラスの外」として見せる', async (t) => {
    const w = setUp(t);
    w.blocks.setClassroomSeat(seat7);
    await w.blocks.createOneTimeGroup(ONE_TIME_DOMAIN);
    t.match(w.blocks.getStatusSnapshot(), { inClassroom: false, domain: ONE_TIME_DOMAIN });
    w.blocks.disconnect();
    t.match(w.blocks.getStatusSnapshot(), { inClassroom: true, domain: CLASS_DOMAIN });
});
