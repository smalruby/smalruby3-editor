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
 * 文案は、軽い worker（`autopilot-weekly-x-post`）が材料から先生に役立つ変更を 1 つ選んで書く。決まった文だけでは
 * 「何ができるようになったか」が伝わらないため。文の決まり（長さ・Scratch と出版社の名前を使わない・リンク・エディタを変えた週に
 * 「基本の画面は変えていません」と書かない）はここで検査し（{@link normalizeWeeklyXPostResult}）、合わなければ
 * 決まった文（{@link renderWeeklyXPostDraft}）を使う。リンク・UTM・ハッシュタグはコードが付ける。
 * 紹介するものが無い週は休む（Issue を作らない）。人間が Issue で直してから投稿する。
 *
 * I/O・時計・乱数は持ち込まない（時刻は ms epoch を引数で受ける）。
 */

const { isAutopilotBot, sanitizeForSurface } = require('./phases');

/** 週の区切りのタイムゾーン（JST・分） */
const WEEKLY_X_POST_TZ_MIN = 540;

/** 週ごとの記録を何週分残すか */
const WEEKLY_X_POST_KEEP_WEEKS = 8;

/** 本文の 1 行目の目印。開発者ごとに daemon が動いても週に 1 つにするため、担当を入れない */
const WEEKLY_X_POST_MARKER_PREFIX = '<!-- autopilot-weekly-x-post';

/** 閉じた Issue も探すときの search API の句。どの週の題（{@link weeklyXPostTitle}）にも入る */
const WEEKLY_X_POST_SEARCH_PHRASE = '今週のスモウルビー';

/** 文案のリンクの先のサイトと UTM */
const WEEKLY_X_POST_ORIGIN = 'https://smalruby.app';
const WEEKLY_X_POST_UTM = 'utm_source=x&utm_medium=social&utm_campaign=weekly';

/** 文案に付けるハッシュタグ */
const WEEKLY_X_POST_TAGS = '#スモウルビー #smalruby';

/** 文案の始まり */
const WEEKLY_X_POST_HEAD = '今週のスモウルビー：';

/** X の 1 投稿の重さの上限（日本語は 1 字 2） */
const X_WEIGHT_MAX = 280;

/** 人間が足す「本人の一言」のために空けておく重さ（日本語で 40 字）。個人のアカウントから出すので、本人の声を入れる */
const OWN_WORDS_WEIGHT = 80;

/** 文案（リンクとハッシュタグを含む）の重さの上限 */
const WEEKLY_X_POST_DRAFT_WEIGHT_MAX = X_WEIGHT_MAX - OWN_WORDS_WEIGHT;

/** X は URL を長さによらず 23 と数える */
const X_URL_WEIGHT = 23;

/** 前に出した Issue を worker にいくつ渡すか（同じ話をくり返さないため） */
const PAST_ISSUES_MAX = 4;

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

/** docs の画面の画像のパス */
const SCREENSHOT_RE = /^docs\/(?:[\w-]+\/)+screenshots\/[\w.-]+\.(png|jpe?g|gif|webp)$/i;

/** docs の画面の画像（足した・変えたもの） */
function screenshotPaths(files) {
    return (files || [])
        .filter((f) => f && SCREENSHOT_RE.test(String(f.path || ''))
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
 * X の数え方での重さ（日本語などは 2・英数字は 1・URL は 23）。
 * @param {string} text
 * @returns {number}
 */
function xPostWeight(text) {
    let urls = 0;
    const rest = String(text || '').replace(/https?:\/\/\S+/g, () => { urls += 1; return ''; });
    let w = urls * X_URL_WEIGHT;
    for (const ch of rest) {
        const c = ch.codePointAt(0);
        const light = c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247);
        w += light ? 1 : 2;
    }
    return w;
}

/** 文に、リンク（UTM つき）とハッシュタグを付けて投稿の形にする */
function composeDraft(text, path) {
    return `${text}\n${WEEKLY_X_POST_ORIGIN}${path}?${WEEKLY_X_POST_UTM}\n${WEEKLY_X_POST_TAGS}`;
}

/**
 * 決まった文案（worker の文案が使えないとき）。
 * 「基本の画面と使い心地は変えていません」は、材料が分かっていて、エディタを変えた PR が無い週だけ書く
 * （最初の画面を変えた週に書くと、公開の文で事実と違うことを言う）。
 * @param {string[]} categories {@link CATEGORIES} の key
 * @returns {string}
 */
function renderWeeklyXPostDraft(categories) {
    const cats = CATEGORIES.filter((c) => (categories || []).includes(c.key));
    const unchanged = cats.length > 0 && !cats.some((c) => c.key === 'editor');
    const lines = [];
    if (unchanged) lines.push('授業で使う基本の画面と使い心地は変えていません。');
    if (cats.length) {
        // 3 つ以上は「〜・〜・〜を改善しました」に縮める（投稿 1 件に収める）
        const what = cats.length <= 2 ? `${cats.map((c) => c.phrase).join('、')}ました`
            : `${cats.map((c) => c.label).join('・')}を改善しました`;
        lines.push(`${what}。`);
    }
    lines.push('スモウルビーは、いまも更新を続けています。');
    return composeDraft(`${WEEKLY_X_POST_HEAD}${lines.join('')}`, '/');
}

/** 文案に書かないもの（名前と理由） */
const FORBIDDEN = Object.freeze([
    { re: /scratch|スクラッチ/i, why: 'Scratch の名前' },
    { re: /東京書籍|教育図書|開隆堂/, why: '教科書の出版社の名前' },
    { re: /https?:|www\.|[a-z0-9-]+\.(?:com|jp|app|org|net|io|dev)\b/i, why: 'リンク（コードが付ける）' },
    { re: /[@＠]/, why: '@' },
    { re: /[#＃]/, why: 'ハッシュタグ（コードが付ける）' },
    { re: /[`<>\r\n]/, why: '改行・記号' },
]);

/** 「画面は変えていない」と言い切る文 */
const UNCHANGED_RE = /(画面|使い心地|使い方|操作)[^。]*(変えて|変わって|変わり|そのまま)[^。]*(ません|です)/;

/**
 * worker の結果を検査して、使える形にする。決まりに合わなければ `invalid`（決まった文案を使う）。
 * @param {object|null} result 結果ファイルの中身（`weeklyXPost: {outcome, text, path, pr, image?, imageNote?, reason?}`）
 * @param {{items: object[], categories: string[]}} material {@link selectWeeklyMaterial} の戻り値
 * @returns {{outcome: 'post', draft: string, pr: number, image: string|null, imageNote: string}
 *   |{outcome: 'skip', reason: string}|{outcome: 'invalid', errors: string[]}}
 */
function normalizeWeeklyXPostResult(result, material) {
    const w = (result && result.signal === 'done' && result.weeklyXPost) || {};
    if (w.outcome === 'skip') return { outcome: 'skip', reason: safeTitle(sanitizeForSurface(w.reason, 200)) };
    if (w.outcome !== 'post') return { outcome: 'invalid', errors: ['weeklyXPost.outcome が post でも skip でもない'] };
    const text = typeof w.text === 'string' ? w.text.trim() : '';
    const path = typeof w.path === 'string' ? w.path : '';
    const errors = [];
    if (!text.startsWith(WEEKLY_X_POST_HEAD) || text === WEEKLY_X_POST_HEAD) errors.push(`「${WEEKLY_X_POST_HEAD}」で始まっていない`);
    for (const f of FORBIDDEN) if (f.re.test(text)) errors.push(`${f.why}が入っている`);
    if (sanitizeForSurface(text, 1000) !== text) errors.push('秘密らしい文字が入っている');
    if (material.categories.includes('editor') && UNCHANGED_RE.test(text)) errors.push('エディタを変えた週に「変えていない」と書いている');
    if (!/^\/(?:[a-z0-9-]+\/)*$/.test(path)) errors.push('リンクの先が smalruby.app のページのパスでない');
    if (!material.items.some((i) => i.number === w.pr)) errors.push('元の PR が材料に無い');
    const draft = composeDraft(text, path);
    const weight = xPostWeight(draft);
    if (weight > WEEKLY_X_POST_DRAFT_WEIGHT_MAX) errors.push(`長すぎる（${weight} / ${WEEKLY_X_POST_DRAFT_WEIGHT_MAX}）`);
    if (errors.length) return { outcome: 'invalid', errors };
    return {
        outcome: 'post', draft, pr: w.pr,
        image: SCREENSHOT_RE.test(String(w.image || '')) ? w.image : null,
        imageNote: safeTitle(sanitizeForSurface(w.imageNote, 200)),
    };
}

/**
 * worker に渡す材料のファイルの文。
 * @param {string} week
 * @param {object} material {@link selectWeeklyMaterial} の戻り値
 * @param {{issues?: object}|null} prev タスクの記録の `weeklyXPost`
 * @returns {string}
 */
function weeklyXPostPromptText(week, material, prev) {
    const labelOf = (k) => CATEGORIES.find((c) => c.key === k).label;
    const past = Object.entries((prev && prev.issues) || {}).filter(([w]) => w !== week).sort()
        .slice(-PAST_ISSUES_MAX).map(([w, n]) => `- #${n}（${w}）`);
    return [
        `# 今週のスモウルビー（${week} の週）の材料`, '',
        '## 先週 develop にマージした、使う人に見える PR', '',
        ...material.items.map((i) => `- #${i.number} ${safeTitle(i.title)}（${i.categories.map(labelOf).join('・')}）`), '',
        '## 画像の候補', '',
        ...(material.images.length ? material.images.map((im) => `- ${im.path}（#${im.pr}）`) : ['- 無い']), '',
        '## 前に出した Issue（同じ話をくり返さない）', '',
        ...(past.length ? past : ['- まだ無い']), '',
    ].join('\n');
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
 * @param {{material?: object|null, materialError?: boolean, post?: object|null, repo?: string}} [opts]
 *   material は {@link selectWeeklyMaterial}、post は {@link normalizeWeeklyXPostResult} の `post` の戻り値（無ければ決まった文案）
 * @returns {{title: string, body: string}}
 */
function renderWeeklyXPostIssue(week, opts = {}) {
    const range = weeklyXPostMaterialRange(week) || { from: '', to: '' };
    const fromDay = range.from.slice(0, 10);
    const toDay = range.to.slice(0, 10);
    const material = opts.material || { items: [], skipped: 0, categories: [], images: [] };
    const post = opts.post || null;
    const repo = opts.repo || 'smalruby/smalruby3-editor';
    const labelOf = (k) => (CATEGORIES.find((c) => c.key === k) || { label: k }).label;

    const materialLines = [];
    if (opts.materialError) {
        materialLines.push('- 先週の PR を取れませんでした（GitHub の読み取りに失敗）。決まった文案だけを入れています。'
            + `develop のマージの一覧（${fromDay}〜${toDay}）を見て、文案を直してください。`);
    } else if (!material.items.length) {
        materialLines.push('- 使う人に見える PR はありませんでした。');
    } else {
        for (const i of material.items) materialLines.push(`- #${i.number} ${safeTitle(i.title)}（${i.categories.map(labelOf).join('・')}）`);
    }
    if (!opts.materialError) materialLines.push('', `外した PR: ${material.skipped} 件（autopilot・CI・docs・テストだけのもの）。`);

    const imageUrl = (p) => `https://github.com/${repo}/blob/develop/${p}`;
    const imageLines = [];
    if (post && post.image) imageLines.push(`- [ ] ${imageUrl(post.image)}（おすすめ）`);
    for (const im of material.images) {
        if (!post || im.path !== post.image) imageLines.push(`- [ ] ${imageUrl(im.path)}（#${im.pr}）`);
    }
    if (!imageLines.length) imageLines.push('- 画像の候補は見つかりませんでした。紹介するページかエディタの画面を撮って添える。');
    if (post && post.imageNote) imageLines.push(`- おすすめの画面: ${post.imageNote}`);

    const draftNote = post
        ? `元にした PR: #${post.pr}。AI が材料から 1 つ選んで書きました。`
        : '**決まった文案です**（AI が文案を書けなかったため）。材料から先生に役立つものを 1 つ選び、何ができるようになったかを具体的に書いてから投稿してください。';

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
        post ? post.draft : renderWeeklyXPostDraft(material.categories),
        '```',
        '',
        draftNote,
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
        // 公開の文で事実と違うことを言わないよう、本番で人間が確かめる
        '- [ ] 書いてあることが本当か、文案のリンクを開いて本番の画面で確かめた（まだ本番に出ていなければ待つ）。',
        '- [ ] 授業で使う画面を変えた週に、「変えていません」と書いていない。',
        '- [ ] 話は 1 つで、先生に何ができるようになったかが伝わる。',
        '- [ ] Scratch の名前・教科書の出版社の名前・子どもの顔や名前が、文と画像に無い。',
        '- [ ] 本人の一言（日本語で 40 字まで。作ったきっかけ・使ってみた感想など）を、リンクの前に足した。一言は AI が作らない。',
        '- [ ] 個人のアカウントで投稿し、`@smalruby` でリポストした。',
        '- [ ] 投稿の URL をこの Issue にコメントした。',
        '- [ ] 投稿の 1 週間後に、ホストの Claude に表示とリンクのクリックの数を記録してもらい、この Issue を閉じた。',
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
    if (plan.action === 'rest') return `${plan.week} の週の「今週のスモウルビー」は休む（${plan.reason || '紹介する変更が無い'}）`;
    if (plan.action === 'create') return `${plan.week} の週の「今週のスモウルビー」の Issue #${number} を作った`;
    return `${plan.week} の週の「今週のスモウルビー」の Issue は #${plan.issue} にある（作らない）`;
}

module.exports = {
    WEEKLY_X_POST_DRAFT_WEIGHT_MAX,
    WEEKLY_X_POST_TZ_MIN,
    WEEKLY_X_POST_KEEP_WEEKS,
    WEEKLY_X_POST_MARKER_PREFIX,
    WEEKLY_X_POST_SEARCH_PHRASE,
    CATEGORIES,
    classifyPath,
    classifyPrFiles,
    selectWeeklyMaterial,
    xPostWeight,
    renderWeeklyXPostDraft,
    normalizeWeeklyXPostResult,
    weeklyXPostPromptText,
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
