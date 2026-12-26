'use strict';
/**
 * credentials.js — Bot の鍵と読むだけの PAT の期限の見張り（純粋関数のみ・#3355）。
 *
 * Bot（GitHub App）の秘密鍵と、コンテナの読むだけの PAT は、目安 90 日ごとに取り替える
 * （`docs/github-app-bot/README.md` の「鍵のローテーション」）。期限が近づいたら、daemon が
 * 人間待ちの Issue を出す。ここはその判断だけを持つ（I/O は `credentials-io.js`）。
 *
 * **トークンや鍵の中身を扱わない**: 入力は API の応答の頭（ヘッダ）・日付だけのファイル・
 * ファイルの更新日時だけ。出力も「対象の名前・期限の日・残りの日数」だけ。
 *
 * I/O・時計・乱数は持ち込まない（時刻は ms epoch を引数で受ける）。
 */

const { isAutopilotBot } = require('./phases');

const DAY_MS = 24 * 60 * 60 * 1000;

/** Bot の鍵を取り替える間隔の目安（日）。鍵の一覧の API が無いので、取り替えた日 + これを期限とする */
const BOT_KEY_ROTATION_DAYS = 90;

/** 知らせの段。残りの日数がこれを「切った」（未満になった）とき、その段になる（人間の決定・2026-12-10） */
const ALERT_STAGES = Object.freeze([
    { stage: 'notice', below: 14 }, // 知らせ始め（Issue を作る）
    { stage: 'week', below: 7 }, // コメントを足す
    { stage: 'expired', below: 1 }, // 0 日を切った（期限の日を迎えた・過ぎた）。コメントを足す
]);

const STAGE_RANK = Object.freeze({ none: 0, notice: 1, week: 2, expired: 3 });

/** 人間待ちの Issue の目印（本文の 1 行目）。開発者ごとに daemon が動くので、担当を入れて分ける */
const CREDENTIAL_ALERT_MARKER_PREFIX = '<!-- autopilot-credential-rotation';

/** 閉じた・🙋 を外した Issue も探すときの search API の句。どの題（{@link renderAlertIssue}）にも入る */
const CREDENTIAL_ALERT_SEARCH_PHRASE = '取り替える';

/** どの対象をどの段まで知らせたかの目印（本文の 2 行目と、足したコメントの 1 行目） */
const CREDENTIAL_NOTICE_MARKER_PREFIX = '<!-- autopilot-credential-notice ';

/** 見張る対象の表示名 */
const CREDENTIAL_NAMES = Object.freeze({
    'bot-key': 'Bot の鍵',
    'read-pat': '読むだけの PAT',
});

/** ISO の日付（YYYY-MM-DD・UTC）。読めなければ null */
function isoDate(ms) {
    if (!Number.isFinite(ms)) return null;
    return new Date(ms).toISOString().slice(0, 10);
}

/**
 * `gh api -i` の出力の頭から、`github-authentication-token-expiration` の期限を読む（純粋関数）。
 * GitHub は期限のある PAT のときだけ、この頭を返す（例: `2027-03-01 09:00:00 +0900` / `... UTC`）。
 * 頭の名前の大文字・小文字は問わない。本文（空行のあと）は見ない。
 * @param {string} text `gh api -i` の stdout
 * @returns {number|null} 期限（ms epoch）。頭が無い・読めなければ null
 */
function parseTokenExpirationHeader(text) {
    const head = String(text || '').split(/\r?\n\r?\n/)[0];
    for (const line of head.split(/\r?\n/)) {
        const m = /^github-authentication-token-expiration:\s*(.+)$/i.exec(line.trim());
        if (!m) continue;
        const v = m[1].trim();
        // `2027-03-01 09:00:00 +0900` / `2027-03-01 00:00:00 UTC` を Date.parse が読める形に直す
        const p = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})\s*(UTC|Z|[+-]\d{2}:?\d{2})?$/.exec(v);
        if (p) {
            let tz = p[3] || 'Z';
            if (tz === 'UTC') tz = 'Z';
            else if (/^[+-]\d{4}$/.test(tz)) tz = `${tz.slice(0, 3)}:${tz.slice(3)}`;
            const ms = Date.parse(`${p[1]}T${p[2]}${tz}`);
            return Number.isFinite(ms) ? ms : null;
        }
        const ms = Date.parse(v);
        return Number.isFinite(ms) ? ms : null;
    }
    return null;
}

/**
 * 応答の頭に、トークンを使えたこと（HTTP の 2xx）が書かれているか（純粋関数）。
 * 認証に失敗した応答の頭から期限を読まないため。
 * @param {string} text
 * @returns {boolean}
 */
function isOkResponseHead(text) {
    const first = String(text || '').split(/\r?\n/)[0] || '';
    return /^HTTP\/[\d.]+\s+2\d\d\b/.test(first.trim());
}

/**
 * `rotated-at`（ホストのスキルが取り替えた日を書くファイル）を読む（純粋関数）。
 * 最初の空でない行の `YYYY-MM-DD`（その日の 0:00 UTC）。時刻が付いていれば ISO として読む。
 * @param {string} text
 * @returns {number|null}
 */
function parseRotatedAt(text) {
    const line = String(text || '').split(/\r?\n/).map((s) => s.trim()).find((s) => s && !s.startsWith('#'));
    if (!line) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(line)) {
        const ms = Date.parse(`${line}T00:00:00Z`);
        return Number.isFinite(ms) ? ms : null;
    }
    if (/^\d{4}-\d{2}-\d{2}[T ]/.test(line)) {
        const ms = Date.parse(line.replace(' ', 'T'));
        return Number.isFinite(ms) ? ms : null;
    }
    return null;
}

/**
 * 残りの日数（純粋関数）。期限の日を迎えると 0、過ぎると負。端数は切り捨て。
 * @param {number} expiresMs
 * @param {number} nowMs
 * @returns {number}
 */
function daysLeft(expiresMs, nowMs) {
    return Math.floor((expiresMs - nowMs) / DAY_MS);
}

/**
 * 集めた事実から、期限の一覧を作る（純粋関数）。
 * @param {{pat?: {expiresMs?: (number|null), unknown?: string, noExpiry?: boolean},
 *   bot?: {rotatedAtMs?: (number|null), keyMtimeMs?: (number|null), unknown?: string}}} facts
 * @param {number} nowMs
 * @returns {{generatedAt: string, credentials: object[]}}
 */
function buildExpiryReport(facts, nowMs) {
    const f = facts || {};
    const out = [];
    const bot = f.bot || {};
    const botBase = Number.isFinite(bot.rotatedAtMs) ? bot.rotatedAtMs : (Number.isFinite(bot.keyMtimeMs) ? bot.keyMtimeMs : null);
    if (botBase != null) {
        const exp = botBase + BOT_KEY_ROTATION_DAYS * DAY_MS;
        out.push({ id: 'bot-key', name: CREDENTIAL_NAMES['bot-key'], status: 'ok',
            source: Number.isFinite(bot.rotatedAtMs) ? 'rotated-at' : 'key-mtime',
            expiresAt: isoDate(exp), daysLeft: daysLeft(exp, nowMs) });
    } else {
        out.push({ id: 'bot-key', name: CREDENTIAL_NAMES['bot-key'], status: 'unknown',
            reason: bot.unknown || '取り替えた日も鍵のファイルも見つからない' });
    }
    const pat = f.pat || {};
    if (Number.isFinite(pat.expiresMs)) {
        out.push({ id: 'read-pat', name: CREDENTIAL_NAMES['read-pat'], status: 'ok', source: 'api-header',
            expiresAt: isoDate(pat.expiresMs), daysLeft: daysLeft(pat.expiresMs, nowMs) });
    } else if (pat.noExpiry) {
        out.push({ id: 'read-pat', name: CREDENTIAL_NAMES['read-pat'], status: 'no-expiry',
            reason: '期限の頭が無い（期限の無いトークン）' });
    } else {
        out.push({ id: 'read-pat', name: CREDENTIAL_NAMES['read-pat'], status: 'unknown',
            reason: pat.unknown || '期限を確かめられない' });
    }
    return { generatedAt: new Date(nowMs).toISOString(), credentials: out };
}

/** 残りの日数から知らせの段（純粋関数） */
function stageForDays(days) {
    let s = 'none';
    for (const a of ALERT_STAGES) if (days < a.below) s = a.stage;
    return s;
}

/** 人にやさしい 1 行ずつの文（`bin/credential-expiry` の既定の出力） */
function formatExpiryText(report) {
    return ((report && report.credentials) || []).map((c) => {
        if (c.status === 'ok') return `${c.name}\t${c.expiresAt}\t残り ${c.daysLeft} 日${c.source === 'key-mtime' ? '（鍵のファイルの更新日から推定）' : ''}`;
        return `${c.name}\t-\t${c.status === 'no-expiry' ? '期限なし' : '不明'}（${c.reason}）`;
    }).join('\n');
}

/** 開発者ごとの目印（本文の 1 行目） */
function credentialAlertMarker(assignee) {
    const who = String(assignee || '').replace(/[^A-Za-z0-9_.-]/g, '');
    return `${CREDENTIAL_ALERT_MARKER_PREFIX}${who ? ` assignee=${who}` : ''} -->`;
}

/** 知らせる段の書きかた: `<id>:<段>@<期限>`。期限も書くのは、取り替えて期限が延びたら、知らせていないものに戻すため */
function credentialNoticeMarker(due) {
    return `${CREDENTIAL_NOTICE_MARKER_PREFIX}stages=${due.map((c) => `${c.id}:${stageForDays(c.daysLeft)}@${c.expiresAt}`).join(',')} -->`;
}

/** 決まった行だけで目印を読む。無ければ null */
function parseCredentialNotice(line) {
    const m = /^<!-- autopilot-credential-notice stages=([a-z0-9:@,-]+) -->$/.exec(String(line || '').trim());
    if (!m) return null;
    const out = {};
    for (const part of m[1].split(',')) {
        const x = /^([a-z0-9-]+):(notice|week|expired)@(\d{4}-\d{2}-\d{2})$/.exec(part);
        if (x) out[x[1]] = { stage: x[2], expiresAt: x[3] };
    }
    return out;
}

/**
 * どの対象を、どの段まで知らせたか（純粋関数・#4646）。Bot の Issue の本文の 2 行目と、Bot のコメントの 1 行目の目印を
 * 古い順に重ねる。手元に記録を持たないので、daemon を作り直しても同じ段を 2 度知らせない。
 * @param {string} issueBody Bot が作った Issue の本文
 * @param {{body: string, user: object}[]} comments 古い順
 * @returns {Object<string, {stage: string, expiresAt: string}>|null} 目印が 1 つも無い（この形より前の Issue）なら null
 */
function credentialNotices(issueBody, comments) {
    const lines = [String(issueBody || '').split(/\r?\n/)[1],
        ...(comments || []).filter((c) => c && isAutopilotBot(c.user)).map((c) => String(c.body || '').split(/\r?\n/)[0])];
    const found = lines.map(parseCredentialNotice).filter(Boolean);
    return found.length ? Object.assign({}, ...found) : null;
}

function namesJoined(list) {
    const names = list.map((c) => c.name);
    return names.length <= 1 ? (names[0] || '') : `${names.slice(0, -1).join('、')}と${names[names.length - 1]}`;
}

/**
 * 人間待ちの Issue の題名と本文（純粋関数）。
 * @param {object[]} due 知らせる対象（status=ok で残りが 14 日を切ったもの）
 * @param {{assignee?: string}} opts
 * @returns {{title: string, body: string}}
 */
function renderAlertIssue(due, opts = {}) {
    const earliest = [...due].sort((a, b) => a.daysLeft - b.daysLeft)[0];
    const month = earliest ? earliest.expiresAt.slice(0, 7) : '';
    const title = `chore(security): ${namesJoined(due)}を${CREDENTIAL_ALERT_SEARCH_PHRASE}（${month}）`;
    const rows = due.map((c) => `| ${c.name} | ${c.expiresAt} | ${c.daysLeft} 日${c.source === 'key-mtime' ? '（鍵のファイルの更新日から推定）' : ''} |`);
    const body = [
        credentialAlertMarker(opts.assignee),
        credentialNoticeMarker(due),
        '',
        '## 目的',
        '',
        `${namesJoined(due)}の期限が近づいています（autopilot の定期タスク \`credential-expiry\` が見つけました）。`,
        '取り替えは**ホスト**で人間が行います（ホストの Claude のスキル `/rotate-credentials`）。コンテナでは行いません。',
        '',
        '| 対象 | 期限 | 残り |',
        '|---|---|---|',
        ...rows,
        '',
        '## すること',
        '',
        '- ホスト用の clone でホストの Claude を起動し、`/rotate-credentials` で取り替える。',
        '- Bot の鍵を替えたら、ホストの `~/.config/smalruby-bot/rotated-at` に取り替えた日（`YYYY-MM-DD`）を書く（スキルが書く）。',
        '- 済んだらこの Issue を閉じる。',
        '',
        '手順の正は `docs/github-app-bot/README.md` の「鍵のローテーション」。',
    ].join('\n');
    return { title, body };
}

/**
 * 段が進んだときに足すコメント（純粋関数）
 * @param {string} stage
 * @param {object[]} due
 * @returns {string}
 */
function renderAlertComment(stage, due) {
    const atStage = (below) => namesJoined(due.filter((c) => c.daysLeft < below)) || namesJoined(due);
    const head = stage === 'expired'
        ? `${atStage(1)}の期限が来ました（または過ぎました）。`
        : stage === 'week'
            ? `${atStage(7)}の期限まで 7 日を切りました。`
            : `${atStage(14)}の期限まで 14 日を切りました。`;
    const rows = due.map((c) => `- ${c.name}: ${c.expiresAt}（残り ${c.daysLeft} 日）`);
    return [head, '', ...rows, '', 'ホストの `/rotate-credentials` で取り替えてください。'].join('\n');
}

/**
 * 期限の一覧と、開いた知らせの Issue から、すること（純粋関数）。
 *  - 残りが 14 日を切ったものが無い → none
 *  - 開いた Issue が無い → create（いまの段で作る）
 *  - 開いた Issue があり、まだ知らせていない段（14 日・7 日・0 日）に進んだ対象がある → comment（その対象だけ）
 *  - それ以外 → none（同じ段・同じ対象で 2 度書かない）
 * @param {{credentials: object[]}} report
 * @param {{issue: number, notices: (object|null)}|null} open 開いた Issue と、知らせた段（{@link credentialNotices}）。
 *   notices が null なら、どの対象も 14 日の知らせは済んだとみなす（目印の無い古い Issue）
 * @param {{assignee?: string}} [opts]
 * @returns {{action: 'none'|'create'|'comment', stage: string, due: object[], title?: string,
 *   body?: string, comment?: string, issue?: number}}
 */
function credentialAlertPlan(report, open, opts = {}) {
    const due = ((report && report.credentials) || [])
        .filter((c) => c.status === 'ok' && stageForDays(c.daysLeft) !== 'none')
        .sort((a, b) => a.daysLeft - b.daysLeft);
    if (!due.length) return { action: 'none', stage: 'none', due };
    const stage = stageForDays(due[0].daysLeft);
    if (!open) return { action: 'create', stage, due, ...renderAlertIssue(due, opts) };
    const told = (c) => {
        if (!open.notices) return 'notice';
        const n = open.notices[c.id];
        return n && n.expiresAt === c.expiresAt ? n.stage : 'none';
    };
    const fresh = due.filter((c) => STAGE_RANK[stageForDays(c.daysLeft)] > STAGE_RANK[told(c)]);
    if (!fresh.length) return { action: 'none', stage, due, issue: open.issue };
    const comment = [credentialNoticeMarker(fresh), renderAlertComment(stageForDays(fresh[0].daysLeft), fresh)].join('\n');
    return { action: 'comment', stage, due, issue: open.issue, comment };
}

/**
 * 開いた Issue の一覧から、この担当の人間待ちの Issue（Bot が作り、本文の 1 行目が目印のもの）を選ぶ（純粋関数）。
 * 二重に Issue を作らないために使う（手元に記録は持たない・#4646）。書いた人は Bot だけを信じる。
 * @param {{number: number, state?: string, firstLine?: string, user?: object}[]} issues state が無ければ開いたもの
 * @param {string} [assignee]
 * @returns {number|null} いちばん新しい（番号の大きい）Issue の番号
 */
function pickCredentialAlertIssue(issues, assignee) {
    const marker = credentialAlertMarker(assignee);
    const hits = (issues || [])
        .filter((i) => i && Number.isInteger(i.number) && i.state !== 'closed' && String(i.firstLine || '').trim() === marker && isAutopilotBot(i.user))
        .map((i) => i.number);
    return hits.length ? Math.max(...hits) : null;
}

/**
 * 人間待ちの Issue を Project に入れるときのフィールド（「人間がする作業」の形・`.claude/rules/human-wait.md`）
 * @returns {{field: string, value: string}[]}
 */
function credentialAlertIntents() {
    return [{ field: 'Status', value: 'Backlog' }, { field: 'Kind', value: 'Issue' }];
}

/** タスクの結果の summary（モニターに出る・純粋関数） */
function credentialSummary(report, plan) {
    const parts = ((report && report.credentials) || []).map((c) => (c.status === 'ok'
        ? `${c.name} 残り ${c.daysLeft} 日（${c.expiresAt}）`
        : `${c.name} ${c.status === 'no-expiry' ? '期限なし' : '不明'}`));
    const act = plan && plan.action === 'create' ? ' → 人間待ちの Issue を作った'
        : plan && plan.action === 'comment' ? ` → #${plan.issue} にコメントを足した` : '';
    return `${parts.join('・')}${act}`;
}

module.exports = {
    DAY_MS,
    BOT_KEY_ROTATION_DAYS,
    ALERT_STAGES,
    CREDENTIAL_ALERT_MARKER_PREFIX,
    CREDENTIAL_ALERT_SEARCH_PHRASE,
    CREDENTIAL_NAMES,
    parseTokenExpirationHeader,
    isOkResponseHead,
    parseRotatedAt,
    daysLeft,
    stageForDays,
    buildExpiryReport,
    formatExpiryText,
    credentialAlertMarker,
    renderAlertIssue,
    renderAlertComment,
    credentialAlertPlan,
    credentialNotices,
    pickCredentialAlertIssue,
    credentialAlertIntents,
    credentialSummary,
};
