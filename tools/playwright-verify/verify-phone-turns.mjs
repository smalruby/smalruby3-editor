// iPhone の、人間の番の一覧・質問・画面を確かめる（#6127）を、中継を通した形で終わりまで通す。
//   node tools/playwright-verify/verify-phone-turns.mjs [撮った画面を置くフォルダ]
// 中継は本物。モニターは、本物の守り（http-guard.js）と、本物の答えの受け口・確認の画面・書きかけの部品で組み立てる（GitHub だけを差しかえる）。
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import {createRequire} from 'node:module';
import os from 'node:os';
import path from 'node:path';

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
const shots = src('release-shots-io');
const rc = src('release-check');

const NAME = 'example-mac.local';
const [ADMIN, GATE] = [18792, 18793];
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
const item = (issue, title, o = {}) => ({
    issue, title, url: `${REPO}/issues/${issue}`, status: 'Blocked', hitl: true, labels: [], prs: [], ...o
});
const epic = (issue, title, pr, o = {}) => item(issue, title, {
    kind: 'EPIC', status: 'In Progress', aiStatus: 'Release Check', labels: ['🧭 tracking'], subIssues: {total: 3, completed: 3}, releasePageUrl: 'https://claude.ai/artifact/x',
    prs: [{number: pr, state: 'OPEN', head: 'abcdef1234567890', url: `${REPO}/pull/${pr}`}], ...o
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

const token = crypto.randomBytes(16).toString('hex');
const got = []; // モニターに届いた書きこみ
let down = false;
const ctx = {
    cfg: {repo: 'smalruby/smalruby3-editor', repoRoot}, state, log: () => {}, now: Date.now, env,
    deps: {
        readToken: async () => 't', listIssueComments: async () => comments,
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
    if (url.pathname === '/') { send(200, `<meta name="autopilot-token" content="${token}">`, 'text/html'); return; }
    if (url.pathname === '/board') {
        const questions = store.list();
        const asked = questions.filter(q => q.status === 'open').map(q => q.issue);
        send(200, {...state.board, monitorQuestions: questions, running: [], aside: [], humanWait: humanWaitRows(state.board.items, {running: [], questionIssues: asked}), desk: {learn: null, tasks: {issues: []}, blocked: []}});
        return;
    }
    if (handleAnswerHttp(req, res, url, {store, onProceed: async n => { Object.assign(state.board.items.find(x => x.issue === n), {hitl: false, status: 'In Progress'}); return {status: 200, body: {released: true}}; }})) return;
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
    const phone = await mine.newPage();
    phone.setDefaultTimeout(10000);
    const errors = [];
    phone.on('pageerror', e => errors.push(e.message));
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
    await shot('ask');
    await phone.getByLabel('ひとこと（任意）').fill('残るほうが、次に書き直しやすい');
    assert.equal(await go.isDisabled(), true);
    await phone.getByRole('button', {name: 'あとで'}).tap();
    await row(5786).getByRole('button', {name: '答える'}).tap();
    assert.equal(await phone.getByLabel('ひとこと（任意）').inputValue(), '残るほうが、次に書き直しやすい');
    await phone.getByRole('button', {name: '課題の画面に残る（AI のおすすめ）'}).tap();
    for (const b of await phone.locator('#desk button').all()) await fits(b);
    await shot('ask-picked');
    down = true;
    await go.tap();
    await phone.getByText('届いたか分かりません').waitFor();
    assert.equal(await phone.getByLabel('ひとこと（任意）').inputValue(), '残るほうが、次に書き直しやすい');
    down = false;
    await go.tap();
    await phone.getByText('答えを受け取りました').waitFor();
    await phone.getByRole('button', {name: '次の番へ（あと 4 件）'}).waitFor();
    await shot('done');
    assert.deepEqual(store.get(5786).records.map(r => [r.key, r.note]), [['a', '残るほうが、次に書き直しやすい']]);
    ok('質問: 選ぶまで送れない。つながらなくても言葉は残り、押し直すと届く');

    // ---- 画面を確かめる ----
    await phone.getByRole('button', {name: /次の番へ/}).tap();
    await row(6021).getByRole('button', {name: '見る'}).tap();
    const view = phone.frameLocator('#relviewframe');
    const inner = async () => (await phone.locator('#relviewframe').elementHandle()).contentFrame();
    await view.getByText('授業の一覧が出る').first().waitFor();
    const pics = view.getByTestId('release-page-shot').locator('img');
    await pics.first().waitFor();
    await (await inner()).waitForFunction(() => { const l = [...document.querySelectorAll('[data-testid="release-page-shot"] img')]; return l.length === 2 && l.every(i => i.naturalWidth === 1280); });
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
    await shot('look-big', false);
    await view.getByTestId('release-page-viewer-close').tap();
    ok('絵は、押すと大きく出て、さらに大きくできる');

    for (const b of await view.getByRole('button', {name: 'よい', exact: false}).all()) if (/よい/.test(await b.textContent()) && await b.isVisible()) await b.tap();
    await view.getByText('書きかけを保存しました').waitFor();
    assert.equal(draftOf(state, 6021).results.R1.verdict, 'ok');
    await view.getByRole('button', {name: /答えを送る/}).first().scrollIntoViewIfNeeded();
    await shot('look-send', false);
    await view.getByRole('button', {name: /答えを送る/}).first().tap();
    await view.getByText('AI が答えを読んでいます').first().waitFor();
    assert.deepEqual(got.filter(x => typeof x === 'object').map(x => [x.issue, x.round, x.seen.results.R1.verdict, x.seen.results.R2.verdict]), [[6021, 5, 'ok', 'ok']]);
    await phone.locator('#relviewback').tap();
    await row(6021).waitFor({state: 'detached'});
    assert.equal(await phone.locator('#title').textContent(), '人間の番 3 件');
    ok('観点に答えて送ると届き、番から消える');

    // ---- 幅 320・つながらない ----
    await phone.setViewportSize({width: 320, height: 640});
    await shot('list-320');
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
    down = true;
    await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await phone.getByText('Mac のモニターにつながりません').waitFor();
    await phone.getByRole('link', {name: 'GitHub で答える'}).waitFor();
    down = false;
    await phone.getByRole('button', {name: 'もう一度つなぐ'}).tap();
    await phone.getByText('Mac のモニターにつながりません').waitFor({state: 'detached'});
    await mac.getByRole('button', {name: /を忘れさせる/}).click();
    await mac.getByText('忘れさせました').waitFor();
    await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await phone.getByText('入口が閉じています').waitFor();
    assert.equal(await phone.locator('#desk').isVisible(), false, '忘れさせたあと、番を見せない');
    ok('幅 320 でもはみ出さない。つながらない・忘れさせたときは、そう出る');
    assert.deepEqual([...new Set(got.filter(x => typeof x === 'string'))].sort(), ['/answer', '/away', '/release-check/draft', '/release-check/review']);
    assert.deepEqual(errors, []);
    console.log(`撮った画面: ${out}`);
} finally {
    for (const b of browsers) await b.close();
    await gate.stop();
    monitor.closeAllConnections();
    monitor.close();
    fs.rmSync(home, {recursive: true, force: true});
}
