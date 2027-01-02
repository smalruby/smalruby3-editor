// スマホとメッシュでつなぐ確かめ（verify-play-mesh.mjs・verify-play-phone-mesh.mjs）の共通の部品。単独では動かさない。
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { api, BASE, browser, tid, WAIT } from './classroom-lesson-kit.mjs';

const DOCS = fileURLToPath(new URL('../../docs/play/screenshots/', import.meta.url));
const TMP = fileURLToPath(new URL(`../../tmp/${basename(process.argv[1], '.mjs')}/`, import.meta.url));
export const FRAME = 'play-share-mesh';
export const ALERTS = '[data-testid^="play-mesh-alert-"]';
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const until = async (test, ms = 15000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) if (await test()) return true;
    return Boolean(await test());
};
export const shoot = async (page, file) => {
    await page.mouse.move(0, 599);
    await sleep(400);
    await page.screenshot({ path: `${process.env.DOCS_SHOTS ? DOCS : TMP}${file}` });
};

/** エディタを開く。メッシュのブロックを 1 つ置いた作品にする。 */
export const openEditor = async (context, query = '') => {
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
export const load = async (page, query = '') => {
    await page.goto(`${BASE}?no_beforeunload=1&locale=ja&class_hours=off${query}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.smalruby?.vm?.editingTarget);
    await addMeshBlock(page);
};
export const addMeshBlock = (page) =>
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
export const newContext = (t, options = {}) =>
    browser.newContext({ viewport: { width: 1300, height: 600 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', ...options }).then((context) => {
        t.context.once('close', () => context.close().catch(() => {}));
        return context;
    });
/** 拡張に頼む。 */
export const mesh = (page, work, arg) =>
    page.evaluate(([source, value]) => new Function('m', 'arg', `return (${source})(m, arg)`)(window.smalruby.vm.runtime.peripheralExtensions.meshV2, value), [work.toString(), arg]);
export const placeOf = (page) =>
    mesh(page, (m) => ({
        state: m.connectionState, oneTime: m.getOneTimeStatus(), domain: m.meshService.domain, groupId: m.getConnectedGroupId(),
        groupName: m.meshService.groupName, stored: window.localStorage.getItem('mesh_v2_domain'),
    }));
export const frameText = async (page) => ((await page.locator(tid(FRAME)).count()) ? page.locator(tid(FRAME)).innerText() : '');
export const alertTexts = (page) => page.locator('[class*="alert_alert-message"]').allInnerTexts();

export const openWindow = async (page) => {
    await page.locator('[class*="menu-bar_file-group"]').getByText('ファイル', { exact: true }).click();
    await page.click(tid('file-menu-play-share'));
    await page.waitForSelector(tid('play-share-modal'));
};
export const closeWindow = (page) => page.click(`${tid('play-share-close')}, ${tid('play-share-cancel')}`);
export const closeClass = async (page) => {
    const close = page.locator('[class*="modal_header-item-close"] [role="button"]');
    if (await close.count()) await close.first().click();
    await page.waitForSelector(tid('classroom-modal'), { state: 'detached' });
};
/** QR コードを出して、サーバーが返した値（shareId・code・meshDomain）を受け取る。 */
export const issueShare = async (page) => {
    const [response] = await Promise.all([
        page.waitForResponse((r) => /\/play-share\/[^/]+\/complete$/.test(r.url()) && r.request().method() === 'POST'),
        page.click(tid('play-share-issue')),
    ]);
    const share = await response.json();
    await page.waitForSelector(tid('play-share-code'));
    return share;
};
/** QR コードを出して、スマホが受け取るドメインを返す。 */
export const issue = async (page) => {
    const { shareId } = await issueShare(page);
    const started = await fetch('https://stg.classroom.api.smalruby.app/play/start', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: shareId }),
    });
    return (await started.json()).meshDomain;
};
export const connect = async (page) => {
    await page.click(tid('play-share-mesh-connect'));
    await page.getByText('スマホを待っています').waitFor();
};
export const join = (phone, domain) => mesh(phone, (m, d) => m.joinOneTimeGroup(d).then(({ result }) => result), domain);
export const phoneEnded = (phone) => until(async () => (await placeOf(phone)).oneTime.endReason === 'peerLeft');
/** クラスのメッシュ（ふつうの接続）につなぐ。 */
export const connectClass = async (page) => {
    await mesh(page, (m) => m.connect('meshV2_host'));
    await until(async () => (await placeOf(page)).state === 'connected');
    return placeOf(page);
};

/** 切れたあと、クラスのメッシュにつながり、端末のドメインがそのクラスのもの。 */
export const checkClassMesh = async (t, page, what, code) => {
    const place = await connectClass(page);
    t.check(`B4 ${what}のあと、クラスのメッシュにつながる`,
        place.state === 'connected' && place.domain === code && place.stored === code && place.groupName.includes('s07'), JSON.stringify(place));
    await mesh(page, (m) => m.disconnect());
};

/** 生徒として参加し、QR コードの窓を使えるエディタを開く。 */
export const openStudent = async (t, seat = 7, query = '') => {
    await api('PATCH', `/classroom-groups/${t.group.groupId}`, { playShare: { enabled: true } });
    const { joinCode } = await api('GET', `/classrooms/${t.ids[0]}`);
    const context = await newContext(t);
    const page = await openEditor(context, `&classcode=${joinCode}${query}`);
    await page.click(tid(`classroom-seat-${seat}`));
    await page.click(tid('classroom-confirm-seat'));
    await page.waitForSelector(tid('classroom-start-main'));
    await closeClass(page);
    return { context, joinCode: joinCode.toLowerCase(), page };
};
