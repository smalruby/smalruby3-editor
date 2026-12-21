'use strict';
const test = require('node:test');
const assert = require('node:assert');

const R = require('../src/recheck');

const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const HUMAN = { login: 'takaokouji', type: 'User' };
// 2026-12-23 09:00 JST
const DEC23_JST_9 = Date.parse('2026-12-23T00:00:00Z');

const BODY_4266 = [
    '## 何が困るか',
    '',
    'autopilot-recheck: 2026-12-23',
    'autopilot-recheck-what: 直った tar 8.0.2 以上を同梱した npm と、tar 8 を使う tap が、リリースから 3 日以上たって出ているか',
].join('\n');

test('parseRecheckDirective: 行頭の日と条件を読む（#4266 の形）', () => {
    const d = R.parseRecheckDirective(BODY_4266);
    assert.deepStrictEqual(d, {
        at: '2026-12-23',
        what: '直った tar 8.0.2 以上を同梱した npm と、tar 8 を使う tap が、リリースから 3 日以上たって出ているか',
    });
});

test('parseRecheckDirective: HTML コメントの中・バッククォート囲みも読む', () => {
    assert.strictEqual(R.parseRecheckDirective('<!-- autopilot-recheck: `2026-01-05` -->').at, '2026-01-05');
});

test('parseRecheckDirective: 行頭でない・日付でない・無いときは null', () => {
    assert.strictEqual(R.parseRecheckDirective('- `autopilot-recheck: 2026-12-23` と書く'), null);
    assert.strictEqual(R.parseRecheckDirective('autopilot-recheck: 来週'), null);
    assert.strictEqual(R.parseRecheckDirective('autopilot-recheck: 2026-13-40'), null);
    assert.strictEqual(R.parseRecheckDirective(''), null);
    assert.strictEqual(R.parseRecheckDirective(null), null);
});

test('parseRecheckDirective: 条件が無ければ what は null', () => {
    assert.deepStrictEqual(R.parseRecheckDirective('autopilot-recheck: 2026-12-23'), { at: '2026-12-23', what: null });
});

test('recheckMarker / parseRecheckMarker: 往復する', () => {
    const rec = { at: '2026-12-26', from: '2026-12-23', attempt: 1, state: 'waiting' };
    const m = R.recheckMarker(rec);
    assert.match(m, /^<!-- autopilot-recheck /);
    assert.deepStrictEqual(R.parseRecheckMarker(`${m}\n本文`), rec);
    assert.strictEqual(R.parseRecheckMarker('ふつうのコメント'), null);
});

test('latestRecheckRecord: Bot が書いた最後の目印だけを信じる', () => {
    const m1 = R.recheckMarker({ at: '2026-12-26', from: '2026-12-23', attempt: 1, state: 'waiting' });
    const m2 = R.recheckMarker({ at: '2027-01-01', from: '2026-12-23', attempt: 2, state: 'waiting' });
    const fake = R.recheckMarker({ at: '2030-01-01', from: '2026-12-23', attempt: 9, state: 'ready' });
    const rec = R.latestRecheckRecord([
        { body: m1, user: BOT }, { body: m2, user: BOT }, { body: fake, user: HUMAN },
    ]);
    assert.strictEqual(rec.at, '2027-01-01');
    assert.strictEqual(R.latestRecheckRecord([{ body: fake, user: HUMAN }]), null);
    assert.strictEqual(R.latestRecheckRecord([]), null);
});

test('recheckSchedule: 記録が無ければ本文の日・記録の from が本文の日と同じなら記録に従う', () => {
    const dir = { at: '2026-12-23', what: 'x' };
    assert.deepStrictEqual(R.recheckSchedule(dir, null), { at: '2026-12-23', from: '2026-12-23', attempt: 0, active: true });
    assert.deepStrictEqual(
        R.recheckSchedule(dir, { at: '2026-12-26', from: '2026-12-23', attempt: 1, state: 'waiting' }),
        { at: '2026-12-26', from: '2026-12-23', attempt: 1, active: true },
    );
    // 人間が本文の日を書きかえたら、記録より本文が勝つ（数え直す）
    assert.deepStrictEqual(
        R.recheckSchedule({ at: '2027-02-01', what: 'x' }, { at: '2026-12-26', from: '2026-12-23', attempt: 3, state: 'unknown' }),
        { at: '2027-02-01', from: '2027-02-01', attempt: 0, active: true },
    );
    // 済んだ（ready）・人間に返した（unknown）ものは、本文の日が変わるまで確かめない
    assert.strictEqual(R.recheckSchedule(dir, { at: '2026-12-23', from: '2026-12-23', attempt: 1, state: 'ready' }).active, false);
    assert.strictEqual(R.recheckSchedule(dir, { at: '2026-12-23', from: '2026-12-23', attempt: 1, state: 'unknown' }).active, false);
    assert.strictEqual(R.recheckSchedule(null, null), null);
});

test('jstDateKey / isRecheckDue: JST の日付で比べる', () => {
    assert.strictEqual(R.jstDateKey(Date.parse('2026-12-22T14:59:00Z')), '2026-12-22');
    assert.strictEqual(R.jstDateKey(Date.parse('2026-12-22T15:00:00Z')), '2026-12-23');
    assert.strictEqual(R.isRecheckDue('2026-12-23', Date.parse('2026-12-22T14:59:00Z')), false);
    assert.strictEqual(R.isRecheckDue('2026-12-23', Date.parse('2026-12-22T15:00:00Z')), true);
    assert.strictEqual(R.isRecheckDue('2026-12-20', DEC23_JST_9), true);
});

test('recheckIntervalDays: 3 日から倍にのばし、30 日で止める', () => {
    assert.deepStrictEqual([1, 2, 3, 4, 5, 6].map(R.recheckIntervalDays), [3, 6, 12, 24, 30, 30]);
});

test('addDays: 月・年をまたぐ', () => {
    assert.strictEqual(R.addDays('2026-12-30', 3), '2027-01-02');
    assert.strictEqual(R.addDays('2027-02-27', 2), '2027-03-01');
});

test('selectDueRechecks: Icebox / Backlog で日が来た・自分の担当のものを、古い日の順に上限まで', () => {
    const cands = [
        { issue: 1, status: 'Icebox', schedule: { at: '2026-12-20', active: true } },
        { issue: 2, status: 'Backlog', schedule: { at: '2026-12-23', active: true } },
        { issue: 3, status: 'Sprint Backlog', schedule: { at: '2026-12-01', active: true } },
        { issue: 4, status: 'Icebox', schedule: { at: '2026-12-24', active: true } },
        { issue: 5, status: 'Icebox', schedule: { at: '2026-12-01', active: false } },
        { issue: 6, status: 'Icebox', schedule: null },
        { issue: 7, status: 'Icebox', schedule: { at: '2026-12-19', active: true } },
    ];
    assert.deepStrictEqual(R.selectDueRechecks(cands, DEC23_JST_9).map((c) => c.issue), [7, 1, 2]);
    assert.deepStrictEqual(R.selectDueRechecks(cands, DEC23_JST_9, { limit: 1 }).map((c) => c.issue), [7]);
});

test('normalizeRecheckResult: worker の結果を読む。読めなければ unknown', () => {
    assert.deepStrictEqual(
        R.normalizeRecheckResult({ signal: 'done', recheck: { outcome: 'ready', findings: 'npm 11.8 が tar 8.0.2 を同梱' } }),
        { outcome: 'ready', findings: 'npm 11.8 が tar 8.0.2 を同梱' },
    );
    assert.strictEqual(R.normalizeRecheckResult({ signal: 'done', recheck: { outcome: 'maybe' } }).outcome, 'unknown');
    assert.strictEqual(R.normalizeRecheckResult({ signal: 'hitl', reason: '条件が読めない' }).outcome, 'unknown');
    assert.strictEqual(R.normalizeRecheckResult({ signal: 'hitl', reason: '条件が読めない' }).findings, '条件が読めない');
    assert.strictEqual(R.normalizeRecheckResult(null).outcome, 'unknown');
});

test('recheckOutcomePlan: 進められる → Sprint Backlog・目印 ready', () => {
    const p = R.recheckOutcomePlan({ at: '2026-12-23', from: '2026-12-23', attempt: 0 }, { outcome: 'ready', findings: '出ている' }, DEC23_JST_9);
    assert.strictEqual(p.action, 'ready');
    assert.deepStrictEqual(p.intents, [{ field: 'Status', value: 'Sprint Backlog' }, { field: 'AI Status', value: null }]);
    assert.strictEqual(p.addHitl, false);
    assert.deepStrictEqual(R.parseRecheckMarker(p.comment), { at: '2026-12-23', from: '2026-12-23', attempt: 1, state: 'ready' });
    assert.match(p.comment, /出ている/);
});

test('recheckOutcomePlan: まだ → 次の日に置きなおす（間隔をのばす）', () => {
    const p = R.recheckOutcomePlan({ at: '2026-12-26', from: '2026-12-23', attempt: 1 }, { outcome: 'not-yet', findings: 'npm 11.7 のまま' }, DEC23_JST_9);
    assert.strictEqual(p.action, 'reschedule');
    assert.deepStrictEqual(p.intents, []);
    assert.strictEqual(p.addHitl, false);
    assert.strictEqual(p.nextAt, '2026-12-29'); // 2 回目 → 6 日後
    assert.deepStrictEqual(R.parseRecheckMarker(p.comment), { at: '2026-12-29', from: '2026-12-23', attempt: 2, state: 'waiting' });
});

test('recheckOutcomePlan: 確かめられない → 🙋 で人間に返す', () => {
    const p = R.recheckOutcomePlan({ at: '2026-12-23', from: '2026-12-23', attempt: 0 }, { outcome: 'unknown', findings: '条件が読めない' }, DEC23_JST_9);
    assert.strictEqual(p.action, 'hitl');
    assert.strictEqual(p.addHitl, true);
    assert.deepStrictEqual(p.intents, []);
    assert.strictEqual(R.parseRecheckMarker(p.comment).state, 'unknown');
});

test('recheckOutcomePlan: Icebox で人間に返すときは Backlog へ移す（Icebox の 🙋 はモニターの人間待ちに出ない）', () => {
    const sched = { at: '2026-12-23', from: '2026-12-23', attempt: 0 };
    const ice = R.recheckOutcomePlan(sched, { outcome: 'unknown', findings: '読めない' }, DEC23_JST_9, { status: 'Icebox' });
    assert.strictEqual(ice.action, 'hitl');
    assert.deepStrictEqual(ice.intents, [{ field: 'Status', value: 'Backlog' }, { field: 'AI Status', value: null }]);
    assert.match(ice.comment, /Backlog/);
    const back = R.recheckOutcomePlan(sched, { outcome: 'unknown', findings: '読めない' }, DEC23_JST_9, { status: 'Backlog' });
    assert.deepStrictEqual(back.intents, []);
});

test('recheckOutcomePlan: 進められるが 🙋 が付いているなら、🙋 を外すと着手すると書く', () => {
    const sched = { at: '2026-12-23', from: '2026-12-23', attempt: 0 };
    const withHitl = R.recheckOutcomePlan(sched, { outcome: 'ready', findings: '出ている' }, DEC23_JST_9, { status: 'Backlog', hitlLabel: true });
    assert.match(withHitl.comment, /🙋 を外すと/);
    assert.doesNotMatch(withHitl.comment, /（autopilot が着手します）/);
    const noHitl = R.recheckOutcomePlan(sched, { outcome: 'ready', findings: '出ている' }, DEC23_JST_9, { status: 'Icebox', hitlLabel: false });
    assert.match(noHitl.comment, /（autopilot が着手します）/);
});

test('recheckOutcomePlan: 回数の上限に達したら、まだでも人間に返す', () => {
    const p = R.recheckOutcomePlan({ at: '2027-03-01', from: '2026-12-23', attempt: R.RECHECK_MAX_ATTEMPTS - 1 },
        { outcome: 'not-yet', findings: 'まだ' }, DEC23_JST_9);
    assert.strictEqual(p.action, 'hitl');
    assert.strictEqual(p.addHitl, true);
    assert.match(p.comment, /上限/);
});

test('recheckOutcomePlan: コメントの文は秘密を伏せる', () => {
    const p = R.recheckOutcomePlan({ at: '2026-12-23', from: '2026-12-23', attempt: 0 },
        { outcome: 'not-yet', findings: 'token ghp_abcdefghijklmnopqrstuvwxyz0123456789 を見た' }, DEC23_JST_9);
    assert.doesNotMatch(p.comment, /ghp_abcdefghijklmnopqrstuvwxyz0123456789/);
});

test('recheckPromptText: 条件と Issue を書く。条件が無ければ本文から読むよう書く', () => {
    const t = R.recheckPromptText({ issue: 4266, title: 'tar', what: 'npm が出ているか' });
    assert.match(t, /#4266/);
    assert.match(t, /npm が出ているか/);
    assert.match(R.recheckPromptText({ issue: 1, title: 't', what: null }), /本文/);
});

test('recheckSummary: 結果を 1 行にまとめる', () => {
    assert.strictEqual(R.recheckSummary([]), '確かめ直す日が来た Issue は無い');
    assert.strictEqual(
        R.recheckSummary([{ issue: 1, action: 'ready' }, { issue: 2, action: 'reschedule', nextAt: '2027-01-01' }, { issue: 3, action: 'hitl' }, { issue: 4, action: 'failed' }]),
        '#1 進められる（Sprint Backlog へ）・#2 まだ（次は 2027-01-01）・#3 人間に返した・#4 確かめられなかった（次の回にもう一度）',
    );
});
