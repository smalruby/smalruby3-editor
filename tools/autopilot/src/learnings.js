'use strict';
/**
 * learnings.js — 人間の答えから学ぶしくみの判断ロジック（純粋関数のみ・EPIC #2384 の M6 / R1）。
 *
 * 学びは 3 種類:
 *  - `intent`（M6）: EPIC の決定ページで人間の答えが AI のおすすめと違ったとき、聞いた理由から
 *    読み取った「人間の意図」。次から AI が同じ場面で人間と同じほうを選べるようにする。
 *  - `review`（R1）: EPIC の前の人間との確認で分かった「レビューで見るべき観点」。
 *  - `persona`（#3911 の Q6）: リリース確認で人間の答えが AI のおすすめと違ったときの「次からはこう考える」。
 *    分野のファイルではなく、ペルソナの docs（{@link PERSONA_LEARNINGS_FILE}）の「人間の判断から分かったこと」に足す。
 *    AI の回でペルソナを当てるときに読み、同じ相談を 2 度しないようにする。
 *
 * 学びは毎回コミットせず、gitignore された一時的な置き場（{@link LEARNINGS_DIR}）に
 * 1 件 1 ファイルでためる。一定量になったら、モニターの操作で worker に PR を作らせる
 * （分野ごとのファイル {@link learnedRuleFile} にまとめ直す）。PR は docs だけを変えるので、
 * CI が通ったらモニターの操作で develop にマージしてよい（`.claude/rules/topic-branches.md`）。
 *
 * 分野（area）は `.claude/rules/<area>/` と同じ名前（{@link RULE_AREA_PATH_PREFIXES}）に
 * `general` を足したもの。読む側は変えたファイルから {@link learnedRuleFilesFor} で、触った分野の
 * ファイルだけを読む（不要なルールを読まない・`touchedRuleAreas` と同じ考え方）。
 *
 * I/O・時計・乱数は持ち込まない（時刻は引数で受ける）。
 */

const {
    touchedRuleAreas, RULE_AREA_PATH_PREFIXES, sanitizeForSurface, escapeMarkers, isAutopilotMarkerComment, isTrustedHuman, handledInstructionIds,
} = require('./phases');

/** 学びをためる置き場（repo 相対・gitignore 済みの tmp/ 配下） */
const LEARNINGS_DIR = 'tmp/autopilot-learnings';

/** 作った PR の記録（置き場の中・ファイル名が `.` 始まりなので学びの一覧には入らない） */
const LEARNINGS_PR_FILE = '.pr.json';

/**
 * 分野ごとの学びのファイルを置く場所（repo 相対）。`.claude/` の下にしないのは、root で動く
 * worker が `.claude/` を書くと許可の確認で止まるため（マーカー一覧を docs/ に出したのと同じ理由）。
 */
const LEARNED_RULES_DIR = 'docs/autopilot/learned';

/** どの分野にも当てはまるもの（いつも読む） */
const GENERAL_AREA = 'general';

/** 学びの種類 */
const LEARNING_KINDS = ['intent', 'review', 'persona'];

/** ペルソナの学びを足す先（repo 相対）と、その節の見出し（#3911 の Q6） */
const PERSONA_LEARNINGS_FILE = 'docs/personas/README.md';
const PERSONA_LEARNINGS_HEADING = '## 人間の判断から分かったこと';
/** ペルソナの学びをまとめる群の名前（分野の名前とぶつからない・分野の形 {@link AREA_RE} を満たす） */
const PERSONA_GROUP = 'persona';

/** PR を作ってよい件数の既定（これ未満ではモニターのボタンを出さない） */
const DEFAULT_LEARNINGS_PR_THRESHOLD = 5;

/** 古い学びは件数が少なくても PR にしてよい（既定 14 日） */
const DEFAULT_LEARNINGS_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

/** 分かっている分野の名前（`.claude/rules/<area>/` と同じ + general） */
const KNOWN_AREAS = [...new Set([...RULE_AREA_PATH_PREFIXES.map(([, a]) => a), GENERAL_AREA])];

const AREA_RE = /^[a-z0-9][a-z0-9-]{0,40}$/;

function toMs(t) {
    if (t == null) return null;
    if (typeof t === 'number') return Number.isFinite(t) ? t : null;
    const ms = Date.parse(t);
    return Number.isFinite(ms) ? ms : null;
}

/**
 * 分野の指定をそろえる（純粋関数）。小文字にし、形の悪いものは捨て、空なら general にする。
 * 未知の名前でも形が正しければ残す（新しい分野を人間が作れるように）。
 * @param {string[]|string} areas
 * @returns {string[]}
 */
function normalizeAreas(areas) {
    const list = Array.isArray(areas) ? areas : String(areas || '').split(/[,\s]+/);
    const out = [];
    for (const a of list) {
        const s = String(a || '').trim().toLowerCase();
        if (!AREA_RE.test(s) || out.includes(s)) continue;
        out.push(s);
    }
    return out.length ? out : [GENERAL_AREA];
}

/**
 * 学び 1 件を検証する（純粋関数）。
 * @param {object} e
 * @returns {{ok: boolean, errors: string[]}}
 */
function validateLearning(e) {
    const errors = [];
    if (!e || typeof e !== 'object') return { ok: false, errors: ['learning is not an object'] };
    if (typeof e.id !== 'string' || !/^[\w.-]{1,120}$/.test(e.id)) errors.push('id must be [\\w.-]{1,120}');
    if (!LEARNING_KINDS.includes(e.kind)) errors.push(`kind must be one of ${LEARNING_KINDS.join('|')}`);
    if (!Array.isArray(e.areas) || !e.areas.length || !e.areas.every((a) => AREA_RE.test(a))) {
        errors.push('areas must be a non-empty array of area names');
    }
    if (typeof e.text !== 'string' || !e.text.trim()) errors.push('text must be a non-empty string');
    if (e.createdAt == null || toMs(e.createdAt) == null) errors.push('createdAt must be a time');
    return { ok: errors.length === 0, errors };
}

/**
 * 入力から学び 1 件を作る（純粋関数）。id は時刻と呼び出し側が渡す suffix から作る
 * （乱数を持ち込まない）。
 * @param {object} input { kind, areas, text, reason?, source?: { epic?, question?, recommendation?, answer? } }
 * @param {{nowMs: number, suffix?: string}} opts
 * @returns {object} entry
 */
function newLearningEntry(input, opts) {
    const nowMs = opts.nowMs;
    const iso = new Date(nowMs).toISOString();
    const stamp = iso.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z').replace('T', '-');
    const suffix = String(opts.suffix || '0').replace(/[^\w-]/g, '').slice(0, 16) || '0';
    const kind = LEARNING_KINDS.includes(input && input.kind) ? input.kind : 'intent';
    const src = (input && input.source) || {};
    const source = {};
    for (const k of ['epic', 'issue', 'question', 'recommendation', 'answer']) {
        if (src[k] != null && src[k] !== '') source[k] = typeof src[k] === 'number' ? src[k] : String(src[k]).slice(0, 2000);
    }
    // 出どころ（#4512）: 見直し（#4488）で出どころごとに読めるようにし、ref と合わせて同じ答えを 2 度ためない鍵にする
    if (src.origin != null && src.origin !== '') source.origin = LEARNING_ORIGINS.includes(src.origin) ? src.origin : 'manual';
    if (typeof src.ref === 'string' && LEARNING_REF_RE.test(src.ref)) source.ref = src.ref;
    const entry = {
        id: `${stamp}-${kind}-${suffix}`,
        kind,
        areas: normalizeAreas(input && input.areas),
        text: String((input && input.text) || '').trim().slice(0, 4000),
        reason: input && input.reason ? String(input.reason).trim().slice(0, 4000) : null,
        source,
        createdAt: iso,
    };
    // 下書き（#4512）: 人間の答えから自動でためたもの。理由が無くてもよい。きれいにするのは見直し（#4488）
    if (input && input.draft) entry.draft = true;
    return entry;
}

// ---------------------------------------------------------------- 下書きの学び（#4512）
//
// 人間の判断（リリース確認の人間の回・確認ページの決定待ち・モニターの質問の答え・
// address-review が扱った人間の指摘）を、理由が無くても粗い下書きの学びとして自動でためる。
// きれいにするのは学びの見直し（#4488）で、AI が関係する PR の全体を見てから行う。
// 同じ答えを 2 度ためないよう、出どころ（origin）と ref の鍵を置き場の `.seen.json` に覚える（学びを PR にして消したあとも）。

/** 出どころ（`source.origin`）の一覧。`manual` は人の手（`autopilot-learn`・`POST /learnings`）でためたもの。`judgment-check` は、もうやめた確かめでためた古い学びを読むために残す */
const LEARNING_ORIGINS = ['manual', 'release-check', 'decision-page', 'monitor-answer', 'judgment-check', 'address-review', 'screen-switch'];

/** 出どころの表示名（モニター・docs と同じ） */
const LEARNING_ORIGIN_LABELS = {
    manual: '手でためた',
    'release-check': 'リリース確認の人間の回',
    'decision-page': '決定待ちの答え',
    'monitor-answer': 'モニターの質問の答え',
    'judgment-check': '迷った判断の確かめ',
    'address-review': '人間のレビューの指摘',
    'screen-switch': '画面の確認に替えた PR',
};

/** ref の形（`#<issue>/r<round>/<id>` など。空白・山かっこは許さない） */
const LEARNING_REF_RE = /^[\w#:./-]{1,120}$/;

/** 見た鍵を覚えるファイル（置き場の中・`.` 始まりなので学びの一覧には入らない） */
const LEARNINGS_SEEN_FILE = '.seen.json';

/** 覚えておく鍵の数（古いものから捨てる。同じ答えが何か月もあとに戻ることはない） */
const LEARNINGS_SEEN_MAX = 5000;

/** 下書きの文の 1 項目の長さ */
const DRAFT_SNIPPET_MAX = 300;

/**
 * 同じ答えを 2 度ためないための鍵（純粋関数）。出どころと ref が両方あるときだけ鍵になる。
 * @param {object} source
 * @returns {string|null}
 */
function learningDedupeKey(source) {
    const s = source || {};
    if (!s.origin || !s.ref) return null;
    return `${s.origin}:${s.ref}`;
}

/**
 * 下書きをためる計画（純粋関数）。見た鍵・同じ呼び出しの中の重なり・鍵の無いものを除く
 * （鍵の無い自動の下書きは冪等にできないので、ためない側に倒す）。
 * @param {object[]} inputs {@link newLearningEntry} の input
 * @param {string[]} seenKeys 見た鍵
 * @returns {{add: object[], keys: string[], skipped: number}}
 */
function planDraftLearnings(inputs, seenKeys) {
    const seen = new Set(seenKeys || []);
    const add = [];
    const keys = [];
    let skipped = 0;
    for (const i of inputs || []) {
        const key = learningDedupeKey(i && i.source);
        if (!key || seen.has(key)) { skipped += 1; continue; }
        seen.add(key);
        add.push(i);
        keys.push(key);
    }
    return { add, keys, skipped };
}

/**
 * 見た鍵の次の一覧（純粋関数）。新しいものを後ろに足し、{@link LEARNINGS_SEEN_MAX} を超えたら古いものを捨てる。
 * @param {string[]} prev
 * @param {string[]} keys
 * @returns {string[]}
 */
function nextSeenKeys(prev, keys) {
    const out = [...(prev || []).filter((k) => typeof k === 'string'), ...(keys || [])];
    return out.slice(Math.max(0, out.length - LEARNINGS_SEEN_MAX));
}

/**
 * 出どころごとの件数（純粋関数・多い順）。出どころの無い古い学びは `manual` に数える。
 * @param {object[]} entries
 * @returns {Array<{origin:string, label:string, count:number}>}
 */
function countLearningsByOrigin(entries) {
    const map = new Map();
    for (const e of entries || []) {
        const o = learningOrigin(e);
        map.set(o, (map.get(o) || 0) + 1);
    }
    return [...map.entries()]
        .map(([origin, count]) => ({ origin, label: LEARNING_ORIGIN_LABELS[origin] || origin, count }))
        .sort((a, b) => b.count - a.count || LEARNING_ORIGINS.indexOf(a.origin) - LEARNING_ORIGINS.indexOf(b.origin));
}

/** 学び 1 件の出どころ（純粋関数・無ければ manual） */
function learningOrigin(e) {
    const o = e && e.source && e.source.origin;
    return LEARNING_ORIGINS.includes(o) ? o : 'manual';
}

/** 下書きの文の 1 項目（秘密を伏せ、改行を詰めて短くする） */
function draftSnippet(s, max = DRAFT_SNIPPET_MAX) {
    const t = String(s || '').replace(/\s*\n\s*/g, ' ').trim();
    return t ? sanitizeForSurface(t, max) : '';
}

/**
 * 確認ページ・モニターの「確認の結果を書く」の答えから、下書きの学びの入力を作る（純粋関数・#4512 の 1 と 2）。
 *  - 人間の回（`human`）で NG にした観点: AI の回を通ったあとに人間が NG にしたので、理由が無くても `release-check` の
 *    下書きにする（AI の回でなぜ見落とした・直しきれなかったかを見直しで考える）。AI の回は上限
 *    （release-check.js の `AI_RELEASE_MAX_ROUNDS`）で NG を残したまま終わることがあるので、「AI は OK にした」とは書かない。
 *  - 決定待ちでおすすめと違う答え（別の案・コメント）: `decision-page` の下書きにする。
 * AI の回の答え（`human` でない）は人間の判断ではないので、ためない。
 * @param {{epic:number, round:number, human:boolean, points?:Array<{id:string,title?:string}>,
 *   results?:object[], decisions?:object[]}} p 結果は `normalizeReleaseReviewBody` を通したもの
 * @returns {object[]} {@link newLearningEntry} の input
 */
function draftsFromReleaseAnswer(p) {
    if (!p || !p.human || !Number.isInteger(p.epic) || !Number.isInteger(p.round)) return [];
    const titles = new Map((p.points || []).map((pt) => [pt.id, pt.title || '']));
    const out = [];
    for (const r of p.results || []) {
        if (!r || r.verdict !== 'ng' || !/^R\d+$/.test(r.id)) continue;
        const title = draftSnippet(titles.get(r.id), 120);
        const note = draftSnippet(r.note);
        out.push({
            kind: 'persona',
            areas: [GENERAL_AREA],
            draft: true,
            text: `（下書き）リリース確認 #${p.epic} の ${p.round} 回目（人間の回）で、AI の回を通った観点 ${r.id}${title ? `「${title}」` : ''}を、`
                + '人間が NG にした。AI の回でなぜ見落とした・直しきれなかったか・次からどう考えるかを、見直しで考える。',
            reason: note || null,
            source: {
                origin: 'release-check', ref: `#${p.epic}/r${p.round}/${r.id}`, epic: p.epic,
                question: `${r.id}${title ? ` ${title}` : ''}`, recommendation: 'AI の回を通った', answer: `NG${note ? `: ${note}` : ''}`,
            },
        });
    }
    for (const d of p.decisions || []) {
        if (!d || !/^D\d+$/.test(d.id) || d.choice === 'recommended') continue;
        const title = draftSnippet(d.title, 120);
        const note = draftSnippet(d.note);
        const answer = d.choice === 'alternative' ? `別の案${d.alternative ? `: ${draftSnippet(d.alternative, 200)}` : ''}` : 'コメント（相談）';
        out.push({
            kind: 'intent',
            areas: [GENERAL_AREA],
            draft: true,
            text: `（下書き）EPIC #${p.epic} の決定待ち ${d.id}${title ? `「${title}」` : ''}で、人間は AI のおすすめと違う答え（${answer}）をした。`
                + 'なぜ違ったか・次からどう選ぶかを、見直しで考える。',
            reason: note || null,
            source: {
                origin: 'decision-page', ref: `#${p.epic}/r${p.round}/${d.id}`, epic: p.epic,
                question: `${d.id}${title ? ` ${title}` : ''}`, recommendation: 'AI のおすすめ', answer: `${answer}${note ? `（${note}）` : ''}`,
            },
        });
    }
    return out;
}

/**
 * モニターの質問の答えから、下書きの学びの入力を作る（純粋関数・#4512 の 3）。
 * おすすめ（`recommended`）のある質問で、ほかの選択肢かメモだけの答えを選んだものを下書きにする。
 * @param {number} issue
 * @param {object} entry 答えの置き場の 1 件 { round, questions }
 * @param {object[]} records `planMonitorAnswer` の records
 * @returns {object[]}
 */
function draftsFromMonitorAnswer(issue, entry, records) {
    if (!Number.isInteger(issue) || !entry || !Array.isArray(entry.questions)) return [];
    const round = Number.isInteger(entry.round) ? entry.round : 1;
    const byId = new Map(entry.questions.map((q) => [q.id, q]));
    const label = (q, key) => {
        const o = (q.options || []).find((x) => x.key === key);
        return `${key}${o && o.label ? ` ${draftSnippet(o.label, 120)}` : ''}`;
    };
    const out = [];
    for (const r of records || []) {
        const q = r && byId.get(r.q);
        if (!q || !q.recommended || r.key === q.recommended) continue;
        const note = draftSnippet(r.note);
        const question = draftSnippet(String(q.text || '').split('\n')[0], 200);
        const rec = label(q, q.recommended);
        const answer = r.key == null ? `（選択肢から選ばずメモで答えた）${note ? ` ${note}` : ''}` : label(q, r.key);
        out.push({
            kind: 'intent',
            areas: [GENERAL_AREA],
            draft: true,
            text: `（下書き）#${issue} の質問 ${q.id}「${question}」で、人間は AI のおすすめ（${rec}）と違う答え（${answer}）をした。`
                    + 'なぜ違ったか・次からどう選ぶかを、見直しで考える。',
            reason: note || null,
            source: { origin: 'monitor-answer', ref: `#${issue}/r${round}/${q.id}`, issue, question, recommendation: rec, answer },
        });
    }
    return out;
}

/**
 * worker の結果の `learningDrafts`（address-review が扱った人間の指摘・#4512 の 5）から、下書きの学びの入力を作る（純粋関数）。
 * ref の形の悪いもの・文の空のものは捨てる（結果は contract.js で検証済みだが、ここでも安全側に倒す）。
 * @param {number} issue
 * @param {object} result
 * @returns {object[]}
 */
function draftsFromResult(issue, result) {
    if (!Number.isInteger(issue) || !result || !Array.isArray(result.learningDrafts)) return [];
    const out = [];
    for (const d of result.learningDrafts) {
        if (!d || typeof d.ref !== 'string' || !LEARNING_DRAFT_REF_RE.test(d.ref)) continue;
        const text = draftSnippet(d.text, 1000);
        if (!text) continue;
        out.push({
            kind: 'review',
            areas: normalizeAreas(d.areas),
            draft: true,
            text: `（下書き）#${issue} で人間のレビューの指摘を直した: ${text}`,
            reason: draftSnippet(d.reason) || null,
            source: { origin: 'address-review', ref: `#${issue}/${d.ref}`, issue },
        });
    }
    return out;
}

/**
 * 人間が画面の確認に替えた小さな PR（#6121）から、下書きの学びの入力を作る（純粋関数）。全部ためるが、まちがいとは決めつけない（D28・D32）。
 * @param {{issue:number, pr:number, from:{label:string, reason:string}}} p from は、もとの分けと理由
 * @returns {object[]}
 */
function draftsFromScreenSwitch({ issue, pr, from }) {
    const was = `${from.label}（${draftSnippet(from.reason)}）`;
    return [{
        kind: 'review',
        areas: [GENERAL_AREA],
        draft: true,
        text: `（下書き）#${issue} の PR #${pr} の画面の確認を、AI は「${from.label}」に分けたが、人間が画面の確認に替えた。分け方のまちがいとは限らない。`
            + '似たものがたまったら、分け方の決まり（docs/autopilot/small-pr-check.md）を見直す材料にする。',
        reason: null,
        source: { origin: 'screen-switch', ref: `#${issue}/pr:${pr}`, issue, question: '画面をだれが確かめるか', recommendation: was, answer: '人間が、画面を見ると決めた' },
    }];
}

/** 結果の `learningDrafts[].ref` の形（`review:<id>` / `comment:<id>`。contract.js と同じ） */
const LEARNING_DRAFT_REF_RE = /^(?:review|comment):\d{1,20}$/;

/** 学び 1 件のファイル名（純粋関数） */
function learningFileName(entry) {
    return `${entry.id}.json`;
}

/** 分野の学びのファイル（repo 相対・純粋関数） */
function learnedRuleFile(area) {
    return `${LEARNED_RULES_DIR}/${area}.md`;
}

/**
 * 群ごとの書き直す先（純粋関数）。ペルソナの群は {@link PERSONA_LEARNINGS_FILE}、ほかは分野のファイル。
 * @param {string} group {@link groupLearningsByArea} の area
 * @returns {string}
 */
function learningTargetFile(group) {
    return group === PERSONA_GROUP ? PERSONA_LEARNINGS_FILE : learnedRuleFile(group);
}

/**
 * 分野ごとに学びを分ける（純粋関数）。2 つの分野を持つ学びは両方に入る。
 * ペルソナの学びは分野によらず 1 つの群（{@link PERSONA_GROUP}）にまとめる（足す先が 1 つのため）。
 * 分野は名前順、中は古い順。
 * @param {object[]} entries
 * @returns {{area: string, entries: object[]}[]}
 */
function groupLearningsByArea(entries) {
    const map = new Map();
    for (const e of entries || []) {
        for (const a of e.kind === 'persona' ? [PERSONA_GROUP] : normalizeAreas(e.areas)) {
            if (!map.has(a)) map.set(a, []);
            map.get(a).push(e);
        }
    }
    const byTime = (x, y) => (toMs(x.createdAt) || 0) - (toMs(y.createdAt) || 0);
    return [...map.keys()].sort().map((area) => ({ area, entries: map.get(area).slice().sort(byTime) }));
}

/**
 * PR にしてよいだけ学びがたまったか（純粋関数）。
 * 作った PR がまだ開いているときは、その PR に入れた学びを数えない（二重に PR にしない）。
 * @param {object[]} entries
 * 見直しの途中（`opts.review`・#4488）も、そこに入れた学びを数えず、次の見直しを作らない。
 * @param {{nowMs: number, threshold?: number, maxAgeMs?: number, pr?: object|null, review?: object|null}} opts
 * @returns {{ready: boolean, count: number, reason: string, areas: {area: string, count: number}[]}}
 */
function learningsPrPlan(entries, opts) {
    const threshold = opts.threshold || DEFAULT_LEARNINGS_PR_THRESHOLD;
    const maxAgeMs = opts.maxAgeMs || DEFAULT_LEARNINGS_MAX_AGE_MS;
    const inPr = new Set([...((opts.pr && opts.pr.ids) || []), ...learningsReviewIds(opts.review).ids]);
    const pending = (entries || []).filter((e) => !inPr.has(e.id));
    const areas = groupLearningsByArea(pending).map((g) => ({ area: g.area, count: g.entries.length }));
    const count = pending.length;
    if (opts.pr && opts.pr.number) {
        return { ready: false, count, reason: `学びの PR #${opts.pr.number} がまだ開いています`, areas };
    }
    // 見直しの途中は、次の見直しを作らない（見直しに入れた学びは数えない・#4488）
    if (opts.review && opts.review.issue) {
        return { ready: false, count, reason: `学びの見直し #${opts.review.issue} の途中です`, areas };
    }
    if (!count) return { ready: false, count, reason: 'ためた学びはありません', areas };
    if (count >= threshold) return { ready: true, count, reason: `${count} 件たまりました`, areas };
    const oldest = Math.min(...pending.map((e) => toMs(e.createdAt) || opts.nowMs));
    if (opts.nowMs - oldest >= maxAgeMs) {
        return { ready: true, count, reason: `いちばん古い学びが ${Math.floor((opts.nowMs - oldest) / 86400000)} 日たちました`, areas };
    }
    return { ready: false, count, reason: `あと ${threshold - count} 件で PR にできます`, areas };
}

/**
 * 学びの PR のチェックの結果をまとめる（純粋関数）。REST の check-runs の配列を受ける。
 * @param {{status: string, conclusion: string|null, name?: string}[]|null} checkRuns
 * @returns {'success'|'pending'|'failure'|'none'}
 */
function summarizeChecks(checkRuns) {
    const runs = checkRuns || [];
    if (!runs.length) return 'none';
    const ok = new Set(['success', 'neutral', 'skipped']);
    if (runs.some((r) => r.status === 'completed' && r.conclusion && !ok.has(r.conclusion))) return 'failure';
    if (runs.some((r) => r.status !== 'completed')) return 'pending';
    return 'success';
}

/** 学びの PR が変えてよいパス（docs と .claude だけ。topic-branches.md の例外の条件） */
const LEARNINGS_PR_ALLOWED_RE = /^(docs\/|\.claude\/)/;

/**
 * 学びの PR を人間に Approve とマージを頼んでよいか（純粋関数・Bot はマージしない・#3259）。`.claude/` と `docs/` だけを変え、
 * CI が全部通っていて、開いていて、base が develop のときだけ。
 * @param {{state: string, merged?: boolean, base: string, files: string[], checks: string, draft?: boolean}} info
 * @returns {{ok: boolean, reason: string}}
 */
function canMergeLearningsPr(info) {
    if (!info) return { ok: false, reason: 'PR の情報がありません' };
    if (info.merged) return { ok: false, reason: 'もうマージされています' };
    if (info.state !== 'open') return { ok: false, reason: `PR が開いていません（${info.state}）` };
    if (info.draft) return { ok: false, reason: 'PR が draft です' };
    if (info.base !== 'develop') return { ok: false, reason: `base が develop ではありません（${info.base}）` };
    const bad = (info.files || []).filter((f) => !LEARNINGS_PR_ALLOWED_RE.test(f));
    if (!(info.files || []).length) return { ok: false, reason: '変えたファイルがありません' };
    if (bad.length) return { ok: false, reason: `docs/・.claude/ 以外を変えています: ${bad.slice(0, 3).join(', ')}` };
    if (info.checks === 'failure') return { ok: false, reason: 'CI が落ちています' };
    if (info.checks !== 'success') return { ok: false, reason: 'CI がまだ終わっていません' };
    return { ok: true, reason: 'CI が通りました' };
}

/**
 * モニターに出す学びの操作（純粋関数）。
 *  - PR が無く、たまっていれば `create`（学びの見直しの Issue を作って見直す・#4488）
 *  - 見直しの worker が動いていれば `reviewing`、人間の答えを待っていれば `review-continue`、
 *    合意したのに PR がまだ無ければ `review-pr`（PR の worker が落ちたときの出直し）
 *  - PR を作っている途中なら `creating`
 *  - PR があれば `merge`（押すと PR を開き、CI を確かめる。Approve とマージは人間が GitHub で行う・#3259）
 *  - それ以外は `none`
 * @param {{plan: object, pr: object|null, review?: object|null, creating?: boolean, reviewing?: boolean, merging?: boolean}} s
 * @returns {{action: string, label: string, disabled: boolean, url?: string|null}}
 */
function learningsAction(s) {
    if (s.creating) return { action: 'creating', label: '⏳ PR を作っています', disabled: true };
    if (s.reviewing) return { action: 'reviewing', label: '⏳ 学びを見直しています', disabled: true };
    if (s.merging) return { action: 'merging', label: '⏳ PR を確かめています', disabled: true };
    // develop は人間の Approve が必須なので、Bot はマージしない。押すと PR を開き、CI を確かめる（#3259）
    if (s.pr && s.pr.number) return { action: 'merge', label: `👀 PR #${s.pr.number} を開く（GitHub で Approve してマージ）`, disabled: false };
    // 見直しの途中（#4488）: 人間がページで答えを送ったら押す。押すと worker が答えを読み、見直すか PR にする
    // worker が動いていないのに `reviewing`・`close`（いまは作らない古い段）のまま（daemon が途中で止まった）なら、出口を失わないよう
    // ページがあれば答えを読み直し、無ければ作り直す（learningsReviewMode と同じ分け方）
    const r = s.review;
    const interrupted = r && (r.stage === 'reviewing' || r.stage === 'close');
    if (r && r.issue && (r.stage === 'waiting' || (interrupted && r.url))) {
        return { action: 'review-continue', label: `📨 答えを送った（学びの見直し #${r.issue} を進める）`, disabled: false, url: r.url || null };
    }
    if (r && r.issue && (r.stage === 'redo' || interrupted)) return { action: 'review-redo', label: `🔁 学びの見直し #${r.issue} をやり直す`, disabled: false };
    if (r && r.issue && r.stage === 'pr') return { action: 'review-pr', label: `📝 見直し #${r.issue} で合意した学びを PR にする`, disabled: false };
    if (s.plan && s.plan.ready) return { action: 'create', label: `📝 学び ${s.plan.count} 件を見直して PR にする`, disabled: false };
    return { action: 'none', label: (s.plan && s.plan.reason) || '', disabled: true };
}

/**
 * worker に渡す作業メモ（Markdown）を作る（純粋関数）。分野ごとに、まとめ直す先のファイルと
 * 学びの中身を並べる。worker はこれを読んで {@link learnedRuleFile} を書き直す。
 * @param {object[]} entries
 * @returns {string}
 */
function renderLearningsWorkFile(entries) {
    const lines = [
        '<!-- autopilot-learnings-work -->',
        '# ためた学び（分野ごと）',
        '',
        `学び ${entries.length} 件。分野ごとに、下の「書き直すファイル」へまとめ直す。`,
        '',
    ];
    const kindLabel = { review: 'レビューの観点', persona: 'ペルソナ・次からはこう考える', intent: '人間の意図' };
    for (const g of groupLearningsByArea(entries)) {
        const target = `書き直すファイル: \`${learningTargetFile(g.area)}\``
            + (g.area === PERSONA_GROUP ? ` の「${PERSONA_LEARNINGS_HEADING.replace(/^#+\s*/, '')}」の節（ほかの節は変えない）` : '');
        lines.push(`## ${g.area}`, '', target, '');
        for (const e of g.entries) {
            lines.push(`### ${e.id}（${kindLabel[e.kind] || kindLabel.intent}）`, '');
            lines.push(e.text, '');
            if (e.reason) lines.push(`- 人間の理由: ${e.reason}`);
            const s = e.source || {};
            if (s.epic) lines.push(`- EPIC: #${s.epic}`);
            if (s.question) lines.push(`- 問い: ${s.question}`);
            if (s.recommendation) lines.push(`- AI のおすすめ: ${s.recommendation}`);
            if (s.answer) lines.push(`- 人間の答え: ${s.answer}`);
            lines.push('');
        }
    }
    return lines.join('\n');
}

/**
 * 変えたファイルから、読むべき学びのファイルを導く（純粋関数）。触った分野のものだけを返し、
 * general はいつも先頭に入れる。`touchedRuleAreas` と同じ分け方を使う（二重定義しない）。
 * @param {string[]} files 変えたファイル（repo 相対）
 * @returns {string[]} repo 相対のパス
 */
function learnedRuleFilesFor(files) {
    return [GENERAL_AREA, ...touchedRuleAreas(files)].map(learnedRuleFile);
}

/**
 * EPIC の決定待ち（`epic-flow.js` の `parseEpicDecisionsData` で読んだ 1 件）と人間の答えから、
 * 学び 1 件の入力を作る（純粋関数）。指揮役が、答えが AI のおすすめと違ったときに使う。
 * @param {object} d 決定待ち { issue, pr, ref, title, recommendation, alternatives, adopted }
 * @param {{epic?: number, answer: string, reason?: string, text: string, areas?: string[], kind?: string}} a
 * @returns {object} {@link newLearningEntry} の input
 */
function learningInputFromDecision(d, a) {
    const dd = d || {};
    return {
        kind: LEARNING_KINDS.includes(a.kind) ? a.kind : 'intent',
        areas: a.areas || [],
        text: a.text,
        reason: a.reason || null,
        source: {
            epic: a.epic,
            issue: dd.issue,
            question: [dd.ref, dd.title].filter(Boolean).join(' '),
            recommendation: dd.recommendation || dd.adopted || null,
            answer: a.answer,
        },
    };
}

// ---------------------------------------------------------------- 学びの見直し（#4488）
//
// 学びを PR にする前に、daemon が「学びの見直し」の Issue を 1 つ作り、`learnings-review` の worker が
// 学び 1 件ごとに関係する PR の全体像を読んで、本当の学び・書く先・すでにある決まりとの重なりを考え直す。
// worker はそれを artifact のページ（tools/autopilot/templates/learnings-review/）にし、人間はページで
// 学びごとに「採る・直して採る・考え直して・捨てる」を選んで送る。「考え直して」が 1 つでもあれば同じページで
// 見直し、全部が決まったら、いまの `learnings` の worker が合意した文だけを書いて PR にする。
// 見直しの Issue は Project の新しい状態を持たない（Backlog・Kind=Issue・🙋 = 人間の番）。PR の `Closes` で閉じる。

/** 見直しの記録（置き場の中・`.` 始まりなので学びの一覧には入らない） */
const LEARNINGS_REVIEW_FILE = '.review.json';

/** 見直しの Issue の本文の目印（ためた学びの id を持つ。daemon は Bot が書いたものだけを信じる） */
const LEARNINGS_REVIEW_MARKER_RE = /<!--\s*autopilot-learnings-review\s+ids=([\w.,-]*)\s*-->/;

/** 見直しのページの URL を Issue に書くコメントの目印 */
function learningsReviewPageMarker(round) {
    return `<!-- autopilot-learnings-review-page round=${round} -->`;
}

/** ページで選べる答え（テンプレートの LC と同じ値にする） */
const LEARNINGS_REVIEW_CHOICES = ['take', 'edit', 'rethink', 'drop'];
const LEARNINGS_REVIEW_CHOICE_LABELS = { take: '採る', edit: '直して採る', rethink: '考え直して', drop: '捨てる' };

/** ページのデータの形の版。形を変えたら上げ、テンプレートの JS と合わせる。 */
const LEARNINGS_REVIEW_SCHEMA = 1;

/** テンプレートの中で、データの JSON に置きかえる印 */
const LEARNINGS_REVIEW_TOKEN = '/*__LEARNINGS_REVIEW_DATA__*/null';

/** 全部を通して見えた学びの行の id（ためた学びに結びつかない） */
const LEARNINGS_REVIEW_OVERALL_ID = 'G1';

/** 学びの書く先として受ける形（docs/ の Markdown だけ。PR は docs/ だけを変える）。`..` を含むもの（docs/ の外へ出られる）は断る */
const LEARNINGS_REVIEW_TARGET_RE = /^docs\/(?!.*\.\.)[\w./-]{1,200}\.md$/;

/** 答えの文書のパス（round ごと・`collection/doc` の 2 段） */
function learningsReviewAnswerDocPath(round) { return `answers/round-${round}`; }

/** 見直しの Issue の題（題の `docs(autopilot):` の後ろは日本語・#4488） */
function learningsReviewIssueTitle(count) {
    return `docs(autopilot): ためた学び ${count} 件を見直す`;
}

/**
 * 学び 1 件に出てくる Issue・PR の番号（本文・理由・もとの問いと答え）。worker が全体像を集める入口にする（純粋関数）。
 * @param {object} e
 * @returns {number[]} 小さい順・重複なし
 */
function learningIssueRefs(e) {
    const s = (e && e.source) || {};
    const nums = new Set();
    for (const n of [s.epic, s.issue]) if (Number.isInteger(n) && n > 0) nums.add(n);
    const text = [e && e.text, e && e.reason, s.question, s.recommendation, s.answer].filter(Boolean).join('\n');
    for (const m of text.matchAll(/(?:^|[^\w&])#(\d{1,6})\b/g)) nums.add(Number(m[1]));
    return [...nums].sort((a, b) => a - b);
}

/**
 * 見直しの Issue の本文（純粋関数）。学びの一覧・もとの場面へのリンク・ためた学びの id の印を書く。
 * @param {object[]} entries
 * @param {{repo: string}} opts
 * @returns {string}
 */
function learningsReviewIssueBody(entries, opts) {
    const repo = (opts && opts.repo) || 'smalruby/smalruby3-editor';
    const link = (n) => `[#${n}](https://github.com/${repo}/issues/${n})`;
    const ids = (entries || []).map((e) => e.id);
    const kindLabel = { review: 'レビューの観点', persona: 'ペルソナ', intent: '人間の意図' };
    const lines = [
        `<!-- autopilot-learnings-review ids=${ids.join(',')} -->`,
        '## 何をするか',
        '',
        `ためた学び ${ids.length} 件を、PR にする前に見直す。AI（\`learnings-review\`）が学び 1 件ごとに関係する Issue と PR の全体像を読み、`
            + '本当の学び・書く先・すでにある決まりとの重なりを考え直して、ページ（artifact）にまとめる。人間はページで答えを送る。',
        '全部が決まったら、AI が合意した文だけを書いた PR を作る（その PR の `Closes` でこの Issue は閉じる）。',
        '',
        '## ためた学び',
        '',
    ];
    (entries || []).forEach((e, i) => {
        const refs = learningIssueRefs(e);
        const where = refs.length ? `（もとの場面: ${refs.map(link).join('・')}）` : '';
        lines.push(`- **L${i + 1}**（${kindLabel[e.kind] || kindLabel.intent}・${normalizeAreas(e.areas).join(', ')}）${where}`);
        lines.push(`  ${escapeMarkers(String(e.text || '').replace(/\s*\n\s*/g, ' ').slice(0, 400))}`);
    });
    lines.push('', '🤖 autopilot', '');
    return lines.join('\n');
}

/**
 * 見直しの Issue の本文から、ためた学びの id を読む（純粋関数）。目印が無ければ null。
 * @param {string} body
 * @returns {string[]|null}
 */
function parseLearningsReviewIds(body) {
    const m = LEARNINGS_REVIEW_MARKER_RE.exec(String(body || ''));
    if (!m) return null;
    return m[1].split(',').filter((s) => /^[\w.-]{1,120}$/.test(s));
}

/**
 * 見直しの worker に渡す作業メモ（Markdown・純粋関数）。学びごとに、ページの行の番号（L1…）・もとの場面の番号と、
 * 読むべきもの（Q2 = a の全体像）を並べる。
 * @param {object[]} entries
 * @param {{issue: number, round: number, repo: string, url?: string|null}} ctx
 * @returns {string}
 */
function renderLearningsReviewWorkFile(entries, ctx) {
    const repo = ctx.repo || 'smalruby/smalruby3-editor';
    const lines = [
        '<!-- autopilot-learnings-review-work -->',
        `# 学びの見直し（#${ctx.issue}・${ctx.round} 回目）`,
        '',
        `学び ${entries.length} 件。ページの行は L1〜L${entries.length}（この順）と、全部を通して見た ${LEARNINGS_REVIEW_OVERALL_ID}。`,
        ctx.url ? `ページ（同じ URL を直す）: ${ctx.url}` : 'ページはまだ無い（新しく作る）。',
        '',
    ];
    const kindLabel = { review: 'レビューの観点', persona: 'ペルソナ・次からはこう考える', intent: '人間の意図' };
    entries.forEach((e, i) => {
        const refs = learningIssueRefs(e);
        lines.push(`## L${i + 1} — ${e.id}（${kindLabel[e.kind] || kindLabel.intent}・${normalizeAreas(e.areas).join(', ')}）`, '');
        lines.push(`- いまの書く先: \`${e.kind === 'persona' ? PERSONA_LEARNINGS_FILE : learnedRuleFile(normalizeAreas(e.areas)[0])}\``);
        lines.push(`- ためた学び（下書き）: ${e.text}`);
        if (e.reason) lines.push(`- 人間の理由: ${e.reason}`);
        const s = e.source || {};
        if (s.epic) lines.push(`- EPIC: #${s.epic}`);
        if (s.question) lines.push(`- 問い: ${s.question}`);
        if (s.recommendation) lines.push(`- AI のおすすめ: ${s.recommendation}`);
        if (s.answer) lines.push(`- 人間の答え: ${s.answer}`);
        lines.push(`- 出てくる番号（全体像を読む入口）: ${refs.length ? refs.map((n) => `#${n}`).join(' ') : '（なし）'}`);
        if (refs.length) lines.push(`  - 例: \`bin/bot-gh issue view ${refs[0]} --repo ${repo} --json title,body\``);
        lines.push('');
    });
    return lines.join('\n');
}

/**
 * ページの行を並べる（純粋関数・Q3 = a）。AI が「直したほうがよい」と見た行（`needsFix`）を上に、ほかは元の順のまま。
 * 全部を通した行（{@link LEARNINGS_REVIEW_OVERALL_ID}）はいつも最後。
 * @param {object[]} rows
 * @returns {object[]}
 */
function sortLearningsReviewRows(rows) {
    const list = (rows || []).map((r, i) => ({ r, i }));
    const rank = (x) => (x.r.id === LEARNINGS_REVIEW_OVERALL_ID ? 2 : x.r.needsFix ? 0 : 1);
    return list.sort((a, b) => rank(a) - rank(b) || a.i - b.i).map((x) => x.r);
}

/**
 * ページのデータの形を確かめてそろえる（純粋関数）。worker が書いたデータをテンプレートに埋める前に通す。
 * 行の並びは {@link sortLearningsReviewRows}。候補の書く先は docs/ の Markdown か null（書かない）だけを受ける。
 * すでにある決まりを変える候補は `before`（いまの文）を持つ。`before` があって `text` が空なら「消す」。
 * @param {object} d
 * @returns {{ok: true, data: object}|{ok: false, errors: string[]}}
 */
function normalizeLearningsReviewPage(d) {
    const errors = [];
    if (!d || typeof d !== 'object') return { ok: false, errors: ['data is not an object'] };
    const round = Number(d.round);
    if (!Number.isInteger(round) || round < 1) errors.push('round must be a positive integer');
    const issue = Number(d.issue);
    if (!Number.isInteger(issue) || issue < 1) errors.push('issue must be a positive integer');
    const rows = Array.isArray(d.learnings) ? d.learnings : [];
    if (!rows.length) errors.push('learnings must be a non-empty array');
    const seen = new Set();
    const out = [];
    for (const r of rows) {
        const id = String((r && r.id) || '');
        if (!/^(?:L\d{1,3}|G1)$/.test(id) || seen.has(id)) { errors.push(`bad or duplicate row id: ${id}`); continue; }
        seen.add(id);
        const cands = (Array.isArray(r.cands) ? r.cands : []).map((c) => ({
            label: String((c && c.label) || '').slice(0, 80),
            text: String((c && c.text) || '').trim().slice(0, 2000),
            target: c && c.target != null && c.target !== '' ? String(c.target) : null,
            // すでにある決まりを変える・消す候補だけが持つ、いまの文（#5055）。変えた理由を ADR に残すために使う
            before: c && c.target ? String(c.before || '').trim().slice(0, 2000) : '',
        }));
        if (!cands.length) errors.push(`${id}: cands must be a non-empty array`);
        for (const c of cands) {
            if (c.target != null && !LEARNINGS_REVIEW_TARGET_RE.test(c.target)) errors.push(`${id}: target must be docs/**.md or null (${c.target})`);
            if (c.target != null && !c.text && !c.before) errors.push(`${id}: a candidate with a target needs text (or before to delete)`);
        }
        const recommended = Number.isInteger(r.recommended) && r.recommended >= 0 && r.recommended < cands.length ? r.recommended : 0;
        out.push({
            id,
            learningId: id === LEARNINGS_REVIEW_OVERALL_ID ? null : (typeof r.learningId === 'string' ? r.learningId : null),
            area: String(r.area || ''), src: String(r.src || ''), draft: String(r.draft || ''),
            qa: Array.isArray(r.qa) ? r.qa : [], picture: Array.isArray(r.picture) ? r.picture : [],
            gap: String(r.gap || ''), needsFix: Boolean(r.needsFix),
            issues: Array.isArray(r.issues) ? r.issues.filter((x) => x && typeof x.title === 'string') : [],
            cands, recommended,
        });
        if (id !== LEARNINGS_REVIEW_OVERALL_ID && !out[out.length - 1].learningId) errors.push(`${id}: learningId is required`);
    }
    if (errors.length) return { ok: false, errors };
    return {
        ok: true,
        data: {
            schema: LEARNINGS_REVIEW_SCHEMA, round, issue, repo: String(d.repo || ''),
            title: String(d.title || learningsReviewIssueTitle(out.filter((r) => r.learningId).length)),
            answerDoc: learningsReviewAnswerDocPath(round),
            previous: Array.isArray(d.previous) ? d.previous : [],
            learnings: sortLearningsReviewRows(out),
        },
    };
}

/**
 * ページの db の答え（`answers/round-N` の中身）をそろえる（純粋関数・閲覧者が書いた値なので必ず通す）。
 * 送っていない（下書き）・round が違うものは null。
 * @param {object|null} doc `{status, round, items: {L1: {choice, cand, text, note}}, comment}`
 * @param {number} round
 * @returns {{round: number, items: object, comment: string}|null}
 */
function normalizeLearningsReviewAnswer(doc, round) {
    if (!doc || typeof doc !== 'object' || doc.status !== 'submitted') return null;
    if (Number(doc.round) !== round) return null;
    const items = {};
    const src = doc.items && typeof doc.items === 'object' ? doc.items : {};
    for (const [id, a] of Object.entries(src)) {
        if (!/^(?:L\d{1,3}|G1)$/.test(id) || !a || typeof a !== 'object') continue;
        if (!LEARNINGS_REVIEW_CHOICES.includes(a.choice)) continue;
        const cand = Number(a.cand);
        items[id] = {
            choice: a.choice,
            cand: Number.isInteger(cand) && cand >= 0 ? cand : null,
            text: typeof a.text === 'string' ? a.text.trim().slice(0, 2000) : '',
            note: typeof a.note === 'string' ? a.note.trim().slice(0, 2000) : '',
        };
    }
    return { round, items, comment: typeof doc.comment === 'string' ? doc.comment.slice(0, 4000) : '' };
}

/**
 * 送られた答えから次の段を決める（純粋関数）。
 *  - `wait`: 答えがまだ送られていない（下書き）
 *  - `revise`: 「考え直して」が 1 つでもある、または答えていない行・文の無い「直して採る」がある → 同じページで見直す
 *  - `pr`: 全部が決まった → 合意した文（`agreed`）だけを `learnings` の worker に渡す
 * 「採る」は選んだ候補（無ければ AI のおすすめ）の文と書く先、「直して採る」は人間が直した文と候補の書く先を使う。
 * 書く先が null の候補（「書かない」）を採ったものと「捨てる」は `dropped`（マージで片づける id）と、理由つきの `rejected` に入れる
 * （ADR に残す・#5055）。全部を通した行は、書く候補があったのに書かなかったときだけ `rejected` に入れる。
 * 書く先の無い候補のまま「直して採る」を選んだものは、書く先が決まらないので考え直しに回す。
 * @param {object|null} answer {@link normalizeLearningsReviewAnswer} の結果
 * @param {object} page {@link normalizeLearningsReviewPage} の data
 * @returns {{next: 'wait'|'revise'|'pr', reconsider: string[], missing: string[], agreed: object[], dropped: string[], rejected: object[], issues: object[]}}
 */
function learningsReviewNextStep(answer, page) {
    const res = { next: 'wait', reconsider: [], missing: [], agreed: [], dropped: [], rejected: [], issues: [] };
    if (!answer) return res;
    const reject = (row, a, kind) => {
        if (row.learningId) res.dropped.push(row.learningId);
        const written = row.cands.find((c) => c.target);
        if (!row.learningId && !written) return;
        res.rejected.push({
            row: row.id, learningId: row.learningId, answer: kind, text: row.draft || (written || row.cands[0]).text, note: a.note || '', gap: row.gap,
        });
    };
    for (const row of (page && page.learnings) || []) {
        const a = answer.items[row.id];
        if (!a) { res.missing.push(row.id); continue; }
        if (a.choice === 'rethink') { res.reconsider.push(row.id); continue; }
        if (a.choice === 'drop') { reject(row, a, 'drop'); continue; }
        const cand = row.cands[a.cand != null && a.cand < row.cands.length ? a.cand : row.recommended] || row.cands[0];
        const text = a.choice === 'edit' ? a.text : cand.text;
        if (a.choice === 'edit' && !text) { res.missing.push(row.id); continue; }
        if (!cand.target && a.choice === 'edit') { res.reconsider.push(row.id); continue; }
        if (!cand.target) reject(row, a, 'skip');
        else {
            res.agreed.push({
                row: row.id, learningId: row.learningId, target: cand.target, text, note: a.note || '',
                before: cand.before, gap: row.gap, choice: a.choice,
            });
        }
        for (const iss of row.issues || []) res.issues.push({ row: row.id, title: iss.title, body: String(iss.body || '') });
    }
    res.next = res.reconsider.length || res.missing.length ? 'revise' : 'pr';
    return res;
}

/**
 * 見直しの worker の結果（`pr` の段）で渡された合意した文を、daemon が受け取る前にそろえる（純粋関数）。
 * 見直しに入れた学び（`ids`）に結びつくもの（と全部を通した行）だけ・書く先は docs/ の Markdown だけを通す。
 * @param {*} agreed
 * @param {string[]} ids
 * @returns {object[]}
 */
function normalizeAgreedLearnings(agreed, ids) {
    const known = new Set(ids || []);
    const out = [];
    for (const a of Array.isArray(agreed) ? agreed : []) {
        if (!a || typeof a !== 'object') continue;
        const learningId = a.learningId == null ? null : String(a.learningId);
        if (learningId != null && !known.has(learningId)) continue;
        const target = String(a.target || '');
        const text = String(a.text || '').trim().slice(0, 2000);
        const before = String(a.before || '').trim().slice(0, 2000);
        if (!LEARNINGS_REVIEW_TARGET_RE.test(target) || (!text && !before)) continue;
        out.push({
            row: String(a.row || ''), learningId, target, text, note: String(a.note || '').slice(0, 2000),
            before, gap: String(a.gap || '').slice(0, 2000), choice: a.choice === 'edit' ? 'edit' : 'take',
        });
    }
    return out;
}

/**
 * 見直しの worker の結果で渡された「捨てた・書かない」学びを、daemon が受け取る前にそろえる（純粋関数・#5055）。
 * 見直しに入れたのに合意にも `rejected` にも無い学びは、`unknown` として足す（worker の渡し忘れで、理由の記録が黙って消えないように）。
 * @param {*} rejected
 * @param {string[]} ids
 * @param {object[]} agreed {@link normalizeAgreedLearnings} の結果
 * @returns {object[]}
 */
function normalizeRejectedLearnings(rejected, ids, agreed) {
    const known = new Set(ids || []);
    const seen = new Set((agreed || []).map((a) => a.learningId).filter(Boolean));
    const out = [];
    for (const r of Array.isArray(rejected) ? rejected : []) {
        if (!r || typeof r !== 'object') continue;
        const learningId = r.learningId == null ? null : String(r.learningId);
        if (learningId != null && (!known.has(learningId) || seen.has(learningId))) continue;
        if (learningId == null && r.row !== LEARNINGS_REVIEW_OVERALL_ID) continue;
        if (learningId != null) seen.add(learningId);
        out.push({
            row: String(r.row || ''), learningId, answer: ['drop', 'skip'].includes(r.answer) ? r.answer : 'unknown',
            text: String(r.text || '').trim().slice(0, 2000), note: String(r.note || '').trim().slice(0, 2000), gap: String(r.gap || '').slice(0, 2000),
        });
    }
    for (const id of known) if (!seen.has(id)) out.push({ row: '', learningId: id, answer: 'unknown', text: '', note: '', gap: '' });
    return out;
}

// ---------------------------------------------------------------- 変えた・捨てた理由を ADR に残す（#5055）
//
// learned/*.md とペルソナの docs には経緯を書かない。そのかわり、すでにある決まりを変えた・消した学びと、捨てた・
// 「書かない」にした学びの理由を、見直し 1 回につき 1 つの ADR に残す。次の見直しがそれを読み、一度直した誤りに戻さない。
// 人間の理由が無いものは、学びの PR で 1 回だけ頼む（答えは任意）。答えは address-review が ADR に書き足す。

/** 作業メモの、ADR に書くものの節の見出し（プロンプト `autopilot-learnings.md` と同じ） */
const LEARNINGS_ADR_HEADING = '## ADR に残す学び';

/** 理由を頼むコメントの目印（学びの PR に 1 つ・書くのは daemon だけ） */
const LEARNINGS_REASON_REQUEST_MARKER = '<!-- autopilot-learnings-reason-request';

/** 決めたことの表示名（change / delete は合意した学び、ほかは {@link normalizeRejectedLearnings} の answer） */
const LEARNING_DECISION_LABELS = {
    change: 'すでにある決まりを変えた', delete: 'すでにある決まりを消した',
    drop: '捨てる', skip: '書かない', unknown: '書かなかった（答えを読み取れていない）',
};

/**
 * ADR に残す学びを集める（純粋関数）。足しただけの学びは入れない（空なら ADR を作らない）。
 * @param {object[]} agreed {@link normalizeAgreedLearnings} の結果
 * @param {object[]} rejected {@link normalizeRejectedLearnings} の結果
 * @param {object[]} entries ためた学び
 * @returns {Array<{row:string, decision:string, answer:string, learning:string, target:?string, before:string, after:string,
 *   note:string, gap:string, refs:number[]}>}
 */
function learningsAdrItems(agreed, rejected, entries) {
    const byId = new Map((entries || []).map((e) => [e.id, e]));
    const item = (x, rest) => {
        const e = byId.get(x.learningId);
        return {
            row: x.row || x.learningId || '', learning: (e && e.text) || x.text || '', note: x.note || '', gap: x.gap || '',
            refs: e ? learningIssueRefs(e) : [], target: null, before: '', after: '', ...rest,
        };
    };
    return [
        // 変えた理由は、見直しのコメントが無ければ、もとの答えで聞いた理由を使う（捨てた理由にはならないので rejected には使わない）
        ...(agreed || []).filter((a) => a.before).map((a) => item({ ...a, note: a.note || (byId.get(a.learningId) || {}).reason }, {
            decision: a.text ? 'change' : 'delete', answer: LEARNINGS_REVIEW_CHOICE_LABELS[a.choice] || LEARNINGS_REVIEW_CHOICE_LABELS.take,
            target: a.target, before: a.before, after: a.text,
        })),
        ...(rejected || []).map((r) => item(r, { decision: r.answer, answer: LEARNING_DECISION_LABELS[r.answer] })),
    ];
}

/**
 * ADR に書く理由（純粋関数）。人間のコメントだけを人間の理由とし、AI の見立ては推測と分かるように書く。
 * @param {{note?: string, gap?: string}} item
 * @returns {string}
 */
function learningReasonText(item) {
    if (item.note) return item.note;
    return item.gap ? `理由は聞いていない（AI の推測: ${item.gap}）` : '理由は聞いていない';
}

/** 公開の場所（ADR・PR のコメント）に写す 1 項目。秘密を伏せ、機械の目印になる HTML コメントを崩す */
function publicSnippet(s) {
    return escapeMarkers(draftSnippet(s, 1000));
}

/**
 * 作業メモの「ADR に残す学び」の節（純粋関数）。無ければ空。
 * @param {object[]} items {@link learningsAdrItems} の結果
 * @param {{issue: number, repo: string}} ctx
 * @returns {string[]}
 */
function renderLearningsAdrSection(items, ctx) {
    if (!items.length) return [];
    const lines = [LEARNINGS_ADR_HEADING, '',
        `ここは理由の記録で、書く先には写さない（変えた学びの後の文は、上の書く先の節にもある。そちらは書く先に書く）。\`docs/adr/NNNN-learnings-review-${ctx.issue}.ja.md\` の 1 つにまとめる（手順は autopilot-learnings.md）。`, ''];
    for (const i of items) {
        lines.push(`### ${i.row}`, '', `- 学び: ${publicSnippet(i.learning)}`, `- 決めたこと: ${LEARNING_DECISION_LABELS[i.decision]}`);
        if (i.target) lines.push(`- 書く先: \`${i.target}\``, `- 前の文: ${publicSnippet(i.before)}`);
        if (i.after) lines.push(`- 後の文: ${publicSnippet(i.after)}`);
        lines.push(`- 理由: ${publicSnippet(learningReasonText(i))}`);
        if (i.refs.length) lines.push(`- もとの場面: ${i.refs.map((n) => `[#${n}](https://github.com/${ctx.repo}/issues/${n})`).join('・')}`);
        lines.push('');
    }
    return lines;
}

/**
 * 学びの PR で、人間の理由が無い学びの理由を頼むコメント（純粋関数）。頼むものが無ければ null。
 * @param {object[]} items {@link learningsAdrItems} の結果
 * @param {{issue: number}} ctx 見直しの Issue
 * @returns {string|null}
 */
function renderLearningReasonRequest(items, ctx) {
    const ask = (items || []).filter((i) => !i.note);
    if (!ask.length) return null;
    const lines = [
        `${LEARNINGS_REASON_REQUEST_MARKER} issue=${ctx.issue} -->`,
        '### 理由があれば、できれば追加してください（任意）',
        '',
        '次の学びは、変えた・捨てた理由をまだ聞いていません。理由があると、次の見直しの精度が上がります。',
        '答えなくても、このまま Approve してマージできます（ADR には「理由は聞いていない」と残ります）。',
        '',
    ];
    for (const i of ask) {
        lines.push(`- **${i.row}** ${publicSnippet(i.learning)}`);
        if (i.before) lines.push(`  - 前の文: ${publicSnippet(i.before)}`);
        if (i.after) lines.push(`  - 後の文: ${publicSnippet(i.after)}`);
        lines.push(`  - 人間の答え: ${i.answer}`);
        if (i.gap) lines.push(`  - AI の推測: ${publicSnippet(i.gap)}`);
    }
    lines.push('', `答え方: この PR に「${ask[0].row}: （理由）」のように一言でコメントし、🙋 HITL のラベルを外してください。AI が ADR に書き足して、また 🙋 で戻します。`,
        'コメントだけでは AI は動きません。');
    return lines.join('\n');
}

/** 理由を頼むコメントを、autopilot の Bot がもう書いたか（純粋関数） */
function findLearningReasonRequest(comments) {
    return (comments || []).find((c) => isAutopilotMarkerComment(c) && String(c.body || '').startsWith(LEARNINGS_REASON_REQUEST_MARKER)) || null;
}

/**
 * address-review が ADR に書き足す、理由の答えのコメントを選ぶ（純粋関数）。頼んだコメントより後の、書きこみの権限がある
 * 人間のコメントのうち、まだ扱っていないもの（`addressReviewMarker` の handled-instructions で見る）。頼みの無い PR では空。
 * @param {Array<{id:(number|string), body?:string, user?:object}>} comments PR の会話コメント
 * @param {object|Map} permissions login → 権限
 * @returns {object[]} 古い順
 */
function selectLearningReasonAnswers(comments, permissions) {
    const request = findLearningReasonRequest(comments);
    if (!request) return [];
    const handled = handledInstructionIds(comments);
    return comments
        .filter((c) => c && Number(c.id) > Number(request.id) && isTrustedHuman(c.user, permissions) && !handled.has(Number(c.id)))
        .sort((a, b) => Number(a.id) - Number(b.id));
}

/**
 * 見直しの記録から、見直しの途中か・見直しに入れた学びの id を読む（純粋関数）。{@link learningsPrPlan} がこの id を数えない。
 * @param {object|null} rec 見直しの記録 `{issue, ids, stage: 'reviewing'|'waiting'|'redo'|'pr'|'close', url, round}`
 * @returns {{active: boolean, ids: string[]}}
 */
function learningsReviewIds(rec) {
    return { active: Boolean(rec && rec.issue), ids: (rec && Array.isArray(rec.ids)) ? rec.ids : [] };
}

/**
 * 見直しの続きで worker をどちらの形で起こすか（純粋関数）。ページがまだ無い・作り直す（`redo`）なら `draft`、
 * ページがあれば送られた答えを読む `answers`（daemon が途中で止まって `reviewing` のまま残ったときも同じ分け方）。
 * @param {{stage?: string, url?: string|null}} rec
 * @returns {'draft'|'answers'}
 */
function learningsReviewMode(rec) {
    return !rec || rec.stage === 'redo' || !rec.url ? 'draft' : 'answers';
}

/**
 * 合意した文を `learnings` の worker に渡す作業メモ（純粋関数）。書く先ごとに、合意した文だけを並べる。
 * 変えた・捨てた学びと理由は、書く文と混ざらないよう最後の {@link LEARNINGS_ADR_HEADING} の節に分ける（#5055）。
 * @param {object[]} agreed {@link normalizeAgreedLearnings} の結果
 * @param {{issue: number, url?: string|null, repo?: string, entries?: object[], rejected?: object[]}} ctx
 * @returns {string}
 */
function renderAgreedLearningsWorkFile(agreed, ctx) {
    const repo = ctx.repo || 'smalruby/smalruby3-editor';
    const byId = new Map((ctx.entries || []).map((e) => [e.id, e]));
    const adr = learningsAdrItems(agreed, ctx.rejected, ctx.entries);
    const lines = [
        '<!-- autopilot-learnings-work reviewed=1 -->',
        '# 見直しで合意した学び（書く先ごと）',
        '',
        `学びの見直し: #${ctx.issue}${ctx.url ? `（ページ: ${ctx.url}）` : ''}。PR の本文に \`Closes #${ctx.issue}\` を入れる。`,
        '**ここにある文だけを、書かれた書く先に書く**（言い回しは同じ節のほかの項目にそろえてよいが、意味を変えない・足さない）。',
        ...(agreed && agreed.length ? [] : ['書く文は無い。**ADR だけ**の PR を作る。']),
        '',
    ];
    const byTarget = new Map();
    for (const a of agreed || []) {
        if (!byTarget.has(a.target)) byTarget.set(a.target, []);
        byTarget.get(a.target).push(a);
    }
    for (const target of [...byTarget.keys()].sort()) {
        lines.push(`## \`${target}\``, '');
        for (const a of byTarget.get(target)) {
            lines.push(`### ${a.row}${a.learningId ? `（${a.learningId}）` : ''}`, '');
            if (a.before) lines.push(`${a.text ? '次の文を、下の文に置きかえる' : '次の文を消す'}: ${a.before}`, '');
            if (a.text) lines.push(a.text, '');
            if (a.note) lines.push(`- 人間のコメント: ${a.note}`);
            const e = a.learningId ? byId.get(a.learningId) : null;
            const refs = e ? learningIssueRefs(e) : [];
            if (refs.length) lines.push(`- もとの場面: ${refs.map((n) => `[#${n}](https://github.com/${repo}/issues/${n})`).join('・')}`);
            lines.push('');
        }
    }
    lines.push(...renderLearningsAdrSection(adr, { issue: ctx.issue, repo }));
    return lines.join('\n');
}

/**
 * 見直しの worker の結果から、次の記録と daemon がすることを決める（純粋関数）。
 *  - 下書き・見直し（`next` が `drafted` / `revise`）: artifact の URL を受けて `waiting` にし、Issue に URL を書いて 🙋
 *  - 答えがまだ（`wait`）: `waiting` のまま。何も書かない
 *  - 全部決まった（`pr`）: 合意した文（{@link normalizeAgreedLearnings}）を記録して `pr` にし、PR の worker を起こす。
 *    合意した文が 1 つも無くても（全部「捨てる」・「書かない」）、捨てた理由を残す ADR だけの PR を作る（#5055）
 *  - 失敗: 前の段に戻す（URL があれば `waiting`、無ければ `redo`）。理由を残す
 * worker の URL は artifact の URL の形のときだけ受ける。2 回目からは前と同じ URL を使う（同じページを直す）。
 * @param {object} rec いまの記録 `{issue, ids, key, stage, round, url}`
 * @param {{ok: boolean, result?: object, reason?: string}} run worker の結果
 * @param {{mode: 'draft'|'answers', now: number, isArtifactUrl: function}} ctx
 * @returns {{rec: object, action: 'comment'|'none'|'pr'|'failed', comment?: string, error?: string}}
 */
function planLearningsReviewOutcome(rec, run, ctx) {
    const base = { ...rec, updatedAt: new Date(ctx.now).toISOString() };
    const fail = (why) => ({ rec: { ...base, stage: rec.url ? 'waiting' : 'redo', lastError: why }, action: 'failed', error: why });
    if (!run || !run.ok) return fail((run && run.reason) || 'worker failed');
    const r = run.result || {};
    if (r.signal !== 'done') return fail(r.error || r.reason || `signal=${r.signal}`);
    const next = r.next || (ctx.mode === 'draft' ? 'drafted' : null);
    if (next === 'drafted' || next === 'revise') {
        const url = rec.url || (typeof r.artifactUrl === 'string' ? r.artifactUrl.trim() : '');
        if (!ctx.isArtifactUrl(url)) return fail('worker did not report an artifact URL');
        const round = next === 'revise' ? (Number.isInteger(r.round) && r.round > rec.round ? r.round : rec.round + 1) : rec.round;
        const comment = [
            learningsReviewPageMarker(round),
            round === 1 ? `学びの見直しのページを作った: ${url}` : `学びの見直しのページを直した（${round} 回目・前の答えとコメントは残してある）: ${url}`,
            '',
            'ページで学びごとに「採る・直して採る・考え直して・捨てる」を選び、「答えを送る」を押してから、モニターの「📨 答えを送った」を押してください。',
            r.summary ? `\n${escapeMarkers(String(r.summary).slice(0, 600))}` : '',
        ].join('\n');
        return { rec: { ...base, stage: 'waiting', url, round, lastError: null }, action: 'comment', comment };
    }
    if (next === 'wait') return { rec: { ...base, stage: 'waiting', lastError: 'ページの答えがまだ送られていません' }, action: 'none' };
    if (next === 'pr') {
        const agreed = normalizeAgreedLearnings(r.agreed, rec.ids);
        const createdIssues = (Array.isArray(r.createdIssues) ? r.createdIssues : []).filter((n) => Number.isInteger(n) && n > 0);
        const rejected = normalizeRejectedLearnings(r.rejected, rec.ids, agreed);
        return { rec: { ...base, stage: 'pr', agreed, rejected, createdIssues, lastError: null }, action: 'pr' };
    }
    return fail(`unknown next: ${next}`);
}

module.exports = {
    LEARNING_ORIGINS,
    LEARNING_ORIGIN_LABELS,
    LEARNINGS_SEEN_FILE,
    LEARNINGS_SEEN_MAX,
    LEARNING_DRAFT_REF_RE,
    learningDedupeKey,
    planDraftLearnings,
    nextSeenKeys,
    countLearningsByOrigin,
    learningOrigin,
    draftsFromReleaseAnswer,
    draftsFromMonitorAnswer,
    draftsFromScreenSwitch,
    draftsFromResult,
    planLearningsReviewOutcome,
    LEARNINGS_REVIEW_FILE,
    LEARNINGS_REVIEW_CHOICES,
    LEARNINGS_REVIEW_CHOICE_LABELS,
    LEARNINGS_REVIEW_SCHEMA,
    LEARNINGS_REVIEW_TOKEN,
    LEARNINGS_REVIEW_OVERALL_ID,
    LEARNINGS_REVIEW_TARGET_RE,
    learningsReviewPageMarker,
    learningsReviewAnswerDocPath,
    learningsReviewIssueTitle,
    learningIssueRefs,
    learningsReviewIssueBody,
    parseLearningsReviewIds,
    renderLearningsReviewWorkFile,
    sortLearningsReviewRows,
    normalizeLearningsReviewPage,
    normalizeLearningsReviewAnswer,
    learningsReviewNextStep,
    normalizeAgreedLearnings,
    normalizeRejectedLearnings,
    LEARNINGS_ADR_HEADING,
    LEARNINGS_REASON_REQUEST_MARKER,
    learningsAdrItems,
    learningReasonText,
    renderLearningReasonRequest,
    findLearningReasonRequest,
    selectLearningReasonAnswers,
    learningsReviewIds,
    learningsReviewMode,
    renderAgreedLearningsWorkFile,
    learningInputFromDecision,
    LEARNINGS_DIR,
    LEARNINGS_PR_FILE,
    LEARNED_RULES_DIR,
    GENERAL_AREA,
    LEARNING_KINDS,
    PERSONA_LEARNINGS_FILE,
    PERSONA_LEARNINGS_HEADING,
    PERSONA_GROUP,
    learningTargetFile,
    KNOWN_AREAS,
    DEFAULT_LEARNINGS_PR_THRESHOLD,
    DEFAULT_LEARNINGS_MAX_AGE_MS,
    LEARNINGS_PR_ALLOWED_RE,
    normalizeAreas,
    validateLearning,
    newLearningEntry,
    learningFileName,
    learnedRuleFile,
    groupLearningsByArea,
    learningsPrPlan,
    summarizeChecks,
    canMergeLearningsPr,
    learningsAction,
    renderLearningsWorkFile,
    learnedRuleFilesFor,
};
