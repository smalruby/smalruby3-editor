'use strict';
/** iPhone の番の一覧・質問・確認の画面の判断（#6127・J5・J6・D21）。番の並びと数は、モニターの作業机と同じ関数で決める。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { phoneTurns, phoneAnswer, phoneMergeLink, sharedScript } = require('../phone-gate/turns');
const { deskModel } = require('../src/monitor-desk');
const { inboxModel } = require('../src/monitor-inbox');
const { forYouModel } = require('../src/human-action');
const { DOORS } = require('../phone-gate/allow');
const { scriptOf } = require('./helpers/page-script');

/** 板で届く URL のリポジトリ。行き先は、いつも OURS で組み立て直す（#6351） */
const REPO = 'https://github.com/o/r';
const OURS = 'https://github.com/smalruby/smalruby3-editor';
const NOW = { today: '2027-01-02', now: Date.parse('2027-01-02T03:00:00Z') };
const it = (issue, o = {}) => ({ issue, title: `題 ${issue}`, url: `${REPO}/issues/${issue}`, status: 'In Progress', hitl: true, labels: [], prs: [], ...o });
const ask = (issue, o = {}) => ({ issue, round: 1, status: 'open', questions: [{ id: 'q1', text: 'どちら', options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }], recommended: 'a' }], ...o });
const epic = (issue, o = {}) => it(issue, { kind: 'EPIC', aiStatus: 'Release Check', labels: ['🧭 tracking'], subIssues: { total: 2, completed: 2 }, releasePageUrl: 'https://claude.ai/x',
    prs: [{ number: 90, state: 'OPEN', head: 'abcdef1234', url: `${REPO}/pull/90` }], ...o });
const BOARD = {
    updatedAt: 1,
    items: [
        it(5, { status: 'Blocked', priority: 'P0' }), it(6, { status: 'Blocked' }), epic(7), epic(8, { releaseMerge: { pr: 90, head: 'abcdef1234' } }),
        it(9, { status: 'Review', prs: [{ number: 91, state: 'OPEN', url: `${REPO}/pull/91` }] }), it(10, { status: 'Sprint Backlog', delegate: { ok: true, nextPhase: 'implement' } }),
        it(11, { labels: ['🖥 ホストで続ける'], status: 'Blocked' }), it(12, { status: 'Blocked' }), it(13, { status: 'In Progress', hitl: false }),
    ],
    monitorQuestions: [ask(5), ask(6, { assist: { kind: 'host', what: 'Mac で動かす' } }), ask(12, { assist: { kind: 'human', what: '音を聞く' } })],
    aside: [],
    desk: { learn: { count: 3, action: { action: 'create', label: '規則に足す' } }, tasks: { issues: [] }, blocked: [{ issue: 13 }] },
};
/** desk.js を、にせの DOM と通信で動かす。モニターへの頼みを記録する */
function deskPage(board, replies = {}) {
    const asks = [];
    let seq = 0;
    const element = (tag) => {
        const e = {
            tag, kids: [], on: {}, dataset: {}, attrs: {}, text: '', hidden: false, value: '', contentWindow: { postMessage() {} }, classList: { add() {}, remove() {} },
            append(...l) { e.kids.push(...l); }, replaceChildren(...l) { e.kids = l; e.text = ''; }, setAttribute(k, v) { e.attrs[k] = v; }, addEventListener(type, run) { e.on[type] = run; }, focus() {},
            querySelectorAll: () => [], get children() { return e.kids; }, get textContent() { return e.text + e.kids.map((k) => k.textContent).join(''); }, set textContent(v) { e.text = String(v); e.kids = []; },
        };
        return e;
    };
    const known = {};
    const byId = (id) => (known[id] = known[id] || element(id));
    const heard = {};
    const document = { hidden: false, addEventListener: (type, run) => { heard[type] = run; }, createElement: element, querySelector: () => null, getElementById: (id) => byId(id === 'ask-why' ? 'why' : id) };
    const page = vm.createContext({
        document, $: byId, window: { scrollTo() {}, addEventListener() {} }, show() {}, readKeys: async () => ({}), setTimeout: () => 0, clearTimeout() {}, setInterval() {}, URLSearchParams, crypto: { randomUUID: () => `id-${++seq}` }, localStorage: { length: 0, key: () => null, getItem: () => null, setItem() { throw new Error('none'); }, removeItem() {} },
        send: async (_path, body) => { asks.push(body); if (replies[body.door]) return replies[body.door]; return { state: 'ok', status: 200, data: body.door === 'GET /board' ? board : { html: '' } }; },
    });
    vm.runInContext(`${sharedScript()}\n${['keep.js', 'desk.js', 'design.js', 'talk.js'].map((f) => fs.readFileSync(path.join(__dirname, '../phone-gate/web', f), 'utf8')).join('\n')}\ndeskOn = true; lastBoard = ${JSON.stringify(board)};`, page);
    const all = (e) => [e].concat(...e.kids.map(all));
    return {
        all: () => all(byId('desk')),
        run: async (code) => { const r = await vm.runInContext(code, page); await new Promise((ok) => setImmediate(ok)); return r; },
        hide: () => { document.hidden = true; heard.visibilitychange(); },
        sent: (door) => asks.filter((a) => a.door === door).map((a) => a.data), queries: (door) => asks.filter((a) => a.door === door).map((a) => a.query), uses: (door) => asks.filter((a) => a.door === door).map((a) => a.use), text: () => byId('desk').textContent, net: () => byId('net').textContent,
    };
}
const byIssue = (m) => Object.fromEntries(m.rows.map((r) => [r.issue, r]));

test('番の並びと数は、モニターの作業机と同じ（2 つめの数え方を作らない・J5）', () => {
    const { learn, tasks, blocked } = BOARD.desk;
    const desk = deskModel({ board: BOARD, inbox: inboxModel(BOARD, learn), forYou: forYouModel(BOARD, { now: NOW.now }), blocked, tasks, today: NOW.today, aside: [] });
    const m = phoneTurns(BOARD, NOW);
    assert.equal(m.count, desk.total);
    assert.equal(m.rows.length, desk.total, '数と行が合う');
    assert.deepEqual(m.rows.slice(0, -1).map((r) => r.issue), [desk.next, ...desk.after].map((r) => r.issue));
    assert.equal(m.rows[0].issue, 5, '優先度の高いものが先');
    assert.equal(phoneTurns({ ...BOARD, aside: [5] }, NOW).count, desk.total - 1, 'いまはやらないは数えない');
    assert.deepEqual(phoneTurns({ items: [] }, NOW), { count: 0, rows: [] }, '前の daemon の板でも落ちない');
});

test('行ごとに、どこで進めるかが決まる。ホストの作業・学び・止まった作業は、Mac でする（J6）', () => {
    const r = byIssue(phoneTurns(BOARD, NOW));
    const shape = (x) => [x.go, x.title, x.url || ''];
    assert.deepEqual(shape(r[5]), ['ask', '質問が 1 つあります', '']);
    assert.deepEqual(shape(r[7]), ['look', '画面を確かめる', '']);
    assert.deepEqual(shape(r[8]), ['link', 'マージを待っています', `${OURS}/pull/90`]);
    assert.equal(r[8].look, true, '［まだ出さない］を書けるように、確認の画面も開ける');
    assert.match(r[8].sub, /Approve とマージは、GitHub で人間が行います/);
    assert.deepEqual(shape(r[9]), ['link', 'マージを待っています', `${OURS}/pull/91`]);
    assert.deepEqual(shape(r[10]), ['link', '返事を待っています', `${OURS}/issues/10`]);
    assert.match(r[10].sub, /🙋 を外す/);
    assert.deepEqual(shape(r[12]), ['ask', '手伝ってほしいことがあります', '']);
    for (const n of [6, 11, 13, null]) assert.equal(r[n].go, 'mac', `${n} は Mac でする`);
    assert.match(r[6].title, /ホストの作業/);
});

test('「マージを待っています」は、Approve を待つ PR だけ。ほかの番を、確かめる前のマージへ誘わない', () => {
    const pr = (n) => [{ number: n, state: 'OPEN', url: `${REPO}/pull/${n}` }];
    const r = byIssue(phoneTurns({ items: [
        it(1, { status: 'DoD', prs: pr(91) }),
        it(2, { status: 'Review', prs: pr(92), hitlAnswered: { kind: 'comment', face: 'pr', url: `${REPO}/pull/92` } }),
        epic(3, { aiStatus: 'EPIC Decomposed', agreed: true, prs: pr(93) }),
        it(4, { status: 'Review', prs: pr(94) }),
        it(5, { labels: ['🖥 ホストで続ける'], status: 'Blocked', host: { kind: 'outside', state: 'review', pr: 95 } }),
    ] }, NOW));
    for (const n of [1, 2, 3]) {
        assert.deepEqual([r[n].go, r[n].title], ['link', '確かめることがあります'], `${n}`);
        assert.ok(!/マージは/.test(r[n].sub), r[n].sub);
    }
    assert.match(r[1].sub, /動作の確認/);
    assert.match(r[2].sub, /🙋/);
    assert.match(r[3].sub, /プレビューで成果物を確かめる/);
    for (const n of [4, 5]) assert.equal(r[n].title, 'マージを待っています', `${n}`);
});

test('EPIC の行でも、🙋 を外す相手が子なら、子の Issue へ案内する', () => {
    const kid = (n) => it(n, { status: 'Sprint Backlog', parent: { number: 4 }, delegate: { ok: true } });
    const at = (...kids) => byIssue(phoneTurns({ items: [epic(4, { aiStatus: 'EPIC Decomposed', agreed: true, subIssues: { total: 3, completed: 1 } }), ...kids] }, NOW))[4];
    assert.deepEqual([at(kid(5)).go, at(kid(5)).url], ['link', `${OURS}/issues/5`]);
    assert.match(at(kid(5)).sub, /#5 の 🙋 を外す/);
    assert.ok(!at(kid(5)).sub.includes('。。'));
    assert.equal(at(kid(5), kid(6)).go, 'mac');
});

test('自動の読み直しで確認の画面を読み直しても、人間が使ったことにしない（D11・D32）', async () => {
    const page = deskPage({ items: [epic(7)], running: [], finished: [] });
    await page.run('openReleaseView(7)');
    assert.deepEqual(page.uses('GET /release-check/page'), ['act']);
    await page.run("relPageTurn = { key: 'reading', open: false, tone: 'ai' }; refresh()");
    assert.deepEqual(page.uses('GET /release-check/page'), ['act', 'auto']);
});

test('ほかのアプリへ移っただけでは、確認の画面を「閉じた」と記録しない（戻っても時間を数えなくなる）', async () => {
    const page = deskPage({ items: [epic(7)], running: [], finished: [] });
    await page.run('startDesk(); openReleaseView(7)');
    await page.run("relPageTurn = { key: 'answer', open: true }; relDraftRound = 5; relDrafts[7] = { round: 5, comment: '途中' }");
    page.hide();
    for (let i = 0; i < 5; i++) await page.run('0');
    assert.deepEqual(page.sent('POST /release-check/draft').map((d) => [d.comment, d.event]), [['途中', undefined]]);
});

test('忘れさせた・入口が閉じたら、番と板の写しを iPhone のページに残さない（J11）', async () => {
    const page = deskPage({ items: [it(5)], monitorQuestions: [ask(5)], running: [], finished: [] });
    await page.run('refresh()');
    await page.run('openAsk(5)');
    assert.ok(page.text().includes('どちら'));
    await page.run('leaveDesk()');
    assert.equal(page.text(), '');
    assert.equal(await page.run('lastBoard === null && asked === null && deskScreen'), 'list');
});

test('手伝いの頼みは、してほしいこと・確かめ方も読める', async () => {
    const assist = { kind: 'human', what: '音を聞く', steps: ['ページを開く', '再生を押す'], verify: '音が鳴る' };
    const page = deskPage({ items: [it(12)], monitorQuestions: [ask(12, { assist })], running: [], finished: [] });
    await page.run('refresh()');
    await page.run('openAsk(12)');
    for (const w of ['ページを開く', '再生を押す', '音が鳴る']) assert.ok(page.text().includes(w), w);
});

test('Mac で［メモだけ保存］した選びと言葉は、iPhone の質問にも出る。答えても消えない', async () => {
    const page = deskPage({ items: [it(5)], monitorQuestions: [ask(5, { answers: [{ q: 'q1', key: 'b', note: 'Mac で書いた言葉' }] })], running: [], finished: [] });
    await page.run('refresh()');
    await page.run('openAsk(5)');
    await page.run('sendAnswer(asked)');
    assert.deepEqual(JSON.parse(JSON.stringify(page.sent('POST /answer')[0].answers)), [{ q: 'q1', key: 'b', note: 'Mac で書いた言葉' }]);
});

test('開いただけで何も書いていなければ、あとから Mac で残した言葉が出る。iPhone で書いていれば、そのまま残る', async () => {
    const page = deskPage({ items: [it(5)], monitorQuestions: [ask(5)], running: [], finished: [] });
    const later = JSON.stringify([{ q: 'q1', key: null, note: 'あとで Mac に書いた' }]);
    const notes = () => page.run('JSON.stringify(Object.fromEntries(Object.entries(draftOf(asked).items).map(([q, x]) => [q, x.note])))');
    await page.run('openAsk(5)');
    await page.run(`lastBoard.monitorQuestions[0].answers = ${later}; openAsk(5)`);
    assert.equal(await notes(), '{"q1":"あとで Mac に書いた"}');
    await page.run("writeDown(asked, 'q1', { note: 'iPhone で書いた' }); openAsk(5)");
    assert.equal(await notes(), '{"q1":"iPhone で書いた"}');
});

test('答えを送れなかったとき、モニターにつながらないなら、上の帯も「つながっていません」にする', async () => {
    const page = deskPage({ items: [it(5)], monitorQuestions: [ask(5)], running: [], finished: [] }, { 'POST /answer': { state: 'monitor-off' } });
    await page.run('openAsk(5)');
    await page.run("writeDown(asked, 'q1', { key: 'a' }); sendAnswer(asked)");
    assert.equal(page.net(), 'つながっていません');
});

/** 確認の画面を開くための板。net.down のあいだは、どの頼みも届かない */
const OFF = { state: 'off' };
const PAGE = 'GET /release-check/page';
const SHOT = 'GET /release-check/shot';
async function lookPage(bad = {}) {
    const board = { updatedAt: 1, items: [epic(7), epic(8)], running: [], finished: [] };
    const page = deskPage(board, bad);
    await page.run('startDesk()');
    const settle = async () => { for (let i = 0; i < 5; i++) await page.run('0'); };
    return {
        ...page, bad,
        open: async (n) => { await page.run(`openReleaseView(${n})`); await settle(); },
        poll: async () => { await page.run('refresh()'); await settle(); },
        down: () => { for (const d of ['GET /board', PAGE, SHOT]) bad[d] = OFF; },
        up: () => { for (const d of Object.keys(bad)) delete bad[d]; },
        /** 枠の入れ物が読めて、中身を頼む。@returns 枠に届いた知らせの種類 */
        frame: async (data = { type: 'phone:frame' }) => {
            const got = await page.run(`(() => { const w = $('relviewframe').contentWindow; w.got = w.got || []; w.postMessage = (m) => w.got.push(m); frameMessage({ source: w, data: ${JSON.stringify(data)} }); return w.got; })()`);
            await settle();
            return [...got.splice(0)].map((m) => m.type + (m.url ? ' 絵' : ''));
        },
        pages: () => page.uses(PAGE).length,
        band: () => page.run("$('relviewoff').hidden ? '' : $('relviewoff').textContent"),
        tap: async () => { await page.run("$('relviewoff').kids[1].kids[0].on.click()"); await settle(); },
        hidden: () => page.run("$('relviewframe').hidden"),
    };
}

test('つながらないときの言い方は、番の一覧も確認の画面も「Mac につながりません」にそろえる（#6204）', async () => {
    const page = await lookPage();
    page.down();
    await page.open(7);
    assert.match(await page.band(), /^Mac につながりません。つながると、この画面を出します。/);
    assert.equal(await page.hidden(), true, '枠の中の、ブラウザの「つながらない」絵を見せない');
    await page.run('closeReleaseView()');
    await page.poll();
    assert.match(page.text(), /Mac につながりません。/);
});

test('切れたまま開いた確認の画面は、つながったら 1 回だけ自分で読み直して出す。出たあとは作り直さない（#6235・J9）', async () => {
    const page = await lookPage();
    page.down();
    await page.open(7);
    await page.poll();
    assert.equal(page.pages(), 1, '切れているあいだは、中身を頼まない');
    page.up();
    await page.poll();
    assert.equal(page.pages(), 2);
    assert.deepEqual([await page.band(), await page.hidden()], ['', false]);
    assert.deepEqual(await page.frame(), ['phone:page']);
    page.down();
    await page.poll();
    assert.match(await page.band(), /^つながっていません。/);
    assert.equal(await page.hidden(), false, '見えている中身は、切れても隠さない');
    page.up();
    await page.poll();
    await page.poll();
    assert.equal(page.pages(), 2);
});

test('帯の［もう一度つなぐ］でつながったときも、中身を読み直す（#6235）', async () => {
    const page = await lookPage();
    page.down();
    await page.open(7);
    page.up();
    await page.tap();
    assert.deepEqual([page.pages(), await page.band()], [2, '']);
});

test('つながっているのに読み直しも失敗したら、頼み続けず、［もう一度読む］を出す（#6235）', async () => {
    const page = await lookPage({ [PAGE]: OFF });
    await page.open(7);
    for (let i = 0; i < 4; i++) await page.poll();
    assert.equal(page.pages(), 2);
    assert.match(await page.band(), /^確認の画面を読めませんでした。もう一度読む/);
    assert.equal(await page.hidden(), true);
    page.up();
    await page.tap();
    assert.deepEqual([page.pages(), await page.band(), await page.hidden()], [3, '', false]);
});

test('閉じた・別の Issue を開いたあとは、読めなかった画面を読み直さない（#6235）', async () => {
    const page = await lookPage();
    const asked = () => page.queries(PAGE).map((q) => q.issue);
    page.down();
    await page.open(7);
    await page.run('closeReleaseView()');
    page.up();
    await page.poll();
    assert.deepEqual(asked(), ['7']);
    await page.open(8);
    await page.poll();
    assert.deepEqual(asked(), ['7', '8']);
});

test('中身は読めたのに枠の入れ物が読めていないときも、つながったら読み直す（#6235）', async () => {
    const page = await lookPage();
    await page.run('globalThis.later = []; setTimeout = (run, ms) => later.push([run, ms])');
    await page.open(7);
    assert.equal(await page.hidden(), false, 'まだ待つ');
    await page.run('later.forEach(([run, ms]) => { if (ms === FRAME_MS) run(); })');
    assert.equal(await page.hidden(), true);
    await page.poll();
    assert.deepEqual([page.pages(), await page.hidden()], [2, false]);
    await page.run('globalThis.later = []');
    assert.deepEqual(await page.frame(), ['phone:page']);
    await page.run('later.forEach(([run]) => run())');
    assert.equal(await page.hidden(), false);
});

test('絵を読んでいる途中で切れたら、つながったあとに、欠けた絵だけを 1 回読み直す（#6235）', async () => {
    const page = await lookPage();
    await page.open(7);
    await page.frame();
    page.bad[SHOT] = OFF;
    const src = '/release-check/shot?issue=7&f=a';
    assert.deepEqual(await page.frame({ type: 'phone:shot', src }), ['phone:shot']);
    await page.poll();
    await page.poll();
    assert.equal(page.uses(SHOT).length, 2, '続けて失敗しても、頼み続けない');
    page.bad['GET /board'] = OFF;
    await page.poll();
    page.up();
    page.bad[SHOT] = { state: 'ok', status: 200, data: { type: 'image/png', base64: 'AA' } };
    await page.frame({ type: 'other' });
    await page.poll();
    assert.deepEqual(await page.frame({ type: 'other' }), ['phone:shot 絵']);
    assert.deepEqual([page.uses(SHOT).length, page.pages()], [3, 1], '画面は作り直さない');
});

test('時間をおいて欠けた絵も、1 枚ずつ 1 回は読み直す。絵の読み直しは、中身の読み直しの 1 回を使わない（#6235）', async () => {
    const page = await lookPage();
    await page.open(7);
    await page.frame();
    const lose = (f) => page.frame({ type: 'phone:shot', src: `/release-check/shot?issue=7&f=${f}` });
    const reads = (f) => page.queries(SHOT).filter((q) => q.f === f).length;
    page.bad[SHOT] = OFF;
    await lose('a');
    await page.poll();
    await lose('b');
    for (let i = 0; i < 3; i++) await page.poll();
    assert.deepEqual([reads('a'), reads('b')], [2, 2]);
    page.bad[PAGE] = OFF;
    await page.run('loadReleaseView(7)'); // 回が変わったときなどの、自動の読み直し
    await page.poll();
    assert.equal(page.pages(), 3, '中身の読み直しは、まだ 1 回残っている');
});

test('読み直しも失敗したあと、［つなぎ直して送る］を押す・iPhone に戻って切れていたときも、つながったら中身を読む（#6235）', async () => {
    for (const again of ['resend(7)', 'keepDesk()']) {
        const page = await lookPage({ [PAGE]: OFF });
        await page.open(7);
        for (let i = 0; i < 2; i++) await page.poll();
        assert.equal(page.pages(), 2);
        page.up();
        await page.run(again);
        await page.poll();
        assert.deepEqual([page.pages(), await page.band()], [3, ''], again);
    }
});

test('次にすることを書いた理由は、途中で切らない。切ってよいのは、開くと全部読める頼みの文だけ', () => {
    const rows = phoneTurns({ ...BOARD, items: BOARD.items.concat(it(20, { aiStatus: 'Decomposing', delegate: { ok: true } })) }, NOW).rows;
    const clipped = rows.filter((r) => r.clip).map((r) => r.issue);
    assert.deepEqual(clipped.sort(), [11, 12, 6]);
    assert.match(rows.find((r) => r.issue === 20).sub, /🙋 を外すと始まります$/);
});

test('開くのは GitHub・claude.ai・プレビューだけ。ほかの行き先が届いたら、リンクを出さない（#6351）', () => {
    const at = (url) => byIssue(phoneTurns({ items: [it(1, { kind: 'EPIC', turn: { state: 'asking', url } })] }, NOW))[1];
    for (const url of ['https://claude.ai/artifact/p', 'https://preview.smalruby.app/topic-x/']) assert.deepEqual([at(url).label, at(url).url], ['開く', url]);
    for (const url of ['https://github.com.evil.example/x', 'https://claude.ai.evil.example/p', 'https://claude.ai@evil.example/p', 'https://evil.example/https://claude.ai/', 'http://claude.ai/p', 'javascript:alert(1)']) {
        assert.deepEqual([at(url).go, at(url).url], ['mac', null], url);
    }
});

test('GitHub へのリンクは、番号から自分で組み立てる。届いた URL をそのまま使わない（#6351）', () => {
    const answered = (url) => byIssue(phoneTurns({ items: [it(2, { status: 'Review', prs: [{ number: 92, state: 'OPEN', url: 'https://evil.example/pull/92' }], hitlAnswered: { kind: 'comment', face: 'pr', url } })] }, NOW))[2].url;
    for (const [url, to] of [
        [`${REPO}/pull/92#issuecomment-123`, '/pull/92#issuecomment-123'], [`${REPO}/pull/92#pullrequestreview-45`, '/pull/92#pullrequestreview-45'], [`${REPO}/pull/92#discussion_r6`, '/pull/92#discussion_r6'],
        [`${REPO}/pull/92?x=1#issuecomment-1`, '/pull/92'], [`${REPO}/issues/2#"onclick=1`, '/issues/2'],
        [`${REPO}/releases/download/v1/x.zip`, '/issues/2'], ['https://github.com/login?return_to=x', '/issues/2'],
    ]) assert.equal(answered(url), OURS + to, url);
    const evil = (o) => byIssue(phoneTurns({ items: [it(9, { url: 'https://evil.example/issues/9', ...o })] }, NOW))[9].url;
    assert.equal(evil({ status: 'Sprint Backlog', delegate: { ok: true } }), `${OURS}/issues/9`);
    assert.equal(phoneMergeLink(epic(8, { releaseMerge: { pr: 90, head: 'abcdef1' }, prs: [{ number: 90, state: 'OPEN', head: 'abcdef1', url: 'https://evil.example/pull/90' }] })).link, `${OURS}/pull/90`);
});

test('質問の画面の「Issue を GitHub で見る」も、番号から組み立てる（#6351）', async () => {
    for (const url of ['https://evil.example/issues/5', `${REPO}/issues/5`, undefined]) {
        const page = deskPage({ items: [it(5, { url })], monitorQuestions: [ask(5)], running: [], finished: [] });
        await page.run('openAsk(5)');
        assert.equal(page.all().find((e) => e.text === 'Issue を GitHub で見る').href, `${OURS}/issues/5`, String(url));
    }
});

test('「claude.ai で開く」は、行き先が https://claude.ai/ のときだけ出す（#6351）', async () => {
    const link = async (releasePageUrl) => {
        const page = deskPage({ items: [epic(7, { releasePageUrl })], running: [], finished: [] });
        await page.run('openReleaseView(7)');
        return JSON.parse(await page.run("JSON.stringify([$('relviewpage').hidden, $('relviewpage').href])"));
    };
    assert.deepEqual(await link('https://claude.ai/artifact/x'), [false, 'https://claude.ai/artifact/x']);
    for (const url of ['https://evil.example/artifact/x', 'https://claude.ai.evil.example/x', 'https://claude.ai@evil.example/x', null]) assert.deepEqual(await link(url), [true, '#'], String(url));
});

test('マージ待ちのあとで PR が変わっていたら、リンクを出さない', () => {
    const merge = (head) => epic(8, { releaseMerge: { pr: 90, head } });
    assert.deepEqual([phoneMergeLink(merge('abcdef1')).ok, phoneMergeLink(merge('abcdef1')).link], [true, `${OURS}/pull/90`]);
    assert.equal(phoneMergeLink(merge('1234567')).ok, false);
    assert.equal(phoneMergeLink(null).ok, false);
    assert.equal(byIssue(phoneTurns({ items: [merge('1234567')] }, NOW))[8].go, 'mac');
});

/** 本物の EPIC の板。topic → develop の PR は EPIC を閉じないので、`prs` でなく `topicPr` に載る（URL は付かない・#6142） */
const topicEpic = (topicPr, o = {}) => epic(8, { prs: [], releaseMerge: { pr: 90, head: 'abcdef1' }, topicPr: { number: 90, state: 'OPEN', head: 'abcdef1234', mergeable: 'MERGEABLE', ...topicPr }, ...o });

test('本物の EPIC（PR が topicPr に載り、prs は空）でも、マージ待ちの行と「認める」から GitHub の PR へ進める（#6234）', async () => {
    const row = byIssue(phoneTurns({ items: [topicEpic()] }, NOW))[8];
    assert.deepEqual([row.go, row.title, row.url, row.look], ['link', 'マージを待っています', `${OURS}/pull/90`, true]);
    const page = deskPage({ items: [topicEpic()], running: [], finished: [] });
    const r = JSON.parse(await page.run('askMergeCheck(8).then((x) => JSON.stringify(x))'));
    assert.deepEqual([r.ok, r.link], [true, `${OURS}/pull/90`]);
});

test('topicPr が変わった・閉じた・まだ読めていない・別の番号なら、いままでと同じ断りの文を出す（#6234）', () => {
    const says = (topicPr, o) => { const r = phoneMergeLink(topicEpic(topicPr, o)); return [r.ok, r.message]; };
    const none = [false, 'マージする PR が見つかりません。Mac のモニターで確かめてください。'];
    assert.deepEqual(says({ head: '1234567890' }), [false, '確かめたあとに、PR が変わりました。Mac のモニターで、もう一度確かめてください。']);
    for (const over of [{ state: 'CLOSED' }, { state: 'MERGED' }, { state: null, head: undefined }, { number: 91 }]) assert.deepEqual(says(over), none, JSON.stringify(over));
    assert.deepEqual(says({}, { topicPr: null }), none);
    assert.equal(phoneMergeLink(topicEpic({}, { topicPr: null, prs: epic(8).prs })).ok, true, 'topicPr が無ければ prs を見る');
    assert.equal(byIssue(phoneTurns({ items: [topicEpic({ state: null })] }, NOW))[8].go, 'mac');
});

test('選ぶものがある質問は、選ぶまで送れない。言葉だけの質問は、言葉があれば送れる（D21）', () => {
    const e = { questions: [ask(1).questions[0], { id: 'q2', text: '言葉だけ', options: [] }] };
    const no = (picks, notes) => assert.equal(phoneAnswer(e, picks, notes).ok, false);
    no({}, {});
    no({}, { q1: '言葉だけ書いた', q2: 'x' });
    no({ q1: 'a' }, {});
    no({ q1: 'a' }, { q2: '  ' });
    no({ q1: '無い選択肢' }, { q2: 'x' });
    assert.deepEqual(phoneAnswer(e, { q1: 'b' }, { q1: ' 急がない ', q2: 'x' }), { ok: true, answers: [{ q: 'q1', key: 'b', note: '急がない' }, { q: 'q2', key: null, note: 'x' }], left: 0 });
    assert.equal(phoneAnswer({ questions: [] }, {}, {}).ok, false);
});

const choice = (id) => ({ ...ask(1).questions[0], id });
const wordsOnly = (id) => ({ id, text: '言葉だけ', options: [] });
/** 質問の画面を開き、人間が押す・書くのと同じ入口で動かす */
async function askPage(questions, entry = {}) {
    const page = deskPage({ items: [it(5)], monitorQuestions: [ask(5, { questions, ...entry })], running: [], finished: [] });
    await page.run('openAsk(5)');
    const left = () => page.all().find((e) => e.id === 'ask-left');
    return {
        ...page,
        pick: (i, n = 0) => page.all().filter((e) => e.className === 'options')[i].kids[n].on.click(),
        write: (i, words) => { const t = page.all().filter((e) => e.tag === 'textarea')[i]; t.value = words; t.on.input(); },
        /** 見えている訳（無ければ空）と、［答えて、先へ進める］を押せるか */
        now: () => [left() && !left().hidden ? left().textContent : '', !page.all().find((e) => e.text === '答えて、先へ進める').disabled],
    };
}
const LEFT = (n) => [`あと ${n} つの質問に答えると、送れます`, false];

test('質問が 1 つなら、選ぶまで「あと 1 つ」を出し、選ぶと消えて送れる（J5・D21）', async () => {
    const page = await askPage([choice('q1')]);
    assert.deepEqual(page.now(), LEFT(1));
    page.write(0, '選ばずに、ひとことだけ');
    assert.deepEqual(page.now(), LEFT(1));
    page.pick(0);
    assert.deepEqual(page.now(), ['', true]);
});

test('質問が 3 つなら、選ぶ・書くたびに残りの数が減る。言葉だけの質問も 1 つに数え、消すと戻る（J5・D21）', async () => {
    const page = await askPage([choice('q1'), choice('q2'), wordsOnly('q3')]);
    assert.deepEqual(page.now(), LEFT(3));
    page.pick(1);
    assert.deepEqual(page.now(), LEFT(2));
    page.pick(1, 1); // 選び直しても、数は変わらない
    assert.deepEqual(page.now(), LEFT(2));
    page.pick(0);
    assert.deepEqual(page.now(), LEFT(1));
    page.write(2, '  ');
    assert.deepEqual(page.now(), LEFT(1));
    page.write(2, '書いた');
    assert.deepEqual(page.now(), ['', true]);
    page.write(2, '');
    assert.deepEqual(page.now(), LEFT(1));
});

test('言葉だけの質問は、書くまで「あと 1 つ」を出す（J5・D21）', async () => {
    const page = await askPage([wordsOnly('q1')]);
    assert.deepEqual(page.now(), LEFT(1));
    page.write(0, '書いた');
    assert.deepEqual(page.now(), ['', true]);
});

test('Mac で選んだ分は、開いたときから残りに数えない。ひとことが長すぎるときは、そちらの訳だけを出す', async () => {
    const page = await askPage([choice('q1'), choice('q2')], { answers: [{ q: 'q1', key: 'b', note: null }] });
    assert.deepEqual(page.now(), LEFT(1));
    page.write(0, 'あ'.repeat(2001));
    assert.deepEqual(page.now(), ['', false]);
    page.write(0, '短い');
    assert.deepEqual(page.now(), LEFT(1));
});

test('ページに渡すスクリプトは、単独で動き、同じ結果になる', () => {
    const ctx = vm.createContext({});
    vm.runInContext(`'use strict';\n${sharedScript()}`, ctx);
    const got = vm.runInContext(`JSON.stringify(phoneTurns(${JSON.stringify(BOARD)}, ${JSON.stringify(NOW)}))`, ctx);
    assert.deepEqual(JSON.parse(got), JSON.parse(JSON.stringify(phoneTurns(BOARD, NOW))));
});

test('iPhone のページが使う口は、通す一覧にあるものだけ。止める・割りこむ・記録の操作は無い（J6）', () => {
    const page = ['desk.js', 'design.js', 'talk.js'].map((f) => fs.readFileSync(path.join(__dirname, '..', 'phone-gate', 'web', f), 'utf8')).join('\n');
    const doors = [...page.matchAll(/'((?:GET|POST) \/[a-z/-]+)'/g)].map((m) => m[1]);
    assert.deepEqual([...new Set(doors)].sort(), Object.keys(DOORS).sort());
});

test('確認の画面の枠は、自分の名前を残さない。残すと、あとから書きこむ中身の同じ名前とぶつかって、画面が出ない（#6127）', () => {
    const html = fs.readFileSync(path.join(__dirname, '../phone-gate/web/view-frame.html'), 'utf8');
    const code = scriptOf(html);
    const window = { addEventListener() {}, parent: { postMessage() {} } };
    const page = vm.createContext({ window, setInterval: () => 1, clearInterval() {} });
    vm.runInContext(code, page);
    vm.runInContext('const asking = 1, ask = 2, extra = 3, shotLoader = 4;', page);
});

test('枠の中の絵は、読めなくても覚えておき、あとから届いたら出す。別の絵に替わった所には入れない（#6235）', () => {
    const html = fs.readFileSync(path.join(__dirname, '../phone-gate/web/view-frame.html'), 'utf8');
    const loader = /function shotLoader\(\) \{[\s\S]*?\n\}/.exec(html)[0];
    const asks = [];
    let hear;
    class HTMLImageElement { get src() { return this.now; } set src(v) { this.now = v; } }
    const parent = { postMessage: (m) => asks.push(m.src) };
    const page = vm.createContext({ HTMLImageElement, window: { parent, addEventListener: (_t, run) => { hear = run; } } });
    vm.runInContext(`(${loader})()`, page);
    const give = (src, url) => hear({ source: parent, data: { type: 'phone:shot', src, url } });
    const [A, B] = ['a', 'b'].map((n) => `/release-check/shot?f=${n}`);
    const [one, two] = [new HTMLImageElement(), new HTMLImageElement()];
    one.src = A;
    two.src = A;
    assert.deepEqual(asks, [A], '同じ絵は 1 回だけ頼む');
    give(A, '');
    assert.equal(one.src, 'data:,');
    two.src = B;
    give(B, 'data:b');
    give(A, 'data:a');
    assert.deepEqual([one.src, two.src], ['data:a', 'data:b']);
    const C = '/release-check/shot?f=c';
    new HTMLImageElement().src = C;
    give(C, '');
    new HTMLImageElement().src = C;
    assert.deepEqual(asks, [A, B, C, C], '読めなかった絵は、次に描くときに、もう一度頼む');
});
