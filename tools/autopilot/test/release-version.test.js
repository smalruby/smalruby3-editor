'use strict';
/** release-version.test.js — 版が変わったとき、どの観点を見直すか（#6078・EPIC #6006 の B5・B6）。純粋関数だけを確かめる。 */
const { test } = require('node:test');
const assert = require('node:assert');
const v = require('../src/release-version');
const rc = require('../src/release-check');

const GUI = 'packages/scratch-gui/src';
const P = [
    { id: 'R1', files: `\`${GUI}/components/gui/**\`` },
    { id: 'R2', files: `\`${GUI}/lib/lessons/\`・\`${GUI}/components/lesson-*/*.jsx\`` },
    { id: 'R3', files: `\`${GUI}/containers/sound-tab.jsx\`` },
];
const ids = (points, change) => v.touchedPoints(points, change).ids;
const own = (...f) => ({ own: f, develop: [] });
const dev = (...f) => ({ own: [], develop: f });

test('1 つの観点だけに関わる変更・2 つに関わる変更・どれにも関わらない変更（B6）', () => {
    assert.deepStrictEqual(ids(P, own(`${GUI}/lib/lessons/a.js`)), ['R2']);
    assert.deepStrictEqual(ids(P, own(`${GUI}/components/lesson-table/row.jsx`)), ['R2']);
    assert.deepStrictEqual(ids(P, own(`${GUI}/components/gui/gui.css`, `${GUI}/containers/sound-tab.jsx`)), ['R1', 'R3']);
    assert.deepStrictEqual(ids(P, own('docs/x.md', `${GUI}/lib/lessons.test.js`, 'packages/scratch-gui/test/unit/a.js', '.claude/rules/a.md', 'tools/playwright-verify/a.mjs')), []);
    assert.deepStrictEqual(ids(P, own()), []);
});
test('決められない変更は、全部を見直す側に入れる（e3）', () => {
    assert.deepStrictEqual(ids(P, null), ['R1', 'R2', 'R3'], '変えたファイルが分からない');
    assert.deepStrictEqual(ids(P, own(`${GUI}/locales/ja.js`)), ['R1', 'R2', 'R3'], 'どの観点にも当たらない、画面のファイル');
    assert.deepStrictEqual(v.touchedPoints(P, own(`${GUI}/locales/ja.js`)).unknown, [`${GUI}/locales/ja.js`]);
    assert.deepStrictEqual(ids([...P, { id: 'R4', files: '' }], own(`${GUI}/lib/lessons/a.js`)), ['R2', 'R4'], '関わるファイルの行が無い観点');
    assert.deepStrictEqual(ids([{ id: 'R1', files: '' }], own('docs/x.md')), [], '画面に出ない変更は、行が無くても関わらない');
});
test('develop から来ただけの変更は、観点のファイルに当たるものだけを見直す', () => {
    assert.deepStrictEqual(ids(P, dev('infra/a/lambda.ts', `${GUI}/lib/other.js`)), []);
    assert.deepStrictEqual(ids(P, dev(`${GUI}/lib/other.js`, `${GUI}/lib/lessons/a.js`)), ['R2']);
    assert.deepStrictEqual(ids([{ id: 'R1', files: '' }, P[1]], dev(`${GUI}/lib/other.js`)), ['R1']);
});
test('画面に出ないファイルでも、観点が名指ししていれば関わる', () => {
    assert.deepStrictEqual(ids([{ id: 'R1', files: '`docs/a/**`' }, P[1]], own('docs/a/b.md')), ['R1']);
});
test('関わるファイルの書き方: 名前の途中の * は、フォルダをまたがない', () => {
    const m = (p, f) => v.matchesFile(p, f);
    assert.deepStrictEqual([m('a/*.js', 'a/b.js'), m('a/*.js', 'a/b/c.js'), m('a/**/c.js', 'a/b/d/c.js'), m('a/**/c.js', 'a/c.js'), m('a/', 'a/b/c'), m('a', 'a/b'), m('a/b.js', 'a/b.jsx'), m('a/**', 'ab/c')],
        [true, false, true, true, true, true, false, false]);
    assert.deepStrictEqual(v.filePatterns('`a/b.js`・`c/**`'), ['a/b.js', 'c/**']);
    assert.deepStrictEqual(v.filePatterns('a/b.js・ c/d.js'), ['a/b.js', 'c/d.js']);
});
test('読めない書き方（なし・{a,b}・文）は、行が無いのと同じに扱い、見直す側に入れる（e3）', () => {
    for (const files of ['なし', '`なし`', '画面の全体', `\`${GUI}/lib/x.{js,jsx}\``, `\`${GUI}/lib/[a-z].js\``, `\`${GUI}/a.js\`・\`!${GUI}/b.js\``]) {
        const p = { id: 'R4', files };
        assert.deepStrictEqual(v.pointsWithoutFiles([p]), ['R4'], files);
        assert.deepStrictEqual(ids([...P, p], own(`${GUI}/lib/lessons/a.js`)), ['R2', 'R4'], files);
    }
    assert.deepStrictEqual(v.pointsWithoutFiles([...P, { id: 'R4', files: '`infra/x/**`・`docs/単元/a.js`' }]), []);
});
test('topic の変更と、develop から来ただけの変更を分ける（前と同じ中身に戻したものも topic の変更・D14）', () => {
    const c = v.splitChange(['mine.js', 'dev.js', 'back.js', 'both.js'], new Set(['mine.js', 'back.js', 'both.js']), new Set(['mine.js', 'both.js']));
    assert.deepStrictEqual(c, { own: ['mine.js', 'back.js', 'both.js'], develop: ['dev.js'] });
});

const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const say = (id, body) => ({ id, body, user: bot });
const check = (n, pts) => [rc.releaseCheckMarker(n), ...pts.flatMap(([id, title, files, carried]) => [`### ${id}. ${title}`, '- OK: 出る', ...(files ? [`- 関わるファイル: \`${files}\``] : []), ...(carried ? [rc.carryOverLine(carried)] : [])])].join('\n');
const review = (round, results, version, source = 'monitor') => rc.renderReleaseReviewComment({ round, results: results.map(([id, verdict, more]) => ({ id, verdict, note: '', ...more })), comment: '', source, version });

test('答えに見た版が付き、読み戻せる。前の版で書いた言葉には、その版も付く（B5・D13・D37）', () => {
    const n = rc.normalizeReleaseReviewBody({ issue: 7, round: 5, version: 'a1b2c3d4', results: [{ id: 'R1', verdict: 'ng', note: 'x', wordsFrom: '1111111' }] });
    assert.deepStrictEqual([n.version, n.results[0].wordsFrom], ['a1b2c3d', '1111111']);
    const text = rc.renderReleaseReviewComment({ ...n, round: 5 });
    assert.match(text, /見た版: `a1b2c3d`/);
    assert.match(text, /1111111 の版で書いた/);
    assert.deepStrictEqual([rc.parseReleaseReview(text).version, rc.parseReleaseReview(text).results[0].wordsFrom], ['a1b2c3d', '1111111']);
    assert.strictEqual(rc.normalizeReleaseReviewBody({ issue: 7, round: 5, version: '<b>', results: [{ id: 'R1', verdict: 'ok' }] }).ok, false);
    assert.ok(!('version' in rc.parseReleaseReview(review(5, [['R1', 'ok']]))), '前からある答えには版が無い');
});
test('次の回へ引き継ぐ観点を、変えたファイルで決める。気になる・確かめない・版が分からないものは見直す（B6・D2）', () => {
    const comments = [say(1, check(5, [['R1', '画面', `${GUI}/components/gui/**`], ['R2', '表', `${GUI}/lib/lessons/**`], ['R3', '音', `${GUI}/a.js`], ['R4', '済み', `${GUI}/lib/lessons/**`], ['R5', '本物', `${GUI}/b.js`]])),
        say(2, review(5, [['R1', 'ok'], ['R2', 'ok'], ['R3', 'ng'], ['R4', 'ok', { resolved: true }], ['R5', 'ok', { unverified: true }]], 'aaaaaaa'))];
    const prior = v.priorAnswers(comments, 6);
    assert.deepStrictEqual(v.versionsOf(prior), ['aaaaaaa']);
    const plan = (c) => Object.fromEntries(v.carryPlan(prior, { aaaaaaa: c }).map((x) => [x.id, x.carry]));
    assert.deepStrictEqual(plan(own(`${GUI}/lib/lessons/a.js`)), { R1: true, R2: false, R3: false, R4: true, R5: false });
    assert.deepStrictEqual(plan(null), { R1: false, R2: false, R3: false, R4: true, R5: false });
    const old = [comments[0], say(2, review(5, [['R1', 'ok']]))];
    assert.strictEqual(v.carryPlan(v.priorAnswers(old, 6), {})[0].carry, false, '版の無い答え');
});
test('確かめ直しの頼み: 済みの目印が付くまで、段は recheck。答えが届いていれば result（D7）', () => {
    const mark = v.recheckMarker({ round: 6, from: 'aaaaaaa', to: 'bbbbbbb', points: ['R2'] });
    const base = [say(1, check(5, [['R1', 'x']])), say(2, review(5, [['R1', 'ok']])), say(3, rc.releaseResultMarker(5)), say(4, check(6, [['R1', 'x'], ['R2', 'y']]))];
    const mode = (...more) => rc.releaseCheckMode([...base, ...more.map((b, i) => say(10 + i, b))]);
    assert.strictEqual(mode().mode, 'collect');
    assert.deepStrictEqual(mode(mark), { mode: 'recheck', round: 6, from: 'aaaaaaa', to: 'bbbbbbb', points: ['R2'] });
    assert.strictEqual(mode(mark, v.recheckedMarker({ round: 6, to: 'bbbbbbb' })).mode, 'collect');
    assert.deepStrictEqual(mode(mark, v.recheckMarker({ round: 6, from: 'bbbbbbb', to: 'ccccccc', points: ['R1'] })), { mode: 'recheck', round: 6, from: 'aaaaaaa', to: 'ccccccc', points: ['R1', 'R2'] }, '済む前にまた変わったら、合わせる');
    assert.strictEqual(mode(mark, review(6, [['R1', 'ok']])).mode, 'result');
    const fake = [...base, { id: 9, body: mark, user: { login: 'someone', type: 'User' } }];
    assert.strictEqual(rc.releaseCheckMode(fake).mode, 'collect', 'autopilot のほかが書いた目印は信じない');
});
test('画面に出す知らせ: 1 度も答えていない観点に「もう一度」と出さない（D36）', () => {
    const t = v.changeText({ from: 'aaaaaaa', to: 'bbbbbbb', points: ['R2'] }, { sent: true });
    assert.match(t, /答えたあとで.*aaaaaaa → bbbbbbb.*R2 だけ、もう一度見てください/);
    const first = v.changeText({ from: 'aaaaaaa', to: 'bbbbbbb', points: ['R2'], reset: ['R2'], words: ['R2'] }, { sent: false });
    assert.ok(!/もう一度/.test(first) && /R2 の選んだ答えを戻しました/.test(first) && /印と言葉は残/.test(first));
    assert.match(v.changeText({ from: 'aaaaaaa', to: 'bbbbbbb', points: [] }, { sent: false }), /見直すものはありません/);
});

test('画面に出す知らせ: 戻した答え・残した言葉があるときだけ、そう書く（答えていない・1 つだけ・全部）', () => {
    const say = (reset, words) => v.changeText({ from: 'aaaaaaa', to: 'bbbbbbb', points: ['R1', 'R2'], reset, words }, { sent: false });
    assert.strictEqual(say([], []), '版が変わりました（aaaaaaa → bbbbbbb）。R1・R2 に関わる所が変わりました。いまの画面を見て、選んでください。');
    assert.strictEqual(say(['R1'], []), '版が変わりました（aaaaaaa → bbbbbbb）。R1・R2 に関わる所が変わりました。R1 の選んだ答えを戻しました。いまの画面を見て、選んでください。');
    assert.strictEqual(say(['R1', 'R2'], ['R2']), '版が変わりました（aaaaaaa → bbbbbbb）。R1・R2 の選んだ答えを戻しました。R2 の印と言葉は残しています。いまの画面を見て、選んでください。');
    assert.ok(!/戻しました|残して/.test(say(undefined, undefined)), '前の daemon が残した覚えには、戻したかが無い');
});
