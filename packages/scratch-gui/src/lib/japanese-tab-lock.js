/**
 * 日本語のタブを押せなくする判定（docs/design-system/textbook-layout.md の「日本語のタブを押せなくする」）。
 *
 * 日本語モードで書けない命令を使ったあとは、しばらく日本語のタブを押せなくする。時刻を 2 つ localStorage に覚えて決める。
 *
 * - 使える時刻（`smalruby:japaneseUsableAt`）: 日本語のタブで文を書きかえた・実行した。`?tab=japanese` の URL で開いた。
 *   日本語モードを使うレッスンを開いた。知らせの「それでも日本語モードに切り替える」を押した。日本語モードで作った作品を開いた。
 * - 使えない時刻（`smalruby:japaneseUnusableAt`）: 日本語モードで使えない拡張機能を足した。使えないブロックを置いた・
 *   クリックして実行した。ルビーのタブで使えない命令を書いてブロックになった。そのようなブロックの入った作品を開いた
 *   （日本語モードで作った作品は除く）。
 *
 * 使える時刻から N 分のあいだは押せる（使えない時刻より優先する）。そうでなく、使えない時刻から N 分のあいだは押せない。
 * N はビルドの値 `JAPANESE_TAB_LOCK_MINUTES`（既定 35）。URL のパラメータ `japanese_tab_lock_minutes` でも変えられる
 * （その画面のあいだだけで端末に覚えない）。
 */
import { isDnclAllowedBlock, isDnclExtension } from './dncl/dncl-block-filter.js';
import { parseUrlParams } from './url-params.js';

const USABLE_AT_KEY = 'smalruby:japaneseUsableAt';
// The mark of a project made in Japanese, in its extensionStorage (#4397: lib/dncl/dncl-project-mark.js).
// Same value as JAPANESE_MODE_STORAGE_KEY there. Whichever of #4397 and this lands in develop later
// merges the two: use JAPANESE_MODE_STORAGE_KEY and hasJapaneseModeMark from dncl-project-mark.js
// (hasJapaneseModeMark takes the runtime, not the VM: hasJapaneseModeMark(vm && vm.runtime)).
const JAPANESE_MODE_PROJECT_KEY = 'smalrubyJapaneseMode';
const UNUSABLE_AT_KEY = 'smalruby:japaneseUnusableAt';
const DEFAULT_LOCK_MINUTES = 35;
const MINUTE = 60 * 1000;

/**
 * 分の値を読む。
 * @param {*} value - 例 `'35'`・`0`。
 * @returns {?number} 0 以上の分。読めないときは null。
 */
const parseLockMinutes = (value) => {
    if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
    if (typeof value !== 'string' || value.trim() === '') return null;
    const minutes = Number(value.trim());
    return Number.isFinite(minutes) && minutes >= 0 ? minutes : null;
};

/**
 * 押せなくする長さ（分）。URL のパラメータ・ビルドの値・既定の順。
 * @returns {number} 分。
 */
const japaneseTabLockMinutes = () => {
    // Not the cached getUrlParams(): the value is read on each call, so tests can change the URL
    const fromUrl = parseLockMinutes(parseUrlParams().japaneseTabLockMinutes);
    if (fromUrl !== null) return fromUrl;
    // Read as one expression, so webpack's DefinePlugin replaces it in the browser build.
    const fromBuild = parseLockMinutes(process.env.JAPANESE_TAB_LOCK_MINUTES || '');
    return fromBuild === null ? DEFAULT_LOCK_MINUTES : fromBuild;
};

/**
 * 日本語のタブを押せないかを決める（純粋関数）。
 * @param {object} params - 時刻と長さ。
 * @param {?number} params.usableAt - 使える時刻（ミリ秒）。無ければ null。
 * @param {?number} params.unusableAt - 使えない時刻（ミリ秒）。無ければ null。
 * @param {number} params.now - いまの時刻（ミリ秒）。
 * @param {number} params.minutes - 押せなくする長さ（分）。
 * @returns {boolean} 押せないなら true。
 */
const isJapaneseTabLocked = ({ usableAt, unusableAt, now, minutes }) => {
    const span = minutes * MINUTE;
    // A time after now (the clock of the device was put back) is not counted
    const within = (at) => typeof at === 'number' && Number.isFinite(at) && at <= now && now - at < span;
    if (within(usableAt)) return false;
    return within(unusableAt);
};

const storage = () => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return null;
        return window.localStorage;
    } catch (_e) {
        return null;
    }
};

const readTime = (key) => {
    const store = storage();
    if (!store) return null;
    try {
        const item = store.getItem(key);
        const value = Number(item);
        return item !== null && Number.isFinite(value) ? value : null;
    } catch (_e) {
        return null;
    }
};

const writeTime = (key, now) => {
    const store = storage();
    if (!store) return;
    try {
        store.setItem(key, String(now));
    } catch (_e) {
        // A full or blocked storage only keeps the tab usable
    }
};

/**
 * 使える時刻を書く。
 * @param {number} [now] - 時刻（ミリ秒）。
 */
const markJapaneseUsable = (now = Date.now()) => writeTime(USABLE_AT_KEY, now);

/**
 * 使えない時刻を書く。
 * @param {number} [now] - 時刻（ミリ秒）。
 */
const markJapaneseUnusable = (now = Date.now()) => writeTime(UNUSABLE_AT_KEY, now);

/**
 * いま日本語のタブを押せないか。端末の時刻と、押せなくする長さで決める。
 * @param {number} [now] - 時刻（ミリ秒）。
 * @returns {boolean} 押せないなら true。
 */
const isJapaneseTabLockedNow = (now = Date.now()) =>
    isJapaneseTabLocked({
        usableAt: readTime(USABLE_AT_KEY),
        unusableAt: readTime(UNUSABLE_AT_KEY),
        now,
        minutes: japaneseTabLockMinutes(),
    });

/**
 * ブロックの中に、日本語モードで使えないものがあるか。影（shadow）のブロックは数えない。
 * @param {?object} blocks - id からブロックへの対応（VM の `target.blocks._blocks` の形）。
 * @returns {boolean} 使えないブロックがあれば true。
 */
const hasJapaneseUnusableBlocks = (blocks) =>
    Boolean(blocks) &&
    Object.values(blocks).some(
        (block) => block && !block.shadow && typeof block.opcode === 'string' && !isDnclAllowedBlock(block.opcode),
    );

/**
 * VM の作品の中に、日本語モードで使えないブロックがあるか。
 * @param {object} vm - VM。
 * @returns {boolean} 使えないブロックがあれば true。
 */
const projectHasJapaneseUnusableBlocks = (vm) => {
    const targets = (vm && vm.runtime && vm.runtime.targets) || [];
    return targets.some(
        (target) => target.isOriginal && hasJapaneseUnusableBlocks(target.blocks && target.blocks._blocks),
    );
};

/**
 * 日本語モードで作った作品か。作品の `extensionStorage.smalrubyJapaneseMode` の印（#4397 が書く）で決める。
 * `lib/dncl/dncl-project-mark.js`（#4397）の `hasJapaneseModeMark` と同じ判定。#4397 とこのファイルのうち
 * 後から develop に入る側が、`hasJapaneseModeMark`・`JAPANESE_MODE_STORAGE_KEY` を使う形に 1 つにまとめる。
 * `hasJapaneseModeMark` は VM ではなく runtime を受け取る（`hasJapaneseModeMark(vm && vm.runtime)`）。
 * @param {object} vm - VM。
 * @returns {boolean} 印があれば true。
 */
const projectMadeInJapanese = (vm) => {
    const extensionStorage = vm && vm.runtime && vm.runtime.extensionStorage;
    const mark =
        extensionStorage && typeof extensionStorage === 'object' ? extensionStorage[JAPANESE_MODE_PROJECT_KEY] : null;
    return Boolean(mark && typeof mark === 'object' && mark.written === true);
};

/**
 * 作品を開いたときに時刻を書く。日本語モードで作った作品なら使える時刻を書く（使えない命令の跡があっても、
 * 日本語のタブへ移れるように）。そうでなく、日本語モードで使えないブロックがあれば使えない時刻を書く。
 * @param {object} vm - 作品を読みこんだ VM。
 * @param {number} [now] - 時刻（ミリ秒）。
 * @returns {boolean} 日本語モードで作った作品なら true。
 */
const noteJapaneseProjectLoaded = (vm, now = Date.now()) => {
    if (projectMadeInJapanese(vm)) {
        markJapaneseUsable(now);
        return true;
    }
    if (projectHasJapaneseUnusableBlocks(vm)) markJapaneseUnusable(now);
    return false;
};

/**
 * 拡張機能が日本語モードで使えないか。甲子園とコンソールは使える（`DNCL_EXTENSIONS`）。
 * @param {string} extensionId - 拡張機能の id。
 * @returns {boolean} 使えないなら true。
 */
const isJapaneseUnusableExtension = (extensionId) => typeof extensionId === 'string' && !isDnclExtension(extensionId);

const isUnusableWorkspaceBlock = (block) =>
    Boolean(block) && !block.isShadow() && typeof block.type === 'string' && !isDnclAllowedBlock(block.type);

/**
 * Blockly の作業場の listener。日本語モードで使えないブロックを置いた・クリックして実行したときに、使えない時刻を書く。
 * 作品の読みこみ・スプライトの切りかえで作業場を作りなおすときは、イベントが止められているので数えない。
 * パレットは描きなおすたびにブロックを作るので、パレットではクリックだけを数える（`clicksOnly`）。
 * @param {object} workspace - Blockly の作業場（コードの場所かパレット）。
 * @param {object} [options] - 決まり。
 * @param {boolean} [options.clicksOnly] - クリックだけを数える（パレット）。
 * @param {function(): void} [options.onUnusable] - 使えないブロックを見つけたとき（既定は使えない時刻を書く）。
 * @returns {function(object): void} listener。
 */
const createJapaneseUnusableBlockListener =
    (workspace, { clicksOnly = false, onUnusable = () => markJapaneseUnusable() } = {}) =>
    (e) => {
        if (!e || !workspace) return;
        if (e.type === 'create' && !clicksOnly) {
            const ids = Array.isArray(e.ids) ? e.ids : [e.blockId];
            if (ids.some((id) => isUnusableWorkspaceBlock(workspace.getBlockById(id)))) onUnusable();
            return;
        }
        if (e.type === 'click' && e.targetType === 'block' && typeof e.blockId === 'string') {
            const block = workspace.getBlockById(e.blockId);
            const root = block && block.getRootBlock();
            if (root && root.getDescendants(false).some(isUnusableWorkspaceBlock)) onUnusable();
        }
    };

export {
    DEFAULT_LOCK_MINUTES,
    UNUSABLE_AT_KEY,
    USABLE_AT_KEY,
    createJapaneseUnusableBlockListener,
    hasJapaneseUnusableBlocks,
    isJapaneseTabLocked,
    isJapaneseTabLockedNow,
    isJapaneseUnusableExtension,
    japaneseTabLockMinutes,
    markJapaneseUnusable,
    markJapaneseUsable,
    noteJapaneseProjectLoaded,
    parseLockMinutes,
    projectHasJapaneseUnusableBlocks,
    projectMadeInJapanese,
};
