'use strict';
/** release-plan-back.test.js — ［まだ出さない］の代わりの案が返ったことを、作業机・EPIC の流れ・表・確認の画面で同じに伝える（#6101・B11）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const rc = require('../src/release-check');
const a = require('../src/release-approve');
const http = require('../src/release-check-http');
const { refreshBoard } = require('../src/daemon');
const { normalizeBoardEnrichment, getAutopilotBot, humanWaitRows, HITL_LABEL } = require('../src/phases');
const { boardTurns } = require('../src/monitor-board');
const { inboxModel } = require('../src/monitor-inbox');
const { flowModel } = require('../src/monitor-flow');
const { deskModel } = require('../src/monitor-desk');
const { forYouModel } = require('../src/human-action');
const { answerTurn } = require('../src/release-turn');
const { boardNeeds, putAside, pruneAside, asideKeys } = require('../src/aside');

const BOT = { __typename: 'Bot', login: getAutopilotBot().login, databaseId: getAutopilotBot().id };
const V1 = 'a'.repeat(40);
const V2 = 'b'.repeat(40);
const T = Date.parse('2027-01-01T00:00:00Z');
const BACK = '代わりの案が返りました。確認の画面で読んでください';
const WAIT = '全部 OK。マージ待ち';
const node = (body) => ({ author: BOT, createdAt: new Date(T).toISOString(), body });
const okMark = (head) => node(`${rc.releaseResultMarker(5, { allOk: true, pr: 9, head })}\n全部 OK`);
const ask = (n, head = V1) => node(a.askComment({ round: 5, head, n, reason: `理由 ${n}` }));
const plan = (n, head = V1) => node(a.planComment({ round: 5, head, n, text: `案 ${n}` }));

/** 板を読み直して、4 つの場所の言葉を見る。comments は古い順（板には、新しい順に 10 件だけ届く） */
function world() {
    const w = { comments: [okMark(V1)], hitl: true, status: 'In Progress', head: V1, mergeable: 'MERGEABLE', down: false, reads: 0, aside: {}, mergesWritten: 0 };
    const state = { running: new Map(), releaseMerges: { 7: { round: 5, pr: 9, head: V1, at: T } }, releaseHandovers: {} };
    const cfg = { repo: 'o/r', owner: 'o', project: 4, assignee: 'me', statusOrder: [], now: () => T, settings: {} };
    const read = (v) => async () => { w.reads++; return v(); };
    w.state = state;
    w.deps = { env: { AUTOPILOT_STATE_DIR: '/x' }, writeFileSync: () => {}, mkdirSync: () => {} };
    w.boardDeps = {};
    w.look = async () => {
        await refreshBoard(cfg, state, () => {}, { ...w.boardDeps, token: 't', forceFetch: true,
            listItems: read(() => [{ issue: 7, itemId: 'I7', title: '題', status: w.status, aiStatus: 'Release Check', kind: 'EPIC', hitlLabel: w.hitl, labels: ['🧭 tracking', ...(w.hitl ? [HITL_LABEL] : [])], assignees: ['me'] }]),
            getBoardEnrichment: read(() => {
                if (w.down) throw new Error('down');
                return { 7: { ...normalizeBoardEnrichment({ body: '合意: x', subIssuesSummary: { total: 2, completed: 2 }, comments: { nodes: [...w.comments].reverse().slice(0, 10) } }),
                    prs: [{ number: 9, state: 'OPEN', head: w.head, mergeable: w.mergeable }] } };
            }),
            listHeadPrs: read(() => []), getViewOrder: async () => [], getHitlActivity: async () => ({}), getIssueBody: async () => '' });
        return w.seen();
    };
    w.seen = () => {
        const board = { ...state.board, running: [], humanWait: humanWaitRows(state.board.items, { running: [] }), monitorQuestions: [], designOrder: { numbers: [] } };
        const needs = boardNeeds(board);
        w.aside = pruneAside(w.aside, board, needs);
        w.needs = needs[7];
        const away = asideKeys(w.aside, needs);
        const desk = deskModel({ board, inbox: inboxModel(board, null), forYou: forYouModel(board, {}), today: '2027-01-01', aside: away });
        const flow = flowModel({ board, desk, today: '2027-01-01' });
        const row = [desk.next, ...desk.after].find((r) => r && r.issue === 7) || null;
        const card = flow.stages.flatMap((s) => s.on.concat(s.wait)).find((c) => c.issue === 7);
        const turn = answerTurn(state.board.items[0], {});
        return { row, away: away.includes(7), button: row && row.button, second: row && row.w.secondary && row.w.secondary.button, tag: row && row.tag.label, desk: row && row.now,
            flow: card.now, who: card.who, table: boardTurns({ board, desk, today: '2027-01-01' })[7].now, turn: turn.key, tone: turn.tone, note: turn.note };
    };
    /** 理由を渡した（🙋 が外れ、AI が案を考える） */
    w.hand = (n, head) => { w.comments.push(ask(n, head)); w.hitl = false; state.releaseHandovers = { 7: { at: T, read: 'done', plan: true } }; };
    /** worker が案を返した（🙋 が付く） */
    w.back = (n, head) => { if (n) w.comments.push(plan(n, head)); w.hitl = true; state.releaseHandovers = {}; };
    return w;
}
const planned = (s, msg) => {
    assert.ok(s.desk.startsWith(BACK), `${msg}: ${s.desk}`);
    assert.deepStrictEqual([s.flow, s.who, s.table, s.button, s.second, s.tag, s.turn], [BACK, 'human', BACK, '確認の画面を開く', 'GitHub で Approve してマージする', '認める', 'approve'], msg);
    assert.match(s.note, /代わりの案が返りました/, msg);
};
const waiting = (s, msg) => {
    assert.match(s.desk, /^リリース確認は全部 OK（round 5）/, msg);
    assert.deepStrictEqual([s.flow, s.who, s.table, s.button, s.second, s.tag, s.turn], [WAIT, 'human', WAIT, 'GitHub で Approve してマージする', '確認の画面を開く', '認める', 'approve'], msg);
    assert.doesNotMatch(s.note, /案/, msg);
};
const thinking = (s, msg) => assert.deepStrictEqual([s.flow, s.who, s.table, s.turn, s.tone], ['AI が案を考え中', 'ai', 'AI が案を考え中', 'thinking', 'ai'], msg);

test('理由 → 考え中 → 案 → もう一度理由 → 2 つめの案 → 版が変わる、の順に、4 つの場所が同じことを言う。GitHub を読む回数は増えない', async () => {
    const w = world();
    waiting(await w.look(), '理由の前');
    const once = w.reads;
    w.hand(1); thinking(await w.look(), '考え中');
    w.back(1); planned(await w.look(), '案');
    w.hand(2); thinking(await w.look(), 'もう一度');
    w.back(2); planned(await w.look(), '2 つめの案');
    assert.strictEqual(w.reads, once * 5);
    // 版が変わり、関わる観点が無いので、いまの版で目印を書き直した（settleApproval）
    http.setReleaseMerge(w.state, 7, { ...w.state.releaseMerges[7], head: V2 }, () => {}, w.deps);
    waiting(w.seen(), '版が変わった直後（読み直す前）');
    w.head = V2; w.comments.push(okMark(V2));
    waiting(await w.look(), '版が変わった');
    w.hand(3, V2); w.back(3, V2);
    planned(await w.look(), '新しい版への案');
});
test('案のコメントがほかのコメントに押し出されても、板を読めなくても、言葉は戻らない', async () => {
    const w = world();
    w.hand(1); w.back(1);
    planned(await w.look(), '案');
    for (let i = 0; i < 12; i++) w.comments.push(node(`<!-- autopilot-other ${i} -->`));
    planned(await w.look(), '押し出された');
    w.down = true;
    planned(await w.look(), '読めない');
});
test('案がほかのコメントに押し出されたあとで daemon を起動し直しても、言葉は戻らない。版が変われば戻る', async () => {
    const files = {};
    const fsDeps = { env: { AUTOPILOT_STATE_DIR: '/x' }, writeFileSync: (f, t) => { files[f] = t; }, mkdirSync: () => {}, readFileSync: (f) => files[f] };
    const w = world();
    w.hand(1); w.back(1);
    Object.assign(w.boardDeps, fsDeps);
    w.state.persistReleasePlans = true;
    planned(await w.look(), '案');
    const written = files['/x/release-check-plans.json'];
    assert.ok(written);
    files['/x/release-check-plans.json'] = '';
    planned(await w.look(), '読み直し');
    assert.strictEqual(files['/x/release-check-plans.json'], '', '同じ案なら書かない');
    for (let i = 0; i < 12; i++) w.comments.push(node(`<!-- autopilot-other ${i} -->`));
    files['/x/release-check-plans.json'] = written;
    w.state.releasePlans = http.loadReleasePlans(fsDeps); // 起動し直した
    planned(await w.look(), '起動し直した');
    http.setReleaseMerge(w.state, 7, { ...w.state.releaseMerges[7], head: V2 }, () => {}, w.deps);
    waiting(await w.look(), '版が変わった');
    files['/x/release-check-plans.json'] = '{';
    assert.deepStrictEqual(http.loadReleasePlans(fsDeps), {}, '壊れていたら空から');
});
test('ほかの人が書いた案・前の回の案・版のちがう案では、変えない', async () => {
    for (const c of [{ ...plan(1), author: { __typename: 'User', login: BOT.login } }, plan(1, V2), node(a.planComment({ round: 4, head: V1, n: 1, text: 'x' }))]) {
        const w = world(); w.comments.push(ask(1), c);
        waiting(await w.look(), c.body.split('\n')[0]);
    }
});
test('2 つめの理由を渡すのを取り消すと、1 つめの案が返ったところに戻る', async () => {
    const w = world();
    w.hand(1); w.back(1); await w.look();
    w.hand(2); await w.look();
    const item = w.state.board.items[0];
    Object.assign(item, { hitl: true, hitlLabel: true, releaseHandover: null });
    item.releaseMerge = http.releaseMergeOf(w.state, item); // releaseUndoOnce と同じ
    planned(w.seen(), '読み直す前');
    w.back(0);
    planned(await w.look(), '読み直したあと');
});
test('止まった EPIC では「止まった」のまま。In Progress に戻すと、案が返ったと出る', async () => {
    const w = world();
    w.hand(1); w.back(1); w.status = 'Blocked';
    const s = await w.look();
    assert.deepStrictEqual([s.button, s.turn, s.flow === s.desk, s.table === s.desk, /^止まった/.test(s.desk)], ['Issue を見る', 'halted', true, true, true]);
    w.status = 'In Progress';
    planned(await w.look(), '戻した');
});
test('コンフリクトしていても、案が返ったことと、確認の画面への入口が出る', async () => {
    const w = world();
    w.mergeable = 'CONFLICTING';
    assert.strictEqual((await w.look()).desk.includes('案'), false);
    w.hand(1); w.back(1);
    const s = await w.look();
    assert.ok(s.desk.startsWith(BACK) && /コンフリクト/.test(s.desk), s.desk);
    assert.deepStrictEqual([s.flow, s.table, s.button, s.second, s.tag], [BACK, BACK, 'コンフリクトを解消してもらう', '確認の画面を開く', '確かめる']);
});
test('「いまはやらない」の行は、案が返ったら作業机に戻る。案を見て外したあとは、版が変わっただけでは戻らず、次の案で戻る', async () => {
    const w = world();
    const put = () => { w.aside = putAside({}, 7, w.needs, T); };
    await w.look(); put();
    assert.strictEqual(w.seen().away, true);
    // 考え中の板を 1 度も読まなくても戻る
    w.hand(1); w.back(1);
    planned(await w.look(), '案');
    put();
    const s = await w.look();
    assert.deepStrictEqual([s.away, s.flow, s.who, s.table], [true, BACK, 'human', BACK], '外しても人間の番で、言葉は同じ');
    w.state.releaseMerges = { 7: { ...w.state.releaseMerges[7], head: V2 } }; w.comments.push(okMark(V2));
    assert.strictEqual((await w.look()).away, true);
    w.hand(2, V2); w.back(2, V2);
    planned(await w.look(), '次の案');
});
