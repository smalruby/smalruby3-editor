'use strict';
/**
 * monitor-topline.js — モニターの上の帯（状態の 1 行）の札の文字とツールチップの純粋関数（#2935）。
 *
 * 人間と同意したモックアップ（https://claude.ai/artifact/GP1Ezb15Q1UyAhoV2rcxYh の Q7・Q9「AI の対案」）から:
 * - 上の帯は幅 1280〜1470 で 1 行にする。worker・Claude・API は小さな札にし、見ても判断が変わらない
 *   文字（更新の時刻・担当の名前・週間の使用量）はツールチップへ回す
 * - Issues の欄の負荷の行は worker の札と同じことを言っているので消し、上限は worker の札を押して出る窓で変える
 *
 * monitor.js がブラウザへ `fn.toString()` で埋め込むので、どの関数も**モジュールの外を参照しない**
 * （ほかの関数も呼ばない・定数も中に持つ）。I/O・`Date.now()` は持ち込まない（時刻は引数で受ける）。
 */

/**
 * worker の札（「worker 3/3 · 重 1/1 · 5.4GB ▾」）の中身とツールチップ。
 * @param {{running?:Array<{weight?:string}>, limits?:{maxTotal?:number, maxHeavy?:number},
 *   concurrency?:number, summary?:{memAvailableMb?:(number|null), loadPerCpu?:(number|null)}|null}} p
 * @returns {{parts:{run:string, heavy:(string|null), mem:(string|null)}, title:string}}
 */
function workerChip(p) {
    const o = p || {};
    const run = Array.isArray(o.running) ? o.running : [];
    const L = o.limits || {};
    const s = o.summary || {};
    const max = L.maxTotal != null ? L.maxTotal : (o.concurrency != null ? o.concurrency : '?');
    const heavyNow = run.filter((r) => r && r.weight === 'heavy').length;
    const parts = {
        run: run.length + '/' + max,
        heavy: L.maxHeavy != null ? heavyNow + '/' + L.maxHeavy : null,
        mem: typeof s.memAvailableMb === 'number' ? (s.memAvailableMb / 1024).toFixed(1) + 'GB' : null,
    };
    const t = ['worker ' + parts.run + (parts.heavy ? '（重い ' + parts.heavy + '）' : '')];
    if (parts.mem) t.push('空き ' + parts.mem);
    if (typeof s.loadPerCpu === 'number') t.push('負荷 ' + s.loadPerCpu.toFixed(2) + '/CPU');
    return { parts, title: t.join(' · ') + '。押すと並列の上限を変える' };
}

/**
 * Claude の札（「Claude 36%」）。札にはセッションの % だけを出し、週間と更新の経過はツールチップへ。
 * どちらかが 80% 以上なら注意の色。usage は worker が動くときだけ更新されるので、90 秒より古いと据え置きと添える（#883）。
 * @param {{session?:{percent?:number}, weekly?:{percent?:number}, updatedAt?:number}|null} u
 * @param {number} now
 * @returns {{text:string, warn:boolean, stale:boolean, title:string}}
 */
function usageChip(u, now) {
    const o = u || {};
    const pct = (w) => (w && w.percent != null && Number.isFinite(Number(w.percent))
        ? Math.round(Math.max(0, Math.min(100, Number(w.percent)))) : null);
    const ses = pct(o.session);
    const week = pct(o.weekly);
    const warn = (ses != null && ses >= 80) || (week != null && week >= 80);
    const t = ['Claude の使用量 セッション ' + (ses == null ? '—' : ses + '%') + ' / 週間 ' + (week == null ? '—' : week + '%')];
    let stale = false;
    if (o.updatedAt != null && Number.isFinite(Number(now))) {
        const sec = Math.max(0, Math.round((Number(now) - Number(o.updatedAt)) / 1000));
        const ago = sec < 60 ? sec + ' 秒' : sec < 3600 ? Math.floor(sec / 60) + ' 分' : Math.floor(sec / 3600) + ' 時間';
        stale = sec >= 90;
        t.push('更新 ' + ago + '前' + (stale ? '（worker が動くときだけ更新。据え置き中）' : ''));
    }
    t.push('印を押すと詳しく');
    return { text: ses == null ? '—' : ses + '%', warn, stale, title: t.join(' · ') };
}

/**
 * GitHub API の札（「API 4666」）。Bot / 個人のうち少ないほうの残り（1 時間の枠 5000）。
 * @param {{minRemaining?:number, minAt?:string, warn?:boolean, skipLowPriority?:boolean}|null} r
 * @param {{updatedAt?:number, now?:number}} [at] 盤の更新の時刻（ツールチップに出す）
 * @returns {{text:string, warn:boolean, title:string}}
 */
function apiChip(r, at) {
    const o = r || {};
    const a = at || {};
    const left = o.minRemaining;
    const t = ['GitHub API 残り ' + (left == null ? '—' : left) + ' / 5000（1 時間の枠' + (o.minAt ? '・少ないほう: ' + o.minAt : '') + '）'];
    if (a.updatedAt != null && a.now != null) {
        const sec = Math.max(0, Math.round((Number(a.now) - Number(a.updatedAt)) / 1000));
        t.push('更新 ' + (sec < 60 ? sec + ' 秒' : sec < 3600 ? Math.floor(sec / 60) + ' 分' : Math.floor(sec / 3600) + ' 時間') + '前');
    }
    return { text: left == null ? '—' : String(left), warn: Boolean(o.warn || o.skipLowPriority), title: t.join(' · ') };
}

/**
 * 状態（「動いている」）のツールチップ。担当の名前と盤の更新の時刻はここへ回す。
 * @param {{text:string, assignee?:string, updatedAt?:number, now?:number}} p
 * @returns {string}
 */
function stateTitle(p) {
    const o = p || {};
    const t = [o.text || ''];
    if (o.assignee) t.push('担当 ' + o.assignee);
    if (o.updatedAt != null && o.now != null) {
        const sec = Math.max(0, Math.round((Number(o.now) - Number(o.updatedAt)) / 1000));
        t.push('更新 ' + (sec < 60 ? sec + ' 秒' : sec < 3600 ? Math.floor(sec / 60) + ' 分' : Math.floor(sec / 3600) + ' 時間') + '前');
    }
    return t.join(' · ');
}

/**
 * 上限の窓に出す「始めない理由」の一文。daemon の並列の計画（`scheduler.plan` の reason）をそのまま使う。
 * @param {{reason?:string}|null} schedule
 * @returns {string}
 */
function limitPopNote(schedule) {
    return schedule && schedule.reason ? String(schedule.reason) : 'まだ計画していません';
}

/** ブラウザへ埋め込む関数（順序は問わない。どれも自己完結） */
const TOPLINE_CLIENT_FNS = [workerChip, usageChip, apiChip, stateTitle, limitPopNote];

module.exports = { workerChip, usageChip, apiChip, stateTitle, limitPopNote, TOPLINE_CLIENT_FNS };
