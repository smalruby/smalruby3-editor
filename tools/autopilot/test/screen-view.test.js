'use strict';
// 小さな PR の確認の画面: 前の画面とあとの画面・開く前の版の確かめ（#6118・EPIC #6034 の C2）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const shotsIo = require('../src/release-shots-io');
const { screenPageData } = require('../src/screen-view');
const { answerTurn } = require('../src/release-turn');
const { releaseViewOnce, releaseShotOnce } = require('../src/release-view-http');
const { previewUrlForBranch } = require('../src/epic-pr');
const { openScreenOnce } = require('../src/screen-view-http');

const png = (n) => Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.from([n])]);
const point = (title) => ({ title, files: [] });
const sortOf = (o = {}) => ({ pr: 9, kind: 'human', label: '人間が先に見る', reason: '1 行を足す', when: '次にエディタが出るときに、いっしょに本番に出る', points: [point('見出し')], shot: 'bbbbbbb', ...o });
const itemOf = (o = {}) => ({ issue: 7, title: '直し', kind: 'Issue', status: 'DoD', aiStatus: null, hitl: true, labels: [], url: 'https://github.com/o/r/issues/7',
    prs: [{ number: 9, state: 'OPEN', base: 'develop', branch: 'topic/autopilot-7', head: 'bbbbbbb1234' }], screenSort: sortOf(), ...o });
function world(o = {}) {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'screen-view-'));
    const env = { AUTOPILOT_STATE_DIR: path.join(repoRoot, 'state') };
    const ctx = { cfg: { repo: 'o/r', repoRoot }, state: { board: { items: [itemOf(o)] }, running: new Map() }, log: () => {}, now: () => 1000, env };
    const root = shotsIo.shotsRoot(repoRoot, env);
    let n = 0;
    const add = (q) => {
        const file = path.join(repoRoot, `${++n}.png`);
        fs.writeFileSync(file, png(q.byte || n));
        return shotsIo.addShot({ root, issue: 7, round: 1, point: 'R1', title: '見出し', file, now: n, ...q });
    };
    const miss = (q) => shotsIo.addMissing({ root, issue: 7, round: 1, point: 'R1', title: '見出し', now: ++n, ...q });
    const boom = async () => { throw new Error('GitHub を読まない'); };
    return { ctx, root, add, miss, view: () => releaseViewOnce(ctx, { issue: '7' }, { readToken: boom, listIssueComments: boom, getIssueMeta: boom, getPrInfo: boom }) };
}
const dataOf = (html) => { const m = html.split('\n').find((l) => l.startsWith('const DATA = ')); return JSON.parse(m.slice('const DATA = '.length, -1)); };

test('EPIC でない Issue でも開き、前の画面とあとの画面が、撮った版を付けて並ぶ。GitHub を読めなくても開き、答える所だけを閉じる', async () => {
    const w = world();
    w.add({ round: 'before', version: 'aaaaaaa', caption: '前' });
    w.add({ version: 'bbbbbbb', caption: 'あと' });
    const r = await w.view();
    assert.strictEqual(r.status, 200);
    const d = dataOf(r.html);
    const p = d.monitor.points.R1;
    assert.deepStrictEqual([d.monitor.turn.open, d.monitor.turn.code], [false, 'unread']);
    assert.deepStrictEqual([d.points.length, d.points[0].title, p.agreed.version, p.agreed.shots.length, p.now.version, p.now.shots.length], [1, '見出し', 'aaaaaaa', 1, 'bbbbbbb', 1]);
    assert.deepStrictEqual([d.monitor.version, d.monitor.small.reason, d.prNumber], ['bbbbbbb', '1 行を足す', 9]);
    assert.strictEqual(d.previewUrl, previewUrlForBranch('topic/autopilot-7'));
    for (const s of [p.agreed.shots[0], p.now.shots[0]]) {
        assert.strictEqual(releaseShotOnce(w.ctx, new URL(s.src, 'http://localhost').searchParams).status, 200);
    }
});

test('「もともと無い」「撮れなかった」「まだ撮れていない」を書き分ける。見る点は 3 つまで、そのまま並ぶ', async () => {
    const w = world({ screenSort: sortOf({ points: ['a', 'b', 'c'].map(point) }) });
    w.miss({ round: 'before', version: 'aaaaaaa', title: 'a', none: true, reason: '新しい画面' });
    w.miss({ round: 'before', version: 'aaaaaaa', point: 'R2', title: 'b', reason: 'ログインできない' });
    w.miss({ version: 'bbbbbbb', title: 'a', reason: 'プレビューが無い' });
    const m = dataOf((await w.view()).html).monitor.points;
    assert.match(m.R1.agreed.why, /もともとありません（新しい画面）/);
    assert.match(m.R2.agreed.why, /撮れませんでした（ログインできない）/);
    assert.match(m.R3.agreed.why, /まだ撮れていません/);
    assert.match(m.R1.now.why, /撮れていません（プレビューが無い）/);
    assert.strictEqual(m.R1.now.look, 'a', '撮れないときは、何を見るかを書く');
});

test('撮っているあいだも、覚えている見る点で開く。覚えていなければ、撮っていると伝える', async () => {
    const w = world({ hitl: false, aiStatus: 'Running DoD', screenSort: null });
    const r = await w.view();
    assert.strictEqual(r.status, 409);
    assert.match(r.html, /撮っています/);
    w.ctx.state.screenSorts = new Map([[9, { kind: 'human', reason: 'r', when: 'next', points: [point('見出し')], head: 'bbbbbbb' }]]);
    assert.strictEqual(dataOf((await w.view()).html).monitor.turn.key, 'shooting');
});

test('絵は題で探す。点の番号が振り直されても、別の点の絵を出さない', () => {
    const rec = (o) => ({ round: 1, version: 'bbbbbbb', point: 'R1', file: 'R1-000000000000.png', caption: '', missing: '', takenAt: 1, title: '古い点', ...o });
    const d = screenPageData({ sort: sortOf(), item: itemOf(), after: [rec()], before: [rec({ version: 'aaaaaaa' })], previewUrl: null });
    assert.deepStrictEqual([d.points.R1.now.shots, d.points.R1.agreed.shots], [[], []]);
});

test('まとめた点の題が長くても、絵が見つかる', async () => {
    const title = 'あ'.repeat(600);
    const w = world({ screenSort: sortOf({ points: [point(title)] }) });
    w.add({ version: 'bbbbbbb', title });
    assert.strictEqual(dataOf((await w.view()).html).monitor.points.R1.now.shots.length, 1);
});

test('前の画面は、本番の版が変わっても撮り直さない（同じ点に、別の版の絵を足せない）', () => {
    const w = world();
    w.add({ round: 'before', version: 'aaaaaaa' });
    w.add({ round: 'before', version: 'aaaaaaa' });
    assert.throws(() => w.add({ round: 'before', version: 'ccccccc' }), /もう撮ってあります/);
    assert.throws(() => w.add({ round: 'before', version: 'ccccccc', replace: true }), /もう撮ってあります/, '--replace でも足せない');
    w.add({ round: 'before', version: 'ccccccc', title: '別の点' });
    assert.throws(() => w.add({ round: 'before', version: 'aaaaaaa', title: '' }), /題/);
    assert.deepStrictEqual(shotsIo.listShots(w.root, 7), [], 'EPIC の確認の絵には混ざらない');
    assert.strictEqual(shotsIo.listBefore(w.root, 7).length, 3);
});

test('番: 撮る前は AI、撮ったら人間で、答える所が開く', () => {
    const human = answerTurn(itemOf(), {});
    assert.deepStrictEqual([human.key, human.tone, human.open], ['screen', 'human', true]);
    const ai = answerTurn(itemOf({ hitl: false, aiStatus: 'Running DoD', screenSort: null }), {});
    assert.deepStrictEqual([ai.key, ai.tone, ai.open], ['shooting', 'ai', false]);
    assert.strictEqual(answerTurn(itemOf({ screenSort: null }), {}).key, 'halted', '手で DoD にしたものは、いままでどおり');
});

test('［画面を見る］: 版が違えば開かずに知らせて行を新しくし、もう一度押すと開く。読めなければ開く', async () => {
    const w = world();
    let head = 'ccccccc5678';
    const deps = { readToken: async () => 't', getPrInfo: async () => ({ headSha: head, merged: false }) };
    const first = await openScreenOnce(w.ctx, '7', deps);
    assert.deepStrictEqual([first.status, first.body.open], [200, false]);
    assert.match(first.body.message, /bbbbbbb.*ccccccc/);
    assert.strictEqual((await openScreenOnce(w.ctx, '7', deps)).body.open, true);
    head = 'ddddddd5678';
    const down = { readToken: async () => 't', getPrInfo: async () => { throw new Error('HTTP 502'); } };
    assert.strictEqual((await openScreenOnce(w.ctx, '7', down)).body.open, true);
    assert.strictEqual((await openScreenOnce(w.ctx, '8', deps)).status, 404);
    assert.strictEqual((await openScreenOnce(w.ctx, 'x', deps)).status, 400);
});
