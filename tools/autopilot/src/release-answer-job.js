'use strict';
/**
 * release-answer-job.js — 確認ページで人間が送った答えを、渡されたらすぐ読んで Issue に書く（#5614）。
 *
 * 答えは artifact の db にあり、読めるのは Claude だけ（daemon は読めない）。続きの作業（release-check）が読むのを待つと、
 * 優先度や負荷で何時間も Issue に載らないので、読むだけの小さな worker を順番待ちとは別に 1 つ動かす。
 * worker は答えをファイルに写すだけ。検証とコメントは daemon が行う（`postReleasePageAnswer`。同じ round は二重に書かない）。
 *
 * 進み具合は `state.releaseHandovers[N].read` に持つ: pending（読む前・読んでいる）/ done / failed。
 * pending のあいだは release-check を始めない（{@link isReadingAnswer}）。状態ファイルに残るので、再起動や一時停止のあとは次の tick で読む。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { buildClaudeCommand } = require('./settings');
const { readResultFile } = require('./contract');
const { releasePageUrl } = require('./release-page');
const { sanitizeForSurface } = require('./phases');
const http = require('./release-check-http');
const { topicPrOf } = require('./release-version');

const RELEASE_ANSWER_PHASE = 'release-answer';

/** 答えを読んでいる（読む前も含む）か。このあいだ、同じ EPIC の release-check は始めない */
function isReadingAnswer(state, issue) {
    const h = state.releaseHandovers && state.releaseHandovers[issue];
    return Boolean(h && h.read === 'pending');
}

/** worker に答えを読ませる。返すのは db の文書（送った答えが無ければ空） */
async function readAnswer(cfg, state, issue, log, deps) {
    const comments = await deps.listIssueComments(cfg.repo, issue, await deps.readToken());
    const { check } = require('./release-check').releaseCheckView(comments);
    if (!check) throw new Error('観点のコメントがありません');
    // repo の tmp/ の中で動かす。OS の一時フォルダでは Claude が「このフォルダを信用するか」を聞いて終わってしまう
    const root = cfg.repoRoot ? path.join(cfg.repoRoot, 'tmp') : os.tmpdir();
    fs.mkdirSync(root, { recursive: true });
    const work = fs.mkdtempSync(path.join(root, `autopilot-release-answer-${issue}-`));
    try {
        const resultFile = path.join(work, 'result.json');
        const answerFile = path.join(work, 'answer.json');
        const custom = process.env.AUTOPILOT_CLAUDE_CMD;
        const session = `autopilot-${RELEASE_ANSWER_PHASE}-${issue}`;
        const res = await (deps.runPhase || require('./runner').runPhase)({
            session, cwd: work, skill: 'autopilot-release-answer', issue: 0, resultFile, log, watchdog: cfg.watchdog,
            command: custom || buildClaudeCommand(cfg.settings, RELEASE_ANSWER_PHASE, {
                extraDirs: [cfg.snapshotDir].filter(Boolean), snapshotDir: cfg.snapshotDir,
            }),
            promptDir: custom ? undefined : cfg.promptDir,
            env: {
                AUTOPILOT_ISSUE: '0', AUTOPILOT_PHASE: RELEASE_ANSWER_PHASE, AUTOPILOT_RESULT_FILE: resultFile,
                AUTOPILOT_ARTIFACT_URL: releasePageUrl(state.releasePages, issue), AUTOPILOT_RELEASE_ROUND: String(check.round),
                AUTOPILOT_ANSWER_FILE: answerFile,
            },
            blocked: state.blockedHub ? state.blockedHub.channel(0, RELEASE_ANSWER_PHASE, session) : undefined,
        });
        if (!res || !res.ok) throw new Error((res && res.reason) || 'worker が終わりませんでした');
        const parsed = readResultFile(resultFile);
        if (!parsed.ok) throw new Error(parsed.errors.join('; '));
        if (parsed.result.signal !== 'done') throw new Error(parsed.result.summary || parsed.result.reason || 'worker が答えを読めませんでした');
        return JSON.parse(fs.readFileSync(answerFile, 'utf8'));
    } finally {
        fs.rmSync(work, { recursive: true, force: true });
    }
}

/** 1 件を読んで Issue に書く。失敗しても、続きの作業がもう一度読むので止めない */
async function runOne(cfg, state, issue, log, deps) {
    const finish = (patch) => {
        const h = state.releaseHandovers && state.releaseHandovers[issue];
        if (h) http.setReleaseHandover(state, issue, { ...h, ...patch }, log, deps.stateDeps);
    };
    try {
        const answer = await readAnswer(cfg, state, issue, log, deps);
        // 読んでいるあいだに取り消された。答えは書かない
        if (!isReadingAnswer(state, issue)) return;
        const item = ((state.board && state.board.items) || []).find((x) => x && x.issue === issue) || {};
        const r = await http.postReleasePageAnswer({ cfg, log }, { issue, answer, pr: (topicPrOf(item) || {}).number || null }, deps);
        if (!r.ok) throw new Error(r.error);
        if (r.action === 'none' || r.action === 'incomplete') {
            // 答えを送る前に押した・一部の観点だけの答えだった。人間の番に戻して、押し直せるようにする
            const partial = r.action === 'incomplete';
            log(`#${issue}: release answer: ${partial ? `incomplete (${r.missing.join(',')})` : 'not submitted yet'}`);
            finish({ read: 'failed', readError: partial ? `${r.missing.join('・')} に、まだ答えていません` : '確認ページの答えがまだ送られていません' });
            await http.releaseUndoOnce({ cfg, state, log }, issue, { ...deps, undoText: partial
                ? `確認ページの答えに、まだ答えていない観点（${r.missing.join('・')}）があったので、使いませんでした。モニターの作業机の［確かめる］で、全部の観点に答えてください。`
                : '確認ページの答えがまだ送られていません。確認ページで「答えを送る」を押してから、もう一度 ⋯ の「確認ページの答えを AI に渡す」を押してください。' });
            return;
        }
        if (r.action === 'stale-version') {
            const why = `確認ページの答えは、前の版（${r.from}）を見たものです。${r.points.join('・')} に関わる所が変わったので、使いませんでした。モニターの作業机の［確かめる］で、いまの画面を見て答えてください。`;
            log(`#${issue}: release answer: stale version ${r.from} -> ${r.to}`);
            finish({ read: 'failed', readError: `前の版（${r.from}）を見た答えでした` });
            await http.releaseUndoOnce({ cfg, state, log }, issue, { ...deps, undoText: why });
            return;
        }
        finish({ read: 'done' });
        log(`#${issue}: release answer round ${r.round} written (${r.action}, NG ${r.ng})`);
    } catch (e) {
        const error = sanitizeForSurface(e.message);
        finish({ read: 'failed', readError: error });
        log(`#${issue}: release answer read failed: ${error}`);
    }
}

/**
 * まだ読んでいない答えを読み始める（渡されたとき・tick ごと）。同じ EPIC を重ねて読まない。待たずに返す。
 * @param {object} cfg
 * @param {object} state { releaseHandovers, releasePages, releaseAnswerJobs, board, paused }
 * @param {function} log
 * @param {object} [deps] I/O の差し替えと onDone(issue)（読み終わったあと。続きを始める）
 * @returns {Promise<void>[]} 始めたもの（テスト用）
 */
function startPendingAnswerReads(cfg, state, log, deps = {}) {
    if (state.paused) return [];
    const project = require('./project');
    const io = { listIssueComments: project.listIssueComments, readToken: project.readToken, ...deps };
    if (!state.releaseAnswerJobs) state.releaseAnswerJobs = new Set();
    const items = (state.board && state.board.items) || [];
    const started = [];
    for (const key of Object.keys(state.releaseHandovers || {})) {
        const issue = Number(key);
        const it = items.find((x) => x && x.issue === issue);
        if (!isReadingAnswer(state, issue) || state.releaseAnswerJobs.has(issue) || !it || it.hitl) continue;
        state.releaseAnswerJobs.add(issue);
        log(`#${issue}: release answer: reading the page`);
        started.push(runOne(cfg, state, issue, log, io).finally(() => {
            state.releaseAnswerJobs.delete(issue);
            if (deps.onDone) deps.onDone(issue);
        }));
    }
    return started;
}

module.exports = { RELEASE_ANSWER_PHASE, isReadingAnswer, startPendingAnswerReads };
