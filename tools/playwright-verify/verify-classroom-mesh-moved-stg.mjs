// メッシュにつながったまま別の課題へ移った生徒を、前の課題の「課題の状況」のパネルと映す画面で数えないこと（#5913）を、
// stg のクラスとメッシュ・本物の画面で確かめる。1〜2 分。
// 生徒 1（ホスト）と生徒 2 がつながり、生徒 3 は参加だけ。生徒 2 がクラスの画面の一覧から別の課題へ移り、また戻る。
// 使い方: node on-preview.mjs --pr <PR> verify-classroom-mesh-moved-stg.mjs（前提: .env の DEV_BYPASS_TOKEN。ログに出さない）
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { api, askAsStudent, BASE, browser, tid } from './classroom-lesson-kit.mjs';

const TOKEN = readFileSync(new URL('../../.env', import.meta.url), 'utf8')
    .match(/^DEV_BYPASS_TOKEN=(.+)$/m)[1].trim().replace(/^"|"$/g, '');
const SHOTS = fileURLToPath(new URL('../../tmp/verify-classroom-mesh-moved-stg/', import.meta.url));
mkdirSync(SHOTS, { recursive: true });
const NAME = 'メッシュと課題の移動の確認';
let failed = 0;
const check = (ok, label, detail = '') => {
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail === '' ? '' : ` — ${detail}`}`);
};
const openPage = async (context, query) => {
    const page = await context.newPage();
    page.setDefaultTimeout(45000);
    page.on('pageerror', (e) => check(false, 'ページのエラーが無い', e.message.slice(0, 200)));
    await page.goto(`${BASE}?no_beforeunload=1&locale=ja&tab=ruby${query}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.smalruby?.vm?.editingTarget, null, { timeout: 90000 });
    return page;
};
const newContext = async (width) => {
    const context = await browser.newContext({ viewport: { width, height: 600 }, locale: 'ja-JP' });
    await context.route('**/graphql', (route) =>
        new URL(route.request().url()).hostname.startsWith('stg.') ? route.continue() : route.abort());
    return context;
};

const group = await api('POST', '/classroom-groups', { name: NAME, year: 2026, studentCount: 5 });
const ids = [];
const shots = [];
try {
    for (const assignmentName of ['課題A', '課題B']) {
        ids.push((await api('POST', '/classrooms', { className: NAME, assignmentName, groupId: group.groupId })).classroomId);
    }
    const [a, b] = ids;
    const rows = await Promise.all(ids.map((id) => api('GET', `/classrooms/${id}`)));
    const { joinCode } = rows[0];
    const domain = joinCode.toLowerCase();
    const sessions = await Promise.all([1, 2, 3].map(async (seatNumber) => ({
        ...(await askAsStudent('POST', '/classrooms/join', { joinCode, seatNumber })),
        joinCode, seatNumber, groupId: group.groupId, role: 'student', joinedAt: new Date().toISOString(),
    })));

    const openStudent = async (session) => {
        const context = await newContext(1024);
        await context.addInitScript((saved) => {
            if (location.protocol !== 'https:' && location.protocol !== 'http:') return; // 開く前の空のページ
            if (!localStorage.getItem('smalruby:classroom')) localStorage.setItem('smalruby:classroom', JSON.stringify(saved));
        }, session);
        const page = await openPage(context, '');
        shots.push([`student-${session.seatNumber}`, page]);
        return page;
    };
    const connect = (page, seat, host) =>
        page.evaluate(async ({ domain, seat, host }) => {
            const { vm } = window.smalruby;
            if (!vm.extensionManager.isExtensionLoaded('meshV2')) await vm.extensionManager.loadExtensionURL('meshV2');
            const ext = vm.runtime.peripheralExtensions.meshV2;
            ext.setDomain(domain);
            ext.setClassroomSeat({ seat, teacher: false });
            if (host) {
                ext.connect('meshV2_host');
            } else {
                ext.discoveredGroups = await ext.meshService.listGroups();
                ext.connect(ext.discoveredGroups[0].id);
            }
            for (let i = 0; i < 200 && ext.connectionState !== 'connected'; i++) await new Promise((r) => setTimeout(r, 100));
            return ext.connectionState;
        }, { domain, seat, host });

    // 確認用の先生は課題をたくさん持っていて一覧が遅い。一覧だけ、この 2 つにする
    const teacher = await newContext(1300);
    await teacher.route(/\/classrooms$/, (route) =>
        route.request().method() === 'GET'
            ? route.fulfill({ json: { classrooms: rows }, headers: { 'Access-Control-Allow-Origin': '*' } })
            : route.fallback());
    const devlogin = `&devlogin=${encodeURIComponent(TOKEN)}`;
    const [host, mover, panel, screen] = await Promise.all([
        openStudent(sessions[0]), openStudent(sessions[1]), openPage(teacher, devlogin), openPage(teacher, devlogin),
    ]);
    shots.push(['panel', panel], ['screen', screen]);
    check((await connect(host, 1, true)) === 'connected', '生徒 1 がホストになる');
    check((await connect(mover, 2, false)) === 'connected', '生徒 2 が入る');

    await panel.click(tid('classroom-teacher-menu-button'));
    await panel.click(tid('classroom-teacher-menu-status-panel'));
    await panel.locator(tid('classroom-teacher-panel-assignment')).selectOption(a);
    for (const id of ['classroom-teacher-menu-button', 'classroom-teacher-menu-class-list', `classroom-class-open-${group.groupId}`,
        'classroom-board-tab-classwork', `classroom-board-row-toggle-${a}`, `classroom-board-open-${a}`, 'classroom-detail-project',
        'classroom-projection-mesh-button']) await screen.click(tid(id));

    const read = (page, count, missing) =>
        page.evaluate(([c, m]) => {
            const text = (document.querySelector(c)?.textContent.match(/メッシュ [-\d]+ \/ [-\d]+/) || ['なし'])[0];
            return `${text} [${[...document.querySelectorAll(m)].map((el) => el.textContent).join()}]`;
        }, [tid(count), tid(missing)]);
    const SCREENS = [
        ['パネル', () => read(panel, 'classroom-teacher-panel-mesh', 'classroom-teacher-panel-mesh-missing')],
        ['映す画面', () => read(screen, 'classroom-projection-mesh', 'classroom-projection-mesh-missing')],
    ];
    /** 両方の画面が 60 秒以内にそうなるか。読み直しのボタンは押さない。 */
    const expectBoth = (wanted, label) => Promise.all(SCREENS.map(async ([name, now]) => {
        const from = Date.now();
        while ((await now()) !== wanted && Date.now() - from < 60000) await new Promise((r) => setTimeout(r, 500));
        check((await now()) === wanted, `${name}: ${label}`, `${await now()} ${Math.round((Date.now() - from) / 1000)} 秒`);
    }));
    const moveTo = async (id) => {
        const list = mover.locator(tid('classroom-open-class-assignments'));
        // 移ったあとは、クラスの画面が開いたまま
        if (!(await list.isVisible())) await mover.click(tid('classroom-menu-button'));
        await list.click();
        await mover.waitForSelector(tid('class-assignments-list'));
        const row = mover.locator(tid(`class-assignment-row-${id}`));
        const today = mover.locator(tid('class-assignments-today-open'));
        const past = mover.locator(tid('class-assignments-past-toggle'));
        if (!(await row.isVisible()) && (await past.isVisible())) await past.click();
        await ((await row.isVisible()) ? row : today).click();
        // 作品を変えていれば確認が出る。変えていなければ、すぐ移る
        const moved = mover.waitForFunction((to) => JSON.parse(localStorage.getItem('smalruby:classroom')).classroomId === to, id);
        const confirm = mover.locator(tid('class-assignment-switch-move'));
        await Promise.race([moved, confirm.waitFor().then(() => confirm.click(), () => {})]);
        await moved;
    };
    const meshState = () => mover.evaluate(() => window.smalruby.vm.runtime.peripheralExtensions.meshV2.connectionState);

    await expectBoth('メッシュ 2 / 3 [3]', '移る前は、つながっている 2 人を数える');
    await moveTo(b);
    check((await meshState()) === 'connected', '別の課題へ移っても、メッシュはつながったまま');
    await expectBoth('メッシュ 1 / 2 [3]', '移った生徒を、分子・分母・まだの番号のどれにも入れない');
    check((await meshState()) === 'connected', '数が減ったあとも、メッシュはつながったまま');
    await Promise.all([panel, screen].map((page, i) => page.screenshot({ path: `${SHOTS}moved-${['panel', 'screen'][i]}.png` })));
    await moveTo(a);
    await expectBoth('メッシュ 2 / 3 [3]', '戻ってきたら、また数える');
    await Promise.all([mover, host].map((page) => page.evaluate(() => window.smalruby.vm.runtime.peripheralExtensions.meshV2.disconnect())));
    await new Promise((r) => setTimeout(r, 1000));
} catch (error) {
    check(false, '途中で止まった', String(error.stack || error).split(TOKEN).join('***').split(encodeURIComponent(TOKEN)).join('***').slice(0, 500));
    await Promise.all(shots.map(([name, page]) => page.screenshot({ path: `${SHOTS}fail-${name}.png` }).catch(() => {})));
} finally {
    await browser.close();
    for (const id of ids) await api('DELETE', `/classrooms/${id}`).catch((e) => check(false, '片づけ', e.message));
    await api('PATCH', `/classroom-groups/${group.groupId}`, { status: 'archived' }).catch((e) => check(false, '片づけ', e.message));
}
process.exit(failed ? 1 : 0);
