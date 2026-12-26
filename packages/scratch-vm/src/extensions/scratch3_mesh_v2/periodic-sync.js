/* global process */
const log = require('../../util/log');
const debugLogger = require('../../util/debug-logger');
const debug = debugLogger(process.env.DEBUG);
const { LIST_GROUP_STATUSES } = require('./gql-operations');

/**
 * Periodic data sync. WebSocket モードで subscription の取りこぼしを補う
 * ためのフォールバック (15 秒周期で全ノードのステータスをフェッチ)。
 *
 * つないだ直後の数秒は、購読の準備 (start_ack) のあとでも AppSync が配信しない
 * ことがあるので、15 秒を待たずに数回だけ早めに取り直す (issue #4663)。
 * 取り直せるのは変数のデータだけ。メッセージはサーバーに残らない。データは、ノードごとに、
 * 送られた変数の最後の値と時刻がサーバーに残る。送信は変わった変数だけでも、前に送った変数も
 * 返る。送られた時刻が違う変数は、別の NodeStatus に分かれて返る (issue #4862)。
 *
 * Polling モードでは pollGroupData が events と nodeStatuses を一括で取る
 * ため、こちらは起動しない (issue #554 参照)。
 *
 * Mixed into MeshV2Service.prototype.
 */
const PeriodicSyncMixin = {
    /**
     * Fetch data from all nodes in the group.
     * @returns {Promise<void>} A promise that resolves when data is fetched and updated.
     */
    async fetchAllNodesData() {
        if (!this.groupId || !this.client) return;

        const connectionSeq = this._connectionSeq;
        try {
            this.costTracking.queryCount++;
            const result = await this.client.query({
                query: LIST_GROUP_STATUSES,
                variables: {
                    groupId: this.groupId,
                    domain: this.domain,
                },
                fetchPolicy: 'network-only',
            });

            // 待っている間に抜けた・つなぎ直したら、前のグループの値を入れない。
            if (this._connectionSeq !== connectionSeq) return;

            const nodeStatuses = result.data.listGroupStatuses;

            // Reuse handleDataUpdate so polling/subscription/periodic-sync
            // share a single ingestion path.
            nodeStatuses.forEach((status) => this.handleDataUpdate(this._withoutStaleData(status)));

            debug(() => `Mesh V2: Fetched data from ${nodeStatuses.length} nodes`);
        } catch (error) {
            log.error(`Mesh V2: Failed to fetch group data: ${error}`);
        }
    },

    /**
     * Drop the values that are older than the ones already received.
     *
     * 問い合わせの返事を待つ間に購読で新しい値が届くと、返事のほうが古い。
     * そのまま入れると値が一度戻ってしまうので除く。自分の値の扱いは
     * handleDataUpdate に任せる (手元の時刻は端末の時計なので比べられない)。
     * @param {object} status - NodeStatus returned by listGroupStatuses.
     * @returns {object} The status with only the values to take in.
     * @private
     */
    _withoutStaleData(status) {
        const known = this.remoteData[status.nodeId];
        if (!known || status.nodeId === this.meshId) return status;

        const fetchedAt = new Date(status.timestamp).getTime();
        return {
            ...status,
            data: status.data.filter(({ key }) => !(known[key] && known[key].timestamp > fetchedAt)),
        };
    },

    /**
     * Start periodic data synchronization to ensure data consistency.
     * Also refetches a few times soon after connecting (joinDataSyncDelaysMs).
     */
    startPeriodicDataSync() {
        this.stopPeriodicDataSync();

        const interval = this.periodicDataSyncInterval;
        debug(() => `Mesh V2: Starting periodic data sync timer (Interval: ${interval / 1000}s)`);
        this.dataSyncTimer = setInterval(() => {
            debug(() => 'Mesh V2: Periodic data sync');
            this.fetchAllNodesData();
        }, interval);

        this.joinDataSyncTimers = this.joinDataSyncDelaysMs.map((delay) =>
            setTimeout(() => {
                debug(() => 'Mesh V2: Data sync soon after connecting');
                this.fetchAllNodesData();
            }, delay),
        );
    },

    /**
     * Stop periodic data synchronization.
     */
    stopPeriodicDataSync() {
        if (this.dataSyncTimer) {
            debug(() => 'Mesh V2: Stopping periodic data sync timer');
            clearInterval(this.dataSyncTimer);
            this.dataSyncTimer = null;
        }
        this.joinDataSyncTimers.forEach((timer) => clearTimeout(timer));
        this.joinDataSyncTimers = [];
    },
};

module.exports = { PeriodicSyncMixin };
