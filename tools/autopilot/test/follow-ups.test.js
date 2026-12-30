'use strict';
// レビューで出た follow-up の Issue を、人間の操作なしで autopilot に乗せる（#3785）
const test = require('node:test');
const assert = require('node:assert');

const { validateResult } = require('../src/contract');
const {
    EPIC_WAIT_PRIOR_LABEL, EPIC_WAIT_FIELD, followUpEnrollPlan, normalizeFollowUps, directiveIssuesToForget,
    AUTOPILOT_LABEL, HITL_LABEL, INFRA_LABEL, FOLLOW_UP_MODES,
} = require('../src/phases');
const daemon = require('../src/daemon');

const base = { issue: 10, phase: 'review', signal: 'done', summary: 's', hitl: true };

test('contract: followUps は任意。正しい形なら通る', () => {
    assert.ok(validateResult(base).ok);
    const r = validateResult({ ...base, followUps: [{ number: 11 }, { number: 12, size: 'middle', sameCode: false, mode: 'autopilot' }] });
    assert.deepStrictEqual(r.errors, []);
});

test('contract: followUps は hitl の結果にも書ける（address-review の出口 (c)）', () => {
    const r = validateResult({ issue: 10, phase: 'address-review', signal: 'hitl', summary: 's', reason: 'r', followUps: [{ number: 11 }] });
    assert.ok(r.ok, r.errors.join(';'));
});

test('contract: followUps の不正な形を落とす', () => {
    const bad = (followUps) => validateResult({ ...base, followUps }).ok;
    assert.strictEqual(bad({}), false);
    assert.strictEqual(bad([{}]), false);
    assert.strictEqual(bad([{ number: 0 }]), false);
    assert.strictEqual(bad([{ number: 11, size: 'huge' }]), false);
    assert.strictEqual(bad([{ number: 11, mode: 'later' }]), false);
    assert.strictEqual(bad([{ number: 11, sameCode: 'yes' }]), false);
    // ask は質問が必須
    assert.strictEqual(bad([{ number: 11, mode: 'ask' }]), false);
    const evaluation = { earlier: '無かった（探した言葉: 旗・始め方）', teacher: '旗の場所を口で指示するので、消えると案内が通らない', student: '旗を探して押せないと、作品を動かせずに止まる',
        options: { a: 'いまの指示のまま動かせる', b: '別の始め方を教え直す' }, basis: '先生の口での指示が変わらないため', learned: '無い',
        humanOnly: '授業での始め方を変えるかどうかの選択なので' };
    assert.strictEqual(bad([{ number: 11, mode: 'ask', questions: [{ id: 'q1', text: 't', options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }], recommended: 'a', evaluation }] }]), true);
    // 質問は ask のときだけ
    assert.strictEqual(bad([{ number: 11, questions: [{ id: 'q1', text: 't', options: [{ key: 'a', label: 'A' }] }] }]), false);
});

test('FOLLOW_UP_MODES は autopilot / ask / human-task / epic / deferred', () => {
    assert.deepStrictEqual([...FOLLOW_UP_MODES], ['autopilot', 'ask', 'human-task', 'epic', 'deferred']);
});

test('normalizeFollowUps: 正の整数の番号だけ・重複は前を残す・親の番号は除く', () => {
    const out = normalizeFollowUps({ issue: 10, followUps: [{ number: 11 }, { number: '12' }, { number: 11, size: 'large' }, { number: 10 }, null, { number: -1 }] });
    assert.deepStrictEqual(out.map((f) => f.number), [11, 12]);
    assert.strictEqual(out[0].mode, 'autopilot');
    assert.deepStrictEqual(normalizeFollowUps(null), []);
    assert.deepStrictEqual(normalizeFollowUps({ followUps: 'x' }), []);
});

const ctx0 = {
    parentIssue: 10, parentBase: 'develop', defaultBase: 'develop', topicExists: null, parentPrOpen: true,
    body: '何が問題か', labels: [], assignees: [], existing: {}, assignee: 'takaokouji',
};

test('plan: 既定は Sprint Backlog・Kind=Issue・Size=small・担当・🤖。🙋 なし', () => {
    const p = followUpEnrollPlan({ number: 11 }, ctx0);
    assert.deepStrictEqual(p.intents, [
        { field: 'Status', value: 'Sprint Backlog' },
        { field: 'Kind', value: 'Issue' },
        { field: 'Size', value: 'small' },
    ]);
    assert.deepStrictEqual(p.addLabels, [AUTOPILOT_LABEL]);
    assert.deepStrictEqual(p.addAssignees, ['takaokouji']);
    assert.strictEqual(p.hitl, false);
    assert.strictEqual(p.questions, null);
});

test('plan: worker の見立ての size を使う', () => {
    const p = followUpEnrollPlan({ number: 11, size: 'middle' }, ctx0);
    assert.deepStrictEqual(p.intents[2], { field: 'Size', value: 'middle' });
});

test('plan: 既に値が入っているフィールド・ラベル・担当は上書きしない', () => {
    const p = followUpEnrollPlan({ number: 11 }, {
        ...ctx0, existing: { status: 'In Progress', kind: 'Issue', size: 'large' },
        labels: [AUTOPILOT_LABEL], assignees: ['someone'],
    });
    assert.deepStrictEqual(p.intents, []);
    assert.deepStrictEqual(p.addLabels, []);
    assert.deepStrictEqual(p.addAssignees, []);
});

test('plan: daemon の担当が分からなければ担当は付けない', () => {
    const p = followUpEnrollPlan({ number: 11 }, { ...ctx0, assignee: null });
    assert.deepStrictEqual(p.addAssignees, []);
});

test('plan: 親が develop 宛てなら base を書かない。親の PR が開いていて同じコードなら after を書く', () => {
    const p = followUpEnrollPlan({ number: 11 }, ctx0);
    assert.strictEqual(p.base, null);
    assert.strictEqual(p.after, 10);
    assert.strictEqual(p.bodyPrefix, 'autopilot-after: #10');
});

test('plan: sameCode=false なら after を書かない', () => {
    const p = followUpEnrollPlan({ number: 11, sameCode: false }, ctx0);
    assert.strictEqual(p.after, null);
    assert.strictEqual(p.bodyPrefix, null);
});

test('plan: 親の PR が無い（マージ済み・まだ無い）なら after を書かない', () => {
    const p = followUpEnrollPlan({ number: 11 }, { ...ctx0, parentPrOpen: false });
    assert.strictEqual(p.after, null);
});

test('plan: 親が topic 宛てで topic がまだあれば、同じ topic 宛てにする', () => {
    for (const topicExists of [true, null]) {
        const p = followUpEnrollPlan({ number: 11 }, { ...ctx0, parentBase: 'topic/foo-1', topicExists });
        assert.strictEqual(p.base, 'topic/foo-1');
        assert.strictEqual(p.bodyPrefix, 'autopilot-base: topic/foo-1\nautopilot-after: #10');
    }
});

test('plan: topic がもう消えていれば develop 宛て（base を書かない）', () => {
    const p = followUpEnrollPlan({ number: 11, sameCode: false }, { ...ctx0, parentBase: 'topic/foo-1', topicExists: false });
    assert.strictEqual(p.base, null);
    assert.strictEqual(p.bodyPrefix, null);
});

test('plan: 🧱 infra の follow-up は topic 宛てにしない（infra-first）', () => {
    const p = followUpEnrollPlan({ number: 11, sameCode: false }, { ...ctx0, parentBase: 'topic/foo-1', topicExists: true, labels: [INFRA_LABEL] });
    assert.strictEqual(p.base, null);
});

test('plan: 本文に既にディレクティブがあれば足さない（冪等）', () => {
    const p = followUpEnrollPlan({ number: 11 }, {
        ...ctx0, parentBase: 'topic/foo-1', topicExists: true,
        body: 'autopilot-base: topic/other\nautopilot-after: #10\n本文',
    });
    assert.strictEqual(p.base, 'topic/other');
    assert.strictEqual(p.after, 10);
    assert.strictEqual(p.bodyPrefix, null);
});

test('plan: ask は Sprint Backlog + 🙋 + 質問', () => {
    const questions = [{ id: 'q1', text: 't', options: [{ key: 'a', label: 'A' }], recommended: 'a' }];
    const p = followUpEnrollPlan({ number: 11, mode: 'ask', questions, reason: '仕様の選択' }, ctx0);
    assert.strictEqual(p.intents[0].value, 'Sprint Backlog');
    assert.deepStrictEqual(p.addLabels, [AUTOPILOT_LABEL, HITL_LABEL]);
    assert.strictEqual(p.hitl, true);
    assert.deepStrictEqual(p.questions, questions);
    assert.strictEqual(p.reason, '仕様の選択');
});

test('plan: human-task は Backlog + 🙋（人間がする作業）。after は書かない', () => {
    const p = followUpEnrollPlan({ number: 11, mode: 'human-task' }, ctx0);
    assert.strictEqual(p.intents[0].value, 'Backlog');
    assert.ok(p.addLabels.includes(HITL_LABEL));
    assert.strictEqual(p.hitl, true);
    assert.strictEqual(p.after, null);
});

test('plan: 既に 🙋 が付いていれば足さない', () => {
    const p = followUpEnrollPlan({ number: 11, mode: 'human-task' }, { ...ctx0, labels: [HITL_LABEL] });
    assert.deepStrictEqual(p.addLabels, [AUTOPILOT_LABEL]);
    assert.strictEqual(p.hitl, true);
});

test('directiveIssuesToForget: follow-up の本文も取り直す', () => {
    assert.deepStrictEqual(directiveIssuesToForget(10, { followUps: [{ number: 11 }, { number: 10 }] }), [10, 11]);
});

function fakeDeps(over = {}) {
    const calls = { add: [], intents: [], labels: [], assignees: [], bodies: [], questions: [], branch: [], order: [] };
    const metas = over.metas || { 11: { body: '本文', labels: [], assignees: [], state: 'OPEN' } };
    const deps = {
        token: 'bot',
        readToken: 'read',
        listItems: async () => over.items || [],
        addIssue: async (_o, _p, _r, n) => { calls.add.push(n); calls.order.push('addIssue'); return `item-${n}`; },
        applyIntents: async (_c, itemId, intents) => {
            calls.intents.push([itemId, intents]); calls.order.push('applyIntents');
            return intents.map((i) => `${i.field}=${i.value}`);
        },
        getIssueMeta: async (_r, n) => metas[n],
        editLabels: async (_r, n, type, diff) => { calls.labels.push([n, type, diff]); calls.order.push('editLabels'); },
        addAssignees: async (_r, n, logins) => { calls.assignees.push([n, logins]); calls.order.push('addAssignees'); },
        updateIssueBody: async (_r, n, body) => { calls.bodies.push([n, body]); calls.order.push('updateIssueBody'); },
        branchExists: async (_r, b) => { calls.branch.push(b); return over.branchExists === undefined ? true : over.branchExists; },
        recordQuestions: async (n, result) => { calls.questions.push([n, result]); calls.order.push('recordQuestions'); },
    };
    return { deps, calls };
}

const cfg = { owner: 'o', project: 4, repo: 'o/r', projectId: 'P', fields: {}, assignee: 'takaokouji' };

test('applyFollowUpEnroll: Project に入れ、フィールド・ラベル・担当・本文をそろえる', async () => {
    const { deps, calls } = fakeDeps();
    const logs = [];
    await daemon.applyFollowUpEnroll({ ...base, followUps: [{ number: 11 }] },
        { parentBase: 'topic/x-1', parentPrOpen: true }, cfg, (m) => logs.push(m), deps);
    assert.deepStrictEqual(calls.add, [11]);
    assert.deepStrictEqual(calls.intents[0][1].map((i) => i.value), ['Sprint Backlog', 'Issue', 'small']);
    assert.deepStrictEqual(calls.labels, [[11, 'issue', { add: [AUTOPILOT_LABEL] }]]);
    assert.deepStrictEqual(calls.assignees, [[11, ['takaokouji']]]);
    assert.deepStrictEqual(calls.bodies, [[11, 'autopilot-base: topic/x-1\nautopilot-after: #10\n\n本文']]);
    assert.deepStrictEqual(calls.branch, ['topic/x-1']);
    assert.deepStrictEqual(calls.questions, []);
});

test('applyFollowUpEnroll: 本文のディレクティブと 🙋 を書いてから Sprint Backlog・担当にする（途中で拾われない）', async () => {
    // 担当つきの Sprint Backlog（🙋 なし）は次の tick で dispatch される。先に本文の autopilot-after / base と
    // 🙋 を書いておかないと、待たずに develop 宛てで着手しうる
    const { deps, calls } = fakeDeps();
    const questions = [{ id: 'q1', text: 't', options: [{ key: 'a', label: 'A' }], recommended: 'a' }];
    await daemon.applyFollowUpEnroll({ ...base, followUps: [{ number: 11, mode: 'ask', questions }] },
        { parentBase: 'topic/x-1', parentPrOpen: true }, cfg, () => {}, deps);
    assert.deepStrictEqual(calls.order,
        ['updateIssueBody', 'editLabels', 'recordQuestions', 'addIssue', 'applyIntents', 'addAssignees']);
});

test('applyFollowUpEnroll: develop 宛てならブランチを確かめない', async () => {
    const { deps, calls } = fakeDeps();
    await daemon.applyFollowUpEnroll({ ...base, followUps: [{ number: 11, sameCode: false }] },
        { parentBase: 'develop', parentPrOpen: true }, cfg, () => {}, deps);
    assert.deepStrictEqual(calls.branch, []);
    assert.deepStrictEqual(calls.bodies, []);
});

test('applyFollowUpEnroll: ask は 🙋 を付けて質問を記録する', async () => {
    const { deps, calls } = fakeDeps();
    const questions = [{ id: 'q1', text: 't', options: [{ key: 'a', label: 'A' }], recommended: 'a' }];
    await daemon.applyFollowUpEnroll({ ...base, followUps: [{ number: 11, mode: 'ask', questions, reason: 'r' }] },
        { parentBase: 'develop', parentPrOpen: false }, cfg, () => {}, deps);
    assert.deepStrictEqual(calls.labels[0][2].add, [AUTOPILOT_LABEL, HITL_LABEL]);
    assert.strictEqual(calls.questions.length, 1);
    assert.strictEqual(calls.questions[0][0], 11);
    assert.strictEqual(calls.questions[0][1].signal, 'hitl');
    assert.deepStrictEqual(calls.questions[0][1].questions, questions);
});

test('applyFollowUpEnroll: 閉じた follow-up は入れない。1 件の失敗はほかを止めない', async () => {
    const { deps, calls } = fakeDeps({ metas: {
        11: { body: '', labels: [], assignees: [], state: 'CLOSED' },
        13: { body: '', labels: [], assignees: [], state: 'OPEN' },
    } });
    deps.getIssueMeta = async (_r, n) => {
        if (n === 12) throw new Error('boom');
        return { 11: { body: '', labels: [], assignees: [], state: 'CLOSED' }, 13: { body: '', labels: [], assignees: [], state: 'OPEN' } }[n];
    };
    const logs = [];
    await daemon.applyFollowUpEnroll({ ...base, followUps: [{ number: 11 }, { number: 12 }, { number: 13, sameCode: false }] },
        { parentBase: 'develop', parentPrOpen: true }, cfg, (m) => logs.push(m), deps);
    assert.deepStrictEqual(calls.add, [13]);
    assert.ok(logs.some((l) => /#12/.test(l) && /boom/.test(l)));
});

test('applyFollowUpEnroll: followUps が無ければ何もしない', async () => {
    const { deps, calls } = fakeDeps();
    await daemon.applyFollowUpEnroll(base, { parentBase: 'develop', parentPrOpen: true }, cfg, () => {}, deps);
    assert.deepStrictEqual(calls.add, []);
});

test('applyFollowUpEnroll: フォローアップの EPIC は Backlog に入れ、待ちのラベルと元の EPIC の番号を付ける', async () => {
    const metas = { 80: { body: '<!-- autopilot-followup-epic of=#5 -->', labels: [], assignees: [], state: 'OPEN' } };
    const { deps, calls } = fakeDeps({ metas });
    const r = await daemon.applyFollowUpEnroll({ ...base, followUps: [{ number: 80, mode: 'epic' }] }, {}, cfg, () => {}, deps);
    assert.deepStrictEqual(calls.intents[0][1].map((i) => i.value), ['Backlog', 'EPIC', 'EPIC Decomposed']);
    assert.deepStrictEqual(calls.labels.at(-1), [80, 'issue', { add: [EPIC_WAIT_PRIOR_LABEL] }]);
    assert.strictEqual(calls.intents[1][1][0].field, EPIC_WAIT_FIELD);
    assert.match(calls.intents[1][1][0].value, /^#5 /); // レビューした子（#10）ではなく、元の EPIC
    assert.deepStrictEqual(r, { failed: [] });
});

test('applyFollowUpEnroll: 待ちのラベル・列の名前が変わっていても、Project には入れる', async () => {
    const metas = { 80: { body: '<!-- autopilot-followup-epic of=#5 -->', labels: [], assignees: [], state: 'OPEN' } };
    const { deps, calls } = fakeDeps({ metas });
    const { editLabels, applyIntents } = deps;
    deps.editLabels = async (r, n, t, d) => { if (d.add.includes(EPIC_WAIT_PRIOR_LABEL)) throw new Error('no label'); return editLabels(r, n, t, d); };
    deps.applyIntents = async (c, id, i) => { if (i[0].field === EPIC_WAIT_FIELD) throw new Error('unknown field'); return applyIntents(c, id, i); };
    const logs = [];
    const r = await daemon.applyFollowUpEnroll({ ...base, followUps: [{ number: 80, mode: 'epic' }] }, {}, cfg, (m) => logs.push(m), deps);
    assert.strictEqual(calls.intents[0][1][0].value, 'Backlog');
    assert.deepStrictEqual(calls.assignees, [[80, ['takaokouji']]]);
    assert.strictEqual(logs.filter((m) => /no label|unknown field/.test(m)).length, 2);
    assert.deepStrictEqual(r, { failed: [] });
});

test('applyFollowUpEnroll: 入れられなかった番号を返す', async () => {
    const { deps } = fakeDeps();
    deps.addIssue = async () => { throw new Error('x'); };
    const r = await daemon.applyFollowUpEnroll({ ...base, followUps: [{ number: 11 }] }, {}, cfg, () => {}, deps);
    assert.deepStrictEqual(r, { failed: [11] });
});
