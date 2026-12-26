const test = require('tap').test;
const minilog = require('minilog');
// Suppress debug and info logs during tests
minilog.suggest.deny('vm', 'debug');
minilog.suggest.deny('vm', 'info');

const MeshV2Service = require('../../src/extensions/scratch3_mesh_v2/mesh-service');

const SELF = 'node-self';
const OTHER = 'node-other';
const KEY = '送信者';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const status = (nodeId, value, time) => ({
    nodeId,
    timestamp: new Date(time).toISOString(),
    data: [{ key: KEY, value }],
});

/**
 * A service in a group whose REPORT_DATA answers are given by the test.
 * @returns {{service: object, sent: Array}} The service and the mutations waiting for an answer.
 */
const createService = () => {
    const blocks = { runtime: { sequencer: {}, emit: () => {}, on: () => {}, off: () => {} } };
    const service = new MeshV2Service(blocks, SELF, 'domain1');
    service.groupId = 'group1';
    service.dataRateLimiter.intervalMs = 10; // speed up the test
    const sent = [];
    service.client = {
        mutate: ({ variables }) =>
            new Promise((resolve, reject) => {
                sent.push({
                    data: variables.data,
                    accept: (time) =>
                        resolve({
                            data: {
                                reportDataByNode: {
                                    nodeStatus: {
                                        nodeId: SELF,
                                        data: variables.data,
                                        timestamp: new Date(time).toISOString(),
                                    },
                                },
                            },
                        }),
                    fail: () => reject(new Error('temporary failure')),
                });
            }),
    };
    return { service, sent };
};

const write = (service, value) => service.sendData([{ key: KEY, value }], { force: true });
const ownTime = (service) => service.remoteData[SELF][KEY].timestamp;

/**
 * A sent "A" (server time: base - 3000), then B sent "B" (base - 2000).
 * @returns {Promise<object>} The service, the mutations and the times.
 */
const createAfterBothSent = async () => {
    const { service, sent } = createService();
    const base = Date.now();
    const firstTime = base - 3000;
    const otherTime = base - 2000;

    const first = write(service, 'A');
    sent.shift().accept(firstTime);
    await first;
    service.handleDataUpdate(status(SELF, 'A', firstTime));
    service.handleDataUpdate(status(OTHER, 'B', otherTime));
    return { service, sent, base, firstTime, otherTime };
};

// Issue #4970: A sends x=A, B sends x=B, A writes x=A again. An answer that was
// made before the second write reached the server still has A's first time.
test('MeshV2Service time of own writes (issue #4970)', (t) => {
    t.test('an old answer does not take back the time while the write is queued', async (st) => {
        const { service, sent, firstTime } = await createAfterBothSent();
        st.equal(service.getRemoteVariable(KEY), 'B', "B's newer write wins before the re-set");

        write(service, 'A');
        st.equal(sent.length, 0, 'the write is still in the queue');
        service.handleDataUpdate(status(SELF, 'A', firstTime));

        st.equal(service.getRemoteVariable(KEY), 'A', 'own re-set still wins');
    });

    t.test('an old answer does not take back the time while the write is being sent', async (st) => {
        const { service, sent, firstTime } = await createAfterBothSent();
        write(service, 'A');
        await wait(30);
        st.equal(sent.length, 1, 'the write is on its way');
        service.handleDataUpdate(status(SELF, 'A', firstTime));

        st.equal(service.getRemoteVariable(KEY), 'A', 'own re-set still wins');
    });

    t.test('an old answer that arrives after the write was accepted is ignored', async (st) => {
        const { service, sent, base, firstTime } = await createAfterBothSent();
        const second = write(service, 'A');
        await wait(30);
        sent.shift().accept(base - 1000);
        await second;
        service.handleDataUpdate(status(SELF, 'A', firstTime));

        st.equal(ownTime(service), base - 1000, 'the server time of the second write is kept');
        st.equal(service.getRemoteVariable(KEY), 'A', 'own re-set still wins');
    });

    t.test('a second write stays protected when the first one is accepted', async (st) => {
        const { service, sent, base, firstTime } = await createAfterBothSent();
        write(service, 'A');
        await wait(30);
        write(service, 'A'); // queued while the previous one is on its way
        const seedTime = ownTime(service);
        sent.shift().accept(base - 2500); // older than B's write
        await wait(0);
        service.handleDataUpdate(status(SELF, 'A', firstTime));
        service.handleDataUpdate(status(SELF, 'A', base - 2500));

        st.equal(ownTime(service), seedTime, 'the time of the queued write is kept');
        st.equal(service.getRemoteVariable(KEY), 'A', 'own latest re-set still wins');
    });

    t.test('the accepted write takes the server time (clock skew of issue #713)', async (st) => {
        const { service, sent, base } = await createAfterBothSent();
        const second = write(service, 'A');
        await wait(30);
        sent.shift().accept(base - 1000);
        await second;
        st.equal(ownTime(service), base - 1000, 'the client time is replaced');

        service.handleDataUpdate(status(OTHER, 'B', base - 500));
        st.equal(service.getRemoteVariable(KEY), 'B', 'a newer write of another node wins, even with a fast clock');
    });

    t.test('a failed write gives way to the time the server has', async (st) => {
        const { service, sent, firstTime } = await createAfterBothSent();
        const second = write(service, 'A');
        await wait(30);
        sent.shift().fail();
        await second;
        service.handleDataUpdate(status(SELF, 'A', firstTime));

        st.equal(ownTime(service), firstTime, 'the time goes back to the last accepted write');
        st.equal(service.getRemoteVariable(KEY), 'B', 'same result as on the other nodes');
    });

    t.test('a write that was not sent (value changed back) gives way to the server time', async (st) => {
        const { service, sent, firstTime } = await createAfterBothSent();
        service.sendData([{ key: KEY, value: 'other' }]);
        await service.sendData([{ key: KEY, value: 'A' }]);
        st.equal(sent.length, 0, 'nothing is sent');
        service.handleDataUpdate(status(SELF, 'A', firstTime));

        st.equal(ownTime(service), firstTime, 'the time goes back to the last accepted write');
    });

    t.test('the times are forgotten when leaving the group', async (st) => {
        const { service, sent, base, firstTime } = await createAfterBothSent();
        write(service, 'A');
        await wait(30);
        service.cleanup();
        sent.shift().accept(base - 1000); // the answer for the previous group
        await wait(0);
        service.handleDataUpdate(status(SELF, 'A', firstTime));

        st.equal(ownTime(service), firstTime, 'the value of the next group is taken in as it is');
    });

    t.end();
});
