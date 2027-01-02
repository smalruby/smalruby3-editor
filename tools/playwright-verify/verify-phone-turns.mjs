// iPhone の、人間の番の一覧・質問・画面を確かめる（#6127）と、切れても消えず 1 回だけ届く答え（#6129）を、中継を通した形で終わりまで通す。
//   node tools/playwright-verify/verify-phone-turns.mjs [撮った画面を置くフォルダ]
// 中継は本物。モニターは、本物の守り（http-guard.js）と、本物の答えの受け口・確認の画面・書きかけの部品で組み立てる（GitHub だけを差しかえる）。
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import {createRequire} from 'node:module';
import os from 'node:os';
import path from 'node:path';

import {designScenes} from './phone-design-scenes.mjs';
import {talkScenes} from './phone-talk-scenes.mjs';

const require = createRequire(import.meta.url);
const {chromium} = require('playwright');
const src = name => require(`../autopilot/src/${name}.js`);
const gateSrc = name => require(`../autopilot/phone-gate/${name}.js`);
const {createGate} = gateSrc('gate');
const {lanAddress, limitsFrom} = gateSrc('rules');
const {checkHttpRequest} = src('http-guard');
const {createAnswerStore, handleAnswerHttp} = src('monitor-answers');
const {handleReleaseViewHttp} = src('release-view-http');
const {draftOnce, draftOf} = src('release-draft-io');
const {humanWaitRows} = src('phases');
const {MONITOR_HTML} = src('monitor');
const shots = src('release-shots-io');
const rc = src('release-check');

const NAME = 'example-mac.local';
const ADMIN = Number(process.env.PHONE_VERIFY_PORT) || 18792; // ほかの作業場でも流しているときは、替える
const GATE = ADMIN + 1;
const IPHONE =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const out = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'phone-turns-shots-'));
fs.mkdirSync(out, {recursive: true});
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-turns-home-'));
const ok = text => console.log(`ok  ${text}`);
const executablePath = ['/usr/bin/chromium'].find(p => fs.existsSync(p));
const plain = await chromium.launch({executablePath, args: ['--no-sandbox', '--no-proxy-server']});

// ---- 材料: 板・質問・絵 ----
const REPO = 'https://github.com/smalruby/smalruby3-editor';
const repoRoot = path.join(home, 'repo');
const agreed = path.join(repoRoot, 'notes', 'epic-6021', 'screens');
fs.mkdirSync(agreed, {recursive: true});
const art = await plain.newPage({viewport: {width: 1280, height: 720}});
for (const [name, color] of [['agreed', '#0b7a75'], ['now', '#5a44b4']]) {
    await art.setContent(`<body style="margin:0;background:#f4f6f7;font:28px sans-serif"><h1 style="background:${color};color:#fff;margin:0;padding:30px">授業の一覧（${name}）</h1>
        ${[1, 2, 3, 4, 5].map(n => `<p style="margin:20px;padding:20px;background:#fff">${n} 時間目の授業</p>`).join('')}</body>`);
    await art.screenshot({path: path.join(name === 'agreed' ? agreed : home, `${name}.png`)});
}
await art.close();
const env = {AUTOPILOT_STATE_DIR: path.join(home, 'state')};
shots.addShot({
    root: shots.shotsRoot(repoRoot, env), issue: 6021, round: 5, version: 'abcdef1', point: 'R1', file: path.join(home, 'now.png'), caption: '開いたところ', now: Date.now()
});
const bot = {login: 'smalruby3-editor-bot[bot]', type: 'Bot'};
const comments = [{id: 1, user: bot, body: [rc.releaseCheckMarker(5), '### R1. 授業の一覧が出る', '- OK: 授業が並ぶ', '- 合意した絵: `agreed.png`', '### R2. 名前が長くても崩れない', '- OK: 2 行になる'].join('\n')}];
const allOk = {id: 2, user: bot, body: rc.releaseResultMarker(5, {allOk: true, pr: 9002, head: 'abcdef1'})};
const item = (issue, title, o = {}) => ({
    issue, title, url: `${REPO}/issues/${issue}`, status: 'Blocked', hitl: true, labels: [], prs: [], ...o
});
const epic = (issue, title, pr, o = {}) => item(issue, title, {
    kind: 'EPIC', status: 'In Progress', aiStatus: 'Release Check', labels: ['🧭 tracking'], subIssues: {total: 3, completed: 3}, releasePageUrl: 'https://claude.ai/artifact/x',
    // 本物の板と同じ形。EPIC の PR は prs に出ず、topicPr に載る（URL は付かない）
    topicPr: {number: pr, state: 'OPEN', isDraft: false, mergeable: 'MERGEABLE', branch: `topic/autopilot-epic-${issue}`, base: 'develop', head: 'abcdef1234567890'}, ...o
});
const store = createAnswerStore({});
const state = {
    board: {
        updatedAt: Date.now(),
        items: [
            item(5786, 'feat(classroom): 提出のあとの画面を決める', {priority: 'P1'}), epic(6021, 'epic(classroom): 授業の一覧を見やすくする', 9001),
            epic(6026, 'epic(gui): 道具の説明を短くする', 9002, {releaseMerge: {pr: 9002, head: 'abcdef1'}}), item(6030, 'feat(autopilot): Mac で動かして確かめる'),
            item(6031, 'feat(gui): 長い題名を途中で切らずに、狭い画面でも読めるようにするための、とても長い題名のもの', {status: 'Sprint Backlog', aiStatus: null, delegate: {ok: true, nextPhase: 'implement'}})
        ]
    },
    running: new Map(), answerStore: store
};
store.setQuestions(5786, {
    phase: 'implement', round: 1,
    questions: [{id: 'q1', text: '［提出する］を押したあと、どこへ戻りますか（見本）', recommended: 'a', options: [{key: 'a', label: '課題の画面に残る'}, {key: 'b', label: 'クラスの画面に戻る'}]}]
});
store.setQuestions(6030, {phase: 'implement', round: 1, assist: {kind: 'host', what: '実物の Mac で動かす'}, questions: [{id: 'assist', text: '実物の Mac で動かす', options: [{key: 'done', label: '済んだ'}]}]});

const DAEMON_TOKEN = 'z'.repeat(64);
const token = crypto.randomBytes(16).toString('hex');
const got = []; // モニターに届いた書きこみ
let down = false;
let daemon = null; // 番の全部の種類を入れた板の、本物の daemon（#6296）
let onMake = null; // 話したことを作る所。GitHub の代わりを入れた本物の talk-make.js（#6298）
let slowMs = 0; // GitHub に書き終わるまでの時間
let loseReply = false; // 届いたのに、返事だけが戻らない（true なら質問の答え。口の名前なら、その口）
const proceeded = []; // 先へ進んだ答え（1 回だけのはず）
const ctx = {
    cfg: {repo: 'smalruby/smalruby3-editor', repoRoot}, state, log: () => {}, now: Date.now, env,
    deps: {
        readToken: async () => 't', listIssueComments: async (repo, issue) => issue === 6026 ? [...comments, allOk] : comments,
        getIssueMeta: async () => ({body: '## 合意した画面の絵\n\n| 絵 | 中身 |\n|---|---|\n| `agreed.png` | 一覧 |\n', state: 'OPEN'}),
        getPrInfo: async () => ({headSha: 'abcdef1234567890'})
    }
};
state.releaseDrafts = {};
const monitor = http.createServer((req, res) => {
    const send = (status, body, type = 'application/json') => {
        res.writeHead(status, {'content-type': type});
        res.end(type === 'application/json' ? JSON.stringify(body) : body);
    };
    if (down) { req.socket.destroy(); return; }
    if (!checkHttpRequest({method: req.method, headers: req.headers, port: monitor.address().port, token}).ok) { send(403, {error: 'forbidden'}); return; }
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'POST') got.push(url.pathname);
    if (loseReply && url.pathname === (loseReply === true ? '/answer' : loseReply)) {
        loseReply = false;
        res.end = () => { down = true; req.socket.destroy(); return res; };
    }
    if (url.pathname === '/') { send(200, MONITOR_HTML.replace('name="autopilot-token" content=""', `name="autopilot-token" content="${token}"`), 'text/html'); return; }
    const cut = () => req.socket.destroy(); // daemon を閉じる所に読み直しが重なったら、モニターが切れたのと同じにする（道具ごと落とさない）
    if (daemon && req.method === 'GET' && ['/board', '/talks', '/tasks', '/learnings'].includes(url.pathname)) {
        fetch(`http://127.0.0.1:${daemon.address().port}${req.url}`).then(async r => send(r.status, await r.json())).catch(cut);
        return;
    }
    if (daemon && /^\/(design|talks)(\/|$)/.test(url.pathname)) {
        const parts = [];
        req.on('data', d => parts.push(d)).on('end', async () => {
            if (url.pathname === '/talks/make') { const r = await onMake(JSON.parse(Buffer.concat(parts).toString())); send(r.status, r.body); return; }
            const r = await fetch(`http://127.0.0.1:${daemon.address().port}${req.url}`, {method: req.method, headers: {'content-type': 'application/json', 'x-autopilot-token': DAEMON_TOKEN}, ...(req.method === 'POST' ? {body: Buffer.concat(parts)} : {})}).catch(() => null);
            if (!r) { cut(); return; }
            res.writeHead(r.status, Object.fromEntries(r.headers));
            res.end(await r.text());
        });
        return;
    }
    if (url.pathname === '/board') {
        const questions = store.list();
        const asked = questions.filter(q => q.status === 'open').map(q => q.issue);
        send(200, {...state.board, monitorQuestions: questions, deliveredAnswers: store.deliveredView(), running: [], aside: [], humanWait: humanWaitRows(state.board.items, {running: [], questionIssues: asked}), desk: {learn: null, tasks: {issues: []}, blocked: []}});
        return;
    }
    if (handleAnswerHttp(req, res, url, {store, onProceed: async (n, entry, plan) => { await new Promise(done => setTimeout(done, slowMs)); proceeded.push([n, entry.round, plan.records.map(x => [x.key, x.note])]); Object.assign(state.board.items.find(x => x.issue === n), {hitl: false, status: 'In Progress'}); return {status: 200, body: {released: true}}; }})) return;
    if (handleReleaseViewHttp(req, res, url, ctx)) return;
    const parts = [];
    req.on('data', d => parts.push(d)).on('end', () => {
        const body = JSON.parse(Buffer.concat(parts).toString() || '{}');
        if (url.pathname === '/release-check/draft') { const r = draftOnce(ctx, body); send(r.status, r.body); return; }
        if (url.pathname === '/release-check/review') {
            got.push(body);
            // 本物の daemon と同じく、答えを受け取った印を板に残す（無いと、次の読み直しで「AI が確かめ中」に替わる）
            Object.assign(state.board.items.find(x => x.issue === body.issue), {hitl: false, releaseHandover: {at: Date.now()}});
            send(200, {ok: true, turn: {key: 'reading', label: 'AI が答えを読んでいます', tone: 'ai', note: '答えは届いています。', open: false}});
            return;
        }
        send(200, {ok: true});
    });
});
await new Promise(done => monitor.listen(0, '127.0.0.1', done));

const address = lanAddress(os.networkInterfaces());
const gate = createGate({
    store: gateSrc('store').createStore(home), limits: limitsFrom(null), adminPort: ADMIN, gatePort: GATE, now: Date.now, address: () => address,
    macName: () => NAME, router: () => 'a0:00:00:00:00:01', link: gateSrc('monitor-link').createMonitorLink({port: monitor.address().port, now: Date.now}), log: () => {}
});
await gate.start();
const browsers = [plain];

try {
    const mac = await plain.newPage();
    await mac.goto(`http://localhost:${ADMIN}/`);
    await mac.getByRole('button', {name: 'スマホを足す'}).click();
    await mac.locator('#pair').waitFor();
    const {leaf} = JSON.parse(fs.readFileSync(path.join(home, 'certs.json'), 'utf8'));
    const pin = crypto.createHash('sha256').update(crypto.createPublicKey(leaf.cert).export({type: 'spki', format: 'der'})).digest('base64');
    const trusting = await chromium.launch({
        executablePath, args: ['--no-sandbox', '--no-proxy-server', `--host-resolver-rules=MAP ${NAME} ${address}`, `--ignore-certificate-errors-spki-list=${pin}`]
    });
    browsers.push(trusting);
    const mine = await trusting.newContext({viewport: {width: 390, height: 760}, userAgent: IPHONE, deviceScaleFactor: 2, hasTouch: true, isMobile: true});
    const errors = [];
    const newPhone = async () => {
        const p = await mine.newPage();
        p.setDefaultTimeout(10000);
        p.on('pageerror', e => errors.push(e.message));
        return p;
    };
    let phone = await newPhone();
    const shot = async (name, fullPage = true) => {
        for (const colorScheme of ['light', 'dark']) {
            await phone.emulateMedia({colorScheme});
            await phone.screenshot({path: path.join(out, `${name}-${colorScheme}.png`), fullPage});
        }
        await phone.emulateMedia({colorScheme: 'light'});
        // 撮ったあと、別のプロセスで動く枠の当たり判定が古いまま残り、押せないことがある（headless の Chromium）。大きさを動かして作り直させる
        const size = phone.viewportSize();
        await phone.setViewportSize({...size, height: size.height + 1});
        await phone.setViewportSize(size);
        for (const f of phone.frames()) {
            if (f !== phone.mainFrame() && !f.url().includes('view-frame')) continue;
            const wide = await f.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
            assert.ok(wide <= 0, `${name}: 横にはみ出さない（${wide}）`);
        }
    };
    const fits = async locator => {
        const b = await locator.boundingBox();
        assert.ok(b && b.x >= 0 && b.x + b.width <= phone.viewportSize().width && b.height >= 44, `押せる大きさで、画面の中にある: ${JSON.stringify(b)}`);
    };
    // 確認の画面の、押すもの全部（文の中の番号のリンクを除く・#6201）
    const tall = async (root, name) => {
        const low = await root.locator('button, a, summary, select').evaluateAll(l => l.filter(e => e.getClientRects().length && !(e.closest('p') && /^(PR )?#\d+$/.test(e.textContent)))
            .map(e => [e.textContent.trim().slice(0, 20), e.getBoundingClientRect().height]).filter(x => x[1] < 44));
        assert.deepEqual(low, [], `${name}: 押すものの高さは 44px 以上`);
    };
    await phone.goto(gate.currentUrl());
    await phone.locator('#digits').waitFor();
    await mac.locator('#approve:enabled').click();
    await phone.getByRole('button', {name: '人間の番を見る'}).tap();

    // ---- 一覧 ----
    const row = n => phone.locator(`[data-testid="phone-turn"][data-issue="${n}"]`);
    await row(5786).waitFor();
    assert.equal(await phone.locator('#title').textContent(), '人間の番 5 件');
    assert.deepEqual(await phone.locator('[data-testid="phone-turn"]').evaluateAll(l => l.map(x => Number(x.dataset.issue))), [5786, 6021, 6026, 6030, 6031]);
    await shot('list');
    for (const b of await phone.locator('#desk button, #desk a').all()) await fits(b);
    assert.equal(await row(6026).getByRole('link', {name: 'GitHub'}).getAttribute('href'), `${REPO}/pull/9002`);
    assert.equal(await row(6030).locator('button, a').count(), 0);
    await row(6030).getByText('Mac でします').waitFor();
    const words = (await phone.locator('#desk button, #desk a').allTextContents()).join('/');
    assert.ok(!/停止|止める|割りこ|記録|ログ|Approve|マージ/.test(words), words);
    ok('一覧: 作業机と同じ順。マージは GitHub へのリンク、ホストの作業は Mac でする。止める・割りこむボタンは無い');

    // ---- 質問 ----
    await row(5786).getByRole('button', {name: '答える'}).tap();
    const go = phone.getByRole('button', {name: '答えて、先へ進める'});
    await go.waitFor();
    assert.equal(await go.isDisabled(), true, '選ぶまで送れない（D21）');
    const left = async words => assert.deepEqual([await phone.locator('#ask-left:visible').allTextContents(), await phone.getByRole('button', {name: '答えて、先へ進める'}).isDisabled()], [words ? [words] : [], Boolean(words)]);
    await left('あと 1 つの質問に答えると、送れます');
    await shot('ask');
    await phone.getByLabel('ひとこと（任意）').fill('残るほうが、次に書き直しやすい');
    assert.equal(await go.isDisabled(), true);
    await phone.getByRole('button', {name: 'あとで'}).tap();
    await row(5786).getByRole('button', {name: '答える'}).tap();
    assert.equal(await phone.getByLabel('ひとこと（任意）').inputValue(), '残るほうが、次に書き直しやすい');
    await phone.getByRole('button', {name: '課題の画面に残る（AI のおすすめ）'}).tap();
    await left('');
    for (const b of await phone.locator('#desk button, #desk a').all()) await fits(b);
    await shot('ask-picked');
    const NOTE = '残るほうが、次に書き直しやすい';
    const note = () => phone.getByLabel('ひとこと（任意）');
    const send = () => phone.getByRole('button', {name: '答えて、先へ進める'});
    const look = () => phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    const openAsk = () => row(5786).getByRole('button', {name: '答える'}).tap();
    // 10 秒ごとの自動の読み直しを止めて、つなぎ直す。押す前に自分でつながると、ボタンが消えてしまう
    // 前の画面の読み書き（板・書きかけの保存）が残っていると、つながった瞬間にそれが届いて、押す前に帯が替わる。済むまで待つ
    // （waitForFunction は、ページの CSP が待つあいだの評価を止めるので使えない）
    const idle = async () => {
        for (let i = 0; i < 300; i++) {
            if (await phone.evaluate('reading === null && !busyOps.size')) return;
            await phone.waitForTimeout(100);
        }
        assert.fail('前の画面の読み書きが終わらない');
    };
    const pressAgain = async (mend, button) => {
        await phone.evaluate(() => Object.defineProperty(document, 'hidden', {get: () => true, configurable: true}));
        await idle();
        await mend();
        await button.tap();
        await phone.evaluate(() => { delete document.hidden; });
    };
    const until = async (what, check) => {
        for (let i = 0; i < 100; i++) {
            if (check()) return;
            await new Promise(done => setTimeout(done, 100));
        }
        assert.fail(`待っても起きない: ${what}`);
    };
    const ask = (round, question) => {
        store.take(5786);
        store.setQuestions(5786, {phase: 'implement', round, questions: [question]});
        Object.assign(state.board.items.find(x => x.issue === 5786), {hitl: true, status: 'Blocked'});
    };
    const BACK = store.list().find(q => q.issue === 5786).questions[0];
    const WORDS = {
        id: 'q1', text: '提出のあとに出す文は、どちらがよいですか（見本）', recommended: 'a',
        options: [{key: 'a', label: '「提出しました」だけ'}, {key: 'b', label: '出した時刻も付ける'}]
    };
    const answerOf = () => (store.list().find(q => q.issue === 5786).answers || []).map(x => [x.key, x.note]);

    // ---- Mac のモニターにも、同じ書きかけが出る（J7・D27） ----
    await until('書きかけが Mac に写る', () => JSON.stringify(answerOf()) === JSON.stringify([['a', NOTE]]));
    const desk = await plain.newPage({viewport: {width: 1280, height: 900}});
    desk.on('pageerror', e => errors.push(`monitor: ${e.message}`));
    await desk.goto(`http://localhost:${monitor.address().port}/#5786`);
    const macNote = desk.locator('[data-act="note"][data-issue="5786"]').first();
    if (!(await macNote.isVisible().catch(() => false))) await desk.getByRole('button', {name: /答える|答えを選ぶ|開く/}).first().click();
    await macNote.waitFor();
    assert.equal(await macNote.inputValue(), NOTE);
    await macNote.fill('Mac で書き直した言葉');
    await until('Mac の書きかけが写る', () => answerOf()[0][1] === 'Mac で書き直した言葉');
    await send().tap();
    await phone.locator('#ask-why', {hasText: '書き直されていました'}).waitFor();
    assert.equal(proceeded.length, 0, '見ていない言葉があれば、送らない');
    assert.equal(await note().inputValue(), 'Mac で書き直した言葉');
    await desk.close();
    await note().fill(NOTE);
    await phone.locator('#ask-why').waitFor({state: 'hidden'});
    ok('2 画面: 同じ書きかけが出る。送る直前に違っていたら、送らずに新しいほうを見せる');

    // ---- 切る・閉じる・開き直す・つなぎ直す（J7・J8） ----
    await mine.setOffline(true);
    await phone.locator('#ask-off').waitFor();
    await shot('off');
    await send().tap();
    await phone.getByText('まだ送れていません').first().waitFor();
    await shot('wait');
    for (const b of await phone.locator('#desk button, #desk a').all()) await fits(b);
    await phone.close();
    phone = await newPhone();
    await assert.rejects(phone.goto(gate.currentUrl()), '切れたままでは、画面は出ない（D28）');
    await mine.setOffline(false);
    const open = async () => {
        await phone.goto('about:blank'); // # だけの移動では、読み直しにならない
        await phone.goto(gate.currentUrl());
        await phone.locator('#desk, #turns').first().waitFor({state: 'attached'});
        const list = phone.getByRole('button', {name: '人間の番を見る'});
        if (await list.isVisible().catch(() => false)) await list.tap();
    };
    await open();
    await until('つながったら届く', () => proceeded.length === 1);
    await phone.reload();
    await look();
    await phone.waitForTimeout(1500);
    assert.deepEqual(proceeded, [[5786, 1, [['a', NOTE]]]]);
    const kept = () => phone.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('autopilot:answer:')));
    assert.deepEqual(await kept(), [], '届いたと分かったので、スマホから消えた');
    ok('切る → 送る → 閉じる → 開き直す → つなぐ: 言葉は残り、1 回だけ届いて、届いたら消える');

    // ---- 質問が替わる（D20） ----
    ask(2, BACK);
    await open();
    await openAsk();
    await phone.getByRole('button', {name: /課題の画面に残る/}).tap();
    await note().fill(NOTE);
    ask(3, WORDS);
    await look();
    await phone.locator('#ask-new').waitFor();
    assert.deepEqual([await note().inputValue(), await send().isDisabled()], [NOTE, true]);
    await shot('stale');
    // 届いたのに、返事だけが戻らない（D26）
    await phone.getByRole('button', {name: /出した時刻も付ける/}).tap();
    loseReply = true;
    await send().tap();
    await phone.getByText('まだ送れていません').first().waitFor();
    assert.equal(proceeded.length, 2);
    down = false;
    await look();
    await phone.getByText('答えを受け取りました').or(row(6021)).first().waitFor();
    await phone.waitForTimeout(1000);
    assert.deepEqual([proceeded.length, proceeded[1], await kept()], [2, [5786, 3, [['b', NOTE]]], []]);
    ok('質問が替わったら、前の答えは当てず、言葉は残る。返事だけ戻らなくても 1 回だけ届く');

    // ---- 10 分より前の答え・ほかで答えずみ（D22〜D25・D17） ----
    const late = async round => {
        ask(round, BACK);
        await open();
        await openAsk();
        await phone.getByRole('button', {name: /課題の画面に残る/}).tap();
        await note().fill(NOTE);
        await mine.setOffline(true);
        await send().tap();
        await phone.getByText('まだ送れていません').first().waitFor();
    };
    await late(4);
    await phone.evaluate(() => {
        const key = 'autopilot:answer:5786';
        const d = JSON.parse(localStorage.getItem(key));
        for (const q of Object.keys(d.items)) d.items[q].wrote -= 11 * 60000;
        localStorage.setItem(key, JSON.stringify(d));
    });
    await mine.setOffline(false);
    await open();
    await phone.getByText('送ってよいですか').first().waitFor();
    assert.equal(proceeded.length, 2, '聞くまで送らない');
    await shot('kept-list');
    await phone.locator('[data-testid="phone-kept"]').getByRole('button', {name: '見る'}).tap();
    await phone.getByRole('button', {name: '送る', exact: true}).waitFor();
    await shot('confirm');
    await phone.getByRole('button', {name: 'いいえ'}).tap();
    await look();
    await phone.waitForTimeout(1000);
    assert.equal(proceeded.length, 2, '「いいえ」のあとは、送らず、もう聞かない');
    await send().tap();
    await phone.getByText('答えを受け取りました').waitFor();
    assert.equal(proceeded.length, 3);
    await late(5);
    const entry = store.list().find(q => q.issue === 5786);
    const r5 = await fetch(`http://localhost:${monitor.address().port}/answer`, {
        method: 'POST', headers: {'content-type': 'application/json', 'x-autopilot-token': token},
        body: JSON.stringify({issue: 5786, round: entry.round, id: 'from-mac', proceed: true, answers: [{q: 'q1', key: 'b', note: NOTE, at: entry.answers[0]?.at || 0}]})
    });
    assert.equal(r5.status, 200, await r5.text());
    await mine.setOffline(false);
    await look();
    await phone.getByText('ほかで答えずみです').first().waitFor();
    await shot('elsewhere');
    assert.equal(proceeded.length, 4, 'スマホの答えは送っていない');
    await phone.getByRole('button', {name: '消す'}).tap();
    await row(6021).waitFor();
    assert.deepEqual(await kept(), []);
    ok('11 分たった答えは、送ってよいかを聞く。ほかで答えずみなら、言葉を写せるように残す');

    // ---- つながらない一覧（J9） ----
    down = true;
    await look();
    await phone.getByText('の様子です').waitFor();
    await shot('offlist');
    await pressAgain(() => { down = false; }, phone.getByRole('button', {name: 'もう一度つなぐ'}));
    await phone.getByText('の様子です').waitFor({state: 'detached'});

    // ---- つながりは切れずに、返事だけが来ない（#6202）。中継へ行く通信を、途中で止める ----
    const hang = () => mine.route('**/api/**', () => {});
    const unhang = () => mine.unroute('**/api/**');
    const within = async (sec, what, locator) => {
        const from = Date.now();
        await locator.first().waitFor({timeout: sec * 1000});
        ok(`返事が来ないまま: ${what}（${Math.round((Date.now() - from) / 1000)} 秒）`);
    };
    const band = text => phone.locator('#net', {hasText: text});
    ask(6, BACK);
    await look();
    await row(5786).getByRole('button', {name: '答える'}).waitFor();
    await hang();
    await within(20, '一覧', phone.getByText('の様子です'));
    await band('つながっていません').waitFor();
    await unhang();
    await within(20, '戻すと、一覧は自分でつながる', band('つながっています'));
    await openAsk();
    await phone.getByRole('button', {name: /課題の画面に残る/}).tap();
    await note().fill(NOTE);
    await hang();
    await within(20, '質問', phone.locator('#ask-off', {hasText: 'の様子です'}));
    await band('つながっていません').waitFor();
    await shot('hang-ask');
    await send().tap();
    await phone.getByText('送っています…').waitFor();
    await shot('hang-sending');
    await within(20, '答えを送る', phone.getByText('まだ送れていません'));
    for (const name of ['つなぎ直して送る', 'GitHub で答える']) await phone.locator('#desk').getByText(name, {exact: true}).waitFor();
    assert.equal(proceeded.length, 4);
    await unhang();
    await within(25, '戻すと、読み直さなくても届く', phone.getByText('答えを受け取りました'));
    assert.deepEqual([proceeded.length, await kept()], [5, []]);

    // GitHub が遅いだけなら待つ。受けたあとで返事が止まり、あとから書き終わっても、答えは 1 つ
    const pick = async round => {
        ask(round, BACK);
        await open();
        await openAsk();
        await phone.getByRole('button', {name: /課題の画面に残る/}).tap();
        await send().tap();
    };
    slowMs = 16000; // つながりが止まったと分かるまで（13 秒）より長い
    await pick(7);
    for (let i = 0; i < 14; i++) {
        await phone.waitForTimeout(1000);
        assert.equal(await phone.getByText('まだ送れていません').count(), 0, `早すぎる（${i + 1} 秒）`);
        assert.equal(await phone.getByText('送っています…').isVisible(), true);
    }
    await phone.getByText('答えを受け取りました').waitFor();
    assert.equal(proceeded.length, 6);
    const before = got.filter(x => x === '/answer').length;
    await pick(8);
    await until('daemon が受けた', () => got.filter(x => x === '/answer').length > before && proceeded.length === 6);
    await phone.waitForTimeout(1000);
    await hang();
    await within(20, '受けたあとの返事', phone.getByText('まだ送れていません'));
    assert.equal(proceeded.length, 6, 'まだ書いている途中');
    await unhang();
    await within(40, '遅れて書き終わった答え', phone.getByText('答えを受け取りました'));
    await phone.waitForTimeout(3000);
    assert.deepEqual([proceeded.length, await kept()], [7, []]);
    slowMs = 0;
    ok('GitHub が遅いだけなら待つ。待つのをやめたあとで届いた答えも、1 つだけ');

    // ---- 送ったあと ----
    ask(9, BACK);
    await open();
    await openAsk();
    await phone.getByRole('button', {name: /課題の画面に残る/}).tap();
    await send().tap();
    await phone.getByText('答えを受け取りました').waitFor();
    await phone.getByRole('button', {name: '次の番へ（あと 4 件）'}).waitFor();
    await shot('done');
    ok('質問: 選ぶまで送れない。答えると、次の番へ進める');
    // 切れて、自動の送り直しで届いたあとの数も、一覧へ進んだときの件数と同じ（#6203）
    await phone.getByRole('button', {name: /次の番へ/}).tap();
    ask(10, BACK);
    await look();
    await openAsk();
    await phone.getByRole('button', {name: /課題の画面に残る/}).tap();
    await mine.setOffline(true);
    await send().tap();
    await phone.getByText('まだ送れていません').first().waitFor();
    await mine.setOffline(false);
    await look();
    await phone.getByText('答えを受け取りました').waitFor();
    const next = phone.getByRole('button', {name: '次の番へ（あと 4 件）'});
    await next.waitFor();
    await phone.setViewportSize({width: 320, height: 640});
    await fits(next);
    await shot('done-resent-320');
    await phone.setViewportSize({width: 390, height: 760});
    await next.tap();
    assert.equal(await phone.locator('#title').textContent(), '人間の番 4 件');
    await row(5786).waitFor({state: 'detached'});
    ok('切れて、送り直しで届いたあとの残りの数は、一覧の件数と同じ');

    // ---- 切れたまま確認の画面を開く（#6235）。つながったら、自分でも、押しても、中身が出る ----
    const view = phone.frameLocator('#relviewframe');
    const bar = phone.locator('#relviewoff');
    const frame = phone.locator('#relviewframe');
    let pageReads = 0;
    phone.on('request', r => { if (r.url().endsWith('/api/monitor') && /release-check\/page/.test(r.postData() || '')) pageReads++; });
    for (const [how, cut, mend] of [
        ['電波が無い', () => mine.setOffline(true), () => mine.setOffline(false)],
        ['返事だけが来ない', () => hang(), () => unhang()]
    ]) {
        for (const byHand of [false, true]) {
            await idle();
            await cut();
            await row(6021).getByRole('button', {name: '見る'}).tap();
            await bar.getByText('Mac につながりません。つながると、この画面を出します。').waitFor({timeout: 20000});
            assert.equal(await frame.isVisible(), false, 'ブラウザの「つながらない」絵を見せない');
            for (const b of await bar.locator('button, a').all()) await fits(b);
            if (!byHand) await shot(`lost-look-${how === '電波が無い' ? 'off' : 'hang'}`, false);
            pageReads = 0;
            if (byHand) await pressAgain(mend, bar.getByRole('button', {name: 'もう一度つなぐ'}));
            else await mend();
            const from = Date.now();
            await view.getByText('授業の一覧が出る').first().waitFor({timeout: 25000});
            await bar.waitFor({state: 'hidden'});
            assert.equal(pageReads, 1, '読み直しは 1 回');
            ok(`切れたまま開いた確認の画面（${how}・${byHand ? '押す' : '自動'}）: 中身が出る（${Math.round((Date.now() - from) / 1000)} 秒）`);
            await phone.locator('#relviewback').tap();
            await row(6021).waitFor();
        }
    }
    // 板は読めるのに、中身だけが読めない: 1 回でやめて、［もう一度読む］を出す
    await mine.route('**/api/monitor', r => (/release-check\/page/.test(r.request().postData() || '') ? r.abort() : r.fallback()));
    pageReads = 0;
    await row(6021).getByRole('button', {name: '見る'}).tap();
    await bar.getByText('確認の画面を読めませんでした。').waitFor({timeout: 25000});
    for (let i = 0; i < 3; i++) { // 10 秒ごとの読み直しを待たずに、板を読ませる
        await look();
        await phone.waitForTimeout(700);
    }
    assert.equal(pageReads, 2, '続けて失敗したら、頼み続けない');
    await phone.setViewportSize({width: 320, height: 640});
    for (const b of await bar.locator('button, a').all()) await fits(b);
    await shot('lost-look-failed-320', false);
    await phone.setViewportSize({width: 390, height: 760});
    await mine.unroute('**/api/monitor');
    await bar.getByRole('button', {name: 'もう一度読む'}).tap();
    await view.getByText('授業の一覧が出る').first().waitFor();
    await phone.locator('#relviewback').tap();
    await row(6021).waitFor();
    ok('読み直しも失敗したら、頼み続けず、［もう一度読む］で出せる');
    // 絵だけが、途中で切れて読めなかった: つながると、画面を作り直さずに、絵が入る
    const noShots = r => (/release-check\/shot/.test(r.request().postData() || '') ? r.abort() : r.fallback());
    await mine.route('**/api/monitor', noShots);
    await row(6021).getByRole('button', {name: '見る'}).tap();
    await view.getByTestId('release-page-shot').locator('img').first().waitFor({state: 'attached'});
    await phone.waitForTimeout(500);
    await mine.unroute('**/api/monitor');
    await view.locator('body').evaluate(() => { window.same = true; });
    await look();
    await phone.waitForTimeout(1500);
    assert.deepEqual(await view.locator('body').evaluate(() => [window.same, [...document.querySelectorAll('[data-testid="release-page-shot"] img')].map(i => i.naturalWidth)]), [true, [1280, 1280]]);
    await phone.locator('#relviewback').tap();
    await row(6021).waitFor();
    ok('途中で切れて欠けた絵も、つながると入る。画面は作り直さない');

    // ---- 画面を確かめる ----
    await row(6021).getByRole('button', {name: '見る'}).tap();
    const inner = async () => (await phone.locator('#relviewframe').elementHandle()).contentFrame();
    await view.getByText('授業の一覧が出る').first().waitFor();
    const pics = view.getByTestId('release-page-shot').locator('img');
    await pics.first().waitFor();
    await (await inner()).waitForFunction(() => { const l = [...document.querySelectorAll('[data-testid="release-page-shot"] img')]; return l.length === 2 && l.every(i => i.naturalWidth === 1280); });
    await tall(view.locator('body'), '確認の画面');
    await tall(phone.locator('body'), '確認の画面の枠の外（上の帯）');
    // 16px より小さい欄を押すと、iPhone が画面を拡大する（選ぶ欄も同じ）
    assert.deepEqual(await (await inner()).evaluate(() => ['textarea', 'input', 'select'].map(t => {
        const e = document.body.appendChild(document.createElement(t));
        const size = getComputedStyle(e).fontSize;
        e.remove();
        return size;
    })), ['16px', '16px', '16px'], '枠の中の、書く欄と選ぶ欄の文字');
    await shot('look', false);
    const reach = await (await inner()).evaluate(async () => ({
        origin: self.origin,
        keys: await new Promise(done => { try { const r = indexedDB.open('autopilot-phone'); r.onsuccess = () => done('open'); r.onerror = () => done('no'); } catch { done('no'); } }),
        net: await fetch('/api/nonce').then(() => 'through', () => 'no'),
        top: (() => { try { return window.parent.document.title; } catch { return 'no'; } })()
    }));
    assert.deepEqual(reach, {origin: 'null', keys: 'no', net: 'no', top: 'no'});
    ok('確認の画面: 2 枚の絵が出る。枠の中からは、鍵・通信・外側のページに届かない');

    const second = view.getByTestId('release-page-shot').nth(1);
    await second.scrollIntoViewIfNeeded();
    const small = (await second.locator('img').boundingBox()).width;
    await second.tap();
    await view.getByTestId('release-page-viewer-zoom').tap();
    const big = (await view.getByTestId('release-page-viewer').locator('img').boundingBox()).width;
    assert.ok(big > small * 2, `大きくなる: ${small} → ${big}`);
    await tall(view.getByTestId('release-page-viewer'), '大きく出した絵');
    await shot('look-big', false);
    await view.getByTestId('release-page-viewer-close').tap();
    ok('絵は、押すと大きく出て、さらに大きくできる');

    for (const b of await view.getByRole('button', {name: 'よい', exact: false}).all()) if (/よい/.test(await b.textContent()) && await b.isVisible()) await b.tap();
    await view.getByText('書きかけを保存しました').waitFor();
    assert.equal(draftOf(state, 6021).results.R1.verdict, 'ok');
    await view.getByRole('button', {name: /答えを送る/}).first().scrollIntoViewIfNeeded();
    await shot('look-send', false);
    // 中身が出たあとで切れて戻っても、作り直さない（#6235）。書いた言葉・フォーカスが残る
    const typed = view.locator('textarea:visible').first();
    await typed.fill('切れる前に書いた言葉');
    await typed.evaluate(e => { e.focus(); window.same = true; });
    await mine.setOffline(true);
    await bar.getByText('つながっていません').waitFor({timeout: 20000});
    assert.equal(await frame.isVisible(), true);
    await mine.setOffline(false);
    await bar.waitFor({state: 'hidden', timeout: 20000});
    await phone.waitForTimeout(1500);
    assert.deepEqual(await typed.evaluate(e => [e.value, document.activeElement === e, window.same]), ['切れる前に書いた言葉', true, true]);
    await typed.fill('');
    ok('出ている確認の画面は、切れて戻っても作り直さない。書いた言葉とフォーカスが残る');
    // 返事が来ないまま送る（#6202）。帯の下に出て、戻すと自分で届く
    await hang();
    await within(20, '確認の画面', bar.getByText('の様子です'));
    await view.getByRole('button', {name: /答えを送る/}).first().tap();
    await within(20, '確認の答えを送る', bar.getByText('まだ送れていません'));
    for (const b of await bar.locator('button, a').all()) await fits(b);
    await shot('hang-look', false);
    await phone.setViewportSize({width: 320, height: 640});
    await shot('hang-look-320', false);
    await phone.setViewportSize({width: 390, height: 760});
    await unhang();
    await view.getByText('AI が答えを読んでいます').first().waitFor();
    assert.deepEqual(got.filter(x => typeof x === 'object').map(x => [x.issue, x.round, x.seen.results.R1.verdict, x.seen.results.R2.verdict]), [[6021, 5, 'ok', 'ok']]);
    await phone.locator('#relviewback').tap();
    await row(6021).waitFor({state: 'detached'});
    assert.equal(await phone.locator('#title').textContent(), '人間の番 3 件');
    ok('観点に答えて送ると届き、番から消える');

    // ---- 認める ----
    await row(6026).getByRole('button', {name: '見る'}).tap();
    await view.getByRole('link', {name: 'GitHub を開く'}).waitFor();
    await view.getByRole('button', {name: 'まだ出さない'}).tap();
    await view.getByRole('button', {name: 'AI に伝える'}).waitFor();
    await tall(view.locator('body'), '認める');
    await shot('approve', false);
    await phone.locator('#relviewback').tap();
    await row(6026).waitFor();
    ok('確認の画面・大きく出した絵・認めるの、押すものの高さは 44px 以上');

    // ---- 幅 320・つながらない ----
    await phone.setViewportSize({width: 320, height: 640});
    await shot('list-320');
    const three = {phase: 'implement', round: 99, questions: [WORDS, {...WORDS, id: 'q2', text: '時刻の書き方は、どちらがよいですか（見本）'}, {id: 'q3', text: 'ほかに気になることを書いてください（見本）', options: []}]};
    store.take(5786);
    store.setQuestions(5786, three);
    Object.assign(state.board.items.find(x => x.issue === 5786), {hitl: true, status: 'Blocked'});
    await look();
    await openAsk();
    await left('あと 3 つの質問に答えると、送れます');
    await shot('ask-three-320');
    await phone.getByRole('button', {name: '出した時刻も付ける'}).nth(1).tap();
    await left('あと 2 つの質問に答えると、送れます');
    await phone.setViewportSize({width: 390, height: 760});
    await shot('ask-three');
    await phone.setViewportSize({width: 320, height: 640});
    await phone.getByRole('button', {name: '出した時刻も付ける'}).first().tap();
    await left('あと 1 つの質問に答えると、送れます');
    await phone.getByLabel('答え', {exact: true}).fill('ありません');
    await left('');
    await fits(send());
    await phone.getByRole('button', {name: 'あとで'}).tap();
    ok('質問 3 つ: 選ぶ・書くたびに残りの数が減り、そろうと消えて押せる。幅 320 でもはみ出さない');
    // iPhone で開いたまま、Mac で答える（#6237）。数とボタンは、iPhone に出ている答えのとおりに変わる
    store.take(5786);
    await phone.evaluate(() => localStorage.removeItem('autopilot:answer:5786')); // 前の回の言葉を引き継がせない（D20）
    store.setQuestions(5786, {...three, round: 100});
    await look();
    await openAsk();
    await left('あと 3 つの質問に答えると、送れます');
    const macSaves = async (...answers) => {
        const r = await fetch(`http://localhost:${monitor.address().port}/answer`, {
            method: 'POST', headers: {'content-type': 'application/json', 'x-autopilot-token': token},
            body: JSON.stringify({issue: 5786, round: 100, proceed: false, answers: answers.map(([q, key, note]) => ({q, key, note, age: 0}))})
        });
        assert.equal(r.status, 200, await r.text());
        await look();
    };
    const count = async n => {
        await phone.locator('#ask-left', {hasText: `あと ${n} つ`}).waitFor();
        await left(`あと ${n} つの質問に答えると、送れます`);
    };
    await macSaves(['q1', 'a', null]);
    await count(2);
    await macSaves(['q3', null, 'Mac で書いた言葉']);
    await count(1);
    await macSaves(['q3', null, null]);
    await count(2);
    await macSaves(['q2', 'b', null], ['q3', null, 'Mac で書いた言葉']);
    await phone.locator('#ask-left').waitFor({state: 'hidden'});
    await left('');
    assert.equal(await phone.getByLabel('答え', {exact: true}).inputValue(), 'Mac で書いた言葉');
    await fits(send());
    await shot('ask-from-mac-320');
    const sentBefore = proceeded.length;
    await send().tap();
    await phone.getByText('答えを受け取りました').waitFor();
    await look();
    await phone.waitForTimeout(1000);
    assert.deepEqual(proceeded.slice(sentBefore), [[5786, 100, [['a', null], ['b', null], [null, 'Mac で書いた言葉']]]]);
    await phone.getByRole('button', {name: /次の番へ|番の一覧へ/}).tap();
    ok('Mac で答えると、開いたままの iPhone の残りの数も変わり、そろうとそのまま送れて 1 回だけ届く');
    store.take(5786);
    Object.assign(state.board.items.find(x => x.issue === 5786), {hitl: false, status: 'In Progress'});
    await look();
    await row(5786).waitFor({state: 'detached'});
    const uncut = async () => {
        const words = await row(6031).locator('small').first().evaluate(x => ({text: x.textContent, cut: x.scrollHeight > x.clientHeight}));
        assert.ok(!words.cut && /🙋 を外すと始まります$/.test(words.text), `次にすることが切れない: ${JSON.stringify(words)}`);
    };
    await uncut();
    await phone.setViewportSize({width: 390, height: 760});
    Object.assign(state.board.items.find(x => x.issue === 6031), {status: 'In Progress', aiStatus: 'Decomposing'}); // いちばん長い理由
    await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await row(6031).getByText('分解案をコメントに書いた').waitFor();
    await uncut();

    // ---- 番の全部の種類（#6296）。同じ板の Mac のタブ・作業机と、件数と並びを比べる ----
    const kinds = require('../autopilot/test/helpers/turn-kinds');
    process.env.AUTOPILOT_STATE_DIR = env.AUTOPILOT_STATE_DIR; // 設計の記録の置き場
    const startDaemon = async daemonState => {
        if (daemon) daemon.close();
        daemon = src('daemon').startHttp({port: 0, host: '127.0.0.1', now: Date.now, concurrency: 1, httpToken: DAEMON_TOKEN, repo: 'o/r', repoRoot: path.join(home, 'empty'), settings: {}}, daemonState, () => {});
        if (!daemon.listening) await new Promise(done => daemon.once('listening', done));
    };
    const start = async parts => { await startDaemon(kinds.daemonState(parts, Date.now())); await look(); };
    const turnsText = () => phone.locator('[data-testid="phone-turn"]').evaluateAll(l => l.map(x => x.textContent));
    await start(kinds.allKinds(Date.now()));
    await phone.getByText('設計の番が来ています').first().waitFor();
    const macDesk = await plain.newPage({viewport: {width: 1280, height: 1000}});
    macDesk.on('pageerror', e => errors.push(`monitor: ${e.message}`));
    await macDesk.goto(`http://localhost:${monitor.address().port}/`);
    await macDesk.getByText('話 t-host').first().waitFor();
    const total = Number((await phone.locator('#title').textContent()).match(/^人間の番 (\d+) 件$/)[1]);
    assert.equal((await macDesk.title()).match(/^\((\d+)\) 人間の番/)[1], String(total), 'Mac のタブと同じ件数');
    assert.equal((await turnsText()).length, total);
    await macDesk.screenshot({path: path.join(out, 'kinds-mac.png'), fullPage: true});
    await macDesk.close();
    const words6296 = (await turnsText()).join('\n');
    for (const w of ['話したことについて、AI が聞いています', 'ホストの Claude に渡す文があります', '設計が止まっています', '画面を見る', 'ホストに渡すものがあります']) assert.ok(words6296.includes(w), w);
    assert.ok(!words6296.includes(kinds.SECRET), '話・設計・用意できたものの中身は出さない');
    for (const width of [390, 320]) {
        await phone.setViewportSize({width, height: 760});
        await shot(width === 390 ? 'kinds' : 'kinds-320');
        for (const b of await phone.locator('#desk button, #desk a').all()) await fits(b);
    }
    await phone.setViewportSize({width: 390, height: 760});
    for (const [name, parts] of [['話だけ', {talks: Object.values(kinds.talkKinds(Date.now()))}], ['設計だけ', kinds.designKinds()], ['定期タスクの最後だけ', {items: [kinds.taskItem(41), kinds.taskItem(42)], facts: kinds.lastFacts()}]]) {
        const before = (await turnsText()).length;
        await start(parts);
        for (let i = 0; i < 100 && (await turnsText()).length === before; i++) await phone.waitForTimeout(100);
        assert.ok((await turnsText()).length > 0, name);
        assert.equal(await phone.getByText('人間がすることはありません').count(), 0, name);
    }
    await designScenes({
        mine, plain, ok, shot, fits, tall, row, look, startDaemon, errors, seen: got, token, phone: () => phone, gateUrl: () => gate.currentUrl().split('#')[0],
        monitorUrl: () => `http://localhost:${monitor.address().port}`, loseReply: p => { loseReply = p; }, up: () => { down = false; },
        reopen: async () => { phone = await newPhone(); await phone.goto(`https://${NAME}:${GATE}/`); }
    });
    await talkScenes({
        ok, shot, tall, look, startDaemon, errors, token, home, phone: () => phone, monitorUrl: () => `http://localhost:${monitor.address().port}`,
        loseReply: p => { loseReply = p; }, setDown: x => { down = x; }, onMake: f => { onMake = f; },
        reopen: async () => { phone = await newPhone(); await phone.goto(`https://${NAME}:${GATE}/`); }
    });
    daemon.close();
    daemon = null;
    await look();
    await row(6031).waitFor();
    ok(`番の全部の種類: Mac のタブと同じ ${total} 件。話・設計・定期タスクの最後だけでも「することはありません」と言わない。幅 390・320 ではみ出さず、押すものは 44px 以上`);
    down = true;
    await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await phone.getByText('の様子です').waitFor();
    await phone.getByRole('link', {name: 'GitHub で答える'}).waitFor();
    await pressAgain(() => { down = false; }, phone.getByRole('button', {name: 'もう一度つなぐ'}));
    await phone.getByText('の様子です').waitFor({state: 'detached'});
    await mac.getByRole('button', {name: /を忘れさせる/}).click();
    await mac.getByText('忘れさせました').waitFor();
    await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    // 1 台も無くなると入口が閉じる。見えている画面は、次につながるまで消せない（D30）。開き直すと、もう出ない
    await phone.getByText('の様子です').waitFor();
    await assert.rejects(phone.reload(), '忘れさせたあとは、開き直せない');
    ok('幅 320 でもはみ出さない。つながらないときは、いつの様子かを出す。忘れさせたあとは開き直せない');
    assert.deepEqual([...new Set(got.filter(x => typeof x === 'string'))].sort(), ['/answer', '/away', '/design/answer', '/design/draft', '/release-check/draft', '/release-check/review', '/talks', ...['answer', 'choose', 'draft', 'make', 'mark', 'pick', 'split', 'stop'].map(x => `/talks/${x}`)]);
    assert.deepEqual(errors, []);
    console.log(`撮った画面: ${out}`);
} catch (e) {
    for (const b of browsers) for (const c of b.contexts()) for (const [i, p] of c.pages().entries()) await p.screenshot({path: path.join(out, `failed-${browsers.indexOf(b)}-${i}.png`)}).catch(() => {});
    throw e;
} finally {
    for (const b of browsers) await b.close();
    await gate.stop();
    monitor.closeAllConnections();
    monitor.close();
    fs.rmSync(home, {recursive: true, force: true});
}
