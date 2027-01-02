'use strict';
// 話したことを、設計待ちの EPIC の本文に足す（#6135）。押すまで書かない・どちらの文も消えない・1 回しか入らない
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const io = require('../src/talk-io');
const T = require('../src/talk');
const P = require('../src/talk-public');
const S = require('../src/talk-similar');
const { addTalk } = require('../src/talk-add');
const { makeTalk } = require('../src/talk-make');

const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from([0, 0, 0, 3]), Buffer.from('tEXtGPS'), Buffer.alloc(8), Buffer.from('IEND'), Buffer.alloc(4)]);
const BASE = '> 前の言葉\n\n🤖 autopilot\n';
const ID = 't-a-1';

/** 本物の置き場と、本文の版を覚える偽物の GitHub。hooks は、書く前・書いたあとに人間が直す場面に使う */
function setup(o = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'talk-add-'));
    const calls = [];
    const fail = new Set(o.fail || []);
    const git = { revs: [o.body === undefined ? BASE : o.body], state: 'OPEN', subTotal: 0, labels: [], ...o.git };
    const step = (name, ...args) => { calls.push([name, ...args]); if (fail.delete(name)) throw Object.assign(new Error(`Command failed: gh ${name} 見たい`), { code: 1, stderr: 'HTTP 502' }); };
    const deps = {
        check: async (_c, text, ok) => { calls.push(['check', text, ok]); if (o.during) o.during(git); return o.found ? o.found(text) : []; },
        botToken: async () => 'tok', readToken: async () => 'r', wait: async () => {},
        getIssueMeta: async () => { step('meta'); return { body: git.revs[0], state: git.state, labels: git.labels, parent: null, subTotal: git.subTotal }; },
        getIssueAuthorship: async () => ({ author: { login: 'me' }, edits: [] }),
        resolvePermissions: async () => ({ me: o.outside ? 'read' : 'admin' }),
        updateIssueBody: async (_r, n, body) => { if (o.before) o.before(git); calls.push(['patch', n, body]); if (fail.delete('patch-lost')) throw new Error('x'); git.revs.unshift(body); if (o.after) o.after(git); if (fail.delete('patch-cut')) throw new Error('timeout'); },
        getBodyRevisions: async () => { step('revs'); return git.revs.map((body) => ({ body })); },
        putImagesOnBranch: async (_r, branch, files) => step('images', branch, files), deleteBranch: async (_r, branch) => step('drop', branch),
        listOpenIssuesByLabel: async () => { step('list'); return o.issues || []; }, createIssue: async () => { step('createIssue'); return 70; },
        addIssue: async () => 'item', applyIntents: async () => {}, addAssignees: async () => {}, editLabels: async () => {}, updateIssueText: async () => {},
    };
    const logs = [];
    const state = { talkStore: io.createTalkStore({ dir }), board: { items: [{ issue: 5, title: '一覧', kind: 'EPIC', status: 'Backlog', agreed: false, subIssues: { total: 0 } }, { issue: 6, title: '作', kind: 'EPIC', status: 'In Progress', agreed: true }] } };
    const cfg = { repo: 'o/r', owner: 'o', project: 4, assignee: 'me', now: () => 5000, settings: {} };
    const ctx = { cfg, state, log: (m) => logs.push(m) };
    const base = T.newTalk({ id: ID, text: '見たい', images: o.images || [] }, { now: 1, waiting: 0, limits: T.talkLimits({}) });
    state.talkStore.put({ ...base, state: 'read', searched: true, reply: { kind: 'epic', form: 'story', title: '題', fields: { who: '先生', when: null, what: null, joy: null }, similar: [{ issue: 5, talk: null, why: 'x' }, { issue: 6, talk: null, why: 'y' }], ...o.reply }, ...o.talk }, (o.images || []).map(() => PNG));
    const get = () => state.talkStore.get(ID);
    const press = (over = {}) => addTalk(ctx, { id: ID, rev: T.revOf(get()), issue: 5, text: io.additionOf(get(), cfg).body, ...over }, deps);
    const patches = () => calls.filter((c) => c[0] === 'patch');
    return { dir, calls, logs, git, deps, state, cfg, ctx, get, press, patches, names: () => calls.map((c) => c[0]) };
}

test('H4・D75: 欄が空でも、書いた言葉が EPIC の本文のうしろに入り、もとの本文は 1 文字も変わらない。新しい Issue は作らない', async () => {
    const s = setup();
    const r = await s.press();
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual([r.body.talk.state, r.body.talk.result], ['done', { issue: 5, kind: 'added' }]);
    assert.ok(s.git.revs[0].startsWith(BASE) && s.git.revs[0].includes('> 見たい') && s.git.revs[0].includes(S.ADD_MARKER(ID)));
    assert.equal(s.git.revs[0], S.appendBlock(BASE, io.additionOf(s.get(), s.cfg).body));
    assert.equal(s.patches().length, 1);
    assert.ok(!s.names().includes('createIssue'));
});

test('H3・D11・D75: 見えていた文と違う・印が残る・似たものに無い・足せない行き先・古い画面では、GitHub に触らない', async () => {
    for (const [name, o, over, status] of [
        ['文が違う', {}, { text: 'x' }, 409], ['文が無い', {}, { text: undefined }, 409], ['古い画面', {}, { rev: 0 }, 409], ['番号が無い', {}, { issue: undefined }, 400], ['似たものに無い', {}, { issue: 9 }, 400],
        ['印が残る', { talk: { marks: [{ words: '見', why: 'x', state: 'open' }] } }, {}, 400], ['ホスト', { reply: { kind: 'host', fields: null } }, {}, 400], ['やめた', { talk: { state: 'stopped' } }, {}, 409],
        ['もう作った', { talk: { made: { issue: 70, kind: 'epic' } } }, {}, 409],
    ]) {
        const s = setup(o);
        const r = await s.press(over);
        assert.equal(r.status, status, name);
        assert.deepEqual(s.calls, [], name);
        assert.ok(r.body.message, name);
    }
});

test('古い画面から押しても、いまの様子で断る: 合意ずみ・子ができた・閉じた。見直しのあいだに変わっても断る', async () => {
    const changes = { 合意: (g) => { g.revs.unshift(`合意: https://x\n${g.revs[0]}`); }, 子: (g) => { g.subTotal = 2; }, 閉じ: (g) => { g.state = 'CLOSED'; } };
    for (const [word, change] of Object.entries(changes)) {
        for (const when of ['押す前', '見直しのあいだ']) {
            const s = setup(when === '押す前' ? {} : { during: change });
            if (when === '押す前') change(s.git);
            const r = await s.press();
            assert.deepEqual([r.status, r.body.notNow, s.patches().length], [409, true, 0], `${word} ${when}`);
            assert.match(r.body.message, new RegExp(word));
            assert.equal(r.body.talk.state, 'read', '新しく作る道は残る');
            if (word !== '閉じ') assert.equal(r.body.talk.near.find((x) => x.issue === 5).can, false, '画面のボタンも消える');
        }
    }
});

test('外の人が書いた本文には足さない（Bot が最後の書き手になると、外の人の文が信用されてしまう）', async () => {
    const s = setup({ outside: true });
    const r = await s.press();
    assert.deepEqual([r.status, s.patches().length], [409, 0]);
});

test('D5: 足す直前に、出す文の全部を見直す。当たれば書かずに印を出す。見直せなければ書かない', async () => {
    const s = setup({ talk: { fields: { joy: '山田さん' } }, found: (t) => (t.includes('山田さん') ? [{ words: '山田さん', why: '名前' }] : []) });
    const r = await s.press();
    assert.deepEqual([r.status, r.body.talk.marks.length, s.patches().length], [409, 1, 0]);
    s.state.talkStore.put(P.settleMark(s.get(), { words: '山田さん', to: 'ある人' }));
    assert.equal((await s.press()).status, 200);
    assert.ok(!s.git.revs[0].includes('山田'));
    const b = setup();
    b.deps.check = async () => { throw new Error('timeout'); };
    assert.deepEqual([(await b.press()).status, b.patches().length], [503, 0]);
});

test('同じときに人間が本文を直していても、どちらの文も消えない', async () => {
    const once = (f) => { let n = 0; return (g) => { if (!n++) f(g); }; };
    for (const o of [{ before: once((g) => g.revs.unshift('人間が直した本文')) }, { after: once((g) => g.revs.unshift('人間が直した本文')) }]) {
        const s = setup(o);
        assert.equal((await s.press()).status, 200);
        assert.ok(s.git.revs[0].startsWith('人間が直した本文') && s.git.revs[0].includes('> 見たい'));
        assert.equal(s.git.revs[0].split(S.ADD_MARKER(ID)).length, 2, '足した文は 1 つだけ');
    }
});

test('確かめきれないときは、そう伝える（黙って済んだことにしない）', async () => {
    const s = setup({ fail: ['revs'] });
    const r = await s.press();
    assert.equal(r.status, 200);
    assert.match(r.body.warn, /確かめられませんでした/);
});

test('途中で止まっても、押し直すと 1 回しか入らない。入ったかを読めなければ、ほかの所にも作らない', async () => {
    for (const at of ['patch-lost', 'patch-cut', 'meta', 'images']) {
        const s = setup({ fail: [at], images: [{ n: 1, type: 'png' }], talk: { publish: [1] } });
        const r = await s.press();
        if (r.status !== 200) assert.equal((await s.press()).status, 200, at);
        assert.equal(s.git.revs[0].split(S.ADD_MARKER(ID)).length, 2, at);
        assert.equal(s.get().result.issue, 5);
        assert.ok(s.names().lastIndexOf('drop') < s.names().lastIndexOf('images'), `${at}: 出した画像は残る`);
        assert.ok(!s.logs.join().includes('見たい'));
    }
    // 足したあとで、覚える前に止まった。起動し直して、こんどは「EPIC にする」を押した
    const added = S.appendBlock(BASE, `## a\n${S.ADD_MARKER(ID)}`);
    const full = { who: 'a', when: 'b', what: 'c', joy: 'd' };
    const s = setup({ body: added, talk: { adding: 5, fields: full } });
    const d = io.publicOf(s.get(), s.cfg);
    const make = (x) => makeTalk(x.ctx, { id: ID, rev: T.revOf(x.get()), title: d.title, text: d.body }, x.deps);
    const r = await make(s);
    assert.deepEqual([r.status, r.body.talk.state, r.body.talk.result], [409, 'done', { issue: 5, kind: 'added' }]);
    assert.match(r.body.message, /#5/);
    assert.ok(!s.names().includes('createIssue'));
    const b = setup({ body: added, talk: { adding: 5, fields: full }, fail: ['meta'] });
    assert.equal((await make(b)).status, 502);
    assert.ok(!b.names().includes('createIssue'));
    // 足せていなかったなら、新しく作れる
    const c = setup({ talk: { adding: 5, fields: full } });
    assert.equal((await make(c)).status, 200);
});

test('前に新しい Issue ができていたら、足さずに、そのことを伝える', async () => {
    const issues = [{ number: 70, firstLine: `<!-- autopilot-talk id=${ID} -->`, user: { login: 'smalruby3-editor-bot[bot]', type: 'Bot', id: 297607354 } }];
    const s = setup({ issues, talk: { creating: true } });
    const r = await s.press();
    assert.deepEqual([r.status, r.body.talk.state, s.patches().length], [409, 'read', 0]);
    assert.match(r.body.message, /#70/);
});

test('k12: 画像は選んだものだけ。断ったら残さない', async () => {
    const images = [{ n: 1, type: 'png' }, { n: 2, type: 'png' }];
    const s = setup({ images, talk: { publish: [2] } });
    await s.press();
    assert.deepEqual(s.calls.find((c) => c[0] === 'images')[2].map((f) => f.path), ['2.png']);
    assert.ok(s.git.revs[0].includes(`pr-assets/${ID}/2.png`) && !s.git.revs[0].includes('1.png'));
    const none = setup({ images });
    await none.press();
    assert.ok(!none.names().includes('images'));
    const b = setup({ images, talk: { publish: [2] } });
    b.deps.putImagesOnBranch = async () => { b.calls.push(['images']); b.git.state = 'CLOSED'; };
    assert.equal((await b.press()).status, 409);
    assert.equal(b.names().at(-1), 'drop');
});

test('D64: 続けて押しても 1 回だけ。足しているあいだは、作る・やめるも受けない', async () => {
    const s = setup();
    let inside;
    s.deps.check = async () => { inside = [await s.press(), io.talkOnce(s.ctx, 'stop', { id: ID })]; return []; };
    assert.equal((await s.press()).status, 200);
    assert.deepEqual(inside.map((r) => r.status), [409, 409]);
    assert.equal(s.patches().length, 1);
});

test('長すぎて GitHub に入らないときは、書かずに伝える', async () => {
    const s = setup({ body: 'あ'.repeat(40000) });
    const r = await s.press();
    assert.deepEqual([r.status, s.patches().length], [400, 0]);
    assert.match(r.body.message, /長/);
});

test('k12: 足す途中で止まったあとに画像の選びを外して作ると、前に置いた画像は残らない', async () => {
    const full = { who: 'a', when: 'b', what: 'c', joy: 'd' };
    const s = setup({ images: [{ n: 1, type: 'png' }], talk: { publish: [1], fields: full } });
    // 書きこみも、そのあとの確かめも失敗した（GitHub につながらない）
    let down = false;
    const meta = s.deps.getIssueMeta;
    s.deps.getIssueMeta = async () => { if (down) throw new Error('HTTP 502'); return meta(); };
    s.deps.updateIssueBody = async () => { down = true; throw new Error('HTTP 502'); };
    assert.equal((await s.press()).status, 502);
    assert.equal(s.get().adding, 5, '入ったかを確かめるまで、印を残す');
    down = false;
    s.state.talkStore.put(P.chooseImage(s.get(), 1, false));
    const d = io.publicOf(s.get(), s.cfg);
    assert.equal((await makeTalk(s.ctx, { id: ID, rev: T.revOf(s.get()), title: d.title, text: d.body }, s.deps)).status, 200);
    assert.ok(s.names().lastIndexOf('drop') > s.names().lastIndexOf('images'), '枝を消す');
});

test('画像を置く前に、どこへ足しに行くかを覚える（置いた直後に daemon が止まっても、あとで片づけられる）', async () => {
    const s = setup({ images: [{ n: 1, type: 'png' }], talk: { publish: [1] } });
    let adding;
    s.deps.putImagesOnBranch = async () => { adding = s.get().adding; };
    await s.press();
    assert.equal(adding, 5);
});

test('ほかの人の直しを確かめられないまま済んだときも、そう伝える', async () => {
    // 書けたのに返事が届かず、そのすぐあとの読み直しも失敗した
    const s = setup();
    let down = false;
    const meta = s.deps.getIssueMeta;
    s.deps.getIssueMeta = async () => { if (down) { down = false; throw new Error('HTTP 502'); } return meta(); };
    s.deps.updateIssueBody = async (_r, _n, body) => { s.git.revs.unshift(body); down = true; throw new Error('timeout'); };
    const r = await s.press();
    assert.equal(r.status, 200);
    assert.match(r.body.warn, /確かめられませんでした/);
    // 起動し直したあとに押して、もう入っていたとき
    const b = setup({ body: S.appendBlock(BASE, S.ADD_MARKER(ID)), talk: { adding: 5 } });
    assert.match((await b.press()).body.warn, /確かめられませんでした/);
});

test('消してしまったほかの人の文を入れ直せなかったら、履歴で確かめるよう伝える', async () => {
    let n = 0;
    const s = setup({ before: (g) => { if (!n++) g.revs.unshift('人間が直した本文'); else throw new Error('HTTP 502'); } });
    const r = await s.press();
    assert.equal(r.status, 200);
    assert.match(r.body.warn, /履歴/);
});

test('前の印が無くても、本文に同じ目印があれば足さない', async () => {
    const s = setup({ body: S.appendBlock(BASE, S.ADD_MARKER(ID)) });
    const r = await s.press();
    assert.deepEqual([r.status, r.body.talk.state, s.patches().length], [200, 'done', 0]);
});
