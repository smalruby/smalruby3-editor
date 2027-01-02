'use strict';
// 崩れを直しただけの小さな PR: AI が確かめた前と後の画面が行に付き、人間が画面の確認に替えられる（#6121・EPIC #6034 の C5）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const shotsIo = require('../src/release-shots-io');
const { recordShot, recordSort, siteFileTest } = require('../src/screen-sort-io');
const { planShot, latestSort, decideSort, sortView } = require('../src/screen-sort');
const { watchScreens } = require('../src/screen-check-io');
const { switchOnce } = require('../src/screen-switch-io');
const { openScreenOnce } = require('../src/screen-view-http');
const { listLearnings } = require('../src/learn-tasks');
const { humanAction } = require('../src/human-action');
const { boardNeeds } = require('../src/aside');
const { deskSort } = require('../src/monitor-desk');
const { answerTurn } = require('../src/release-turn');
const { phaseForItem } = require('../src/phases');
const { MONITOR_HTML } = require('../src/monitor');
const { world, own, ok, A, B, V } = require('./helpers/screen-world');

const REVIEWED = [{ field: 'Status', value: 'Review' }, { field: 'AI Status', value: null }];
const SHOOT = [{ field: 'Status', value: 'DoD' }, { field: 'AI Status', value: 'Running DoD' }];
const SHOWN = [{ field: 'Status', value: 'DoD' }, { field: 'AI Status', value: null }];
const ROOT = path.join(__dirname, '..', '..', '..');
const TITLES = ['見出し', 'ボタン'];

/** 「AI が確かめる」PR。o.shot: false なら、まだ撮っていない */
function fixWorld(o = {}) {
    const w = world();
    w.root = shotsIo.shotsRoot(w.cfg.repoRoot, w.deps.env);
    w.sort = { ...w.sort, kind: 'ai', reason: '隠れていた知らせが見える', once: false, site: true, before: true, ...o.sort };
    if (o.shot === false) { w.sort.shot = null; fs.rmSync(w.root, { recursive: true, force: true }); }
    w.saveSort();
    w.before = (titles = TITLES) => titles.forEach((title, i) => {
        const file = path.join(w.cfg.repoRoot, `before-${i}.png`);
        fs.writeFileSync(file, Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.from([200, i])]));
        shotsIo.addShot({ root: w.root, issue: 7, round: 'before', version: 'aaaaaaa', point: `R${i + 1}`, title, file, now: 1 });
    });
    w.miss = (round, title, reason) => shotsIo.addMissing({ root: w.root, issue: 7, round, version: w.head.slice(0, 7), point: `R${TITLES.indexOf(title) + 1}`, title, reason, now: w.clock += 1000 });
    w.record = () => recordShot({ issue: 7 }, 9, w.cfg, w.state, () => {}, { ...w.deps, token: 'b', readToken: 'r', getPrFacts: w.deps.getEpicMergeFacts,
        applyCommentPlans: async (repo, pr, planFn) => { for (const p of planFn(w.comments)) { if (p.action === 'post') w.post(p.body); if (p.action === 'patch') w.comments.find((c) => c.id === p.keepId).body = p.body; } } });
    w.sd = { ...w.deps, token: undefined, siteFileTest: () => siteFileTest(ROOT), applyCommentPlans: async (repo, pr, planFn) => {
        if (w.failPost) throw new Error('boom');
        for (const p of planFn(w.comments)) { if (p.action === 'post') w.post(p.body); if (p.action === 'patch') w.comments.find((c) => c.id === p.keepId).body = p.body; }
    } };
    w.swap = () => switchOnce(w.ctx, 7, w.sd);
    w.now = () => latestSort(w.comments);
    w.learned = () => listLearnings(w.cfg.repoRoot);
    return w;
}
const plan = (sort, phase = 'review') => planShot({ intents: REVIEWED, hitl: true, sort, result: { phase, signal: 'done' } });

test('崩れの直しも、画面を撮り終えるまで AI の番。撮り終えると「PR を見る」に、AI が確かめたことが付く', async () => {
    const w = fixWorld({ shot: false });
    assert.deepStrictEqual(plan(w.sort), { intents: SHOOT, hitl: false });
    w.before();
    w.shoot(3, TITLES);
    const sort = await w.record();
    assert.deepStrictEqual([sort.kind, sort.shot, sort.before], ['ai', 'bbbbbbb', true]);
    assert.deepStrictEqual(planShot({ intents: [], hitl: false, sort, result: { phase: 'verify', signal: 'done' } }), { intents: SHOWN, hitl: true });
    const row = await w.board();
    const a = humanAction(row, {});
    assert.deepStrictEqual([a.kind, a.act, a.button, a.state, a.url], ['check', 'screen-pr', 'PR を見る', 'PR の Approve 待ち。AI が画面を確かめた（前と後あり）', 'https://github.com/o/r/pull/9']);
    const s = deskSort({ kind: 'check', prs: row.prs }, row, {});
    assert.deepStrictEqual([s.label, s.shown, s.swap], ['AI が確かめる', true, 'yes']);
    assert.deepStrictEqual(boardNeeds({ items: [row], running: [], humanWait: [] })[7], ['review#9'], '撮る前の「PR を見る」と同じ用');
});

test('前だけが撮れなければ「後だけ」。後が撮れなければ、人間が先に見るに替える', async () => {
    const w = fixWorld({ shot: false });
    w.before(['見出し']);
    w.miss('before', 'ボタン', 'ログインできない');
    w.shoot(3, TITLES);
    assert.deepStrictEqual([(await w.record()).kind, w.now().before], ['ai', false]);
    assert.match(humanAction(await w.board(), {}).state, /（後だけ）/);
    w.miss(1, 'ボタン', '隠れたままに見える');
    const sort = await w.record();
    assert.deepStrictEqual([sort.kind, sort.once, sort.shot], ['human', true, 'bbbbbbb']);
    assert.match(sort.reason, /「ボタン」.*隠れたままに見える.*隠れていた知らせが見える/);
    assert.strictEqual(humanAction(await w.board(), {}).act, 'screen');
});

test('撮り直したはずの版の絵が無い・1 枚も無いときも、古い絵で「確かめた」と言わない', async () => {
    const none = fixWorld({ shot: false });
    assert.strictEqual((await none.record()).kind, 'human');
    const w = fixWorld();
    w.head = V('c');
    w.diff['b>c'] = own(A);
    assert.strictEqual((await w.record()).kind, 'ai', '撮っているあいだに版が進んだだけなら、次に撮り直す');
    await w.board();
    await watchScreens(w.ctx, w.deps);
    assert.deepStrictEqual(w.intents, [SHOOT]);
    assert.strictEqual((await w.record()).kind, 'human');
});

test('版が変わったら、関わらない版でも AI の番に移し、撮れたら「PR を見る」に戻る。PR に書いて戻したものも同じ', async () => {
    const w = fixWorld();
    await w.board();
    await watchScreens(w.ctx, w.deps);
    assert.deepStrictEqual(w.intents, [], '同じ版では動かない');
    w.head = V('c');
    w.diff['b>c'] = own('docs/x.md');
    await w.board();
    await watchScreens(w.ctx, w.deps);
    assert.deepStrictEqual([w.intents, w.labels, w.ticks], [[SHOOT], [], 1]);
    assert.strictEqual(w.state.board.items[0].hitl, false);
    w.before();
    w.shoot(4, TITLES);
    w.labels = ['🙋 HITL'];
    assert.strictEqual((await w.record()).kind, 'ai');
    w.state.screenSorts = new Map();
    assert.strictEqual(humanAction(await w.board(), {}).button, 'PR を見る');
    await watchScreens(w.ctx, w.deps);
    assert.strictEqual(w.intents.length, 1);
    assert.strictEqual(phaseForItem({ ...w.row, aiStatus: null, hitl: false, hitlLabel: false }, { issueLabels: [], prLabels: [] }), 'address-review');
    assert.deepStrictEqual(plan({ ...w.now(), head: 'ddddddd' }, 'address-review'), { intents: SHOOT, hitl: false });
    assert.deepStrictEqual(plan(w.now(), 'address-review'), { intents: SHOWN, hitl: true }, '直さずに返事だけなら、そのまま戻る');
});

test('返事だけで版が同じでも、点が増えたら撮り直す。撮っていない点まで「確かめた」と言わない', async () => {
    const w = fixWorld();
    const again = (points) => recordSort({ issue: 7 }, { issue: 7, phase: 'address-review', signal: 'done', summary: '返事をした', screenSort: { kind: 'ai', adds: false, fixes: true, student: true, reason: '直す', points } }, { pr: 9, epicFlow: false },
        { ...w.cfg, repoRoot: ROOT }, w.state, () => {}, { ...w.sd, token: 'b', readToken: 'r', getPrFacts: w.deps.getEpicMergeFacts, getParentIssueNumber: async () => null });
    const same = await again(w.sort.points);
    assert.deepStrictEqual([same.kind, same.shot], ['ai', 'bbbbbbb'], '点が同じなら、そのまま戻る');
    const more = await again([...w.sort.points, { title: 'メニュー', files: [A] }]);
    assert.deepStrictEqual([more.kind, more.shot], ['ai', null]);
    assert.deepStrictEqual(plan(more, 'address-review'), { intents: SHOOT, hitl: false });
});

test('版が進んで、まだ撮り直していないあいだ（一時停止など）は、「確かめた」と言わない', async () => {
    const w = fixWorld();
    w.head = V('c');
    const a = humanAction(await w.board(), {});
    assert.deepStrictEqual([a.act, a.button], ['screen-pr', 'PR を見る']);
    assert.match(a.state, /版が進みました/);
    assert.doesNotMatch(a.state, /確かめた（/);
});

test('コンフリクトしても行は残し、理由を添えて AI が直す', async () => {
    const w = fixWorld();
    w.facts.mergeable = 'CONFLICTING';
    await w.board();
    await watchScreens(w.ctx, w.deps);
    await new Promise((r) => setImmediate(r));
    assert.deepStrictEqual(w.fixes, [['conflict', 9]]);
    const a = humanAction(await w.board(), {});
    assert.deepStrictEqual([a.act, a.button], ['screen-pr', 'PR を見る']);
    assert.match(a.state, /コンフリクト/);
});

test('前と後の画面は、同じ確認の画面を答える所なしで開く', async () => {
    const w = fixWorld();
    w.before();
    await w.board();
    const d = await w.page();
    assert.deepStrictEqual([d.monitor.turn.key, d.monitor.turn.open, d.monitor.points.R1.agreed.shots.length, d.monitor.points.R1.now.shots.length], ['checked', false, 1, 1]);
    assert.match(d.monitor.turn.note, /PR を見る/);
    assert.ok(!w.state.releaseDrafts || !Object.keys(w.state.releaseDrafts).length);
    assert.strictEqual((await w.send({ R1: ok, R2: ok }, '', { page: d, quiet: true })).status, 409);
    assert.strictEqual((await openScreenOnce(w.ctx, '7', w.deps)).body.open, true);
    w.head = V('c');
    const moved = await openScreenOnce(w.ctx, '7', w.deps);
    assert.deepStrictEqual([moved.body.open, /版が変わりました/.test(moved.body.message)], [false, true]);
});

test('画面の確認に替える: 絵があればすぐ［画面を見る］になり、もとの分け方と理由が学びに残る', async () => {
    const w = fixWorld();
    await w.board();
    const r = await w.swap();
    assert.deepStrictEqual([r.status, r.body.shooting], [200, false], JSON.stringify(r.body));
    const row = w.state.board.items[0];
    assert.deepStrictEqual([row.screenSort.kind, row.screenSort.reason, row.screenSort.swap, humanAction(row, {}).act], ['human', '人間が、画面を見ると決めた。隠れていた知らせが見える', null, 'screen']);
    assert.deepStrictEqual([w.now().chosen, w.now().from], [true, { kind: 'ai', reason: '隠れていた知らせが見える' }]);
    assert.deepStrictEqual([w.intents, w.labels], [[], ['🙋 HITL']]);
    const [e, ...more] = w.learned();
    assert.deepStrictEqual([more.length, e.draft, e.source.origin, e.source.ref], [0, true, 'screen-switch', '#7/pr:9']);
    assert.match(e.source.recommendation, /AI が確かめる.*隠れていた知らせが見える/);
    assert.match(e.text, /まちがいとは限らない/);
    assert.strictEqual((await w.page()).monitor.turn.key, 'screen');
    assert.strictEqual((await w.swap()).status, 409, '取り消しも、もう一度も無い');
});

test('替える: 絵がまだ無ければ AI の番になり、撮れたら戻る。2 時間止まったら Issue を開く行', async () => {
    const w = fixWorld({ shot: false });
    w.row.status = 'Review';
    await w.board();
    const r = await w.swap();
    assert.deepStrictEqual([r.status, r.body.shooting, w.intents, w.labels, w.ticks], [200, true, [SHOOT], [], 1]);
    assert.deepStrictEqual(w.now().points.map((p) => p.title), TITLES);
    w.row = { ...w.row, status: 'DoD', aiStatus: 'Running DoD' };
    await w.board();
    w.clock += 121 * 60000;
    assert.strictEqual(humanAction(await w.board(), {}).button, 'Issue を見る');
    w.shoot(5, TITLES);
    await w.record();
    w.labels = ['🙋 HITL'];
    w.row = { ...w.row, aiStatus: null };
    assert.strictEqual(humanAction(await w.board(), {}).act, 'screen');
});

test('替えたことは、版が変わっても、分け直しても効く。画面の変更が無くなったあいだだけ外れる', () => {
    const site = { site: [A], label: '', server: false, incomplete: false };
    const prior = { kind: 'human', reason: '人間が、画面を見ると決めた', points: [], once: true, chosen: true, site: true, from: { kind: 'ai', reason: 'x' } };
    const facts = { kind: 'ai', adds: false, fixes: true, student: false, reason: '重なりを直す', points: [] };
    const next = decideSort({ areas: site, facts, prior });
    assert.deepStrictEqual([next.kind, next.reason, next.chosen, next.from], ['human', '人間が、画面を見ると決めた。重なりを直す', true, prior.from]);
    const gone = decideSort({ areas: { site: [], label: '文書だけ', server: false, incomplete: false }, facts, prior: next });
    assert.deepStrictEqual([gone.kind, gone.site, gone.chosen], ['none', false, true]);
    assert.match(decideSort({ areas: site, facts, prior: gone }).reason, /^人間が、画面を見ると決めた/);
});

test('替えられない PR: 文書・サーバー・autopilot だけは、見る画面が無いと伝えて断る。EPIC の子・分けの無い PR も断る', async () => {
    for (const [file, word] of [['docs/a.md', /文書だけ/], ['infra/x/a.ts', /サーバーだけ/], ['tools/autopilot/src/a.js', /autopilot だけ/]]) {
        const w = fixWorld({ sort: { kind: 'none', points: [], shot: null, site: false } });
        w.row.status = 'Review';
        w.facts.files = [{ path: file }];
        const row = await w.board();
        assert.strictEqual(row.screenSort.swap, 'no');
        assert.deepStrictEqual([humanAction(row, {}).act, humanAction(row, {}).state], ['open', 'PR #9 があなたのレビュー待ち'], '行は変わらない');
        const r = await w.swap();
        assert.deepStrictEqual([r.status, r.body.code], [409, 'no-screen']);
        assert.match(r.body.message, word);
        assert.match(r.body.message, /見る画面がありません/);
        assert.deepStrictEqual([w.now().kind, w.learned()], ['none', []]);
    }
    const kid = fixWorld();
    await kid.board();
    kid.state.board.items[0].screenSort = null;
    assert.strictEqual((await kid.swap()).status, 404);
});

test('見えない所だけの PR（画面の確認なし）も、エディタを変えていれば替えられる', async () => {
    const w = fixWorld({ sort: { kind: 'none', points: [], shot: null, site: true, reason: '中の作りだけ' } });
    w.row.status = 'Review';
    assert.strictEqual((await w.board()).screenSort.swap, 'yes');
    assert.strictEqual((await w.swap()).status, 200);
    assert.deepStrictEqual([w.now().kind, w.now().points.map((p) => p.title), w.now().from.kind], ['human', ['変わった所の全体'], 'none']);
});

test('替える: GitHub を読めない・終わった・🙋 が外れた・worker が動いているときは断り、前の行を残す', async () => {
    const cases = [[(w) => { w.down = true; }, 502], [(w) => { w.merged = true; }, 409], [(w) => { w.labels = []; }, 409],
        [(w) => { w.state.running.set(7, { phase: 'resolve-conflict' }); }, 409], [(w) => { w.failPost = true; }, 502]];
    for (const [change, status] of cases) {
        const w = fixWorld();
        await w.board();
        change(w);
        const r = await w.swap();
        assert.deepStrictEqual([r.status, w.now().kind, w.state.board.items[0].screenSort.kind, w.learned()], [status, 'ai', 'ai', []], JSON.stringify(r.body));
        assert.ok(r.body.message);
    }
});

test('替える: 分けは書けたが AI に渡せなかったら、もう一度押すと続きから進む。学びは 1 つだけ', async () => {
    const w = fixWorld({ shot: false });
    w.row.status = 'Review';
    await w.board();
    w.failGate = true;
    assert.strictEqual((await w.swap()).status, 502);
    assert.strictEqual(w.state.board.items[0].screenSort.swap, 'yes');
    w.failGate = false;
    assert.strictEqual((await w.swap()).status, 200);
    assert.deepStrictEqual([w.labels, w.now().from.kind, w.learned().length], [[], 'ai', 1]);
});

test('替えたとき版が進んでいたら、先に撮り直す', async () => {
    const w = fixWorld();
    await w.board();
    w.head = V('c');
    w.diff['b>c'] = own(B);
    assert.strictEqual((await w.swap()).body.shooting, true);
    assert.deepStrictEqual(w.intents, [SHOOT]);
});

test('review の分けが、エディタかページを変えたかを残す', async () => {
    const w = fixWorld({ shot: false });
    await recordSort({ issue: 7 }, { issue: 7, phase: 'review', signal: 'done', screenSort: { kind: 'ai', adds: false, fixes: true, student: true, reason: '直す', points: [] } }, { pr: 9, epicFlow: false },
        { ...w.cfg, repoRoot: ROOT }, w.state, () => {}, { ...w.sd, token: 'b', readToken: 'r', getPrFacts: w.deps.getEpicMergeFacts, getParentIssueNumber: async () => null });
    assert.deepStrictEqual([w.now().kind, w.now().site], ['ai', true]);
    assert.strictEqual(sortView({ ...w.now(), kind: 'none', site: false }, 9).swap, 'no');
});

test('番: 撮った「AI が確かめる」は答える所なし。撮っている途中は AI の番', () => {
    const it = { issue: 7, kind: 'Issue', status: 'DoD', hitl: true, prs: [{ number: 9, state: 'OPEN' }], screenSort: { pr: 9, kind: 'ai', shot: 'bbbbbbb' } };
    assert.deepStrictEqual([answerTurn(it, {}).key, answerTurn(it, {}).open], ['checked', false]);
    assert.strictEqual(answerTurn({ ...it, hitl: false, aiStatus: 'Running DoD' }, {}).key, 'shooting');
});

test('モニター: 行に 2 つの入口があり、⋯ からも替えられる', () => {
    for (const s of ["op: 'screen-check/switch'", 'desk-sort-view', 'desk-sort-switch', '前と後を見る', '画面の確認に替える', "w.act === 'screen-pr'"]) assert.ok(MONITOR_HTML.includes(s), s);
});

test('EPIC にして止めているあいだは、画面の確認に替えられない（替えると Status が書きかわる・#6277）', async () => {
    const w = fixWorld({ shot: false });
    await w.board();
    const before = w.comments.map((c) => c.body);
    w.state.returns = { 7: { epic: 7, from: 'small' } };
    const r = await w.swap();
    assert.deepStrictEqual([r.status, r.body.code], [409, 'returned']);
    assert.match(r.body.message, /EPIC にした/);
    assert.deepStrictEqual(w.comments.map((c) => c.body), before);
});
