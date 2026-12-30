const EventEmitter = require('events');
const MeshV2Service = require('../../src/extensions/scratch3_mesh_v2/mesh-service');
const {
    FIRE_EVENTS,
    LIST_GROUP_STATUSES,
    POLL_GROUP_DATA,
    RECORD_EVENTS,
    REPORT_DATA,
} = require('../../src/extensions/scratch3_mesh_v2/gql-operations');

const real = { setTimeout, clearTimeout, setInterval, clearInterval, setImmediate, Date };
const START = real.Date.UTC(2026, 11, 26, 3, 0, 0);
const FRAME_MS = 1000 / 30;

/** Let the pending promise callbacks run (they do not move the fake time). */
const flush = async () => {
    for (let i = 0; i < 3; i++) await new Promise((resolve) => real.setImmediate(resolve));
};

/**
 * Replace the timers and Date with ones that move only by `advance`.
 * @returns {{now: Function, advance: Function, restore: Function}} The clock.
 */
const installClock = () => {
    let now = START;
    let nextId = 1;
    const timers = new Map();
    const add = (fn, delay, every) => {
        const id = nextId++;
        timers.set(id, { id, fn, at: now + Math.max(0, delay || 0), every });
        return id;
    };
    class FakeDate extends real.Date {
        constructor(...args) {
            if (args.length === 0) super(now);
            else super(...args);
        }
        static now() {
            return Math.floor(now);
        }
    }
    global.Date = FakeDate;
    global.setTimeout = (fn, delay) => add(fn, delay, null);
    global.setInterval = (fn, delay) => add(fn, delay, Math.max(1, delay));
    global.clearTimeout = global.clearInterval = (id) => timers.delete(id);
    return {
        now: () => now,
        advance: async (ms) => {
            const end = now + ms;
            await flush();
            for (;;) {
                const due = [...timers.values()].sort((a, b) => a.at - b.at || a.id - b.id)[0];
                if (!due || due.at > end) break;
                now = due.at;
                if (due.every === null) timers.delete(due.id);
                else due.at += due.every;
                due.fn();
                await flush();
            }
            now = end;
        },
        restore: () => {
            global.Date = real.Date;
            global.setTimeout = real.setTimeout;
            global.setInterval = real.setInterval;
            global.clearTimeout = real.clearTimeout;
            global.clearInterval = real.clearInterval;
        },
    };
};

/**
 * Run with MESH_BOOST of a build, and put the environment back.
 * @param {string} [value] - The value, or undefined for "not set".
 * @param {Function} fn - What to run.
 * @returns {*} What fn returned.
 */
const withBoostSetting = (value, fn) => {
    const before = process.env.MESH_BOOST;
    const set = (next) => {
        if (typeof next === 'undefined') delete process.env.MESH_BOOST;
        else process.env.MESH_BOOST = next;
    };
    set(value);
    try {
        return fn();
    } finally {
        set(before);
    }
};

/**
 * A group on a fake server. It keeps what the real one keeps: the last value of
 * each variable with the server time, and (polling) the events under
 * `EVENT#<server time in seconds>#<orderKey>#<unique>`.
 */
class World {
    constructor({ useWebSocket = true, latency = () => 180 } = {}) {
        this.clock = installClock();
        this.useWebSocket = useWebSocket;
        this.latency = latency; // (kind, count) => ms, or Infinity, or an Error (after its `wait` ms) to answer
        this.requests = [];
        this.rows = {};
        this.events = [];
        this.members = [];
        this.pending = 0;
        this.maxPending = 0;
    }

    count(kind, node, since = 0) {
        return this.requests.filter((r) => r.kind === kind && (!node || r.nodeId === node.meshId) && r.at >= since)
            .length;
    }

    _publish(message) {
        this.members.forEach((member) => member.observers.forEach((observer) => observer.next(message)));
    }

    _statuses() {
        return Object.keys(this.rows).flatMap((nodeId) =>
            Object.keys(this.rows[nodeId]).map((key) => ({
                nodeId,
                data: [{ key, value: this.rows[nodeId][key].value }],
                timestamp: this.rows[nodeId][key].timestamp,
            })),
        );
    }

    _handle(kind, variables) {
        const timestamp = new Date().toISOString();
        const { nodeId } = variables;
        if (kind === 'data') {
            this.rows[nodeId] = this.rows[nodeId] || {};
            variables.data.forEach(({ key, value }) => {
                this.rows[nodeId][key] = { value, timestamp };
            });
            const nodeStatus = { nodeId, data: variables.data, timestamp };
            this._publish({ data: { onMessageInGroup: { nodeStatus } } });
            return { reportDataByNode: { nodeStatus } };
        }
        if (kind === 'events') {
            const events = variables.events.map((e) => ({
                name: e.eventName,
                payload: e.payload,
                orderKey: e.orderKey,
                firedByNodeId: nodeId,
                timestamp: e.firedAt,
            }));
            this._publish({
                data: { onMessageInGroup: { batchEvent: { firedByNodeId: nodeId, events, timestamp } } },
            });
            return {};
        }
        if (kind === 'record') {
            const second = `${timestamp.slice(0, 19)}+00:00`;
            let cursor = null;
            variables.events.forEach((e) => {
                cursor = `EVENT#${second}#${e.orderKey}#${this.events.length}`;
                this.events.push({
                    name: e.eventName,
                    payload: e.payload,
                    orderKey: e.orderKey,
                    firedByNodeId: nodeId,
                    timestamp: second,
                    cursor,
                });
            });
            return { recordEventsByNode: { nextSince: cursor } };
        }
        if (kind === 'poll') {
            const since = variables.since.startsWith('EVENT#') ? variables.since : `EVENT#${variables.since}`;
            const events = this.events
                .filter((e) => e.cursor > since)
                .sort((a, b) => (a.cursor < b.cursor ? -1 : 1))
                .slice(0, 100);
            return { pollGroupData: { events, nodeStatuses: this._statuses() } };
        }
        return { listGroupStatuses: this._statuses() };
    }

    _request(kind, variables, nodeId) {
        const count = this.requests.length;
        this.requests.push({ kind, nodeId, at: this.clock.now(), variables });
        this.pending++;
        this.maxPending = Math.max(this.maxPending, this.pending);
        const latency = this.latency(kind, count, variables);
        return new Promise((resolve, reject) => {
            if (latency === Infinity) return;
            const wait = latency instanceof Error ? latency.wait || 50 : latency;
            // The request reaches the server on the way, the answer comes back after that.
            setTimeout(() => {
                const data = latency instanceof Error ? null : this._handle(kind, variables);
                setTimeout(() => {
                    this.pending--;
                    if (data) resolve({ data });
                    else reject(latency);
                }, wait / 2);
            }, wait / 2);
        });
    }

    /**
     * Join a node to the group, with a runtime that steps 30 frames a second.
     * @param {string} meshId - Node id.
     * @param {string} [boostSetting] - MESH_BOOST of the build this node uses (none: not set).
     * @returns {MeshV2Service} The service (`script` runs every frame, `played` has the received events).
     */
    join(meshId, boostSetting) {
        const runtime = new EventEmitter();
        runtime.setMaxListeners(0);
        runtime.sequencer = {};
        runtime.ioDevices = { mouse: { _clientX: 1, _clientY: 1, _isDown: false } };
        runtime.stage = { variables: {} };
        runtime.getTargetForStage = () => runtime.stage;
        const service = withBoostSetting(
            boostSetting,
            () => new MeshV2Service({ runtime, opcodeFunctions: {} }, meshId, 'domain1'),
        );
        const member = { service, observers: [] };
        const kinds = new Map([
            [REPORT_DATA, 'data'],
            [FIRE_EVENTS, 'events'],
            [RECORD_EVENTS, 'record'],
            [POLL_GROUP_DATA, 'poll'],
            [LIST_GROUP_STATUSES, 'list'],
        ]);
        service.client = {
            mutate: ({ mutation, variables }) => this._request(kinds.get(mutation) || 'other', variables, meshId),
            query: ({ query, variables }) => this._request(kinds.get(query) || 'other', variables, meshId),
            subscribe: () => ({
                subscribe: (observer) => {
                    member.observers.push(observer);
                    return {
                        unsubscribe: () => {
                            member.observers = member.observers.filter((o) => o !== observer);
                        },
                    };
                },
            }),
        };
        service.played = [];
        service.broadcastEvent = (event) => service.played.push(event);
        service.boostEvents = [];
        runtime.on('MESH_V2_BOOST_CHANGED', (status) => service.boostEvents.push(status.state));
        service.script = null;
        this.members.push(member);
        this.enter(service);
        let frame = 0;
        service.frames = setInterval(() => {
            runtime.emit('BEFORE_STEP');
            if (service.script) service.script(frame++);
        }, FRAME_MS);
        return service;
    }

    enter(service) {
        service.groupId = 'group1';
        service.useWebSocket = this.useWebSocket;
        service.lastFetchTime = new Date().toISOString();
        if (this.useWebSocket) service.startSubscriptions();
        else service.startPolling();
        service.startEventBatchTimer();
    }

    close() {
        this.members.forEach(({ service }) => {
            clearInterval(service.frames);
            service.cleanup();
        });
        this.clock.restore();
    }
}

// Run a test in a world, and always put the real timers back.
const inWorld = (options, body) => async (t) => {
    const world = new World(options);
    try {
        await body(t, world);
    } finally {
        world.close();
    }
};

module.exports = { inWorld };
