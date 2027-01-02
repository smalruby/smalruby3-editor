// 1 回の接続だけのドメイン（#6022）を、本物のサーバー（stg）で WebSocket とポーリングの両方について確かめる。1 分ほど。
// 使い方: node on-preview.mjs --pr <PR> verify-mesh-v2-one-time.mjs
import { chromium } from 'playwright';

const url = new URL(process.env.BASE_URL || 'http://localhost:8601/');
url.pathname = url.pathname.replace(/\/?$/, '/');
url.search = '?no_beforeunload=1&tab=ruby&ruby_version=2';

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
const page = await browser.newPage();
page.on('pageerror', (error) => console.log('pageerror', error.message));
const bodies = [];
// .env に宛先が無いビルドは、本番の宛先を使う。stg のほかへは送らない
await page.route('**/graphql', (route) => {
    const { hostname } = new URL(route.request().url());
    if (!hostname.startsWith('stg.')) {
        console.log(`stg ではない宛先なので止めた: ${hostname}`);
        process.exit(1);
    }
    bodies.push(route.request().postData() || '');
    return route.continue();
});
await page.goto(url.href, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.smalruby && window.smalruby.vm, null, { timeout: 60000 });

const report = await page.evaluate(async () => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const until = async (test, ms) => {
        const end = Date.now() + ms;
        while (!test() && Date.now() < end) await wait(100);
        return !!test();
    };
    const { vm } = window.smalruby;
    await vm.extensionManager.loadExtensionURL('meshV2');
    const Blocks = vm.runtime.peripheralExtensions.meshV2.constructor;
    const constants = vm.runtime.constructor;
    const classDomain = `class-${Date.now()}`;
    vm.runtime.peripheralExtensions.meshV2.setDomain(classDomain);

    // 1 つのタブに 2 台分を作るので、runtime も 2 つ用意する
    const makeDevice = (useWebSocket) => {
        const listeners = {};
        const stage = {
            variables: {},
            lookupOrCreateVariable: () => ({}),
            createVariable: () => {},
            setVariableValue: () => {},
            renameVariable: () => {},
        };
        const runtime = {
            constructor: constants,
            on: (name, fn) => (listeners[name] = listeners[name] || []).push(fn),
            off: () => {},
            emit: (name, ...args) => (listeners[name] || []).forEach((fn) => fn(...args)),
            registerPeripheralExtension: () => {},
            getOpcodeFunction: () => () => {},
            createNewGlobalVariable: () => {},
            _primitives: {},
            getTargetForStage: () => stage,
        };
        const device = new Blocks(runtime);
        const service = device.meshService;
        service.forcePolling = !useWebSocket;
        service.testWebSocket = () => Promise.resolve(useWebSocket);
        device.played = [];
        service.broadcastEvent = (event) => device.played.push(event.name);
        device.frames = setInterval(() => runtime.emit('BEFORE_STEP'), 1000 / 30);
        return device;
    };

    const run = async (useWebSocket) => {
        const mode = useWebSocket ? 'websocket' : 'polling';
        const checks = [];
        const check = (name, ok, detail = '') => checks.push({ mode, name, ok: !!ok, detail: String(detail) });
        const domain = `once-${mode}-${Math.random().toString(36).slice(2)}`;
        const [student, phone] = [makeDevice(useWebSocket), makeDevice(useWebSocket)];
        student.setClassroomSeat({ seat: 7, teacher: false });
        const say = (device, name) => {
            device.meshService.fireEvent(name);
            device.meshService.sendData([{ key: name, value: name }], { force: true });
        };
        const status = () => JSON.stringify([student.getOneTimeStatus(), phone.getOneTimeStatus()]);
        try {
            check('グループが無い', (await phone.joinOneTimeGroup(domain)).result === 'noGroup');
            check('作る', (await student.createOneTimeGroup(domain)).result === 'connected');
            check('入る', (await phone.joinOneTimeGroup(domain)).result === 'connected');
            check('通信の種類', [student, phone].every((d) => d.meshService.useWebSocket === useWebSocket));
            // 期限は本番が 35 分、stg は 5 分
            const minutes = (new Date(student.getOneTimeStatus().expiresAt) - Date.now()) / 60000;
            check('期限がある', minutes > 3 && minutes < 36, minutes);
            const prefix = student.meshService.groupName.slice(0, 6);
            const found = await phone.meshService.searchGroupsByNamePrefix(prefix);
            check('名前でさがしても出ない', !found.some((g) => g.domain === domain), found.length);
            check('台数が 2 になる', await until(() => student.getOneTimeStatus().deviceCount === 2, 12000), status());

            await wait(useWebSocket ? 6000 : 500); // つないだ直後は配信されないことがある（#4663）
            say(student, 'fromStudent');
            say(phone, 'fromPhone');
            check('作った側から届く', await until(() => phone.played.includes('fromStudent'), 8000), phone.played);
            check('入った側から届く', await until(() => student.played.includes('fromPhone'), 8000), student.played);
            check(
                '変数が両方向に届く',
                await until(
                    () => phone.getSensorValue({ NAME: 'fromStudent' }) && student.getSensorValue({ NAME: 'fromPhone' }),
                    8000,
                ),
            );
            const ids = [student, phone].flatMap((d) => Object.keys(d.meshService.remoteData));
            check('送り元に席番号が無い', ids.length > 0 && ids.every((id) => /^[0-9a-f]+$/.test(id)), ids);

            phone.disconnect();
            check('入った側が自分で切る', phone.getOneTimeStatus().endReason === 'user', status());
            check('台数が 1 に減る', await until(() => student.getOneTimeStatus().deviceCount === 1, 40000), status());
            check('もう一度入る', (await phone.joinOneTimeGroup(domain)).result === 'connected');
            student.disconnect();
            check('作った側が切ると、相手に分かる', await until(() => phone.getOneTimeStatus().endReason, 8000));
            check('切れたわけ', phone.getOneTimeStatus().endReason === 'peerLeft', status());
            await wait(1000);
            check('解散している', (await phone.joinOneTimeGroup(domain)).result === 'noGroup');

            student.connect('meshV2_host');
            await until(() => student.connectionState === 'connected', 15000);
            const service = student.meshService;
            check('クラスのドメインでつながる', service.domain === classDomain && service.groupId, service.domain);
            check('席が戻る', service.groupName === `${student.nodeId}s07|host=7`, service.groupName);
            check('localStorage が元のまま', window.localStorage.getItem('mesh_v2_domain') === classDomain);
        } catch (error) {
            check('途中で止まった', false, error.stack);
        } finally {
            [student, phone].forEach((d) => {
                clearInterval(d.frames);
                d.disconnect();
            });
            await wait(1000);
        }
        return checks;
    };
    return { classDomain, checks: (await Promise.all([run(true), run(false)])).flat() };
});
await browser.close();

const { classDomain, checks } = report;
const once = bodies.filter((body) => body.includes('"once-'));
const leaked = once.filter((body) => /[0-9a-f]{32}s\d|host=|seats=|teacher/.test(body) || body.includes(classDomain));
checks.push({
    mode: '両方',
    name: '使い捨てのドメインあての通信に、席番号とクラスのドメインが無い',
    ok: once.length > 0 && leaked.length === 0,
    detail: `${once.length} 件`,
});
checks.forEach(({ mode, name, ok, detail }) => console.log(`${ok ? '✓' : '✗'} [${mode}] ${name} ${ok ? '' : detail}`));
process.exit(checks.every(({ ok }) => ok) ? 0 : 1);
