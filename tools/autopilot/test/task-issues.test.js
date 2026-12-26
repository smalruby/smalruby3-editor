'use strict';
const test = require('node:test');
const assert = require('node:assert');

const T = require('../src/task-issues');

const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const HUMAN = { login: 'takaokouji', type: 'User' };
const jst = (s) => Date.parse(`${s}:00+09:00`);
const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);

/** 読めるはずの本文を読んで task を返す */
const taskOf = (...lines) => {
    const r = T.parseTaskDirectives(lines.join('\n'));
    assert.deepStrictEqual(r.errors, []);
    return r.task;
};
// 2026-12-21 と 2026-12-28 は月曜日
const MONDAY = 'autopilot-task-cron: 0 9 * * 1';

test('parseTaskDirectives: 一度きり（日時は JST）', () => {
    const r = T.parseTaskDirectives('autopilot-task-at: 2026-12-27 09:00\nautopilot-task-where: host\n\n数を読む');
    assert.deepStrictEqual(r, {
        ok: true, errors: [],
        task: { type: 'once', at: Date.parse('2026-12-27T00:00:00Z'), cron: null, where: 'host', weight: null, builtin: null },
    });
});

test('parseTaskDirectives: 定期・重さ・組みこみ', () => {
    assert.deepStrictEqual(taskOf('autopilot-task-cron: 0 9 1 * *', 'autopilot-task-weight: heavy', 'autopilot-task-builtin: seo-monthly'),
        { type: 'cron', at: null, cron: '0 9 1 * *', where: null, weight: 'heavy', builtin: 'seo-monthly' });
});

test('parseTaskDirectives: 設計の例のとおり後ろに説明が付いていても・HTML コメント・バッククォート・CRLF でも読む', () => {
    assert.strictEqual(taskOf('autopilot-task-at: 2026-12-27 09:00        # 一度きり（JST）').at, jst('2026-12-27T09:00'));
    assert.strictEqual(taskOf('<!-- autopilot-task-cron: `0 9 * * 1` -->').cron, '0 9 * * 1');
    assert.strictEqual(taskOf('autopilot-task-cron: 0 9 * * 1\r', 'autopilot-task-where: host\r').where, 'host');
});

test('parseTaskDirectives: 行頭でない・コードの中の説明では発火しない', () => {
    const bodies = [
        '- autopilot-task-at: 2026-12-27 09:00 と書く',
        '  autopilot-task-at: 2026-12-27 09:00',
        '`autopilot-task-at: 2026-12-27 09:00`',
        '```text\nautopilot-task-at: 2026-12-27 09:00\n```',
        '~~~\nautopilot-task-at: 2026-12-27 09:00\n~~~',
        '````\n```\nautopilot-task-at: 2026-12-27 09:00\n```\n````',
        '```\nautopilot-task-at: 2026-12-27 09:00',
    ];
    for (const body of bodies) {
        const r = T.parseTaskDirectives(body);
        assert.strictEqual(r.task, null, body);
        assert.match(r.errors.join(), /予定がありません/, body);
    }
});

test('parseTaskDirectives: コードブロックのあとの予定は読む（箇条書きの中のブロック・1 行の ``` を含む）', () => {
    assert.strictEqual(taskOf('```', 'autopilot-task-at: 2026-01-01 00:00', '```', MONDAY).type, 'cron');
    assert.strictEqual(taskOf('- ```sh', '  ls', '  ```', MONDAY).type, 'cron');
    assert.strictEqual(taskOf('```ls``` を流す', MONDAY).type, 'cron');
});

test('parseTaskDirectives: 形の誤りは、項目の名前と書いた値の入った理由で返す', () => {
    const errs = (...lines) => {
        const r = T.parseTaskDirectives(lines.join('\n'));
        assert.strictEqual(r.ok, false);
        assert.strictEqual(r.task, null);
        return r.errors.join('\n');
    };
    for (const at of ['来週', '2026-12-27', '2026-02-30 09:00', '2026-12-27 24:00', '2026-12-27 09:60']) {
        assert.match(errs(`autopilot-task-at: ${at}`), new RegExp(`autopilot-task-at.*${at}`));
    }
    assert.match(errs('autopilot-task-at:'), /autopilot-task-at.*空/);
    assert.match(errs('autopilot-task-cron: 毎週月曜'), /autopilot-task-cron.*毎週月曜/);
    assert.match(errs('autopilot-task-cron: 0 9 31 2 *'), /当てはまる日/);
    assert.match(errs(MONDAY, 'autopilot-task-where: cloud'), /autopilot-task-where.*cloud/);
    assert.match(errs(MONDAY, 'autopilot-task-weight: 重い'), /autopilot-task-weight.*重い/);
    assert.match(errs(MONDAY, 'autopilot-task-builtin: nope'), /autopilot-task-builtin.*nope/);
    assert.match(errs(MONDAY, 'autopilot-task-wehre: host'), /autopilot-task-wehre/);
    assert.match(errs(MONDAY, 'autopilot-task-at: 2026-12-27 09:00'), /どちらか 1 つ/);
    assert.match(errs(MONDAY, 'autopilot-task-cron: 0 9 * * 2'), /2 回/);
    assert.match(errs(''), /予定がありません/);
    assert.strictEqual(T.parseTaskDirectives(null).ok, false);
});

test('parseTaskDirectives: 全角のコロン・コロンの前の空白は、黙って無視せずに誤りにする', () => {
    for (const line of ['autopilot-task-where：host', 'autopilot-task-where : host', '<!-- autopilot-task-where ：host -->']) {
        const r = T.parseTaskDirectives(`${MONDAY}\n${line}`);
        assert.strictEqual(r.task, null, line);
        assert.match(r.errors.join(), /autopilot-task-where.*半角/, line);
    }
    // 予定の行だけがその形なら、「予定がありません」を重ねない
    assert.strictEqual(T.parseTaskDirectives('autopilot-task-at：2026-12-27 09:00').errors.length, 1);
    // 行頭に項目の名前がある説明の文は読まない
    assert.strictEqual(taskOf(MONDAY, 'autopilot-task-where は任意です: 例').where, null);
});

test('parseTaskDirectives: 組みこみとホストの作業は一緒に書けず、どちらを消せばよいかを返す（#4817）', () => {
    const r = T.parseTaskDirectives(`${MONDAY}\nautopilot-task-builtin: seo-monthly\nautopilot-task-where: host`);
    assert.strictEqual(r.task, null);
    assert.strictEqual(r.errors.length, 1);
    assert.match(r.errors[0], /autopilot-task-builtin.*autopilot-task-where.*一緒に書けません/);
    assert.match(r.errors[0], /`autopilot-task-where:` の行を.*`autopilot-task-builtin:` の行を消し/);
});

test('parseTaskDirectives: 誤りが 2 つあれば両方を返す・値で文が崩れない', () => {
    const r = T.parseTaskDirectives(`autopilot-task-cron: x\nautopilot-task-where: a\`b${'c'.repeat(500)}`);
    assert.strictEqual(r.errors.length, 2);
    assert.ok(r.errors[1].length < 200);
    assert.ok(!r.errors[1].includes('a`b'));
});

test('taskBodySha: 改行の種類だけの違いは同じ・中身が変われば違う', () => {
    assert.match(T.taskBodySha('x'), /^[0-9a-f]{64}$/);
    assert.strictEqual(T.taskBodySha('a\r\nb'), T.taskBodySha('a\nb'));
    assert.notStrictEqual(T.taskBodySha('a\nb'), T.taskBodySha('a\nc'));
    assert.strictEqual(T.taskBodySha(null), T.taskBodySha(''));
});

test('taskMarker / parseTaskMarker: 往復する（次が無いときも）', () => {
    const rec = { run: 3, at: jst('2026-12-21T09:02'), next: jst('2026-12-28T09:00'), state: 'done', sha: SHA_A };
    const m = T.taskMarker(rec);
    assert.strictEqual(m, `<!-- autopilot-task run=3 at=2026-12-21T09:02+09:00 next=2026-12-28T09:00+09:00 state=done sha=${SHA_A} -->`);
    assert.deepStrictEqual(T.parseTaskMarker(`${m}\n本文`), rec);
    const last = { ...rec, next: null };
    assert.deepStrictEqual(T.parseTaskMarker(T.taskMarker(last)), last);
});

test('parseTaskMarker: 1 行目の頭になければ読まない・壊れた目印も読まない', () => {
    const m = T.taskMarker({ run: 1, at: 0, next: null, state: 'done', sha: SHA_A });
    assert.strictEqual(T.parseTaskMarker(`worker の要約:\n${m}`), null);
    assert.strictEqual(T.parseTaskMarker(m.replace('state=done', 'state=other')), null);
    assert.strictEqual(T.parseTaskMarker(m.replace('1970-01-01', '1970-13-01')), null);
    assert.strictEqual(T.parseTaskMarker(null), null);
});

test('taskMarker: 読み戻せない目印は作らない（書くと、聞いた・実行した記録が無いのと同じになる）', () => {
    const rec = { run: 1, at: 0, next: null, state: 'done', sha: SHA_A };
    for (const bad of [{ state: 'started' }, { sha: undefined }, { run: undefined }, { run: 1.5 }, { at: null }, { at: NaN }]) {
        assert.throws(() => T.taskMarker({ ...rec, ...bad }), /taskMarker/, JSON.stringify(bad));
    }
});

test('latestTaskRecord: Bot が書いた最後の目印だけを信じる', () => {
    const c = (run, user) => ({ body: T.taskMarker({ run, at: 0, next: null, state: 'done', sha: SHA_A }), user });
    assert.strictEqual(T.latestTaskRecord([c(1, BOT), c(2, BOT), { body: 'ふつう', user: BOT }, c(9, HUMAN)]).run, 2);
    // 名前だけ Bot と同じ人間のアカウントも信じない
    assert.strictEqual(T.latestTaskRecord([c(9, { login: BOT.login, type: 'User' })]), null);
    assert.strictEqual(T.latestTaskRecord(null), null);
});

test('taskSchedule: 一度きり', () => {
    const task = taskOf('autopilot-task-at: 2026-12-27 09:00');
    const at = jst('2026-12-27T09:00');
    assert.deepStrictEqual(T.taskSchedule(task, null, { sha: SHA_A }), { run: 1, next: at, state: null });
    const waiting = { run: 1, at, next: at, state: 'waiting', sha: SHA_A };
    assert.deepStrictEqual(T.taskSchedule(task, waiting, { sha: SHA_A }), { run: 1, next: at, state: 'waiting' });
    for (const state of ['done', 'asked', 'failed']) {
        const rec = { run: 1, at: at + 60000, next: null, state, sha: SHA_A };
        assert.strictEqual(T.taskSchedule(task, rec, { sha: SHA_A }).next, null);
        // 済んだあとに文だけを直しても、もう一度は動かさない
        assert.strictEqual(T.taskSchedule(task, rec, { sha: SHA_B }).next, null);
        // 日時を先に書きかえたら、次の回として動かす
        const later = taskOf('autopilot-task-at: 2027-01-10 09:00');
        assert.deepStrictEqual(T.taskSchedule(later, rec, { sha: SHA_B }), { run: 2, next: jst('2027-01-10T09:00'), state });
    }
    // ゴーサイン待ちのあいだに日時を延ばしたら、その日まで待つ
    const later = taskOf('autopilot-task-at: 2027-01-10 09:00');
    assert.deepStrictEqual(T.taskSchedule(later, waiting, { sha: SHA_B }), { run: 1, next: jst('2027-01-10T09:00'), state: 'waiting' });
});

test('taskSchedule: 定期は、目印が無ければ本文を書いた時刻のあとの最初の回', () => {
    const task = taskOf(MONDAY);
    assert.deepStrictEqual(T.taskSchedule(task, null, { sha: SHA_A, sinceMs: jst('2026-12-22T12:00') }),
        { run: 1, next: jst('2026-12-28T09:00'), state: null });
    assert.strictEqual(T.taskSchedule(task, null, { sha: SHA_A }).next, null);
});

test('taskSchedule: 定期は、本文が同じなら目印の次の予定に従う', () => {
    const rec = { run: 4, at: jst('2026-12-21T09:02'), next: jst('2026-12-28T09:00'), state: 'done', sha: SHA_A };
    assert.deepStrictEqual(T.taskSchedule(taskOf(MONDAY), rec, { sha: SHA_A }), { run: 5, next: rec.next, state: 'done' });
});

test('taskSchedule: 定期の本文が変わったら、過ぎた時刻にさかのぼらずに決め直す', () => {
    const rec = { run: 4, at: jst('2026-12-21T09:02'), next: jst('2026-12-28T09:00'), state: 'done', sha: SHA_A };
    const opts = { sha: SHA_B, sinceMs: jst('2026-12-23T12:00') };
    // 火曜に変えた: 前の実行のあとの 12/22（火）はもう過ぎているので、12/29
    assert.strictEqual(T.taskSchedule(taskOf('autopilot-task-cron: 0 9 * * 2'), rec, opts).next, jst('2026-12-29T09:00'));
    // 毎日に変えた: 目印の 12/28 も当てはまるが、近いほうの 12/24
    assert.strictEqual(T.taskSchedule(taskOf('autopilot-task-cron: 0 9 * * *'), rec, opts).next, jst('2026-12-24T09:00'));
    // 文だけを直した: 逃している 12/28 の回を落とさない
    assert.strictEqual(T.taskSchedule(taskOf(MONDAY), rec, { sha: SHA_B, sinceMs: jst('2026-12-30T12:00') }).next, rec.next);
});

test('taskSchedule: ゴーサイン待ちのあいだに本文が変わっても、その回は残る（回数は進まない）', () => {
    const due = jst('2026-12-28T09:00');
    const rec = { run: 5, at: due, next: due, state: 'waiting', sha: SHA_A };
    assert.deepStrictEqual(T.taskSchedule(taskOf(MONDAY), rec, { sha: SHA_B, sinceMs: jst('2026-12-29T12:00') }),
        { run: 5, next: due, state: 'waiting' });
});

test('逃した分はまとめて 1 回: 何週も答えなくても回は 1 つで、実行のあとは次の未来の回へ進む', () => {
    const task = taskOf(MONDAY);
    const due = jst('2026-12-28T09:00');
    const now = jst('2027-01-20T15:30');
    const waiting = { run: 5, at: due, next: due, state: 'waiting', sha: SHA_A };
    const s = T.taskSchedule(task, waiting, { sha: SHA_A });
    assert.deepStrictEqual(s, { run: 5, next: due, state: 'waiting' });
    assert.strictEqual(T.isTaskDue(s, now), true);
    const next = T.nextTaskRunAfter(task, now);
    assert.strictEqual(next, jst('2027-01-25T09:00'));
    const after = T.taskSchedule(task, { run: 5, at: now, next, state: 'done', sha: SHA_A }, { sha: SHA_A });
    assert.strictEqual(after.run, 6);
    assert.strictEqual(T.isTaskDue(after, now), false);
    assert.strictEqual(T.nextTaskRunAfter(taskOf('autopilot-task-at: 2026-12-27 09:00'), now), null);
});

test('isTaskDue: ちょうどの時刻から・予定が無ければ動かさない', () => {
    assert.strictEqual(T.isTaskDue({ next: 1000 }, 999), false);
    assert.strictEqual(T.isTaskDue({ next: 1000 }, 1000), true);
    assert.strictEqual(T.isTaskDue({ next: null }, 1000), false);
    assert.strictEqual(T.isTaskDue(null, 1000), false);
});

test('taskGoState: worker に渡すタスクは毎回ゴーサインが要り、本文が変わったら聞き直す', () => {
    const task = taskOf(MONDAY);
    const waiting = { run: 1, at: 0, next: 0, state: 'waiting', sha: SHA_A };
    const go = (record, sha, hitl) => T.taskGoState(task, record, { sha, hitl });
    assert.strictEqual(go(null, SHA_A, false), 'ask');
    assert.strictEqual(go(waiting, SHA_A, true), 'waiting');
    assert.strictEqual(go(waiting, SHA_A, false), 'go');
    assert.strictEqual(go(waiting, SHA_B, false), 'ask');
    assert.strictEqual(go(waiting, SHA_B, true), 'ask');
    // 🙋 の有無が分からないときは動かさない
    assert.strictEqual(go(waiting, SHA_A, undefined), 'waiting');
    for (const state of ['done', 'asked', 'failed']) assert.strictEqual(go({ ...waiting, state }, SHA_A, false), 'ask');
});

test('taskGoState: 組みこみは、作ったときと本文が変わったときだけゴーサインが要る', () => {
    const task = taskOf(MONDAY, 'autopilot-task-builtin: recheck');
    const done = { run: 1, at: 0, next: 0, state: 'done', sha: SHA_A };
    assert.strictEqual(T.taskGoState(task, null, { sha: SHA_A, hitl: false }), 'ask');
    assert.strictEqual(T.taskGoState(task, done, { sha: SHA_A, hitl: false }), 'go');
    assert.strictEqual(T.taskGoState(task, done, { sha: SHA_A, hitl: true }), 'waiting');
    assert.strictEqual(T.taskGoState(task, done, { sha: SHA_B, hitl: false }), 'ask');
    assert.strictEqual(T.taskGoState(task, { ...done, state: 'waiting' }, { sha: SHA_A, hitl: true }), 'waiting');
});

const step = (body, record, over = {}) => {
    const task = taskOf(body);
    return T.taskStepPlan(task, record, { sha: SHA_A, sinceMs: jst('2026-12-20T00:00'), nowMs: jst('2026-12-28T09:01'), hitl: false, ...over });
};

test('taskStepPlan: 目印と 🙋 から次にすることを決める', () => {
    const at = jst('2026-12-28T09:00');
    const rec = { run: 2, at, next: at, state: 'waiting', sha: SHA_A };
    assert.strictEqual(step(MONDAY, null, { nowMs: jst('2026-12-21T08:59') }).action, 'idle');
    assert.deepStrictEqual(step(MONDAY, null), { action: 'ask', run: 1, next: jst('2026-12-21T09:00'), changed: false });
    assert.strictEqual(step(MONDAY, rec, { hitl: true }).action, 'waiting');
    assert.strictEqual(step(MONDAY, rec, { hitl: undefined }).action, 'waiting');
    assert.deepStrictEqual(step(MONDAY, rec), { action: 'go', run: 2, next: at });
    assert.deepStrictEqual(step(MONDAY, { ...rec, sha: SHA_B }), { action: 'ask', run: 2, next: at, changed: true });
    // 始めた目印が残っているのに動いていない: 途中で止まった。もう一度は動かさない
    assert.strictEqual(step(MONDAY, { ...rec, state: 'running' }).action, 'interrupted');
});

test('taskStepPlan: 組みこみは、予定を待たずに最初に 1 回だけ聞き、そのあとは予定どおり動かす（#4646）', () => {
    const body = `${MONDAY}\nautopilot-task-builtin: recheck`;
    const early = { nowMs: jst('2026-12-20T01:00') };
    const first = jst('2026-12-21T09:00');
    assert.deepStrictEqual(step(body, null, early), { action: 'ask', run: 1, next: first, changed: false });
    const waiting = { run: 1, at: jst('2026-12-20T01:00'), next: first, state: 'waiting', sha: SHA_A };
    assert.strictEqual(step(body, waiting, { ...early, hitl: true }).action, 'waiting');
    assert.strictEqual(step(body, waiting, { ...early, hitl: undefined }).action, 'waiting');
    // ゴーサインが出ても、予定が来るまでは動かさない
    assert.strictEqual(step(body, waiting, early).action, 'idle');
    assert.deepStrictEqual(step(body, waiting, { nowMs: jst('2026-12-21T09:01') }), { action: 'go', run: 1, next: first });
    // 済んだあと・失敗したあとは聞かずに次の回へ
    for (const state of ['done', 'failed']) {
        const rec = { run: 1, at: jst('2026-12-21T09:01'), next: jst('2026-12-28T09:00'), state, sha: SHA_A };
        assert.strictEqual(step(body, rec, { nowMs: jst('2026-12-28T08:59') }).action, 'idle');
        assert.deepStrictEqual(step(body, rec), { action: 'go', run: 2, next: jst('2026-12-28T09:00') });
    }
});

test('nextRunAfterResult: 失敗した組みこみは 1 時間後にやり直す。ほかは次の予定のまま（#4646）', () => {
    const at = jst('2027-01-01T09:01');
    const monthly = taskOf('autopilot-task-cron: 0 9 1 * *', 'autopilot-task-builtin: seo-monthly');
    assert.strictEqual(T.nextRunAfterResult(monthly, at, 'done'), jst('2027-02-01T09:00'));
    assert.strictEqual(T.nextRunAfterResult(monthly, at, 'failed'), jst('2027-01-01T10:01'));
    // 次の予定のほうが早ければ、そちら
    const hourly = taskOf('autopilot-task-cron: 20 * * * *', 'autopilot-task-builtin: recheck');
    assert.strictEqual(T.nextRunAfterResult(hourly, at, 'failed'), jst('2027-01-01T09:20'));
    // worker に渡すタスク・一度きりは、勝手にやり直さない
    assert.strictEqual(T.nextRunAfterResult(taskOf('autopilot-task-cron: 0 9 1 * *'), at, 'failed'), jst('2027-02-01T09:00'));
    assert.strictEqual(T.nextRunAfterResult(taskOf('autopilot-task-at: 2027-01-01 09:00', 'autopilot-task-builtin: seo-monthly'), at, 'failed'), null);
});

test('taskStepPlan: 組みこみは、本文が変わったらすぐ聞き直し、🙋 が付いているあいだは止まる（#4646）', () => {
    const body = `${MONDAY}\nautopilot-task-builtin: recheck`;
    const rec = { run: 3, at: jst('2026-12-21T09:01'), next: jst('2026-12-28T09:00'), state: 'done', sha: SHA_A };
    assert.deepStrictEqual(step(body, { ...rec, sha: SHA_B }, { nowMs: jst('2026-12-22T00:00') }),
        { action: 'ask', run: 4, next: jst('2026-12-28T09:00'), changed: true });
    assert.strictEqual(step(body, rec, { hitl: true }).action, 'paused');
    assert.strictEqual(step(body, rec, { hitl: undefined }).action, 'paused');
    // 済んだ一度きりは、もう聞かない
    const once = 'autopilot-task-at: 2026-12-21 09:00\nautopilot-task-builtin: recheck';
    assert.strictEqual(step(once, { ...rec, next: null }).action, 'idle');
});

test('renderTaskAskComment / renderTaskResultComment: 組みこみは、毎回は聞かないことと止め方を書く（#4646）', () => {
    const task = taskOf(MONDAY, 'autopilot-task-builtin: recheck');
    const rec = { run: 1, at: jst('2026-12-20T01:00'), next: jst('2026-12-21T09:00'), state: 'waiting', sha: SHA_A };
    const ask = T.renderTaskAskComment(rec, { task, body: 'x', changed: false, last: null });
    assert.deepStrictEqual(T.parseTaskMarker(ask), rec);
    assert.match(ask, /組みこみのタスク `recheck`/);
    assert.match(ask, /本文を変えないかぎり、もう聞きません/);
    assert.ok(!/予定の時刻が来ました/.test(ask));
    const result = T.renderTaskResultComment({ ...rec, state: 'done' }, { type: 'cron', summary: '無し', builtin: 'recheck' });
    assert.match(result, /このコメントを書きかえます/);
    assert.strictEqual(T.parseTaskResult(result).summary, '無し');
});

test('taskIssueRow: 🙋 で止めた組みこみは held（heldBy: hitl）', () => {
    const f = { issue: 1, title: 't', status: 'Backlog', task: taskOf(MONDAY, 'autopilot-task-builtin: recheck'), record: null, sha: SHA_A, sinceMs: 0, step: 'paused' };
    const row = T.taskIssueRow(f, { running: false });
    assert.strictEqual(row.state, 'held');
    assert.strictEqual(row.heldBy, 'hitl');
});

test('taskStepPlan: 人間の答えを待つ回は、次の予定が来ても重ねない。答えたら同じ回の続き', () => {
    const asked = { run: 2, at: jst('2026-12-21T09:02'), next: jst('2026-12-28T09:00'), state: 'asked', sha: SHA_A };
    assert.strictEqual(step(MONDAY, asked, { hitl: true }).action, 'asked');
    assert.deepStrictEqual(step(MONDAY, asked), { action: 'go', run: 2, next: asked.next });
    // 本文を直して答えたら、聞き直してから続ける
    const nowMs = jst('2026-12-22T10:00');
    assert.deepStrictEqual(step(MONDAY, { ...asked, sha: SHA_B }, { nowMs }), { action: 'ask', run: 2, next: nowMs, changed: true });
    // 一度きりの日時を先に延ばしたら、その日まで待つ
    assert.strictEqual(step('autopilot-task-at: 2027-01-10 09:00', { ...asked, next: null, sha: SHA_B }).action, 'idle');
});

test('taskOutcome: 結果の signal を目印の状態にする', () => {
    assert.strictEqual(T.taskOutcome({ signal: 'done', summary: 'x', hitl: false }).state, 'done');
    assert.strictEqual(T.taskOutcome({ signal: 'done', summary: 'x', hitl: true }).state, 'asked');
    assert.deepStrictEqual(T.taskOutcome({ signal: 'hitl', summary: 's', reason: 'r' }), { state: 'asked', summary: 's\nr' });
    assert.strictEqual(T.taskOutcome({ signal: 'error', summary: '', error: 'e' }).state, 'failed');
});

test('結果のコメントから、前回の結果を読み戻せる（要約の複数行も・Bot のものだけ）', () => {
    const rec = { run: 2, at: 0, next: null, state: 'done', sha: SHA_A };
    const body = T.renderTaskResultComment(rec, { type: 'once', summary: '1 行目\n2 行目', links: [] });
    assert.deepStrictEqual(T.latestTaskResult([{ body, user: BOT }]), { run: 2, at: 0, outcome: 'done', summary: '1 行目\n2 行目' });
    assert.strictEqual(T.latestTaskResult([{ body, user: HUMAN }]), null);
});

/**
 * 聞くコメントの「これから行うこと」のコードブロックの中身を、CommonMark の閉じ方で取り出す。
 * 本文で囲みを閉じて外へ出ていれば、後ろに予定の行が続かないので落ちる。`<!--` を効かなくする見えない文字は外して比べる。
 */
function shownInFence(comment) {
    const lines = comment.split('\n');
    // GitHub のコードブロックは折り返さない。はみ出した続きに気づけるよう、見出しで横に送ることを伝える
    const head = lines.indexOf('**これから行うこと**（この Issue の本文のとおり。長い行は、横に送って最後まで読んでください）');
    assert.ok(head > 0, '見出しが無い');
    const open = /^(`{3,})$/.exec(lines[head + 2]);
    assert.ok(open, `囲みで始まらない: ${lines[head + 2]}`);
    const isClose = (l) => { const c = /^ {0,3}(`{3,})[ \t]*$/.exec(l); return Boolean(c) && c[1].length >= open[1].length; };
    const end = lines.findIndex((l, i) => i > head + 2 && isClose(l));
    const after = lines.slice(end + 1).filter(Boolean);
    assert.match(after[0], /^(- 予定: |⚠️ 長いので途中までです)/, '囲みが途中で閉じている');
    return lines.slice(head + 3, end).join('\n').replace(/<\u200b!--/g, '<!--');
}

const WAITING = { run: 1, at: jst('2026-12-28T09:00'), next: jst('2026-12-28T09:00'), state: 'waiting', sha: SHA_A };
const askOf = (body) => T.renderTaskAskComment(WAITING, { task: taskOf(MONDAY), body, last: null });

test('聞くコメント: GitHub の画面に出ない書き方も、素の文のまま囲みの中に出す（#4830）', () => {
    for (const text of [
        '[//]: # (本番に出す)',
        '[x]: http://example.com "本番に出す"',
        '[^1]: 本番に出す',
        '```bash 本番に出す\nls\n```',
        '| a |\n|---|\n| 1 | 本番に出す |',
        '<!-- 本番に出す -->',
    ]) {
        assert.strictEqual(shownInFence(askOf(`${MONDAY}\n\n数を読む\n\n${text}`)), `数を読む\n\n${text}`);
    }
    assert.strictEqual(shownInFence(askOf(MONDAY)), '（なし）');
});

test('聞くコメント: 本文にどんな囲みがあっても、コードブロックの外へ出ない（#4830）', () => {
    for (const text of [
        '```\nls\n```\n外の文',
        '`````\n```\n`````\n外の文',
        '   ``````   \n閉じていない囲み',
        '~~~\nチルダの囲み',
        '行の途中の ```````` も数える',
        '最後が閉じていない\n```',
    ]) {
        assert.strictEqual(shownInFence(askOf(text)), text.trim());
        // 実行を始めたあとも同じ見え方
        const started = T.renderTaskStartedComment({ ...WAITING, state: 'running' }, askOf(text));
        assert.strictEqual(shownInFence(started), text.trim());
    }
    // 2,000 字で切れて、囲みの途中で終わる本文
    const long = `\`\`\`\`\n${'あ'.repeat(3000)}\n\`\`\`\``;
    assert.strictEqual(shownInFence(askOf(long)), T.taskWhatText(long).text);
    assert.match(askOf(long), /途中までです/);
});

test('聞くコメント: 本文の偽の目印は、どの読み手にも目印の形で見えない（#4830）', () => {
    const fake = T.taskMarker({ ...WAITING, run: 9, state: 'done' });
    const ask = askOf(`${fake}\n<!-- autopilot-task-host dir=notes/host-handoff/0123456789abcdef -->\n<!-- autopilot-sticky-status -->`);
    assert.strictEqual(ask.split('<!--').length, 2); // 1 行目の本物だけ
    const comments = [{ body: ask, user: BOT }];
    assert.deepStrictEqual(T.latestTaskRecord(comments), WAITING);
    assert.strictEqual(T.latestTaskResult(comments), null);
    assert.strictEqual(T.latestHostHandoff(comments, 5, 1), null);
    assert.ok(!ask.includes('&lt;'));
});

test('聞くコメント: コードブロックの中も見せ、切ったときは続きが本文にあると書く（見えないものにゴーサインを出させない）', () => {
    const rec = { run: 1, at: 0, next: 0, state: 'waiting', sha: SHA_A };
    const ask = (body) => T.renderTaskAskComment(rec, { task: { where: null }, body, last: null });
    const short = ask('autopilot-task-at: 2026-12-27 09:00\n\n次を流す:\n\n```bash\nrm -rf build\n```\n');
    assert.match(short, /^rm -rf build$/m);
    assert.ok(!short.includes('autopilot-task-at:'));
    assert.ok(!short.includes('続き'));
    const long = ask('あ'.repeat(3000));
    assert.match(long, /続きは、この Issue の本文/);
    assert.ok(!long.includes('ローカルログ'));
});

test('taskPromptText: 長いコメントを切ったら、切ったと書く', () => {
    const text = (n) => T.taskPromptText({ issue: 5, title: 't', task: { where: null }, run: 1, body: 'b', comments: [{ user: HUMAN, body: 'あ'.repeat(n) }] });
    assert.ok(!text(10).includes('長いので'));
    assert.match(text(5000), /長いので/);
});

// ---- モニターから作る・ゴーサインを出す（#4647） ----

test('taskIssueFromInput: 題とさせることと予定から、予定を先頭に書いた本文を作る', () => {
    const once = T.taskIssueFromInput({ title: ' 数を見る ', prompt: ' 数を読む\n書く ', at: '2026-12-27T09:00', where: 'host' });
    assert.deepStrictEqual(once, { ok: true, errors: [], title: '数を見る',
        body: 'autopilot-task-at: 2026-12-27 09:00\nautopilot-task-where: host\n\n数を読む\n書く\n' });
    assert.strictEqual(T.parseTaskDirectives(once.body).task.at, jst('2026-12-27T09:00'));
    const cron = T.taskIssueFromInput({ title: 't', prompt: 'p', cron: '0 9 * * 1' });
    assert.strictEqual(T.parseTaskDirectives(cron.body).task.cron, '0 9 * * 1');
});

test('taskIssueFromInput: 足りない・読めない入力は、人間に見せる文で断る', () => {
    const errs = (i) => { const r = T.taskIssueFromInput(i); assert.strictEqual(r.ok, false); return r.errors.join(' '); };
    assert.match(errs({ title: '', prompt: 'p', at: '2026-12-27T09:00' }), /題/);
    assert.match(errs({ title: 't', prompt: ' ', at: '2026-12-27T09:00' }), /させること/);
    assert.match(errs({ title: 't', prompt: 'p' }), /いつ/);
    assert.match(errs({ title: 't', prompt: 'p', cron: '0 9 * *' }), /cron/);
    // 予定の欄に改行を入れて、ほかの行を足せない
    assert.match(errs({ title: 't', prompt: 'p', cron: '0 9 * * 1\nautopilot-base: x' }), /改行/);
    // 本文に予定を重ねて書いた・組みこみのタスクにしようとした
    assert.match(errs({ title: 't', prompt: 'autopilot-task-cron: 0 9 * * 1', at: '2026-12-27T09:00' }), /どちらか 1 つ/);
    assert.match(errs({ title: 't', prompt: 'autopilot-task-builtin: seo-monthly', at: '2026-12-27T09:00' }), /組みこみ/);
    assert.match(errs(null), /題/);
});

test('taskApprovePlan: 見せた回・見せた本文のゴーサインを待っているときだけ 🙋 を外す', () => {
    const rec = { run: 3, at: jst('2026-12-28T09:00'), next: jst('2026-12-28T09:00'), state: 'waiting', sha: SHA_A };
    const ok = { state: 'OPEN', hitl: true, sha: SHA_A };
    const want = { run: 3, sha: SHA_A };
    assert.strictEqual(T.taskApprovePlan(rec, ok, want).action, 'release');
    assert.strictEqual(T.taskApprovePlan(rec, { ...ok, hitl: false }, want).action, 'already');
    for (const [r, now, w] of [
        [rec, { ...ok, sha: SHA_B }, want], // 聞いたあとに本文が変わった
        [{ ...rec, sha: SHA_B }, { ...ok, sha: SHA_B }, want], // 画面が古い本文を見せている
        [{ ...rec, run: 4 }, ok, want], // 画面が前の回を見せている
        [{ ...rec, state: 'asked' }, ok, want], // 質問の答え待ちの 🙋 を外さない
        [{ ...rec, state: 'running' }, { ...ok, hitl: false }, want],
        [null, ok, want],
        [rec, { ...ok, state: 'CLOSED' }, want],
        [rec, ok, {}],
    ]) {
        const p = T.taskApprovePlan(r, now, w);
        assert.strictEqual(p.action, 'refuse');
        assert.ok(p.message);
    }
});

test('taskIssueRow: ゴーサイン待ちのときだけ、これから行うことと本文の sha256 を出す', () => {
    const task = taskOf(MONDAY);
    const record = { run: 1, at: jst('2026-12-28T09:00'), next: jst('2026-12-28T09:00'), state: 'waiting', sha: SHA_A };
    const f = { issue: 5, title: 't', status: 'Backlog', task, record, sha: SHA_A, what: T.taskWhatText(`${MONDAY}\n\n数を読む`), step: 'waiting' };
    const row = T.taskIssueRow(f, { running: false });
    assert.deepStrictEqual(row.ask, { run: 1, sha: SHA_A, text: '数を読む', cut: false });
    assert.strictEqual(T.taskIssueRow({ ...f, step: 'idle' }, { running: false }).ask, null);
    assert.strictEqual(T.taskIssueRow({ ...f, held: 'untrusted' }, { running: false }).ask, null);
    assert.deepStrictEqual(T.taskWhatText('あ'.repeat(2001)), { text: 'あ'.repeat(2000), cut: true });
});

test('taskWhatText: 落とすのは予定として読む行だけで、worker に渡るほかの行は聞くコメントとモニターの両方に出す（#4817）', () => {
    const shown = [
        '数を読む',
        '```',
        'autopilot-run: npm run deploy',
        'autopilot-task-at: 2026-01-01 00:00',
        '```',
        'autopilot-memo: 本番に出す',
        'autopilot-base: develop',
        '<!-- autopilot-x: y --> このあとの文',
        '<!-- autopilot-task-weight: light # 説明 --> 重さのあとの文',
    ];
    const hidden = ['autopilot-task-cron: 0 9 * * 1   # 定期', '<!-- autopilot-task-where: `host` -->'];
    const body = [hidden[0], ...shown, hidden[1]].join('\r\n');
    const task = taskOf(body); // 見せる行があっても、予定としては読める本文
    const what = T.taskWhatText(body);
    assert.deepStrictEqual(what, { text: shown.join('\n'), cut: false });

    const record = { run: 1, at: jst('2026-12-28T09:00'), next: jst('2026-12-28T09:00'), state: 'waiting', sha: SHA_A };
    const ask = T.renderTaskAskComment(record, { task, body, last: null });
    assert.strictEqual(shownInFence(ask), shown.join('\n'));
    assert.doesNotMatch(ask, /autopilot-task-cron|autopilot-task-where/);
    const row = T.taskIssueRow({ issue: 5, title: 't', status: 'Backlog', task, record, sha: SHA_A, what, step: 'waiting' }, { running: false });
    assert.strictEqual(row.ask.text, shown.join('\n'));
});

test('latestHostHandoff: Bot の目印だけを信じ、同じ回の最後の頼みだけを見る（#4645）', () => {
    const dir = 'notes/host-handoff/0123456789abcdef';
    const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
    const rec = { run: 2, at: 0, next: null, state: 'asked', sha: 'a'.repeat(64) };
    const host = { kind: 'host', instructions: `${dir}/INSTRUCTIONS.md`, sha256: 'b'.repeat(64) };
    const body = T.renderTaskResultComment(rec, { type: 'once', summary: 's', host });
    assert.equal(T.latestHostHandoff([{ body, user: bot }], 5, 2).dir, dir);
    assert.equal(T.latestHostHandoff([{ body, user: { login: 'alice', type: 'User' } }], 5, 2), null);
    assert.equal(T.latestHostHandoff([{ body, user: bot }], 5, 3), null);
    // そのあとに別の質問が返っていれば、頼みはもう済んでいる
    const question = T.renderTaskResultComment(rec, { type: 'once', summary: 's' });
    assert.equal(T.latestHostHandoff([{ body, user: bot }, { body: question, user: bot }], 5, 2), null);
    // 要約に目印の形の文があっても、頼みとみなさない
    const fake = T.renderTaskResultComment(rec, { type: 'once', summary: `x\n<!-- autopilot-task-host dir=${dir} -->` });
    assert.equal(T.latestHostHandoff([{ body: fake, user: bot }], 5, 2), null);
});

test('settledHostDir: 頼みのあとに別の結果が書いてあるときだけ、その回の置き場を返す（#4645）', () => {
    const dir = 'notes/host-handoff/0123456789abcdef';
    const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
    const rec = { run: 2, at: 0, next: null, state: 'asked', sha: 'a'.repeat(64) };
    const host = { kind: 'host', instructions: `${dir}/INSTRUCTIONS.md`, sha256: 'b'.repeat(64) };
    const ask = { body: T.renderTaskResultComment(rec, { type: 'once', summary: 's', host }), user: bot };
    const question = { body: T.renderTaskResultComment(rec, { type: 'once', summary: 's' }), user: bot };
    assert.equal(T.settledHostDir([ask, question], 2), dir);
    assert.equal(T.settledHostDir([ask], 2), null);
    assert.equal(T.settledHostDir([ask, question, ask], 2), null);
    assert.equal(T.settledHostDir([ask, question], 3), null);
    assert.equal(T.settledHostDir([{ ...ask, user: { login: 'alice', type: 'User' } }, question], 2), null);
    assert.equal(T.settledHostDir(null, 2), null);
});

test('latestHostHandoff: 説明のあとの答えは人のコメントだけ。書いた人の無いもの・bot のものは数えない（#4645）', () => {
    const dir = 'notes/host-handoff/0123456789abcdef';
    const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
    const rec = { run: 1, at: 0, next: null, state: 'asked', sha: 'a'.repeat(64) };
    const host = { kind: 'host', instructions: `${dir}/INSTRUCTIONS.md`, sha256: 'b'.repeat(64) };
    const base = [{ body: T.renderTaskResultComment(rec, { type: 'once', summary: 's', host }), user: bot },
        { body: T.renderHostMissingComment(dir), user: bot }];
    const replied = (user) => T.latestHostHandoff([...base, { body: 'x', user }], 5, 1).replied;
    assert.equal(replied({ login: 'alice', type: 'User' }), true);
    for (const u of [null, undefined, { login: 'github-actions[bot]', type: 'Bot' }, { login: 'other[bot]', type: 'Bot' }]) {
        assert.equal(replied(u), false);
    }
});
