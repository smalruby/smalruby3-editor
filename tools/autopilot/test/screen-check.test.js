'use strict';
// 小さな PR の画面の確認: ［気になる］→ 直し → もう一度見る（#6119・EPIC #6034 の C4）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const shotsIo = require('../src/release-shots-io');
const { releaseReviewOnce } = require('../src/release-review-http');
const { releaseViewOnce } = require('../src/release-view-http');
const { draftOnce, draftOf } = require('../src/release-draft-io');
const { addReply } = require('../src/release-reply');
const { stickyUpsertPlan, phaseForItem } = require('../src/phases');
const { attachSorts } = require('../src/screen-sort-io');
const { renderSortComment, latestSort } = require('../src/screen-sort');
const { settlePoints, screenTasks } = require('../src/screen-check');
const { watchScreens, keepWords, keepWordsNow, newIssueOnce, rememberTalk } = require('../src/screen-check-io');
const { inFlight } = require('../src/release-check-http');
const { humanAction } = require('../src/human-action');
const { answerTurn } = require('../src/release-turn');

const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot', id: 297607354 };
const A = 'packages/scratch-gui/src/a.jsx';
const B = 'packages/scratch-gui/src/b.jsx';
const V = (c) => c.repeat(40);
const SEEN = (o) => ({ results: {}, decisions: {}, comment: '', ...o });
const ok = { verdict: 'ok', note: '' };
const ng = (note) => ({ verdict: 'ng', note });

/** GitHub・git・板の代わり。`diff['b>c']` が版のあいだに変わったファイル（無ければ分からない） */
function world() {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'screen-check-'));
    const env = { AUTOPILOT_STATE_DIR: path.join(repoRoot, 'state') };
    const w = { comments: [], head: V('b'), diff: {}, merged: false, closed: false, labels: ['🙋 HITL'], issues: [], intents: [], down: false, clock: 1000, n: 0, reads: 0, ticks: 0, enrolled: [] };
    w.sort = { kind: 'human', reason: '1 行を足す', when: 'next', once: true, head: w.head, shot: w.head, points: [{ title: '見出し', files: [A] }, { title: 'ボタン', files: [B] }] };
    w.post = (body) => w.comments.push({ id: w.comments.length + 1, body, user: BOT, createdAt: new Date(w.clock += 1000).toISOString() });
    w.upsert = (body, mine) => { const p = stickyUpsertPlan(w.comments.filter(mine), body); if (p.action === 'post') w.post(body); else if (p.action === 'patch') w.comments.find((c) => c.id === p.keepId).body = body; };
    w.saveSort = () => w.upsert(renderSortComment(w.sort), (c) => latestSort([c]));
    w.saveSort();
    w.row = { issue: 7, itemId: 'x', title: 'feat(gui): 直し', kind: 'Issue', status: 'DoD', aiStatus: null, hitl: true, labels: [], url: 'https://github.com/o/r/issues/7',
        prs: [{ number: 9, state: 'OPEN', base: 'develop', branch: 'topic/autopilot-7', head: w.head, url: 'https://github.com/o/r/pull/9' }] };
    w.cfg = { repo: 'o/r', repoRoot, now: () => w.clock, settings: {}, projectId: 'p', fields: {} };
    w.state = { board: { items: [w.row], updatedAt: 1 }, running: new Map() };
    w.ctx = { cfg: w.cfg, state: w.state, env, log: () => {}, now: () => w.clock, afterRelease: () => { w.ticks++; }, enrollFollowUps: async (r) => { w.enrolled.push(r); } };
    const read = (v) => async (...a) => { w.reads++; if (w.down) throw new Error('HTTP 502'); return v(...a); };
    w.deps = {
        env, token: 't', readToken: async () => 'r', botToken: async () => 'b',
        listIssueComments: read(() => w.comments.slice()), getIssueMeta: read(() => ({ state: w.merged ? 'CLOSED' : 'OPEN', labels: w.labels.slice() })),
        getPrInfo: read(() => ({ headSha: w.head, merged: w.merged, closed: w.merged || w.closed, mergedAt: w.mergedAt || null, labels: [] })),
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
    w.board = async () => { const x = { ...w.row, hitl: w.labels.length > 0, prs: [{ ...w.row.prs[0], head: w.head, state: w.merged ? 'MERGED' : w.closed ? 'CLOSED' : 'OPEN' }] }; await attachSorts([x], w.cfg, w.state, () => {}, w.deps); w.row = x; w.state.board = { items: [x], updatedAt: w.clock }; return x; };
    w.page = async () => { const r = await releaseViewOnce(w.ctx, { issue: '7' }, w.deps); const m = r.html.split('\n').find((l) => l.startsWith('const DATA = ')); return m ? JSON.parse(m.slice('const DATA = '.length, -1)) : r; };
    w.send = async (results, comment = '', o = {}) => {
        const d = o.page || await w.page();
        if (!o.quiet) draftOnce(w.ctx, { issue: 7, round: d.round, results: Object.fromEntries(Object.entries(results).map(([id, r]) => [id, { ...r, title: d.points.find((p) => p.id === id).title }])), comment });
        // 画面は、引き継いだ点の［よい］も「見えている答え」として送る
        const shown = { ...d.monitor.answers.results, ...results };
        return releaseReviewOnce(w.ctx, { issue: 7, round: d.round, seen: { version: d.monitor.version, ...SEEN({ results: shown, comment }) } }, w.deps);
    };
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
const own = (...files) => ({ own: files, develop: [] });
const marks = (d) => d.points.map((p) => [p.id, p.carriedFrom]);

test('［気になる］→ 直し → もう一度見る、を 2 回くり返す', async () => {
    const w = world();
    await w.board();
    let d = await w.page();
    assert.deepStrictEqual([d.round, d.monitor.turn.key, d.monitor.turn.open, d.points.map((p) => p.title)], [1, 'screen', true, ['見出し', 'ボタン']]);
    let r = await w.send({ R1: ng('字が小さい'), R2: ok });
    assert.deepStrictEqual([r.status, r.body.ng, w.postedTo, w.labels, w.ticks], [200, 1, 9, [], 1], JSON.stringify(r.body));
    assert.strictEqual(r.body.turn.key, 'fixing');
    assert.strictEqual(draftOf(w.state, 7), null);
    assert.strictEqual(phaseForItem({ ...w.row, hitl: false, hitlLabel: false }, { issueLabels: [], prLabels: [] }), 'address-review', '🙋 が外れると、いままでどおり直しに進む');
    w.diff['b>c'] = own(A);
    w.reply(1, { id: 'R1', kind: 'fix', pr: 9, text: '字を大きくした' });
    const row = await w.back({ to: 'c', byte: 2 });
    assert.match(humanAction(row, {}).state, /R1.*もう一度/);
    d = await w.page();
    assert.deepStrictEqual([d.round, marks(d)], [2, [['R1', null], ['R2', 1]]]);
    const p = d.monitor.points.R1;
    assert.deepStrictEqual([p.fixed, p.chip, p.before.version, p.now.version, p.before.shots.length, p.now.shots.length], [true, '直した所', 'bbbbbbb', 'ccccccc', 1, 1]);
    assert.ok(p.now.shots[0].file, '印を付けられる');
    assert.deepStrictEqual(p.talk.map((e) => [e.who, e.text]), [['human', '字が小さい'], ['ai', '字を大きくした']]);
    assert.match(d.monitor.change.text, /R1 を直しました/);
    r = await w.send({ R1: ng('まだ小さい') });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    w.diff['c>d'] = own(A); w.diff['b>d'] = own(A);
    w.reply(2, { id: 'R1', kind: 'keep', text: 'これより大きいと折り返す' });
    await w.back({ to: 'd', byte: 3 });
    d = await w.page();
    assert.deepStrictEqual([d.round, marks(d), d.monitor.points.R1.talk.length], [3, [['R1', null], ['R2', 1]], 4], '「直さない」も、もう一度出す');
    r = await w.send({ R1: ok });
    assert.deepStrictEqual([r.status, r.body.ng, r.body.turn.key, w.labels.length, w.ticks], [200, 0, 'approve', 1, 2], '全部［よい］なら 🙋 を外さない');
    const done = await w.board();
    assert.deepStrictEqual([done.screenSort.check.state, answerTurn(done, {}).key, humanAction(done, {}).button], ['ok', 'approve', 'PR を見る']);
    assert.strictEqual((await w.page()).monitor.turn.open, false);
});

test('全部答えるまで・［気になる］に言葉が無いと送れない', async () => {
    const w = world();
    await w.board();
    assert.strictEqual((await w.send({ R1: ok })).body.code, 'incomplete');
    assert.strictEqual((await w.send({ R1: ok, R2: ng('') })).body.code, 'incomplete');
    assert.strictEqual(w.comments.length, 1);
});

test('気づきだけでも AI に渡る。返事が無いまま戻ったら、そう書いて、もう一度送れる', async () => {
    const w = world();
    await w.board();
    const r = await w.send({ R1: ok, R2: ok }, '色も気になる');
    assert.deepStrictEqual([r.status, w.labels, r.body.turn.key], [200, [], 'fixing']);
    await w.back({});
    const d = await w.page();
    assert.deepStrictEqual([d.monitor.turn.key, d.monitor.turn.resume], ['answered', true]);
});

test('2 つの画面から送ったら、先の 1 つだけが届く。同じ答えの押し直しは、続きから進む', async () => {
    const w = world();
    await w.board();
    const page = await w.page();
    w.failGate = true;
    assert.strictEqual((await w.send({ R1: ng('あ'), R2: ok }, '', { page })).status, 502);
    w.failGate = false;
    assert.strictEqual((await w.send({ R1: ng('い'), R2: ok }, '', { page })).body.code, 'already-answered');
    assert.match(draftOf(w.state, 7).results.R1.note, /い/, '言葉は残す');
    const again = await w.send({ R1: ng('あ'), R2: ok }, '', { page });
    assert.deepStrictEqual([again.status, w.comments.length, w.labels], [200, 2, []]);
});

test('GitHub を読めないときは断り、言葉を残す。画面は開ける', async () => {
    const w = world();
    await w.board();
    const page = await w.page();
    w.down = true;
    const r = await w.send({ R1: ng('あ'), R2: ok }, '', { page });
    assert.deepStrictEqual([r.status, draftOf(w.state, 7).results.R1.note], [502, 'あ']);
    assert.strictEqual((await w.page()).points.length, 2);
});

test('前の版を見て送ったものは断り、関わる点があれば AI が撮り直す', async () => {
    const w = world();
    await w.board();
    const page = await w.page();
    w.head = V('c');
    w.diff['b>c'] = own(A);
    const r = await w.send({ R1: ok, R2: ng('い') }, '', { page });
    assert.deepStrictEqual([r.body.code, r.body.turn.key, w.labels], ['version-changed', 'shooting', []]);
    assert.deepStrictEqual(w.intents[0].map((i) => i.value), ['DoD', 'Running DoD']);
    const x = draftOf(w.state, 7).results;
    assert.deepStrictEqual([x.R1.verdict, x.R2.verdict, x.R2.note], [null, 'ng', 'い'], '関わる点だけ、選んだ答えを戻す');
    await w.back({ byte: 2 });
    assert.strictEqual((await w.send({ R1: ok, R2: ng('い') }, '', { page, quiet: true })).body.code, 'version-changed', '撮り直す前の画面から');
});

test('人間の番のあいだの版: 関わらなければそのまま・関われば撮り直す・決められなければ全部。同じ版で 2 度は撮らない', async () => {
    const w = world();
    await w.board();
    const look = async (to, change) => { w.head = V(to); if (change) w.diff[`b>${to}`] = change; await w.board(); await watchScreens(w.ctx, w.deps); return w.intents.length; };
    assert.strictEqual(await look('c', { own: [], develop: ['packages/scratch-gui/src/z.jsx'] }), 0, 'develop の取りこみだけ');
    assert.strictEqual(await look('d', own('docs/a.md')), 0);
    assert.strictEqual(w.state.board.items[0].hitl, true);
    assert.strictEqual(await look('e', own(B)), 1);
    w.labels = ['🙋 HITL'];
    assert.strictEqual(await look('e'), 1, '撮れなかった版で、くり返さない');
    assert.strictEqual(await look('f', null), 2, '変えたファイルが分からない');
});

test('版が変わって開き直した点も、直す前と直したあとを並べる', async () => {
    const w = world();
    await w.board();
    await w.send({ R1: ng('あ'), R2: ok });
    w.diff['b>c'] = own(A, B);
    w.reply(1, { id: 'R1', kind: 'fix', pr: 9, text: '直した' });
    await w.back({ to: 'c', byte: 2 });
    const d = await w.page();
    assert.deepStrictEqual([marks(d), d.monitor.points.R2.before.version, d.monitor.points.R2.chip], [[['R1', null], ['R2', null]], 'bbbbbbb', 'もう一度見る']);
});

test('PR に直接書いて戻した: 変わった点だけが開く。関わらない直しなら［よい］のまま、返事を行に添える', async () => {
    const w = world();
    await w.board();
    await w.send({ R1: ok, R2: ok });
    w.labels = [];
    w.diff['b>c'] = own('docs/a.md');
    w.sort = { ...w.sort, reply: '文書の言葉を直した', replyAt: w.clock + 5000 };
    const row = await w.back({ to: 'c', byte: 1 });
    assert.strictEqual(row.screenSort.check.state, 'ok');
    assert.match(humanAction(row, {}).state, /文書の言葉を直した/);
    w.diff['b>d'] = own(B);
    await w.back({ to: 'd', byte: 2 });
    assert.deepStrictEqual(marks(await w.page()), [['R1', 1], ['R2', null]]);
});

test('見る点の合わせ方: ［気になる］の点は落とさない・増えた点は足す・3 個を超えたらまとめ直す', () => {
    const was = (title, verdict, files = [A]) => ({ title, verdict, files: files.map((f) => `\`${f}\``).join('・') });
    const t = (l) => l.map((p) => p.title);
    assert.deepStrictEqual(t(settlePoints([was('a', 'ng'), was('b', 'ok')], [{ title: 'c', files: [B] }])), ['a', 'c']);
    assert.deepStrictEqual(t(settlePoints([was('a', 'ng')], [{ title: 'a', files: [B] }])), ['a']);
    assert.deepStrictEqual(settlePoints([was('a', 'ng')], [{ title: 'a', files: [B] }])[0].files, [A, B]);
    const many = settlePoints([was('a', 'ng'), was('b', 'ok'), was('c', 'ng')], ['a', 'b', 'c', 'd'].map((title) => ({ title, files: [B] })));
    assert.deepStrictEqual([t(many), many[2].parts], [['a', 'b', 'c・d'], ['c', 'd']]);
});

test('まとめ直した点にも、前の言葉と、答えたときの画面が付く', async () => {
    const w = world();
    await w.board();
    await w.send({ R1: ok, R2: ng('押しにくい') });
    w.diff['b>c'] = own(B);
    w.reply(1, { id: 'R2', kind: 'fix', pr: 9, text: '広げた' });
    await w.back({ to: 'c', byte: 2, points: [w.sort.points[0], { title: 'ボタン・一覧', files: [B], parts: ['ボタン', '一覧'] }] });
    const d = await w.page();
    const p = d.monitor.points.R2;
    assert.deepStrictEqual([marks(d), p.talk.length, p.before.version, d.monitor.gone], [[['R1', 1], ['R2', null]], 2, 'bbbbbbb', []]);
});

test('直している途中のマージ: 返事の無い言葉だけを、1 回だけ新しい Issue にする。閉じただけなら出さない', async () => {
    const w = world();
    await w.board();
    await w.send({ R1: ng('あ @x'), R2: ng('い') }, 'う');
    w.reply(1, { id: 'R1', kind: 'fix', pr: 9, text: '直した' });
    w.closed = true;
    await keepWords(w.ctx, w.row, w.deps);
    assert.strictEqual(w.issues.length, 0);
    w.merged = true; w.mergedAt = new Date(w.clock + 1).toISOString();
    for (let i = 0; i < 2; i++) await keepWords(w.ctx, w.row, w.deps);
    assert.strictEqual(w.issues.length, 1);
    const { body } = w.issues[0];
    assert.ok(/PR #9/.test(body) && /#7/.test(body) && /い/.test(body) && /う/.test(body) && !/あ/.test(body.split('人間の言葉')[1]), body);
    assert.deepStrictEqual(w.enrolled[0].followUps.map((f) => f.number), [101]);
});

test('マージより後に「直した」と返した言葉は、入っていないので Issue にする', async () => {
    const w = world();
    await w.board();
    await w.send({ R1: ng('あ'), R2: ok });
    w.merged = true; w.mergedAt = new Date(w.clock).toISOString();
    w.reply(1, { id: 'R1', kind: 'fix', pr: 9, text: '直した' });
    await keepWords(w.ctx, w.row, w.deps);
    assert.strictEqual(w.issues.length, 1);
});

test('マージ・閉じたあとに古い画面から送ったら断り、言葉を残して、新しい Issue にできる', async () => {
    for (const how of ['merged', 'closed']) {
        const w = world();
        await w.board();
        const page = await w.page();
        w[how] = true;
        const r = await w.send({ R1: ng('あ'), R2: ok }, '', { page });
        assert.deepStrictEqual([r.status, ['waiting', 'closed'].includes(r.body.turn.key), draftOf(w.state, 7).results.R1.note, w.comments.length], [409, true, 'あ', 1], how);
        await w.board();
        const d = await w.page();
        assert.ok(d.monitor.newIssue && /あ/.test(d.monitor.leftover), how);
        const made = await newIssueOnce(w.ctx, { issue: 7, words: d.monitor.leftover }, w.deps);
        assert.deepStrictEqual([made.status, made.body.number, draftOf(w.state, 7)], [200, 101, null]);
        assert.match(w.issues[0].body, /PR #9/);
        assert.strictEqual((await newIssueOnce(w.ctx, { issue: 7, words: d.monitor.leftover }, w.deps)).body.number, 101);
        assert.strictEqual(w.issues.length, 1, '2 度押しても 1 つ');
    }
});

test('まだ答えられるあいだは、新しい Issue にしない。空の言葉も断る', async () => {
    const w = world();
    await w.board();
    assert.strictEqual((await newIssueOnce(w.ctx, { issue: 7, words: 'あ' }, w.deps)).status, 409);
    w.closed = true;
    await w.board();
    assert.strictEqual((await newIssueOnce(w.ctx, { issue: 7, words: ' ' }, w.deps)).status, 400);
});

test('板の読み直しで、覚えている PR の会話を読み直さない', async () => {
    const w = world();
    await w.board();
    const n = w.reads;
    await w.board(); await w.board();
    assert.deepStrictEqual([n, w.reads], [1, 1]);
});

test('address-review が読む仕事: いちばん新しい答えの［気になる］と気づきのうち、返事の無いものだけ', async () => {
    const w = world();
    assert.strictEqual(screenTasks(w.comments), null);
    await w.board();
    await w.send({ R1: ng('字が小さい'), R2: ok }, '余白も広い');
    assert.deepStrictEqual(screenTasks(w.comments), { round: 1, version: 'bbbbbbb', items: [{ id: 'R1', title: '見出し', text: '字が小さい' }, { id: 'C', title: 'ほかに気づいたこと', text: '余白も広い' }] });
    w.reply(1, { id: 'R1', kind: 'fix', pr: 9, text: '直した' });
    assert.deepStrictEqual(screenTasks(w.comments).items.map((x) => x.id), ['C']);
    w.reply(1, { id: 'C', kind: 'answer', text: '決まった幅です' });
    assert.deepStrictEqual(screenTasks(w.comments).items, []);
    w.comments.push({ id: 99, body: w.comments.find((c) => c.body.startsWith('<!-- autopilot-release-review')).body.replace('round=1', 'round=5'), user: { login: 'someone', type: 'User', id: 5 }, createdAt: new Date(w.clock += 1000).toISOString() });
    assert.strictEqual(screenTasks(w.comments).round, 1, 'Bot でない人の同じ目印は読まない');
});

test('気づきに返事が無いまま、関わらない版で戻ったら、「全部よい」にせず［続きを送る］を出す', async () => {
    const w = world();
    await w.board();
    await w.send({ R1: ok, R2: ok }, '色も気になる');
    w.diff['b>c'] = own('docs/a.md');
    const row = await w.back({ to: 'c', byte: 1 });
    assert.strictEqual(row.screenSort.check.state, 'sent');
    const d = await w.page();
    assert.deepStrictEqual([d.monitor.turn.key, d.monitor.turn.resume], ['answered', true]);
    const r = await releaseReviewOnce(w.ctx, { issue: 7, round: d.round, resume: true }, w.deps);
    assert.deepStrictEqual([r.status, w.labels], [200, []], JSON.stringify(r.body));
    w.reply(1, { id: 'C', kind: 'answer', text: '決まった色です' });
    assert.strictEqual((await w.back({ to: 'c' })).screenSort.check.state, 'ok', '返事が付けば、［よい］のまま');
});

test('長い言葉も、切らずに新しい Issue に写す（書きかけは、そのあと消えるため）', async () => {
    const w = world();
    await w.board();
    w.closed = true;
    await w.board();
    const words = `${'あ'.repeat(19000)}おわり`;
    assert.strictEqual((await newIssueOnce(w.ctx, { issue: 7, words }, w.deps)).status, 200);
    assert.ok(w.issues[0].body.includes(words) && /## すること/.test(w.issues[0].body));
});

test('残った言葉を Issue にできないとき: run の終わりではその場でやり直し、だめなら PR に書き残す', async () => {
    const w = world();
    await w.board();
    await w.send({ R1: ng('あ'), R2: ok });
    w.merged = true;
    const make = w.deps.createIssue;
    let fails = 1;
    const deps = { ...w.deps, sleep: async () => {}, createIssue: async (...a) => { if (fails-- > 0) throw new Error('HTTP 502'); return make(...a); } };
    await keepWordsNow(w.ctx, w.row, deps);
    assert.strictEqual(w.issues.length, 1, '1 回の失敗で、言葉を失わない');
    const x = world();
    await x.board();
    await x.send({ R1: ng('あ'), R2: ok });
    x.merged = true;
    await keepWordsNow(x.ctx, x.row, { ...x.deps, sleep: async () => {}, createIssue: async () => { throw new Error('HTTP 502'); } });
    assert.match(x.comments.at(-1).body, /新しい Issue にできませんでした/);
    assert.strictEqual(x.postedTo, 9);
    const y = world();
    y.down = true;
    await keepWordsNow(y.ctx, y.row, { ...y.deps, sleep: async () => {} });
    assert.strictEqual(y.comments.length, 1, '答えの無い PR には、書き残さない');
});

test('残った言葉は、いまの PR から取る。前に閉じた PR・Bot でない人の目印に惑わされない', async () => {
    const w = world();
    rememberTalk(w.state, 7, 5, []);
    await w.board();
    await w.send({ R1: ng('あ'), R2: ok });
    w.merged = true;
    w.comments.push({ id: 98, body: '<!-- autopilot-screen-left issue=1 -->', user: { login: 'someone', type: 'User', id: 5 } });
    const read = [];
    const deps = { ...w.deps, listIssueComments: async (repo, n) => { read.push(n); return n === 9 ? w.comments.slice() : []; } };
    const row = { ...w.row, screenSort: null, prs: [{ number: 5, state: 'CLOSED', base: 'develop' }, { ...w.row.prs[0], state: 'MERGED' }] };
    w.state.board = { items: [row] };
    await keepWords(w.ctx, row, deps);
    assert.deepStrictEqual([read, w.issues.length], [[9], 1]);
});

test('起動した直後で板がまだ無いときは、閉じずに待つ（PR が分からず、言葉を見落とすため）', async () => {
    const w = world();
    w.state.board = null;
    w.state.boardBooting = true;
    const item = { issue: 7, kind: 'Issue', status: 'DoD' };
    assert.ok(await keepWords(w.ctx, item, w.deps));
    w.state.boardBooting = false;
    assert.strictEqual(await keepWords(w.ctx, item, w.deps), null);
});

test('答えを送っている途中は、版の見張りが割りこまない', async () => {
    const w = world();
    await w.board();
    w.head = V('e'); w.diff['b>e'] = own(B);
    await w.board();
    inFlight.add(7);
    try { await watchScreens(w.ctx, w.deps); } finally { inFlight.delete(7); }
    assert.strictEqual(w.intents.length, 0);
});
