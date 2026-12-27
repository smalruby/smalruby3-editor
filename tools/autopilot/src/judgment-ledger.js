'use strict';
/**
 * judgment-ledger.js — AI が迷った判断と、見送り（not-adopted）の判断の台帳の判断（純粋関数のみ・#4281）。
 *
 * 人間の決め（2026-12-19）: リリース確認の「おまかせでよい」に AI の判断（ai-decision）が EPIC ごとに 50〜60 件出て、
 * 人間が確認しきれない。そこで ai-decision は確認ページから外し（`release-page.js`）、かわりに AI が**迷った判断**
 * （おすすめを選んだが、人間なら別の案を選ぶかもしれないもの）と**見送りの判断**を、この台帳に書きためる。
 * 同じ鍵（または台帳の合計）が一定の数に達したら、daemon の組みこみのタスク（`judgment-check`）が人間に質問を出す。
 * 人間の答えは、AI から見た人間の判断の手本（{@link JUDGMENT_PERSONA_DOC}）に書き、review・address-review が読む。
 * 台帳 → 確かめ → 手本 → 判断、のサイクルで、人間が判断する数を減らす。
 *
 * 形は見送った FYI の台帳（`fyi-skips.js`）を下敷きにする。鍵は `<分野>/<種類>`（分野は `.claude/rules/<area>/` と同じ名前）。
 * 台帳は 1 行 1 件の JSON で、`type:"judgment"`（判断 1 件）と `type:"asked"`（人間に聞いた印。聞いた判断の id を持つ）を並べる。
 *
 * I/O・時計・乱数は持ち込まない（置き場の読み書きは `judgment-ledger-io.js`）。
 */

const { isAutopilotBot } = require('./phases');
const { normalizeAreas } = require('./learnings');
const { FYI_CATEGORIES } = require('./fyi-skips');
const { findEpicDecisionsComment, parseEpicDecisionsData } = require('./epic-flow');

/** 台帳の置き場（repo 相対・gitignore 済みの tmp/ 配下。main checkout に置き、worktree をまたいで数える） */
const JUDGMENTS_FILE = 'tmp/autopilot-judgments.jsonl';

/** 人間の判断の手本（人間の答えを書く文書。review・address-review のプロンプトが読む） */
const JUDGMENT_PERSONA_DOC = 'docs/autopilot/judgment-persona.md';

/** 判断の種類: unsure = 迷った判断 / not-adopted = 見送った指摘 */
const JUDGMENT_KINDS = ['unsure', 'not-adopted'];

/**
 * 鍵の後ろ半分。FYI の台帳の種類に、判断だけにあるものを足す。足すときは docs/autopilot/README.md の「迷った判断の台帳」も直す。
 * - spec: 仕様の選択（どちらの挙動にするか）
 * - behavior: 利用者から見える振る舞いに関わるもの
 * - fyi-skip / question-skip: 過去の EPIC から取り込んだ見送り（分野と種類が分からないもの）
 */
const JUDGMENT_CATEGORIES = [...FYI_CATEGORIES.filter((c) => c !== 'other'), 'spec', 'behavior', 'fyi-skip', 'question-skip', 'other'];

/** 1 つの鍵で、まだ聞いていない判断がこの数に達したら聞く */
const DEFAULT_JUDGMENT_ASK_THRESHOLD = 3;
/** 台帳の合計（まだ聞いていないもの）がこの数に達したら、鍵の数に関わらず多い鍵から聞く */
const DEFAULT_JUDGMENT_TOTAL_THRESHOLD = 10;
/** 1 問に並べる具体例の数 */
const MAX_EXAMPLES = 3;
/** 1 回の確かめで聞く鍵の数（質問の数） */
const MAX_KEYS_PER_CHECK = 5;

const MAX_TEXT = 600;
const REF_RE = /^[A-Za-z]{1,4}\d{1,4}$/;
const KEY_RE = /^[a-z0-9][a-z0-9-]*\/[a-z0-9-]+$/;

/** 確かめの Issue を探すときの search API の句。どの題（{@link judgmentCheckPlan}）にも入る */
const JUDGMENT_CHECK_SEARCH_PHRASE = 'AI の迷った判断を確かめる';

const JUDGMENT_CHECK_MARKER_RE = /^<!-- autopilot-judgment-check (?:assignee=(\S+) )?keys=\S* -->$/;

/** 確かめの Issue の本文の 1 行目の目印。台帳は開発者ごとなので、担当も書く（#4646） */
function judgmentCheckMarker(keys, assignee) {
    const who = String(assignee || '').replace(/[^A-Za-z0-9_.-]/g, '');
    return `<!-- autopilot-judgment-check ${who ? `assignee=${who} ` : ''}keys=${(keys || []).join(',')} -->`;
}

/**
 * 一覧から、この担当の開いた確かめの Issue（Bot が作ったもの）を選ぶ（純粋関数・#4646）。担当の無い目印（この形より前の
 * もの）は、だれの担当でも当てはまるとみなす（二重に聞かない側）。
 * @param {{number: number, state?: string, firstLine?: string, user?: object}[]} issues state が無ければ開いたもの
 * @param {string} [assignee]
 * @returns {number|null} いちばん新しい Issue の番号
 */
function pickJudgmentCheckIssue(issues, assignee) {
    const hits = (issues || []).filter((i) => {
        if (!i || !Number.isInteger(i.number) || i.state === 'closed' || !isAutopilotBot(i.user)) return false;
        const m = JUDGMENT_CHECK_MARKER_RE.exec(String(i.firstLine || '').trim());
        return Boolean(m) && (!m[1] || !assignee || m[1] === assignee);
    }).map((i) => i.number);
    return hits.length ? Math.max(...hits) : null;
}

const oneLine = (s, max = MAX_TEXT) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, max);
const num = (v) => (v != null && v !== '' && Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);

/**
 * 似たものをまとめる鍵（純粋関数）。分野は最初の 1 つ、種類は一覧に無ければ `other`。
 * @param {{area?:string, areas?:string[]|string, category?:string}} p
 * @returns {string}
 */
function judgmentKey(p) {
    const src = (p && (p.areas != null ? p.areas : p.area)) || '';
    const area = normalizeAreas(src)[0];
    const c = String((p && p.category) || '').trim().toLowerCase();
    return `${area}/${JUDGMENT_CATEGORIES.includes(c) ? c : 'other'}`;
}

/**
 * 判断 1 件の id（純粋関数）。同じ PR の同じ指摘（ref）は同じ id にして、再レビューで書き直しても二重に数えない。
 * ref が無いときは題で見分ける。
 * @param {object} e
 * @returns {string}
 */
function judgmentId(e) {
    const where = e.pr ? `pr${e.pr}` : e.issue ? `i${e.issue}` : `e${e.epic || 0}`;
    return `${e.key}#${where}:${e.ref || oneLine(e.title, 80)}`;
}

/**
 * 入力から台帳の 1 件（判断）を作る（純粋関数）。時刻は引数で受ける。
 * @param {{kind?:string, area?:string, category?:string, title:string, chosen?:string, alternatives?:string[]|string,
 *   reason?:string, epic?:number, issue?:number, pr?:number, ref?:string}} input
 * @param {{nowMs:number}} opts
 * @returns {object}
 */
function newJudgmentEntry(input, opts) {
    const i = input || {};
    const area = normalizeAreas(i.area || i.areas || '')[0];
    const c = String(i.category || '').trim().toLowerCase();
    const alts = Array.isArray(i.alternatives) ? i.alternatives : i.alternatives ? String(i.alternatives).split(/\s*[|｜]\s*/) : [];
    const e = {
        type: 'judgment',
        kind: JUDGMENT_KINDS.includes(i.kind) ? i.kind : 'unsure',
        key: judgmentKey({ area, category: c }),
        area,
        category: JUDGMENT_CATEGORIES.includes(c) ? c : 'other',
        title: oneLine(i.title, 300),
        chosen: i.chosen ? oneLine(i.chosen) : null,
        alternatives: alts.map((a) => oneLine(a, 300)).filter(Boolean).slice(0, 5),
        reason: i.reason ? oneLine(i.reason) : null,
        epic: num(i.epic),
        issue: num(i.issue),
        pr: num(i.pr),
        ref: i.ref && REF_RE.test(String(i.ref)) ? String(i.ref) : null,
        createdAt: new Date(opts.nowMs).toISOString(),
    };
    e.id = judgmentId(e);
    return e;
}

/**
 * 人間に聞いた印を作る（純粋関数）。
 * @param {{key:string, ids:string[], issue?:number}} input
 * @param {{nowMs:number}} opts
 * @returns {object}
 */
function newAskedEntry(input, opts) {
    return {
        type: 'asked',
        key: String(input.key || ''),
        ids: (input.ids || []).map(String),
        issue: num(input.issue),
        createdAt: new Date(opts.nowMs).toISOString(),
    };
}

/**
 * 台帳の 1 件を検証する（純粋関数）。
 * @param {object} e
 * @returns {{ok:boolean, errors:string[]}}
 */
function validateJudgment(e) {
    const errors = [];
    if (!e || typeof e !== 'object') return { ok: false, errors: ['entry is not an object'] };
    if (typeof e.key !== 'string' || !KEY_RE.test(e.key)) errors.push('key must be <area>/<category>');
    if (typeof e.createdAt !== 'string' || !Number.isFinite(Date.parse(e.createdAt))) errors.push('createdAt must be a time');
    if (e.type === 'asked') {
        if (!Array.isArray(e.ids)) errors.push('ids must be an array');
    } else if (e.type === 'judgment') {
        if (!JUDGMENT_KINDS.includes(e.kind)) errors.push(`kind must be one of ${JUDGMENT_KINDS.join('|')}`);
        if (typeof e.title !== 'string' || !e.title) errors.push('title must be a non-empty string');
        if (!e.issue && !e.pr && !e.epic) errors.push('one of epic / issue / pr is required');
        if (typeof e.id !== 'string' || !e.id) errors.push('id is required');
    } else errors.push('type must be judgment | asked');
    return { ok: errors.length === 0, errors };
}

/**
 * 台帳の中身（1 行 1 件の JSON）を読む（純粋関数）。読めない行・形の悪い行は捨てる。
 * @param {string} text
 * @returns {object[]}
 */
function parseJudgments(text) {
    const out = [];
    for (const line of String(text || '').split('\n')) {
        if (!line.trim()) continue;
        try {
            const e = JSON.parse(line);
            if (validateJudgment(e).ok) out.push(e);
        } catch (err) { /* 壊れた行は読まない */ }
    }
    return out;
}

/**
 * まだ人間に聞いていない判断を、鍵ごとにまとめる（純粋関数）。同じ id は 1 回に数える。多い順・同じなら鍵の名前順。
 * @param {object[]} entries
 * @returns {Array<{key:string, count:number, epics:number[], items:object[]}>}
 */
function pendingJudgmentGroups(entries) {
    const asked = new Set();
    for (const e of entries || []) if (e && e.type === 'asked') for (const id of e.ids || []) asked.add(id);
    const seen = new Set();
    const map = new Map();
    for (const e of entries || []) {
        if (!e || e.type !== 'judgment' || asked.has(e.id) || seen.has(e.id)) continue;
        seen.add(e.id);
        if (!map.has(e.key)) map.set(e.key, { key: e.key, count: 0, epics: [], items: [] });
        const g = map.get(e.key);
        g.count++;
        if (e.epic && !g.epics.includes(e.epic)) g.epics.push(e.epic);
        g.items.push(e);
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

/**
 * 人間に聞く鍵（純粋関数）。1 つの鍵がしきい値に達したもの。達したものが無くても、まだ聞いていない判断の合計が
 * totalThreshold に達したら、多い鍵から聞く（ばらばらの鍵に散ってたまり続けないように）。多くても {@link MAX_KEYS_PER_CHECK}。
 * @param {object[]} entries
 * @param {{threshold?:number, totalThreshold?:number}} [opts]
 * @returns {ReturnType<typeof pendingJudgmentGroups>}
 */
function dueJudgmentGroups(entries, opts = {}) {
    const pos = (v, d) => (Number.isInteger(v) && v > 0 ? v : d);
    const threshold = pos(opts.threshold, DEFAULT_JUDGMENT_ASK_THRESHOLD);
    const total = pos(opts.totalThreshold, DEFAULT_JUDGMENT_TOTAL_THRESHOLD);
    const groups = pendingJudgmentGroups(entries);
    const hit = groups.filter((g) => g.count >= threshold);
    if (hit.length) return hit.slice(0, MAX_KEYS_PER_CHECK);
    const sum = groups.reduce((n, g) => n + g.count, 0);
    return sum >= total ? groups.slice(0, MAX_KEYS_PER_CHECK) : [];
}

/** 具体例の 1 行（純粋関数） */
function exampleLine(e) {
    const where = [e.epic ? `EPIC #${e.epic}` : null, e.pr ? `PR #${e.pr}` : e.issue ? `#${e.issue}` : null, e.ref].filter(Boolean).join(' ');
    const kind = e.kind === 'not-adopted' ? '見送り' : '迷った';
    const alts = e.alternatives && e.alternatives.length ? `／ほかの案: ${e.alternatives.join('・')}` : '';
    const why = e.reason ? `（${e.reason}）` : '';
    return `- [${kind}] ${e.title} — AI の案: ${e.chosen || '（書いていない）'}${alts}${why}${where ? ` [${where}]` : ''}`;
}

/**
 * 人間に聞く質問（モニターの質問の形・`questionListErrors` が通す形。純粋関数。決めたあとの確かめで相談ではないので、
 * 相談の評価（consultation.js）は付けない）。1 問 = 1 つの鍵で、具体例を数件並べる。
 * @param {ReturnType<typeof dueJudgmentGroups>} groups
 * @returns {object[]}
 */
function judgmentQuestions(groups) {
    return (groups || []).slice(0, MAX_KEYS_PER_CHECK).map((g, i) => ({
        id: `j${i + 1}`,
        text: [
            `「${g.key}」の AI の判断 ${g.count} 件（迷ったもの・見送ったもの）。AI の判断で合っていたか、人間ならどう選ぶかを教えてください。`,
            `例（${Math.min(MAX_EXAMPLES, g.items.length)} 件）:`,
            ...g.items.slice(0, MAX_EXAMPLES).map(exampleLine),
        ].join('\n'),
        options: [
            { key: 'a', label: 'AI の判断で合っている', desc: '次から似た場面でも同じように選んでよい' },
            { key: 'b', label: '人間なら別の案を選ぶ', desc: 'どう選ぶか・なぜかをメモに書く' },
            { key: 'c', label: '場合による', desc: '見分け方をメモに書く' },
        ],
        recommended: 'a',
    }));
}

/**
 * 確かめのタスクの計画（純粋関数）。前に出した確かめの Issue が開いていれば待つ（二重に聞かない）。
 * @param {object[]} entries 台帳
 * @param {{openIssue?:(number|null), assignee?:string, threshold?:number, totalThreshold?:number}} [opts] openIssue は開いた確かめの Issue
 * @returns {{action:'none'|'wait'|'create', issue?:number, title?:string, body?:string, questions?:object[],
 *   asked?:Array<{key:string, ids:string[]}>, keys?:string[], pending:number}}
 */
function judgmentCheckPlan(entries, opts = {}) {
    const pending = pendingJudgmentGroups(entries).reduce((n, g) => n + g.count, 0);
    if (Number.isInteger(opts.openIssue)) return { action: 'wait', issue: opts.openIssue, pending };
    const groups = dueJudgmentGroups(entries, opts);
    if (!groups.length) return { action: 'none', pending };
    const keys = groups.map((g) => g.key);
    const title = `chore(autopilot): ${JUDGMENT_CHECK_SEARCH_PHRASE}（${keys.join('・')}）`;
    const body = [
        judgmentCheckMarker(keys, opts.assignee),
        '## AI の迷った判断・見送りの確かめ',
        '',
        'autopilot の worker が迷った判断と見送りの判断を台帳（`tmp/autopilot-judgments.jsonl`）にためています。',
        `同じ鍵の判断がたまったので、AI の判断で合っていたか、人間ならどう選ぶかを確かめます（#4281）。`,
        '',
        '1. 人間: モニターの「答える」で、鍵ごとの質問に答える（メモに理由・見分け方を書く）。',
        `2. AI: 答えを **\`${JUDGMENT_PERSONA_DOC}\`**（人間の判断の手本）に「次からはこう考える」の形で書き足して PR にする。`,
        '   review・address-review の worker は、この文書を読んで判断する。',
        '',
        '## 鍵と具体例',
        '',
        ...groups.flatMap((g) => [`### ${g.key}（${g.count} 件）`, '', ...g.items.slice(0, 10).map(exampleLine), '']),
    ].join('\n');
    return {
        action: 'create', title, body, keys, pending,
        questions: judgmentQuestions(groups),
        asked: groups.map((g) => ({ key: g.key, ids: g.items.map((x) => x.id) })),
    };
}

/** 確かめの Issue の Project の形（答えたら worker が手本を書く。🙋 は daemon が付ける） */
function judgmentCheckIntents() {
    return [{ field: 'Status', value: 'Sprint Backlog' }, { field: 'Kind', value: 'Issue' }];
}

/**
 * EPIC の「決定待ち」まとめコメントから、見送り（not-adopted）を台帳の入力にする（いまの EPIC へのさかのぼり・純粋関数）。
 * ai-decision は取り込まない（迷ったかどうかが記録に無く、全部を入れると台帳が「迷い」で埋まる）。
 * 分野と種類は記録に無いので、ref の形から `fyi-skip` / `question-skip` にし、分野は `general` にする。
 * @param {object[]} comments EPIC の Issue のコメント（信用する書き手のものだけ）
 * @param {{epic:number}} opts
 * @returns {object[]} {@link newJudgmentEntry} の input
 */
function decisionsToJudgments(comments, opts) {
    const c = findEpicDecisionsComment(comments || []);
    if (!c) return [];
    return parseEpicDecisionsData(c.body)
        .filter((d) => d.kind === 'not-adopted')
        .map((d) => ({
            kind: 'not-adopted',
            area: 'general',
            category: /^Q/i.test(d.ref || '') ? 'question-skip' : 'fyi-skip',
            title: d.title,
            chosen: d.adopted || d.recommendation || null,
            alternatives: d.alternatives || [],
            reason: null,
            epic: opts && opts.epic,
            issue: d.issue,
            pr: d.pr,
            ref: d.ref,
        }));
}

module.exports = {
    JUDGMENTS_FILE,
    JUDGMENT_PERSONA_DOC,
    JUDGMENT_KINDS,
    JUDGMENT_CATEGORIES,
    DEFAULT_JUDGMENT_ASK_THRESHOLD,
    DEFAULT_JUDGMENT_TOTAL_THRESHOLD,
    MAX_EXAMPLES,
    MAX_KEYS_PER_CHECK,
    JUDGMENT_CHECK_SEARCH_PHRASE,
    judgmentCheckMarker,
    pickJudgmentCheckIssue,
    judgmentKey,
    judgmentId,
    newJudgmentEntry,
    newAskedEntry,
    validateJudgment,
    parseJudgments,
    pendingJudgmentGroups,
    dueJudgmentGroups,
    judgmentQuestions,
    judgmentCheckPlan,
    judgmentCheckIntents,
    decisionsToJudgments,
};
