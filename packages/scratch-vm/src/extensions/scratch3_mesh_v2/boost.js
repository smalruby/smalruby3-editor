/* global process */
const { v4: uuidv4 } = require('uuid');
const log = require('../../util/log');
const debugLogger = require('../../util/debug-logger');
const debug = debugLogger(process.env.DEBUG);

/**
 * メッシュブーストモード。発表などの場面で、グループの全員の送りを 3 分だけ約 5 倍にする。
 *
 * 状態: idle（まだ）→ boosting（ブースト中）→ resting（休み中）→（絵を押す）→ boosting …
 * グループを抜けると idle に戻る。自動で入るのは idle からの 1 回だけ。
 *
 * グループへの合図は、メッセージのまとめ送りに予約した名前のイベントを載せて伝える（サーバーは
 * 変えない）。受け取った側は、再生のキューに入れる前に抜き取る。値は `<id>:<auto|manual>:<残りミリ秒>`。
 *
 * Mixed into MeshV2Service.prototype.
 */

// 合図のイベントの名前。古い版はただのメッセージとして受け取るが、同じ名前のメッセージが
// 作品に無ければ何も動かない。
const BOOST_SIGNAL_NAME = '__smalruby_mesh_boost__';

const BOOST_DURATION_MS = 3 * 60 * 1000;

// ブースト中の間隔。どれも、送り始めから数える。
const BOOST_DATA_INTERVAL_MS = 200;
const BOOST_EVENT_INTERVAL_MS = 200;
const BOOST_POLLING_INTERVAL_MS = 400;
// 返事を待たずに、同時に出してよいリクエストの数（変数・メッセージ・ポーリングのそれぞれ）
const BOOST_MAX_IN_FLIGHT = 3;

// 途中から入った人のために、合図を送り直す間隔。
const SIGNAL_REPEAT_MS = 60 * 1000;
// ポーリングでは、メッセージを送り続けている人は合図を読み飛ばすことがある（自分が送ると、読む位置が
// そこまで進む）ので、始めのうちに何度か送り直す。秒の端数をずらして、いつも同じ所で外さない。
const POLLING_FIRST_REPEATS_MS = [2700, 6100, 11300];
const SIGNAL_RETRY_MS = 1000;
// 残りがこれより短ければ、送り直しても意味が無い。
const SIGNAL_MIN_REMAINING_MS = 5000;

// 自動で入る条件。1 秒に BUSY_COUNT 回以上送りたかった秒が、直近の BUSY_WINDOW_SECONDS 秒のうち
// BUSY_MIN_SECONDS 秒以上あれば「多い状態が続いた」とみなす。
const BUSY_COUNT = 2;
const BUSY_WINDOW_SECONDS = 10;
const BUSY_MIN_SECONDS = 8;
// これより長く操作していない作品は、自動では入らない。
const INPUT_TIMEOUT_MS = 30 * 1000;

// 名前ごとに覚える値の数の上限（名前を作り続ける作品でメモリを使い続けないため）
const MAX_REMEMBERED_NAMES = 1000;
// サーバーの時刻の差がこれより小さい 2 つの書きこみは、どちらが残ったか分からないとみなす。
const SAME_TIME_MS = 20;
// ポーリングで読む位置を戻す幅。保存の時刻は秒の単位なので、同じ秒のほかの人のメッセージを拾える。
const POLL_REWIND_MS = 2000;
// pollGroupData が 1 回で返すメッセージの上限（サーバーの limit）
const POLL_EVENT_LIMIT = 100;

/** ブーストの状態が変わったときに runtime が出すイベント。引数は getBoostStatus() の値。 */
const BOOST_CHANGED_EVENT = 'MESH_V2_BOOST_CHANGED';

const remember = (map, name, value) => {
    if (!map.has(name) && map.size >= MAX_REMEMBERED_NAMES) map.clear();
    map.set(name, value);
};

const parseSignal = (payload) => {
    const match = /^([0-9a-z-]{1,64}):(auto|manual):(\d{1,7})$/.exec(String(payload || ''));
    if (!match) return null;
    const remainingMs = Math.min(Number(match[3]), BOOST_DURATION_MS);
    return remainingMs > 0 ? { id: match[1], kind: match[2], remainingMs } : null;
};

const pollKey = (since) => (since.startsWith('EVENT#') ? since : `EVENT#${since}`);

const BoostMixin = {
    /** Set up the state. Called once by the constructor. */
    _initBoost() {
        this._boostContext = { inAssignment: false, fullScreen: false };
        this._boostState = 'idle';
        this._boostTimer = null;
        this._lastInputAt = null;
        this._inputSnapshot = null;
        // 抜ける前の書きこみの返事と混ざらないよう、番号は戻さない
        this._dataWriteSeq = 0;
        this._pollsInFlight = 0;
        this._boostEventsInFlight = 0;
        this._forgetBoostGroup();
        this._boostTickBound = this._boostTick.bind(this);
        this.runtime.on('BEFORE_STEP', this._boostTickBound);
        this._noteInputBound = () => {
            this._lastInputAt = Date.now();
        };
        this.runtime.on('KEY_PRESSED', this._noteInputBound);
        this.runtime.on('PROJECT_START', this._noteInputBound);
    },

    /** Forget what belongs to the group. */
    _forgetBoostGroup() {
        // このグループで一度でもブーストに入ったか。入るまでは、受け取りの動きも前と変えない。
        this._boostUsed = false;
        this._boostEndsAt = 0;
        this._boostSignal = null; // 自分が始めたブースト: { id, kind, nextAt, repeats }
        this._boostId = null;
        this._seenBoostIds = new Set();

        this._wantedValues = new Map();
        this._wantedInFrame = false;
        this._wantedSeconds = [];

        this._sentEventPayloads = new Map(); // 名前 → 最後に送ったメッセージの値
        this._lastEventSendAt = 0;
        this._playedOrderKeys = new Map(); // 送り主と名前 → 最後に受け取った orderKey

        this._startedData = new Map(); // 変数名 → 最後に送り始めた { seq, value }
        this._answeredData = new Map(); // 変数名 → 返事のあった書きこみのうち、最後の { seq, time }

        this._pollFloor = '';
        this._pollWasFull = false;
        this._polledCursors = new Set();
    },

    /** Leaving the group: back to idle, with the normal intervals. */
    _resetBoost() {
        const wasUsed = this._boostState !== 'idle';
        this._stopBoosting('idle');
        this._forgetBoostGroup();
        if (wasUsed) this._emitBoostChanged();
    },

    // ---- 画面に渡すもの -----------------------------------------------------

    /**
     * Tell what the VM cannot know. Leaving full screen does not stop a boost.
     * @param {{inAssignment: boolean, fullScreen: boolean}} context - Current state of the screen.
     */
    setBoostContext({ inAssignment, fullScreen }) {
        this._boostContext = { inAssignment: !!inAssignment, fullScreen: !!fullScreen };
    },

    /**
     * @returns {{state: string, remainingMs: number}} state is 'idle', 'boosting' or 'resting'.
     */
    getBoostStatus() {
        return {
            state: this._boostState,
            remainingMs: this.isBoosting() ? Math.max(0, this._boostEndsAt - Date.now()) : 0,
        };
    },

    isBoosting() {
        return this._boostState === 'boosting';
    },

    /**
     * Start again from the rest (the student pressed the picture).
     * @returns {boolean} Whether it started.
     */
    resumeBoost() {
        if (!this.groupId || this._boostState !== 'resting' || !this._boostContext.inAssignment) return false;
        this._startOwnBoost('manual');
        return true;
    },

    _emitBoostChanged() {
        this.runtime.emit(BOOST_CHANGED_EVENT, this.getBoostStatus());
    },

    /**
     * Several boosted requests may still be on their way when the node leaves.
     * Their answers must not touch the next group. (Without a boost the answers
     * are handled as before.)
     * @param {boolean} wasBoosting - Whether the node was boosting when it sent the request.
     * @param {number} connectionSeq - `_connectionSeq` when it sent the request.
     * @returns {boolean} true when the answer has to be ignored.
     */
    _isAnswerOfLeftGroup(wasBoosting, connectionSeq) {
        return wasBoosting && this._connectionSeq !== connectionSeq;
    },

    // ---- 始める・終わる -----------------------------------------------------

    _startOwnBoost(kind) {
        const id = uuidv4();
        this._startBoosting(id, BOOST_DURATION_MS);
        this._boostSignal = {
            id,
            kind,
            nextAt: Date.now(),
            repeats: this.useWebSocket ? [] : POLLING_FIRST_REPEATS_MS.slice(),
        };
    },

    _startBoosting(id, remainingMs) {
        const wasBoosting = this.isBoosting();
        this._boostId = id;
        this._seenBoostIds.add(id);
        this._boostSignal = null;
        this._boostState = 'boosting';
        this._setBoostEnd(remainingMs);
        if (!wasBoosting) {
            if (!this._boostUsed) this._pollFloor = this.lastFetchTime;
            this._boostUsed = true;
            this.dataRateLimiter.startBoost({
                intervalMs: Math.min(BOOST_DATA_INTERVAL_MS, this.dataRateLimiter.intervalMs),
                maxInFlight: BOOST_MAX_IN_FLIGHT,
                isChanged: (items) => items.some((item) => item.resend || !this._isLastStarted(item)),
            });
            this._restartSendTimers();
        }
        log.info(`Mesh V2: Boost started (${Math.round(remainingMs / 1000)}s)`);
        this._emitBoostChanged();
    },

    _setBoostEnd(remainingMs) {
        this._boostEndsAt = Date.now() + remainingMs;
        clearTimeout(this._boostTimer);
        this._boostTimer = setTimeout(() => this._endBoost(), remainingMs);
    },

    _endBoost() {
        if (!this.isBoosting()) return;
        this._stopBoosting('resting');
        this._restartSendTimers();
        log.info('Mesh V2: Boost ended');
        this._emitBoostChanged();
    },

    _stopBoosting(nextState) {
        clearTimeout(this._boostTimer);
        this._boostTimer = null;
        this._boostSignal = null;
        this._boostState = nextState;
        this.dataRateLimiter.endBoost();
    },

    /** The timers read their interval when they start. */
    _restartSendTimers() {
        if (this.eventBatchTimer) this.startEventBatchTimer();
        if (this.pollingTimer) this.startPolling();
    },

    _eventIntervalMs() {
        return this.isBoosting()
            ? Math.min(BOOST_EVENT_INTERVAL_MS, this.eventBatchInterval)
            : this.eventBatchInterval;
    },

    _pollingIntervalMs() {
        const normal = this.pollingIntervalSeconds * 1000;
        return this.isBoosting() ? Math.min(BOOST_POLLING_INTERVAL_MS, normal) : normal;
    },

    // ---- 合図 ---------------------------------------------------------------

    /**
     * @returns {boolean} Whether the signal should go with the next batch.
     */
    _isBoostSignalDue() {
        const signal = this._boostSignal;
        return !!signal && Date.now() >= signal.nextAt && this._boostEndsAt - Date.now() >= SIGNAL_MIN_REMAINING_MS;
    },

    _createBoostSignalEvent() {
        const signal = this._boostSignal;
        const now = new Date();
        signal.nextAt = now.getTime() + (signal.repeats.shift() || SIGNAL_REPEAT_MS);
        return {
            eventName: BOOST_SIGNAL_NAME,
            // 送る直前に _fillBoostSignal が残り時間を入れる
            payload: `${signal.id}:${signal.kind}:`,
            firedAt: now.toISOString(),
            orderKey: this._generateOrderKey(now),
        };
    },

    /**
     * Put the time that is left into the signal, just before it is sent.
     * @param {Array<object>} events - The events to send.
     * @returns {Array<object>} The events with the signal filled in.
     */
    _fillBoostSignal(events) {
        const remainingMs = Math.max(0, Math.round(this._boostEndsAt - Date.now()));
        return events.map((event) =>
            event.eventName === BOOST_SIGNAL_NAME ? { ...event, payload: event.payload + remainingMs } : event,
        );
    },

    _retryBoostSignal() {
        if (this._boostSignal) this._boostSignal.nextAt = Date.now() + SIGNAL_RETRY_MS;
    },

    /**
     * Take the signals (and, once boosted, the messages that a newer one of the
     * same name has already passed) out of the received events.
     * @param {Array<object>} events - Events from other nodes.
     * @returns {Array<object>} The events to play.
     */
    _takeBoostSignals(events) {
        const messages = events.filter((event) => {
            if (event.name !== BOOST_SIGNAL_NAME) return true;
            const signal = parseSignal(event.payload);
            if (signal) this._receiveBoostSignal(signal);
            return false;
        });
        return this._boostUsed ? messages.filter((event) => !this._isPassedMessage(event)) : messages;
    },

    _receiveBoostSignal({ id, kind, remainingMs }) {
        if (!this.groupId) return;
        if (this.isBoosting()) {
            if (id === this._boostId) {
                // 送り直しは、届くまでの遅れの分だけ長く見える。短くなるときだけ直す。
                if (!this._boostSignal && Date.now() + remainingMs < this._boostEndsAt)
                    this._setBoostEnd(remainingMs);
                return;
            }
            // 同時に始まったとき。絵を押したほう（manual）だけが、いまのブーストを置きかえる。
            const isLater = Date.now() + remainingMs > this._boostEndsAt + SIGNAL_MIN_REMAINING_MS;
            if (kind === 'auto' || !isLater || this._seenBoostIds.has(id)) {
                this._seenBoostIds.add(id);
                return;
            }
        } else if (this._seenBoostIds.has(id) || (this._boostState === 'resting' && kind === 'auto')) {
            return;
        }
        this._startBoosting(id, remainingMs);
    },

    /**
     * ブースト中は前の返事を待たずに送るので、届く順番が入れかわることがある。同じ名前のメッセージは
     * まとめ送りでも最後のものだけを残すので、新しいもののあとに届いた古いものは流さない。
     * 入り直した人は連番が 1 に戻るので、時刻と連番の両方が古いときだけ「古い」とする。
     * @param {object} event - A received event.
     * @returns {boolean} Whether a newer one of the same name has been received.
     * @private
     */
    _isPassedMessage(event) {
        if (!event.orderKey) return false;
        const key = JSON.stringify([event.firedByNodeId, event.name]);
        const last = this._playedOrderKeys.get(key);
        if (last) {
            const [time, seq] = event.orderKey.split('-');
            const [lastTime, lastSeq] = last.split('-');
            if (time <= lastTime && seq < lastSeq) return true;
        }
        remember(this._playedOrderKeys, key, event.orderKey);
        return false;
    },

    // ---- 送りたかった回数・自動で入る ---------------------------------------

    /**
     * Note that the project wants to send a value, before anything is merged or
     * dropped. The same value as the last time does not count.
     * @param {string} type - 'data' or 'event'.
     * @param {string} name - Variable or message name.
     * @param {string} value - Value.
     * @param {boolean} counts - false: only remember the value.
     */
    _noteWantedSend(type, name, value, counts = true) {
        const key = `${type}:${name}`;
        if (this._wantedValues.has(key) && this._wantedValues.get(key) === value) return;
        remember(this._wantedValues, key, value);
        if (counts) this._wantedInFrame = true;
    },

    /**
     * @returns {Array<number>} How many times the project wanted to send in each of the last 10 seconds (oldest first).
     */
    getWantedSendCounts() {
        return this._wantedSeconds.slice(0, -1).map(({ count }) => count);
    },

    /** Every frame: count, watch the input, and enter by itself. */
    _boostTick() {
        const now = Date.now();
        this._watchInput(now);
        if (!this.groupId) return;
        // スリープのあとなどでタイマーが遅れても、必ず終わる
        if (this.isBoosting() && now >= this._boostEndsAt) this._endBoost();

        const second = Math.floor(now / 1000);
        const seconds = this._wantedSeconds;
        let current = seconds[seconds.length - 1];
        const isNewSecond = !current || current.second !== second;
        if (isNewSecond) {
            current = { second, count: 0 };
            seconds.push(current);
            if (seconds.length > BUSY_WINDOW_SECONDS + 1) seconds.shift();
        }
        // 同じフレームの中の変更は、いくつあっても 1 回の通信で足りる
        if (this._wantedInFrame) current.count++;
        this._wantedInFrame = false;

        if (isNewSecond && this._shouldEnterBoost(now, second)) this._startOwnBoost('auto');
    },

    _shouldEnterBoost(now, second) {
        if (this._boostState !== 'idle') return false;
        if (!this._boostContext.inAssignment || !this._boostContext.fullScreen) return false;
        if (this._lastInputAt === null || now - this._lastInputAt > INPUT_TIMEOUT_MS) return false;
        const busy = this._wantedSeconds.filter(
            (item) => item.count >= BUSY_COUNT && item.second < second && item.second >= second - BUSY_WINDOW_SECONDS,
        );
        return busy.length >= BUSY_MIN_SECONDS;
    },

    /**
     * マウスとタッチにはイベントが無いので、フレームごとに前と比べる（upstream のファイルを変えない）。
     * @param {number} now - Current time.
     * @private
     */
    _watchInput(now) {
        const mouse = this.runtime.ioDevices && this.runtime.ioDevices.mouse;
        if (!mouse) return;
        const last = this._inputSnapshot;
        if (last && last.x === mouse._clientX && last.y === mouse._clientY && last.down === mouse._isDown) return;
        this._inputSnapshot = { x: mouse._clientX, y: mouse._clientY, down: mouse._isDown };
        if (last) this._lastInputAt = now;
    },

    // ---- メッセージの送り ---------------------------------------------------

    _noteSentEvents(events) {
        events.forEach((event) => remember(this._sentEventPayloads, event.eventName, event.payload));
        this._lastEventSendAt = Date.now();
    },

    /**
     * One tick (0.2 seconds) of the batch sending while boosting. When nothing in
     * the queue has changed since it was sent last, it waits for the normal interval.
     */
    async _processBoostedEvents() {
        if (this._boostEventsInFlight >= BOOST_MAX_IN_FLIGHT) return;
        const hasSignal = this._isBoostSignalDue();
        if (this.eventQueue.length === 0 && !hasSignal) return;

        const hasChange = this.eventQueue.some(
            ({ eventName, payload }) => this._sentEventPayloads.get(eventName) !== payload,
        );
        // タイマーの揺れで 1 回分遅れないよう、間隔の半分の余裕を見る
        const waited = Date.now() - this._lastEventSendAt + this._eventIntervalMs() / 2;
        if (!hasChange && !hasSignal && waited < this.eventBatchInterval) return;

        const events = this.eventQueue.splice(0);
        this._noteSentEvents(events);
        if (hasSignal) events.push(this._createBoostSignalEvent());

        this._boostEventsInFlight++;
        try {
            const sent = await this.fireEventsBatch(events);
            if (!sent && hasSignal) this._retryBoostSignal();
        } finally {
            this._boostEventsInFlight--;
        }
    },

    // ---- 変数の送り（追いこし） ----------------------------------------------

    _isLastStarted({ key, value }) {
        const started = this._startedData.get(key);
        return !!started && started.value === value;
    },

    /**
     * Is the value already on the server (or on its way as the last write)?
     * @param {{key: string, value: string}} item - Variable.
     * @returns {boolean} true when it need not be sent.
     * @private
     */
    _isDataOnServer(item) {
        const started = this._startedData.get(item.key);
        const answered = this._answeredData.get(item.key);
        // 返事を待っている書きこみがあれば、それがサーバーの値になる
        if (this.isBoosting() && started && started.pending && !(answered && answered.seq >= started.seq)) {
            return started.value === item.value;
        }
        return this.lastSentData[item.key] === item.value;
    },

    _noteDataStarted(items) {
        const seq = ++this._dataWriteSeq;
        items.forEach(({ key, value }) => remember(this._startedData, key, { seq, value, pending: true }));
        return seq;
    },

    _noteDataFailed(items, seq) {
        items.forEach(({ key }) => {
            const started = this._startedData.get(key);
            if (started && started.seq === seq) started.pending = false;
        });
    },

    /**
     * Take an answer of REPORT_DATA. The answers (and the writes on the server)
     * may come in another order than they were sent.
     * @param {Array} items - The variables of the write.
     * @param {number} seq - Number of the write.
     * @param {object} result - The answer.
     * @returns {Array} The variables for which this is the newest answered write.
     * @private
     */
    _noteDataAnswered(items, seq, result) {
        const time = new Date(result?.data?.reportDataByNode?.nodeStatus?.timestamp).getTime();
        const newest = [];
        const passed = [];
        items.forEach((item) => {
            const answered = this._answeredData.get(item.key);
            const isNewest = !answered || answered.seq < seq;
            if (isNewest) newest.push(item);
            // 先に送ったほうがあとに書かれていたら、サーバーには古い値が残っている
            const older = isNewest ? answered && answered.time : time;
            const newer = isNewest ? time : answered.time;
            if (this._boostUsed && answered && newer - older < SAME_TIME_MS) passed.push(item.key);
            remember(this._answeredData, item.key, {
                seq: isNewest ? seq : answered.seq,
                time: answered && answered.time > time ? answered.time : time,
            });
        });
        this._resendPassedData(passed);
        return newest;
    },

    _resendPassedData(keys) {
        const items = keys
            .filter((key) => {
                // もっと新しい書きこみの返事を待っていれば、その返事で確かめる
                const started = this._startedData.get(key);
                return !!started && started.seq <= this._answeredData.get(key).seq;
            })
            .map((key) => ({ key, value: this._startedData.get(key).value, force: true, resend: true }))
            .filter(({ key, value }) => {
                // もっと新しい値が待っていれば、それが送られる
                if (this.latestQueuedData[key] !== value) return false;
                // ほかの人があとから書いていれば、送り直すとその値に勝ってしまう
                const { time } = this._answeredData.get(key);
                return !Object.keys(this.remoteData).some(
                    (nodeId) =>
                        nodeId !== this.meshId &&
                        this.remoteData[nodeId][key] &&
                        this.remoteData[nodeId][key].timestamp > time,
                );
            });
        if (items.length === 0) return;
        debug(() => `Mesh V2: Sending again, an older write was kept: ${JSON.stringify(items)}`);
        this._queueData(items);
    },

    // ---- ポーリング ---------------------------------------------------------

    /**
     * The place to go back to while boosting. Go back a little and drop the ones
     * already read: the server keeps the events by second and by the sender's
     * clock, so events can appear before the last one we read.
     * @returns {string} A place at or before lastFetchTime.
     * @private
     */
    _rewoundPollPosition() {
        const last = this.lastFetchTime;
        const match = /^EVENT#(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\+00:00|Z)#/.exec(last);
        if (!match) return last;
        const rewound = new Date(Date.parse(`${match[1]}Z`) - POLL_REWIND_MS).toISOString().slice(0, 19);
        // ブーストの前に読んだものは「読んだ」と覚えていないので、そこより前には戻らない
        const floor = pollKey(this._pollFloor);
        return `EVENT#${rewound}` > floor ? `EVENT#${rewound}` : floor;
    },

    /**
     * @returns {string} `since` of pollGroupData.
     * @private
     */
    _pollSince() {
        // 1 回の上限まで返ってきたら、戻らずに先へ進む（同じ所を読み続けない）
        return this.isBoosting() && !this._pollWasFull ? this._rewoundPollPosition() : this.lastFetchTime;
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
        const last = events.length > 0 && events[events.length - 1].cursor;
        if (last && last > pollKey(this.lastFetchTime)) this.lastFetchTime = last;
        // もう戻らない所のものは忘れる
        const since = pollKey(this._rewoundPollPosition());
        this._polledCursors.forEach((cursor) => {
            if (cursor <= since) this._polledCursors.delete(cursor);
        });
        return fresh;
    },
};

module.exports = {
    BOOST_CHANGED_EVENT,
    BOOST_MAX_IN_FLIGHT,
    BOOST_SIGNAL_NAME,
    BoostMixin,
};
