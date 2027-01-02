'use strict';
/**
 * recheck.js — 外のもの（npm の新しい版・上流の直し・ほかのサービス）を待つ Issue の
 * 「確かめ直す日」の判断（純粋関数のみ・#4287）。
 *
 * 人間が Icebox / Backlog に置いた Issue の本文の行頭に、確かめ直す日と条件を書く:
 *   autopilot-recheck: 2026-12-23
 *   autopilot-recheck-what: <何を確かめるか（1 行）>
 * 日が来たら、daemon の組みこみのタスク `recheck`（実行は learn-tasks.js の `runRecheck`）が
 * 軽い worker（`autopilot-recheck`）に条件を確かめさせ、結果に応じて daemon が書く:
 *  - 進められる（ready）→ Status を Sprint Backlog に戻す
 *  - まだ（not-yet）   → 次の日を決めて置きなおす（間隔は 3 日から倍に、30 日まで）
 *  - 確かめられない（unknown）・回数の上限 → 🙋 で人間に返す
 * どの場合も、Bot が目印 `<!-- autopilot-recheck at=… from=… attempt=… state=… -->` 付きのコメントを書く。
 * 次の日・回数はこの目印（Bot が書いた最後のもの）が正で、daemon の状態ファイルに持たない
 * （再起動・開発者ごとの daemon に左右されないため）。本文の日（from）を人間が書きかえたら、目印より本文が勝つ。
 *
 * I/O・時計・乱数は持ち込まない（時刻は ms epoch を引数で受ける）。
 */

const { isAutopilotBot, sanitizeForSurface, escapeMarkers } = require('./phases');

/** 日付は JST で数える（人間が書く日は日本の日付） */
const RECHECK_TZ_MIN = 9 * 60;

/** 確かめ直す Status（人間が置いた保留の場所）。ほかの Status の Issue は autopilot が進めている */
const RECHECK_STATUSES = Object.freeze(['Icebox', 'Backlog']);

/** 1 回のタスクで確かめる Issue の上限（worker を 1 つずつ起こすので、長く枠を取らないため） */
const RECHECK_MAX_PER_RUN = 3;

/** 確かめる回数の上限（これに達したら、まだでも人間に返す。間隔の和で約 5 か月） */
const RECHECK_MAX_ATTEMPTS = 8;

/** worker が続けて失敗したら人間に返す回数（使用量の上限など一時的な失敗では返さないため 1 回にしない） */
const RECHECK_FAILURES_BEFORE_HITL = 3;

/** 間隔（日）の最初と上限 */
const RECHECK_FIRST_INTERVAL_DAYS = 3;
const RECHECK_MAX_INTERVAL_DAYS = 30;

const RECHECK_MARKER_PREFIX = '<!-- autopilot-recheck ';

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` が実在する日か */
function isValidDateKey(s) {
    const m = DATE_RE.exec(String(s || ''));
    if (!m) return false;
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() + 1 === Number(m[2]) && d.getUTCDate() === Number(m[3]);
}

/**
 * 本文の行頭のディレクティブ（`autopilot-recheck:` と `autopilot-recheck-what:`）を読む（純粋関数）。
 * 行頭だけで発火する（ほかのディレクティブと同じ形・HTML コメントの中とバッククォート囲みも可）。
 * @param {string|null|undefined} body
 * @returns {{at: string, what: (string|null)}|null} 日が無い・読めなければ null
 */
function parseRecheckDirective(body) {
    if (!body) return null;
    const m = /^(?:<!--\s*)?autopilot-recheck:\s*`?(\d{4}-\d{2}-\d{2})`?/im.exec(body);
    if (!m || !isValidDateKey(m[1])) return null;
    const w = /^(?:<!--\s*)?autopilot-recheck-what:[ \t]*([^\n]*?)[ \t]*(?:-->)?[ \t]*\r?$/im.exec(body);
    const what = w && w[1].trim() ? w[1].trim().slice(0, 500) : null;
    return { at: m[1], what };
}

/**
 * 目印（コメントの 1 行目）を作る（純粋関数）。
 * @param {{at: string, from: string, attempt: number, state: 'waiting'|'ready'|'unknown'}} rec
 * @returns {string}
 */
function recheckMarker(rec) {
    return `${RECHECK_MARKER_PREFIX}at=${rec.at} from=${rec.from} attempt=${rec.attempt} state=${rec.state} -->`;
}

/**
 * コメントの本文から目印を読む（純粋関数）。無ければ null。
 * @param {string} body
 * @returns {{at: string, from: string, attempt: number, state: string}|null}
 */
function parseRecheckMarker(body) {
    const m = /<!-- autopilot-recheck at=(\d{4}-\d{2}-\d{2}) from=(\d{4}-\d{2}-\d{2}) attempt=(\d+) state=(waiting|ready|unknown) -->/
        .exec(String(body || ''));
    if (!m) return null;
    return { at: m[1], from: m[2], attempt: Number(m[3]), state: m[4] };
}

/**
 * コメントの中から、autopilot の Bot が書いた最後の目印を返す（純粋関数・目印は Bot のものだけを信じる #2900）。
 * @param {{body: string, user: object}[]} comments 古い順
 * @returns {object|null}
 */
function latestRecheckRecord(comments) {
    let out = null;
    for (const c of comments || []) {
        if (!c || !isAutopilotBot(c.user)) continue;
        const rec = parseRecheckMarker(c.body);
        if (rec) out = rec;
    }
    return out;
}

/**
 * いまの予定を決める（純粋関数）。本文の日（from）と記録の from が同じなら記録に従い、違えば本文の日から数え直す。
 * 済んだ（ready）・人間に返した（unknown）ものは、人間が本文の日を書きかえるまで確かめない。
 * @param {{at: string}|null} directive
 * @param {{at: string, from: string, attempt: number, state: string}|null} record
 * @returns {{at: string, from: string, attempt: number, active: boolean}|null}
 */
function recheckSchedule(directive, record) {
    if (!directive) return null;
    if (record && record.from === directive.at) {
        return { at: record.at, from: record.from, attempt: record.attempt, active: record.state === 'waiting' };
    }
    return { at: directive.at, from: directive.at, attempt: 0, active: true };
}

/** ms epoch を JST の `YYYY-MM-DD` にする（純粋関数） */
function jstDateKey(ms) {
    return new Date(ms + RECHECK_TZ_MIN * 60 * 1000).toISOString().slice(0, 10);
}

/** 日が来たか（JST の今日が `at` 以後か） */
function isRecheckDue(at, nowMs) {
    return isValidDateKey(at) && jstDateKey(nowMs) >= at;
}

/** `YYYY-MM-DD` に n 日足す（純粋関数） */
function addDays(dateKey, n) {
    const m = DATE_RE.exec(dateKey);
    return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) + n * DAY_MS).toISOString().slice(0, 10);
}

/**
 * n 回目に確かめたあとの間隔（日）。3 → 6 → 12 → 24 → 30 → 30 …（純粋関数）
 * @param {number} attempt 確かめた回数（1 から）
 * @returns {number}
 */
function recheckIntervalDays(attempt) {
    const n = Math.max(1, Number(attempt) || 1);
    return Math.min(RECHECK_MAX_INTERVAL_DAYS, RECHECK_FIRST_INTERVAL_DAYS * 2 ** (n - 1));
}

/**
 * 確かめる Issue を選ぶ（純粋関数）。Status が Icebox / Backlog・予定が生きていて・日が来たものを、
 * 日の古い順に上限まで。
 * @param {{issue: number, status: string, schedule: object|null}[]} candidates
 * @param {number} nowMs
 * @param {{limit?: number}} [opts]
 * @returns {object[]}
 */
function selectDueRechecks(candidates, nowMs, opts = {}) {
    const limit = opts.limit == null ? RECHECK_MAX_PER_RUN : opts.limit;
    return (candidates || [])
        .filter((c) => c && RECHECK_STATUSES.includes(c.status) && c.schedule && c.schedule.active
            && isRecheckDue(c.schedule.at, nowMs))
        .sort((a, b) => (a.schedule.at < b.schedule.at ? -1 : a.schedule.at > b.schedule.at ? 1 : a.issue - b.issue))
        .slice(0, limit);
}

/**
 * worker の結果から、確かめた結果を読む（純粋関数）。形が違えば unknown（人間に返す側に倒す）。
 * @param {object|null} result
 * @returns {{outcome: 'ready'|'not-yet'|'unknown', findings: string}}
 */
function normalizeRecheckResult(result) {
    const r = result || {};
    const rc = r.recheck || {};
    const findings = String(rc.findings || r.reason || r.error || r.summary || '').trim().slice(0, 1500);
    if (r.signal === 'done' && ['ready', 'not-yet', 'unknown'].includes(rc.outcome)) {
        return { outcome: rc.outcome, findings };
    }
    return { outcome: 'unknown', findings };
}

/**
 * 確かめた結果から、daemon がすることを決める（純粋関数）。
 * 人間に返すとき、Icebox のままだと 🙋 を付けてもモニターの人間待ち（`humanWaitReason`・`humanAction`）に出ないので、
 * Backlog（🙋 付きで「人間の作業」の行に出る）へ移す。進められるときに 🙋 が残っている（Backlog の人間の作業など）なら、
 * Sprint Backlog + 🙋（ゴーサイン待ち）になるので、🙋 を外すと着手すると書く。
 * @param {{at: string, from: string, attempt: number}} schedule
 * @param {{outcome: string, findings: string}} res {@link normalizeRecheckResult}
 * @param {number} nowMs
 * 開いた PR がある Issue（review・verify などの質問から置いたもの・#4313）は、Sprint Backlog に戻すと
 * `phaseForItem` が implement から始め、PR を作り直そうとする。そこで Blocked・AI Status 空にする:
 * 🙋 なしなら Blocked の出口（#15）で address-review が PR の続きを受ける。人間に返すときも、Icebox からは
 * Backlog ではなく Blocked + 🙋（#14。Backlog から Sprint Backlog に動かされると同じく implement になる）。
 * @param {{status?: string, hitlLabel?: boolean, pr?: number|null}} [item] いまの Project の項目（Status・🙋 の有無）と開いた PR の番号
 * 🙋 で待たせるとき（`addHitl`、または進められるが 🙋 が付いたまま）PR にも 🙋 を付ける（`addPrHitl`）。
 * Blocked の解除は Issue・PR のどちらかに 🙋 が無ければ開く（`isHitlReleased` の OR）ので、PR に無いと人間を待たずに動き出す。
 * @returns {{action: 'ready'|'reschedule'|'hitl', intents: object[], addHitl: boolean, addPrHitl: number|null, comment: string, nextAt?: string}}
 */
function recheckOutcomePlan(schedule, res, nowMs, item = {}) {
    const pr = Number.isInteger(item.pr) && item.pr > 0 ? item.pr : null;
    const attempt = (schedule.attempt || 0) + 1;
    const today = jstDateKey(nowMs);
    const findings = escapeMarkers(sanitizeForSurface(res.findings || '（結果の説明なし）', 1500));
    const head = `## 🔁 確かめ直し（${attempt} 回目・${today}）`;
    const howToRestart = '確かめ直すときは、本文の `autopilot-recheck:` の日を書きかえてください（書きかえた日から数え直します）。';
    if (res.outcome === 'ready') {
        let line;
        if (pr) {
            line = `**進められます**。PR #${pr} が開いているので、Status を Blocked（AI Status 空）に戻しました。`
                + (item.hitlLabel
                    ? '🙋 が付いているので、🙋 を外すと autopilot が PR の続き（address-review）から始めます。'
                    : 'autopilot が PR の続き（address-review）から始めます（実装からやり直しません）。');
        } else {
            line = item.hitlLabel
                ? '**進められます**。Status を Sprint Backlog に戻しました。🙋 が付いているので、🙋 を外すと autopilot が着手します。'
                : '**進められます**。Status を Sprint Backlog に戻しました（autopilot が着手します）。';
        }
        return {
            action: 'ready', addHitl: false, addPrHitl: pr && item.hitlLabel ? pr : null,
            intents: [{ field: 'Status', value: pr ? 'Blocked' : 'Sprint Backlog' }, { field: 'AI Status', value: null }],
            comment: [recheckMarker({ at: today, from: schedule.from, attempt, state: 'ready' }), head, '', line,
                '', findings].join('\n'),
        };
    }
    if (res.outcome === 'not-yet' && attempt < RECHECK_MAX_ATTEMPTS) {
        const nextAt = addDays(today, recheckIntervalDays(attempt));
        return {
            action: 'reschedule', addHitl: false, addPrHitl: null, intents: [], nextAt,
            comment: [recheckMarker({ at: nextAt, from: schedule.from, attempt, state: 'waiting' }), head, '',
                `**まだ進められません**。次は ${nextAt} に確かめます。`, '', findings].join('\n'),
        };
    }
    const why = res.outcome === 'not-yet'
        ? `確かめる回数の上限（${RECHECK_MAX_ATTEMPTS} 回）に達しました。まだ進められません。`
        : '**確かめられませんでした**（条件が読めない・調べられない）。';
    const fromIcebox = item.status === 'Icebox';
    const to = pr ? 'Blocked' : 'Backlog';
    const moved = !fromIcebox ? ''
        : pr ? `・モニターの人間待ちに出すため Icebox から Blocked へ移しました。PR #${pr} が開いているので、🙋 を外すと PR の続き（address-review）から始めます`
            : '・モニターの人間待ちに出すため Icebox から Backlog へ移しました';
    return {
        action: 'hitl', addHitl: true, addPrHitl: pr,
        intents: fromIcebox ? [{ field: 'Status', value: to }, { field: 'AI Status', value: null }] : [],
        comment: [recheckMarker({ at: today, from: schedule.from, attempt, state: 'unknown' }), head, '',
            `${why}人間の判断を待ちます（🙋${moved}）。${howToRestart}`,
            '', findings].join('\n'),
    };
}

/**
 * 確かめた結果で Status を動かしうるか（純粋関数・#4313）。動かしうるときだけ daemon が開いた PR を調べる
 * （{@link recheckOutcomePlan} の戻し先が PR の有無で変わる）。「まだ」で次の日に置きなおすだけなら調べない（API を節約）。
 * @param {{attempt: number}} schedule
 * @param {{outcome: string}} res
 * @returns {boolean}
 */
function recheckNeedsPr(schedule, res) {
    if (!res || res.outcome !== 'not-yet') return true;
    return ((schedule && schedule.attempt) || 0) + 1 >= RECHECK_MAX_ATTEMPTS;
}

/**
 * worker に渡す、確かめることの文（純粋関数）。
 * @param {{issue: number, title: string, what: string|null}} p
 * @returns {string}
 */
function recheckPromptText(p) {
    const what = p.what
        ? `確かめること: ${p.what}`
        : '確かめること: 本文に `autopilot-recheck-what:` が無いので、Issue の本文から「何を待っているか」を読み取って確かめる。'
            + '読み取れなければ outcome を unknown にする。';
    return [`# 確かめ直し: #${p.issue} ${String(p.title || '').slice(0, 200)}`, '', what, ''].join('\n');
}

/**
 * タスクの結果の summary（モニターに出る・純粋関数）。
 * @param {{issue: number, action: string, nextAt?: string}[]} results
 * @returns {string}
 */
function recheckSummary(results) {
    if (!results || !results.length) return '確かめ直す日が来た Issue は無い';
    return results.map((r) => {
        if (r.action === 'ready') return r.pr ? `#${r.issue} 進められる（PR #${r.pr} の続きへ）` : `#${r.issue} 進められる（Sprint Backlog へ）`;
        if (r.action === 'reschedule') return `#${r.issue} まだ（次は ${r.nextAt}）`;
        if (r.action === 'hitl') return `#${r.issue} 人間に返した`;
        return `#${r.issue} 確かめられなかった（次の回にもう一度）`;
    }).join('・');
}

// ---- モニターの答えから「Icebox に置き、N 日後に確かめ直す」（#4299）
//
// worker の質問の選択肢に `recheck: {days, what?}` を付けると（形の検証は contract.js の questionListErrors）、
// 人間がモニターでその選択肢を選んで「答えて先へ進める」を押したとき、daemon（monitor-answers.js の
// proceedMonitorAnswer）が本文に日と確かめ方を書き、Status を Icebox にし、🙋 を外す。あとは上の確かめ直しが拾う。

/** 本文のディレクティブの行（消して置きかえる） */
const RECHECK_LINE_RE = /^(?:<!--\s*)?autopilot-recheck(?:-what)?:[^\n]*\n?/gim;

/**
 * 答えの中から、`recheck` の付いた選択肢を選んだものを返す（純粋関数）。日数が正しくないものは使わない。
 * @param {{questions: object[]}|null} entry 質問の置き場の 1 件
 * @param {{q: string, key: (string|null)}[]} records 答え
 * @returns {{q: string, key: string, days: number, what: (string|null)}|null}
 */
function recheckChoice(entry, records) {
    const byId = new Map(((entry && entry.questions) || []).map((q) => [q.id, q]));
    for (const r of records || []) {
        const q = r && r.key != null ? byId.get(r.q) : null;
        const o = q && (q.options || []).find((x) => x.key === r.key);
        const rc = o && o.recheck;
        if (!rc || !Number.isInteger(rc.days) || rc.days < 1) continue;
        // what は worker が書いたもので、daemon が本文とコメントに書く。GitHub に出す前に秘密を伏せる
        const what = typeof rc.what === 'string' && rc.what.trim() ? sanitizeForSurface(rc.what.trim(), 500) : null;
        return { q: r.q, key: r.key, days: rc.days, what };
    }
    return null;
}

/**
 * 本文の `autopilot-recheck:` / `autopilot-recheck-what:` の行を消し、末尾に新しい行を書く（純粋関数）。
 * what が無ければ前の本文の条件を残す。どちらも無ければ what の行を書かない。改行は空白にまとめる。
 * @param {string|null} body
 * @param {{at: string, what: (string|null)}} d
 * @returns {string}
 */
function withRecheckDirective(body, d) {
    const prev = parseRecheckDirective(body);
    const what = String(d.what || (prev && prev.what) || '').replace(/\s*[\r\n]+\s*/g, ' ').trim().slice(0, 500);
    const rest = String(body || '').replace(RECHECK_LINE_RE, '').replace(/\s+$/, '');
    const lines = [`autopilot-recheck: ${d.at}`, ...(what ? [`autopilot-recheck-what: ${what}`] : [])];
    return `${rest ? `${rest}\n\n` : ''}${lines.join('\n')}\n`;
}

/**
 * 「Icebox に置き、N 日後に確かめ直す」を選んだときに daemon がすること（純粋関数）。
 * 目印は waiting の 0 回目（from = at）を書く。前に同じ日で済んだ（ready / unknown）記録があっても、
 * Bot の最後の目印が新しい予定になるので、確かめ直しが止まらない。
 * @param {{days: number, what: (string|null)}} choice {@link recheckChoice}
 * @param {string|null} body いまの本文
 * @param {number} nowMs
 * @returns {{at: string, what: (string|null), body: string, intents: object[], comment: string}}
 */
function planRecheckPark(choice, body, nowMs) {
    const at = addDays(jstDateKey(nowMs), choice.days);
    const nextBody = withRecheckDirective(body, { at, what: choice.what });
    const what = parseRecheckDirective(nextBody).what;
    return {
        at, what, body: nextBody,
        intents: [{ field: 'Status', value: 'Icebox' }, { field: 'AI Status', value: null }],
        comment: [recheckMarker({ at, from: at, attempt: 0, state: 'waiting' }),
            '## 🔁 確かめ直しを待つ',
            '',
            `モニターの答えで、Icebox に置きました。**${at}** から AI が確かめ直します（本文の \`autopilot-recheck:\`）。`,
            what ? `確かめること: ${escapeMarkers(sanitizeForSurface(what, 500))}` : '確かめること: 本文から AI が読み取ります。',
            '',
            '進められると分かったら Sprint Backlog に戻します。日を変えるときは本文の `autopilot-recheck:` を書きかえてください。',
        ].join('\n'),
    };
}

/** モニターに出す確かめ直しの待ちの上限（モニターの欄が長くならないため） */
const RECHECK_WAITING_MAX = 50;

/**
 * 確かめ直しを待っている Issue の一覧（モニター用・純粋関数）。生きている予定だけを、次の日の早い順に。
 * @param {{issue: number, title: string, status: string, what: (string|null), schedule: object|null}[]} entries
 * @returns {{issue: number, title: string, status: string, at: string, attempt: number, what: (string|null)}[]}
 */
function recheckWaitingList(entries) {
    return (entries || [])
        .filter((e) => e && e.schedule && e.schedule.active)
        .sort((a, b) => (a.schedule.at < b.schedule.at ? -1 : a.schedule.at > b.schedule.at ? 1 : a.issue - b.issue))
        .slice(0, RECHECK_WAITING_MAX)
        .map((e) => ({ issue: e.issue, title: String(e.title || '').slice(0, 200), status: e.status,
            at: e.schedule.at, attempt: e.schedule.attempt || 0, what: e.what || null }));
}

module.exports = {
    RECHECK_TZ_MIN,
    RECHECK_STATUSES,
    RECHECK_MAX_PER_RUN,
    RECHECK_MAX_ATTEMPTS,
    RECHECK_FAILURES_BEFORE_HITL,
    RECHECK_MARKER_PREFIX,
    parseRecheckDirective,
    recheckMarker,
    parseRecheckMarker,
    latestRecheckRecord,
    recheckSchedule,
    isValidDateKey, jstDateKey,
    isRecheckDue,
    addDays,
    recheckIntervalDays,
    selectDueRechecks,
    normalizeRecheckResult,
    recheckOutcomePlan,
    recheckNeedsPr,
    recheckPromptText,
    recheckSummary,
    recheckChoice,
    withRecheckDirective,
    planRecheckPark,
    recheckWaitingList,
};
