// SPDX-License-Identifier: MIT
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const v = require('../src/epic-verify');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const STORY = `## ストーリー\n\nだれのため: 試し`;
const TABLE = '## 受け入れ基準\n\n| 番号 | 基準 |\n|---|---|\n| A1 | 押すと数が 1 増える |\n| A2 | 紫で出る |\n';
const AGREED = `合意: https://example.com/x（2027-01-01）\n\n${STORY}\n\n${TABLE}\n## やらないこと\n\n- 無し\n`;
const good = (over = {}) => ({ criteria: v.criteriaDigest(v.parseCriteria(AGREED)), scenes: 2, passed: 2, bugs: 1, found: 1, open: 0,
    covered: ['A1'], screen: { A2: '色' }, ...over });
const withResult = (r, body = AGREED) => v.upsertVerification(body, v.renderVerification(r, [{ id: 'A1', scenes: 2, passed: 2 }]));
const check = (r, body) => v.checkEpicVerification({ body: withResult(r, body) });

test('合意した EPIC は、検証の結果が無ければ通さない', () => {
    const r = v.checkEpicVerification({ body: AGREED });
    assert.strictEqual(r.ok, false);
    assert.match(r.problems.join(), /試作での検証/);
});

test('合意の無い EPIC・合意と表のどちらかが無い EPIC は見ない（分解案の承認で人間が見る）', () => {
    for (const body of ['', null, STORY, `${STORY}\n\n${TABLE}`, '合意: https://example.com/x']) {
        assert.strictEqual(v.checkEpicVerification({ body }).mode, 'not-agreed');
    }
});

test('全部そろった結果は通り、節は「やらないこと」の前に 1 つだけ入る', () => {
    assert.deepStrictEqual(check(good()), { ok: true, mode: 'verified', problems: [] });
    const once = withResult(good());
    assert.ok(once.indexOf('## 試作での検証') < once.indexOf('## やらないこと'));
    assert.strictEqual(withResult(good(), once), once);
});

test('足りない結果は、どれも通さない', () => {
    const cases = [
        [{ passed: 1 }, /合わない場面/], [{ scenes: 0, passed: 0 }, /合わない場面/], [{ found: 0 }, /まちがい/], [{ bugs: 0, found: 0 }, /まちがい/],
        [{ open: 1 }, /決まらない/], [{ open: undefined }, /決まらない/], [{ covered: [] }, /A1/], [{ screen: {} }, /A2/], [{ screen: { A2: ' ' } }, /A2/],
        [{ covered: [], screen: { A1: '画面', A2: '画面' } }, /1 つも無い/],
    ];
    for (const [over, re] of cases) {
        const r = check(good(over));
        assert.strictEqual(r.ok, false, JSON.stringify(over));
        assert.match(r.problems.join(), re);
    }
});

test('検証のあとで基準の文を変えたら、やり直させる。ほかの節の変更では、やり直させない', () => {
    const body = withResult(good());
    assert.match(v.checkEpicVerification({ body: body.replace('1 増える', '2 増える') }).problems.join(), /変わっている/);
    assert.strictEqual(v.checkEpicVerification({ body: `${body}\n## 分け方\n\nx` }).ok, true);
});

test('省けるのは、人間が決めた日の書いてある行だけ', () => {
    const at = (line) => v.checkEpicVerification({ body: `${line}\n${AGREED}` }).mode;
    assert.strictEqual(at('検証を省く: 文言だけの変更（人間が 2027-01-01 に決めた）'), 'waived');
    assert.strictEqual(at('検証を省く: 文言だけの変更'), 'missing');
    assert.strictEqual(at('検証を省く: （人間が 2027-01-01 に決めた）'), 'missing');
});

test('renderTesterSpec: 基準の文だけを渡し、いまの動き・確かめ方・作りの節を渡さない', () => {
    const body = AGREED.replace('| A1 | 押すと数が 1 増える |', '| A1 | 押すと数が 1 増える | 動かない | 2 回押す |').concat('\n## 作り\n\nひみつ\n\n## 決めたこと（2026-12-30 に人間と同意）\n\n- 紫にする\n\n## 「求める」の線（人間の決め・2026-12-30）\n\n- 秒数は問わない\n\n### 作り（コードを読んで決めた）\n\n- ないしょ\n');
    const spec = v.renderTesterSpec(body, '- `w.press()`');
    for (const x of ['押すと数が 1 増える', 'w.press()', 'だれのため', 'やらないこと', 'OPEN', '紫にする', '秒数は問わない']) assert.ok(spec.includes(x), x);
    for (const x of ['動かない', '2 回押す', 'ひみつ', 'ないしょ', 'example.com']) assert.ok(!spec.includes(x), x);
    assert.throws(() => v.renderTesterSpec('本文', ''), /受け入れ基準/);
});

test('先生・生徒のストーリーがある EPIC では、ストーリーごとに通しの場面が要る', () => {
    const items = ['だれが', 'いつ・どんな場面で', '何をする', 'どう気づく', '何がうれしい', 'うまくいかないとき'].map((k) => `| ${k} | あ |`).join('\n');
    const body = AGREED.replace(STORY, `## ストーリー\n\n### S1 先生: 題\n\n| 項目 | 内容 |\n|---|---|\n${items}\n\n生徒は関わらない: 先生だけの画面`);
    assert.deepStrictEqual(v.storyIds(body), ['S1']);
    assert.match(check(good(), body).problems.join(), /S1/);
    assert.strictEqual(check(good({ covered: ['S1', 'A1'] }), body).ok, true);
});

function runDir(proto, scenes) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'epic-verify-'));
    fs.writeFileSync(path.join(dir, 'proto.mjs'), proto);
    fs.writeFileSync(path.join(dir, 'scenes.mjs'), scenes);
    fs.writeFileSync(path.join(dir, 'body.md'), AGREED);
    const run = (...a) => spawnSync(process.execPath, [path.join(ROOT, 'tools/autopilot/bin/epic-verify'), ...a], { encoding: 'utf8' });
    return { dir, body: path.join(dir, 'body.md'), run };
}
const PROTO = `export const BUGS=['増えない'];export const createWorld=(bug)=>{let n=0;return{press(){if(bug!=='増えない')n+=1;},get n(){return n;}}};`;
const SCENES = (want) => `export const SCREEN={A2:'色'};export const SCENES=[{name:'1 回押す',from:['A1'],run(w){w.press();if(w.n!==${want})throw new Error('n='+w.n);}}];`;

test('epic-verify run: 合えば結果を本文に入れ、合わなければ入れない', (t) => {
    const a = runDir(PROTO, SCENES(1));
    const b = runDir(PROTO, SCENES(5));
    t.after(() => [a, b].forEach((x) => fs.rmSync(x.dir, { recursive: true, force: true })));
    const ok = a.run('run', a.dir, a.body, '--write');
    assert.strictEqual(ok.status, 0, ok.stdout + ok.stderr);
    assert.strictEqual(a.run('check', a.body).status, 0);
    const ng = b.run('run', b.dir, b.body, '--write');
    assert.strictEqual(ng.status, 2);
    assert.match(ng.stdout, /n=1/);
    assert.strictEqual(fs.readFileSync(b.body, 'utf8'), AGREED);
});

/** にせの bin/bot-gh で epic-topic を動かす */
function topicRun(body, children, labels = []) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'epic-verify-topic-'));
    fs.mkdirSync(path.join(dir, 'bin'));
    fs.mkdirSync(path.join(dir, 'tools/autopilot/bin'), { recursive: true });
    fs.cpSync(path.join(ROOT, 'tools/autopilot/src'), path.join(dir, 'tools/autopilot/src'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'tools/autopilot/bin/epic-topic'), path.join(dir, 'tools/autopilot/bin/epic-topic'));
    fs.writeFileSync(path.join(dir, 'epic.json'), JSON.stringify({ number: 10, title: 'feat(x): y', body, labels }));
    fs.writeFileSync(path.join(dir, 'children.json'), JSON.stringify([children]));
    const exe = (name, src) => fs.writeFileSync(path.join(dir, 'bin', name), `#!/usr/bin/env node\n${src}`, { mode: 0o755 });
    exe('bot-gh', `process.stdout.write(require('fs').readFileSync(${JSON.stringify(dir)}+(process.argv.join(' ').includes('/sub_issues')?'/children.json':'/epic.json')));`);
    exe('git', `if(process.argv[2]==='ls-remote')process.stdout.write('0\\trefs/heads/topic/x-10\\n');`);
    const r = spawnSync(process.execPath, [path.join(dir, 'tools/autopilot/bin/epic-topic'), 'ensure', '10'], {
        encoding: 'utf8', env: { ...process.env, PATH: `${path.join(dir, 'bin')}:${process.env.PATH}` },
    });
    fs.rmSync(dir, { recursive: true, force: true });
    return r;
}

test('epic-topic ensure: 検証していない EPIC は終了コード 4 で止まり、検証ずみ・分解済み（🧭）の EPIC は通る', () => {
    const no = topicRun(AGREED, []);
    assert.strictEqual(no.status, 4, no.stderr);
    assert.strictEqual(no.stdout, '');
    assert.match(no.stderr, /verify\.md/);
    assert.strictEqual(topicRun(withResult(good()), []).status, 0);
    const kids = [{ number: 11, body: '', labels: [], state: 'open' }];
    const split = topicRun(AGREED, kids, [{ name: '🧭 tracking' }]);
    assert.strictEqual(split.status, 0, split.stderr);
    // 分解の前に子が付いていただけでは、検証を飛ばさない（#5553）
    assert.strictEqual(topicRun(AGREED, kids).status, 4);
    assert.strictEqual(topicRun(withResult(good()), kids).status, 0);
});

test('手順書が検証の検査を持つ', () => {
    const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
    assert.ok(read('tools/autopilot/prompts/autopilot-decompose.md').includes('bin/epic-verify check'));
    assert.ok(read('.claude/skills/epic-design/SKILL.md').includes('verify.md'));
    assert.ok(read('.claude/skills/epic-design/verify.md').includes('bin/epic-verify run'));
});
