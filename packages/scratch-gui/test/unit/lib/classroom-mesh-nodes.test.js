/**
 * @jest-environment node
 */
/* eslint-env jest */
/**
 * つながっている端末の問い合わせ (#5763)。通信の失敗をライブラリが長くやり直すので、
 * 本物のクライアントに fetch だけを差しかえて、打ち切りと取り消しを確かめる。
 */
import { fetchConnectedNodes } from '../../../src/lib/classroom-mesh-nodes.js';

const NODE = {
    __typename: 'ConnectedNode',
    id: 'abs01',
    groupId: 'g1',
    isHost: true,
    secondsSinceHeartbeat: 3,
    heartbeatIntervalSeconds: 60,
};
const answer = (body, status = 200) => ({
    ok: status < 300,
    status,
    text: () => Promise.resolve(JSON.stringify(body)),
});
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe('fetchConnectedNodes', () => {
    // The client keeps the fetch it was made with: one mock for all tests.
    const realFetch = global.fetch;

    beforeAll(() => {
        global.fetch = jest.fn();
    });

    beforeEach(() => global.fetch.mockReset());

    afterAll(() => {
        global.fetch = realFetch;
    });

    test('asks for the domain and returns the nodes, also twice the same node', async () => {
        const nodes = [NODE, { ...NODE, groupId: 'g2', isHost: false }];
        global.fetch.mockResolvedValue(answer({ data: { listConnectedNodesByDomain: nodes } }));
        const result = await fetchConnectedNodes('abc');
        expect(result.map((n) => [n.id, n.isHost])).toEqual([
            ['abs01', true],
            ['abs01', false],
        ]);
        const body = JSON.parse(global.fetch.mock.calls[0][1].body);
        expect(body.variables).toEqual({ domain: 'abc' });
        expect(body.query).toContain('listConnectedNodesByDomain(domain: $domain)');
    });

    test('asks the server every time', async () => {
        global.fetch.mockResolvedValue(answer({ data: { listConnectedNodesByDomain: [] } }));
        await fetchConnectedNodes('again');
        await fetchConnectedNodes('again');
        expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    test('an error with a part of the answer is a failure (A8)', async () => {
        global.fetch.mockResolvedValue(
            answer({ data: { listConnectedNodesByDomain: [NODE] }, errors: [{ message: 'TooManyItems' }] }),
        );
        await expect(fetchConnectedNodes('abc')).rejects.toThrow();
    });

    test('an answer without the list is a failure', async () => {
        global.fetch.mockResolvedValue(answer({ data: { listConnectedNodesByDomain: null } }));
        await expect(fetchConnectedNodes('abc')).rejects.toThrow();
    });

    test('gives up in time when the network is down, and the client stops trying', async () => {
        global.fetch.mockRejectedValue(new TypeError('Failed to fetch'));
        await expect(fetchConnectedNodes('abc', { timeoutMs: 350 })).rejects.toThrow('timeout');
        const calls = global.fetch.mock.calls.length;
        expect(calls).toBeGreaterThan(0);
        await wait(1500);
        expect(global.fetch).toHaveBeenCalledTimes(calls);
    });
});
