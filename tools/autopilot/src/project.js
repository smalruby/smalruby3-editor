'use strict';
/**
 * project.js — GitHub Projects v2 への読み書き（gh CLI ラッパ）。
 * 認証は bin/bot-token のインストールトークン。書き込みは gh project item-edit
 * を使う（手動検証済みの経路）。Status/AI Status/HITL/Size/Kind の単一ライターは
 * この層（daemon/CLI）であり、スキルは触らない。
 *
 * I/O はすべて **非同期**（execFile）。旧実装の execFileSync は 1 呼び出しごとに
 * イベントループを止め、tick 中の daemon が HTTP（Web モニタ）に応答できなくなる
 * ため全廃した。純粋関数（normalize / select 系）は同期のまま。
 */

const { execFile } = require('child_process');
const { promisify } = require('util');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
    HITL_LABEL, AUTOPILOT_LABEL, selectMarkedComments, stickyUpsertPlan, STICKY_MARKERS,
    autopilotHeadBranch, normalizeBoardEnrichment, normalizeBoardPr, normalizeHitlTimeline, normalizeHitlUnlabels, normalizeHitlEvents, hasMergedHeadPr, botTokenFromOutput,
    isReadExhausted, readExhaustionFromError, shouldRetryReadWithBot,
    listItemsMemoAction, itemsMemoTtlMs,
    isAutopilotBot, isTrustedAuthor, screenComments, untrustedLogLine, permissionLoginsFor, permissionCachePlan, loginKey,
    normalizeIssueAuthorship, parseBotEmailOutput,
} = require('./phases');
const { userFromGhJson } = require('./outside-text');
const { checkThread } = require('./outside-text-io');
const { topicSyncBranch, hasUnfinishedChecks } = require('./epic-pr');
const { ciStateFromRollup } = require('./epic-flow');
const { hostThreadQuery, hostOtherQuery, maskTitles } = require('./host-turn');
const projectRest = require('./project-rest');
const apiLedgerIo = require('./api-ledger-io');
const ciFailuresIo = require('./ci-failures-io');

const execFileP = promisify(execFile);

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const BOT_TOKEN_BIN = path.join(REPO_ROOT, 'bin', 'bot-token');

// bot-token の in-process キャッシュ。bin/bot-token 自体もディスクキャッシュを持つが、
// tick ごとに何十回も node プロセスを spawn しないよう短時間だけメモ化する。
let tokenCache = { token: null, at: 0 };
const TOKEN_CACHE_MS = 60 * 1000;

async function botToken() {
    const now = Date.now();
    if (tokenCache.token && now - tokenCache.at < TOKEN_CACHE_MS) return tokenCache.token;
    const { stdout } = await execFileP(BOT_TOKEN_BIN, [], { encoding: 'utf8' });
    // 空のトークンを使うと gh が個人の認証へ黙って戻るので、取れなければ throw する（#2534）
    tokenCache = { token: botTokenFromOutput(stdout), at: now };
    return tokenCache.token;
}

/**
 * 読み取り用トークン（レート予算の分散）。優先順:
 *   env AUTOPILOT_READ_TOKEN → env GH_TOKEN（devcontainer では読むだけの PAT）→ `gh auth token` → Bot。
 * **書き込みには使わない**（コメント・ラベル・Project 編集は名義が見える Bot のまま）。
 * `AUTOPILOT_READS=bot` で従来動作（読みも Bot）に戻せる。
 * 読み取りのトークンが上限で「使い切り」のあいだは Bot を返す（#2690・{@link ghWithReadFallback}）。
 * @returns {Promise<string>}
 */
let readTokenCache = { token: null, at: 0 };
// 最後に解決した読み取りのトークン。gh() が「読み取りのトークンで呼ばれたか」を見分けるのに使う（#2690）
let knownReadToken = null;
// 読み取りのトークンの「使い切り」（{since, until} か null・#2690）。判断は phases.js の純粋関数
let readExhaustion = null;
let readExhaustionListener = null;
async function personalReadToken() {
    if (process.env.AUTOPILOT_READS === 'bot') return botToken();
    if (process.env.AUTOPILOT_READ_TOKEN) return process.env.AUTOPILOT_READ_TOKEN;
    if (process.env.GH_TOKEN) return process.env.GH_TOKEN;
    const now = Date.now();
    if (readTokenCache.token && now - readTokenCache.at < TOKEN_CACHE_MS) return readTokenCache.token;
    try {
        const env = { ...process.env };
        delete env.GH_TOKEN;
        delete env.GITHUB_TOKEN;
        const { stdout } = await execFileP('gh', ['auth', 'token'], { encoding: 'utf8', env });
        const t = stdout.trim();
        if (t) {
            readTokenCache = { token: t, at: now };
            return t;
        }
    } catch { /* 個人トークン無し → Bot へフォールバック */ }
    readTokenCache = { token: await botToken(), at: now };
    return readTokenCache.token;
}
async function readToken() {
    knownReadToken = await personalReadToken();
    if (isReadExhausted(readExhaustion, Date.now())) return botToken();
    return knownReadToken;
}

/** いまの「使い切り」（{since, until} か null）。`/status` とモニターの帯・見張りに使う（#2690） */
function getReadExhaustion() {
    return readExhaustion;
}

/** 「使い切り」を覚えた・変えたときに呼ぶ関数を 1 つ登録する（daemon が state に写す・#2690） */
function onReadExhaustion(fn) {
    readExhaustionListener = typeof fn === 'function' ? fn : null;
}

function setReadExhaustion(ex) {
    readExhaustion = ex;
    if (readExhaustionListener) readExhaustionListener(ex);
}

/**
 * 俯瞰ボード再取得（listItems キャッシュミス時 / enrichment / head-PR 補完）に使うトークン。
 * これらは *読み取り専用で可視な成果物を生まない* ため、read（個人）トークンの GraphQL 予算に
 * 一点集中させず、遊んでいる Bot の GraphQL 予算へ **既定で** 振り分けて実効予算を分散する
 * （dispatch 判断の tick 系 read は従来どおり readToken のまま）。名義が見える書き込みは
 * 引き続き botToken なので、名義規約（書き込み=Bot / 読み取り=read）の趣旨は損なわない。
 * `AUTOPILOT_BOARD_READS=read` で従来（read トークン）へ戻せる。
 * @returns {Promise<string>}
 */
async function boardToken() {
    if (process.env.AUTOPILOT_BOARD_READS === 'read') return readToken();
    return botToken();
}

/**
 * 記録に書くトークンの種類（#2697）。値で見分ける（値そのものは記録しない）。
 * `board` は refreshBoard の文脈の中で Bot のトークンを使った呼び出し（{@link boardToken} の既定）。
 * @param {string} token
 * @returns {'bot'|'read'|'board'|'unknown'}
 */
function tokenKindOf(token) {
    if (token && token === tokenCache.token) {
        return apiLedgerIo.currentApiScopes().includes('refreshBoard') ? 'board' : 'bot';
    }
    if (token && (token === readTokenCache.token || token === knownReadToken
        || token === process.env.AUTOPILOT_READ_TOKEN
        || token === process.env.GH_TOKEN)) return 'read';
    return 'unknown';
}

/**
 * gh を 1 回流す。読み取りのトークンが上限のエラーを返したら、その 1 回を Bot のトークンで流し直し、
 * 読み取りのトークンを「使い切り」と覚える（#2690）。使い切りのあいだは、読み取りのトークンを渡されても
 * 初めから Bot で読む（tick の頭で解決したトークンを持ち回る呼び出し元があるため）。書き込み（Bot）は
 * そのまま流し、名義は変えない。判断は phases.js の純粋関数（{@link shouldRetryReadWithBot} など）。
 * Bot でも通らなければ、そのエラーに `readFallbackTried` を付けて投げる（人間向けの文に使う）。
 * @param {string[]} args gh の引数
 * @param {string|undefined} token 渡されたトークン（無ければ Bot）
 * @param {object} deps { run(args, token, fallback), botToken, readTokenValue, getExhaustion, setExhaustion, now }
 * @returns {Promise<string>} stdout
 */
async function ghWithReadFallback(args, token, deps) {
    const readTok = deps.readTokenValue();
    // 読み取りのトークンでない呼び出し（Bot の書き込みなど）は従来どおりそのまま流す。読み取りのトークンでの
    // 呼び出しは Bot が取れなくても止めない（Bot の認証切れで個人の読み取りまで巻き添えにしない）
    if (token && token !== readTok) return deps.run(args, token);
    const bot = token ? await deps.botToken().catch(() => null) : await deps.botToken();
    if (!bot) return deps.run(args, token);
    const requested = token || bot;
    const isRead = requested === readTok && requested !== bot;
    const use = isRead && isReadExhausted(deps.getExhaustion(), deps.now()) ? bot : requested;
    try {
        return await deps.run(args, use, use !== requested);
    } catch (e) {
        if (use !== requested || !shouldRetryReadWithBot({ token: use, readToken: readTok, botToken: bot, error: e })) throw e;
        deps.setExhaustion(readExhaustionFromError(e, deps.now()));
        try {
            return await deps.run(args, bot, true);
        } catch (e2) {
            e2.readFallbackTried = true;
            throw e2;
        }
    }
}

/**
 * 引数で渡すフィールドの大きさの目安（バイト）。Linux は引数 1 つを 131,072 バイトまでしか受けず、
 * 超えると gh を起動できない（`spawn E2BIG`）。日本語の長いコメントが超える（#4773）。
 */
const MAX_FIELD_ARG_BYTES = 100000;

/**
 * 大きな `-f key=value` を一時ファイルに置き、`-F key=@<ファイル>` にして run に渡す（#4773）。
 * 大きなものが無ければ引数はそのまま。ファイルは run が終わったら（失敗しても）消す。
 * @param {string[]} args gh の引数
 * @param {function(string[]): Promise<*>} run
 * @returns {Promise<*>} run の戻り値
 */
async function withLargeFieldsInFiles(args, run) {
    const isLarge = (a, i) => args[i - 1] === '-f' && Buffer.byteLength(String(a)) > MAX_FIELD_ARG_BYTES;
    if (!args.some(isLarge)) return run(args);
    // mkdtemp のディレクトリは持ち主だけが読める
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autopilot-gh-'));
    try {
        const out = [...args];
        args.forEach((a, i) => {
            if (!isLarge(a, i)) return;
            const eq = a.indexOf('=');
            const file = path.join(dir, String(i));
            fs.writeFileSync(file, a.slice(eq + 1), { mode: 0o600 });
            out[i - 1] = '-F';
            out[i] = `${a.slice(0, eq)}=@${file}`;
        });
        return await run(out);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

/**
 * gh を走らせる。すべての呼び出しを tmp/autopilot-api-ledger.jsonl に 1 行ずつ記録する（#2697）。
 * `caller` は記録の呼び出し元の名前（関数の名前）。新しい呼び出しを足すときは必ず付ける
 * （`.claude/rules/autopilot/github-api.md`）。上限に当たって Bot へ切りかえた呼び出しは `fallback` を付けて記録する（#2690）。
 * `exactToken` を立てると、渡したトークンだけで流す（上限で Bot へ切りかえない）。
 * @param {string[]} args
 * @param {{token?:string, caller?:string, exactToken?:boolean}} [opts]
 * @returns {Promise<string>} stdout
 */
async function gh(args, opts = {}) {
    return withLargeFieldsInFiles(args, (a) => ghWithFallbackAndLedger(a, opts));
}

/** {@link gh} の本体（引数の大きさを整えたあと） */
async function ghWithFallbackAndLedger(args, { token, caller, exactToken = false } = {}) {
    const run = (a, t, fallback) => apiLedgerIo.runInstrumentedGh(a, { token: t, tokenKind: tokenKindOf(t), caller, fallback },
        { exec: execFileP, file: apiLedgerIo.ledgerPath(REPO_ROOT) });
    // 渡したトークンそのものの事実（期限の頭など）を読む呼び出しは、Bot へ切りかえない（#3355）。
    // 切りかえると、読み取りのトークンの「使い切り」のあいだに Bot のトークンの頭を読んでしまう。
    if (exactToken && token) return run(args, token, false);
    return ghWithReadFallback(args, token, {
        run,
        botToken,
        readTokenValue: () => knownReadToken,
        getExhaustion: () => readExhaustion,
        setExhaustion: setReadExhaustion,
        now: Date.now,
    });
}

/** Project の id と number を取得 */
async function getProject(owner, number, token) {
    const out = await gh(['project', 'view', String(number), '--owner', owner, '--format', 'json'], { token, caller: 'getProject' });
    const j = JSON.parse(out);
    return { id: j.id, number: j.number, title: j.title, url: j.url };
}

/** フィールド定義を name -> {id, type, options:{optName:id}} で返す */
async function getFields(owner, number, token) {
    const out = await gh(['project', 'field-list', String(number), '--owner', owner, '--format', 'json'], { token, caller: 'getFields' });
    const fields = JSON.parse(out).fields;
    const map = {};
    for (const f of fields) {
        const options = {};
        if (Array.isArray(f.options)) for (const o of f.options) options[o.name] = o.id;
        map[f.name] = { id: f.id, type: f.type, options };
    }
    return map;
}

/**
 * 指定 Issue 番号に対応する project item id を返す（無ければ null）。
 * {@link listItems} を使う（REST＋ETag なので、変わっていなければ 0 点・#2698）。
 */
async function findItemId(owner, number, issueNumber, token) {
    const it = (await listItems(owner, number, token)).find((i) => i.issue === issueNumber);
    return it ? it.itemId : null;
}

/**
 * gh project item-list の生 item を daemon 用の正規化形へ変換する純粋関数。
 * gh の JSON はキー揺れ（"aI Status"）があるので吸収する。HITL は Project フィールドではなく
 * 🙋 ラベルで管理する（#813）ので、item-list が返す `labels` から `hitlLabel` を導く
 * （追加の API 呼び出し不要）。HITL フィールドは読まない。I/O が無いので unit テスト可能。
 * `assignees` は enroll モデル（担当者の daemon だけが処理する）の判定に使う。
 * @param {object} i 生 item（content / labels / assignees / status などを持つ）
 * @returns {{issue, itemId, status, aiStatus, labels, hitlLabel, kind, size, title, assignees}}
 */
function normalizeProjectItem(i) {
    const labels = Array.isArray(i.labels) ? i.labels : [];
    return {
        issue: i.content.number,
        itemId: i.id,
        title: i.content.title,
        status: i.status,
        aiStatus: i['aI Status'] ?? i.aiStatus,
        labels,
        hitlLabel: labels.includes(HITL_LABEL),
        kind: i.kind,
        size: i.size,
        // Project の Priority（P0〜P3・EPIC #2384）。gh の item-list はフィールド名を小文字始まりで返す
        priority: i.priority ?? i.Priority ?? null,
        // 人間の作業を、作業机にいつ出すか（YYYY-MM-DD・#6028）
        lookDate: typeof i['次に見る日'] === 'string' ? i['次に見る日'].slice(0, 10) : null,
        // だれが・何を待って設計しているか（#6126・D29）。人間とセッションの AI が書く文。gh の item-list は頭を小文字にして返す
        epicWait: [i['EPIC なに待ち'], i['ePIC なに待ち']].find((v) => typeof v === 'string') ?? null,
        assignees: Array.isArray(i.assignees) ? i.assignees : [],
        // REST＋ETag の一覧だけが持つ（gh の item-list には無い）。自動のアーカイブ（#2706）が使う
        contentState: (i.content && i.content.state) || null,
        closedAt: (i.content && i.content.closedAt) || null,
        author: (i.content && i.content.author) || null,
        repo: (i.content && i.content.repo) || null,
    };
}

// listItems の REST＋ETag の覚え（#2698）。キーは `owner/number`。daemon のメモリだけに持ち、
// 再起動のあとは 1 回だけ取り直す。値は { base, fieldIds, byToken: Map<tokenKey, Map<path, {etag, link, items}>> }。
// ETag はトークンごとに違う（ほかのトークンの ETag を送ると 200）ので、ページの覚えはトークンごとに分ける
const restItemsCache = new Map();

/**
 * REST を 1 回、`--include` 付きで流し、状態・ETag・Link・本文を返す。gh は 304 を終了コード 1 で返すので、
 * 304 と 404 は投げずに状態として返す（404 は orgs / users の見分けに使う）。
 * @param {Function} ghFn gh と同じ形
 * @param {string} path
 * @param {string|null} etag 前回の ETag（あれば If-None-Match で送る）
 * @param {{token?:string, caller:string}} opts
 * @returns {Promise<{status:number|null, etag:string|null, link:string|null, body:string}>}
 */
async function ghRestConditional(ghFn, path, etag, opts) {
    const args = ['api', '--include', ...(etag ? ['-H', `If-None-Match: ${etag}`] : []), path];
    try {
        return projectRest.readConditionalResponse(await ghFn(args, opts));
    } catch (e) {
        const r = projectRest.readConditionalResponse(e && e.stdout);
        if (r.status === 304 || r.status === 404) return r;
        throw e;
    }
}

/**
 * Project の全 item を REST で読む（#2698）。ページごとに ETag を覚え、次からは `If-None-Match` を送る。
 * 304（変わっていない）は上限に数えないので、多くの回が 0 点になる。正規化は gh の item-list と同じ
 * （{@link projectRest.restItemToGhItem} → {@link normalizeProjectItem}）。
 * @param {string} owner
 * @param {number} number
 * @param {string} token
 * @param {{gh?:Function, cache?:Map}} [deps] テスト用
 * @returns {Promise<Array<object>>}
 */
async function listItemsRest(owner, number, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const cache = deps.cache || restItemsCache;
    const key = `${owner}/${number}`;
    let entry = cache.get(key);
    if (!entry) {
        let base = projectRest.projectRestBasePath('orgs', owner, number);
        let res = await ghRestConditional(ghFn, `${base}/fields`, null, { token, caller: 'listItems' });
        if (res.status === 404) {
            base = projectRest.projectRestBasePath('users', owner, number);
            res = await ghRestConditional(ghFn, `${base}/fields`, null, { token, caller: 'listItems' });
        }
        if (res.status !== 200) throw new Error(`project fields: HTTP ${res.status}`);
        entry = { base, fieldIds: projectRest.projectItemFieldIds(JSON.parse(res.body)), byToken: new Map() };
        cache.set(key, entry);
    }
    const tokenKey = projectRest.restCacheTokenKey(token);
    const known = entry.byToken.get(tokenKey) || new Map();
    const pages = new Map();
    const items = [];
    let path = projectRest.projectItemsFirstPath(entry.base, entry.fieldIds);
    for (let n = 0; path && n < projectRest.PROJECT_ITEMS_MAX_PAGES; n++) {
        const prev = known.get(path);
        const res = await ghRestConditional(ghFn, path, prev ? prev.etag : null, { token, caller: 'listItems' });
        let page;
        if (res.status === 304 && prev) {
            page = prev;
        } else if (res.status === 200) {
            const raw = JSON.parse(res.body);
            page = {
                etag: res.etag,
                link: res.link,
                items: (Array.isArray(raw) ? raw : []).map(projectRest.restItemToGhItem).filter(Boolean).map(normalizeProjectItem),
            };
        } else {
            throw new Error(`project items: HTTP ${res.status}`);
        }
        pages.set(path, page);
        items.push(...page.items);
        path = projectRest.nextPagePath(page.link);
    }
    // 辿らなかったページの覚えは捨てる（件数が減ったとき・並びが変わったとき）。使ったトークンを最後に置き、
    // 上限を超えたら古いトークンの覚えから捨てる（Bot のトークンは 1 時間ごとに替わる）
    entry.byToken.delete(tokenKey);
    entry.byToken.set(tokenKey, pages);
    while (entry.byToken.size > projectRest.PROJECT_ITEMS_TOKEN_CACHES) {
        entry.byToken.delete(entry.byToken.keys().next().value);
    }
    return items.map((i) => ({ ...i, labels: [...i.labels], assignees: [...i.assignees] }));
}

// getViewOrder の ETag の覚え。キーは `トークンの鍵|ビュー`、値は Map<path, {etag, link, numbers}>（#6029）
const viewOrderCache = new Map();

/**
 * GitHub Projects のビューの並び（上からの Issue の番号）を REST で読む（#6029・設計の順番）。
 * ビューの絞り込みと、人間が手で並べた順が返る。**列でのソートは反映されない**ので、手で並べるビューを指すこと。
 * ETag を覚えて送るので、変わっていなければ 0 点。読めなければ throw（呼ぶ側が前の並びを残して知らせる）。
 * @param {string} owner
 * @param {number} number Project の番号
 * @param {number} view ビューの番号（URL の /views/<番号>）
 * @param {string} token
 * @param {{gh?:Function, cache?:Map}} [deps]
 * @returns {Promise<number[]>}
 */
async function getViewOrder(owner, number, view, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const cache = deps.cache || viewOrderCache;
    const key = `${projectRest.restCacheTokenKey(token)}|${owner}/${number}/${view}`;
    const known = cache.get(key) || new Map();
    const pages = new Map();
    const out = [];
    let path = `${projectRest.projectRestBasePath('orgs', owner, number)}/views/${view}/items?per_page=100`;
    for (let n = 0; path && n < projectRest.PROJECT_ITEMS_MAX_PAGES; n++) {
        const prev = known.get(path);
        const res = await ghRestConditional(ghFn, path, prev ? prev.etag : null, { token, caller: 'getViewOrder' });
        let page = prev;
        if (res.status === 200) {
            const raw = JSON.parse(res.body);
            page = {
                etag: res.etag, link: res.link,
                numbers: (Array.isArray(raw) ? raw : []).map((x) => x && x.content && x.content.number).filter(Number.isInteger),
            };
        } else if (res.status !== 304 || !prev) {
            throw new Error(`project view ${view}: HTTP ${res.status}`);
        }
        pages.set(path, page);
        out.push(...page.numbers);
        path = projectRest.nextPagePath(page.link);
    }
    // Bot のトークンは 1 時間ごとに替わるので、古いトークンの覚えから捨てる
    cache.delete(key);
    cache.set(key, pages);
    while (cache.size > projectRest.PROJECT_ITEMS_TOKEN_CACHES) cache.delete(cache.keys().next().value);
    return out;
}

/**
 * 外の人が作った Issue の題名を置きかえる（#6032・D34）。題名も外の人の文なので、画面・通知・worker への文のどこにも出さない。
 * 一覧の出口の 1 か所で行い、使う側に書かせない。権限は 1 時間覚える（{@link resolvePermissions}）。一時の失敗なら見せない側に倒す。
 * @param {object[]} items
 * @param {string} token
 * @param {object} [deps] { resolvePermissions }
 * @returns {Promise<object[]>}
 */
async function hideOutsideTitles(items, token, deps = {}) {
    const resolve = deps.resolvePermissions || resolvePermissions;
    const permissions = {};
    const unknown = [];
    const seen = new Set();
    for (const it of items) {
        if (!it.author || !it.author.login || !it.repo || seen.has(it.author.login)) continue;
        seen.add(it.author.login);
        try { Object.assign(permissions, await resolve(it.repo, [it.author], token, { strict: true })); }
        catch (e) { unknown.push(it.author.login); }
    }
    return maskTitles(items, permissions, unknown);
}

/**
 * 番号ごとの別名で読む GraphQL。見つからない番号（外の人のアカウントが凍結されて PR が消えた など）が混ざると gh は終了コード 1 を返すが、
 * 読めた分は標準出力に残るので使う。1 件のために、ほかの Issue の案内まで止めない（#6032）。ほかの失敗は、そのまま投げる。
 */
async function readFoundNumbers(query, token, caller, deps) {
    let raw;
    try { raw = await (deps.gh || gh)(['api', 'graphql', '-f', `query=${query}`], { token, caller }); }
    catch (e) {
        let res = null;
        try { res = JSON.parse(String(e.stdout || '')); } catch { /* 応答が無い */ }
        if (!(res && res.data && res.data.repository && (res.errors || []).every((x) => x.type === 'NOT_FOUND'))) throw e;
        return res.data.repository;
    }
    const res = JSON.parse(raw);
    return (res.data && res.data.repository) || {};
}

/**
 * ホストの手が要る Issue の会話と記録を読む（#6032）。1 回の GraphQL にまとめる。
 * @param {string} repo
 * @param {number[]} issues
 * @param {string} token
 * @returns {Promise<Object<number, object>>} 番号 → host-turn.js の hostState に渡す形。読めなかった番号は無い
 */
async function getHostThreads(repo, issues, token, deps = {}) {
    const data = await readFoundNumbers(hostThreadQuery(repo, issues), token, 'getHostThreads', deps);
    const out = {};
    for (const n of issues) {
        const branch = data[`b${n}`];
        if (data[`i${n}`]) {
            out[n] = { ...data[`i${n}`], headPrs: ((data[`h${n}`] || {}).nodes || []).filter(Boolean), branchAt: (branch && branch.target && branch.target.committedDate) || null };
        }
    }
    return out;
}

/** 外の人の文があった、ほかの Issue・PR の書いた人と時刻を読む（文は読まない・#6032） */
async function getHostOthers(repo, numbers, token, deps = {}) {
    return Object.values(await readFoundNumbers(hostOtherQuery(repo, numbers), token, 'getHostOthers', deps)).filter(Boolean);
}

/**
 * Project の全 item を GitHub から取る（使い回しなし。{@link listItems} が使い回しを足す）。
 * @returns {Promise<Array<object>>}
 */
async function fetchItems(owner, number, token) {
    if (process.env.AUTOPILOT_ITEMS_READS !== 'graphql') return hideOutsideTitles(await listItemsRest(owner, number, token), token);
    const out = await gh(['project', 'item-list', String(number), '--owner', owner, '--format', 'json', '--limit', '1000'], { token, caller: 'listItems' });
    const items = JSON.parse(out).items || [];
    return items
        .filter((i) => i.content && typeof i.content.number === 'number')
        .map(normalizeProjectItem);
}

// listItems の使い回し（#2705）。キーは `owner/number`。tick・inject・delegate・ボードの取り直し・findItemId が
// 続けて来ても、直近に取った一覧（既定 60 秒）を使い、取りに行っている最中なら結果を分け合う。
// daemon が Project を書いたら（setField・addIssue・editLabels）覚えを捨てる。値は { at, items, inflight }
const itemsMemo = new Map();
let itemsMemoEpoch = 0;

/**
 * 覚えを捨てる。取りに行っている最中の結果も、書き込みより前のものなので覚えに入れない（世代の数で見分ける）。
 * @param {Map} [memo] テスト用（既定は project.js の覚え）
 */
function invalidateItemsMemo(memo = itemsMemo) {
    itemsMemoEpoch++;
    for (const [key, cur] of memo) {
        if (cur.inflight) memo.set(key, { inflight: cur.inflight });
        else memo.delete(key);
    }
}

const copyItems = (items) => items.map((i) => ({ ...i, labels: [...(i.labels || [])], assignees: [...(i.assignees || [])] }));

/**
 * {@link listItems} の中身（テスト用に取り出し・時計と取得を差し替えられる）。
 * @param {string} owner
 * @param {number} number
 * @param {string} token
 * @param {{force?:boolean}} opts
 * @param {{fetch?:Function, now?:Function, memo?:Map, ttlMs?:number}} [deps]
 * @returns {Promise<Array<object>>}
 */
async function listItemsMemoized(owner, number, token, opts = {}, deps = {}) {
    const memo = deps.memo || itemsMemo;
    const now = deps.now || Date.now;
    const fetch = deps.fetch || fetchItems;
    const ttlMs = deps.ttlMs != null ? deps.ttlMs : itemsMemoTtlMs(process.env.AUTOPILOT_ITEMS_MEMO_MS);
    const key = `${owner}/${number}`;
    const cur = memo.get(key);
    const action = listItemsMemoAction({ now: now(), memo: cur, maxAgeMs: ttlMs, force: Boolean(opts.force) });
    if (action === 'join') return copyItems(await cur.inflight);
    if (action === 'reuse') return copyItems(cur.items);
    const epoch = itemsMemoEpoch;
    const inflight = fetch(owner, number, token);
    memo.set(key, { inflight });
    try {
        const items = await inflight;
        if (epoch === itemsMemoEpoch) memo.set(key, { at: now(), items });
        else memo.delete(key);
        return copyItems(items);
    } catch (e) {
        if (memo.get(key) && memo.get(key).inflight === inflight) memo.delete(key);
        throw e;
    }
}

/**
 * Project の全 item をフィールド値つきで返す（daemon のポーリング用）。
 * 既定は REST＋ETag（{@link listItemsRest}・#2698）。`AUTOPILOT_ITEMS_READS=graphql` で従来の
 * `gh project item-list`（GraphQL・1 回約 100 点）に戻せる。
 * 直近 60 秒に取った一覧は使い回す（#2705・`AUTOPILOT_ITEMS_MEMO_MS` で長さを変え、0 で使い回さない）。
 * モニターの「更新」は `{force: true}` で取り直す。
 * 正規化は {@link normalizeProjectItem}（純粋）に委譲する。
 * @returns {Array<{issue, itemId, status, aiStatus, labels, hitlLabel, kind, size, title}>}
 */
async function listItems(owner, number, token, opts = {}) {
    return listItemsMemoized(owner, number, token, opts);
}

/** Issue を project に追加して item id を返す（既にあれば既存を返す） */
async function addIssue(owner, number, repo, issueNumber, token) {
    const existing = await findItemId(owner, number, issueNumber, token);
    if (existing) return existing;
    const url = `https://github.com/${repo}/issues/${issueNumber}`;
    const out = await gh(['project', 'item-add', String(number), '--owner', owner, '--url', url, '--format', 'json'], { token, caller: 'addIssue' });
    invalidateItemsMemo();
    return JSON.parse(out).id;
}

/**
 * 1 フィールドを設定する。value=null はクリア。
 * @param {object} ctx { projectId, fields }（getFields 結果）
 */
async function setField(ctx, itemId, fieldName, value, token) {
    const f = ctx.fields[fieldName];
    if (!f) throw new Error(`unknown field: ${fieldName}`);
    const base = ['project', 'item-edit', '--id', itemId, '--project-id', ctx.projectId, '--field-id', f.id];
    // 書いたら一覧の使い回しを捨てる（#2705）。書き込みが失敗しても捨てる（どこまで書けたか分からない）
    try {
        if (value === null) {
            await gh([...base, '--clear'], { token, caller: 'setField' });
            return;
        }
        if (f.type === 'ProjectV2SingleSelectField') {
            const optId = f.options[value];
            if (!optId) throw new Error(`field ${fieldName} has no option "${value}"`);
            await gh([...base, '--single-select-option-id', optId], { token, caller: 'setField' });
        } else {
            await gh([...base, '--text', String(value)], { token, caller: 'setField' });
        }
    } finally {
        invalidateItemsMemo();
    }
}

/** 日付の欄を書く（YYYY-MM-DD）。field-list の型では文字の欄と見分けられないので、{@link setField} と分ける */
async function setDateField(ctx, itemId, fieldName, date, token) {
    const f = ctx.fields[fieldName];
    if (!f) throw new Error(`unknown field: ${fieldName}`);
    try {
        await gh(['project', 'item-edit', '--id', itemId, '--project-id', ctx.projectId, '--field-id', f.id, '--date', date], { token, caller: 'setDateField' });
    } finally {
        invalidateItemsMemo();
    }
}

/**
 * Project の項目をアーカイブする（#2706）。アーカイブした項目は一覧（REST）に出なくなり、Project の画面の
 * 「アーカイブした項目」から戻せる。書いたら一覧の使い回しを捨てる（#2705）。
 * @param {string} projectId
 * @param {string} itemId
 * @param {string} [token]
 * @param {{gh?:Function}} [deps]
 */
async function archiveItem(projectId, itemId, token, deps = {}) {
    const ghFn = deps.gh || gh;
    try {
        await ghFn(['api', 'graphql',
            '-f', 'query=mutation($p:ID!,$i:ID!){archiveProjectV2Item(input:{projectId:$p,itemId:$i}){item{id}}}',
            '-f', `p=${projectId}`, '-f', `i=${itemId}`], { token: token || await botToken(), caller: 'archiveItem' });
    } finally {
        invalidateItemsMemo();
    }
}

/**
 * Bot の設定（`~/.config/smalruby-bot/config` の `APP_SLUG`）から、目印を信じる Bot の login と数値の id を引く（#2911）。
 * `bin/bot-token --bot-email` は `<slug>[bot]\t<id>+<slug>[bot]@...` を返す（読みは phases.js の `parseBotEmailOutput`）。
 * @param {object} [deps] { execFileP }（テスト用）
 * @returns {Promise<{login:string, id:(number|null)}|null>} 読めなければ null
 */
async function botIdentity(deps = {}) {
    const exec = deps.execFileP || execFileP;
    const { stdout } = await exec(BOT_TOKEN_BIN, ['--bot-email'], { encoding: 'utf8' });
    return parseBotEmailOutput(stdout);
}

/**
 * closedByPullRequestsReferences のノード群から、projection 対象の PR を 1 つ選ぶ純粋関数（#825）。
 * GitHub が「この Issue を閉じる」と認識した PR だけが渡る前提（本文で `#N` に言及しただけの
 * 無関係 PR は含まれない）。open を最優先し、複数 open なら新しい方（番号が大きい方）を選ぶ。
 * open が無ければ null（projection 対象は open PR のみ）。
 * @param {Array<{number:number, state:string, isDraft:boolean, headRefName:string, baseRefName:string,
 *   labels:{nodes:Array<{name:string}>}}>} nodes
 * @returns {{number:number, labels:string[], isDraft:boolean, branch:string, base:string}|null}
 */
function selectClosingPr(nodes, permissions) {
    const open = (Array.isArray(nodes) ? nodes : []).filter((n) => n && n.state === 'OPEN' && isOwnPr(n, n.author, permissions));
    if (!open.length) return null;
    const pr = open.sort((a, b) => b.number - a.number)[0];
    return {
        number: pr.number,
        labels: ((pr.labels && pr.labels.nodes) || []).map((l) => l.name),
        isDraft: Boolean(pr.isDraft),
        branch: pr.headRefName,
        base: pr.baseRefName,
    };
}

/**
 * `gh pr list --json number,isDraft,headRefName,labels` の結果から PR を 1 つ選ぶ純粋関数（#831）。
 * head ブランチ検索のフォールバック用。{@link selectClosingPr} と返り値の形を揃えるが、入力の
 * labels が GraphQL の `labels.nodes` ではなく `gh pr list` の flat な `[{name}]` である点が異なる。
 * 複数あれば新しい方（番号が大きい方）を選ぶ。空/null なら null。
 * @param {Array<{number:number, isDraft:boolean, headRefName:string, baseRefName:string,
 *   labels:Array<{name:string}>}>} prs `gh pr list --json ...` の配列
 * @returns {{number:number, labels:string[], isDraft:boolean, branch:string, base:string}|null}
 */
function selectHeadPr(prs, permissions) {
    const list = (Array.isArray(prs) ? prs : []).filter((n) => n && isOwnPr(n, userFromGhJson(n.author), permissions));
    if (!list.length) return null;
    const pr = list.sort((a, b) => b.number - a.number)[0];
    return {
        number: pr.number,
        labels: (pr.labels || []).map((l) => l.name),
        isDraft: Boolean(pr.isDraft),
        branch: pr.headRefName,
        base: pr.baseRefName,
    };
}

/**
 * 自分たちの PR か（純粋関数）。だれでも、本文に `Closes #N` と書いた PR や、同じ名前の枝の PR を fork から出せるので、
 * 枝がこのリポジトリにあり、作者が信用する書き手のものだけを対象にする。
 */
function isOwnPr(pr, author, permissions) {
    return pr.isCrossRepository === false && isTrustedAuthor(author, permissions);
}

/** autopilot の head ブランチ名（env `AUTOPILOT_BRANCH_PREFIX` があれば bash 側に合わせる）。 */
function headBranchFor(issueNumber) {
    return autopilotHeadBranch(issueNumber, process.env.AUTOPILOT_BRANCH_PREFIX || undefined);
}

/**
 * Issue にひも付く open PR を返す（外の人の PR は選ばない・{@link isOwnPr}。implement が PR 本文に `Closes #N` を書く規約）。
 * 解決はまず GitHub が認識する「この Issue を閉じる PR」リンク
 * （`closedByPullRequestsReferences`、{@link hasMergedPullRequest} と同経路）を使う。
 * 旧実装は `Closes #N in:body` の全文あいまい検索で、本文が `#N` に言及しただけの無関係 PR を
 * 誤ヒットしていた（#825）。
 *
 * ただし GitHub は **PR が非デフォルト base 宛て**（EPIC サブ Issue の PR を親 epic ブランチに積む等）の
 * 場合、本文の `Closes #N` を close リンクとして登録しない（#829 と相互作用）。そこで close リンクが
 * 空のときは、autopilot の PR が必ず持つ **head ブランチ `topic/autopilot-<N>`** で base 非依存に
 * 引く（あいまい全文検索には戻さない、#831）。labels は名前配列、branch（headRefName）は DoD 引き継ぎで使う（#821）。
 * @param {string} repo `owner/name`
 * @param {number} issueNumber
 * @param {string} token
 * @param {{gh?:Function}} [deps] gh 実行を差し替え可能（テスト用）
 * @returns {{number:number, labels:string[], isDraft:boolean, branch:string}|null} 無ければ null
 */
async function findPrForIssue(repo, issueNumber, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const [owner, name] = repo.split('/');
    const query =
        'query($owner:String!,$name:String!,$num:Int!){' +
        'repository(owner:$owner,name:$name){issue(number:$num){' +
        'closedByPullRequestsReferences(first:20,includeClosedPrs:true){nodes{' +
        'number state isDraft headRefName baseRefName isCrossRepository author{__typename login ... on User{databaseId} ... on Bot{databaseId}}' +
        ' labels(first:20){nodes{name}}}}}}}';
    const out = await ghFn(
        ['api', 'graphql', '-f', `query=${query}`,
            '-F', `owner=${owner}`, '-F', `name=${name}`, '-F', `num=${issueNumber}`],
        { token, caller: 'findPrForIssue' },
    );
    const issue = JSON.parse(out)?.data?.repository?.issue;
    const nodes = (issue && issue.closedByPullRequestsReferences && issue.closedByPullRequestsReferences.nodes) || [];
    const permissionsOf = (users) => (deps.resolvePermissions || resolvePermissions)(repo, users, token, { ...deps, strict: true });
    const viaLink = selectClosingPr(nodes, await permissionsOf(nodes.map((n) => n && n.author)));
    if (viaLink) return viaLink;
    // close リンクが無い（非デフォルト base 宛て PR 等）→ head ブランチで base 非依存に解決（#831）
    const listOut = await ghFn(
        ['pr', 'list', '--repo', repo, '--head', headBranchFor(issueNumber), '--state', 'open',
            '--json', 'number,isDraft,headRefName,baseRefName,labels,isCrossRepository,author', '--limit', '10'],
        { token, caller: 'findPrForIssue' },
    );
    const prs = JSON.parse(listOut);
    return selectHeadPr(prs, await permissionsOf((prs || []).map((n) => userFromGhJson(n.author))));
}

/**
 * 人間ゲート item の付帯情報（HITL 解除シグナル + PR 番号）を集める。phaseForItem の ctx として
 * 渡す。Review/DoD だけでなく Blocked や Discussing（PR が無い場合あり）にも使う。
 *
 * 解除シグナルは OR セマンティクス（contract §7・#813 でラベル一本化）: Issue の `🙋 HITL`
 * ラベル / PR の `🙋 HITL` ラベルのいずれか1つでも除去なら解除。コメントやレビューは
 * 解除シグナルにしない（人間が気軽にコメントできるように）ので、発言やレビュー状態は取らない。
 * @param {string} repo
 * @param {number} issueNumber
 * @param {string} token
 * @returns {{hitlSignals:object, pr:number|null}}
 */
async function getGateContext(repo, issueNumber, token) {
    const pr = await findPrForIssue(repo, issueNumber, token);
    const issueLabels = await getIssueLabels(repo, issueNumber, token);
    if (!pr) {
        return { hitlSignals: { issueLabel: issueLabels.includes(HITL_LABEL) }, pr: null };
    }
    return {
        hitlSignals: {
            issueLabel: issueLabels.includes(HITL_LABEL),
            prLabel: (pr.labels || []).includes(HITL_LABEL),
        },
        pr: pr.number,
        // EPIC の流れ（topic 宛ての PR は daemon が自動マージ・#2385）の判定に使う
        prBase: pr.base || null,
    };
}

/**
 * PR の落ちた CI をまとめて worktree の tmp/ に書く（#4258）。落ちたものが無ければ null（古いファイルは消す）。
 * address-review の worker に `AUTOPILOT_CI_FAILURES_FILE` で渡す。集め方と形は `ci-failures-io.js` / `ci-failures.js`。
 * @param {string} repo
 * @param {number} prNumber
 * @param {string} cwd worktree
 * @param {number} issue
 * @param {string} [token] 読み取りのトークン
 * @returns {Promise<string|null>}
 */
async function deliverCiFailures(repo, prNumber, cwd, issue, token) {
    const ghJson = async (args, caller) => JSON.parse((await gh(args, { token, caller })) || 'null');
    return ciFailuresIo.deliverCiFailures(repo, prNumber, cwd, issue, { ghJson, fs });
}

/**
 * PR の現在の面状態（Draft かどうか + ラベル名配列）を返す。投影の差分計算に使う。
 * @returns {{isDraft:boolean, labels:string[], headSha:(string|null), merged:boolean, closed:boolean, mergedAt:(string|null)}}
 */
async function getPrInfo(repo, prNumber, token) {
    // REST（1 呼び出し = 1 リクエスト）。gh pr view は GraphQL 予算を使うため使わない。
    const out = await gh(['api', `repos/${repo}/pulls/${prNumber}`], { token, caller: 'getPrInfo' });
    const j = JSON.parse(out);
    return { isDraft: Boolean(j.draft), labels: (j.labels || []).map((l) => l.name), headSha: (j.head && j.head.sha) || null, merged: Boolean(j.merged),
        // マージせずに閉じた PR と、マージした時刻（小さな PR の画面の確認・#6119）
        closed: j.state === 'closed', mergedAt: j.merged_at || null };
}

/**
 * Issue のメタ情報（body / labels / state）を **REST 1 回**で返す。
 * gh issue view（GraphQL）を body 用・labels 用に 2 回呼ぶより安い。
 * @returns {Promise<{body: string, labels: string[], state: string}>}
 */
async function getIssueMeta(repo, issueNumber, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const out = await ghFn(['api', `repos/${repo}/issues/${issueNumber}`], { token, caller: 'getIssueMeta' });
    const j = JSON.parse(out);
    return {
        body: j.body || '',
        labels: (j.labels || []).map((l) => (typeof l === 'string' ? l : l.name)),
        state: (j.state || '').toUpperCase(),
        // 担当（follow-up の取りこみ・#3785。同じ応答にあるので追加の API なし）
        assignees: (j.assignees || []).map((a) => (a && a.login) || '').filter(Boolean),
        // 親 Issue（sub-issue の親 EPIC）。REST の parent_issue_url から番号だけ取る（追加の API なし）
        parent: parentIssueNumber(j.parent_issue_url),
        // 子の数（話したことを EPIC の本文に足してよいか・#6135）
        ...(j.sub_issues_summary ? { subTotal: j.sub_issues_summary.total || 0 } : {}),
        // 作った時刻（定期のタスクの、最初の予定の起点・#4644）
        ...(j.created_at ? { createdAt: j.created_at } : {}),
    };
}

/**
 * Issue を書いた人と、本文の編集者を読む（GraphQL 1 回・#2901）。daemon が作業を始める直前にだけ呼ぶ
 * （外部の人の Issue・外部の人が本文を書きかえた Issue で作業しないため）。編集は新しい 20 件まで
 * （いまの本文を最後に書いた人が分かればよい）。`userContentEdits` は新しい順に並ぶので `first` で取る
 * （`last` だと編集が 20 件を超えた Issue で古い 20 件を読み、最後の編集者を見落とす）。判断は phases.js の `issueTrustPlan`。
 * @param {string} repo `owner/name`
 * @param {number} issueNumber
 * @param {string} token 読み取りのトークン
 * @param {{gh?:Function}} [deps] テスト用
 * @returns {Promise<{author:(object|null), edits:Array}|null>} Issue が無ければ null
 */
async function getIssueAuthorship(repo, issueNumber, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const [owner, name] = String(repo).split('/');
    const n = Number(issueNumber);
    if (!Number.isInteger(n) || n <= 0) throw new Error(`invalid issue number: ${issueNumber}`);
    const actor = '__typename login ... on User{ databaseId } ... on Bot{ databaseId }';
    const query = `query($owner:String!,$name:String!){repository(owner:$owner,name:$name){issue(number:${n}){`
        + `author{ ${actor} } userContentEdits(first:20){ nodes{ editedAt editor{ ${actor} } } } }}}`;
    const out = await ghFn(['api', 'graphql', '-f', `query=${query}`, '-f', `owner=${owner}`, '-f', `name=${name}`],
        { token, caller: 'getIssueAuthorship' });
    const res = JSON.parse(out);
    const node = res && res.data && res.data.repository ? res.data.repository.issue : null;
    return normalizeIssueAuthorship(node || null);
}

/**
 * REST の `parent_issue_url`（…/issues/<N>）から親 Issue の番号を取り出す（純粋）。
 * @param {string|null|undefined} url
 * @returns {number|null}
 */
function parentIssueNumber(url) {
    const m = /\/issues\/(\d+)$/.exec(url || '');
    return m ? Number(m[1]) : null;
}

/**
 * Issue の現在のラベル名配列を返す（REST）。
 * @returns {string[]}
 */
async function getIssueLabels(repo, issueNumber, token) {
    return (await getIssueMeta(repo, issueNumber, token)).labels;
}

/**
 * Issue の本文（Markdown）を返す（REST）。DoD 引き継ぎ・ディレクティブ抽出に使う。
 * @returns {string}
 */
async function getIssueBody(repo, issueNumber, token) {
    return (await getIssueMeta(repo, issueNumber, token)).body;
}

/**
 * Issue または PR のラベルを編集する（add/remove の差分。空なら何もしない）。
 * @param {string} type 'issue' | 'pr'
 * @param {{add?:string[], remove?:string[]}} diff
 */
async function editLabels(repo, number, type, diff, token) {
    const add = diff.add || [];
    const remove = diff.remove || [];
    if (!add.length && !remove.length) return;
    const args = [type, 'edit', String(number), '--repo', repo];
    for (const l of add) args.push('--add-label', l);
    for (const l of remove) args.push('--remove-label', l);
    try {
        await gh(args, { token, caller: 'editLabels' });
    } finally {
        invalidateItemsMemo(); // 一覧の labels が変わる（#2705）
    }
}

/**
 * PR の Draft/Ready を切り替える。'ready' → レビュー受付、'draft' → Draft へ戻す。
 * @param {'ready'|'draft'} action
 */
async function setPrDraft(repo, prNumber, action, token) {
    const args = ['pr', 'ready', String(prNumber), '--repo', repo];
    if (action === 'draft') args.push('--undo');
    await gh(args, { token, caller: 'setPrDraft' });
}

/**
 * Issue/PR の全コメントを {id, body} の配列で取得する。
 * body は改行を含むため @base64 で 1 行にエンコードして取り出し、JS 側でデコードする
 * （`--paginate` + `--jq` でページ跨ぎの改行混入を避ける）。
 * @param {string} repo `owner/name`
 * @param {number} number Issue/PR 番号
 * @param {string} token
 * @param {{gh?:Function, resolvePermissions?:Function, log?:Function}} [deps] テスト用
 * @returns {Array<{id: string, body: string, user: ({login:string, type:(string|null), id?:number}|null)}>}
 *   信用する書き手のものだけ（{@link screenComments}・#2900）
 */
async function listIssueComments(repo, number, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const out = String(await ghFn(
        ['api', '--paginate', `repos/${repo}/issues/${number}/comments`,
            '--jq', '.[] | "\\(.id)\\t\\(.user.login // "")\\t\\(.user.type // "")\\t\\(.body | @base64)\\t\\(.user.id // "")\\t\\(.created_at // "")"'],
        { token, caller: 'listIssueComments' },
    )).trim();
    if (!out) return [];
    const comments = out.split('\n').filter(Boolean).map((line) => {
        const [id, login, type, b64, userId, createdAt] = line.split('\t');
        // 書いた人の数値の id も残す（Bot のなりすましを id でも防ぐ・isAutopilotBot）
        const user = login ? { login, type: type || null, ...(/^\d+$/.test(userId || '') ? { id: Number(userId) } : {}) } : null;
        return {
            id,
            body: Buffer.from(b64 || '', 'base64').toString('utf8'),
            user,
            // 作った時刻（数え直しの印と 🙋 を外した時刻を比べる・#2725）
            ...(createdAt ? { createdAt } : {}),
        };
    });
    // 信用する書き手（autopilot の Bot・書きこみの権限がある人）のものだけを返す（#2900）。
    // 目印は Bot のものだけを信じるので、ここを通ったものを読む関数は書いた人を気にしなくてよい
    const permissions = await (deps.resolvePermissions || resolvePermissions)(repo, comments.map((c) => c.user), token, deps);
    const { kept, dropped } = screenComments(comments, permissions);
    const line = untrustedLogLine(`#${number} comments`, dropped);
    if (line) (deps.log || trustLog)(line);
    return kept;
}

/**
 * 権限の覚え（#2900）。loginKey → { permission, at }。daemon のメモリにだけ持つ（再起動で取り直す）。
 * 同じ人に何度も問わない（`.claude/rules/autopilot/github-api.md`）。
 */
const permissionCache = new Map();

/** 捨てた書きこみを daemon のログに出す先（daemon が {@link setTrustLog} で自分の log を渡す） */
let trustLog = (m) => process.stderr.write(`[autopilot-daemon] ${m}\n`);

/** 捨てた書きこみのログの出し先を決める（daemon の log・#2900） */
function setTrustLog(fn) {
    if (typeof fn === 'function') trustLog = fn;
}

/** GitHub の login の形（英数字とハイフン）。それ以外は問い合わせない（URL に入れるため） */
const LOGIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

/**
 * 1 人のリポジトリの権限を引く（REST `collaborators/{login}/permission`・#2900）。
 * 渡されたトークンによらず **Bot のトークン**で引く（#4624）。コンテナの読み取りのトークンは公開リポジトリを読むだけの
 * PAT で、この API は 403 になるため。Bot のトークンが取れなければ渡されたトークンで引く。
 * 404（協力者でない）は「権限が無い」と分かったもの、ほかの失敗（403・5xx・通信）は分からない（`transient`）として返す。
 * @returns {Promise<{permission:(string|null), transient:boolean}>}
 */
async function fetchRepoPermission(repo, login, token, deps = {}) {
    if (!LOGIN_RE.test(String(login || ''))) return { permission: null, transient: false };
    const ghFn = deps.gh || gh;
    const bot = await (deps.botToken || botToken)().catch(() => null);
    try {
        const out = await ghFn(['api', `repos/${repo}/collaborators/${login}/permission`, '--jq', '.permission'],
            { token: bot || token, caller: 'getRepoPermission' });
        const p = String(out || '').trim().toLowerCase();
        return { permission: p || null, transient: false };
    } catch (e) {
        // 協力者でない人は 404 になる。権限が無いとみなす（信用しない）
        const text = `${(e && e.message) || ''} ${(e && e.stderr) || ''}`;
        return { permission: null, transient: !/HTTP 404|Not Found/i.test(text) };
    }
}

/**
 * 1 人のリポジトリの権限（#2900）。`admin` / `maintain` / `write` / `triage` / `read` / `none` のどれか。
 * 取れなければ null（信用しない側）。Bot のトークンで引く（{@link fetchRepoPermission}・#4624）。
 */
async function getRepoPermission(repo, login, token, deps = {}) {
    return (await fetchRepoPermission(repo, login, token, deps)).permission;
}

/**
 * 書いた人たちの権限を、覚えを使って引く（#2900）。判断は phases.js（`permissionLoginsFor` /
 * `permissionCachePlan`）、ここは問い合わせと覚えだけ。
 * 一時の失敗（403・5xx・通信）は覚えない。覚えると、人間を「信用しない」まま 5 分読み捨てる（#4624）。
 * @param {string} repo
 * @param {Array<{login?:string}|null>} users
 * @param {string} token 呼び出し元のトークン（問い合わせは Bot で行う・{@link fetchRepoPermission}）
 * @param {{gh?:Function, now?:Function, cache?:Map, botToken?:Function, strict?:boolean}} [deps] strict は、一時の失敗で throw する
 * @returns {Promise<Object<string,(string|null)>>} login → 権限
 */
async function resolvePermissions(repo, users, token, deps = {}) {
    const cache = deps.cache || permissionCache;
    const now = (deps.now || Date.now)();
    const { known, fetch } = permissionCachePlan(permissionLoginsFor(users), cache, now);
    for (const login of fetch) {
        const { permission, transient } = await fetchRepoPermission(repo, login, token, deps);
        if (transient && deps.strict) throw new Error(`${login} の権限を確かめられない（一時の失敗）`);
        if (!transient) cache.set(loginKey(login), { permission, at: now });
        known[login] = permission;
    }
    return known;
}

/**
 * 1 つの Issue・PR の会話に、外の人の文があるか（outside-text-io.js の checkThread）。確かめられなければ throw する。
 * @returns {Promise<object[]>} 外の人の文。無ければ空
 */
async function findOutsideText(repo, number, token, deps = {}) {
    const permissions = deps.resolvePermissions || ((r, users, t, opts) => resolvePermissions(r, users, t, { ...deps, ...opts }));
    return checkThread(repo, number, token, { gh: deps.gh || gh, resolvePermissions: permissions });
}

/** AI Status を空にする（ホストに渡した Issue を、止まった worker と見て起こし直さないため） */
async function clearAiStatus(cfg, item, token) {
    const itemId = item.itemId || await findItemId(cfg.owner, cfg.project, item.issue, token);
    await setField({ projectId: cfg.projectId, fields: cfg.fields }, itemId, 'AI Status', null, token);
}

/** ラベルが無ければ作り、Issue に付ける */
async function addLabelEnsured(repo, number, label, color, description, token) {
    await gh(['label', 'create', label, '--repo', repo, '--color', color, '--description', description, '--force'], { token, caller: 'addLabelEnsured' });
    await editLabels(repo, number, 'issue', { add: [label] }, token);
}

/**
 * sticky ステータスコメントを upsert する（マーカー付きの 1 コメントを編集し続ける）。
 * 正準・旧いずれのマーカーを含む既存コメントも吸収して in-place 更新する（#809）。
 * 複数見つかった場合は先頭を残して PATCH し、残りは DELETE して 1 つに集約する。
 * いずれも無ければ新規 POST。PR/Issue 共通の issues コメント API を使う。
 */
async function upsertStickyComment(repo, number, body, token, deps = {}) {
    await upsertMarkedComment(repo, number, STICKY_MARKERS, body, token, deps);
}

/**
 * 任意マーカーの 1 コメントを upsert する（汎用版）。対応 PR リンク sticky（PR_LINK_MARKER）等、
 * sticky ステータス以外のマーカー付き管理コメントに使う。重複は先頭に集約する。
 * @param {string} repo `owner/name`
 * @param {number} number Issue/PR 番号
 * @param {string[]} markers 識別マーカー（いずれかを含む既存コメントを更新対象にする）
 * @param {string} body 新しい本文（マーカーを含めること）
 */
async function upsertMarkedComment(repo, number, markers, body, token, deps = {}) {
    // 読み取り（コメント一覧）は readToken 側の予算、書き込み（POST/PATCH/DELETE）は token（Bot）
    const comments = await listIssueComments(repo, number, deps.readToken || token);
    const plan = stickyUpsertPlan(selectMarkedComments(comments, markers), body);
    await applyUpsertPlan(repo, number, plan, body, token);
}

/**
 * upsert 計画（{@link stickyUpsertPlan}）を実行する。内容が同一（action='skip'）なら
 * PATCH を発行しない（書き込み予算の節約）。重複は従来どおり DELETE で集約する。
 */
async function applyUpsertPlan(repo, number, plan, body, token) {
    if (plan.action === 'post') {
        await gh(['api', '--method', 'POST', `repos/${repo}/issues/${number}/comments`, '-f', `body=${body}`], { token, caller: 'applyUpsertPlan' });
    } else if (plan.action === 'patch') {
        await gh(['api', '--method', 'PATCH', `repos/${repo}/issues/comments/${plan.keepId}`, '-f', `body=${body}`], { token, caller: 'applyUpsertPlan' });
    }
    for (const dup of plan.deleteIds) {
        await gh(['api', '--method', 'DELETE', `repos/${repo}/issues/comments/${dup}`], { token, caller: 'applyUpsertPlan' });
    }
}

/**
 * 1 つの Issue のコメントを 1 回だけ読み、渡された計画関数の結果（{body, action, keepId, deleteIds} の
 * 配列）を書く。モニターで答えたときの質問ごとの答えのコメントのように、同じ Issue に複数の
 * マーカー付きコメントを書くとき、質問の数だけコメント一覧を読み直さないため。
 * 計画（何を書く・書かない）は呼ぶ側が phases.js の純粋関数で作る（ここは書くだけ）。
 * @param {string} repo `owner/name`
 * @param {number} number Issue 番号
 * @param {function} planFn (comments) => Array<{body, action, keepId, deleteIds}>
 * @param {string} token 書き込み（Bot）
 * @param {object} [deps] { readToken, listIssueComments, applyUpsertPlan }（テスト用）
 * @returns {Promise<Array<{action:string}>>} 実行した計画
 */
async function applyCommentPlans(repo, number, planFn, token, deps = {}) {
    const list = deps.listIssueComments || listIssueComments;
    const apply = deps.applyUpsertPlan || applyUpsertPlan;
    const comments = await list(repo, number, deps.readToken || token);
    const plans = planFn(comments) || [];
    for (const p of plans) await apply(repo, number, p, p.body, token);
    return plans;
}

/**
 * Issue を作って番号を返す（Bot で書く・#3355）。daemon が人間待ちの Issue を出すときに使う。
 * @param {string} repo `owner/name`
 * @param {{title: string, body: string, labels?: string[], assignees?: string[]}} issue
 * @param {string} token Bot のトークン
 * @param {{gh?: Function}} [deps]
 * @returns {Promise<number>}
 */
async function createIssue(repo, issue, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const args = ['api', '--method', 'POST', `repos/${repo}/issues`, '-f', `title=${issue.title}`, '-f', `body=${issue.body}`];
    for (const l of issue.labels || []) args.push('-f', `labels[]=${l}`);
    for (const a of issue.assignees || []) args.push('-f', `assignees[]=${a}`);
    const out = await ghFn(args, { token, caller: 'createIssue' });
    return JSON.parse(out).number;
}

/**
 * 開いた Issue のうち、ラベルと担当で絞ったものの番号・本文の 1 行目・書いた人を返す（読み取り・#3355）。
 * daemon の記録が無いときに、前に作った人間待ちの Issue を探して二重に作らないために使う。
 * PR は除く。本文は 1 行目（目印）だけを残す。
 * @param {string} repo `owner/name`
 * @param {{label: string, assignee?: string}} q
 * @param {string} token
 * @param {{gh?: Function}} [deps]
 * @returns {Promise<{number: number, title: string, firstLine: string, user: object}[]>}
 */
async function listOpenIssuesByLabel(repo, q, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const params = ['state=open', `labels=${encodeURIComponent(q.label)}`, 'per_page=100'];
    if (q.assignee) params.push(`assignee=${encodeURIComponent(q.assignee)}`);
    const out = await ghFn(
        ['api', `repos/${repo}/issues?${params.join('&')}`,
            '--jq', '.[] | select(.pull_request | not) | {number, title, firstLine: ((.body // "") | split("\\n")[0]), '
                + 'user: {login: .user.login, type: .user.type, id: .user.id}} | tojson'],
        { token, caller: 'listOpenIssuesByLabel' },
    );
    return String(out || '').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

/**
 * 本文に文字列を含む、`🤖 autopilot` の付いた開いた Issue を、検索の API で 1 回だけ探す（読み取り・#4287）。
 * 確かめ直す日（`autopilot-recheck:`）を書いた Issue を、Icebox / Backlog の Issue の本文を 1 件ずつ読まずに見つけるため。
 * 広い問い合わせはラベルで絞る（`.claude/rules/autopilot/github-api.md` の 3。非終端の項目には label healing が付ける）。
 * 検索は語で当たるので、呼び出し側が本文を読み直して確かめる（ここでは絞らない）。PR は除く。100 件まで。
 * @param {string} repo `owner/name`
 * @param {string} text 本文に含む文字列
 * @param {string} token 読み取りのトークン
 * @param {{gh?: Function}} [deps]
 * @returns {Promise<{number: number, title: string, body: string}[]>}
 */
async function searchOpenIssuesByText(repo, text, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const q = `repo:${repo} is:issue is:open label:"${AUTOPILOT_LABEL}" in:body "${String(text).replace(/"/g, '')}"`;
    const out = await ghFn(
        ['api', '--method', 'GET', 'search/issues', '-f', `q=${q}`, '-f', 'per_page=100',
            '--jq', '.items[] | select(.pull_request | not) | {number, title, body: (.body // "")} | tojson'],
        // search は別枠の上限（30 回/分）。上限に当たっても読み取りのトークン全体を「使い切り」にしない（#4284 と同じ）
        { token, caller: 'searchOpenIssuesByText', exactToken: true },
    );
    return String(out || '').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

/**
 * 題に句を含む Issue を、開いた・閉じたの両方から search API で探す（読み取り・#4244）。
 * ラベルに頼らないので、🙋 を外した・閉じた Issue も見つかる。新しいものから最大 50 件。PR は除き、本文は 1 行目
 * （目印）だけを残す。search の索引は作ってからしばらく遅れるので、作ったばかりの Issue は
 * {@link listOpenIssuesByLabel} と合わせて探す。句は言葉で当たるので、呼ぶ側で題か目印の完全一致で絞る。
 * @param {string} repo `owner/name`
 * @param {string} phrase 題に入る句（`"` を含めない）
 * @param {string} token
 * @param {{gh?: Function}} [deps]
 * @returns {Promise<{number: number, title: string, state: string, firstLine: string, user: object}[]>}
 */
async function searchIssuesByTitle(repo, phrase, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const q = `repo:${repo} is:issue in:title "${String(phrase).replace(/"/g, '')}"`;
    const out = await ghFn(
        ['api', '-X', 'GET', 'search/issues', '-f', `q=${q}`, '-f', 'sort=created', '-f', 'order=desc', '-f', 'per_page=50',
            '--jq', '.items[] | select(.pull_request | not) | {number, title, state, '
                + 'firstLine: ((.body // "") | split("\\n")[0]), user: {login: .user.login, type: .user.type, id: .user.id}} | tojson'],
        // search は別枠の上限（30 回/分）。ここで上限に当たっても、読み取りのトークン全体を「使い切り」と覚えて
        // 1 時間 Bot へ切りかえないよう、渡したトークンだけで流す（落ちたら呼ぶ側が開いた一覧だけで探す）
        { token, caller: 'searchIssuesByTitle', exactToken: true },
    );
    return String(out || '').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

/**
 * Issue にプレーンなコメントを投稿する（bot 名義）。
 * daemon が run 失敗で Blocked にするとき「何が起きたか・人間は何をすべきか」を残すのに使う
 * （#816。コメント無しで 🙋 だけ付くと人間が状況を把握できない）。
 * @param {string} repo `owner/name`
 * @param {number} number Issue 番号
 * @param {string} body コメント本文
 */
async function postIssueComment(repo, number, body, token) {
    await gh(['api', '--method', 'POST', `repos/${repo}/issues/${number}/comments`, '-f', `body=${body}`], { token, caller: 'postIssueComment' });
}

/**
 * 指定 Issue に紐付く PR の中に merge 済みのものがあるか。
 * まず GitHub の "Development" リンク（PR 本文の `Closes #<issue>` など）を
 * `closedByPullRequestsReferences` で辿る。autopilot は自動 merge しないので、
 * これは人間の手動 merge を検知するための読み取り。
 *
 * close リンクは **非デフォルト base 宛て PR**（epic ブランチに積んだサブ Issue 等）を拾えない
 * （#829 と相互作用）。そのため close リンクに open の PR が無ければ、head ブランチ
 * `topic/autopilot-<N>` の PR も見る（base 非依存・#831）。「topic merge = close」運用を
 * epic ブランチへの merge でも効かせるため。同じブランチで PR を分けて出す Issue では、open の PR が
 * あればマージ済みとみなさない（判定は phases.js の {@link hasMergedHeadPr}・#2498）。
 * @param {string} repo `owner/name`
 * @param {number} issueNumber
 * @param {string} token
 * @param {{gh?:Function}} [deps] gh 実行を差し替え可能（テスト用）
 * @returns {Promise<boolean>} merge 済み PR が 1 つでもあれば true。マージのあとで人間が開き直していれば false（#6190）
 */
async function hasMergedPullRequest(repo, issueNumber, token, deps = {}) {
    const facts = await getMergeFacts(repo, issueNumber, token, deps);
    return facts.merged && !facts.reopened;
}

/**
 * {@link hasMergedPullRequest} の材料と、Issue のいまの様子（#6190）。マージのあとで人間が開き直した Issue は `reopened` が
 * true（もう閉じない）。開き直したあとにマージしたものは、いつもどおり片づける。
 * @param {string} repo `owner/name`
 * @param {number} issueNumber
 * @param {string} token
 * @param {{gh?:Function}} [deps] gh 実行を差し替え可能（テスト用）
 * @returns {Promise<{state:(string|null), merged:boolean, reopened:boolean}>}
 */
async function getMergeFacts(repo, issueNumber, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const [owner, name] = repo.split('/');
    const query =
        'query($owner:String!,$name:String!,$num:Int!){' +
        'repository(owner:$owner,name:$name){issue(number:$num){state ' +
        'timelineItems(last:1,itemTypes:[REOPENED_EVENT]){nodes{... on ReopenedEvent{createdAt}}} ' +
        'closedByPullRequestsReferences(first:20,includeClosedPrs:true){nodes{number merged state mergedAt}}}}}';
    const out = await ghFn(
        ['api', 'graphql', '-f', `query=${query}`, '-F', `owner=${owner}`, '-F', `name=${name}`, '-F', `num=${issueNumber}`],
        { token, caller: 'hasMergedPullRequest' },
    );
    const issue = JSON.parse(out)?.data?.repository?.issue;
    const state = (issue && issue.state) || null;
    const nodes = ((issue && issue.closedByPullRequestsReferences && issue.closedByPullRequestsReferences.nodes) || []).filter(Boolean);
    // open の PR が close リンクにある → それが今の PR。前のマージ済み PR があってもまだ（#2498）
    if (nodes.some((n) => n.state === 'OPEN')) return { state, merged: false, reopened: false };
    // head ブランチで非デフォルト base への merge を検知する（#831）。close リンクにマージ済みが
    // あっても、今の PR が close キーワード無しで同じブランチに開いていることがあるので、ここで
    // open も見る。全状態を 1 回で取る（#2498・read を増やさない）
    const listOut = await ghFn(
        ['pr', 'list', '--repo', repo, '--head', headBranchFor(issueNumber), '--state', 'all',
            '--json', 'number,state,mergedAt', '--limit', '20'],
        { token, caller: 'hasMergedPullRequest' },
    );
    const headPrs = JSON.parse(listOut);
    const prs = [...nodes, ...(Array.isArray(headPrs) ? headPrs : [])];
    const lastMerge = Math.max(0, ...prs.map((p) => Date.parse(p.mergedAt || '') || 0));
    const reopenedAt = Date.parse(issue?.timelineItems?.nodes?.[0]?.createdAt || '') || 0;
    return {
        state, merged: hasMergedHeadPr(prs), reopened: state !== 'CLOSED' && lastMerge > 0 && reopenedAt > lastMerge,
    };
}

/**
 * GitHub で closed な issue 番号の集合を返す（#843）。`gh project item-list` の content には
 * open/closed の state が無いため、Project とは別に issue 一覧から closed を引く。
 * @param {string} repo `owner/name`
 * @param {string} token
 * @param {{gh?:Function}} [deps] gh 実行を差し替え可能（テスト用）
 * @returns {Set<number>} closed な issue 番号の集合
 */
async function listClosedIssueNumbers(repo, token, deps = {}) {
    // フォールバック用（定常経路は getIssueStates の非終端バッチ確認）。
    // REST + **🤖 autopilot ラベル限定**で問い合わせ量を絞る。REST の /issues は PR も
    // 返すため pull_request を持つものは除外する。
    const ghFn = deps.gh || gh;
    const label = encodeURIComponent(AUTOPILOT_LABEL);
    const out = await ghFn(
        ['api', '--paginate', `repos/${repo}/issues?state=closed&labels=${label}&per_page=100`,
            '--jq', '.[] | select(.pull_request | not) | .number'],
        { token, caller: 'listClosedIssueNumbers' },
    );
    return new Set(out.trim().split('\n').filter(Boolean).map(Number));
}

/**
 * 指定 issue 番号群の open/closed 状態を **バッチ GraphQL（alias）** で一括確認する。
 * closed 整合（#843）のための定常経路: リポジトリ全体の closed 一覧（最大 1000 件 ×
 * 毎 tick）を取得する代わりに、**Project 上の非終端 item + autopilot-after 依存先 +
 * モニターの答えの置き場にあって Project に無い Issue だけ**を確認する（問い合わせ対象の限定）。
 * 存在しない番号は結果に含まれない。
 * @param {string} repo `owner/name`
 * @param {number[]} issueNumbers
 * @param {string} token
 * @param {{gh?:Function}} [deps]
 * @returns {Promise<object>} issue 番号 → 'OPEN' | 'CLOSED'
 */
async function getIssueStates(repo, issueNumbers, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const [owner, name] = repo.split('/');
    const out = {};
    const nums = [...new Set(issueNumbers)].filter((n) => Number.isInteger(n));
    for (let i = 0; i < nums.length; i += 100) {
        const chunk = nums.slice(i, i + 100);
        const fields = chunk.map((n) => `i${n}: issue(number:${n}){ number state }`).join(' ');
        const query = `query{repository(owner:"${owner}",name:"${name}"){ ${fields} }}`;
        let raw;
        try {
            raw = await ghFn(['api', 'graphql', '-f', `query=${query}`], { token, caller: 'getIssueStates' });
        } catch (e) {
            // gh api graphql は alias の 1 つが NOT_FOUND（autopilot-after の番号 typo 等）でも
            // exit 1 になるが、**partial data は stdout に残る**。ここで捨てると typo 1 件で
            // closed 整合が丸ごと止まるため、partial data を採用する（見つからない番号は
            // 結果から欠落 = 呼び出し側で保守的に「未完了」扱いになる）。
            raw = (e.stdout || '').toString();
            if (!raw.trim().startsWith('{')) throw e;
        }
        let res;
        try {
            res = JSON.parse(raw.trim().split('\n')[0]);
        } catch {
            res = JSON.parse(raw);
        }
        const repoData = (res.data && res.data.repository) || {};
        for (const n of chunk) {
            const node = repoData[`i${n}`];
            if (node && node.state) out[n] = node.state;
        }
    }
    return out;
}

/**
 * Issue を close する（#843・冪等）。非デフォルト base 宛て PR では GitHub の `Closes #N` 自動 close が
 * 効かないため、merge-progression が leaf を Close へ前進させたとき GitHub issue も明示的に閉じる。
 * 既に closed なら `gh issue close` は no-op で成功する（冪等）。
 * @param {string} repo `owner/name`
 * @param {number} issueNumber
 * @param {string} token
 * @param {{gh?:Function}} [deps] gh 実行を差し替え可能（テスト用）
 */
async function closeIssue(repo, issueNumber, token, deps = {}) {
    const ghFn = deps.gh || gh;
    await ghFn(['issue', 'close', String(issueNumber), '--repo', repo], { token, caller: 'closeIssue' });
}

/** 板の PR に足す、CI の様子の欄。時刻と workflow 名は、同じ check の古い run を外すのに使う（epic-flow.js の latestChecks） */
const CI_FIELDS = ' commits(last:1){nodes{commit{statusCheckRollup{contexts(first:100){nodes{__typename '
    + '... on CheckRun{name status conclusion startedAt completedAt checkSuite{workflowRun{workflow{name}}}} ... on StatusContext{context state createdAt}}}}}}}';

/**
 * CI の様子（#6175）。決め方は、マージの確かめと同じ（epic-flow.js の ciStateFromRollup）。
 * @param {object[]|null|undefined} rollup statusCheckRollup。無ければ読めなかったとみなす
 * @returns {{ci:('success'|'failure'|'pending'|'none'|null), ciOpen:boolean}} ciOpen は、落ちたものがあるが、まだ流れているものもあるか
 */
function ciOf(rollup) {
    if (!Array.isArray(rollup)) return { ci: null, ciOpen: false };
    const ci = ciStateFromRollup(rollup);
    return { ci, ciOpen: ci === 'failure' && hasUnfinishedChecks(rollup) };
}

/** GraphQL の PR から CI の様子を出す。commit に CI がまだ 1 つも無ければ none、欄が無い・伏せられた（読めない）なら null */
function rollupCi(node) {
    if (node && node.ciUnread) return ciOf(null);
    const commit = (((node || {}).commits || {}).nodes || []).filter(Boolean)[0];
    if (!commit || !commit.commit || commit.commit.statusCheckRollup === undefined) return ciOf(null);
    const rollup = commit.commit.statusCheckRollup;
    return ciOf(rollup ? ((rollup.contexts || {}).nodes || []).filter(Boolean).map(flattenCheckSuite) : []);
}

/**
 * CI の欄だけを読めなかった応答（GraphQL の errors があると gh は失敗で終わる）から、ほかの中身を取り出す（D36）。
 * 読めなかった PR には印（ciUnread）を付ける。ほかの欄の誤りがあれば、もとの失敗を投げる。
 * @param {Error} e gh の失敗
 * @returns {string} 応答の JSON
 */
function withoutCiErrors(e) {
    let res = null;
    try { res = JSON.parse(String(e.stdout || '')); } catch { throw e; }
    const errors = (res && res.errors) || [];
    const only = res && res.data && res.data.repository && errors.length && errors.every((x) => Array.isArray(x.path) && x.path.includes('commits'));
    if (!only) throw e;
    for (const { path: at } of errors) {
        const pr = at.slice(0, at.indexOf('commits')).reduce((x, k) => (x ? x[k] : null), res.data);
        if (pr) pr.ciUnread = true;
    }
    return JSON.stringify(res);
}

const PLAN_ACTOR = '__typename login ... on User{databaseId} ... on Bot{databaseId}';
const PLAN_FIELDS = `body author{${PLAN_ACTOR}} userContentEdits(first:100){totalCount nodes{editor{${PLAN_ACTOR}}}} `
    + `comments(first:100,orderBy:{field:UPDATED_AT,direction:DESC}){nodes{body author{${PLAN_ACTOR}}}} `;

/** 人間の作業の予定の材料（human-plan.js の buildPlan に渡す形）。Bot のもの以外のコメントは、ここで捨てる */
function normalizePlanSource(node) {
    const edits = node.userContentEdits || {};
    const nodes = (edits.nodes || []).filter(Boolean);
    return {
        body: node.body || '', author: node.author || null, editors: nodes.map((e) => e.editor || null), editCount: edits.totalCount || 0,
        comments: ((node.comments && node.comments.nodes) || []).filter((c) => c && isAutopilotBot(c.author)).map((c) => ({ body: c.body, author: c.author })),
    };
}

/**
 * 俯瞰ボード用の enrichment（sub-issue 進捗 + 連携 PR 群）を **1〜数回の GraphQL** で
 * まとめて取得する（#Web モニタ）。issue ごとに個別クエリを撃つと item 数に比例して
 * 遅くなるため、alias で 50 件ずつバッチする。
 * @param {string} repo `owner/name`
 * @param {number[]} issueNumbers
 * @param {string} token
 * @param {{gh?:Function, bodyOf?:number[], topicPrs?:Object<number, number>}} [deps] bodyOf は本文と、更新の新しいコメント 10 件も頼む番号（EPIC の合意の行・#6029 と、印・#6030 を見るため。問い合わせの回数は増えない）。
 *   topicPrs は EPIC の番号 → topic → develop の PR の番号。EPIC を閉じない PR で連携 PR に出ないので、同じ問い合わせに足して読み、結果の `topicPr` に入れる（#6142）
 *   ciOf は、PR の CI の様子も頼む番号（人間の番の小さなタスク・#6175）。結果の PR に `ci`（{@link ciOf}）が付く
 * @returns {Promise<object>} issue 番号 → normalizeBoardEnrichment の結果
 */
async function getBoardEnrichment(repo, issueNumbers, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const [owner, name] = repo.split('/');
    const out = {};
    const nums = [...new Set(issueNumbers)].filter((n) => Number.isInteger(n));
    const bodyOf = new Set(deps.bodyOf || []);
    // 人間の作業の予定（#6182）。本文・書いた人・書きかえた人の全部と、控えのコメントを読む
    const planOf = new Set(deps.planOf || []);
    const topicPrs = deps.topicPrs || {};
    const prFields = 'number state isDraft mergeable headRefName headRefOid baseRefName reviewDecision';
    const wantCi = new Set(deps.ciOf || []);
    for (let i = 0; i < nums.length; i += 50) {
        const chunk = nums.slice(i, i + 50);
        const fields = chunk.map((n) =>
            `i${n}: issue(number:${n}){ number state ${bodyOf.has(n)
                ? 'body comments(first:10,orderBy:{field:UPDATED_AT,direction:DESC}){nodes{body createdAt author{__typename login ... on Bot{databaseId}}}} '
                : planOf.has(n) ? PLAN_FIELDS : ''}` +
            'subIssuesSummary{ total completed percentCompleted } parent{ number title labels(first:20){nodes{name}} } ' +
            'closedByPullRequestsReferences(first:10,includeClosedPrs:true){nodes{' + prFields + (wantCi.has(n) ? CI_FIELDS : '') + '}} }' +
            (Number.isInteger(topicPrs[n]) ? ` t${n}: pullRequest(number:${topicPrs[n]}){ ${prFields} }` : ''),
        ).join(' ');
        const query = `query{repository(owner:"${owner}",name:"${name}"){ ${fields} }}`;
        const res = JSON.parse(await ghFn(
            ['api', 'graphql', '-H', 'GraphQL-Features: sub_issues', '-f', `query=${query}`],
            { token, caller: 'getBoardEnrichment' },
        ).catch((e) => withoutCiErrors(e)));
        const repoData = (res.data && res.data.repository) || {};
        for (const n of chunk) {
            const node = repoData[`i${n}`];
            const topicPr = repoData[`t${n}`];
            if (!node) continue;
            if (planOf.has(n)) {
                // 合意の行・印は EPIC だけのものなので、本文とコメントを渡さない
                out[n] = { ...normalizeBoardEnrichment({ ...node, body: undefined, comments: undefined }), plan: normalizePlanSource(node) };
            } else out[n] = { ...normalizeBoardEnrichment(node), ...(topicPr ? { topicPr: normalizeBoardPr(topicPr) } : {}) };
            if (!wantCi.has(n)) continue;
            const nodes = ((node.closedByPullRequestsReferences || {}).nodes || []).filter(Boolean);
            out[n].prs = out[n].prs.map((p) => ({ ...p, ...rollupCi(nodes.find((x) => x.number === p.number)) }));
        }
    }
    return out;
}

/**
 * 🙋 の付いた item の Issue と open PR の timeline（🙋 を付けた時刻・コメント・レビュー）を読む（#2719）。
 * 「答えたのに 🙋 が付いたまま」をモニターで知らせるための材料で、判定は phases.js の hitlAnsweredAfter。
 * 表示専用の読み取りなので、ボードと同じトークン（boardToken）で、alias で 20 件ずつ 1 回の GraphQL にまとめる
 * （`.claude/rules/autopilot/github-api.md` の 2.）。timeline は直近 30 件だけ（🙋 が見つからなければ知らせない）。
 * @param {string} repo `owner/name`
 * @param {Array<{issue:number, pr:(number|null)}>} targets phases.js の selectHitlActivityTargets
 * @param {string} token
 * @param {{gh?:Function}} [deps]
 * @returns {Promise<Object<number, {issue:(object|null), pr:(object|null)}>>}
 */
async function getHitlActivity(repo, targets, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const [owner, name] = repo.split('/');
    const out = {};
    const list = (targets || []).filter((t) => t && Number.isInteger(t.issue));
    const author = 'author{ __typename login }';
    const issueItems = 'labels(first:30){nodes{name}} timelineItems(last:30,itemTypes:[LABELED_EVENT,ISSUE_COMMENT]){nodes{ __typename '
        + '... on LabeledEvent{ createdAt label{name} } ... on IssueComment{ createdAt url ' + author + ' } }}';
    const prItems = 'labels(first:30){nodes{name}} timelineItems(last:30,itemTypes:[LABELED_EVENT,ISSUE_COMMENT,PULL_REQUEST_REVIEW]){nodes{ __typename '
        + '... on LabeledEvent{ createdAt label{name} } ... on IssueComment{ createdAt url ' + author + ' } '
        + '... on PullRequestReview{ submittedAt state url ' + author + ' } }}';
    for (let i = 0; i < list.length; i += 20) {
        const chunk = list.slice(i, i + 20);
        const fields = chunk.map((t) => `i${t.issue}: issue(number:${t.issue}){ ${issueItems} }`
            + (Number.isInteger(t.pr) ? ` p${t.issue}: pullRequest(number:${t.pr}){ ${prItems} }` : '')).join(' ');
        const query = `query{repository(owner:"${owner}",name:"${name}"){ ${fields} }}`;
        const res = JSON.parse(await ghFn(['api', 'graphql', '-f', `query=${query}`], { token, caller: 'getHitlActivity' }));
        const repoData = (res.data && res.data.repository) || {};
        // 書きこみの権限がある人のコメント・レビューだけを「人間が答えた」とみなす（#2900）
        const authors = Object.values(repoData).flatMap((n) => ((n && n.timelineItems && n.timelineItems.nodes) || [])
            .map((x) => x && x.author && x.author.__typename === 'User' ? x.author : null));
        const permissions = await (deps.resolvePermissions || resolvePermissions)(repo, authors, token);
        for (const t of chunk) {
            out[t.issue] = {
                issue: normalizeHitlTimeline(repoData[`i${t.issue}`] || null, permissions),
                pr: Number.isInteger(t.pr) ? normalizeHitlTimeline(repoData[`p${t.issue}`] || null, permissions) : null,
            };
        }
    }
    return out;
}

/**
 * 1 つの item の Issue と PR の timeline から「🙋 を外した」を読む（#2725）。直しの回数が尽きたときだけ呼ぶので、
 * 1 回の GraphQL（alias で 2 面）にまとめる。timeline は直近 30 件だけ。判定は epic-flow.js の fixResetRoundFromUnlabels。
 * @param {string} repo `owner/name`
 * @param {{issue:number, pr:number}} target
 * @param {string} token 読み取りのトークン
 * @param {{gh?:Function, resolvePermissions?:Function}} [deps]
 * @returns {Promise<{issue:Array<{at:number, human:boolean}>, pr:Array<{at:number, human:boolean}>}>}
 */
async function getHitlUnlabels(repo, target, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const [owner, name] = repo.split('/');
    const issue = target && target.issue;
    const pr = target && target.pr;
    if (!(Number.isInteger(issue) && issue > 0) || !(Number.isInteger(pr) && pr > 0)) return { issue: [], pr: [] };
    const items = 'timelineItems(last:30,itemTypes:[UNLABELED_EVENT]){nodes{ __typename '
        + '... on UnlabeledEvent{ createdAt label{name} actor{ __typename login } } }}';
    const query = `query{repository(owner:"${owner}",name:"${name}"){ i: issue(number:${issue}){ ${items} } `
        + `p: pullRequest(number:${pr}){ ${items} } }}`;
    const res = JSON.parse(await ghFn(['api', 'graphql', '-f', `query=${query}`], { token, caller: 'getHitlUnlabels' }));
    const repoData = (res.data && res.data.repository) || {};
    const actors = ['i', 'p'].flatMap((k) => ((repoData[k] && repoData[k].timelineItems && repoData[k].timelineItems.nodes) || [])
        .map((x) => x && x.actor && x.actor.__typename === 'User' ? x.actor : null));
    const permissions = await (deps.resolvePermissions || resolvePermissions)(repo, actors, token);
    return { issue: normalizeHitlUnlabels(repoData.i || null, permissions), pr: normalizeHitlUnlabels(repoData.p || null, permissions) };
}

/**
 * 1 つの Issue の 🙋 の付け外しを、した人の権限まで読む（#5042）。タスクを始める直前にだけ呼ぶ（1 回の GraphQL）。
 * 判断は phases.js の hitlReleasePlan。
 * @param {string} repo `owner/name`
 * @param {number} issue
 * @param {string} token 読み取りのトークン
 * @param {{gh?:Function, resolvePermissions?:Function}} [deps]
 * @returns {Promise<object[]>} {@link normalizeHitlEvents} の戻り
 */
async function getHitlEvents(repo, issue, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const [owner, name] = repo.split('/');
    if (!(Number.isInteger(issue) && issue > 0)) throw new Error(`invalid issue number: ${issue}`);
    const query = `query{repository(owner:"${owner}",name:"${name}"){ issue(number:${issue}){ `
        + 'timelineItems(last:100,itemTypes:[LABELED_EVENT,UNLABELED_EVENT]){nodes{ __typename '
        + '... on LabeledEvent{ createdAt label{name} actor{ __typename login } } '
        + '... on UnlabeledEvent{ createdAt label{name} actor{ __typename login } } }} } }}';
    const res = JSON.parse(await ghFn(['api', 'graphql', '-f', `query=${query}`], { token, caller: 'getHitlEvents' }));
    const node = res.data && res.data.repository && res.data.repository.issue;
    if (!node) throw new Error(`#${issue} の 🙋 の記録を読めませんでした`);
    const actors = node.timelineItems.nodes.map((x) => x && x.actor).filter(Boolean);
    const permissions = await (deps.resolvePermissions || resolvePermissions)(repo, actors, token);
    return normalizeHitlEvents(node, permissions);
}

/**
 * 1 つの Issue の timeline から「🙋 を外した」を読む（#4410）。答えの無い質問がある Issue を止めるか決めるときだけ
 * （質問のコメントが見つかったときだけ）呼ぶので、1 回の GraphQL。timeline は直近 30 件だけ。判定は phases.js の
 * questionsHoldPlan。誰が外したかは問わない（人間の代わりにセッションの AI が Bot で外すこともある）。
 * @param {string} repo `owner/name`
 * @param {number} issue
 * @param {string} token 読み取りのトークン
 * @param {{gh?:Function}} [deps]
 * @returns {Promise<Array<{at:number}>>}
 */
async function getIssueHitlUnlabels(repo, issue, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const [owner, name] = repo.split('/');
    if (!(Number.isInteger(issue) && issue > 0)) return [];
    const query = `query{repository(owner:"${owner}",name:"${name}"){ i: issue(number:${issue}){ `
        + 'timelineItems(last:30,itemTypes:[UNLABELED_EVENT]){nodes{ __typename '
        + '... on UnlabeledEvent{ createdAt label{name} actor{ __typename login } } }} } }}';
    const res = JSON.parse(await ghFn(['api', 'graphql', '-f', `query=${query}`], { token, caller: 'getIssueHitlUnlabels' }));
    const node = (res.data && res.data.repository && res.data.repository.i) || null;
    // 書いた人の権限は問わないので、human（権限を引かないと決まらない）は返さない
    return normalizeHitlUnlabels(node, {}).map(({ at }) => ({ at }));
}

/**
 * autopilot の head ブランチ（topic/autopilot-<N>）の PR を全状態で列挙する。
 * 非デフォルト base 宛て PR は close リンクに出ないため、ボード表示の補完に使う（#831 と同じ理由）。
 * branch / base は作業机の一文で topic 宛てかを見分ける材料（#3179）。deps.ci を渡すと、同じ 1 回で、版と CI の様子も読む（#6175）。
 * @returns {Promise<Array<{number:number, state:string, isDraft:boolean, mergeable:(string|null),
 *   branch:(string|null), base:(string|null)}>>}
 */
async function listHeadPrs(repo, issueNumber, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const out = await ghFn(
        ['pr', 'list', '--repo', repo, '--head', headBranchFor(issueNumber), '--state', 'all',
            '--json', `number,state,isDraft,mergeable,headRefName,baseRefName,reviewDecision${deps.ci ? ',headRefOid,statusCheckRollup' : ''}`, '--limit', '10'],
        { token, caller: 'listHeadPrs' },
    );
    const arr = JSON.parse(out);
    return (Array.isArray(arr) ? arr : []).map((p) => ({
        number: p.number,
        state: p.state,
        isDraft: Boolean(p.isDraft),
        mergeable: p.mergeable || null,
        branch: p.headRefName || null,
        base: p.baseRefName || null,
        ...(p.reviewDecision ? { review: p.reviewDecision } : {}),
        ...(deps.ci ? { ...(p.headRefOid ? { head: p.headRefOid } : {}), ...ciOf(p.statusCheckRollup) } : {}),
    }));
}

/**
 * マージ済みの PR の、マージの commit と時刻（#6031・REST 1 回）。マージされていなければ null。
 * @returns {Promise<{sha:string, mergedAt:number, changedFiles:number}|null>}
 */
async function getMergedPr(repo, number, token, deps = {}) {
    const out = JSON.parse(await (deps.gh || gh)(['api', `repos/${repo}/pulls/${number}`, '--jq',
        '{merged_at, merge_commit_sha, changed_files}'], { token, caller: 'getMergedPr' }));
    if (!out.merged_at || !out.merge_commit_sha) return null;
    return { sha: out.merge_commit_sha, mergedAt: Date.parse(out.merged_at), changedFiles: out.changed_files || 0 };
}

/** PR が変えたファイル（#6031）。名前を変えたものは前の名前も入れる。GitHub は 3000 件までしか返さない */
async function listPrFiles(repo, number, token, deps = {}) {
    const out = await (deps.gh || gh)(['api', '--paginate', `repos/${repo}/pulls/${number}/files?per_page=100`, '--jq',
        '.[] | .filename, (.previous_filename // empty)'], { token, caller: 'listPrFiles' });
    return out.split('\n').filter(Boolean);
}

/**
 * develop で動いた workflow の run（新しい順に 50 件・#6031・REST 1 回）。
 * @returns {Promise<Array<{id:number, attempt:number, sha:string, event:string, status:string, createdAt:number}>>}
 */
async function listDeployRuns(repo, workflow, token, deps = {}) {
    const out = await (deps.gh || gh)(['api', `repos/${repo}/actions/workflows/${workflow}/runs?branch=develop&per_page=50`, '--jq',
        '[.workflow_runs[] | {id, attempt: .run_attempt, sha: .head_sha, event, status, createdAt: .created_at}]'], { token, caller: 'listDeployRuns' });
    return JSON.parse(out).map((r) => ({ ...r, createdAt: Date.parse(r.createdAt) }));
}

/** run のジョブと段の結果（#6031・REST 1 回） */
async function listRunJobs(repo, runId, token, deps = {}) {
    return JSON.parse(await (deps.gh || gh)(['api', `repos/${repo}/actions/runs/${runId}/jobs?per_page=100`, '--jq',
        '[.jobs[] | {name, conclusion, completed_at, steps: [.steps[]? | {name, conclusion}]}]'], { token, caller: 'listRunJobs' }));
}

/** commit が head に入っているか（#6031・REST 1 回） */
async function isCommitIn(repo, sha, head, token, deps = {}) {
    const out = await (deps.gh || gh)(['api', `repos/${repo}/compare/${sha}...${head}?per_page=1`, '--jq', '.status'], { token, caller: 'isCommitIn' });
    return ['ahead', 'identical'].includes(out.trim());
}

/**
 * rate_limit の残量を取得する（このエンドポイント自体はレート消費なし）。
 * @returns {Promise<{core:{remaining:number,limit:number}, graphql:{remaining:number,limit:number}}>}
 */
async function getRateLimit(token, deps = {}) {
    const ghFn = deps.gh || gh;
    const out = JSON.parse(await ghFn(['api', 'rate_limit'], { token, caller: 'getRateLimit' }));
    const r = out.resources || {};
    const pick = (x) => (x ? { remaining: x.remaining, limit: x.limit, reset: x.reset } : undefined);
    return { core: pick(r.core), graphql: pick(r.graphql) };
}

/**
 * sub-issue の親 Issue の番号を返す。親が無ければ null。
 * EPIC の「決定待ち」まとめコメントを書く先を見つけるのに使う（#2385）。
 * @returns {Promise<number|null>}
 */
async function getParentIssueNumber(repo, issueNumber, token, deps = {}) {
    // getIssueMeta が REST の parent_issue_url から取る parent を使う（#2388 と同じ 1 回の REST）
    return (await getIssueMeta(repo, issueNumber, token, deps)).parent || null;
}

/**
 * 自動マージの判断に要る PR の事実（1 回の `gh pr view`）。epic-flow.js の autoMergePlan に渡す。
 * @returns {Promise<object>}
 */
async function getPrMergeFacts(repo, prNumber, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const out = await ghFn(['pr', 'view', String(prNumber), '--repo', repo, '--json',
        'number,state,isDraft,baseRefName,mergeable,reviewDecision,statusCheckRollup,updatedAt'], { token, caller: 'getPrMergeFacts' });
    return JSON.parse(out);
}

/**
 * PR をマージする（merge commit。squash は使えないリポジトリ）。head ブランチはリポジトリの
 * 設定で自動で消えるので `--delete-branch` は付けない（daemon の cwd でブランチを触らない）。
 */
async function mergePr(repo, prNumber, token, deps = {}) {
    const ghFn = deps.gh || gh;
    await ghFn(['pr', 'merge', String(prNumber), '--repo', repo, '--merge'], { token, caller: 'mergePr' });
}

/**
 * PR のレビュー一覧（REST `pulls/<n>/reviews`）。自動マージの前に、まだ対応していない
 * Request changes があるかを数えるのに使う（phases.js の selectRequestedReviews）。
 * @returns {Promise<object[]>}
 */
async function listPrReviews(repo, prNumber, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const out = await ghFn(['api', '--paginate', `repos/${repo}/pulls/${prNumber}/reviews`, '--jq', '.[] | @json'], { token, caller: 'listPrReviews' });
    return String(out).split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

/**
 * GraphQL の CheckRun の `checkSuite.workflowRun.workflow.name` を、`gh pr view --json statusCheckRollup` と同じ
 * `workflowName` にする（#2712）。checkSuite の無いもの（StatusContext など）はそのまま返す。
 * @param {object} node
 * @returns {object}
 */
function flattenCheckSuite(node) {
    if (!node || !Object.prototype.hasOwnProperty.call(node, 'checkSuite')) return node;
    const { checkSuite, ...rest } = node;
    const wf = checkSuite && checkSuite.workflowRun && checkSuite.workflowRun.workflow;
    return { ...rest, workflowName: (wf && wf.name) || '' };
}

/**
 * topic → develop の PR（#2473）を決めるのに要る事実を **GraphQL 1 回**で取る。EPIC の題・状態・sub-issue、
 * topic ブランチがまだあるか、topic 宛ての子の PR（open / merged）、topic → base の open な PR（本文つき）。
 * 判断は epic-pr.js の epicPrPlan。
 * @param {string} repo `owner/name`
 * @param {number} epic
 * @param {string} topic topic ブランチ
 * @param {string} base 出す先（develop）
 * @returns {Promise<object>}
 */
async function getEpicPrFacts(repo, epic, topic, base, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const [owner, name] = repo.split('/');
    const query =
        'query($owner:String!,$name:String!,$epic:Int!,$topic:String!,$base:String!,$ref:String!,$sync:String!){' +
        'repository(owner:$owner,name:$name){' +
        'issue(number:$epic){number title state subIssues(first:100){nodes{number title state}}} ' +
        'ref(qualifiedName:$ref){name} ' +
        'children:pullRequests(baseRefName:$topic,states:[OPEN,MERGED],first:100,' +
        'orderBy:{field:CREATED_AT,direction:DESC}){nodes{number state headRefName}} ' +
        'topicPrs:pullRequests(headRefName:$topic,baseRefName:$base,states:[OPEN],first:10){nodes{number body mergeable ' +
        'commits(last:1){nodes{commit{statusCheckRollup{contexts(first:50){nodes{__typename ' +
        // 時刻と workflow 名は、同じ check の古い run を外すのに使う（epic-flow.js の latestChecks・#2712）
        '... on CheckRun{name status conclusion startedAt completedAt checkSuite{workflowRun{workflow{name}}}} ' +
        '... on StatusContext{context state createdAt}}}}}}}}} ' +
        // develop を topic に取り込む PR（#2485・epic-pr.js の topicSyncBranch）
        'syncPrs:pullRequests(headRefName:$sync,baseRefName:$topic,states:[OPEN],first:1){nodes{number}}}}';
    const out = await ghFn(
        ['api', 'graphql', '-H', 'GraphQL-Features: sub_issues', '-f', `query=${query}`,
            '-F', `owner=${owner}`, '-F', `name=${name}`, '-F', `epic=${epic}`,
            '-f', `topic=${topic}`, '-f', `base=${base}`, '-f', `ref=refs/heads/${topic}`,
            '-f', `sync=${topicSyncBranch(topic, base)}`],
        { token, caller: 'getEpicPrFacts' },
    );
    const r = (JSON.parse(out).data || {}).repository || {};
    const nodes = (x) => (x && Array.isArray(x.nodes) ? x.nodes.filter(Boolean) : []);
    return {
        epic: r.issue ? { number: r.issue.number, title: r.issue.title, state: r.issue.state } : null,
        topic,
        branchExists: Boolean(r.ref),
        subIssues: r.issue ? nodes(r.issue.subIssues) : [],
        childPrs: nodes(r.children),
        // gh pr view --json statusCheckRollup と同じ形にそろえる（epic-pr.js の previewStatus が読む）
        topicPrs: nodes(r.topicPrs).map((p) => {
            const commit = nodes(p.commits)[0];
            const rollup = commit && commit.commit && commit.commit.statusCheckRollup;
            return { number: p.number, body: p.body, mergeable: p.mergeable || null,
                statusCheckRollup: rollup ? nodes(rollup.contexts).map(flattenCheckSuite) : [] };
        }),
        syncPr: (nodes(r.syncPrs)[0] || {}).number || null,
    };
}

/**
 * draft の PR を作る（REST・Bot 名義）。`draft: false` なら普通の PR（daemon がマージする PR は draft だとマージできない）。
 * @returns {Promise<number>} PR の番号
 */
async function createDraftPr(repo, { head, base, title, body, draft = true }, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const out = await ghFn(['api', '--method', 'POST', `repos/${repo}/pulls`,
        '-f', `title=${title}`, '-f', `head=${head}`, '-f', `base=${base}`, '-f', `body=${body}`,
        '-F', `draft=${draft ? 'true' : 'false'}`, '--jq', '.number'], { token, caller: 'createDraftPr' });
    return Number(String(out).trim());
}

/**
 * ブランチを別のブランチの先頭から作る（REST 2 回・Bot 名義）。develop を topic に取り込むブランチ（#2485）に使う。
 * もうあれば GitHub が 422 を返す（呼び出し側が受け流す）。
 */
async function createBranchFrom(repo, branch, from, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const sha = String(await ghFn(['api', `repos/${repo}/git/ref/heads/${from}`, '--jq', '.object.sha'], { token, caller: 'createBranchFrom' })).trim();
    await ghFn(['api', '--method', 'POST', `repos/${repo}/git/refs`, '-f', `ref=refs/heads/${branch}`, '-f', `sha=${sha}`], { token, caller: 'createBranchFrom' });
}

/**
 * 画像を、ほかの枝とつながらない枝 1 本に置く（REST・Bot 名義・#6134）。本文から raw の URL で見せるため。枝を消せば、置いた画像だけが消える。
 * もう枝があれば（前の回が途中で止まった）、中身を置きかえる。
 * @param {string} repo `owner/name`
 * @param {string} branch
 * @param {{path:string, bytes:Buffer}[]} files
 */
async function putImagesOnBranch(repo, branch, files, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const post = async (what, args) => String(await ghFn(['api', '--method', 'POST', `repos/${repo}/git/${what}`, ...args, '--jq', '.sha // .object.sha'], { token, caller: 'putImagesOnBranch' })).trim();
    const tree = [];
    for (const f of files) {
        const sha = await post('blobs', ['-f', `content=${f.bytes.toString('base64')}`, '-f', 'encoding=base64']);
        tree.push('-f', `tree[][path]=${f.path}`, '-f', 'tree[][mode]=100644', '-f', 'tree[][type]=blob', '-f', `tree[][sha]=${sha}`);
    }
    const commit = await post('commits', ['-f', `message=chore: images for ${branch}`, '-f', `tree=${await post('trees', tree)}`]);
    try { await post('refs', ['-f', `ref=refs/heads/${branch}`, '-f', `sha=${commit}`]); } catch (e) {
        if (!/Reference already exists/i.test(`${(e && e.message) || ''} ${(e && e.stderr) || ''} ${(e && e.stdout) || ''}`)) throw e;
        await ghFn(['api', '--method', 'PATCH', `repos/${repo}/git/refs/heads/${branch}`, '-f', `sha=${commit}`, '-F', 'force=true'], { token, caller: 'putImagesOnBranch' });
    }
}

/** 枝を消す（REST・Bot 名義・#6134）。もう無ければ、そのままでよい */
async function deleteBranch(repo, branch, token, deps = {}) {
    const ghFn = deps.gh || gh;
    try { await ghFn(['api', '--method', 'DELETE', `repos/${repo}/git/refs/heads/${branch}`], { token, caller: 'deleteBranch' }); } catch (e) {
        if (!/Reference does not exist|HTTP 404/i.test(`${(e && e.message) || ''} ${(e && e.stderr) || ''} ${(e && e.stdout) || ''}`)) throw e;
    }
}

/**
 * ブランチがあるか（REST 1 回・follow-up の base を決める・#3785）。404 なら false、
 * ほかの失敗は分からない（null）として返す（呼び出し側は「ある」側に倒す）。
 * @returns {Promise<boolean|null>}
 */
async function branchExists(repo, branch, token, deps = {}) {
    const ghFn = deps.gh || gh;
    try {
        await ghFn(['api', `repos/${repo}/branches/${encodeURIComponent(branch)}`, '--jq', '.name'], { token, caller: 'branchExists' });
        return true;
    } catch (e) {
        const text = `${(e && e.message) || ''} ${(e && e.stderr) || ''}`;
        return /HTTP 404|Not Found|Branch not found/i.test(text) ? false : null;
    }
}

/** Issue に担当を足す（REST・Bot 名義・follow-up の取りこみ・#3785） */
async function addAssignees(repo, issueNumber, logins, token, deps = {}) {
    const ghFn = deps.gh || gh;
    if (!Array.isArray(logins) || !logins.length) return;
    const args = ['api', '--method', 'POST', `repos/${repo}/issues/${issueNumber}/assignees`];
    for (const l of logins) args.push('-f', `assignees[]=${l}`);
    try {
        await ghFn(args, { token, caller: 'addAssignees' });
    } finally {
        invalidateItemsMemo(); // 一覧の担当が変わる（#2705）
    }
}

/** Issue の本文を書きかえる（REST・Bot 名義・follow-up のディレクティブ・#3785） */
async function updateIssueBody(repo, issueNumber, body, token, deps = {}) {
    const ghFn = deps.gh || gh;
    await ghFn(['api', '--method', 'PATCH', `repos/${repo}/issues/${issueNumber}`, '-f', `body=${body}`], { token, caller: 'updateIssueBody' });
}

/**
 * Issue の本文の、新しい順の版（GraphQL 1 回・#6135）。書いたあとに、同じときに直した人の文が消えていないかを確かめるためだけに使う。
 * 一度も直していない Issue では空。
 * @returns {Promise<{body:string}[]>}
 */
async function getBodyRevisions(repo, issueNumber, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const [owner, name] = String(repo).split('/');
    const query = 'query($owner:String!,$name:String!,$n:Int!){repository(owner:$owner,name:$name){issue(number:$n){userContentEdits(first:10){nodes{diff}}}}}';
    const out = await ghFn(['api', 'graphql', '-f', `query=${query}`, '-f', `owner=${owner}`, '-f', `name=${name}`, '-F', `n=${Number(issueNumber)}`], { token, caller: 'getBodyRevisions' });
    return JSON.parse(out).data.repository.issue.userContentEdits.nodes.map((e) => ({ body: (e && e.diff) || '' }));
}

/** Issue の題と本文を書きかえる（REST・Bot 名義・話したことから作った Issue・#6134） */
async function updateIssueText(repo, issueNumber, { title, body }, token, deps = {}) {
    const ghFn = deps.gh || gh;
    await ghFn(['api', '--method', 'PATCH', `repos/${repo}/issues/${issueNumber}`, '-f', `title=${title}`, '-f', `body=${body}`], { token, caller: 'updateIssueText' });
}

/** PR の本文を書きかえる（REST・Bot 名義） */
async function updatePrBody(repo, prNumber, body, token, deps = {}) {
    const ghFn = deps.gh || gh;
    await ghFn(['api', '--method', 'PATCH', `repos/${repo}/pulls/${prNumber}`, '-f', `body=${body}`], { token, caller: 'updatePrBody' });
}

/**
 * 最近マージされた PR（新しい順・既定 100 件）。daemon の起動時に、既に子が topic に入っている EPIC を
 * 見つけるのに使う（起動時に 1 回だけ）。
 * @returns {Promise<Array<{number:number, baseRefName:string, headRefName:string}>>}
 */
async function listRecentMergedPrs(repo, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const out = await ghFn(['pr', 'list', '--repo', repo, '--state', 'merged', '--limit', String(deps.limit || 100),
        '--json', 'number,baseRefName,headRefName'], { token, caller: 'listRecentMergedPrs' });
    const arr = JSON.parse(out);
    return Array.isArray(arr) ? arr : [];
}

/**
 * Project の Priority フィールド（EPIC #2384）。`getFields` の結果に無いとき（古い起動時の
 * キャッシュなど）のための予備の id。Bot で作成済み（2026-11-25）。
 */
const PRIORITY_FIELD_FALLBACK = {
    id: 'PVTSSF_lADOAE31pc4Bb4n_zhrOPEg',
    type: 'ProjectV2SingleSelectField',
    options: { P0: '8f8a727e', P1: '746cb320', P2: '52b4d141', P3: '44b155b6' },
};

/**
 * item の Priority を設定する（null でクリア）。書き込みなので Bot トークン。
 * @param {{projectId:string, fields:object}} ctx
 * @param {string} itemId
 * @param {string|null} priority 'P0'〜'P3'
 * @param {string} [token]
 */
async function setPriority(ctx, itemId, priority, token) {
    const fields = { ...(ctx.fields || {}) };
    if (!fields.Priority) fields.Priority = PRIORITY_FIELD_FALLBACK;
    await setField({ ...ctx, fields }, itemId, 'Priority', priority, token || await botToken());
}

/** applyResult が返す意図配列を Project に反映する */
async function applyIntents(ctx, itemId, intents, token) {
    const applied = [];
    for (const { field, value } of intents) {
        await setField(ctx, itemId, field, value, token);
        applied.push(`${field}=${value === null ? '(clear)' : value}`);
    }
    return applied;
}

/**
 * 学びの PR（EPIC #2384 の R1）をマージしてよいか決めるための情報を REST で取る（読み取り）。
 * 判断は learnings.js の `canMergeLearningsPr`（純粋関数）。
 * @returns {Promise<{state: string, merged: boolean, draft: boolean, base: string, head: string,
 *   files: string[], checkRuns: object[]}>}
 */
async function getPrMergeStatus(repo, prNumber, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const pr = JSON.parse(await ghFn(['api', `repos/${repo}/pulls/${prNumber}`], { token, caller: 'getPrMergeStatus' }));
    const files = JSON.parse(await ghFn(['api', `repos/${repo}/pulls/${prNumber}/files?per_page=100`], { token, caller: 'getPrMergeStatus' }));
    const runs = JSON.parse(await ghFn(['api', `repos/${repo}/commits/${pr.head.sha}/check-runs?per_page=100`], { token, caller: 'getPrMergeStatus' }));
    return {
        state: pr.state,
        merged: Boolean(pr.merged),
        draft: Boolean(pr.draft),
        base: pr.base && pr.base.ref,
        head: pr.head && pr.head.ref,
        files: (files || []).map((f) => f.filename),
        checkRuns: (runs.check_runs || []).map((r) => ({ name: r.name, status: r.status, conclusion: r.conclusion })),
    };
}


/** `gh api --paginate ... --jq '.[] | @json'` を 1 行 1 つの JSON として読む（内部用） */
async function paginateJson(ghFn, path, token, caller = 'paginateJson') {
    const out = await ghFn(['api', '--paginate', path, '--jq', '.[] | @json'], { token, caller });
    return String(out || '').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

/**
 * topic → develop の PR をモニターからマージする前に確かめる事実（#2544・`gh pr view` 1 回 + ファイルの一覧）。
 * 判断は release-merge.js の planReleaseMerge。ファイルは REST でページを送って全部取る
 * （`gh pr view --json files` は 100 件で切れ、大きな topic の PR でメッシュ・Bot の権限外のファイルを見落とすため）。
 * REST も 3000 件までなので、`changedFiles` と比べて足りなければ planReleaseMerge が断る。
 * @param {object} [opts] `{files: false}` でファイルの一覧を読まない（マージ済みかを見るだけのとき）
 * @returns {Promise<object>} `{number, state, isDraft, baseRefName, headRefName, headRefOid, mergeable, statusCheckRollup,
 *   changedFiles, labels:[{name}], files:[{path, previous?}]}`（labels はリリースの分類を頼みに添えるため・#4297。previous は名前を変える前の場所・#6117）
 */
async function getEpicMergeFacts(repo, prNumber, token, deps = {}, opts = {}) {
    const ghFn = deps.gh || gh;
    const out = await ghFn(['pr', 'view', String(prNumber), '--repo', repo, '--json',
        'number,state,isDraft,baseRefName,headRefName,headRefOid,mergeable,reviewDecision,statusCheckRollup,changedFiles,labels'], { token, caller: 'getEpicMergeFacts' });
    const facts = JSON.parse(out);
    if (opts.files === false) return facts;
    const files = await paginateJson(ghFn, `repos/${repo}/pulls/${prNumber}/files?per_page=100`, token, 'getEpicMergeFacts');
    return { ...facts, files: files.map((f) => ({ path: String((f && f.filename) || ''), ...(f && f.previous_filename ? { previous: String(f.previous_filename) } : {}) })).filter((f) => f.path) };
}

/**
 * PR の人間のレビュー・行コメント・PR のコメント（REST・user つき）。release-check.js の selectPrFeedback に渡す（#2544）。
 * @returns {Promise<{reviews:object[], reviewComments:object[], issueComments:object[]}>}
 */
async function listPrFeedbackSources(repo, prNumber, token, deps = {}) {
    const ghFn = deps.gh || gh;
    return {
        reviews: await paginateJson(ghFn, `repos/${repo}/pulls/${prNumber}/reviews`, token, 'listPrFeedbackSources'),
        reviewComments: await paginateJson(ghFn, `repos/${repo}/pulls/${prNumber}/comments`, token, 'listPrFeedbackSources'),
        issueComments: await paginateJson(ghFn, `repos/${repo}/issues/${prNumber}/comments`, token, 'listPrFeedbackSources'),
    };
}

/**
 * EPIC の sub-issue の本文（REST）。受けた PR のレビュー・コメントの目印（release-check.js の handledPrFeedbackRefs）を読む（#2544）。
 * @returns {Promise<string[]>}
 */
async function listSubIssueBodies(repo, issueNumber, token, deps = {}) {
    const ghFn = deps.gh || gh;
    return (await paginateJson(ghFn, `repos/${repo}/issues/${issueNumber}/sub_issues`, token, 'listSubIssueBodies')).map((x) => String((x && x.body) || ''));
}

/**
 * head が topic で base が develop の merged な PR の番号（#2544）。無ければ null。
 * 人間が GitHub で topic → develop の PR をマージしたのを見つけるのに使う（Release Check の EPIC だけ）。
 * @returns {Promise<number|null>}
 */
async function findMergedTopicPr(repo, topic, base, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const out = await ghFn(['pr', 'list', '--repo', repo, '--head', topic, '--base', base, '--state', 'merged',
        '--json', 'number', '--limit', '1'], { token, caller: 'findMergedTopicPr' });
    const arr = JSON.parse(out || '[]');
    return Array.isArray(arr) && arr[0] && arr[0].number ? arr[0].number : null;
}

/**
 * head → base の open な PR を 1 件だけ読む（`gh pr list`・1 回）。リリース確認で待つ EPIC の topic → develop の PR の
 * 競合の見張りと、develop を取りこむ PR がもうあるかの確かめに使う（#3341）。無ければ null。
 * @returns {Promise<{number:number, mergeable:(string|null)}|null>}
 */
async function findOpenPr(repo, head, base, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const out = await ghFn(['pr', 'list', '--repo', repo, '--head', head, '--base', base, '--state', 'open',
        '--json', 'number,mergeable', '--limit', '1'], { token, caller: 'findOpenPr' });
    const arr = JSON.parse(out || '[]');
    const p = Array.isArray(arr) ? arr[0] : null;
    return p && p.number ? { number: p.number, mergeable: p.mergeable || null } : null;
}

/**
 * base 宛ての open な PR の一覧（`gh pr list`・1 回）。EPIC の topic → develop の PR の競合の見張りに使う（#3341）。
 * どれが EPIC の PR かは epic-pr.js の topicPrForEpic が決める（本文の目印・`Refs #N` を見るので本文も取る）。
 * @returns {Promise<Array<{number:number, headRefName:string, mergeable:(string|null), body:string}>>}
 */
async function listOpenTopicPrs(repo, base, token, deps = {}) {
    const ghFn = deps.gh || gh;
    const out = await ghFn(['pr', 'list', '--repo', repo, '--base', base, '--state', 'open',
        '--json', 'number,headRefName,mergeable,body', '--limit', '100'], { token, caller: 'listOpenTopicPrs' });
    const arr = JSON.parse(out || '[]');
    return (Array.isArray(arr) ? arr : []).filter((p) => p && p.number && String(p.headRefName || '').startsWith('topic/'))
        .map((p) => ({ number: p.number, headRefName: p.headRefName, mergeable: p.mergeable || null, body: String(p.body || '') }));
}

module.exports = {
    getEpicMergeFacts, listPrFeedbackSources, listSubIssueBodies, findMergedTopicPr, findOpenPr, listOpenTopicPrs,
    botToken, readToken, boardToken, gh, withLargeFieldsInFiles, tokenKindOf, deliverCiFailures, ghWithReadFallback, getReadExhaustion, onReadExhaustion,
    getProject, getFields, listItems, listItemsRest, listItemsMemoized, invalidateItemsMemo, archiveItem, normalizeProjectItem, findItemId, addIssue, setField, applyIntents, branchExists, addAssignees, updateIssueBody,
    setPriority, PRIORITY_FIELD_FALLBACK, parentIssueNumber, hideOutsideTitles, getHostThreads, getHostOthers,
    botIdentity, findPrForIssue, selectClosingPr, selectHeadPr, hasMergedHeadPr,
    getGateContext, hasMergedPullRequest, getMergeFacts, REPO_ROOT,
    getMergedPr, listPrFiles, listDeployRuns, listRunJobs, isCommitIn,
    getPrInfo, getIssueLabels, getIssueBody, editLabels, setPrDraft, upsertStickyComment, upsertMarkedComment,
    applyUpsertPlan, applyCommentPlans,
    listIssueComments,
    getRepoPermission,
    getIssueAuthorship,
    findOutsideText,
    addLabelEnsured,
    clearAiStatus,
    resolvePermissions,
    setTrustLog,
    postIssueComment, createIssue, listOpenIssuesByLabel, searchOpenIssuesByText, searchIssuesByTitle, listClosedIssueNumbers, getIssueStates, getIssueMeta, closeIssue, getViewOrder,
    setDateField, getBoardEnrichment, ciOf, getHitlActivity, getHitlUnlabels, getIssueHitlUnlabels, getHitlEvents, listHeadPrs, getRateLimit,
    getParentIssueNumber, getPrMergeFacts, mergePr, listPrReviews,
    getPrMergeStatus,
    getEpicPrFacts, createDraftPr, createBranchFrom, putImagesOnBranch, deleteBranch, updateIssueText, getBodyRevisions, updatePrBody, listRecentMergedPrs,
};
