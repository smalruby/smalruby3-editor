'use strict';
/**
 * monitor-split.js — モニターの左右のペイン（作業机と Issues）の仕切りと、見出しの「時点」の印の純粋関数（#2681）。
 *
 * monitor.js がブラウザへ `fn.toString()` で埋め込むので、どの関数も**モジュールの外を参照しない**
 * （ほかの関数も呼ばない・定数も中に持つ）。I/O・`Date.now()` は持ち込まない（時刻は引数で受ける）。
 * 値は人間と同意したモックアップ（Issue #2681）から:
 * - 幅は左のペインの割合で覚える（窓の大きさを変えても形が崩れない）。既定はいまの 9 : 16（約 36%）
 * - 左は 300px、右は 420px より狭くしない。仕切りは 12px（いまの左右の間と同じ）
 * - 仕切りを左端から 160px 以内まで引くと閉じる
 * - キーボードでは ← → で 16px、Enter で開け閉め、Home で既定の幅
 * - 「HH:MM 時点」は interval の 2 倍より古いと「（古い）」
 * 回る印の規則は Issue #2691 のモックアップから: 読み直しが 1 秒を超えたときだけ ✓ の場所を回る印にし、
 * 出したら 0.6 秒は残す（短い読み直しで見出しを動かさない・すぐ消えてちらつかない）。
 */

/** 左のペインの既定の割合（いまの 9 : 16） */
const DESK_DEFAULT_FRAC = 9 / 25;

/**
 * 左のペインの割合を、左 300px・右 420px を残す範囲に抑える。数でなければ既定。
 * 舞台が狭くて両方を守れないときは、左の最小を優先する。
 * @param {number} frac 左のペインの割合（0〜1）
 * @param {number} stageWidth 舞台（左右のペインと仕切り）の幅（px）。0 以下なら抑えない
 * @returns {number}
 */
function clampDeskFrac(frac, stageWidth) {
    const MIN_LEFT = 300, MIN_RIGHT = 420, SPLIT = 12, DEFAULT = 9 / 25;
    const f = typeof frac === 'number' && Number.isFinite(frac) ? frac : DEFAULT;
    const w = Number(stageWidth) || 0;
    if (w <= 0) return f;
    const lo = MIN_LEFT / w;
    const hi = Math.max(lo, (w - MIN_RIGHT - SPLIT) / w);
    return Math.min(hi, Math.max(lo, f));
}

/**
 * localStorage に覚えた幅（`autopilot:deskWidth`）を読む。壊れた値・0 以下・1 以上は既定。
 * @param {string|null} raw
 * @returns {number}
 */
function parseDeskFrac(raw) {
    const DEFAULT = 9 / 25;
    if (raw == null || String(raw).trim() === '') return DEFAULT;
    const f = Number(raw);
    return Number.isFinite(f) && f > 0 && f < 1 ? f : DEFAULT;
}

/**
 * 仕切りをドラッグしているときの形。左端から 160px 以内なら閉じる（幅は変えない）。
 * @param {number} x 舞台の左端からの指の位置（px）
 * @param {number} stageWidth 舞台の幅（px）
 * @returns {{open:false}|{open:true, frac:number}}
 */
function deskDragPlan(x, stageWidth) {
    const SNAP_CLOSE = 160, MIN_LEFT = 300, MIN_RIGHT = 420, SPLIT = 12;
    if (x < SNAP_CLOSE) return { open: false };
    const w = Number(stageWidth) || 0;
    if (w <= 0) return { open: true, frac: 9 / 25 };
    const lo = MIN_LEFT / w;
    const hi = Math.max(lo, (w - MIN_RIGHT - SPLIT) / w);
    return { open: true, frac: Math.min(hi, Math.max(lo, x / w)) };
}

/**
 * 仕切りにフォーカスがあるときのキー。← → で 16px 動かし（閉じていれば開く）、Enter で開け閉め、
 * Home で既定の幅に戻して開く。ほかのキーは null（何もしない）。
 * @param {string} key KeyboardEvent.key
 * @param {{open:boolean, frac:number}} cur いまの形
 * @param {number} stageWidth 舞台の幅（px）
 * @returns {{open:boolean, frac:number}|null}
 */
function deskKeyPlan(key, cur, stageWidth) {
    const STEP = 16, MIN_LEFT = 300, MIN_RIGHT = 420, SPLIT = 12, DEFAULT = 9 / 25;
    const open = Boolean(cur && cur.open);
    const frac = cur && typeof cur.frac === 'number' && Number.isFinite(cur.frac) ? cur.frac : DEFAULT;
    if (key === 'Enter') return { open: !open, frac };
    if (key === 'Home') return { open: true, frac: DEFAULT };
    if (key !== 'ArrowLeft' && key !== 'ArrowRight') return null;
    const w = Number(stageWidth) || 0;
    if (w <= 0) return { open: true, frac };
    const px = Math.round(frac * w) + (key === 'ArrowLeft' ? -STEP : STEP);
    const lo = MIN_LEFT / w;
    const hi = Math.max(lo, (w - MIN_RIGHT - SPLIT) / w);
    return { open: true, frac: Math.min(hi, Math.max(lo, px / w)) };
}

/** 読み直しがこれより長いときだけ回る印を出す（ms・#2691） */
const FRESH_SPIN_AFTER_MS = 1000;
/** 一度出した回る印を残す最短の時間（ms・#2691） */
const FRESH_SPIN_HOLD_MS = 600;

/**
 * 見出しの回る印を出すか。読み直しが始まってから 1 秒たっても終わっていなければ回し、
 * 一度出したら 0.6 秒は残す。recheckInMs は、次に見直す時刻までの ms（イベントが無くても印を変えるため。
 * null なら読み直しの始まり・終わりまで見直さなくてよい）。
 * @param {{busySince?:number|null, shownSince?:number|null, now:number}} p
 *   busySince = いまの読み直しが始まった時刻（読み直していなければ null）、shownSince = 回る印を出した時刻
 * @returns {{spin:boolean, shownSince:number|null, recheckInMs:number|null}}
 */
function freshSpinPlan(p) {
    const AFTER = 1000, HOLD = 600;
    const o = p || {};
    const now = Number(o.now) || 0;
    const num = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
    const busySince = num(o.busySince);
    const shownSince = num(o.shownSince);
    const busyFor = busySince == null ? null : now - busySince;
    if (busyFor != null && busyFor >= AFTER) {
        return { spin: true, shownSince: shownSince == null ? now : shownSince, recheckInMs: null };
    }
    const untilBusy = busyFor == null ? null : AFTER - busyFor;
    if (shownSince != null && now - shownSince < HOLD) {
        const left = HOLD - (now - shownSince);
        return { spin: true, shownSince, recheckInMs: untilBusy == null ? left : Math.min(left, untilBusy) };
    }
    return { spin: false, shownSince: null, recheckInMs: untilBusy };
}

/**
 * ペインの見出しの印。文はいつも「HH:MM 時点」で、回る印のあいだも置きかえない（spin で印の場所だけを変える・#2691）。
 * 時刻がまだ無くて回すときだけ「更新中…」。interval の 2 倍より古いと state を stale にして「（古い）」を足す
 * （注意の色で出す。回る印のあいだも残す）。
 * @param {{busy?:boolean, at?:number|null, now?:number, intervalMs?:number}} p
 *   busy = 回る印を出すか（`freshSpinPlan` の spin）、at = 最後に取り直した時刻（ms epoch）、
 *   interval が無ければ 5 分とみなす
 * @returns {{state:'busy'|'ok'|'stale'|'none', text:string, spin:boolean}}
 */
function freshnessMark(p) {
    const o = p || {};
    const spin = Boolean(o.busy);
    if (o.at == null || !Number.isFinite(Number(o.at))) {
        return spin ? { state: 'busy', text: '更新中…', spin } : { state: 'none', text: '', spin };
    }
    const d = new Date(Number(o.at));
    const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    const interval = Number(o.intervalMs) > 0 ? Number(o.intervalMs) : 300000;
    const stale = Number(o.now) - Number(o.at) > interval * 2;
    return stale ? { state: 'stale', text: hm + ' 時点（古い）', spin } : { state: 'ok', text: hm + ' 時点', spin };
}

/** ブラウザへ埋め込む関数（順序は問わない。どれも自己完結） */
const SPLIT_CLIENT_FNS = [clampDeskFrac, parseDeskFrac, deskDragPlan, deskKeyPlan, freshnessMark, freshSpinPlan];

module.exports = {
    DESK_DEFAULT_FRAC, clampDeskFrac, parseDeskFrac, deskDragPlan, deskKeyPlan, freshnessMark,
    FRESH_SPIN_AFTER_MS, FRESH_SPIN_HOLD_MS, freshSpinPlan, SPLIT_CLIENT_FNS,
};
