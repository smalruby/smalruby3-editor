'use strict';
// SPDX-License-Identifier: MIT
/**
 * turn-kinds.js — 人間の番になるものを、全部の種類で 1 つずつ入れた見本の板（#6296）。
 * Mac の作業机と iPhone の一覧が同じ数・同じ並びになるかを、本物の daemon の口を通して比べるのに使う。
 * 作業机に新しい種類の番を足したら、ここにも足す（足すまで phone-same-turns.test.js が落ちる）。
 */
const T = require('../../src/talk');

const REPO = 'https://github.com/o/r';
/** iPhone に渡ってはいけない言葉。どの材料にも、この文字を入れておく */
const SECRET = 'himitsu';

const item = (issue, o = {}) => ({ issue, title: `題 ${issue}`, url: `${REPO}/issues/${issue}`, kind: 'Issue', status: 'Blocked', aiStatus: null, hitl: true, labels: [], prs: [], ...o });
const epic = (issue, o = {}) => item(issue, { kind: 'EPIC', status: 'Backlog', hitl: false, agreed: false, designBlock: issue, ...o });
const pr = (number, o = {}) => [{ number, state: 'OPEN', base: 'develop', head: 'bbbbbbb1', url: `${REPO}/pull/${number}`, ...o }];
const sort = (n, o = {}) => ({ pr: n, kind: 'human', shot: 'bbbbbbb', reason: SECRET, label: SECRET, when: SECRET, points: [{ title: SECRET }], ...o });
/** 設計の記録（design.js）。板の `design`・`designAhead` は、daemon がここから作る */
const design = (epic, o = {}) => ({ epic, title: `題 ${epic}`, stage: 'story', turn: 'human', run: 1, tries: 0, askedAt: epic, startedAt: null, aiAt: null, problems: [], answers: [], form: null, stopped: null,
    draft: { stage: 'story', summary: SECRET, items: [{ id: 'T1', text: SECRET, earlier: SECRET }], questions: [] }, ...o });
const question = (issue, o = {}) => ({ issue, round: 1, askedAt: '2027-01-02T00:00:00Z', status: 'open', answers: [], questions: [{ id: 'q1', text: 'どちら', options: [{ key: 'a', label: 'A' }] }], ...o });

/** 話したこと。now は daemon の時刻 */
function talkKinds(now) {
    const c = { now: now - 1000, waiting: 0, limits: T.talkLimits({}) };
    const fresh = (id, o = {}) => ({ ...T.newTalk({ id, text: `話 ${id}` }, c), ...o });
    const read = (id, reply, o = {}) => {
        const r = T.checkReply(reply);
        if (r.errors.length) throw new Error(r.errors.join());
        return { ...T.takeReply(fresh(id), { no: 1, reply: r.reply, now }), ...o };
    };
    const story = { who: SECRET, when: SECRET, what: SECRET, joy: SECRET };
    return {
        late: fresh('t-late', { etaAt: now - 1 }),
        read: read('t-read', { kind: 'small', title: SECRET, fields: story }),
        ask: read('t-ask', { kind: 'which', ask: `${SECRET} どの画面ですか` }),
        host: read('t-host', { kind: 'host' }),
        task: read('t-task', { kind: 'task', title: SECRET, fields: { from: SECRET, every: SECRET, what: SECRET } }),
        made: read('t-made', { kind: 'small', title: SECRET, fields: story, ask: `${SECRET} どの画面ですか` }, { made: { issue: 77, kind: 'small' } }),
        // 人間の番ではないもの
        reading: fresh('t-reading', { etaAt: now + 600_000 }),
        done: { ...read('t-done', { kind: 'host' }), state: 'done', endedAt: now },
    };
}

/** モニターで頼んだ設計: 案ができた・止まった・案の無い人間の番・AI の番・設計を待つだけ */
const designKinds = () => ({
    items: [epic(21), epic(22), epic(23, { status: 'Icebox' }), epic(25), epic(27)],
    designs: [design(21), design(22, { draft: null, stopped: { at: 1, reason: `${SECRET} /root/x` } }), design(23, { draft: null }), design(25, { turn: 'ai', draft: null })],
});
/** 案だけを頼んだ設計。ほかに相談中のものが無くなると、人間の番になる */
const aheadKinds = () => ({ items: [epic(24)], designs: [design(24, { ahead: true, basis: [] })] });
/** 小さな PR */
const smallItems = () => [
    item(31, { status: 'DoD', prs: pr(131), screenSort: sort(131) }),
    item(32, { status: 'Review', prs: pr(132), screenSort: sort(132, { shot: null }) }),
    item(33, { status: 'DoD', prs: pr(133), screenSort: sort(133, { kind: 'ai', before: true }) }),
    item(34, { status: 'DoD', prs: pr(134), screenSort: sort(134, { check: { state: 'ok', round: 1, again: [], reply: SECRET } }) }),
    item(35, { status: 'DoD', hitl: false, prs: pr(135), shotStale: true }),
    item(36, { status: 'Review', prs: pr(136), screenSort: sort(136, { kind: 'none', shot: null }) }),
];
const taskItem = (issue, o = {}) => item(issue, { kind: 'Task', status: 'Backlog', hitl: false, ...o });
const last = (who) => ({ rows: [{ run: 2, at: 2, who, what: '数を送る', summary: SECRET, made: [SECRET] }, { run: 1, at: 1, who, what: SECRET, summary: SECRET, made: [] }], more: 0 });
/** 定期タスクの、daemon の控え */
const lastFacts = () => [{ issue: 41, title: '題 41', status: 'Backlog', lasts: last('human') }, { issue: 42, title: '題 42', status: 'Backlog', lasts: last('host') }];

/** 全部の種類を入れた daemon の状態 */
function allKinds(now) {
    return {
        designs: designKinds().designs,
        items: [
            item(1, { priority: 'P0' }), item(2), item(3), item(4, { labels: ['🖥 ホストで続ける'] }), item(5),
            ...designKinds().items, ...smallItems(), taskItem(41), taskItem(42), taskItem(43, { hitl: true }), taskItem(44, { hitl: true }),
        ],
        questions: [question(1), question(2, { assist: { kind: 'human', what: '音を聞く' } }), question(3, { assist: { kind: 'host', what: 'Mac で動かす' } })],
        facts: [...lastFacts(), { issue: 43, title: '題 43', status: 'Backlog', step: 'asked' }, { issue: 44, title: '題 44', status: 'Backlog', step: 'waiting' }],
        talks: Object.values(talkKinds(now)),
        blocked: [{ issue: 5, since: 'x', screen: SECRET }],
    };
}

/** daemon の状態の形にする */
function daemonState({ items = [], questions = [], facts = [], talks = [], blocked = [], designs = [] }, now) {
    return {
        running: new Map(), booting: false, board: { updatedAt: now, items },
        designs: Object.fromEntries(designs.map((r) => [r.epic, r])),
        answerStore: { list: () => questions, deliveredView: () => [] }, blockedHub: { list: () => blocked },
        talkStore: { list: () => talks, broken: () => [], get: (id) => talks.find((t) => t.id === id) || null },
        learnTasks: { taskRuns: new Map(), recheckWaiting: [], learningsBusy: null, lastLearningsError: null, taskIssues: { facts: new Map(facts.map((f) => [f.issue, f])), ready: true } },
    };
}

module.exports = { SECRET, allKinds, designKinds, aheadKinds, smallItems, talkKinds, taskItem, lastFacts, daemonState };
