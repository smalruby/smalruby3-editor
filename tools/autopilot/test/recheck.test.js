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

test('recheckOutcomePlan: 開いた PR があれば、進められるとき Sprint Backlog ではなく Blocked（AI Status 空）に戻す（#4313）', () => {
    const sched = { at: '2026-12-23', from: '2026-12-23', attempt: 0 };
    const p = R.recheckOutcomePlan(sched, { outcome: 'ready', findings: '出ている' }, DEC23_JST_9, { status: 'Icebox', hitlLabel: false, pr: 4320 });
    assert.strictEqual(p.action, 'ready');
    assert.strictEqual(p.addHitl, false);
    assert.deepStrictEqual(p.intents, [{ field: 'Status', value: 'Blocked' }, { field: 'AI Status', value: null }]);
    assert.match(p.comment, /PR #4320/);
    assert.match(p.comment, /address-review/);
    assert.doesNotMatch(p.comment, /Sprint Backlog に戻しました/);
    const withHitl = R.recheckOutcomePlan(sched, { outcome: 'ready', findings: '出ている' }, DEC23_JST_9, { status: 'Backlog', hitlLabel: true, pr: 4320 });
    assert.deepStrictEqual(withHitl.intents, [{ field: 'Status', value: 'Blocked' }, { field: 'AI Status', value: null }]);
    assert.match(withHitl.comment, /🙋 を外すと/);
    assert.strictEqual(p.addPrHitl, null);
    assert.strictEqual(withHitl.addPrHitl, 4320); // Issue に 🙋 があるなら PR にも付けて待たせる
});

test('recheckOutcomePlan: 開いた PR があれば、Icebox から人間に返すときも Backlog ではなく Blocked + 🙋 にする（#4313）', () => {
    const sched = { at: '2026-12-23', from: '2026-12-23', attempt: 0 };
    const ice = R.recheckOutcomePlan(sched, { outcome: 'unknown', findings: '読めない' }, DEC23_JST_9, { status: 'Icebox', pr: 4320 });
    assert.strictEqual(ice.action, 'hitl');
    assert.strictEqual(ice.addHitl, true);
    assert.deepStrictEqual(ice.intents, [{ field: 'Status', value: 'Blocked' }, { field: 'AI Status', value: null }]);
    assert.match(ice.comment, /PR #4320/);
    assert.strictEqual(ice.addPrHitl, 4320);
    // Backlog に置いたもの（人間が置いた）は動かさない
    const back = R.recheckOutcomePlan(sched, { outcome: 'unknown', findings: '読めない' }, DEC23_JST_9, { status: 'Backlog', pr: 4320 });
    assert.deepStrictEqual(back.intents, []);
});

test('recheckNeedsPr: Status を動かしうる結果のときだけ PR を調べる（#4313）', () => {
    const sched = { at: '2026-12-23', from: '2026-12-23', attempt: 0 };
    assert.strictEqual(R.recheckNeedsPr(sched, { outcome: 'ready' }), true);
    assert.strictEqual(R.recheckNeedsPr(sched, { outcome: 'unknown' }), true);
    assert.strictEqual(R.recheckNeedsPr(sched, { outcome: 'not-yet' }), false);
    assert.strictEqual(R.recheckNeedsPr({ ...sched, attempt: R.RECHECK_MAX_ATTEMPTS - 1 }, { outcome: 'not-yet' }), true);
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
    assert.strictEqual(R.recheckSummary([{ issue: 5, action: 'ready', pr: 4320 }]), '#5 進められる（PR #4320 の続きへ）');
});

// ---- モニターの答えから「Icebox に置き、N 日後に確かめ直す」（#4299）

const QS_PARK = [
    { id: 'q1', text: '外のものを待ちます。どうしますか',
        options: [{ key: 'park', label: 'Icebox に置き、7 日後に確かめ直す', recheck: { days: 7, what: 'tap の新しい版が出たか' } },
            { key: 'go', label: 'いまの版で進める' }] },
    { id: 'q2', text: '名前は', options: [{ key: 'keep', label: 'そのまま' }] },
];

test('recheckChoice: recheck の付いた選択肢を選んだときだけ返す', () => {
    const entry = { questions: QS_PARK };
    assert.deepStrictEqual(R.recheckChoice(entry, [{ q: 'q1', key: 'park' }, { q: 'q2', key: 'keep' }]),
        { q: 'q1', key: 'park', days: 7, what: 'tap の新しい版が出たか' });
    assert.strictEqual(R.recheckChoice(entry, [{ q: 'q1', key: 'go' }, { q: 'q2', key: 'keep' }]), null);
    assert.strictEqual(R.recheckChoice(entry, [{ q: 'q1', key: null, note: 'メモ' }]), null);
    assert.strictEqual(R.recheckChoice(null, []), null);
    // 日数が正しくないものは選ばれても使わない（置き場の古い形・手で書いたもの）
    const bad = { questions: [{ id: 'q1', text: 't', options: [{ key: 'p', label: 'l', recheck: { days: 0 } }] }] };
    assert.strictEqual(R.recheckChoice(bad, [{ q: 'q1', key: 'p' }]), null);
    // worker の書いた確かめ方は、本文に書く前に秘密を伏せる（GitHub に出す文は sanitizeForSurface を通す）
    const leak = { questions: [{ id: 'q1', text: 't', options: [{ key: 'p', label: 'l',
        recheck: { days: 3, what: 'ghp_abcdefghijklmnopqrstuvwxyz0123 で読めるか' } }] }] };
    assert.strictEqual(R.recheckChoice(leak, [{ q: 'q1', key: 'p' }]).what, '[REDACTED] で読めるか');
});

test('withRecheckDirective: 本文の末尾に日と条件を書き、前の行は置きかえる', () => {
    const b1 = R.withRecheckDirective('## 何をするか\n\n本文', { at: '2026-12-26', what: 'tap の新しい版' });
    assert.strictEqual(b1, '## 何をするか\n\n本文\n\nautopilot-recheck: 2026-12-26\nautopilot-recheck-what: tap の新しい版\n');
    assert.deepStrictEqual(R.parseRecheckDirective(b1), { at: '2026-12-26', what: 'tap の新しい版' });
    // 前のディレクティブは消えて 1 つだけになる。条件が無ければ前の条件を残す
    const b2 = R.withRecheckDirective(BODY_4266, { at: '2027-01-05', what: null });
    assert.strictEqual((b2.match(/^autopilot-recheck:/gm) || []).length, 1);
    assert.deepStrictEqual(R.parseRecheckDirective(b2),
        { at: '2027-01-05', what: R.parseRecheckDirective(BODY_4266).what });
    // 条件の改行は 1 行にまとめる
    const b3 = R.withRecheckDirective('', { at: '2026-12-26', what: 'a\nb' });
    assert.strictEqual(R.parseRecheckDirective(b3).what, 'a b');
    // 条件がどこにも無ければ what の行を書かない
    assert.ok(!/autopilot-recheck-what/.test(R.withRecheckDirective('x', { at: '2026-12-26', what: null })));
});

test('planRecheckPark: JST の今日から N 日後を本文に書き、Icebox へ移し、目印は waiting の 0 回目', () => {
    const choice = { q: 'q1', key: 'park', days: 7, what: 'tap の新しい版' };
    const p = R.planRecheckPark(choice, '本文', DEC23_JST_9);
    assert.strictEqual(p.at, '2026-12-30');
    assert.deepStrictEqual(R.parseRecheckDirective(p.body), { at: '2026-12-30', what: 'tap の新しい版' });
    assert.deepStrictEqual(p.intents, [{ field: 'Status', value: 'Icebox' }, { field: 'AI Status', value: null }]);
    const rec = R.parseRecheckMarker(p.comment);
    assert.deepStrictEqual(rec, { at: '2026-12-30', from: '2026-12-30', attempt: 0, state: 'waiting' });
    // 本文の日と目印の from が同じなので、前に済んだ（ready）記録があっても新しい予定が生きる
    const sched = R.recheckSchedule(R.parseRecheckDirective(p.body), rec);
    assert.deepStrictEqual(sched, { at: '2026-12-30', from: '2026-12-30', attempt: 0, active: true });
    assert.match(p.comment, /2026-12-30/);
    assert.match(p.comment, /Icebox/);
});

test('recheckWaitingList: 生きている予定だけを日の早い順に出す', () => {
    const rows = R.recheckWaitingList([
        { issue: 5, title: 'b', status: 'Backlog', what: 'x', schedule: { at: '2027-01-02', attempt: 1, active: true } },
        { issue: 4, title: 'a', status: 'Icebox', what: null, schedule: { at: '2026-12-26', attempt: 0, active: true } },
        { issue: 6, title: 'c', status: 'Icebox', what: null, schedule: { at: '2026-12-20', attempt: 2, active: false } },
        { issue: 7, title: 'd', status: 'Icebox', what: null, schedule: null },
    ]);
    assert.deepStrictEqual(rows, [
        { issue: 4, title: 'a', status: 'Icebox', at: '2026-12-26', attempt: 0, what: null },
        { issue: 5, title: 'b', status: 'Backlog', at: '2027-01-02', attempt: 1, what: 'x' },
    ]);
});
