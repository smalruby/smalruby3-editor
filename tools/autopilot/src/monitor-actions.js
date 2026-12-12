'use strict';
/**
 * monitor-actions.js — モニターの操作（POST）の失敗の記録と、時間のかかる操作を後ろで続ける仕組み（#2873・EPIC #2861）。
 *
 * - 失敗した POST（状態 400 以上）を、いつ・どの Issue・何の操作・エラーの要旨と、送られた body の形（値なし）・
 *   User-Agent の頭・`?async=1` の有無（#3551）で残す。人間はあとから
 *   `GET /board` の `actions.failures` で見られる。文は {@link sanitizeForSurface} を通して秘密を伏せる。
 * - 時間のかかる操作（答える・任せる・EPIC のマージなど）は、`?async=1` を付けて呼ばれたら 202 を先に返し、
 *   処理は後ろで続ける。済んだかどうかは `actions.jobs` に載る（ブラウザは `GET /board` を読むだけ。
 *   新しい定期ポーリングで GitHub を読まない・`.claude/rules/autopilot/github-api.md`）。
 *   `async` を付けない呼び出しは今までどおり処理が済んでから応答する（クライアントを変えるまでの互換）。
 *
 * 「いまはできない」の断り（tick の busy・起動待ちの 503・処理中の二度押しなど。待てば通るもの）は、各口が本文に
 * `notNow: true` を付けて返し、ここでは失敗の一覧に記録しない（{@link isNotNowRefusal}・#3026）。
 * 失敗の一覧は「人間か AI が直す必要のある失敗」だけにする。
 *
 * 失敗の記録は直近の 50 件を daemon の状態の置き場へ書き出し、再起動しても残す（#2875。後ろの処理はメモリだけ）。
 * 失敗には daemon のログの該当の行も添える（「AI に調べてもらう」の依頼文に使う）。各口のコードは変えず、
 * startHttp のルーティングの手前の 1 か所で応答を写して記録する（あとから足される POST にも自動でかかる）。
 *
 * 断った操作（失敗と「いまはできない」の断りの両方）は、daemon のログにも 1 行書く（{@link actionLogLine}・#3029）。
 * 400 で断った操作は各口がログに書かないので、書かないと依頼文の「daemon のログ」にその操作の行が入らない。
 * 「いまはできない」の断りも、一覧には載せないが、調べる材料としてログには残す。
 */

const fs = require('fs');
const path = require('path');
const { sanitizeForSurface, failureRequestInfo, REQUEST_SHAPE_MAX_CHARS, REQUEST_UA_MAX_CHARS } = require('./phases');
const { logLinesNear, failureEndpoint } = require('./monitor-failures');

/** 残す失敗の件数（新しいものから） */
const ACTION_FAILURE_LIMIT = 50;

/** 残す「済んだ」後ろの処理の件数。走っている処理は数えずに全部残す */
const ACTION_JOB_LIMIT = 50;

/** 失敗の文の長さの上限（一覧の行に出す要旨。全文は daemon のログ） */
const ACTION_ERROR_MAX_CHARS = 600;

/**
 * `?async=1` で後ろへ回してよい操作。GitHub への書き込みが重なり、応答まで数秒〜十数秒かかるもの。
 * /pause など、その場で答えを使う口は入れない。
 */
const BACKGROUND_ACTION_PATHS = new Set([
    '/answer', '/delegate',
    '/release-check/review', '/release-check/close',
    '/later', '/priority', '/refresh', '/tick',
]);

/**
 * 「いまはできない」の断りに使う状態（#3026）。409 = 処理中・もう走っている、503 = 起動待ち。
 * これ以外（400 の不正な依頼・500・GitHub の失敗）は、印があっても直す必要のある失敗として記録する。
 */
const NOT_NOW_STATUSES = new Set([409, 503]);

/**
 * 「いまはできない」の断りか（#3026）。待てば通るので、失敗の一覧には載せない（トーストだけ）。
 * 各口が本文に `notNow: true` を付けて返したものだけを数える（409 にも「PR が無い」など直す必要のある断りがあるため、
 * 状態だけでは決めない）。
 * @param {number} status 応答の状態
 * @param {string} raw 応答の本文
 * @returns {boolean}
 */
function isNotNowRefusal(status, raw) {
    if (!NOT_NOW_STATUSES.has(Number(status))) return false;
    try {
        const j = JSON.parse(String(raw || ''));
        return Boolean(j && typeof j === 'object' && j.notNow === true);
    } catch {
        return false;
    }
}

/**
 * 操作の名前（記録とモニターの表示用）。
 * @param {string} pathname
 * @returns {string} 例 `answer`・`release-check/merge-check`
 */
function actionNameFor(pathname) {
    const s = String(pathname || '').replace(/^\/+/, '');
    return s || 'unknown';
}

/**
 * 後ろへ回すか。POST・`?async=1`・{@link BACKGROUND_ACTION_PATHS} のどれも満たすときだけ。
 * @param {string} method
 * @param {URL} url
 * @returns {boolean}
 */
function wantsBackground(method, url) {
    return method === 'POST' && url.searchParams.get('async') === '1' && BACKGROUND_ACTION_PATHS.has(url.pathname);
}

/**
 * 応答の本文からエラーの要旨を取る。人間向けの `message`（日本語の案内）を先に、無ければ `error`。
 * @param {string} raw 応答の本文
 * @returns {string}
 */
function errorTextFromBody(raw) {
    const text = String(raw || '');
    try {
        const j = JSON.parse(text);
        if (j && typeof j === 'object') return String(j.message || j.error || '');
    } catch { /* JSON でなければ本文そのもの */ }
    return text;
}

/**
 * JSON の本文から `issue`（正の整数）を取る。JSON でない・無いときは null。
 * @param {string} raw
 * @returns {number|null}
 */
function issueFromJson(raw) {
    try {
        const j = JSON.parse(String(raw || ''));
        const n = j && typeof j === 'object' ? Number(j.issue) : NaN;
        return Number.isInteger(n) && n > 0 ? n : null;
    } catch {
        return null;
    }
}

/**
 * どの Issue の操作か。応答の `issue`（各口が入れて返す）→ URL の `?issue=` → 要求の本文の `issue` の順。
 * 失敗の応答（`{error}` だけ）には issue が入らない口が多いので、要求の本文まで見る。
 * @param {URL} url
 * @param {string} raw 応答の本文
 * @param {string} [requestRaw] 要求の本文（{@link peekRequestBody} で写したもの）
 * @returns {number|null}
 */
function issueOf(url, raw, requestRaw = '') {
    const fromResponse = issueFromJson(raw);
    if (fromResponse !== null) return fromResponse;
    const q = Number(url && url.searchParams.get('issue'));
    if (Number.isInteger(q) && q > 0) return q;
    return issueFromJson(requestRaw);
}

/** 要求の本文を写す上限（issue を拾うだけ。これより大きい本文は写さない。各口の上限はそれぞれの口が守る） */
const REQUEST_PEEK_MAX_BYTES = 64 * 1024;

/**
 * 要求の本文を横から写す（どの Issue の操作かを失敗の記録に残すため）。各口は本文を同じ tick のうちに
 * `req.on('data')` で読み始めるので、ここで先に聞いても同じ chunk が両方に届き、口の読み取りは変わらない。
 * @param {object} req http.IncomingMessage
 * @returns {Function} () => 写した本文（上限を超えたら ''）。`.bytes()` で受け取ったバイト数を返す（#3551）
 */
function peekRequestBody(req) {
    const chunks = [];
    let size = 0;
    if (req && typeof req.on === 'function') {
        req.on('data', (c) => {
            size += c.length;
            if (size <= REQUEST_PEEK_MAX_BYTES) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(String(c)));
        });
    }
    const read = () => (size > REQUEST_PEEK_MAX_BYTES ? '' : Buffer.concat(chunks).toString('utf8'));
    // 写さなかった本文（上限を超えた・応答が読む前に返った）を「空」と取りちがえないため（#3551）
    read.bytes = () => size;
    return read;
}

/**
 * 済んだ後ろの処理の結果から、モニターが結果のトーストに使う値だけを拾う（#2874）。
 * 本文をそのまま載せると秘密や長い文が `GET /board` に出るので、決めた名前の短い値だけにする。
 * @param {string} raw 応答の本文
 * @returns {object|null} 例 `{nextPhase:'implement'}`・`{closed:true, pr:12}`。拾うものが無ければ null
 */
function pickJobResult(raw) {
    let j;
    try { j = JSON.parse(String(raw || '')); } catch { return null; }
    if (!j || typeof j !== 'object' || Array.isArray(j)) return null;
    const out = {};
    for (const k of JOB_RESULT_KEYS) {
        const v = j[k];
        if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) out[k] = v;
        else if (typeof v === 'string' && v) out[k] = sanitizeForSurface(v, 120);
        else if (Array.isArray(v)) out[k] = v.slice(0, 5).map((x) => sanitizeForSurface(String(x), 200));
    }
    return Object.keys(out).length ? out : null;
}

/** {@link pickJobResult} が拾う名前（各口の成功の応答の値・トーストの文に使う） */
const JOB_RESULT_KEYS = ['nextPhase', 'closed', 'pr', 'failed', 'ng', 'later', 'priority', 'skipped', 'minRemaining', 'ran', 'paused'];

/**
 * 誤りの文を表に出す形にそろえる（空白を 1 つに詰め、秘密を伏せ、長さで切る）。失敗の一覧と、一覧に載せない
 * 「いまはできない」の断りの job の文で同じ形にする（#3026）。
 * @param {*} error
 * @returns {string}
 */
function surfaceErrorText(error) {
    return sanitizeForSurface(String(error || '').replace(/\s+/g, ' ').trim(), ACTION_ERROR_MAX_CHARS);
}

/**
 * 断った操作を daemon のログに書く 1 行（#3029）。操作・#番号・HTTP の状態・エラーの要旨。
 * daemon のログのファイル（stderr）にはそのまま書かれるので、ここで秘密を伏せる（{@link surfaceErrorText}）。
 * @param {object} p { action, issue, status, error, notNow }
 * @returns {string} 例 `action failed: POST /priority #12 400 priority is required`
 */
function actionLogLine({ action, issue = null, status, error = '', notNow = false }) {
    const head = notNow ? 'action refused (not now):' : 'action failed:';
    const parts = [head, failureEndpoint(action)];
    if (Number.isInteger(issue)) parts.push('#' + issue);
    parts.push(String(Number(status) || 0));
    const text = surfaceErrorText(error);
    if (text) parts.push(text);
    return parts.join(' ');
}

/**
 * 失敗の記録の `request`（送られた body の形・User-Agent の頭・`?async=1` の有無・#3551）を読む形にそろえる。
 * 形の合わないもの・無いもの（#3551 より前の記録）は null。読み直すときも秘密を伏せ直す。
 * @param {*} r
 * @returns {{shape:string, userAgent:string, async:boolean}|null}
 */
function normalizeRequestInfo(r) {
    if (!r || typeof r !== 'object' || typeof r.shape !== 'string') return null;
    return {
        shape: sanitizeForSurface(r.shape, REQUEST_SHAPE_MAX_CHARS * 2),
        userAgent: sanitizeForSurface(String(r.userAgent || ''), REQUEST_UA_MAX_CHARS * 2),
        async: r.async === true,
    };
}

/**
 * 失敗の 1 件。文は秘密を伏せて切る。`logLines` は daemon のログの該当の行（daemon-log.js が伏せたもの。依頼文に使う・#2875）。
 * `request` は送られた要求の手がかり（body の形・User-Agent の頭・`?async=1`。値は残さない・#3551）。
 * @param {object} p { id, atMs, action, issue, status, error, jobId, logLines, request }
 * @returns {{id:string, at:string, action:string, issue:number|null, status:number, error:string, jobId:(string|null), logLines:Array, request:(object|null)}}
 */
function failureEntry({ id = null, atMs, action, issue = null, status, error, jobId = null, logLines = [], request = null }) {
    return {
        id: id === null ? 'f' + Number(atMs).toString(36) : String(id),
        at: new Date(atMs).toISOString(),
        action: String(action || 'unknown'),
        issue: Number.isInteger(issue) ? issue : null,
        status: Number(status) || 0,
        error: surfaceErrorText(error),
        jobId,
        logLines: (Array.isArray(logLines) ? logLines : []).filter((l) => l && typeof l === 'object').map((l) => ({ at: String(l.at), text: sanitizeForSurface(String(l.text || ''), 600) })),
        request: normalizeRequestInfo(request),
    };
}

/**
 * 新しいものを先頭に足して上限で切る（元の配列は変えない）。
 * @param {Array} list
 * @param {*} entry
 * @param {number} limit
 * @returns {Array}
 */
function pushCapped(list, entry, limit) {
    return [entry, ...(list || [])].slice(0, Math.max(0, limit));
}

/**
 * 保存しておいた失敗の一覧を読む形にそろえる（再起動しても残す・#2875）。形の合わないものは捨てる。
 * @param {*} raw ファイルの JSON
 * @param {number} limit
 * @returns {Array<object>}
 */
function restoreFailures(raw, limit = ACTION_FAILURE_LIMIT) {
    const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.failures) ? raw.failures : []);
    return list
        .filter((f) => f && typeof f === 'object' && typeof f.id === 'string' && f.id && Number.isFinite(Date.parse(f.at)))
        .map((f) => failureEntry({ ...f, atMs: Date.parse(f.at) }))
        .slice(0, Math.max(0, limit));
}

/**
 * 失敗と後ろの処理の置き場（daemon）。時計は引数で受ける。
 * 失敗は `file` があれば書き出し、次の起動で読み直す（直近 {@link ACTION_FAILURE_LIMIT} 件・#2875）。後ろの処理はメモリだけ。
 * @param {object} [opts] { now, failureLimit, jobLimit, logLines: () => daemon のログの行, file, fsImpl, log }
 * @returns {{recordFailure:Function, noteRefusal:Function, dismissFailure:Function, clearFailures:Function, startJob:Function, finishJob:Function, isRunning:Function, snapshot:Function}}
 */
function createActionLog({ now = () => Date.now(), failureLimit = ACTION_FAILURE_LIMIT, jobLimit = ACTION_JOB_LIMIT, logLines = null, file = null, fsImpl = fs, log = () => {} } = {}) {
    let failures = [];
    let jobs = []; // 新しい順
    let seq = 0;
    let fseq = 0;

    if (file) {
        try { failures = restoreFailures(JSON.parse(fsImpl.readFileSync(file, 'utf8')), failureLimit); } catch { failures = []; }
    }

    function save() {
        if (!file) return;
        try {
            fsImpl.mkdirSync(path.dirname(file), { recursive: true });
            fsImpl.writeFileSync(file, JSON.stringify({ failures }, null, 2));
        } catch (e) {
            // 記録の書き出しの失敗で操作を止めない
            log(`action failures: save failed: ${(e && e.message) || e}`);
        }
    }

    /** daemon のログに 1 行書く（#3029）。ログの失敗で操作・記録を止めない */
    function writeLog(p) {
        try { log(actionLogLine(p)); } catch { /* 書けなくても続ける */ }
    }

    /** 一覧に載せない「いまはできない」の断りを、daemon のログにだけ残す（#3029） */
    function noteRefusal(p) {
        writeLog({ ...p, notNow: true });
    }

    function recordFailure(p) {
        const atMs = now();
        fseq += 1;
        // 先にログへ書く。書いた行が下の logLinesNear に入り、依頼文の「daemon のログ」に載る
        writeLog({ ...p, notNow: false });
        let near = [];
        try { near = typeof logLines === 'function' ? logLinesNear(logLines(), atMs) : []; } catch { near = []; }
        const e = failureEntry({ ...p, id: `f${atMs.toString(36)}-${fseq}`, atMs, logLines: near });
        failures = pushCapped(failures, e, failureLimit);
        save();
        return e;
    }

    /** 失敗を 1 件片づける（一覧から消す）。消したら true */
    function dismissFailure(id) {
        const before = failures.length;
        failures = failures.filter((f) => f.id !== String(id));
        if (failures.length === before) return false;
        save();
        return true;
    }

    /** 失敗をすべて片づける。消した件数 */
    function clearFailures() {
        const n = failures.length;
        failures = [];
        if (n) save();
        return n;
    }

    function startJob({ action, issue = null }) {
        seq += 1;
        const id = `j${now().toString(36)}-${seq}`;
        jobs = [{ id, action: String(action || 'unknown'), issue, status: 'running', startedAt: new Date(now()).toISOString(), finishedAt: null, code: null, error: null, result: null, notNow: false }, ...jobs];
        return id;
    }

    function finishJob(id, { status, body = '', issue = null, request = null }) {
        const job = jobs.find((j) => j.id === id);
        if (!job || job.status !== 'running') return;
        const failed = !(Number(status) < 400);
        if (job.issue === null && Number.isInteger(issue)) job.issue = issue;
        job.status = failed ? 'failed' : 'done';
        job.code = Number(status) || 0;
        job.finishedAt = new Date(now()).toISOString();
        if (!failed) job.result = pickJobResult(body);
        if (failed && isNotNowRefusal(job.code, body)) {
            // 「いまはできない」の断り（#3026）: 一覧に載せず、モニターのトーストの文だけを残す
            job.notNow = true;
            job.error = surfaceErrorText(errorTextFromBody(body));
            noteRefusal({ action: job.action, issue: job.issue, status: job.code, error: errorTextFromBody(body) });
        } else if (failed) {
            const e = recordFailure({ action: job.action, issue: job.issue, status: job.code, error: errorTextFromBody(body), jobId: id, request });
            job.error = e.error;
        }
        // 走っているものは全部、済んだものは新しい順に上限まで
        let kept = 0;
        jobs = jobs.filter((j) => j.status === 'running' || ++kept <= jobLimit);
    }

    /** 同じ Issue の同じ操作が後ろで走っているか（二重に受け付けない・#2874） */
    function isRunning(action, issue) {
        return jobs.some((j) => j.status === 'running' && j.action === String(action) && j.issue === issue);
    }

    function snapshot() {
        return {
            failures: failures.map((f) => ({ ...f, logLines: f.logLines.map((l) => ({ ...l })), request: f.request ? { ...f.request } : null })),
            jobs: jobs.map((j) => ({ ...j })),
        };
    }

    return { recordFailure, noteRefusal, dismissFailure, clearFailures, startJob, finishJob, isRunning, snapshot };
}

/**
 * 応答の代わり（後ろの処理が書く先）。各口は `res.writeHead` / `res.end` しか使わないので、その形だけ持つ。
 * end で 1 回だけ onDone({status, body}) を呼ぶ。
 * @param {Function} onDone
 * @returns {object}
 */
function captureResponse(onDone) {
    let done = false;
    const res = {
        statusCode: 200,
        headersSent: false,
        setHeader() {},
        getHeader() { return undefined; },
        writeHead(code) { res.statusCode = code; res.headersSent = true; return res; },
        write() { return true; },
        end(body) {
            if (done) return;
            done = true;
            res.headersSent = true;
            onDone({ status: res.statusCode, body: body === undefined ? '' : String(body) });
        },
    };
    return res;
}

/**
 * 本物の応答を変えずに、状態と本文を写す（end のときに onDone）。
 * @param {object} res http.ServerResponse
 * @param {Function} onDone
 * @returns {object} res
 */
function tapResponse(res, onDone) {
    const origEnd = res.end;
    res.end = function end(body, ...rest) {
        const r = origEnd.call(this, body, ...rest);
        try {
            onDone({ status: res.statusCode, body: body === undefined || typeof body === 'function' ? '' : String(body) });
        } catch { /* 記録の失敗で応答を止めない */ }
        return r;
    };
    return res;
}

/**
 * POST を記録しながらルーティングへ渡す（startHttp の守りのあとの 1 か所で呼ぶ）。
 * - `?async=1` の時間のかかる操作: 202 `{accepted, jobId, action}` を先に返し、route は応答の代わりに書く。
 *   同じ Issue（URL の `?issue=`）の同じ操作が後ろで走っていれば、409 で断る（GitHub に同じコメントを二重に書かない・#2874）。
 *   この断りは「いまはできない」の断り（`notNow: true`）なので、記録しない（#3026）。
 * - ほかの POST: 本物の応答を写し、失敗（400 以上）なら記録する。ただし「いまはできない」の断り
 *   （{@link isNotNowRefusal}）は記録しない（#3026）。後ろの処理の結果も同じ（`finishJob`）。
 * - どちらの断りも daemon のログには 1 行書く（{@link actionLogLine}・#3029）。
 * - GET・actionLog が無いとき: そのまま route に渡す。
 * @param {object} req
 * @param {object} res
 * @param {URL} url
 * @param {object|null} actionLog {@link createActionLog}
 * @param {Function} route (req, res, url) => void
 * @returns {*}
 */
function trackHttpAction(req, res, url, actionLog, route) {
    if (!actionLog || req.method !== 'POST') return route(req, res, url);
    const action = actionNameFor(url.pathname);
    const requestBody = peekRequestBody(req);
    // 失敗したときだけ使う、要求の手がかり（body の形・User-Agent の頭・?async=1。値は残さない・#3551）
    const requestInfo = () => failureRequestInfo({
        body: requestBody(),
        bodyBytes: Math.max(requestBody.bytes(), Number(req.headers && req.headers['content-length']) || 0),
        userAgent: req.headers && req.headers['user-agent'],
        async: url.searchParams.get('async') === '1',
    });
    if (wantsBackground(req.method, url)) {
        const busyIssue = issueOf(url, '');
        if (busyIssue !== null && actionLog.isRunning && actionLog.isRunning(action, busyIssue)) {
            const message = '#' + busyIssue + ' は処理中です';
            if (actionLog.noteRefusal) actionLog.noteRefusal({ action, issue: busyIssue, status: 409, error: message });
            res.writeHead(409, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ error: 'busy', message, issue: busyIssue, action, notNow: true }));
            return undefined;
        }
        const jobId = actionLog.startJob({ action, issue: issueOf(url, '') });
        const fake = captureResponse(({ status, body }) => actionLog.finishJob(jobId, {
            status, body, issue: issueOf(url, body, requestBody()), request: Number(status) < 400 ? null : requestInfo(),
        }));
        res.writeHead(202, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ accepted: true, jobId, action }));
        try {
            const r = route(req, fake, url);
            if (r && typeof r.catch === 'function') r.catch((e) => fake.writeHead(500).end(JSON.stringify({ error: String((e && e.message) || e) })));
        } catch (e) {
            fake.writeHead(500).end(JSON.stringify({ error: String((e && e.message) || e) }));
        }
        return undefined;
    }
    tapResponse(res, ({ status, body }) => {
        if (status < 400) return;
        const p = { action, issue: issueOf(url, body, requestBody()), status, error: errorTextFromBody(body) };
        if (!isNotNowRefusal(status, body)) actionLog.recordFailure({ ...p, request: requestInfo() });
        else if (actionLog.noteRefusal) actionLog.noteRefusal(p);
    });
    return route(req, res, url);
}

module.exports = {
    ACTION_FAILURE_LIMIT, ACTION_JOB_LIMIT, ACTION_ERROR_MAX_CHARS, BACKGROUND_ACTION_PATHS, REQUEST_PEEK_MAX_BYTES, JOB_RESULT_KEYS,
    NOT_NOW_STATUSES, isNotNowRefusal, actionLogLine, actionNameFor, pickJobResult, wantsBackground, errorTextFromBody, surfaceErrorText, issueFromJson, issueOf, peekRequestBody, failureEntry, pushCapped,
    restoreFailures, createActionLog, captureResponse, tapResponse, trackHttpAction, normalizeRequestInfo,
};
