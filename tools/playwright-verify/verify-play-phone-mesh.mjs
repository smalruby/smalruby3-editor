// QR コードで開いたスマホ（`/play/`）が、作った生徒の端末とメッシュで自動でつながる流れ（docs/play/README.md の
// 「作った生徒の端末とつながる」）を、stg のクラスと本物の stg のメッシュで確かめる。リリース確認でも使う。
//   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-play-phone-mesh.mjs
//   chat     生徒がまだ → もう一度つなぐ → 3 台（QR・合言葉）→ 両方向のチャット → やめる。クラスのグループと混ざらない・送った中身に参加コードと席番号が無い
//   polling  学校の通信が WebSocket を止めるとき（ポーリング）のチャットと、やめたとき
//   lost     短い切れ・画面を消した・スマホだけが切れた・通信が全部止まった・WebSocket だけ止まった・QR コードが使えなくなったあとのつなぎ直し
//   reissue  生徒が QR コードを出し直したあと、前の QR コードのスマホに新しい QR コードを読むよう出る → 読むとつながる・矢印のある作品でも重ならない
//   gone     生徒の端末が急に消えてから、スマホに出るまでの時間（長くて 5 分）。ONLY=gone のときだけ流す
// 1 場面 1 分ほど。`ONLY=chat` で 1 つだけ。並べて流すときは、別々に `ONLY=` を付けて 2 本まで（開く画面を 5 枚までにする）。
// チャットの作品は、レッスン「チャットを作ろう」と同じ形（変数を変えて送り、受け取ったらセンサーの値を言う・一覧に足す）を、ここで作る。
// 見本の作品で確かめるときは SB3=<ファイル>（公開のリポジトリに置かない）。このときは画像を残すだけで、文が届いたかは目で見る。
// 前提: .env に DEV_BYPASS_TOKEN（ログに出さない）。DOCS_SHOTS=1 で docs/play/screenshots/ の 011x を撮り直す。
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { api, BASE, runScenes, tid, WAIT } from './classroom-lesson-kit.mjs';
import {
    closeWindow, connect, connectClass, frameText, issueShare, mesh, newContext, openEditor, openStudent, openWindow,
    placeOf, shoot, sleep, until,
} from './play-mesh-kit.mjs';

const repo = (path) => new URL(`../../${path}`, import.meta.url);
const JSZip = createRequire(repo('packages/scratch-gui/package.json'))('jszip');
const STATE = tid('play-mesh-state');
const AGAIN = tid('play-mesh-connect');
const NEW_CODE = '作った人の新しい QR コードを読んでください';

const makeChat = async (hasArrows = false) => {
    if (process.env.SB3 && !hasArrows) return readFileSync(process.env.SB3);
    const zip = await JSZip.loadAsync(readFileSync(repo('packages/scratch-vm/test/fixtures/default.sb3')));
    const project = JSON.parse(await zip.file('project.json').async('string'));
    const stage = project.targets.find((target) => target.isStage);
    const sprite = project.targets.find((target) => !target.isStage);
    stage.variables = { text: ['メッセージ', ''] };
    stage.lists = { all: ['一覧', []] };
    stage.broadcasts = { sent: 'メッセージ' };
    const block = (opcode, parent, next, inputs = {}, fields = {}) => ({
        opcode, parent, next, inputs, fields, shadow: false, topLevel: parent === null, x: 0, y: 0,
    });
    const sensor = (id, parent) => ({
        [id]: block('meshV2_getSensorValue', parent, null, { NAME: [1, `${id}-menu`] }),
        [`${id}-menu`]: { ...block('meshV2_menu_variableNames', id, null, {}, { variableNames: ['メッセージ', null] }), shadow: true },
    });
    sprite.blocks = {
        flag: block('event_whenflagclicked', null, 'clear'),
        clear: block('data_deletealloflist', 'flag', 'ask', {}, { LIST: ['一覧', 'all'] }),
        ask: block('sensing_askandwait', 'clear', 'loop', { QUESTION: [1, [10, 'なにを おくる?']] }),
        loop: block('control_forever', 'ask', null, { SUBSTACK: [2, 'set'] }),
        set: block('data_setvariableto', 'loop', 'send', { VALUE: [3, 'answer', [10, '']] }, { VARIABLE: ['メッセージ', 'text'] }),
        answer: block('sensing_answer', 'set', null),
        send: block('event_broadcast', 'set', 'again', { BROADCAST_INPUT: [1, [11, 'メッセージ', 'sent']] }),
        again: block('sensing_askandwait', 'send', null, { QUESTION: [1, [10, 'なにを おくる?']] }),
        receive: block('event_whenbroadcastreceived', null, 'add', {}, { BROADCAST_OPTION: ['メッセージ', 'sent'] }),
        add: block('data_addtolist', 'receive', 'say', { ITEM: [3, 'value1', [10, '']] }, { LIST: ['一覧', 'all'] }),
        ...sensor('value1', 'add'),
        say: block('looks_say', 'add', null, { MESSAGE: [3, 'value2', [10, '']] }),
        ...sensor('value2', 'say'),
    };
    if (hasArrows) {
        for (const key of ['up arrow', 'left arrow', 'right arrow', 'down arrow']) {
            sprite.blocks[key] = block('event_whenkeypressed', null, null, {}, { KEY_OPTION: [key, null] });
        }
    }
    project.extensions = ['meshV2'];
    project.monitors = [{
        id: 'all', mode: 'list', opcode: 'data_listcontents', params: { LIST: '一覧' }, spriteName: null, value: [],
        width: 150, height: 200, x: 5, y: 5, visible: true,
    }];
    zip.file('project.json', JSON.stringify(project));
    return zip.generateAsync({ type: 'nodebuffer' });
};
const chat = [...(await makeChat())];
const arrows = await makeChat(true);

/** チャットの作品を開いた生徒。QR コードを出し終えている。 */
const openMaker = async (t, query) => {
    await t.page.close();
    const student = await openStudent(t, 7, query);
    await student.page.evaluate((bytes) => window.smalruby.vm.loadProject(new Uint8Array(bytes).buffer), chat);
    await openWindow(student.page);
    return { ...student, share: await issueShare(student.page) };
};
const playHere = async (page) => {
    await closeWindow(page);
    await page.evaluate(() => window.smalruby.vm.greenFlag());
};
const makerSay = async (page, text) => {
    const input = page.locator('[class*="question_question-input"] input');
    await input.fill(text);
    await input.press('Enter');
};
const makerList = (page) => page.evaluate(() => window.smalruby.stage.lookupVariableByNameAndType('一覧', 'list').value.join(' '));

/** スマホ。`line.blocked` を `all`・`socket` にすると、メッシュの通信を止める。`sent` は、送った・受け取った中身。`project` があれば、作品だけを差しかえる。 */
const openPhone = async (t, { code, id, project, query = '' } = {}) => {
    const context = await newContext(t, { viewport: { width: 667, height: 320 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    page.setDefaultTimeout(WAIT);
    const line = { blocked: null, sockets: [], answer: null };
    const sent = [];
    page.on('pageerror', (error) => t.check('スマホの画面のエラーが無い', false, error.message));
    page.on('request', (request) => sent.push(request.url(), request.postData() || ''));
    await page.routeWebSocket(/./, (socket) => {
        if (!new URL(socket.url()).hostname.startsWith('stg.')) {
            t.check('スマホは stg のメッシュだけにつなぐ', false, new URL(socket.url()).hostname);
            return socket.close();
        }
        if (line.blocked) return socket.close();
        sent.push(socket.url());
        const server = socket.connectToServer();
        socket.onMessage((message) => (sent.push(String(message)), server.send(message)));
        server.onMessage((message) => (sent.push(String(message)), socket.send(message)));
        line.sockets.push(socket);
        return null;
    });
    await page.route('**/graphql', async (route) => {
        if (!new URL(route.request().url()).hostname.startsWith('stg.')) {
            t.check('スマホは stg のメッシュだけにつなぐ', false, new URL(route.request().url()).hostname);
            return route.abort();
        }
        if (line.blocked === 'all') return route.abort();
        const made = line.answer && line.answer(route.request().postDataJSON());
        if (made) return route.fulfill({ json: made });
        const response = await route.fetch().catch(() => null);
        if (!response) return route.abort().catch(() => {});
        sent.push(await response.text());
        return route.fulfill({ response }).catch(() => {});
    });
    line.cut = () => line.sockets.splice(0).forEach((socket) => socket.close());
    if (project) {
        const url = `${new URL(BASE).origin}/swapped.sb3`;
        await page.route(url, (route) => route.fulfill({ body: project }));
        await page.route(/\/play\/(code\/)?start$/, async (route) => {
            if (route.request().method() !== 'POST') return route.fallback();
            const response = await route.fetch();
            return route.fulfill({ response, json: { ...(await response.json()), projectUrl: url } });
        });
    }
    await page.goto(`${BASE}play/${query}${code ? '' : `#${id}`}`);
    if (code) {
        await page.fill(tid('play-code-input'), code);
        await page.click(tid('play-code-open'));
    }
    await page.waitForSelector(tid('play-start'));
    return { context, line, page, sent };
};
const startPhone = async ({ page }) => {
    const from = Date.now();
    await page.click(tid('play-start'));
    await page.waitForSelector(tid('play-restart'));
    return Date.now() - from;
};
const stateOf = ({ page }) => page.locator(STATE).innerText();
const shows = (phone, text, ms) => until(async () => (await stateOf(phone)) === text, ms);
const phoneSay = async ({ page }, text) => {
    await page.click(tid('play-answer-open'));
    await page.fill(tid('play-answer-input'), text);
    await page.click(tid('play-answer-submit'));
};
const phoneHas = ({ page }, text, ms) => until(async () => (await page.locator('main').innerText()).includes(text), ms);
const rowsOf = ({ page }) => page.locator('[class*="monitor_list-row"]').count();
const buttonsOf = ({ page }) => page.locator('button:visible, a:visible').evaluateAll((all) => all.map((e) => e.textContent.trim()).join(' / '));

/** 両方向に文が届く。 */
const checkTalk = async (t, maker, phone, what, ms = 15000) => {
    const [fromMaker, fromPhone] = [`せいと${what}`, `スマホ${what}`];
    await makerSay(maker, fromMaker);
    t.check(`B7 ${what}: 生徒の文が、スマホの一覧に出る`, await phoneHas(phone, fromMaker, ms));
    await phoneSay(phone, fromPhone);
    t.check(`B7 ${what}: スマホの文が、生徒の一覧に出る`, await until(async () => (await makerList(maker)).includes(fromPhone), ms), await makerList(maker));
};

const SCENES = {
    chat: async (t) => {
        const is = (what, actual, expected) => t.check(what, actual === expected, `${actual}`);
        const { page, joinCode, share } = await openMaker(t);
        // 同じクラスのドメインで、ふつうのグループを作った友だち
        const friend = await openEditor(await newContext(t));
        await mesh(friend, (m, d) => m.setDomain(d), joinCode);
        const friendGroup = await connectClass(friend);

        const phone = await openPhone(t, { id: share.shareId });
        is('はじめる前に、メッシュの知らせは出ない', await phone.page.locator(tid('play-notices')).count(), 0);
        await startPhone(phone);
        t.check('D2 生徒がまだなら、頼むことが出る', (await stateOf(phone)).startsWith('作った人の画面で［スマホとメッシュでつなぐ］'), await stateOf(phone));
        is('B5 ボタンは［もう一度つなぐ］が 1 つだけ', await buttonsOf(phone), 'なにを おくる? — おして こたえる / もう一度つなぐ / ⚑ 最初から');
        await shoot(phone.page, '0111-mesh-not-yet-667x320.png');
        if (!process.env.SB3) {
            // つないでいないあいだ、センサーの値は空。送って受け取ったことは、一覧の行が増えることで見る
            await phoneSay(phone, 'ひとり');
            t.check('B5 つながないまま、作品が動く', await until(async () => (await rowsOf(phone)) === 1), await rowsOf(phone));
        }

        await connect(page);
        await phone.page.click(AGAIN);
        t.check('D2 生徒がつないだあと、［もう一度つなぐ］でつながる', await shows(phone, 'つながりました'), await stateOf(phone));
        is('つながっているあいだ、ボタンは出ない', await phone.page.locator(AGAIN).count(), 0);
        const second = await openPhone(t, { code: share.code });
        const took = await startPhone(second);
        is('B1 B2 合言葉で開いても、［はじめる］だけでつながっている', await stateOf(second), 'つながりました');
        console.log(`     ［はじめる］から動き出すまで: ${took} ms`);
        const third = await openPhone(t, { id: share.shareId });
        await startPhone(third);
        is('B2 3 台めもつながる', await stateOf(third), 'つながりました');
        t.check('B2 3 台とつながっている', await until(async () => (await frameText(page)).includes('スマホ 3 台とつながっています'), 45000), await frameText(page));

        await playHere(page);
        if (process.env.SB3) {
            await shoot(page, 'sample-maker.png');
            return shoot(phone.page, 'sample-phone.png');
        }
        await third.page.close();
        await checkTalk(t, page, phone, 'その1');
        t.check('B2 同じグループの、ほかのスマホにも届く', await phoneHas(second, 'スマホその1'));
        await sleep(500);
        await shoot(phone.page, '0112-mesh-connected-667x320.png');
        is('B2 クラスのグループには届かない', await friend.evaluate(() => window.__played.length), 0);
        t.check('B2 クラスのグループと別', (await placeOf(page)).groupId !== friendGroup.groupId);

        // B6
        const all = [...phone.sent, ...second.sent].join('\n');
        t.check('（スマホの通信を見ている）', all.includes(share.meshDomain) && all.includes('joinGroup'));
        const leaked = [[joinCode, '参加コード'], ['s07', '席番号'], ['seat', '席'], ['host=', 'ホストの印'], ['技術2026', 'クラス名']]
            .filter(([word]) => all.toLowerCase().includes(word)).map(([, name]) => name);
        t.check('B6 スマホの通信の全部に、参加コード・席番号・クラス名が無い', leaked.length === 0, leaked.join());
        const kept = JSON.stringify(await phone.context.storageState({ indexedDB: true })) + phone.page.url() +
            (await phone.page.evaluate(() => JSON.stringify(window.history.state)));
        t.check('スマホに、メッシュのドメインが残らない', !kept.includes(share.meshDomain));

        await openWindow(page);
        const from = Date.now();
        await page.click(tid('play-share-mesh-stop'));
        t.check('D16 生徒がやめると、すぐ切れたと出る', await shows(phone, '切れました', 5000), await stateOf(phone));
        console.log(`     やめてから出るまで: ${Date.now() - from} ms`);
        is('B5 ［もう一度つなぐ］が 1 つだけ', await phone.page.locator(AGAIN).count(), 1);
        await shoot(phone.page, '0113-mesh-lost-667x320.png');
        await phone.page.click(AGAIN);
        t.check('D2 やめたあとに押すと、頼むことが出る', await until(async () => (await stateOf(phone)).startsWith('作った人の画面で')), await stateOf(phone));
        await mesh(friend, (m) => m.disconnect());
    },

    polling: async (t) => {
        const { page, share } = await openMaker(t, '&force_polling=1');
        await connect(page);
        const phone = await openPhone(t, { id: share.shareId });
        await startPhone(phone);
        t.check('D13 ポーリングでもつながる', (await stateOf(phone)) === 'つながりました' && phone.line.sockets.length === 0, await stateOf(phone));
        await playHere(page);
        await checkTalk(t, page, phone, 'その1');
        await openWindow(page);
        await page.click(tid('play-share-mesh-stop'));
        t.check('D16 ポーリングでも、やめるとすぐ切れたと出る', await shows(phone, '切れました', 8000), await stateOf(phone));
    },

    lost: async (t) => {
        const { page, share } = await openMaker(t);
        await connect(page);
        const phone = await openPhone(t, { id: share.shareId });
        // 抜けたことに早く気づかせる（本物は 2 分ごと）
        const { line } = phone;
        const nodeLost = (body) => /sendMemberHeartbeat/i.test(body.query) &&
            { data: { sendMemberHeartbeat: null }, errors: [{ errorType: 'NodeNotFound', message: 'Node not found', path: ['sendMemberHeartbeat'] }] };
        await phone.page.route('**/graphql', async (route) => {
            if (!/joinGroup/.test(route.request().postData() || '') || line.blocked === 'all') return route.fallback();
            const response = await route.fetch();
            const json = await response.json();
            if (json.data?.joinGroup) json.data.joinGroup.heartbeatIntervalSeconds = 3;
            return route.fulfill({ response, json });
        });
        await startPhone(phone);
        await playHere(page);
        await checkTalk(t, page, phone, 'その1');

        // D17 短い切れ
        line.blocked = 'all';
        line.cut();
        await sleep(10000);
        t.check('D17 短い切れでは、ボタンを出さない', (await stateOf(phone)) === 'つながりました', await stateOf(phone));
        line.blocked = null;
        await sleep(5000);
        await checkTalk(t, page, phone, 'その2', 30000);

        // D17 画面を消した
        const cdp = await phone.context.newCDPSession(phone.page);
        await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
        await sleep(8000);
        await cdp.send('Page.setWebLifecycleState', { state: 'active' });
        t.check('D17 画面を消して戻しても、つながったまま', (await stateOf(phone)) === 'つながりました', await stateOf(phone));
        await checkTalk(t, page, phone, 'その3', 30000);

        // QR コードが使えなくなったあと（D11）、スマホだけが切れた（D12）
        await api('PATCH', `/classroom-groups/${t.group.groupId}`, { playShare: { enabled: false } });
        line.answer = nodeLost;
        t.check('D12 スマホだけが抜けたら、切れたと出る', await shows(phone, '切れました'), await stateOf(phone));
        line.answer = null;
        t.check('D12 生徒は、グループに残って待つ', (await placeOf(page)).oneTime.state === 'connected');
        await phone.page.click(AGAIN);
        t.check('D11 QR コードが使えなくなっても、つなぎ直せる', await shows(phone, 'つながりました'), await stateOf(phone));
        await checkTalk(t, page, phone, 'その4');

        // D21 途中で通信が全部止められた
        line.answer = nodeLost;
        await shows(phone, '切れました');
        line.answer = null;
        for (const [blocked, what] of [['all', 'D21 通信が全部止まっていると'], ['socket', 'D13 WebSocket だけ止まっていると']]) {
            line.blocked = blocked;
            line.cut();
            await phone.page.click(AGAIN);
            t.check(`${what}、つながりませんでしたと出る`, await shows(phone, 'つながりませんでした', 12000), await stateOf(phone));
        }
        await shoot(phone.page, 'failed.png');
        const rows = await rowsOf(phone);
        await phoneSay(phone, 'ひとり');
        t.check('D13 つながらなくても、作品は動く', await until(async () => (await rowsOf(phone)) > rows), rows);
        line.blocked = null;
        await phone.page.click(AGAIN);
        t.check('通信が戻って押すと、つながる', await shows(phone, 'つながりました'), await stateOf(phone));
    },

    reissue: async (t) => {
        const { page, share } = await openMaker(t);
        await connect(page);
        const phone = await openPhone(t, { id: share.shareId });
        await startPhone(phone);
        t.check('はじめはつながる', (await stateOf(phone)) === 'つながりました', await stateOf(phone));
        // 矢印のある作品（文は矢印の上だけ）。言葉は en も見る
        const withKeys = await openPhone(t, { code: share.code, project: arrows });
        const english = await openPhone(t, { id: share.shareId, project: arrows, query: '?locale=en' });
        for (const each of [withKeys, english]) await startPhone(each);
        const opens = [];
        phone.page.on('request', (request) => request.method() === 'POST' && /\/play\/open$/.test(request.url()) && opens.push(request.url()));

        // 生徒がつなぐのだけをやめた（QR コードは使える）
        await page.click(tid('play-share-mesh-stop'));
        await shows(phone, '切れました');
        await phone.page.click(AGAIN);
        t.check('QR コードが使えるあいだは、いまの文のまま', await until(async () => (await stateOf(phone)).startsWith('作った人の画面で')), await stateOf(phone));

        await page.click(tid('play-share-stop'));
        await page.waitForSelector(tid('play-share-issue'));
        const next = await issueShare(page);
        await connect(page);
        opens.length = 0;
        await phone.page.click(AGAIN);
        t.check('出し直したあとは、新しい QR コードを読むよう出る', await shows(phone, NEW_CODE), await stateOf(phone));
        t.check('B5 ［もう一度つなぐ］は 1 つのまま', (await phone.page.locator(AGAIN).count()) === 1);
        await shoot(phone.page, '0114-mesh-new-code-667x320.png');
        await sleep(5000);
        t.check('自動でくり返し聞かない', opens.length === 1, opens.length);

        for (const [each, text, name] of [[withKeys, NEW_CODE, 'ja'], [english, 'Scan the new QR code from the maker', 'en']]) {
            await each.page.click(AGAIN);
            t.check(`矢印のある作品でも出る（${name}）`, await shows(each, text), await stateOf(each));
            const boxOf = (selector) => each.page.locator(selector).first().boundingBox();
            const [state, keys] = [await boxOf(STATE), await boxOf('[class*="controls_arrows"]')];
            t.check(`667×320 で、文が矢印と重ならない（${name}）`, state.y + state.height <= keys.y, `${state.y + state.height} <= ${keys.y}`);
            if (!process.env.DOCS_SHOTS) await shoot(each.page, `new-code-arrows-${name}.png`);
        }

        // 同じタブで、新しい QR コードを読む
        await phone.page.evaluate((id) => (window.location.hash = id), next.shareId);
        await phone.page.waitForSelector(tid('play-start'));
        await startPhone(phone);
        t.check('新しい QR コードを読むと、つながる', (await stateOf(phone)) === 'つながりました', await stateOf(phone));
    },

    gone: async (t) => {
        const { context, page, share } = await openMaker(t);
        await connect(page);
        const phone = await openPhone(t, { id: share.shareId });
        await startPhone(phone);
        await context.setOffline(true);
        await context.close();
        const from = Date.now();
        t.check('D16 生徒の端末が消えたら、5 分までに切れたと出る', await shows(phone, '切れました', 330000), await stateOf(phone));
        console.log(`     消えてから出るまで: ${Math.round((Date.now() - from) / 1000)} 秒`);
    },
};

if (process.env.ONLY !== 'gone') delete SCENES.gone;
const rounds = [{ name: '第1時', topic: '双方向', days: 0 }];
await runScenes(SCENES, Object.fromEntries(Object.keys(SCENES).map((name) => [name, { rounds, linked: false }])), 1);
