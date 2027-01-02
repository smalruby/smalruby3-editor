'use strict';
// 小さな PR の「認める」: 全部［よい］のあと、GitHub を開くまで・［まだ出さない］・見ないままのマージ（#6120・EPIC #6034 の C3）。
const { test } = require('node:test');
const assert = require('node:assert');
const { Readable } = require('node:stream');
const { world, own, ok, ng, CI, A, B, V, BOT } = require('./helpers/screen-world');
const { humanAction } = require('../src/human-action');
const { deskWords } = require('../src/monitor-desk');
const { answerTurn } = require('../src/release-turn');
const { turnFor, draftOnce, draftOf } = require('../src/release-draft-io');
const { watchScreens, keepWords } = require('../src/screen-check-io');
const { screenTasks } = require('../src/screen-check');
const { phaseForItem } = require('../src/phases');
const { finishedView, smallModel } = require('../src/monitor-finished');
const { publicFinished, applyDeploys } = require('../src/finished');
const { trackFinished } = require('../src/finished-io');
const { handleReleaseCheckHttp } = require('../src/release-check-http');
const { runCiFix } = require('../src/screen-fix-io');
const { fixScreenPr, dispatchResolveConflict, delegateHttpContext } = require('../src/daemon');
const { run: releasePlan } = require('../bin/release-plan');

const sha = (c) => V(c).slice(0, 7);
const key = (w) => turnFor(w.state, 7).key;
/** release-plan が呼ぶ gh の代わり */
const ghOf = (w) => (args, input) => {
    if (args.includes('--paginate')) return w.comments.map((c) => JSON.stringify({ id: c.id, body: c.body, created_at: c.createdAt, user: c.user })).join('\n');
    if (/pulls\/9$/.test(args[1])) return w.head;
    const { body } = JSON.parse(input);
    if (args.includes('PATCH')) w.comments.find((c) => args.some((x) => String(x).endsWith(`/comments/${c.id}`))).body = body;
    else w.post(body);
    return '';
};
const plan = (w, n, text, round = 2) => releasePlan(['add', '9', '--pr', '9', '--round', String(round), '--n', String(n), '--text', text], { gh: ghOf(w), repo: 'o/r' });

test('全部［よい］: 行は「認める」になり、3 つの文と PR の行き先が出る。何も書かない', async () => {
    const w = world();
    const row = await w.approve();
    const a = humanAction(row, {});
    assert.deepStrictEqual([a.act, a.button, a.secondary.act, a.mergePr, a.mergeHead], ['merge-epic', 'GitHub で Approve してマージする', 'open-review', 9, w.head]);
    assert.strictEqual(deskWords(a, row).tag.label, '認める');
    assert.doesNotMatch(a.happens + a.state, /EPIC|topic/);
    const d = await w.page();
    assert.deepStrictEqual([d.monitor.turn.key, d.monitor.approve.pr, d.monitor.approve.version, d.monitor.approve.words.map((x) => x.k)], ['approve', 9, sha('b'), ['出すもの', '押すと', '元に戻せるか']]);
    const n = w.comments.length;
    const r = await w.check();
    assert.deepStrictEqual([r.status, r.body.ok, r.body.url, r.body.version], [200, true, 'https://github.com/o/r/pull/9', sha('b')]);
    assert.match(r.body.words[1].v, /授業の時間の外に、本番に出ます/);
    assert.doesNotMatch(r.body.reason, /EPIC|topic/);
    assert.deepStrictEqual([w.comments.length, w.ticks], [n, 0]);
});

test('混ざる: ［気になる］が 1 つでもあれば「認める」にならず、確かめも断る', async () => {
    const w = world();
    await w.board();
    assert.strictEqual((await w.check()).body.code, 'not-approve', '答える前');
    await w.send({ R1: ok, R2: ng('色が薄い') });
    assert.strictEqual(key(w), 'fixing');
    const r = await w.check();
    assert.deepStrictEqual([r.status, r.body.turn.key], [409, 'fixing']);
    assert.strictEqual((await w.page()).monitor.approve, null);
});

test('押せないとき: CI の失敗・待ち・コンフリクトは理由を返し、行は残る。直れば通る。どれも［まだ出さない］は受ける', async () => {
    const CASES = [['ci-failed', { statusCheckRollup: CI('COMPLETED', 'FAILURE') }, /CI が落ちて/], ['ci-pending', { statusCheckRollup: CI('IN_PROGRESS', null) }, /CI がまだ終わって/],
        ['conflict', { mergeable: 'CONFLICTING' }, /コンフリクト/], ['mergeable-unknown', { mergeable: 'UNKNOWN' }, /計算して/]];
    for (const [code, facts, text] of CASES) {
        const w = world();
        await w.approve();
        w.facts = facts;
        const r = await w.check();
        assert.deepStrictEqual([r.status, r.body.code, r.body.turn.key, r.body.words.length], [409, code, 'approve', 3], code);
        assert.match(r.body.message, text);
        assert.doesNotMatch(r.body.message, /topic|EPIC/, code);
        const a = humanAction(await w.board(), {});
        assert.strictEqual(a.act, 'merge-epic', code);
        if (code === 'conflict') assert.match(a.why, /develop とぶつかっています/);
        w.facts = {};
        assert.strictEqual((await w.check()).status, 200, code);
        w.facts = facts;
        assert.deepStrictEqual([(await w.notYet('まだ早い')).status, key(w)], [200, 'fixing'], code);
    }
});

test('CI の失敗とコンフリクトは、行を残したまま AI が直し始める。コンフリクトは同じ版で 1 回、CI は 2 回まで。直らなければ、そう書く', async () => {
    const w = world();
    await w.approve();
    let done; w.fixing = new Promise((res) => { done = res; });
    w.facts = { statusCheckRollup: CI('COMPLETED', 'FAILURE') };
    assert.match((await w.check()).body.message, /AI が直して/);
    await w.check();
    assert.deepStrictEqual(w.fixes, [['ci', 9]]);
    w.state.running.set(7, { phase: 'resolve-conflict' });
    const row = await w.board();
    assert.deepStrictEqual([key(w), humanAction(row, { running: [7] }).act], ['approve', 'merge-epic'], '直しているあいだも、行は残る');
    w.state.running.clear();
    done(false);
    await new Promise((res) => { setImmediate(res); });
    assert.match((await w.check()).body.message, /AI が直して/, 'CI は、もう 1 回直す');
    await new Promise((res) => { setImmediate(res); });
    assert.match((await w.check()).body.message, /直せませんでした/);
    assert.strictEqual(w.fixes.length, 2);

    const x = world();
    await x.approve();
    x.facts = { mergeable: 'CONFLICTING' };
    await x.board(); await watchScreens(x.ctx, x.deps);
    await x.board(); await watchScreens(x.ctx, x.deps);
    assert.deepStrictEqual(x.fixes, [['conflict', 9]], '板で分かるので、押さなくても始める');

    const p = world();
    await p.approve();
    p.state.paused = true;
    p.facts = { mergeable: 'CONFLICTING' };
    await p.check();
    assert.deepStrictEqual(p.fixes, [], '一時停止中は始めない');
});

test('押したとき版が変わっていたら開かない。関わらなければ AI が確かめ、済むと「認める」に戻る', async () => {
    const w = world();
    await w.approve();
    w.head = V('c');
    w.diff['b>c'] = own('docs/a.md');
    const r = await w.check();
    assert.deepStrictEqual([r.status, r.body.code, r.body.turn.key], [409, 'version-changed', 'shooting'], JSON.stringify(r.body));
    assert.match(r.body.message, /bbbbbbb → ccccccc/);
    assert.deepStrictEqual(w.intents[0].map((i) => i.value), ['DoD', 'Running DoD']);
    const row = await w.back({});
    assert.strictEqual(humanAction(row, {}).act, 'merge-epic');
    assert.strictEqual((await w.check()).status, 200);
});

test('押したときの「版が変わりました」は、板が新しい版を読む前でもあとでも「撮った版 → いまの版」で出る', async () => {
    const said = { 'AI がその版を確かめる': [own('docs/a.md'), false, /見る点には関わりませんが/], '見る点に関わる': [own(B), false, /R2 に関わるので/], 'AI が直している': [own('docs/a.md'), true, /AI が直しているところです/] };
    for (const [name, [diff, fixing, words]] of Object.entries(said)) {
        for (const read of [false, true]) {
            const w = world();
            await w.approve();
            w.head = V('c');
            w.diff['b>c'] = diff;
            // 一時停止のあいだなど、板だけが新しい版を読んだ（撮り直しはまだ始まっていない）
            if (read) w.row.prs[0].head = w.head;
            if (fixing) w.state.running.set(7, { phase: 'resolve-conflict' });
            const { body } = await w.check();
            const at = `${name}・板が${read ? '読んだあと' : '読む前'}: ${body.message}`;
            assert.strictEqual(body.code, 'version-changed', at);
            assert.match(body.message, /（bbbbbbb → ccccccc）/, at);
            assert.match(body.message, words, at);
        }
    }
});

test('行の版だけが古いときの文は、行の版から書く。もう一度押すと開く', async () => {
    const w = world();
    await w.approve();
    w.head = V('d');
    w.diff['b>d'] = own('docs/a.md');
    w.row.prs[0].head = V('c');
    // いまの版は、もう AI が確かめてある（撮った版は前のまま）
    w.state.screenShoots = new Map([[9, sha('d')]]);
    const r = await w.check();
    assert.strictEqual(r.body.message, '版が変わりました（ccccccc → ddddddd）。行を新しくしました。もう一度押すと開きます。');
    assert.strictEqual((await w.check()).status, 200);
});

/** 行の版だけが古い「認める」。いまの版 d は、もう AI が確かめてある */
const oldRow = async () => {
    const w = world();
    await w.approve();
    w.head = V('d');
    w.diff['b>d'] = own('docs/a.md');
    w.row.prs[0].head = V('c');
    w.state.screenShoots = new Map([[9, sha('d')]]);
    return w;
};

test('行の版だけが古いときに［まだ出さない］を送ると、もう一度押すと届くと書く。開くとは書かない（#6214）', async () => {
    const w = await oldRow();
    const r = await w.notYet('まだ');
    assert.strictEqual(r.body.code, 'version-changed');
    assert.strictEqual(r.body.message, '送りませんでした。版が変わりました（ccccccc → ddddddd）。行を新しくしました。もう一度押すと、AI に届きます。書いた理由は残っています。');
    assert.strictEqual((await w.notYet('まだ')).status, 200);
});

test('自動の確かめは、行の版だけが古いなら、行を新しくして続ける。画面を開いて待つだけで押せる（#6214）', async () => {
    const w = await oldRow();
    const r = await w.auto();
    assert.deepStrictEqual([r.status, r.body.version], [200, sha('d')], JSON.stringify(r.body));
    assert.strictEqual(w.row.prs[0].head, V('d'));

    // 見る点に関わる版では、自動でも開けるようにしない
    const x = world();
    await x.approve();
    x.head = V('c');
    x.diff['b>c'] = own(B);
    assert.deepStrictEqual([(await x.auto()).body.code, key(x)], ['version-changed', 'shooting']);
});

test('自動の印は、daemon の口（merge-check の auto=1）から届く（#6214）', async () => {
    const ask = async (query) => {
        const w = await oldRow();
        const req = Readable.from([Buffer.from('{}')]);
        req.method = 'POST';
        return new Promise((done) => {
            let code;
            handleReleaseCheckHttp(req, { writeHead: (c) => { code = c; }, end: () => done(code) }, new URL(`http://x/release-check/merge-check?issue=7${query}`), { ...w.ctx, deps: w.deps });
        });
    };
    assert.deepStrictEqual([await ask('&auto=1'), await ask('')], [200, 409]);
});

test('自動の確かめが、作業机の行で押した確かめと重なっても、「もう一度押すと」で止まらない（#6214）', async () => {
    const w = await oldRow();
    const [pressed, auto] = await Promise.all([w.check(), w.auto()]);
    assert.match(pressed.body.message, /もう一度押すと開きます/);
    assert.strictEqual(auto.status, 200, JSON.stringify(auto.body));
});

test('一時停止中に、板が見る点に関わる版を読んだあと: 答え直しになる訳を書く。答えていなければ、いまの文のまま（#6214）', async () => {
    const why = '版が変わりました（bbbbbbb → ccccccc）。R2 に関わるので、もう一度見てもらいます。';
    const w = world();
    await w.approve();
    w.state.paused = true;
    w.head = V('c');
    w.diff['b>c'] = own(B);
    await w.board();
    assert.strictEqual(key(w), 'screen');
    assert.strictEqual((await w.check()).body.message, why);
    assert.strictEqual((await w.notYet('まだ')).body.message, `送りませんでした。${why}書いた理由は残っています。`);
    assert.strictEqual(w.labels.length, 1, '何も始めない');

    // 確かめているあいだに、板が新しい版を読んだ
    const x = world();
    await x.approve();
    x.head = V('c');
    x.diff['b>c'] = own(B);
    const meta = x.deps.getIssueMeta;
    x.deps.getIssueMeta = async (...a) => { await x.board(); return meta(...a); };
    assert.strictEqual((await x.check()).body.message, why);

    const none = 'まだ、画面の確認に答えていません。';
    const y = world();
    await y.board();
    assert.strictEqual((await y.check()).body.message, none);
    y.head = V('c');
    y.diff['b>c'] = own(B);
    await y.board();
    assert.strictEqual((await y.check()).body.message, none, '答える前に版が変わった');
    // ［気になる］を直したあとの、もう一度見る番。その回には、まだ答えていない
    const z = world();
    await z.board();
    await z.send({ R1: ok, R2: ng('あ') });
    z.diff['b>c'] = own(B);
    z.reply(1, { id: 'R2', kind: 'fix', pr: 9, text: '直した' });
    await z.back({ to: 'c', byte: 2 });
    assert.strictEqual((await z.check()).body.message, none);
});

test('待っているあいだに版が変わった: 関わる点があれば確認に戻り、関わらなくても AI が 1 回だけ確かめる', async () => {
    const w = world();
    await w.approve();
    w.head = V('c');
    w.diff['b>c'] = { own: [], develop: ['packages/scratch-gui/src/z.jsx'] };
    await w.board(); await watchScreens(w.ctx, w.deps);
    assert.deepStrictEqual([key(w), w.labels], ['shooting', []]);
    // 撮り直しても、新しい絵が置かれなかったとき（撮った版が前のまま）
    w.labels = ['🙋 HITL'];
    w.row = { ...w.row, status: 'DoD', aiStatus: null };
    await w.board(); await watchScreens(w.ctx, w.deps);
    assert.deepStrictEqual([key(w), w.intents.length], ['approve', 1], '同じ版で、くり返さない');
    assert.strictEqual((await w.check()).status, 200);

    const x = world();
    await x.approve();
    x.head = V('c');
    x.diff['b>c'] = own(B);
    await x.board(); await watchScreens(x.ctx, x.deps);
    const row = await x.back({ byte: 2 });
    assert.match(humanAction(row, {}).state, /R2 を、もう一度見て答える/);
});

test('Approve だけ: 「認める」のまま、もう一度開ける', async () => {
    const w = world();
    await w.approve();
    w.facts = { reviewDecision: 'APPROVED' };
    assert.strictEqual((await w.check()).status, 200);
    assert.strictEqual(humanAction(await w.board(), {}).act, 'merge-epic');
});

test('GitHub を読めないとき: 開かずに断り、行は残る。マージ・閉じたと分かれば、その番にする', async () => {
    const w = world();
    await w.approve();
    w.down = true;
    const r = await w.check();
    assert.deepStrictEqual([r.status, key(w)], [502, 'approve']);
    assert.strictEqual(humanAction(await w.board(), {}).act, 'merge-epic');
    const d = await w.page();
    assert.ok(d.monitor.approve, '画面は開ける');
    w.down = false;
    w.merged = true;
    assert.deepStrictEqual([(await w.check()).body.turn.key, (await w.notYet('あ')).body.turn.key], ['waiting', 'waiting']);
    w.merged = false; w.closed = true;
    assert.strictEqual((await w.check()).body.turn.key, 'closed');
});

test('［まだ出さない］: 理由が PR に届いて AI の番になる。返事が付いて「認める」に戻る', async () => {
    const w = world();
    await w.approve();
    assert.strictEqual((await w.notYet('  ')).body.code, 'incomplete');
    draftOnce(w.ctx, { issue: 7, round: 2, results: {}, notYet: '名前を <!-- x --> 短くしたい' });
    assert.strictEqual((await w.page()).monitor.approve.reason, '名前を <!-- x --> 短くしたい', '書きかけが残る');
    const r = await w.notYet('名前を <!-- x --> 短くしたい');
    assert.deepStrictEqual([r.status, r.body.turn.key, w.postedTo, w.labels, w.ticks], [200, 'fixing', 9, [], 1], JSON.stringify(r.body));
    assert.strictEqual(draftOf(w.state, 7), null);
    assert.strictEqual(phaseForItem({ ...w.row, hitl: false, hitlLabel: false }, { issueLabels: [], prLabels: [] }), 'address-review');
    assert.deepStrictEqual(screenTasks(w.comments).notYet, { round: 2, n: 1, reason: '名前を <!-- x --> 短くしたい' });
    assert.ok(!w.comments[w.comments.length - 1].body.includes('<!-- x -->'), '公開のコメントに、目印の形を残さない');
    assert.strictEqual((await w.notYet('もう一度')).status, 409, 'AI の番には送れない');
    await plan(w, 1, '短い案: 「ためす」');
    assert.strictEqual(screenTasks(w.comments).notYet, undefined, '返事が済んだら、仕事に出さない');
    await w.back({});
    const d = await w.page();
    assert.deepStrictEqual([d.monitor.turn.key, d.monitor.approve.asks.map((x) => [x.reason, x.plan.text])], ['approve', [['名前を <!-- x --> 短くしたい', '短い案: 「ためす」']]]);
    // 2 回目は、別のコメントになる
    await w.notYet('それでもまだ');
    assert.strictEqual(screenTasks(w.comments).notYet.n, 2);
});

test('［まだ出さない］で AI が直した: 返事は、直したあとの版でも読める。関わる点はもう一度見る', async () => {
    const w = world();
    await w.approve();
    await w.notYet('色を濃く');
    w.head = V('c');
    w.diff['b>c'] = own('docs/a.md');
    assert.ok((await plan(w, 1, '説明を足した')).ok, '版が進んでいても書ける');
    await w.back({});
    assert.strictEqual((await w.page()).monitor.approve.asks[0].plan.text, '説明を足した');
    w.head = V('d');
    w.diff['b>d'] = own('docs/a.md');
    await w.back({});
    const d = await w.page();
    assert.deepStrictEqual([d.monitor.approve.asks, d.monitor.approve.dropped], [[], true], '版が変わった案は消す');
    w.head = V('e');
    w.diff['b>e'] = own(A);
    assert.match(humanAction(await w.back({ byte: 3 }), {}).state, /R1/);
});

test('［まだ出さない］に返事が無いまま、関わらない版に変わった: 「認める」に理由が残り、案を消したとは言わない（#6213）', async () => {
    const w = world();
    const next = async (v) => { w.head = V(v); w.diff[`b>${v}`] = own('docs/a.md'); await w.back({}); const { turn, approve, lastAsk } = (await w.page()).monitor; return [turn.key, approve.asks.map((x) => [x.n, x.reason, x.plan && x.plan.text]), approve.dropped, lastAsk]; };
    await w.approve();
    await w.notYet('名前を短く');
    assert.deepStrictEqual(await next('c'), ['approve', [[1, '名前を短く', null]], false, null]);
    assert.strictEqual(screenTasks(w.comments).notYet.n, 1, 'AI の仕事にも残っている');
    // 返事が付いてから版が変わったら、いままでどおり消す
    await plan(w, 1, '短くした');
    assert.deepStrictEqual(await next('d'), ['approve', [], true, null]);
    // 2 回めだけ返事が無い: 最後の 1 組だけ。1 回めの返事と組み違えない
    await w.notYet('色も薄く', sha('d'));
    assert.deepStrictEqual(await next('e'), ['approve', [[2, '色も薄く', null]], false, null]);
    // 1 回めの返事を、あとの版で書き直した: 返事の無い最後の理由が隠れない
    await plan(w, 1, '短くした（書き直し）');
    assert.deepStrictEqual((await w.page()).monitor.approve.asks.map((x) => x.n), [2]);
});

test('［まだ出さない］の直しで点がもう一度開いたら、その画面と次の「認める」に、理由と返事が 1 組で出る', async () => {
    const pair = (d) => d.monitor.lastAsk && [d.monitor.lastAsk.reason, d.monitor.lastAsk.plan && d.monitor.lastAsk.plan.text, d.monitor.lastAsk.version];
    const w = world();
    await w.approve();
    assert.strictEqual((await w.page()).monitor.lastAsk, null, '書いていなければ出さない');
    // 1 回目は返事だけ。「認める」に並ぶので、重ねて出さない
    await w.notYet('来週に出したい');
    assert.deepStrictEqual(pair(await w.page()), ['来週に出したい', null, null], 'AI が読んでいるあいだも、理由を読める');
    await plan(w, 1, '来週まで待つ');
    await w.back({});
    let d = await w.page();
    assert.deepStrictEqual([d.monitor.approve.asks.map((x) => [x.reason, x.plan.text]), d.monitor.lastAsk], [[['来週に出したい', '来週まで待つ']], null]);
    // 2 回目は、点に関わる直し。出すのは最後の理由と、その返事
    await w.notYet('「かかった時間」を「時間」にして');
    w.head = V('c');
    w.diff['b>c'] = own(A);
    await plan(w, 2, '「時間」にした');
    await w.back({ byte: 2 });
    d = await w.page();
    const want = ['「かかった時間」を「時間」にして', '「時間」にした', sha('c')];
    assert.deepStrictEqual([d.monitor.turn.open, d.monitor.approve, pair(d)], [true, null, want]);
    // もう一度［よい］にして「認める」へ
    assert.strictEqual((await w.send({ R1: ok })).body.turn.key, 'approve');
    await w.board();
    d = await w.page();
    assert.deepStrictEqual([d.monitor.turn.key, d.monitor.approve.asks, d.monitor.approve.dropped, pair(d)], ['approve', [], false, want]);
    // 次の回でまた書いたら、そちらだけになる
    await w.notYet('やっぱりまだ', sha('c'), d.round);
    await plan(w, 1, '待つ', d.round);
    await w.back({});
    d = await w.page();
    assert.deepStrictEqual([d.monitor.approve.asks.map((x) => [x.reason, x.plan.text]), d.monitor.lastAsk], [[['やっぱりまだ', '待つ']], null]);
});

test('返事が無いまま点がもう一度開いた: 画面に答え直すまでは返事を待ち、答え直したら取り下げとみなす。理由は残る', async () => {
    const w = world();
    await w.approve();
    await w.notYet('名前を短く');
    w.head = V('c');
    w.diff['b>c'] = own(A);
    await w.back({ byte: 2 });
    const last = async () => { const { lastAsk } = (await w.page()).monitor; return [lastAsk.reason, lastAsk.plan, lastAsk.waits]; };
    assert.deepStrictEqual([await last(), Boolean(screenTasks(w.comments).notYet)], [['名前を短く', null, true], true]);
    await w.send({ R1: ok });
    await w.board();
    assert.deepStrictEqual([key(w), await last(), Boolean(screenTasks(w.comments).notYet)], ['approve', ['名前を短く', null, false], false]);
});

test('［まだ出さない］を理由なしで送ったときの断りと、PR に残す文は、小さな PR の言葉で書く', async () => {
    const w = world();
    await w.approve();
    const r = await w.notYet('  ');
    assert.strictEqual(r.body.message, '理由を書いてください。AI が読んで、直すか、代わりの案を返します。');
    await w.notYet('名前を短く');
    assert.match(w.comments[w.comments.length - 1].body, /AI が読んで、直すか、代わりの案を返します。/);
});

test('［まだ出さない］: 途中で失敗したら続きから送る。前の版・読めないときは断り、言葉を残す', async () => {
    const w = world();
    await w.approve();
    draftOnce(w.ctx, { issue: 7, round: 2, results: {}, notYet: 'まだ' });
    w.failGate = true;
    assert.strictEqual((await w.notYet('まだ')).status, 502);
    w.failGate = false;
    const n = w.comments.length;
    assert.deepStrictEqual([(await w.notYet('まだ')).status, w.comments.length], [200, n], '二重には書かない');

    const x = world();
    await x.approve();
    draftOnce(x.ctx, { issue: 7, round: 2, results: {}, notYet: 'まだ' });
    x.down = true;
    assert.strictEqual((await x.notYet('まだ')).status, 502);
    x.down = false;
    assert.strictEqual((await x.notYet('まだ', 'fffffff')).body.code, 'version-changed');
    x.failPost = true;
    assert.strictEqual((await x.notYet('まだ')).status, 502);
    assert.deepStrictEqual([draftOf(x.state, 7).notYet, x.labels.length], ['まだ', 1]);
});

test('［まだ出さない］の理由に返事が付く前にマージしたら、新しい Issue にする', async () => {
    const w = world();
    await w.approve();
    await w.notYet('名前を短く');
    w.merged = true; w.mergedAt = new Date(w.clock + 5000).toISOString();
    await w.board();
    assert.strictEqual(await keepWords(w.ctx, w.row, w.deps), null);
    assert.match(w.issues[0].body, /名前を短く/);
    const x = world();
    await x.approve();
    await x.notYet('名前を短く');
    await plan(x, 1, 'しました');
    x.merged = true; x.mergedAt = new Date(x.clock + 5000).toISOString();
    await x.board();
    await keepWords(x.ctx, x.row, x.deps);
    assert.deepStrictEqual(x.issues, []);
    assert.notStrictEqual(x.state.screenUnseen && x.state.screenUnseen.has(7), true, '見て答えたもの');
});

test('ほかの人の書いた理由・案の目印は信じない', async () => {
    const w = world();
    await w.approve();
    await w.notYet('あ');
    const ask = w.comments[w.comments.length - 1];
    const y = [...w.comments.slice(0, -1), { ...ask, user: { login: 'x', type: 'User' } }];
    assert.strictEqual(screenTasks(y).notYet, undefined);
    assert.strictEqual(BOT.type, 'Bot');
});

/** 閉じた Issue を「済み」に載せる */
async function finish(w, files) {
    w.merged = true; w.mergedAt = new Date(w.clock).toISOString();
    await w.board();
    await keepWords(w.ctx, w.row, w.deps);
    w.state.finished = { items: {}, checked: {}, counted: {}, first: false };
    w.state.itemsCache = { at: w.clock, items: [{ ...w.row, status: 'Close', assignees: ['me'], closedAt: new Date(w.clock).toISOString() }] };
    const site = (f) => f.startsWith('packages/');
    await trackFinished({ ...w.cfg, assignee: 'me' }, w.state, () => {}, { env: w.ctx.env, token: 't', getBoardEnrichment: async () => ({ 7: { prs: [{ number: 9, state: 'MERGED', base: 'develop' }], parent: null } }),
        listHeadPrs: async () => [], getMergedPr: async () => ({ sha: 'aaa', mergedAt: w.clock, changedFiles: files.length }), listPrFiles: async () => files,
        listDeployRuns: async () => [], listRunJobs: async () => [], isCommitIn: async () => true, siteFileTest: async () => site });
    return publicFinished(w.state.finished)[0];
}

test('見ないままマージしたものは、本番待ちで「見ないまま出す」と出る。答えたもの・画面の無いものには付かない', async () => {
    const w = world();
    await w.board();
    const f = await finish(w, [A]);
    assert.strictEqual(f.unseen, true);
    assert.match(finishedView(f, '2027-01-02').now, /本番へ出るのを待っています.*見ないまま出す/);
    const desk = { next: null, after: [], handed: [], notYet: [], design: [], start: [], idle: [] };
    assert.match(smallModel({ board: { items: [], finished: [f] }, desk, query: '', today: '2027-01-02' }).rows[0].now, /見ないまま出す/);
    assert.match(answerTurn(null, { finished: f }).note, /見ないまま出す/);
    const x = world();
    await x.approve();
    const seen = await finish(x, [A]);
    assert.ok(!seen.unseen);
    assert.doesNotMatch(finishedView(seen, '2027-01-02').now, /見ないまま/);
    const y = world();
    y.sort = { ...y.sort, kind: 'ai' }; y.saveSort();
    await y.board();
    assert.ok(!(await finish(y, [A])).unseen);
});

test('本番へ出ないものは、マージするとすぐ「済み」になる', async () => {
    const w = world();
    await w.approve();
    const f = await finish(w, ['docs/a.md']);
    assert.ok(f.doneAt);
    assert.match(finishedView({ ...f, doneAt: Date.now(), seenOn: null }, '2027-01-02').now, /本番へは出ない変更/);
    assert.ok(applyDeploys);
});

test('CI の直し: 落ちた CI のまとめを渡し、直した commit を push する。直せなければ元に戻して PR に理由を書く', async () => {
    const go = async (result, moved = true, dirty = '') => {
        const calls = []; const posted = []; let head = 'aaa';
        const state = { running: new Map() };
        const done = await runCiFix({ issue: 7, pr: 9 }, { repo: 'o/r', now: () => 1 }, state, () => {}, {
            ensureWorktree: async () => '/w', botGitBin: 'bot-git', readToken: async () => 'r', botToken: async () => 'b', deliverCiFailures: async () => '/w/ci.md',
            execFileP: async (bin, args) => { calls.push([bin, ...args].join(' ')); return { stdout: args[0] === 'status' ? dirty : args.includes('--abbrev-ref') ? 'topic/x' : args[0] === 'rev-parse' ? head : '' }; },
            runConflictResolver: async (p) => { assert.deepStrictEqual([p.ciFix, p.pr, state.running.get(7).phase], [{ pr: 9, file: '/w/ci.md' }, null, 'resolve-conflict']); if (moved) head = 'bbb'; return result; },
            postIssueComment: async (repo, n, body) => { posted.push([n, body]); },
        });
        assert.strictEqual(state.running.size, 0);
        return { done, calls, posted, pushed: calls.includes('bot-git push origin HEAD') };
    };
    let r = await go({ ok: true, summary: 's' });
    assert.deepStrictEqual([r.done, r.pushed, r.posted.length], [true, true, 0]);
    r = await go({ ok: true, summary: '流し直した' }, false);
    assert.deepStrictEqual([r.done, r.pushed], [true, false]);
    r = await go({ ok: false, reason: '仕様の判断が要る' });
    assert.deepStrictEqual([r.done, r.pushed, r.calls.includes('git reset --hard aaa'), r.posted[0][0]], [false, false, true, 9]);
    assert.match(r.posted[0][1], /仕様の判断が要る/);
    r = await go({ ok: true }, true, ' M a.js');
    assert.deepStrictEqual([r.done, r.calls.some((c) => c.includes('reset'))], [false, false], '直しかけの変更を消さない');
});

test('CI の直しは 1 つの PR で 2 回まで', async () => {
    const w = world();
    await w.approve();
    for (const c of ['c', 'd', 'e']) {
        w.facts = { statusCheckRollup: CI('COMPLETED', 'FAILURE') };
        await w.check();
        await new Promise((res) => { setImmediate(res); });
        w.head = V(c);
        w.diff[`b>${c}`] = own('docs/a.md');
        await w.back({});
    }
    w.facts = { statusCheckRollup: CI('COMPLETED', 'FAILURE') };
    assert.match((await w.check()).body.message, /直せませんでした/);
    assert.strictEqual(w.fixes.length, 2);
});

test('本物のつなぎ: daemon の口から、コンフリクトは resolve-conflict、CI は ci-fix に渡る', async () => {
    const item = { issue: 7, labels: [] };
    const state = { board: { items: [item] }, history: [], running: new Map() };
    const cfg = { now: () => 5 };
    const got = [];
    const dispatch = async (x) => { got.push([x.phase, x.pr]); state.history.unshift({ issue: 7, phase: 'resolve-conflict', startedAt: 5, outcome: got.length === 1 ? 'done' : 'hitl' }); };
    assert.strictEqual(await fixScreenPr({ issue: 7, pr: 9, kind: 'conflict' }, cfg, state, () => {}, { dispatch }), true);
    state.history = [];
    assert.strictEqual(await fixScreenPr({ issue: 7, pr: 9, kind: 'conflict' }, cfg, state, () => {}, { dispatch }), false);
    const deps = { checkOutsideText: async () => 'ok', runCiFix: async (t) => { got.push(t); return true; } };
    assert.strictEqual(await fixScreenPr({ issue: 7, pr: 9, kind: 'ci' }, cfg, state, () => {}, deps), true);
    assert.deepStrictEqual(got.pop(), { issue: 7, pr: 9 });
    assert.strictEqual(await fixScreenPr({ issue: 7, pr: 9, kind: 'ci' }, cfg, state, () => {}, { ...deps, checkOutsideText: async () => 'block' }), false, '外の人の文があれば始めない');
});

test('直しは、コンテナの上限と空きメモリに空きがあるときだけ始める。断られた回は数えず、あとで始める', async () => {
    const w = world();
    await w.approve();
    let room = false;
    w.ctx.canFix = () => room;
    w.facts = { mergeable: 'CONFLICTING' };
    await w.board();
    await watchScreens(w.ctx, w.deps);
    assert.match((await w.check()).body.message, /直って CI が通ると/);
    assert.deepStrictEqual(w.fixes, [], '空きが無い');
    room = true;
    await watchScreens(w.ctx, w.deps);
    await new Promise((res) => { setImmediate(res); });
    assert.deepStrictEqual(w.fixes, [['conflict', 9]]);
});

test('daemon の口は、コンフリクトの解消の上限（conflictCapacity）を通す。使わないうちは、待ちの印に触らない', () => {
    const state = { conflictWait: { screen: true }, running: new Map(), paused: false };
    const ctx = delegateHttpContext({ now: () => 1, limits: {} }, state, () => {});
    assert.strictEqual(typeof ctx.canFix, 'function');
    assert.strictEqual(state.conflictWait.screen, true);
});

test('CI の直し: 会話の書き手を確かめる前から、作業中として押さえる。ほかの worker が動いていれば重ねない', async () => {
    const state = { board: { items: [{ issue: 7, labels: [] }] }, running: new Map(), history: [] };
    const cfg = { now: () => 5, repo: 'o/r' };
    let during = null;
    const deps = { checkOutsideText: async () => { during = state.running.has(7); return 'unavailable'; } };
    assert.strictEqual(await fixScreenPr({ issue: 7, pr: 9, kind: 'ci' }, cfg, state, () => {}, deps), null, '確かめられないだけなら、直せなかったことにしない');
    assert.deepStrictEqual([during, state.running.size], [true, 0]);
    const other = { phase: 'address-review' };
    state.running.set(7, other);
    during = null;
    assert.strictEqual(await fixScreenPr({ issue: 7, pr: 9, kind: 'ci' }, cfg, state, () => {}, deps), null);
    assert.deepStrictEqual([during, state.running.get(7)], [null, other]);
});

test('始められなかった直しは、失敗にも回数にも数えない', async () => {
    const w = world();
    await w.approve();
    w.facts = { statusCheckRollup: CI('COMPLETED', 'FAILURE') };
    for (let i = 0; i < 4; i++) {
        w.fixing = Promise.resolve(null);
        await w.check();
        await new Promise((res) => { setImmediate(res); });
    }
    assert.strictEqual(w.fixes.length, 4);
    assert.strictEqual(humanAction(await w.board(), {}).why, 'CI が落ちています。AI が直します');
});

test('［まだ出さない］の返事がマージより後なら、直しは入っていないので、理由を新しい Issue に残す', async () => {
    const w = world();
    await w.approve();
    await w.notYet('名前を短く');
    w.merged = true; w.mergedAt = new Date(w.clock + 500).toISOString();
    await plan(w, 1, '短くしました');
    await w.board();
    await keepWords(w.ctx, w.row, w.deps);
    assert.strictEqual(w.issues.length, 1);
    assert.match(w.issues[0].body, /名前を短く/);
});

test('AI がコンフリクトを解消しているあいだに版が変わっていたら、答えを受けずに待ってもらう（撮る段へ移すのは、終わってから）', async () => {
    const w = world();
    await w.board();
    const page = await w.page();
    w.state.running.set(7, { phase: 'resolve-conflict' });
    w.head = V('c');
    w.diff['b>c'] = own(A);
    const r = await w.send({ R1: ok, R2: ok }, '', { page });
    assert.strictEqual(r.body.code, 'version-changed', JSON.stringify(r.body));
    assert.match(r.body.message, /終わるまで待って/);
    assert.deepStrictEqual([w.intents, w.labels], [[], ['🙋 HITL']]);
});

test('解消しているあいだに人間が 🙋 を外す答えを送ったら、解消できなくても 🙋 を付け直さない', async () => {
    const go = async (answer) => {
        const row = { issue: 7, itemId: 'x', kind: 'Issue', status: 'DoD', aiStatus: null, hitl: true, labels: [], prs: [{ number: 9, state: 'OPEN', mergeable: 'CONFLICTING' }] };
        const state = { board: { items: [row] }, itemsCache: { items: [{ ...row, hitlLabel: true }] }, running: new Map(), history: [] };
        const faces = [];
        await dispatchResolveConflict({ issue: 7, pr: 9 }, { now: () => 1, repo: 'o/r', fields: {} }, state, () => {}, {
            checkOutsideText: async () => 'ok', getDirectives: async () => ({ base: null, fetched: true }), resolveDispatchBase: async () => 'develop', ensureWorktree: async () => '/w',
            followBaseBranch: async () => ({ status: 'conflict', baseRef: 'origin/develop', files: ['a.js'] }), setField: async () => {}, postIssueComment: async () => {},
            readToken: async () => 'r', botToken: async () => 'b', syncFaces: async (x) => { faces.push(x.hitlLabel); }, stopLeftovers: () => {},
            runConflictResolver: async () => { if (answer) state.board.items[0].hitl = false; return { ok: false, reason: '分からない' }; },
        });
        return faces;
    };
    assert.deepStrictEqual([await go(false), await go(true)], [[true], []]);
});

test('GitHub がコンフリクトを計算し直しているあいだも、直している理由を取りちがえない', async () => {
    const w = world();
    await w.approve();
    w.facts = { mergeable: 'CONFLICTING' };
    w.fixing = new Promise(() => {});
    await w.board();
    await watchScreens(w.ctx, w.deps);
    w.facts = { mergeable: 'UNKNOWN' };
    assert.strictEqual(humanAction(await w.board(), {}).why, 'develop とぶつかっています。AI が直しています');
});
