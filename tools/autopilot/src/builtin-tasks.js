'use strict';
/**
 * builtin-tasks.js — 組みこみのタスクの Issue の形と、古い定義から移す計画（純粋関数のみ・#4646・EPIC #4430）。
 *
 * 組みこみのタスクは、daemon の中の決まったコード（learn-tasks.js の `runBuiltinTask`）を予定どおりに動かすもの。
 * 予定・ゴーサイン・結果は、ほかのタスクと同じく Issue（Kind=Task）に置く。ここは次の 2 つを持つ:
 *  - 一覧と Issue の本文。autopilot を止めても人間が本文だけで同じことをできるよう、手で行う手順を必ず書く
 *  - 以前の定義（`tools/autopilot/tasks.json` と `tmp/autopilot-tasks.local.json`）から移すときの計画。
 *    何度流しても、もうある Issue は作らない
 * 実行（Issue を作る・Project に入れる）は builtin-tasks-io.js、入口は `bin/autopilot-tasks-to-issues`。
 *
 * I/O・時計・乱数は持ち込まない（時刻は ms epoch を引数で受ける）。
 */

const { isAutopilotBot } = require('./phases');
const { DEFAULT_TASK_TZ } = require('./tasks');
const { parseTaskDirectives, formatJstMinute } = require('./task-issues');

/** 組みこみのタスクの Issue を探すときの search API の句。どの題にも入る */
const BUILTIN_TASK_SEARCH_PHRASE = '組みこみのタスク';

/** 手元の定義から移した Issue の本文の 1 行目の目印。途中で止まっても、同じものを 2 つ作らないため */
const MIGRATED_MARKER_PREFIX = '<!-- autopilot-task-migrated ';

/** 移さない古い定義。本番のデータ（不具合の報告）を読むので、コンテナの worker にはさせない（host-handoff.md） */
const NOT_MIGRATED = Object.freeze({
    'bug-report-check': '本番のデータを読むので移しません。ホストの Claude の `/bug-report` で行います（予定にするなら `autopilot-task-where: host` の Issue を人間が作る）',
});

const NEW_ISSUE_STEPS = '作った Issue に担当と `🙋 HITL` を付け、Project に入れて Status を Backlog、Kind を Issue にする。';

/** 5 つに共通の、手で行う手順の最後の行。だれがいつ行ったかを、あとから分かるようにする（#4818） */
const RECORD_RESULT_STEP = '行ったら（することが無かったときも）、日付と結果（作った・直したものがあれば、その番号も）を、この Issue にコメントする（作った Issue ではなく、この手順が書いてある Issue）。';

/**
 * 「SEO の月次」の題と本文を出すコマンド。先月の Issue が無い最初の月でも作れるよう、daemon と同じ関数を使う（#4818）。
 * 本文のインラインコードに入れるので、バッククォートと `'` を中で使わない
 */
const SEO_ISSUE_COMMAND = `node -e 'const i = require("./tools/autopilot/src/seo-monthly").renderSeoMonthlyIssue("YYYY-MM"); console.log(i.title + "\\n\\n" + i.body)'`;

/**
 * 組みこみのタスク。`scope` は Issue をいくつ持つか:
 *  - `assignee`: 担当（daemon）ごとに 1 つ。自分の環境の鍵・台帳・担当の Issue だけを見るもの
 *  - `repo`: 全体で 1 つ。だれの daemon が動かしても同じもの
 */
const BUILTIN_CATALOG = Object.freeze([
    {
        name: 'credential-expiry', legacyId: 'credential-expiry-check', scope: 'assignee', cron: '30 8 * * 1',
        label: '鍵と読むだけの PAT の期限の見張り',
        what: 'Bot の鍵と、コンテナの読むだけの PAT の期限を確かめ、残りが 14 日を切ったら取り替えの Issue を作る。7 日・0 日を切ったら、その Issue にコメントする。担当の環境の鍵と PAT だけを見る。',
        manual: [
            'コンテナで `bin/credential-expiry` を流し、残りの日数を見る。',
            'どれかの残りが 14 日を切っていたら、ホストの Claude の `/rotate-credentials` で取り替える（手順の正は `docs/github-app-bot/README.md` の「鍵のローテーション」）。',
            '開いている「…を取り替える」の Issue があれば、取り替えたあとに閉じる。',
        ],
    },
    {
        name: 'judgment-check', legacyId: 'judgment-check', scope: 'assignee', cron: '30 16 * * 1-5',
        label: 'AI の迷った判断を人間に確かめる',
        what: 'AI の迷った判断・見送りの台帳（`tmp/autopilot-judgments.jsonl`）がたまったら、確かめの Issue を作ってモニターで聞く。前の確かめが開いているあいだは聞かない。',
        manual: [
            '`tools/autopilot/bin/autopilot-judgment count` を流し、`due` に出た鍵（たまったもの）を見る。空なら終わり。',
            '`tmp/autopilot-judgments.jsonl` の、その鍵の行（`title`・`chosen`・`alternatives`）を読み、AI の判断で合っているか、人間ならどう選ぶかを決める。',
            '決めたことを `docs/autopilot/judgment-persona.md` に「次からはこう考える」の形で書き足し、develop 宛ての PR にする。',
            '手で行うと、聞いた印は台帳に残らない。autopilot を再開したあとに、同じことをもう一度聞かれることがある。そのときは、同じ答えを選ぶ。',
        ],
    },
    {
        name: 'seo-monthly', legacyId: 'seo-monthly', scope: 'repo', cron: '0 9 1 * *',
        label: 'SEO の月次の Issue を作る',
        what: 'その月の「SEO の月次」の人間待ちの Issue を作る。その月の Issue がもうあれば（閉じていても）作らない。',
        manual: [
            '題「chore(seo): SEO の月次（YYYY-MM）」で、その月の Issue を閉じたものも含めて探す。あれば終わり。',
            `リポジトリの直下で \`${SEO_ISSUE_COMMAND}\` を流す（\`YYYY-MM\` はその月）。1 行目が題、空行のあとが本文。`,
            '先月の「SEO の月次」の Issue があれば、本文の「読む」の「先月の月次の Issue は見つかりませんでした」の行に、その番号を書く。無ければ（最初の月など）そのままでよい。',
            'その題と本文で、コンテナの `bin/bot-gh issue create` で Issue を作る。人間の名義で作ると autopilot が見つけられず、再開したあとに同じ月の Issue をもう 1 つ作ることがある。',
            NEW_ISSUE_STEPS,
        ],
    },
    {
        name: 'weekly-x-post', legacyId: 'weekly-x-post', scope: 'repo', cron: '0 9 * * 1',
        label: '今週のスモウルビーの X の文案の Issue を作る',
        what: '先週 develop に入った PR のうち使う人に見えるものから、「今週のスモウルビー」の X の文案の Issue を作る。投稿は人間が行う。その週の Issue がもうあれば（閉じていても）作らない。紹介するものが無い週も作らない。',
        manual: [
            '題「chore(sns): 今週のスモウルビー（YYYY-MM-DD）」（日付はその週の月曜日）の Issue を、閉じたものも含めて探す。あれば終わり。',
            'GitHub で `is:pr is:merged base:develop merged:<先週の月曜>..<先週の日曜>` を検索し、レッスン・クラス管理・標準課題・エディタの、先生に役立つ変更を 1 つだけ選ぶ。紹介するものが無い週は休む。',
            '「今週のスモウルビー：」で始め、何ができるようになったかを 95 字までのです・ますの文にする。エディタを変えた週に「画面は変えていません」と書かない。リンクは `https://smalruby.app/?utm_source=x&utm_medium=social&utm_campaign=weekly`。Scratch と教科書の出版社の名前は使わない。',
            '画像を 1 枚選んで投稿する（決まりは `docs/autopilot/learnings-and-tasks.md` の「今週のスモウルビー」）。',
            '手で投稿した週は、その週の Issue が無い。週の途中で autopilot を再開すると、同じ週の Issue が作られることがある。そのときは、投稿せずに閉じる。',
        ],
    },
    {
        name: 'recheck', legacyId: 'recheck', scope: 'assignee', cron: '20 * * * *',
        label: '外のものを待つ Issue の確かめ直し',
        what: '本文に「確かめ直す日」（`autopilot-recheck`）を書いた、Icebox・Backlog の担当の Issue のうち、日が来たものを軽い worker で確かめる。進められれば Sprint Backlog に戻し、まだなら次の日を決める。',
        manual: [
            'GitHub で `is:issue is:open "autopilot-recheck" in:body` を検索し、Status が Icebox・Backlog で担当が自分のものを見る。',
            '本文の確かめ直す日か、Bot の最後の「確かめ直し」のコメントの次の日が、今日までに来ているものについて、`autopilot-recheck-what` に書いた条件を自分で確かめる。',
            '進められるなら Status を Sprint Backlog に動かし、AI Status を空にする。その Issue の PR が開いているときは、Sprint Backlog ではなく Blocked にする（Sprint Backlog にすると、PR を作り直し始める）。まだなら、本文の確かめ直す日を先の日に書きかえる。',
        ],
    },
]);

function catalogOf(name) {
    const b = BUILTIN_CATALOG.find((x) => x.name === name);
    if (!b) throw new Error(`組みこみのタスクに ${name} はありません`);
    return b;
}

const loginOf = (assignee) => String(assignee || '').replace(/[^A-Za-z0-9_.-]/g, '');

/** 本文の 1 行目。一覧の API は 1 行目だけを返すので、見つけるのに要るもの（名前と担当）をここに書く */
function builtinFirstLine(b, assignee) {
    return `autopilot-task-builtin: ${b.name}${b.scope === 'assignee' ? `  # 担当 ${loginOf(assignee)}` : ''}`;
}

/**
 * 組みこみのタスクの Issue の題と本文（純粋関数）。
 * @param {string} name
 * @param {{assignee?: string, cron?: string}} [o] cron は手元で予定を変えていたとき
 * @returns {{title: string, body: string}}
 */
function renderBuiltinTaskIssue(name, o = {}) {
    const b = catalogOf(name);
    const who = b.scope === 'assignee' ? `・担当 ${loginOf(o.assignee)}` : '';
    const body = [
        builtinFirstLine(b, o.assignee),
        `autopilot-task-cron: ${o.cron || b.cron}`,
        'autopilot-task-weight: light',
        '',
        '## すること',
        '',
        b.what,
        '',
        '- autopilot の中の決まったコードが動きます。この本文の文は AI に渡りません。予定（JST）は、上の `autopilot-task-cron:` を直すと変わります。',
        '- 人間のゴーサインが要るのは、作ったときと、この本文を変えたときだけです。',
        '- 止めるときは `🙋 HITL` を付けるか、この Issue を閉じます。',
        '',
        '## 人間が手で行うとき',
        '',
        'autopilot を止めているときは、予定の日に次の手順で同じことができます。',
        '',
        ...[...b.manual, RECORD_RESULT_STEP].map((line, i) => `${i + 1}. ${line}`),
        '',
        '説明の正は `docs/autopilot/learnings-and-tasks.md` の「組みこみのタスク」。',
    ].join('\n');
    return { title: `chore(autopilot): ${BUILTIN_TASK_SEARCH_PHRASE}「${b.label}」${who ? `（${who.slice(1)}）` : ''}`, body };
}

function pickByFirstLine(issues, line) {
    const hits = (issues || []).filter((i) => i && Number.isInteger(i.number) && isAutopilotBot(i.user)
        && String(i.firstLine || '').trim() === line);
    const open = hits.filter((i) => i.state !== 'closed');
    const best = (open.length ? open : hits).sort((x, y) => y.number - x.number)[0];
    return best ? { number: best.number, open: open.length > 0 } : null;
}

/**
 * もうある組みこみのタスクの Issue（Bot が作ったものだけを信じる）。開いたものが先。
 * @param {{number: number, state?: string, firstLine?: string, user?: object}[]} issues state が無ければ開いたもの
 * @param {string} name
 * @param {string} assignee
 * @returns {{number: number, open: boolean}|null}
 */
function pickBuiltinTaskIssue(issues, name, assignee) {
    return pickByFirstLine(issues, builtinFirstLine(catalogOf(name), assignee));
}

/** 手元の定義の cron。JST でないものは、黙って時刻をずらさないよう null */
function legacyCron(def) {
    const s = (def && def.schedule) || {};
    return s.type === 'cron' && (!s.tz || s.tz === DEFAULT_TASK_TZ) ? s.cron || null : null;
}

/**
 * もうある Issue のうち、手元の定義の予定と比べるために本文が要るものの番号（純粋関数）。
 * @param {{assignee: string, issues: object[], local: object[]}} o
 * @returns {number[]}
 */
function issuesToCompare(o) {
    return BUILTIN_CATALOG
        .filter((b) => (o.local || []).some((d) => d && d.id === b.legacyId && d.enabled !== false && d.schedule))
        .map((b) => pickBuiltinTaskIssue(o.issues, b.name, o.assignee))
        .filter(Boolean)
        .map((f) => f.number);
}

/**
 * 手元の定義で止めた・変えた予定が、もうある Issue に入っていなければ、人間に見せる文（#4844）。食い違いが無ければ null。
 * 止めてある + 閉じてあるは、閉じていることが「止めた」記録になるので食い違いではない
 */
function localConflict(def, found, issues) {
    if (!def) return null;
    if (def.enabled === false) {
        return found.open ? '手元の定義では止めてあります。止めるなら、その Issue を閉じるか 🙋 を付けてください。'
            + '🙋 で止めたとき・止めないときは、手元の定義からこの項目を消してください' : null;
    }
    if (!def.schedule) return null;
    const norm = (cron) => String(cron || '').trim().replace(/\s+/g, ' ');
    const cron = legacyCron(def);
    const { body } = issues.find((i) => i && i.number === found.number && i.body != null) || {};
    const { task } = parseTaskDirectives(body);
    if (cron && task && norm(task.cron) === norm(cron)) return null;
    const s = def.schedule;
    const shown = cron ? norm(cron) : [s.cron || s.at || s.type, s.tz].filter(Boolean).join(' ');
    return `手元の定義の予定 \`${shown}\` は Issue に入っていません。使うなら、Issue の本文の \`autopilot-task-cron:\` を`
        // JST の cron でないものは、書きかえても同じ予定かを見分けられないので、済んだら人間が消す
        + (cron ? '書きかえてください。使わないなら、' : ' JST に直して書きかえてください。書きかえたとき・使わないときは、')
        + '手元の定義からこの項目を消してください';
}

/** 手元の自作のタスク 1 つを Issue の形にする */
function renderLocalTaskIssue(def, nowMs) {
    const s = def.schedule || {};
    const at = s.at ? Date.parse(s.at) : nowMs;
    const line = s.type === 'cron' ? `autopilot-task-cron: ${legacyCron(def) || ''}`
        : `autopilot-task-at: ${Number.isFinite(at) ? formatJstMinute(at).slice(0, 16).replace('T', ' ') : ''}`;
    const body = [
        `${MIGRATED_MARKER_PREFIX}id=${def.id} -->`,
        line,
        ...(def.weight ? [`autopilot-task-weight: ${def.weight}`] : []),
        '',
        def.prompt || `\`${def.promptFile}\` を読んで、その手順を行う。`,
    ].join('\n');
    return { title: `chore(autopilot): ${def.title}`, body };
}

function localStep(def, o) {
    const base = { id: def.id, local: true };
    if (NOT_MIGRATED[def.id]) return { ...base, action: 'manual', reason: NOT_MIGRATED[def.id] };
    if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(String(def.id)) || !def.title || !(def.prompt || def.promptFile)) {
        return { ...base, action: 'manual', reason: '定義に id・title・prompt がそろっていません' };
    }
    const st = (o.taskState || {})[def.id];
    if (def.schedule && def.schedule.type === 'once' && st && st.lastRunAt) return { ...base, action: 'skip', reason: '1 回のタスクで、もう済んでいます' };
    if (def.enabled === false) return { ...base, action: 'manual', reason: '止めてある定義です。要るなら人間が Issue を作り、要らなければ手元の定義から消してください' };
    const found = pickByFirstLine(o.issues, `${MIGRATED_MARKER_PREFIX}id=${def.id} -->`);
    if (found) return { ...base, action: found.open ? 'exists' : 'closed', issue: found.number };
    const issue = renderLocalTaskIssue(def, o.nowMs);
    const parsed = parseTaskDirectives(issue.body);
    // 文の中にディレクティブの形の行があると、別の予定・組みこみとして動いてしまう
    const extra = /^(?:<!--\s*)?autopilot-[a-z-]+[ \t]*[:：]/im.test(String(def.prompt || ''));
    if (!parsed.ok || extra) {
        return { ...base, action: 'manual', reason: extra ? 'させることの中に `autopilot-…:` の形の行があります' : parsed.errors.join(' ') };
    }
    return { ...base, action: 'create', ...issue };
}

/**
 * 古い定義から Issue へ移す計画（純粋関数）。
 *  - `create`: 作る / `exists`: 開いた Issue がある / `closed`: 閉じた Issue がある（人間が止めたとみなし、作り直さない）
 *  - `skip`: 移さなくてよい（止めてある組みこみ・済んだ 1 回のタスク）/ `manual`: 道具では移せないので人間が決める
 * @param {{assignee: string, issues: object[], local: object[], taskState: object, nowMs: number}} o
 *   issues は見つけた Issue の一覧（{@link issuesToCompare} のものは `body` も入れる）、local は手元の定義、taskState は古い実行の記録
 * @returns {Array<{id: string, action: string, local: boolean, overridden?: boolean, keep?: boolean, issue?: number, title?: string, body?: string, reason?: string}>}
 *   local は手元の自作のタスクか、overridden は組みこみを手元で上書きしていたか（どちらも、済んだら手元の定義から外す）。
 *   keep は手元の定義に残す組みこみ: 止めてあって Issue が無い（外すと次に流したとき作ってしまう・#4831）か、
 *   止めた・変えた予定が、もうある Issue に入っていない（外すと人間の指定が黙って消える・#4844）
 */
function taskMigrationPlan(o) {
    const local = o.local || [];
    const builtins = BUILTIN_CATALOG.map((b) => {
        const def = local.find((d) => d && d.id === b.legacyId);
        const base = { id: b.legacyId, local: false, overridden: Boolean(def) };
        const found = pickBuiltinTaskIssue(o.issues, b.name, o.assignee);
        if (found) {
            const reason = localConflict(def, found, o.issues);
            return { ...base, action: found.open ? 'exists' : 'closed', issue: found.number, ...(reason ? { keep: true, reason } : {}) };
        }
        if (def && def.enabled === false) return { ...base, action: 'skip', keep: true, reason: '手元の定義で止めてあります' };
        const cron = def && def.schedule ? legacyCron(def) : b.cron;
        const issue = renderBuiltinTaskIssue(b.name, { assignee: o.assignee, cron: cron || '' });
        const parsed = cron ? parseTaskDirectives(issue.body) : { ok: false, errors: ['手元の定義の予定が JST の cron ではありません'] };
        if (!parsed.ok) return { ...base, action: 'manual', reason: parsed.errors.join(' ') };
        return { ...base, action: 'create', ...issue };
    });
    const ids = new Set(BUILTIN_CATALOG.map((b) => b.legacyId));
    return [...builtins, ...local.filter((d) => d && !ids.has(d.id)).map((d) => localStep(d, o))];
}

module.exports = {
    BUILTIN_TASK_SEARCH_PHRASE,
    MIGRATED_MARKER_PREFIX,
    BUILTIN_CATALOG,
    renderBuiltinTaskIssue,
    pickBuiltinTaskIssue,
    issuesToCompare,
    taskMigrationPlan,
};
