'use strict';
/** iPhone の番の一覧が、Mac の作業机と同じ件数・同じ並びになること（#6296・J3・J5・J6）。本物の daemon の口と、中継の選び方を通して比べる。 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startHttp } = require('../src/daemon');
const { shapeReply } = require('../phone-gate/allow');
const { phoneTurns } = require('../phone-gate/turns');
const { deskModel } = require('../src/monitor-desk');
const { inboxModel } = require('../src/monitor-inbox');
const { humanAction, forYouModel } = require('../src/human-action');
const K = require('./helpers/turn-kinds');

const NOW = Date.parse('2027-01-02T03:00:00Z');
const today = '2027-01-02';

/** 本物の daemon に聞き、Mac の作業机（monitor-desk-view.js の renderInbox と同じ組み立て）と iPhone の一覧を作る */
async function look(t, kinds) {
    const state = K.daemonState(kinds, NOW);
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'same-turns-'));
    const cfg = { port: 0, host: '127.0.0.1', now: () => NOW, concurrency: 1, httpToken: 'z'.repeat(64), repo: 'o/r', repoRoot, settings: {} };
    const server = startHttp(cfg, state, () => {});
    t.after(() => { server.closeAllConnections(); server.close(); });
    if (!server.listening) await new Promise((ok) => server.once('listening', ok));
    const get = async (p) => (await fetch(`http://127.0.0.1:${server.address().port}${p}`)).text();
    const text = await get('/board');
    const board = JSON.parse(text);
    const [tasks, { talks }] = [JSON.parse(await get('/tasks')), JSON.parse(await get('/talks?live=1'))];
    const model = (b) => deskModel({ board: b, inbox: inboxModel(b, null), forYou: forYouModel(b, { now: NOW }), blocked: kinds.blocked || [], tasks, talks, today, aside: b.aside });
    const shaped = shapeReply('GET /board', { status: 200, type: 'application/json', body: Buffer.from(text) }).data;
    return { board, model, mac: model(board), shaped, phone: phoneTurns(shaped, { today, now: NOW }) };
}
const macRows = (m) => [m.next, ...m.after].filter(Boolean);

test('全部の種類の番で、Mac の作業机・タブと iPhone の件数・並びが同じ', async (t) => {
    const { mac, phone } = await look(t, K.allKinds(NOW));
    assert.equal(phone.count, mac.total);
    assert.equal(phone.rows.length, mac.total, '数と行が合う');
    assert.deepEqual(phone.rows.slice(0, macRows(mac).length).map((r) => r.issue), macRows(mac).map((r) => r.issue));
    assert.deepEqual(phone.rows.filter((r) => /^話 /.test(r.name)).map((r) => r.name), macRows(mac).filter((r) => r.type === 'talk').map((r) => r.title));
    for (const r of phone.rows) assert.ok(r.title && r.sub && r.label && !/undefined|null/.test(r.title + r.sub + r.name), JSON.stringify(r));
});

test('作業机の行の種類が増えたら、見本の板にも足すまで落ちる', async (t) => {
    const source = fs.readFileSync(path.join(__dirname, '../src/monitor-desk.js'), 'utf8');
    const types = [...new Set([...source.matchAll(/rows\.push\((?:make\('([a-z]+)'|(wait)\()/g)].map((m) => m[1] || m[2]))].sort();
    assert.ok(types.length >= 7, types.join());
    const { mac } = await look(t, K.allKinds(NOW));
    // 学びは手元のファイルから数えるので、phone-turns.test.js で見る
    assert.deepEqual([...new Set(macRows(mac).map((r) => r.type).concat('learn'))].sort(), types);
});

test('作業机が番を決めるのに読む item の項目は、全部 iPhone に渡っている', async (t) => {
    const { board, model } = await look(t, K.allKinds(NOW));
    const read = new Set();
    // 丸ごと写す（Object.assign）ときは、1 つずつ getOwnPropertyDescriptor → get と読む。使ったことにしない
    const spy = (it) => {
        let copied = null;
        return new Proxy(it, {
            getOwnPropertyDescriptor: (o, k) => { copied = k; return Object.getOwnPropertyDescriptor(o, k); },
            get: (o, k) => { if (typeof k === 'string' && k !== copied) read.add(k); copied = null; return o[k]; },
        });
    };
    model({ ...board, items: board.items.map(spy) });
    for (const it of board.items) humanAction(spy(it), {}); // 写しのほうを読む所も見る
    assert.ok(read.has('design') && read.has('screenSort') && read.has('shotStale'));
    const all = Object.fromEntries([...read].map((k) => [k, {}]));
    const kept = shapeReply('GET /board', { status: 200, type: 'application/json', body: Buffer.from(JSON.stringify({ items: [all] })) }).data.items[0];
    // delegate は humanWait で渡る
    assert.deepEqual([...read].filter((k) => !(k in kept)), ['delegate']);
});

test('話だけ・設計だけ・定期タスクの最後だけ・小さな PR だけが残っても、iPhone に出る。できないものは「Mac でします」と、Mac で押すものを出す', async (t) => {
    const only = async (kinds) => { const { mac, phone } = await look(t, kinds); assert.equal(phone.count, mac.total); return phone.rows; };
    const talks = await only({ talks: Object.values(K.talkKinds(NOW)) });
    assert.deepEqual(talks.map((r) => [r.name, r.go, r.talk, r.title, r.sub]).sort(), [
        ['話 t-ask', 'talk', 't-ask', '話したことについて、AI が聞いています', '答えると、AI がもう一度読みます'],
        ['話 t-host', 'mac', 't-host', 'ホストの Claude に渡す文があります', 'Mac のモニターで［貼る文を見る］を押します'],
        ['話 t-late', 'talk', 't-late', '話したことの返事が、AI から来ていません', 'もう一度頼むか、種類を自分で選べます'],
        ['話 t-made', 'talk', 't-made', '#77 はできましたが、途中で止まっています', '開いて［続きをする］を押すと、並びに入ります'],
        ['話 t-read', 'talk', 't-read', '話したことを決める番です', '中を見て、作るかを決めます'],
        ['話 t-task', 'mac', 't-task', '定期タスクを作る番です', 'Mac のモニターで［中を見て答える］を押します'],
    ]);
    const designs = await only(K.designKinds());
    assert.deepEqual(designs.map((r) => [r.issue, r.go, r.title, r.sub]), [
        [21, 'design', '設計の番が来ています', '相談のページを読んで答えると、AI が続きを始めます'],
        [22, 'mac', '設計が止まっています', 'Mac のモニターで［もう一度頼む］を押します'],
        [23, 'mac', '設計の番が来ています', 'Mac のモニターで［様子を見る］を押します'],
    ]);
    assert.deepEqual((await only(K.aheadKinds())).map((r) => [r.issue, r.go, r.title, r.sub]), [[24, 'mac', '設計の案ができています', 'Mac のモニターで［設計を頼む］を押します']]);
    const lasts = await only({ items: [K.taskItem(41), K.taskItem(42)], facts: K.lastFacts() });
    assert.deepEqual(lasts.map((r) => [r.issue, r.go, r.title]), [[41, 'mac', '人間の作業があります'], [42, 'mac', 'ホストに渡すものがあります']]);
    for (const r of lasts) assert.match(r.sub, /^Mac のモニターで［用意できたものを見る］を押します。.*数を送る/);
});

test('小さな PR は Mac と同じ言葉で「Mac でします」。確かめる前の PR を、マージ待ちと言わない', async (t) => {
    const { mac, phone } = await look(t, { items: K.smallItems() });
    const at = (n) => phone.rows.find((r) => r.issue === n);
    const macAt = (n) => macRows(mac).find((r) => r.issue === n);
    for (const n of [31, 32, 33, 34]) {
        assert.deepEqual([at(n).go, at(n).title, at(n).look, at(n).url], ['mac', macAt(n).button, false, null], `${n}`);
        assert.ok(!/マージを待っています/.test(at(n).title + at(n).sub), at(n).sub);
    }
    assert.equal(at(31).title, '画面を見る');
    assert.match(at(32).sub, /画面の確認はまだ/);
    for (const n of [31, 32, 33]) assert.equal(at(n).sub, macAt(n).now);
    assert.deepEqual([at(35).go, at(35).title], ['link', '確かめることがあります'], '撮るのが止まった番');
    assert.equal(at(36).title, 'マージを待っています', '画面が変わらない PR は、いままでどおり GitHub で');
});

test('画面の確認がまだの小さな PR でも、答えたあとに残った 🙋 は、いままでどおり iPhone から GitHub で外せる', async (t) => {
    const [, before] = K.smallItems();
    const { phone } = await look(t, { items: [{ ...before, hitlAnswered: { kind: 'comment', face: 'issue', url: `${before.url}#c` } }] });
    assert.deepEqual(phone.rows.map((r) => [r.go, r.url, r.title]), [['link', `https://github.com/smalruby/smalruby3-editor/issues/${before.issue}`, '返事を待っています']]);
    assert.match(phone.rows[0].sub, /GitHub で 🙋 を外す/);
});

test('小さな PR の様子のどれでも、iPhone に渡る板から作る行は、Mac の行と同じ用・同じボタン・同じ文', async (t) => {
    const [seen] = K.smallItems();
    const items = [];
    for (const status of ['DoD', 'Review']) for (const kind of ['human', 'ai']) for (const shot of ['bbbbbbb', 'ccccccc', null]) for (const check of [null, { state: 'ok' }, { state: 'sent' }, { state: 'x', again: ['点 1'] }]) for (const fix of [null, 'running', 'failed']) {
        const issue = 100 + items.length;
        items.push({ ...seen, issue, status, prs: [{ ...seen.prs[0], number: 1000 + issue, mergeable: fix ? 'CONFLICTING' : 'MERGEABLE' }], screenSort: { ...seen.screenSort, pr: 1000 + issue, kind, shot, check, fix, fixKind: fix && 'conflict' } });
    }
    const { model, mac, shaped } = await look(t, { items });
    const words = (m) => macRows(m).map((r) => [r.issue, r.w.act, r.button, r.now]);
    assert.equal(words(mac).length, items.length);
    assert.deepEqual(words(model(shaped)), words(mac));
});

test('話の中身・設計の案の中身・用意できたものの要約・手元の場所は、iPhone に渡さない', async (t) => {
    const [all, ahead] = [await look(t, K.allKinds(NOW)), await look(t, K.aheadKinds())];
    const text = JSON.stringify([all.shaped, ahead.shaped]);
    assert.ok(text.includes('話 t-ask'), '行に出す題は渡す');
    assert.ok(!text.includes(K.SECRET), text.slice(Math.max(0, text.indexOf(K.SECRET) - 200), text.indexOf(K.SECRET) + 20));
    assert.ok(!text.includes('/root/'));
});
