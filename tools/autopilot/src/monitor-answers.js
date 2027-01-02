'use strict';
/**
 * monitor-answers.js — モニターで人間が答える質問の置き場と、`POST /answer` の受け口
 * （notes/autopilot/ui-policy.md §8 の U1・U2）。
 *
 * - worker が signal=hitl の結果に書いた `questions` を、daemon がここに置く（モニターが GET /board・
 *   /status で読む）。daemon を起動し直しても残るように JSON ファイルに書く。
 * - 「メモだけ保存」（proceed=false）はここに置くだけ（GitHub に書かない・🙋 も外さない）。
 * - 「答えて先へ進める」（proceed=true）は、daemon が渡す `onProceed`（Issue に答えを書き 🙋 を外す）が
 *   成功したときだけ「答えた」にする。次にその Issue の worker を起こすとき daemon が {@link take} で取り出す。
 *
 * 判定と本文の組み立ては phases.js の純粋関数（planMonitorAnswer など）。GitHub の書き込みは daemon
 * （project.js 経由）。書き込みの受け口は {@link handleAnswerHttp} の 1 か所にまとめてある（合言葉や
 * Origin の確認は、ここを呼ぶ前に差し込む）。
 */

const fs = require('fs');
const { StringDecoder } = require('string_decoder');
const path = require('path');
const {
    normalizeMonitorAnswerBody, planMonitorAnswer, monitorQuestionsView, planMonitorQuestionsComment,
    planMonitorAnswerComments, renderMonitorAnswersForPrompt, sanitizeForSurface, HITL_LABEL, isTaskItem,
    normalizeDelegateBody, phaseForItem, planDelegate, delegateStaleCode, delegateRefusalMessage, normalizeDelegateInstruction, planMonitorInstructionPost,
    renderMonitorInstructionComment, openPrNumber, reviewFindingsView,
    normalizeQuestionsRegistration, planQuestionsRegistration, rateLimitSurfaceMessage, assistToQuestions,
} = require('./phases');
const { isEpicLike, isDesignStart, designBlocks, freshDesignBlock } = require('./epic-design-gate');
const { takeFreshTurn } = require('./epic-turn-http');
const { isCheckTurn } = require('./epic-turn');
const { carryWords, keepDeliveredMs } = require('./answer-draft');
const { FIRST_MESSAGE, renderGithubAnswersForPrompt } = require('./github-answers');
const { recheckChoice, planRecheckPark } = require('./recheck');

const TASK_GATE_ERROR = 'タスク（Kind=Task）の Issue は、モニターでは答えられません。GitHub で、人間の名義でコメントしてから 🙋 を外してください';

/** 画面が見ていた質問が、もう替わっていた（#6129・J8） */
const NEW_ROUND_MESSAGE = '質問が新しくなりました。前の答えは送っていません。新しい質問を読んで、答え直してください';
/** 送る直前に、もう片方の画面の書きかけのほうが新しかった（#6129・D27） */
const DRAFT_CHANGED_MESSAGE = 'ほかの画面で、答えが書き直されていました。まだ送っていません。いまの中身を確かめてから、もう一度押してください';

/** ほかの画面か GitHub で答えずみ・worker がもう受け取った（#6129・D17） */
const ENDED_MESSAGE = 'この質問は、もう答えを待っていません。この答えは送っていません';

/** 既定の GitHub の I/O（テストは deps で差し替える。実 GitHub に触るテストを書かない） */
function defaultIo() {
    // daemon と同じ project.js を遅延で読む（このモジュール単体のテストで gh を読み込まないため）
    // eslint-disable-next-line global-require
    const project = require('./project');
    return {
        botToken: project.botToken, readToken: project.readToken,
        applyCommentPlans: project.applyCommentPlans, getIssueLabels: project.getIssueLabels,
        getIssueMeta: project.getIssueMeta,
        findPrForIssue: project.findPrForIssue, editLabels: project.editLabels, applyIntents: project.applyIntents,
        listIssueComments: project.listIssueComments, postIssueComment: project.postIssueComment,
        readExhaustion: project.getReadExhaustion,
        getIssueBody: project.getIssueBody, updateIssueBody: project.updateIssueBody,
    };
}

/**
 * ボタンの口の失敗を人間に返す文（#2690）。上限のエラーは gh のコマンド行を出さず、何が起きたかと
 * いつ戻るかにする（{@link rateLimitSurfaceMessage}）。ほかは従来どおり伏せて出す。
 * @param {Error} e
 * @param {object} ctx { now }
 * @param {object} io { readExhaustion }
 * @returns {string}
 */
function surfaceError(e, ctx, io) {
    const nowMs = ((ctx && ctx.now) || Date.now)();
    const exhaustion = io && typeof io.readExhaustion === 'function' ? io.readExhaustion() : null;
    return rateLimitSurfaceMessage(e, { exhaustion, nowMs }) || sanitizeForSurface(e.message);
}

/** body の上限（メモ 2000 字 × 質問 10 問 + 余裕） */
const MAX_BODY_BYTES = 64 * 1024;

/**
 * 届いた答えの番号（`delivered`）と、Issue ごとの最後の回（`rounds`）は、worker が答えを取り出したあとも要るので、
 * 隣のファイル（`…-delivered.json`）に分けて残す（#6129）。中身は番号と時刻だけで、言葉は入れない。
 * @param {object} [opts] { file, now, log, fs, keepMs }（file を省くとファイルに書かない＝テスト用）
 * @returns {object}
 */
function createAnswerStore(opts = {}) {
    const now = opts.now || (() => Date.now());
    const log = opts.log || (() => {});
    const fsx = opts.fs || fs;
    let entries = {};
    if (opts.file) {
        try { entries = JSON.parse(fsx.readFileSync(opts.file, 'utf8')) || {}; } catch { entries = {}; }
    }
    const keepMs = opts.keepMs || keepDeliveredMs();
    const ledgerFile = opts.file ? opts.file.replace(/\.json$/, '') + '-delivered.json' : null;
    let ledger = { delivered: [], rounds: {} };
    if (ledgerFile) {
        try {
            const v = JSON.parse(fsx.readFileSync(ledgerFile, 'utf8'));
            ledger = { delivered: Array.isArray(v.delivered) ? v.delivered : [], rounds: v.rounds || {} };
        } catch { /* まだ無い・壊れている。空から始める */ }
    }
    const kept = () => ledger.delivered.filter((x) => now() - x.at <= keepMs);
    function saveLedger(next) {
        ledger = next;
        if (!ledgerFile) return;
        try {
            fsx.mkdirSync(path.dirname(ledgerFile), { recursive: true });
            fsx.writeFileSync(`${ledgerFile}.tmp`, JSON.stringify(ledger));
            fsx.renameSync(`${ledgerFile}.tmp`, ledgerFile);
        } catch (e) { log(`monitor answers: save delivered failed: ${e.message}`); }
    }
    /** 答えが届いたことを残す。番号の無い答え（GitHub・セッションの AI）も「その回は答えずみ」として残す */
    const deliver = (issue, round, id) => saveLedger({ ...ledger, delivered: [...kept(), { issue, round, id: id || null, at: now() }] });
    function save() {
        if (!opts.file) return;
        try {
            fsx.mkdirSync(path.dirname(opts.file), { recursive: true });
            fsx.writeFileSync(opts.file, JSON.stringify(entries, null, 2));
        } catch (e) { log(`monitor answers: save failed: ${e.message}`); }
    }
    return {
        /**
         * worker の hitl の質問を置く（同じ Issue の前の質問は置き換える）。まだ送っていない言葉は、次の質問の
         * 書きかけに残す（選んだものは残さない・#6129・D20）。同じ回を置き直したときは、書きかけをそのまま残す
         */
        setQuestions(issue, q) {
            const before = entries[issue] && entries[issue].status === 'open' ? entries[issue] : null;
            const same = Boolean(before) && before.round === q.round;
            const ids = new Set(q.questions.map((x) => x.id));
            const drafts = !before ? {}
                : same ? Object.fromEntries(Object.entries(before.drafts || {}).filter(([k]) => ids.has(k)))
                    : Object.fromEntries(Object.entries(carryWords({}, before.drafts, q.questions, now())).map(([k, x]) => [k, { key: null, note: x.note, at: now() }]));
            entries[issue] = {
                issue, phase: q.phase || null, round: q.round, reason: q.reason || null,
                questions: q.questions, askedAt: new Date(now()).toISOString(), status: 'open', drafts,
                // worker の頼み（#3821）。モニターは作業机に札「🤝 手伝ってほしい」の行で出す
                ...(q.assist ? { assist: q.assist } : {}),
            };
            save();
            saveLedger({ ...ledger, delivered: kept(), rounds: { ...ledger.rounds, [issue]: Math.max(ledger.rounds[issue] || 0, q.round || 0) } });
        },
        /** その番号の答えが、もう届いているか */
        delivered: (issue, id) => kept().some((x) => x.issue === issue && x.id === id),
        /** 板に出す「届いた番号」。回ごとにまとめる */
        deliveredView() {
            const by = new Map();
            for (const x of kept()) {
                const k = `${x.issue}:${x.round}`;
                if (!by.has(k)) by.set(k, { issue: x.issue, round: x.round, ids: [] });
                if (x.id) by.get(k).ids.push(x.id);
            }
            return [...by.values()];
        },
        markDelivered: deliver,
        /** その Issue で、いちばん新しい質問の回（知らなければ 0） */
        lastRound: (issue) => Math.max(ledger.rounds[issue] || 0, (entries[issue] && entries[issue].round) || 0),
        get: (issue) => entries[issue] || null,
        /** 「メモだけ保存」 */
        saveDrafts(issue, drafts) {
            if (!entries[issue]) return;
            entries[issue].drafts = drafts;
            save();
        },
        /** 「答えて先へ進める」が GitHub に書けたあと */
        markAnswered(issue, drafts, records) {
            const e = entries[issue];
            if (!e) return;
            Object.assign(e, { drafts, records, status: 'answered', answeredAt: new Date(now()).toISOString() });
            save();
        },
        /**
         * GitHub に書いた答えを受け取った（#6122）。もう答えてあれば何もしない（先に届いた答えを使う・D18）。
         * @returns {boolean} 受け取ったか
         */
        markGithubAnswered(issue, round, comments) {
            const e = entries[issue];
            if (!e || e.status !== 'open') return false;
            Object.assign(e, { round, records: [], via: 'github', githubAnswers: comments, status: 'answered', answeredAt: new Date(now()).toISOString() });
            save();
            deliver(issue, round, null);
            return true;
        },
        /**
         * 答えた質問を、答え待ちに戻す（答えだけでは進められず、daemon が 🙋 を付け直したとき・#4645）。
         * 答えていなければ何もしない（人間のメモを消さない）。
         */
        reopen(issue) {
            const e = entries[issue];
            if (!e || e.status !== 'answered') return;
            Object.assign(e, { status: 'open', drafts: {} });
            delete e.records;
            delete e.via;
            delete e.githubAnswers;
            delete e.answeredAt;
            save();
        },
        /**
         * worker を起こすときに取り出す。答えた（answered）ものだけ返す。答えていない質問は、
         * worker を起こし直す（人間が GitHub で 🙋 を外したなど）時点で古くなるので消す。
         * @returns {object|null}
         */
        take(issue) {
            const e = entries[issue];
            if (!e) return null;
            delete entries[issue];
            save();
            return e.status === 'answered' ? e : null;
        },
        list: () => monitorQuestionsView(entries),
        /** 置き場にある Issue の番号 */
        issues: () => Object.keys(entries).map(Number),
        /**
         * 閉じた Issue の項目を消す（#3786。選ぶのは phases.js の selectClosedAnswerIssues）。
         * @param {number[]} issues
         * @returns {number[]} 消した Issue の番号
         */
        prune(issues) {
            const removed = [...new Set((issues || []).map(Number))].filter((n) => entries[n]);
            for (const n of removed) delete entries[n];
            if (removed.length) save();
            return removed;
        },
    };
}

/**
 * daemon の HTTP に `POST /answer` を足す。扱ったら true を返す。
 * body: `{issue, answers:[{q, key, note?, at?, age?}], proceed, round?, id?}`。
 * @param {object} req
 * @param {object} res
 * @param {URL} url
 * @param {object} ctx { store, now, onProceed(issue, entry, plan) → Promise<{status, body}> }
 * @returns {boolean}
 */
function handleAnswerHttp(req, res, url, ctx) {
    if (!ctx || !ctx.store || url.pathname !== '/answer') return false;
    return readJsonPost(req, res, (body) => answerOnce(ctx, body));
}

/** POST の JSON を読んで run(body) → {status, body} を返す（/answer と /delegate の共通の受け口）。true を返す */
function readJsonPost(req, res, run) {
    const send = (code, obj) => {
        res.writeHead(code, { 'content-type': 'application/json' });
        res.end(JSON.stringify(obj));
    };
    if (req.method !== 'POST') { send(405, { error: 'method not allowed' }); return true; }
    // メモの日本語が 1 文字の途中で分かれて届いても、文字化けさせない（#4647）
    const utf8 = new StringDecoder('utf8');
    let raw = '';
    req.on('data', (c) => { raw += utf8.write(c); if (raw.length > MAX_BODY_BYTES) req.destroy(); });
    req.on('end', () => {
        let body;
        try { body = JSON.parse(raw || '{}'); } catch { return send(400, { error: 'invalid json' }); }
        run(body).then((r) => send(r.status, r.body))
            .catch((e) => send(500, { error: String(e && e.message || e) }));
    });
    return true;
}

/** 置き場の書きかけを、板と同じ形で返す */
const draftAnswers = (drafts) => Object.entries(drafts || {}).map(([q, d]) => ({ q, key: d.key, note: d.note, at: d.at }));

/** 同じ Issue の「答えて先へ進める」を重ねて走らせない（二重に書かない） */
const inFlight = new Set();

/**
 * 「AI に任せる」の断りのうち、「いまはできない」もの（待てば通る・GitHub でもう済んでいた・#6028）の code（#3026）。
 * 応答に `notNow: true` を付け、失敗の一覧に載せない（monitor-actions.js の `isNotNowRefusal`）。
 */
const DELEGATE_NOT_NOW_CODES = new Set(['running', 'in-flight', 'ai-turn', 'halted', 'already-closed', 'already-released']);

/** 合意ずみの EPIC では「もう進んでいる」ことを表す断り（#6029・D19） */
const ALREADY_GOING_CODES = new Set(['tracker', 'not-human-wait', 'running', 'in-flight', 'no-ai-phase']);

/**
 * 答えを 1 回受ける（HTTP を外したところ。テストはここを呼ぶ）。
 * @param {object} ctx { store, now, onProceed }
 * @param {object} body
 * @returns {Promise<{status:number, body:object}>}
 */
async function answerOnce(ctx, body) {
    const n = normalizeMonitorAnswerBody(body);
    if (!n.ok) return { status: 400, body: { error: n.error } };
    // 返事だけが戻らずに送り直した答え。もう届いているので、次の質問にも当てない（#6129・D26）
    if (n.id && ctx.store.delivered(n.issue, n.id)) return { status: 200, body: { issue: n.issue, saved: true, proceed: n.proceed, delivered: true } };
    const entry = ctx.store.get(n.issue);
    const plan = planMonitorAnswer(entry, n, (ctx.now || Date.now)());
    if (!plan.ok) {
        if (plan.code === 'new-round') return { status: 409, body: { error: plan.error, code: plan.code, round: entry.round, issue: n.issue, message: NEW_ROUND_MESSAGE, notNow: true } };
        if (plan.code === 'draft-changed') {
            ctx.store.saveDrafts(n.issue, plan.drafts);
            return { status: 409, body: { error: plan.error, code: plan.code, issue: n.issue, answers: draftAnswers(plan.drafts), message: DRAFT_CHANGED_MESSAGE, notNow: true } };
        }
        // GitHub に書いた答えが先に届いていた（#6122・D18）
        if (entry && entry.status === 'answered' && entry.via === 'github') return { status: 409, body: { error: plan.error, code: plan.code, message: FIRST_MESSAGE, notNow: true } };
        // 画面は書きかけを自動で写すので、終わった質問に届くのはふつうのこと。失敗の一覧に載せない
        if (plan.code === 'answered' || (plan.status === 404 && n.round)) return { status: 409, body: { error: plan.error, code: 'answered', message: ENDED_MESSAGE, notNow: true } };
        return { status: plan.status, body: { error: plan.error } };
    }
    if (!n.proceed) {
        ctx.store.saveDrafts(n.issue, plan.drafts);
        return { status: 200, body: { issue: n.issue, saved: true, proceed: false, answered: plan.records.length, total: entry.questions.length, answers: draftAnswers(plan.drafts) } };
    }
    if (inFlight.has(n.issue)) return { status: 409, body: { error: 'already proceeding', notNow: true } }; // 処理中の二度押し（#3026）
    inFlight.add(n.issue);
    try {
        const r = await ctx.onProceed(n.issue, entry, plan);
        if (r && r.status && r.status !== 200) return r;
        ctx.store.markDelivered(n.issue, entry.round, n.id);
        // 確かめ直しに置いた（#4299）ときは、答えを次の worker に渡さない。次に worker が来るのは確かめ直しで
        // 進められると分かったあとで、「Icebox に置く」の答えは古い（答えは Issue のコメントに残っている）
        // 設計がまだで続きを始めなかった（#6029）ときも同じ。答えは Issue のコメントに残っている
        if (r && r.body && (r.body.recheck || r.body.held)) ctx.store.take(n.issue);
        else ctx.store.markAnswered(n.issue, plan.drafts, plan.records);
        // おすすめと違う答えを下書きの学びとしてためる（#4512 の 3・4）。失敗しても答えは止めない
        if (ctx.onAnswered) {
            try { ctx.onAnswered(n.issue, entry, plan.records); } catch { /* 学びは答えの受け付けを止めない */ }
        }
        return { status: 200, body: { issue: n.issue, saved: true, proceed: true, ...(r && r.body) } };
    } finally {
        inFlight.delete(n.issue);
    }
}

/**
 * 質問のまとめコメントを Issue に書く（同じ質問なら書かない・round は前の質問のコメントから続ける）。
 * worker の結果（{@link recordHitlQuestions}）と `bin/autopilot-ask`（ask.js・#2565）が同じ道を通る。
 * 失敗は throw（呼ぶ側が扱いを決める）。
 * @param {string} repo
 * @param {number} issue
 * @param {object[]} questions 検証済みの questions
 * @param {object} opts { phase, reason }
 * @param {object} io { applyCommentPlans, readToken }
 * @param {string} token Bot のトークン（書き込み）
 * @returns {Promise<{action:'post'|'skip', round:number, body:string}>}
 */
async function writeQuestionsComment(repo, issue, questions, opts, io, token) {
    let plan = null;
    await io.applyCommentPlans(repo, issue, (comments) => {
        plan = planMonitorQuestionsComment(comments, issue, questions, opts);
        return plan.action === 'post' ? [{ ...plan, keepId: null, deleteIds: [] }] : [];
    }, token, { readToken: await io.readToken() });
    return plan;
}

/**
 * `bin/autopilot-ask` が Issue に書いた質問を置き場に載せる（`POST /questions` の中身・#2565）。
 * GitHub には触らない（コメントは道具が先に書いてある）。同じ round の同じ質問は置き直さない
 * （人間のメモを消さない）。
 * @param {object} ctx { store, state, log }
 * @param {object} body `{issue, round, questions, phase?, reason?, replace?}`
 * @returns {{status:number, body:object}}
 */
function registerQuestionsOnce(ctx, body) {
    const reg = normalizeQuestionsRegistration(body);
    if (!reg.ok) return { status: 400, body: { error: reg.error } };
    const { store, state, log } = ctx;
    const plan = planQuestionsRegistration(store.get(reg.issue), reg, {
        running: Boolean(state && state.running && state.running.has(reg.issue)), lastRound: store.lastRound(reg.issue),
    });
    if (!plan.ok) return { status: plan.status, body: { error: plan.error, issue: reg.issue, ...(plan.minRound ? { minRound: plan.minRound } : {}), ...(plan.notNow ? { notNow: true } : {}) } };
    if (plan.action === 'set') {
        store.setQuestions(reg.issue, {
            phase: reg.phase, round: reg.round, reason: sanitizeForSurface(reg.reason || ''), questions: reg.questions,
        });
        if (log) log(`#${reg.issue}: monitor questions registered (round ${reg.round}, ${reg.questions.length} questions)`);
    }
    return { status: 200, body: { issue: reg.issue, round: reg.round, action: plan.action } };
}

/**
 * daemon の HTTP に `POST /questions` を足す（#2565）。扱ったら true を返す。
 * 合言葉と Host / Origin の確かめは、ここを呼ぶ前の startHttp の守りが行う。
 * @param {object} req
 * @param {object} res
 * @param {URL} url
 * @param {object} ctx { store, state, log }
 * @returns {boolean}
 */
function handleQuestionsHttp(req, res, url, ctx) {
    if (!ctx || !ctx.store || url.pathname !== '/questions') return false;
    return readJsonPost(req, res, async (body) => registerQuestionsOnce(ctx, body));
}

/**
 * worker の hitl の結果に questions か assist（頼み・#3821）があれば、置き場に置き、Issue にマーカー付きで書く（冪等）。
 * Issue に書けなくても置き場には置く（モニターでは答えられる。答えのコメントは別に書く）。
 * @param {number} issue
 * @param {object} result 検証済みの結果
 * @param {object} ctx { cfg, store, log }
 * @param {object} [deps] I/O の差し替え
 * @returns {Promise<{recorded:boolean, round?:number, action?:string}>}
 */
async function recordHitlQuestions(issue, result, ctx, deps = {}) {
    if (!result || result.signal !== 'hitl') return { recorded: false };
    // 頼み（assist・#3821）は 1 問の質問として置く（「済んだ」もいまの答えの道を通る）
    const assist = result.assist && typeof result.assist === 'object' ? result.assist : null;
    const questions = assist ? assistToQuestions(assist) : result.questions;
    if (!Array.isArray(questions) || !questions.length) return { recorded: false };
    const io = { ...defaultIo(), ...deps };
    // 答え待ちの同じ質問を置き直すときは、同じ回のまま。答えが届いたあと・worker を起こし直したあとの聞き直しは、
    // 同じ文でも新しい回にする（前の質問への答えを当てないため・#6129・D20）
    const open = ctx.store.get(issue);
    const again = Boolean(open) && open.status === 'open' && JSON.stringify(open.questions) === JSON.stringify(questions);
    const minRound = again ? open.round : ctx.store.lastRound(issue) + 1;
    const opts = { phase: result.phase, reason: result.reason, minRound, ...(assist ? { assist } : {}) };
    let plan = null;
    try {
        plan = await writeQuestionsComment(ctx.cfg.repo, issue, questions, opts, io, await io.botToken());
    } catch (e) {
        ctx.log(`#${issue}: monitor questions comment failed: ${sanitizeForSurface(e.message)}`);
    }
    // Issue に書けなかったときも置く（前の回の番号は使い回さない）
    const round = plan ? plan.round : minRound;
    ctx.store.setQuestions(issue, {
        phase: result.phase, round, reason: sanitizeForSurface(result.reason || ''), questions, ...(assist ? { assist } : {}),
    });
    return { recorded: true, round, action: plan ? plan.action : 'failed' };
}

/**
 * 「答えて先へ進める」: 答えを Issue にマーカー付きで書き（同じ答えは書かない）、Issue と PR の 🙋 を外し、
 * 「モニターで外した」を覚える（{@link import('./phases').withMonitorReleases}）。
 * 実行中の worker がいる Issue は受けない（worker の結果の同期と競うため）。
 * @param {number} issue
 * @param {object} entry 置き場の 1 件
 * @param {object} plan planMonitorAnswer の結果
 * @param {object} ctx { cfg, state, log, now }
 * @param {object} [deps]
 * @returns {Promise<{status:number, body:object}>}
 */
async function proceedMonitorAnswer(issue, entry, plan, ctx, deps = {}) {
    const { cfg, state, log } = ctx;
    // タスクは人間のコメントと人間のゴーサインでだけ動く。ここで答えると、どちらも Bot の名義になる（#5042）
    if (isTaskItem(boardItem(state, issue))) return { status: 409, body: { error: TASK_GATE_ERROR, issue } };
    if (state.running && state.running.has(issue)) return { status: 409, body: { error: 'worker is running', issue, notNow: true } };
    // 「Icebox に置き、N 日後に確かめ直す」を選んだ（#4299）。Status を書くので Project の項目が要る。
    // 分からなければ何も書かずに断る（答えのコメントだけ書いて 🙋 を外すと、ふつうの答えとして worker が動き出す）
    const choice = recheckChoice(entry, plan.records);
    const item = choice ? boardItem(state, issue) : null;
    if (choice && !(item && item.itemId)) {
        return { status: 409, body: { error: 'no project item for this issue (refresh the board and retry)', issue, notNow: true } };
    }
    const io = { ...defaultIo(), ...deps };
    const token = await io.botToken();
    const readToken = await io.readToken();
    let written = 0;
    try {
        const done = await io.applyCommentPlans(cfg.repo, issue,
            (comments) => planMonitorAnswerComments(comments, issue, entry, plan.records), token, { readToken });
        written = done.filter((p) => p.action !== 'skip').length;
    } catch (e) {
        const msg = surfaceError(e, ctx, io);
        log(`#${issue}: monitor answer failed: ${msg}`);
        return { status: 502, body: { error: msg } };
    }
    let park = null;
    if (choice) {
        // 本文の日 → 目印のコメント → Status=Icebox と 🙋（releaseHumanGate）の順に書く。途中で失敗しても
        // 🙋 が残るので、押し直せば続きから進む（本文は同じ日なら同じ中身・目印は最後のものが正）
        try {
            park = planRecheckPark(choice, await io.getIssueBody(cfg.repo, issue, readToken), (ctx.now || Date.now)());
            await io.updateIssueBody(cfg.repo, issue, park.body, token);
            await io.postIssueComment(cfg.repo, issue, park.comment, token);
        } catch (e) {
            const msg = surfaceError(e, ctx, io);
            log(`#${issue}: monitor answer (recheck) failed: ${msg}`);
            return { status: 502, body: { error: msg } };
        }
    }
    // 設計がまだの EPIC（と子）は、🙋 を外すと AI が始めてしまう。答えを書くだけにして 🙋 を残す（#6029）
    // 俯瞰ボードは起動の直後などに無いことがあるので、無ければ tick の一覧で見る（/inject と同じ）
    const listed = boardItem(state, issue) || ((state.itemsCache && state.itemsCache.items) || []).find((x) => x && x.issue === issue);
    const target = park ? null : listed || null;
    const next = target ? phaseForItem({ ...target, hitlLabel: false, labels: (target.labels || []).filter((l) => l !== HITL_LABEL) }, { monitorReleased: true }) : null;
    if (next && isDesignStart(target, next)) {
        let held;
        try { held = await checkDesign(target, null, ctx, io); }
        catch (e) { return { status: 502, body: { error: surfaceError(e, ctx, io) } }; }
        if (held) {
            log(`#${issue}: monitor answer recorded, not started (EPIC #${held} has no agreement line)`);
            return { status: 200, body: { released: false, held, comments: written, message: `答えを書きました。${delegateRefusalMessage('undesigned')}` } };
        }
    }
    const rel = await releaseHumanGate(issue, ctx, { ...io, botToken: async () => token, readToken: async () => readToken },
        park ? { intents: park.intents, itemId: item.itemId } : {});
    if (!rel.ok) {
        log(`#${issue}: monitor answer failed: ${rel.error}`);
        return { status: 502, body: { error: rel.error } };
    }
    if (park) {
        log(`#${issue}: monitor answer recorded -> Icebox, recheck at ${park.at} -> 🙋 released`);
        return { status: 200, body: { released: true, comments: written, recheck: { at: park.at, what: park.what } } };
    }
    log(`#${issue}: monitor answer recorded (${plan.records.length} answers, ${written} comments) -> 🙋 released`);
    return { status: 200, body: { released: true, comments: written } };
}

/**
 * 始める操作のときに、設計がまだの EPIC を GitHub の本文で確かめ直し、分かったことを板にも写す（#6029・D1）。
 * @param {object} item 板の item
 * @param {object|null} meta 読んであれば item の getIssueMeta の結果
 * @param {object} ctx { cfg, state }
 * @param {object} io { getIssueMeta, readToken }
 * @returns {Promise<number|null>} 設計がまだの EPIC の番号。始めてよければ null
 */
async function checkDesign(item, meta, ctx, io) {
    const readMeta = async (n) => io.getIssueMeta(ctx.cfg.repo, n, await io.readToken());
    const block = await freshDesignBlock(item, meta || await readMeta(item.issue), { readMeta, known: (n) => boardItem(ctx.state, n) });
    const epic = isEpicLike(item) ? item : boardItem(ctx.state, block || item.designBlock);
    if (epic && isEpicLike(epic)) epic.agreed = !block;
    // 同じ EPIC のほかの子のボタンも、次の読み直しを待たずに直す
    const items = (ctx.state.board && ctx.state.board.items) || [];
    const blocks = designBlocks(items);
    for (const x of items) x.designBlock = blocks[x.issue] || null;
    item.designBlock = block;
    return block;
}

/**
 * 人間の明示操作（モニターの「答えて先へ進める」「AI に任せる」）を受けて、daemon が人間ゲートを開く:
 * `intents`（Project のフィールド。例: Status=Sprint Backlog）を書き、Issue と PR の 🙋 を外し、
 * 「モニターで外した」を覚える（{@link import('./phases').withMonitorReleases}・`hitlLabelAction` の
 * monitorReleased）。フィールドを先に書くので、途中で失敗しても押し直せば続きから進む（🙋 が残る）。
 * @param {number} issue
 * @param {object} ctx { cfg, state, now }
 * @param {object} [deps] I/O の差し替え（botToken / readToken / getIssueLabels / editLabels / findPrForIssue / applyIntents）
 * @param {object} [opts] { intents, itemId }
 * @returns {Promise<{ok:boolean, error?:string}>}
 */
async function releaseHumanGate(issue, ctx, deps = {}, opts = {}) {
    const { cfg, state } = ctx;
    const io = { ...defaultIo(), ...deps };
    const intents = opts.intents || [];
    if (isTaskItem(boardItem(state, issue))) return { ok: false, error: TASK_GATE_ERROR };
    try {
        const token = await io.botToken();
        const readToken = await io.readToken();
        if (intents.length) {
            if (!opts.itemId) throw new Error('no project item id');
            await io.applyIntents({ projectId: cfg.projectId, fields: cfg.fields }, opts.itemId, intents, token);
        }
        // 🙋 を外す（daemon が人間の明示操作を受けて外す・単一ライター）。外れていれば触らない
        const issueLabels = await io.getIssueLabels(cfg.repo, issue, readToken);
        if (issueLabels.includes(HITL_LABEL)) await io.editLabels(cfg.repo, issue, 'issue', { remove: [HITL_LABEL] }, token);
        const pr = await io.findPrForIssue(cfg.repo, issue, readToken);
        if (pr && (pr.labels || []).includes(HITL_LABEL)) await io.editLabels(cfg.repo, pr.number, 'pr', { remove: [HITL_LABEL] }, token);
    } catch (e) {
        return { ok: false, error: surfaceError(e, ctx, io) };
    }
    if (!state.monitorReleases) state.monitorReleases = {};
    state.monitorReleases[issue] = { at: (ctx.now || Date.now)(), seenGone: false };
    const it = markBoardReleased(state, issue);
    if (it) {
        for (const { field, value } of intents) if (field === 'Status') it.status = value;
    }
    return { ok: true };
}

/** 🙋 を外したことを、モニターの表示にもすぐ追従させる（GraphQL は増やさない）。board item（無ければ null）を返す */
function markBoardReleased(state, issue) {
    const it = boardItem(state, issue);
    if (it) {
        it.hitlLabel = false;
        it.hitl = false;
        if (Array.isArray(it.labels)) it.labels = it.labels.filter((l) => l !== HITL_LABEL);
    }
    return it;
}

function boardItem(state, issue) {
    return state.board && Array.isArray(state.board.items) ? state.board.items.find((x) => x && x.issue === issue) || null : null;
}

/**
 * 指摘と指示を扱う PR の番号（#2415）。board の item の PR を先に見て、無ければ GitHub に聞く。
 * @param {object|null} item board item
 * @param {number} issue
 * @param {object} cfg
 * @param {object} io
 * @returns {Promise<number|null>}
 */
async function prNumberFor(item, issue, cfg, io) {
    const fromBoard = openPrNumber(item && item.prs);
    if (fromBoard) return fromBoard;
    const pr = await io.findPrForIssue(cfg.repo, issue, await io.readToken());
    return pr ? pr.number : null;
}

/**
 * リリース確認の答えを渡したことを、モニターと Issue に残す（#5614）。worker が始まるまで何時間も待つことがあり、
 * 記録が無いと、届いたかどうかが分からない。コメントに失敗しても、渡したことは取り消さない。
 */
async function recordHandover(issue, ctx, io) {
    const { cfg, state, log } = ctx;
    const { setReleaseHandover, releaseHandoverMarker } = require('./release-check-http');
    // 確認ページがあれば、答えをすぐ読んで Issue に書く（release-answer-job.js）
    const read = state.releasePages && state.releasePages[issue] ? 'pending' : null;
    setReleaseHandover(state, issue, { at: (ctx.now || Date.now)(), read }, log);
    try {
        await io.postIssueComment(cfg.repo, issue, `${releaseHandoverMarker('sent')}\n📨 人間がモニターで「答えを AI に渡す」を押しました。`
            + (read ? 'このあと、確認ページの答えを読んでこの Issue に書きます。続きの作業は、順番が来たら始めます。'
                : '続きの作業は、順番が来たら始めます。'), await io.botToken());
    } catch (e) { log(`#${issue}: release handover comment failed: ${surfaceError(e, ctx, io)}`); }
}

/**
 * 「AI に任せる」を 1 回受ける（HTTP を外したところ。テストはここを呼ぶ・#2404）。
 * 判断は phases.js の {@link planDelegate}。答えの置き場と同じ inFlight で、同じ Issue に重ねて走らせない。
 *
 * body に `instruction`（モニターで書いた直してほしいこと・#2415）があれば、🙋 を外す前に、目印付きの
 * コメントとして Bot で PR に残す（address-review が `selectMonitorInstructions` で読む）。先に書くので、
 * 🙋 を外すのに失敗しても押し直せば続きから進む（同じ文はもう一度書かない・{@link planMonitorInstructionPost}）。
 *
 * 書く前に、GitHub のその 1 件を読み直す（REST 1 回。ラベルは 🙋 を外すときに使い回すので、読む回数は増えない）。
 * もう変わっていれば頼まずに、板の行だけ直す（{@link delegateStaleCode}・#6028）。
 * @param {object} ctx { cfg, state, log, now, afterRelease() }
 * @param {object} body `{issue, instruction?, confirmHumanWork?}`（confirmHumanWork: 人間の作業の Backlog を AI に渡すと確かめた・#3167）
 * @param {object} [deps] I/O の差し替え
 * @returns {Promise<{status:number, body:object}>}
 */
async function delegateOnce(ctx, body, deps = {}) {
    const n = normalizeDelegateBody(body);
    if (!n.ok) return { status: 400, body: { error: n.error } };
    const { state, log, cfg } = ctx;
    // 断ったときは daemon のログに 1 行残し、トーストには何をすればよいかを日本語で返す（#2862）
    const refuse = (status, code, error) => {
        log(`#${n.issue}: delegate refused (${code}): ${error}`);
        const body = { error, code, issue: n.issue, message: delegateRefusalMessage(code) };
        // worker が走っている・処理中の二度押しは「いまはできない」の断り（失敗の一覧に載せない・#3026）
        if (DELEGATE_NOT_NOW_CODES.has(code)) body.notNow = true;
        return { status, body };
    };
    const ins = normalizeDelegateInstruction(body);
    if (!ins.ok) return refuse(400, 'bad-instruction', ins.error);
    const io = { ...defaultIo(), ...deps };
    const item = boardItem(state, n.issue);
    const q = state.answerStore ? state.answerStore.get(n.issue) : null;
    // 設計がまだかは、板の値ではなく、押したときの本文で決める（下の checkDesign・D1）
    const plan = planDelegate(item && { ...item, designBlock: null }, {
        running: Boolean(state.running && state.running.has(n.issue)),
        openQuestions: Boolean(q && q.status === 'open'),
        pr: Boolean(item && item.prs && item.prs.length),
        confirmHumanWork: n.confirmHumanWork,
    });
    // 合意ずみで、もう進んでいる EPIC は、失敗ではない。何も変えずに、進んでいることを知らせる（D19）
    if (!plan.ok && item && isEpicLike(item) && item.agreed === true && ALREADY_GOING_CODES.has(plan.code)) {
        const message = item.status === 'Backlog'
            ? `EPIC #${n.issue} は分解ずみで、いまは Backlog に置いてあります。何も変えていません。続けるときは、GitHub で Status を In Progress に動かしてください`
            : `EPIC #${n.issue} は、もう進んでいます。何も変えていません`;
        return { status: 200, body: { ok: true, issue: n.issue, unchanged: true, message } };
    }
    if (!plan.ok) return refuse(plan.status, plan.code, plan.error);
    if (ins.instruction && plan.nextPhase !== 'address-review') {
        return refuse(409, 'no-instruction-phase', 'instructions are only for address-review');
    }
    if (inFlight.has(n.issue)) return refuse(409, 'in-flight', 'already proceeding');
    inFlight.add(n.issue);
    try {
        let meta;
        try {
            meta = await io.getIssueMeta(cfg.repo, n.issue, await io.readToken());
        } catch (e) {
            const error = surfaceError(e, ctx, io);
            log(`#${n.issue}: delegate failed: ${error}`);
            return { status: 502, body: { error, issue: n.issue } };
        }
        const stale = delegateStaleCode(item, meta);
        if (stale) {
            markBoardReleased(state, n.issue);
            if (stale === 'already-closed') item.status = 'Close';
            return refuse(409, stale, 'already changed on GitHub');
        }
        if (isDesignStart(item, plan.nextPhase)) {
            let block;
            try { block = await checkDesign(item, meta, ctx, io); }
            catch (e) { return { status: 502, body: { error: surfaceError(e, ctx, io), issue: n.issue } }; }
            if (block) return refuse(409, 'undesigned', `EPIC #${block} has no agreement line`);
        }
        const handsOver = plan.nextPhase === 'release-check' && item.aiStatus === 'Release Check';
        if (handsOver) {
            // 確認ページで送った答えも、AI が確かめ・直しのあいだは受けない（#6076・D44）。止まっているかもしれない印（stale）なら渡せる。
            // ページの無い EPIC は答えを運ばないので、印の付けっぱなしから抜ける道として残す（#5985 の M11）
            if (item.releasePageUrl && isCheckTurn(item.turn) && !item.turn.stale) return refuse(409, 'ai-turn', 'the AI is checking or fixing');
            try {
                const comments = await io.listIssueComments(cfg.repo, n.issue, await io.readToken());
                if (takeFreshTurn(ctx, item, comments)) return refuse(409, 'ai-turn', 'the AI has started checking or fixing');
            } catch (e) { return { status: 502, body: { error: surfaceError(e, ctx, io), issue: n.issue } }; }
        }
        let instruction = null;
        if (ins.instruction) {
            try {
                const pr = await prNumberFor(item, n.issue, cfg, io);
                if (!pr) return refuse(409, 'no-pr', 'no open PR');
                const comments = await io.listIssueComments(cfg.repo, pr, await io.readToken());
                const post = planMonitorInstructionPost(comments, ins.instruction);
                if (post.action === 'post') {
                    const text = renderMonitorInstructionComment({ text: ins.instruction, login: cfg.assignee || null });
                    await io.postIssueComment(cfg.repo, pr, text, await io.botToken());
                }
                instruction = { pr, action: post.action };
            } catch (e) {
                const error = surfaceError(e, ctx, io);
                log(`#${n.issue}: delegate instruction failed: ${error}`);
                return { status: 502, body: { error, issue: n.issue } };
            }
        }
        const r = await releaseHumanGate(n.issue, ctx, { ...deps, getIssueLabels: async () => meta.labels }, { intents: plan.intents, itemId: item.itemId });
        if (!r.ok) {
            log(`#${n.issue}: delegate failed: ${r.error}`);
            return { status: 502, body: { error: r.error, issue: n.issue } };
        }
        const how = instruction ? ` with instruction on PR #${instruction.pr} (${instruction.action})` : '';
        log(`#${n.issue}: delegated to AI (${plan.action} -> ${plan.nextPhase})${how} -> 🙋 released`);
        if (handsOver) await recordHandover(n.issue, ctx, io);
        if (ctx.afterRelease) ctx.afterRelease(n.issue);
        const out = { ok: true, issue: n.issue, action: plan.action, nextPhase: plan.nextPhase };
        if (instruction) out.instruction = instruction;
        return { status: 200, body: out };
    } finally {
        inFlight.delete(n.issue);
    }
}

/**
 * 「AI に直してもらう」を押したときに見せる bot の指摘を取ってくる（#2415）。押したときだけ呼ぶ
 * （REST の `issues/<pr>/comments` を 1 回。定期では取らない・`.claude/rules/autopilot/github-api.md`）。
 * @param {object} ctx { cfg, state }
 * @param {number|string} issueRaw
 * @param {object} [deps] I/O の差し替え
 * @returns {Promise<{status:number, body:object}>}
 */
async function findingsOnce(ctx, issueRaw, deps = {}) {
    const n = normalizeDelegateBody({ issue: issueRaw });
    if (!n.ok) return { status: 400, body: { error: n.error } };
    const { cfg, state } = ctx;
    const io = { ...defaultIo(), ...deps };
    const item = boardItem(state, n.issue);
    if (!item) return { status: 404, body: { error: 'not a board item', code: 'unknown-item', issue: n.issue } };
    try {
        const pr = await prNumberFor(item, n.issue, cfg, io);
        if (!pr) return { status: 200, body: { issue: n.issue, pr: null, findings: null, pendingInstructions: [] } };
        const view = reviewFindingsView(await io.listIssueComments(cfg.repo, pr, await io.readToken()));
        return { status: 200, body: { issue: n.issue, pr, ...view } };
    } catch (e) {
        return { status: 502, body: { error: surfaceError(e, ctx, io), issue: n.issue } };
    }
}

/**
 * daemon の HTTP に `POST /delegate`（と `GET /delegate/findings?issue=N`・#2415）を足す。扱ったら true を返す。
 * @param {object} req
 * @param {object} res
 * @param {URL} url
 * @param {object} ctx {@link delegateOnce} の ctx
 * @returns {boolean}
 */
function handleDelegateHttp(req, res, url, ctx) {
    if (!ctx) return false;
    if (url.pathname === '/delegate/findings') {
        const send = (code, obj) => {
            res.writeHead(code, { 'content-type': 'application/json' });
            res.end(JSON.stringify(obj));
        };
        if (req.method !== 'GET') { send(405, { error: 'method not allowed' }); return true; }
        findingsOnce(ctx, url.searchParams.get('issue'), ctx.deps).then((r) => send(r.status, r.body))
            .catch((e) => send(500, { error: String(e && e.message || e) }));
        return true;
    }
    if (url.pathname !== '/delegate') return false;
    return readJsonPost(req, res, (body) => delegateOnce(ctx, body, ctx.deps));
}

/**
 * worker を起こす直前に呼ぶ。答えがあれば worktree の tmp/ にファイルを書いてパスを返す
 * （AUTOPILOT_ANSWERS_FILE）。「モニターで外した」の覚えもここで消す（このあとの結果の同期は
 * worker の結果に従う）。
 * @param {number} issue
 * @param {string} cwd worktree
 * @param {object} state
 * @param {object} [deps] { fs }
 * @returns {string|null}
 */
function deliverMonitorAnswers(issue, cwd, state, deps = {}) {
    const fsx = deps.fs || fs;
    if (state.monitorReleases) delete state.monitorReleases[issue];
    const entry = state.answerStore ? state.answerStore.take(issue) : null;
    const onGithub = Boolean(entry && (entry.githubAnswers || []).length);
    if (!entry || !(onGithub || (entry.records || []).length)) return null;
    const dir = path.join(cwd, 'tmp');
    fsx.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `autopilot-answers-${issue}.md`);
    fsx.writeFileSync(file, (onGithub ? renderGithubAnswersForPrompt : renderMonitorAnswersForPrompt)(issue, entry));
    return file;
}

module.exports = {
    writeQuestionsComment, registerQuestionsOnce, handleQuestionsHttp,
    releaseHumanGate, markBoardReleased, surfaceError, delegateOnce, findingsOnce, handleDelegateHttp,
    recordHitlQuestions, proceedMonitorAnswer, deliverMonitorAnswers, createAnswerStore, handleAnswerHttp, answerOnce, MAX_BODY_BYTES };
