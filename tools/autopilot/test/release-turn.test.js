'use strict';
/** release-turn.test.js — 確認の画面の答える所を、いま開けてよいか（#6076・B4・D5・D19・D22・D44）。番の組み合わせを表で確かめる。 */
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { answerTurn, talkTurn, TURN_CLIENT_FNS } = require('../src/release-turn');
const { epicHalted, latestPr, prFate } = require('../src/human-action');

const it = (o = {}) => ({ issue: 7, status: 'In Progress', aiStatus: 'Release Check', hitl: true, ...o });
const mark = (state, o = {}) => ({ state, at: 50, stale: false, pr: null, note: null, ...o });
const reply = (left, o = {}) => ({ round: 5, left, fix: [{ id: 'R2', issue: 1234, pr: null }], stale: false, ...o });
// [名前, 板の行, ほかの材料, 鍵, 開いているか, 断りのコード]
const TABLE = [
    ['人間の番', it(), {}, 'human', true, null],
    ['AI が確かめ中', it({ turn: mark('checking') }), {}, 'checking', false, 'ai-turn'],
    ['AI が直し中', it({ turn: mark('fixing', { pr: 9 }) }), {}, 'fixing', false, 'ai-turn'],
    ['印が止まっているかもしれない', it({ turn: mark('checking', { stale: true }) }), {}, 'human', true, null],
    ['worker が動いている', it({ hitl: false }), { running: 'release-check' }, 'checking', false, 'ai-turn'],
    ['答えを渡して、読んでいる', it({ hitl: false, releaseHandover: { at: 1 } }), {}, 'reading', false, 'ai-turn'],
    ['答えの読み取りが止まっている', it({ hitl: false, releaseHandover: { at: 1, stale: true } }), {}, 'reading', false, 'ai-turn'],
    ['答えを渡して、worker が動いた', it({ hitl: false, releaseHandover: { at: 1 } }), { running: 'release-check' }, 'reading', false, 'ai-turn'],
    ['develop の取りこみ中（D22）', it(), { running: 'resolve-conflict' }, 'human', true, null],
    ['CI が落ちた・コンフリクト（D22）', it({ prs: [{ number: 9, state: 'OPEN', mergeable: 'CONFLICTING', ci: 'FAILURE' }] }), {}, 'human', true, null],
    ['🙋 が無い', it({ hitl: false }), {}, 'checking', false, 'not-release-check'],
    ['直しの子を作っている', it({ hitl: false, aiStatus: 'EPIC Decomposed' }), {}, 'fixing', false, 'not-release-check'],
    // 返事（#6079・D18・D33）: 全部に付くまでは、worker が終わっていても「読んでいます」
    ['返事が残ったまま worker が終わった', it({ hitl: false, aiStatus: 'EPIC Decomposed', releaseReply: reply(['R2']) }), {}, 'reading', false, 'ai-turn'],
    ['返事を書いているところ（渡した記録が消えている）', it({ hitl: false, releaseReply: reply(['C']) }), { running: 'release-check' }, 'reading', false, 'ai-turn'],
    ['返事がそろって、直している', it({ hitl: false, aiStatus: 'EPIC Decomposed', releaseReply: reply([]) }), {}, 'fixing', false, 'not-release-check'],
    ['返事がそろって、次の確かめ', it({ hitl: false, releaseReply: reply([]) }), { running: 'release-check' }, 'checking', false, 'ai-turn'],
    ['返事が無いまま、人間の番に戻した', it({ releaseReply: reply(['R2']) }), {}, 'human', true, null],
    ['子の段で 🙋', it({ aiStatus: 'EPIC Decomposed' }), {}, 'other', false, 'not-release-check'],
    ['時間切れで区切った', it({ aiStatus: 'Awaiting Continuation' }), {}, 'other', false, 'not-release-check'],
    ['全部よいと届いた', it({ releaseMerge: { pr: 9 } }), {}, 'approve', false, 'already-answered'],
    ['マージ後、本番を待つ', it({ status: 'Close', hitl: false }), { finished: { mergedAt: 1, doneAt: null, toProd: true } }, 'waiting', false, 'merged'],
    ['本番に出た', it({ status: 'Close', hitl: false }), { finished: { mergedAt: 1, doneAt: 2, toProd: true } }, 'done', false, 'merged'],
    ['本番に出た（板に無い）', null, { finished: { mergedAt: 1, doneAt: 2, toProd: true } }, 'done', false, 'merged'],
    ['マージのあと開き直した', it(), { finished: { mergedAt: 1, doneAt: 2, toProd: true } }, 'human', true, null],
    // 止まった EPIC（#6089）: 🙋 を外しても AI は動かないので、答えを受けない
    ['止まった', it({ status: 'Blocked' }), {}, 'halted', false, 'halted'],
    ['止まった（全部よいのあと）', it({ status: 'Blocked', releaseMerge: { pr: 9 } }), {}, 'halted', false, 'halted'],
    ['止まったまま 🙋 を外した', it({ status: 'Blocked', hitl: false, labels: ['🧭 tracking'], releaseHandover: { at: 1 } }), {}, 'halted', false, 'halted'],
    ['ほかの Status に動かした', it({ status: 'Review' }), {}, 'halted', false, 'halted'],
    ['止まったが、AI が直し中', it({ status: 'Blocked', turn: mark('fixing') }), {}, 'fixing', false, 'ai-turn'],
    ['Backlog に置いた', it({ status: 'Backlog', hitl: false, releaseHandover: { at: 1 } }), {}, 'parked', false, 'halted'],
    ['閉じた Issue', it({ status: 'Close' }), {}, 'closed', false, 'closed'],
];
test('だれの番か × 答える所を開くか: 表のとおり', () => {
    for (const [name, item, o, key, open, code] of TABLE) {
        const t = answerTurn(item, o);
        assert.deepStrictEqual([t.key, t.open, t.code], [key, open, code], name);
        assert.ok(t.label && (t.open || t.note), name + ': 閉じるときは理由を出す');
    }
});
test('閉じた訳の文: 合意した絵の言葉', () => {
    const note = (item, o = {}) => answerTurn(item, o).note;
    assert.strictEqual(note(it({ turn: mark('checking') })), 'AI が確かめています。終わるまで、答える所は閉じています。画面は見られます。');
    assert.match(note(it({ turn: mark('fixing', { pr: 1234 }) })), /直しています（PR #1234）/);
    // 止まっているかもしれないものに「することはありません」と言わない（作業机の行と同じ）
    assert.match(note(it({ hitl: false, releaseHandover: { at: 1, stale: true } })), /止まっているかもしれません/);
    assert.strictEqual(note(it({ hitl: false, aiStatus: 'EPIC Decomposed', releaseReply: reply([]) })), 'R2 を直しています（#1234）。終わるまで、答える所は閉じています。画面は見られます。');
    assert.match(note(it({ hitl: false, aiStatus: 'EPIC Decomposed', releaseReply: reply([], { fix: [{ id: 'R2', issue: 1, pr: 1240 }, { id: 'C', issue: 2, pr: null }] }) })), /^R2・気づいたこと を直しています（PR #1240・#2）。/);
    assert.match(note(it({ hitl: false, aiStatus: 'EPIC Decomposed', releaseReply: reply(['R2'], { stale: true }) })), /止まっているかもしれません/);
    const f = (o) => ({ finished: { mergedAt: 1, doneAt: null, toProd: true, ...o } });
    assert.match(note(null, f()), /マージに気づきました。授業の時間の外に、本番に出ます。することはありません。/);
    assert.strictEqual(note(null, f({ doneAt: 2 })), '本番に出ました。することはありません。');
    assert.match(note(null, f({ doneAt: 2, toProd: false })), /本番へは出ない変更/);
});
test('会話を読んで分かる番: AI の回は予備を案内し、もう答えが届いている回は続きだけを送らせる', () => {
    const open = answerTurn(it(), {});
    assert.strictEqual(talkTurn(open, { human: true, reviewed: false }).open, true);
    const ai = talkTurn(open, { human: false, reviewed: false });
    assert.deepStrictEqual([ai.open, ai.key], [false, 'ai-round']);
    assert.match(ai.note, /確認の結果を書く/);
    const again = talkTurn(open, { human: true, reviewed: true });
    assert.deepStrictEqual([again.open, again.resume], [false, true]);
    const shut = answerTurn(it({ turn: mark('fixing') }), {});
    assert.strictEqual(talkTurn(shut, { human: true, reviewed: true }), shut, '閉じているときは、そのまま');
});
test('止まった訳と進め方を出す。長く読まれていないものは、作業机と同じ人間の番（#6089）', () => {
    const t = answerTurn(it({ status: 'Blocked' }), {});
    assert.deepStrictEqual([t.label, t.tone, t.note], ['人間の番', 'human', '止まっています。理由は Issue のコメントにあります。作業机の #7 の行から進めてください。']);
    assert.match(answerTurn(it({ status: 'Review' }), {}).note, /Status が Review .*作業机の #7 の行から/);
    for (const o of [{ releaseHandover: { at: 1, stale: true } }, { releaseHandover: { at: 1, stale: true, plan: true } }, { releaseReply: reply(['R2'], { stale: true }) }, { turn: mark('checking', { stale: true }) }]) {
        const s = answerTurn(it({ hitl: false, ...o }), {});
        assert.deepStrictEqual([s.label, s.tone, s.open], ['人間の番', 'human', false], JSON.stringify(o));
        assert.match(s.note, /止まっているかもしれません。作業机の #7 の行から/);
        assert.strictEqual(answerTurn(it({ hitl: false, ...o }), { running: 'release-check' }).tone, 'ai', 'AI が動いていれば AI の番');
    }
});
test('モニターに埋め込んでも動く（ほかに使うのは、一緒に埋め込む epicHalted・latestPr・prFate だけ）', () => {
    const ctx = vm.createContext({});
    vm.runInContext([epicHalted, latestPr, prFate, ...TURN_CLIENT_FNS].map(String).join('\n') + ';this.r = answerTurn({ status: "In Progress", aiStatus: "Release Check", hitl: true }, {}).key;', ctx);
    assert.strictEqual(ctx.r, 'human');
});

test('P1: 本番へのデプロイが失敗したら、確認の画面でも「本番に出ます」と言わず、見に行く先を伝える', () => {
    const t = answerTurn(null, { finished: { mergedAt: 1, doneAt: null, toProd: true, failed: [{ where: 'site', projects: [], url: 'u' }] } });
    assert.deepStrictEqual([t.key, t.open, t.code], ['waiting', false, 'merged']);
    assert.match(t.note, /本番へのデプロイが止まっているかもしれません/);
    assert.doesNotMatch(t.note, /本番に出ます|することはありません|見ないまま/);
    const unseen = answerTurn(null, { finished: { mergedAt: 1, doneAt: null, toProd: true, unseen: true, failed: [{ where: 'site', projects: [], url: 'u' }] } });
    assert.match(unseen.note, /画面は見ないまま出すものです。本番へのデプロイが止まっているかもしれません/);
});
