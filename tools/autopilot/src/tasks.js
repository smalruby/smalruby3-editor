'use strict';
/**
 * tasks.js — タスクの予定（cron）の読み方・重さ・組みこみのタスクの名前（純粋関数のみ・EPIC #2384 の E1）。
 *
 * タスクの定義と記録は Issue（Kind=Task）に置く（EPIC #4430）。本文の予定と Bot の目印の読み方は `task-issues.js`、
 * 組みこみのタスクの Issue の形は `builtin-tasks.js`。ここは、どちらも使う計算だけを持つ。
 *
 * I/O・時計・乱数は持ち込まない（時刻は ms epoch を引数で受ける）。
 */

const { analyzeContent, estimateWeight } = require('./scheduler');

/** cron のタイムゾーンの既定（JST） */
const DEFAULT_TASK_TZ = '+09:00';

/** 次の実行を探す上限（1 年 + α。これを超える cron 式は「実行しない」扱い） */
const CRON_SEARCH_LIMIT_MS = 400 * 24 * 60 * 60 * 1000;

const MINUTE_MS = 60 * 1000;

/**
 * daemon が自分で行う組みこみのタスク（`builtin`）。`weekly-x-post` と `recheck` だけは軽い worker も起こす。
 * `credential-expiry`: 鍵と読むだけの PAT の期限の見張り（#3355）。worker の環境からは個人のトークンを
 * 落とす（#2908）ので、読むだけの PAT の期限は daemon でしか確かめられない。
 * `judgment-check`: AI の迷った判断・見送りの台帳がたまったら、人間に確かめる質問を出す（#4281）。Issue・Project・🙋 を
 * 書くのは daemon（単一ライター）なので、worker を起こさずに daemon が行う。
 * `seo-monthly`: 毎月 1 日に「SEO の月次」の人間待ちの Issue を作る（#4238）。Issue を作るだけなので worker は要らない。
 * `weekly-x-post`: 毎週月曜日に「今週のスモウルビー」の X の文案を入れた人間待ちの Issue を作る（#4420）。文案は
 * 軽い worker（`autopilot-weekly-x-post`）が書き、検査と Issue を作るのは daemon（単一ライター）なので組みこみにする。
 * `recheck`: 確かめ直す日が来た Icebox / Backlog の Issue を確かめる（#4287）。条件を調べるのは Issue ごとの軽い worker
 * （`autopilot-recheck`）だが、Status・🙋・目印のコメントを書くのは daemon（単一ライター）なので組みこみにする。
 */
const BUILTIN_TASKS = Object.freeze(['credential-expiry', 'judgment-check', 'seo-monthly', 'weekly-x-post', 'recheck']);

/**
 * タイムゾーンの表記（`+09:00` / `-05:30` / `Z`）を分に直す（純粋関数）。読めなければ null。
 * @param {string} tz
 * @returns {number|null}
 */
function parseTzOffset(tz) {
    if (tz == null || tz === '') return parseTzOffset(DEFAULT_TASK_TZ);
    if (tz === 'Z' || tz === 'UTC') return 0;
    const m = /^([+-])(\d{2}):?(\d{2})$/.exec(String(tz));
    if (!m) return null;
    const v = Number(m[2]) * 60 + Number(m[3]);
    return m[1] === '-' ? -v : v;
}

/** cron の 1 項目を数の集合にする。読めなければ null */
function parseCronField(s, min, max) {
    const out = new Set();
    for (const part of String(s).split(',')) {
        const m = /^(\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/.exec(part.trim());
        if (!m) return null;
        let lo = min;
        let hi = max;
        if (m[2] != null) {
            lo = Number(m[2]);
            hi = m[3] != null ? Number(m[3]) : (m[4] != null ? max : lo);
        }
        const step = m[4] != null ? Number(m[4]) : 1;
        if (!(step >= 1) || lo < min || hi > max || lo > hi) return null;
        for (let v = lo; v <= hi; v += step) out.add(v);
    }
    return out;
}

/**
 * 5 項目の cron 式（分 時 日 月 曜日）を読む（純粋関数）。曜日は 0〜7（0 と 7 が日曜）。
 * 日と曜日の両方が `*` でないときは、どちらかに当てはまれば実行する（一般的な cron と同じ）。
 * @param {string} expr
 * @returns {object|null} 読めなければ null
 */
function parseCron(expr) {
    const parts = String(expr || '').trim().split(/\s+/);
    if (parts.length !== 5) return null;
    const minute = parseCronField(parts[0], 0, 59);
    const hour = parseCronField(parts[1], 0, 23);
    const dom = parseCronField(parts[2], 1, 31);
    const month = parseCronField(parts[3], 1, 12);
    const dowRaw = parseCronField(parts[4], 0, 7);
    if (!minute || !hour || !dom || !month || !dowRaw) return null;
    const dow = new Set([...dowRaw].map((d) => (d === 7 ? 0 : d)));
    return { minute, hour, dom, month, dow, domAny: parts[2] === '*', dowAny: parts[4] === '*' };
}

/** その時刻の（タイムゾーンをずらした）各項目 */
function localParts(ms, tzMin) {
    const d = new Date(ms + tzMin * MINUTE_MS);
    return {
        minute: d.getUTCMinutes(), hour: d.getUTCHours(), dom: d.getUTCDate(),
        month: d.getUTCMonth() + 1, dow: d.getUTCDay(),
    };
}

function dayMatches(c, p) {
    if (!c.month.has(p.month)) return false;
    if (c.domAny && c.dowAny) return true;
    if (c.domAny) return c.dow.has(p.dow);
    if (c.dowAny) return c.dom.has(p.dom);
    return c.dom.has(p.dom) || c.dow.has(p.dow);
}

/**
 * `afterMs` より後で、cron 式に当てはまるいちばん近い時刻（分の頭）を返す（純粋関数）。
 * 日・時が当てはまらないときは日・時の単位で飛ばすので、1 年先まで探しても軽い。
 * @param {object} cron {@link parseCron} の戻り値
 * @param {number} afterMs
 * @param {number} tzMin タイムゾーン（分）
 * @returns {number|null}
 */
function nextCronRun(cron, afterMs, tzMin) {
    if (!cron) return null;
    let t = Math.floor(afterMs / MINUTE_MS) * MINUTE_MS + MINUTE_MS;
    const limit = afterMs + CRON_SEARCH_LIMIT_MS;
    while (t <= limit) {
        const p = localParts(t, tzMin);
        if (!dayMatches(cron, p)) {
            // 次の（ローカルの）日の 0:00 へ
            t += ((23 - p.hour) * 60 + (60 - p.minute)) * MINUTE_MS;
            continue;
        }
        if (!cron.hour.has(p.hour)) {
            t += (60 - p.minute) * MINUTE_MS;
            continue;
        }
        if (!cron.minute.has(p.minute)) {
            t += MINUTE_MS;
            continue;
        }
        return t;
    }
    return null;
}

/**
 * タスクの重さ（純粋関数・並列の計画 scheduler.js に渡す）。定義の `weight`（heavy|light）が最優先、
 * 無ければプロンプトの中身を Issue の本文と同じ表（`LOAD_PATTERNS`）で見る。手がかりが無ければ軽い。
 * @param {object} def
 * @returns {'heavy'|'light'}
 */
function taskWeight(def) {
    if (def && (def.weight === 'heavy' || def.weight === 'light')) return def.weight;
    const est = estimateWeight({ phase: 'verify', content: analyzeContent(def && def.title, (def && (def.prompt || def.promptFile)) || '') });
    return est.source === 'phase' ? 'light' : est.weight;
}

module.exports = {
    BUILTIN_TASKS,
    DEFAULT_TASK_TZ,
    parseTzOffset,
    parseCron,
    nextCronRun,
    taskWeight,
};
