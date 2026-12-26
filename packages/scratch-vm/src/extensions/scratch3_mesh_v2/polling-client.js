/* global process */
const log = require('../../util/log');
const debugLogger = require('../../util/debug-logger');
const debug = debugLogger(process.env.DEBUG);
const { POLL_GROUP_DATA } = require('./gql-operations');
const { BOOST_MAX_IN_FLIGHT } = require('./boost');

/**
 * Polling client. WebSocket が使えない環境向けに、`pollGroupData` (issue #554)
 * を 2 秒周期で呼び、events と nodeStatuses を一括取得する。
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

            // 抜けたあとに届いた返事は、次のグループのものではない (#5221)
            if (this._boostUsed && this._connectionSeq !== connectionSeq) return;

            if (result.data && result.data.pollGroupData) {
                const { events, nodeStatuses } = result.data.pollGroupData;

                // ノードステータスは fetchAllNodesData と同じ処理に流す
                if (nodeStatuses && nodeStatuses.length > 0) {
                    nodeStatuses.forEach((status) => this.handleDataUpdate(status));
                }

                if (events && events.length > 0) {
                    debug(() => `Mesh V2: Polled ${events.length} events`);

                    // ALWAYS update lastFetchTime from the LAST event in the result (including our own)
                    // to ensure we don't fetch the same events again. Do it before playing them: a boost
                    // signal in the events starts reading from here (#5221).
                    let newEvents = events;
                    if (this._boostUsed) {
                        newEvents = this._takeNewPolledEvents(events);
                    } else {
                        const lastEvent = events[events.length - 1];
                        if (lastEvent.cursor) {
                            this.lastFetchTime = lastEvent.cursor;
                        }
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
};

module.exports = { PollingClientMixin };
