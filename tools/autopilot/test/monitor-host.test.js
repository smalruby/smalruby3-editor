'use strict';
/** monitor-host.test.js — 「🖥 ホストですること」の行と手順の案内（#6032・M9）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { hostGuide, hostLocal, hostPasteText, hostRowOf, HOST_CLIENT_FNS } = require('../src/monitor-host');
const { deskModel, deskAiCount } = require('../src/monitor-desk');
const { flowModel } = require('../src/monitor-flow');
const { smallModel } = require('../src/monitor-finished');
const { inboxModel } = require('../src/monitor-inbox');
const { turnsOf, tableRows } = require('./board-turns-helper');
const { forYouModel } = require('../src/human-action');

const host = (o = {}) => ({ kind: 'outside', state: 'stopped', at: 100, findings: [{ number: 50, login: 'dependabot[bot]', what: '本文', pr: true }], comment: null, outsideAt: 0, reread: false, movedAt: 100, pr: null, readUrl: null, ...o });
const it = (issue, o = {}) => ({ issue, title: `t${issue}`, url: `https://github.com/o/r/issues/${issue}`, status: 'Blocked', kind: 'Issue', hitl: true, waitReason: 'blocked', labels: [], prs: [], ...o });
const comment = { at: 200, url: 'https://x/1', text: '直して' };
const ok = (h, l) => hostGuide({ issue: 7, host: h }, l || {}).steps.map((s) => `${s.key}:${s.done ? 1 : 0}`).join(' ');
const desk = (items, o = {}) => {
    const board = { updatedAt: 1, items, running: [], monitorQuestions: [], ...o.board };
    return deskModel({ board, inbox: inboxModel(board, null), forYou: forYouModel(board, {}), blocked: o.blocked || [], tasks: o.tasks || null, today: '2027-01-01', query: '' });
};
const flow = (items, d) => flowModel({ board: { items, running: [] }, desk: d, blocked: [], today: '2027-01-01' });

test('M9: 手順は 読む → 決める → 書く → 貼る。済んだものに印が付く', () => {
    assert.strictEqual(ok(host()), 'read:0 decide:0 write:0 paste:0');
    assert.strictEqual(ok(host(), { read: 0 }), 'read:1 decide:0 write:0 paste:0');
    assert.strictEqual(ok(host(), { read: 0, text: '直して' }), 'read:1 decide:1 write:0 paste:0');
    assert.strictEqual(ok(host({ comment })), 'read:1 decide:1 write:1 paste:0');
    assert.strictEqual(ok(host({ comment }), { paste: 'stopped' }), 'read:1 decide:1 write:1 paste:1');
});

test('貼る 1 行は、コメントを送るまで押せない。外の人がまた書いても押せる（D43）', () => {
    const g = (h, l) => hostGuide({ issue: 7, host: h }, l || {});
    assert.strictEqual(g(host(), { text: '直して' }).canPaste, false);
    const again = host({ comment, outsideAt: 300, reread: true });
    assert.strictEqual(g(again).canPaste, true);
    assert.match(g(again).notice, /新しい書きこみがあります/);
    assert.strictEqual(ok(again), 'read:0 decide:1 write:1 paste:0');
    assert.strictEqual(ok(again, { read: 300 }), 'read:1 decide:1 write:1 paste:0');
    assert.strictEqual(hostPasteText({ issue: 7, host: host() }), '#7 を引き継いでください。やりたいことは、Issue の人間のコメントに書きました。');
});

test('D31: ホストへの頼みと人間の push は、読む → 貼る の 2 つ。読まなくても貼れる', () => {
    for (const kind of ['ask', 'push', 'task']) {
        assert.strictEqual(ok(host({ kind })), 'read:0 paste:0');
        assert.strictEqual(hostGuide({ issue: 7, host: host({ kind }) }, {}).canPaste, true);
    }
    assert.match(hostPasteText({ issue: 7, host: host({ kind: 'push' }) }), /^#7 の[^\n]*$/);
});

test('D41: 止まっているかもしれないときは、貼る手順を戻す', () => {
    const h = host({ comment, state: 'stale', movedAt: 500 });
    assert.strictEqual(ok(h, { paste: 'stopped' }), 'read:1 decide:1 write:1 paste:0');
    assert.strictEqual(ok(h, { paste: 'stale:500' }), 'read:1 decide:1 write:1 paste:1');
    assert.match(hostGuide({ issue: 7, host: h }, {}).notice, /止まっているかもしれません/);
});

test('D4: 手元の記録は、止め直したら使わない', () => {
    assert.deepStrictEqual(hostLocal({ 7: { at: 100, text: 'a' } }, 7, host()), { at: 100, text: 'a' });
    assert.deepStrictEqual(hostLocal({ 7: { at: 100, text: 'a' } }, 7, host({ at: 100 + 3600_000 })), { at: 100 + 3600_000 });
    assert.deepStrictEqual(hostLocal({}, 7, host()), { at: 100 });
});

test('D4・D26: GitHub を読めず、止まった時刻が分からないあいだに書いた文は、読めるようになっても消えない', () => {
    const at = 9 * 3600_000;
    assert.deepStrictEqual(hostLocal({ 7: { at: 0, text: 'a' } }, 7, host({ at })), { at, text: 'a' });
    assert.deepStrictEqual(hostLocal({ 7: { at, text: 'a' } }, 7, host({ at: 0 })), { at, text: 'a' });
});

test('Issues の表: ホストのものの番が、子の札とまとまりの札・数で食い違わない', () => {
    const row = (o) => { const x = it(7, o); return tableRows([{ key: 'e', epic: null, items: [x], waitingHuman: [] }], [x], {})[0]; };
    const w = row({ host: host({ kind: 'push', state: 'working' }) });
    assert.deepStrictEqual([w.sem.label, w.humanN], ['ホストで進めています', 0]);
    for (const state of ['stale', 'review']) {
        const r = row({ status: 'In Progress', hitl: false, waitReason: null, host: host({ state }) });
        assert.deepStrictEqual([r.sem.key, r.humanN], ['human', 1]);
    }
    assert.strictEqual(row({ host: host() }).sem.key, 'stop');
});

test('M9: 作業机に札つきで 1 行だけ出す。引き取ると数から外れ「ホストで進めています」へ', () => {
    const m = desk([it(7, { host: host(), priority: 'P1' }), it(8)]);
    assert.deepStrictEqual([m.next.issue, m.next.tag.label, m.next.button, m.count], [7, '🖥 ホストですること', '手順を見て進める', 2]);
    const w = desk([it(7, { status: 'In Progress', hitl: false, waitReason: null, host: host({ state: 'working' }) })]);
    assert.deepStrictEqual([w.next, w.count, w.hosting.map((r) => r.issue)], [null, 0, [7]]);
    const s = desk([it(7, { status: 'In Progress', hitl: false, waitReason: null, host: host({ state: 'stale' }) })]);
    assert.match(s.next.now, /ホストで止まっているかもしれません/);
});

test('D33: PR が Approve 待ちになったら「確かめる」に変わり、PR を開ける', () => {
    const m = desk([it(7, { status: 'In Progress', hitl: false, waitReason: null, host: host({ state: 'review', pr: 90 }) })]);
    assert.deepStrictEqual([m.next.type, m.next.tag.label, m.next.button, m.next.w.act], ['wait', '確かめる', 'PR を見る', 'open']);
    assert.match(m.next.w.url, /\/pull\/90$/);
});

test('D5: 理由が重なったら、止まっている worker → ホスト → 質問の順で 1 行だけ', () => {
    const q = { issue: 7, status: 'open', questions: [{ id: 'a', options: [] }] };
    const items = [it(7, { host: host() })];
    assert.deepStrictEqual([desk(items, { board: { monitorQuestions: [q] } }).next.type, desk(items, { board: { monitorQuestions: [q] } }).count], ['host', 1]);
    assert.strictEqual(desk(items, { blocked: [{ key: 'w', issue: 7 }] }).next, null);
});

test('ホストへの頼み: 板の読み直しを待たずに出し、答えたら消える', () => {
    const q = { issue: 7, status: 'open', assist: { kind: 'host', what: '数を読む' }, questions: [{ id: 'assist', options: [] }] };
    assert.strictEqual(desk([it(7)], { board: { monitorQuestions: [q] } }).next.type, 'host');
    const done = desk([it(7, { hitl: false, waitReason: null, host: host({ kind: 'ask' }) })], { board: { monitorQuestions: [{ ...q, status: 'answered' }] } });
    assert.deepStrictEqual([done.next, done.hosting], [null, []]);
    assert.strictEqual(hostRowOf(it(7, { hitl: false, host: host({ kind: 'push' }) }), null), null);
    // ラベルだけが先に付いて、まだ会話を読めていないもの
    assert.strictEqual(hostRowOf(it(7, { labels: ['🖥 ホストで続ける'] }), null).state, 'stopped');
});

test('人間の番の子がホストの作業なら、子の行とカードに出す。引き取ると EPIC は AI の番（D52）', () => {
    const epic = { issue: 1, title: 'e', status: 'In Progress', aiStatus: 'EPIC Decomposed', kind: 'EPIC', agreed: true, hitl: false, labels: [], prs: [], subIssues: { total: 2, completed: 1 } };
    const kid = (o) => it(7, { parent: { number: 1 }, ...o });
    const a = [epic, kid({ host: host() })];
    assert.deepStrictEqual([desk(a).count, desk(a).next.issue], [1, 7]);
    assert.match(flow(a, desk(a)).stages[1].on[0].now, /子の #7 が ホストの作業待ち/);
    const b = [epic, kid({ status: 'In Progress', hitl: false, waitReason: null, host: host({ state: 'working' }) })];
    assert.strictEqual(flow(b, desk(b)).stages[1].on[0].who, 'ai');
    const own = [{ ...epic, hitl: true, labels: ['🖥 ホストで続ける'], host: host({ state: 'working' }) }];
    assert.deepStrictEqual((({ who, now }) => [who, now])(flow(own, desk(own)).stages[1].on[0]), ['ai', 'ホストで進めています']);
});

test('D35・D52: ホストで進めているものは、AI が進めている数にも「小さなタスクのいま」にも入れない', () => {
    const x = it(7, { host: host({ kind: 'push', state: 'working' }) });
    const d = desk([x]);
    assert.deepStrictEqual(deskAiCount([x]), { epics: 0, small: 0 });
    assert.deepStrictEqual(smallModel({ board: { items: [x] }, desk: d, blocked: [], today: '2027-01-01', query: '' }).rows, []);
    const t = turnsOf([x])[x.issue];
    assert.deepStrictEqual([t.key, t.label], ['ai', 'ホストで進めています']);
});

test('ブラウザへ埋め込んでも動く', () => {
    const ctx = vm.createContext({});
    vm.runInContext(HOST_CLIENT_FNS.map((f) => f.toString()).join('\n'), ctx);
    assert.strictEqual(vm.runInContext(`hostGuide({issue:7,host:${JSON.stringify(host())}},{}).steps.length`, ctx), 4);
});
