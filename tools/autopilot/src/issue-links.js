'use strict';
/**
 * issue-links.js — 人間の確認に使うページ（モックアップ・決定ページ・リリース確認の確認ページ・現在地）で、
 * Issue / PR の番号（`#4421`・`PR #4065`）を GitHub へのリンクにする純粋関数（#4485）。
 *
 * 人間は番号を見るたびに GitHub で調べ直していた。ページの中の番号は、いつもリンクにする。
 * - `#N` は `…/issues/N`（GitHub は PR の番号でもそこから PR へ移る）、`PR #N` は `…/pull/N`。
 * - 番号でないもの（色の `#fff`・id の `#Q1`・URL の `page#12`・文字の参照 `&#35;`・`#0`）は変えない。
 * - {@link linkifyIssueRefs} は HTML の文字列を受け、コード（`code`・`pre` など）・すでにリンクの中・属性・
 *   `script`・`style`・コメントは変えない。worker やセッションの AI が自分で書いた HTML に通す
 *   （`tools/autopilot/bin/linkify-issue-refs`）。
 * - テンプレート（templates/ の template.html）は Node の require を使えないので、{@link issueRefParts} と同じ決まりの
 *   1 行の関数を持つ（`test/issue-links.test.js` が同じに分けるかを確かめる）。決まりを変えたら両方を直す。
 * I/O・時計を持ち込まない。
 */

/** 既定のリポジトリ（このリポジトリ）。 */
const DEFAULT_REPO_URL = 'https://github.com/smalruby/smalruby3-editor';

/**
 * 本文の中の番号の形。前が英数字・`&`・`/`・`#` のもの（URL の断片・文字の参照）と、後ろに英数字が続くもの（色）は除く。
 * `PR` が前にあれば PR へのリンクにする。
 */
const ISSUE_REF_RE = /(?<![\w&/#])(?:(PR)\s?)?#([1-9]\d{0,6})(?![0-9A-Za-z_])/g;

/**
 * 中の文を変えない要素（コード・リンク・入力の欄など）。`option` は入れない（閉じるタグを省けるので、数えると
 * `</select>` のあとも飛ばしたままになる。中の文は `select` で飛ばす）。
 */
const SKIP_TAGS = new Set(['a', 'code', 'pre', 'kbd', 'samp', 'textarea', 'script', 'style', 'title', 'button', 'select']);
/** タグの形。引用符の中の `>`（`title="a > b"`・`onclick="if (a > b)"`）でタグを閉じない。 */
const TAG_RE = /^<(\/?)([A-Za-z][A-Za-z0-9-]*)\b(?:[^>"']|"[^"]*"|'[^']*')*>/;
/** 中身を HTML として読まない要素（閉じるタグまでそのまま通す）。 */
const RAW_TAGS = new Set(['script', 'style', 'textarea', 'title']);

/**
 * リポジトリの URL を決める。`owner/name` か `https://github.com/owner/name` を受け、ほかは既定にする
 * （ページに変な URL を出さない）。
 * @param {string} [repo]
 * @returns {string} 末尾の `/` の無い URL
 */
function repoBaseUrl(repo) {
    const s = typeof repo === 'string' ? repo.trim() : '';
    if (/^[\w.-]+\/[\w.-]+$/.test(s)) return `https://github.com/${s}`;
    const m = s.match(/^(https:\/\/github\.com\/[\w.-]+\/[\w.-]+)\/?$/);
    return m ? m[1] : DEFAULT_REPO_URL;
}

/**
 * 文を、ふつうの文と番号のリンクに分ける。テンプレートは、これを DOM の文とリンクにして並べる。
 * @param {string} text
 * @param {string} [repo] `owner/name` かリポジトリの URL
 * @returns {Array<{text:string, href?:string}>}
 */
function issueRefParts(text, repo) {
    const s = String(text == null ? '' : text);
    const base = repoBaseUrl(repo);
    const out = [];
    let last = 0;
    for (const m of s.matchAll(ISSUE_REF_RE)) {
        if (m.index > last) out.push({ text: s.slice(last, m.index) });
        out.push({ text: m[0], href: `${base}/${m[1] ? 'pull' : 'issues'}/${m[2]}` });
        last = m.index + m[0].length;
    }
    if (last < s.length) out.push({ text: s.slice(last) });
    return out;
}

/**
 * HTML の本文の中の番号をリンクにする。何度通しても同じになる（リンクの中は変えないため）。
 * @param {string} html
 * @param {{repo?:string}} [opts]
 * @returns {string}
 */
function linkifyIssueRefs(html, opts = {}) {
    const src = String(html == null ? '' : html);
    const repo = repoBaseUrl(opts.repo);
    const link = (text) => issueRefParts(text, repo)
        .map((p) => (p.href ? `<a href="${p.href}" target="_blank" rel="noopener">${p.text}</a>` : p.text)).join('');
    const depth = new Map();
    const skipping = () => [...depth.values()].some((n) => n > 0);
    let out = '';
    let i = 0;
    while (i < src.length) {
        const lt = src.indexOf('<', i);
        const textEnd = lt < 0 ? src.length : lt;
        if (textEnd > i) { const t = src.slice(i, textEnd); out += skipping() ? t : link(t); i = textEnd; continue; }
        // ここで src[i] === '<'
        if (src.startsWith('<!--', i)) {
            const end = src.indexOf('-->', i + 4);
            const to = end < 0 ? src.length : end + 3;
            out += src.slice(i, to); i = to; continue;
        }
        const tag = src.slice(i).match(TAG_RE);
        if (!tag) { const t = '<'; out += t; i += 1; continue; } // 閉じていない < は文として通す
        const name = tag[2].toLowerCase();
        out += tag[0]; i += tag[0].length;
        const selfClosing = /\/>$/.test(tag[0]);
        if (tag[1]) { if (depth.get(name) > 0) depth.set(name, depth.get(name) - 1); continue; }
        if (selfClosing || !SKIP_TAGS.has(name)) continue;
        if (RAW_TAGS.has(name)) {
            const close = src.slice(i).search(new RegExp(`</${name}\\s*>`, 'i'));
            const to = close < 0 ? src.length : i + close;
            out += src.slice(i, to); i = to; continue; // 閉じるタグは次の周で通す
        }
        depth.set(name, (depth.get(name) || 0) + 1);
    }
    return out;
}

module.exports = {
    DEFAULT_REPO_URL,
    ISSUE_REF_RE,
    repoBaseUrl,
    issueRefParts,
    linkifyIssueRefs,
};
