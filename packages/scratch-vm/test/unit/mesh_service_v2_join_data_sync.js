const test = require('tap').test;
const minilog = require('minilog');
// Suppress debug and info logs during tests
minilog.suggest.deny('vm', 'debug');
minilog.suggest.deny('vm', 'info');
minilog.suggest.deny('vm', 'warn');
minilog.suggest.deny('vm', 'error');

// Force network filter test mode disabled
process.env.MESH_NETWORK_FILTER = 'false';

const MeshV2Service = require('../../src/extensions/scratch3_mesh_v2/mesh-service');
const { CREATE_GROUP } = require('../../src/extensions/scratch3_mesh_v2/gql-operations');

// issue #4663: WebSocket で参加した直後の数秒は、購読の準備 (start_ack) のあとでも
// ほかの端末のデータが配信されないことがある。15 秒ごとの同期を待たずに取り直す。

const createMockBlocks = () => ({
    runtime: {
        sequencer: {},
        emit: () => {},
        on: () => {},
        off: () => {},
        getTargetForStage: () => ({ variables: {} }),
    },
    opcodeFunctions: { event_broadcast: () => {} },
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const status = (value, timestamp, nodeId = 'host1') => ({
    nodeId,
    groupId: 'g1',
    domain: 'domain1',
    timestamp,
    data: [{ key: 'score', value }],
});

/**
 * Build a service whose subscription never delivers anything, so only the
 * queries can bring in the data of the other nodes.
 * @param {object} options - Options.
 * @param {boolean} options.useWebSocket - Protocol of the group.
 * @returns {{service: object, server: object}} The service and the fake server state.
 */
const createService = ({ useWebSocket = true } = {}) => {
    const server = { statuses: [], queryCount: 0 };
    const group = {
        id: 'g1',
        groupId: 'g1',
        name: 'G',
        domain: 'domain1',
        // setTimeout に収まる長さにする (遠すぎると 1ms で切断される)
        expiresAt: new Date(Date.now() + 60000).toISOString(),
        heartbeatIntervalSeconds: 60,
        useWebSocket,
        pollingIntervalSeconds: 60,
    };
    const service = new MeshV2Service(createMockBlocks(), 'node1', 'domain1');
    service.testWebSocket = () => Promise.resolve(useWebSocket);
    service.forcePolling = !useWebSocket;
    service.useWebSocket = useWebSocket;
    service.client = {
        mutate: ({ mutation }) =>
            Promise.resolve({ data: mutation === CREATE_GROUP ? { createGroup: group } : { joinGroup: group } }),
        query: () => {
            server.queryCount++;
            return Promise.resolve({ data: { listGroupStatuses: server.statuses } });
        },
        subscribe: () => ({ subscribe: () => ({ unsubscribe: () => {} }) }),
    };
    return { service, server };
};

test('issue #4663: refetch the data soon after connecting (WebSocket)', (t) => {
    t.test('the default delays cover the first seconds, before the 15-second sync', (st) => {
        const { service } = createService();
        const delays = service.joinDataSyncDelaysMs;
        st.ok(delays.length >= 2, 'refetches a few times');
        st.ok(delays[0] <= 3000, 'the first refetch comes within a few seconds');
        // stg の実測で、配信されないことがあるのは start_ack のあと 3〜6 秒まで
        st.ok(delays[delays.length - 1] > 6000, 'the last refetch comes after the gap');
        st.ok(delays[delays.length - 1] < service.periodicDataSyncInterval, 'and before the periodic sync');
        st.end();
    });

    t.test('joinGroup picks up data whose delivery was missed', async (st) => {
        const { service, server } = createService();
        service.joinDataSyncDelaysMs = [20, 40];
        await service.joinGroup('g1', 'domain1', 'G');
        st.equal(service.getRemoteVariable('score'), null);

        // sent right after the join; the subscription does not deliver it
        server.statuses = [status('42', '2026-12-24T00:00:01.000Z')];
        await wait(100);
        st.equal(service.getRemoteVariable('score'), '42');
        service.cleanup();
        st.end();
    });

    t.test('refetches only the given number of times', async (st) => {
        const { service, server } = createService();
        service.joinDataSyncDelaysMs = [10, 20, 30];
        await service.joinGroup('g1', 'domain1', 'G');
        const afterJoin = server.queryCount;
        await wait(120);
        st.equal(server.queryCount - afterJoin, 3);
        service.cleanup();
        st.end();
    });

    t.test('createGroup refetches too (the host also starts a new subscription)', async (st) => {
        const { service, server } = createService();
        service.joinDataSyncDelaysMs = [20];
        await service.createGroup('G');
        server.statuses = [status('7', '2026-12-24T00:00:01.000Z', 'member1')];
        await wait(80);
        st.equal(service.getRemoteVariable('score'), '7');
        service.cleanup();
        st.end();
    });

    t.test('leaving the group cancels the remaining refetches', async (st) => {
        const { service, server } = createService();
        service.joinDataSyncDelaysMs = [30, 60];
        await service.joinGroup('g1', 'domain1', 'G');
        const afterJoin = server.queryCount;
        service.cleanup();
        // even if another group is joined at once, the old timers must not run
        service.groupId = 'g2';
        await wait(120);
        st.equal(server.queryCount, afterJoin);
        st.end();
    });

    t.test('polling mode does not refetch (pollGroupData already does)', async (st) => {
        const { service, server } = createService({ useWebSocket: false });
        service.joinDataSyncDelaysMs = [10, 20];
        await service.joinGroup('g1', 'domain1', 'G');
        const afterJoin = server.queryCount;
        await wait(80);
        st.equal(server.queryCount, afterJoin);
        service.cleanup();
        st.end();
    });

    t.end();
});

test('issue #4663: a refetch must not bring back old values', (t) => {
    t.test('keeps the value delivered while the query was running', async (st) => {
        const { service, server } = createService();
        service.groupId = 'g1';
        server.statuses = [status('old', '2026-12-24T00:00:01.000Z')];
        const fetching = service.fetchAllNodesData();
        service.handleDataUpdate(status('new', '2026-12-24T00:00:02.000Z'));
        await fetching;
        st.equal(service.getRemoteVariable('score'), 'new');

        server.statuses = [status('newest', '2026-12-24T00:00:03.000Z')];
        await service.fetchAllNodesData();
        st.equal(service.getRemoteVariable('score'), 'newest', 'newer values are still taken');
        service.cleanup();
        st.end();
    });

    t.test('ignores the response that arrives after leaving the group', async (st) => {
        const { service, server } = createService();
        service.groupId = 'g1';
        server.statuses = [status('42', '2026-12-24T00:00:01.000Z')];
        const fetching = service.fetchAllNodesData();
        service.cleanup();
        await fetching;
        st.same(service.remoteData, {});
        st.end();
    });

    t.end();
});
