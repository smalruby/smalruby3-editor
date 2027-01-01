'use strict';
/**
 * 外の人（人間と autopilot の Bot のほか）が書いた文を、worker に見せないための判断（純粋関数）。
 *
 * worker の `gh` は関所（`bin/gate/gh`・I/O は outside-text-io.js）を通る。関所は GitHub から取ったものを**見せる前に**
 * 書いた人を確かめ、外の人の文があれば中身を出さずに止める。本体（daemon）も、始める前と終わりに同じ見分けで確かめる。
 * 仕組みの説明の正は docs/autopilot/outside-text.md。
 */
const { HOST_ONLY_LABEL, isTrustedAuthor, isCiBot, isBotAccount, permissionLoginsFor, isAutopilotMarkerComment } = require('./phases');

/** GitHub の安全の検査（CodeQL）の login。自分たちのコードへの警告なので、機械のものとして信じる（人間の決め） */
const CODE_SCANNING_BOT_LOGIN = 'github-advanced-security[bot]';

/** 止めた説明のコメントの目印。書くのは daemon だけ */
const OUTSIDE_TEXT_MARKER = '<!-- autopilot-outside-text';

/** 関所が gh を断ったときの終了コード（外の人の文・確かめられない・関所では使えない形） */
const GATE_EXIT = { OUTSIDE: 3, UNAVAILABLE: 4, REFUSED: 5 };

const TEXT_KEYS = ['body', 'bodyText', 'bodyHTML', 'body_text', 'body_html', 'title', 'titleHTML'];

/**
 * 文を信じてよい書き手か。書きこみの権限がある人・autopilot の Bot に、機械（CI・CodeQL）を足したもの。
 * dependabot は信じない（本文に、外の人が書いた変更の説明が入る）。
 * @param {object|null} user { login, type | __typename }
 * @param {object|Map} permissions login → 権限
 * @returns {boolean}
 */
function isTrustedWriter(user, permissions) {
    return isTrustedAuthor(user, permissions) || isCiBot(user) || isBotAccount(user, CODE_SCANNING_BOT_LOGIN);
}

/** `gh ... --json author` の書き手（`{login:"app/x", is_bot}`）を、REST と同じ形にする */
function userFromGhJson(author) {
    if (!author || !author.login) return null;
    return author.is_bot
        ? { login: String(author.login).replace(/^app\//, ''), type: 'Bot' }
        : { login: author.login, type: 'User' };
}

// ---------------------------------------------------------------- gh の引数

const VALUE_FLAGS = new Set([
    '-R', '--repo', '--json', '-q', '--jq', '-t', '--template', '-s', '--state', '-l', '--label', '-L', '--limit', '-S', '--search',
    '-a', '--assignee', '-A', '--author', '-B', '--base', '-H', '--head', '-m', '--milestone', '--app', '--mention', '--color',
    '-X', '--method', '-f', '--raw-field', '-F', '--field', '--header', '--hostname', '--input', '-p', '--preview', '--cache',
    '-b', '--branch', '-e', '--exclude',
]);
const LONG = {
    '-R': '--repo', '-q': '--jq', '-t': '--template', '-X': '--method', '-f': '--raw-field', '-F': '--field', '-i': '--include', '-c': '--comments',
};

/**
 * gh の引数を、位置の引数とフラグに分ける。
 * @param {string[]} args
 * @returns {{pos:string[], flags:Object<string,(string[])>}} フラグは長い名前で、値の配列（値の無いものは ['']）
 */
function splitArgs(args) {
    const pos = [];
    const flags = {};
    const add = (k, v) => { const n = LONG[k] || k; (flags[n] = flags[n] || []).push(v); };
    for (let i = 0; i < args.length; i += 1) {
        const a = String(args[i]);
        const eq = /^(--[a-z-]+)=([\s\S]*)$/.exec(a);
        if (eq) add(eq[1], eq[2]);
        else if (VALUE_FLAGS.has(a)) { add(a, String(args[i + 1] ?? '')); i += 1; }
        else if (/^-[A-Za-z]./.test(a) && VALUE_FLAGS.has(a.slice(0, 2))) add(a.slice(0, 2), a.slice(2).replace(/^=/, ''));
        else if (a.startsWith('-') && a !== '-') add(a, '');
        else pos.push(a);
    }
    return { pos, flags };
}

/** `gh issue|pr view|list --json` で取ってよい欄。ほかの Issue・PR の文を連れてくる欄（parent・subIssues など）は入れない */
const JSON_FIELDS = new Set(('additions assignees author autoMergeRequest baseRefName baseRefOid body changedFiles closed closedAt createdAt deletions files '
    + 'headRefName headRefOid headRepository headRepositoryOwner id isCrossRepository isDraft isPinned labels maintainerCanModify mergeCommit '
    + 'mergeStateStatus mergeable mergedAt mergedBy milestone number reactionGroups reviewDecision reviewRequests state stateReason '
    + 'statusCheckRollup title updatedAt url').split(' '));
/** 会話の欄。`view` では会話の書き手まで確かめて見せる。一覧では確かめきれないので断る */
const TALK_FIELDS = new Set(['comments', 'reviews', 'latestReviews']);
/** `gh run` の、PR の題名や枝の名前（外の人が決められる）が入る欄 */
const RUN_TITLE_FIELDS = new Set(['displayTitle', 'headBranch', 'name']);

const jsonFields = (flags) => (flags['--json'] || []).join(',').split(',').map((f) => f.trim()).filter(Boolean);

const sameRepo = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();

/** `gh api` のパスを `repos/o/r/...` の形にそろえる */
function normalizeApiPath(raw, repo) {
    const [owner, name] = repo.split('/');
    return String(raw || '').replace(/^https:\/\/api\.github\.com\//i, '').replace(/^\/+/, '')
        .replace('{owner}', owner).replace('{repo}', name).replace(':owner', owner).replace(':repo', name);
}

/**
 * gh の 1 回の呼び出しを、関所がどう扱うかに分ける。
 * - `pass`: Issue・PR の文を読まない（書きこみ・ほかのリポジトリを含む）
 * - `thread`: 1 つの Issue・PR を読む / `list`: `gh issue|pr list` / `api`: `gh api` で読む / `graphql`: GraphQL の読み取り
 * - `refuse`: 書いた人を確かめられない形なので断る（代わりの書き方を添える）
 * @param {string[]} args gh の引数
 * @param {string} repo 見張るリポジトリ `owner/name`
 * @param {{GH_REPO?:string}} [env]
 * @returns {object}
 */
function classifyGhCall(args, repo, env = {}) {
    const { pos, flags } = splitArgs(args);
    const [cmd] = pos;
    const sub = pos[1] === 'ls' ? 'list' : pos[1];
    const pass = { kind: 'pass' };
    if ('--help' in flags || '-h' in flags) return pass;
    const target = (flags['--repo'] && flags['--repo'][0]) || env.GH_REPO || repo;
    const ours = sameRepo(String(target).replace(/^https?:\/\/[^/]+\//, '').replace(/^github\.com\//, ''), repo);
    if (cmd === 'issue' || cmd === 'pr') {
        const url = /^https?:\/\/[^/]+\/([^/]+\/[^/]+)\/(?:issues|pull)\/(\d+)/.exec(pos[2] || '');
        if (url ? !sameRepo(url[1], repo) : !ours) return pass;
        if (sub === 'status') return { kind: 'refuse', why: `gh ${cmd} status は使えない。gh ${cmd} list を使う` };
        const fields = jsonFields(flags);
        const bad = fields.filter((f) => !JSON_FIELDS.has(f) && !(sub === 'view' && TALK_FIELDS.has(f)));
        if ((sub === 'view' || sub === 'list') && bad.length) {
            return { kind: 'refuse', why: `--json の ${bad.join('・')} は、だれが書いた文か確かめられないので使えない。その欄を外す` };
        }
        if (sub === 'list') return { kind: 'list', cmd, flags };
        if (sub !== 'view' && !(cmd === 'pr' && (sub === 'diff' || sub === 'checkout'))) return pass;
        const conversation = '--comments' in flags || fields.some((f) => TALK_FIELDS.has(f));
        const number = url ? Number(url[2]) : (/^#?\d+$/.test(pos[2] || '') ? Number(pos[2].replace('#', '')) : null);
        return { kind: 'thread', cmd, sub, number, selector: pos[2] || null, conversation };
    }
    if (cmd === 'search') {
        return sub === 'issues' || sub === 'prs' ? { kind: 'refuse', why: 'gh search は使えない。gh issue list --search を使う' } : pass;
    }
    if (cmd === 'run') {
        if (!ours || (sub !== 'list' && sub !== 'view')) return pass;
        const fields = jsonFields(flags);
        return fields.length && !fields.some((f) => RUN_TITLE_FIELDS.has(f)) ? pass
            : { kind: 'refuse', why: `gh run ${sub} は PR の題名が出るので、--json を付け、displayTitle・headBranch・name を外す（例: --json databaseId,event,headSha,status,conclusion,createdAt）` };
    }
    if (cmd !== 'api') return pass;
    const path = normalizeApiPath(pos[1], repo);
    const method = String((flags['--method'] || [])[0] || '').toUpperCase();
    const hasFields = ['--raw-field', '--field', '--input'].some((f) => f in flags);
    if (/^(issues|user\/issues|notifications)$/.test(path.split('?')[0])) return { kind: 'refuse', why: 'repos/<owner>/<repo>/ から始まるパスを使う' };
    if (path === 'graphql') {
        const files = [...(flags['--raw-field'] || []), ...(flags['--field'] || [])].some((f) => /^query=@/.test(f));
        if (files || '--input' in flags) return { kind: 'refuse', why: 'GraphQL の問い合わせは、ファイルではなく -f query=... で渡す' };
        const text = [...(flags['--raw-field'] || []), ...(flags['--field'] || [])].join('\n');
        if (/^query=\s*mutation\b/m.test(text)) return pass;
        const owner = /\bowner\s*[:=]\s*"?([A-Za-z0-9-]+)/.exec(text.replace(/\$owner\s*:/g, ''));
        if (owner && !sameRepo(owner[1], repo.split('/')[0])) return pass;
        if (/\w+\s*:\s*(title|body|bodyText|bodyHTML|titleHTML)\b(?!\s*:)/.test(text)) return { kind: 'refuse', why: 'GraphQL の title・body に別名を付けない' };
        return { kind: 'graphql', text };
    }
    if (method ? method !== 'GET' : hasFields) return pass;
    const bare = path.split('?')[0];
    if (/^search\/issues$/.test(bare)) return { kind: 'api', number: null, list: true };
    const m = /^repos\/([^/]+\/[^/]+)\/(.*)$/.exec(bare);
    if (!m || !sameRepo(m[1], repo)) return pass;
    if (/^actions\/(runs(\/\d+)?|workflows\/[^/]+\/runs)$/.test(m[2])) {
        const jq = (flags['--jq'] || [])[0] || '';
        return jq && !/title|head_branch|head_commit|pull_requests|^\s*\.\s*$/.test(jq) ? pass
            : { kind: 'refuse', why: 'actions/runs は PR の題名が出るので、--jq で要る欄だけを取る（title・head_branch・head_commit は使えない）' };
    }
    const one = /^(?:issues|pulls)\/(\d+)(?:\/(.*))?$/.exec(m[2]);
    if (one) return { kind: 'api', number: Number(one[1]), list: one[2] === 'sub_issues' };
    if (/^(issues|pulls)$/.test(m[2])) return { kind: 'api', number: null, list: true };
    // commits/<sha>/pulls・comments・events など、ほかの道から出てくる Issue・PR・コメントの文
    if (/(^|\/)(issues|pulls|comments|events|discussions)(\/|$)/.test(m[2])) return { kind: 'api', number: null, list: false };
    return pass;
}

// ---------------------------------------------------------------- 取ったものから書き手を拾う

/** gh が続けて出す JSON（`--paginate` など）を 1 つずつ読む。読めなければ null */
function parseJsonDocs(text) {
    const s = String(text || '').trim();
    if (!s) return [];
    try { return [JSON.parse(s)]; } catch { /* 続けて並んでいる形 */ }
    const docs = [];
    let depth = 0;
    let start = -1;
    let inString = false;
    for (let i = 0; i < s.length; i += 1) {
        const c = s[i];
        if (inString) { if (c === '\\') i += 1; else if (c === '"') inString = false; continue; }
        if (c === '"') inString = true;
        else if (c === '{' || c === '[') { if (depth === 0) start = i; depth += 1; }
        else if (c === '}' || c === ']') {
            depth -= 1;
            if (depth === 0) {
                try { docs.push(JSON.parse(s.slice(start, i + 1))); } catch { return null; }
            }
        }
    }
    return depth === 0 && docs.length ? docs : null;
}

const hasText = (o) => TEXT_KEYS.some((k) => typeof o[k] === 'string');

/** REST・GraphQL の 1 件から、どこの文かを短く言う */
function whereOf(o) {
    const url = String(o.html_url || o.url || o.issue_url || o.pull_request_url || '');
    const m = /\/(issues|pull|pulls)\/(\d+)/.exec(url);
    const number = Number(o.number) || (m ? Number(m[2]) : null);
    const comment = !o.number && /comment|review/i.test(url);
    return { number, what: comment ? 'コメント' : '本文' };
}

/**
 * REST の応答から、文を持つもの（Issue・PR・コメント・レビュー）を書き手ごと拾う。
 * @param {*} data
 * @returns {Array<{user:(object|null), number:(number|null), what:string}>}
 */
function collectRestTexts(data) {
    const out = [];
    const walk = (v) => {
        if (Array.isArray(v)) { v.forEach(walk); return; }
        if (!v || typeof v !== 'object') return;
        if (hasText(v) && 'user' in v) out.push({ user: v.user, ...whereOf(v) });
        Object.values(v).forEach(walk);
    };
    walk(data);
    return out;
}

/**
 * GraphQL の応答から、文を持つものを拾う。書き手の種類まで分かるものは `texts`、番号しか分からないものは `numbers`（あとで引く）、
 * どちらも無いものは `unknown`（断る）。一覧に並んだ Issue・PR そのものには `listed` を付ける（名指しで読んだものと分ける。
 * その中のコメントには付けない）。
 * @param {*} data
 * @param {string} query
 * @returns {{texts:object[], numbers:Array<{number:number, listed:boolean}>, unknown:boolean}}
 */
function collectGraphqlTexts(data, query) {
    const texts = [];
    const numbers = new Map();
    let unknown = false;
    const aboutIssues = /\b(issues?|issueOrPullRequest|pullRequests?|discussions?|search|subIssues|content|comments|reviews)\b/.test(query || '');
    const walk = (v, inList) => {
        if (Array.isArray(v)) { v.forEach((x) => walk(x, true)); return; }
        if (!v || typeof v !== 'object') return;
        if (hasText(v)) {
            const listed = inList && Number.isInteger(v.number);
            if (v.author && v.author.login && v.author.__typename) texts.push({ user: v.author, ...whereOf(v), listed });
            else if (Number.isInteger(v.number)) numbers.set(v.number, listed && numbers.get(v.number) !== false);
            else if (typeof v.body === 'string' || (aboutIssues && !('items' in v) && !('fields' in v))) unknown = true;
        }
        Object.values(v).forEach((x) => walk(x, false));
    };
    // 一番外の配列は、応答の JSON の並び（--paginate）で、一覧ではない
    (Array.isArray(data) ? data : [data]).forEach((d) => walk(d, false));
    return { texts, numbers: [...numbers].map(([number, listed]) => ({ number, listed })), unknown };
}

/**
 * 外の人の文だけを選ぶ。
 * @param {Array<{user:(object|null), number:(number|null), what:string}>} texts
 * @param {object|Map} permissions
 * @returns {Array<{login:(string|null), number:(number|null), what:string}>} 同じ人・同じ場所は 1 つにする
 */
function outsideTexts(texts, permissions) {
    const seen = new Map();
    for (const t of texts || []) {
        if (isTrustedWriter(t.user, permissions)) continue;
        const f = { login: (t.user && t.user.login) || t.login || null, number: t.number || null, what: t.what };
        seen.set(`${f.login}|${f.number}|${f.what}`, f);
    }
    return [...seen.values()];
}

// ---------------------------------------------------------------- 1 つの Issue・PR

const ACTOR = '__typename login ... on User{databaseId} ... on Bot{databaseId}';
/** 会話の 3 つの一覧。`after` に続きのカーソルがあるものだけを取る（初回は全部） */
const conn = (name, after, inner) => (after === undefined ? '' : ` ${name}(first:100${after ? `,after:"${after}"` : ''}){pageInfo{hasNextPage endCursor} nodes{${inner}}}`);
const WRITERS = `author{${ACTOR}} editor{${ACTOR}}`;
const FIRST = { comments: null, reviews: null, reviewThreads: null };

/**
 * 1 つの Issue・PR の書き手を引く GraphQL。文そのものは取らない。
 * @param {string} repo
 * @param {number} number
 * @param {{conversation?:boolean, after?:(object|null)}} [opts] conversation はコメントとレビューの書き手も引く。
 *   after は {@link threadTexts} の `next`（続きのある一覧だけのカーソル）
 * @returns {string}
 */
function threadQuery(repo, number, opts = {}) {
    const [owner, name] = repo.split('/');
    const at = opts.conversation ? (opts.after || FIRST) : {};
    const talk = conn('comments', at.comments, WRITERS);
    const reviews = conn('reviews', at.reviews, WRITERS)
        + conn('reviewThreads', at.reviewThreads, `comments(first:100){pageInfo{hasNextPage} nodes{${WRITERS}}}`);
    const closing = opts.conversation && !opts.after
        ? ` closedByPullRequestsReferences(first:20){nodes{number state isCrossRepository author{${ACTOR}}}}` : '';
    const base = `number ${WRITERS}`;
    return `query{repository(owner:"${owner}",name:"${name}"){issueOrPullRequest(number:${number}){__typename`
        + ` ... on Issue{${base}${talk}${closing}}`
        + ` ... on PullRequest{${base} isCrossRepository headRepositoryOwner{__typename login}${talk}${reviews}}}}}`;
}

/**
 * {@link threadQuery} の応答から、文の書き手を並べる。続きがあれば `next`（一覧の名前 → カーソル）。
 * 1 つのスレッドの返信が 100 を超えて読み切れないときは `incomplete`（確かめられない側に倒す）。
 * @param {object|null} node issueOrPullRequest
 * @param {number} number
 * @returns {{texts:object[], next:(object|null), incomplete:boolean}}
 */
function threadTexts(node, number) {
    const texts = [];
    const next = {};
    let incomplete = false;
    const push = (n, what) => {
        texts.push({ user: n.author || null, number, what });
        if (n.editor) texts.push({ user: n.editor, number, what });
    };
    const list = (name, fn) => {
        const c = node[name];
        if (!c) return;
        if (c.pageInfo && c.pageInfo.hasNextPage) next[name] = c.pageInfo.endCursor;
        (c.nodes || []).forEach(fn);
    };
    push(node, '本文');
    // fork の枝は、書きこみの権限が無い人でも中身を変えられる
    if (node.isCrossRepository) texts.push({ user: node.headRepositoryOwner || null, number, what: 'PR の差分' });
    list('comments', (c) => push(c, 'コメント'));
    list('reviews', (r) => push(r, 'レビュー'));
    list('reviewThreads', (t) => {
        if (t.comments && t.comments.pageInfo && t.comments.pageInfo.hasNextPage) incomplete = true;
        ((t.comments || {}).nodes || []).forEach((c) => push(c, 'レビュー'));
    });
    for (const pr of ((node.closedByPullRequestsReferences || {}).nodes) || []) {
        if (pr && pr.state === 'OPEN') texts.push({ user: pr.isCrossRepository ? null : pr.author, login: pr.author && pr.author.login, number: pr.number, what: 'この Issue を閉じるという PR' });
    }
    return { texts, next: Object.keys(next).length ? next : null, incomplete };
}

// ---------------------------------------------------------------- 一覧

const HIDDEN_TITLE = '（外の人の文なので出さない）';

/**
 * 一覧の行から、外の人のものの文を消して番号だけにする。
 * @param {object[]} rows `gh issue|pr list --json` か REST の一覧
 * @param {(row:object)=>(object|null)} userOf
 * @param {object|Map} permissions
 * @returns {{rows:object[], hidden:number[]}}
 */
function hideOutsideRows(rows, userOf, permissions) {
    const hidden = [];
    const out = (rows || []).map((row) => {
        if (isTrustedWriter(userOf(row), permissions)) return row;
        hidden.push(row.number);
        const blank = Object.fromEntries(Object.entries(row).map(([k, v]) => [k,
            typeof v === 'string' ? '' : Array.isArray(v) ? [] : (v && typeof v === 'object') ? {} : v]));
        return { ...blank, number: row.number, title: HIDDEN_TITLE };
    });
    return { rows: out, hidden };
}

// ---------------------------------------------------------------- 人間に知らせる

const safeLogin = (login) => (/^[A-Za-z0-9-]+(\[bot\])?$/.test(String(login || '')) ? `\`${login}\`` : '（分からない書き手）');
const findingLine = (f) => `${f.number ? `#${f.number} の` : ''}${f.what}: ${safeLogin(f.login)}`;

/** 見つけたもの 1 行ずつの文（関所の標準エラー・daemon のログ用） */
function outsideSummary(findings) {
    return (findings || []).slice(0, 10).map(findingLine).join(' / ');
}

/** 同じ見つけ方なら同じ値になる鍵（同じ説明を 2 度書かないため） */
function outsideKey(findings) {
    return [...new Set((findings || []).map((f) => `${f.number || 0}:${String(f.login || '').replace(/[^A-Za-z0-9-]/g, '')}`))].sort().join(',').slice(0, 400);
}

/**
 * 外の人の文に当たって止めたときの説明のコメント。文は写さず、だれが・どこに書いたかだけを書く。
 * @param {number} issue
 * @param {string} repo
 * @param {object[]} findings
 * @returns {string}
 */
function outsideBlockBody(issue, repo, findings) {
    return [
        `${OUTSIDE_TEXT_MARKER} at=${outsideKey(findings)} -->`,
        '⚠️ autopilot: **外の人（人間と autopilot の Bot のほか）が書いた文に当たったので、読まずに止めました。** この Issue は、autopilot では進めません。',
        '',
        ...(findings || []).slice(0, 20).map((f) => `- ${findingLine(f)}`),
        '',
        '**人間の対応**: 上の場所を GitHub で読み、続けるなら、**してほしいことを、自分の言葉でこの Issue にコメント**してください（原文は写さないでください）。'
            + 'そのあと、次の 1 行をホストの Claude に貼ってください。続けないなら、この Issue を閉じてください。'
            + 'モニターの「🖥 ホストですること」から、同じ手順を 1 つずつ進められます。',
        '',
        '```',
        `#${issue} を引き継いでください。やりたいことは、Issue の人間のコメントに書きました。`,
        '```',
        '',
        '進め方は `.claude/rules/host-handoff.md` の「autopilot が止めた作業を引き継ぐ」です。ホストの AI は、外の人の原文を読みません。',
        `ラベル \`${HOST_ONLY_LABEL}\` が付いているあいだは、\`🙋 HITL\` を外しても autopilot は再開しません。`,
    ].join('\n');
}

/**
 * {@link outsideBlockBody} の本文から、だれが・どこに書いたかを読み戻す（モニターの手順の案内に出す・#6032）。
 * @param {string} body
 * @returns {object[]|null} 止めた説明でなければ null
 */
function parseOutsideBlockBody(body) {
    if (!String(body || '').startsWith(OUTSIDE_TEXT_MARKER)) return null;
    return [...String(body).matchAll(/^- (?:#(\d+) の)?([^`\n]+?): (?:`([A-Za-z0-9-]+(?:\[bot\])?)`|（分からない書き手）)$/gm)]
        .map((m) => ({ number: m[1] ? Number(m[1]) : null, login: m[3] || null, what: m[2] }));
}

/** 同じ見つけ方の説明を、autopilot の Bot がもう書いたか */
function hasOutsideComment(comments, findings) {
    const head = `${OUTSIDE_TEXT_MARKER} at=${outsideKey(findings)} -->`;
    return (comments || []).some((c) => isAutopilotMarkerComment(c) && String(c.body || '').startsWith(head));
}

/** 関所の記録（1 行 1 つの JSON）を読む。壊れた行は「何かに当たった」とだけ残す */
function parseOutsideRecords(text) {
    const out = new Map();
    for (const line of String(text || '').split('\n').filter(Boolean)) {
        let f;
        try { f = JSON.parse(line); } catch { f = {}; }
        const n = { login: f.login || null, number: Number(f.number) || null, what: f.what || '文' };
        out.set(`${n.login}|${n.number}|${n.what}`, n);
    }
    return [...out.values()];
}

module.exports = {
    CODE_SCANNING_BOT_LOGIN, HOST_ONLY_LABEL, OUTSIDE_TEXT_MARKER, GATE_EXIT, HIDDEN_TITLE,
    isTrustedWriter, userFromGhJson, splitArgs, classifyGhCall, parseJsonDocs, collectRestTexts, collectGraphqlTexts,
    outsideTexts, threadQuery, threadTexts, hideOutsideRows, outsideSummary, outsideKey, outsideBlockBody, parseOutsideBlockBody, hasOutsideComment,
    parseOutsideRecords, permissionLoginsFor,
};
