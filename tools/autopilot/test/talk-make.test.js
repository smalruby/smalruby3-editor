'use strict';
// 話したことを EPIC か小さなタスクにする（#6134）。押すまで書かない・1 つしかできない・作り始める前に全部がそろう
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const io = require('../src/talk-io');
const T = require('../src/talk');
const { makeTalk, checkPublicText, findSimilar } = require('../src/talk-make');
const { phaseForItem, AUTOPILOT_LABEL, HITL_LABEL } = require('../src/phases');

const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from([0, 0, 0, 3]), Buffer.from('tEXtGPS'), Buffer.alloc(8), Buffer.from('IEND'), Buffer.alloc(4)]);
const FIELDS = { who: '先生', when: '授業', what: '見る', joy: '分かる' };
const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot', id: 297607354 };

/** 本物の置き場と、書いたことを順に残す偽物の GitHub */
function setup(o = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'talk-make-'));
    const calls = [];
    const item = {};
    const phases = [];
    const fail = new Set(o.fail || []);
    const issues = o.issues || [];
    const step = (name, ...args) => {
        calls.push([name, ...args]);
        if (fail.delete(name)) throw new Error(`boom ${name}`);
        // どこで止まっても・tick が走っても、早く拾われないか。担当の無いものは、担当つきの daemon は見ない
        if (issues.length) phases.push([name, (o.assignee === null || item.assignees) ? phaseForItem({ issue: 1, ...item }) : null]);
    };
    const deps = {
        check: async (_cfg, text, ok) => { calls.push(['check', text, ok]); return o.found ? o.found(text) : []; },
        botToken: async () => 'tok',
        createIssue: async (repo, issue) => {
            issues.push({ number: 70, firstLine: issue.body.split('\n')[0], user: BOT });
            item.labels = issue.labels; item.hitlLabel = issue.labels.includes(HITL_LABEL);
            step('createIssue', issue);
            return 70;
        },
        listOpenIssuesByLabel: async () => { step('list'); return issues; },
        putImagesOnBranch: async (repo, branch, files) => { step('images', branch, files); },
        deleteBranch: async (repo, branch) => { step('drop', branch); },
        updateIssueText: async (repo, n, text) => { step('update', n, text); },
        editLabels: async (repo, n, type, diff) => { item.hitlLabel = Boolean((diff.add || []).length); step('labels', diff); },
        addIssue: async () => { step('addIssue'); return 'item'; },
        applyIntents: async (ctx, id, intents) => {
            for (const { field, value } of intents) { item[{ Status: 'status', Kind: 'kind', Size: 'size', 段階: 'stage' }[field]] = value; step(`field ${field}`, value); }
        },
        addAssignees: async (repo, n, logins) => { item.assignees = logins; step('assign', logins); },
        ...o.deps,
    };
    const made = [];
    const state = { talkStore: io.createTalkStore({ dir }) };
    const cfg = { repo: 'o/r', owner: 'o', project: 4, assignee: o.assignee === undefined ? 'me' : o.assignee, now: () => 5000, settings: {} };
    const logs = [];
    const ctx = { cfg, state, log: (m) => logs.push(m), onMade: () => made.push(1) };
    const base = T.newTalk({ id: 't-a-1', text: '見たい', images: o.images || [], issue: null }, { now: 1, waiting: 0, limits: T.talkLimits({}) });
    state.talkStore.put({ ...base, state: 'read', searched: true, reply: { kind: 'epic', form: 'story', title: '題', fields: FIELDS, similar: [], ...o.reply }, ...o.talk }, (o.images || []).map(() => PNG));
    const get = () => state.talkStore.get('t-a-1');
    /** いま見えている文のまま押す */
    const press = (over = {}) => { const d = io.publicOf(get(), cfg); return makeTalk(ctx, { id: 't-a-1', rev: T.revOf(get()), title: d.title, text: d.body, ...over }, deps); };
    return { dir, logs, calls, item, phases, state, cfg, ctx, deps, get, press, made, issues, names: () => calls.map((c) => c[0]) };
}

test('H4: EPIC は 🙋 つきの Backlog で設計の並びに入り、途中のどこでも、始めてよい形にならない', async () => {
    for (const assignee of ['me', null]) {
        const s = setup({ assignee });
        const r = await s.press();
        assert.equal(r.status, 200);
        assert.deepEqual([r.body.talk.state, r.body.talk.result], ['done', { issue: 70, kind: 'epic' }]);
        assert.deepEqual(s.item, { labels: [AUTOPILOT_LABEL, HITL_LABEL], hitlLabel: true, kind: 'EPIC', status: 'Backlog', stage: '✏️ 設計の順番を決める', ...(assignee ? { assignees: ['me'] } : {}) });
        assert.ok(s.phases.length >= 4);
        assert.deepEqual(s.phases.filter((p) => p[1]), []);
        assert.match(s.calls.find((c) => c[0] === 'createIssue')[1].body, /^<!-- autopilot-talk id=t-a-1 -->\n> 見たい\n/);
    }
});

test('H4・D4: 小さなタスクは、全部そろった最後の 1 歩で始めてよい形になり、すぐ動かす', async () => {
    const s = setup({ reply: { kind: 'small' } });
    assert.equal((await s.press()).status, 200);
    assert.deepEqual([s.item.kind, s.item.status, s.item.size, s.item.hitlLabel, s.item.assignees], ['Issue', 'Sprint Backlog', 'small', false, ['me']]);
    assert.deepEqual(s.phases.filter((p) => p[1]), [['assign', 'implement']]);
    assert.equal(s.made.length, 1);
});

test('H4: 担当の無い daemon でも、小さなタスクが triage や途中の形で拾われない', async () => {
    const s = setup({ reply: { kind: 'small' }, assignee: null, deps: { editLabels: async (repo, n, type, diff) => { s.item.hitlLabel = false; s.calls.push(['labels', diff]); } } });
    assert.equal((await s.press()).status, 200);
    assert.deepEqual(s.phases.filter((p) => p[1]), []);
    assert.deepEqual(s.calls.at(-1), ['labels', { remove: [HITL_LABEL] }]);
    assert.equal(phaseForItem({ issue: 1, ...s.item }), 'implement');
});

test('H3・D11: 見えていた文と違えば、何も書かずに、いまのものを返す。欄が足りない・印が残る・作れない行き先でも書かない', async () => {
    for (const [name, o, over, status] of [
        ['文が違う', {}, { text: 'x' }, 409], ['題が違う', {}, { title: 'x' }, 409], ['文が無い', {}, { text: undefined }, 409], ['古い画面', {}, { rev: 0 }, 409], ['番号が無い', {}, { rev: undefined }, 409],
        ['欄が空', { reply: { fields: { ...FIELDS, joy: null } } }, {}, 400], ['印が残る', { talk: { marks: [{ words: '見', why: 'x', state: 'open' }] } }, {}, 400],
        ['定期タスク', { reply: { kind: 'task', fields: { from: 'a', every: 'b', what: 'c' } } }, {}, 400], ['ホスト', { reply: { kind: 'host', fields: null } }, {}, 400], ['やめた', { talk: { state: 'stopped' } }, {}, 409],
    ]) {
        const s = setup(o);
        const r = await s.press(over);
        assert.equal(r.status, status, name);
        assert.deepEqual(s.calls, [], name);
        assert.ok(r.body.message, name);
    }
    assert.equal((await makeTalk(setup().ctx, { id: 't-none' })).status, 404);
});

test('D5: 書く直前に、人間が書いた欄も入れた文の全部を見直す。当たれば書かずに印を出し、片づけると作れる', async () => {
    const P = require('../src/talk-public');
    const s = setup({ talk: { fields: { joy: '山田さんが喜ぶ' } }, found: (text) => (text.includes('山田さん') ? [{ words: '山田さん', why: '人の名前' }] : []) });
    const r = await s.press();
    assert.deepEqual([r.status, r.body.notNow, r.body.talk.marks], [409, true, [{ words: '山田さん', why: '人の名前', state: 'open' }]]);
    assert.match(r.body.message, /山田さん/);
    assert.deepEqual(s.names(), ['check']);
    assert.match(s.calls[0][1], /見たい[\s\S]*うれしいこと: 山田さんが喜ぶ/);
    assert.equal((await s.press()).status, 400);
    s.state.talkStore.put(P.settleMark(s.get(), { words: '山田さん', to: 'ある人' }));
    assert.equal((await s.press()).status, 200);
    assert.ok(!s.calls.find((c) => c[0] === 'createIssue')[1].body.includes('山田'));
});

test('D5: 見直せなかったら書かない。一度見直した同じ文は、押し直したときに見直さない', async () => {
    const s = setup({ deps: { check: async () => { throw new Error('timeout'); } } });
    const r = await s.press();
    assert.equal(r.status, 503);
    assert.match(r.body.message, /確かめられなかった/);
    assert.ok(!s.names().includes('createIssue'));
    const b = setup({ fail: ['createIssue'] });
    assert.equal((await b.press()).status, 502);
    assert.equal((await b.press()).status, 200);
    assert.equal(b.names().filter((n) => n === 'check').length, 1);
});

test('起動の途中（Project をまだ読めていない）は、作らずに待ってもらう', async () => {
    const s = setup();
    s.state.booting = true;
    const r = await s.press();
    assert.deepEqual([r.status, r.body.notNow, s.calls], [409, true, []]);
});

test('D64: 続けて押しても、2 つの画面で押しても、できるのは 1 つ。作っているあいだは、ほかのことも受けない', async () => {
    const s = setup();
    const first = s.press();
    const second = await s.press();
    assert.deepEqual([second.status, second.body.notNow], [409, true]);
    const during = io.talkOnce({ cfg: s.cfg, state: s.state, log: () => {} }, 'stop', { id: 't-a-1' });
    assert.equal(during.status, 409);
    assert.equal(during.body.talk.making, true);
    assert.equal((await first).status, 200);
    assert.equal((await s.press()).status, 409);
    assert.equal(s.names().filter((n) => n === 'createIssue').length, 1);
});

test('どこで失敗しても、押し直すと続きから進み、Issue は 1 つ', async () => {
    for (const kind of ['epic', 'small']) {
        for (const at of ['createIssue', 'images', 'addIssue', 'field Kind', 'field Status', 'assign', ...(kind === 'epic' ? ['field 段階'] : ['field Size'])]) {
            const s = setup({ reply: { kind }, fail: [at], images: [{ n: 1, type: 'png' }], talk: { publish: [1] } });
            const r = await s.press();
            assert.equal(r.status, 502, at);
            assert.ok(!r.body.message.includes('boom') || !r.body.message.includes('見たい'));
            assert.equal(r.body.talk.state, 'read', at);
            assert.equal((await s.press()).status, 200, at);
            assert.equal(s.names().filter((n) => n === 'createIssue').length, 1, `${kind} ${at}`);
            assert.equal(s.item.status, kind === 'epic' ? 'Backlog' : 'Sprint Backlog');
        }
    }
});

test('Issue ができたあとに起動し直しても、もう 1 つ作らない。前に作ったかを確かめられなければ、作らない', async () => {
    const s = setup({ fail: ['createIssue'] });
    await s.press();
    s.state.talkStore = io.createTalkStore({ dir: s.dir });
    assert.equal((await s.press()).body.talk.result.issue, 70);
    assert.equal(s.names().filter((n) => n === 'createIssue').length, 1);
    const b = setup({ fail: ['createIssue'], deps: { listOpenIssuesByLabel: async () => { throw new Error('x'); } } });
    await b.press();
    assert.equal((await b.press()).status, 502);
    assert.equal(b.names().filter((n) => n === 'createIssue').length, 1);
    // 目印は、autopilot の Bot のものだけを信じる
    const c = setup({ issues: [{ number: 9, firstLine: '<!-- autopilot-talk id=t-a-1 -->', user: { login: 'x', type: 'User' } }], talk: { creating: true } });
    assert.equal((await c.press()).body.talk.result.issue, 70);
});

test('Issue ができたあとは、行き先も文も替えられない。やめることと、続きはできる', async () => {
    const s = setup({ fail: ['addIssue'] });
    const r = await s.press();
    assert.match(r.body.message, /#70/);
    const once = (op, body) => io.talkOnce({ cfg: s.cfg, state: s.state, log: () => {} }, op, { id: 't-a-1', ...body });
    for (const [op, body] of [['pick', { to: 'small' }], ['draft', { fields: { who: 'x' } }], ['close', {}], ['mark', { words: 'x' }], ['images', { n: 1, on: true }], ['unknown', { field: 'who' }]]) assert.equal(once(op, body).status, 409, op);
    assert.equal(once('stop', {}).status, 200);
});

test('k12・e5: 選んだ画像だけを、位置などの情報を落として、話ごとの枝に置く。直せない画像なら、何も作らない', async () => {
    const images = [{ n: 1, type: 'png' }, { n: 2, type: 'png' }];
    const s = setup({ images, talk: { publish: [2] } });
    assert.equal((await s.press()).status, 200);
    const [, branch, files] = s.calls.find((c) => c[0] === 'images');
    assert.deepEqual([branch, files.map((f) => f.path)], ['pr-assets/t-a-1', ['2.png']]);
    assert.ok(!files[0].bytes.includes('GPS'));
    assert.ok(s.names().indexOf('images') < s.names().indexOf('createIssue'), '画像の無い本文を先に出さない');
    const none = setup({ images });
    await none.press();
    assert.ok(!none.names().includes('images'));
    const broken = setup({ images, talk: { publish: [1] } });
    fs.writeFileSync(path.join(broken.dir, 't-a-1', '1.png'), PNG.subarray(0, 14));
    const r = await broken.press();
    assert.match(r.body.message, /画像 1/);
    assert.ok(!broken.names().includes('createIssue'));
});

test('失敗の文に入るコマンド（題と本文の全部）を、ログにも画面にも出さない', async () => {
    const s = setup({ deps: { createIssue: async () => { throw Object.assign(new Error('Command failed: gh api -f title=題 -f body=見たい\ngh: Validation Failed (HTTP 422)'), { stderr: 'gh: Validation Failed (HTTP 422)\n' }); } } });
    const r = await s.press();
    assert.equal(r.status, 502);
    assert.ok(!r.body.message.includes('見たい'));
    assert.match(s.logs.join('\n'), /HTTP 422/);
    assert.ok(!/見たい|title=/.test(s.logs.join('\n')));
});

test('k12: Issue を作れなかったら、先に置いた画像を残さない。取り下げられなければ、そう伝える', async () => {
    const images = [{ n: 1, type: 'png' }];
    const s = setup({ images, talk: { publish: [1] }, deps: { createIssue: async () => { throw new Error('x'); } } });
    await s.press();
    assert.deepEqual(s.calls.at(-1), ['drop', 'pr-assets/t-a-1']);
    const b = setup({ images, talk: { publish: [1] }, fail: ['drop'], deps: { createIssue: async () => { throw new Error('x'); } } });
    assert.match((await b.press()).body.message, /pr-assets\/t-a-1/);
    // 起動し直したあとに選びを外して押したとき。前の回の画像が残っているかもしれない
    const c = setup({ images, talk: { publish: [], creating: true } });
    assert.equal((await c.press()).status, 200);
    assert.ok(c.names().indexOf('drop') < c.names().indexOf('createIssue') && c.names().includes('drop'));
});

test('D11・H4: 前の回に Issue だけできていて、そのあと種類や文を替えたら、いま見えている文と印に直してから並びに入れる', async () => {
    const issues = [{ number: 70, firstLine: '<!-- autopilot-talk id=t-a-1 -->', user: BOT }];
    const s = setup({ issues, images: [{ n: 1, type: 'png' }], talk: { creating: true, publish: [1] } });
    assert.equal((await s.press()).status, 200);
    assert.ok(!s.names().includes('createIssue') && s.names().includes('images'));
    const [, n, text] = s.calls.find((c) => c[0] === 'update');
    assert.deepEqual([n, text.title], [70, 'epic: 題']);
    assert.ok(s.names().indexOf('labels') < s.names().indexOf('addIssue'));
    assert.deepEqual(s.calls.find((c) => c[0] === 'labels')[1], { add: [HITL_LABEL] });
    assert.deepEqual(s.phases.filter((p) => p[1]), []);
});

test('GitHub が受け取れない長さの文は、書きに行かずに、短くするよう伝える', async () => {
    const s = setup({ talk: { text: 'あ'.repeat(20000), fields: { who: 'い'.repeat(20000), when: 'う'.repeat(20000), what: 'え'.repeat(20000) } } });
    const r = await s.press();
    assert.equal(r.status, 400);
    assert.match(r.body.message, /長すぎ/);
    assert.deepEqual(s.calls, []);
});

test('言葉の見直し: 読めない返事は 1 回だけ頼み直し、それでもだめなら投げる。言葉は引数に出さない', async () => {
    const seen = [];
    const ask = (outs) => async (args, input) => { seen.push([args, input]); return outs.shift(); };
    assert.deepEqual(await checkPublicText({ settings: {} }, '山田さん', ['鈴木'], { ask: ask(['だめ', '{"words":[{"words":"山田さん","why":"名前"}]}']) }), [{ words: '山田さん', why: '名前' }]);
    await assert.rejects(checkPublicText({ settings: {} }, 'x', [], { ask: ask(['だめ', 'だめ']) }));
    assert.ok(seen.every(([args, input]) => !args.join(' ').includes('山田') && input.length > 0));
    assert.ok(seen[0][1].includes('鈴木'));
    const args = seen[0][0].join(' ');
    for (const need of ['--restricted', '--tools', '--no-session-persistence', '--strict-mcp-config']) assert.ok(args.includes(need), need);
});

const GIT = { ok: true, epics: [{ issue: 5, title: '一覧', open: true, status: 'Backlog' }], small: [] };
test('D62・D7: 探せなかった話・AI を待たなかった話は、作る直前に探す。見つかれば作らずに見せ、もう一度押すと作れる', async () => {
    for (const talk of [{ searched: false }, { searched: undefined, reply: null, picked: { kind: 'epic', form: 'story', at: 1 }, fields: FIELDS }]) {
        let n = 0;
        const s = setup({ talk, deps: { findSimilar: async () => { n++; return { similar: [{ issue: 5, talk: null, why: '同じ' }], seen: [{ issue: 5, title: '一覧', epic: true, open: true }] }; } } });
        const r = await s.press();
        assert.deepEqual([r.status, r.body.notNow, r.body.talk.near.map((x) => x.issue), s.calls], [409, true, [5], []]);
        assert.match(r.body.message, /#5/);
        assert.equal((await s.press()).status, 200);
        assert.equal(n, 1);
    }
    const none = setup({ talk: { searched: false }, deps: { findSimilar: async () => ({ similar: [], seen: [] }) } });
    assert.equal((await none.press()).status, 200);
    assert.equal(none.get().searched, true);
    const broken = setup({ talk: { searched: false }, deps: { findSimilar: async () => { throw new Error('HTTP 502'); } } });
    assert.equal((await broken.press()).status, 200, '探せなくても進める');
    assert.equal(broken.get().searched, false, '探せなかったことは残る');
    const unread = setup({ talk: { searched: undefined, reply: null, picked: { kind: 'epic', form: 'story', at: 1 }, fields: FIELDS }, deps: { findSimilar: async () => { throw new Error('HTTP 502'); } } });
    const done = await unread.press();
    assert.deepEqual([done.status, unread.get().searched], [200, false]);
    assert.match(done.body.warn, /探せ/, '「作る直前に探します」と言ったので、探せなかったことも言う');
    // もう画面に出ていたものだけなら、止めない
    const shown = setup({ talk: { searched: false }, reply: { similar: [{ issue: null, talk: 't-old', why: 'x' }] }, deps: { findSimilar: async () => ({ similar: [], seen: [] }) } });
    shown.state.talkStore.put(T.newTalk({ id: 't-old', text: 'あ' }, { now: 0, waiting: 0, limits: T.talkLimits({}) }));
    assert.equal((await shown.press()).status, 200);
    // 前の回で作れているかもしれないものは、自分が作ったものに当たるので探さない
    const again = setup({ talk: { searched: false, creating: true }, deps: { findSimilar: async () => { throw new Error('呼ばない'); } } });
    assert.equal((await again.press()).status, 200);
    assert.ok(!again.logs.join().includes('similar'));
});

test('D62・D83: 探しなおしは GitHub の題名だけを AI に見せ、前に話したことは言葉だけで比べる。GitHub を読めなければ投げる', async () => {
    const s = setup({ talk: { text: 'レッスンの題名が隠れる', reply: null, picked: { kind: 'epic', form: 'story', at: 1 }, fields: FIELDS } });
    s.state.talkStore.put({ ...T.newTalk({ id: 't-old', text: 'レッスンの題名が隠れるので直して' }, { now: 0, waiting: 0, limits: T.talkLimits({}) }) });
    let input;
    const ask = async (_a, x) => { input = x; return '{"similar":[{"issue":5,"why":"同じ"}]}'; };
    const r = await findSimilar(s.get(), { cfg: s.cfg, state: s.state, io: { readGithub: async () => GIT } }, { ask });
    assert.deepEqual([r.similar.map((x) => x.issue || x.talk), r.seen], [[5, 't-old'], [{ issue: 5, title: '一覧', epic: true, open: true }]]);
    assert.ok(input.includes('レッスンの題名が隠れる') && !input.includes('隠れるので直して'));
    // AI が前の話を見て、似ていないとしたあとなら、足さない
    s.state.talkStore.put({ ...s.get(), reply: { kind: 'epic', form: 'story', title: '題', fields: FIELDS, similar: [] } });
    assert.deepEqual((await findSimilar(s.get(), { cfg: s.cfg, state: s.state, io: { readGithub: async () => GIT } }, { ask })).similar.map((x) => x.issue || x.talk), [5]);
    await assert.rejects(findSimilar(s.get(), { cfg: s.cfg, state: s.state, io: { readGithub: async () => ({ ok: false, epics: [], small: [] }) } }, { ask }));
});
