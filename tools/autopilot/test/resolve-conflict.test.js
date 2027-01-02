'use strict';

// コンフリクトの検知と AI による解消（#1348）。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
    PHASE_BY_COMMAND,
    prConflictState,
    canResolveConflict,
    resolveConflictFailureBody,
    normalizeBoardEnrichment,
    phaseForItem,
} = require('../src/phases');
const { execFile, execFileSync } = require('child_process');
const { promisify } = require('util');
const { abortMerge, followBaseBranch, runConflictResolver, resolveInline, readRunResult, dispatchResolveConflict } = require('../src/daemon');
const { MONITOR_HTML } = require('../src/monitor');

test('resolve-conflict フェーズは AI Status=Resolving Conflicts に対応する', () => {
    assert.deepEqual(PHASE_BY_COMMAND['resolve-conflict'], {
        skill: 'autopilot-resolve-conflict', aiStatus: 'Resolving Conflicts',
    });
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'prompts', 'autopilot-resolve-conflict.md')));
});

test('phaseForItem は resolve-conflict を自動で選ばない（ボタンか着手時の追従からだけ起動する）', () => {
    for (const status of ['Review', 'DoD', 'Blocked', 'In Progress', 'Sprint Backlog']) {
        for (const hitlLabel of [false, true]) {
            const phase = phaseForItem({ issue: 1, status, aiStatus: 'Resolving Conflicts', hitlLabel, labels: [] }, { pr: 1 });
            assert.notEqual(phase, 'resolve-conflict');
        }
    }
});

test('normalizeBoardEnrichment は PR の mergeable を持ち回る', () => {
    const out = normalizeBoardEnrichment({
        state: 'OPEN',
        closedByPullRequestsReferences: { nodes: [
            { number: 1, state: 'OPEN', isDraft: false, mergeable: 'CONFLICTING' },
            { number: 2, state: 'MERGED', isDraft: false },
        ] },
    });
    assert.equal(out.prs[0].mergeable, 'CONFLICTING');
    assert.equal(out.prs[1].mergeable, null);
});

test('normalizeBoardEnrichment は PR の head / base のブランチを持ち回る（#3179）', () => {
    const out = normalizeBoardEnrichment({
        state: 'OPEN',
        closedByPullRequestsReferences: { nodes: [
            { number: 1, state: 'OPEN', isDraft: true, headRefName: 'topic/x-9', baseRefName: 'develop' },
            { number: 2, state: 'MERGED', isDraft: false },
        ] },
    });
    assert.deepEqual([out.prs[0].branch, out.prs[0].base], ['topic/x-9', 'develop']);
    assert.deepEqual([out.prs[1].branch, out.prs[1].base], [null, null]);
});

test('prConflictState: OPEN の PR だけを見て conflict / unknown / clean / null を返す', () => {
    assert.equal(prConflictState([]), null);
    assert.equal(prConflictState([{ state: 'MERGED', mergeable: 'CONFLICTING' }]), null);
    assert.equal(prConflictState([{ state: 'OPEN', mergeable: 'CONFLICTING' }]), 'conflict');
    assert.equal(prConflictState([{ state: 'OPEN', mergeable: 'UNKNOWN' }]), 'unknown');
    assert.equal(prConflictState([{ state: 'OPEN', mergeable: null }]), 'unknown');
    assert.equal(prConflictState([{ state: 'OPEN', mergeable: 'MERGEABLE' }]), 'clean');
    assert.equal(prConflictState([
        { state: 'OPEN', mergeable: 'MERGEABLE' }, { state: 'OPEN', mergeable: 'CONFLICTING' },
    ]), 'conflict');
});

test('canResolveConflict: コンフリクトした OPEN の PR があり、終端でなく、実行中でないときだけ', () => {
    const it = { issue: 5, status: 'Review', prs: [{ state: 'OPEN', mergeable: 'CONFLICTING' }] };
    assert.equal(canResolveConflict(it, []), true);
    assert.equal(canResolveConflict(it, [5]), false);
    assert.equal(canResolveConflict({ ...it, status: 'Close' }, []), false);
    assert.equal(canResolveConflict({ ...it, prs: [{ state: 'OPEN', mergeable: 'UNKNOWN' }] }, []), false);
    assert.equal(canResolveConflict({ ...it, prs: [] }, []), false);
    assert.equal(canResolveConflict(null, []), false);
});

test('canResolveConflict はブラウザに埋め込める（自己完結）', () => {
    // eslint-disable-next-line no-new-func
    const fn = new Function(`${String(canResolveConflict)}; return canResolveConflict;`)();
    assert.equal(fn({ issue: 1, status: 'Blocked', prs: [{ state: 'OPEN', mergeable: 'CONFLICTING' }] }, []), true);
    assert.match(MONITOR_HTML, /function canResolveConflict/);
    // POST /resolve-conflict?issue=N はモニターの操作の部品（runOp）が query から組み立てる（#2874）
    assert.match(MONITOR_HTML, /runOp\(\{ op: 'resolve-conflict', issue, btn, query: \{ issue \}/);
});

test('resolveConflictFailureBody はファイルと理由を載せ、🙋 を外す案内をする', () => {
    const body = resolveConflictFailureBody('origin/develop', ['package-lock.json', 'a.js'], 'テストが通らない');
    assert.match(body, /`origin\/develop`/);
    assert.match(body, /- `package-lock.json`\n- `a.js`/);
    assert.match(body, /テストが通らない/);
    assert.match(body, /🙋 HITL/);
});

// ---- git をまねる exec ----
function fakeExec(handlers, calls) {
    return async (cmd, args) => {
        const key = [path.basename(cmd), ...args].join(' ');
        calls.push(key);
        for (const [re, fn] of handlers) {
            if (re.test(key)) return fn(key);
        }
        return { stdout: '' };
    };
}
const fail = (msg) => () => { const e = new Error(msg); e.stderr = msg; throw e; };

test('followBaseBranch: コンフリクトしたファイルを返し、keepConflict なら merge を中断しない', async () => {
    const handlers = [
        [/^git rev-list --count/, () => ({ stdout: '4\n' })],
        [/^bot-git merge/, fail('CONFLICT (content): Merge conflict in package-lock.json')],
        [/^git diff --name-only --diff-filter=U/, () => ({ stdout: 'package-lock.json\n' })],
    ];
    const kept = [];
    const r1 = await followBaseBranch('/w', 'develop', () => {}, { execFileP: fakeExec(handlers, kept), botGitBin: 'bot-git', keepConflict: true });
    assert.equal(r1.status, 'conflict');
    assert.deepEqual(r1.files, ['package-lock.json']);
    assert.ok(!kept.some((c) => c.startsWith('git merge --abort')));

    const aborted = [];
    const r2 = await followBaseBranch('/w', 'develop', () => {}, { execFileP: fakeExec(handlers, aborted), botGitBin: 'bot-git' });
    assert.equal(r2.status, 'conflict');
    assert.ok(aborted.some((c) => c.startsWith('git merge --abort')));
});

function resolverFixture({ signal = 'done', merging = false, remoteHead = 'abc', pr = 10 } = {}) {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-'));
    const calls = [];
    const exec = fakeExec([
        [/^git rev-parse -q --verify MERGE_HEAD/, () => (merging ? { stdout: 'x' } : fail('no')())],
        [/^git diff --name-only --diff-filter=U/, () => ({ stdout: '' })],
        [/^git merge-base --is-ancestor/, () => ({ stdout: '' })],
        [/^git rev-parse HEAD/, () => ({ stdout: 'abc\n' })],
        [/^git rev-parse --abbrev-ref HEAD/, () => ({ stdout: 'topic/autopilot-1\n' })],
        [/^git rev-parse origin\//, () => ({ stdout: `${remoteHead}\n` })],
    ], calls);
    let env = null;
    const deps = {
        execFileP: exec,
        workerCommand: () => ({ command: 'true', promptDir: undefined }),
        runPhase: async (o) => { env = o.env; return { ok: true }; },
        readResultFile: () => ({ ok: true, result: { signal, summary: 'lock を作り直した' } }),
    };
    const p = {
        issue: 1, cwd, baseBranch: 'develop', baseRef: 'origin/develop', files: ['package-lock.json'], pr,
        cfg: { project: 4, repo: 'o/r' }, log: () => {}, deps,
    };
    return { p, calls, getEnv: () => env };
}

test('runConflictResolver: 解消・push 済みなら ok。worker にファイルと PR を渡す', async () => {
    const f = resolverFixture();
    const r = await runConflictResolver(f.p);
    assert.deepEqual(r, { ok: true, summary: 'lock を作り直した' });
    assert.equal(f.getEnv().AUTOPILOT_CONFLICT_FILES, 'package-lock.json');
    assert.equal(f.getEnv().AUTOPILOT_PR, '10');
    assert.equal(f.getEnv().AUTOPILOT_BASE_REF, 'origin/develop');
});

test('runConflictResolver: 結果に issue・phase が無ければ補ってログに残し、違えば不正にする（#6240）', async () => {
    const runWith = async (extra) => {
        const f = resolverFixture();
        const logs = [];
        f.p.log = (m) => logs.push(m);
        delete f.p.deps.readResultFile;
        f.p.deps.runPhase = async (o) => {
            fs.writeFileSync(o.resultFile, JSON.stringify({ signal: 'done', summary: 's', hitl: false, ...extra }));
            return { ok: true };
        };
        return { r: await runConflictResolver(f.p), logs: logs.join('\n') };
    };
    const filled = await runWith({});
    assert.deepEqual(filled.r, { ok: true, summary: 's' });
    assert.match(filled.logs, /#1: .*issue・phase.*補った/);
    const full = await runWith({ issue: 1, phase: 'resolve-conflict' });
    assert.equal(full.r.ok, true);
    assert.doesNotMatch(full.logs, /補った/);
    const other = await runWith({ issue: 2, phase: 'resolve-conflict' });
    assert.equal(other.r.ok, false);
    assert.match(other.r.reason, /issue must be 1/);
});

test('readRunResult: dispatch の結果も、動かした Issue と段で補ってログに残す（#6240）', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rr-')), 'r.json');
    fs.writeFileSync(file, JSON.stringify({ issue: 6034, signal: 'done', summary: 's', hitl: true }));
    const logs = [];
    const r = readRunResult(file, { issue: 6034, phase: 'release-check' }, (m) => logs.push(m));
    assert.equal(r.ok, true);
    assert.equal(r.result.phase, 'release-check');
    assert.equal(logs.length, 1);
    assert.match(logs[0], /^#6034: .*phase.*補った/);
});

test('runConflictResolver: worker が hitl なら失敗として返す', async () => {
    const f = resolverFixture({ signal: 'hitl', merging: true });
    const r = await runConflictResolver(f.p);
    assert.equal(r.ok, false);
    assert.ok(f.calls.some((c) => c.startsWith('git merge --abort')));
});

test('runConflictResolver: done でも merge 途中・未 push なら失敗にする', async () => {
    const merging = await runConflictResolver(resolverFixture({ merging: true }).p);
    assert.equal(merging.ok, false);
    assert.match(merging.reason, /MERGE_HEAD/);
    const unpushed = await runConflictResolver(resolverFixture({ remoteHead: 'old' }).p);
    assert.equal(unpushed.ok, false);
    assert.match(unpushed.reason, /push/);
    // PR が無ければリモートは確かめない
    const noPr = await runConflictResolver(resolverFixture({ remoteHead: 'old', pr: null }).p);
    assert.equal(noPr.ok, true);
});

function dispatchFixture({ follow, resolver } = {}) {
    const writes = [];
    const comments = [];
    const faces = [];
    const stops = [];
    const state = {
        running: new Map(),
        history: [],
        board: { items: [{ issue: 7, status: 'Review', aiStatus: null, prs: [{ number: 70, state: 'OPEN', mergeable: 'CONFLICTING' }] }] },
        itemsCache: { items: [{ issue: 7, itemId: 'I7', status: 'Review', aiStatus: null, hitlLabel: true, labels: [] }] },
    };
    const cfg = { now: () => 1000, repo: 'o/r', owner: 'o', project: 4, projectId: 'P', fields: {} };
    const deps = {
        readToken: async () => 'r',
        botToken: async () => 'b',
        getDirectives: async () => ({ base: null }),
        checkOutsideText: async () => 'ok', ensureWorktree: async () => '/w',
        followBaseBranch: async () => follow,
        runConflictResolver: async () => resolver,
        setField: async (ctx, itemId, field, value) => writes.push([field, value]),
        postIssueComment: async (repo, issue, body) => comments.push(body),
        syncFaces: async (it) => faces.push(it),
        execFileP: async () => ({ stdout: '' }),
        stopLeftovers: (opts) => { stops.push(opts.issues); return []; },
    };
    return { state, cfg, deps, writes, comments, faces, stops };
}

test('dispatchResolveConflict: 解消できたら AI Status を元に戻し、Status には触らない', async () => {
    const f = dispatchFixture({
        follow: { status: 'conflict', baseRef: 'origin/develop', files: ['package-lock.json'] },
        resolver: { ok: true, summary: 'ok' },
    });
    f.state.directives = new Map([[7, { after: [] }], [8, { after: [] }]]);
    await dispatchResolveConflict({ issue: 7, pr: 70 }, f.cfg, f.state, () => {}, f.deps);
    // worker が終わったら、その Issue の本文のキャッシュだけを捨てる（#3486）
    assert.deepStrictEqual([...f.state.directives.keys()], [8]);
    assert.deepEqual(f.writes, [['AI Status', 'Resolving Conflicts'], ['AI Status', null]]);
    assert.equal(f.comments.length, 0);
    assert.equal(f.state.running.size, 0);
    assert.equal(f.state.board.items[0].prs[0].mergeable, 'MERGEABLE');
    assert.equal(f.state.history[0].outcome, 'done');
    // run が終わったら、その worktree の dev server を止める（#1381）
    assert.deepEqual(f.stops, [[7]]);
});

test('dispatchResolveConflict: 解消できなければコメントして 🙋 を付ける（Status は変えない）', async () => {
    const f = dispatchFixture({
        follow: { status: 'conflict', baseRef: 'origin/develop', files: ['a.js'] },
        resolver: { ok: false, reason: '仕様の判断が要る' },
    });
    await dispatchResolveConflict({ issue: 7, pr: 70 }, f.cfg, f.state, () => {}, f.deps);
    assert.ok(f.writes.every(([field]) => field === 'AI Status'));
    assert.equal(f.comments.length, 1);
    assert.match(f.comments[0], /仕様の判断が要る/);
    assert.equal(f.faces.length, 1);
    assert.equal(f.faces[0].hitlLabel, true);
    assert.equal(f.faces[0].status, 'Review');
    assert.equal(f.state.history[0].outcome, 'hitl');
});

test('dispatchResolveConflict: worktree が汚れて追従できなければ、繰り返さずに Blocked + 🙋 で理由を出す（#3841）', async () => {
    let resolverCalled = false;
    const f = dispatchFixture({
        follow: { status: 'skipped-dirty', baseRef: 'origin/topic/x', files: ['notes.txt', 'f.js'] },
    });
    f.deps.runConflictResolver = async () => { resolverCalled = true; return { ok: true }; };
    await dispatchResolveConflict({ issue: 7, pr: 70 }, f.cfg, f.state, () => {}, f.deps);
    assert.equal(resolverCalled, false, 'worker は起動しない');
    assert.deepEqual(f.writes, [['Status', 'Blocked']]);
    assert.equal(f.comments.length, 1);
    assert.match(f.comments[0], /notes\.txt/);
    assert.match(f.comments[0], /f\.js/);
    assert.match(f.comments[0], /origin\/topic\/x/);
    assert.equal(f.faces.length, 1);
    assert.equal(f.faces[0].hitlLabel, true);
    assert.equal(f.faces[0].status, 'Blocked');
    assert.equal(f.state.history[0].outcome, 'hitl');
    assert.equal(f.state.running.size, 0);
});

test('dispatchResolveConflict: clean に merge できたら worker を起動せず push だけ', async () => {
    let resolverCalled = false;
    const f = dispatchFixture({ follow: { status: 'followed', baseRef: 'origin/develop' } });
    f.deps.runConflictResolver = async () => { resolverCalled = true; return { ok: true }; };
    const pushed = [];
    f.deps.execFileP = async (cmd, args) => { pushed.push(args.join(' ')); return { stdout: '' }; };
    await dispatchResolveConflict({ issue: 7, pr: 70 }, f.cfg, f.state, () => {}, f.deps);
    assert.equal(resolverCalled, false);
    assert.deepEqual(pushed, ['push origin HEAD']);
    assert.deepEqual(f.writes, []);
});

test('dispatchResolveConflict: 宣言の topic が消えていれば develop に追従する（#3793）', async () => {
    const f = dispatchFixture({ follow: { status: 'current', baseRef: 'origin/develop' } });
    const bases = [];
    f.deps.getDirectives = async () => ({ base: 'topic/gone-1' });
    f.deps.resolveDispatchBase = async (item, declared) => { assert.equal(declared, 'topic/gone-1'); return 'develop'; };
    f.deps.ensureWorktree = async (issue, pr, base) => { bases.push(base); return '/w'; };
    f.deps.followBaseBranch = async (cwd, base) => { bases.push(base); return { status: 'current', baseRef: 'origin/develop' }; };
    await dispatchResolveConflict({ issue: 7, pr: 70 }, f.cfg, f.state, () => {}, f.deps);
    assert.deepEqual(bases, ['develop', 'develop']);
});

test('dispatchResolveConflict: PR が無ければ何もしない', async () => {
    const f = dispatchFixture({ follow: { status: 'current', baseRef: 'origin/develop' } });
    f.deps.findPrForIssue = async () => null;
    await dispatchResolveConflict({ issue: 7 }, f.cfg, f.state, () => {}, f.deps);
    assert.equal(f.state.history[0].outcome, 'skipped');
    assert.deepEqual(f.writes, []);
});

test('resolveInline: 着手時のコンフリクトは解消中だけ phase と AI Status を切り替える', async () => {
    const state = { running: new Map([[3, { phase: 'address-review', session: 's', since: 0 }]]), board: null };
    const ai = [];
    let seenPhase = null;
    let seenSession = null;
    const r = await resolveInline({ issue: 3 }, {
        cwd: '/w', baseBranch: 'develop', follow: { baseRef: 'origin/develop', files: ['x'] }, pr: 30,
        cfg: {}, state, log: () => {}, setAi: async (v) => ai.push(v),
        runConflictResolver: async (q) => {
            seenPhase = state.running.get(3).phase;
            seenSession = state.running.get(3).session;
            assert.equal(q.pr, 30);
            return { ok: true, summary: 's' };
        },
    });
    assert.equal(r.ok, true);
    assert.equal(seenPhase, 'resolve-conflict');
    // POST /stop が消すのは解消中の worker のセッション（#3506）
    assert.equal(seenSession, 'autopilot-resolve-conflict-3');
    assert.equal(state.running.get(3).phase, 'address-review');
    assert.equal(state.running.get(3).session, 's');
    assert.deepEqual(ai, ['Resolving Conflicts']);
});

// === #3506: POST /stop で resolve-conflict の worker も起動し直さずに止める ===

test('#3506 runConflictResolver: 止めた印を runPhase に渡し、止めたら merge を中断して stopped で返す', async () => {
    const f = resolverFixture({ merging: true });
    let seenShouldStop = null;
    f.p.shouldStop = () => true;
    f.p.deps.runPhase = async (o) => { seenShouldStop = o.shouldStop; return { ok: false, action: 'stopped', reason: 'stopped by human (POST /stop)' }; };
    f.p.deps.readResultFile = () => { throw new Error('止めたら結果ファイルを読まない'); };
    const r = await runConflictResolver(f.p);
    assert.equal(typeof seenShouldStop, 'function');
    assert.equal(seenShouldStop(), true);
    assert.equal(r.ok, false);
    assert.equal(r.stopped, true);
    assert.match(r.reason, /人間が止め/);
    assert.ok(f.calls.some((c) => c.startsWith('git merge --abort')));
});

test('#3506 runConflictResolver: 実際の runPhase も止めた印があれば起動せず（restart しない）stopped で返す', async () => {
    const runner = require('../src/runner');
    const launched = [];
    const killed = [];
    const term = {
        kind: 'fake',
        launch: (s) => launched.push(s),
        killSession: (s) => killed.push(s),
        snapshot: () => ({ alive: false, screen: '' }),
    };
    const f = resolverFixture({ merging: true });
    delete f.p.deps.runPhase;
    f.p.deps.runPhase = (o) => runner.runPhase({ ...o, terminal: term, terminalSettings: { blockedMode: 'hitl' }, watchdog: { pollMs: 1 } });
    f.p.shouldStop = () => true;
    const r = await runConflictResolver(f.p);
    assert.equal(r.stopped, true);
    assert.deepEqual(launched, []);
    assert.deepEqual(killed, ['autopilot-resolve-conflict-1']);
});

test('#3506 dispatchResolveConflict: 止めた印を resolver に渡し、止めたら理由を書いて 🙋、印は終わりに捨てる', async () => {
    const f = dispatchFixture({ follow: { status: 'conflict', baseRef: 'origin/develop', files: ['a.js'] } });
    f.state.conflictStops = new Set([7, 8]);
    let seen = null;
    f.deps.runConflictResolver = async (q) => { seen = q.shouldStop(); return { ok: false, stopped: true, reason: '人間が止めました（POST /stop）' }; };
    await dispatchResolveConflict({ issue: 7, pr: 70 }, f.cfg, f.state, () => {}, f.deps);
    assert.equal(seen, true);
    assert.equal(f.comments.length, 1);
    assert.match(f.comments[0], /人間が止め/);
    assert.equal(f.faces[0].hitlLabel, true);
    assert.equal(f.faces[0].status, 'Review');
    assert.equal(f.state.history[0].outcome, 'stopped');
    assert.deepEqual([...f.state.conflictStops], [8], '自分の印だけを捨てる');
    assert.deepEqual(f.writes, [['AI Status', 'Resolving Conflicts'], ['AI Status', null]]);
});

test('#3506 dispatchResolveConflict: worker を起動する前に終わっても印は捨てる', async () => {
    const f = dispatchFixture({ follow: { status: 'current', baseRef: 'origin/develop' } });
    f.state.conflictStops = new Set([7]);
    await dispatchResolveConflict({ issue: 7, pr: 70 }, f.cfg, f.state, () => {}, f.deps);
    assert.equal(f.state.conflictStops.has(7), false);
});

test('#3506 resolveInline: 止めた印を resolver に渡し、終わったら捨てる', async () => {
    const state = { running: new Map([[3, { phase: 'implement', session: 's', since: 0 }]]), board: null, conflictStops: new Set([3]) };
    let seen = null;
    const r = await resolveInline({ issue: 3 }, {
        cwd: '/w', baseBranch: 'develop', follow: { baseRef: 'origin/develop', files: ['x'] }, pr: null,
        cfg: {}, state, log: () => {}, setAi: async () => {},
        runConflictResolver: async (q) => { seen = q.shouldStop(); return { ok: false, stopped: true, reason: '人間が止めました' }; },
    });
    assert.equal(seen, true);
    assert.equal(r.stopped, true);
    assert.equal(state.conflictStops.has(3), false);
    assert.equal(state.running.get(3).phase, 'implement');
});

// === #5071: 解いているあいだに base が進んでも結果を捨てない・中断したマージを残さない ===

/** worker を起こす前だけ MERGE_HEAD があり、HEAD は `contained` の commit だけを取り込んでいる git */
function movingBaseFixture({ contained, pr }) {
    const f = resolverFixture({ pr });
    let resolved = false;
    f.p.deps.execFileP = fakeExec([
        [/^git rev-parse -q --verify MERGE_HEAD/, () => (resolved ? fail('no')() : { stdout: 'startsha\n' })],
        [/^git merge-base --is-ancestor/, (key) => (contained.some((c) => key.includes(` ${c} HEAD`)) ? { stdout: '' } : fail('not ancestor')())],
        [/^git rev-parse HEAD/, () => ({ stdout: 'abc\n' })],
        [/^git rev-parse --abbrev-ref HEAD/, () => ({ stdout: 'topic/autopilot-1\n' })],
        [/^git rev-parse origin\//, () => ({ stdout: 'abc\n' })],
    ], f.calls);
    f.p.deps.runPhase = async () => { resolved = true; return { ok: true }; };
    return f;
}

test('#5071 runConflictResolver: 解いているあいだに base が進んでも、始めに取りこむ commit が入っていれば ok', async () => {
    // origin/develop は進んで HEAD に入っていない。子の PR（pr あり）でも、topic の取り込み（pr なし）でも同じ
    for (const pr of [10, null]) {
        const r = await runConflictResolver(movingBaseFixture({ contained: ['startsha'], pr }).p);
        assert.deepEqual(r, { ok: true, summary: 'lock を作り直した' });
    }
});

test('#5071 runConflictResolver: 始めに取りこむ commit が HEAD に無ければ、これまでどおり失敗にする', async () => {
    const r = await runConflictResolver(movingBaseFixture({ contained: ['origin/develop'], pr: 10 }).p);
    assert.equal(r.ok, false);
    assert.match(r.reason, /取り込んでいません/);
});

/** topic で main を merge してコンフリクトした、本物の git の repo */
function conflictedRepo(t) {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-git-'));
    t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com',
        '-c', 'core.hooksPath=/dev/null', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const write = (f, text) => fs.writeFileSync(path.join(cwd, f), text);
    git('init', '-q', '-b', 'main');
    write('a', '1\n'); write('b', '1\n');
    git('add', '.'); git('commit', '-qm', 'base');
    git('checkout', '-qb', 'topic');
    write('a', 'topic\n'); git('commit', '-qam', 'topic');
    git('checkout', '-q', 'main');
    write('a', 'main\n'); write('b', 'main\n'); git('commit', '-qam', 'main');
    git('checkout', '-q', 'topic');
    assert.throws(() => git('merge', 'main'));
    return { cwd, git, write };
}
const realExec = promisify(execFile);

test('#5071 abortMerge: stage したあとに書きかえた解消の途中でも、マージの前に戻す', async (t) => {
    const { cwd, git, write } = conflictedRepo(t);
    write('a', 'resolved\n'); git('add', 'a');
    write('a', 'resolved again\n'); // これだけだと git merge --abort は「not uptodate」で断る
    assert.equal(await abortMerge(cwd, realExec), 'aborted');
    assert.equal(git('status', '--porcelain'), '');
    assert.equal(fs.readFileSync(path.join(cwd, 'a'), 'utf8'), 'topic\n');
    assert.throws(() => git('rev-parse', '-q', '--verify', 'MERGE_HEAD'));
});

test('#5071 abortMerge: マージの途中でなければ、未コミットの変更に触らない', async (t) => {
    const { cwd, git, write } = conflictedRepo(t);
    git('merge', '--abort');
    write('b', 'human\n');
    assert.equal(await abortMerge(cwd, realExec), 'none');
    assert.equal(fs.readFileSync(path.join(cwd, 'b'), 'utf8'), 'human\n');
});

test('#6276 設計に戻したので止めた解消は、コメントも 🙋 も付けず、様子を残す', async () => {
    const stopped = { ok: false, stopped: true, reason: '人間が止めました（POST /stop）' };
    const f = dispatchFixture({ follow: { status: 'conflict', baseRef: 'origin/topic/x', files: ['a.js'] } });
    f.state.returnStops = new Set([7]);
    f.deps.runConflictResolver = async () => { assert.equal(f.state.returnStops.has(7), false, '前の印は、始めるときに捨てる'); f.state.returnStops.add(7); return stopped; };
    await dispatchResolveConflict({ issue: 7, pr: 70 }, f.cfg, f.state, () => {}, f.deps);
    assert.deepEqual([f.comments, f.faces, f.state.history[0].outcome], [[], [], 'stopped']);
    assert.deepEqual(f.writes.at(-1), ['AI Status', null]);
    assert.equal(f.state.returnStops.has(7), false);
    // 着手のときの解消も見分けられる（daemon が Blocked にしない）
    const state = { running: new Map([[3, { phase: 'implement', session: 's', since: 0 }]]), board: null, returnStops: new Set([3]) };
    const p = { cwd: '/w', baseBranch: 'develop', follow: { baseRef: 'x', files: ['x'] }, pr: null, cfg: {}, state, log: () => {}, setAi: async () => {}, runConflictResolver: async () => stopped };
    assert.equal((await resolveInline({ issue: 3 }, p)).returned, true);
    assert.equal((await resolveInline({ issue: 3 }, p)).returned, false, '人間が止めたとき');
});
