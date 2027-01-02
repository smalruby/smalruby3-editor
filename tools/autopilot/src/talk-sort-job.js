'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk-sort-job.js — 人間が話したことの行き先を見分ける worker（#6130）・作る前の案を書く worker（#6140）・聞かれたことに答える worker（#6273・#6275）を動かす。どれも読むだけ。
 *
 * 人間が返事を待っているので、Issue の順番待ちとは別に動かす（同時に `talk.maxWorkers` 件まで）。一時停止と使用量の上限では始めない。
 * worker には、コマンドを動かす道具も書きこみの道具も渡さない（`settings.js` の `readOnly`・talk-tools.js）。材料は daemon がファイルで渡し、
 * 返事は形を確かめてから置く。判断は talk.js、置き場は talk-io.js。
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const apiLedgerIo = require('./api-ledger-io');
const { stateDir } = require('./current-status-job');
const { buildClaudeCommand } = require('./settings');
const { TRACKING_LABEL, AUTOPILOT_LABEL, sanitizeForSurface } = require('./phases');
const { userFromGhJson } = require('./outside-text');
const T = require('./talk');
const R = require('./talk-propose');
const W = require('./talk-work');
const I = require('./talk-inquiry');
const { checkSummary } = require('./talk-summary');
const { placeOf, readNotes } = require('./talk-io');
const { talkPlace, talkPlaceKey, talkFields, talkBasis } = require('./monitor-talk');
const { talkSwap } = require('./talk-public');
const { seenFacts } = require('./talk-similar');

const TALK_SORT_PHASE = 'talk-sort';
const TALK_PROPOSE_PHASE = 'talk-propose';
const TALK_ANSWER_PHASE = 'talk-answer';
const WORK_PREFIX = 'autopilot-talk-sort-';
/** 似ているものを探す材料（EPIC と小さなタスクの題名）を覚える時間 */
const GITHUB_MEMO_MS = 5 * 60_000;

const workRoot = (repoRoot) => (repoRoot ? path.join(repoRoot, 'tmp') : os.tmpdir());

/** 前の daemon が途中で止まって残した作業場所を消す。話した言葉の写しが、消したあとも残らないように */
function cleanTalkWork(repoRoot) {
    const root = workRoot(repoRoot);
    let names = [];
    try { names = fs.readdirSync(root); } catch { return; }
    for (const n of names.filter((x) => x.startsWith(WORK_PREFIX))) fs.rmSync(path.join(root, n), { recursive: true, force: true });
}

/** GitHub の EPIC と小さなタスク。読めなければ ok:false（「無い」に見せない・D7） */
async function readGithubMaterial(cfg, state, deps) {
    const now = cfg.now();
    if (state.talkGithub && now - state.talkGithub.at < GITHUB_MEMO_MS) return state.talkGithub.value;
    try {
        const token = await deps.readToken();
        const list = async (label) => JSON.parse(await deps.gh(['issue', 'list', '--repo', cfg.repo, '--state', 'all', '--label', label, '--limit', '200',
            '--json', 'number,title,state,labels,author'], { token, caller: 'readGithubMaterial' }));
        const rows = [...await list(TRACKING_LABEL), ...await list(AUTOPILOT_LABEL)]
            .map((x) => ({ issue: x.number, title: x.title, open: x.state === 'OPEN', labels: x.labels.map((l) => l.name), author: userFromGhJson(x.author), repo: cfg.repo }));
        const unique = [...new Map(rows.map((x) => [x.issue, x])).values()];
        // 板の項目は、分ける前の EPIC（目印のラベルがまだ無い）も知っている
        const board = new Map(((state.board && state.board.items) || []).map((x) => [x.issue, x]));
        const isEpic = (x) => x.labels.includes(TRACKING_LABEL) || (board.get(x.issue) || {}).kind === 'EPIC';
        const shown = (await deps.hideOutsideTitles(unique, token)).map((x) => ({ epic: isEpic(x), issue: x.issue, title: x.title, open: x.open, status: (board.get(x.issue) || {}).status || null }));
        const pick = (epic) => shown.filter((x) => x.epic === epic).map(({ epic: _, ...x }) => x);
        const value = { ok: true, epics: pick(true), small: pick(false) };
        state.talkGithub = { at: now, value };
        return value;
    } catch { return { ok: false, epics: [], small: [] }; }
}

/** 読ませないもの。読めるのは checkout と作業場所だけだが、その中にも秘密とほかの話がある */
const deniedFiles = (root) => ['**/.env*', '.git/**', 'notes/**', 'tmp/autopilot-state/**', 'tmp/to-ai-files/**', 'tmp/from-ai-files/**', '.autopilot-worktrees/**']
    .map((p) => path.join(root, p)).concat(path.join(stateDir(), '**')).map((p) => `Read(/${p})`);

/** 見分ける worker に渡すもの・返事の読み方 */
async function sortJob(cfg, state, t, deps) {
    const github = await readGithubMaterial(cfg, state, deps);
    const before = T.relatedTalks(t, state.talkStore.list());
    return {
        phase: TALK_SORT_PHASE, check: T.checkReply,
        material: { working: T.workingNow(state.board && state.board.items, state.running), before, github },
        wanted: (now) => now.state === 'reading' && !now.picked && t.try >= (now.since || 1),
        got(raw) {
            const reply = T.addUnshownSimilar(raw, t, state.talkStore.list(), before.map((x) => x.id));
            return { reply, searched: github.ok, seen: seenFacts([...reply.similar, ...reply.parts.flatMap((p) => p.reply.similar)], github) };
        },
    };
}

/** 作る前の案を書く worker に渡すもの。分けた話なら、ほかの分の言葉は渡さない（t.text はその分だけ） */
function proposeJob(t, no) {
    return {
        phase: TALK_PROPOSE_PHASE, check: R.checkProposal,
        material: { kind: talkPlaceKey(talkPlace(t)), title: talkSwap((t.chosen && t.chosen.title) || (t.reply && t.reply.title), t.marks) || null, fields: talkFields(t).map((f) => ({ name: f.label, value: talkSwap(f.value, t.marks).trim() || null })) },
        wanted: (now) => !T.ENDS.includes(now.state) && Boolean(now.proposal) && now.proposal.state === 'reading' && no >= now.proposal.since,
        // 読んだときの欄を覚え、あとで直したかを比べる
        got: (reply) => ({ ...reply, basis: talkBasis(t) }),
    };
}

/** 作業の所で聞いたことに答える worker に渡すもの（#6273・e1）。本文・コメントは、worker が関所を通して読む */
function answerJob(cfg, state, t) {
    const items = (state.board && state.board.items) || [];
    const it = items.find((x) => x.issue === t.issue);
    const row = (x) => ({ issue: x.issue, title: x.title, status: x.status, aiStatus: x.aiStatus || null, waitingForHuman: Boolean(x.hitl), prs: (x.prs || []).map((p) => p.number) });
    return {
        phase: TALK_ANSWER_PHASE, check: (raw) => (t.way === 'design' ? checkSummary(W.checkWorkReply(raw)) : W.checkWorkReply(raw)),
        // 人間が「設計に戻す」と決めたあとは、合意の何が変わるかを書く（D54）
        material: { ...(t.way === 'design' ? { returned: true } : {}), place: { issue: t.issue, about: t.about || null, title: placeOf(state, t.issue).title, now: it ? row(it) : null, children: items.filter((x) => x.parent && x.parent.number === t.issue).map(row) },
            working: T.workingNow(items, state.running), talks: W.talksForWorker(state.talkStore.list(), t.issue, t.id) },
        wanted: (now) => now.state === 'reading' && !now.picked && t.try >= (now.since || 1),
        got: (reply) => ({ reply }),
    };
}

/** 「新しいアイデアを話す」で聞かれたことに答える worker に渡すもの（#6275）。まだどの作業のことでもないので、place は無い */
function inquiryJob(cfg, state, t, no) {
    return {
        phase: TALK_ANSWER_PHASE, check: W.checkAnswerReply,
        material: { place: null, working: T.workingNow(state.board && state.board.items, state.running), talks: T.relatedTalks(t, state.talkStore.list()) },
        wanted: (now) => !T.ENDS.includes(now.state) && Boolean(now.inquiry) && now.inquiry.state === 'reading' && no >= now.inquiry.since,
        got: (reply) => ({ reply }),
    };
}

/** 1 件を読ませて、返事（形を確かめたもの）を返す */
async function askWorker(cfg, state, t, ask, log, deps) {
    const propose = ask.job === 'propose';
    const inquiry = ask.job === 'answer';
    const answer = inquiry || t.purpose === 'work';
    const noteKey = inquiry ? `${t.id}/a` : t.id;
    const root = workRoot(cfg.repoRoot);
    fs.mkdirSync(root, { recursive: true });
    const work = fs.mkdtempSync(path.join(root, `${WORK_PREFIX}${t.id}-`));
    try {
        const files = { talk: path.join(work, 'talk.json'), reply: path.join(work, 'reply.json'), result: path.join(work, 'result.json'), mcp: path.join(work, 'mcp.json'), notes: path.join(work, 'notes.json') };
        if (answer) {
            if (!state.talkNotes) state.talkNotes = new Map();
            state.talkNotes.set(noteKey, (state.talkNotes.get(noteKey) || new Set()).add(files.notes));
        }
        const images = t.images.map((im) => {
            const name = `image-${im.n}.${im.type}`;
            fs.copyFileSync(state.talkStore.imageFile(t.id, im.n).file, path.join(work, name));
            return path.join(work, name);
        });
        const job = propose ? proposeJob(t, ask.try) : inquiry ? inquiryJob(cfg, state, t, ask.try) : answer ? answerJob(cfg, state, t) : await sortJob(cfg, state, t, deps);
        fs.writeFileSync(files.talk, JSON.stringify({
            // 言い換えたあとで読み直すとき、AI がもとの言葉を別の形で書き写さないように、言い換えた言葉で渡す
            text: talkSwap(t.text, t.marks), images, issue: t.issue, now: new Date(cfg.now()).toISOString(),
            answers: (t.answers || []).map((a) => ({ ask: talkSwap(a.ask, t.marks), text: talkSwap(a.text, t.marks), images: a.images.map((n) => images[t.images.findIndex((im) => im.n === n)]) })), ...job.material,
        }, null, 1));
        const shared = { ...(propose ? { AUTOPILOT_TALK_JOB: 'propose' } : answer ? { AUTOPILOT_TALK_JOB: inquiry ? 'question' : 'answer', AUTOPILOT_TALK_NOTE_FILE: files.notes } : {}), AUTOPILOT_REPO: cfg.repo, AUTOPILOT_RESULT_FILE: files.result, AUTOPILOT_TALK_REPLY_FILE: files.reply };
        const home = os.homedir();
        // 鍵の場所は、関所を動かす道具のプロセスにだけ渡す。worker の環境では、bin/bot-token が鍵を見つけない
        fs.writeFileSync(files.mcp, JSON.stringify({ mcpServers: { talk: {
            command: process.execPath, args: [path.join(__dirname, '..', 'bin', 'talk-mcp')],
            env: { ...shared, PATH: process.env.PATH || '', HOME: home, SMALRUBY_BOT_DIR: process.env.SMALRUBY_BOT_DIR || path.join(home, '.config', 'smalruby-bot'),
                SMALRUBY_BOT_CACHE: process.env.SMALRUBY_BOT_CACHE || path.join(home, '.cache', 'smalruby-bot') },
        } } }));
        const custom = process.env.AUTOPILOT_CLAUDE_CMD;
        const session = `autopilot-${job.phase}-${t.id}-${ask.try}`;
        const res = await (deps.runPhase || require('./runner').runPhase)({
            session, cwd: work, skill: `autopilot-${job.phase}`, issue: 0, resultFile: files.result, log, watchdog: cfg.watchdog,
            command: custom || buildClaudeCommand(cfg.settings, job.phase, {
                extraDirs: [cfg.repoRoot, cfg.snapshotDir].filter(Boolean), snapshotDir: cfg.snapshotDir,
                readOnly: { mcpConfig: files.mcp, mcpTools: ['github_view', 'github_list', ...(answer ? ['note'] : []), 'submit'].map((n) => `mcp__talk__${n}`), deny: deniedFiles(cfg.repoRoot || root) },
            }),
            promptDir: custom ? undefined : cfg.promptDir,
            env: { ...shared, AUTOPILOT_ISSUE: '0', AUTOPILOT_PHASE: job.phase, AUTOPILOT_TALK_FILE: files.talk,
                SMALRUBY_BOT_DIR: path.join(work, 'no-key'), SMALRUBY_BOT_CACHE: path.join(work, 'no-key') },
            shouldStop: () => { const now = state.talkStore.get(t.id); return !now || !job.wanted(now); },
            blocked: state.blockedHub ? state.blockedHub.channel(0, job.phase, session) : undefined,
        });
        if (res && res.action === 'stopped') return null;
        if (!res || !res.ok) throw new Error((res && res.reason) || 'worker が終わりませんでした');
        const r = job.check(JSON.parse(fs.readFileSync(files.reply, 'utf8')));
        if (r.errors.length) throw new Error(`返事の形が合いません（${r.errors.length} か所）`);
        return job.got(r.reply);
    } finally {
        // 途中の「分かった所」は、答えが付かなかったときの貼る文に使うので、作業場所を消す前に話へ移す（D31）
        const cur = answer && state.talkStore.get(t.id);
        const waits = cur && (inquiry ? cur.inquiry && cur.inquiry.state === 'reading' && ask.try >= cur.inquiry.since : cur.state === 'reading' && ask.try >= (cur.since || 1));
        const notes = waits ? readNotes(state, noteKey) : [];
        if (notes.length > ((cur && cur.notes) || []).length) try { state.talkStore.put({ ...cur, notes }); } catch { /* 分かった所が入らないだけ */ }
        const mine = state.talkNotes && state.talkNotes.get(noteKey);
        if (mine && mine.delete(path.join(work, 'notes.json')) && !mine.size) state.talkNotes.delete(noteKey);
        fs.rmSync(work, { recursive: true, force: true });
    }
}

async function runOne(cfg, state, ask, log, deps) {
    const store = state.talkStore;
    const t = store.get(ask.id);
    const propose = ask.job === 'propose';
    const inquiry = ask.job === 'answer';
    const what = propose ? 'proposal' : inquiry || t.purpose === 'work' ? 'answer' : 'sort';
    const fail = (cur, no, error) => (propose ? R.failProposal : inquiry ? I.failInquiry : T.failTry)(cur, { no, error });
    /** いまのもの（読んでいるあいだに変わっている）に当てる。消されていれば何もしない */
    const apply = (change) => {
        const cur = store.get(t.id);
        const next = cur && change(cur);
        if (!next || next === cur) return false;
        try { store.put(next); } catch (e) {
            log(`talk ${t.id}: not saved: ${e.code || e.name}`);
            store.remember(fail(cur, propose ? cur.proposal.try : inquiry ? cur.inquiry.try : cur.try, '返事を保存できませんでした'));
        }
        return true;
    };
    try {
        const got = await askWorker(cfg, state, t, ask, log, deps);
        const used = got && apply((cur) => {
            if (propose) return R.takeProposal(cur, { ...got, no: ask.try, now: cfg.now() });
            if (inquiry) return I.takeInquiry(cur, { no: ask.try, reply: got.reply, now: cfg.now() });
            if (cur.purpose === 'work') return W.takeWorkReply(cur, { no: ask.try, reply: got.reply, now: cfg.now(), limits: T.talkLimits(cfg.settings) });
            const next = T.takeReply(cur, { no: ask.try, reply: got.reply, now: cfg.now(), searched: got.searched, eta: { waiting: T.waitingCount(store.list().filter((x) => x.id !== t.id)), limits: T.talkLimits(cfg.settings) } });
            return next === cur ? cur : { ...next, seen: got.seen };
        });
        // 直す人・本文に足すかを、次の巡回を待たずに決める
        if (used && !inquiry && t.purpose === 'work') require('./talk-fix-io').routeTalks(state, cfg, log);
        log(`talk ${t.id}: ${!used ? 'reply not used' : propose ? 'proposal written' : what === 'answer' ? `answered (${got.reply.kind})` : `sorted (${got.reply.kind})`}`);
    } catch (e) {
        const error = sanitizeForSurface(e.message);
        apply((cur) => fail(cur, ask.try, error));
        log(`talk ${t.id}: ${what} failed: ${error}`);
    }
}

function readIo() {
    const project = require('./project');
    return { gh: project.gh, readToken: project.readToken, hideOutsideTitles: project.hideOutsideTitles };
}
/** 作る直前の探しなおし（talk-make.js）でも、同じ材料を読む */
const readGithub = (cfg, state) => readGithubMaterial(cfg, state, readIo());

/**
 * 待っているものを読み始める（渡されたとき・tick ごと・1 つ終わったとき）。待たずに返す。
 * @param {object} cfg
 * @param {object} state { talkStore, talkRuns, board, running, paused }
 * @param {Function} log
 * @param {object} [deps] I/O の差し替え（テスト用）と onDone
 * @returns {Promise<void>[]} 始めたもの
 */
function startTalkReads(cfg, state, log, deps = {}) {
    if (state.paused || state.booting || !state.talkStore) return [];
    const io = { ...readIo(), ...deps };
    if (!state.talkRuns) state.talkRuns = new Set();
    return T.nextReads(state.talkStore.list(), state.talkRuns, T.talkLimits(cfg.settings)).map((t) => {
        const key = T.runKey(t);
        state.talkRuns.add(key);
        log(`talk ${t.id}: ${t.job === 'propose' ? 'writing a proposal' : t.job === 'answer' || t.purpose === 'work' ? 'answering' : 'sorting'} (try ${t.try})`);
        return apiLedgerIo.withApiScope(t.job === 'propose' ? TALK_PROPOSE_PHASE : t.job === 'answer' || t.purpose === 'work' ? TALK_ANSWER_PHASE : TALK_SORT_PHASE, () => runOne(cfg, state, t, log, io)).finally(() => {
            state.talkRuns.delete(key);
            if (deps.onDone) deps.onDone();
        });
    });
}

module.exports = { TALK_SORT_PHASE, WORK_PREFIX, cleanTalkWork, startTalkReads, readGithub };
