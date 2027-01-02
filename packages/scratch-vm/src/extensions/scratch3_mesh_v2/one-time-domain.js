const log = require('../../util/log');
const { LEAVE_GROUP, DISSOLVE_GROUP, RECORD_EVENTS } = require('./gql-operations');

// ポーリングの端末には解散が届かず、次の合図（最長 2 分）まで気づかない。ホストは解散の前に、この名前のイベントを 1 件書く
const GOODBYE_EVENT_NAME = '__smalruby_mesh_goodbye__';

/**
 * 1 回の接続だけに効くドメイン (#6022)。QR コードで開いた端末とだけつなぐときに使う。
 *
 * `this.domain` と `this.meshId` は、送る・読む通信の全部が見る「いまの接続の値」。この接続のあいだだけ
 * 使い捨ての値に替え、元の値は `_home` に分けて持つ。localStorage は読みも書きもしない。
 *
 * 元に戻すのは cleanup() の中だけ。どの切れ方も cleanup() を通り、leaveGroup は先に値を写してから
 * cleanup() を呼ぶので、解散・抜ける通信は使い捨てのドメインあてのままになる。
 *
 * Mixed into MeshV2Service.prototype.
 */
const OneTimeDomainMixin = {
    /**
     * @returns {boolean} true while a one-time domain is in use.
     */
    isOneTime() {
        return !!this._home;
    },

    /**
     * @param {{domain: string, nodeId: string}} oneTime - values for this connection only.
     * @private
     */
    _beginOneTime({ domain, nodeId }) {
        // 「名前でさがす」で別のドメインのグループに入ったあとは、抜けても this.domain がそのドメインのまま残る。
        // クラスのドメイン（拡張が覚えている値）があれば、そちらに戻す
        this._home = { domain: this.blocks.domain || this.domain, meshId: this.meshId };
        this.domain = domain;
        this.meshId = nodeId;
    },

    /** @private */
    _endOneTime() {
        if (!this._home) return;
        this.domain = this._home.domain;
        this.meshId = this._home.meshId;
        this._home = null;
    },

    /**
     * @returns {?string} the domain of this device, not the one-time one.
     */
    getHomeDomain() {
        return this._home ? this._home.domain : this.domain;
    },

    /**
     * Change the domain of this device. A one-time connection goes on with its own domain.
     * @param {?string} domain - the new domain.
     */
    setHomeDomain(domain) {
        if (this._home) {
            this._home.domain = domain;
        } else {
            this.domain = domain;
        }
    },

    /**
     * Stop a one-time create/join that was given up while waiting for an answer.
     * @param {number} connectionSeq - Generation number of this create/join.
     * @private
     */
    _ensureCurrentConnection(connectionSeq) {
        if (this._connectionSeq !== connectionSeq) {
            throw new Error('Mesh V2: The one-time connection was given up');
        }
    },

    /**
     * The one-time create/join failed: leave what was made and restore the domain.
     * @param {number} connectionSeq - Generation number of this create/join.
     * @private
     */
    _giveUpOneTime(connectionSeq) {
        if (this._connectionSeq !== connectionSeq) return;
        if (this.groupId) {
            this.leaveGroup('connectFailed');
        } else {
            this.cleanup();
        }
    },

    /**
     * Make the request that tells the polling devices that the host leaves. Call it before cleanup().
     * @returns {?object} the mutation, or null when it is not needed.
     * @private
     */
    _goodbyeRequest() {
        if (!this.isOneTime() || !this.isHost || this.useWebSocket) return null;
        const firedAt = new Date();
        const event = {
            eventName: GOODBYE_EVENT_NAME,
            payload: '',
            firedAt: firedAt.toISOString(),
            orderKey: this._generateOrderKey(firedAt),
        };
        const { groupId, domain, meshId } = this;
        return { mutation: RECORD_EVENTS, variables: { groupId, domain, nodeId: meshId, events: [event] } };
    },

    /**
     * @param {Array<object>} events - events read by polling.
     * @returns {boolean} true when the host told that it leaves.
     * @private
     */
    _hasGoodbye(events) {
        return (
            this.isOneTime() &&
            events.some(
                ({ name, firedByNodeId }) => name === GOODBYE_EVENT_NAME && firedByNodeId === this.groupHostId,
            )
        );
    },

    /**
     * The server made the group (or the node) after the user had given up: take it back,
     * without touching the current connection.
     * @param {{domain: string, nodeId: string}} oneTime - values of the connection given up.
     * @param {string} groupId - group id.
     * @param {boolean} isHost - whether the group was created by this node.
     * @private
     */
    _takeBackLateOneTime({ domain, nodeId }, groupId, isHost) {
        // 同じドメインにつなぎ直したあとなら、いまの自分を抜けさせてしまうので送らない。残りはサーバーの期限で消える
        if (!isHost && this._home && this.domain === domain) return;
        this.costTracking.mutationCount++;
        this.costTracking.leaveCount++;
        const request = isHost
            ? { mutation: DISSOLVE_GROUP, variables: { groupId, domain, hostId: nodeId } }
            : { mutation: LEAVE_GROUP, variables: { groupId, domain, nodeId } };
        this.client.mutate(request).catch((error) => {
            log.error(`Mesh V2: Error during leave/dissolve (late): ${error}`);
        });
    },
};

module.exports = { OneTimeDomainMixin, GOODBYE_EVENT_NAME };
