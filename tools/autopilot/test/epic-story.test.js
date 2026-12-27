'use strict';
// EPIC の本文の「ストーリー」の節の検査と、子からストーリーをたどる行（#5318）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const st = require('../src/epic-story');
const fu = require('../src/epic-followup');

const ROOT = path.join(__dirname, '..', '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const ITEMS = {
    'だれが': '技術の先生',
    'いつ・どんな場面で': '授業の始まり',
    '何をする': '課題を開いて、全画面で映す',
    'どう気づく': '課題の画面のいちばん上のボタンを見る',
    '何がうれしい': '参加コードを板書しなくてよい',
    'うまくいかないとき': '閉じても、同じボタンで映し直せる',
};
const story = (heading, over = {}) => [
    `### ${heading}`, '', '| 項目 | 内容 |', '|---|---|',
    ...Object.entries({ ...ITEMS, ...over }).filter(([, v]) => v !== null).map(([k, v]) => `| ${k} | ${v} |`),
].join('\n');
const TEACHER = story('S1 先生: 課題を映す');
const STUDENT = story('S2 生徒: 映った課題に入る');
const epicBody = (...parts) => `# なぜ\n\n理由\n\n## ストーリー\n\n${parts.join('\n\n')}\n\n## 子\n\n- #1\n`;
const problems = (body, title = '') => st.checkEpicStory({ title, body }).problems.join('\n');

test('先生と生徒のストーリーがそろった EPIC は通り、ID と題を返す', () => {
    const r = st.checkEpicStory({ body: epicBody(TEACHER, STUDENT) });
    assert.deepStrictEqual(r, {
        ok: true, mode: 'stories', problems: [],
        stories: [{ id: 'S1', personas: ['先生'], title: '課題を映す' }, { id: 'S2', personas: ['生徒'], title: '映った課題に入る' }],
    });
    assert.strictEqual(st.checkEpicStory({ body: epicBody(story('S1 先生と生徒: 一緒に見る')) }).ok, true);
    assert.strictEqual(st.checkEpicStory({ body: epicBody(TEACHER, STUDENT).replace(/\n/g, '\r\n') }).ok, true);
});

test('節が無い EPIC は、理由を出して落ちる', () => {
    for (const body of ['', null, '## なぜ\n\nx', '## ストーリーの形\n\n| だれが | 先生 |']) {
        const r = st.checkEpicStory({ body });
        assert.strictEqual(r.ok, false);
        assert.match(r.problems.join('\n'), /「## ストーリー」の節が無い/);
    }
    // コードブロックと HTML コメントの中の例は、節とみなさない
    assert.match(problems(`\`\`\`\n${epicBody(TEACHER, STUDENT)}\n\`\`\``), /節が無い/);
    assert.match(problems(`<!--\n${epicBody(TEACHER, STUDENT)}\n-->`), /節が無い/);
    // 文中のコードの `<!--` は、コメントの始まりではない
    assert.strictEqual(problems(`目印は \`<!--\` で始める\n\n${epicBody(TEACHER, STUDENT)}\n終わりは \`-->\``), '');
    // コードブロックの中の「```js」は閉じではない（閉じと取りちがえると、あとの本物の節が見えなくなる）
    assert.strictEqual(problems(`\`\`\`\n\`\`\`js\n\`\`\`\n\n${epicBody(TEACHER, STUDENT)}`), '');
});

test('項目が無い・空・仮の言葉のままなら、どのストーリーのどの項目かを出して落ちる', () => {
    for (const v of [null, '', '-', '…', '<書く>', 'TODO', '未定', 'なし', '（未記入）']) {
        const p = problems(epicBody(story('S1 先生: 映す', { 'どう気づく': v }), STUDENT));
        assert.match(p, /S1.*どう気づく/, JSON.stringify(v));
        assert.doesNotMatch(p, /S2|だれが/);
    }
    assert.match(problems(epicBody()), /ストーリーが 1 つも無い/);
});

test('先生か生徒の片方が抜けていれば落ち、「関わらない」の理由があれば通る', () => {
    assert.match(problems(epicBody(TEACHER)), /生徒のストーリーが無い/);
    assert.match(problems(epicBody(STUDENT)), /先生のストーリーが無い/);
    assert.match(problems(epicBody(TEACHER, '生徒は関わらない:')), /生徒のストーリーが無い/);
    assert.strictEqual(problems(epicBody(TEACHER, '生徒は関わらない: 先生だけが見る成績の画面で、生徒の画面は変わらない')), '');
});

test('ID の重なり・読めない見出しは落ちる', () => {
    assert.match(problems(epicBody(TEACHER, STUDENT.replace('S2', 'S1'))), /S1 が 2 つある/);
    assert.match(problems(epicBody(TEACHER, STUDENT, '### おまけ\n\nx')), /「おまけ」.*読めない/);
});

test('先生も生徒も使わない EPIC は、だれのための変更かの 1 行でよい', () => {
    const r = st.checkEpicStory({ body: epicBody('だれのため: autopilot を動かす人間。確認の手戻りが減る') });
    assert.deepStrictEqual([r.ok, r.mode], [true, 'internal']);
    assert.match(problems(epicBody('だれのため:')), /だれのため/);
    assert.match(problems(epicBody('だれのため: <書く>')), /だれのため/);
    // ストーリーを書きかけにして 1 行で逃げない
    assert.match(problems(epicBody(TEACHER, 'だれのため: 先生')), /生徒のストーリーが無い/);
});

test('フォローアップの EPIC は、元の EPIC のストーリーを引き継ぐ', () => {
    const r = st.checkEpicStory({ title: 'x', body: fu.renderFollowUpEpicBody({ epic: 2704 }) });
    assert.deepStrictEqual([r.ok, r.mode, r.origin], [true, 'follow-up', 2704]);
});

test('upsertStorySection: 子の一覧の前に入れ、あれば置きかえ、ほかの節を変えない', () => {
    const section = `## ストーリー\n\n${TEACHER}\n\n${STUDENT}`;
    const added = st.upsertStorySection('# なぜ\n\n理由\n\n## 子\n\n- #1\n', section);
    assert.strictEqual(added, epicBody(TEACHER, STUDENT));
    assert.strictEqual(st.upsertStorySection(added, section), added);
    assert.strictEqual(st.upsertStorySection(epicBody('古い\n\n### S9 先生: 古い'), section), added);
    assert.strictEqual(st.upsertStorySection('理由', section), `理由\n\n${section}\n`);
    assert.strictEqual(st.upsertStorySection('', section), `${section}\n`);
    // コードブロックの中の見出しを、置きかえる場所や節の終わりと取りちがえない
    const fenced = '```\n## ストーリー\n例\n## 子\n```\n\n本文';
    assert.strictEqual(st.upsertStorySection(fenced, section), `${fenced}\n\n${section}\n`);
});

test('parseStoryRefs: 子の本文の行頭の「ストーリー: #EPIC S1 …」を読む', () => {
    assert.deepStrictEqual(st.parseStoryRefs('ストーリー: #10 S1・S2 — 映すボタン'), [{ epic: 10, ids: ['S1', 'S2'], part: '映すボタン' }]);
    assert.deepStrictEqual(st.parseStoryRefs('x\nストーリー：#10 S1（どう気づく）'), [{ epic: 10, ids: ['S1'], part: 'どう気づく' }]);
    assert.deepStrictEqual(st.parseStoryRefs('- ストーリー: #10 S1 x\n`ストーリー: #10 S1 x`'), []);
});

test('childrenMissingStory: たどれない子を、理由つきで返す', () => {
    const c = (number, body, over = {}) => ({ number, body, state: 'open', ...over });
    const children = [
        c(1, 'ストーリー: #10 S1 — 映すボタン'),
        c(2, '本文'),
        c(3, 'ストーリー: #10 S9 — x'),
        c(4, 'ストーリー: #11 S1 — x'),
        c(5, 'ストーリー: #10 S1'),
        c(6, '本文', { state: 'closed' }),
        c(7, 'ストーリー: #10 — x'),
    ];
    const story10 = st.checkEpicStory({ body: epicBody(TEACHER, STUDENT) });
    const out = st.childrenMissingStory({ epic: 10, story: story10, children });
    assert.deepStrictEqual(out.map((x) => x.number), [2, 3, 4, 5, 7]);
    assert.match(out[1].reason, /S9/);
    assert.match(out[3].reason, /どの部分/);
    const internal = st.checkEpicStory({ body: epicBody('だれのため: autopilot を動かす人間') });
    assert.deepStrictEqual(st.childrenMissingStory({ epic: 10, story: internal, children: [children[6], children[1]] }).map((x) => x.number), [2]);
});

test('childrenMissingStory: フォローアップの EPIC の子は、元の EPIC のストーリーを指す', () => {
    const origin = st.checkEpicStory({ body: epicBody(TEACHER, STUDENT) });
    const children = [
        { number: 1, state: 'open', body: 'ストーリー: #20 S1 — 直し' },
        { number: 2, state: 'open', body: 'ストーリー: #30 — 直し' },
        { number: 3, state: 'open', body: 'ストーリー: #20 S9 — 直し' },
    ];
    assert.deepStrictEqual(st.childrenMissingStory({ epic: 20, story: origin, children }).map((x) => x.number), [2, 3]);
});

test('sectionProblems: 節のファイルに、ほかの節の見出しがあれば書かせない', () => {
    const section = `## ストーリー\n\n${TEACHER}\n\n${STUDENT}`;
    assert.deepStrictEqual(st.sectionProblems(section), []);
    assert.match(st.sectionProblems('本文').join(), /見出しで始まっていない/);
    // 残すと、書き直すたびに「## 子」が本文に増える
    assert.match(st.sectionProblems(`${section}\n\n## 子\n\n- #1`).join(), /「## 子」/);
});

test('uncoveredStories: どの子も作らないストーリーが分かる（閉じた子も数える）', () => {
    const story10 = st.checkEpicStory({ body: epicBody(TEACHER, STUDENT) });
    assert.deepStrictEqual(st.uncoveredStories({ epic: 10, story: story10, children: [{ number: 1, body: 'ストーリー: #10 S1 — x', state: 'closed' }] }), ['S2']);
});

/** 道具を、にせの bin/bot-gh・bin/bot-git で動かす（GitHub にも git のリモートにも触らない） */
function sandbox(epic, children = [], { editor = null, origin = null } = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'epic-story-'));
    fs.mkdirSync(path.join(dir, 'bin'));
    fs.mkdirSync(path.join(dir, 'tools/autopilot/bin'), { recursive: true });
    fs.cpSync(path.join(ROOT, 'tools/autopilot/src'), path.join(dir, 'tools/autopilot/src'), { recursive: true });
    for (const b of ['epic-topic', 'epic-story']) {
        fs.copyFileSync(path.join(ROOT, 'tools/autopilot/bin', b), path.join(dir, 'tools/autopilot/bin', b));
    }
    fs.writeFileSync(path.join(dir, 'epic.json'), JSON.stringify(epic));
    fs.writeFileSync(path.join(dir, 'children.json'), JSON.stringify([children]));
    fs.writeFileSync(path.join(dir, 'origin.json'), JSON.stringify(origin));
    const user = (login) => ({ __typename: 'User', login, databaseId: 1 });
    fs.writeFileSync(path.join(dir, 'authorship.json'), JSON.stringify({ data: { repository: { issue: {
        author: user('maintainer'),
        userContentEdits: { nodes: editor ? [{ editedAt: '2026-12-27T00:00:00Z', editor: user(editor) }] : [] },
    } } } }));
    const exe = (name, src) => fs.writeFileSync(path.join(dir, 'bin', name), `#!/usr/bin/env node\n${src}`, { mode: 0o755 });
    exe('bot-gh', `const fs=require('fs');const a=process.argv.slice(2);const d=${JSON.stringify(dir)};
fs.appendFileSync(d+'/calls.log',a.join(' ')+'\\n');
if(a.includes('PATCH')){const b=JSON.parse(fs.readFileSync(a[a.indexOf('--input')+1],'utf8'));
fs.writeFileSync(d+'/epic.json',JSON.stringify({...JSON.parse(fs.readFileSync(d+'/epic.json','utf8')),...b}));}
else{const q=a.join(' ');const p=q.match(/collaborators\\/([^/]+)\\/permission/);
if(p){if(p[1]!=='maintainer'){process.stderr.write('gh: Not Found (HTTP 404)');process.exit(1);}process.stdout.write('admin');}
else process.stdout.write(fs.readFileSync(d+(a[1]==='graphql'?'/authorship.json':q.includes('/sub_issues')?'/children.json':/issues\\/20$/.test(q)?'/origin.json':'/epic.json'),'utf8'));}`);
    exe('bot-git', `require('fs').appendFileSync(${JSON.stringify(dir)}+'/calls.log','git '+process.argv.slice(2).join(' ')+'\\n');`);
    exe('git', `if(process.argv[2]==='ls-remote')process.stdout.write('0\\trefs/heads/topic/x-10\\n');`);
    const run = (bin, ...args) => spawnSync(process.execPath, [path.join(dir, 'tools/autopilot/bin', bin), ...args], {
        encoding: 'utf8', env: { ...process.env, PATH: `${path.join(dir, 'bin')}:${process.env.PATH}` },
    });
    return { dir, run, calls: () => fs.readFileSync(path.join(dir, 'calls.log'), 'utf8'), epic: () => JSON.parse(fs.readFileSync(path.join(dir, 'epic.json'), 'utf8')) };
}

test('epic-topic ensure: ストーリーの無い EPIC では、理由を出して止まり、ブランチを作らない', (t) => {
    const s = sandbox({ number: 10, title: 'feat(x): y', body: '本文だけ' });
    t.after(() => fs.rmSync(s.dir, { recursive: true, force: true }));
    const r = s.run('epic-topic', 'ensure', '10');
    assert.strictEqual(r.status, 3, r.stderr);
    assert.strictEqual(r.stdout, '');
    assert.match(r.stderr, /「## ストーリー」の節が無い/);
    assert.match(r.stderr, /epic-story/);
    assert.doesNotMatch(s.calls(), /^git /m);
});

test('epic-topic ensure: ストーリーのそろった EPIC では topic を返す', (t) => {
    const s = sandbox({ number: 10, title: 'feat(x): y', body: epicBody(TEACHER, STUDENT) });
    t.after(() => fs.rmSync(s.dir, { recursive: true, force: true }));
    const r = s.run('epic-topic', 'ensure', '10');
    assert.strictEqual(r.status, 0, r.stderr);
    assert.strictEqual(JSON.parse(r.stdout).topic, 'topic/x-10');
});

test('epic-story check / write / children', (t) => {
    const s = sandbox({ number: 10, title: 'feat(x): y', body: '理由' }, [{ number: 11, state: 'open', body: '本文' }]);
    t.after(() => fs.rmSync(s.dir, { recursive: true, force: true }));
    const no = s.run('epic-story', 'check', '10');
    assert.strictEqual(no.status, 2);
    assert.strictEqual(JSON.parse(no.stdout).ok, false);

    const file = path.join(s.dir, 'story.md');
    fs.writeFileSync(file, `## ストーリー\n\n${TEACHER}\n`);
    const half = s.run('epic-story', 'write', '10', file);
    assert.strictEqual(half.status, 2);
    assert.strictEqual(s.epic().body, '理由', '足りない節は書かない');

    fs.writeFileSync(file, `## ストーリー\n\n${TEACHER}\n\n${STUDENT}\n`);
    const ok = s.run('epic-story', 'write', '10', file);
    assert.strictEqual(ok.status, 0, ok.stderr);
    assert.ok(s.epic().body.startsWith('理由\n\n## ストーリー'));
    assert.strictEqual(s.run('epic-story', 'check', '10').status, 0);

    const kids = s.run('epic-story', 'children', '10');
    assert.strictEqual(kids.status, 2);
    const out = JSON.parse(kids.stdout);
    assert.deepStrictEqual(out.missing.map((m) => m.number), [11]);
    assert.deepStrictEqual(out.uncovered, ['S1', 'S2']);
});

test('epic-story write: 信用しない人が最後に書いた本文は書きかえない（Bot が最後の書き手になり、書き手の確かめを通ってしまう）', (t) => {
    const s = sandbox({ number: 10, title: 'feat(x): y', body: '理由' }, [], { editor: 'outsider' });
    t.after(() => fs.rmSync(s.dir, { recursive: true, force: true }));
    const file = path.join(s.dir, 'story.md');
    fs.writeFileSync(file, `## ストーリー\n\n${TEACHER}\n\n${STUDENT}\n`);
    const r = s.run('epic-story', 'write', '10', file);
    assert.strictEqual(r.status, 1, r.stdout);
    assert.match(r.stderr, /書き手/);
    assert.strictEqual(s.epic().body, '理由');
});

test('epic-story children: フォローアップの EPIC では、元の EPIC のストーリーで確かめる', (t) => {
    const s = sandbox({ number: 30, title: 'x', body: fu.renderFollowUpEpicBody({ epic: 20 }) },
        [{ number: 31, state: 'open', body: 'ストーリー: #20 S1 — 直し' }, { number: 32, state: 'open', body: '本文' }],
        { origin: { number: 20, title: 'y', body: epicBody(TEACHER, STUDENT) } });
    t.after(() => fs.rmSync(s.dir, { recursive: true, force: true }));
    const out = JSON.parse(s.run('epic-story', 'children', '30').stdout);
    assert.deepStrictEqual(out.missing.map((m) => m.number), [32]);
    assert.deepStrictEqual(out.uncovered, [], '元の EPIC で済んだストーリーは、漏れに数えない');
});

test('手順書と決まりが、ペルソナの文書とストーリーの検査を持つ', () => {
    for (const p of ['decompose', 'understand', 'discuss']) {
        const s = read(`tools/autopilot/prompts/autopilot-${p}.md`);
        assert.ok(s.includes('docs/personas/README.md'), p);
        assert.ok(s.includes('docs/autopilot/epic-story.md'), p);
        assert.ok(s.includes('bin/epic-story write'), p);
    }
    assert.ok(read('tools/autopilot/prompts/autopilot-decompose.md').includes('bin/epic-story children'));
    assert.ok(read('tools/autopilot/prompts/autopilot-release-check.md').includes('bin/epic-story check'));
    assert.ok(read('.claude/rules/topic-branches.md').includes('bin/epic-story'));
});

test('docs の手本は、そのまま検査を通る', () => {
    const blocks = [...read('docs/autopilot/epic-story.md').matchAll(/```markdown\n([\s\S]*?)```/g)].map((m) => m[1]);
    const modes = blocks.filter((b) => b.includes('## ストーリー')).map((b) => {
        const r = st.checkEpicStory({ body: b });
        assert.deepStrictEqual(r.problems, []);
        return r.mode;
    });
    assert.deepStrictEqual(modes, ['stories', 'internal']);
});
