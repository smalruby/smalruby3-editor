/* global process */
const debugLogger = require('../../util/debug-logger');
const debug = debugLogger(process.env.DEBUG);

/* istanbul ignore next */
class RateLimiter {
    /**
     * @param {number} intervalMs - Minimum interval between requests in milliseconds.
     * @param {object} options - Optional parameters.
     * @param {boolean} options.enableMerge - Whether to merge data in the queue (default: false).
     * @param {string} options.mergeKeyField - Field name to use as merge key (default: 'key').
     */
    constructor(intervalMs, options = {}) {
        this.intervalMs = intervalMs;
        this.queue = [];
        this.lastSendTime = 0;
        this.processing = false;

        // Boost (issue #5221): null, or { intervalMs, maxInFlight, isChanged }
        this.boost = null;
        this.boostTimer = null;
        this.lastStartTime = 0;
        // Requests waiting for an answer (promises that never reject)
        this.inFlight = new Set();

        // New options for data merging
        this.enableMerge = options.enableMerge || false;
        this.mergeKeyField = options.mergeKeyField || 'key';
        this.requestCount = 0;

        // Statistics
        this.stats = {
            totalSent: 0,
            totalMerged: 0,
            lastReportTime: Date.now(),
        };
    }

    /**
     * Add a request to the queue.
     * @param {object} data - Data to send.
     * @param {function(object): Promise} sendFunction - Asynchronous function to send data.
     * @returns {Promise} - Resolves with the result of sendFunction.
     */
    send(data, sendFunction) {
        return new Promise((resolve, reject) => {
            if (this.enableMerge && Array.isArray(data)) {
                // Merge mode: Update item in queue if same key exists
                this.mergeIntoQueue(data, sendFunction, resolve, reject);
            } else {
                // Normal mode: Always push to queue
                this.queue.push({ data, resolve, reject, sendFunction });
            }

            debug(
                () =>
                    `RateLimiter: ${this.enableMerge ? 'Processed' : 'Added'} to queue ` +
                    `(size: ${this.queue.length}, enableMerge: ${this.enableMerge})`,
            );

            this.processQueue();
        });
    }

    /**
     * Merge data into existing queue item if possible.
     * @param {Array} dataArray - New data to merge.
     * @param {function(object): Promise} sendFunction - Function associated with the data.
     * @param {function(object)} resolve - Promise resolve callback.
     * @param {function(object)} reject - Promise reject callback.
     */
    mergeIntoQueue(dataArray, sendFunction, resolve, reject) {
        let merged = false;

        // Find the last item in queue with same sendFunction
        for (let i = this.queue.length - 1; i >= 0; i--) {
            const queueItem = this.queue[i];

            if (queueItem.sendFunction === sendFunction) {
                const existingData = queueItem.data;
                const mergedData = this.mergeData(existingData, dataArray);

                debug(
                    () =>
                        `RateLimiter: Merging data - ` +
                        `before: ${JSON.stringify(existingData)}, ` +
                        `after: ${JSON.stringify(mergedData)}`,
                );

                queueItem.data = mergedData;

                // Use arrays to manage resolve/reject callbacks to avoid stack overflow
                if (!queueItem.resolvers) {
                    // Convert existing resolve/reject to arrays
                    queueItem.resolvers = [queueItem.resolve];
                    queueItem.rejecters = [queueItem.reject];

                    // Set new resolve/reject handlers that call all functions in the arrays
                    queueItem.resolve = (result) => {
                        queueItem.resolvers.forEach((r) => r(result));
                    };
                    queueItem.reject = (error) => {
                        queueItem.rejecters.forEach((r) => r(error));
                    };
                }

                // Add new callbacks to the arrays
                queueItem.resolvers.push(resolve);
                queueItem.rejecters.push(reject);

                merged = true;
                break;
            }
        }

        if (merged) {
            this.stats.totalMerged++;
            this.reportStatsIfNeeded();
        } else {
            this.queue.push({ data: dataArray, resolve, reject, sendFunction });
        }
    }

    /**
     * Report statistics periodically.
     * @private
     */
    reportStatsIfNeeded() {
        const now = Date.now();
        const elapsed = now - this.stats.lastReportTime;

        // Output statistics every 10 seconds
        if (elapsed >= 10000) {
            debug(
                () =>
                    `RateLimiter Stats (last ${(elapsed / 1000).toFixed(1)}s): ` +
                    `sent=${this.stats.totalSent}, merged=${this.stats.totalMerged}, ` +
                    `queue=${this.queue.length}`,
            );

            this.stats.totalSent = 0;
            this.stats.totalMerged = 0;
            this.stats.lastReportTime = now;
        }
    }

    /**
     * Merge two arrays of data using mergeKeyField.
     * @param {Array} existingData - Existing data items.
     * @param {Array} newData - New data items.
     * @returns {Array} - Merged data items.
     */
    mergeData(existingData, newData) {
        const dataMap = new Map();

        // Add existing data
        if (Array.isArray(existingData)) {
            existingData.forEach((item) => {
                if (item && typeof item === 'object' && this.mergeKeyField in item) {
                    dataMap.set(item[this.mergeKeyField], item);
                }
            });
        }

        // Overwrite with new data
        if (Array.isArray(newData)) {
            newData.forEach((item) => {
                if (item && typeof item === 'object' && this.mergeKeyField in item) {
                    dataMap.set(item[this.mergeKeyField], item);
                }
            });
        }

        return Array.from(dataMap.values());
    }

    /**
     * Wait for all current requests in the queue to complete.
     * @returns {Promise<void>} - A promise that resolves when the queue is empty.
     */
    waitForCompletion() {
        if (this._isIdle()) return Promise.resolve();

        return new Promise((resolve) => {
            const check = () => {
                if (this._isIdle()) {
                    resolve();
                } else {
                    setTimeout(check, 50);
                }
            };
            check();
        });
    }

    _isIdle() {
        return !this.processing && this.queue.length === 0 && this.inFlight.size === 0;
    }

    /**
     * Send faster for a while: the interval is counted from the start of the
     * last request, and the next one does not wait for the answer. Data that
     * has not changed still waits for the normal interval.
     * @param {object} boost - Options.
     * @param {number} boost.intervalMs - Interval for changed data.
     * @param {number} boost.maxInFlight - Requests that may wait for an answer at the same time.
     * @param {function(object): boolean} boost.isChanged - Whether the data differs from what was sent last.
     */
    startBoost(boost) {
        this.boost = boost;
        this._pump();
    }

    /** Back to one request at a time, after the answers of the boosted ones. */
    endBoost() {
        if (!this.boost) return;
        this.boost = null;
        clearTimeout(this.boostTimer);
        this.boostTimer = null;
        this.processQueue();
    }

    /**
     * Send what is waiting without the longer wait for unchanged data, and wait
     * until everything given so far has been answered (or has failed).
     * @returns {Promise<void>} Never rejects.
     */
    async flush() {
        const waiting = [...this.inFlight];
        this.queue.forEach((item) => {
            item.urgent = true;
            if (!item.done) {
                item.done = new Promise((resolve) => {
                    item.markDone = resolve;
                });
            }
            waiting.push(item.done);
        });
        if (this.boost) this._pump();
        await Promise.all(waiting);
    }

    /**
     * Start the next request of the queue when its time has come.
     * @private
     */
    _pump() {
        clearTimeout(this.boostTimer);
        this.boostTimer = null;
        if (!this.boost || this.queue.length === 0 || this.inFlight.size >= this.boost.maxInFlight) return;

        const [item] = this.queue;
        const dueAt =
            item.urgent || this.boost.isChanged(item.data)
                ? this.lastStartTime + this.boost.intervalMs
                : Math.max(this.lastStartTime, this.lastSendTime) + this.intervalMs;
        const waitMs = dueAt - Date.now();
        if (waitMs > 0) {
            this.boostTimer = setTimeout(() => this._pump(), waitMs);
            return;
        }
        this.queue.shift();
        this._sendItem(item);
        this._pump();
    }

    /**
     * Send one item of the queue, and settle its callbacks.
     * @param {object} item - Item of the queue.
     * @returns {Promise<void>} Never rejects.
     * @private
     */
    _sendItem(item) {
        this.requestCount++;
        this.lastStartTime = Date.now();
        debug(() => `RateLimiter: Sending request #${this.requestCount} (queue remaining: ${this.queue.length})`);

        const request = (async () => {
            try {
                const result = await item.sendFunction(item.data);
                this.lastSendTime = Date.now();
                this.stats.totalSent++;
                this.reportStatsIfNeeded();
                item.resolve(result);
            } catch (error) {
                item.reject(error);
            }
            this.inFlight.delete(request);
            if (item.markDone) item.markDone();
            if (this.boost) this._pump();
            else this.processQueue();
        })();
        this.inFlight.add(request);
        return request;
    }

    /**
     * Process the queue sequentially respecting the interval.
     * @private
     */
    async processQueue() {
        if (this.boost) {
            this._pump();
            return;
        }
        // inFlight: requests of a boost that has just ended
        if (this.processing || this.queue.length === 0 || this.inFlight.size > 0) return;

        this.processing = true;

        while (this.queue.length > 0 && !this.boost) {
            const now = Date.now();
            const timeSinceLastSend = now - this.lastSendTime;

            if (timeSinceLastSend < this.intervalMs) {
                // Wait for the interval to pass
                await new Promise((resolve) => setTimeout(resolve, this.intervalMs - timeSinceLastSend));
                // A boost that started meanwhile has taken over the queue
                if (this.boost || this.queue.length === 0) break;
            }

            await this._sendItem(this.queue.shift());
        }

        this.processing = false;
    }
}

module.exports = RateLimiter;
