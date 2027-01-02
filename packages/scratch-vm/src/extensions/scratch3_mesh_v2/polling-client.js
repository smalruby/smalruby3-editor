/* global process */
const log = require('../../util/log');
const debugLogger = require('../../util/debug-logger');
const debug = debugLogger(process.env.DEBUG);
const { POLL_GROUP_DATA } = require('./gql-operations');
const { BOOST_MAX_IN_FLIGHT } = require('./boost');

// 読む位置を戻す幅。保存の時刻は秒の単位なので、同じ秒のほかの人のメッセージを拾える。
const POLL_REWIND_MS = 2000;
// pollGroupData が 1 回で返すメッセージの上限（サーバーの limit）
const POLL_EVENT_LIMIT = 100;

const isEventKey = (position) => position.startsWith('EVENT#');
const pollKey = (position) => (isEventKey(position) ? position : `EVENT#${position}`);

/**
 * Polling client. WebSocket が使えない環境向けに、`pollGroupData` (issue #554)
 * を 2 秒周期で呼び、events と nodeStatuses を一括取得する。
 *
 * 読む位置 (issue #5237): サーバーはメッセージを「秒の単位の時刻 + 送り主の時計で作る orderKey」の順に
 * 並べるので、読んだ位置より前に、あとから入ることがある。少し戻って読み、読んだものを除く。
 * 自分の送りでは読む位置を進めない（まだ読んでいない、ほかの人のメッセージを飛ばすため）。
 *
 * Mixed into MeshV2Service.prototype.
 */
const PollingClientMixin = {
    /**
     * Start polling for events when WebSocket is not available.
     */
    startPolling() {
        // issue #2241: 参加の前に入れた lastFetchTime を残す（ここで消すと、最初のポーリングが
        // 「今」から始まり、参加から最初のポーリングまでに送られたメッセージを取りこぼす）。
        this._clearPollingTimer();
        if (!this.groupId) return;

        const interval = this._pollingIntervalMs();
        debug(() => `Mesh V2: Starting event polling (Interval: ${interval}ms)`);

        this.pollingTimer = setInterval(() => {
            this.pollEvents();
        }, interval);
    },

    /**
     * Stop event polling.
     */
    stopPolling() {
        this._clearPollingTimer();
        this.lastFetchTime = '';
        this._forgetPolledEvents();
    },

    /**
     * Stop the polling timer only, keeping lastFetchTime.
     * @private
     */
    _clearPollingTimer() {
        if (this.pollingTimer) {
            debug(() => 'Mesh V2: Stopping event polling');
            clearInterval(this.pollingTimer);
            this.pollingTimer = null;
        }
    },

    /**
     * Fetch new events and node statuses from the server since the last fetch time.
     *
     * issue #554: ポーリングモードでは pollGroupData クエリを使い、
     * イベントとノードステータスを 1 リクエストで取得する。これにより:
     *   - 旧: getEventsSince (2s) + listGroupStatuses (15s, startPeriodicDataSync)
     *         → 34 query/min (events 30 + status 4)
     *   - 新: pollGroupData (2s)
     *         → 30 query/min (12% 削減 + データ同期遅延 15s → 2s に短縮)
     * AppSync の課金単位は 1 リクエスト = 1 op なので、Pipeline Resolver
     * 内で複数 DynamoDB アクセスをしても 1 op として課金される。
     */
    async pollEvents() {
        if (!this.groupId || !this.client || this.useWebSocket) return;
        // ブースト中 (#5221) は前の返事を待たずに読むので、重なる数に上限を付ける
        if (this.isBoosting() && this._pollsInFlight >= BOOST_MAX_IN_FLIGHT) return;

        if (!this.lastFetchTime) {
            log.warn('Mesh V2: pollEvents called but lastFetchTime is empty. Falling back to current time.');
            this.lastFetchTime = new Date().toISOString();
        }

        const since = this._pollSince();
        const connectionSeq = this._connectionSeq;
        debug(() => `Mesh V2: pollGroupData for group ${this.groupId}. since=${since}`);

        this._pollsInFlight++;
        try {
            this.costTracking.queryCount++;
            const result = await this.client.query({
                query: POLL_GROUP_DATA,
                variables: {
                    groupId: this.groupId,
                    domain: this.domain,
                    since,
                },
                fetchPolicy: 'network-only',
            });

            if (this._isAnswerOfLeftGroup(connectionSeq)) return;

            if (result.data && result.data.pollGroupData) {
                const { events, nodeStatuses } = result.data.pollGroupData;

                // ノードステータスは fetchAllNodesData と同じ処理に流す
                if (nodeStatuses && nodeStatuses.length > 0) {
                    nodeStatuses.forEach((status) => this.handleDataUpdate(status));
                }

                if (events && events.length > 0) {
                    debug(() => `Mesh V2: Polled ${events.length} events`);

                    const newEvents = this._takeNewPolledEvents(events);
                    if (this._hasGoodbye(newEvents)) {
                        this.cleanupAndDisconnect('dissolved');
                        return;
                    }

                    // Filter out events from self and sort by timestamp to preserve order
                    const otherEvents = this._takeBoostSignals(
                        newEvents.filter((event) => event.firedByNodeId !== this.meshId),
                    );

                    if (otherEvents.length > 0) {
                        this._queueEventsForPlayback(otherEvents);
                    }
                }
            }
        } catch (error) {
            log.error(`Mesh V2: Event polling failed: ${error}`);
        } finally {
            this._pollsInFlight--;
        }
    },

    /** Forget what was read from the group. */
    _forgetPolledEvents() {
        // これより前には戻らない（参加の前のメッセージを流さない）
        this._pollFloor = '';
        this._pollWasFull = false;
        this._polledCursors = new Set();
    },

    /**
     * @returns {string} A place a little before lastFetchTime, but not before the start.
     * @private
     */
    _rewoundPollPosition() {
        const last = this.lastFetchTime;
        const match = /^EVENT#(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\+00:00|Z)#/.exec(last);
        if (!match) return last;
        const rewound = new Date(Date.parse(`${match[1]}Z`) - POLL_REWIND_MS).toISOString().slice(0, 19);
        const floor = pollKey(this._pollFloor);
        return `EVENT#${rewound}` > floor ? `EVENT#${rewound}` : floor;
    },

    /**
     * @returns {string} `since` of pollGroupData.
     * @private
     */
    _pollSince() {
        // まだ 1 つも読んでいなければ、lastFetchTime は読み始める位置（参加した時刻）
        if (!isEventKey(this.lastFetchTime)) this._pollFloor = this.lastFetchTime;
        // 1 回の上限まで返ってきたら、戻らずに先へ進む（同じ所を読み続けない）
        return this._pollWasFull ? this.lastFetchTime : this._rewoundPollPosition();
    },

    /**
     * Drop the events that were already read, and move the reading position forward.
     * @param {Array<object>} events - Events of pollGroupData.
     * @returns {Array<object>} The new ones.
     * @private
     */
    _takeNewPolledEvents(events) {
        const fresh = events.filter(({ cursor }) => !cursor || !this._polledCursors.has(cursor));
        fresh.forEach(({ cursor }) => cursor && this._polledCursors.add(cursor));
        this._pollWasFull = events.length >= POLL_EVENT_LIMIT;
        const last = events[events.length - 1].cursor;
        if (last && (!isEventKey(this.lastFetchTime) || last > this.lastFetchTime)) this.lastFetchTime = last;
        // もう戻らない所のものは忘れる。ほかに返事を待っているポーリングがあれば、もっと前から読んでいる
        // かもしれないので残す
        if (this._pollsInFlight <= 1) {
            const since = this._rewoundPollPosition();
            this._polledCursors.forEach((cursor) => {
                if (cursor <= since) this._polledCursors.delete(cursor);
            });
        }
        return fresh;
    },

    /**
     * The answer of RECORD_EVENTS tells where our own events are. Do not jump
     * there: it would skip the events of others that came before them.
     *
     * 例外: 読み始める位置は端末の時計で決めるので、時計が進んでいると、その時刻になるまで何も読めない。
     * まだ 1 つも読んでいなければ、サーバーの時刻まで戻す。
     * @param {?string} nextSince - Position of our last event.
     * @private
     */
    _correctPollStart(nextSince) {
        const start = this.lastFetchTime || '';
        if (!nextSince || isEventKey(start) || (start && pollKey(start) <= nextSince)) return;
        this.lastFetchTime = nextSince;
        this._pollFloor = nextSince;
    },
};

module.exports = { PollingClientMixin };
