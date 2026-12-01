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

/**
 * ペインの見出しの印。取り直し中は「更新中…」、止まっていれば「HH:MM 時点」（✓ は画面で付ける）。
 * interval の 2 倍より古いと state を stale にして「（古い）」を足す（注意の色で出す）。
 * @param {{busy?:boolean, at?:number|null, now?:number, intervalMs?:number}} p
 *   at = 最後に取り直した時刻（ms epoch）、interval が無ければ 5 分とみなす
 * @returns {{state:'busy'|'ok'|'stale'|'none', text:string}}
 */
function freshnessMark(p) {
    const o = p || {};
    if (o.busy) return { state: 'busy', text: '更新中…' };
    if (o.at == null || !Number.isFinite(Number(o.at))) return { state: 'none', text: '' };
    const d = new Date(Number(o.at));
    const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    const interval = Number(o.intervalMs) > 0 ? Number(o.intervalMs) : 300000;
    const stale = Number(o.now) - Number(o.at) > interval * 2;
    return stale ? { state: 'stale', text: hm + ' 時点（古い）' } : { state: 'ok', text: hm + ' 時点' };
}

/** ブラウザへ埋め込む関数（順序は問わない。どれも自己完結） */
const SPLIT_CLIENT_FNS = [clampDeskFrac, parseDeskFrac, deskDragPlan, deskKeyPlan, freshnessMark];

module.exports = {
    DESK_DEFAULT_FRAC, clampDeskFrac, parseDeskFrac, deskDragPlan, deskKeyPlan, freshnessMark,
    SPLIT_CLIENT_FNS,
};
