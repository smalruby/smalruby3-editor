// QR コードの窓の［スマホとメッシュでつなぐ］（docs/play/README.md の「スマホとメッシュでつなぐ」）を、stg のクラスと本物の stg のメッシュで確かめる。
//   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-play-mesh.mjs
//   connect  待つ・2 台の台数・文が両方向に届く・名前でさがしても出ない・窓を閉じているときのお知らせ・抜ける確かめ（ホスト・メンバー・ほかのドメイン）
//   ends     やめる・時間・通信・つながらない・読みなおし。そのたびに、クラスのメッシュに戻れる
//   leave    見せるのをやめる・2 つのタブ・課題を移る・席を空ける
//   teacher  生徒の作品を開いた先生
// 1 場面 1〜2 分。`ONLY=connect` で 1 つだけ。スマホの役は、2 つめのブラウザで拡張の入口（joinOneTimeGroup）を呼ぶ。
// 時間切れは、期限を 2 秒先に置きかえて起こす（stg の期限は 5 分）。通信が切れたのは、拡張がグループを失ったときの入口を呼んで起こす。
// 前提: .env に DEV_BYPASS_TOKEN（ログに出さない）。DOCS_SHOTS=1 で docs/play/screenshots/ の 031x を撮り直す。
import { fileURLToPath } from 'node:url';
import { api, askAsStudent, BASE, browser, runScenes, tid, WAIT } from './classroom-lesson-kit.mjs';

const DOCS = fileURLToPath(new URL('../../docs/play/screenshots/', import.meta.url));
const TMP = fileURLToPath(new URL('../../tmp/verify-play-mesh/', import.meta.url));
const FRAME = 'play-share-mesh';
const ALERTS = '[data-testid^="play-mesh-alert-"]';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (test, ms = 15000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) if (await test()) return true;
    return Boolean(await test());
};
const shoot = async (page, file) => {
    await page.mouse.move(0, 599);
    await sleep(400);
    await page.screenshot({ path: `${process.env.DOCS_SHOTS ? DOCS : TMP}${file}` });
};

/** エディタを開く。メッシュのブロックを 1 つ置いた作品にする。 */
const openEditor = async (context, query = '') => {
    const page = await context.newPage();
    page.setDefaultTimeout(WAIT);
    page.on('dialog', (dialog) => dialog.accept().catch(() => {}));
    await page.route('**/graphql', (route) => {
        if (new URL(route.request().url()).hostname.startsWith('stg.')) return route.continue();
        console.log('FAIL: stg ではないメッシュに送ろうとした');
        return process.exit(1);
    });
    await load(page, query);
    return page;
};
const load = async (page, query = '') => {
    await page.goto(`${BASE}?no_beforeunload=1&locale=ja&class_hours=off${query}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.smalruby?.vm?.editingTarget);
    await addMeshBlock(page);
};
const addMeshBlock = (page) =>
    page.evaluate(async () => {
        const { vm } = window.smalruby;
        await vm.extensionManager.loadExtensionURL('meshV2');
        vm.editingTarget.blocks.createBlock({
            id: 'meshblock', opcode: 'meshV2_messageValue', inputs: {}, fields: {}, next: null, parent: null,
            topLevel: true, shadow: false, x: 40, y: 40,
        });
        // 受け取ったメッセージの名前を残す
        const { meshService } = vm.runtime.peripheralExtensions.meshV2;
        window.__played = [];
        const play = meshService.broadcastEvent.bind(meshService);
        meshService.broadcastEvent = (event) => {
            window.__played.push(event.name);
            return play(event);
        };
    });
const newContext = (t, options = {}) =>
    browser.newContext({ viewport: { width: 1300, height: 600 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', ...options }).then((context) => {
        t.context.once('close', () => context.close().catch(() => {}));
        return context;
    });
/** 拡張に頼む。 */
const mesh = (page, work, arg) =>
    page.evaluate(([source, value]) => new Function('m', 'arg', `return (${source})(m, arg)`)(window.smalruby.vm.runtime.peripheralExtensions.meshV2, value), [work.toString(), arg]);
const placeOf = (page) =>
    mesh(page, (m) => ({
        state: m.connectionState, oneTime: m.getOneTimeStatus(), domain: m.meshService.domain, groupId: m.getConnectedGroupId(),
        groupName: m.meshService.groupName, stored: window.localStorage.getItem('mesh_v2_domain'),
    }));
const frameText = async (page) => ((await page.locator(tid(FRAME)).count()) ? page.locator(tid(FRAME)).innerText() : '');
const alertTexts = (page) => page.locator('[class*="alert_alert-message"]').allInnerTexts();

const openWindow = async (page) => {
    await page.locator('[class*="menu-bar_file-group"]').getByText('ファイル', { exact: true }).click();
    await page.click(tid('file-menu-play-share'));
    await page.waitForSelector(tid('play-share-modal'));
};
const closeWindow = (page) => page.click(`${tid('play-share-close')}, ${tid('play-share-cancel')}`);
const closeClass = async (page) => {
    const close = page.locator('[class*="modal_header-item-close"] [role="button"]');
    if (await close.count()) await close.first().click();
    await page.waitForSelector(tid('classroom-modal'), { state: 'detached' });
};
/** QR コードを出して、スマホが受け取るドメインを返す。 */
const issue = async (page) => {
    const [response] = await Promise.all([
        page.waitForResponse((r) => /\/play-share\/[^/]+\/complete$/.test(r.url()) && r.request().method() === 'POST'),
        page.click(tid('play-share-issue')),
    ]);
    const { shareId } = await response.json();
    await page.waitForSelector(tid('play-share-code'));
    const started = await fetch('https://stg.classroom.api.smalruby.app/play/start', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: shareId }),
    });
    return (await started.json()).meshDomain;
};
const connect = async (page) => {
    await page.click(tid('play-share-mesh-connect'));
    await page.getByText('スマホを待っています').waitFor();
};
const join = (phone, domain) => mesh(phone, (m, d) => m.joinOneTimeGroup(d).then(({ result }) => result), domain);
const phoneEnded = (phone) => until(async () => (await placeOf(phone)).oneTime.endReason === 'peerLeft');
/** クラスのメッシュ（ふつうの接続）につなぐ。 */
const connectClass = async (page) => {
    await mesh(page, (m) => m.connect('meshV2_host'));
    await until(async () => (await placeOf(page)).state === 'connected');
    return placeOf(page);
};

/** 切れたあと、クラスのメッシュにつながり、端末のドメインがそのクラスのもの。 */
const checkClassMesh = async (t, page, what, code) => {
    const place = await connectClass(page);
    t.check(`B4 ${what}のあと、クラスのメッシュにつながる`,
        place.state === 'connected' && place.domain === code && place.stored === code && place.groupName.includes('s07'), JSON.stringify(place));
    await mesh(page, (m) => m.disconnect());
};

/** 生徒として参加し、QR コードの窓を使えるエディタを開く。 */
const openStudent = async (t, seat = 7) => {
    await api('PATCH', `/classroom-groups/${t.group.groupId}`, { playShare: { enabled: true } });
    const { joinCode } = await api('GET', `/classrooms/${t.ids[0]}`);
    const context = await newContext(t);
    const page = await openEditor(context, `&classcode=${joinCode}`);
    await page.click(tid(`classroom-seat-${seat}`));
    await page.click(tid('classroom-confirm-seat'));
    await page.waitForSelector(tid('classroom-start-main'));
    await closeClass(page);
    return { context, joinCode: joinCode.toLowerCase(), page };
};

const SCENES = {
    connect: async (t) => {
        const is = (what, actual, expected) => t.check(what, actual === expected, `${actual}`);
        await t.page.close();
        const [{ page, joinCode }, phone] = await Promise.all([
            openStudent(t),
            newContext(t, { viewport: { width: 667, height: 320 } }).then((context) => openEditor(context)),
        ]);
        await openWindow(page);
        is('D5 出す前の確かめには無い', await page.locator(tid(FRAME)).count(), 0);
        const domain = await issue(page);
        await shoot(page, '0311-mesh-connect-1300x600.png');
        is('D2 生徒がまだなら、スマホはつながらない', await join(phone, domain), 'noGroup');

        // クラスのホストのまま押す → やめる → 進む
        const group = await connectClass(page);
        await page.click(tid('play-share-mesh-connect'));
        const check = await page.locator(tid('play-share-mesh-leave')).innerText();
        t.check('B3 ホストには 2 つの文', check.includes('いまのグループから抜けます') && check.includes('はんの人のメッシュも切れます'), check);
        await shoot(page, '0312-mesh-leave-1300x600.png');
        const noticeBottom = await page.locator(tid('play-share-mesh-leave')).evaluate((el) => Math.round(el.getBoundingClientRect().bottom));
        t.check('抜ける確かめも 1300×600 に収まる', noticeBottom <= 600, noticeBottom);
        await page.keyboard.press('Escape');
        is('Esc は［やめる］と同じで、窓は閉じない', await page.locator(tid('play-share-mesh-connect')).count(), 1);
        await page.click(tid('play-share-mesh-connect'));
        await page.click(tid('play-share-mesh-leave-cancel'));
        is('B3 やめると、同じグループのまま', (await placeOf(page)).groupId, group.groupId);
        await page.click(tid('play-share-mesh-connect'));
        await page.click(tid('play-share-mesh-leave-confirm'));
        await page.getByText('スマホを待っています').waitFor();
        const waiting = await placeOf(page);
        t.check('B2 QR コードのドメインで、別のグループを作る', waiting.domain === domain && waiting.groupId !== group.groupId, waiting.domain);
        t.check('B6 グループの名前に席番号が無い', !/s07|host=/.test(waiting.groupName), waiting.groupName);
        is('B4 つないでいるあいだも、端末のドメインは変わらない', waiting.stored, joinCode);
        await shoot(page, '0313-mesh-waiting-1300x600.png');

        // スマホ
        is('B1 スマホがつながる', await join(phone, domain), 'connected');
        t.check('B1 台数が出る', await until(async () => (await frameText(page)).includes('スマホ 1 台とつながっています')), await frameText(page));
        t.check('あと何分かが出る', /あと \d+ 分/.test(await frameText(page)), await frameText(page));
        await shoot(page, '0314-mesh-connected-1300x600.png');
        const bottom = await page.locator(tid('play-share-close')).evaluate((el) => Math.round(el.getBoundingClientRect().bottom));
        t.check('窓が 1300×600 に収まる', bottom <= 600, bottom);
        const found = await mesh(phone, (m, prefix) => m.meshService.searchGroupsByNamePrefix(prefix).then((all) => all.map((g) => g.domain)), waiting.groupName.slice(0, 6));
        t.check('B2 名前でさがしても出ない', !found.includes(domain), found);
        await sleep(3000); // つないだ直後は配信されないことがある（#4663）
        await Promise.all([mesh(page, (m) => m.meshService.fireEvent('fromStudent')), mesh(phone, (m) => m.meshService.fireEvent('fromPhone'))]);
        const played = (who, name) => until(() => who.evaluate((n) => window.__played.includes(n), name));
        t.check('B7 メッセージが両方向に届く', (await played(phone, 'fromStudent')) && (await played(page, 'fromPhone')));

        // 窓を閉じているときのお知らせ
        await page.click(tid('play-share-mesh-stop'));
        t.check('D16 やめると、スマホにすぐ分かる', await phoneEnded(phone));
        await connect(page);
        await closeWindow(page);
        is('D9 窓を閉じてもつながったまま', (await placeOf(page)).oneTime.state, 'connected');
        is('スマホがもう一度つながる', await join(phone, domain), 'connected');
        await page.locator(ALERTS).waitFor();
        const texts = await alertTexts(page);
        t.check('D3 お知らせが 1 つ出る', texts.length === 1 && texts[0].includes('つながりました'), texts);
        await shoot(page, '0315-mesh-alert-1300x600.png');

        // ほかのドメインのグループ（名前でさがした）のメンバー
        await mesh(phone, (m) => m.disconnect());
        await openWindow(page);
        await page.click(tid('play-share-mesh-stop'));
        await mesh(phone, (m) => m.setDomain(`other-${Date.now()}`));
        const other = await connectClass(phone);
        await mesh(page, (m, g) => {
            m.discoveredGroups = [{ id: g.groupId, domain: g.domain, name: g.groupName, hostId: null }];
            m.connect(g.groupId);
        }, other);
        await until(async () => (await placeOf(page)).state === 'connected');
        await page.click(tid('play-share-mesh-connect'));
        const member = await page.locator(tid('play-share-mesh-leave')).innerText();
        t.check('B3 メンバーには、抜けることだけ', member.includes('いまのグループから抜けます') && !member.includes('はんの人'), member);
        await page.click(tid('play-share-mesh-leave-confirm'));
        await page.getByText('スマホを待っています').waitFor();
        await page.click(tid('play-share-mesh-stop'));
        is('B4 ほかのドメインから来ても、クラスのドメインに戻る', (await connectClass(page)).domain, joinCode);
        await Promise.all([page, phone].map((p) => mesh(p, (m) => m.disconnect())));
    },

    ends: async (t) => {
        const is = (what, actual, expected) => t.check(what, actual === expected, `${actual}`);
        await t.page.close();
        const { page, joinCode } = await openStudent(t);
        const checkHome = (what) => checkClassMesh(t, page, what, joinCode);
        const expireSoon = () => mesh(page, (m) => {
            m.meshService.expiresAt = new Date(Date.now() + 2000).toISOString();
            m.meshService.startConnectionTimer();
        });
        await openWindow(page);
        await issue(page);

        await connect(page);
        await page.click(tid('play-share-mesh-stop'));
        await checkHome('やめる');

        await connect(page);
        await expireSoon();
        await page.getByText('時間が来たので切れました').waitFor();
        is('D11 窓の中だけに出し、お知らせと重ねない', (await alertTexts(page)).length, 0);
        await shoot(page, '0316-mesh-time-up-1300x600.png');
        await connect(page);
        await closeWindow(page);
        await expireSoon();
        await page.locator(ALERTS).waitFor();
        const texts = await alertTexts(page);
        t.check('D11 窓を閉じていれば、お知らせが 1 つだけ出る', texts.length === 1 && texts[0].includes('時間が来たので切れました'), texts);
        await checkHome('時間切れ');

        await openWindow(page);
        await connect(page);
        await mesh(page, (m) => m.meshService.cleanupAndDisconnect('GroupNotFound'));
        await page.getByText('メッシュが切れました').waitFor();
        is('通信が切れたときも、重ねない', (await alertTexts(page)).length, 0);
        await checkHome('通信が切れる');

        await page.route('**/graphql', (route) => route.abort());
        await page.click(tid('play-share-mesh-connect'));
        await page.getByText('つながりませんでした').waitFor({ timeout: 25000 });
        await page.unroute('**/graphql');
        await checkHome('つながらなかった');

        await connect(page);
        await load(page);
        if (await page.locator(tid('classroom-modal')).count()) await closeClass(page);
        is('D10 読みなおすと、つないでいない', (await placeOf(page)).oneTime.state, 'idle');
        // 読みなおしたあとの席番号は、いつもの接続の画面が、つなぐ直前に渡す
        await mesh(page, (m) => m.setClassroomSeat({ seat: 7, teacher: false }));
        await checkHome('読みなおす');
    },

    leave: async (t) => {
        const is = (what, actual, expected) => t.check(what, actual === expected, `${actual}`);
        await t.page.close();
        const [{ context, page, joinCode }, phone] = await Promise.all([openStudent(t), newContext(t).then((c) => openEditor(c))]);
        const checkHome = (what) => checkClassMesh(t, page, what, joinCode);
        const idle = () => until(async () => (await placeOf(page)).oneTime.state === 'idle');
        await openWindow(page);
        let domain = await issue(page);

        // 見せるのをやめる・出し直す
        await connect(page);
        is('（スマホがつながる）', await join(phone, domain), 'connected');
        await page.click(tid('play-share-stop'));
        t.check('D10 見せるのをやめると切れ、スマホにも分かる', (await idle()) && (await phoneEnded(phone)));
        await checkHome('見せるのをやめる');
        const before = domain;
        domain = await issue(page);
        t.check('出し直すと、ドメインが変わる', domain !== before && /^[0-9a-f]{32}$/.test(domain));

        // 同じ作品を 2 つのタブで（D22）。前のタブは続き、やめられる
        await connect(page);
        await closeWindow(page);
        const tab = await openEditor(context);
        if (await tab.locator(tid('classroom-modal')).count()) await closeClass(tab);
        await openWindow(tab);
        await tab.click(tid('play-share-stop'));
        await issue(tab);
        await openWindow(page);
        await page.waitForSelector(tid('play-share-confirm'));
        is('D22 あとから出しても、前のタブはつながったまま', (await placeOf(page)).oneTime.state, 'connected');
        await shoot(page, '0317-mesh-after-qr-1300x600.png');
        await page.click(tid('play-share-mesh-stop'));
        await checkHome('QR コードが使えなくなってからやめる');
        await tab.close();

        // 課題を移る。窓を閉じていても切れ、移った先の課題のドメインになる
        domain = await issue(page);
        await connect(page);
        await closeWindow(page);
        await page.click(tid('classroom-menu-button'));
        await page.click(tid('classroom-open-class-assignments'));
        await page.waitForSelector(tid('class-assignments-list'));
        const row = page.locator(tid(`class-assignment-row-${t.ids[1]}`));
        if (!(await row.isVisible())) await page.click(tid('class-assignments-past-toggle'));
        await row.click();
        // 「移りますか？」の［移る］か［提出しないで移る］
        await page.click(`${tid('class-assignment-switch-move')}, ${tid('class-assignment-switch-without-submit')}`);
        t.check('D10 別の課題へ移ると切れる', await idle());
        const next = (await api('GET', `/classrooms/${t.ids[1]}`)).joinCode.toLowerCase();
        await sleep(1000);
        // 移った先の参加コードは、いまは入らない（スマホとつないでいなくても同じ・#5746）。前の課題とスマホのドメインが残らないことを見る
        const moved = await placeOf(page);
        t.check('別の課題へ移ると、前の課題とスマホのドメインが残らない',
            [null, next].includes(moved.stored) && moved.domain === moved.stored, JSON.stringify(moved));
        await closeClass(page);

        // 席を空けた（D23）だけでは続く
        await addMeshBlock(page);
        await openWindow(page);
        await (await page.locator(tid('play-share-issue')).count() ? issue(page) : Promise.resolve());
        await connect(page);
        await closeWindow(page);
        await api('DELETE', `/classrooms/${t.ids[1]}/members/seat-07`);
        await sleep(3000);
        is('D23 先生が席を空けても、つながったまま', (await placeOf(page)).oneTime.state, 'connected');
        // クラスから出る
        await page.click(tid('classroom-menu-button'));
        t.check('クラスの画面が席の無いことに気づいたら、切れる', await idle(), JSON.stringify(await placeOf(page)));
        const left = await placeOf(page);
        t.check('クラスのドメインが残らない', left.stored !== next && left.domain !== next, JSON.stringify(left));
    },

    teacher: async (t) => {
        const is = (what, actual, expected) => t.check(what, actual === expected, `${actual}`);
        const [c1] = t.ids;
        const { page } = t;
        await api('PATCH', `/classroom-groups/${t.group.groupId}`, { playShare: { enabled: true } });
        const { joinCode } = await api('GET', `/classrooms/${c1}`);
        await addMeshBlock(page);
        const sb3 = await page.evaluate(async () => [...new Uint8Array(await (await window.smalruby.vm.saveProjectSb3()).arrayBuffer())]);
        for (const seatNumber of [7, 8]) {
            const { sessionToken } = await askAsStudent('POST', '/classrooms/join', { joinCode, seatNumber });
            const made = await askAsStudent('POST', `/classrooms/${c1}/submissions`, { projectName: 'チャット', projectNameWritten: true, screenshotCount: 0 }, sessionToken);
            await fetch(made.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: new Uint8Array(sb3) });
        }
        await page.reload({ waitUntil: 'domcontentloaded' });
        for (const id of ['settings-menu', 'settings-classroom-management']) await t.click(id);
        const signIn = page.locator(tid('google-mock-signin'));
        const row = page.locator(tid(`classroom-class-open-${t.group.groupId}`));
        await until(async () => (await row.count()) || (await signIn.count()));
        if (await signIn.count()) await signIn.click();
        await row.click();
        await t.click('classroom-board-tab-classwork');
        await t.click(`classroom-board-row-toggle-${c1}`);
        await t.click(`classroom-board-open-${c1}`);
        await t.click('classroom-tab-members');
        await t.click('classroom-member-seat-07');
        await t.click('classroom-member-detail-open');
        await t.see('classroom-teacher-work-bar');
        await openWindow(page);
        const domain = await issue(page);
        const phone = await openEditor(await newContext(t));
        await connect(page);
        is('先生の作品でもつながる', await join(phone, domain), 'connected');
        t.check('台数が出る', await until(async () => (await frameText(page)).includes('スマホ 1 台とつながっています')), await frameText(page));
        t.check('グループの名前に先生の印が無い', !/teacher|host=/.test((await placeOf(page)).groupName));
        await closeWindow(page);
        await t.click('classroom-teacher-work-bar-back');
        is('クラス管理に戻っても、つながったまま', (await placeOf(page)).oneTime.state, 'connected');
        await t.click('classroom-member-seat-08');
        await t.click('classroom-member-detail-open');
        t.check('別の生徒の作品を開くと切れ、スマホにも分かる', await phoneEnded(phone));
        is('先生の端末も、つないでいない', (await placeOf(page)).oneTime.state, 'idle');
    },
};

const rounds = [{ name: '第1時', topic: '双方向', days: 0 }, { name: '第2時', topic: '双方向', days: -7 }];
await runScenes(SCENES, Object.fromEntries(Object.keys(SCENES).map((name) => [name, { rounds, linked: false }])), 1);
