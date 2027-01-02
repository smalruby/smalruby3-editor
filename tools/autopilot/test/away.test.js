'use strict';
/** away.test.js — 席を離れているときの知らせの判断（#6122・EPIC #6007 の J1〜J3・J10）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const away = require('../src/away');

const MIN = 60_000;
const T = Date.parse('2027-01-02T03:00:00Z');
const limits = away.awayLimits(null);
const turn = (issue, needs = [`question#1:${issue}`], o = {}) => ({ key: String(issue), issue, epic: null, needs, ...o });
const seenOf = (turns, at = T, told = false) => Object.fromEntries(turns.map((t) => [t.key, { needs: t.needs, at, told }]));
const plan = (o) => away.phonePlan({ now: T, phone: true, login: 'me', touchedAt: T - 60 * MIN, lastAt: null, limits, ...o });

test('上限: 既定は 5 分・10 分・24 時間。設定で変えられ、不正な値は既定に戻す', () => {
    assert.deepStrictEqual(limits, { idleMs: 5 * MIN, gatherMs: 10 * MIN, lateMs: 24 * 60 * MIN });
    assert.deepStrictEqual(away.awayLimits({ idleMinutes: 1, gatherMinutes: 2, lateAnswerHours: 3 }), { idleMs: MIN, gatherMs: 2 * MIN, lateMs: 180 * MIN });
    assert.deepStrictEqual(away.awayLimits({ idleMinutes: -1, gatherMinutes: 'x', lateAnswerHours: NaN }), limits);
});

test('相手: 設定 → 担当の順。GitHub の名前の形でなければ、だれにも知らせない', () => {
    assert.strictEqual(away.noticeLogin({ login: 'other' }, 'me'), 'other');
    assert.strictEqual(away.noticeLogin({}, 'me'), 'me');
    for (const bad of [null, '', 'a b', '@me', 'x/y', '-a']) assert.strictEqual(away.noticeLogin({ login: bad }, null), null, String(bad));
});

test('J3: 5 分さわっていないときだけ知らせる（4 分 59 秒は知らせない・ちょうど 5 分は知らせる）', () => {
    const turns = [turn(1)];
    const seen = seenOf(turns);
    assert.strictEqual(plan({ turns, seen, touchedAt: T - 5 * MIN + 1000 }).why, 'touching');
    assert.strictEqual(plan({ turns, seen, touchedAt: T - 5 * MIN }).send, true);
    assert.strictEqual(plan({ turns, seen, touchedAt: T - 6 * MIN }).send, true);
});

test('J2・D5〜D7: 前の知らせから 10 分あける。答え終わっていても同じ。ちょうど 10 分は出してよい', () => {
    const turns = [turn(2), turn(3)];
    const seen = { ...seenOf(turns), 1: { needs: ['x'], at: T, told: true } };
    assert.strictEqual(plan({ turns, seen, lastAt: T - 10 * MIN + 1 }).why, 'gathering');
    const r = plan({ turns, seen, lastAt: T - 10 * MIN });
    assert.deepStrictEqual([r.send, r.turns.map((t) => t.issue)], [true, [2, 3]]);
});

test('J3・D12: 切っているあいだ・相手が決まらないあいだは知らせない', () => {
    const turns = [turn(1)];
    assert.strictEqual(plan({ turns, seen: seenOf(turns), phone: false }).why, 'off');
    assert.strictEqual(plan({ turns, seen: seenOf(turns), login: null }).why, 'no-login');
});

test('D10: 知らせた番は、もう一度知らせない。Issue の無い番（学び）はスマホに出さない', () => {
    const turns = [turn(1), { key: 'learn', issue: null, epic: null, needs: ['learn-create#'] }];
    assert.strictEqual(plan({ turns, seen: { ...seenOf([turns[0]], T, true), learn: { needs: ['learn-create#'], at: T, told: false } } }).why, 'none');
});

test('D8: いちばん先に来た番の Issue に書き、番号を来た順に並べる', () => {
    const turns = [turn(9), turn(4), turn(7)];
    const seen = { 9: { needs: turns[0].needs, at: T - 1, told: false }, 4: { needs: turns[1].needs, at: T - 3, told: false }, 7: { needs: turns[2].needs, at: T - 2, told: false } };
    assert.deepStrictEqual(plan({ turns, seen }).turns.map((t) => t.issue), [4, 7, 9]);
});

test('D9: 質問が新しいものに替わったら新しい番。同じ用なら、来た時刻も「知らせた」も変えない', () => {
    const board = { items: [{ issue: 1, status: 'Blocked' }], monitorQuestions: [] };
    const first = away.updateSeen({}, [turn(1, ['question#1:5'])], { 1: ['question#1:5'] }, board, T);
    assert.deepStrictEqual(first, { 1: { needs: ['question#1:5'], at: T, told: false } });
    const told = { 1: { ...first[1], told: true } };
    assert.strictEqual(away.updateSeen(told, [turn(1, ['question#1:5'])], { 1: ['question#1:5'] }, board, T + 1), told);
    const next = away.updateSeen(told, [turn(1, ['question#2:9'])], { 1: ['question#2:9'] }, board, T + 2);
    assert.deepStrictEqual(next, { 1: { needs: ['question#2:9'], at: T + 2, told: false } });
    assert.deepStrictEqual(away.updateSeen(told, [], { 1: [] }, board, T + 3), {}, '済んだら忘れる');
    assert.strictEqual(away.updateSeen(told, [], { 1: null }, board, T + 3), told, '決められないあいだは残す');
});

test('J1・f3: 知らせに出すのは番号と件数だけ。モニターへのリンクも題も出さない', () => {
    const one = away.renderNotice([turn(5786)], { login: 'me', here: 5786 });
    assert.strictEqual(one.split('\n')[0], away.NOTICE_MARKER);
    assert.match(one, /@me #5786 番が来ました/);
    assert.match(one, /答えを待っているものが 1 件あります/);
    assert.match(one, /開けないときは、ここに答えを書けます/);
    const two = away.renderNotice([turn(5786), turn(6021, undefined, { epic: 6020 })], { login: 'me', here: 5786 });
    assert.match(two, /2 件あります: #5786・#6021（EPIC #6020 の子）/);
    assert.match(two, /ほかの番号の答えは、その Issue に書いてください/);
    for (const body of [one, two]) assert.ok(!/https?:|localhost|8787|autopilot-monitor/.test(body), body);
});

test('D8: 答えたら残りの番号に書き直す（もう一度鳴らないよう、メンションは外す）。全部済んだら消す', () => {
    const turns = [turn(1), turn(2)];
    const seen = seenOf(turns, T, true);
    const notice = { id: '77', issue: 1, at: T, turns: turns.map((t) => ({ key: t.key, issue: t.issue, epic: null, at: T })), listed: 2 };
    assert.deepStrictEqual(away.tidyPlan([notice], { turns, seen, needs: {} }), [{ action: 'keep', notice }]);
    const [p] = away.tidyPlan([notice], { turns: [turns[1]], seen: { 2: seen[2] }, needs: {} });
    assert.strictEqual(p.action, 'patch');
    assert.ok(!p.body.includes('@'), '書き直しにはメンションを入れない');
    assert.match(p.body, /1 件あります: #2/);
    assert.match(p.body, /それぞれの Issue に答えを書けます/);
    assert.ok(!p.body.includes('ここに答えを'), '答え終わった Issue に書くよう案内しない');
    assert.deepStrictEqual(p.notice.turns.map((t) => t.issue), [2]);
    assert.strictEqual(away.tidyPlan([notice], { turns: [], seen: {}, needs: {} })[0].action, 'delete');
});

test('D9: 知らせたあとに質問が替わったら、前の知らせからは外す', () => {
    const notice = { id: '77', issue: 1, at: T, turns: [{ key: '1', issue: 1, epic: null, at: T }] };
    const turns = [turn(1, ['question#2:9'])];
    const r = away.tidyPlan([notice], { turns, seen: { 1: { needs: ['question#2:9'], at: T + 5, told: false } }, needs: {} });
    assert.strictEqual(r[0].action, 'delete');
});

test('だれも見ていないあいだも、🙋 や Status が変わったら板を読み直す（変わらなければ読まない）', () => {
    const item = (o) => ({ issue: 1, status: 'Blocked', aiStatus: null, hitlLabel: true, ...o });
    const board = [{ issue: 1, status: 'Blocked', aiStatus: null, hitl: true }];
    assert.strictEqual(away.boardBehind([item()], board), false);
    assert.strictEqual(away.boardBehind([item({ hitlLabel: false })], board), true);
    assert.strictEqual(away.boardBehind([item({ status: 'Review' })], board), true);
    assert.strictEqual(away.boardBehind([item(), item({ issue: 2 })], board), true);
});
