'use strict';
/** release-version-http.test.js — 確認のあいだに版が変わったとき（#6078）。番 × 版 × 書きかけ × 経路を、実 GitHub に触らずに確かめる。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const rc = require('../src/release-check');
const { releaseReviewOnce } = require('../src/release-review-http');
const { draftOnce, loadDrafts, reconcileDrafts } = require('../src/release-draft-io');
const { releaseViewOnce } = require('../src/release-view-http');
const { postReleasePageAnswer } = require('../src/release-check-http');
const { delegateOnce } = require('../src/monitor-answers');
const { renderTurnComment } = require('../src/epic-turn');
const { HITL_LABEL } = require('../src/phases');
const shotsIo = require('../src/release-shots-io');

const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const CHECK = (n = 5) => [rc.releaseCheckMarker(n), '### R1. 1 行が出る', '- OK: 出る', '### R2. 音が鳴る', '- OK: 鳴る'].join('\n');
const review = (o = {}) => rc.renderReleaseReviewComment({ round: 5, results: [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ng', note: '鳴らない' }], comment: '', source: 'monitor', shownDecisions: [], ...o });
const SEEN = { results: { R1: { verdict: 'ok', note: '' }, R2: { verdict: 'ng', note: '鳴らない' } }, decisions: {}, comment: '' };

function world(o = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-review-'));
    const env = { AUTOPILOT_STATE_DIR: dir };
    const item = { issue: 7, itemId: 'I7', title: '題', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'Release Check', hitl: true, labels: [HITL_LABEL, '🧭 tracking'], agreed: true,
        subIssues: { total: 1, completed: 1 }, prs: [{ number: 9, state: 'OPEN' }], ...o.item };
    const w = { posted: [], released: [], timing: [], reads: [], clock: 1000, after: 0, fail: {}, meta: { state: 'OPEN', labels: [HITL_LABEL], body: '合意: x', parent: null }, pr: { headSha: 'abcdef1234', merged: false }, comments: [{ id: 1, body: CHECK(), user: bot }, ...(o.comments || [])] };
    const ctx = { cfg: { repo: 'o/r', repoRoot: dir, assignee: 'a', now: () => w.clock }, log: () => {}, now: () => w.clock, env, afterRelease: () => { w.after++; },
        state: { board: { items: [item] }, running: new Map(o.running ? [[7, { phase: o.running }]] : []), finished: o.finished ? { items: { 7: o.finished } } : undefined } };
    const read = (k, v) => async () => { w.reads.push(k); if (w.fail[k]) throw new Error(k + ' down'); return v(); };
    const deps = {
        readToken: async () => 'r', botToken: async () => 'b', listIssueComments: read('comments', () => w.comments), getIssueMeta: read('meta', () => w.meta), getPrInfo: read('pr', () => w.pr),
        postIssueComment: async (repo, n, body) => { if (w.fail.post) throw new Error('post down'); w.posted.push(body); w.comments.push({ id: 100 + w.posted.length, body, user: bot }); },
        releaseHumanGate: async (n) => { if (w.fail.gate) return { ok: false, error: 'gate down' }; w.released.push(n); item.hitl = false; return { ok: true }; },
        saveTimingRecord: (root, r) => w.timing.push(r), recordReleaseAnswerDrafts: () => {}, editLabels: async () => { w.released.push('label'); }, findPrForIssue: async () => null, readExhaustion: () => null,
    };
    Object.assign(w, { ctx, deps, item, env, save: (b) => draftOnce(ctx, { issue: 7, round: 5, ...b }), send: (b = {}) => releaseReviewOnce(ctx, { issue: 7, round: 5, seen: SEEN, ...b }, deps),
        fill: () => w.save({ results: { R1: { verdict: 'ok', title: '1 行が出る' }, R2: { verdict: 'ng', note: '鳴らない', title: '音が鳴る' } } }),
        open: async () => { const r = await releaseViewOnce(ctx, { issue: '7' }, deps); const l = r.html.split('\n').find((x) => x.startsWith('const DATA = ')); return l ? JSON.parse(l.slice('const DATA = '.length, -1)) : r; } });
    return w;
}

const io = require('../src/release-version-io');
const V1 = 'a'.repeat(40);
const V2 = 'b'.repeat(40);
const POINTS = (n = 5, more = []) => [rc.releaseCheckMarker(n), '### R1. 1 行が出る', '- OK: 出る', '- 関わるファイル: `src/table/**`', '### R2. 音が鳴る', '- OK: 鳴る', '- 関わるファイル: `src/sound/**`', ...more].join('\n');
/** 変わったファイルを決めた世界。先に 1 回開いて、V1 を見た版にしておく */
async function moved(files, o = {}) {
    const w = world(o);
    w.comments[0].body = POINTS();
    w.pr = { headSha: V1, merged: false };
    w.item.prs = [{ number: 9, state: 'OPEN', head: V1 }];
    w.calls = [];
    w.change = files;
    w.deps.changeBetween = async (root, from, to) => { w.calls.push([from, to]); if (w.change === 'down') throw new Error('fetch down'); return w.change; };
    w.data = await w.open();
    w.fill();
    w.to = (sha) => { w.pr = { headSha: sha, merged: false }; w.item.prs[0].head = sha; };
    w.seen = (version = V1.slice(0, 7)) => ({ seen: { ...SEEN, version } });
    w.watch = () => io.watchVersions(w.ctx, w.deps);
    w.draft = () => loadDrafts({ env: w.env })[7];
    return w;
}
const own = (...f) => ({ own: f, develop: [] });

test('版が変わらなければ、そのまま届き、見た版が付く（B5）', async () => {
    const w = await moved(null);
    assert.strictEqual(w.data.monitor.version, V1.slice(0, 7));
    assert.strictEqual((await w.send(w.seen())).status, 200);
    assert.strictEqual(rc.parseReleaseReview(w.posted[0]).version, V1.slice(0, 7));
    assert.deepStrictEqual(w.calls, []);
});
test('送る直前に版が変わった: 変更 × 書きかけ。どれも送らず、関わる観点の答えだけを戻し、関わるときは確かめ直しを始める（B5・B6・D6・D7）', async () => {
    const CASES = [
        ['R2 だけに関わる', own('src/sound/a.js'), 'ok', null, true], ['R1 だけに関わる', own('src/table/a.js'), null, 'ng', true],
        ['関わらない', own('docs/a.md'), 'ok', 'ng', false], ['develop の関わらない変更', { own: [], develop: ['src/other.js'] }, 'ok', 'ng', false],
        ['決められない', own('src/other.js'), null, null, true], ['変えたファイルが分からない', null, null, null, true],
    ];
    for (const [name, files, r1, r2, recheck] of CASES) {
        const w = await moved(files);
        w.to(V2);
        const r = await w.send(w.seen());
        assert.deepStrictEqual([r.status, r.body.code, r.body.version], [409, 'version-changed', V2.slice(0, 7)], name);
        assert.match(r.body.message, /aaaaaaa → bbbbbbb/, name);
        assert.ok(!/もう一度見て/.test(r.body.message), `${name}: まだ 1 度も答えていない（D36）`);
        const now = w.draft().results;
        assert.deepStrictEqual([now.R1.verdict, now.R2.verdict, now.R2.note, r.body.answers.results.R2.note], [r1, r2, '鳴らない', '鳴らない'], name);
        assert.strictEqual(now.R2.wordsFrom, r2 ? undefined : 'aaaaaaa', name);
        assert.deepStrictEqual([w.released.length, w.posted.length, r.body.turn.open], recheck ? [1, 1, false] : [0, 0, true], name);
        if (recheck) assert.match(w.posted[0], /^<!-- autopilot-release-recheck round=5 from=aaaaaaa to=bbbbbbb points=R/, name);
        else assert.strictEqual((await w.send(w.seen(V2.slice(0, 7)))).status, 200, `${name}: もう一度押すと届く`);
    }
});
test('変わったファイルを取ってこられないときは、送らずに止める。答えも版も変えない（D5）', async () => {
    const w = await moved('down');
    w.to(V2);
    const r = await w.send(w.seen());
    assert.deepStrictEqual([r.status, w.posted.length, w.released.length, w.draft().results.R2.verdict, io.versionOf(w.ctx.state, 7).version], [502, 0, 0, 'ng', V1]);
    w.change = own('docs/a.md');
    assert.strictEqual((await w.send(w.seen())).body.code, 'version-changed');
});
test('人間の番のあいだに変わったら、板を読み直したときに閉じて確かめ直す。関わらなければ人間の番のまま（D7）', async () => {
    const quiet = await moved(own('docs/a.md'));
    quiet.to(V2); await quiet.watch(); await quiet.watch();
    assert.deepStrictEqual([quiet.released.length, quiet.item.hitl, quiet.draft().results.R2.verdict, quiet.calls.length], [0, true, 'ng', 1], '同じ版は 1 回だけ調べる');
    assert.match((await quiet.open()).monitor.change.text, /見直すものはありません/);

    const w = await moved(own('src/sound/a.js'));
    w.to(V2); w.fail.gate = true; w.reads.length = 0;
    await w.watch();
    assert.deepStrictEqual([w.posted.length, w.released.length, w.reads], [1, 0, ['comments']]);
    assert.strictEqual((await w.send(w.seen())).body.code, 'ai-turn', '始められなくても、答える所は閉じている');
    delete w.item.turn; w.fail.gate = false; // 次の板の読み直し
    await w.watch();
    assert.deepStrictEqual([w.posted.length, w.released.length, w.after], [1, 1, 1], '続きから進み、頼みは二重に書かない');
    await w.watch();
    assert.strictEqual(w.released.length, 1);

    // AI が確かめて撮り直し、人間に戻した
    w.comments.push({ id: 50, body: '<!-- autopilot-release-rechecked round=5 to=bbbbbbb -->', user: bot });
    Object.assign(w.item, { hitl: true, turn: null });
    await w.watch();
    const page = await w.open();
    assert.deepStrictEqual([page.monitor.turn.open, page.monitor.version, page.monitor.change.points, page.monitor.answers.results.R1.verdict, page.monitor.answers.results.R2], [true, 'bbbbbbb', ['R2'], 'ok', { verdict: null, note: '鳴らない', wordsFrom: 'aaaaaaa' }]);
    assert.strictEqual(w.released.length, 1, 'もう一度は始めない');
});
test('AI の番をはさんで変わったものは、確かめ直しを始めず、関わる観点の答えだけを戻す（D31）', async () => {
    const w = await moved(own('src/sound/a.js'));
    w.item.turn = { state: 'fixing', at: 5000, stale: false }; await w.watch();
    w.to(V2); w.item.turn = null; await w.watch();
    assert.deepStrictEqual([w.released.length, w.draft().results.R1.verdict, w.draft().results.R2.verdict], [0, 'ok', null]);
});
test('次の回に進んだあいだに変わっても、送っていない答えのうち、関わる観点だけを戻す（画面を開く前に、板の読み直しが版を進めても）（D31）', async () => {
    const w = await moved(own('src/sound/a.js'));
    w.item.turn = { state: 'fixing', at: 5000, stale: false }; await w.watch();
    // 人間が PR に書いたレビューを AI が直し、答えの無いまま次の回に進んだ。番号は入れかわっている
    w.comments.push({ id: 80, user: bot, body: [rc.releaseCheckMarker(6), '### R1. 音が鳴る', '- OK: 鳴る', '- 関わるファイル: `src/sound/**`', '### R2. 1 行が出る', '- OK: 出る', '- 関わるファイル: `src/table/**`'].join('\n') });
    w.to(V2); w.item.turn = null; await w.watch();
    const a = (await w.open()).monitor.answers.results;
    assert.deepStrictEqual([a.R1.verdict, a.R1.note, a.R1.wordsFrom, a.R2.verdict], [null, '鳴らない', 'aaaaaaa', 'ok']);
});
test('答えを読んだだけで人間の番に戻ったもの（前の版の答え・取り消し）は、AI が確かめていないので、確かめ直しを始める（D7・D26）', async () => {
    const w = await moved(own('src/sound/a.js'));
    w.item.hitl = false; w.item.releaseHandover = { at: 5000, read: 'pending' }; await w.watch();
    w.to(V2); Object.assign(w.item, { hitl: true, releaseHandover: null }); await w.watch();
    assert.deepStrictEqual([w.released.length, w.draft().results.R2.verdict], [1, null]);
});
test('人間の回でない・もう答えた確認では、版が変わっても会話を読むのは 1 回だけ', async () => {
    const w = await moved(own('src/sound/a.js'));
    w.comments.push({ id: 81, body: review(), user: bot });
    w.to(V2); w.reads.length = 0;
    await w.watch(); await w.watch(); await w.watch();
    assert.deepStrictEqual([w.reads, w.released.length], [['comments'], 0]);
});
test('変わったファイルを調べているあいだに、送る・開く・板の読み直しが重なっても、頼みは 1 つ。済んだあとにもう一度始めない', async () => {
    for (const first of ['send', 'open']) {
        const w = await moved(own('src/sound/a.js'));
        w.to(V2);
        const between = w.deps.changeBetween; let inside = false;
        w.deps.changeBetween = async (...a) => { if (!inside) { inside = true; await w.watch(); } return between(...a); };
        await (first === 'send' ? w.send(w.seen()) : w.open());
        assert.deepStrictEqual([w.posted.length, w.released.length], [1, 1], first);
        w.comments.push({ id: 90, body: '<!-- autopilot-release-rechecked round=5 to=bbbbbbb -->', user: bot });
        await w.watch(); Object.assign(w.item, { hitl: true, turn: null }); await w.watch();
        assert.deepStrictEqual([w.posted.length, w.released.length], [1, 1], `${first}: 済んだあと`);
    }
    const w = await moved(own('src/sound/a.js')); w.to(V2);
    const post = w.deps.postIssueComment; const again = [];
    w.deps.postIssueComment = async (...a) => { again.push(io.startRecheck(w.ctx, 7, [], w.deps)); await again[0]; return post(...a); };
    await w.watch(); await Promise.all(again);
    assert.deepStrictEqual([w.posted.length, w.released.length], [1, 1], '書いているあいだ');
});
test('開いたときに、もう変わっていれば閉じて出す。GitHub には書かない。開いたままの前の版の画面からは送れない', async () => {
    const w = await moved(own('src/sound/a.js'));
    w.to(V2);
    const page = await w.open();
    assert.deepStrictEqual([page.monitor.turn.key, w.posted.length, w.released.length], ['checking', 0, 0]);
    delete w.item.turn; await w.watch();
    assert.strictEqual(w.released.length, 1);
    const q = await moved(own('docs/a.md'));
    q.to(V2); await q.watch();
    assert.strictEqual((await q.send(q.seen())).body.code, 'version-changed');
});
test('前と同じ中身に戻っても、ふつうの変更として見直す（D14）', async () => {
    const w = await moved(own('src/sound/a.js'));
    w.item.turn = { state: 'fixing', at: 5000, stale: false }; await w.watch();
    w.to(V2); w.item.turn = null; await w.watch();
    w.item.turn = { state: 'fixing', at: 6000, stale: false }; await w.watch();
    w.to(V1); w.item.turn = null; await w.watch();
    assert.strictEqual(w.draft().results.R2.verdict, null);
    assert.notStrictEqual((await w.send(w.seen())).status, 200);
});
test('予備のダイアログ: 読んだときの版が古ければ断る。版を持たない前からの画面も、変わったと分かれば断る', async () => {
    const results = [{ id: 'R1', verdict: 'ok' }, { id: 'R2', verdict: 'ok' }];
    for (const version of ['aaaaaaa', undefined]) {
        const w = await moved(own('docs/a.md')); w.to(V2);
        const r = await w.send({ seen: undefined, results, version });
        assert.deepStrictEqual([r.status, r.body.code, w.posted.length], [409, 'version-changed', 0]);
    }
    const ok = await moved(null);
    assert.strictEqual((await ok.send({ seen: undefined, results, version: 'aaaaaaa' })).status, 200);
});
test('claude.ai のページ: 前の版を見て送った答えは、関わる所が変わっていれば全部断って理由を返す（D26）', async () => {
    const answer = { round: 5, status: 'submitted', submittedAt: 100, results: [{ id: 'R1', verdict: 'ok' }, { id: 'R2', verdict: 'ok' }] };
    const post = (w, a = {}) => postReleasePageAnswer(w.ctx, { issue: 7, answer: { ...answer, ...a }, pr: 9 }, w.deps);
    const w = await moved(own('src/sound/a.js')); w.to(V2);
    assert.deepStrictEqual(await post(w, { version: 'aaaaaaa' }), { ok: true, action: 'stale-version', round: 5, from: 'aaaaaaa', to: 'bbbbbbb', points: ['R2'] });
    assert.strictEqual(w.posted.length, 0);
    const q = await moved(own('docs/a.md')); q.to(V2);
    assert.strictEqual((await post(q, { version: 'aaaaaaa' })).action, 'post');
    assert.strictEqual(rc.parseReleaseReview(q.posted[0]).version, 'aaaaaaa');
    // 版を持たない前からのページ: 送ったあとで確かめ直しが始まっていれば断る
    const old = await moved(null);
    old.comments.push({ id: 60, created_at: '1970-01-01T00:00:01Z', body: '<!-- autopilot-release-recheck round=5 from=aaaaaaa to=bbbbbbb points=R2 -->', user: bot });
    assert.strictEqual((await post(old)).action, 'stale-version');
    assert.strictEqual((await post(old, { submittedAt: 5000 })).action, 'post');
});
test('次の回: 引き継いだ観点は前の版と一緒に出し、送る答えに入れない。見直す観点には「もう一度」と出す（B6・D12・D13）', async () => {
    const w = await moved(null);
    assert.strictEqual((await w.send(w.seen())).status, 200);
    w.comments.push({ id: 70, body: rc.releaseResultMarker(5), user: bot }, { id: 71, body: POINTS(6).replace('- OK: 出る', `- OK: 出る\n${rc.carryOverLine(5)}`), user: bot });
    Object.assign(w.item, { hitl: true, turn: null, releaseHandover: null }); w.ctx.state.releaseHandovers = {}; w.to(V2); w.change = own('src/sound/a.js');
    const page = await w.open();
    assert.deepStrictEqual([page.points[0].carriedFrom, page.points[0].carriedVersion, page.points[1].before.version], [5, 'aaaaaaa', 'aaaaaaa']);
    assert.match(page.monitor.change.text, /R2 には、まだ返事がありません。R2 だけ、もう一度見てください/);
    w.save({ round: 6, results: { R2: { verdict: 'ok', title: '音が鳴る' } } });
    const r = await w.send({ round: 6, seen: { results: { R1: page.monitor.answers.results.R1, R2: { verdict: 'ok', note: '' } }, decisions: {}, comment: '', version: 'bbbbbbb' } });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    assert.deepStrictEqual(rc.parseReleaseReview(w.posted[1]).results.map((x) => x.id), ['R2']);
});
test('変わったファイルは手元の git から読む。topic の変更と develop の変更を分け、たどれない版は null、取ってこられなければ投げる', async () => {
    const { execFileSync } = require('node:child_process');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-version-'));
    const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'core.hooksPath=/dev/null', ...a], { encoding: 'utf8' }).trim();
    const put = (f, t) => { fs.writeFileSync(path.join(dir, f), t); git('add', '-A'); git('commit', '-qm', f); return git('rev-parse', 'HEAD'); };
    const words = (top, end) => `${top}\n${'x\n'.repeat(20)}${end}\n`;
    git('init', '-q', '-b', 'develop'); put('words.js', words('0', '0'));
    git('checkout', '-qb', 'topic'); put('words.js', words('0', 'topic')); const from = put('mine.js', '1');
    git('checkout', '-q', 'develop'); put('words.js', words('develop\nmore', '0')); const dev = put('dev.js', '1'); git('update-ref', 'refs/remotes/origin/develop', dev);
    git('checkout', '-q', 'topic'); git('merge', '-q', '--no-edit', 'develop'); const to = put('mine.js', '2');
    assert.deepStrictEqual(await io.changeBetween(dir, from, to), { own: ['mine.js'], develop: ['dev.js', 'words.js'] }, '両方が触ったファイルも、topic の直しが同じなら develop の変更');
    const more = put('words.js', words('develop\nmore', 'topic 2'));
    assert.deepStrictEqual(await io.changeBetween(dir, from, more), { own: ['mine.js', 'words.js'], develop: ['dev.js'] });
    assert.deepStrictEqual(await io.changeBetween(dir, from.slice(0, 7), to), { own: ['mine.js'], develop: ['dev.js', 'words.js'] });
    assert.strictEqual(await io.changeBetween(dir, '--upload-pack=x', to), null);
    await assert.rejects(io.changeBetween(dir, 'f'.repeat(40), to), '取りに行く先が無い');
    assert.strictEqual(await io.changeBetween(dir, 'f'.repeat(40), to, { git: async (a) => { if (a[0] === 'cat-file' && a[2].startsWith('f')) throw new Error('no'); return ''; } }), null);
});

test('版が変わった知らせは、そのとき選んでいた答え・書いていた言葉に合う（答えていない・1 つだけ・全部）（B5）', async () => {
    const CASES = [
        ['答えていない', {}, /R1・R2 に関わる所が変わりました。いまの画面/],
        ['1 つだけ', { R1: { verdict: 'ok', title: '1 行が出る' } }, /R1・R2 に関わる所が変わりました。R1 の選んだ答えを戻しました。いまの画面/],
        ['全部', { R1: { verdict: 'ok', title: '1 行が出る' }, R2: { verdict: 'ng', note: '鳴らない', title: '音が鳴る' } }, /R1・R2 の選んだ答えを戻しました。R2 の印と言葉は残しています。いまの画面/],
    ];
    for (const [name, results, text] of CASES) {
        const w = await moved(own('src/other.js'));
        w.ctx.state.releaseDrafts = {}; if (Object.keys(results).length) w.save({ results });
        w.to(V2);
        assert.match((await w.open()).monitor.change.text, text, name);
        // 確かめ直しのあとに、また変わっても、前に戻した答えを忘れない
        w.change = own('docs/a.md'); w.to('c'.repeat(40));
        assert.match((await w.open()).monitor.change.text, text, `${name}: 続けて変わった`);
    }
});
