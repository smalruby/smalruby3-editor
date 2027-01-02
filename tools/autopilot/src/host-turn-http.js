'use strict';
/**
 * host-turn-http.js — ホストの手が要るもの（host-turn.js）の I/O（#6032）。板を読み直すときの重ね方と、
 * モニターの案内を開いたとき・コメントを送ったあとに 1 件だけ見直す `POST /host-turn/check?issue=N`。
 */
const project = require('./project');
const { HITL_LABEL, sanitizeForSurface } = require('./phases');
const { HOST_ONLY_LABEL } = require('./outside-text');
const { hostState, hostAuthors, wantsHostThread } = require('./host-turn');

/** 止まったとみなすまでの分（settings の hostStaleMinutes が無いとき。24 時間・D32） */
const DEFAULT_HOST_STALE_MINUTES = 24 * 60;

const staleMsOf = (cfg) => {
    const m = Number(cfg.settings && cfg.settings.hostStaleMinutes);
    return (m > 0 ? m : DEFAULT_HOST_STALE_MINUTES) * 60_000;
};
const ioOf = (deps) => ({
    getHostThreads: project.getHostThreads, getHostOthers: project.getHostOthers, resolvePermissions: project.resolvePermissions, ...deps,
});
const askedOf = (state) => new Set((state.answerStore ? state.answerStore.list() : [])
    .filter((q) => q.status === 'open' && q.assist && q.assist.kind === 'host').map((q) => q.issue));

/**
 * 対象の会話を読み、様子を決める。外の人の文がほかの番号（PR など）にあれば、そこに書き足されていないかも読む。
 * @returns {Promise<{hosts: Map<number, object|null>, threads: object}>} 読めた番号だけ
 */
async function readHosts(targets, asked, cfg, token, io) {
    const threads = await io.getHostThreads(cfg.repo, targets.map((x) => x.issue), token);
    const o = (x, permissions, others) => ({ permissions, others, now: cfg.now(), staleMs: staleMsOf(cfg), project: cfg.project, asked: asked.has(x.issue) });
    const elsewhere = (x) => ((hostState(x, threads[x.issue], o(x, {}, [])) || {}).findings || []).map((f) => f.number).filter((n) => n && n !== x.issue);
    const numbers = [...new Set(targets.filter((x) => threads[x.issue]).flatMap(elsewhere))];
    const others = numbers.length ? await io.getHostOthers(cfg.repo, numbers, token) : [];
    const permissions = await io.resolvePermissions(cfg.repo, hostAuthors([...Object.values(threads), ...others]), token, { strict: true });
    const hosts = new Map();
    for (const x of targets) {
        if (!threads[x.issue]) continue;
        const mine = elsewhere(x);
        hosts.set(x.issue, hostState(x, threads[x.issue], o(x, permissions, others.filter((t) => mine.includes(t.number)))));
    }
    return { hosts, threads };
}

/**
 * 板の item に、ホストの様子（host）を重ねる（refreshBoard から呼ぶ）。対象が無ければ GitHub を読まない。
 * @param {object[]} items 板の item（書きかえる）
 * @param {object} cfg { repo, project, now, settings }
 * @param {object} state { board: 前の板, answerStore }
 * @param {Function} log
 * @param {object} deps { token, getHostThreads, getHostOthers, resolvePermissions }
 */
async function attachHosts(items, cfg, state, log, deps = {}) {
    const asked = askedOf(state);
    const targets = items.filter((x) => wantsHostThread(x, asked.has(x.issue)));
    for (const x of items) x.host = null;
    if (!targets.length) return;
    let hosts = new Map();
    try { ({ hosts } = await readHosts(targets, asked, cfg, deps.token, ioOf(deps))); }
    catch (e) { log(`host turn read failed: ${sanitizeForSurface(e.message || '')}`); }
    for (const x of targets) {
        if (hosts.has(x.issue)) { x.host = hosts.get(x.issue); continue; }
        // 読めなかった: 状態が同じなら前の様子を残し、時計では変えない（D38）
        const prev = ((state.board && state.board.items) || []).find((p) => p.issue === x.issue);
        const same = prev && prev.host && prev.status === x.status && Boolean(prev.hitl) === Boolean(x.hitl)
            && (prev.host.kind !== 'outside' || (x.labels || []).includes(HOST_ONLY_LABEL)) && (prev.host.kind !== 'ask' || asked.has(x.issue));
        x.host = same ? prev.host : hostState(x, null, { asked: asked.has(x.issue) });
    }
}

/**
 * ホストに渡した直後の板に映す（次の読み直しを待たない）。
 * @param {object} state
 * @param {number} issue
 * @param {object[]} findings 外の人の文（だれが・どこに）
 * @param {number} now
 */
function showHandedOver(state, issue, findings, now) {
    const x = ((state.board && state.board.items) || []).find((i) => i.issue === issue);
    if (!x) return;
    x.labels = [...new Set([...(x.labels || []), HOST_ONLY_LABEL, HITL_LABEL])];
    x.hitl = true;
    x.status = 'Blocked';
    x.host = { ...hostState(x, null, { asked: false }), at: now, movedAt: now, findings: findings.map(({ number, login, what }) => ({ number, login, what })) };
}

/**
 * `POST /host-turn/check?issue=N`: その 1 件だけ GitHub を読み直す（D1）。人間が GitHub で送ったコメント・閉じた Issue・
 * ホストの引き取りに、板の次の読み直しを待たずに気づくため。GitHub には書かない。
 * @returns {Promise<{status:number, body:object}>}
 */
async function checkHostTurn({ cfg, state, log }, issueRaw, deps = {}) {
    const issue = /^\d+$/.test(String(issueRaw || '')) ? Number(issueRaw) : null;
    if (!issue) return { status: 400, body: { error: 'issue (positive integer) required' } };
    const find = () => ((state.board && state.board.items) || []).find((x) => x.issue === issue);
    if (!find()) return { status: 404, body: { error: 'not on the board', issue } };
    try {
        const token = deps.token || await (deps.boardToken || project.boardToken)();
        const seen = find();
        const live = { ...seen };
        const asked = askedOf(state);
        const io = ioOf(deps);
        const first = await io.getHostThreads(cfg.repo, [issue], token);
        const t = first[issue];
        if (!t) throw new Error(`#${issue} を読めない`);
        live.labels = t.labels.nodes.map((l) => l.name);
        live.hitl = live.labels.includes(HITL_LABEL);
        const field = ((t.projectItems && t.projectItems.nodes) || []).find((p) => p && p.project && p.project.number === cfg.project);
        live.status = (field && field.fieldValueByName && field.fieldValueByName.name) || live.status;
        if (t.state === 'CLOSED') Object.assign(live, { status: 'Close', hitl: false });
        if (!live.hitl) live.waitReason = null;
        if (live.labels.includes(HOST_ONLY_LABEL) || live.hitl || asked.has(issue)) {
            live.host = t.state === 'CLOSED' ? null : (await readHosts([live], asked, cfg, token, { ...io, getHostThreads: async () => first })).hosts.get(issue);
        } else live.host = null;
        // 読んでいるあいだに板が読み直されていることがあるので、いまの板の行に映す
        for (const x of new Set([seen, find()].filter(Boolean))) {
            for (const k of ['labels', 'hitl', 'status', 'waitReason', 'host']) x[k] = live[k];
        }
        return { status: 200, body: { ok: true, issue, closed: t.state === 'CLOSED', host: live.host } };
    } catch (e) {
        const error = sanitizeForSurface(e.message || '');
        log(`#${issue}: host turn check failed: ${error}`);
        return { status: 502, body: { error, issue } };
    }
}

/** daemon の HTTP に `POST /host-turn/check` を足す。扱ったら true */
function handleHostTurnHttp(req, res, url, ctx) {
    if (!ctx || url.pathname !== '/host-turn/check') return false;
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.method !== 'POST') { send(405, { error: 'method not allowed' }); return true; }
    req.resume();
    checkHostTurn(ctx, url.searchParams.get('issue'), ctx.deps).then((r) => send(r.status, r.body)).catch((e) => send(500, { error: sanitizeForSurface(e.message) }));
    return true;
}

module.exports = { attachHosts, showHandedOver, checkHostTurn, handleHostTurnHttp };
