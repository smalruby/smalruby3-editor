'use strict';
/**
 * epic-turn.js — 「AI が確かめ中・直し中・設計中」「設計の相談の答え待ち」の印の判断の純粋関数（#6030・EPIC #5985 の M5・M7）。
 *
 * 印は、EPIC の Issue に autopilot の Bot が 1 つだけ書くコメント。セッションの AI は `bin/epic-turn` で書きかえる。
 * autopilot の worker は書かない: 動いているかは daemon の実行中の一覧で分かり、落ちれば一覧から消えるので、印が残らない。
 * daemon は板を読み直すときに印を読み、止まったか（{@link boardTurn} の stale）まで決めて板の item の `turn` に載せる。
 * 画面の側では時計を見ない（GitHub を読めないあいだに、時計だけで人間の番へ変えないため・D38）。
 *
 * phases.js から読み込まれるので、phases.js を require しない（循環する）。I/O・`Date.now()` は持ち込まない。
 */

const { isArtifactUrl } = require('./current-status');
const { epicUnsplit } = require('./human-action');

/** 印の状態 → コメントに書く、人間が読む 1 行。reading は人間がモニターで「答えた」を押したときに daemon が書く */
const TURN_TEXT = {
    checking: '🤖 AI が確かめています。',
    fixing: '🤖 AI が直しています。',
    designing: '🤖 AI が設計しています。',
    asking: '🙋 人間の番です。設計の相談に答えてください。',
    reading: '🤖 AI が相談の答えを読んでいます。',
    done: '✅ AI の確かめ・直し・設計は終わりました。',
};
/** 道具（bin/epic-turn）で付けられる状態 */
const TOOL_STATES = ['checking', 'fixing', 'designing', 'asking', 'done'];
const CHECK_STATES = ['checking', 'fixing'];
const MARKER_RE = /^<!-- autopilot-turn state=([a-z]+) at=(\S+)((?: [a-z]+=\S+)*) -->/;
const NOTE_MAX = 60;

/** 印のコメントの頭。コメントを探すときに使う */
const TURN_MARKER = '<!-- autopilot-turn ';

// 値の中の `-->` で目印が閉じないように、`-` も替える
const pack = (s) => encodeURIComponent(s).replace(/-/g, '%2D');

/**
 * 道具の入力を確かめる。
 * @param {{issue:*, state:*, pr?:*, url?:*, note?:*}} p
 * @returns {{ok:true, issue:number, change:object}|{ok:false, error:string}}
 */
function normalizeTurnInput(p) {
    const no = (error) => ({ ok: false, error });
    const id = (v) => (/^#?[1-9]\d*$/.test(String(v)) ? Number(String(v).replace('#', '')) : null);
    if (!id(p.issue)) return no('EPIC の番号が要ります');
    if (!TOOL_STATES.includes(p.state)) return no(`状態は ${TOOL_STATES.join(' / ')} のどれかです`);
    if (p.pr != null && !id(p.pr)) return no('--pr は PR の番号です');
    if (p.url != null && !isArtifactUrl(p.url)) return no('--url は相談のページ（https://claude.ai/artifact/...）の URL です');
    if (p.state === 'asking' && p.url == null) return no('asking には --url <相談のページ> が要ります');
    const note = p.note == null ? null : String(p.note).replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX) || null;
    return { ok: true, issue: id(p.issue), change: { state: p.state, pr: p.pr == null ? null : id(p.pr), url: p.url == null ? null : p.url.trim(), note } };
}

/**
 * 次の印。最後に直した時刻（fixedAt）は、次の印にも引きつぐ（全部 OK のあとで直したものを、確かめずにマージしないため・D48）。
 * @param {object|null} prev いまの印
 * @param {{state:string, pr?:(number|null), url?:(string|null), note?:(string|null)}} change
 * @param {number} now ms
 * @returns {{state:string, at:number, fixedAt:(number|null), pr:(number|null), url:(string|null), note:(string|null)}}
 */
function nextTurn(prev, change, now) {
    const was = prev || {};
    const fixed = change.state === 'fixing' || was.state === 'fixing';
    return {
        state: change.state, at: now, fixedAt: fixed ? now : was.fixedAt || null,
        pr: change.pr || null, url: change.url || (change.state === 'reading' ? was.url : null) || null, note: change.note || null,
    };
}

/** 印のコメントの本文 */
function renderTurnComment(m) {
    const attrs = [m.fixedAt ? `fixed=${new Date(m.fixedAt).toISOString()}` : '', m.pr ? `pr=${m.pr}` : '', m.url ? `url=${pack(m.url)}` : '', m.note ? `note=${pack(m.note)}` : ''];
    const head = [`<!-- autopilot-turn state=${m.state} at=${new Date(m.at).toISOString()}`, ...attrs.filter(Boolean)].join(' ');
    const more = [m.note, m.pr ? `PR #${m.pr}` : '', m.url].filter(Boolean).join(' · ');
    return `${head} -->\n${TURN_TEXT[m.state]}${more ? ` ${more}` : ''}\n\n_モニターの「だれの番か」に使う印です。同じコメントを書きかえます（\`tools/autopilot/bin/epic-turn\`）。_`;
}

/**
 * コメントの本文から印を読む。形が違えば null。
 * @param {string} body
 * @returns {object|null} nextTurn と同じ形
 */
function parseTurnComment(body) {
    const m = MARKER_RE.exec(String(body || ''));
    if (!m || !Object.prototype.hasOwnProperty.call(TURN_TEXT, m[1]) || Number.isNaN(Date.parse(m[2]))) return null;
    const a = {};
    try {
        for (const kv of m[3].trim().split(' ').filter(Boolean)) a[kv.slice(0, kv.indexOf('='))] = decodeURIComponent(kv.slice(kv.indexOf('=') + 1));
    } catch { return null; }
    return {
        state: m[1], at: Date.parse(m[2]), fixedAt: Date.parse(a.fixed) || null, pr: /^\d+$/.test(a.pr || '') ? Number(a.pr) : null,
        url: isArtifactUrl(a.url) ? a.url : null, note: a.note ? a.note.slice(0, NOTE_MAX) : null,
    };
}

/** 2 つの印のうち新しいほう */
function newerTurn(a, b) {
    if (!a || !b) return a || b || null;
    return b.at > a.at ? b : a;
}

/**
 * コメントの並びから、いまの印を読む。Bot が書いたものだけを信じる（#2900）。
 * @param {Array<{body:string, user?:object, author?:object}>} comments
 * @param {function(object): boolean} isBot phases.js の isAutopilotBot
 * @returns {object|null}
 */
function latestTurn(comments, isBot) {
    return (comments || []).filter((c) => c && isBot(c.user || c.author)).map((c) => parseTurnComment(c.body)).reduce(newerTurn, null);
}

/** 受け入れ確認まで来ているか。確かめの印は、ここまで来た EPIC のものだけを使う（D23）。分解の前に付いた子は数えない（#5553） */
function isConfirming(it) {
    const sub = it.subIssues || {};
    return it.aiStatus === 'Release Check' || (sub.total > 0 && !epicUnsplit(it) && sub.completed >= sub.total);
}

/** 「AI が確かめ中・直し中」の印か */
function isCheckTurn(turn) {
    return Boolean(turn && CHECK_STATES.includes(turn.state));
}

/**
 * 板の item に載せる印。使わない印（終わり・作る段で付いた確かめ・worker の結果より前の確かめ）は null。
 * @param {object|null} mark
 * @param {{now:number, staleMs:number, floor:number, confirming:boolean, humanFirst?:boolean}} o floor はこの時刻までの確かめの印を使わない。
 *   humanFirst は受け入れ確認が人間の番（合意のあとの相談の印で、確認の行を隠さない・D18）
 * @returns {{state:string, at:number, stale:boolean, pr:(number|null), url:(string|null), note:(string|null)}|null}
 *   stale は「止まっているかもしれない」（D21・D38）。人間の答え待ち（asking）は、いくら待っても止まったと言わない
 */
function boardTurn(mark, { now, staleMs, floor, confirming, humanFirst }) {
    if (!mark || mark.state === 'done') return null;
    if (isCheckTurn(mark) ? !confirming || mark.at <= (floor || 0) : humanFirst && mark.state !== 'asking') return null;
    return { state: mark.state, at: mark.at, stale: mark.state !== 'asking' && now - mark.at >= staleMs, pr: mark.pr, url: mark.url, note: mark.note };
}

/**
 * 全部 OK のあとで直した（直している）ので、確かめ直すまでマージへ進めないか（D48）。
 * @param {{at?:number}|null} merge 全部 OK の材料（release-check-http.js の rememberReleaseMerge）
 * @param {object|null} mark
 * @returns {boolean}
 */
function mergeHeldByFix(merge, mark) {
    return Boolean(merge && mark && mark.fixedAt && mark.fixedAt > (merge.at || 0));
}

module.exports = {
    TURN_MARKER, TOOL_STATES, normalizeTurnInput, nextTurn, renderTurnComment, parseTurnComment, newerTurn, latestTurn, isConfirming, isCheckTurn,
    boardTurn, mergeHeldByFix,
};
