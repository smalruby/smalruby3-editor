const { v4: uuidv4 } = require('uuid');
const log = require('../../util/log');
const { validateDomain } = require('./utils');

const ONE_TIME_CHANGED_EVENT = 'MESH_V2_ONE_TIME_CHANGED';
// 台数を見直す間隔。サーバーに聞くのは、はじめの 3 分で相手がまだいないあいだだけ 5 秒ごと、あとは 30 秒ごと
const COUNT_INTERVAL_MS = 5000;
const WAITING_MS = 3 * 60 * 1000;
const NODE_LIST_INTERVAL_MS = 30000;
// ホストの端末の時計が少し進んでいると、期限の解散が早めに届く
const TIME_LIMIT_MARGIN_MS = 60 * 1000;
// 前のふつうの接続が、やめたあとにできたとき、それを抜ける理由
const LEFT_BEHIND = 'leftBehind';

/**
 * 1 回の接続だけ、別のドメインで、席番号を外してつなぐ (#6022)。
 * 使い方と決まりは docs/mesh-v2/one-time-connection.md。ドメインの出し入れは one-time-domain.js。
 */
class OneTimeConnection {
    /**
     * @param {object} blocks - Scratch3MeshV2Blocks.
     */
    constructor(blocks) {
        this.blocks = blocks;
        // いまの接続（つなぐ途中を含む）。無ければ null
        this.attempt = null;
        this.endReason = null;
        this.deviceCount = 0;
        this.countTimer = null;
    }

    isActive() {
        return !!this.attempt;
    }

    /**
     * @returns {{state: string, isHost: boolean, deviceCount: ?number, expiresAt: ?string, endReason: ?string}}
     *   state is 'idle', 'connecting' or 'connected'. deviceCount counts this device too, and is null on
     *   the joining side. endReason tells how the last connection ended: 'user', 'timeLimit', 'peerLeft' or 'network'.
     */
    getStatus() {
        const { attempt } = this;
        const connected = !!attempt && attempt.state === 'connected';
        return {
            state: attempt ? attempt.state : 'idle',
            isHost: !!attempt && attempt.isHost,
            deviceCount: connected && !attempt.isHost ? null : this.deviceCount,
            expiresAt: connected ? this.blocks.meshService.expiresAt : null,
            endReason: this.endReason,
        };
    }

    /**
     * @param {boolean} isHost - create a group, or join the group of the domain.
     * @param {string} domain - domain for this connection only.
     * @returns {Promise<{result: string, errorType: ?string}>} never rejects. result is 'connected',
     *   'noGroup' (not created yet), 'failed', 'cancelled' (disconnect() was called) or 'busy'.
     */
    start(isHost, domain) {
        const { blocks } = this;
        const service = blocks.meshService;
        if (!service || !validateDomain(domain)) return Promise.resolve({ result: 'failed', errorType: null });
        if (this.attempt || service.groupId || ['connecting', 'connected'].includes(blocks.connectionState)) {
            return Promise.resolve({ result: 'busy', errorType: null });
        }
        const attempt = { isHost, domain, state: 'connecting', cancelled: false };
        const done = new Promise((resolve) => {
            attempt.settle = (result, errorType = null) => resolve({ result, errorType });
        });
        this.attempt = attempt;
        this.endReason = null;
        this._run(attempt);
        this._emitChanged();
        return done;
    }

    /**
     * @param {object} attempt - the connection to make.
     * @private
     */
    async _run(attempt) {
        const { blocks } = this;
        const service = blocks.meshService;
        const given = () => this.attempt !== attempt;
        try {
            await this._leaveLateConnection();
            if (given()) return;
            const group = attempt.isHost ? null : await this._findGroup(attempt.domain);
            if (given()) return;
            if (!attempt.isHost && !group) {
                this._finish(null);
                attempt.settle('noGroup');
                this._emitChanged();
                return;
            }

            blocks.setOpcodeFunctionHOC();
            blocks.setVariableFunctionHOC();
            blocks.setConnectionState('connecting');
            if (attempt.isHost) {
                // サーバーは同じホスト・同じドメインに、解散の途中のグループを返すことがあるので、毎回ちがう id にする
                const nodeId = uuidv4().replaceAll('-', '');
                await service.createGroup(nodeId, { domain: attempt.domain, nodeId });
            } else {
                // つなぎ直したときに 2 台と数えないよう、入る側は同じ id を使う
                const oneTime = { domain: attempt.domain, nodeId: blocks.nodeId };
                await service.joinGroup(group.id, attempt.domain, group.name, group.hostId || null, oneTime);
            }
            if (given()) return;
            this._connected(attempt);
        } catch (error) {
            if (given()) return;
            log.error(`Mesh V2: One-time connection failed: ${error}`);
            const errorType = service.isNetworkFilterError(error) ? 'networkFilter' : null;
            this._finish(null);
            if (blocks.connectionState === 'connecting') blocks.setConnectionState('error', errorType);
            attempt.settle('failed', errorType);
            this._emitChanged();
        }
    }

    /**
     * @param {object} attempt - the connection just made.
     * @private
     */
    _connected(attempt) {
        attempt.state = 'connected';
        attempt.connectedAt = Date.now();
        if (attempt.isHost) {
            this.deviceCount = 1;
            this.countTimer = setInterval(() => this.updateDeviceCount(), COUNT_INTERVAL_MS);
        }
        this.blocks.setConnectionState('connected');
        attempt.settle('connected');
        this._emitChanged();
    }

    /**
     * A normal connection given up before its answer arrived still makes its group. Wait for
     * it and leave it, or it would replace this connection.
     * @private
     */
    async _leaveLateConnection() {
        const { blocks } = this;
        const pending = blocks.pendingConnect;
        if (!pending) return;
        blocks.connectSeq++;
        await pending;
        // 待つあいだに、もう一度ふつうにつないだなら、そのグループは残す
        const reconnected = blocks.pendingConnect && blocks.pendingConnect !== pending;
        if (!reconnected && blocks.connectionState !== 'connected' && blocks.meshService.groupId) {
            blocks.meshService.leaveGroup(LEFT_BEHIND);
        }
    }

    /**
     * @param {string} domain - the one-time domain.
     * @returns {Promise<?object>} the newest live group, or null.
     * @private
     */
    async _findGroup(domain) {
        const expiry = (group) => (group.expiresAt ? new Date(group.expiresAt).getTime() : Infinity);
        const groups = await this.blocks.meshService.listGroups(domain);
        // ホストが読み直したあとは、前のグループもしばらく残る。期限がいちばん先のものが新しい
        return groups
            .filter((group) => expiry(group) > Date.now())
            .reduce((newest, group) => (!newest || expiry(group) > expiry(newest) ? group : newest), null);
    }

    /**
     * Disconnect by the user, also in the middle of connecting.
     */
    cancel() {
        const { attempt, blocks } = this;
        const service = blocks.meshService;
        attempt.cancelled = true;
        blocks.isExplicitDisconnect = true;
        if (service.isOneTime() && service.groupId) {
            service.leaveGroup('user'); // onServiceDisconnected が続きをする
            return;
        }
        if (service.isOneTime()) service.cleanup();
        this._finish(null);
        attempt.settle('cancelled');
        if (blocks.connectionState === 'connecting') blocks.setConnectionState('disconnected');
        this._emitChanged();
    }

    /**
     * Called by the service after it left the group, with the domain already restored.
     * @param {string} reason - reason of cleanupAndDisconnect.
     * @param {?string} expiresAt - time limit of the group.
     * @param {function()} setState - sets the connection state (emits the usual events).
     */
    onServiceDisconnected(reason, expiresAt, setState) {
        if (reason === LEFT_BEHIND) return;
        const { attempt } = this;
        if (!attempt) {
            setState();
            return;
        }
        this._finish(attempt.state === 'connected' ? this._endReasonOf(attempt, reason, expiresAt) : null);
        setState();
        attempt.settle(attempt.cancelled ? 'cancelled' : 'failed');
        this._emitChanged();
    }

    /**
     * @param {object} attempt - the connection that ended.
     * @param {string} reason - reason of cleanupAndDisconnect.
     * @param {?string} expiresAt - time limit of the group.
     * @returns {string} 'user', 'timeLimit', 'peerLeft' or 'network'.
     * @private
     */
    _endReasonOf(attempt, reason, expiresAt) {
        if (reason === 'user' || reason === 'timeLimit') return reason;
        if (!['dissolved', 'GroupNotFound', 'expired'].includes(reason)) return 'network';
        if (expiresAt && new Date(expiresAt).getTime() - Date.now() <= TIME_LIMIT_MARGIN_MS) return 'timeLimit';
        // ホストが自分のグループを失うのは、合図がしばらく届かなかったとき
        return attempt.isHost ? 'network' : 'peerLeft';
    }

    /**
     * @param {?string} endReason - why a connection ended, or null when it was not connected.
     * @private
     */
    _finish(endReason) {
        this.attempt = null;
        this.endReason = endReason;
        this.deviceCount = 0;
        clearInterval(this.countTimer);
        this.countTimer = null;
        this.blocks.applyClassroomSeatToMeshId();
    }

    /**
     * Count the connected devices (the host only). Devices that sent a variable are known without
     * asking; the others, and those that left, are known from the node list of the server.
     * @param {number} [now] - current time in ms.
     * @returns {Promise<void>} resolves when counted.
     */
    async updateDeviceCount(now = Date.now()) {
        const { attempt, blocks } = this;
        if (!attempt || attempt.state !== 'connected' || !attempt.isHost) return;
        const waiting = this.deviceCount <= 1 && now - attempt.connectedAt < WAITING_MS;
        await blocks.meshService.refreshGroupNodes(now, waiting ? COUNT_INTERVAL_MS : NODE_LIST_INTERVAL_MS);
        if (this.attempt !== attempt) return;
        const { nodeCount } = blocks.getStatusSnapshot();
        if (nodeCount === this.deviceCount) return;
        this.deviceCount = nodeCount;
        this._emitChanged();
    }

    /** @private */
    _emitChanged() {
        this.blocks.runtime.emit(ONE_TIME_CHANGED_EVENT);
    }
}

module.exports = { OneTimeConnection, ONE_TIME_CHANGED_EVENT };
