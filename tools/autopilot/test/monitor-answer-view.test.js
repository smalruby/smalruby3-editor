'use strict';
/** Mac のモニターの答えにも、iPhone と同じ守りを付ける（#6129・J7・J8・D20・D27）。受け口は本物の置き場を使う。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { ANSWER_VIEW_SCRIPT } = require('../src/monitor-answer-view');
const { ANSWER_CLIENT_FNS } = require('../src/answer-draft');
const { createAnswerStore, answerOnce } = require('../src/monitor-answers');
const { MONITOR_HTML } = require('../src/monitor');

const QS = [{ id: 'q1', text: 'どちら', recommended: 'a', options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }] }];
function mac() {
    const clock = { now: 1_800_000_000_000 };
    const store = createAnswerStore({ now: () => clock.now });
    const got = [], toasts = [], posts = [];
    const post = (body) => answerOnce({ store, now: () => clock.now, onProceed: async (_n, e, plan) => { got.push([e.round, plan.records.map((r) => [r.key, r.note])]); return { status: 200, body: {} }; } }, body);
    const ask = (round, questions = QS) => store.setQuestions(5, { phase: 'implement', round, questions });
    ask(1);
    const board = () => ({ monitorQuestions: store.list(), deliveredAnswers: store.deliveredView() });
    let seq = 0;
    const timers = new Map();
    class Clock extends Date { static now() { return clock.now; } }
    const document = { activeElement: null, hidden: false, addEventListener() {} };
    const page = vm.createContext({
        document, Date: Clock, crypto: { randomUUID: () => `m-${++seq}` }, setTimeout: (f) => { timers.set(++seq, f); return seq; }, clearTimeout: (n) => timers.delete(n),
        toast: (m) => toasts.push(m), refresh() {}, lastQuestionsHtml: '',
        entryOf: (issue) => store.list().find((q) => q.issue === issue) || null,
        runOp: async (o) => {
            posts.push(o);
            const r = await post(JSON.parse(JSON.stringify(o.body)));
            if (r.status === 200) { const t = o.ok && o.ok(r.body); if (t) toasts.push(t); if (o.onOk) o.onOk(r.body); return r.body; }
            const e = { status: r.status, body: r.body, message: r.body.message || r.body.error };
            const t = o.err && o.err(e.message, e); if (t) toasts.push(t);
            if (o.onErr) o.onErr(e);
            return null;
        },
    });
    vm.runInContext(`${ANSWER_CLIENT_FNS.map(String).join('\n')}\nconst questionEntry = entryOf, assistEntry = () => null;\n${ANSWER_VIEW_SCRIPT}`, page);
    const run = async (code) => { const r = vm.runInContext(code, page); await new Promise((ok) => setImmediate(ok)); return r; };
    const m = {
        clock, store, got, toasts, posts, post, ask, document, run,
        draw: () => run('seedAnswers(entryOf(5))'),
        refresh: async () => { page.board = board(); await run('settleQuestions(board)'); if (store.list().some((q) => q.status === 'open')) await m.draw(); },
        later: async () => { const l = [...timers.values()]; timers.clear(); l.forEach((f) => f()); await run('0'); },
        shown: () => JSON.parse(vm.runInContext('JSON.stringify([qPick[5] || null, qNote[5] || null])', page)),
    };
    return m;
}

test('選ぶ・書くと、押さなくても少し待って置き場に写る（iPhone にも出る）。知らせは出さない', async () => {
    const m = mac();
    await m.draw();
    await m.run("writeQ(5, 'q1', { key: 'b' }); writeQ(5, 'q1', { note: 'Mac の言葉' })");
    assert.equal(m.posts.length, 0, '打つたびには送らない');
    await m.later();
    assert.deepEqual(m.store.list()[0].answers.map((a) => [a.key, a.note]), [['b', 'Mac の言葉']]);
    assert.deepEqual([m.posts.length, m.toasts], [1, []]);
});

test('iPhone で書いた新しいほうが出る。打っている途中の欄は替えず、送るときに違えば送らない（D27）', async () => {
    const m = mac();
    await m.draw();
    await m.post({ issue: 5, round: 1, proceed: false, answers: [{ q: 'q1', key: 'a', note: 'iPhone', age: 0 }] });
    await m.refresh();
    assert.deepEqual(m.shown(), [{ q1: 'a' }, { q1: 'iPhone' }]);
    m.clock.now += 1000;
    m.document.activeElement = { dataset: { act: 'note', issue: '5' } };
    await m.post({ issue: 5, round: 1, proceed: false, answers: [{ q: 'q1', key: 'b', note: 'iPhone で直した', age: 0 }] });
    await m.refresh();
    assert.equal(m.shown()[1].q1, 'iPhone');
    await m.run("sendAnswer(5, [{ q: 'q1', key: 'a', note: 'iPhone' }], true)");
    assert.equal(m.got.length, 0);
    assert.match(m.toasts.join(), /書き直されていました/);
    m.document.activeElement = null;
    await m.refresh();
    assert.deepEqual(m.shown(), [{ q1: 'b' }, { q1: 'iPhone で直した' }]);
    await m.run("sendAnswer(5, [{ q: 'q1', key: 'b', note: 'iPhone で直した' }], true)");
    assert.equal(m.got.length, 1);
});

test('質問が替わったら、同じ文でも前の答えは当てない。選んだものは戻し、言葉は残す（D20）', async () => {
    const m = mac();
    await m.draw();
    await m.run("writeQ(5, 'q1', { key: 'a', note: 'わけ' })");
    m.ask(2);
    await m.run("sendAnswer(5, [{ q: 'q1', key: 'a', note: 'わけ' }], true)");
    assert.equal(m.got.length, 0);
    assert.match(m.toasts.join(), /質問が新しくなりました/);
    await m.refresh();
    assert.deepEqual(m.shown(), [{}, { q1: 'わけ' }]);
    assert.equal(await m.run('renewedQ(5)'), true, 'カードに、新しくなったと出す');
});

test('届いたら手元からも消す。ほかで答えずみなら、まだ写していない言葉を知らせに残す', async () => {
    const m = mac();
    await m.draw();
    await m.run("writeQ(5, 'q1', { key: 'a', note: 'わけ' }); sendAnswer(5, [{ q: 'q1', key: 'a', note: 'わけ' }], true)");
    assert.equal(m.got.length, 1);
    await m.refresh();
    assert.deepEqual([m.shown(), m.toasts.filter((t) => /ほかで/.test(t))], [[null, null], []]);
    m.store.take(5);
    m.ask(2);
    await m.draw();
    await m.run("writeQ(5, 'q1', { note: '写していない' })");
    await m.post({ issue: 5, round: 2, id: 'phone', proceed: true, answers: [{ q: 'q1', key: 'b', note: null }] });
    await m.refresh();
    assert.match(m.toasts.join(), /ほかで答えずみです。.*写していない/);
});

test('［AI に任せる］・［済んだ］は、画面に出していない iPhone の言葉を、黙って消さない', async () => {
    const m = mac();
    await m.draw();
    await m.post({ issue: 5, round: 1, proceed: false, answers: [{ q: 'q1', key: null, note: 'iPhone の言葉', age: 0 }] });
    await m.run("sendAnswer(5, [{ q: 'q1', key: 'a', note: null }], true)");
    assert.equal(m.got.length, 0, '知らない言葉があれば、送らずに見せる');
    await m.refresh();
    await m.run("sendAnswer(5, [{ q: 'q1', key: 'a', note: null }], true, null, true)");
    assert.deepEqual(m.got, [[1, [['a', 'iPhone の言葉']]]], '頼みには欄が無いので、言葉を一緒に届ける');
});

test('モニターのページに組みこまれ、質問のカードに、新しくなった知らせが出る', () => {
    for (const w of ['function settleQuestions(', 'settleQuestions(d)', 'function draftStep(', 'inbox-question-renewed']) assert.ok(MONITOR_HTML.includes(w), w);
});
