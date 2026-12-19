'use strict';
/**
 * seo-monthly.js — 「SEO の月次」の人間待ちの Issue を毎月 1 回出す判断（純粋関数のみ・#4238）。
 *
 * smalruby.jp と smalruby.app の SEO を、毎月 1 回「測る → 読む → 決める → 直す」のループで回す
 * （人間の決定・2026-12-19）。記録は smalruby3-editor の Issue に置く。毎月 1 日に daemon の組み込みのタスク
 * `seo-monthly` が、その月の Issue を作る。ここはその判断（月が変わったか・その月の Issue があるか・本文）だけを持つ。
 * 実行（Issue を作る・Project に入れる）は `learn-tasks.js` の `runSeoMonthly`。
 *
 * Search Console と GA4 はホストでしか読めない（コンテナには Google のログインが無く、外への通信も絞っている）ので、
 * 測るのはホストの Claude。Issue の本文はその手順のチェックリストにする。
 *
 * I/O・時計・乱数は持ち込まない（時刻は ms epoch を引数で受ける）。
 */

const { isAutopilotBot } = require('./phases');

/** 月の区切りのタイムゾーン（JST・分） */
const SEO_MONTHLY_TZ_MIN = 540;

/** 月ごとの記録を何か月分残すか（先月の Issue を本文に入れるのに使う。1 年 + 1 か月） */
const SEO_MONTHLY_KEEP_MONTHS = 13;

/** 本文の 1 行目の目印。開発者ごとに daemon が動いても月に 1 つにするため、担当を入れない */
const SEO_MONTHLY_MARKER_PREFIX = '<!-- autopilot-seo-monthly';

/** 閉じた Issue も探すときの search API の句。どの月の題（{@link seoMonthlyTitle}）にも入る */
const SEO_MONTHLY_SEARCH_PHRASE = 'SEO の月次';

const MONTH_RE = /^(\d{4})-(\d{2})$/;

/**
 * その時刻の月（`YYYY-MM`・既定は JST）。
 * @param {number} nowMs
 * @param {number} [tzMin]
 * @returns {string}
 */
function seoMonthKey(nowMs, tzMin = SEO_MONTHLY_TZ_MIN) {
    const d = new Date(nowMs + tzMin * 60 * 1000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * 前の月（`YYYY-MM`）。読めなければ null。
 * @param {string} month
 * @returns {string|null}
 */
function previousMonthKey(month) {
    const m = MONTH_RE.exec(String(month || ''));
    if (!m) return null;
    let y = Number(m[1]);
    let mo = Number(m[2]) - 1;
    if (mo < 1) { mo = 12; y -= 1; }
    return `${y}-${String(mo).padStart(2, '0')}`;
}

/** 本文の 1 行目の目印 */
function seoMonthlyMarker(month) {
    return `${SEO_MONTHLY_MARKER_PREFIX} month=${month} -->`;
}

/** 題（Issue の指定の形） */
function seoMonthlyTitle(month) {
    return `chore(seo): SEO の月次（${month}）`;
}

/**
 * 人間待ちの Issue の題と本文。
 * @param {string} month `YYYY-MM`
 * @param {{prevIssue?: number|null}} [opts] 先月の月次の Issue の番号
 * @returns {{title: string, body: string}}
 */
function renderSeoMonthlyIssue(month, opts = {}) {
    const prev = previousMonthKey(month);
    const prevLine = Number.isInteger(opts.prevIssue)
        ? `- [ ] 先月（${prev}）の月次: #${opts.prevIssue} — そこで決めた直しが効いたか（表示・クリック・順位が動いたか）を見る。`
        : `- [ ] 先月（${prev}）の月次の Issue は見つかりませんでした。題「${seoMonthlyTitle(prev)}」で探し、あればそこで決めた直しが効いたかを見る。`;
    const body = [
        seoMonthlyMarker(month),
        '',
        '## 目的',
        '',
        `smalruby.jp と smalruby.app の SEO を、毎月 1 回「測る → 読む → 決める → 直す」で回す（${month} の回）。`,
        'autopilot の定期タスク `seo-monthly` が毎月 1 日に作りました。',
        '',
        '- Search Console と GA4 は**ホスト**でしか読めません（コンテナには Google のログインが無く、外への通信も絞っている）。測るのは**ホストの Claude**です。',
        '- 検索の数（表示の回数・語・クリック・順位）は、この公開の Issue に書いてよい（人間の決定・2026-12-19）。',
        '- **個人を特定する値は書かない**（メールアドレス・名前・学校やクラスを特定できるもの・IP など）。',
        '',
        '## 測る',
        '',
        '対象は smalruby.jp と smalruby.app。ホストの Claude が測り、結果をこの Issue にコメントする。',
        '',
        '- [ ] Search Console: 語ごとの表示・クリック・順位（上位の語）。',
        '- [ ] Search Console: ページごとの表示・クリック・順位（上位のページ）。',
        '- [ ] GA4: 検索から来た人の数。',
        '- [ ] GA4: 申し込みのリンクの押された数。',
        '',
        '## 読む',
        '',
        prevLine,
        '',
        '## 決める',
        '',
        '- [ ] 次に入れる案を 1〜3 個、この Issue にコメントする（AI が出す。人間は採否だけを決める）。',
        '',
        '## 直す',
        '',
        '- [ ] smalruby.jp の直しは smalruby.github.com の PR にする。',
        '- [ ] smalruby.app の直しは smalruby3-editor の Issue にする。',
        '- [ ] 作った PR・Issue をこの Issue にコメントし、済んだらこの Issue を閉じる。',
    ].join('\n');
    return { title: seoMonthlyTitle(month), body };
}

/**
 * Issue の一覧（開いた人間待ちの一覧と、閉じたものも含む search の結果）から、その月の月次の Issue を選ぶ。Bot が作ったもので、本文の 1 行目が目印か、
 * 題がその月の題のもの（人間が本文を書きかえても見分けられるように）。書いた人は Bot だけを信じる。
 * @param {{number: number, firstLine?: string, title?: string, user?: object}[]} issues
 * @param {string} month
 * @returns {number|null} いちばん新しい（番号の大きい）Issue の番号
 */
function findSeoMonthlyIssue(issues, month) {
    const marker = seoMonthlyMarker(month);
    const title = seoMonthlyTitle(month);
    const hits = (issues || [])
        .filter((i) => i && Number.isInteger(i.number) && isAutopilotBot(i.user)
            && (String(i.firstLine || '').trim() === marker || String(i.title || '').trim() === title))
        .map((i) => i.number);
    return hits.length ? Math.max(...hits) : null;
}

/**
 * 月ごとの記録に足す（古いものは {@link SEO_MONTHLY_KEEP_MONTHS} か月で捨てる）。
 * @param {{issues?: object}|null} prev
 * @param {string} month
 * @param {number} issue
 * @returns {{issues: object}}
 */
function recordSeoMonthlyIssue(prev, month, issue) {
    const issues = { ...((prev && prev.issues) || {}), [month]: issue };
    const keep = Object.keys(issues).filter((k) => MONTH_RE.test(k)).sort().slice(-SEO_MONTHLY_KEEP_MONTHS);
    return { issues: Object.fromEntries(keep.map((k) => [k, issues[k]])) };
}

/**
 * すること。
 *  - その月にもう作った記録がある → none（閉じられていても作り直さない。月に 1 つ）
 *  - 記録は無いが、その月の Issue がある → none（記録に足す。ほかの開発者の daemon が作ったもの、
 *    閉じたもの・🙋 を外したものも）
 *  - それ以外 → create（先月の Issue は記録か、見つけた先月の Issue から）
 * @param {number} nowMs
 * @param {{issues?: object}|null} prev タスクの記録の `seoMonthly`
 * @param {{issue?: number|null, prevIssue?: number|null}} [found] Issue の一覧から見つけたもの（daemon が
 *   開いた人間待ちの一覧と search で探す。閉じたものも入る）
 * @returns {{action: 'none'|'create', month: string, issue?: number, prevIssue?: number|null,
 *   title?: string, body?: string, record: {issues: object}}}
 */
function seoMonthlyPlan(nowMs, prev, found = {}) {
    const month = seoMonthKey(nowMs);
    const issues = (prev && prev.issues) || {};
    if (Number.isInteger(issues[month])) {
        return { action: 'none', month, issue: issues[month], record: recordSeoMonthlyIssue(prev, month, issues[month]) };
    }
    if (Number.isInteger(found.issue)) {
        return { action: 'none', month, issue: found.issue, record: recordSeoMonthlyIssue(prev, month, found.issue) };
    }
    const prevMonth = previousMonthKey(month);
    const prevIssue = Number.isInteger(issues[prevMonth]) ? issues[prevMonth]
        : (Number.isInteger(found.prevIssue) ? found.prevIssue : null);
    const { title, body } = renderSeoMonthlyIssue(month, { prevIssue });
    return { action: 'create', month, prevIssue, title, body, record: { issues: { ...issues } } };
}

/**
 * Project に入れるときのフィールド（「人間がする作業」の形・`.claude/rules/human-wait.md`）
 * @returns {{field: string, value: string}[]}
 */
function seoMonthlyIntents() {
    return [{ field: 'Status', value: 'Backlog' }, { field: 'Kind', value: 'Issue' }];
}

/** タスクの結果の summary（モニターに出る） */
function seoMonthlySummary(plan, number) {
    if (plan.action === 'create') return `${plan.month} の SEO の月次の Issue #${number} を作った`;
    return `${plan.month} の SEO の月次の Issue は #${plan.issue} にある（作らない）`;
}

module.exports = {
    SEO_MONTHLY_TZ_MIN,
    SEO_MONTHLY_KEEP_MONTHS,
    SEO_MONTHLY_MARKER_PREFIX,
    SEO_MONTHLY_SEARCH_PHRASE,
    seoMonthKey,
    previousMonthKey,
    seoMonthlyMarker,
    seoMonthlyTitle,
    renderSeoMonthlyIssue,
    findSeoMonthlyIssue,
    recordSeoMonthlyIssue,
    seoMonthlyPlan,
    seoMonthlyIntents,
    seoMonthlySummary,
};
