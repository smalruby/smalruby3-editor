const test = require('tap').test;
const minilog = require('minilog');
// Suppress debug and info logs during tests
minilog.suggest.deny('vm', 'debug');
minilog.suggest.deny('vm', 'info');
minilog.suggest.deny('vm', 'warn');
minilog.suggest.deny('vm', 'error');

const { createClient } = require('../../src/extensions/scratch3_mesh_v2/mesh-client');
const MeshV2Service = require('../../src/extensions/scratch3_mesh_v2/mesh-service');

// issue #5543: 本物の aws-appsync のクライアントに、代役の WebSocket をつなぐ。
// 閉じたことの知らせ (close) は、本物と同じように、閉じてからしばらくして届く。
const CLOSE_EVENT_DELAY_MS = 300;
const KEEP_ALIVE_TIMEOUT_MS = 200;

let sockets = [];

class FakeWebSocket {
    constructor() {
        this.readyState = FakeWebSocket.CONNECTING;
        this.bufferedAmount = 0;
        this.starts = [];
        this.stops = [];
        sockets.push(this);
        setTimeout(() => {
            this.readyState = FakeWebSocket.OPEN;
            this.onopen();
        }, 5);
    }

    send(text) {
        const { type, id } = JSON.parse(text);
        if (type === 'connection_init') {
            this.receive({ type: 'connection_ack', payload: { connectionTimeoutMs: KEEP_ALIVE_TIMEOUT_MS } });
        }
        if (type === 'start') {
            this.starts.push(id);
            this.receive({ type: 'start_ack', id });
        }
        if (type === 'stop') this.stops.push(id);
    }

    receive(message) {
        setTimeout(() => {
            if (this.readyState === FakeWebSocket.OPEN) this.onmessage({ data: JSON.stringify(message) });
        }, 5);
    }

    close() {
        if (this.readyState >= FakeWebSocket.CLOSING) return;
        this.readyState = FakeWebSocket.CLOSING;
        setTimeout(() => this.closedByServer(), CLOSE_EVENT_DELAY_MS);
    }

    closedByServer() {
        this.readyState = FakeWebSocket.CLOSED;
        if (this.onclose) this.onclose({ code: 1000, reason: '' });
    }
}
Object.assign(FakeWebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });

// ライブラリは、つながったあとも 15 秒の時間切れのタイマーを残す。テストの終わりを待たせない
const LIBRARY_TIMEOUT_MS = 15000;
const originalSetTimeout = global.setTimeout;
global.setTimeout = (fn, ms, ...args) => {
    const timer = originalSetTimeout(fn, ms, ...args);
    return ms >= LIBRARY_TIMEOUT_MS ? timer.unref() : timer;
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// サーバーは、いま開いている購読にだけメッセージを届ける
const deliver = (name) => {
    sockets.forEach((socket) => {
        const id = socket.starts.find((started) => !socket.stops.includes(started));
        if (!id) return;
        const common = { groupId: 'g1', domain: 'd1', firedByNodeId: 'peer', timestamp: '2026-12-30T00:00:00.000Z' };
        socket.receive({
            type: 'data',
            id,
            payload: {
                data: {
                    onMessageInGroup: {
                        nodeStatus: null,
                        groupDissolve: null,
                        batchEvent: { ...common, events: [{ ...common, name, payload: '' }] },
                    },
                },
            },
        });
    });
};

const setUp = (t) => {
    const originalWebSocket = global.WebSocket;
    global.WebSocket = FakeWebSocket;
    sockets = [];
    createClient();
    const blocks = {
        runtime: { on: () => {}, off: () => {}, emit: () => {}, getTargetForStage: () => ({ variables: {} }) },
        opcodeFunctions: {},
    };
    const service = new MeshV2Service(blocks, 'me', 'd1');
    service.groupId = 'g1';
    const received = [];
    service.handleBatchEvent = (batch) => received.push(...batch.events.map((event) => event.name));
    t.teardown(async () => {
        service.stopSubscriptions();
        // ライブラリが 1 秒後にソケットを閉じるのを待ってから、次のテストへ進む
        await wait(1000 + CLOSE_EVENT_DELAY_MS + 100);
        global.WebSocket = originalWebSocket;
    });
    return { service, received };
};

const deliverOneByOne = async (count) => {
    const names = Array.from({ length: count }, (_, i) => `m${i + 1}`);
    for (const name of names) {
        deliver(name);
        await wait(100);
    }
    return names;
};

test('issue #5543: every message arrives after leaving and connecting again at once', async (t) => {
    const { service, received } = setUp(t);
    t.equal(await service.startSubscriptions(), true);
    service.stopSubscriptions();
    // 前のソケットを閉じ始めた (1 秒後) が、閉じたことの知らせはまだ届いていないとき
    await wait(1050);
    t.equal(sockets[0].readyState, FakeWebSocket.CLOSING);
    t.equal(await service.startSubscriptions(), true);

    const names = await deliverOneByOne(20);

    t.same(received, names);
    t.equal(sockets.length, 2, 'the new socket is not opened again');
    t.same(sockets[1].stops, [], 'the new subscription is not stopped');
});

test('issue #5543: a silent connection is replaced only once', async (t) => {
    const { service, received } = setUp(t);
    t.equal(await service.startSubscriptions(), true);
    // 合図 (ka) が途切れると、ライブラリが自分でソケットを閉じて張り直す
    sockets[0].receive({ type: 'ka' });
    await wait(KEEP_ALIVE_TIMEOUT_MS + 500);

    const names = await deliverOneByOne(15);

    t.same(received, names);
    t.equal(sockets.length, 2);
});

test('issue #5543: a connection closed by the server is still opened again', async (t) => {
    const { service, received } = setUp(t);
    t.equal(await service.startSubscriptions(), true);
    sockets[0].closedByServer();
    await wait(500);

    const names = await deliverOneByOne(3);

    t.same(received, names);
    t.equal(sockets.length, 2);
});
