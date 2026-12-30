// メッシュを抜けてすぐつなぎ直しても、メッセージが全部届くことを、本物のサーバー（stg）で確かめる（#5543）。
// 送る人と受け取る人を別々のページで動かす（同じページだと、1 つの WebSocket を分け合うので起きない）。
// 使い方: BASE_URL=https://preview.smalruby.app/<slug>/ node verify-mesh-v2-reconnect.mjs
// 受け取る人を RECEIVERS 人（既定 3）同時に動かし、ROUNDS 回（既定 2）くり返す。既定で 6 回分を 1 分半ほどで測る。
// つないで数秒は、はじめてつなぐ人にも、サーバーがメッセージの一部を届けないことがある（docs/mesh-v2/README.md の「制限」）。
// そのあいだの欠けだけなら △ にして、落とさない。購読のやり直し・そのあとの欠け・二重に届いたものは ✗。
//   COUNT（1 回に送る数・既定 25。直す前は、つないで 16 秒後まで欠けた）、GAP_MS（抜けてからつなぎ直すまで・既定 700）
import { chromium } from 'playwright';

const BASE_URL = process.env.BASE_URL || 'http://localhost:8601/';
const RECEIVERS = Number(process.env.RECEIVERS || 3);
const ROUNDS = Number(process.env.ROUNDS || 2);
const COUNT = Number(process.env.COUNT || 25);
const GAP_MS = Number(process.env.GAP_MS || 700);
const SERVER_SETTLE_MESSAGES = 6; // サーバーの制限の 6 秒までに送るもの（1 秒に 1 件）
const url = new URL(BASE_URL);
url.search = '?no_beforeunload=1&tab=ruby&ruby_version=2';

const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const browser = await chromium.launch({
    ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}),
    headless: process.env.HEADLESS !== 'false',
    channel: process.env.CHANNEL || undefined,
});

const openPage = async (role) => {
    const page = await browser.newPage();
    page.on('pageerror', (error) => console.log('pageerror', role, error.message));
    // .env に宛先が無いビルドは、本番の宛先を使う。stg のほかへは送らない
    await page.route('**/graphql', (route) => {
        const { hostname } = new URL(route.request().url());
        if (hostname.startsWith('stg.')) return route.continue();
        console.log(`stg ではない宛先なので止めた: ${hostname}`);
        process.exit(1);
    });
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.smalruby && window.smalruby.vm, null, { timeout: 60000 });
    await page.evaluate(async (name) => {
        await window.smalruby.vm.extensionManager.loadExtensionURL('meshV2');
        const MeshV2Service = window.smalruby.vm.runtime.peripheralExtensions.meshV2.meshService.constructor;
        window.makeService = (domain) => {
            const listeners = [];
            const runtime = {
                on: (event, fn) => event === 'BEFORE_STEP' && listeners.push(fn),
                off: () => {},
                emit: () => {},
                getTargetForStage: () => ({ variables: {} }),
            };
            const service = new MeshV2Service({ runtime, opcodeFunctions: {} }, `${name}-${Date.now()}`, domain);
            service.forcePolling = false;
            service.useWebSocket = true;
            service.testWebSocket = () => Promise.resolve(true);
            service.played = [];
            service.broadcastEvent = (event) => service.played.push(event.name);
            service.frames = setInterval(() => listeners.forEach((fn) => fn()), 1000 / 30);
            return service;
        };
    }, role);
    return page;
};

const names = Array.from({ length: COUNT }, (_, i) => `m${i + 1}`);
const [sender, ...receivers] = await Promise.all(
    ['sender', ...Array.from({ length: RECEIVERS }, (_, i) => `receiver${i + 1}`)].map(openPage),
);

// 購読の開き直しを数える（つながるかを見るだけの接続は、購読しないので数えない）
const frames = new Map(receivers.map((page) => [page, []]));
receivers.forEach((page) =>
    page.on('websocket', (socket) => {
        socket.on('framesent', ({ payload }) => {
            const type = /"type":"(start|stop)"/.exec(String(payload));
            if (type) frames.get(page).push(type[1]);
        });
    }),
);

let failed = 0;
for (let round = 1; round <= ROUNDS; round++) {
    const group = await sender.evaluate(async (domain) => {
        window.service = window.makeService(domain);
        await window.service.createGroup('reconnect');
        return { id: window.service.groupId, domain: window.service.domain };
    }, `reconnect-${Date.now()}`);
    const connect = (page) =>
        page.evaluate(
            async ({ id, domain, gap }) => {
                const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
                window.service = window.makeService(domain);
                await window.service.joinGroup(id, domain, 'reconnect');
                await wait(3000);
                await window.service.leaveGroup();
                await wait(gap);
                await window.service.joinGroup(id, domain, 'reconnect');
            },
            { ...group, gap: GAP_MS },
        );
    await Promise.all(receivers.map(connect));
    const joined = receivers.map((page) => frames.get(page).length);
    await sender.evaluate(async (all) => {
        for (const name of all) {
            window.service.fireEvent(name);
            await new Promise((resolve) => setTimeout(resolve, 1000));
        }
    }, names);
    await sender.waitForTimeout(4000);
    for (const [i, page] of receivers.entries()) {
        const played = await page.evaluate(() => window.service.played);
        const again = frames.get(page).slice(joined[i]);
        const missing = names.filter((name) => !played.includes(name));
        const lateMissing = missing.filter((name) => names.indexOf(name) >= SERVER_SETTLE_MESSAGES);
        const ok = lateMissing.length === 0 && played.length === COUNT - missing.length && again.length === 0;
        if (!ok) failed++;
        const mark = ok ? (missing.length === 0 ? '✓' : '△') : '✗';
        console.log(
            `${mark} ${round} 回目の ${i + 1} 人目: ${COUNT - missing.length}/${COUNT} 届いた` +
                `（届かない: ${missing.join() || 'なし'}・つないだあとの購読のやり直し: ${again.join() || 'なし'}）`,
        );
    }
    for (const page of [...receivers, sender]) {
        await page.evaluate(async () => {
            clearInterval(window.service.frames);
            await window.service.leaveGroup();
        });
    }
    if (round < ROUNDS) await sender.waitForTimeout(5000); // 前の回の接続が閉じきってから、次の回を始める
}

await browser.close();
process.exit(failed === 0 ? 0 : 1);
