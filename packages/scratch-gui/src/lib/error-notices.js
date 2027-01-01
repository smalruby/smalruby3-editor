// 同じエラーのお知らせを、直るまでくり返し出さないしくみ（#5953）。
//   - 授業中に、自動でくり返すもの（自動保存・つなぎ直しなど）が失敗するたびに、同じお知らせが出て生徒が困らないようにする。
//   - 使う側は「失敗した」（failed）と「直った」（recovered）を伝えるだけ。出すかどうかはここが決める。
//   - お知らせを出すのは、いまあるアラート（reducers/alerts.js）。ここは「知らせた・まだ直っていない」だけを覚える。
//     お知らせを閉じても忘れない。localStorage などには残さない。
//   - 使い方の決まりは docs/design-system/components/alerts.md の「同じエラーは、直るまで 1 回だけ」。

class ErrorNotices {
    constructor() {
        this.scope = null;
        // 知らせて、まだ直っていないエラーのアラートの id
        this.told = new Set();
    }

    /**
     * 失敗した。同じエラーをもう知らせていて、まだ直っていなければ、お知らせを出さない。
     * @param {string} alertId - アラートの id（lib/alerts/index.jsx）。id が違えば、違う種類のエラーとして知らせる。
     * @param {object} options - 失敗したもの。
     * @param {Function} options.show - (alertId) でお知らせを出す。
     * @param {?string} [options.scope] - 何についての失敗か（作品と保存先など）。前と違えば、覚えたことを忘れる。
     * @param {boolean} [options.byUser] - 人が自分で押した操作の失敗。毎回知らせる（押したのに何も出ないと、できたと思うため）。
     */
    failed(alertId, { show, scope = null, byUser = false }) {
        if (scope !== this.scope) {
            this.scope = scope;
            this.told.clear();
        }
        const isTold = this.told.has(alertId);
        this.told.add(alertId);
        if (byUser || !isTold) show(alertId);
    }

    /**
     * 直った（うまくいった）。次に失敗したら、また 1 回知らせる。
     * @param {object} [options] - 直ったもの。
     * @param {?string} [options.scope] - failed に渡すものと同じ。いま覚えているものと違えば、何もしない（遅れて届いた、前の作品の結果）。
     *   渡さなければ、全部忘れる（どの成功でも、出ているお知らせを閉じるとき。閉じたのに覚えたままだと、次の失敗が伝わらない）。
     */
    recovered({ scope = this.scope } = {}) {
        if (scope === this.scope) this.told.clear();
    }
}

export { ErrorNotices };
