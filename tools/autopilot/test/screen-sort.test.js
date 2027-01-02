'use strict';
// 小さな PR を、人間が先に見る・AI が確かめる・画面の確認なしに分ける決まり（#6117・EPIC #6034 の C6・C7）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { fileAreas, decideSort, renderSortComment, latestSort, sortView, sortTarget, releaseWhen } = require('../src/screen-sort');
const { screenSortErrors, validateResult } = require('../src/contract');
const { siteFileTest } = require('../src/screen-sort-io');
const examples = require('./fixtures/screen-sort-examples.json');

const ROOT = path.join(__dirname, '..', '..', '..');
const GUI = 'packages/scratch-gui/src/components/gui/gui.jsx';
const isSite = (f) => /^(packages|assignments|guide)\//.test(f);
const areas = (files, o = {}) => fileAreas(files, { isSite, ...o });
const facts = (o = {}) => {
    const f = { adds: false, fixes: false, student: false, reason: '理由', points: [], ...o };
    return { kind: f.adds ? 'human' : f.fixes ? 'ai' : 'none', ...f };
};
const sort = (files, f, prior = null, o) => decideSort({ areas: areas(files, o), facts: f, prior });
const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot', id: 297607354 };

test('EPIC の手本の PR が、人間の合意したとおりに分かれる（人間 14 件・AI 6 件）', async () => {
    const test1 = await siteFileTest(ROOT);
    for (const x of examples) {
        const f = facts({ adds: x.adds, fixes: x.fixes, student: x.student, reason: x.title });
        assert.deepStrictEqual(screenSortErrors(f), [], `#${x.pr}`);
        const r = decideSort({ areas: fileAreas(x.files, { isSite: test1 }), facts: f, prior: null });
        assert.strictEqual(r.kind, x.want, `#${x.pr} ${x.title}`);
        assert.strictEqual(r.reason, x.title);
    }
    assert.deepStrictEqual(['human', 'ai'].map((k) => examples.filter((x) => x.want === k).length), [14, 6]);
});

test('D4・C7: エディタもページも変えなければ、AI が何と言っても画面の確認は無し。理由は変えたファイルから作る', () => {
    const none = (files, want) => {
        for (const f of [null, facts({ adds: true, student: true })]) {
            const r = sort(files, f);
            assert.deepStrictEqual([r.kind, r.points], ['none', []], files.join());
            assert.ok(r.reason.startsWith(want), r.reason);
        }
    };
    none(['docs/mesh/README.md', 'README.md'], '文書だけ');
    none(['infra/smalruby-classroom/lambda/a.ts'], 'サーバーだけ');
    none(['tools/autopilot/src/monitor.js', 'docs/autopilot/review.md', '.claude/rules/autopilot/prompts.md', 'bin/autopilot-push'], 'autopilot だけ');
    none(['tools/playwright-verify/run.mjs'], '開発の道具だけ');
    none(['infra/smalruby-api/a.ts', 'docs/x.md'], 'サーバーと文書だけ');
    none(['infra/smalruby-api/a.ts', 'tools/autopilot/a.js', 'docs/x.md'], 'サーバーと autopilot と文書だけ');
});

test('D30: サーバーだけは確認を出さず、画面に出る所を理由に書く', () => {
    const r = sort(['infra/smalruby-classroom/lambda/a.ts'], facts({ reason: '評価の点の文が変わる' }));
    assert.deepStrictEqual([r.kind, r.reason], ['none', 'サーバーだけ。評価の点の文が変わる']);
});

test('D4: 使い方のページのもとになる文書は、ページとみなす', async () => {
    const isPage = await siteFileTest(ROOT);
    assert.strictEqual(isPage('docs/extension-smalrubot-s1/guide.ja.md'), true);
    assert.strictEqual(isPage('docs/mesh/README.md'), false);
    assert.strictEqual(isPage('guide/artec-robo/index.html'), true);
    assert.strictEqual(isPage('assignments/index.html'), true);
    assert.strictEqual(isPage('tools/autopilot/src/monitor.js'), false);
});

test('D1・D2: 生徒の画面でも戻すだけなら AI。増えるものと混ざれば人間。文書やサーバーが混ざっても、画面の変わり方で決まる', () => {
    assert.strictEqual(sort([GUI], facts({ fixes: true, student: true })).kind, 'ai');
    assert.strictEqual(sort([GUI], facts({ adds: true, fixes: true })).kind, 'human');
    assert.strictEqual(sort([GUI, 'docs/a.md', 'tools/autopilot/src/a.js'], facts({ fixes: true })).kind, 'ai');
    assert.strictEqual(sort([GUI, 'infra/a/b.ts'], facts({ adds: true })).kind, 'human');
    assert.strictEqual(sort([GUI], facts()).kind, 'none');
});

test('決められないとき・食い違うときは、人間が先に見る', () => {
    const human = (r, re) => { assert.strictEqual(r.kind, 'human'); assert.match(r.reason, re); };
    human(sort([GUI], null), /決められなかった/);
    human(sort([GUI], facts({ student: true })), /食い違/);                       // 見えないはずなのに、生徒の画面の印
    human(sort([GUI], { ...facts({ adds: true }), kind: 'none' }), /食い違/);      // 増えるのに、確認なし
    human(sort([GUI], { ...facts({ fixes: true }), kind: 'none' }), /食い違/);
    human(sort([GUI], { ...facts({ fixes: true }), kind: 'human' }), /^理由$/);    // AI が重いほうを選んだら、そのまま
    human(sort(['docs/a.md'], facts(), null, { incomplete: true }), /全部は読めなかった/);
    human(sort([], facts()), /決められなかった|全部は読めなかった/);
});

test('D14: 一度「人間が先に見る」になったら軽くしない。重いほうへは分け直す', () => {
    const human = sort([GUI], facts({ adds: true, reason: '1 行を足す' }));
    const again = sort([GUI], facts({ fixes: true, reason: '重なりを直す' }), human);
    assert.deepStrictEqual([again.kind, again.reason], ['human', '一度、人間が先に見ると決めた。重なりを直す']);
    assert.strictEqual(sort([GUI], facts(), human).kind, 'human');
    const ai = sort([GUI], facts({ fixes: true }));
    assert.strictEqual(sort([GUI], facts({ adds: true }), ai).kind, 'human');
});

test('D29・D39: 画面の変更が全部無くなったら「画面の確認なし」。また増えたら、人間が先に見るに戻る', () => {
    const human = sort([GUI], facts({ adds: true }));
    const gone = sort(['docs/a.md'], null, human);
    assert.deepStrictEqual([gone.kind, gone.reason, gone.points], ['none', '画面の変更が無くなった（文書だけ）', []]);
    assert.strictEqual(sort([GUI], facts({ fixes: true }), gone).kind, 'human');
    const ai = sort([GUI], facts({ fixes: true }));
    assert.strictEqual(sort([GUI], facts({ reason: '中の作りだけ' }), ai).kind, 'none');
});

test('D11: 見る点は 1〜3 個。無ければ「変わった所の全体」、4 つ以上はまとめる', () => {
    assert.deepStrictEqual(sort([GUI, 'docs/a.md'], facts({ adds: true })).points, [{ title: '変わった所の全体', files: [GUI] }]);
    const points = ['一', '二', '三', '四'].map((title) => ({ title, files: [`packages/${title}.js`] }));
    const r = sort([GUI], facts({ adds: true, points })).points;
    assert.deepStrictEqual(r.map((p) => p.title), ['一', '二', '三・四']);
    assert.deepStrictEqual(r[2].files, ['packages/三.js', 'packages/四.js']);
});

test('結果の形: 正しい形だけを通し、違っても済んだ仕事ごと Blocked にしない', () => {
    const ok = facts({ adds: true, points: [{ title: '題', files: [GUI] }] });
    assert.deepStrictEqual(screenSortErrors(ok), []);
    for (const bad of [null, [], 'human', { ...ok, kind: 'x' }, { ...ok, adds: 'true' }, { ...ok, student: undefined }, { ...ok, reason: '' }, { ...ok, reason: '1\n2' },
        { ...ok, reason: 'あ'.repeat(121) }, { ...ok, points: 'x' }, { ...ok, points: [{ title: '' }] }, { ...ok, points: [{ title: '題', files: [1] }] }]) {
        assert.ok(screenSortErrors(bad).length, JSON.stringify(bad));
    }
    const result = { issue: 1, phase: 'review', signal: 'done', summary: '', hitl: true, screenSort: { kind: 'x' } };
    assert.strictEqual(validateResult(result).ok, true);
});

test('対象は develop 宛ての PR だけ。EPIC の子は、topic 宛ても develop 宛ても分けない（D25・D45）', () => {
    const small = { kind: 'Issue' };
    assert.strictEqual(sortTarget({ epicFlow: false, pr: 5, parent: null }), true);
    assert.strictEqual(sortTarget({ epicFlow: false, pr: 5, parent: { number: 1, item: small } }), true);
    assert.strictEqual(sortTarget({ epicFlow: true, pr: 5, parent: null }), false);
    assert.strictEqual(sortTarget({ epicFlow: false, pr: null, parent: null }), false);
    assert.strictEqual(sortTarget({ epicFlow: false, pr: 5, parent: { number: 1, item: { kind: 'EPIC' } } }), false);
    assert.strictEqual(sortTarget({ epicFlow: false, pr: 5, parent: { number: 1, item: null } }), false);
});

test('目印のコメントに書いて、読み直せる。Bot のものだけを信じ、いちばん新しいものを使う', () => {
    const s = { ...sort([GUI], facts({ adds: true, reason: '足す --> <!-- x', points: [{ title: '題 <!-- y', files: [GUI] }] })), when: 'after-school', head: 'abcdef1234' };
    const body = renderSortComment(s);
    assert.match(body.split('\n')[0], /^<!-- autopilot-screen-sort kind=human head=abcdef1 -->$/);
    assert.strictEqual(body.split('\n').slice(2).join('\n').includes('<!--'), false);
    assert.match(body, /人間が先に見る/);
    assert.match(body, /授業の時間の外/);
    const back = latestSort([{ body, user: BOT }]);
    assert.deepStrictEqual([back.kind, back.reason, back.points, back.once, back.when, back.head], ['human', s.reason, s.points, true, 'after-school', 'abcdef1']);
    assert.strictEqual(latestSort([{ body, user: { login: 'someone', type: 'User' } }]), null);
    assert.strictEqual(latestSort([{ body: body.split('\n')[0], user: BOT }]), null);
    assert.strictEqual(latestSort([{ body: `> ${body}`, user: BOT }]), null);
});

test('いつ本番に出るかは、リリースの分類と同じ', () => {
    const d = (o) => releaseWhen({ category: 'A', timing: 'anytime', filesIncomplete: null, ...o });
    assert.strictEqual(d({}), 'none');
    assert.strictEqual(d({ category: 'B' }), 'soon');
    assert.strictEqual(d({ category: 'B', timing: 'after-school' }), 'after-school');
    assert.strictEqual(d({ category: 'C', timing: 'after-school' }), 'after-school');
    assert.strictEqual(d({ filesIncomplete: { listed: 1, changed: 2 }, timing: 'after-school' }), 'unknown');
    // 使い方のページのもとの文書だけは、それだけでは出ず、次にエディタが出るときに出る
    assert.strictEqual(releaseWhen({ category: 'A', timing: 'anytime' }, { page: true }), 'next');
    assert.deepStrictEqual(sortView({ kind: 'none', reason: 'r', points: [], when: 'none' }, 7),
        { pr: 7, kind: 'none', label: '画面の確認なし', reason: 'r', when: '本番には出ない', points: [], swap: 'yes', shown: false });
});

test('review と address-review の手順書が、分け方と手本を持つ', () => {
    const { readPromptWithParts } = require('./helpers/prompts');
    for (const f of ['autopilot-review.md', 'autopilot-address-review.md']) {
        const s = readPromptWithParts(f);
        assert.match(s, /"screenSort"/, f);
        for (const x of examples) assert.ok(s.includes(`#${x.pr}`), `${f}: #${x.pr}`);
    }
    // セッションの AI も同じ決まりで頼む。決まりから docs をたどれて、docs に頼み方がある
    assert.match(fs.readFileSync(path.join(ROOT, '.claude/rules/merge-and-release.md'), 'utf8'), /docs\/autopilot\/small-pr-check\.md/);
    assert.match(fs.readFileSync(path.join(ROOT, 'docs/autopilot/small-pr-check.md'), 'utf8'), /## セッションの AI が自分で作った小さな PR[\s\S]*人間が「よい」と答えてから/);
});

test('セッションの AI の頼み方の表だけで、前と後をどこで撮るかが決まる（本番では撮らない・#6194）', () => {
    const doc = fs.readFileSync(path.join(ROOT, 'docs/autopilot/small-pr-check.md'), 'utf8');
    const section = doc.split('## セッションの AI が自分で作った小さな PR')[1].split('\n## ')[0];
    for (const name of ['人間が先に見る', 'AI が確かめる']) {
        const row = section.split('\n').find((l) => l.startsWith(`| ${name} |`));
        assert.match(row, /前（develop のプレビュー）と後（PR のプレビュー）/, name);
        assert.doesNotMatch(row, /本番/, name);
    }
    assert.match(section, /https:\/\/preview\.smalruby\.app\/develop\//);
    assert.match(section, /preview-status --pr <PR>/);
});

test('リリース確認の手順書は、比べる相手を develop のプレビューにする（本番はコンテナから開けない・#6194）', () => {
    const read = (f) => fs.readFileSync(path.join(ROOT, 'tools/autopilot/prompts', f), 'utf8');
    const lineOf = (text, key) => text.split(/\n *- /).find((l) => l.includes(key));
    const collect = read('parts/release-check-collect.md');
    for (const [text, key] of [
        [collect, '「公開したコースが、授業の途中の先生と生徒に'],
        [collect, '「生徒が見る画面・操作と、年度始めの設定が変わっていない」'],
        [read('autopilot-release-check.md'), '前からあるかは、'],
    ]) {
        const item = lineOf(text, key);
        assert.match(item, /develop のプレビュー/, key);
        assert.doesNotMatch(item, /本番(の版|か)/, key);
    }
});

// ---- 画面を撮る段へ移す（#6118） ----
const { planShot, renderSortComment: renderSort, latestSort: readSort } = require('../src/screen-sort');
const REVIEWED = [{ field: 'Status', value: 'Review' }, { field: 'AI Status', value: null }];
const shotSort = (o = {}) => ({ kind: 'human', reason: 'r', points: [{ title: 'a', files: [] }], once: true, when: 'next', head: 'aaaaaaa', ...o });
const plan = (o = {}) => planShot({ intents: REVIEWED, hitl: true, sort: shotSort(), result: { phase: 'review', signal: 'done' }, ...o });

test('レビューが済んだ「人間が先に見る」「AI が確かめる」PR は、🙋 を付けずに、画面を撮る DoD へ移す', () => {
    for (const [phase, kind] of [['review', 'human'], ['address-review', 'human'], ['review', 'ai'], ['address-review', 'ai']]) {
        const p = plan({ sort: shotSort({ kind }), result: { phase, signal: 'done' } });
        assert.deepStrictEqual(p, { intents: [{ field: 'Status', value: 'DoD' }, { field: 'AI Status', value: 'Running DoD' }], hitl: false });
    }
});

test('人間が見ないもの・Must が残るもの・区切り・相談・閉じたもの・EPIC の子は、いままでどおり', () => {
    const same = { intents: REVIEWED, hitl: true };
    for (const o of [{ sort: null }, { sort: shotSort({ kind: 'none' }) }, { closed: true }, { epicFlow: true },
        { result: { phase: 'review', signal: 'hitl' } }, { result: { phase: 'review', signal: 'done', mustCount: 1 } }, { result: { phase: 'implement', signal: 'done' } }]) {
        assert.deepStrictEqual(plan(o), same, JSON.stringify(o));
    }
    const other = [{ field: 'Status', value: 'In Progress' }];
    assert.deepStrictEqual(plan({ intents: other }), { intents: other, hitl: true });
});

test('いまの版の画面をもう撮ってあれば、撮り直さずに人間へ。撮り終えた verify も、必ず DoD + 🙋 にする', () => {
    const human = { intents: [{ field: 'Status', value: 'DoD' }, { field: 'AI Status', value: null }], hitl: true };
    assert.deepStrictEqual(plan({ sort: shotSort({ shot: 'aaaaaaa' }) }), human);
    assert.deepStrictEqual(plan({ sort: shotSort({ shot: 'bbbbbbb' }) }).hitl, false);
    assert.deepStrictEqual(plan({ intents: [], hitl: false, result: { phase: 'verify', signal: 'done' } }), human);
    assert.deepStrictEqual(plan({ intents: [{ field: 'Status', value: 'Blocked' }], result: { phase: 'verify', signal: 'hitl' } }).intents, [{ field: 'Status', value: 'Blocked' }]);
});

test('撮った版は目印のコメントに残る。形の違うものは読まない', () => {
    const c = (s) => [{ body: renderSort(s), user: { login: 'smalruby3-editor-bot[bot]', type: 'Bot', id: 297607354 } }];
    assert.strictEqual(readSort(c(shotSort({ shot: 'aaaaaaa' }))).shot, 'aaaaaaa');
    assert.strictEqual(readSort(c(shotSort())).shot, null);
    assert.strictEqual(readSort(c(shotSort({ shot: '../x' }))).shot, null);
});
