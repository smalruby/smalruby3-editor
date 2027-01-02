// 先生の「課題の状況」のパネルの、メッシュの数と、まだの番号（#5763）を、stg のメッシュと本物の画面で確かめる。3 分ほど。
// 先生 1（パソコンの時計は 10 分進める・A5）と生徒 3（別々のコンテキスト）を同時に開き、本物のメッシュの拡張機能でつなぐ。
//   つなぐ前 → ホスト → 一覧から入る・「なまえで探す」（A3）→ 先生もつなぐ（A4）→ 自分で切る → 急に閉じる → ホストを閉じる（A2・A5）
// 先生の作品・拡張機能・メッシュの接続が、読むあいだ変わらないこと（A7）と、読む間隔（A9）も見る。
// stg は heartbeat の間隔が短いので、秒数ではなく、サーバーが返す間隔の 2.5 倍 + 読む間隔で待つ。
// 使い方: node on-preview.mjs --pr <PR> verify-teacher-status-panel-mesh-stg.mjs（前提: .env の DEV_BYPASS_TOKEN。ログに出さない）
import { readFileSync } from 'node:fs';
import { api, askAsStudent, BASE, browser, tid } from './classroom-lesson-kit.mjs';

const TOKEN = readFileSync(new URL('../../.env', import.meta.url), 'utf8')
    .match(/^DEV_BYPASS_TOKEN=(.+)$/m)[1].trim().replace(/^"|"$/g, '');
const PANEL = 'classroom-teacher-panel';
const READ_EVERY = 30;
const CLOCK_AHEAD = 10 * 60 * 1000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let failed = 0;
const check = (ok, label, detail = '') => {
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail === '' ? '' : ` — ${detail}`}`);
};
const onlyStg = (context) =>
    context.route('**/graphql', (route) =>
        new URL(route.request().url()).hostname.startsWith('stg.') ? route.continue() : route.abort());
const ready = (page) =>
    page.waitForFunction(() => window.smalruby && window.smalruby.vm && window.smalruby.vm.editingTarget, null, { timeout: 90000 });

const openStudent = async (session) => {
    const context = await browser.newContext({ viewport: { width: 1024, height: 600 }, locale: 'ja-JP' });
    await onlyStg(context);
    await context.addInitScript((saved) => window.localStorage.setItem('smalruby:classroom', JSON.stringify(saved)), session);
    const page = await context.newPage();
    await page.goto(`${BASE}?no_beforeunload=1&locale=ja&tab=ruby`, { waitUntil: 'domcontentloaded' });
    await ready(page);
    const connect = (how, domain, seat) =>
        page.evaluate(async ({ how, domain, seat, wanted }) => {
            const { vm } = window.smalruby;
            if (!vm.extensionManager.isExtensionLoaded('meshV2')) await vm.extensionManager.loadExtensionURL('meshV2');
            const ext = vm.runtime.peripheralExtensions.meshV2;
            ext.setDomain(domain);
            ext.setClassroomSeat({ seat, teacher: false });
            if (how === 'host') {
                ext.connect('meshV2_host');
            } else {
                const service = ext.meshService;
                const groups = how === 'list' ? await service.listGroups() : (await service.searchGroupsByNamePrefix(wanted)).filter((g) => g.domain === domain);
                ext.discoveredGroups = groups;
                ext.connect(groups[0].id);
            }
            for (let i = 0; i < 200 && ext.connectionState !== 'connected'; i++) await new Promise((r) => setTimeout(r, 100));
            const { meshId, hostHeartbeatInterval, memberHeartbeatInterval } = ext.meshService;
            return { state: ext.connectionState, node: meshId, interval: how === 'host' ? hostHeartbeatInterval : memberHeartbeatInterval };
        }, { how, domain, seat, wanted: openStudent.hostName });
    const disconnect = () => page.evaluate(() => window.smalruby.vm.runtime.peripheralExtensions.meshV2.disconnect());
    return { context, connect, disconnect };
};

const group = await api('POST', '/classroom-groups', { name: 'メッシュの様子の確認', year: 2026, studentCount: 5 });
let classroom = null;
try {
    classroom = await api('POST', '/classrooms', { className: 'メッシュの様子の確認', assignmentName: '通し', groupId: group.groupId });
    const { classroomId } = classroom;
    const joinCode = classroom.joinCode || (await api('GET', `/classrooms/${classroomId}`)).joinCode;
    const domain = joinCode.toLowerCase();
    const sessions = [];
    for (const seatNumber of [1, 2, 3]) {
        const session = await askAsStudent('POST', '/classrooms/join', { joinCode, seatNumber });
        sessions.push({ ...session, joinCode, seatNumber, groupId: group.groupId, role: 'student', joinedAt: new Date().toISOString() });
    }

    const context = await browser.newContext({ viewport: { width: 1300, height: 600 }, locale: 'ja-JP' });
    await onlyStg(context);
    await context.addInitScript((ahead) => {
        const Real = Date;
        window.Date = class extends Real {
            constructor(...args) {
                super(...(args.length ? args : [Real.now() + ahead]));
            }
            static now() {
                return Real.now() + ahead;
            }
        };
    }, CLOCK_AHEAD);
    // 確認用の先生は、ほかの確かめの課題をたくさん持っていて一覧が遅い（10 秒以上）。一覧だけ、この課題 1 つにする
    const row = await api('GET', `/classrooms/${classroomId}`);
    await context.route(/\/classrooms$/, (route) =>
        route.request().method() === 'GET'
            ? route.fulfill({ json: { classrooms: [row] }, headers: { 'Access-Control-Allow-Origin': '*' } })
            : route.fallback());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const reads = [];
    page.on('response', (response) => {
        if (/ConnectedNodes/.test(response.request().postData() || '')) reads.push(Date.now());
    });
    const [students] = await Promise.all([
        Promise.all(sessions.map(openStudent)),
        page.goto(`${BASE}?no_beforeunload=1&locale=ja&tab=ruby&devlogin=${encodeURIComponent(TOKEN)}`, { waitUntil: 'domcontentloaded' }),
    ]);
    await ready(page);
    await page.click(tid('classroom-teacher-menu-button'));
    await page.click(tid('classroom-teacher-menu-status-panel'));
    await page.locator(tid(`${PANEL}-assignment`)).selectOption(classroomId);
    await page.waitForFunction((s) => /3 \/ 5/.test(document.querySelector(s)?.textContent || ''), tid(`${PANEL}-seated`), { timeout: 30000 });

    const project = () => page.evaluate(() => {
        const { vm } = window.smalruby;
        const mesh = vm.runtime.peripheralExtensions.meshV2;
        return JSON.stringify([JSON.parse(vm.toJSON()).targets, [...vm.extensionManager._loadedExtensions.keys()],
            mesh ? [mesh.connectionState, mesh.meshService.groupId, mesh.meshService.meshId, mesh.meshService.isHost] : null]);
    });
    const read = () => page.evaluate((id) => {
        const text = (part) => document.querySelector(`[data-testid="${id}-${part}"]`)?.textContent || null;
        const missing = [...document.querySelectorAll(`[data-testid="${id}-mesh-missing"]`)].map((el) => el.textContent).join();
        return `${text('mesh')} [${missing}]${text('mesh-error') || ''}`;
    }, PANEL);
    const refresh = async () => {
        await page.click(tid(`${PANEL}-refresh`));
        await page.waitForFunction((s) => !document.querySelector(s).disabled, tid(`${PANEL}-refresh`));
        await sleep(200);
    };
    /** そうなるまで待ち、かかった秒数を返す。`seconds` を過ぎたら null。↻ は押さない。 */
    const until = async (wanted, seconds) => {
        const from = Date.now();
        while (Date.now() - from < seconds * 1000) {
            if ((await read()) === wanted) return Math.round((Date.now() - from) / 1000);
            await sleep(500);
        }
        return null;
    };
    const expectSoon = async (wanted, seconds, label) => {
        const took = await until(wanted, seconds);
        check(took !== null, label, took === null ? `${seconds} 秒たっても ${await read()}` : `${wanted} ${took} 秒`);
    };

    const untouched = await project();
    await refresh();
    check((await read()) === 'null []' && reads.length > 0, 'つながる前は、何も出ない（A1）');

    const host = await students[0].connect('host', domain, 1);
    openStudent.hostName = host.node.slice(0, 6); // 「なまえで探す」の 6 文字
    await refresh();
    check((await read()) === 'メッシュ 1 / 3 [2,3]', 'ホスト役を数え、まだの番号を出す（A1・A3）', `${await read()} ${JSON.stringify(host)}`);
    const [byList, byName] = await Promise.all([students[1].connect('list', domain, 2), students[2].connect('name', domain, 3)]);
    await refresh();
    check((await read()) === 'メッシュ 3 / 3 []', '一覧から入った生徒と「なまえで探す」の生徒も数える（A3）', `${await read()} ${byList.state} ${byName.state}`);
    check((await project()) === untouched, '先生の作品・拡張機能が変わらない（メッシュを使っていない先生・A7）');

    const teacher = await page.evaluate(async (code) => {
        const { vm } = window.smalruby;
        await vm.extensionManager.loadExtensionURL('meshV2');
        const ext = vm.runtime.peripheralExtensions.meshV2;
        ext.setDomain(code);
        ext.setClassroomSeat({ seat: null, teacher: true });
        ext.connect('meshV2_host');
        for (let i = 0; i < 200 && ext.connectionState !== 'connected'; i++) await new Promise((r) => setTimeout(r, 100));
        return ext.connectionState;
    }, domain);
    const connected = await project();
    await refresh();
    check(teacher === 'connected' && (await read()) === 'メッシュ 3 / 3 []', '先生がつないでも数えない（A4）', await read());

    const firstQuiet = reads.length;
    await students[1].disconnect();
    await expectSoon('メッシュ 2 / 3 [2]', READ_EVERY + 5, '自分で切った生徒は 30 秒以内に「まだ」になる（A5）');
    const interval = Math.max(host.interval, byList.interval, byName.interval);
    const limit = interval * 2.5 + READ_EVERY + 10;
    await students[2].context.close();
    await expectSoon('メッシュ 1 / 3 [2,3]', limit, `急に閉じた生徒は「まだ」になる（間隔 ${interval} 秒の 2.5 倍 + 読む間隔・A5）`);
    await students[1].connect('list', domain, 2).catch(() => null);
    await students[0].context.close();
    await expectSoon('メッシュ 0 / 3 [1,2,3]', limit, 'ホストを閉じると全員が「まだ」になり、札は消えない（A2・A5）');
    const gaps = reads.slice(firstQuiet).map((at, i) => at - reads[firstQuiet + i - 1]).filter((gap) => gap > 0);
    check(gaps.every((gap) => gap > (READ_EVERY - 2) * 1000), '30 秒に 1 回より多く読まない（A9）', gaps.map((g) => Math.round(g / 1000)).join());
    check((await project()) === connected, '先生の作品・拡張機能・メッシュの接続が変わらない（つないでいる先生・A7）');
    check(errors.length === 0, 'ページのエラーが無い', errors.join(' / ').slice(0, 200));
    await page.evaluate(() => window.smalruby.vm.runtime.peripheralExtensions.meshV2.disconnect());
    await sleep(1000);
} catch (error) {
    check(false, '途中で止まった', String(error.stack || error).split(TOKEN).join('***').split(encodeURIComponent(TOKEN)).join('***').slice(0, 500));
} finally {
    await browser.close();
    if (classroom) await api('DELETE', `/classrooms/${classroom.classroomId}`).catch((e) => check(false, '片づけ', e.message));
    await api('PATCH', `/classroom-groups/${group.groupId}`, { status: 'archived' }).catch((e) => check(false, '片づけ', e.message));
}
process.exit(failed ? 1 : 0);
