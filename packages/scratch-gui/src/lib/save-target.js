// 保存先（save target）のコントローラー（#3388・#3510）。
//   - VM 1 つにつき 1 つ。ファイルのつながり（FileSystemFileHandle）・世代・読み込みの番号札・変更の数・書きこみの列を持つ。
//     handle は直列化できないので redux に入れない。redux（reducers/save-target.js）には写しだけを置く。
//   - VM の PROJECT_LOADED のたびに保存先を外し（Google ドライブのつながりも外す）、世代を 1 つ進める。
//     つなぐのは、読み込みを始めた側が前もって名乗った（claimLoad）ときだけ。名乗らない読み込みは none のまま（安全側）。
//   - 書きこみは 1 本ずつ。始めたときと世代が違えば書かない。保存中に編集されたら「変更あり」を残す。
//   - 自動保存（#3512）のために、書く前にファイルの更新時刻を比べ（ほかのタブ・アプリが変えていたら書かない）、
//     自動保存では許可を確かめ、人が押した保存では許可が無ければ書く前に聞く（#3657）。
//     止めた理由（problem）は redux に写し、「直ちに保存」で書けたら外す。
//   - 読み込みの直後は、人の入力（押す・キー・落とす）が来るまで（長くても SETTLE_AFTER_LOAD_MS）変更を数えない（#3521）。
//     scratch-blocks が開いた作品のブロックのコメントを描くときに、人の操作なしで PROJECT_CHANGED を出すため。
//   - 作品を読み込んでいるあいだ（beginLoading から終わりまで）は、どの保存も書かない（#5854）。VM は読み込みの始めに空になるが、
//     世代が進むのは読み込みの終わりなので、世代を比べるだけでは、空の作品を前のファイルに書いてしまう。
//   - 決まりの正は docs/computer-file/README.md の「保存先（save target）の決まり」と「受け入れのパターン」。
import { clearGoogleDriveFile, setGoogleDriveFile } from '../reducers/google-drive-file';
import { setProjectUnchanged } from '../reducers/project-changed';
import { getIsShowingProject } from '../reducers/project-state';
import {
    connectComputerSaveTarget,
    disconnectSaveTarget,
    getSaveTarget,
    SAVE_PROBLEM_CONFLICT,
    SAVE_PROBLEM_FAILED,
    SAVE_PROBLEM_MISSING,
    SAVE_PROBLEM_PERMISSION,
    SAVE_STATUS_ERROR,
    SAVE_STATUS_IDLE,
    SAVE_STATUS_SAVING,
    SAVE_TARGET_COMPUTER,
    SAVE_TARGET_GOOGLE_DRIVE,
    saveTargetProjectLoaded,
    setSaveTargetDirtyCount,
    setSaveTargetProblem,
    setSaveTargetStatus,
} from '../reducers/save-target';
import { checkWritePermission, requestWritePermission } from './computer-file';

const controllers = new WeakMap();

// 読み込みの直後に変更を数えない時間の上限（#3521）。scratch-blocks の描きなおし（block_comment_collapse・
// block_comment_move）は、手元で読み込みの約 0.1〜0.2 秒あとに出る。遅い PC でも入るよう長めにとり、
// 人の入力が来たらすぐやめる（人の編集は入力のあとに来るので落とさない）
const SETTLE_AFTER_LOAD_MS = 2000;
// 人の入力。これが来たら、読み込みの直後の待ちをやめる
const USER_INPUT_EVENTS = ['pointerdown', 'keydown', 'drop'];

/**
 * 人の入力を聞く相手（ブラウザでは window）。
 * @returns {?object} addEventListener を持つもの。無ければ null。
 */
const getInputTarget = () =>
    typeof window !== 'undefined' && typeof window.addEventListener === 'function' ? window : null;

/**
 * 書かなかった・書いたの結果。
 * @typedef {object} SaveResult
 * @property {boolean} written - ファイルに書いたか。
 * @property {boolean} [clean] - 書き終えたとき、保存中の編集が無かったか。
 * @property {string} [reason] - 書かなかった理由（no-target / stale / loading / error / conflict / missing / permission）。
 * @property {Error} [error] - 失敗したときのエラー。
 */

class SaveTargetController {
    /**
     * @param {object} vm - VM。
     * @param {object} store - redux の store（dispatch と getState）。
     */
    constructor(vm, store) {
        this.vm = vm;
        this.store = store;
        this.attached = false;
        this.dispatch = store.dispatch;
        this.getState = store.getState;
        this.generation = getSaveTarget(this.getState()).generation;
        this.handle = null;
        // 開いたファイルへの書きこみの許可（granted・denied・prompt）。自動保存（#3512）が見る
        this.writePermission = null;
        // ファイルの更新時刻（最後に読んだ・書いたとき）。書く前に比べて、ほかで変わっていたら書かない（B5・B6）
        this.lastModified = null;
        this.changeListeners = new Set();
        this.lastRubyCode = null;
        this.unsubscribeStore = null;
        this.latestTicket = null;
        this.ticketSeq = 0;
        // 変更の数は増えるだけ。書き終えた時点の数を savedChangeCount に覚え、差を「変更あり」の数にする
        this.changeCount = 0;
        this.savedChangeCount = 0;
        this.writing = null;
        this.queued = null;
        this.queuedPromise = null;
        // 読み込みの直後の待ちが終わる時刻（Date.now）。0 なら待っていない
        this.settleUntil = 0;
        this.inputTarget = null;
        // 読み込みに失敗して、前の作品を読み直しているあいだ true
        this.reloadingPrevious = false;
        // いま動いている読み込みの数（重なることがある）
        this.loadings = 0;
        this.handleProjectLoaded = this.handleProjectLoaded.bind(this);
        this.handleProjectChanged = this.handleProjectChanged.bind(this);
        this.handleStoreChange = this.handleStoreChange.bind(this);
        this.handleUserInput = this.handleUserInput.bind(this);
    }

    attach() {
        if (this.attached) return;
        this.attached = true;
        if (this.vm.runtime) this.vm.runtime.on('PROJECT_LOADED', this.handleProjectLoaded);
        if (typeof this.vm.on === 'function') this.vm.on('PROJECT_CHANGED', this.handleProjectChanged);
        this.inputTarget = getInputTarget();
        if (this.inputTarget) {
            USER_INPUT_EVENTS.forEach((type) => this.inputTarget.addEventListener(type, this.handleUserInput, true));
        }
        if (typeof this.store.subscribe === 'function') {
            const rubyCode = this.getState().scratchGui.rubyCode;
            this.lastRubyCode = rubyCode ? rubyCode.code : null;
            this.unsubscribeStore = this.store.subscribe(this.handleStoreChange);
        }
    }

    detach() {
        if (!this.attached) return;
        this.attached = false;
        if (this.unsubscribeStore) this.unsubscribeStore();
        this.unsubscribeStore = null;
        if (this.vm.runtime) this.vm.runtime.removeListener('PROJECT_LOADED', this.handleProjectLoaded);
        if (typeof this.vm.removeListener === 'function') {
            this.vm.removeListener('PROJECT_CHANGED', this.handleProjectChanged);
        }
        if (this.inputTarget) {
            USER_INPUT_EVENTS.forEach((type) =>
                this.inputTarget.removeEventListener(type, this.handleUserInput, true),
            );
        }
        this.inputTarget = null;
    }

    /**
     * 作品が差しかわった。保存先を外し、世代を進める。
     */
    handleProjectLoaded() {
        this.generation += 1;
        this.handle = null;
        this.writePermission = null;
        this.lastModified = null;
        this.changeCount = 0;
        this.savedChangeCount = 0;
        // 開いた作品を描きなおすあいだの PROJECT_CHANGED は、人の変更ではないので数えない（#3521）
        this.settleUntil = Date.now() + SETTLE_AFTER_LOAD_MS;
        // 名乗った読み込みは、名乗ったあとに出た最初の PROJECT_LOADED の世代を自分のものにする
        const ticket = this.latestTicket;
        if (ticket && ticket.loadedGeneration === null) ticket.loadedGeneration = this.generation;
        const googleDriveFile = this.getState().scratchGui.googleDriveFile;
        if (googleDriveFile && googleDriveFile.isGoogleDriveFile) this.dispatch(clearGoogleDriveFile());
        this.dispatch(saveTargetProjectLoaded(this.generation, { restored: this.reloadingPrevious }));
    }

    /**
     * 人が押した・キーを打った・落とした。読み込みの直後の待ちをやめる（このあとの変更は人の変更として数える）。
     */
    handleUserInput() {
        this.settleUntil = 0;
    }

    /**
     * 読み込みの直後で、まだ人の入力が無いか（#3521）。
     * @returns {boolean} 待っているあいだなら true。
     */
    isSettlingAfterLoad() {
        if (!this.settleUntil) return false;
        if (Date.now() < this.settleUntil) return true;
        this.settleUntil = 0;
        return false;
    }

    /**
     * 作品が変わった（VM の PROJECT_CHANGED）。作品を見せているときだけ数える（読み込みの途中の変化は数えない）。
     * 読み込みの直後に、人の入力より先に来たものも数えない（scratch-blocks の描きなおし・#3521）。
     */
    handleProjectChanged() {
        const projectState = this.getState().scratchGui.projectState;
        if (projectState && !getIsShowingProject(projectState.loadingState)) return;
        if (this.isSettlingAfterLoad()) return;
        this.noteChange();
    }

    /**
     * Ruby タブ・日本語タブで書いた（rubyCode が modified のまま変わった）。VM は PROJECT_CHANGED を出さないので、
     * ここで変更として数える（F1: 自動保存の待ちを始める）。ブロックから作りなおした Ruby は数えない。
     */
    handleStoreChange() {
        const state = this.getState();
        const rubyCode = state.scratchGui.rubyCode;
        if (!rubyCode || rubyCode.code === this.lastRubyCode) return;
        this.lastRubyCode = rubyCode.code;
        if (!rubyCode.modified) return;
        const projectState = state.scratchGui.projectState;
        if (projectState && !getIsShowingProject(projectState.loadingState)) return;
        this.noteChange();
    }

    noteChange() {
        this.changeCount += 1;
        this.dispatch(setSaveTargetDirtyCount(this.dirtyCount()));
        this.notifyChange();
    }

    notifyChange() {
        this.changeListeners.forEach((listener) => listener());
    }

    /**
     * 作品が変わるたびに呼ぶ関数を足す（自動保存の待ち・#3512）。
     * @param {Function} listener - 変わったときに呼ぶ。
     * @returns {Function} 外す関数。
     */
    addChangeListener(listener) {
        this.changeListeners.add(listener);
        return () => this.changeListeners.delete(listener);
    }

    /**
     * 自動保存を止めた理由（止めていなければ null）。
     * @returns {?string} permission / conflict / missing / failed。
     */
    problem() {
        return getSaveTarget(this.getState()).problem || null;
    }

    setProblem(problem) {
        if (this.problem() !== (problem || null)) this.dispatch(setSaveTargetProblem(problem));
    }

    /**
     * まだ書いていない変更の数。
     * @returns {number} 変更の数。
     */
    dirtyCount() {
        return this.changeCount - this.savedChangeCount;
    }

    /**
     * いまの変更の印。ほかの保存（Google ドライブ・#3754）が中身を作る直前に取り、書き終えたら changedSince に渡す。
     * @returns {{generation: number, changeCount: number}} 印。
     */
    changeMark() {
        return { generation: this.generation, changeCount: this.changeCount };
    }

    /**
     * 印を取ったあとに作品が変わったか（変更を数えた・作品が差しかわった）。
     * @param {{generation: number, changeCount: number}} mark - changeMark の印。
     * @returns {boolean} 変わったか。
     */
    changedSince(mark) {
        return this.replacedSince(mark) || mark.changeCount !== this.changeCount;
    }

    /**
     * 印を取ったあとに作品が差しかわったか（ほかの作品を読み込んだ）。
     * @param {{generation: number, changeCount: number}} mark - changeMark の印。
     * @returns {boolean} 差しかわったか。
     */
    replacedSince(mark) {
        return mark.generation !== this.generation;
    }

    /**
     * 作品の読み込みを始めた。終わる（失敗したら、前の作品に戻し終える）まで、どの保存も書かない。
     * 呼ぶのは project-loader-utils.js の holdSavingWhile だけ（必ず終わりを呼ぶため）。
     * @returns {function(): void} 終わったら呼ぶ関数。止めていたあいだの変更が残っていれば、自動保存の待ちを始めなおす。
     */
    beginLoading() {
        this.loadings += 1;
        let ended = false;
        return () => {
            if (ended) return;
            ended = true;
            this.loadings -= 1;
            if (this.loadings === 0 && this.hasComputerFile() && this.dirtyCount() > 0) this.notifyChange();
        };
    }

    /**
     * 作品を読み込んでいる途中か（VM の中身が、つながったファイルの作品とは限らない）。
     * @returns {boolean} 途中なら true。
     */
    isLoadingProject() {
        return this.loadings > 0;
    }

    /**
     * 作品を読み込む前に「この読み込みはこのファイルのもの」と名乗る（番号札を取る）。
     * @returns {object} 番号札。読み込みが終わったら connectLoadedComputerFile に渡す。
     */
    claimLoad() {
        this.ticketSeq += 1;
        const ticket = { id: this.ticketSeq, loadedGeneration: null };
        this.latestTicket = ticket;
        return ticket;
    }

    /**
     * 名乗った読み込みが終わったら、読み込んだファイルにつなぐ。
     * 番号札のあとに出た最初の PROJECT_LOADED がいまの作品で、ほかの読み込みが始まっていないときだけつなぐ。
     * @param {object} ticket - claimLoad の番号札。
     * @param {object} handle - FileSystemFileHandle。
     * @param {string} name - ファイルの名前。
     * @param {string} [writePermission] - 開いたときに、聞かずに確かめた書きこみの許可（granted・denied・prompt・#3657）。
     * @param {number} [lastModified] - 開いたファイルの更新時刻（ほかで変わったかを比べる・B5）。
     * @returns {boolean} つないだか。
     */
    connectLoadedComputerFile(ticket, handle, name, writePermission, lastModified) {
        if (!ticket || ticket !== this.latestTicket) return false;
        this.latestTicket = null;
        if (ticket.loadedGeneration === null || ticket.loadedGeneration !== this.generation) return false;
        this.setComputerFile(handle, name, writePermission || null, lastModified);
        return true;
    }

    /**
     * いまの作品をファイルにつなぐ（「コンピューターに保存する」で保存したとき。作品は差しかわらない）。
     * @param {object} handle - FileSystemFileHandle。
     * @param {string} name - ファイルの名前。
     */
    connectSavedComputerFile(handle, name) {
        // 保存の画面で選んだファイルは、書きこみの許可がある
        this.setComputerFile(handle, name, 'granted');
    }

    /**
     * いまパソコンのファイルにつながっているか。
     * @returns {boolean} つながっていれば true。
     */
    hasComputerFile() {
        return Boolean(this.handle) && getSaveTarget(this.getState()).kind === SAVE_TARGET_COMPUTER;
    }

    setComputerFile(handle, name, writePermission = null, lastModified = null) {
        // 2 つに同時につながらない
        const googleDriveFile = this.getState().scratchGui.googleDriveFile;
        if (googleDriveFile && googleDriveFile.isGoogleDriveFile) this.dispatch(clearGoogleDriveFile());
        this.handle = handle;
        this.writePermission = writePermission;
        this.lastModified = typeof lastModified === 'number' ? lastModified : null;
        this.dispatch(connectComputerSaveTarget(name, this.dirtyCount()));
    }

    /**
     * パソコンのファイルとのつながりを外す。
     */
    disconnect() {
        this.handle = null;
        this.writePermission = null;
        this.lastModified = null;
        if (getSaveTarget(this.getState()).kind === SAVE_TARGET_COMPUTER) this.dispatch(disconnectSaveTarget());
    }

    /**
     * パソコンのファイルも Google ドライブも外す（作品の中身が確かでなくなったとき）。
     */
    disconnectAll() {
        this.latestTicket = null;
        this.disconnect();
        const googleDriveFile = this.getState().scratchGui.googleDriveFile;
        if (googleDriveFile && googleDriveFile.isGoogleDriveFile) this.dispatch(clearGoogleDriveFile());
    }

    /**
     * 読み込みに失敗して、前の作品を読み直す。そのあいだの PROJECT_LOADED には「前の作品に戻した」印を付ける
     * （開いている作品は同じなので、作品に付くもの〔生徒が書いた名前〕を消さない・reducers/classroom.js）。
     * @param {function(): Promise} reload - 読み直す関数。
     * @returns {Promise} reload の戻り値。
     */
    async reloadPrevious(reload) {
        this.reloadingPrevious = true;
        try {
            return await reload();
        } finally {
            this.reloadingPrevious = false;
        }
    }

    /**
     * いまの保存先を覚える（読み込みに失敗して前の作品に戻すとき用）。
     * @returns {object} 覚えたもの。
     */
    snapshot() {
        const target = getSaveTarget(this.getState());
        const googleDriveFile = this.getState().scratchGui.googleDriveFile;
        return {
            kind: target.kind,
            name: target.name,
            handle: this.handle,
            writePermission: this.writePermission,
            lastModified: this.lastModified,
            googleDriveFile: googleDriveFile && googleDriveFile.isGoogleDriveFile ? { ...googleDriveFile } : null,
            dirtyCount: this.dirtyCount(),
        };
    }

    /**
     * 覚えた保存先に戻す（前の作品を読み直したあとに呼ぶ）。
     * @param {object} snap - snapshot の戻り値。
     */
    restore(snap) {
        if (!snap) return;
        this.latestTicket = null;
        this.changeCount = snap.dirtyCount;
        this.savedChangeCount = 0;
        if (snap.kind === SAVE_TARGET_COMPUTER && snap.handle) {
            this.setComputerFile(snap.handle, snap.name, snap.writePermission || null, snap.lastModified);
        } else if (snap.kind === SAVE_TARGET_GOOGLE_DRIVE && snap.googleDriveFile) {
            const f = snap.googleDriveFile;
            this.handle = null;
            this.dispatch(setGoogleDriveFile(f.fileId, f.fileName, f.folderId));
        }
        this.dispatch(setSaveTargetDirtyCount(this.dirtyCount()));
    }

    /**
     * つながっているパソコンのファイルに上書きする。書きこみは 1 本ずつで、途中に来たものは最後の 1 回だけ書く。
     * @param {object} options - 保存のしかた。
     * @param {Function} options.getContent - 書く中身（Blob など）を返す。Promise でもよい。
     * @param {number} [options.generation] - 保存を決めたときの世代（自動保存の待ちを始めたときなど）。違えば書かない。
     * @param {boolean} [options.autosave] - 自動保存。許可が無ければ聞かずに書かない（許可の画面は人の操作の続きでしか出せない）。
     * @param {boolean} [options.force] - ほかで変わっていても上書きする（人が上書きを選んだとき）。
     * @returns {Promise<SaveResult>} 結果。
     */
    save(options) {
        // 書き終えてから列の次が始まるまでのすき間に来たものも、列に入れる（列を追い越して先に書かない）
        if (this.writing || this.queuedPromise) {
            this.queued = options;
            if (!this.queuedPromise) {
                const runQueued = () => {
                    const next = this.queued;
                    this.queued = null;
                    this.queuedPromise = null;
                    return this.save(next);
                };
                this.queuedPromise = this.writing.then(runQueued, runQueued);
            }
            return this.queuedPromise;
        }
        return this.startWriting(this.write(options));
    }

    startWriting(run) {
        const writing = run.finally(() => {
            if (this.writing === writing) this.writing = null;
        });
        this.writing = writing;
        return writing;
    }

    /**
     * 作品が差しかわる前に、もう取り終えた中身を、いまつながっているファイルに書く（#5854）。
     * 書いているあいだに作品が差しかわっても、覚えておいたファイルに最後まで書く。書きこみの途中のものがあれば、そのあとに書く。
     * 画面の表示（保存中など）は変えない。
     * @param {Promise} content - 差しかわる前の作品の中身。
     * @returns {Promise<SaveResult>} 結果。
     */
    saveCaptured(content) {
        const { handle, lastModified, writePermission, writing: before } = this;
        const write = async () => {
            // すぐ前にここが書いたなら、更新時刻が変わっているのは自分のせいなので比べない
            const previous = before ? await before : null;
            const known = previous && previous.written ? null : lastModified;
            let writable = null;
            try {
                if ((await queryWritePermission(handle, writePermission)) !== 'granted') {
                    return { written: false, reason: 'permission' };
                }
                const changed = known === null ? null : await this.checkChangedElsewhere(handle, known);
                if (changed) return { written: false, reason: changed };
                const data = await content;
                writable = await handle.createWritable();
                await writable.write(data);
                await writable.close();
            } catch (error) {
                if (writable) await abortWritable(writable);
                return { written: false, reason: 'error', error };
            }
            if (this.handle === handle) this.lastModified = await readLastModified(handle);
            return { written: true };
        };
        return this.startWriting(write());
    }

    async write({ getContent, generation, autosave, force }) {
        const gen = this.generation;
        if (typeof generation === 'number' && generation !== gen) return { written: false, reason: 'stale' };
        const state = this.getState();
        if (getSaveTarget(state).kind !== SAVE_TARGET_COMPUTER || !this.handle) {
            return { written: false, reason: 'no-target' };
        }
        const projectState = state.scratchGui.projectState;
        if (this.isLoadingProject() || (projectState && !getIsShowingProject(projectState.loadingState))) {
            return { written: false, reason: 'loading' };
        }
        const handle = this.handle;
        const isCurrent = () => this.generation === gen && this.handle === handle;
        if (autosave) {
            // 自動保存は許可の画面を出せない: 許可が無ければ書かず、「直ちに保存」（押すと聞く）を出す（C1・C3）
            const permission = await queryWritePermission(handle, this.writePermission);
            if (!isCurrent()) return { written: false, reason: 'stale' };
            if (permission !== 'granted') {
                this.writePermission = permission === 'denied' ? 'denied' : 'prompt';
                this.setProblem(SAVE_PROBLEM_PERMISSION);
                return { written: false, reason: 'permission' };
            }
        } else if (typeof handle.requestPermission === 'function') {
            // 人が押した保存（「直ちに保存」・Ctrl+S）: 許可が無ければ、書く前に聞く（#3657・C1）。
            // 中身を作る前に聞く（人の操作の続きのうちに許可の画面を出すため）。断られたら書かない（C2）
            const permission = await requestWritePermission(handle);
            if (!isCurrent()) return { written: false, reason: 'stale' };
            if (permission !== 'granted') {
                this.writePermission = permission === 'denied' ? 'denied' : 'prompt';
                this.setProblem(SAVE_PROBLEM_PERMISSION);
                return { written: false, reason: 'permission' };
            }
            this.writePermission = 'granted';
        }
        const startChangeCount = this.changeCount;
        this.dispatch(setSaveTargetStatus(SAVE_STATUS_SAVING));
        let writable = null;
        try {
            if (!force && this.lastModified !== null) {
                const changed = await this.checkChangedElsewhere(handle);
                if (!isCurrent()) return { written: false, reason: 'stale' };
                if (changed) {
                    this.setProblem(changed === 'missing' ? SAVE_PROBLEM_MISSING : SAVE_PROBLEM_CONFLICT);
                    this.dispatch(setSaveTargetStatus(SAVE_STATUS_IDLE));
                    return { written: false, reason: changed };
                }
            }
            // 確かめているあいだに読み込みが始まった: VM はもう空かもしれないので、中身を作らない
            if (this.isLoadingProject()) {
                this.dispatch(setSaveTargetStatus(SAVE_STATUS_IDLE));
                return { written: false, reason: 'loading' };
            }
            const content = await getContent();
            if (this.generation !== gen) return { written: false, reason: 'stale' };
            writable = await handle.createWritable();
            if (this.generation !== gen) {
                await abortWritable(writable);
                return { written: false, reason: 'stale' };
            }
            await writable.write(content);
            await writable.close();
        } catch (error) {
            if (writable) await abortWritable(writable);
            if (this.generation === gen) {
                this.dispatch(setSaveTargetStatus(SAVE_STATUS_ERROR));
                // 黙って何度も失敗しないよう、自動保存を止める（B9・C7）
                this.setProblem(SAVE_PROBLEM_FAILED);
            }
            return { written: false, reason: 'error', error };
        }
        // 書いているあいだに作品が差しかわった: 前の作品の中身で前のファイルに書き終えただけ。いまの state にはさわらない
        if (this.generation !== gen) return { written: true, clean: false, reason: 'stale' };
        if (this.handle === handle) {
            // 書けたので許可がある。次に比べるため、書いたあとの更新時刻を覚える
            this.writePermission = 'granted';
            this.lastModified = await readLastModified(handle);
        }
        if (this.generation !== gen) return { written: true, clean: false, reason: 'stale' };
        this.savedChangeCount = startChangeCount;
        const clean = this.dirtyCount() === 0;
        this.dispatch(setSaveTargetDirtyCount(this.dirtyCount()));
        this.dispatch(setSaveTargetStatus(SAVE_STATUS_IDLE));
        this.setProblem(null);
        // 書いたあとに変更が無ければ、ページを閉じるときの確かめを出さない（B8）
        if (clean) this.dispatch(setProjectUnchanged());
        return { written: true, clean };
    }

    /**
     * ファイルがほかのタブ・アプリで変わったか（B5・B6）。
     * @param {object} handle - FileSystemFileHandle。
     * @param {number} [known] - 比べる更新時刻（省くと、いまのファイルのもの）。
     * @returns {Promise<?string>} conflict（更新時刻が違う）・missing（見つからない）・null（変わっていない）。
     */
    async checkChangedElsewhere(handle, known = this.lastModified) {
        if (typeof handle.getFile !== 'function') return null;
        let file;
        try {
            file = await handle.getFile();
        } catch (error) {
            if (error && error.name === 'NotFoundError') return 'missing';
            throw error;
        }
        return file && file.lastModified !== known ? 'conflict' : null;
    }
}

/**
 * いまの書きこみの許可を、許可の画面を出さずに確かめる（自動保存用）。
 * queryPermission の無いブラウザでは、覚えている許可（known）で決める。
 * @param {object} handle - FileSystemFileHandle。
 * @param {?string} known - 覚えている許可（開いたときに確かめた・前に書けた・断られた）。
 * @returns {Promise<string>} granted・denied・prompt。
 */
const queryWritePermission = (handle, known) => {
    if (typeof handle.queryPermission !== 'function') {
        return Promise.resolve(known === 'denied' || known === 'prompt' ? known : 'granted');
    }
    return checkWritePermission(handle);
};

/**
 * ファイルの更新時刻を読む。読めなければ null（次は比べない）。
 * @param {object} handle - FileSystemFileHandle。
 * @returns {Promise<?number>} 更新時刻。
 */
const readLastModified = async (handle) => {
    if (typeof handle.getFile !== 'function') return null;
    try {
        const file = await handle.getFile();
        return file && typeof file.lastModified === 'number' ? file.lastModified : null;
    } catch (_e) {
        return null;
    }
};

/**
 * 書きかけを捨てる（できるときだけ）。
 * @param {object} writable - FileSystemWritableFileStream。
 * @returns {Promise} 捨て終わり。
 */
const abortWritable = async (writable) => {
    try {
        if (writable && typeof writable.abort === 'function') await writable.abort();
    } catch (_e) {
        // 捨てるのに失敗しても、元のエラー・結果を返す
    }
};

/**
 * VM に保存先のコントローラーをつける（gui に 1 つ。SaveTargetSync が呼ぶ）。
 * PC とスマホの表示の切りかえで GUI が付け直されても、同じ VM と store なら同じコントローラーを使い続ける
 * （ファイルのつながりを失って、redux だけが computer のまま残らないように）。
 * @param {object} vm - VM。
 * @param {object} store - redux の store（dispatch と getState）。
 * @returns {SaveTargetController} コントローラー。
 */
const attachSaveTarget = (vm, store) => {
    const existing = controllers.get(vm);
    if (existing && existing.store === store) {
        existing.attach();
        return existing;
    }
    if (existing) existing.detach();
    const controller = new SaveTargetController(vm, store);
    controller.attach();
    controllers.set(vm, controller);
    return controller;
};

/**
 * VM のイベントを聞くのをやめる（つながりは覚えておき、また attach したら続ける）。
 * @param {object} vm - VM。
 */
const detachSaveTarget = (vm) => {
    const controller = vm && controllers.get(vm);
    if (controller) controller.detach();
};

/**
 * VM の保存先のコントローラー。つけていなければ null。
 * @param {object} vm - VM。
 * @returns {?SaveTargetController} コントローラー。
 */
const getSaveTargetController = (vm) => {
    const controller = vm && controllers.get(vm);
    return controller && controller.attached ? controller : null;
};

export { attachSaveTarget, detachSaveTarget, getSaveTargetController, SaveTargetController };
