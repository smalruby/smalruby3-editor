'use strict';
/**
 * fyi-skips.js — 見送った FYI（レビューの指摘のうち、振る舞いが変わる・大きめなどの理由で直さなかったもの）の
 * 台帳の判断（純粋関数のみ・#3911 の P6）。
 *
 * 人間の判断（2026-12-17）: 大きめの FYI は見送りでよい。人間に確かめてもらわず、確認ページに記録だけを残す。
 * ただし同じような見送りが 2 回・3 回とくり返したら、やることとして人間の確認に載せる。そのために、見送った FYI を
 * EPIC をまたいで数えられる形で、gitignore された置き場（{@link FYI_SKIPS_FILE}・1 行 1 件の JSON）にためる。
 *
 * **似たものをまとめる鍵**は `<分野>/<種類>`（{@link fyiSkipKey}）。分野は `.claude/rules/<area>/` と同じ名前
 * （学びと同じ・`learnings.js` の `normalizeAreas`）、種類は決まった一覧（{@link FYI_CATEGORIES}）から選ぶ。
 * 文から機械的に作る鍵（言いかえで割れる）より、worker が一覧から選ぶほうが、同じものが同じ鍵になる。
 *
 * I/O・時計・乱数は持ち込まない（置き場の読み書きは `fyi-skips-io.js`）。
 */

const { normalizeAreas } = require('./learnings');

/** 台帳の置き場（repo 相対・gitignore 済みの tmp/ 配下。daemon と同じ checkout に置き、worktree をまたいで数える） */
const FYI_SKIPS_FILE = 'tmp/autopilot-fyi-skips.jsonl';

/**
 * 見送った FYI の種類（鍵の後ろ半分）。足すときは docs/autopilot/README.md の「見送った FYI の台帳」の表も直す。
 */
const FYI_CATEGORIES = [
    'wording', // 画面の言葉・札・ラベル
    'layout', // 配置・余白・見た目
    'state', // 状態の組み合わせ（空・期限切れ・開き直しなど）への対応
    'consistency', // 画面のあいだ・先生と生徒のあいだの食い違い
    'a11y', // キーボード・読み上げ・色のコントラスト
    'performance', // 速さ・API の回数
    'error-handling', // 失敗したときの扱い・メッセージ
    'naming', // コードの名前
    'refactor', // コードの作り・重複
    'test', // テストの足りないところ
    'docs', // docs・コメント
    'security', // 権限・個人情報（大きいものは見送らずに人間と相談する）
    'other',
];

/** くり返しとみなす回数の既定（2 回目から人間の確認に載せる） */
const DEFAULT_FYI_RECUR_THRESHOLD = 2;

const MAX_TEXT = 1000;

/**
 * 似たものをまとめる鍵（純粋関数）。分野は最初の 1 つ、種類は一覧に無ければ `other`。
 * @param {{area?:string, areas?:string[]|string, category?:string}} p
 * @returns {string} `<分野>/<種類>`
 */
function fyiSkipKey(p) {
    const src = (p && (p.areas != null ? p.areas : p.area)) || '';
    const area = normalizeAreas(src)[0];
    const c = String((p && p.category) || '').trim().toLowerCase();
    return `${area}/${FYI_CATEGORIES.includes(c) ? c : 'other'}`;
}

/**
 * 入力から台帳の 1 件を作る（純粋関数）。時刻は引数で受ける。
 * @param {{area?:string, category?:string, text:string, reason?:string, epic?:number, issue?:number, pr?:number, ref?:string}} input
 * @param {{nowMs:number}} opts
 * @returns {object}
 */
function newFyiSkipEntry(input, opts) {
    const i = input || {};
    const num = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);
    const area = normalizeAreas(i.area || i.areas || '')[0];
    const c = String(i.category || '').trim().toLowerCase();
    return {
        key: fyiSkipKey({ area, category: c }),
        area,
        category: FYI_CATEGORIES.includes(c) ? c : 'other',
        text: String(i.text || '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT),
        reason: i.reason ? String(i.reason).replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT) : null,
        epic: num(i.epic),
        issue: num(i.issue),
        pr: num(i.pr),
        ref: i.ref && /^[A-Za-z]{1,4}\d{1,4}$/.test(String(i.ref)) ? String(i.ref) : null,
        createdAt: new Date(opts.nowMs).toISOString(),
    };
}

/**
 * 台帳の 1 件を検証する（純粋関数）。
 * @param {object} e
 * @returns {{ok:boolean, errors:string[]}}
 */
function validateFyiSkip(e) {
    const errors = [];
    if (!e || typeof e !== 'object') return { ok: false, errors: ['entry is not an object'] };
    if (typeof e.key !== 'string' || !/^[a-z0-9][a-z0-9-]*\/[a-z0-9-]+$/.test(e.key)) errors.push('key must be <area>/<category>');
    if (typeof e.text !== 'string' || !e.text) errors.push('text must be a non-empty string');
    if (!e.issue && !e.pr && !e.epic) errors.push('one of epic / issue / pr is required');
    if (typeof e.createdAt !== 'string' || !Number.isFinite(Date.parse(e.createdAt))) errors.push('createdAt must be a time');
    return { ok: errors.length === 0, errors };
}

/**
 * 台帳の中身（1 行 1 件の JSON）を読む（純粋関数）。読めない行・形の悪い行は捨てる。
 * @param {string} text
 * @returns {object[]}
 */
function parseFyiSkips(text) {
    const out = [];
    for (const line of String(text || '').split('\n')) {
        if (!line.trim()) continue;
        try {
            const e = JSON.parse(line);
            if (validateFyiSkip(e).ok) out.push(e);
        } catch (err) { /* 壊れた行は読まない */ }
    }
    return out;
}

/**
 * 鍵ごとに数える（純粋関数）。同じ PR の同じ指摘（ref）の二重の記録は 1 回に数える。多い順・同じなら鍵の名前順。
 * @param {object[]} entries
 * @returns {Array<{key:string, count:number, epics:number[], items:Array<{text:string, epic:(number|null), issue:(number|null), pr:(number|null), ref:(string|null)}>}>}
 */
function countFyiSkips(entries) {
    const map = new Map();
    const seen = new Set();
    for (const e of entries || []) {
        if (!e || !e.key) continue;
        const id = e.pr && e.ref ? `${e.key}#${e.pr}:${e.ref}` : null;
        if (id && seen.has(id)) continue;
        if (id) seen.add(id);
        if (!map.has(e.key)) map.set(e.key, { key: e.key, count: 0, epics: [], items: [] });
        const g = map.get(e.key);
        g.count++;
        if (e.epic && !g.epics.includes(e.epic)) g.epics.push(e.epic);
        g.items.push({ text: e.text, epic: e.epic || null, issue: e.issue || null, pr: e.pr || null, ref: e.ref || null });
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

/**
 * くり返した見送り（純粋関数）。数が threshold 以上の鍵。`epic` を渡すと、その EPIC の見送りを含む鍵だけにする
 * （その EPIC のリリース確認で人間に聞くもの）。
 * @param {object[]} entries
 * @param {{threshold?:number, epic?:number}} [opts]
 * @returns {ReturnType<typeof countFyiSkips>}
 */
function recurringFyiSkips(entries, opts = {}) {
    const threshold = Number.isInteger(opts.threshold) && opts.threshold > 0 ? opts.threshold : DEFAULT_FYI_RECUR_THRESHOLD;
    return countFyiSkips(entries).filter((g) => g.count >= threshold && (!opts.epic || g.epics.includes(opts.epic)));
}

module.exports = {
    FYI_SKIPS_FILE,
    FYI_CATEGORIES,
    DEFAULT_FYI_RECUR_THRESHOLD,
    fyiSkipKey,
    newFyiSkipEntry,
    validateFyiSkip,
    parseFyiSkips,
    countFyiSkips,
    recurringFyiSkips,
};
