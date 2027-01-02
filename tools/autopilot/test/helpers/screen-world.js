'use strict';
/** 小さな PR の画面の確認（#6119・#6120）のテストの道具。GitHub・git・板の代わりを作る。実 GitHub には触らない。 */
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const shotsIo = require('../../src/release-shots-io');
const { releaseMergeCheckOnce } = require('../../src/release-check-http');
const { releaseReviewOnce } = require('../../src/release-review-http');
const { releaseViewOnce } = require('../../src/release-view-http');
const { draftOnce } = require('../../src/release-draft-io');
const { addReply } = require('../../src/release-reply');
const { stickyUpsertPlan } = require('../../src/phases');
const { attachSorts } = require('../../src/screen-sort-io');
const { attachCare } = require('../../src/screen-fix-io');
const { ciOf } = require('../../src/project');
const { renderSortComment, latestSort } = require('../../src/screen-sort');

const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot', id: 297607354 };
const A = 'packages/scratch-gui/src/a.jsx';
const B = 'packages/scratch-gui/src/b.jsx';
const V = (c) => c.repeat(40);
const GREEN = [{ __typename: 'CheckRun', name: 'test', status: 'COMPLETED', conclusion: 'SUCCESS' }];
const CI = (status, conclusion) => [{ __typename: 'CheckRun', name: 'test', status, conclusion }];
const SEEN = (o) => ({ results: {}, decisions: {}, comment: '', ...o });
const ok = { verdict: 'ok', note: '' };
const ng = (note) => ({ verdict: 'ng', note });

/** GitHub・git・板の代わり。`diff['b>c']` が版のあいだに変わったファイル（無ければ分からない） */
function world() {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'screen-check-'));
    const env = { AUTOPILOT_STATE_DIR: path.join(repoRoot, 'state') };
    const w = { comments: [], head: V('b'), diff: {}, merged: false, closed: false, labels: ['🙋 HITL'], issues: [], intents: [], down: false, clock: 1000, n: 0, reads: 0, ticks: 0, enrolled: [], facts: {}, fixes: [] };
    w.sort = { kind: 'human', reason: '1 行を足す', when: 'next', once: true, head: w.head, shot: w.head, points: [{ title: '見出し', files: [A] }, { title: 'ボタン', files: [B] }] };
    w.post = (body) => w.comments.push({ id: w.comments.length + 1, body, user: BOT, createdAt: new Date(w.clock += 1000).toISOString() });
    w.upsert = (body, mine) => { const p = stickyUpsertPlan(w.comments.filter(mine), body); if (p.action === 'post') w.post(body); else if (p.action === 'patch') w.comments.find((c) => c.id === p.keepId).body = body; };
    w.saveSort = () => w.upsert(renderSortComment(w.sort), (c) => latestSort([c]));
    w.saveSort();
    w.row = { issue: 7, itemId: 'x', title: 'feat(gui): 直し', kind: 'Issue', status: 'DoD', aiStatus: null, hitl: true, labels: [], url: 'https://github.com/o/r/issues/7',
        prs: [{ number: 9, state: 'OPEN', base: 'develop', branch: 'topic/autopilot-7', head: w.head, url: 'https://github.com/o/r/pull/9' }] };
    w.cfg = { repo: 'o/r', repoRoot, now: () => w.clock, settings: {}, projectId: 'p', fields: {} };
    w.state = { board: { items: [w.row], updatedAt: 1 }, running: new Map() };
    w.ctx = { cfg: w.cfg, state: w.state, env, log: () => {}, now: () => w.clock, afterRelease: () => { w.ticks++; }, enrollFollowUps: async (r) => { w.enrolled.push(r); },
        fixScreen: (x) => { w.fixes.push([x.kind, x.pr]); return w.fixing || Promise.resolve(true); } };
    const read = (v) => async (...a) => { w.reads++; if (w.down) throw new Error('HTTP 502'); return v(...a); };
    w.deps = {
        env, token: 't', readToken: async () => 'r', botToken: async () => 'b',
        listIssueComments: read(() => w.comments.slice()), getIssueMeta: read(() => ({ state: w.merged ? 'CLOSED' : 'OPEN', labels: w.labels.slice() })),
        getPrInfo: read(() => ({ headSha: w.head, merged: w.merged, closed: w.merged || w.closed, mergedAt: w.mergedAt || null, labels: [] })),
        getEpicMergeFacts: read(() => ({ number: 9, state: w.merged ? 'MERGED' : w.closed ? 'CLOSED' : 'OPEN', isDraft: false, baseRefName: 'develop', headRefOid: w.head, mergeable: 'MERGEABLE',
            statusCheckRollup: GREEN, files: [{ path: A }], changedFiles: 1, labels: [{ name: '🏫 release: after-school' }], ...w.facts })),
        postIssueComment: async (repo, n, body) => { w.postedTo = n; if (w.failPost) throw new Error('boom'); w.post(body); },
        getIssueLabels: async () => w.labels.slice(), findPrForIssue: async () => ({ number: 9, labels: [] }),
        editLabels: async (repo, n, face, o) => { if (w.failGate) throw new Error('boom'); w.labels = w.labels.filter((l) => !(o.remove || []).includes(l)); },
        applyIntents: async (c, id, intents) => { w.intents.push(intents); },
        createIssue: async (repo, issue) => { w.issues.push(issue); return 100 + w.issues.length; },
        changeBetween: async (root, from, to) => (from[0] === to[0] ? { own: [], develop: [] } : w.diff[`${from[0]}>${to[0]}`] || null),
    };
    const root = shotsIo.shotsRoot(repoRoot, env);
    w.shoot = (byte, titles) => {
        for (const [i, title] of titles.entries()) {
            const file = path.join(repoRoot, `${++w.n}.png`);
            fs.writeFileSync(file, Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.from([byte, i])]));
            shotsIo.addShot({ root, issue: 7, round: 1, version: w.head.slice(0, 7), point: `R${i + 1}`, title, file, now: w.clock += 1000 });
        }
    };
    w.shoot(1, ['見出し', 'ボタン']);
    w.board = async () => { const x = { ...w.row, hitl: w.labels.length > 0, prs: [{ ...w.row.prs[0], head: w.head, mergeable: w.facts.mergeable || 'MERGEABLE', ...ciOf(w.facts.statusCheckRollup || GREEN), state: w.merged ? 'MERGED' : w.closed ? 'CLOSED' : 'OPEN' }] }; await attachSorts([x], w.cfg, w.state, () => {}, w.deps); attachCare([x], w.state, { at: ++w.clock }); w.row = x; w.state.board = { items: [x], updatedAt: w.clock }; return x; };
    w.page = async () => { const r = await releaseViewOnce(w.ctx, { issue: '7' }, w.deps); const m = r.html.split('\n').find((l) => l.startsWith('const DATA = ')); return m ? JSON.parse(m.slice('const DATA = '.length, -1)) : r; };
    w.send = async (results, comment = '', o = {}) => {
        const d = o.page || await w.page();
        if (!o.quiet) draftOnce(w.ctx, { issue: 7, round: d.round, results: Object.fromEntries(Object.entries(results).map(([id, r]) => [id, { ...r, title: d.points.find((p) => p.id === id).title }])), comment });
        // 画面は、引き継いだ点の［よい］も「見えている答え」として送る
        const shown = { ...d.monitor.answers.results, ...results };
        return releaseReviewOnce(w.ctx, { issue: 7, round: d.round, seen: { version: d.monitor.version, ...SEEN({ results: shown, comment }) } }, w.deps);
    };
    /** 全部［よい］と答えて「認める」にする */
    w.approve = async () => { await w.board(); const r = await w.send({ R1: ok, R2: ok }); assert.strictEqual(r.body.turn.key, 'approve', JSON.stringify(r.body)); return w.board(); };
    w.check = () => { w.clock++; return releaseMergeCheckOnce(w.ctx, 7, w.deps); };
    /** 画面を開いているあいだの、自動の確かめ */
    w.auto = () => releaseMergeCheckOnce(w.ctx, 7, w.deps, { auto: true });
    w.notYet = (reason, version = w.head.slice(0, 7), round = 2) => releaseReviewOnce(w.ctx, { issue: 7, round, notYet: { reason, version } }, w.deps);
    w.reply = (round, input) => { const r = addReply(w.comments, round, input, w.clock += 1000); assert.ok(r.ok, r.error); w.upsert(r.body, (c) => c.body.startsWith(`<!-- autopilot-release-reply round=${round}`)); };
    /** AI が直して push し、画面を撮り直して、人間の番に戻した */
    w.back = async ({ to, byte, points }) => {
        if (to) w.head = V(to);
        w.sort = { ...w.sort, points: points || w.sort.points, head: w.head, shot: w.head };
        w.saveSort();
        if (byte) w.shoot(byte, w.sort.points.map((p) => p.title));
        w.labels = ['🙋 HITL'];
        w.row = { ...w.row, status: 'DoD', aiStatus: null };
        w.state.screenSorts = new Map(); w.state.screenTalks = new Map();
        return w.board();
    };
    return w;
}
/** この PR が変えたファイル */
const own = (...files) => ({ own: files, develop: [] });

module.exports = { world, own, CI, ok, ng, BOT, A, B, V, SEEN };
