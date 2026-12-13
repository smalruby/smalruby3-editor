'use strict';
/**
 * api-ledger.js — GitHub API の呼び出しの記録（台帳）の判断ロジック（純粋関数・#2697）。
 *
 * 読み取りのトークンが GraphQL の 1 時間の上限（5000 点）を使い切り、autopilot や人間のボタンが
 * 失敗していた。何がどれだけ使っているかを数字で見るため、`project.js` の `gh()` を通る呼び出しを
 * 1 回 1 行で記録する。ここに置くのは、引数の書きかえ（応答の頭と GraphQL の点数を取る）・
 * 応答の読み取り・記録の 1 行の組み立て・集計。書き出し（ファイル・呼び出し元の名前の文脈）は
 * `api-ledger-io.js`。
 *
 * 記録には秘密を入れない: 引数・URL・応答の本文・エラーの文は書かず、呼び出し元の名前・
 * 種類・数字・失敗の種類だけを書く（`.claude/rules/autopilot/state-and-labels.md` の「機密のサニタイズ」）。
 *
 * I/O・時計・乱数は持ち込まない（時刻は引数で受ける）。
 * {@link renderApiUsageHtml} はモニターへ `fn.toString()` で埋め込むので、モジュールの外を参照しない。
 */

/** 記録のファイル（main checkout の tmp/ の下。1 行 1 件の JSON を追記する） */
const API_LEDGER_FILE = 'autopilot-api-ledger.jsonl';

/** 1 つのファイルの大きさの上限。超えたら `.1` へ移して新しく始める（古い `.1` は消える） */
const API_LEDGER_MAX_BYTES = 8 * 1024 * 1024;

/** 集計の時間の窓（直近 1 時間・24 時間） */
const API_USAGE_WINDOWS = [
    { key: '1h', label: '直近 1 時間', ms: 60 * 60 * 1000 },
    { key: '24h', label: '直近 24 時間', ms: 24 * 60 * 60 * 1000 },
];

/** GitHub の上限の窓の長さ（REST・GraphQL とも 1 時間。reset はその窓の終わり） */
const API_RATE_WINDOW_MS = 60 * 60 * 1000;

/** GraphQL の問い合わせに足す点数の欄 */
const RATE_LIMIT_SELECTION = 'rateLimit{cost remaining resetAt}';

/** 値を取る gh api のオプション（次の引数が値） */
const GH_API_VALUE_FLAGS = new Set(['-f', '-F', '--raw-field', '--field', '-H', '--header', '-X', '--method',
    '-q', '--jq', '-t', '--template', '--input', '-p', '--preview', '--hostname', '--cache']);

/**
 * 呼び出し元の名前を、記録に書いてよい形にそろえる（英数字と `_` `-` `:` `/` `.` だけ・80 字まで）。
 * 名前は人間がコードに書いたものだが、念のため秘密やパスの混入を防ぐ。
 * @param {*} name
 * @returns {string} 空なら `unknown`
 */
function sanitizeCallerName(name) {
    const s = String(name == null ? '' : name).replace(/[^A-Za-z0-9_:/.-]/g, '').slice(0, 80);
    return s || 'unknown';
}

/**
 * 文脈（`tick`・`refreshBoard` など）と関数の名前をつないで、記録の呼び出し元の名前にする。
 * @param {string[]} scopes 外側から順の文脈の名前
 * @param {string|null|undefined} caller 関数が付けた名前（無ければ引数から作った名前）
 * @returns {string}
 */
function composeCallerName(scopes, caller) {
    const parts = [...(Array.isArray(scopes) ? scopes : []), caller].filter((x) => x);
    return sanitizeCallerName(parts.join(':'));
}

/**
 * gh の引数から、呼び出しの種類を読む。
 * - `gh api graphql ...` は GraphQL、`gh api <path>` は REST。
 * - `gh project ...` / `gh pr ...` / `gh issue ...` など api 以外は、gh が中で GraphQL を使う。
 * @param {string[]} args
 * @returns {{api:boolean, kind:'rest'|'graphql', paginate:boolean, jq:boolean, rateLimitEndpoint:boolean, defaultCaller:string}}
 */
function classifyGhCall(args) {
    const a = Array.isArray(args) ? args.map(String) : [];
    if (a[0] !== 'api') {
        return { api: false, kind: 'graphql', paginate: false, jq: false, rateLimitEndpoint: false,
            defaultCaller: sanitizeCallerName(`gh-${a[0] || ''}-${a[1] || ''}`) };
    }
    let endpoint = null;
    for (let i = 1; i < a.length; i++) {
        if (GH_API_VALUE_FLAGS.has(a[i])) { i++; continue; }
        if (a[i].startsWith('-')) continue;
        endpoint = a[i];
        break;
    }
    const kind = endpoint === 'graphql' ? 'graphql' : 'rest';
    return {
        api: true,
        kind,
        paginate: a.includes('--paginate'),
        jq: a.includes('--jq') || a.includes('-q'),
        rateLimitEndpoint: endpoint === 'rate_limit',
        // 番号やブランチ名を名前に入れない（呼び出し元ごとにまとめるため・秘密を混ぜないため）
        defaultCaller: kind === 'graphql' ? 'gh-api-graphql'
            : sanitizeCallerName(`gh-api-${String(endpoint || '').split('?')[0].split('/').filter((p) => p && !/^\d+$/.test(p)).slice(-1)[0] || ''}`),
    };
}

/**
 * GraphQL の問い合わせ（mutation ではないもの）に点数の欄を足す。
 * 一番外の選択の閉じかっこの前に足すので、data の一番上に `rateLimit` が増える（呼び出し側は
 * 自分の欄だけを読むので影響しない）。足せないもの（mutation・既にあるもの）はそのまま返す。
 * @param {string} doc
 * @returns {{doc:string, injected:boolean}}
 */
function injectRateLimitSelection(doc) {
    const s = String(doc);
    if (!/^\s*(query\b|\{)/.test(s) || /\brateLimit\b/.test(s) || !/\}\s*$/.test(s)) return { doc: s, injected: false };
    return { doc: s.replace(/\}\s*$/, ` ${RATE_LIMIT_SELECTION}}`), injected: true };
}

/**
 * 記録のために gh の引数を書きかえる。
 * - `gh api` には `--include` を足し、応答の頭（`X-RateLimit-*`）と状態（304 など）を取る。
 * - GraphQL の問い合わせには点数の欄を足す（`--jq` で絞るものは本文に出ないので足さない）。
 * api 以外（`gh project item-list` など）は書きかえない（応答の頭が取れないので、前後の残りの差で推定する）。
 * 呼び出し側が自分で `--include` を付けたとき（ETag・Link を読む・#2698）は `callerIncluded` を立てる
 * （記録のために頭を読むが、呼び出し側には頭ごと返す）。
 * @param {string[]} args
 * @returns {{args:string[], included:boolean, callerIncluded:boolean, injected:boolean}}
 */
function instrumentGhArgs(args) {
    const call = classifyGhCall(args);
    const a = Array.isArray(args) ? args.map(String) : [];
    if (!call.api) return { args: a, included: false, callerIncluded: false, injected: false };
    const out = [...a];
    let injected = false;
    if (call.kind === 'graphql' && !call.jq && !call.paginate) {
        for (let i = 1; i < out.length - 1; i++) {
            if (!['-f', '-F', '--raw-field', '--field'].includes(out[i])) continue;
            if (!out[i + 1].startsWith('query=')) continue;
            const r = injectRateLimitSelection(out[i + 1].slice('query='.length));
            if (r.injected) { out[i + 1] = `query=${r.doc}`; injected = true; }
            break;
        }
    }
    const callerIncluded = out.includes('--include') || out.includes('-i');
    const included = !callerIncluded;
    if (included) out.splice(1, 0, '--include');
    return { args: out, included, callerIncluded, injected };
}

const STATUS_LINE_RE = /^HTTP\/[\d.]+ (\d{3})/;

/**
 * `gh api --include` の出力から、応答の頭を取り除いた本文と、応答ごとの状態・頭を読む。
 * `--paginate` ではページごとに頭が並ぶ。頭は「HTTP/x.y NNN」の行から空行まで。
 * @param {string} stdout
 * @returns {{body:string, responses:Array<{status:number, headers:object}>}}
 */
function parseIncludedOutput(stdout) {
    const text = String(stdout == null ? '' : stdout);
    const lines = text.split('\n');
    const body = [];
    const responses = [];
    let cur = null;
    for (const raw of lines) {
        const line = raw.replace(/\r$/, '');
        if (cur) {
            if (line === '') { cur = null; continue; }
            const m = /^([A-Za-z0-9-]+):\s*(.*)$/.exec(line);
            if (m) cur.headers[m[1].toLowerCase()] = m[2];
            continue;
        }
        const st = STATUS_LINE_RE.exec(line);
        if (st) {
            cur = { status: Number(st[1]), headers: {} };
            responses.push(cur);
            continue;
        }
        body.push(raw);
    }
    return { body: body.join('\n'), responses };
}

/**
 * 応答の頭から、残りの点数などを読む。
 * @param {object|null|undefined} headers 小文字のキー
 * @returns {{remaining:number|null, limit:number|null, used:number|null, reset:number|null, resource:string|null}}
 */
function rateFromHeaders(headers) {
    const h = headers || {};
    const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
    return {
        remaining: num(h['x-ratelimit-remaining']),
        limit: num(h['x-ratelimit-limit']),
        used: num(h['x-ratelimit-used']),
        reset: num(h['x-ratelimit-reset']),
        resource: h['x-ratelimit-resource'] ? String(h['x-ratelimit-resource']).replace(/[^a-z_]/gi, '') : null,
    };
}

/**
 * `gh api rate_limit` の応答から、GraphQL の残りを読む（api 以外の呼び出しの前後に使う）。
 * @param {string} text
 * @returns {{remaining:number, limit:number|null, used:number|null, reset:number|null, resource:string}|null}
 */
function graphqlRateFromRateLimitBody(text) {
    try {
        const j = JSON.parse(String(text));
        const g = j && j.resources && j.resources.graphql;
        if (!g || !Number.isFinite(g.remaining)) return null;
        return { remaining: g.remaining, limit: g.limit ?? null, used: g.used ?? null, reset: g.reset ?? null, resource: 'graphql' };
    } catch {
        return null;
    }
}

/**
 * GraphQL の本文から、足した点数の欄（`data.rateLimit.cost`）を読む。
 * 本文が 1 行目に JSON、続きにエラーという形のこともあるので、両方を試す。
 * @param {string} body
 * @returns {number|null}
 */
function graphqlCostFromBody(body) {
    const tryParse = (s) => { try { return JSON.parse(s); } catch { return null; } };
    const text = String(body == null ? '' : body).trim();
    const j = tryParse(text) || tryParse(text.split('\n')[0]);
    const c = j && j.data && j.data.rateLimit && j.data.rateLimit.cost;
    return Number.isFinite(c) ? c : null;
}

/**
 * 前後の残りの差から点数を推定する（`gh project item-list` など、点数の欄を足せない呼び出し）。
 * 窓（reset）が変わったとき・差が負のときは分からない（null）。同じトークンをほかで同時に
 * 使うと差に混ざるので、印（`estimate`）を付けて記録する。
 * @param {{remaining:number, reset:number|null}|null} before
 * @param {{remaining:number, reset:number|null}|null} after
 * @returns {number|null}
 */
function estimateCost(before, after) {
    if (!before || !after) return null;
    if (before.reset != null && after.reset != null && before.reset !== after.reset) return null;
    const d = before.remaining - after.remaining;
    return Number.isFinite(d) && d >= 0 ? d : null;
}

/**
 * 1 回の呼び出しを、記録の 1 行にする。秘密（引数・本文・エラーの文）は入れない。
 * @param {object} p
 * @param {number} p.atMs 呼んだ時刻
 * @param {number} p.durationMs かかった時間
 * @param {string} p.tokenKind `bot` / `read` / `board` / `unknown`
 * @param {string|null} p.tokenId トークンの指紋（同じトークンの残りをまとめるため。値そのものではない）
 * @param {string} p.caller 呼び出し元の名前
 * @param {{api:boolean, kind:string, rateLimitEndpoint:boolean}} p.call {@link classifyGhCall}
 * @param {Array<{status:number, headers:object}>} [p.responses] `--include` で読んだ応答
 * @param {number|null} [p.graphqlCost] 本文の点数（足した欄）
 * @param {object|null} [p.before] 前の残り（api 以外）
 * @param {object|null} [p.after] 後の残り（api 以外）
 * @param {boolean} p.ok 成功したか
 * @param {boolean} [p.rateLimited] 上限で失敗したか
 * @param {boolean} [p.fallback] 上限に当たって Bot へ切りかえた呼び出しか（#2690）
 * @returns {object}
 */
function buildLedgerRecord(p) {
    const responses = Array.isArray(p.responses) ? p.responses : [];
    const last = responses.length ? responses[responses.length - 1] : null;
    // 残りの出どころ: 応答の頭（実測）か、前後に見た `gh api rate_limit`。rate_limit の GraphQL は、
    // 実際の応答の頭と違う数（別の窓）を返すことがあるので、集計の「autopilot の外」には使わない
    let rate = last ? rateFromHeaders(last.headers) : null;
    let rateSource = rate ? 'headers' : null;
    if (!rate && p.after) { rate = { ...p.after }; rateSource = 'rate_limit'; }
    let cost = null;
    let costSource = 'unknown';
    if (p.call.rateLimitEndpoint) {
        cost = 0;
        costSource = 'measured';
    } else if (p.call.api && p.call.kind === 'rest') {
        // REST は 1 回 1 点。304（変わっていない）は点数を使わない
        if (responses.length) {
            cost = responses.filter((r) => r.status !== 304).length;
            costSource = 'measured';
        } else if (p.ok) {
            cost = 1;
            costSource = 'estimate';
        }
    } else if (Number.isFinite(p.graphqlCost)) {
        cost = p.graphqlCost;
        costSource = 'measured';
    } else {
        const est = estimateCost(p.before, p.after);
        if (est != null) {
            cost = est;
            costSource = 'estimate';
        }
    }
    const statuses = responses.map((r) => r.status);
    return {
        at: new Date(p.atMs).toISOString(),
        tokenKind: ['bot', 'read', 'board'].includes(p.tokenKind) ? p.tokenKind : 'unknown',
        tokenId: p.tokenId ? String(p.tokenId).replace(/[^0-9a-f]/g, '').slice(0, 12) || null : null,
        api: p.call.kind,
        caller: sanitizeCallerName(p.caller),
        cost,
        costSource,
        status: statuses.length ? statuses[statuses.length - 1] : null,
        requests: responses.length || null,
        remaining: rate ? rate.remaining : null,
        limit: rate ? rate.limit : null,
        used: rate ? rate.used : null,
        reset: rate ? rate.reset : null,
        resource: rate && rate.resource ? rate.resource : (p.call.kind === 'graphql' ? 'graphql' : null),
        rateSource,
        ok: Boolean(p.ok),
        rateLimited: Boolean(p.rateLimited),
        fallback: Boolean(p.fallback),
        ms: Math.max(0, Math.round(p.durationMs || 0)),
    };
}

/**
 * 記録のファイルを `.1` へ移すかを決める。
 * @param {number} sizeBytes いまの大きさ
 * @param {number} [maxBytes]
 * @returns {boolean}
 */
function shouldRotateLedger(sizeBytes, maxBytes = API_LEDGER_MAX_BYTES) {
    return Number.isFinite(sizeBytes) && sizeBytes >= maxBytes;
}

/**
 * 記録の JSONL を読み、壊れた行を捨てて配列にする。
 * @param {string} text
 * @returns {object[]}
 */
function parseLedgerLines(text) {
    const out = [];
    for (const line of String(text || '').split('\n')) {
        if (!line.trim()) continue;
        try {
            const r = JSON.parse(line);
            if (r && typeof r.at === 'string') out.push(r);
        } catch { /* 書きかけの行などは捨てる */ }
    }
    return out;
}

/** 呼び出し元・トークン別の集計の 1 行を足す */
function addTo(map, key, r, extra) {
    const cur = map.get(key) || { ...extra, calls: 0, cost: 0, estimated: 0, unknownCost: 0, rateLimited: 0, failures: 0 };
    cur.calls += 1;
    if (Number.isFinite(r.cost)) cur.cost += r.cost; else cur.unknownCost += 1;
    if (r.costSource === 'estimate') cur.estimated += 1;
    if (r.rateLimited) cur.rateLimited += 1;
    if (!r.ok) cur.failures += 1;
    map.set(key, cur);
}

const byCostDesc = (a, b) => (b.cost - a.cost) || (b.calls - a.calls);

/**
 * 記録を集計する（`GET /api-usage`）。
 * - 窓（1 時間・24 時間）ごとに、トークン別・呼び出し元別の点数と回数、上限で失敗した回数、
 *   Bot へ切りかえた回数（#2690）を出す。呼び出し元はいちばん使っているものが上。
 * - トークン（指紋）と資源（`graphql` / `core`）ごとに、応答の頭で見た（`rateSource: headers`）最新の残りと、同じ窓
 *   （同じ reset か、reset の 1 時間前から観測まで）で autopilot が使った点数の合計を並べ、差を「autopilot の外で使われた分」とする。
 * @param {object[]} records {@link buildLedgerRecord} の行
 * @param {number} nowMs
 * @returns {object}
 */
function summarizeApiUsage(records, nowMs) {
    const rows = (Array.isArray(records) ? records : [])
        .map((r) => ({ ...r, atMs: Date.parse(r.at) }))
        .filter((r) => Number.isFinite(r.atMs) && r.atMs <= nowMs);
    const windows = API_USAGE_WINDOWS.map((w) => {
        const inWin = rows.filter((r) => r.atMs > nowMs - w.ms);
        const byToken = new Map();
        const byCaller = new Map();
        let cost = 0;
        for (const r of inWin) {
            if (Number.isFinite(r.cost)) cost += r.cost;
            addTo(byToken, `${r.tokenKind}|${r.api}`, r, { tokenKind: r.tokenKind, api: r.api });
            addTo(byCaller, `${r.caller}|${r.tokenKind}|${r.api}`, r, { caller: r.caller, tokenKind: r.tokenKind, api: r.api });
        }
        return {
            key: w.key,
            label: w.label,
            calls: inWin.length,
            cost,
            rateLimited: inWin.filter((r) => r.rateLimited).length,
            fallbacks: inWin.filter((r) => r.fallback).length,
            failures: inWin.filter((r) => !r.ok).length,
            byToken: [...byToken.values()].sort(byCostDesc),
            byCaller: [...byCaller.values()].sort(byCostDesc),
        };
    });
    // 残りの実測: トークンと資源ごとに最新の観測。reset が過ぎたものは出さない
    const latest = new Map();
    for (const r of rows) {
        if (!Number.isFinite(r.remaining) || !r.resource || r.rateSource !== 'headers') continue;
        const key = `${r.tokenId || r.tokenKind}|${r.resource}`;
        const cur = latest.get(key);
        if (!cur || r.atMs >= cur.atMs) latest.set(key, r);
    }
    const remaining = [];
    for (const [key, r] of latest) {
        const resetMs = Number.isFinite(r.reset) ? r.reset * 1000 : null;
        if (resetMs != null && resetMs <= nowMs) continue;
        // 同じ窓の autopilot の分は、reset の一致に加えて時刻でも選ぶ（窓は reset の 1 時間前から観測まで）。
        // reset の一致だけだと、`gh api rate_limit` で見た（別の reset を返すことがある）api 以外の呼び出し
        // （item-list など）が落ち、「autopilot の外」が大きく出てしまう
        const windowStart = (resetMs != null ? resetMs : r.atMs) - API_RATE_WINDOW_MS;
        const same = rows.filter((x) => `${x.tokenId || x.tokenKind}|${x.resource}` === key && x.atMs <= r.atMs
            && ((r.reset != null && x.reset === r.reset) || x.atMs > windowStart));
        const autopilotCost = same.reduce((s, x) => s + (Number.isFinite(x.cost) ? x.cost : 0), 0);
        const kinds = [...new Set(same.map((x) => x.tokenKind))].sort();
        const used = Number.isFinite(r.used) ? r.used
            : (Number.isFinite(r.limit) ? r.limit - r.remaining : null);
        remaining.push({
            tokenKinds: kinds,
            resource: r.resource,
            remaining: r.remaining,
            limit: Number.isFinite(r.limit) ? r.limit : null,
            used,
            resetAt: resetMs != null ? new Date(resetMs).toISOString() : null,
            observedAt: r.at,
            autopilotCost,
            outside: used != null ? Math.max(0, used - autopilotCost) : null,
        });
    }
    remaining.sort((a, b) => (a.remaining - b.remaining));
    return { generatedAt: new Date(nowMs).toISOString(), windows, remaining };
}

/**
 * モニターの「API の使い方」に出す HTML（表）を作る。モニターへ埋め込むので、外を参照しない。
 * @param {object|null} summary {@link summarizeApiUsage} の結果
 * @returns {string}
 */
function renderApiUsageHtml(summary) {
    const e = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const n = (v) => (v == null ? '—' : String(v));
    const tokenName = (k) => ({ bot: 'Bot', read: '読み取り（個人）', board: 'ボード（Bot）', unknown: '不明' }[k] || k);
    if (!summary || !Array.isArray(summary.windows)) return '<p class="muted">記録がまだありません。</p>';
    let html = '';
    const rem = Array.isArray(summary.remaining) ? summary.remaining : [];
    html += '<h4>いまの残り（応答の頭の実測）</h4>';
    if (!rem.length) {
        html += '<p class="muted">まだ観測していません。</p>';
    } else {
        html += '<table class="apiu" data-testid="api-usage-remaining"><thead><tr><th>トークン</th><th>種類</th><th>残り</th><th>使用</th>'
            + '<th>autopilot</th><th>autopilot の外</th><th>戻る時刻</th></tr></thead><tbody>';
        for (const r of rem) {
            html += '<tr><td>' + e(r.tokenKinds.map(tokenName).join('・')) + '</td><td>' + e(r.resource) + '</td>'
                + '<td>' + e(n(r.remaining)) + (r.limit ? ' / ' + e(r.limit) : '') + '</td><td>' + e(n(r.used)) + '</td>'
                + '<td>' + e(r.autopilotCost) + '</td><td' + (r.outside ? ' class="warn"' : '') + '>' + e(n(r.outside)) + '</td>'
                + '<td>' + e(r.resetAt ? new Date(Date.parse(r.resetAt) + 9 * 3600 * 1000).toISOString().slice(11, 16) + ' JST' : '—') + '</td></tr>';
        }
        html += '</tbody></table>';
    }
    for (const w of summary.windows) {
        html += '<h4>' + e(w.label) + '</h4>'
            + '<p class="small">呼び出し ' + e(w.calls) + ' 回 · ' + e(w.cost) + ' 点 · 上限で失敗 ' + e(w.rateLimited)
            + ' 回 · Bot へ切りかえ ' + e(w.fallbacks) + ' 回 · 失敗 ' + e(w.failures) + ' 回</p>';
        if (!w.byCaller.length) { html += '<p class="muted">この時間の呼び出しはありません。</p>'; continue; }
        html += '<table class="apiu" data-testid="api-usage-' + e(w.key) + '"><thead><tr><th>呼び出し元</th><th>トークン</th><th>種類</th>'
            + '<th>点数</th><th>回数</th><th>推定</th><th>上限で失敗</th></tr></thead><tbody>';
        for (const c of w.byCaller) {
            html += '<tr><td><code>' + e(c.caller) + '</code></td><td>' + e(tokenName(c.tokenKind)) + '</td><td>' + e(c.api) + '</td>'
                + '<td>' + e(c.cost) + (c.unknownCost ? '<span class="muted">（+不明 ' + e(c.unknownCost) + '）</span>' : '') + '</td>'
                + '<td>' + e(c.calls) + '</td><td>' + e(c.estimated) + '</td><td>' + e(c.rateLimited) + '</td></tr>';
        }
        html += '</tbody></table>';
    }
    return html;
}

module.exports = {
    API_LEDGER_FILE, API_LEDGER_MAX_BYTES, API_USAGE_WINDOWS, RATE_LIMIT_SELECTION,
    sanitizeCallerName, composeCallerName, classifyGhCall, injectRateLimitSelection, instrumentGhArgs,
    parseIncludedOutput, rateFromHeaders, graphqlRateFromRateLimitBody, graphqlCostFromBody, estimateCost,
    buildLedgerRecord, shouldRotateLedger, parseLedgerLines, summarizeApiUsage, renderApiUsageHtml,
};
