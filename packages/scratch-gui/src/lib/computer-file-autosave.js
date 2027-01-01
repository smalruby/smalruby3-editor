// パソコンのファイルへの自動保存（#3388・#3512）。
//   - 変更が止まってから 30 秒で上書きする。タブが隠れたときも上書きする（B8）。
//   - 待ちを始めたときの世代を覚え、作品が差しかわったら書かない（B1）。
//   - 作品を読み込んでいるあいだは書かない（VM の中身がそのファイルの作品とは限らない・#5854）。
//   - 自動保存を止めた理由（problem: 許可・競合・ファイルが無い・失敗）があるあいだは書かない（B9・C2）。
//     「直ちに保存」で書けたら外れ、また自動保存する。
//   - 止めたときは 1 回だけ知らせる（conflict・missing・error）。許可が無い・Ruby に誤りがある（F2）ときは黙って見送る。
//   - 書く中身を作る（Ruby をブロックへ変える）のと書くのは save（呼ぶ側）が行う。決まりの正は docs/computer-file/README.md。
import log from './log';

const AUTO_SAVE_DELAY_MS = 30 * 1000;

// 止まったことを知らせる理由
const NOTIFY_REASONS = ['conflict', 'missing', 'error'];

class ComputerFileAutoSaver {
    /**
     * @param {object} options - 自動保存のしかた。
     * @param {object} options.controller - 保存先のコントローラー（lib/save-target.js）。
     * @param {Function} options.save - ({generation}) で保存し、SaveResult を返す（Promise）。
     * @param {Function} options.notify - (reason) で、自動保存が止まったことを知らせる。
     * @param {number} [options.delayMs] - 変更が止まってから書くまでの時間。
     * @param {object} [options.doc] - document の代わり（テスト用）。
     */
    constructor({ controller, save, notify, delayMs = AUTO_SAVE_DELAY_MS, doc }) {
        this.controller = controller;
        this.save = save;
        this.notify = notify;
        this.delayMs = delayMs;
        this.doc = doc || (typeof document === 'undefined' ? null : document);
        this.timer = null;
        this.removeChangeListener = null;
        this.handleChange = this.handleChange.bind(this);
        this.handleVisibilityChange = this.handleVisibilityChange.bind(this);
    }

    start() {
        if (this.removeChangeListener) return;
        this.removeChangeListener = this.controller.addChangeListener(this.handleChange);
        if (this.doc) this.doc.addEventListener('visibilitychange', this.handleVisibilityChange);
    }

    stop() {
        this.clearTimer();
        if (this.removeChangeListener) this.removeChangeListener();
        this.removeChangeListener = null;
        if (this.doc) this.doc.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }

    clearTimer() {
        if (this.timer !== null) clearTimeout(this.timer);
        this.timer = null;
    }

    /**
     * 作品が変わった: 待ちを始めなおす（変更が止まってから 30 秒）。
     */
    handleChange() {
        this.clearTimer();
        if (!this.controller.hasComputerFile()) return;
        const generation = this.controller.generation;
        this.timer = setTimeout(() => {
            this.timer = null;
            this.run(generation);
        }, this.delayMs);
    }

    /**
     * タブが隠れた: 待たずに書く（B8）。
     */
    handleVisibilityChange() {
        if (!this.doc || this.doc.visibilityState !== 'hidden') return;
        this.clearTimer();
        this.run(this.controller.generation);
    }

    /**
     * 書けるときだけ書く。
     * @param {number} generation - 書くと決めたときの世代。
     * @returns {Promise<?object>} 保存の結果（書かなかったときは null）。
     */
    async run(generation) {
        const controller = this.controller;
        if (generation !== controller.generation || controller.isLoadingProject()) return null;
        if (!controller.hasComputerFile() || controller.problem() || controller.dirtyCount() === 0) return null;
        let result;
        try {
            result = await this.save({ generation });
        } catch (error) {
            log.warn('[ComputerFileAutoSaver] autosave failed:', error);
            result = { written: false, reason: 'error', error };
        }
        if (result && !result.written && NOTIFY_REASONS.includes(result.reason)) this.notify(result.reason);
        return result;
    }
}

export { AUTO_SAVE_DELAY_MS, ComputerFileAutoSaver };
