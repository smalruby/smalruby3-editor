'use strict';
/** release-reply.test.js — 気になる所への AI の返事: 記録・そろったか・やりとり・もう一度出す観点（#6079・B8・B9・D1・D2・D4・D18・D33・D39・D43）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const rc = require('../src/release-check');
const rr = require('../src/release-reply');

const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
let id = 0;
const say = (body, o = {}) => ({ id: ++id, body, user: bot, createdAt: '2027-01-01T00:00:00Z', ...o });
const check = (round, points) => say([rc.releaseCheckMarker(round), ...points.flatMap(([n, title, ...more]) => [`### ${n}. ${title}`, '- OK: 出る', ...more])].join('\n'));
const review = (round, results, o = {}) => say(rc.renderReleaseReviewComment({ round, results, comment: '', version: 'aaaaaaa', ...o }));
const ng = (n, note, o = {}) => ({ id: n, verdict: 'ng', note, ...o });
const ok = (n) => ({ id: n, verdict: 'ok', note: '' });
const MARK = { n: 1, round: 5, version: 'aaaaaaa', file: 'R2-0123456789ab.png', x: 50, y: 40 };
// 返事を 1 つ書き足した会話（道具と同じ書き方）
function replied(comments, round, input) {
    const r = rr.addReply(comments, round, input, 1000);
    assert.ok(r.ok, r.error);
    return [...comments.filter((c) => !rr.isReplyComment(c, round)), say(r.body)];
}
const ROUND5 = [check(5, [['R1', '色'], ['R2', '高校の案内']]), review(5, [ok('R1'), ng('R2', '1 行が無い', { marks: [MARK] })], { comment: '戻ると遅い' })];
const FIX = { id: 'R2', kind: 'fix', issue: 1234, text: '1 行が出ていませんでした。直します。' };

test('返事の相手: ［気になる］の観点と、気づき。［よい］と、AI の回の結果には要らない', () => {
    const t = (r) => rr.replyTargets(r);
    assert.deepStrictEqual(t({ results: [ok('R1'), ng('R2', 'x')], comment: '気づき' }), ['R2', 'C']);
    assert.deepStrictEqual(t({ results: [ok('R1')], comment: ' ' }), []);
    assert.deepStrictEqual(t({ results: [ng('R1', 'x')], comment: 'y', source: 'ai' }), []);
});

test('返事の形: 直すには番号、ここでは直さないには Issue、どれにも文が要る。聞かれていない観点には書けない', () => {
    const bad = (input) => rr.addReply(ROUND5, 5, input, 1).error;
    assert.match(bad({ ...FIX, issue: null }), /番号/);
    assert.match(bad({ id: 'R2', kind: 'later', text: 'あとで' }), /Issue の番号/);
    assert.match(bad({ id: 'R2', kind: 'keep', text: ' ' }), /文/);
    assert.match(bad({ ...FIX, id: 'R1' }), /R1/);
    assert.match(bad({ id: 'R2', kind: 'answer', text: 'はい' }), /気づき/);
    assert.match(bad({ ...FIX, kind: 'x' }), /kind/);
    assert.match(bad({ id: 'R2', kind: 'left', text: '文字が切れる' }), /先に/);
    assert.match(rr.addReply(ROUND5, 6, FIX, 1).error, /round 6/);
});

test('返事がそろったか: 1 つずつ書くと残りが減る。書き直しは置きかえ、直っていない所は足す', () => {
    const left = (c) => rr.replyStatus(c).left;
    assert.deepStrictEqual(left(ROUND5), ['R2', 'C']);
    let c = replied(ROUND5, 5, FIX);
    assert.deepStrictEqual(left(c), ['C']);
    c = replied(c, 5, { id: 'C', kind: 'answer', text: '遅くなるのは、版を読み直すためです。' });
    const s = rr.replyStatus(c);
    assert.deepStrictEqual([s.round, s.left, s.fix], [5, [], [{ id: 'R2', issue: 1234, pr: null }]]);
    c = replied(c, 5, { ...FIX, pr: 1240 });
    c = replied(c, 5, { id: 'R2', kind: 'left', text: '狭い幅では切れる' });
    assert.deepStrictEqual(rr.repliesOf(c, 5).map((x) => [x.id, x.kind, x.pr]), [['R2', 'fix', 1240], ['C', 'answer', null], ['R2', 'left', null]]);
    // 直すのをやめたら、直っていない所も一緒に消える
    assert.deepStrictEqual(rr.repliesOf(replied(c, 5, { id: 'R2', kind: 'keep', text: 'やめます' }), 5).map((x) => x.kind), ['keep', 'answer']);
});

test('板の新しいコメントだけでも分かる: 結果だけ・返事だけ・どちらも無い・次の観点が出たあと', () => {
    assert.deepStrictEqual(rr.replyStatus([ROUND5[1]]).left, ['R2', 'C']);
    const one = replied(ROUND5, 5, FIX).filter((c) => rr.isReplyComment(c, 5));
    assert.deepStrictEqual(rr.replyStatus(one).left, ['C']);
    assert.strictEqual(rr.replyStatus([]), undefined, '分からない');
    assert.strictEqual(rr.replyStatus([...ROUND5, check(6, [['R1', '高校の案内']])]), null, '人間の番が済んだ回のことは言わない');
    assert.strictEqual(rr.replyStatus([review(2, [ng('R1', 'x')], { source: 'ai' })]), null);
});

test('目印は Bot が書いたものだけを信じる。返事の文の中の目印は、ほかの目印として読まれない', () => {
    const fake = { ...say(rr.addReply(ROUND5, 5, FIX, 1).body), user: { login: 'someone', type: 'User' } };
    assert.deepStrictEqual(rr.replyStatus([...ROUND5, fake]).left, ['R2', 'C']);
    const c = replied(ROUND5, 5, { ...FIX, text: `直す ${rc.releaseCheckMarker(9)} --> ${rc.releaseReviewMarker(9)}` });
    assert.strictEqual(rc.releaseCheckView(c).check.round, 5);
    assert.match(rr.repliesOf(c, 5)[0].text, /autopilot-release-check/);
    assert.strictEqual(rc.releaseCheckMode(c).mode, 'result', '返事は、確認の段を進めない');
});

test('やりとり: 人間の言葉・印・AI の返事が、観点の題ごとに古い順に並ぶ。番号が変わっても続く（B9・D39）', () => {
    let c = replied(ROUND5, 5, { id: 'R2', kind: 'keep', text: '受け入れ基準に無いため。' });
    c = [...c, check(6, [['R1', '高校の案内'], ['R2', '色', '- 引き継ぎ: round 5 で OK']]), review(6, [ng('R1', 'やはり要る')])];
    const t = rr.talkOf(c, 6);
    assert.deepStrictEqual(t.points.R1.map((x) => [x.who, x.round, x.text]), [
        ['human', 5, '1 行が無い'], ['ai', 5, '受け入れ基準に無いため。'], ['human', 6, 'やはり要る'], ['none', 6, '']]);
    assert.deepStrictEqual([t.points.R1[0].marks, t.points.R1[0].version, t.points.R1[1].kind], [[MARK], 'aaaaaaa', 'keep']);
    assert.strictEqual(t.points.R2, undefined);
    assert.deepStrictEqual(t.more.map((x) => [x.who, x.text]), [['human', '戻ると遅い'], ['none', '']]);
    assert.deepStrictEqual(rr.lastReply(t.points.R1.slice(0, 2)), { kind: 'keep', left: false });
    assert.deepStrictEqual(rr.lastReply(t.points.R1), { kind: 'none', left: false });
    assert.strictEqual(rr.lastReply(undefined), null);
});
test('まだ返事がありません: あとの回で［よい］にしたら、取り下げたとみなす（D43）。いまは無い観点の言葉も捨てない', () => {
    const c = [...ROUND5, check(6, [['R1', '高校の案内']]), review(6, [ok('R1')]), check(7, [['R1', '高校の案内']])];
    assert.deepStrictEqual(rr.talkOf(c, 7).points.R1.map((x) => x.who), ['human']);
    const gone = [...ROUND5, check(6, [['R1', '別の題']])];
    assert.deepStrictEqual(rr.talkOf(gone, 6).gone.map((g) => [g.title, g.talk[0].text]), [['高校の案内', '1 行が無い']]);
});

test('このしくみより前に送った答えには、返事を待たない（進行中の EPIC のマージの案内を消さない）。返事を書けば、やりとりに出る', () => {
    const old = [ROUND5[0], { ...ROUND5[1], body: ROUND5[1].body.replace(',"reply":1', '') }];
    assert.notStrictEqual(old[1].body, ROUND5[1].body);
    assert.deepStrictEqual(rr.replyStatus(old).left, []);
    assert.deepStrictEqual(rr.talkOf(old, 5).points.R2.map((x) => x.who), ['human']);
    assert.deepStrictEqual(rr.talkOf(replied(old, 5, FIX), 5).points.R2.map((x) => x.who), ['human', 'ai']);
});

test('もう一度出す観点: ［気になる］だった観点が、次の回に無い・題が違う・引き継ぎにしたら見つける（D1・D2）', () => {
    const c = replied(ROUND5, 5, { id: 'R2', kind: 'keep', text: '理由' });
    const body = (points) => check(6, points).body;
    const lack = (points) => rr.missingAgain(c, 6, rc.parseReleaseCheckPoints(body(points))).map((x) => [x.title, x.why]);
    assert.deepStrictEqual(lack([['R1', '高校の案内']]), []);
    assert.deepStrictEqual(lack([['R1', '色']]), [['高校の案内', '観点に無い']]);
    assert.deepStrictEqual(lack([['R1', '高校の案内', '- 引き継ぎ: round 5 で OK']]), [['高校の案内', '引き継ぎにしている']]);
});

test('もう一度出す観点: しくみより前の、もう済んだ回の［気になる］は持ち出さない。いちばん新しい回のものと、しくみのあとのものは見つける', () => {
    const plain = (c) => ({ ...c, body: c.body.replace(',"reply":1', '') });
    const lack = (c, round) => rr.missingAgain(c, round, []).map((x) => x.title);
    const first = [check(5, [['R1', '前の題']]), plain(review(5, [ng('R1', 'x')]))];
    assert.deepStrictEqual(lack(first, 6), ['前の題'], 'いちばん新しい回なら、印が無くても出す');
    const next = [check(6, [['R1', '直した題']]), review(6, [ok('R1')])];
    assert.deepStrictEqual(lack([...first, ...next], 7), []);
    assert.deepStrictEqual(lack([first[0], review(5, [ng('R1', 'x')]), ...next], 7), ['前の題']);
});

test('道具: 返事を 1 つの Bot のコメントに書き足す。残りを返す。やり直しても二重に書かない', async () => {
    const { run } = require('../bin/release-reply');
    let store = ROUND5.map((c) => ({ ...c, created_at: c.createdAt }));
    const gh = (args, input) => {
        const m = args.includes('-X') ? args[args.indexOf('-X') + 1] : 'GET';
        if (m === 'GET') return store.map((c) => JSON.stringify(c)).join('\n');
        const body = JSON.parse(input).body;
        if (m === 'POST') store.push(say(body));
        else store = store.map((c) => (args.some((a) => a.endsWith(`/comments/${c.id}`)) ? { ...c, body } : c));
        return '';
    };
    const io = { gh, now: 1000, repo: 'o/r' };
    const add = ['add', '7', '--round', '5', '--point', 'R2', '--kind', 'fix', '--issue', '1234', '--text', '直します。'];
    assert.deepStrictEqual((await run(add, io)).left, ['C']);
    await run(add, io);
    assert.strictEqual(store.length, 3);
    assert.deepStrictEqual(await run(['check', '7', '--round', '5'], io), { round: 5, left: ['C'], exitCode: 1 });
    await run(['add', '7', '--round', '5', '--point', 'C', '--kind', 'answer', '--text', 'はい。'], io);
    assert.deepStrictEqual(await run(['check', '7', '--round', '5'], io), { round: 5, left: [], exitCode: 0 });
    await assert.rejects(run(['add', '7', '--round', '5', '--point', 'R2', '--what', 'x'], io), /--what/);
});
