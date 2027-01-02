'use strict';
// 分けた結果を、daemon が PR に残して板に載せる（#6117）。
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { recordSort, attachSorts } = require('../src/screen-sort-io');
const { latestSort } = require('../src/screen-sort');
const { checkSection } = require('../src/screen-check');
const { renderReleaseReviewComment } = require('../src/release-check');

const ROOT = path.join(__dirname, '..', '..', '..');
const GUI = 'packages/scratch-gui/src/components/gui/gui.jsx';
const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot', id: 297607354 };
const cfg = { repo: 'o/r', repoRoot: ROOT, now: () => Date.parse('2027-01-02T00:00:00Z') };
const human = { kind: 'human', adds: true, fixes: false, student: true, reason: '1 行を足す', points: [{ title: '「できた！」の画面', files: [GUI] }] };
/** PR のコメントとファイルを持つ、GitHub の代わり */
function world({ files = [GUI], comments = [], changed, head = 'aaaaaaa1', parent = null } = {}) {
    const w = { files, comments, head, reads: 0, log: [] };
    w.deps = {
        readToken: 't', token: 'b',
        getParentIssueNumber: async () => parent,
        getPrFacts: async () => ({ headRefOid: w.head, changedFiles: changed || w.files.length, files: w.files.map((p) => ({ path: p })) }),
        applyCommentPlans: async (repo, pr, planFn) => {
            for (const p of planFn(w.comments)) {
                if (p.action === 'post') w.comments.push({ id: w.comments.length + 1, body: p.body, user: BOT });
                if (p.action === 'patch') w.comments.find((c) => c.id === p.keepId).body = p.body;
            }
        },
        listIssueComments: async () => { w.reads++; return w.comments; },
    };
    w.run = (result, o = {}, state = {}) => recordSort({ issue: 1 }, { issue: 1, phase: 'review', signal: 'done', ...result }, { pr: 9, epicFlow: false, ...o }, cfg, state, (m) => w.log.push(m), w.deps);
    return w;
}
const row = (o = {}) => ({ issue: 1, status: 'Review', kind: 'Issue', hitl: true, prs: [{ number: 9, state: 'OPEN', base: 'develop' }], ...o });

test('review の結果を PR に 1 つのコメントで残し、板の行にすぐ映す', async () => {
    const w = world();
    const state = { board: { items: [row()] } };
    await w.run({ screenSort: human }, {}, state);
    assert.strictEqual(w.comments.length, 1);
    assert.strictEqual(latestSort(w.comments).kind, 'human');
    const shown = state.board.items[0].screenSort;
    assert.deepStrictEqual([shown.pr, shown.label, shown.reason, shown.when], [9, '人間が先に見る', '1 行を足す', '授業の時間の外に本番に出る']);
});

test('直しのあとで分け直す。軽くはせず、コメントは増やさない。画面の変更が無くなれば「画面の確認なし」', async () => {
    const w = world();
    await w.run({ screenSort: human });
    w.head = 'bbbbbbb2';
    await w.run({ phase: 'address-review', screenSort: { ...human, kind: 'ai', adds: false, fixes: true } });
    assert.deepStrictEqual([w.comments.length, latestSort(w.comments).kind, latestSort(w.comments).head], [1, 'human', 'bbbbbbb']);
    Object.assign(w, { files: ['docs/a.md'], head: 'ccccccc3' });
    await w.run({ phase: 'address-review' });
    assert.deepStrictEqual([latestSort(w.comments).kind, latestSort(w.comments).reason], ['none', '画面の変更が無くなった（文書だけ）']);
});

test('分け方が無い・形が違うときは「人間が先に見る」。版が同じ差し戻しで無いだけなら、前の分けを残す', async () => {
    for (const screenSort of [undefined, { kind: 'x' }]) {
        const w = world();
        await w.run({ screenSort });
        assert.strictEqual(latestSort(w.comments).kind, 'human');
    }
    const w = world();
    await w.run({ screenSort: { ...human, kind: 'ai', adds: false, fixes: true } });
    await w.run({ phase: 'address-review' });
    assert.strictEqual(latestSort(w.comments).kind, 'ai');
    w.head = 'ccccccc3';
    await w.run({ phase: 'address-review' });
    assert.strictEqual(latestSort(w.comments).kind, 'human');
});

test('EPIC の子・ほかの段・区切り・失敗では、何も書かない', async () => {
    const epic = world({ parent: 50 });
    await epic.run({ screenSort: human }, {}, { itemsCache: { items: [{ issue: 50, kind: 'EPIC' }] } });
    const w = world();
    await w.run({ screenSort: human }, { epicFlow: true });
    await w.run({ screenSort: human }, { pr: null });
    await w.run({ screenSort: human, phase: 'implement' });
    await w.run({ screenSort: human, signal: 'error' });
    await w.run({ screenSort: human, signal: 'hitl', nextAiStatus: 'Awaiting Continuation' });
    assert.deepStrictEqual([epic.comments, w.comments], [[], []]);
});

test('親が閉じて一覧に無いときは、親のラベルで見分ける。EPIC（🧭）の子だけを外す', async () => {
    for (const [labels, want] of [[['🤖 autopilot'], 1], [['🧭 tracking'], 0]]) {
        const w = world({ parent: 50 });
        w.deps.getIssueMeta = async (repo, n) => { assert.strictEqual(n, 50); return { labels }; };
        await w.run({ screenSort: human }, {}, { itemsCache: { items: [] } });
        assert.strictEqual(w.comments.length, want, labels.join());
    }
});

test('エディタから外へ動かしたファイルは、元の場所でも見る（「画面の確認なし」に倒さない）', async () => {
    const w = world();
    w.deps.getPrFacts = async () => ({ headRefOid: 'aaaaaaa1', changedFiles: 1, files: [{ path: 'docs/old/gui.jsx', previous: GUI }] });
    await w.run({ screenSort: human });
    const s = latestSort(w.comments);
    assert.deepStrictEqual([s.kind, s.when], ['human', 'after-school']);
    // 元の場所の分を、読めたファイルの数に入れない
    w.deps.getPrFacts = async () => ({ headRefOid: 'bbbbbbb1', changedFiles: 2, files: [{ path: 'docs/b.md', previous: 'docs/a.md' }] });
    await w.run({ screenSort: human });
    assert.match(latestSort(w.comments).reason, /全部は読めなかった/);
});

test('理由も見る点も、秘密らしい文字を伏せてから GitHub に書く', async () => {
    const w = world();
    const secret = `ghp_${'a1'.repeat(18)}`;
    await w.run({ screenSort: { ...human, reason: `理由 ${secret}`, points: [{ title: `題 ${secret}`, files: [`packages/${secret}`] }] } });
    assert.strictEqual(w.comments.length, 1);
    assert.ok(!w.comments[0].body.includes(secret));
});

test('GitHub の失敗は投げない（run の反映を止めない）', async () => {
    const w = world();
    w.deps.getPrFacts = async () => { throw new Error('boom'); };
    await w.run({ screenSort: human });
    assert.match(w.log.join(), /boom/);
});

test('板: 覚えていない PR だけ 1 回読む。目印が無い PR（始める前からあるもの）は何も足さず、読み直さない', async () => {
    const w = world();
    await w.run({ screenSort: human });
    const state = {};
    for (let i = 0; i < 3; i++) {
        const items = [row()];
        await attachSorts(items, cfg, state, () => {}, w.deps);
        assert.strictEqual(items[0].screenSort.kind, 'human');
    }
    assert.strictEqual(w.reads, 1);
    const old = world();
    const s2 = {};
    for (let i = 0; i < 3; i++) {
        const items = [row()];
        await attachSorts(items, cfg, s2, () => {}, old.deps);
        assert.strictEqual(items[0].screenSort, null);
    }
    assert.strictEqual(old.reads, 1);
    await attachSorts([row({ status: 'In Progress' }), row({ kind: 'EPIC' }), row({ hitl: false }), row({ prs: [{ number: 8, state: 'OPEN', base: 'topic/x' }] }), row({ prs: [] })],
        cfg, {}, () => {}, old.deps);
    assert.strictEqual(old.reads, 1);
});

test('板: 読めなかった PR は、覚えずに次の回で読む', async () => {
    const w = world();
    await w.run({ screenSort: human });
    const list = w.deps.listIssueComments;
    w.deps.listIssueComments = async () => { throw new Error('down'); };
    const state = {};
    const items = [row()];
    await attachSorts(items, cfg, state, () => {}, w.deps);
    assert.strictEqual(items[0].screenSort, null);
    w.deps.listIssueComments = list;
    await attachSorts(items, cfg, state, () => {}, w.deps);
    assert.strictEqual(items[0].screenSort.kind, 'human');
});

test('撮り終えた版を PR のコメントに残し、中身が変わるまで引き継ぐ（#6118）', async () => {
    const { recordShot } = require('../src/screen-sort-io');
    const w = world();
    const state = { board: { items: [row()] } };
    assert.strictEqual((await w.run({ screenSort: human }, {}, state)).kind, 'human');
    w.head = 'bbbbbbb2'; // 撮る前に base を取りこむと、版が進む
    assert.strictEqual((await recordShot({ issue: 1 }, 9, cfg, state, () => {}, w.deps)).shot, 'bbbbbbb');
    assert.deepStrictEqual([w.comments.length, latestSort(w.comments).shot, latestSort(w.comments).head], [1, 'bbbbbbb', 'bbbbbbb']);
    assert.strictEqual((await w.run({ phase: 'address-review' }, {}, state)).shot, 'bbbbbbb');
    w.head = 'ccccccc3';
    assert.ok(!(await w.run({ phase: 'address-review', screenSort: human }, {}, state)).shot);
});

test('分けられなければ、前の分けを返す。板のために読めないときも、前の行を残す（#6118）', async () => {
    const w = world();
    const state = {};
    await w.run({ screenSort: human }, {}, state);
    w.deps.getPrFacts = async () => { throw new Error('HTTP 502'); };
    assert.strictEqual((await w.run({ phase: 'address-review', screenSort: human }, {}, state)).kind, 'human');
    const kept = { pr: 9, kind: 'human' };
    const items = [row()];
    await attachSorts(items, cfg, { board: { items: [row({ screenSort: kept })] } }, () => {}, { listIssueComments: async () => { throw new Error('HTTP 502'); } });
    assert.deepStrictEqual(items[0].screenSort, kept);
});

test('撮っているあいだに PR が進んだら、撮った絵の版を残し、次に撮り直す（#6118）', async () => {
    const fs = require('node:fs');
    const os = require('node:os');
    const path = require('node:path');
    const { recordShot } = require('../src/screen-sort-io');
    const { planShot } = require('../src/screen-sort');
    const shots = require('../src/release-shots-io');
    const w = world();
    const state = {};
    const first = await w.run({ screenSort: human }, {}, state);
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'record-shot-'));
    const env = { AUTOPILOT_STATE_DIR: root };
    const put = (version, title, now) => shots.addMissing({ root: shots.shotsRoot(root, env), issue: 1, round: 1, version, point: 'R1', title, reason: '訳', now });
    put('bbbbbbb', first.points[0].title, 1);
    put('ddddddd', 'もう無い点', 2);
    w.head = 'ccccccc3';
    const shot = await recordShot({ issue: 1 }, 9, { ...cfg, repoRoot: root }, state, () => {}, { ...w.deps, env });
    assert.deepStrictEqual([shot.shot, shot.head], ['bbbbbbb', 'ccccccc']);
    const sort = await w.run({ phase: 'address-review' }, {}, state);
    const review = [{ field: 'Status', value: 'Review' }];
    assert.strictEqual(planShot({ intents: review, hitl: true, sort, result: { phase: 'address-review', signal: 'done' } }).hitl, false, '撮り直しへ');
});

test('直しのあと: ［気になる］と答えた点は、分け直しに無くても残す。直したことの 1 行を残す（#6119）', async () => {
    const w = world();
    const state = { board: { items: [row()] } };
    await w.run({ screenSort: { ...human, points: [{ title: '見出し', files: [GUI] }, { title: 'ボタン', files: [GUI] }] } }, {}, state);
    w.comments.push({ id: 50, user: BOT, createdAt: '2027-01-02T00:00:00Z', body: [
        renderReleaseReviewComment({ round: 1, results: [{ id: 'R1', verdict: 'ng', note: '小さい' }, { id: 'R2', verdict: 'ok', note: '' }], decisions: [], comment: '', version: 'aaaaaaa', reply: true }), '',
        checkSection({ round: 1, points: [{ id: 'R1', title: '見出し', files: [GUI] }, { id: 'R2', title: 'ボタン', files: [GUI] }] })].join('\n') });
    w.head = 'bbbbbbb2';
    await w.run({ phase: 'address-review', summary: '見出しを 14px にした', screenSort: { ...human, points: [{ title: 'ボタン', files: [GUI] }, { title: '余白', files: [GUI] }] } }, {}, state);
    const sort = latestSort(w.comments);
    assert.deepStrictEqual([sort.points.map((p) => p.title), sort.reply], [['見出し', 'ボタン', '余白'], '見出しを 14px にした']);
});
