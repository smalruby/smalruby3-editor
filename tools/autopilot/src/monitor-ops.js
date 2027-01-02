'use strict';
/**
 * monitor-ops.js — モニターの操作（POST）の一覧と、「押したらすぐ反応し、終わったらトーストで知らせる」部品の
 * 判断の純粋関数（#2874・EPIC #2861・`docs/autopilot/design-system.md` 11 節）。
 *
 * - {@link MONITOR_OPERATIONS} がモニターの操作の一覧の正。モニターの POST はすべて `runOp` を通し、
 *   `test/monitor-ops.test.js` が HTML の中の POST とこの一覧が食い違わないことを確かめる（漏れの検出）。
 * - `OPS_CLIENT_FNS` はモニターへ `fn.toString()` で埋め込むので、**モジュールの外を参照しない**
 *   （埋め込む関数どうしの呼び出しはよい）。
 * - 後ろで続ける操作（`?async=1`）の終わりは、daemon の `GET /board` の `actions.jobs` を読んで知る
 *   （新しい定期ポーリングは足さない・`.claude/rules/autopilot/github-api.md`）。
 */

/** 成功のトーストが消えるまで（design-system.md 11 節のトークン。モックアップで 2.6 秒から延ばした） */
const TOAST_OK_MS = 4000;

/** 失敗のトーストが消えるまで（失敗は一覧にも残るので、✕ で閉じるまで残すほど長くしない） */
const TOAST_ERR_MS = 10000;

/** 成功したボタンの地を光らせる長さ（1 回きり） */
const OP_FLASH_MS = 1200;

/**
 * モニターの操作の一覧（daemon の口ごと）。`op` は口のパスから先頭の / を外した名前で、
 * daemon の失敗の記録・後ろの処理の `action`（`monitor-actions.js` の `actionNameFor`）と同じ。
 * `background: true` は `?async=1` で受け付けだけ先に返してもらう操作（`BACKGROUND_ACTION_PATHS` の中から、
 * 結果をその場で使わないものだけを選ぶ。/later・/priority・/refresh は応答の値で画面を直すので待つ）。
 * 新しい操作を足すときは、ここと `runOp` の呼び出しを対で足す（テストが食い違いを落とす）。
 */
const MONITOR_OPERATIONS = [
    { op: 'delegate', label: 'AI に任せる', background: true },
    { op: 'answer', label: '質問に答える', background: true },
    { op: 'release-check/review', label: '確認の結果を送る', background: true },
    { op: 'release-check/draft', label: '確認の書きかけを保存する', background: false },
    { op: 'release-check/merge-check', label: 'GitHub で開く前に確かめる', background: false },
    { op: 'release-check/close', label: 'EPIC を閉じる', background: true },
    { op: 'release-check/ai-redo', label: 'AI の回からやり直す', background: false },
    { op: 'release-check/undo', label: '答えを渡すのを取り消す', background: false },
    { op: 'epic-turn/answered', label: '相談に答えたと知らせる', background: false },
    { op: 'screen-check/open', label: '画面を見る', background: false },
    { op: 'screen-check/switch', label: '画面の確認に替える', background: false },
    { op: 'screen-check/new-issue', label: '書きかけを新しい Issue にする', background: false },
    { op: 'host-turn/check', label: 'GitHub を見直す', background: false },
    { op: 'finished/seen', label: '済みを見たと覚える', background: false },
    { op: 'aside', label: '「いまはやらない」に移す・戻す', background: false },
    { op: 'design/ask', label: '設計を頼む', background: false },
    { op: 'design/draft', label: '相談の書きかけを保存する', background: false },
    { op: 'design/answer', label: '相談の答えを送る', background: false },
    { op: 'design/back', label: '設計を前の答えまで戻す', background: false },
    { op: 'design/quit', label: '設計をやめる', background: false },
    { op: 'design/withdraw', label: 'ホストへの頼みを取り下げる', background: false },
    { op: 'design/host', label: '設計の続きをホストに頼む', background: false },
    { op: 'design/seen', label: '設計中に閉じられた知らせを消す', background: false },
    { op: 'design-order/sync', label: '設計の順番を読み直す', background: false },
    { op: 'tick', label: 'tick を走らせる', background: true },
    { op: 'resolve-conflict', label: 'コンフリクトを解消する', background: false },
    { op: 'later', label: 'あとでやるを切りかえる', background: false },
    { op: 'priority', label: '優先度を変える', background: false },
    { op: 'refresh', label: 'GitHub から読み直す', background: false },
    { op: 'current-status', label: '現在地を作る', background: false },
    { op: 'pause', label: '一時停止する', background: false },
    { op: 'resume', label: '再開する', background: false },
    { op: 'force-resume', label: '強制再開する', background: false },
    { op: 'scheduler', label: '並列の上限を変える', background: false },
    { op: 'blocked/answer', label: '止まっている worker に答える', background: false },
    { op: 'tasks/draft', label: 'タスクの下書きを作る', background: false },
    { op: 'tasks/last-done', label: 'タスクの最後にすることを済みにする', background: false },
    { op: 'talks', label: '話したことを AI に渡す', background: false },
    { op: 'talks/ask', label: '作業の所で聞く・頼む', background: false },
    { op: 'talks/send', label: '話したことを、いまの作業に送る', background: false },
    { op: 'talks/got', label: '答えを読んだことにする', background: false },
    { op: 'talks/seen', label: '答えを見たことにする', background: false },
    { op: 'talks/again', label: '読むのをもう一度頼む', background: false },
    { op: 'talks/pick', label: '話したことの種類を替える', background: false },
    { op: 'talks/answer', label: '聞かれたことに答える', background: false },
    { op: 'talks/choose', label: 'AI の案を選ぶ', background: false },
    { op: 'talks/split', label: '頼みを分ける', background: false },
    { op: 'talks/first', label: '案を先に見るかを選ぶ', background: false },
    { op: 'talks/propose', label: '作る前の案を頼む', background: false },
    { op: 'talks/unknown', label: '「まだ分からない」にする', background: false },
    { op: 'talks/draft', label: '話したことの書きかけを保存する', background: false },
    { op: 'talks/mark', label: '公開しない言葉をどうするか決める', background: false },
    { op: 'talks/images', label: '画像を公開するか選ぶ', background: false },
    { op: 'talks/make', label: '話したことを GitHub に作る', background: false },
    { op: 'talks/task', label: '定期タスクを作る画面を開く', background: false },
    { op: 'talks/handed', label: 'ホストに渡したことにする', background: false },
    { op: 'talks/add', label: '話したことを EPIC に足す', background: false },
    { op: 'talks/return', label: '設計に戻す', background: false },
    { op: 'talks/summary', label: 'まとめを本文に足す', background: false },
    { op: 'talks/go-on', label: '続きから動かす', background: false },
    { op: 'talks/later', label: 'あとの EPIC に入れる', background: false },
    { op: 'talks/stop', label: '話したことをやめる', background: false },
    { op: 'talks/close', label: '話したことを言い直す', background: false },
    { op: 'talks/remove', label: '話したことを消す', background: false },
    { op: 'learnings/pr', label: '学びの PR を作る', background: false },
    { op: 'learnings/check', label: '学びの PR を確かめる', background: false },
    { op: 'failures/dismiss', label: '失敗を片づける', background: false },
    { op: 'failures/clear', label: '失敗をすべて片づける', background: false },
];

/** 操作の名前 → 人間の言葉（トーストと「処理中」の札に出す） */
const OP_LABELS = Object.fromEntries(MONITOR_OPERATIONS.map((o) => [o.op, o.label]));

/**
 * 操作の鍵。同じ鍵の操作は同時に 1 つだけ（通信中・後ろで処理中のあいだは押せない）。
 * @param {string} op 例 `delegate`
 * @param {number|string|null} [issue] Issue の番号（Issue に結びつかない操作は省く）
 * @returns {string} 例 `delegate:2814`・`tick`
 */
function opKey(op, issue) {
    return issue === undefined || issue === null || issue === '' ? String(op) : String(op) + ':' + String(issue);
}

/**
 * 口の URL。後ろで続ける操作は `async=1` と `issue` を付ける（daemon が同じ Issue の同じ操作を二重に受け付けないため、
 * 本文を読む前に Issue を知れるよう URL にも載せる）。
 * @param {string} op
 * @param {object} [o] { query: {名前: 値}, background: boolean, issue }
 * @returns {string} 例 `/delegate?async=1&issue=7`
 */
function opUrl(op, o) {
    const opts = o || {};
    const params = [];
    const q = opts.query || {};
    for (const k of Object.keys(q)) {
        if (q[k] === undefined || q[k] === null) continue;
        params.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(q[k])));
    }
    if (opts.background) {
        params.push('async=1');
        if (opts.issue !== undefined && opts.issue !== null && !Object.prototype.hasOwnProperty.call(q, 'issue')) {
            params.push('issue=' + encodeURIComponent(String(opts.issue)));
        }
    }
    return '/' + op + (params.length ? '?' + params.join('&') : '');
}

/**
 * 描き直したボタンがどの操作のものか（通信中・処理中の形を描き直しのあとにも保つため）。
 * 行は 5 秒ごとに作り直すので、ボタンの要素ではなく、この鍵で覚える。
 * @param {object} c { id, act, issue, fyAct, opKey }（ボタンの id・data-act・data-issue・作業机の行の動詞・data-op-key）
 * @returns {string|null} 操作の鍵。操作のボタンでなければ null
 */
function opKeyForControl(c) {
    const x = c || {};
    if (x.opKey) return String(x.opKey);
    const ids = { ticknow: 'tick', refreshboard: 'refresh', csmake: 'current-status', pause: 'pause', resume: 'resume' };
    if (x.id && ids[x.id]) return ids[x.id];
    const issue = x.issue === undefined || x.issue === null || x.issue === '' ? null : Number(x.issue);
    const acts = { 'hg-check': 'host-turn/check', 'turn-answered': 'epic-turn/answered', 'undo-handover': 'release-check/undo', delegate: 'delegate', 'rel-collect': 'delegate', 'ans-go': 'answer', 'ans-rec': 'answer', 'ans-save': 'answer' };
    if (acts[x.act]) return opKey(acts[x.act], issue);
    // 作業机の行のボタン（fy-ask）と「行う」（fy-do）は、行の動詞の操作として扱う
    if (x.act === 'fy-do' || x.act === 'fy-ask') {
        const fy = { delegate: 'delegate', 'merge-epic': 'release-check/merge-check', 'close-epic': 'release-check/close', resolve: 'resolve-conflict' };
        return fy[x.fyAct] ? opKey(fy[x.fyAct], issue) : null;
    }
    return null;
}

/**
 * 見守っている後ろの処理（このページで受け付けてもらったもの）を、`GET /board` の `actions.jobs` と突き合わせる。
 * daemon の記録に無いものを「消えた」とみなすのは、受け付けてもらったあとに読み始めた `/board` のときだけ
 * （受け付けより前に読み始めた `/board` には、まだ載っていないことがあるため）。
 * @param {Array<{jobId:string, at:number}>} watched 見守っているもの（at = 受け付けてもらった時刻 ms）
 * @param {Array<object>} jobs `actions.jobs`
 * @param {number} [askedAt] その `/board` を読み始めた時刻 ms（省くと、無いものはすべて消えたとみなす）
 * @returns {{settled:Array<{watch:object, job:object}>, lost:Array<object>, pending:Array<object>}}
 *   settled = 済んだ（成功も失敗も）・lost = daemon の記録に無い（再起動で消えた）・pending = まだ走っている
 */
function settleWatchedJobs(watched, jobs, askedAt) {
    const byId = {};
    for (const j of jobs || []) if (j && j.id) byId[j.id] = j;
    const out = { settled: [], lost: [], pending: [] };
    for (const w of watched || []) {
        const j = byId[w.jobId];
        if (!j) {
            if (askedAt !== undefined && askedAt !== null && !(Number(w.at) <= Number(askedAt))) out.pending.push(w);
            else out.lost.push(w);
        }
        else if (j.status === 'running') out.pending.push(w);
        else out.settled.push({ watch: w, job: j });
    }
    return out;
}

/**
 * 後ろで走っている操作の鍵（ほかのタブ・前に押したものも含む）。その鍵のボタンは押せなくする。
 * @param {Array<object>} jobs `actions.jobs`
 * @returns {string[]}
 */
function runningJobKeys(jobs) {
    return (jobs || []).filter((j) => j && j.status === 'running').map((j) => opKey(j.action, j.issue));
}

/**
 * 行の「処理中」の札に出す文（Issue ごと）。
 * @param {Array<object>} jobs `actions.jobs`
 * @param {object} labels 操作の名前 → 人間の言葉（{@link OP_LABELS}）
 * @returns {object} { [issue]: '質問に答える・AI に任せる' }
 */
function runningJobsByIssue(jobs, labels) {
    const out = {};
    for (const j of jobs || []) {
        if (!j || j.status !== 'running' || j.issue === null || j.issue === undefined) continue;
        const label = (labels && labels[j.action]) || j.action;
        out[j.issue] = out[j.issue] ? (out[j.issue].split('・').indexOf(label) >= 0 ? out[j.issue] : out[j.issue] + '・' + label) : label;
    }
    return out;
}

/**
 * 済んだ後ろの処理のトーストの文（既定）。各操作が自分の文を持たないときに使う。
 * @param {object} job `actions.jobs` の 1 件
 * @param {object} labels {@link OP_LABELS}
 * @returns {{text:string, isErr:boolean}}
 */
function jobToast(job, labels) {
    const label = (labels && labels[job.action]) || job.action;
    const who = job.issue === null || job.issue === undefined ? '' : '#' + job.issue + ' の';
    if (job.status === 'failed') return { text: who + '「' + label + '」ができませんでした: ' + (job.error || 'HTTP ' + job.code), isErr: true };
    return { text: who + '「' + label + '」が済みました', isErr: false };
}

/**
 * 「いまはできない」の断りか（#3026）。その場の応答なら opPost が投げた誤りの本文（`e.body.notNow`）、
 * 後ろの処理なら job の `notNow`（monitor-actions.js の `finishJob` が付ける）を見る。
 * この断りは daemon も失敗の一覧に載せないので、トーストに「一覧で見る」を付けない（design-system.md 11 節）。
 * @param {object|null} x opPost の誤り、または `actions.jobs` の 1 件
 * @returns {boolean}
 */
function isNotNowError(x) {
    if (!x || typeof x !== 'object') return false;
    if (x.notNow === true) return true;
    return Boolean(x.body && typeof x.body === 'object' && x.body.notNow === true);
}

/** daemon に届かなかったときにトーストと失敗の一覧に出す文（#3027・design-system.md 11 節） */
const NO_RESPONSE_MESSAGE = 'daemon とつながりません';

/**
 * fetch そのものが投げた誤り（応答が無い）に印を付ける（#3027）。monitor.js の opPost の fetch の 1 か所だけで呼ぶ。
 * daemon が止まっている・通信が切れていると、fetch は応答を返さずに TypeError
 * （Chrome「Failed to fetch」・Firefox「NetworkError …」・Safari「Load failed」）を投げる。
 * 印を fetch の失敗にだけ付けるのは、runOp の後ろの処理（ok / onOk / run の中）のバグの TypeError を
 * 「daemon とつながりません」と取り違えないため。
 * ページの中で投げた TypeError はテストの realm と別物なので、instanceof でなく名前で見る。
 * @param {*} e fetch が投げた誤り
 * @returns {*} 同じ誤り（そのまま throw する）
 */
function markNoResponse(e) {
    if (e && typeof e === 'object' && e.name === 'TypeError' && !e.status) e.noResponse = true;
    return e;
}

/**
 * 応答の無い fetch の失敗か（#3027）。opPost が markNoResponse で印を付けたものだけ。
 * opPost が投げる HTTP の失敗には status があるので、それとは分けられる。
 * @param {*} e runOp が受けた誤り
 * @returns {boolean}
 */
function isNoResponseError(e) {
    if (!e || typeof e !== 'object') return false;
    if (e.status) return false;
    return e.noResponse === true;
}

/**
 * 応答の無い失敗の文（#3027）。トーストには人間の言葉だけを、失敗の一覧の行（と依頼文）には
 * ブラウザの元の文を補足として残す。応答の無い失敗でなければ null。
 * ブラウザへ埋め込むので、文は NO_RESPONSE_MESSAGE と同じものをここに書く（テストで揃っていることを見る）。
 * @param {*} e runOp が受けた誤り
 * @returns {{message: string, detail: string}|null}
 */
function noResponseFailure(e) {
    if (!isNoResponseError(e)) return null;
    const message = 'daemon とつながりません';
    const raw = String(e.message || '').trim();
    return { message, detail: raw ? message + '（ブラウザの文: ' + raw + '）' : message };
}

/** ブラウザへ埋め込む関数（monitor.js の SHARED_CLIENT_FNS） */
const OPS_CLIENT_FNS = [opKey, opUrl, opKeyForControl, settleWatchedJobs, runningJobKeys, runningJobsByIssue, jobToast, isNotNowError,
    markNoResponse, isNoResponseError, noResponseFailure];

module.exports = {
    TOAST_OK_MS, TOAST_ERR_MS, OP_FLASH_MS, MONITOR_OPERATIONS, OP_LABELS,
    opKey, opUrl, opKeyForControl, settleWatchedJobs, runningJobKeys, runningJobsByIssue, jobToast, isNotNowError,
    NO_RESPONSE_MESSAGE, markNoResponse, isNoResponseError, noResponseFailure, OPS_CLIENT_FNS,
};
