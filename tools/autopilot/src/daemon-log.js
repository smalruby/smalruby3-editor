'use strict';
/**
 * daemon-log.js — daemon の動作ログの直近の行をメモリに残す判断ロジック（純粋関数と、log を包む薄い関数・#2668）。
 *
 * daemon は `[autopilot-daemon] ...` の行を stderr（= `tmp/autopilot-daemon.log`）に書く。
 * 同じ行をモニターの下の帯にも流し、tick が走っているときなどに「autopilot が動いている」ことを
 * 人間に伝える。モニターは daemon の手元の値を読むだけで、GitHub には触らない。
 *
 * 行はコマンドの出力やエラーの理由を含みうるので、画面に出す前に {@link sanitizeForSurface} を通す
 * （`.claude/rules/autopilot/state-and-labels.md` の「機密のサニタイズ」）。
 *
 * I/O・時計・乱数は持ち込まない（時刻は引数で受ける）。
 */

const { sanitizeForSurface } = require('./phases');

/** メモリに残す行の数（モニターは最新の行だけを出す。少し残すのは取りこぼし・あとで見るため） */
const DAEMON_LOG_MAX_LINES = 50;

/** 1 行の長さの上限（帯は CSS の `…` で切る。全文はツールチップで見せるので長すぎない程度に残す） */
const DAEMON_LOG_MAX_CHARS = 600;

/**
 * log に渡されたメッセージを、モニターに出す 1 行にする。
 * 改行・連続する空白は 1 つの空白にまとめ（帯は 1 行）、機密を伏せる。
 * @param {*} message log に渡された値
 * @param {number} atMs 書いた時刻（ms epoch）
 * @param {number} seq 通し番号（モニターが新しい行かを見分ける）
 * @returns {{seq:number, at:string, text:string}|null} 空のメッセージは null
 */
function formatDaemonLogLine(message, atMs, seq) {
    if (message === undefined || message === null) return null;
    const oneLine = String(message).replace(/\s+/g, ' ').trim();
    if (!oneLine) return null;
    return {
        seq,
        at: new Date(atMs).toISOString(),
        text: sanitizeForSurface(oneLine, DAEMON_LOG_MAX_CHARS),
    };
}

/**
 * リングバッファに 1 行足した新しい配列を返す（古い行から捨てる）。
 * @param {Array<object>} lines いまの行（古い順）
 * @param {object|null} entry {@link formatDaemonLogLine} の結果
 * @param {number} [max] 残す行の数
 * @returns {Array<object>}
 */
function pushDaemonLogLine(lines, entry, max = DAEMON_LOG_MAX_LINES) {
    const base = Array.isArray(lines) ? lines : [];
    if (!entry) return base;
    const next = [...base, entry];
    return next.length > max ? next.slice(next.length - max) : next;
}

/**
 * モニターに返す行（`since` より新しいものだけ・古い順）。
 * @param {Array<object>} lines
 * @param {number} [since] モニターが最後に受け取った seq（無ければ全部）
 * @returns {Array<object>}
 */
function daemonLogSince(lines, since) {
    const base = Array.isArray(lines) ? lines : [];
    if (!Number.isFinite(since)) return base;
    return base.filter((l) => l.seq > since);
}

/**
 * 帯に出す時刻（ローカル時刻の HH:MM:SS）。モニターへ `fn.toString()` で埋め込むので
 * モジュールの外を参照しない。
 * @param {string} iso
 * @returns {string}
 */
function daemonLogClock(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/**
 * log 関数を包み、元の出力（stderr）に加えて行をバッファにも残す。
 * バッファは `holder.lines` に置く（daemon の state を渡す）。
 * @param {Function} log 元の log
 * @param {object} holder 行を置くオブジェクト（`daemonLog` に `{seq, lines}` を持たせる）
 * @param {Function} now ms epoch を返す時計
 * @returns {Function} 包んだ log
 */
function teeDaemonLog(log, holder, now) {
    if (!holder.daemonLog) holder.daemonLog = { seq: 0, lines: [] };
    return (message) => {
        log(message);
        try {
            const buf = holder.daemonLog;
            const entry = formatDaemonLogLine(message, now(), buf.seq + 1);
            if (entry) {
                buf.seq = entry.seq;
                buf.lines = pushDaemonLogLine(buf.lines, entry);
            }
        } catch { /* ログの写しの失敗で daemon を止めない */ }
    };
}

module.exports = {
    DAEMON_LOG_MAX_LINES,
    DAEMON_LOG_MAX_CHARS,
    formatDaemonLogLine,
    pushDaemonLogLine,
    daemonLogSince,
    daemonLogClock,
    teeDaemonLog,
};
