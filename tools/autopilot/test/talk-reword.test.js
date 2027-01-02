'use strict';
// SPDX-License-Identifier: MIT
// 人間が言い換えた言葉が、話を外へ渡すどの道でも、元のまま出ない（#6328・EPIC #6098 の H11）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const io = require('../src/talk-io');
const workIo = require('../src/talk-work-io');
const fixIo = require('../src/talk-fix-io');
const job = require('../src/talk-sort-job');
const W = require('../src/talk-work');
const Way = require('../src/talk-way');
const T = require('../src/talk');
const { talkHostText } = require('../src/talk-host');
const { FIX_PHASES } = require('../src/talk-fix');
const { PHASE_BY_COMMAND } = require('../src/phases');
const { DEFAULT_SETTINGS } = require('../src/settings');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'talkreword-'));
const limits = T.talkLimits({});
/** 言い換えた言葉・出してよい言葉 */
const MARKS = [{ words: '山田さん', why: '人の名前', state: 'reworded', to: 'ある人' }, { words: '緑町', why: '場所', state: 'ok' }];
const S = (what) => `${what}は緑町の山田さんのこと`;
const ANSWERS = [{ ask: S('聞いたの'), text: S('答え'), images: [], at: 2 }];
const talk = (x, reply) => ({ ...T.newTalk({ id: 't-w', text: S('言葉'), issue: 10, purpose: 'work', ...x }, { now: 1, waiting: 0, limits }), marks: MARKS, answers: ANSWERS, ...(reply ? { state: 'read', readAt: 2, reply } : {}), ...x });
const workReply = (raw) => { const r = W.checkWorkReply(raw); assert.deepEqual(r.errors, []); return r.reply; };
const ANSWER = workReply({ kind: 'answer', text: S('返事'), saw: [S('見た所')], unsure: [S('確かめていないの')] });
const REQUEST = workReply({ kind: 'request', request: S('読み取り'), fits: true, unsure: [S('確かめていないの')] });
const CHANGES = workReply({ kind: 'request', request: S('読み取り'), fits: false, changes: S('変わるの') });
const MAKER = workReply({ kind: 'maker', request: S('読み取り') });
const HOST = workReply({ kind: 'host', found: [S('分かったの')], plan: [S('調べ方')], unsure: [S('確かめていないの')], saw: [S('見た所')] });
const idea = (x = {}) => talk({ id: 't-i', purpose: 'idea', issue: null, state: 'done', result: { issue: 10, kind: 'epic' }, ...x }, { kind: 'epic', title: S('題') });

/** 元の言葉が 1 回も出ず、渡るはずのものは言い換えて出て、「出してよい」は変わらない */
function clean(text, whats) {
    assert.ok(!text.includes('山田'), '元の言葉が出ない');
    for (const w of whats) assert.ok(text.includes(`${w}は緑町のある人のこと`), w);
}

function setup(talks) {
    const root = tmp();
    const state = { talkStore: io.createTalkStore({ dir: path.join(root, 's') }), running: new Map(), paused: false, directives: new Map([[11, { base: 'topic/autopilot-epic-10' }]]),
        board: { items: [{ issue: 10, itemId: 'E', kind: 'EPIC', title: 'EPIC', status: 'In Progress', agreed: true, labels: [], subIssues: { total: 1, completed: 0 } }, { issue: 11, itemId: 'K', kind: 'Issue', title: '子', status: 'In Progress', labels: [], parent: { number: 10 } }] } };
    const cfg = { repo: 'o/r', repoRoot: root, now: () => 1000, settings: DEFAULT_SETTINGS, promptDir: '/p', projectId: 'P', fields: {} };
    for (const t of talks) state.talkStore.put(t);
    return { state, cfg };
}

test('どの段の worker に渡す文にも、元の言葉が出ない。アイデアの話・聞いたこと・頼みのどれも', () => {
    for (const phase of Object.keys(PHASE_BY_COMMAND)) {
        const { state } = setup([idea(), talk({ id: 't-a', state: 'done' }, ANSWER), T.withPaste(talk({ id: 't-r', about: 11, fix: { state: 'waiting', add: false, misses: 0 } }, REQUEST)),
            talk({ id: 't-m', about: 11, fix: { state: 'waiting', add: false, misses: 0 } }, MAKER)]);
        const text = fs.readFileSync(workIo.deliverTalks(state, 11, tmp(), { phase }), 'utf8');
        assert.equal(text.includes('id: t-r'), FIX_PHASES.includes(phase), phase);
        clean(text, ['言葉', '聞いたの', '答え', '返事', '確かめていないの', '読み取り']);
    }
});

test('直す頼みの節だけでも、AI の読み取りを言い換える。印の残る言葉は、これまでどおり書かないよう伝える', () => {
    const t = talk({ fix: { state: 'waiting' } }, REQUEST);
    clean(W.talksForWorker([], 10, null, [t]), ['読み取り', '言葉', '聞いたの', '答え']);
    const open = W.talksForWorker([], 10, null, [{ ...t, marks: [{ words: '山田さん', why: 'x', state: 'open' }] }]);
    assert.match(open, /公開しないほうがよい言葉（GitHub・コミット・コードに書かない）: 「山田さん」/);
});

test('直しの子の題と本文は、言い換えたあとの言葉で確かめて、その言葉で書く', async () => {
    const go = async (during) => {
        const { state, cfg } = setup([talk({ fix: { state: 'waiting', add: false, misses: 0, etaAt: 9e9 } }, REQUEST)]);
        const seen = { checked: [], made: [] };
        await fixIo.applyTalkFixes(cfg, state, state.board.items, () => {}, { botToken: async () => 'b', readToken: async () => 'r', listOpenIssuesByLabel: async () => [], getIssueMeta: async () => ({ parent: 10 }),
            enroll: async () => ({ failed: [] }), createIssue: async (r, x) => { seen.made.push(x); return 77; }, check: async (c, text) => { seen.checked.push(text); if (during) during(state.talkStore); return []; } });
        return seen;
    };
    const { checked, made } = await go();
    assert.equal(made.length, 1);
    clean(checked.join('\n'), ['読み取り']);
    clean(made[0].title, ['読み取り']);
    clean(made[0].body, ['読み取り']);
    // 確かめているあいだに言い換え方が変わったら、確かめていない言葉を書かない
    const late = await go((store) => store.put({ ...store.get('t-w'), marks: [{ ...MARKS[0], to: '別の人' }, MARKS[1]] }));
    assert.ok(!/ある人|別の人|山田/.test(late.made[0].title + late.made[0].body));
});

test('ホストに貼る文: 人間の言葉も、AI の書いたことも言い換える。作業の所でも、アイデアの所でも', () => {
    const picked = { kind: 'host', form: null, at: 3 };
    clean(talkHostText(talk({}, HOST)), ['言葉', '答え', '聞いたの', '分かったの', '調べ方', '確かめていないの', '見た所']);
    clean(talkHostText(talk({ picked, notes: [S('途中')], fix: { error: S('直せないの') } }, CHANGES)), ['言葉', '途中', '読み取り', '変わるの', '直せないの']);
    const sorted = T.checkReply({ kind: 'host', cannot: S('できないの'), found: [S('分かったの')], plan: [S('調べ方')] }).reply;
    clean(talkHostText(talk({ purpose: 'idea' }, sorted)), ['言葉', '答え', '聞いたの', 'できないの', '分かったの', '調べ方']);
    const small = T.checkReply({ kind: 'small', title: '題', fields: { who: S('だれ'), when: null, what: null, joy: null } }).reply;
    clean(talkHostText(talk({ purpose: 'idea', fields: { what: S('する') }, picked: { ...picked, was: { kind: 'small', form: 'story' } }, inquiry: { state: 'read', reply: HOST } }, small)),
        ['だれ', 'する', '分かったの', '調べ方', '確かめていないの', '見た所']);
});

test('要約・あとの EPIC の子・別の小さなタスクの文も、言い換えて出る', () => {
    const t = talk({}, CHANGES);
    clean(Way.summaryText(t), ['変わるの']);
    clean(Way.wayTexts(t).later, ['読み取り', '変わるの']);
    const { state } = setup([]);
    state.board.items.push({ issue: 20, kind: 'Issue', size: 'small', status: 'In Progress', labels: [] });
    clean(Way.wayTexts({ ...t, issue: 20 }, state).later, ['読み取り', '変わるの']);
});

test('見分ける AI・答える AI・案を書く AI に渡す材料も、言い換えて渡す', async () => {
    const before = talk({ id: 't-before', purpose: 'idea', issue: 7, state: 'done' }, { kind: 'epic', title: S('題') });
    clean(JSON.stringify(T.relatedTalks(talk({ id: 't-now', issue: 7, purpose: 'idea', at: 5 }), [before])), ['言葉', '題']);
    const reading = { state: 'reading', try: 1, askedAt: 1, etaAt: 9e9 };
    const small = T.checkReply({ kind: 'small', title: S('題'), fields: { who: S('だれ'), when: null, what: null, joy: null } }).reply;
    const cases = [
        [talk({ purpose: 'idea', issue: 7 }), ['言葉', '聞いたの', '答え', '題']],
        [talk({ issue: 7 }), ['言葉', '聞いたの', '答え']],
        // アイデアの所で聞かれたことに答える AI（talk-inquiry.js）
        [talk({ purpose: 'idea', issue: 7, inquiry: { ...reading, since: 1 } }, T.checkReply({ kind: 'answer', title: S('題') }).reply), ['言葉', '聞いたの', '答え', '題']],
        [talk({ purpose: 'idea', issue: 7, proposed: 1, proposal: { ...reading, since: 1 } }, small), ['言葉', '聞いたの', '答え', '題', 'だれ']],
    ];
    for (const [t, whats] of cases) {
        const { state, cfg } = setup([before, t]);
        let material = '';
        await Promise.all(job.startTalkReads(cfg, state, () => {}, { readToken: async () => 'r', gh: async () => '[]', hideOutsideTitles: async (x) => x,
            runPhase: async (p) => { material = fs.readFileSync(p.env.AUTOPILOT_TALK_FILE, 'utf8'); return { ok: false, reason: 'x' }; } }));
        clean(material, whats);
    }
});
