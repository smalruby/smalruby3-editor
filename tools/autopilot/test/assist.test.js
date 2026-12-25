'use strict';
/**
 * worker が人間のサポートやセッションでの共同作業を頼む（`hitlKind:"assist"` + `assist`・#3821）。
 * 状態は増やさない（Blocked + 🙋 のまま）。頼みは質問の置き場に「1 問の質問」として載せ、
 * 「済んだ」「AI のおすすめで進めて」は答えの道（POST /answer → AUTOPILOT_ANSWERS_FILE）をそのまま通る。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const { validateResult } = require('../src/contract');
const {
    assistToQuestions, renderMonitorQuestionsComment, planMonitorQuestionsComment, monitorQuestionsView,
    renderMonitorAnswersForPrompt, ASSIST_QUESTION_ID, HITL_LABEL,
} = require('../src/phases');
const { createAnswerStore, recordHitlQuestions, answerOnce } = require('../src/monitor-answers');
const { inboxModel, inboxAskCount, INBOX_CLIENT_FNS } = require('../src/monitor-inbox');
const { assistHandoffText, assistSummary, hostHandoffText, ASSIST_CLIENT_FNS } = require('../src/monitor-assist');
const { resolveRunOutcome, HITL_KINDS, EPIC_CHILD_ALLOWED_HITL } = require('../src/epic-flow');
const { VALID_HITL_KINDS } = require('../src/contract');

const HUMAN = {
    kind: 'human', what: 'OAuth 同意画面に scope classroom.topics を足してほしい', estimateMin: 5,
    steps: ['Google Cloud のコンソールで OAuth 同意画面を開く', '「スコープを追加」で classroom.topics を選んで保存する'],
    verify: '一覧に classroom.topics が出ていれば済み', doneSay: '「済んだ」を押す',
    aheadDone: '投稿済みの記録だけを先に作った', fallback: 'トピックを使わず、題名の頭に単元名を付けて投稿する',
};
const SESSION = { kind: 'session', what: '人間のログインを借りて Classroom への投稿を確かめたい', estimateMin: 20 };
const base = { issue: 3819, phase: 'implement', signal: 'hitl', summary: 's', reason: 'scope が要る', hitlKind: 'assist' };

// ---- contract ----

test('validateResult: hitl with hitlKind=assist and assist passes', () => {
    assert.deepEqual(validateResult({ ...base, assist: HUMAN }), { ok: true, errors: [] });
    assert.deepEqual(validateResult({ ...base, assist: SESSION }), { ok: true, errors: [] });
});

test('validateResult: assist needs signal=hitl and hitlKind=assist, and the reverse', () => {
    assert.equal(validateResult({ ...base, signal: 'done', assist: HUMAN }).ok, false);
    assert.equal(validateResult({ ...base, hitlKind: 'environment', assist: HUMAN }).ok, false);
    assert.equal(validateResult({ ...base }).ok, false); // hitlKind=assist なのに assist が無い
});

test('validateResult: assist shape is checked', () => {
    const bad = (a) => validateResult({ ...base, assist: { ...HUMAN, ...a } });
    assert.equal(bad({ kind: 'robot' }).ok, false);
    assert.equal(bad({ what: '' }).ok, false);
    assert.equal(bad({ steps: 'x' }).ok, false);
    assert.equal(bad({ steps: [1] }).ok, false);
    assert.equal(bad({ estimateMin: 0 }).ok, false);
    assert.equal(bad({ fallback: 3 }).ok, false);
    assert.equal(validateResult({ ...base, assist: 'x' }).ok, false);
});

test('validateResult: assist and questions are exclusive', () => {
    const questions = [{ id: 'q1', text: 't', options: [{ key: 'a', label: 'A' }] }];
    assert.equal(validateResult({ ...base, assist: HUMAN, questions }).ok, false);
});

test('hitlKind assist is paired in contract.js and epic-flow.js, and allowed for EPIC children', () => {
    assert.ok(VALID_HITL_KINDS.includes('assist'));
    assert.ok(HITL_KINDS.includes('assist'));
    assert.ok(EPIC_CHILD_ALLOWED_HITL.has('assist'));
    const r = resolveRunOutcome({ ...base, phase: 'review', assist: HUMAN }, { epicFlow: true });
    assert.deepEqual(r.warnings, []);
});

// ---- 頼みを質問の形にする ----

test('assistToQuestions: one question with done (+ fallback when given)', () => {
    const [q] = assistToQuestions(HUMAN);
    assert.equal(q.id, ASSIST_QUESTION_ID);
    assert.equal(q.text, HUMAN.what);
    assert.deepEqual(q.options.map((o) => o.key), ['done', 'fallback']);
    assert.equal(q.options[1].desc, HUMAN.fallback);
    assert.equal(q.recommended, undefined); // 推奨で自動に進めない
    const [s] = assistToQuestions(SESSION);
    assert.deepEqual(s.options.map((o) => o.key), ['done']);
    assert.match(s.options[0].label, /セッション/);
});

test('renderMonitorQuestionsComment: assist shows the request, steps and what was done ahead', () => {
    const body = renderMonitorQuestionsComment(3819, 1, assistToQuestions(HUMAN), { phase: 'implement', reason: 'r', assist: HUMAN });
    assert.ok(body.startsWith('<!-- autopilot-monitor-questions issue=3819 round=1 -->'));
    assert.match(body, /🤝 autopilot から手伝いの頼み/);
    assert.match(body, /人間の手が要る/);
    assert.match(body, /1\. Google Cloud のコンソール/);
    assert.match(body, /先に進めたこと: 投稿済みの記録/);
    assert.match(body, /約 5 分/);
    assert.match(body, /`fallback` AI のおすすめで進めて/);
    const s = renderMonitorQuestionsComment(3813, 1, assistToQuestions(SESSION), { phase: 'implement', assist: SESSION });
    assert.match(s, /セッションで一緒に/);
});

test('planMonitorQuestionsComment: the same assist is not written twice', () => {
    const qs = assistToQuestions(HUMAN);
    const first = planMonitorQuestionsComment([], 3819, qs, { phase: 'implement', assist: HUMAN });
    const again = planMonitorQuestionsComment([{ id: 1, body: first.body }], 3819, qs, { phase: 'implement', assist: HUMAN });
    assert.equal(again.action, 'skip');
});

test('renderMonitorAnswersForPrompt: tells the worker the human finished the request', () => {
    const entry = { round: 1, phase: 'implement', assist: HUMAN, questions: assistToQuestions(HUMAN),
        records: [{ q: 'assist', key: 'done', label: '済んだ', note: null }] };
    const md = renderMonitorAnswersForPrompt(3819, entry);
    assert.match(md, /人間が頼み（人間の手が要る）を済ませました/);
    const fb = renderMonitorAnswersForPrompt(3819, { ...entry, records: [{ q: 'assist', key: 'fallback', label: 'x', note: null }] });
    assert.match(fb, /は取り下げになりました/);
    assert.match(fb, /トピックを使わず/);
});

// ---- 置き場と答え ----

const fakeIo = (calls) => ({
    botToken: async () => 'bot', readToken: async () => 'read',
    applyCommentPlans: async (repo, n, planFn) => { const plans = planFn([]); calls.push(['comments', n, plans.map((p) => p.body)]); return plans; },
    getIssueLabels: async () => [HITL_LABEL], findPrForIssue: async () => null, editLabels: async () => {},
});

test('recordHitlQuestions: an assist result is stored as one question with the request', async () => {
    const calls = [];
    const store = createAnswerStore();
    const r = await recordHitlQuestions(3819, { ...base, assist: HUMAN }, { cfg: { repo: 'o/r' }, store, log: () => {} }, fakeIo(calls));
    assert.deepEqual(r, { recorded: true, round: 1, action: 'post' });
    assert.match(calls[0][2][0], /手伝いの頼み/);
    assert.deepEqual(store.get(3819).assist, HUMAN);
    const [v] = store.list();
    assert.deepEqual(v.assist, HUMAN);
    // 「済んだ」は答えの道を通る
    const a = await answerOnce({ store, onProceed: async () => ({ status: 200 }) },
        { issue: 3819, answers: [{ q: 'assist', key: 'done' }], proceed: true });
    assert.equal(a.status, 200);
    assert.equal(store.get(3819).status, 'answered');
});

test('monitorQuestionsView: plain questions have assist null', () => {
    const v = monitorQuestionsView({ 1: { issue: 1, round: 1, questions: assistToQuestions(SESSION), status: 'open' } });
    assert.equal(v[0].assist, null);
});

// ---- モニター ----

test('inboxModel: open assists go to their own list, not to questions', () => {
    const q = { issue: 1, status: 'open', questions: [{ id: 'q1', text: 't', options: [] }], assist: null };
    const a = { issue: 2, status: 'open', questions: assistToQuestions(HUMAN), assist: HUMAN };
    const done = { issue: 3, status: 'answered', questions: assistToQuestions(SESSION), assist: SESSION };
    const m = inboxModel({ items: [], monitorQuestions: [q, a, done] }, null);
    assert.deepEqual(m.questions.map((x) => x.issue), [1]);
    assert.deepEqual(m.assists.map((x) => x.issue), [2]);
    assert.deepEqual(m.answered.map((x) => x.issue), [3]);
});

test('inboxAskCount: assists count toward the desk even when there are no questions', () => {
    // 頼みだけのときに作業机が「載っているものはありません」・0 件にならない
    const a = { issue: 2, status: 'open', questions: assistToQuestions(HUMAN), assist: HUMAN };
    const q = { issue: 1, status: 'open', questions: [{ id: 'q1', text: 't', options: [] }], assist: null };
    assert.equal(inboxAskCount(inboxModel({ items: [], monitorQuestions: [a] }, null)), 1);
    assert.equal(inboxAskCount(inboxModel({ items: [], monitorQuestions: [a, q] }, null)), 2);
    assert.equal(inboxAskCount(inboxModel({ items: [], monitorQuestions: [] }, null)), 0);
    assert.equal(inboxAskCount(null), 0);
    assert.ok(INBOX_CLIENT_FNS.includes(inboxAskCount));
});

test('assistSummary: one line with who and the estimate', () => {
    assert.deepEqual(assistSummary(HUMAN), { chip: '🤝 人間の手が要る', who: '人間向け', estimate: '約 5 分', tone: 'hand' });
    assert.deepEqual(assistSummary({ kind: 'session', what: 'x' }), { chip: '🤝 セッションで一緒に', who: 'セッション向け', estimate: '', tone: 'check' });
});

test('assistHandoffText: issue, request, steps and how to give it back to autopilot', () => {
    const t = assistHandoffText({ issue: 3813, title: '課題の配布を投稿する', assist: { ...SESSION, steps: ['ログインする'], verify: '見える', aheadDone: 'API まで済ませた' } });
    assert.match(t, /#3813 課題の配布を投稿する/);
    assert.match(t, /頼み: 人間のログインを借りて/);
    assert.match(t, /ここまで: API まで済ませた/);
    assert.match(t, /1\. ログインする/);
    assert.match(t, /確かめ方: 見える/);
    assert.match(t, /Sprint Backlog/);
    assert.match(t, /🙋/);
    assert.match(assistHandoffText({ issue: 1, title: '', assist: { kind: 'session', what: 'x' } }), /ここまで: なし/);
});

test('ASSIST_CLIENT_FNS can be embedded (no outer references)', () => {
    // eslint-disable-next-line no-new-func
    const fns = new Function(`${ASSIST_CLIENT_FNS.map((f) => f.toString()).join('\n')}; return { assistHandoffText, assistSummary };`)();
    assert.match(fns.assistHandoffText({ issue: 1, title: 't', assist: SESSION }), /#1 t/);
});

// ---- ホストの Claude に頼む（kind:"host"・#4239） ----

const SHA = 'a'.repeat(64);
const HOST = {
    kind: 'host', what: 'Search Console の月次の数字を読んでほしい', estimateMin: 10,
    instructions: 'notes/host-handoff/0123456789abcdef/INSTRUCTIONS.md', sha256: SHA,
    aheadDone: '測る項目の一覧を作った',
};

test('validateResult: assist kind=host needs the instructions path and sha256', () => {
    assert.deepEqual(validateResult({ ...base, assist: HOST }), { ok: true, errors: [] });
    const bad = (a) => validateResult({ ...base, assist: { ...HOST, ...a } }).ok;
    assert.equal(bad({ sha256: undefined }), false);
    assert.equal(bad({ sha256: 'A'.repeat(64) }), false); // 小文字の 16 進だけ
    assert.equal(bad({ sha256: 'a'.repeat(63) }), false);
    assert.equal(bad({ instructions: undefined }), false);
    assert.equal(bad({ instructions: 'notes/host-handoff/short/INSTRUCTIONS.md' }), false); // 推測できない名前（16 進 16 字以上）
    assert.equal(bad({ instructions: 'notes/host-handoff/0123456789abcdef/../x/INSTRUCTIONS.md' }), false);
    assert.equal(bad({ instructions: '/app/notes/host-handoff/0123456789abcdef/INSTRUCTIONS.md' }), false);
    assert.equal(bad({ instructions: 'notes/host-handoff/0123456789abcdef/RESULT.md' }), false);
    // host でない頼みには書けない
    assert.equal(validateResult({ ...base, assist: { ...HUMAN, sha256: SHA } }).ok, false);
    assert.equal(validateResult({ ...base, assist: { ...SESSION, instructions: HOST.instructions } }).ok, false);
});

test('assistToQuestions: a host request is finished when the host Claude wrote RESULT.md', () => {
    const [q] = assistToQuestions(HOST);
    assert.deepEqual(q.options.map((o) => o.key), ['done']);
    assert.match(q.options[0].label, /ホスト/);
    assert.equal(q.recommended, undefined);
});

test('renderMonitorQuestionsComment: a host request shows what, why, the instructions path and sha256', () => {
    const body = renderMonitorQuestionsComment(4239, 1, assistToQuestions(HOST), { phase: 'implement', reason: 'GA4 はホストでしか読めない', assist: HOST });
    assert.ok(body.startsWith('<!-- autopilot-monitor-questions issue=4239 round=1 -->'));
    assert.match(body, /🖥 autopilot からホストへの頼み/);
    assert.match(body, /頼み: Search Console/);
    assert.match(body, /理由: GA4 はホストでしか読めない/);
    assert.match(body, /path\/to\/smalruby3-editor\/notes\/host-handoff\/0123456789abcdef\/INSTRUCTIONS\.md/);
    assert.match(body, new RegExp(`sha256: \`${SHA}\``));
    assert.match(body, /全文/); // 指示書の全文を人間に見せる（q2 の b）
    assert.match(body, /RESULT\.md/);
});

test('renderMonitorAnswersForPrompt: after the host request, the worker reads RESULT.md, checks it and removes the directory', () => {
    const entry = { round: 1, phase: 'implement', assist: HOST, questions: assistToQuestions(HOST),
        records: [{ q: 'assist', key: 'done', label: 'x', note: null }] };
    const md = renderMonitorAnswersForPrompt(4239, entry);
    assert.match(md, /ホストの Claude が頼み（ホストに頼む）を済ませました/);
    assert.match(md, /notes\/host-handoff\/0123456789abcdef\/RESULT\.md/);
    assert.match(md, /ディレクトリごと消/);
});

test('assistSummary: a host request has its own chip in the human-work color', () => {
    assert.deepEqual(assistSummary(HOST), { chip: '🖥 ホストに頼む', who: 'ホストの Claude 向け', estimate: '約 10 分', tone: 'hand' });
});

test('hostHandoffText: the prompt for the host Claude checks sha256 and shows the whole instructions first', () => {
    const t = hostHandoffText({ issue: 4239, title: 'SEO の月次', assist: HOST });
    assert.match(t, /#4239 SEO の月次/);
    assert.match(t, /指示書: path\/to\/smalruby3-editor\/notes\/host-handoff\/0123456789abcdef\/INSTRUCTIONS\.md/);
    assert.match(t, new RegExp(`sha256: ${SHA}`));
    assert.match(t, /shasum -a 256/);
    assert.match(t, /一致しなければ何もせず/);
    assert.match(t, /全文/);
    assert.match(t, /コマンドの一覧/);
    assert.match(t, /承認/);
    assert.match(t, /RESULT\.md/);
    assert.match(t, /秘密の値/);
    assert.match(t, /autopilot を動かさない/);
    // 埋め込める（モジュールの外を参照しない）
    assert.ok(ASSIST_CLIENT_FNS.includes(hostHandoffText));
    // eslint-disable-next-line no-new-func
    const fns = new Function(`${ASSIST_CLIENT_FNS.map((f) => f.toString()).join('\n')}; return { hostHandoffText };`)();
    assert.equal(fns.hostHandoffText({ issue: 4239, title: 'SEO の月次', assist: HOST }), t);
});

test('monitor: the assist row has the host button and copies hostHandoffText for kind=host', () => {
    const { MONITOR_HTML } = require('../src/monitor');
    // 自前の HTML から script の中身を切り出す（正規表現で HTML を読まない）
    const script = MONITOR_HTML.slice(MONITOR_HTML.indexOf('<script>') + '<script>'.length, MONITOR_HTML.lastIndexOf('</script>'));
    assert.match(script, /data-testid="inbox-assist-host">ホストに頼む</);
    assert.match(script, /function hostHandoffText/);
    assert.match(script, /kind === 'host' \? hostHandoffText : assistHandoffText/);
});

test('host request: RESULT.md must not carry production data or personal information into the container', () => {
    // RESULT.md はコンテナの中（共有の checkout の notes/）に置かれ、worker が読む。本番のデータ・個人情報を写すと、
    // 「コンテナでは本番のデータを見ない」（.claude/rules/host-handoff.md）を破る
    const t = hostHandoffText({ issue: 4239, title: 'SEO の月次', assist: HOST });
    assert.match(t, /本番のデータ/);
    assert.match(t, /個人情報/);
    const body = renderMonitorQuestionsComment(4239, 1, assistToQuestions(HOST), { phase: 'implement', assist: HOST });
    assert.match(body, /本番のデータ/);
    assert.match(body, /個人情報/);
});

test('renderMonitorAnswersForPrompt: the host answer tells where the shared checkout is, and the fallback removes the directory too', () => {
    const done = renderMonitorAnswersForPrompt(4239, { round: 1, phase: 'implement', assist: HOST, questions: assistToQuestions(HOST),
        records: [{ q: 'assist', key: 'done', label: 'x', note: null }] });
    assert.match(done, /git rev-parse --path-format=absolute --git-common-dir/);
    const withFb = { ...HOST, fallback: 'ホストに頼まず、測る段を次の月へ回す' };
    const fb = renderMonitorAnswersForPrompt(4239, { round: 1, phase: 'implement', assist: withFb, questions: assistToQuestions(withFb),
        records: [{ q: 'assist', key: 'fallback', label: 'x', note: null }] });
    assert.match(fb, /取り下げ/);
    assert.match(fb, /notes\/host-handoff\/0123456789abcdef\//);
    assert.match(fb, /ディレクトリごと消/);
});
