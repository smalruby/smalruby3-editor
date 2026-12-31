// メッシュブーストモード（#5221）と、mesh のデグレ確認（.claude/rules/scratch-gui/mesh.md の Step 2〜4）を、
// 本物のサーバー（stg）で WebSocket とポーリングの両方について確かめる。1 分ほどで終わる。
// 使い方: BASE_URL=https://preview.smalruby.app/<slug>/ node verify-mesh-v2-boost.mjs
import { chromium } from 'playwright';

const BASE_URL = process.env.BASE_URL || 'http://localhost:8601/';
const url = new URL(BASE_URL);
url.search = '?no_beforeunload=1&tab=ruby&ruby_version=2';

// コンテナの外への通信はプロキシを通す。chromium は HTTPS_PROXY を読まないので、明示して渡す
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const browser = await chromium.launch({
    ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}),
    headless: process.env.HEADLESS !== 'false',
    channel: process.env.CHANNEL || undefined,
});
const page = await browser.newPage();
page.on('pageerror', (error) => console.log('pageerror', error.message));
// .env に宛先が無いビルドは、本番の宛先を使う。stg のほかへは送らない
await page.route('**/graphql', (route) => {
    const { hostname } = new URL(route.request().url());
    if (hostname.startsWith('stg.')) return route.continue();
    console.log(`stg ではない宛先なので止めた: ${hostname}`);
    process.exit(1);
});
await page.goto(url.href, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.smalruby && window.smalruby.vm, null, { timeout: 60000 });

const report = await page.evaluate(async () => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    await window.smalruby.vm.extensionManager.loadExtensionURL('meshV2');
    // 本番ビルドでは名前が縮むので、できあがった拡張から部品（クラス）を取り出す
    const MeshV2Service = window.smalruby.vm.runtime.peripheralExtensions.meshV2.meshService.constructor;

    const run = async (useWebSocket) => {
        const mode = useWebSocket ? 'websocket' : 'polling';
        const checks = [];
        const check = (name, ok, detail = '') => checks.push({ mode, name, ok: !!ok, detail: String(detail) });
        const stamp = `${Date.now()}`;
        const nodes = ['host', 'node'].map((role) => {
            // 1 つのタブに 2 人分を作るので、runtime も 2 つ用意する
            const listeners = {};
            const runtime = {
                on: (name, fn) => (listeners[name] = listeners[name] || []).push(fn),
                off: () => {},
                emit: (name, ...args) => (listeners[name] || []).forEach((fn) => fn(...args)),
                getTargetForStage: () => ({ variables: {} }),
            };
            const service = new MeshV2Service({ runtime, opcodeFunctions: {} }, `${role}-${mode}-${stamp}`, null);
            service.domain = `boost-${mode}-${stamp}`;
            service.forcePolling = !useWebSocket;
            service.useWebSocket = useWebSocket;
            service.testWebSocket = () => Promise.resolve(useWebSocket);
            service.played = [];
            service.broadcastEvent = (event) => service.played.push(event);
            let frame = 0;
            service.frames = setInterval(() => {
                runtime.emit('BEFORE_STEP');
                if (service.script) service.script(frame++);
            }, 1000 / 30);
            return service;
        });
        const [host, node] = nodes;
        const setVar = (service, key, value) => service.sendData([{ key, value: String(value) }], { force: true });
        const names = (service) => service.played.map((event) => event.name);
        const measure = async (service, ms) => {
            const cost = service.costTracking;
            const before = { ...cost };
            await wait(ms);
            return {
                data: (cost.reportDataCount - before.reportDataCount) / (ms / 1000),
                events: (cost.fireEventsCount - before.fireEventsCount) / (ms / 1000),
                queries: (cost.queryCount - before.queryCount) / (ms / 1000),
            };
        };
        try {
            await host.createGroup(`grp-${stamp}`);
            await node.joinGroup(host.groupId, host.domain, `grp-${stamp}`);
            check('通信の種類', nodes.every((s) => s.useWebSocket === useWebSocket));
            check(
                'タイマーと購読',
                nodes.every((s) => !!s.dataSyncTimer === useWebSocket && !!s.pollingTimer === !useWebSocket) &&
                    nodes.every((s) => s.subscriptions.length === (useWebSocket ? 1 : 0)),
            );
            await wait(useWebSocket ? 6000 : 500); // つないだ直後は配信されないことがある（#4663）

            // デグレの確認
            setVar(host, 'score', 42);
            ['a', 'b', 'c'].forEach((name, i) => host.fireEvent(name, String(i + 1)));
            host.fireEvent('c', 'last');
            await wait(6000);
            check('変数が届く', node.remoteData[host.meshId]?.score?.value === '42');
            check(
                'メッセージが順番どおり 1 回ずつ届く',
                node.played.map((e) => `${e.name}${e.payload}`).join() === 'a1,b2,clast',
                names(node),
            );

            // ふだんの速さで 2 人が送り続けても、欠けない・2 回流れない（#5237）
            nodes.forEach((s) => (s.played = []));
            let usual = 0;
            nodes.forEach((s) => {
                s.script = (frame) => {
                    if (frame % 30 === 0 && usual < 24) s.fireEvent(`u${usual++}`);
                };
            });
            await wait(18000);
            nodes.forEach((s) => (s.script = null));
            const heard = nodes.flatMap(names);
            check('ふだんも 2 人が送り続けて欠けない', new Set(heard).size === usual, `${new Set(heard).size}/${usual}`);
            check('ふだんも同じメッセージが 2 回流れない', heard.length === new Set(heard).size, heard.length);

            // 自動で入る。入る前の回数も測る
            host.setBoostContext({ inAssignment: true, fullScreen: true });
            host.runtime.emit('KEY_PRESSED', 'a');
            host.script = (frame) => {
                setVar(host, 'x', frame);
                host.fireEvent('move', String(frame));
            };
            const normal = await measure(host, 7000);
            for (let i = 0; i < 80 && !host.isBoosting(); i++) await wait(100);
            check('変化の多い作品が自動で入る', host.isBoosting());
            for (let i = 0; i < 150 && !node.isBoosting(); i++) await wait(100);
            check('相手にも合図が届く', node.isBoosting());
            const gap = Math.abs(node.getBoostStatus().remainingMs - host.getBoostStatus().remainingMs);
            check('残りの時間がほぼ同じ', gap < 4000, `${gap}ms`);

            const boosted = await measure(host, 10000);
            check('入る前は 1 秒に 1 回ほど', normal.data <= 1.2 && normal.events <= 1.2, JSON.stringify(normal));
            check('ブースト中は 1 秒に 5 回ほど', boosted.data >= 4.4 && boosted.events >= 4.4, JSON.stringify(boosted));
            check('5 回をこえない', boosted.data <= 5.3 && boosted.events <= 5.3);
            if (!useWebSocket) check('0.4 秒に 1 回読む', boosted.queries >= 2.2 && boosted.queries <= 2.7);

            // 2 人が同時に送っても、欠けない・2 回流れない
            nodes.forEach((s) => (s.script = null));
            await wait(2000);
            nodes.forEach((s) => (s.played = []));
            let sent = 0;
            nodes.forEach((s) => {
                s.script = (frame) => {
                    if (frame % 6 === 0 && sent < 60) s.fireEvent(`m${sent++}`);
                };
            });
            await wait(10000);
            const all = nodes.flatMap(names);
            check('2 人が送り続けても欠けない', new Set(all).size === sent, `${new Set(all).size}/${sent}`);
            check('同じメッセージが 2 回流れない', all.length === new Set(all).size, all.length);

            const last = `last-${stamp}`;
            for (let i = 0; i < 20; i++) {
                setVar(host, 'x', i);
                await wait(70);
            }
            setVar(host, 'x', last);
            await wait(4000);
            check('最後の値が残る', node.remoteData[host.meshId].x.value === last);
            await node.fetchAllNodesData();
            check('サーバーにも最後の値が残る', node.remoteData[host.meshId].x.value === last);

            const history = nodes.flatMap((s) => s.getMessageHistory().map((m) => m.name));
            check('合図が履歴と再生に出ない', ![...history, ...all].some((name) => name.startsWith('__smalruby')));

            // 3 分は待たずに、残りを短くして終わらせる
            nodes.forEach((s) => s._setBoostEnd(500));
            await wait(2500);
            check('終わると休みになる', nodes.every((s) => s.getBoostStatus().state === 'resting'));
            check('絵を押すと再開する', host.resumeBoost() && host.isBoosting());
        } catch (error) {
            check('途中で止まった', false, error.stack);
        } finally {
            nodes.forEach((s) => clearInterval(s.frames));
            await host.leaveGroup();
            node.cleanup();
        }
        return checks;
    };
    return (await Promise.all([run(true), run(false)])).flat();
});

await browser.close();
report.forEach(({ mode, name, ok, detail }) => console.log(`${ok ? '✓' : '✗'} [${mode}] ${name} ${detail}`));
process.exit(report.every(({ ok }) => ok) ? 0 : 1);
