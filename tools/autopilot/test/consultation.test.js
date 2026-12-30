'use strict';
/**
 * consultation.test.js — 評価の無い相談を、人間に出せないようにする検査（#5319）。
 * モニターの質問（bin/autopilot-ask・followUps の mode:"ask"）と、リリース確認の観点の相談の 3 つの出口を通す。
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { validateResult } = require('../src/contract');
const { normalizeAskInput, renderMonitorQuestionsComment } = require('../src/phases');
const { ask } = require('../src/ask');
const rc = require('../src/release-check');

const ROUND10 = fs.readFileSync(path.join(__dirname, 'fixtures', 'release-check-3811-round10.md'), 'utf8');
const BIN = path.join(__dirname, '..', 'bin');

const EVALUATION = {
    earlier: '生徒の帯は、先生が映した課題と同じ順にする（2026-12-10・#3141）',
    teacher: '授業の始まりに全画面で映すとき、映した課題と生徒の帯が違うと、口での指示が通らない',
    student: '授業の始まりに「今日の課題」を押すと、先生が映したものと違う課題に入ってしまう',
    options: { a: 'どの画面でも同じ課題になり、指示が 1 回で通る', b: '先生が選び直すまで食い違いが残る' },
    basis: '先生が 30 人に口で指示する授業の始まりに、直すほうが止まらないため',
    learned: 'docs/personas/README.md の「口で言った場所・名前が、先生と生徒で同じ」',
    humanOnly: '先生がもう使っているカードの動きを変えるので、授業での使い方を知る人間が決める',
};
const question = (over = {}, evaluation = {}) => ({
    id: 'q1', text: '2 つのカードをどうしますか',
    options: [{ key: 'a', label: '1 つにまとめる' }, { key: 'b', label: 'このまま' }], recommended: 'a',
    evaluation: { ...EVALUATION, ...evaluation }, ...over,
});
const KEEP = { recommended: 'b' };
const errorsOf = (q) => normalizeAskInput({ questions: Array.isArray(q) ? q : [q] }).errors.join('\n');

test('質問: 評価のそろった相談は通る。評価が無い・欄が欠けた相談は、足りない欄を言って止まる', () => {
    assert.equal(errorsOf(question()), '');
    assert.match(errorsOf(question({ evaluation: undefined })), /questions\[0\]\.evaluation/);
    for (const [key, name] of [['earlier', '前の決め'], ['teacher', '先生への影響'], ['student', '生徒への影響'], ['basis', 'おすすめの根拠'],
        ['learned', '当たる学びと決まり'], ['humanOnly', '人間にしか決められない理由']]) {
        assert.match(errorsOf(question({}, { [key]: ' ' })), new RegExp(name), key);
    }
    assert.match(errorsOf(question({}, { options: { a: 'どの画面でも同じ課題になる' } })), /案の評価.*b/);
    assert.match(errorsOf(question({ recommended: undefined })), /おすすめ/);
    assert.match(errorsOf(question({ options: [{ key: 'a', label: 'まとめる' }] })), /案が 2 つ/);
});

test('質問: 影響は「無い」だけでは通らない。学びは文書の名前か「無い」だけを受ける', () => {
    assert.match(errorsOf(question({}, { student: '影響なし' })), /生徒への影響/);
    assert.equal(errorsOf(question({}, { student: '影響は無い（autopilot の中だけの変更で、生徒の画面は変わらない）' })), '');
    assert.equal(errorsOf(question({}, { learned: '無い' })), '');
    assert.match(errorsOf(question({}, { learned: 'たぶん当たるものがある' })), /当たる学びと決まり/);
});

test('質問: 前の決めは、日付と番号のある中身か、探した言葉のある「無かった」だけを受ける', () => {
    for (const earlier of ['無かった（探した言葉: nil・不定・値が無い）', '前の決め: nil は不定とする（12/10・#3141）',
        '日本語タブだけの言葉は使わない（2026-12-25・docs/dncl/README.md）']) {
        assert.equal(errorsOf(question({}, { earlier })), '', earlier);
    }
    for (const earlier of ['無かった', '無かった（探した言葉: ）', 'nil は不定とする', 'nil は不定とする（#3141）', 'nil は不定とする（2026-12-10）', 'たぶん無い']) {
        assert.match(errorsOf(question({}, { earlier })), /前の決め/, earlier);
    }
});

test('質問: 前の決めは、質問のコメントのいちばん上の評価に出る', () => {
    const body = renderMonitorQuestionsComment(1, 1, [question()]);
    assert.ok(body.includes(`- 前の決め: ${EVALUATION.earlier}`));
    assert.ok(body.indexOf('- 前の決め:') < body.indexOf('- 先生への影響:'));
});

test('質問: 作る側の都合だけの根拠は通らない。先生と生徒への影響から評価し直せば通る', () => {
    for (const basis of ['いま直すと、ほかの topic とぶつかるため', 'まれで、直す手間に見合わないため', 'ごくまれにしか起きないため', '極めてまれなため', 'この EPIC の範囲の外で見つけたため']) {
        assert.match(errorsOf(question({}, { basis })), /作る側の都合/, basis);
    }
    assert.equal(errorsOf(question({}, { basis: '画面には出ず、先生にも生徒にも影響しない。いま直すと、ほかの topic とぶつかる' })), '');
    // 「含まれる」の「まれ」を、都合の言葉と読みちがえない
    assert.equal(errorsOf(question({}, { basis: '一覧に含まれるので、押す回数が増えずに済むため' })), '');
});

test('質問: おすすめが全部「このまま」なら、評価の見直しを書くまで通らない', () => {
    assert.match(errorsOf(question(KEEP)), /見直/);
    assert.match(errorsOf([question(KEEP), question({ ...KEEP, id: 'q2' })]), /見直/);
    assert.equal(errorsOf([question(KEEP), question({ id: 'q2' })]), '');
    assert.equal(errorsOf(question(KEEP, { reviewed: '授業の始まりの場面を通し直しても、食い違いは起きなかった' })), '');
});

test('質問: 作業の頼み（request）は評価が要らない。案を選ばせる質問を request にはできない', () => {
    const request = { id: 'q1', text: 'ログを置いてください。置けましたか', request: 'CI のログはコンテナから取れない',
        options: [{ key: 'done', label: '置いた' }, { key: 'cannot', label: '置けない' }], recommended: 'done' };
    assert.equal(errorsOf(request), '');
    assert.match(errorsOf({ ...request, request: '' }), /request/);
    assert.match(errorsOf({ ...request, options: [{ key: 'a', label: '直す' }, { key: 'b', label: 'このまま' }], recommended: 'b' }), /request/);
});

test('followUps の mode:"ask": 評価の無い相談の結果を受け付けない。全部「このまま」は相談の子をまたいで見る', () => {
    const result = (...qs) => validateResult({ issue: 10, phase: 'release-check', signal: 'done', summary: 's', hitl: false,
        followUps: qs.map((q, i) => ({ number: 11 + i, mode: 'ask', questions: [q] })) }).errors.join('\n');
    assert.equal(result(question()), '');
    assert.match(result(question({ evaluation: undefined })), /followUps\[0\]\.questions\[0\]\.evaluation/);
    assert.match(result(question(KEEP), question(KEEP)), /見直/);
    assert.equal(result(question(KEEP), question()), '');
});

test('bin/autopilot-ask: 評価が無ければ、何も書かずに理由を出して止まる', async () => {
    const calls = [];
    const r = await ask({ issue: 1, file: 'q.json', repo: 'o/r', port: 1 }, {
        readFile: () => JSON.stringify({ questions: [question({ evaluation: undefined })] }),
        botToken: async () => { calls.push('token'); return 'bot'; },
        applyCommentPlans: async () => { calls.push('comment'); return []; },
        postToDaemon: async () => { calls.push('daemon'); return { status: 200, body: {} }; },
    });
    assert.equal(r.code, 1);
    assert.match(r.lines.join('\n'), /evaluation/);
    assert.deepEqual(calls, []);
});

test('質問のコメント: 人間が評価を読める。評価の無い古い質問は今までどおり', () => {
    const body = renderMonitorQuestionsComment(1, 1, [question()]);
    for (const s of ['先生への影響', EVALUATION.teacher, '生徒への影響', EVALUATION.student, EVALUATION.basis, EVALUATION.learned,
        EVALUATION.humanOnly, EVALUATION.options.b]) assert.ok(body.includes(s), s);
    assert.ok(!renderMonitorQuestionsComment(1, 1, [question({ evaluation: undefined })]).includes('先生への影響'));
    // 検査を通った長さの評価は、切らずに出す。改行で箇条書きや見出しを崩さない
    const long = '授'.repeat(1000);
    assert.equal(errorsOf(question({}, { teacher: long })), '');
    assert.ok(renderMonitorQuestionsComment(1, 1, [question({}, { teacher: long })]).includes(long));
    assert.match(errorsOf(question({}, { options: { ...EVALUATION.options, a: `${long}業` } })), /案の評価.*長すぎる.*a/);
    assert.ok(!/^### q2/m.test(renderMonitorQuestionsComment(1, 1, [question({}, { student: '生徒が止まる\n\n### q2. 見出し' })])));
});

// ---- リリース確認の観点の相談 ----

const CONSULT = [
    '### R1. 相談: 2 つのカードのまとめ方',
    '- 開く: 先生のストリーム',
    `- 前の決め: ${EVALUATION.earlier}`,
    '- 選んでほしいこと: (a)（おすすめ）1 つにまとめる。(b) このまま',
    `- 先生への影響: ${EVALUATION.teacher}`,
    `- 生徒への影響: ${EVALUATION.student}`,
    `- 案の評価: (a) ${EVALUATION.options.a} (b) ${EVALUATION.options.b}`,
    `- おすすめの根拠: ${EVALUATION.basis}`,
    `- 当たる学びと決まり: ${EVALUATION.learned}`,
    `- 人間にしか決められない理由: ${EVALUATION.humanOnly}`,
];
const checkBody = (lines) => ['<!-- autopilot-release-check round=5 -->', '## 🚀 リリース確認（round 5）', '', ...lines, ''].join('\n');
const problems = (lines) => rc.consultationProblems(rc.parseReleaseCheckPoints(checkBody(lines)));

test('観点: 評価のそろった相談と、相談でない観点は通る。欄が欠けると、観点の番号と欄の名前を言う', () => {
    assert.deepEqual(problems(CONSULT), []);
    assert.deepEqual(problems(['### R1. 保存できる', '- する: 「クラスを選んでください」と出たら選ぶ', '- OK: 保存される']), []);
    for (const name of ['前の決め', '先生への影響', '生徒への影響', '案の評価', 'おすすめの根拠', '当たる学びと決まり', '人間にしか決められない理由']) {
        const got = problems(CONSULT.filter((l) => !l.startsWith(`- ${name}`)));
        assert.equal(got.length, 1, name);
        assert.match(got[0], new RegExp(`^R1: .*${name}`));
    }
});

test('観点: 案と評価を字下げの行に分けて書いても読める', () => {
    const lines = CONSULT.flatMap((l) => {
        if (l.startsWith('- 選んでほしいこと')) return ['- 選んでほしいこと:', '  - (a)（おすすめ）1 つにまとめる', '  - (b) このまま'];
        if (l.startsWith('- 案の評価')) return ['- 案の評価:', `  - (a) ${EVALUATION.options.a}`, `  - (b) ${EVALUATION.options.b}`];
        return [l];
    });
    assert.deepEqual(problems(lines), []);
});

test('観点: 1 つの観点に相談は 1 つ。題だけの相談・全部「このまま」も止める。引き継いだ観点は見ない', () => {
    assert.match(problems([...CONSULT, '- 選んでほしいこと (2): (a)（おすすめ）直す。(b) 直さない']).join('\n'), /R1: .*1 つ/);
    assert.match(problems(['### R1. 相談: カードのまとめ方', '- OK: 決まれば OK']).join('\n'), /R1: .*選んでほしいこと/);
    const keep = CONSULT.map((l) => l.replace('(a)（おすすめ）1 つにまとめる。(b) このまま', '(a)（おすすめ・入れてある）このまま。(b) 1 つにまとめる'));
    assert.match(problems(keep).join('\n'), /見直/);
    assert.deepEqual(problems([...keep, '- おすすめの見直し: 授業の始まりの場面を通し直しても、食い違いは起きなかった']), []);
    assert.deepEqual(problems(['### R1. 相談: カードのまとめ方', '- 選んでほしいこと: (a) 直す (b) このまま', rc.carryOverLine(4)]), []);
});

test('観点: 書き方を変えた相談（太字・字下げ・別の名前の行）も見逃さない', () => {
    for (const ask of ['- **選んでほしいこと**: (a) 直す (b) このまま', '- する: 並びを見る\n  - 選んでほしいこと: (a) 直す (b) このまま',
        '- 案: (a)（おすすめ）直す。(b) このまま']) {
        assert.match(problems(['### R1. カードの順', '- 開く: ストリーム', ...ask.split('\n')]).join('\n'), /R1: .*先生への影響/, ask);
    }
    // 行の名前を太字にしても、評価がそろっていれば通る
    assert.deepEqual(problems(CONSULT.map((l) => l.replace(/^- ([^:]+):/, '- **$1**:'))), []);
});

test('観点: 正しくない引き継ぎの行（人間の回で OK になっていない）では、評価を飛ばせない', () => {
    const body = checkBody(['### R1. 相談: カードのまとめ方', '- 選んでほしいこと: (a) 直す (b) このまま', rc.carryOverLine(4)]);
    const user = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
    const { check } = rc.releaseCheckView([{ id: 1, body, user }]);
    assert.equal(check.points[0].carriedFrom, null);
    assert.match(rc.consultationProblems(check.points).join('\n'), /R1: .*先生への影響/);
});

test('#3811 の round 10 の相談は落ちる（R1・R5〜R9。相談でない R2 は落ちない）', () => {
    const got = rc.consultationProblems(rc.parseReleaseCheckPoints(ROUND10));
    const ids = [...new Set(got.map((x) => x.split(':')[0]))].filter((x) => /^R\d+$/.test(x));
    assert.deepEqual(ids, ['R1', 'R5', 'R6', 'R7', 'R8', 'R9']);
    assert.match(got.join('\n'), /R5: .*先生への影響/);
});

test('道具: 評価の無い相談では、確認ページの下書きも consult-check も、理由を出して止まる', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'consult-'));
    const file = (name, text) => { const f = path.join(dir, name); fs.writeFileSync(f, text); return f; };
    const run = (bin, ...args) => spawnSync('node', [path.join(BIN, bin), ...args], { encoding: 'utf8' });
    const user = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
    const draft = (name, body) => {
        const out = path.join(dir, `${name}-data.json`);
        const r = run('release-page-render.js', '--comments', file(`${name}.json`, JSON.stringify([{ id: 1, body, user }])),
            '--epic', '3811', '--draft', out);
        return { ...r, written: fs.existsSync(out) };
    };
    const bad = draft('bad', ROUND10);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /R5: .*先生への影響/);
    assert.equal(bad.written, false);
    const good = draft('good', checkBody(CONSULT));
    assert.equal(good.status, 0, good.stderr);
    assert.equal(good.written, true);

    assert.equal(run('consult-check', '--points', file('p.md', ROUND10)).status, 1);
    assert.equal(run('consult-check', '--points', file('p2.md', checkBody(CONSULT))).status, 0);
    const q = run('consult-check', '--questions', file('q.json', JSON.stringify({ questions: [question({ evaluation: undefined })] })));
    assert.equal(q.status, 1);
    assert.match(q.stderr, /evaluation/);
    const result = { issue: 1, phase: 'release-check', signal: 'done', summary: 's', hitl: false,
        followUps: [{ number: 2, mode: 'ask', questions: [question()] }] };
    assert.equal(run('consult-check', '--result', file('r.json', JSON.stringify(result))).status, 0);
    // daemon と同じく、書き漏れを補ってから見る（reason の無い hitl は summary を理由にする）
    assert.equal(run('consult-check', '--result', file('h.json', JSON.stringify({ issue: 1, phase: 'review', signal: 'hitl', summary: 's' }))).status, 0);
    assert.equal(run('consult-check').status, 2);
    fs.rmSync(dir, { recursive: true, force: true });
});

// ---- worker の結果の questions と、確認ページの決定待ち（#5331）----

const ef = require('../src/epic-flow');
const rp = require('../src/release-page');

const DECISION_EVALUATION = { teacher: EVALUATION.teacher, student: EVALUATION.student, basis: EVALUATION.basis };
const decision = (over = {}) => ({ kind: 'two-way', ref: 'Q1', title: 'カードの順', recommendation: '新しい順', alternatives: ['古い順'],
    evaluation: DECISION_EVALUATION, ...over });

test('結果の questions: 評価も request も無い質問は、足りない欄を言って受け付けない（どの hitlKind でも）', () => {
    const result = (over, ...qs) => validateResult({ issue: 10, phase: 'implement', signal: 'hitl', summary: 's', reason: 'r', questions: qs, ...over }).errors.join('\n');
    for (const hitlKind of [undefined, 'behavior', 'diverge', 'design']) {
        assert.equal(result({ hitlKind }, question()), '', hitlKind);
        assert.match(result({ hitlKind }, question({ evaluation: undefined })), /questions\[0\]\.evaluation.*先生への影響/, hitlKind);
    }
    assert.match(result({}, question({}, { student: '' })), /questions\[0\].*生徒への影響/);
    assert.match(result({}, question(KEEP)), /見直/);
    const request = { id: 'q1', text: 'ログを置けましたか', request: 'CI のログはコンテナから取れない', options: [{ key: 'done', label: '置いた' }] };
    assert.equal(result({}, request), '');
    assert.match(result({}, { ...request, request: undefined }), /evaluation/);
});

test('決定待ち: 人間が選ぶ種類は評価が要る。採用しなかった指摘と AI が決めたことは要らない', () => {
    const { decisionEvaluationProblems } = require('../src/consultation');
    const of = (over) => decisionEvaluationProblems([{ id: 'D1', ...decision(over) }]).join('\n');
    assert.equal(of(), '');
    for (const kind of ['two-way', 'diverge']) {
        for (const name of ['先生への影響', '生徒への影響', 'おすすめの根拠']) {
            assert.match(of({ kind, evaluation: undefined }), new RegExp(`^D1: .*${name}`, 'm'), `${kind} ${name}`);
        }
    }
    for (const kind of ['question', 'follow-up', 'as-agreed', 'not-adopted', 'ai-decision', 'must-exhausted', 'unexpected-hitl']) assert.equal(of({ kind, evaluation: undefined }), '', kind);
    assert.match(of({ evaluation: { ...DECISION_EVALUATION, basis: 'ほかの topic とぶつかるため' } }), /作る側の都合/);
    assert.match(of({ evaluation: { ...DECISION_EVALUATION, teacher: '授'.repeat(301) } }), /先生への影響.*長すぎる/);
});

test('決定待ち: 評価はまとめコメントを往復しても残り、人間が読める。評価の無い書き直しで消えない', () => {
    const entries = ef.decisionsFromResult({ decisions: [decision()] }, { issue: 7 });
    const body = ef.renderEpicDecisionsComment(entries);
    for (const s of ['先生への影響', EVALUATION.teacher, EVALUATION.student, EVALUATION.basis]) assert.ok(body.includes(s), s);
    assert.deepEqual(ef.parseEpicDecisionsData(body), entries);
    const again = ef.nextEpicDecisionsBody({ body }, ef.decisionsFromResult({ decisions: [decision({ evaluation: undefined, adopted: '新しい順' })] }, { issue: 7 }));
    assert.deepEqual(ef.parseEpicDecisionsData(again)[0].evaluation, DECISION_EVALUATION);
    // 壊れた形の評価で、済んだ仕事の結果を不正にしない（記録には残さず、下書きを作るところで止める）
    assert.equal(validateResult({ issue: 7, phase: 'review', signal: 'done', summary: 's', hitl: false, decisions: [decision({ evaluation: '影響なし' })] }).ok, true);
    assert.equal(ef.decisionsFromResult({ decisions: [decision({ evaluation: '影響なし' })] })[0].evaluation, undefined);
});

test('道具: 評価の無い新しい決定待ちで下書きが止まる。古い記録は止めず、--evaluations で補える', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'consult-d-'));
    const file = (name, obj) => { const f = path.join(dir, name); fs.writeFileSync(f, JSON.stringify(obj)); return f; };
    const user = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
    const out = path.join(dir, 'data.json');
    const draft = (entries, ...args) => {
        fs.rmSync(out, { force: true });
        const comments = [{ id: 1, body: checkBody(CONSULT), user }, { id: 2, body: ef.renderEpicDecisionsComment(entries), user }];
        const r = spawnSync('node', [path.join(BIN, 'release-page-render.js'), '--comments', file('c.json', comments), '--epic', '10', '--draft', out, ...args], { encoding: 'utf8' });
        return { ...r, data: fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null };
    };
    const bare = decision({ evaluation: undefined });
    const fresh = ef.decisionsFromResult({ decisions: [bare] }, { issue: 7 });
    const bad = draft(fresh);
    assert.equal(bad.status, 1);
    // 番号はまとめコメントに出ないので、どの決定待ちかを題で示す
    assert.match(bad.stderr, /D1（カードの順）: .*先生への影響/);
    assert.equal(bad.data, null);
    // 印の無い古い記録（この検査より前に daemon が書いたもの）
    const old = draft([ef.normalizeDecision(bare, { issue: 7 })]);
    assert.equal(old.status, 0, old.stderr);
    const filled = draft(fresh, '--evaluations', file('e.json', { D1: DECISION_EVALUATION }));
    assert.equal(filled.status, 0, filled.stderr);
    assert.deepEqual(filled.data.decisions[0].evaluation.map((x) => [x.label, x.text]),
        [['先生への影響', EVALUATION.teacher], ['生徒への影響', EVALUATION.student], ['おすすめの根拠', EVALUATION.basis]]);
    assert.equal(draft(fresh, '--evaluations', file('e2.json', { D1: { teacher: '影響なし' } })).status, 1);
    // 長すぎる評価は、黙って切って人間に見せずに止める
    const long = draft(fresh, '--evaluations', file('e3.json', { D1: { ...DECISION_EVALUATION, teacher: '授'.repeat(301) } }));
    assert.equal(long.status, 1);
    assert.match(long.stderr, /先生への影響.*長すぎる/);
    assert.equal(draft(ef.decisionsFromResult({ decisions: [decision()] }, { issue: 7 })).status, 0);

    // worker は結果を置く前に気づける
    const result = (decisions) => spawnSync('node', [path.join(BIN, 'consult-check'), '--result',
        file('r.json', { issue: 7, phase: 'review', signal: 'done', summary: 's', hitl: false, decisions })], { encoding: 'utf8' });
    assert.equal(result([decision()]).status, 0);
    assert.equal(result([bare]).status, 1);
    assert.match(result([bare]).stderr, /decisions\[0\].*先生への影響/);
    fs.rmSync(dir, { recursive: true, force: true });
});

test('タスクの結果のコメント: 質問の評価も出す（モニターでは答えられないので、根拠もここで読む）', () => {
    const { renderTaskResultComment } = require('../src/task-issues');
    const rec = { run: 1, at: 0, next: null, state: 'asked', sha: 'a'.repeat(64) };
    const body = renderTaskResultComment(rec, { type: 'once', summary: 's', questions: [question()] });
    for (const s of [`- 先生への影響: ${EVALUATION.teacher}`, `  - \`b\` ${EVALUATION.options.b}`]) assert.ok(body.includes(s), s);
    assert.ok(!renderTaskResultComment(rec, { type: 'once', summary: 's', questions: [question({ evaluation: undefined })] }).includes('AI の評価'));
});

test('決定待ち: 前の人間の回で答え済みのものは、評価が無くても下書きを止めない', () => {
    const d = { id: 'D1', kind: 'two-way', evaluationRequired: true, evaluation: [], answeredRound: 5 };
    assert.deepEqual(rp.pageDecisionProblems({ decisions: [d] }), []);
    assert.notDeepEqual(rp.pageDecisionProblems({ decisions: [{ ...d, answeredRound: null }] }), []);
});

test('手順書: 質問の例がある手順書は、評価か request と、結果を置く前の確かめを書いている', () => {
    const dir = path.join(__dirname, '..', 'prompts');
    for (const name of ['triage', 'understand', 'discuss', 'decompose', 'implement', 'review', 'address-review', 'verify', 'task', 'release-check']) {
        const text = fs.readFileSync(path.join(dir, `autopilot-${name}.md`), 'utf8');
        for (const s of ['`evaluation`', '「相談の評価」', 'consult-check --result "$AUTOPILOT_RESULT_FILE.draft"']) assert.ok(text.includes(s), `${name}: ${s}`);
        // runner は結果ができた時点で worker を止めるので、置いたあとの確かめは間に合わない
        assert.ok(!text.includes('--result "$AUTOPILOT_RESULT_FILE"'), name);
        // 道具は共有の checkout のものを使う（develop を取りこんでいない topic の worktree には無い・検査が古い）
        assert.ok(!/(?<!\$MAIN"\/)tools\/autopilot\/bin\/consult-check/.test(text), name);
        assert.ok(text.includes('MAIN=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")'), name);
        for (const m of text.matchAll(/"questions":\[\{"id"[\s\S]*?\}\]`?\.?\n/g)) assert.match(m[0], /"(evaluation|request)"/, name);
    }
});
