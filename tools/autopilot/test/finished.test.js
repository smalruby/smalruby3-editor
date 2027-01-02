'use strict';
/** finished.test.js — マージしたものが本番に出たか・いつまで覚えておくかの判断（#6031・M6・M14）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const {
    SITE_JOB, SITE_UPLOAD_STEP, SITE_WORKFLOW, INFRA_WORKFLOW, deployTargets, selectFinishedCandidates, mergedPrNumber, runDeployFacts,
    runsToRead, applyDeploys, markSeen, reconcileFinished, publicFinished, RELEASE_GATE_JOB, INFRA_SELECT_JOB, KEEP_DAYS, runDeployFailures, applyFailures,
} = require('../src/finished');
const { finishedDays } = require('../src/monitor-finished');

const T = Date.parse('2027-01-01T03:00:00Z');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const item = (issue, o = {}) => ({ issue, title: `題 ${issue}`, status: 'Close', kind: 'Issue', labels: [], assignees: ['me'], contentState: 'closed', closedAt: new Date(T - HOUR).toISOString(), ...o });
const entry = (issue, o = {}) => ({ issue, title: 't', size: 'small', pr: 90, sha: 'aaa', mergedAt: T, targets: { site: true, infra: [] }, deployed: {}, doneAt: null, seenOn: null, ...o });

test('本番へ出る先は、変えたファイルで決まる（エディタ・infra のプロジェクトごと・どこにも出ない）', () => {
    const isSite = (f) => !/^(infra|docs|tools)\//.test(f);
    const isCdk = (p) => p !== 'shared';
    assert.deepStrictEqual(deployTargets(['docs/a.md', 'tools/x.js'], { isSite, isCdk }), { site: false, infra: [] });
    assert.deepStrictEqual(deployTargets(['packages/a.js', 'docs/a.md'], { isSite, isCdk }), { site: true, infra: [] });
    assert.deepStrictEqual(deployTargets(['infra/b/x.ts', 'infra/a/y.ts', 'infra/b/z.ts', 'infra/shared/q.ts', 'infra/README.md'], { isSite, isCdk }), { site: false, infra: ['a', 'b'] });
    // ファイルを全部読めなかったときは、出ないと言い切らない
    assert.deepStrictEqual(deployTargets(['docs/a.md'], { isSite, isCdk, truncated: true }), { site: true, infra: [] });
});

test('run の結果から、どこへ出たかを読む。授業の時間で上げなかった run は、成功でも出ていない', () => {
    const at = '2027-01-01T05:00:00Z';
    const site = (upload, conclusion = 'success') => [{ name: SITE_JOB, conclusion, completed_at: at, steps: [{ name: SITE_UPLOAD_STEP, conclusion: upload }] }];
    assert.deepStrictEqual(runDeployFacts(site('success')), { site: Date.parse(at), infra: {} });
    assert.deepStrictEqual(runDeployFacts(site('skipped')), { site: null, infra: {} });
    assert.deepStrictEqual(runDeployFacts(site('success', 'failure')), { site: null, infra: {} });
    assert.deepStrictEqual(runDeployFacts([{ name: SITE_JOB, conclusion: 'skipped', completed_at: at, steps: [] }]), { site: null, infra: {} });
    const infra = (name, steps, conclusion = 'success') => ({ name, conclusion, completed_at: at, steps });
    const held = [{ name: '授業の時間の確認（授業で使う infra）', conclusion: 'success' }, { name: 'cdk diff (prod) — 差分', conclusion: 'skipped' }, { name: 'cdk deploy (prod)', conclusion: 'skipped' }];
    const same = [{ name: 'cdk diff (prod) — 差分', conclusion: 'success' }, { name: 'cdk deploy (prod)', conclusion: 'skipped' }];
    const went = [{ name: 'cdk deploy (prod)', conclusion: 'success' }];
    assert.deepStrictEqual(runDeployFacts([
        infra('[a] deploy stg', [{ name: 'cdk deploy (stg)', conclusion: 'success' }]), infra('[b] deploy prod', held), infra('[c] deploy prod', same),
        infra('[d] deploy prod（削除・置き換えを含む）', went), infra('[e] deploy prod', went, 'failure'), infra('[f] prod diff（削除・置き換えを含む）', same),
    ]).infra, { c: Date.parse(at), d: Date.parse(at) });
});

test('見るジョブと段の名前が、本物の workflow にある', () => {
    const wf = (f) => fs.readFileSync(path.join(__dirname, '..', '..', '..', '.github', 'workflows', f), 'utf8');
    assert.ok(wf(SITE_WORKFLOW).includes(`\n  ${SITE_JOB}:\n`));
    assert.ok(wf(SITE_WORKFLOW).includes(`- name: ${SITE_UPLOAD_STEP}\n`));
    for (const s of ['name: "[${{ matrix.project }}] deploy prod"', 'name: "[${{ matrix.project }}] deploy prod（', 'name: cdk diff (prod)', '- name: cdk deploy (prod)']) assert.ok(wf(INFRA_WORKFLOW).includes(s), s);
});

test('全部の先に出たら済み。時刻は最後に出た時。出る先が無ければ、マージした時に済み', () => {
    const both = entry(1, { targets: { site: true, infra: ['a'] } });
    assert.strictEqual(applyDeploys(both, { site: T + HOUR, infra: {} }).doneAt, null);
    assert.strictEqual(applyDeploys(applyDeploys(both, { site: T + HOUR, infra: {} }), { site: null, infra: { a: T + 2 * HOUR } }).doneAt, T + 2 * HOUR);
    assert.strictEqual(applyDeploys(entry(1), { site: T + HOUR, infra: {} }).doneAt, T + HOUR);
    // あとの run でも上げ直されるが、初めて出た時刻を残す
    assert.strictEqual(applyDeploys(applyDeploys(entry(1), { site: T + HOUR, infra: {} }), { site: T + 9 * HOUR, infra: {} }).doneAt, T + HOUR);
    assert.strictEqual(applyDeploys(entry(1, { targets: { site: false, infra: [] } }), { site: null, infra: {} }).doneAt, T);
});

test('読む run: 終わった run を古い順に。マージより前のもの・PR の run（外の人の develop という名前のブランチ）は読まない', () => {
    const run = (id, min, o = {}) => ({ id, attempt: 1, sha: 's' + id, event: 'push', status: 'completed', createdAt: T + min * 60_000, ...o });
    const runs = [run(5, 50), run(4, 40, { status: 'in_progress' }), run(3, 30, { event: 'pull_request' }), run(2, 20), run(1, -30)];
    assert.deepStrictEqual(runsToRead(runs, T).map((r) => r.id), [2, 5]);
});

test('終わったものの候補: 終端の Status で、タスク・ほかの人・前に見たもの・古いものは除く', () => {
    const items = [item(1), item(2, { status: 'In Progress' }), item(3, { kind: 'Task' }), item(4, { assignees: ['x'] }), item(5),
        item(6, { closedAt: new Date(T - 8 * DAY).toISOString() }), item(7), item(8, { contentState: 'open', closedAt: null, labels: ['🧱 infra'] })];
    const store = { items: { 5: entry(5) }, checked: { 7: items[6].closedAt }, first: false };
    assert.deepStrictEqual(selectFinishedCandidates(items, { assignee: 'me', now: T, store }).map((x) => x.issue), [1, 8]);
    // 閉じなおしたものは、もう 1 度見る
    assert.deepStrictEqual(selectFinishedCandidates([item(7, { closedAt: new Date(T).toISOString() })], { assignee: 'me', now: T, store }).length, 1);
    // 初めて動かすときは、前の何日分もが一度に「済み」に出ないよう、1 日分だけ
    assert.deepStrictEqual(selectFinishedCandidates([item(1), item(9, { closedAt: new Date(T - 2 * DAY).toISOString() })],
        { assignee: 'me', now: T, store: { items: {}, checked: {}, first: true } }).map((x) => x.issue), [1]);
});

test('マージした PR: いちばん新しいもの。開き直す前に数えた PR は、マージとみなさない', () => {
    const prs = [{ number: 3, state: 'MERGED' }, { number: 9, state: 'CLOSED' }, { number: 7, state: 'MERGED' }];
    assert.strictEqual(mergedPrNumber(prs), 7);
    assert.strictEqual(mergedPrNumber(prs, 7), null);
    assert.strictEqual(mergedPrNumber([{ number: 9, state: 'CLOSED' }]), null);
});

test('開き直したら済みから外し、数えた PR を覚える（D25・D49）。見た日から日がたったものは捨てる。見ていないものは残す', () => {
    const store = { items: { 1: entry(1), 2: entry(2, { doneAt: T, seenOn: '2027-01-01' }), 3: entry(3, { doneAt: T }) }, checked: {}, counted: {} };
    const r = reconcileFinished(store, [item(1, { status: 'In Progress' }), item(2)], { now: T + HOUR });
    assert.deepStrictEqual(Object.keys(r.items), ['2', '3']);
    assert.strictEqual(r.counted[1], 90);
    assert.deepStrictEqual(Object.keys(reconcileFinished(store, [], { now: T + 40 * DAY }).items), ['3']);
    // 閉じる前に読んだ一覧では、開き直したとみなさない
    const just = { ...store, items: { 1: entry(1, { addedAt: T }) } };
    assert.deepStrictEqual(Object.keys(reconcileFinished(just, [item(1, { status: 'In Progress' })], { now: T + HOUR, itemsAt: T - 1 }).items), ['1']);
});

test('長く見ていなかった済みも、見た日の終わりまでは捨てない（D3）', () => {
    const late = T + 20 * DAY; // 2027-01-21 に初めて見た
    const store = { items: { 1: entry(1, { doneAt: T, seenOn: '2027-01-21' }) }, checked: {}, counted: {} };
    assert.deepStrictEqual(Object.keys(reconcileFinished(store, [], { now: late + HOUR }).items), ['1']);
    assert.deepStrictEqual(Object.keys(reconcileFinished(store, [], { now: late + 3 * DAY }).items), []);
});

test('見た日: 済みのものに 1 回だけ付く。日付の形・今日と離れた日は受けない', () => {
    const store = { items: { 1: entry(1, { doneAt: T }), 2: entry(2), 3: entry(3, { doneAt: T, seenOn: '2026-12-31' }) } };
    const r = markSeen(store, [1, 2, 3, 99], '2027-01-01', T);
    assert.deepStrictEqual([r.changed, r.store.items[1].seenOn, r.store.items[2].seenOn, r.store.items[3].seenOn], [[1], '2027-01-01', null, '2026-12-31']);
    for (const bad of ['x', '2027-1-1', '2027-02-31', '2027-01-09', null]) assert.strictEqual(markSeen(store, [1], bad, T), null, String(bad));
});

test('画面に渡すのは、出すものだけ。中の覚え（commit など）は渡さない', () => {
    assert.deepStrictEqual(publicFinished({ items: { 1: entry(1, { url: 'u', priority: 'P1' }) } }),
        [{ issue: 1, title: 't', url: 'u', size: 'small', priority: 'P1', pr: 90, mergedAt: T, doneAt: null, toProd: true, seenOn: null }]);
    assert.strictEqual(publicFinished({ items: { 1: entry(1, { targets: { site: false, infra: [] } }) } })[0].toProd, false);
    assert.deepStrictEqual(publicFinished(null), []);
});

const job = (name, conclusion) => ({ name, conclusion, completed_at: '2027-01-01T05:00:00Z', steps: [] });

test('P1: 失敗と数えるのは、本番に出すジョブと、その前で止めるジョブだけ。取り消し・飛ばし・関係の無いジョブは数えない', () => {
    const none = { site: false, infra: [], select: false };
    assert.deepStrictEqual(runDeployFailures([job(SITE_JOB, 'failure'), job('preview-deploy', 'success')], 'push'), { ...none, site: true });
    assert.deepStrictEqual(runDeployFailures([job(SITE_JOB, 'timed_out')], 'push'), { ...none, site: true });
    // 定期実行の判定が落ちると、デプロイのジョブは飛ばされる
    assert.deepStrictEqual(runDeployFailures([job(RELEASE_GATE_JOB, 'failure'), job(SITE_JOB, 'skipped')], 'schedule'), { ...none, site: true });
    for (const c of ['cancelled', 'skipped', 'success', null]) assert.deepStrictEqual(runDeployFailures([job(SITE_JOB, c), job('[a] deploy prod', c)], 'push'), none, String(c));
    assert.deepStrictEqual(runDeployFailures([job('preview-deploy', 'failure'), job('unit-test-gui', 'failure'), job('prod デプロイの失敗を知らせる', 'failure'), job(SITE_JOB, 'skipped')], 'push'), none);
    assert.deepStrictEqual(runDeployFailures([job('[a] deploy prod', 'failure'), job('[b] deploy prod', 'success'), job('[c] deploy prod（削除・置き換えを含む）', 'failure')], 'push'), { ...none, infra: ['a', 'c'] });
    // stg が 1 つでも落ちると、その run ではどれも prod に出ない。手で stg だけを動かしたときは、本番と関係が無い
    const stg = [job('[a] deploy stg', 'failure'), job('[b] deploy stg', 'success'), job('[${{ matrix.project }}] deploy prod', 'skipped')];
    assert.deepStrictEqual(runDeployFailures(stg, 'push'), { ...none, infra: ['a', 'b'] });
    assert.deepStrictEqual(runDeployFailures(stg, 'workflow_dispatch'), none);
    assert.deepStrictEqual(runDeployFailures([job(INFRA_SELECT_JOB, 'failure')], 'schedule'), { ...none, select: true });
});

test('P1: 失敗を見るジョブの名前が、本物の workflow にある', () => {
    const wf = (f) => fs.readFileSync(path.join(__dirname, '..', '..', '..', '.github', 'workflows', f), 'utf8');
    assert.ok(wf(SITE_WORKFLOW).includes(`\n  ${RELEASE_GATE_JOB}:\n`));
    for (const s of [`name: ${INFRA_SELECT_JOB}\n`, 'name: "[${{ matrix.project }}] deploy stg"']) assert.ok(wf(INFRA_WORKFLOW).includes(s), s);
});

const RUN = { id: 5, sha: 'aaa', event: 'push', createdAt: T, url: 'u5' };
const bad = (o) => ({ site: false, infra: [], select: false, ...o });

test('P1・P2・D40: 失敗は、まだ出ていない先にだけ付く。新しい run の失敗を残し、出たら画面に渡さない', () => {
    const both = entry(1, { targets: { site: true, infra: ['a'] } });
    const f = applyFailures(both, bad({ site: true, infra: ['a', 'z'] }), RUN);
    assert.deepStrictEqual(publicFinished({ items: { 1: f } })[0].failed, [{ where: 'site', projects: [], url: 'u5' }, { where: 'infra', projects: ['a'], url: 'u5' }]);
    // 当たらない失敗では、同じものを返す
    assert.strictEqual(applyFailures(entry(1), bad({ infra: ['a'], select: true }), RUN).failed, undefined);
    const newer = applyFailures(f, bad({ site: true }), { ...RUN, createdAt: T + HOUR, url: 'u6' });
    assert.strictEqual(applyFailures(newer, bad({ site: true }), RUN).failed.site.url, 'u6');
    // エディタだけ出たら、残るのはサーバーの失敗だけ。出た先のあとの失敗は、別の変更のもの
    const half = applyDeploys(f, { site: T + HOUR, infra: {} });
    assert.deepStrictEqual(publicFinished({ items: { 1: applyFailures(half, bad({ site: true }), RUN) } })[0].failed.map((x) => x.where), ['infra']);
    const done = applyDeploys(half, { site: null, infra: { a: T + HOUR } });
    assert.ok(!('failed' in publicFinished({ items: { 1: applyFailures(done, bad({ site: true, infra: ['a'] }), RUN) } })[0]));
});

test('P1: 対象を選ぶ段の失敗は、定期実行なら待っている infra の全部、push ならその commit のものだけに当たる', () => {
    const e = entry(1, { targets: { site: false, infra: ['a'] } });
    assert.ok(applyFailures(e, bad({ select: true }), { ...RUN, sha: 'zzz', event: 'schedule' }).failed);
    assert.ok(applyFailures(e, bad({ select: true }), RUN).failed);
    assert.ok(!applyFailures(e, bad({ select: true }), { ...RUN, sha: 'zzz' }).failed);
});

test('G1: 記録を残す日数は、画面に出す日数より短くならない（画面の日数を 10 に変えても）', () => {
    assert.ok(KEEP_DAYS >= finishedDays() + 2);
    const at = require.resolve('../src/finished');
    const view = require('../src/monitor-finished');
    const saved = [require.cache[at], view.finishedDays];
    try {
        delete require.cache[at];
        view.finishedDays = () => 10;
        assert.ok(require('../src/finished').KEEP_DAYS >= 12);
    } finally {
        [require.cache[at], view.finishedDays] = saved;
    }
});
