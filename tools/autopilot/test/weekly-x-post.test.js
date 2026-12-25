'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../src/weekly-x-post');
const P = require('../src/phases');

const bot = () => ({ login: P.getAutopilotBot().login, type: 'Bot' });

test('weeklyXPostWeekKey: JST の週の月曜日（UTC では日曜の 15:00 からが次の週）', () => {
    // 2026-12-21 は月曜日
    assert.equal(W.weeklyXPostWeekKey(Date.parse('2026-12-21T00:00:00Z')), '2026-12-21');
    assert.equal(W.weeklyXPostWeekKey(Date.parse('2026-12-20T14:59:00Z')), '2026-12-14', '日曜 23:59 JST は前の週');
    assert.equal(W.weeklyXPostWeekKey(Date.parse('2026-12-20T15:00:00Z')), '2026-12-21', '月曜 0:00 JST から次の週');
    assert.equal(W.weeklyXPostWeekKey(Date.parse('2026-12-27T10:00:00Z')), '2026-12-21', '日曜の夕方はその週');
    assert.equal(W.weeklyXPostWeekKey(Date.parse('2027-01-03T00:00:00Z')), '2026-12-28', '年をまたぐ');
});

test('weeklyXPostMaterialRange: 先週の月曜 0:00 から日曜 23:59:59（JST）', () => {
    assert.deepEqual(W.weeklyXPostMaterialRange('2026-12-21'), {
        from: '2026-12-14T00:00:00+09:00', to: '2026-12-20T23:59:59+09:00',
    });
    assert.deepEqual(W.weeklyXPostMaterialRange('2027-01-04'), {
        from: '2026-12-28T00:00:00+09:00', to: '2027-01-03T23:59:59+09:00',
    });
    assert.equal(W.weeklyXPostMaterialRange('nope'), null);
});

test('weeklyXPostMarker / weeklyXPostTitle: 週を入れる。題は句を含む', () => {
    assert.equal(W.weeklyXPostMarker('2026-12-21'), '<!-- autopilot-weekly-x-post week=2026-12-21 -->');
    assert.equal(W.weeklyXPostTitle('2026-12-21'), 'chore(sns): 今週のスモウルビー（2026-12-21）');
    assert.ok(W.weeklyXPostTitle('2027-01-04').includes(W.WEEKLY_X_POST_SEARCH_PHRASE));
});

test('classifyPrFiles: 使う人に見えるものだけを分ける（autopilot・CI・docs・テスト・依存だけは外す）', () => {
    const c = (paths) => W.classifyPrFiles(paths.map((p) => ({ path: p })));
    assert.deepEqual(c(['packages/scratch-gui/src/components/lesson-materials/lesson-materials.jsx']), ['lessons']);
    assert.deepEqual(c(['packages/scratch-gui/src/lib/classroom-api.js']), ['classroom']);
    assert.deepEqual(c(['infra/smalruby-classroom/lambda/handler.ts']), ['classroom']);
    assert.deepEqual(c(['assignments/src/es/a.html']), ['assignments']);
    assert.deepEqual(c(['packages/scratch-gui/src/containers/ruby-tab.jsx']), ['editor']);
    assert.deepEqual(c(['packages/scratch-vm/src/extensions/koshien/index.js', 'packages/scratch-gui/src/lib/lessons/x.js']),
        ['lessons', 'editor'], '並びはいつも同じ');
    for (const p of [
        'tools/autopilot/src/daemon.js', 'bin/autopilot-push', '.github/workflows/ci-cd.yml', '.claude/rules/x.md',
        'docs/lessons/README.md', 'packages/scratch-gui/test/unit/lib/classroom-api.test.js',
        'packages/scratch-vm/test/unit/x.js', 'package-lock.json', 'packages/scratch-gui/package.json',
        'packages/scratch-gui/.prettierignore', 'infra/smalruby-classroom/test/handler.test.ts',
        'infra/smalruby-mesh-v2/lib/stack.ts', '.devcontainer/compose.yml', 'scripts/x.mjs',
        'packages/scratch-gui/src/components/lesson-materials/lesson-materials.test.jsx',
    ]) {
        assert.deepEqual(c([p]), [], p);
    }
    assert.deepEqual(W.classifyPrFiles(null), []);
});

const pr = (number, title, paths, extra = {}) => ({
    number, title, url: `https://github.com/o/r/pull/${number}`, mergedAt: '2026-12-15T03:00:00Z',
    files: paths.map((p) => ({ path: p, changeType: 'MODIFIED' })), ...extra,
});

test('selectWeeklyMaterial: 見えるものだけを番号の順に。外した数も数える', () => {
    const m = W.selectWeeklyMaterial([
        pr(12, 'feat(classroom): x', ['packages/scratch-gui/src/lib/classroom-api.js']),
        pr(10, 'chore(autopilot): y', ['tools/autopilot/src/daemon.js']),
        pr(11, 'feat(lessons): z', ['packages/scratch-gui/src/lib/lessons/a.js']),
        null,
    ]);
    assert.deepEqual(m.items.map((i) => [i.number, i.categories]), [[11, ['lessons']], [12, ['classroom']]]);
    assert.equal(m.skipped, 1);
    assert.deepEqual(m.categories, ['lessons', 'classroom']);
});

test('selectWeeklyMaterial: docs の画面の画像（追加・変更）を、添える画像の候補にする（3 つまで）', () => {
    const m = W.selectWeeklyMaterial([
        pr(20, 'feat(classroom): a', ['packages/scratch-gui/src/lib/classroom-api.js',
            'docs/classroom/screenshots/0101-list.png', 'docs/classroom/screenshots/0102-old.png'],
        { files: [
            { path: 'packages/scratch-gui/src/lib/classroom-api.js', changeType: 'MODIFIED' },
            { path: 'docs/classroom/screenshots/0101-list.png', changeType: 'ADDED' },
            { path: 'docs/classroom/screenshots/0102-old.png', changeType: 'DELETED' },
        ] }),
        pr(21, 'feat(lessons): b', ['packages/scratch-gui/src/lib/lessons/a.js', 'docs/lessons/screenshots/0201.png',
            'docs/lessons/screenshots/0202.png', 'docs/lessons/screenshots/0203.png']),
        pr(22, 'chore: c', ['docs/x/screenshots/0301.png']),
    ]);
    assert.deepEqual(m.images, [
        { path: 'docs/classroom/screenshots/0101-list.png', pr: 20 },
        { path: 'docs/lessons/screenshots/0201.png', pr: 21 },
        { path: 'docs/lessons/screenshots/0202.png', pr: 21 },
    ]);
});

test('xPostWeight: X の数え方（日本語は 2・英数字は 1・URL は 23。上限は 280）', () => {
    assert.equal(W.xPostWeight('あいう'), 6);
    assert.equal(W.xPostWeight('abc'), 3);
    assert.equal(W.xPostWeight('あ https://smalruby.app/assignments/jhs/?utm_source=x'), 2 + 1 + 23);
});

test('文案の上限は、本人の一言（日本語 40 字）を足しても 1 投稿に収まる', () => {
    assert.equal(W.WEEKLY_X_POST_DRAFT_WEIGHT_MAX + W.xPostWeight('あ'.repeat(40)), 280);
});

test('renderWeeklyXPostDraft: エディタを変えた週は「基本の画面は変えていません」と書かない。です・ます。UTM。Scratch を使わない', () => {
    const all = ['lessons', 'classroom', 'assignments', 'editor'];
    const subsets = [[], ...all.map((c) => [c]), all, ['lessons', 'classroom']];
    for (const cats of subsets) {
        const d = W.renderWeeklyXPostDraft(cats);
        assert.ok(d.startsWith('今週のスモウルビー：'), d);
        assert.equal(/変えていません|使い方はそのまま/.test(d), cats.length > 0 && !cats.includes('editor'), d);
        assert.match(d, /いまも更新を続けています/);
        assert.match(d, /https:\/\/smalruby\.app\/\?utm_source=x&utm_medium=social&utm_campaign=weekly/);
        assert.match(d, /#スモウルビー #smalruby$/);
        assert.ok(!/scratch/i.test(d), d);
        assert.ok(W.xPostWeight(d) <= W.WEEKLY_X_POST_DRAFT_WEIGHT_MAX, `${W.xPostWeight(d)}: ${d}`);
        assert.ok(!/である。|だ。/.test(d));
    }
    assert.match(W.renderWeeklyXPostDraft(['lessons', 'classroom']), /レッスン.*クラス管理/);
});

const GOOD = '今週のスモウルビー：中学校の標準課題のページから、レッスンをそのまま開いて試せるようになりました。授業の前に、生徒と同じ画面で流れを確かめられます。';
const twoPrs = () => W.selectWeeklyMaterial([
    pr(40, 'feat(assignments): a', ['assignments/src/a.html']),
    pr(41, 'feat(gui): b', ['packages/scratch-gui/src/containers/gui.jsx']),
]);
const xres = (weeklyXPost, extra = {}) => ({ issue: 0, phase: 'weekly-x-post', signal: 'done', summary: 's', hitl: false, weeklyXPost, ...extra });

test('normalizeWeeklyXPostResult: 決まりに合う 1 件を受け取り、リンクと UTM とハッシュタグはコードが付ける', () => {
    const r = W.normalizeWeeklyXPostResult(xres({ outcome: 'post', text: GOOD, path: '/assignments/jhs/', pr: 40,
        image: 'docs/lessons/screenshots/0201.png', imageNote: '中学校の標準課題のページ' }), twoPrs());
    assert.equal(r.outcome, 'post', JSON.stringify(r));
    assert.equal(r.draft, `${GOOD}\nhttps://smalruby.app/assignments/jhs/?utm_source=x&utm_medium=social&utm_campaign=weekly\n#スモウルビー #smalruby`);
    assert.equal(r.pr, 40);
    assert.equal(r.image, 'docs/lessons/screenshots/0201.png');
    // 画像のパスが docs の画面の画像でなければ使わない（文案は使う）
    assert.equal(W.normalizeWeeklyXPostResult(xres({ outcome: 'post', text: GOOD, path: '/', pr: 40, image: '../x.png' }), twoPrs()).image, null);
});

test('normalizeWeeklyXPostResult: 決まりに合わない文案は使わない', () => {
    const bad = (over) => W.normalizeWeeklyXPostResult(xres({ outcome: 'post', text: GOOD, path: '/', pr: 40, ...over }), twoPrs());
    for (const [name, over] of Object.entries({
        '始まりが違う': { text: 'レッスンを試せるようになりました。' },
        'Scratch': { text: `${GOOD}Scratch のように使えます。` },
        'スクラッチ': { text: `${GOOD}スクラッチのように使えます。` },
        '出版社': { text: `${GOOD}東京書籍の教科書に合います。` },
        'URL': { text: `${GOOD}https://example.com/` },
        'スキームの無いリンク': { text: `${GOOD}example.com を見てください。` },
        '人を呼ぶ': { text: `${GOOD}@someone` },
        'ハッシュタグ': { text: `${GOOD}#x` },
        'コードの囲みを閉じる': { text: `${GOOD}\n\`\`\`\n## x` },
        '一言の余白が残らない': { text: `${GOOD}${'あ'.repeat(5)}` },
        'ほかのサイト': { path: '//example.com/' },
        'クエリ': { path: '/?a=1' },
        '材料に無い PR': { pr: 99 },
        'エディタを変えた週の決まり文句': { text: '今週のスモウルビー：基本の画面は変えていません。レッスンを試せるようになりました。' },
        '文が無い': { text: undefined },
    })) assert.equal(bad(over).outcome, 'invalid', name);
    assert.equal(W.normalizeWeeklyXPostResult(xres(undefined), twoPrs()).outcome, 'invalid');
    assert.equal(W.normalizeWeeklyXPostResult(null, twoPrs()).outcome, 'invalid');
    assert.equal(W.normalizeWeeklyXPostResult({ signal: 'hitl', reason: 'x' }, twoPrs()).outcome, 'invalid');
});

test('normalizeWeeklyXPostResult: 紹介できる変更が無ければ休む', () => {
    const r = W.normalizeWeeklyXPostResult(xres({ outcome: 'skip', reason: '内部の整理だけ' }), twoPrs());
    assert.deepEqual(r, { outcome: 'skip', reason: '内部の整理だけ' });
});

test('weeklyXPostPromptText: 材料と、前に出した Issue の番号を渡す', () => {
    const t = W.weeklyXPostPromptText('2026-12-28', twoPrs(), { issues: { '2026-12-21': 4500, '2026-12-28': 4600 } });
    assert.match(t, /- #40 .*標準課題/);
    assert.match(t, /- #41 .*エディタ/);
    assert.match(t, /#4500/);
    assert.ok(!/#4600/.test(t), 'その週のものは入れない');
    assert.match(W.weeklyXPostPromptText('2026-12-28', twoPrs(), null), /まだ無い/);
});

test('renderWeeklyXPostIssue: worker の文案があれば、それと元の PR・おすすめの画像を入れる', () => {
    const material = twoPrs();
    const post = W.normalizeWeeklyXPostResult(xres({ outcome: 'post', text: GOOD, path: '/assignments/jhs/', pr: 40,
        image: 'docs/lessons/screenshots/0201.png', imageNote: '標準課題の@ページ' }), material);
    const { body } = W.renderWeeklyXPostIssue('2026-12-28', { material, post, repo: 'o/r' });
    assert.ok(body.includes(`\`\`\`text\n${post.draft}\n\`\`\``));
    assert.match(body, /元にした PR: #40/);
    assert.match(body, /blob\/develop\/docs\/lessons\/screenshots\/0201\.png（おすすめ）/);
    assert.ok(!/@ページ/.test(body));
    assert.ok(!/決まった文案/.test(body));
    assert.match(body, /1 週間後/);
    assert.match(body, /- \[ \] 本人の一言/);
});

test('renderWeeklyXPostIssue: 1 行目が目印。文案・画像の候補・材料・確かめること。AI は投稿しない', () => {
    const material = W.selectWeeklyMaterial([
        pr(30, 'feat(lessons): @someone をレッスンに\n2 行目', ['packages/scratch-gui/src/lib/lessons/a.js',
            'docs/lessons/screenshots/0201.png']),
        pr(31, 'chore(autopilot): x', ['tools/autopilot/src/a.js']),
    ]);
    const { title, body } = W.renderWeeklyXPostIssue('2026-12-21', { material, repo: 'o/r' });
    assert.equal(title, 'chore(sns): 今週のスモウルビー（2026-12-21）');
    const lines = body.split('\n');
    assert.equal(lines[0], '<!-- autopilot-weekly-x-post week=2026-12-21 -->');
    for (const h of ['## 文案', '## 添える画像の候補', '## 材料', '## 確かめること']) assert.ok(lines.includes(h), h);
    assert.match(body, /2026-12-14.*2026-12-20/);
    assert.match(body, /```text\n今週のスモウルビー：/);
    assert.match(body, /決まった文案/, 'worker の文案が無いことを書く');
    assert.match(body, /- #30 /);
    assert.ok(!/#31/.test(body), '見えない PR は材料に並べない');
    assert.match(body, /外した PR: 1 件/);
    assert.match(body, /https:\/\/github\.com\/o\/r\/blob\/develop\/docs\/lessons\/screenshots\/0201\.png/);
    assert.match(body, /投稿は人間/);
    assert.match(body, /Scratch の名前/);
    assert.match(body, /- \[ \] 書いてあることが本当/, '文案が本当かを人間が確かめる');
    // PR の題の @ で人を呼ばない・改行で本文を崩さない
    assert.ok(!/@someone/.test(body));
    assert.ok(!/\n2 行目/.test(body));
    // 行頭のディレクティブを書かない（daemon が誤って読む）
    assert.ok(!/^(?:<!--\s*)?autopilot-(?:base|after|assignee|weight|recheck):/im.test(body));
});

test('renderWeeklyXPostIssue: PR を取れないときも文案を入れ、そのことを書く。確かめていない「変えていません」は書かない', () => {
    const failed = W.renderWeeklyXPostIssue('2026-12-21', { material: null, materialError: true, repo: 'o/r' }).body;
    assert.match(failed, /先週の PR を取れませんでした/);
    assert.match(failed, /```text\n今週のスモウルビー：/);
    assert.ok(!/変えていません。/.test(failed));
    assert.match(failed, /画像の候補は見つかりませんでした/);
});

test('findWeeklyXPostIssue: Bot が作った、その週の目印か題のものだけ', () => {
    const week = '2026-12-21';
    const issues = [
        { number: 10, firstLine: W.weeklyXPostMarker(week), title: 'x', user: bot() },
        { number: 11, firstLine: W.weeklyXPostMarker('2026-12-14'), title: W.weeklyXPostTitle('2026-12-14'), user: bot() },
        { number: 12, firstLine: W.weeklyXPostMarker(week), title: W.weeklyXPostTitle(week), user: { login: 'someone', type: 'User' } },
        { number: 13, firstLine: 'hello', title: W.weeklyXPostTitle(week), user: bot() },
    ];
    assert.equal(W.findWeeklyXPostIssue(issues, week), 13);
    assert.equal(W.findWeeklyXPostIssue(issues.slice(1, 3), week), null);
    assert.equal(W.findWeeklyXPostIssue(null, week), null);
});

test('weeklyXPostPlan: その週の記録か Issue があれば作らない。無ければ作る', () => {
    const now = Date.parse('2026-12-21T00:00:00Z'); // 月曜 9:00 JST
    let plan = W.weeklyXPostPlan(now, { issues: { '2026-12-14': 4400 } }, {});
    assert.equal(plan.action, 'create');
    assert.equal(plan.week, '2026-12-21');
    assert.deepEqual(plan.range, { from: '2026-12-14T00:00:00+09:00', to: '2026-12-20T23:59:59+09:00' });
    assert.deepEqual(plan.record, { issues: { '2026-12-14': 4400 } });

    plan = W.weeklyXPostPlan(now, { issues: { '2026-12-21': 4500 } }, {});
    assert.equal(plan.action, 'none');
    assert.equal(plan.issue, 4500);

    plan = W.weeklyXPostPlan(now, null, { issue: 4501 });
    assert.equal(plan.action, 'none');
    assert.deepEqual(plan.record, { issues: { '2026-12-21': 4501 } });
});

test('recordWeeklyXPostIssue: 週ごとに足し、古いものは 8 週で捨てる', () => {
    let rec = null;
    for (let d = 1; d <= 10; d++) rec = W.recordWeeklyXPostIssue(rec, `2027-01-${String(d).padStart(2, '0')}`, d);
    assert.equal(Object.keys(rec.issues).length, W.WEEKLY_X_POST_KEEP_WEEKS);
    assert.equal(rec.issues['2027-01-01'], undefined);
    assert.equal(rec.issues['2027-01-10'], 10);
});

test('weeklyXPostIntents / weeklyXPostSummary', () => {
    assert.deepEqual(W.weeklyXPostIntents(), [{ field: 'Status', value: 'Backlog' }, { field: 'Kind', value: 'Issue' }]);
    assert.match(W.weeklyXPostSummary({ action: 'create', week: '2026-12-21' }, 9), /#9/);
    assert.match(W.weeklyXPostSummary({ action: 'rest', week: '2026-12-21', reason: '内部の整理だけ' }), /休む.*内部の整理だけ/);
    assert.match(W.weeklyXPostSummary({ action: 'none', week: '2026-12-21', issue: 8 }, 8), /#8.*作らない/);
});
