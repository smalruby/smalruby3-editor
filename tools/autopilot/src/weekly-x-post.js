'use strict';
/**
 * weekly-x-post.js — 「今週のスモウルビー」の X の文案を、人間待ちの Issue で毎週 1 回出す判断（純粋関数のみ・#4420）。
 *
 * 人間の個人の X のアカウントで、毎週 1 回「今週のスモウルビー」を出す（人間の決定・2026-12-20・#3730）。
 * 毎週月曜日に daemon の組み込みのタスク `weekly-x-post` が、先週 develop にマージした PR のうち使う人に見えるもの
 * （レッスン・クラス管理・標準課題・エディタ）を材料に、決まった形の文案を入れた Issue を作る。投稿は人間が行う。
 * ここはその判断（JST の週・材料の分け方・文案・本文・その週の Issue があるか）だけを持つ。
 * 実行（PR を読む・Issue を作る・Project に入れる）は `learn-tasks.js` の `runWeeklyXPost`。
 *
 * 文案は worker（AI）に書かせず、決まった文で組み立てる。毎週の文の決まり（先に「基本の画面と使い心地は変えていない」・
 * です・ます・140 字ほど・UTM・Scratch の名前を使わない）を、テストで必ず守れるようにするため。人間が Issue で直してから投稿する。
 *
 * I/O・時計・乱数は持ち込まない（時刻は ms epoch を引数で受ける）。
 */

const { isAutopilotBot } = require('./phases');

/** 週の区切りのタイムゾーン（JST・分） */
const WEEKLY_X_POST_TZ_MIN = 540;

/** 週ごとの記録を何週分残すか */
const WEEKLY_X_POST_KEEP_WEEKS = 8;

/** 本文の 1 行目の目印。開発者ごとに daemon が動いても週に 1 つにするため、担当を入れない */
const WEEKLY_X_POST_MARKER_PREFIX = '<!-- autopilot-weekly-x-post';

/** 閉じた Issue も探すときの search API の句。どの週の題（{@link weeklyXPostTitle}）にも入る */
const WEEKLY_X_POST_SEARCH_PHRASE = '今週のスモウルビー';

/** 文案に付けるリンク（UTM つき） */
const WEEKLY_X_POST_URL = 'https://smalruby.app/?utm_source=x&utm_medium=social&utm_campaign=weekly';

/** 添える画像の候補の数 */
const WEEKLY_X_POST_MAX_IMAGES = 3;

/** 材料に並べる PR の題の長さ */
const TITLE_MAX = 120;

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * 分ける先（並びは文案の順）。`label` は材料の一覧、`phrase` は文案の「今週は、〜ました。」の中身。
 */
const CATEGORIES = Object.freeze([
    { key: 'lessons', label: 'レッスン', phrase: 'レッスンを充実させ' },
    { key: 'classroom', label: 'クラス管理', phrase: 'クラス管理を使いやすくし' },
    { key: 'assignments', label: '標準課題', phrase: '標準課題を充実させ' },
    { key: 'editor', label: 'エディタ', phrase: 'エディタの細かなところを直し' },
]);

/** 使う人に見えないファイル（テスト・依存・設定） */
const INVISIBLE_RE = [
    /(^|\/)test(s)?\//,
    /(^|\/)__tests__\//,
    /\.(test|spec)\.[cm]?[jt]sx?$/,
    /(^|\/)package(-lock)?\.json$/,
    /(^|\/)\.[^/]+$/, // .prettierignore・.eslintrc など
    /^packages\/[^/]+\/docs\//,
];

/**
 * 1 つのファイルの分け先。見えないものは null。
 * @param {string} p
 * @returns {string|null}
 */
function classifyPath(p) {
    const s = String(p || '');
    if (!s || INVISIBLE_RE.some((re) => re.test(s))) return null;
    if (s.startsWith('assignments/')) return 'assignments';
    if (s.startsWith('infra/smalruby-classroom/')) return 'classroom';
    if (!s.startsWith('packages/')) return null; // tools・bin・docs・.github・.claude・scripts・ほかの infra
    if (/lesson/i.test(s)) return 'lessons';
    if (/classroom/i.test(s)) return 'classroom';
    return 'editor';
}

/**
 * PR の変えたファイルから、分け先の一覧（{@link CATEGORIES} の順）。見えるものが無ければ空。
 * @param {{path: string}[]} files
 * @returns {string[]}
 */
function classifyPrFiles(files) {
    const hit = new Set((files || []).map((f) => classifyPath(f && f.path)).filter(Boolean));
    return CATEGORIES.map((c) => c.key).filter((k) => hit.has(k));
}

/** docs の画面の画像（足した・変えたもの） */
function screenshotPaths(files) {
    return (files || [])
        .filter((f) => f && /^docs\/.+\/screenshots\/[^/]+\.(png|jpe?g|gif|webp)$/i.test(String(f.path || ''))
            && String(f.changeType || '').toUpperCase() !== 'DELETED')
        .map((f) => f.path);
}

/**
 * 先週の PR から材料を選ぶ。
 * @param {{number: number, title: string, url?: string, files?: object[]}[]} prs
 * @returns {{items: {number: number, title: string, categories: string[]}[], skipped: number,
 *   categories: string[], images: {path: string, pr: number}[]}}
 */
function selectWeeklyMaterial(prs) {
    const items = [];
    const images = [];
    let skipped = 0;
    const list = (prs || []).filter((p) => p && Number.isInteger(p.number)).sort((a, b) => a.number - b.number);
    for (const p of list) {
        const categories = classifyPrFiles(p.files);
        if (!categories.length) { skipped += 1; continue; }
        items.push({ number: p.number, title: String(p.title || ''), categories });
        for (const path of screenshotPaths(p.files)) {
            if (images.length < WEEKLY_X_POST_MAX_IMAGES) images.push({ path, pr: p.number });
        }
    }
    const used = new Set(items.flatMap((i) => i.categories));
    return { items, skipped, categories: CATEGORIES.map((c) => c.key).filter((k) => used.has(k)), images };
}

/**
 * 文案（です・ます・投稿 1 件に収まる長さ・Scratch の名前を使わない）。
 * @param {string[]} categories {@link CATEGORIES} の key
 * @returns {string}
 */
function renderWeeklyXPostDraft(categories) {
    const cats = CATEGORIES.filter((c) => (categories || []).includes(c.key));
    const lines = ['授業で使う基本の画面と使い心地は変えていません。'];
    if (cats.length) {
        // 3 つ以上は「〜・〜・〜を改善しました」に縮める（投稿 1 件に収める）
        const what = cats.length <= 2 ? `${cats.map((c) => c.phrase).join('、')}ました`
            : `${cats.map((c) => c.label).join('・')}を改善しました`;
        lines.push(`今週は、${what}。生徒の使い方はそのままで、授業がしやすくなります。`);
    } else {
        lines.push('今週は、裏側の仕組みを整えました。');
    }
    lines.push('スモウルビーは、いまも更新を続けています。');
    return `${lines.join('')}\n${WEEKLY_X_POST_URL}`;
}

/** ms epoch → JST の日付（`YYYY-MM-DD`）と曜日 */
function jstDate(ms) {
    const d = new Date(ms + WEEKLY_X_POST_TZ_MIN * 60 * 1000);
    return {
        key: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`,
        dow: d.getUTCDay(),
    };
}

/** `YYYY-MM-DD` → その日の JST 0:00 の ms。読めなければ null */
function weekStartMs(week) {
    const m = WEEK_RE.exec(String(week || ''));
    if (!m) return null;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - WEEKLY_X_POST_TZ_MIN * 60 * 1000;
}

/**
 * その時刻の週（JST の月曜日の日付）。
 * @param {number} nowMs
 * @returns {string}
 */
function weeklyXPostWeekKey(nowMs) {
    const { dow } = jstDate(nowMs);
    const back = (dow + 6) % 7; // 月曜からの日数
    return jstDate(nowMs - back * DAY_MS).key;
}

/**
 * 材料の期間（先週の月曜 0:00 から日曜 23:59:59・JST）。search の `merged:` に渡す形。読めなければ null。
 * @param {string} week
 * @returns {{from: string, to: string}|null}
 */
function weeklyXPostMaterialRange(week) {
    const start = weekStartMs(week);
    if (start == null) return null;
    return {
        from: `${jstDate(start - 7 * DAY_MS).key}T00:00:00+09:00`,
        to: `${jstDate(start - DAY_MS).key}T23:59:59+09:00`,
    };
}

/** 本文の 1 行目の目印 */
function weeklyXPostMarker(week) {
    return `${WEEKLY_X_POST_MARKER_PREFIX} week=${week} -->`;
}

/** 題 */
function weeklyXPostTitle(week) {
    return `chore(sns): ${WEEKLY_X_POST_SEARCH_PHRASE}（${week}）`;
}

/** PR の題を、本文を崩さず人を呼ばない形にする */
function safeTitle(title) {
    const s = String(title || '').split(/\r?\n/)[0].replace(/@/g, '＠').replace(/[<>]/g, '').trim();
    return s.length > TITLE_MAX ? `${s.slice(0, TITLE_MAX - 1)}…` : s;
}

/**
 * 人間待ちの Issue の題と本文。
 * @param {string} week `YYYY-MM-DD`（月曜日）
 * @param {{material?: object|null, materialError?: boolean, repo?: string}} [opts] material は {@link selectWeeklyMaterial} の戻り値
 * @returns {{title: string, body: string}}
 */
function renderWeeklyXPostIssue(week, opts = {}) {
    const range = weeklyXPostMaterialRange(week) || { from: '', to: '' };
    const fromDay = range.from.slice(0, 10);
    const toDay = range.to.slice(0, 10);
    const material = opts.material || { items: [], skipped: 0, categories: [], images: [] };
    const repo = opts.repo || 'smalruby/smalruby3-editor';
    const labelOf = (k) => (CATEGORIES.find((c) => c.key === k) || { label: k }).label;

    const materialLines = [];
    if (opts.materialError) {
        materialLines.push('- 先週の PR を取れませんでした（GitHub の読み取りに失敗）。決まった文案だけを入れています。'
            + `develop のマージの一覧（${fromDay}〜${toDay}）を見て、文案を直してください。`);
    } else if (!material.items.length) {
        materialLines.push('- 先週、develop にマージした PR のうち、使う人に見える PR はありませんでした。');
    } else {
        for (const i of material.items) materialLines.push(`- #${i.number} ${safeTitle(i.title)}（${i.categories.map(labelOf).join('・')}）`);
    }
    if (!opts.materialError) materialLines.push('', `外した PR: ${material.skipped} 件（autopilot・CI・docs・テストだけのもの）。`);

    const imageLines = material.images.length
        ? material.images.map((im) => `- [ ] https://github.com/${repo}/blob/develop/${im.path}（#${im.pr}）`)
        : ['- 画像の候補は見つかりませんでした（先週の PR は docs の画面の画像を変えていません）。'
            + '材料の PR の本文の画像か、エディタの画面を撮って選ぶ。'];

    const body = [
        weeklyXPostMarker(week),
        '',
        '## 目的',
        '',
        `人間の個人の X のアカウントで、毎週 1 回「今週のスモウルビー」を出す（${week} の週）。`,
        'autopilot の定期タスク `weekly-x-post` が毎週月曜日に作りました。材料は先週'
            + `（${fromDay}〜${toDay}）develop にマージした PR のうち、使う人に見えるものです。`,
        '',
        '- **投稿は人間が行います。** AI は投稿しません。',
        '',
        '## 文案',
        '',
        '```text',
        renderWeeklyXPostDraft(material.categories),
        '```',
        '',
        '## 添える画像の候補',
        '',
        'どれか 1 枚を選んで添える。',
        '',
        ...imageLines,
        '',
        '## 材料',
        '',
        ...materialLines,
        '',
        '## 確かめること',
        '',
        '- [ ] 先に「授業で使う基本の画面と使い心地は変えていない」と書いている。',
        // 文案はこの一文をいつも書くので、材料の PR が本当にそうかを人間が確かめる（公開の文で嘘をつかない）
        '- [ ] 材料の PR に、授業で使う基本の画面・使い心地を変えたものが無い（あれば文案を直す）。',
        '- [ ] 生徒への影響は無く、授業がしやすくなったことが伝わる。いまも更新が続いていることが伝わる。',
        '- [ ] です・ます調で、投稿 1 件に収まる長さ（日本語で 140 字ほど）。',
        '- [ ] リンクに UTM（`utm_source=x&utm_medium=social&utm_campaign=weekly`）が付いている。',
        '- [ ] Scratch の名前を宣伝に使っていない。',
        '- [ ] 投稿したら、投稿の URL をこの Issue にコメントして閉じる。',
    ].join('\n');
    return { title: weeklyXPostTitle(week), body };
}

/**
 * Issue の一覧から、その週の Issue を選ぶ。Bot が作ったもので、本文の 1 行目が目印か、題がその週の題のもの。
 * @param {{number: number, firstLine?: string, title?: string, user?: object}[]} issues
 * @param {string} week
 * @returns {number|null} いちばん新しい（番号の大きい）Issue の番号
 */
function findWeeklyXPostIssue(issues, week) {
    const marker = weeklyXPostMarker(week);
    const title = weeklyXPostTitle(week);
    const hits = (issues || [])
        .filter((i) => i && Number.isInteger(i.number) && isAutopilotBot(i.user)
            && (String(i.firstLine || '').trim() === marker || String(i.title || '').trim() === title))
        .map((i) => i.number);
    return hits.length ? Math.max(...hits) : null;
}

/**
 * 週ごとの記録に足す（古いものは {@link WEEKLY_X_POST_KEEP_WEEKS} 週で捨てる）。
 * @param {{issues?: object}|null} prev
 * @param {string} week
 * @param {number} issue
 * @returns {{issues: object}}
 */
function recordWeeklyXPostIssue(prev, week, issue) {
    const issues = { ...((prev && prev.issues) || {}), [week]: issue };
    const keep = Object.keys(issues).filter((k) => WEEK_RE.test(k)).sort().slice(-WEEKLY_X_POST_KEEP_WEEKS);
    return { issues: Object.fromEntries(keep.map((k) => [k, issues[k]])) };
}

/**
 * すること。
 *  - その週にもう作った記録がある → none（閉じられていても作り直さない。週に 1 つ）
 *  - 記録は無いが、その週の Issue がある → none（記録に足す。ほかの開発者の daemon が作ったものも）
 *  - それ以外 → create（材料の期間を返す。本文は材料を読んでから {@link renderWeeklyXPostIssue} で作る）
 * @param {number} nowMs
 * @param {{issues?: object}|null} prev タスクの記録の `weeklyXPost`
 * @param {{issue?: number|null}} [found] Issue の一覧から見つけたもの
 * @returns {{action: 'none'|'create', week: string, issue?: number, range?: {from: string, to: string},
 *   record: {issues: object}}}
 */
function weeklyXPostPlan(nowMs, prev, found = {}) {
    const week = weeklyXPostWeekKey(nowMs);
    const issues = (prev && prev.issues) || {};
    if (Number.isInteger(issues[week])) {
        return { action: 'none', week, issue: issues[week], record: recordWeeklyXPostIssue(prev, week, issues[week]) };
    }
    if (Number.isInteger(found.issue)) {
        return { action: 'none', week, issue: found.issue, record: recordWeeklyXPostIssue(prev, week, found.issue) };
    }
    return { action: 'create', week, range: weeklyXPostMaterialRange(week), record: { issues: { ...issues } } };
}

/**
 * Project に入れるときのフィールド（「人間がする作業」の形・`.claude/rules/human-wait.md`）
 * @returns {{field: string, value: string}[]}
 */
function weeklyXPostIntents() {
    return [{ field: 'Status', value: 'Backlog' }, { field: 'Kind', value: 'Issue' }];
}

/** タスクの結果の summary（モニターに出る） */
function weeklyXPostSummary(plan, number) {
    if (plan.action === 'create') return `${plan.week} の週の「今週のスモウルビー」の Issue #${number} を作った`;
    return `${plan.week} の週の「今週のスモウルビー」の Issue は #${plan.issue} にある（作らない）`;
}

module.exports = {
    WEEKLY_X_POST_TZ_MIN,
    WEEKLY_X_POST_KEEP_WEEKS,
    WEEKLY_X_POST_MARKER_PREFIX,
    WEEKLY_X_POST_SEARCH_PHRASE,
    WEEKLY_X_POST_URL,
    CATEGORIES,
    classifyPath,
    classifyPrFiles,
    selectWeeklyMaterial,
    renderWeeklyXPostDraft,
    weeklyXPostWeekKey,
    weeklyXPostMaterialRange,
    weeklyXPostMarker,
    weeklyXPostTitle,
    renderWeeklyXPostIssue,
    findWeeklyXPostIssue,
    recordWeeklyXPostIssue,
    weeklyXPostPlan,
    weeklyXPostIntents,
    weeklyXPostSummary,
};
