/* global process */
const log = require('../../util/log');
const debugLogger = require('../../util/debug-logger');
const debug = debugLogger(process.env.DEBUG);
const Variable = require('../../engine/variable');
const { REPORT_DATA } = require('./gql-operations');

/**
 * Outgoing data sender. Scratch のグローバル変数を `reportDataByNode`
 * mutation で他ノードに伝播する。
 *
 * 二段デルタ送信:
 *   - sendData → latestQueuedData による「キュー時点のデルタ」フィルタ
 *   - _reportData → lastSentData による「サーバー反映済みのデルタ」フィルタ
 * これにより、値が短時間で行ったり来たりしても重複 mutation を抑える。
 *
 * `sendChangedGlobalVariables` は毎フレーム（BEFORE_STEP）呼ばれ、ブロックを通らずに
 * 変わった値（モニターのスライダーなど・#1930）を同じ sendData へ流す。
 *
 * `getRemoteVariable` は他ノードから受信した値を最新タイムスタンプで読む。
 *
 * Mixed into MeshV2Service.prototype.
 */
const DataSenderMixin = {
    /**
     * Queue global variable values for transmission to other nodes.
     * @param {Array} dataArray - Array of {key, value} objects.
     * @param {object} [options] - Options.
     * @param {boolean} [options.force] - Issue #721: treat the set as a fresh
     *   write even when the value is unchanged. Explicit sets from blocks/Ruby
     *   (e.g. `$送信者 = "A"` before every broadcast) must bump the timestamp
     *   locally AND on the network, or older same-value writes lose to other
     *   nodes' newer writes forever. Bulk sync (sendAllGlobalVariables) stays
     *   delta-filtered.
     * @param {boolean} [options.initial] - Issue #5221: the first send after
     *   connecting. It is not counted as something the project wanted to send.
     * @returns {Promise<void>} Resolves when the data is sent or queued.
     */
    async sendData(dataArray, options = {}) {
        if (!this.groupId || !this.client) return;

        const force = !!options.force;

        // Count what the project wants to send before anything is dropped or merged.
        dataArray.forEach((item) => this._noteWantedSend('data', item.key, item.value, !options.initial));

        // Delta transmission: Filter out items that haven't changed since they were LAST QUEUED.
        // This avoids redundant mutations if values change back within the rate-limit interval.
        // Forced items always pass: an explicit set is a fresh write by definition.
        const filteredData = dataArray
            .filter((item) => force || this.latestQueuedData[item.key] !== item.value)
            .map((item) => (force ? { key: item.key, value: item.value, force: true } : item));

        debug(
            () =>
                `Mesh V2: sendData called with ${dataArray.length} items, ` +
                `${filteredData.length} items changed: ${JSON.stringify(filteredData)}`,
        );

        if (filteredData.length === 0) {
            return;
        }

        // Update latestQueuedData IMMEDIATELY before sending to RateLimiter
        filteredData.forEach((item) => {
            this.latestQueuedData[item.key] = item.value;
        });

        // Issue #713: seed own values into remoteData immediately so the
        // "sensor value" block can read this node's own variables without
        // waiting for the AppSync echo round-trip (RateLimiter 1s + network).
        // Local broadcast fires synchronously, so the echo would arrive too
        // late for a when_receive handler reading its own just-set variable.
        // The seed uses the client clock; the mutation's answer (_reportData)
        // or the echo (handleDataUpdate) replaces it with the server time, so
        // cross-node timestamp comparison self-heals within ~1-2s even with
        // clock skew.
        this._seedLocalData(filteredData);
        await this._queueData(filteredData);
    },

    /**
     * Give variables to the rate limiter.
     * @param {Array} items - Array of {key, value} objects.
     * @returns {Promise<void>} Resolves when the data is sent. Never rejects.
     * @private
     */
    async _queueData(items) {
        try {
            // Save Promise to track completion (including queue time)
            this.lastDataSendPromise = this.dataRateLimiter.send(items, this._reportDataBound);
            await this.lastDataSendPromise;
        } catch (error) {
            log.error(`Mesh V2: Failed to send data: ${error}`);
            const reason = this.shouldDisconnectOnError(error);
            if (reason) {
                this.cleanupAndDisconnect(reason);
            }
        }
    },

    /**
     * Internal method to send data to the server.
     * Used as sendFunction in dataRateLimiter.
     * @param {Array} payload - Array of {key, value} objects.
     * @returns {Promise} - Resolves with the mutation result.
     * @private
     */
    async _reportData(payload) {
        if (!this.groupId || !this.client) return;

        const connectionSeq = this._connectionSeq;
        const wasBoosting = this.isBoosting();
        // The queue merges by key, so the payload has the latest write of each
        // key. A write made from here on is a new one and stays pending.
        const ownWrites = new Map(payload.map(({ key }) => [key, this.pendingOwnWrites.get(key)]));

        // Final delta check: Filter out items that haven't changed since the LAST SUCCESSFUL transmission.
        // This handles cases where values changed back while an earlier mutation was in flight.
        // Forced items (issue #721) always pass — the per-item tag survives the
        // in-flight race where a completing mutation re-populates lastSentData.
        const finalPayload = payload.filter((item) => item.force || !this._isDataOnServer(item));

        if (finalPayload.length === 0) {
            debug(() => 'Mesh V2: Skipping mutation as all data is already up-to-date on server');
            this._settleOwnWrites(ownWrites);
            return {
                data: {
                    reportDataByNode: {
                        nodeStatus: {
                            data: payload, // Return original payload to satisfy caller expectation
                        },
                    },
                },
            };
        }

        const writeSeq = this._noteDataStarted(finalPayload);
        try {
            this.costTracking.mutationCount++;
            this.costTracking.reportDataCount++;

            log.info(`Mesh V2: Sending ${finalPayload.length} data items to group ${this.groupId}`);

            // Save Promise to track completion
            this.lastDataSendPromise = this.client.mutate({
                mutation: REPORT_DATA,
                variables: {
                    groupId: this.groupId,
                    domain: this.domain,
                    nodeId: this.meshId,
                    // Strip the internal `force` tag: SensorDataInput only
                    // accepts {key, value}.
                    data: finalPayload.map(({ key, value }) => ({ key, value })),
                },
            });

            const result = await this.lastDataSendPromise;
            if (this._isAnswerOfLeftGroup(wasBoosting, connectionSeq)) return result;

            // After leaving the group, the answer is about the previous group.
            const isCurrent = this._connectionSeq === connectionSeq;
            // While boosting, a newer write may have been answered already.
            const accepted = isCurrent ? this._noteDataAnswered(finalPayload, writeSeq, result) : finalPayload;
            // Update last sent data on success
            accepted.forEach((item) => {
                this.lastSentData[item.key] = item.value;
            });
            if (isCurrent) this._acceptOwnWrites(accepted, ownWrites, result);

            return result;
        } catch (error) {
            log.error(`Mesh V2: Failed to report data: ${error}`);
            if (this._isAnswerOfLeftGroup(wasBoosting, connectionSeq)) return;
            this._noteDataFailed(finalPayload, writeSeq);
            const reason = this.shouldDisconnectOnError(error);
            if (reason) {
                this.cleanupAndDisconnect(reason);
                // Do not re-throw: sendData will catch this and would call
                // cleanupAndDisconnect again, causing duplicate cost summaries.
                return;
            }
            throw error;
        } finally {
            this._settleOwnWrites(ownWrites);
        }
    },

    /**
     * Issue #4970: take the server time of the writes the server has accepted.
     * @param {Array} items - Array of {key, value} objects that were sent.
     * @param {Map} ownWrites - The write of each key in the payload.
     * @param {object} result - The result of REPORT_DATA.
     * @private
     */
    _acceptOwnWrites(items, ownWrites, result) {
        const acceptedAt = new Date(result?.data?.reportDataByNode?.nodeStatus?.timestamp).getTime();
        if (Number.isNaN(acceptedAt)) return;

        items.forEach(({ key }) => {
            this.acceptedOwnTimes.set(key, acceptedAt);
            // Keep the seed when a newer write of the same key is waiting.
            const write = ownWrites.get(key);
            if (write && this.pendingOwnWrites.get(key) === write) {
                this.remoteData[this.meshId][key].timestamp = acceptedAt;
            }
        });
    },

    /**
     * Issue #4970: the writes are no longer on their way (accepted, failed or
     * not needed). Newer writes of the same keys stay pending.
     * @param {Map} ownWrites - The write of each key in the payload.
     * @private
     */
    _settleOwnWrites(ownWrites) {
        ownWrites.forEach((write, key) => {
            if (this.pendingOwnWrites.get(key) === write) {
                this.pendingOwnWrites.delete(key);
            }
        });
    },

    /**
     * Seed this node's own values into remoteData with a local timestamp.
     * Allows getRemoteVariable to return own values immediately; values from
     * other nodes still win when they carry a newer timestamp.
     * @param {Array} items - Array of {key, value} objects being queued.
     * @private
     */
    _seedLocalData(items) {
        if (!this.remoteData[this.meshId]) {
            this.remoteData[this.meshId] = {};
        }
        items.forEach((item) => {
            this.remoteData[this.meshId][item.key] = {
                value: item.value,
                timestamp: Date.now(),
            };
            // A new object per write, to tell it from the later writes of the key.
            this.pendingOwnWrites.set(item.key, {});
        });
    },

    /**
     * Get all global scalar variables.
     * @returns {Array} Array of {key, value} objects.
     */
    getGlobalVariables() {
        const stage = this.runtime.getTargetForStage();
        if (!stage || !stage.variables) return [];

        const variables = [];
        for (const varId in stage.variables) {
            const currVar = stage.variables[varId];
            if (currVar.type === Variable.SCALAR_TYPE) {
                variables.push({
                    key: currVar.name,
                    value: String(currVar.value),
                });
            }
        }
        return variables;
    },

    /**
     * Send all global variables to other nodes in the group.
     * @returns {Promise<void>} A promise that resolves when variables are queued for sending.
     */
    async sendAllGlobalVariables() {
        if (!this.groupId || !this.client) return;

        const allVariables = this.getGlobalVariables();
        if (allVariables.length === 0) {
            debug(() => 'Mesh V2: No global variables to send');
            return;
        }

        await this.sendData(allVariables, { initial: true });
        debug(() => `Mesh V2: Sent ${allVariables.length} global variables`);
    },

    /**
     * Issue #1930: send the global variables that changed without going through
     * the hooked functions (the stage monitor's slider writes `variable.value`
     * directly). Called every frame (BEFORE_STEP) while in a group.
     *
     * A change is "the value differs from the last value queued for it"
     * (latestQueuedData), so values sent by blocks/hooks are not sent again,
     * and nothing is queued while nothing changes. The sends go through
     * sendData → dataRateLimiter, so dragging the slider still makes at most
     * one REPORT_DATA per interval (the queued values are merged by key).
     */
    sendChangedGlobalVariables() {
        if (!this.groupId || !this.client) return;

        const changed = this.getGlobalVariables().filter((item) => this.latestQueuedData[item.key] !== item.value);
        if (changed.length === 0) return;

        debug(() => `Mesh V2: Global variables changed outside blocks: ${JSON.stringify(changed)}`);
        // sendData handles its own errors; do not block the frame on it.
        this.sendData(changed);
    },

    getRemoteVariable(name) {
        let latestValue = null;
        let latestTimestamp = 0;

        // Search across all nodes for the variable name
        for (const nodeId in this.remoteData) {
            if (Object.prototype.hasOwnProperty.call(this.remoteData[nodeId], name)) {
                const data = this.remoteData[nodeId][name];
                if (data.timestamp > latestTimestamp) {
                    latestTimestamp = data.timestamp;
                    latestValue = data.value;
                }
            }
        }
        return latestValue;
    },
};

module.exports = { DataSenderMixin };
