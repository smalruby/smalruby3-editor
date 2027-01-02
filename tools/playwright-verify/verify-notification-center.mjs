/**
 * お知らせセンター（ベル）の確かめ (EPIC #1111・#5981)。
 *
 * 画面の大きさ 3 つ（1300×600・1024×600・667×320）× 言葉 3 つ（日本語・ひらがな・英語）で、見出し・説明・全件のページ・
 * 行き先が無い理由を開き、収まり（パネルが画面の中・スクロールは一覧か本文だけ・青いボタンと ⋮ がいつも押せる）を測る。
 * あわせて、先生メニューの「!」・既読の送り直し・書きかけがあるときの確認・ログアウトで端末から消えることを見る。
 * band は、大事なお知らせの帯（#5982）: どの画面でもヘッダーのすぐ下・行の数・本文に重ならないこと、×・［くわしく］・
 * 「ほか N 件」・もう 1 つのブラウザ・保存の失敗・終わりの時刻・ログイン画面を見る。
 * two-tabs は、同じブラウザの 2 つのタブ（#6287）: 片方で閉じた帯が、もう片方でお知らせを読んでも、開き直して戻らないことを見る。
 * classroom の API は route interception で答えるので、ログインも stg も要らない。1 つでも外れたら exit 1。
 *
 *   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-notification-center.mjs
 * 最後に layout・flow・band（帯の収まり）・band-flow（帯の動き）・two-tabs のどれかを付けると、その部分だけを流す。LOCALES=ja で言葉を絞る。
 * 分けて 2 本ずつ並べると早い。
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://localhost:8601';
const SHOT_DIR = process.env.SHOT_DIR || resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'tmp');
mkdirSync(SHOT_DIR, { recursive: true });
const SIZES = [[1300, 600], [1024, 600], [667, 320]];
const T = 20000;
const KEY = 'smalruby:classroomNotifications';
const LOCALES = (process.env.LOCALES || 'ja,ja-Hira,en').split(',');
const only = process.argv[2];
const part = (name) => !only || only === name;

let failed = 0;
const check = (name, ok, detail = '') => {
    if (!ok) failed += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};

const iso = (days) => new Date(Date.now() + days * 86400000).toISOString();
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
// だれのものか分かるトークン（端末の控えは、先生の ID があるときだけ残る）。
const TOKEN = `${b64({ alg: 'none' })}.${b64({ sub: 'teacher-1', email: 'teacher@example.com', exp: 4e9 })}.x`;
const classroom = (classroomId, assignmentName) => ({
    classroomId, assignmentName, joinCode: `abc${classroomId}`, className: '技術', studentCount: 20,
    googleClassroomCourseId: null, coTeacherEmails: [], groupId: 'g1', topic: null, hasAssignment: true,
    status: 'active', role: 'owner', createdAt: iso(-10), sortDate: iso(-2), expiresAt: iso(80), meshGroupLimit: 6,
});
const group = { groupId: 'g1', name: '技術', year: 2026, section: '2年1組', status: 'active', schemaVersion: 2, topics: [] };
const LONG = Array.from({ length: 14 }, (_, i) => `${i + 1} 行目。長いお知らせの本文です。本文だけがスクロールします。`).join('\n');

const makeState = () => ({
    classrooms: [classroom('c1', '迷路'), classroom('c2', 'チャット')],
    failMarks: false,
    // 印をサーバーが覚える（ほかのブラウザにも返す）。
    keepMarks: false,
    marks: [],
    members: [],
    reads: 0,
    personal: [
        {
            notificationId: 'share', type: 'share_suggestion', title: 'この課題を「みんなの課題」に共有しませんか？',
            body: '「迷路」は、ほかの先生の授業にも役立ちそうです。よければ「みんなの課題」に共有してください。共有するかどうかは、先生が決めます。',
            link: { kind: 'classroom', classroomId: 'c1' }, readAt: null, createdAt: iso(-3),
        },
        { notificationId: 'gone', type: 'shared_recommended', title: '投稿がおすすめに選ばれました', body: 'みんなの課題の「迷路」が、おすすめに選ばれました。', link: { kind: 'shared-mine', sharedId: 's-gone' }, readAt: null, createdAt: iso(-4) },
        { notificationId: 'nolink', type: 'admin_message', title: 'リンクの無いお知らせ', body: 'お問い合わせに答えました。', link: null, readAt: iso(-4), createdAt: iso(-5) },
        ...Array.from({ length: 12 }, (_, i) => ({
            notificationId: `old${i}`, type: 'admin_message', title: `前のお知らせ ${i + 1}`, body: '前に届いたお知らせです。', link: null,
            readAt: i < 7 ? null : iso(-9), createdAt: iso(-10 - i),
        })),
    ],
    broadcasts: [
        { notificationId: 'stop', category: 'important', title: '1月10日（日）22:00〜23:00 メンテナンスで止まります', body: LONG, link: null, startsAt: iso(-1), endsAt: iso(9), readAt: null, dismissedAt: null, createdAt: iso(-1) },
        { notificationId: 'new', category: 'news', title: '使い方のページができました', body: 'クラス管理のはじめ方を、画面の絵で説明しています。', link: { kind: 'guide', path: '/guide/classroom/' }, startsAt: iso(-2), endsAt: iso(20), readAt: null, dismissedAt: null, createdAt: iso(-2) },
    ],
});
let state = makeState();

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false', args: ['--disable-dev-shm-usage'] });
const context = await browser.newContext({ locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
const stub = (target) => target.route((url) => /classroom/.test(url.host), (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const id = (path.match(/\/classrooms\/(c\d)/) || [])[1];
    const json = (value, status = 200) => route.fulfill({ json: value, status });
    if (/\/mark(-read)?$/.test(path)) {
        const mark = request.method() === 'POST' ? request.postDataJSON() : null;
        if (mark) state.marks.push({ path, ...mark });
        if (mark && state.keepMarks && !state.failMarks) {
            const at = iso(0);
            state.broadcasts = state.broadcasts.map((n) => (mark.notificationIds.includes(n.notificationId)
                ? { ...n, readAt: mark.read ? at : n.readAt, dismissedAt: mark.dismissed ? at : n.dismissedAt }
                : n));
        }
        return state.failMarks ? json({ error: 'x' }, 500) : json({ updated: 1 });
    }
    if (/\/notifications$/.test(path)) {
        if (request.method() === 'GET') state.reads += 1;
        return json({ notifications: state.personal, unreadCount: 99, broadcasts: state.broadcasts });
    }
    if (/\/shared-assignments\/s-gone$/.test(path)) return json({ error: 'not found' }, 404);
    if (/\/shared-assignments/.test(path)) return json({ items: [] });
    if (/\/kick-requests/.test(path)) return json({ requests: [] });
    if (/\/classroom-groups$/.test(path)) return json({ groups: [group] });
    // ［いまの様子］: 40 席のうち 28 席が c1 を開いている。
    if (/\/presence$/.test(path)) return json({ seats: Array.from({ length: 28 }, (_, i) => ({ seatNumber: i + 1, classroomId: 'c1' })) });
    if (/\/classrooms$/.test(path)) return json({ classrooms: state.classrooms });
    if (/\/members$/.test(path)) return json({ members: state.members });
    if (/\/submissions$/.test(path)) return json({ submissions: [] });
    if (/\/assignment$/.test(path)) return json({ assignment: { pages: [{ text: 'はじめの説明' }] } });
    if (id && /\/c\d$/.test(path)) return json(state.classrooms.find((c) => c.classroomId === id) || {});
    return json({});
});
const page = await context.newPage();
page.on('pageerror', (e) => check('pageerror', false, e.message));
await stub(page);

const tid = (id) => `[data-testid="${id}"]`;
const has = async (id) => !!(await page.$(tid(id)));
const wait = (id) => page.waitForSelector(tid(id), { timeout: T });
const gone = (id) => page.waitForSelector(tid(id), { state: 'detached', timeout: T });
const click = (id) => page.locator(tid(id)).first().click({ timeout: T });
const shot = (name) => page.screenshot({ path: resolve(SHOT_DIR, `notification-${name}.png`) });
const focused = () => page.evaluate(() => document.activeElement?.getAttribute('data-testid') || document.activeElement?.tagName);
const until = (fn, arg) => page.waitForFunction(fn, arg, { timeout: T });

/** 箱の大きさと、スクロールの要・不要、真ん中が見えていて押せるか。 */
const box = (id) => page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return {
        top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right),
        scroll: el.scrollHeight, client: el.clientHeight, over: el.scrollWidth > el.clientWidth + 1,
        pressable: !!hit && (el.contains(hit) || hit.contains(el)), h: window.innerHeight, w: window.innerWidth,
    };
}, tid(id));
const inside = (b) => !!b && b.top >= 0 && b.left >= 0 && b.bottom <= b.h && b.right <= b.w;

const open = async (locale) => {
    await page.goto(`${BASE}/?no_beforeunload=1&class_hours=off&locale=${locale}&devlogin=${TOKEN}`, { waitUntil: 'load' });
    await page.waitForSelector(tid('settings-menu'), { timeout: 60000 });
    await wait('classroom-teacher-menu-button');
};
const openClassManagement = async () => {
    await click('classroom-teacher-menu-button');
    await click('classroom-teacher-menu-class-list');
    await wait('classroom-class-open-g1');
};
const closePanel = async () => {
    if (await has('classroom-notification-detail')) await click('classroom-notification-close');
    else if (await has('classroom-notifications-panel')) await click('classroom-notifications-button');
};
const toClassList = async () => {
    await closePanel();
    if (await has('classroom-class-open-g1')) return;
    await click((await has('classroom-breadcrumb-top')) ? 'classroom-breadcrumb-top' : 'classroom-breadcrumb-class-list');
    await wait('classroom-class-open-g1');
};

const layout = async (locale) => {
    await page.setViewportSize({ width: 1300, height: 600 });
    await open(locale);
    await openClassManagement();
    for (const [width, height] of SIZES) {
        const at = `${locale} ${width}x${height}`;
        await page.setViewportSize({ width, height });
        check(`${at}: バッジは 9+`, (await page.textContent(tid('classroom-notifications-badge'))) === '9+');
        await shot(`bell-${locale}-${width}`);
        await click('classroom-notifications-button');
        const panel = await box('classroom-notifications-panel');
        check(`${at}: 一覧が画面の中`, inside(panel) && !panel.over, JSON.stringify(panel));
        check(`${at}: 5 件`, (await page.locator('[data-testid^="classroom-notification-item-"]').count()) === 5);
        check(`${at}: 見出し 3 つ`, (await page.locator('[data-testid^="classroom-notifications-section-"]').count()) === 3);
        await shot(`list-${locale}-${width}`);
        await click('classroom-notifications-menu-button');
        const all = await box('classroom-notifications-open-all');
        check(`${at}: ⋮ のメニューが切れない`, inside(all) && all.pressable, JSON.stringify(all));
        await shot(`menu-${locale}-${width}`);
        await page.keyboard.press('Escape');

        for (const id of ['stop', 'share', 'gone', 'new']) {
            await click(`classroom-notification-item-${id}`);
            const foot = id === 'gone' ? 'classroom-notification-reason' : 'classroom-notification-go';
            if (id !== 'stop') await wait(foot);
            const shown = await box('classroom-notifications-panel');
            const body = await box('classroom-notification-detail-body');
            const end = id === 'stop' ? shown : await box(foot);
            check(`${at}: 説明 ${id} が収まり、ボタン（理由）が見える`, inside(shown) && !body.over && inside(end) && end.pressable,
                `panel.bottom=${shown.bottom}/${shown.h} foot.bottom=${end.bottom} body=${body.scroll}/${body.client}`);
            if (id === 'stop') check(`${at}: 長い本文は、本文だけがスクロール`, body.scroll > body.client && shown.scroll <= shown.client + 1);
            await shot(`detail-${id}-${locale}-${width}`);
            await page.keyboard.press('Escape');
            await gone('classroom-notification-detail');
        }
        await page.mouse.click(20, height - 20);
        check(`${at}: 外側を押すと閉じる`, !(await has('classroom-notifications-panel')));

        await click('classroom-notifications-button');
        await click('classroom-notifications-menu-button');
        await click('classroom-notifications-open-all');
        await wait('classroom-notifications-page');
        await shot(`page-${locale}-${width}`);
        await click('classroom-notification-page-item-stop');
        const back = await box('classroom-notification-back');
        const body = await box('classroom-notification-detail-body');
        const pageDetail = await box('classroom-notification-detail');
        check(`${at}: 全件のページの説明が収まる`, inside(back) && inside(pageDetail), `detail.bottom=${pageDetail.bottom}/${pageDetail.h} body=${body.scroll}/${body.client}`);
        await shot(`page-detail-${locale}-${width}`);
        await page.keyboard.press('Escape');
        await toClassList();
        // 読んだ分を戻す（次の大きさでも 9+ になるように）。
        await page.evaluate((key) => localStorage.removeItem(key), KEY);
        await page.setViewportSize({ width: 1300, height: 600 });
        await open(locale);
        await openClassManagement();
    }
};

const flow = async () => {
    await page.setViewportSize({ width: 1300, height: 600 });
    state = makeState();
    state.failMarks = true;
    await open('ja');
    await wait('classroom-teacher-menu-badge');
    check('先生メニューを開く前に「!」が出て、取得は 1 回', state.reads === 1, `reads=${state.reads}`);
    await openClassManagement();
    check('クラス管理を開いても、1 分以内は取り直さない', state.reads === 1, `reads=${state.reads}`);

    // 保存できない既読は端末に残り、読み直しても既読のまま。
    await click('classroom-notifications-button');
    await click('classroom-notification-item-share');
    await wait('classroom-notification-go');
    check('説明を開くと題へフォーカス', (await focused()) === 'H2');
    check('使うのは［共有の画面を開く］', (await page.textContent(tid('classroom-notification-go'))) === '共有の画面を開く');
    await page.waitForTimeout(300);
    const kept = await page.evaluate((key) => localStorage.getItem(key), KEY);
    check('保存できなかった既読が、端末に残る（メールアドレスは無い）', JSON.parse(kept).marks.length === 1 && !kept.includes('example.com'));
    await click('classroom-notification-back');
    check('戻ると、押した項目へフォーカス', (await focused()) === 'classroom-notification-item-share');
    state.failMarks = false;
    state.marks = [];
    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), at: null })), KEY);
    await open('ja');
    await openClassManagement();
    await click('classroom-notifications-button');
    check('読み直しても既読のまま、送り直した',
        !(await page.$(`${tid('classroom-notification-item-share')} ${tid('classroom-notification-unread-dot')}`)) &&
        state.marks.some((m) => m.notificationIds.includes('share')));

    // 共有のすすめ → 共有の画面。
    await click('classroom-notification-item-share');
    await click('classroom-notification-go');
    await wait('classroom-phase-share-step');
    check('共有のすすめ → 共有の画面。パネルは閉じる', !(await has('classroom-notifications-panel')));
    await shot('share-step');
    await toClassList();

    // 新しいタブ。
    await click('classroom-notifications-button');
    await click('classroom-notification-item-new');
    const link = page.locator(tid('classroom-notification-go'));
    check('使い方のページは新しいタブ', (await link.getAttribute('target')) === '_blank' && (await link.getAttribute('href')) === 'https://smalruby.app/guide/classroom/');
    await closePanel();

    // すべて既読: ベルと「!」の両方。全員へと個別を分けて送る。
    await click('classroom-notifications-button');
    await click('classroom-notifications-menu-button');
    state.marks = [];
    await click('classroom-notifications-mark-all-read');
    await gone('classroom-notifications-badge');
    await page.waitForTimeout(300);
    check('すべて既読は、id を渡して両方の API へ', state.marks.length === 2 && state.marks.every((m) => m.notificationIds.length > 0),
        JSON.stringify(state.marks.map((m) => [m.path.split('/').slice(-2).join('/'), m.notificationIds.length])));
    await click('classroom-notifications-button');

    // 書きかけの説明がある課題から、ほかの課題のお知らせへ。
    state.personal = [
        { notificationId: 'to-c2', type: 'admin_message', title: 'チャットについて', body: '課題「チャット」のことです。', link: { kind: 'classroom', classroomId: 'c2' }, readAt: null, createdAt: iso(-1) },
        { notificationId: 'to-c1', type: 'admin_message', title: '迷路について', body: '課題「迷路」のことです。', link: { kind: 'classroom', classroomId: 'c1' }, readAt: null, createdAt: iso(-2) },
    ];
    await page.evaluate((key) => localStorage.removeItem(key), KEY);
    await open('ja');
    await openClassManagement();
    await click('classroom-class-open-g1');
    await wait('classroom-board');
    await click('classroom-board-tab-classwork');
    await click('classroom-board-row-toggle-c1');
    await click('classroom-board-open-c1');
    await click('classroom-tab-description');
    const TEXT = 'textarea[data-testid^="classroom-assignment-page-text"]';
    await until((s) => document.querySelector(s)?.value === 'はじめの説明', TEXT);
    await page.locator(TEXT).first().fill('書きかけ');
    const press = async (id) => {
        await click('classroom-notifications-button');
        await click(`classroom-notification-item-${id}`);
        await click('classroom-notification-go');
    };
    await press('to-c1');
    await gone('classroom-notifications-panel');
    check('いま開いている課題: 聞かずに閉じ、書きかけが残る', !(await has('classroom-close-row-discard-message')) && (await page.inputValue(TEXT)) === '書きかけ');
    await press('to-c2');
    await wait('classroom-close-row-discard-message');
    check('ほかの課題: 聞く。パネルは閉じる', !(await has('classroom-notifications-panel')));
    await shot('leave-question');
    await click('classroom-close-row-discard-cancel');
    check('［キャンセル］のあと、フォーカスはベル', (await focused()) === 'classroom-notifications-button', await focused());
    await click('classroom-notifications-button');
    check('次にベルを押すと、同じ説明から', ((await page.textContent(tid('classroom-notification-detail'))) || '').includes('チャットについて'));
    await closePanel();
    await click('classroom-notifications-button');
    check('ふつうに閉じたあとは、一覧から', !(await has('classroom-notification-detail')));
    await closePanel();
    // 開いたあとで無くなった行き先。
    await click('classroom-notifications-button');
    await click('classroom-notification-item-to-c2');
    await wait('classroom-notification-go');
    state.classrooms = [state.classrooms[0]];
    await click('classroom-notification-go');
    await wait('classroom-notification-reason');
    check('押したときに無くなっていたら、聞かずに理由へ変わる', !(await has('classroom-close-row-discard-message')));
    await shot('reason-after-press');
    await closePanel();

    // ログアウト。
    await click('classroom-avatar-button');
    await click('classroom-teacher-logout');
    if (await has('classroom-logout-confirm-ok')) await click('classroom-logout-confirm-ok');
    await until((key) => localStorage.getItem(key) === null, KEY);
    check('ログアウトで、端末から消える', true);
};

const BAND = 'classroom-important-band';
// 題は 40 字まで送れる（いちばん長い形）。
const TITLE_40 = '1月10日（日）夜22時から23時まで、点検のためクラス管理が止まります。ご注意';
const notice = (notificationId, title, startsAt, over = {}) => ({
    notificationId, category: 'important', title, body: LONG, link: null, startsAt, endsAt: iso(9),
    readAt: null, dismissedAt: null, createdAt: startsAt, ...over,
});
const bandState = (broadcasts) => ({
    ...makeState(),
    classrooms: [{ ...classroom('c1', '迷路'), studentCount: 40 }, classroom('c2', 'チャット')],
    members: Array.from({ length: 40 }, (_, i) => ({ memberId: `seat-${String(i + 1).padStart(2, '0')}`, seatNumber: i + 1 })),
    personal: [],
    keepMarks: true,
    broadcasts,
});
/** 帯・ヘッダー・本文の並びと、題の行の数。 */
const measureBand = () => page.evaluate((band) => {
    const q = (id) => document.querySelector(`[data-testid="${id}"]`);
    const rect = (el) => el.getBoundingClientRect();
    const title = q(`${band}-title`);
    const main = q('classroom-teacher-modal').querySelector('main');
    return {
        header: Math.round(rect(q('classroom-teacher-header')).bottom), top: Math.round(rect(q(band)).top),
        bottom: Math.round(rect(q(band)).bottom), height: Math.round(rect(q(band)).height),
        main: Math.round(rect(main).top), mainBottom: Math.round(rect(main).bottom), h: window.innerHeight,
        lines: Math.round(rect(title).height / parseFloat(getComputedStyle(title).lineHeight)),
        cut: title.scrollWidth > title.clientWidth + 1 || title.scrollHeight > title.clientHeight + 1,
        wide: document.scrollingElement.scrollWidth > window.innerWidth,
    };
}, BAND);

const bandLayout = async (locale) => {
    await page.setViewportSize({ width: 1300, height: 600 });
    state = bandState([notice('first', TITLE_40, iso(-1)), notice('second', '2 つめ', iso(-2)), notice('third', '3 つめ', iso(-3))]);
    await open(locale);
    await openClassManagement();
    const screen = async (name, extra) => {
        for (const [width, height] of SIZES) {
            await page.setViewportSize({ width, height });
            await page.waitForTimeout(200);
            const at = `帯 ${locale} ${width}x${height} ${name}`;
            const m = await measureBand();
            const buttons = await Promise.all(['more', 'detail', 'close'].map((id) => box(`${BAND}-${id}`)));
            check(`${at}: ヘッダーのすぐ下で、本文に重ならない`,
                m.top >= m.header && m.top - m.header <= 8 && m.bottom <= m.main && m.mainBottom <= m.h && !m.wide, JSON.stringify(m));
            check(`${at}: ${width < 1024 ? '2 行まで' : '1 行'}・題が切れない・ボタンを押せる`,
                m.lines <= (width < 1024 ? 2 : 1) && !m.cut && buttons.every((b) => inside(b) && b.pressable));
            if (extra) await extra(at);
            await shot(`band-${name}-${locale}-${width}`);
        }
        await page.setViewportSize({ width: 1300, height: 600 });
    };
    await screen('class-list');
    await click('classroom-class-open-g1');
    await wait('classroom-board');
    // 帯のぶん低くなっても、一覧の行・席・採点簿の表に届いて押せる（中の枠の高さも見る）。
    const reach = (ids, frame) => async (at) => {
        for (const id of ids) {
            await page.locator(tid(id)).first().scrollIntoViewIfNeeded();
            const target = await box(id);
            check(`${at}: ${id} に届いて押せる`, inside(target) && target.pressable, JSON.stringify(target));
        }
        const height = await page.evaluate((sel) => document.querySelector(sel).clientHeight, frame);
        check(`${at}: 中の枠がつぶれない`, height >= 60, `${height}px`);
        await page.locator(tid(ids[0])).first().scrollIntoViewIfNeeded();
    };
    const IN_TABS = {
        classwork: reach(['classroom-board-row-toggle-c1'], tid('classroom-board-list')),
        now: reach(['classroom-board-now-seat-1', 'classroom-board-now-seat-28'], '[class*="presence-grid-frame"]'),
        grading: reach(['classroom-gradebook-open-c1'], '[class*="eval-matrix-wrapper"]'),
    };
    for (const tab of ['stream', 'classwork', 'now', 'grading']) {
        await click(`classroom-board-tab-${tab}`);
        await page.waitForTimeout(300);
        await screen(tab, IN_TABS[tab]);
    }
    await click('classroom-board-tab-classwork');
    await click('classroom-board-row-toggle-c1');
    await click('classroom-board-open-c1');
    await click('classroom-tab-members');
    await wait('classroom-member-seat-40');
    await screen('members', async (at) => {
        for (const id of ['classroom-member-seat-01', 'classroom-member-seat-40']) {
            await page.locator(tid(id)).first().scrollIntoViewIfNeeded();
            const seat = await box(id);
            check(`${at}: ${id} を押せる`, inside(seat) && seat.pressable, JSON.stringify(seat));
        }
        await page.locator(tid('classroom-member-seat-01')).first().scrollIntoViewIfNeeded();
    });
    await click('classroom-notifications-button');
    await click('classroom-notifications-menu-button');
    await click('classroom-notifications-open-all');
    await wait('classroom-notifications-page');
    await screen('page');
    // 1 件だけのとき（合意した絵と同じ形）。
    await toClassList();
    await click(`${BAND}-close`);
    await click(`${BAND}-close`);
    await page.waitForTimeout(600);
    check(`帯 ${locale}: 1 件だけなら「ほか N 件」は出ない`, !(await has(`${BAND}-more`)) && (await has(BAND)));
};

const bandFlow = async () => {
    await page.setViewportSize({ width: 1300, height: 600 });
    const title = async (p = page) => ((await p.$(tid(BAND))) ? p.textContent(tid(`${BAND}-title`)) : null);
    const stop = () => notice('stop', '今夜 22:00 から 1 時間、クラス管理が止まります', iso(-1));
    const reload = async (p = page) => {
        // 1 分より前に取ったことにして、開き直す。
        await p.evaluate((key) => {
            const cache = JSON.parse(localStorage.getItem(key));
            if (cache) localStorage.setItem(key, JSON.stringify({ ...cache, at: null }));
        }, KEY);
        await p.goto('about:blank');
    };
    await open('ja');
    await page.evaluate((key) => localStorage.removeItem(key), KEY);

    state = bandState([]);
    await open('ja');
    await openClassManagement();
    await page.waitForTimeout(500);
    const empty = await page.evaluate((sel) => document.querySelector(sel).getBoundingClientRect().height, tid('classroom-teacher-band'));
    check('帯 0 件: 何も出ず、高さ 0', !(await has(BAND)) && empty === 0);
    await page.evaluate((key) => localStorage.removeItem(key), KEY);

    state = bandState([notice('old', '前から出ているお知らせ', iso(-3)), stop()]);
    await open('ja');
    // もう 1 つのブラウザ（同じ先生）。先に読んでおく。
    const other = await browser.newContext({ locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
    const page2 = await other.newPage();
    await stub(page2);
    const open2 = async () => {
        await page2.goto(`${BASE}/?no_beforeunload=1&class_hours=off&locale=ja&devlogin=${TOKEN}`, { waitUntil: 'load' });
        await page2.locator(tid('classroom-teacher-menu-button')).click({ timeout: 60000 });
        await page2.locator(tid('classroom-teacher-menu-class-list')).click({ timeout: T });
        await page2.waitForSelector(tid('classroom-class-open-g1'), { timeout: T });
    };
    await open2();
    await page2.waitForSelector(tid(BAND), { timeout: T });
    check('帯: もう 1 つのブラウザにも出る', (await title(page2)).startsWith('今夜'));

    await openClassManagement();
    check('帯: 出し始めた日が新しい 1 件と「ほか 1 件」',
        (await title()).startsWith('今夜') && (await page.textContent(tid(`${BAND}-more`))) === 'ほか 1 件');
    await shot('band-two');
    await click(`${BAND}-detail`);
    check('［くわしく］: 説明が開き、帯は残る', (await has('classroom-notification-detail')) && (await title()).startsWith('今夜'));
    await shot('band-detail');
    await page.keyboard.press('Escape');
    check('Esc で一覧へ', !(await has('classroom-notification-detail')) && (await has('classroom-notifications-panel')));
    await page.keyboard.press('Escape');
    check('もう一度 Esc で閉じ、フォーカスは［くわしく］', (await focused()) === `${BAND}-detail`, await focused());
    await page.focus(tid(`${BAND}-more`));
    await page.keyboard.press('Enter');
    check('キーボードで「ほか 1 件」: フォーカスはパネルの見出しへ', (await focused()) === 'classroom-notifications-heading', await focused());
    await page.keyboard.press('Escape');
    check('Esc で閉じ、フォーカスは「ほか 1 件」', (await focused()) === `${BAND}-more`, await focused());
    await click(`${BAND}-more`);
    check('「ほか 1 件」は一覧を開く', (await has('classroom-notifications-panel')) && !(await has('classroom-notification-detail')));
    await click('classroom-notifications-menu-button');
    await click('classroom-notifications-mark-all-read');
    await gone('classroom-notifications-badge');
    check('すべて既読にしても、帯は残る', (await title()).startsWith('今夜'));
    await closePanel();

    state.marks = [];
    await page.locator(tid(`${BAND}-close`)).dblclick();
    check('× は 1 件だけ（ダブルクリックでも）。次の 1 件が出る', (await title()) === '前から出ているお知らせ' && !(await has(`${BAND}-more`)));
    await page.waitForTimeout(300);
    check('閉じた印は、既読と一緒に送る', state.marks.length === 1 && state.marks[0].read === true && state.marks[0].dismissed === true, JSON.stringify(state.marks));
    await reload(page2);
    await open2();
    await page2.waitForFunction(([sel, text]) => document.querySelector(sel)?.textContent === text, [tid(`${BAND}-title`), '前から出ているお知らせ'], { timeout: T });
    check('もう 1 つのブラウザでも、次に取ったときに消える', true);
    await other.close();

    // 保存に失敗しても、開き直して消えたまま。送り直す。
    state.failMarks = true;
    await page.waitForTimeout(600);
    await click(`${BAND}-close`);
    await gone(BAND);
    await page.waitForTimeout(100);
    check('最後の 1 件を閉じると、フォーカスは画面へ', (await focused()) === 'MAIN', await focused());
    await click('classroom-notifications-button');
    check('閉じても、一覧には残る', (await page.locator('[data-testid^="classroom-notification-item-"]').count()) === 2);
    await closePanel();
    await page.waitForTimeout(300);
    state.failMarks = false;
    state.marks = [];
    await reload();
    await open('ja');
    await openClassManagement();
    await page.waitForTimeout(500);
    check('保存に失敗しても、開き直して消えたまま。送り直した', !(await has(BAND)) && state.marks.some((m) => m.dismissed && m.notificationIds.includes('old')));

    // 終わりの時刻が来たら、取り直さずに消える。
    await page.evaluate((key) => localStorage.removeItem(key), KEY);
    state = bandState([{ ...stop(), endsAt: new Date(Date.now() + 15000).toISOString() }]);
    await open('ja');
    await openClassManagement();
    await wait(BAND);
    const reads = state.reads;
    await gone(BAND);
    check('終わりの時刻が来たら、取り直さずに消える', state.reads === reads);

    // エディタの知らせ（ログイン切れ）と同時: 知らせが上、お知らせが下。
    await page.evaluate((key) => localStorage.removeItem(key), KEY);
    state = bandState([stop()]);
    await open('ja');
    await openClassManagement();
    await wait(BAND);
    await page.evaluate(() => {
        const holder = [...document.querySelectorAll('*')].find((el) => Object.keys(el).some((k) => k.startsWith('__reactFiber$')));
        let fiber = holder[Object.keys(holder).find((k) => k.startsWith('__reactFiber$'))];
        while (fiber && !fiber.memoizedProps?.store?.dispatch) fiber = fiber.return;
        fiber.memoizedProps.store.dispatch({ type: 'scratch-gui/alerts/SHOW_ALERT', alertId: 'classroomTeacherSessionExpired' });
    });
    await page.waitForSelector('text=ログインが切れました', { timeout: T });
    const both = await page.evaluate((sel) => {
        const top = (el) => el.getBoundingClientRect();
        const alert = [...document.querySelectorAll('[class*="alert_alert_"]')].find((el) => el.textContent.includes('ログインが切れました'));
        const main = document.querySelector('[data-testid="classroom-teacher-modal"] main');
        return { alert: top(alert).bottom, band: top(document.querySelector(sel)).top, bottom: top(document.querySelector(sel)).bottom, main: top(main).top };
    }, tid(BAND));
    check('ログイン切れの知らせが上、お知らせが下', both.alert <= both.band && both.bottom <= both.main, JSON.stringify(both));
    await shot('band-with-alert');

    await click('classroom-avatar-button');
    await click('classroom-teacher-logout');
    if (await has('classroom-logout-confirm-ok')) await click('classroom-logout-confirm-ok');
    await gone('classroom-notifications-button');
    check('ログイン画面には出ない', (await has('classroom-teacher-modal')) && !(await has(BAND)));
    await shot('band-login');
};

/** 同じブラウザの 2 つのタブ: 端末の控えを分け合う（#6287）。 */
const twoTabs = async () => {
    await page.setViewportSize({ width: 1300, height: 600 });
    const press = (p, id) => p.locator(tid(id)).first().click({ timeout: T });
    const shown = async (p) => !!(await p.$(tid(BAND)));
    const cache = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
    const enter = async (p) => {
        await p.goto('about:blank');
        await p.goto(`${BASE}/?no_beforeunload=1&class_hours=off&locale=ja&devlogin=${TOKEN}`, { waitUntil: 'load' });
        await p.locator(tid('classroom-teacher-menu-button')).click({ timeout: 60000 });
        await press(p, 'classroom-teacher-menu-class-list');
        await p.waitForSelector(tid('classroom-class-open-g1'), { timeout: T });
        await p.waitForTimeout(500);
    };
    const tabB = await context.newPage();
    tabB.on('pageerror', (e) => check('pageerror', false, e.message));
    await tabB.setViewportSize({ width: 1300, height: 600 });
    await stub(tabB);
    for (const failing of [false, true]) {
        const at = `2 つのタブ（保存に${failing ? '失敗' : '成功'}）`;
        await open('ja');
        await page.evaluate((key) => localStorage.removeItem(key), KEY);
        state = { ...bandState([notice('stop', '今夜 22:00 から 1 時間、クラス管理が止まります', iso(-1))]), personal: makeState().personal };
        await enter(page);
        await enter(tabB);
        check(`${at}: どちらのタブにも帯が出ている`, (await shown(page)) && (await shown(tabB)));
        state.failMarks = failing;
        await click(`${BAND}-close`);
        await gone(BAND);
        await page.waitForTimeout(300);
        await press(tabB, 'classroom-notifications-button');
        await press(tabB, 'classroom-notification-item-share');
        await tabB.waitForTimeout(300);
        check(`${at}: 読んだタブの帯も消える`, !(await shown(tabB)));
        const kept = await cache();
        check(`${at}: 控えに閉じた印が残る`, !!kept.broadcasts[0].dismissedAt
            && kept.marks.some((m) => m.id === 'stop' && m.dismissed) === failing, JSON.stringify(kept.marks));
        await enter(page);
        check(`${at}: 開き直しても帯は出ない`, !(await shown(page)));
        if (failing) {
            state.failMarks = false;
            state.marks = [];
            // 1 分より前に取ったことにして、開き直す。
            await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), at: null })), KEY);
            await enter(page);
            check(`${at}: 次に取りに行くときに送り直し、帯は出ない`, !(await shown(page))
                && state.marks.some((m) => m.dismissed && m.notificationIds.includes('stop')), JSON.stringify(state.marks));
        }
    }
    // 片方でログアウトしたあと、開いたままのタブが控えを作り直さない（共有のパソコン）。
    await click('classroom-avatar-button');
    await click('classroom-teacher-logout');
    if (await has('classroom-logout-confirm-ok')) await click('classroom-logout-confirm-ok');
    await gone('classroom-notifications-button');
    await press(tabB, 'classroom-notification-back');
    await press(tabB, 'classroom-notification-item-gone');
    await tabB.waitForTimeout(300);
    check('2 つのタブ: ログアウトで消えた控えを、もう片方のタブが作り直さない', (await cache()) === null);
    await tabB.close();
};

if (part('layout')) for (const locale of LOCALES) await layout(locale);
if (part('flow')) await flow();
if (part('band')) for (const locale of LOCALES) await bandLayout(locale);
if (part('band-flow')) await bandFlow();
if (part('two-tabs')) await twoTabs();

await browser.close();
console.log(failed ? `${failed} 件が外れた` : 'ぜんぶ通った');
process.exit(failed ? 1 : 0);
