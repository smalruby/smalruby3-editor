'use strict';
/**
 * project-rest.js — Project の項目を REST（`/orgs/{owner}/projectsV2/{n}/items`）で読むための
 * **純粋関数**（#2698）。I/O（gh の呼び出し・ETag の覚え）は project.js の `listItems`。
 *
 * なぜ REST か: `gh project item-list` は GraphQL で 1 回約 100 点。REST は ETag を返し、
 * `If-None-Match` で 304（変わっていない）なら上限に数えない。一覧はたいてい変わっていないので、
 * 多くの回が 0 点になる。REST と item-list は同じ項目を同じ順（手動の並び順）で返す（#2698 で確かめた）。
 */

const crypto = require('crypto');
const { parseIncludedOutput } = require('./api-ledger');

/** 1 ページの件数（REST の上限） */
const PROJECT_ITEMS_PER_PAGE = 100;

/** ページ送りの上限（壊れた Link で回り続けないための保険。100 件 × 50 = 5000 件） */
const PROJECT_ITEMS_MAX_PAGES = 50;

/**
 * ETag を覚えるトークンの数の上限。ETag はトークンごとに違う（Bot の ETag を読み取りのトークンで送ると 200・
 * #2698 のレビューで確かめた）ので、トークンごとに覚える。Bot のトークンは 1 時間ごとに替わるので、
 * 古いものから捨てる（読み取り・Bot・替わる前後の Bot が入れば足りる）。
 */
const PROJECT_ITEMS_TOKEN_CACHES = 4;

/**
 * ETag の覚えのキー（トークンそのものを覚えに置かないよう、sha256 の頭にする）。
 * @param {string|null|undefined} token
 * @returns {string}
 */
function restCacheTokenKey(token) {
    if (!token) return 'default';
    return crypto.createHash('sha256').update(String(token)).digest('hex').slice(0, 16);
}

/**
 * REST で値を取る Project フィールドと、gh の item-list が使うキーの対応。
 * gh はフィールド名の先頭を小文字にしたキーで返す（"AI Status" → "aI Status"）。
 * `normalizeProjectItem` が読むキーに合わせる。
 */
const PROJECT_ITEM_FIELD_KEYS = {
    Status: 'status',
    'AI Status': 'aI Status',
    Kind: 'kind',
    Size: 'size',
    Priority: 'priority',
    次に見る日: '次に見る日',
    'EPIC なに待ち': 'EPIC なに待ち',
    段階: '段階',
};

/**
 * Project の REST の基のパス。
 * @param {'orgs'|'users'} ownerType
 * @param {string} owner
 * @param {number|string} number
 * @returns {string}
 */
function projectRestBasePath(ownerType, owner, number) {
    return `${ownerType === 'users' ? 'users' : 'orgs'}/${encodeURIComponent(owner)}/projectsV2/${encodeURIComponent(String(number))}`;
}

/**
 * フィールドの一覧（`GET .../fields`）から、値を取るフィールドの id を並べる。
 * Project に無いフィールドは飛ばす（Priority を足す前の Project など）。
 * @param {Array<{id:number, name:string}>} fields
 * @returns {number[]}
 */
function projectItemFieldIds(fields) {
    const list = Array.isArray(fields) ? fields : [];
    return list.filter((f) => f && Object.prototype.hasOwnProperty.call(PROJECT_ITEM_FIELD_KEYS, f.name)
        && Number.isFinite(Number(f.id))).map((f) => Number(f.id));
}

/**
 * 名前の合うフィールドの id。無ければ null。
 * @param {Array<{id:number, name:string}>} fields
 * @param {string} name
 * @returns {number|null}
 */
function projectFieldId(fields, name) {
    const f = (Array.isArray(fields) ? fields : []).find((x) => x && x.name === name);
    return f && Number.isFinite(Number(f.id)) ? Number(f.id) : null;
}

/**
 * ビューの 1 行（`GET .../views/{n}/items`）から、設計の順番に要るものだけを取る（#6356）。番号の無いもの（下書き）は null。
 * @param {object} raw
 * @returns {{issue:number, stage:(string|null), open:boolean}|null}
 */
function viewRow(raw) {
    const c = raw && raw.content;
    if (!c || !Number.isInteger(c.number) || c.number <= 0) return null;
    const f = (Array.isArray(raw.fields) ? raw.fields : []).find((x) => x && x.name === '段階');
    return { issue: c.number, stage: f ? singleSelectName(f.value) : null, open: c.state !== 'closed' };
}

/**
 * 1 ページ目のパス。
 * @param {string} basePath {@link projectRestBasePath}
 * @param {number[]} fieldIds {@link projectItemFieldIds}
 * @returns {string}
 */
function projectItemsFirstPath(basePath, fieldIds) {
    const fields = (fieldIds || []).length ? `&fields=${fieldIds.join(',')}` : '';
    return `${basePath}/items?per_page=${PROJECT_ITEMS_PER_PAGE}${fields}`;
}

/**
 * 応答の `Link` から次のページのパスを取る（`https://api.github.com/` を外す）。無ければ null。
 * @param {string|null|undefined} link
 * @returns {string|null}
 */
function nextPagePath(link) {
    // URL の中（`fields=1,2`）にもカンマがあるので、カンマで割らずに `<...>; rel="next"` を探す
    const re = /<([^>]+)>\s*;\s*rel="([^"]*)"/g;
    let m;
    while ((m = re.exec(String(link || '')))) {
        if (m[2].split(/\s+/).includes('next')) return m[1].replace(/^https:\/\/api\.github\.com\//, '');
    }
    return null;
}

/**
 * `gh api --include` の出力（成功でも 304 の失敗でも）から、最後の応答の状態・ETag・Link と本文を読む。
 * @param {string} stdout
 * @returns {{status:number|null, etag:string|null, link:string|null, body:string}}
 */
function readConditionalResponse(stdout) {
    const parsed = parseIncludedOutput(stdout);
    const last = parsed.responses.length ? parsed.responses[parsed.responses.length - 1] : null;
    const h = last ? last.headers : {};
    return {
        status: last ? last.status : null,
        etag: h.etag || null,
        link: h.link || null,
        body: parsed.body,
    };
}

/**
 * 単一選択の値の名前（REST は `{name:{raw, html}}`）。
 * @param {*} value
 * @returns {string|null}
 */
function singleSelectName(value) {
    if (!value) return null;
    const name = value.name;
    if (typeof name === 'string') return name;
    if (name && typeof name.raw === 'string') return name.raw;
    return null;
}

/**
 * REST の項目を、gh の item-list の項目の形にする（`normalizeProjectItem` にそのまま渡せる形）。
 * 値の無いフィールドは、gh と同じくキーを置かない。番号の無いもの（下書きの Issue）は null。
 * @param {object} raw REST の項目
 * @returns {object|null}
 */
function restItemToGhItem(raw) {
    const c = raw && raw.content;
    if (!c || typeof c.number !== 'number') return null;
    const out = {
        id: raw.node_id,
        // state / closed_at は、閉じてから日がたった項目の自動のアーカイブに使う（#2706・新しい読み取りを増やさない）
        content: { number: c.number, title: c.title, state: c.state || null, closedAt: c.closed_at || null,
            // 作った人と repo は、外の人が作った Issue の題名を隠すために使う（#6032・追加の読み取りなし）
            author: c.user === undefined ? null : { login: c.user?.login || null, type: c.user?.type || null, id: c.user?.id || null },
            repo: /\/repos\/([^/]+\/[^/]+)$/.exec(c.repository_url || '')?.[1] || null },
        labels: (Array.isArray(c.labels) ? c.labels : []).map((l) => (typeof l === 'string' ? l : l && l.name)).filter(Boolean),
        assignees: (Array.isArray(c.assignees) ? c.assignees : []).map((a) => (typeof a === 'string' ? a : a && a.login)).filter(Boolean),
    };
    for (const f of Array.isArray(raw.fields) ? raw.fields : []) {
        if (!f || !Object.prototype.hasOwnProperty.call(PROJECT_ITEM_FIELD_KEYS, f.name)) continue;
        // 日付の欄（次に見る日・#6028）の値は文字列 '2027-01-05T00:00:00+00:00'。日だけを使う
        const v = f.data_type === 'date' ? (typeof f.value === 'string' ? f.value.slice(0, 10) : null)
            // 文字の欄（EPIC なに待ち・#6126）の値は { html, raw }
            : f.data_type === 'text' ? (typeof f.value === 'string' ? f.value : (f.value && f.value.raw) || null) : singleSelectName(f.value);
        if (v != null) out[PROJECT_ITEM_FIELD_KEYS[f.name]] = v;
    }
    return out;
}

module.exports = {
    PROJECT_ITEMS_PER_PAGE, PROJECT_ITEMS_MAX_PAGES, PROJECT_ITEMS_TOKEN_CACHES, PROJECT_ITEM_FIELD_KEYS,
    restCacheTokenKey, projectRestBasePath, projectItemFieldIds, projectFieldId, viewRow, projectItemsFirstPath, nextPagePath,
    readConditionalResponse, singleSelectName, restItemToGhItem,
};
