'use strict';
/**
 * task-issues.js — タスクの Issue（Kind=Task）の本文と目印を読む判断（純粋関数のみ・#4643・EPIC #4430）。
 *
 * タスクの Issue 1 つがタスク 1 つ。本文の行頭に予定を書き、残りの本文が「させること」になる:
 *   autopilot-task-at: 2026-12-27 09:00     一度きり（JST）
 *   autopilot-task-cron: 0 9 * * 1          定期（JST。cron の読み方は tasks.js）
 *   autopilot-task-where: host              任意。ホストでしかできない作業
 *   autopilot-task-weight: heavy            任意。並列の計画の重さ（heavy / light）
 *   autopilot-task-builtin: seo-monthly     組みこみのタスク（本文の文は worker に渡さない）
 *
 * 予定が来てから済むまでを、Bot のコメントの 1 行目の目印に残す:
 *   <!-- autopilot-task run=<回> at=<時刻> next=<次の予定|none> state=<状態> sha=<本文の sha256> -->
 *  - `waiting`: その回のゴーサインを待っている（at = 聞いた時刻・next = 聞いている回の予定）
 *  - `done` / `asked` / `failed`: その回を実行した（at = 実行を始めた時刻・next = 次の予定）
 * 次の予定と回数は、Bot が書いた最後の目印が正。daemon の手元のファイルに持たない
 * （再起動・開発者ごとの daemon に左右されないため。手本は recheck.js）。
 * 実行を始めたことは目印に残らない。実行の途中で daemon が落ちると、最後の目印は `waiting` のままで
 * {@link taskGoState} がもう一度 `go` を返すので、二重の実行は呼び出し側（daemon）が防ぐ。
 *
 * I/O・時計・乱数は持ち込まない（時刻は ms epoch を引数で受ける。sha256 は計算だけ）。
 */

const crypto = require('crypto');

const { isAutopilotBot } = require('./phases');
const { BUILTIN_TASKS, DEFAULT_TASK_TZ, parseTzOffset, parseCron, nextCronRun } = require('./tasks');

const MINUTE_MS = 60 * 1000;
const TZ_MIN = parseTzOffset(DEFAULT_TASK_TZ);

/** 本文に書ける項目（`autopilot-task-<名前>:`） */
const TASK_DIRECTIVES = Object.freeze(['at', 'cron', 'where', 'weight', 'builtin']);
const TASK_WHERES = Object.freeze(['host']);
const TASK_WEIGHTS = Object.freeze(['heavy', 'light']);

/** 目印の状態。`waiting` だけが実行の前、ほかは実行のあと */
const TASK_STATES = Object.freeze(['waiting', 'done', 'asked', 'failed']);

const TASK_MARKER_PREFIX = '<!-- autopilot-task ';
const TIME_PATTERN = '\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}\\+09:00';
// 先頭だけで読む。結果のコメントには worker の要約が入るので、途中の目印の形の文を信じない
const TASK_MARKER_RE = new RegExp(`^${TASK_MARKER_PREFIX}run=(\\d+) at=(${TIME_PATTERN}) next=(${TIME_PATTERN}|none)`
    + ` state=(${TASK_STATES.join('|')}) sha=([0-9a-f]{64}) -->`);

/**
 * JST の日時（`YYYY-MM-DD HH:MM`。区切りは空白か T）を ms epoch にする。実在しない日時は null。
 * @param {string} s
 * @returns {number|null}
 */
function parseJstMinute(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ \t]+|T)(\d{1,2}):(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    const [y, mo, d, h, mi] = m.slice(1).map(Number);
    const utc = new Date(Date.UTC(y, mo - 1, d, h, mi));
    // Date.UTC は 2 月 30 日や 24 時を次の日に送るので、同じ値に戻るかで確かめる
    const same = utc.getUTCFullYear() === y && utc.getUTCMonth() + 1 === mo && utc.getUTCDate() === d
        && utc.getUTCHours() === h && utc.getUTCMinutes() === mi;
    return same ? utc.getTime() - TZ_MIN * MINUTE_MS : null;
}

/** ms epoch を目印に書く JST の分（`YYYY-MM-DDTHH:MM+09:00`）にする（純粋関数） */
function formatJstMinute(ms) {
    return `${new Date(ms + TZ_MIN * MINUTE_MS).toISOString().slice(0, 16)}${DEFAULT_TASK_TZ}`;
}

/** コードブロック（``` / ~~~）の外の行だけを返す。予定の書き方を説明した例で動かないようにするため */
function linesOutsideCode(body) {
    const out = [];
    let fence = null;
    for (const line of String(body || '').split(/\r\n|\r|\n/)) {
        if (fence) {
            const c = /^[ \t]*(`{3,}|~{3,})[ \t]*$/.exec(line);
            if (c && c[1][0] === fence[0] && c[1].length >= fence.length) fence = null;
            continue;
        }
        // 箇条書きの項目の頭で始まるブロックも見る。``` のあとに ` がある行は 1 行のコードでブロックではない
        const o = /^[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)?(`{3,}(?=[^`]*$)|~{3,})/.exec(line);
        if (o) fence = o[1];
        else out.push(line);
    }
    return out;
}

/** 誤りの文に入れる値（長い値・` で文が崩れないようにする） */
function quoteValue(v) {
    const s = String(v).replace(/`/g, '');
    return `「${s.length > 60 ? `${s.slice(0, 60)}…` : s}」`;
}

/**
 * タスクの Issue の本文から予定を読む（純粋関数）。行頭だけで発火し、コードブロックの中は読まない
 * （行頭の HTML コメント・バッククォート囲み・後ろの ` # 説明` は可）。
 * 1 つでも誤りがあれば task は null（読めたところだけで動かさない）。`errors` は人間にそのまま見せる文。
 * @param {string|null|undefined} body
 * @returns {{ok: boolean, errors: string[], task: ({type: 'once'|'cron', at: (number|null), cron: (string|null),
 *   where: ('host'|null), weight: ('heavy'|'light'|null), builtin: (string|null)}|null)}}
 */
function parseTaskDirectives(body) {
    const values = {};
    const errors = [];
    for (const line of linesOutsideCode(body)) {
        const m = /^(?:<!--\s*)?autopilot-task-([a-z0-9-]+)([ \t]*[:：])(.*)$/i.exec(line);
        if (!m) continue;
        const name = m[1].toLowerCase();
        const value = m[3].replace(/-->\s*$/, '').replace(/\s#.*$/, '').trim().replace(/^`(.*)`$/, '$1').trim();
        if (!TASK_DIRECTIVES.includes(name)) {
            errors.push(`\`autopilot-task-${name.slice(0, 40)}:\` という項目はありません（使えるのは ${TASK_DIRECTIVES.join(' / ')}）。`);
        } else if (name in values) {
            errors.push(`\`autopilot-task-${name}:\` が 2 回以上書いてあります。1 つにしてください。`);
        } else {
            // 黙って無視すると、`where：host` のような行が効かないまま動く
            const badColon = m[2] !== ':';
            values[name] = badColon ? '' : value;
            if (badColon) errors.push(`\`autopilot-task-${name}:\` のコロンは、項目の名前のすぐ後ろに半角で書いてください。`);
            else if (!value) errors.push(`\`autopilot-task-${name}:\` の値が空です。`);
        }
    }

    let at = null;
    if (values.at) {
        at = parseJstMinute(values.at);
        if (at == null) {
            errors.push(`\`autopilot-task-at:\` の${quoteValue(values.at)}を日時として読めません。`
                + '`2026-12-27 09:00` の形（JST）で、実在する日時を書いてください。');
        }
    }
    if (values.cron) {
        const cron = parseCron(values.cron);
        if (!cron) {
            errors.push(`\`autopilot-task-cron:\` の${quoteValue(values.cron)}を読めません。`
                + '`0 9 * * 1`（毎週月曜 9:00・JST）のように「分 時 日 月 曜日」の 5 つを書いてください。');
        } else if (nextCronRun(cron, 0, TZ_MIN) == null) {
            // 時計を持ち込まないので決まった日（1970 年）から探す。2 月 29 日だけのものも、探す上限（約 1 年）を超えるので断る
            errors.push(`\`autopilot-task-cron:\` の${quoteValue(values.cron)}は、毎年当てはまる日がありません。`);
        }
    }
    if ('at' in values && 'cron' in values) {
        errors.push('`autopilot-task-at:`（一度きり）と `autopilot-task-cron:`（定期）は、どちらか 1 つだけを書いてください。');
    } else if (!('at' in values) && !('cron' in values)) {
        errors.push('予定がありません。行頭に `autopilot-task-at: 2026-12-27 09:00`（一度きり）か '
            + '`autopilot-task-cron: 0 9 * * 1`（定期）を書いてください（JST）。');
    }
    for (const [name, allowed] of [['where', TASK_WHERES], ['weight', TASK_WEIGHTS], ['builtin', BUILTIN_TASKS]]) {
        if (values[name] && !allowed.includes(values[name])) {
            errors.push(`\`autopilot-task-${name}:\` の${quoteValue(values[name])}は使えません（使えるのは ${allowed.join(' / ')}）。`);
        }
    }

    if (errors.length) return { ok: false, errors, task: null };
    return {
        ok: true,
        errors: [],
        task: {
            type: values.cron ? 'cron' : 'once',
            at,
            cron: values.cron || null,
            where: values.where || null,
            weight: values.weight || null,
            builtin: values.builtin || null,
        },
    };
}

/**
 * ゴーサインの対象の本文の sha256（純粋関数）。改行の種類（CRLF / LF）だけの違いは同じとみなす。
 * @param {string|null|undefined} body
 * @returns {string} 16 進 64 字
 */
function taskBodySha(body) {
    return crypto.createHash('sha256').update(String(body || '').replace(/\r\n/g, '\n')).digest('hex');
}

/**
 * 目印（コメントの 1 行目）を作る（純粋関数）。時刻は分までで、秒は切り捨てる。
 * 読み戻せない目印を書くと、聞いた・実行した記録が無いのと同じになって同じ回をくり返すので、作らずに投げる。
 * @param {{run: number, at: number, next: (number|null), state: string, sha: string}} rec 時刻は ms epoch
 * @returns {string}
 */
function taskMarker(rec) {
    if (!Number.isFinite(rec.at) || !(rec.next == null || Number.isFinite(rec.next))) throw new Error('taskMarker: 時刻が数でない');
    const next = rec.next == null ? 'none' : formatJstMinute(rec.next);
    const marker = `${TASK_MARKER_PREFIX}run=${rec.run} at=${formatJstMinute(rec.at)} next=${next} state=${rec.state} sha=${rec.sha} -->`;
    if (!parseTaskMarker(marker)) throw new Error(`taskMarker: 読み戻せない目印（run=${rec.run} state=${rec.state} sha=${rec.sha}）`);
    return marker;
}

/**
 * コメントの本文の先頭から目印を読む（純粋関数）。無い・壊れていれば null。
 * 書いた人は見ないので、判断には {@link latestTaskRecord} を使う。
 * @param {string|null|undefined} body
 * @returns {{run: number, at: number, next: (number|null), state: string, sha: string}|null}
 */
function parseTaskMarker(body) {
    const m = TASK_MARKER_RE.exec(String(body || ''));
    if (!m) return null;
    const time = (s) => parseJstMinute(s.slice(0, -DEFAULT_TASK_TZ.length));
    const at = time(m[2]);
    const next = m[3] === 'none' ? null : time(m[3]);
    if (at == null || (next == null && m[3] !== 'none')) return null;
    return { run: Number(m[1]), at, next, state: m[4], sha: m[5] };
}

/**
 * コメントの中から、autopilot の Bot が書いた最後の目印を返す（純粋関数・目印は Bot のものだけを信じる #2900）。
 * @param {{body: string, user: object}[]|null} comments 古い順
 * @returns {object|null}
 */
function latestTaskRecord(comments) {
    let out = null;
    for (const c of comments || []) {
        if (!c || !isAutopilotBot(c.user)) continue;
        out = parseTaskMarker(c.body) || out;
    }
    return out;
}

/**
 * ある時刻に実行を始めたあとの、次の予定（純粋関数）。一度きりは null。
 * 予定の時刻ではなく**実行を始めた時刻**から数えるので、逃した回が何回あってもまとめて 1 回になる。
 * @param {{type: string, cron: (string|null)}} task
 * @param {number|null} afterMs
 * @returns {number|null}
 */
function nextTaskRunAfter(task, afterMs) {
    if (!task || task.type !== 'cron' || afterMs == null) return null;
    return nextCronRun(parseCron(task.cron), afterMs, TZ_MIN);
}

/** 本文が変わったあとの定期の次の予定 */
function rescheduledCronRun(task, record, sinceMs) {
    // 前の実行と、本文を書いた時刻の遅いほうから数える（曜日を変えたとたんに、過ぎた曜日の分が動かないように）
    const fresh = nextTaskRunAfter(task, Math.max(record.at, sinceMs == null ? record.at : sinceMs));
    // 目印の予定がいまの cron にも当てはまるなら残す（文だけを直したときに、逃している回・聞いている回を落とさない）
    const keeps = record.next != null && nextTaskRunAfter(task, record.next - 1) === record.next;
    return keeps && (fresh == null || record.next < fresh) ? record.next : fresh;
}

/**
 * 本文の予定と最後の目印から、いまの回と予定を決める（純粋関数）。
 *  - 目印が無い: 一度きりは本文の日時、定期は `sinceMs` のあとの最初の回
 *  - 本文が目印のときと同じ: 目印の次の予定に従う
 *  - 本文が変わった: いまの本文で決め直す。実行の済んだ一度きりは、日時を前の実行より先に書きかえたときだけもう一度動かす
 * `run` は次に実行する回（ゴーサインを待っている回はそのまま、実行のあとは +1）。
 * `state` は最後の目印の状態。`asked`（人間の答えを待つ）のあいだ次の回を止めるかは呼び出し側が決める。
 * @param {object} task {@link parseTaskDirectives} の task
 * @param {object|null} record {@link latestTaskRecord}
 * @param {{sha: string, sinceMs?: number}} opts sha はいまの本文の {@link taskBodySha}。sinceMs は本文を最後に書いた時刻
 *   （書きかえが無ければ Issue を作った時刻）。目印の無い定期で渡さないと予定が決まらない（null）
 * @returns {{run: number, next: (number|null), state: (string|null)}}
 */
function taskSchedule(task, record, opts) {
    if (!record) {
        return { run: 1, next: task.type === 'once' ? task.at : nextTaskRunAfter(task, opts.sinceMs), state: null };
    }
    const waiting = record.state === 'waiting';
    const changed = record.sha !== opts.sha;
    let next;
    if (task.type === 'once') next = waiting || (changed && task.at > record.at) ? task.at : null;
    else next = changed ? rescheduledCronRun(task, record, opts.sinceMs) : record.next;
    return { run: waiting ? record.run : record.run + 1, next, state: record.state };
}

/**
 * 予定が来たか（純粋関数）。何回分か逃していても、来ている回は 1 つだけ（{@link nextTaskRunAfter}）。
 * @param {{next: (number|null)}|null} schedule {@link taskSchedule}
 * @param {number} nowMs
 * @returns {boolean}
 */
function isTaskDue(schedule, nowMs) {
    return Boolean(schedule) && schedule.next != null && schedule.next <= nowMs;
}

/**
 * 予定が来た回を、いま実行してよいか（純粋関数）。
 *  - `ask`: ゴーサインを聞く（まだ聞いていない・聞いたあとに本文が変わった）
 *  - `waiting`: 人間の 🙋 を待つ
 *  - `go`: 実行してよい
 * worker に渡すタスクは毎回聞く。組みこみのタスクは決まったコードを動かすだけなので、作ったときと本文が変わったときだけ聞く。
 * 🙋 が外れていることをゴーサインとみなすので、呼び出し側は **🙋 を付けてから `waiting` の目印を書く**
 * （逆だと、🙋 を付けそこねたときに人間を待たずに動く）。🙋 の有無が分からなければ待つ。
 * @param {{builtin: (string|null)}} task
 * @param {object|null} record {@link latestTaskRecord}
 * @param {{sha: string, hitl: boolean}} opts sha はいまの本文の {@link taskBodySha}、hitl は Issue に 🙋 が付いているか
 * @returns {'ask'|'waiting'|'go'}
 */
function taskGoState(task, record, opts) {
    if (!record || record.sha !== opts.sha) return 'ask';
    if (record.state !== 'waiting' && !task.builtin) return 'ask';
    return opts.hitl === false ? 'go' : 'waiting';
}

module.exports = {
    TASK_DIRECTIVES,
    TASK_STATES,
    TASK_MARKER_PREFIX,
    parseTaskDirectives,
    formatJstMinute,
    taskBodySha,
    taskMarker,
    parseTaskMarker,
    latestTaskRecord,
    nextTaskRunAfter,
    taskSchedule,
    isTaskDue,
    taskGoState,
};
