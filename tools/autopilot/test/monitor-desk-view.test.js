'use strict';
/**
 * monitor-desk-view.test.js — 作業机の描画（#6028）。ブラウザの代わりに、最小の document で renderInbox を動かす。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { MONITOR_HTML } = require('../src/monitor');
const { scriptOf, textBetween } = require('./helpers/page-script');
const { groupItemsByEpic } = require('../src/epic-summary');
const { flowModel } = require('../src/monitor-flow');
const { humanWaitRows } = require('../src/phases');

const script = scriptOf(MONITOR_HTML);
const EVIL = '<img src=x onerror=alert(1)>';
/** ページのスクリプトを、起動の所（イベント）の手前まで動かして、作業机の関数を取り出す */
function page({ store = {}, visible = true, blocked, fetch = async () => { throw new Error('offline'); } } = {}) {
    const els = {};
    const el = (id) => (els[id] = els[id] || { id, innerHTML: '', textContent: '', hidden: false, value: '', dataset: {}, style: {}, contains: () => false,
        classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, removeAttribute() {}, querySelectorAll: () => [], addEventListener() {}, focus() {}, scrollIntoView() {} });
    const toasts = [];
    const ctx = vm.createContext({
        crypto: { randomUUID: () => 'id' },
        console, Headers, URL, CSS: { escape: String }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, CustomEvent: class {},
        document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, activeElement: null,
            visibilityState: visible ? 'visible' : 'hidden', documentElement: el('html'), body: el('body') },
        localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
        navigator: {}, location: { hash: '', href: 'http://127.0.0.1/', origin: 'http://127.0.0.1' }, fetch,
    });
    ctx.window = ctx;
    ctx.__apBlocked = blocked;
    ctx.addEventListener = () => {};
    ctx.open = () => null;
    ctx.getComputedStyle = () => ({ getPropertyValue: () => '0' });
    ctx.matchMedia = () => ({ matches: true, addEventListener() {} });
    vm.runInContext(script.slice(0, script.indexOf('// ---- イベント ----'))
        + '\nthis.api = { render: (d) => { lastBoard = d; renderInbox(d); }, tasks: (t) => { lastTasks = t; }, learn: (l) => { lastLearn = l; },'
        + ' blocked: (b) => { deskBlocked = b; }, open: (n) => { openQuestion = n; }, offline: (x) => { deskOffline = x; }, find: findForYou, mergeCheck: (n) => checkMergeEpic(findForYou(n), null), setAside, settleAside,'
        + ' last: () => lastDesk, table: (d) => { lastBoard = d; for (const g of d.epicGroups) openGroups.add(g.key); renderInbox(d); renderBoard(d); } }; this.menu = []; openMenu = (a, entries) => { this.menu = entries; }; toast = (m) => { toasts.push(m); };', Object.assign(ctx, { toasts }));
    return { ...ctx.api, toasts, menu: (n) => { vm.runInContext(`openRowMenu(null, ${n})`, ctx); return ctx.menu; }, rows: () => el('rows').innerHTML, store, html: () => el('inbox-wait').innerHTML, head: () => el('inboxcount').innerHTML, note: () => el('desknote') };
}
const item = (issue, o = {}) => ({ issue, title: `題 ${issue}`, status: 'Sprint Backlog', kind: 'Issue', hitl: true, waitReason: 'go', labels: [], prs: [], ...o });
const board = (items, o = {}) => ({ updatedAt: new Date(2027, 0, 1, 10, 0).getTime(), items, running: [], monitorQuestions: [], ...o });

test('止まっている worker の知らせが作業机のスクリプトより先に来ていても、件数に入れて行を重ねない', () => {
    const p = page({ blocked: [{ key: 'a', issue: 1 }] });
    p.render(board([item(1), item(2)]));
    assert.match(p.head(), /いま動けるもの <b[^>]*>2<\/b>/);
    assert.ok(!p.html().includes('題 1'));
});

test('次の 1 件は 1 つだけで、題名・理由・ボタンを持つ。残りは「そのあと」', () => {
    const p = page();
    p.render(board([item(1, { priority: 'P1', title: EVIL }), item(2), item(3)]));
    assert.strictEqual(p.html().match(/data-testid="desk-next"/g).length, 1);
    assert.match(p.html(), /先にする理由:<\/b> P1。/);
    assert.match(p.html(), /そのあと · 2/);
    assert.match(p.html(), /小さなタスク/);
    assert.match(p.head(), /いま動けるもの <b[^>]*>3<\/b>/);
    assert.ok(!p.html().includes('<img'));
});

test('開くだけのボタンはすぐ開き、AI に頼むボタンは行の中で確かめる（D26）', () => {
    const p = page();
    p.render(board([item(1, { status: 'Review', waitReason: 'review', prs: [{ number: 9, state: 'OPEN' }] })]));
    assert.match(p.html(), /data-act="fy-do" data-issue="1" data-testid="inbox-action"[^>]*>PR を見る</);
    p.render(board([item(2)]));
    assert.match(p.html(), /data-act="fy-ask" data-issue="2" data-testid="inbox-action"[^>]*>始めてもらう</);
    assert.match(p.html(), /title="押すと: 🙋 を外す。/);
});

test('代わりの案が返った行（#6101）: 主ボタンは確認の画面、2 つ目のボタンで確かめてから GitHub を開く。通らない理由も行に出る', async () => {
    const calls = [];
    const p = page({ fetch: async (url) => { calls.push(String(url)); return { ok: false, status: 409, headers: { get: () => null }, json: async () => ({ code: 'ci-failed', message: 'CI が落ちています' }), text: async () => '' }; } });
    const b = board([item(7, { kind: 'EPIC', tracker: true, agreed: true, status: 'In Progress', aiStatus: 'Release Check', releaseMerge: { pr: 9, head: 'abc1234', round: 5, plan: 1 } })]);
    p.render(b);
    assert.match(p.html(), /data-act="fy-do" data-issue="7" data-testid="inbox-action"[^>]*>確認の画面を開く</);
    assert.match(p.html(), /data-act="merge-check" data-issue="7" data-op-key="release-check\/merge-check:7" data-testid="inbox-secondary"[^>]*>GitHub で Approve してマージする</);
    await p.mergeCheck(7);
    assert.ok(calls.some((u) => /release-check\/merge-check\?issue=7/.test(u)), calls.join());
    p.render(b);
    assert.match(p.html(), /data-testid="inbox-merge-refused"[^]*CI が落ちています/);
});

test('小さな PR の「認める」（#6120）: 同じボタンで確かめ、押せない理由は行に出る。版が変わると古い理由は消える。EPIC の言葉を使わない', async () => {
    let res = { ok: false, status: 409, json: { code: 'ci-failed', message: 'PR の CI が落ちています' } };
    const p = page({ fetch: async () => ({ ok: res.ok, status: res.status, headers: { get: () => null }, json: async () => res.json, text: async () => '' }) });
    const row = (head) => board([item(7, { status: 'DoD', waitReason: 'dod', prs: [{ number: 9, state: 'OPEN', base: 'develop', head }],
        screenSort: { pr: 9, kind: 'human', label: '人間が先に見る', reason: '1 行を足す', when: '授業の時間の外に本番に出る', points: [], shot: 'abc1234', check: { state: 'ok', round: 2, again: [], reply: '' } } })]);
    p.render(row('abc1234'));
    assert.match(p.html(), /data-testid="desk-tag">認める</);
    assert.match(p.html(), /data-testid="desk-sort"[^]*授業の時間の外に本番に出る/);
    await p.mergeCheck(7);
    p.render(row('abc1234'));
    assert.match(p.html(), /data-testid="inbox-merge-refused"[^]*CI が落ちています/);
    p.render(row('bcd2345'));
    assert.ok(!p.html().includes('inbox-merge-refused'));
    res = { ok: true, status: 200, json: { ok: true, pr: 9, head: 'bcd2345', notes: [], url: 'https://github.com/o/r/pull/9' } };
    await p.mergeCheck(7);
    p.render(row('bcd2345'));
    assert.match(p.html(), /data-testid="inbox-merge-opened"[^]*確かめた版[^]*は終わる/);
    assert.ok(!/EPIC #|topic/.test(p.html()));
});

test('画面の確認に替える（#6121）: ⋯ からも、行の中で確かめてから送る。「いまはやらない」に外した行でも確かめが出て、行が無ければ送らない', () => {
    const sent = [];
    const p = page({ fetch: async (url) => { sent.push(String(url)); throw new Error('offline'); } });
    const b = (o) => board([item(7, { status: 'DoD', waitReason: 'dod', prs: [{ number: 9, state: 'OPEN', base: 'develop', head: 'abc1234' }],
        screenSort: { pr: 9, kind: 'ai', label: 'AI が確かめる', reason: '知らせが消える', when: '本番には出ない', points: [], shot: 'abc1234', before: true, shown: true, swap: 'yes' } })], { aside: [], ...o });
    const press = () => p.menu(7).find((e) => e.label === '🖼 画面の確認に替える').act();
    p.render(b());
    assert.ok(!p.html().includes('desk-sort-confirm'));
    press();
    assert.match(p.html(), /data-testid="desk-sort-confirm"/);

    const q = page({ fetch: async (url) => { sent.push(String(url)); throw new Error('offline'); } });
    q.render(b({ aside: [7] }));
    assert.strictEqual(q.last().aside.length, 1);
    q.menu(7).find((e) => e.label === '🖼 画面の確認に替える').act();
    assert.match(q.html(), /data-testid="desk-sort-confirm"/);

    const gone = page({ fetch: async (url) => { sent.push(String(url)); throw new Error('offline'); } });
    gone.render(b());
    gone.last().next = null; // 探す欄で絞って、作業机に行が無い
    gone.menu(7).find((e) => e.label === '🖼 画面の確認に替える').act();
    assert.match(gone.toasts.join(), /#7 は作業机に出ていません/);
    assert.deepStrictEqual(sent.filter((u) => /screen-check\/switch/.test(u)), []);
});

test('質問は閉じた行で出し、開くと選択肢が出る。頼み・学び・止まっている worker も出る（M11）', () => {
    const p = page();
    const d = board([item(1), item(2), item(4)], { monitorQuestions: [
        { issue: 1, status: 'open', questions: [{ id: 'q', text: 'どちら', options: [{ key: 'a', label: 'あ' }], recommended: 'a' }] },
        { issue: 2, status: 'open', assist: { kind: 'human', what: 'してほしい', steps: ['手順'] }, questions: [{ id: 'assist', options: [] }] },
    ] });
    p.learn({ count: 2, action: { action: 'create', label: '学びの PR を作る' } });
    p.render(d);
    assert.ok(!p.html().includes('data-act="pick"'));
    assert.match(p.html(), /data-act="q-open" data-issue="1"/);
    assert.match(p.html(), /data-testid="inbox-assist-done"/);
    assert.match(p.html(), /data-testid="inbox-learning"/);
    p.open(1);
    p.render(d);
    assert.match(p.html(), /data-act="pick"/);
    assert.match(p.html(), /data-testid="inbox-answer-recommended"/);
    p.blocked([{ key: 'w', issue: 4 }]);
    p.render(d);
    assert.ok(!p.html().includes('data-issue="4"'));
    assert.match(p.head(), />4</);
});

test('することが無いときと、読めないとき（M12・D26）', () => {
    const p = page();
    p.render(board([item(1, { hitl: false, status: 'In Progress', waitReason: null })]));
    assert.match(p.html(), /いま、人間がすることはありません/);
    assert.match(p.html(), /AI が小さなタスク 1 件を進めています/);
    p.render(board([], { boardError: { at: 1 } }));
    assert.doesNotMatch(p.html(), /することはありません/);
    assert.match(p.note().textContent, /10:00 の時点（いま GitHub を読めません）/);
    p.render(board([], { updatedAt: null }));
    assert.doesNotMatch(p.html(), /することはありません/);
});

test('日を決めていない作業の知らせは、数に入れず、その月に初めて見た日だけ出す（D11）', () => {
    const p = page();
    const d = board([item(1, { status: 'Backlog', waitReason: 'hand' })]);
    p.render(d);
    assert.match(p.html(), /日を決めていない作業が 1 件あります/);
    assert.match(p.html(), /いま、人間がすることはありません/);
    assert.match(p.html(), /まだ出さない作業 · 1/);
    const [key] = Object.keys(p.store).filter((k) => /undated/i.test(k));
    const now = new Date();
    const other = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${now.getDate() === 1 ? '02' : '01'}`;
    const q = page({ store: { [key]: other } });
    q.render(d);
    assert.doesNotMatch(q.html(), /日を決めていない作業が/);
    // 見えていない画面では、出した日として覚えない
    const hidden = page({ visible: false });
    hidden.render(d);
    assert.deepStrictEqual(Object.keys(hidden.store).filter((k) => /undated/i.test(k)), []);
});

const withAside = (items, aside = [], o = {}) => board(items, { aside, deskNeeds: Object.fromEntries(items.map((i) => [i.issue, ['go']])), ...o });

test('M10: 次の 1 件は文字のボタン、そのあとは ↓ で外せる。外したものは、たたんだ所に［戻す］で出る', () => {
    const p = page();
    p.render(withAside([item(1, { priority: 'P1' }), item(2), item(3)], [3]));
    assert.match(p.html(), /data-act="aside" data-key="1"[^>]*>いまはやらない</);
    assert.match(p.html(), /data-act="aside" data-key="2"[^>]*aria-label="いまはやらない"/);
    assert.match(p.html(), /いまはやらない · 1</);
    assert.match(p.html(), /data-act="aside-back" data-key="3"[^>]*>戻す</);
    assert.match(p.head(), /いま動けるもの <b[^>]*>2<\/b>/);
    assert.doesNotMatch(p.html(), /data-testid="desk-aside" open/);
    // 古い daemon（aside を知らない）には、押せないボタンを出さない
    p.render(board([item(1)]));
    assert.ok(!p.html().includes('data-act="aside"'));
});

test('D27: 全部を外したときは「することはありません」と言わず、外したものがあると分かる', () => {
    const p = page();
    p.render(withAside([item(1), item(2)], [1, 2]));
    assert.ok(!p.html().includes('人間がすることはありません'));
    assert.match(p.html(), /いま出しているものはありません/);
    assert.match(p.html(), /「いまはやらない」が 2 件あります/);
});

test('押したらすぐ動き、画面で見ていた用だけを送る。古い板では戻らず、新しい板が来たらそれに従う', async () => {
    const posts = [];
    let fail = false;
    const p = page({ fetch: async (url, o) => {
        posts.push([String(url), JSON.parse(o.body)]);
        return fail ? { ok: false, status: 409, json: async () => ({ error: '新しい用が来ました', notNow: true }) } : { ok: true, status: 200, json: async () => ({ ok: true }) };
    } });
    const items = [item(1, { priority: 'P1' }), item(2)];
    p.render(withAside(items));
    const sent = p.setAside('1', true);
    p.render(withAside(items));
    assert.strictEqual(p.last().next.issue, 2, '応答の前に動く');
    await sent;
    assert.deepStrictEqual(posts, [['/aside', { key: 1, aside: true, needs: ['go'] }]]);
    p.settleAside(0); // 押す前に頼んだ板
    p.render(withAside(items));
    assert.strictEqual(p.last().next.issue, 2);
    p.settleAside(Date.now() + 1); // 押したあとの板に、新しい用が来ていた
    p.render(withAside(items));
    assert.strictEqual(p.last().next.issue, 1);
    fail = true;
    await p.setAside('1', true);
    p.render(withAside(items));
    assert.strictEqual(p.last().next.issue, 1, '断られたら元に戻す');
});

/** 表の「いま」の列の、行ごとの文と種類 */
const nowOf = (html) => html.split('<tr ').slice(1).map((tr) => {
    const cell = tr.slice(tr.indexOf('<td class="now">'));
    return [/class="nowc c-(\w+)/.exec(cell)[1], textBetween(cell, '<span class="t">', '</span></span></td>')];
});

test('表（#6060）: 人間の番の行に「着手待ち」「見守り」と出さず、作業机と同じ言葉にする', () => {
    const p = page();
    const items = [item(1, { delegate: { ok: true } }), item(2, { delegate: { ok: true }, subIssues: { total: 1, completed: 0 } }), item(3, { status: 'Review', waitReason: 'review' })];
    p.table(board(items, { epicGroups: groupItemsByEpic(items, { now: 0 }) }));
    assert.deepStrictEqual(nowOf(p.rows()).slice(1), [['human', '人間: 始めてよいかの返事待ち'], ['human', '人間: 始めてよいかの返事待ち'], ['human', '人間: レビュー']]);
});

test('表（#6060）: 決定待ちだけのまとまりは、EPIC が板に無くても「人間:」と言わない', () => {
    const p = page();
    const items = [item(1, { hitl: false, waitReason: null, parent: { number: 99, title: '板に無い EPIC' } })];
    p.table(board(items, { epicGroups: groupItemsByEpic(items, { now: 0, decisionsByEpic: { 99: 2 } }) }));
    assert.deepStrictEqual(nowOf(p.rows())[0], ['idle', '決定待ち 2 件']);
});

/** 1 つの板から、Issue ごとの作業机の一文・表の「いま」・流れのカードの言葉を読む */
function words(items, tasks) {
    const p = page();
    const d = board(items, { designOrder: { numbers: [] }, humanWait: humanWaitRows(items, { running: [] }), epicGroups: groupItemsByEpic(items, { now: 0 }) });
    if (tasks) p.tasks({ issuesReady: true, issues: Object.entries(tasks).map(([n, state]) => ({ issue: Number(n), title: `題 ${n}`, state, type: 'cron', builtin: null, waitingOn: [] })) });
    p.table(d);
    const desk = p.last();
    const flow = flowModel({ board: d, desk, blocked: [], today: '2027-01-01' });
    const table = {};
    for (const tr of p.rows().split('<tr ').slice(1)) {
        const n = /data-issue="(\d+)"/.exec(tr);
        if (n) table[n[1]] = nowOf('<tr ' + tr)[0];
    }
    return { table, desk: (n) => [desk.next].concat(desk.after).find((r) => r && r.issue === n),
        card: (n) => flow.stages.flatMap((s) => s.on.concat(s.wait)).find((c) => c.issue === n) };
}
const epicOf = (issue) => item(issue, { kind: 'EPIC', status: 'In Progress', aiStatus: 'EPIC Decomposed', tracker: true, agreed: true, hitl: false, waitReason: null,
    labels: ['🧭 tracking'], subIssues: { total: 4, completed: 1 } });
const taskOf = (issue, parent, o) => item(issue, { kind: 'Task', status: 'Backlog', waitReason: 'hand', parent: { number: parent, title: `題 ${parent}` }, ...o });

test('表と流れ（#6073）: 定期のタスクは、作業机の一文と同じことを言う', () => {
    const m = words([1, 2, 3, 4, 5, 6].map(epicOf).concat([
        taskOf(11, 1), taskOf(12, 2), taskOf(13, 3), taskOf(14, 4), taskOf(15, 5, { status: 'Blocked', waitReason: 'blocked' }),
        // 案・質問ができていれば、ほかを待っていても人間の番（D45）
        taskOf(16, 6, { waitReason: 'waiting', waiting: true, waitingOn: [1] }),
    ]), { 11: 'waiting', 12: 'asked', 13: 'held', 14: 'invalid', 15: 'asked', 16: 'asked' });
    const ASKED = 'AI の案・質問への答え待ち';
    const STUCK = 'タスクを始められない。理由はコメントにある';
    // [作業机の一文, 表の「いま」と流れのカードの言葉]
    const expected = {
        11: ['始めてよいかの返事待ち', '始めてよいかの返事待ち'], 12: [ASKED, ASKED],
        13: [STUCK, '始められない'], 14: [STUCK, '始められない'], 15: [ASKED, ASKED], 16: [ASKED, ASKED],
    };
    for (const [n, [desk, short]] of Object.entries(expected)) {
        assert.strictEqual(m.desk(Number(n)).now, desk);
        assert.deepStrictEqual(m.table[n], ['human', '人間: ' + short], `表の #${n}`);
        const c = m.card(n - 10);
        assert.deepStrictEqual([c.who, c.now], ['human', `子の #${n} が ${short}（1 / 4）`]);
    }
});

test('表と流れ（#6073）: 人間の作業と、状態の分からないタスクの言葉は変わらない', () => {
    const m = words([epicOf(1), epicOf(2), item(11, { status: 'Backlog', waitReason: 'hand', lookDate: '2020-01-01', parent: { number: 1 } }), taskOf(12, 2)]);
    for (const n of [11, 12]) {
        assert.deepStrictEqual(m.table[n], ['human', '人間: 人間の作業']);
        assert.strictEqual(m.card(n - 10).now, `子の #${n} が 人間の作業待ち（1 / 4）`);
    }
});

test('表と流れ（#6073）: ホストに頼んでいる定期のタスクは、表も「人間の作業」と言わず、流れと同じ言葉を使う', () => {
    const host = (state, pr = null) => ({ kind: 'task', state, at: 1, movedAt: 1, findings: [], comment: null, outsideAt: 0, reread: false, pr, readUrl: null });
    const m = words([1, 2, 3, 4].map(epicOf).concat([
        taskOf(11, 1, { host: host('stopped') }), taskOf(12, 2, { host: host('stale') }), taskOf(13, 3, { host: host('review', 9) }),
        // タスクでないものの言葉は変えない
        item(14, { status: 'Blocked', waitReason: 'blocked', parent: { number: 4 }, host: { ...host('stopped'), kind: 'push' } }),
    ]), { 11: 'asked', 12: 'asked', 13: 'asked' });
    const expected = { 11: 'ホストの作業待ち', 12: 'ホストで止まっているかもしれません', 13: 'Approve 待ち' };
    for (const [n, now] of Object.entries(expected)) {
        assert.deepStrictEqual(m.table[n], ['human', '人間: ' + now], `表の #${n}`);
        assert.strictEqual(m.card(n - 10).now, `子の #${n} が ${now}（1 / 4）`);
    }
    assert.deepStrictEqual(m.table[14], ['stop', '人間: 止まった']);
});

test('分けた先・理由・いつ本番に出るかを、次の 1 件とそのあとの両方に出す。文はエスケープする（#6117）', () => {
    const p = page();
    const pr = (issue, number, screenSort) => item(issue, { status: 'Review', waitReason: 'review', prs: [{ number, state: 'OPEN' }], screenSort: { pr: number, points: [], ...screenSort } });
    p.render(board([
        pr(1, 11, { kind: 'human', label: '人間が先に見る', reason: EVIL, when: '授業の時間の外に本番に出る' }),
        pr(2, 12, { kind: 'none', label: '画面の確認なし', reason: '文書だけ', when: '本番には出ない' }),
    ]));
    assert.match(p.html(), /data-testid="desk-sort" data-sort="human"><b>人間が先に見る<\/b>/);
    assert.match(p.html(), /data-testid="desk-sort" data-sort="none"><b>画面の確認なし<\/b> 文書だけ · 本番には出ない/);
    assert.ok(!p.html().includes('<img'));
});
