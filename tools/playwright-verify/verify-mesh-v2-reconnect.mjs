// メッシュを抜けてすぐつなぎ直しても、メッセージが全部届くことを、本物のサーバー（stg）で確かめる（#5543）。
// 送る人と受け取る人を別々のページで動かす（同じページだと、1 つの WebSocket を分け合うので起きない）。
// 使い方: BASE_URL=https://preview.smalruby.app/<slug>/ node verify-mesh-v2-reconnect.mjs
//   RUNS（回数・既定 5）、COUNT（1 回に送る数・既定 45）、GAP_MS（抜けてからつなぎ直すまで・既定 700）。1 回に 1 分ほど
import { chromium } from 'playwright';

const BASE_URL = process.env.BASE_URL || 'http://localhost:8601/';
const RUNS = Number(process.env.RUNS || 5);
const COUNT = Number(process.env.COUNT || 45);
const GAP_MS = Number(process.env.GAP_MS || 700);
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

const sender = await openPage('sender');
const receiver = await openPage('receiver');

// 受け取る人の購読の開き直しを数える（つながるかを見るだけの接続は、購読しないので数えない）
let frames = [];
receiver.on('websocket', (socket) => {
    socket.on('framesent', ({ payload }) => {
        const text = String(payload);
        if (text.includes('"type":"start"')) frames.push('start');
        if (text.includes('"type":"stop"')) frames.push('stop');
    });
});

let failed = 0;
for (let run = 1; run <= RUNS; run++) {
    const domain = `reconnect-${Date.now()}`;
    const group = await sender.evaluate(async (d) => {
        window.service = window.makeService(d);
        await window.service.createGroup('reconnect');
        return { id: window.service.groupId, domain: window.service.domain };
    }, domain);
    frames = [];
    await receiver.evaluate(
        async ({ id, domain: d, gap }) => {
            const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
            window.service = window.makeService(d);
            await window.service.joinGroup(id, d, 'reconnect');
            await wait(3000);
            await window.service.leaveGroup();
            await wait(gap);
            await window.service.joinGroup(id, d, 'reconnect');
        },
        { ...group, gap: GAP_MS },
    );
    const afterJoin = frames.length;
    await sender.evaluate(async (count) => {
        for (let i = 1; i <= count; i++) {
            window.service.fireEvent(`m${i}`);
            await new Promise((resolve) => setTimeout(resolve, 1000));
        }
    }, COUNT);
    await receiver.waitForTimeout(4000);
    const played = await receiver.evaluate(() => window.service.played);
    const again = frames.slice(afterJoin);
    const missing = Array.from({ length: COUNT }, (_, i) => `m${i + 1}`).filter((name) => !played.includes(name));
    const ok = missing.length === 0 && played.length === COUNT && again.length === 0;
    if (!ok) failed++;
    console.log(
        `${ok ? '✓' : '✗'} ${run} 回目: ${COUNT - missing.length}/${COUNT} 届いた` +
            `（届かない: ${missing.join() || 'なし'}・つないだあとの購読のやり直し: ${again.join() || 'なし'}）`,
    );
    for (const page of [receiver, sender]) {
        await page.evaluate(async () => {
            clearInterval(window.service.frames);
            await window.service.leaveGroup();
        });
    }
    await receiver.waitForTimeout(5000); // 前の回の接続が閉じきってから、次の回を始める
}

await browser.close();
process.exit(failed === 0 ? 0 : 1);
