// Assignment detail (［メンバー］［説明］) and the "create an assignment"
// screen (#1303: D1〜D3・E1〜E3・C1; assignment name save feedback: #1388) at the lesson PC size (1300x600). The
// classroom API is stubbed with page.route, so no login or stg data is
// needed — only the dev server.
//
// Measures (R6): the bottom of the main button of each screen and that the
// page does not scroll. Takes the docs screenshots with DOCS_SHOTS=1.
//
//   node verify-classroom-assignment-detail.mjs                 # headless, asserts
//   DOCS_SHOTS=1 node verify-classroom-assignment-detail.mjs    # + docs/classroom/screenshots
//   BASE=http://localhost:8621 node verify-classroom-assignment-detail.mjs
//   PREFIX=before node verify-classroom-assignment-detail.mjs   # name the tmp/ shots
//   LOCALE=ja-Hira node verify-classroom-assignment-detail.mjs  # docs shots only with ja
//
// And the「✕ ＋ 見出し」row (#2089): ✕ of the create screen goes back to［授業］; the
// detail's row holds ✕・name・join code (and［課題を保存］on the description tab); with
// an unsaved change ✕ asks「変更を破棄しますか？」, and［破棄］goes back to［授業］with the
// assignment's row open.
//
// Also the［⛶ 全画面で映す］screen (#1961): at 1300x600 and 1920x1080 the join code and all
// 40 seats are inside the viewport, nothing scrolls, no student name is shown, and
// Esc goes back. And the seat detail: ［返却］is the main button and is visible.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://localhost:8601';
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp');
const DOCS_DIR = resolve(REPO_ROOT, 'docs/classroom/screenshots');
const DOCS_SHOTS = process.env.DOCS_SHOTS === '1' && (process.env.LOCALE || 'ja') === 'ja';
const PREFIX = process.env.PREFIX || 'after';
const LOCALE = process.env.LOCALE || 'ja';
const VIEWPORT = { width: 1300, height: 600 };
mkdirSync(SHOT_DIR, { recursive: true });

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const assignment = (over) => ({
    className: '技術',
    studentCount: 40,
    googleClassroomCourseId: null,
    coTeacherEmails: [],
    groupId: 'g1',
    topic: null,
    hasAssignment: true,
    status: 'active',
    role: 'owner',
    createdAt: iso(now - 10 * DAY),
    expiresAt: iso(now + 80 * DAY),
    meshGroupLimit: 6,
    ...over,
});
const classrooms = [
    assignment({ classroomId: 'c1', assignmentName: 'ねこを動かそう', joinCode: 'abc234', sortDate: iso(now - 2 * DAY) }),
    assignment({
        classroomId: 'c2',
        assignmentName: 'チャットアプリを作ろう',
        joinCode: 'kx7p2m',
        sortDate: iso(now - 9 * DAY),
        expiresAt: iso(now + 5 * DAY),
    }),
    assignment({ classroomId: 'c3', assignmentName: 'まだ書いていない課題', joinCode: 'q8wz3e', sortDate: iso(now - 20 * DAY), hasAssignment: false }),
    // 運営が共有をすすめた課題（共有推奨バナー・#1106）
    assignment({
        classroomId: 'c4',
        assignmentName: 'ねこ迷路ゲーム',
        joinCode: 'm4zq8t',
        sortDate: iso(now - 30 * DAY),
        recommendedForSharing: true,
    }),
];
const members = Array.from({ length: 24 }, (_, i) => ({
    memberId: `seat-${String(i + 1).padStart(2, '0')}`,
    displayName: `なまえ${i + 1}`,
    joinedAt: iso(now), // 映す画面の「参加」と席の色は、今日入った生徒だけ
    lastActiveAt: i % 3 === 0 ? iso(now - 60 * 1000) : iso(now - 2 * 60 * 60 * 1000),
}));
const submissions = members
    .filter((_, i) => i % 2 === 0)
    .map((m, i) => ({
        submissionId: `s${i}`,
        memberId: m.memberId,
        status: 'submitted',
        submittedAt: iso(now),
        projectUrl: `https://example.invalid/sub/${m.memberId}.sb3`,
    }));
const pagesFor = (id) =>
    id === 'c3'
        ? []
        : [
              { text: 'ねこが 10 歩ずつ動くようにしよう。\nできたら、はしで跳ね返るようにしよう。' },
              { text: '2 ページ目: 音を鳴らしてみよう。' },
          ];

const results = [];
const record = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`);
};

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false', args: ['--disable-dev-shm-usage'] });
const ctx = await browser.newContext({ viewport: VIEWPORT, locale: 'ja-JP' });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
// ここに用意の無い口は空で答える（stg を向いた dev server では、にせのトークンが 401 になってログアウトするため）。
await page.route((url) => /classroom/.test(url.host), (r) => r.fulfill({ json: {} }));
await page.route('**/notifications', (r) => r.fulfill({ json: { notifications: [], unreadCount: 0 } }));
await page.route('**/kick-requests/pending', (r) => r.fulfill({ json: { requests: [] } }));
await page.route(/\/kick-requests/, (r) => r.fulfill({ json: { requests: [] } }));
await page.route('**/classroom-groups', (r) =>
    r.fulfill({
        json: {
            groups: [{ groupId: 'g1', name: '技術', year: 2026, section: '2年1組', status: 'active', schemaVersion: 2, topics: [] }],
        },
    }),
);
await page.route('**/classroom-groups/migrate', (r) => r.fulfill({ json: { migrated: 0 } }));
await page.route('**/classrooms?**', (r) => r.fulfill({ json: { classrooms } }));
await page.route(/\/classrooms$/, (r) => r.fulfill({ json: { classrooms } }));
await page.route(/\/classrooms\/c\d$/, (r) => {
    const id = r.request().url().match(/\/classrooms\/(c\d)$/)[1];
    return r.fulfill({ json: classrooms.find((c) => c.classroomId === id) });
});
await page.route(/\/classrooms\/c\d\/members$/, (r) => r.fulfill({ json: { members } }));
await page.route(/\/classrooms\/c\d\/submissions$/, (r) => r.fulfill({ json: { submissions } }));
await page.route(/\/classrooms\/c\d\/assignment$/, (r) => {
    const id = r.request().url().match(/\/classrooms\/(c\d)\/assignment$/)[1];
    return r.fulfill({ json: { assignment: { pages: pagesFor(id) } } });
});

const tid = (id) => `[data-testid="${id}"]`;
const shot = async (name, docsName) => {
    await page.screenshot({ path: resolve(SHOT_DIR, `issue-1303-${PREFIX}-${LOCALE}-${name}.png`) });
    if (DOCS_SHOTS && docsName) await page.screenshot({ path: resolve(DOCS_DIR, docsName) });
};
// The bottom of `button` and whether the page / the modal body scroll.
const measure = (button, body) =>
    page.evaluate(
        ([buttonSel, bodySel]) => {
            const btn = document.querySelector(buttonSel);
            const se = document.scrollingElement;
            const el = document.querySelector(bodySel);
            const grid = document.querySelector('[data-testid="classroom-members-grid"]');
            const pages = document.querySelector('[data-testid="classroom-assignment-pages"]');
            return {
                grid: grid ? `${grid.scrollHeight}/${grid.clientHeight}` : '-',
                pages: pages ? `${pages.scrollHeight}/${pages.clientHeight}` : '-',
                bottom: btn ? Math.round(btn.getBoundingClientRect().bottom) : null,
                vh: window.innerHeight,
                pageOk: se.scrollHeight <= se.clientHeight,
                bodyOk: el ? el.scrollHeight <= el.clientHeight : false,
                body: el ? `${el.scrollHeight}/${el.clientHeight}` : '-',
            };
        },
        [button, body],
    );
// The scrolling area of the teacher modal (everything under the title bar).
const BODY = '[data-testid="classroom-teacher-modal"] main';
const MODAL_BODY = BODY;
const describe = (m) =>
    `bottom=${m.bottom}/${m.vh} page=${m.pageOk ? 'no scroll' : 'SCROLLS'} body=${m.body} seats=${m.grid} pages=${m.pages}`;

const openBoard = async () => {
    await page.$eval(tid('classroom-teacher-menu-button'), (el) => el.click());
    await page.waitForTimeout(300);
    await page.$eval(tid('classroom-teacher-menu-class-list'), (el) => el.click());
    await page.locator(tid('classroom-class-open-g1')).click();
    await page.waitForSelector(tid('classroom-board'), { timeout: 20000 });
    // The board opens on the stream; the create menu and rows are on「授業」.
    await page.locator(tid('classroom-board-tab-classwork')).click();
    await page.waitForTimeout(500);
};
const openDetail = async (id) => {
    await page.locator(tid(`classroom-board-row-toggle-${id}`)).click();
    await page.locator(tid(`classroom-board-open-${id}`)).click();
    await page.waitForSelector(tid('classroom-phase-teacher-detail'), { timeout: 20000 });
    await page.waitForTimeout(1200);
};
const backToBoard = async () => {
    await page.locator(tid('classroom-breadcrumb-assignments')).click();
    await page.waitForSelector(tid('classroom-board'), { timeout: 20000 });
    if (await page.$(tid('classroom-board-tab-classwork'))) await page.locator(tid('classroom-board-tab-classwork')).click();
    await page.waitForTimeout(500);
};

try {
    await page.goto(`${BASE}/?no_beforeunload=1&locale=${LOCALE}&devlogin=stub-token`, { waitUntil: 'load' });
    await page.waitForTimeout(3000);
    // The dev server's warning overlay would swallow the clicks.
    await page.addStyleTag({ content: '#webpack-dev-server-client-overlay { display: none !important; }' });
    await openBoard();

    // C1: the create screen asks only the name.
    await page.locator(tid('classroom-board-create-menu')).click();
    await page.locator(tid('classroom-board-create')).click();
    await page.waitForSelector(tid('classroom-board-create-view'));
    let m = await measure(tid('classroom-board-create-submit'), MODAL_BODY);
    const meshAsked = !!(await page.$(tid('classroom-board-create-mesh-group-limit')));
    record('create screen (C1)', !meshAsked && m.bottom !== null && m.bottom <= m.vh && m.pageOk && m.bodyOk, `${describe(m)} meshField=${meshAsked}`);
    await shot('create', '0253-board-create-assignment.png');
    // #2089: ✕ of the create screen goes back to the assignments.
    await page.locator(tid('classroom-close-row-close')).click();
    await page.waitForTimeout(300);
    record(
        'create screen: ✕ goes back to［授業］(#2089)',
        !(await page.$(tid('classroom-board-create-view'))) && !!(await page.$(tid('classroom-board-list'))),
        '',
    );

    // Members tab (D1・D2・D3), far deadline.
    await openDetail('c1');
    m = await measure(tid('classroom-detail-more-menu'), BODY);
    const red = await page.$(tid('classroom-retention-banner'));
    record('members tab (D1〜D3)', !red && m.bottom !== null && m.bottom <= m.vh && m.pageOk && m.bodyOk, `more-menu ${describe(m)} redBanner=${!!red}`);
    await shot('members', '0204-teacher-detail.png');
    // #2089: the row on top of the detail: ✕・name・join code in one line.
    {
        const row = await page.evaluate(() => {
            const q = (id) => document.querySelector(`[data-testid="${id}"]`);
            const r = q('classroom-close-row');
            const box = r && r.getBoundingClientRect();
            return {
                height: box ? Math.round(box.height) : null,
                top: box ? Math.round(box.top) : null,
                close: q('classroom-close-row-close')?.getAttribute('aria-label') ?? null,
                name: !!(r && r.contains(q('classroom-detail-assignment-name'))),
                code: !!(r && r.contains(q('classroom-detail-join-code'))),
            };
        });
        record(
            'detail: ✕ row with the name and the join code (#2089・#6320)',
            row.close && row.name && row.code && row.height !== null && row.height <= 60,
            JSON.stringify(row),
        );
    }
    if (await page.$(tid('classroom-detail-more-menu'))) {
        await page.locator(tid('classroom-detail-more-menu')).click();
        await page.waitForTimeout(300);
        await shot('more-menu', '0227-detail-more-menu.png');
        // Escape would also close the modal, so toggle the menu shut.
        await page.locator(tid('classroom-detail-more-menu')).click();
    }

    // #1961: the seat detail —［返却］is the main button and visible without scrolling.
    await page.locator(tid('classroom-member-seat-01')).click();
    await page.waitForTimeout(400);
    m = await measure(tid('classroom-member-detail-return'), BODY);
    const returnIsPrimary = await page.$eval(tid('classroom-member-detail-return'), (el) =>
        /primary-button/.test(el.className),
    );
    record('seat detail: 返却 is the main button (#1961)', returnIsPrimary && m.bottom !== null && m.bottom <= m.vh && m.pageOk && m.bodyOk, `return ${describe(m)} primary=${returnIsPrimary}`);
    await shot('member-detail', null);

    // #1990: ［スモウルビーで開く］→ 戻る帯「出席番号 3・課題名」［‹ 課題に戻る］→ 同じ課題・メンバーのタブ・席に戻る。
    {
        const { readFile } = await import('node:fs/promises');
        const sb3 = await readFile(resolve(REPO_ROOT, 'packages/scratch-gui/test/fixtures/monitor-variable.sb3'));
        await page.route('https://example.invalid/sub/**', (r) =>
            r.fulfill({ status: 200, body: sb3, headers: { 'content-type': 'application/octet-stream' } }),
        );
        await page.locator(tid('classroom-member-seat-03')).click();
        await page.waitForTimeout(300);
        const seatBefore = await page.textContent(tid('classroom-member-detail-seat'));
        // 返却していないコメントを書いてから開く（確かめずに開き、戻ったら残っている）。
        const DRAFT = 'コメントの下書き（戻る帯の確認）';
        await page.fill(tid('classroom-member-detail-comment'), DRAFT);
        await page.locator(tid('classroom-member-detail-open')).click();
        await page.waitForSelector(tid('classroom-teacher-work-bar'), { timeout: 20000 }).catch(() => {});
        const bar = await page.evaluate(() => ({
            modalGone: !document.querySelector('[data-testid="classroom-teacher-modal"]'),
            text: document.querySelector('[data-testid="classroom-teacher-work-bar-text"]')?.textContent ?? null,
            back: document.querySelector('[data-testid="classroom-teacher-work-bar-back"]')?.textContent ?? null,
        }));
        record(
            '[スモウルビーで開く] shows the bar with the seat and the assignment, [‹ 課題に戻る] (#1990)',
            bar.modalGone && /3/.test(bar.text || '') && (bar.text || '').includes('ねこを動かそう') && /課題に戻る|かだいにもどる/.test(bar.back || ''),
            JSON.stringify(bar),
        );
        await shot('work-bar-assignment', null);
        await page.locator(tid('classroom-teacher-work-bar-back')).click();
        await page.waitForSelector(tid('classroom-member-detail'), { timeout: 10000 }).catch(() => {});
        const back = await page.evaluate(() => ({
            seat: document.querySelector('[data-testid="classroom-member-detail-seat"]')?.textContent ?? null,
            membersTab: document.querySelector('[data-testid="classroom-tab-members"]')?.getAttribute('aria-selected'),
            bar: !!document.querySelector('[data-testid="classroom-teacher-work-bar"]'),
            comment: document.querySelector('[data-testid="classroom-member-detail-comment"]')?.value ?? null,
        }));
        record(
            '[‹ 課題に戻る] comes back to the same assignment, tab, seat and comment draft (#1990)',
            back.seat === seatBefore && back.membersTab === 'true' && !back.bar && back.comment === DRAFT,
            `before "${seatBefore}" · ${JSON.stringify(back)}`,
        );

        // メニューバーのログアウト: 隠れているコメントの下書きがあれば、クラス管理を開いて先に聞く。
        await page.click(tid('classroom-teacher-back-to-editor'));
        await page.waitForTimeout(300);
        await page.click(tid('classroom-teacher-menu-button'));
        await page.click(tid('classroom-teacher-menu-logout'));
        await page.waitForSelector(tid('classroom-teacher-logout-confirm-box'), { timeout: 10000 }).catch(() => {});
        const ask = await page.evaluate(() => {
            const box = document.querySelector('[data-testid="classroom-teacher-logout-confirm-box"]');
            const r = box && box.getBoundingClientRect();
            return {
                message: document.querySelector('[data-testid="classroom-teacher-logout-confirm-message"]')?.textContent ?? null,
                bottom: r ? Math.round(r.bottom) : null,
                stillLoggedIn: !!document.querySelector('[data-testid="classroom-teacher-menu-button"]'),
            };
        });
        record(
            'menu bar logout over a hidden comment draft asks first (#1990)',
            !!ask.message && ask.bottom !== null && ask.bottom <= 600 && ask.stillLoggedIn,
            JSON.stringify(ask),
        );
        await shot('logout-confirm', null);
        await page.click(tid('classroom-teacher-logout-cancel'));
        await page.waitForTimeout(200);
        const kept = await page.evaluate(
            () => document.querySelector('[data-testid="classroom-member-detail-comment"]')?.value ?? null,
        );
        record('[とどまる] keeps the comment draft (#1990)', kept === DRAFT, `"${kept}"`);
    }

    // #1961: the［⛶ 全画面で映す］screen at the lesson PC size and at a projector size.
    const measureProjection = () =>
        page.evaluate(() => {
            const q = (id) => document.querySelector(`[data-testid="${id}"]`);
            const root = q('classroom-projection');
            const seats = [...document.querySelectorAll('[data-testid^="classroom-projection-seat-"]')];
            const last = seats[seats.length - 1].getBoundingClientRect();
            const code = q('classroom-projection-code');
            const codeBox = code.getBoundingClientRect();
            const close = q('classroom-projection-close').getBoundingClientRect();
            const se = document.scrollingElement;
            return {
                seats: seats.length,
                lastBottom: Math.round(last.bottom),
                lastRight: Math.round(last.right),
                seatH: Math.round(last.height),
                seatW: Math.round(last.width),
                seatFont: getComputedStyle(seats[0]).fontSize,
                codeFont: getComputedStyle(code).fontSize,
                codeRight: Math.round(codeBox.right),
                countFont: getComputedStyle(q('classroom-projection-joined')).fontSize,
                closeBottom: Math.round(close.bottom),
                vw: window.innerWidth,
                vh: window.innerHeight,
                noScroll: root.scrollHeight <= root.clientHeight && se.scrollHeight <= se.clientHeight,
                names: /なまえ/.test(root.textContent),
                focus: document.activeElement && document.activeElement.dataset.testid,
            };
        });
    await page.locator(tid('classroom-detail-project')).click();
    await page.waitForSelector(tid('classroom-projection'));
    await page.waitForTimeout(300);
    for (const vp of [VIEWPORT, { width: 1920, height: 1080 }]) {
        await page.setViewportSize(vp);
        await page.waitForTimeout(300);
        const p = await measureProjection();
        const ok =
            p.seats === 40 && p.lastBottom <= p.vh && p.lastRight <= p.vw && p.codeRight <= p.vw &&
            p.closeBottom <= p.vh && p.noScroll && !p.names;
        record(
            `projection ${vp.width}x${vp.height} (#1961)`,
            ok,
            `seats=${p.seats} last=${p.lastRight}x${p.lastBottom}/${p.vw}x${p.vh} seat=${p.seatW}x${p.seatH} seatFont=${p.seatFont} code=${p.codeFont} codeRight=${p.codeRight} counts=${p.countFont} noScroll=${p.noScroll} names=${p.names} focus=${p.focus}`,
        );
        await shot(`projection-${vp.width}`, vp.width === 1920 ? '0261-detail-projection-1920.png' : '0260-detail-projection.png');
    }
    await page.setViewportSize(VIEWPORT);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    const projGone = !(await page.$(tid('classroom-projection')));
    const stillDetail = !!(await page.$(tid('classroom-phase-teacher-detail')));
    const focusBack = await page.evaluate(() => document.activeElement && document.activeElement.dataset.testid);
    record(
        'Esc closes the projection only, focus back on［⛶ 全画面で映す］(#1961)',
        projGone && stillDetail && focusBack === 'classroom-detail-project',
        `gone=${projGone} detail=${stillDetail} focus=${focusBack}`,
    );

    // #1388: no「名前を変える」. While the name field is focused it says how
    // the name is saved; after saving,「✓ 保存しました」shows for a moment.
    const nameField = page.locator(tid('classroom-detail-assignment-name'));
    await nameField.focus();
    await page.waitForTimeout(200);
    const saveHint = await page.$(tid('classroom-detail-assignment-name-save-hint'));
    const oldHint = await page.$(tid('classroom-detail-assignment-name-hint'));
    m = await measure(tid('classroom-detail-more-menu'), BODY);
    record('name field focused: save hint (#1388)', !!saveHint && !oldHint && m.pageOk && m.bodyOk, describe(m));
    await shot('name-focused', '0240-detail-assignment-name-focused.png');
    await nameField.fill('ねこを動かそう 2');
    await nameField.press('Enter');
    const saved = await page
        .waitForSelector(tid('classroom-detail-assignment-name-saved'), { timeout: 5000 })
        .catch(() => null);
    const hintGone = !(await page.$(tid('classroom-detail-assignment-name-save-hint')));
    m = await measure(tid('classroom-detail-more-menu'), BODY);
    record('name saved: 保存しました (#1388)', !!saved && hintGone && m.pageOk && m.bodyOk, describe(m));
    await shot('name-saved', '0241-detail-assignment-name-saved.png');
    // Put the name back for the next screenshots, and let the message fade.
    await nameField.fill('ねこを動かそう');
    await nameField.press('Enter');
    await page.waitForTimeout(2500);

    // Description tab (E1・E2): the save button is on the first screen.
    await page.locator(tid('classroom-tab-description')).click();
    await page.waitForTimeout(800);
    m = await measure(tid('classroom-assignment-save'), BODY);
    record('description tab (E1・E2)', m.bottom !== null && m.bottom <= m.vh && m.pageOk && m.bodyOk, `save ${describe(m)}`);
    await shot('description', '0212-teacher-detail-description.png');
    if (await page.$(tid('classroom-assignment-advanced-toggle'))) {
        await page.locator(tid('classroom-assignment-advanced-toggle')).click();
        await page.waitForTimeout(300);
        m = await measure(tid('classroom-assignment-save'), BODY);
        record('description tab, advanced open', m.bottom !== null && m.bottom <= m.vh && m.pageOk && m.bodyOk, `save ${describe(m)}`);
        await shot('description-advanced', '0228-detail-advanced-settings.png');

        // A value changed from the saved one is coloured with「保存していません」
        // until the save (#1303 review Q1).
        await page.selectOption(tid('classroom-assignment-peer-view'), 'always');
        await page.waitForTimeout(200);
        const unsaved = await page.$(tid('classroom-assignment-advanced-unsaved'));
        const changedCount = await page.$$eval('[data-changed="true"]', (els) => els.length);
        record('changed setting is marked unsaved', !!unsaved && changedCount === 1, `changed=${changedCount}`);
        await shot('description-advanced-unsaved', '0239-detail-advanced-unsaved.png');
        // 他者参照の選択肢（「自分が提出したら見られる」を選んだところ）
        await page.selectOption(tid('classroom-assignment-peer-view'), 'afterSubmit');
        await page.waitForTimeout(200);
        await shot('description-peer-view', '0222-teacher-description-peer-view.png');

        // Escape closes only the panel, not the whole modal.
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
        const panelGone = !(await page.$(tid('classroom-assignment-advanced-panel')));
        const modalOpen = !!(await page.$(tid('classroom-teacher-modal')));
        record('Escape closes the advanced panel only', panelGone && modalOpen, `panelGone=${panelGone} modalOpen=${modalOpen}`);
    }

    // #2089: the peer view was changed and not saved — ✕ asks first.
    const inRow = await page.evaluate(() => {
        const r = document.querySelector('[data-testid="classroom-close-row"]');
        return !!(r && r.contains(document.querySelector('[data-testid="classroom-assignment-save"]')));
    });
    record('description tab:［課題を保存］is in the ✕ row (#2089)', inRow, '');
    await page.locator(tid('classroom-close-row-close')).click();
    await page.waitForTimeout(300);
    {
        const ask = await page.evaluate(() => {
            const q = (id) => document.querySelector(`[data-testid="${id}"]`);
            const box = q('classroom-close-row-discard')?.getBoundingClientRect();
            return {
                message: q('classroom-close-row-discard-message')?.textContent ?? null,
                bottom: box ? Math.round(box.bottom) : null,
                stillDetail: !!q('classroom-phase-teacher-detail'),
            };
        });
        record(
            'unsaved change: ✕ asks to discard (#2089)',
            !!ask.message && ask.stillDetail && ask.bottom !== null && ask.bottom <= 600,
            JSON.stringify(ask),
        );
    }
    await shot('close-discard', '0263-detail-close-discard.png');
    await page.locator(tid('classroom-close-row-discard-cancel')).click();
    await page.waitForTimeout(200);
    record(
        '［キャンセル］stays on the detail (#2089)',
        !!(await page.$(tid('classroom-phase-teacher-detail'))) && !(await page.$(tid('classroom-close-row-discard-message'))),
        '',
    );
    await page.locator(tid('classroom-close-row-close')).click();
    await page.waitForTimeout(200);
    await page.locator(tid('classroom-close-row-discard')).click();
    await page.waitForSelector(tid('classroom-board'), { timeout: 20000 });
    await page.waitForTimeout(800);
    {
        const back = await page.evaluate(() => {
            const q = (id) => document.querySelector(`[data-testid="${id}"]`);
            return {
                classwork: q('classroom-board-tab-classwork')?.getAttribute('aria-selected'),
                rowOpen: q('classroom-board-row-toggle-c1')?.getAttribute('aria-pressed'),
                detail: !!q('classroom-board-row-detail-c1'),
            };
        });
        record(
            '［破棄］goes back to［授業］with the row open (#2089)',
            back.classwork === 'true' && back.rowOpen === 'true' && back.detail,
            JSON.stringify(back),
        );
    }
    await shot('back-row-open', null);

    // Near deadline: red only within 7 days (D1 / R4).
    await openDetail('c2');
    const urgent = await page.$(tid('classroom-retention-banner'));
    record('near deadline is red (D1)', !!urgent, '');
    await shot('members-urgent', '0214-detail-retention-banner.png');

    // #2089: nothing unsaved — ✕ goes back at once, with c2's row open.
    await page.locator(tid('classroom-close-row-close')).click();
    await page.waitForSelector(tid('classroom-board'), { timeout: 20000 });
    await page.waitForTimeout(500);
    record(
        'no unsaved change: ✕ goes back at once (#2089)',
        (await page.getAttribute(tid('classroom-board-row-toggle-c2'), 'aria-pressed')) === 'true',
        '',
    );

    // Empty description (E3).
    await openDetail('c3');
    await page.locator(tid('classroom-tab-description')).click();
    await page.waitForTimeout(800);
    const empty = await page.$(tid('classroom-description-preview-empty'));
    m = await measure(tid('classroom-assignment-save'), BODY);
    record('empty description preview (E3)', !!empty && m.bottom !== null && m.bottom <= m.vh && m.pageOk && m.bodyOk, `save ${describe(m)}`);
    await shot('description-empty', '0238-detail-description-empty.png');

    // Share suggestion banner (#1106) on the detail of a recommended assignment.
    await backToBoard();
    await openDetail('c4');
    const banner = await page.$(tid('classroom-share-suggestion-banner'));
    record('share suggestion banner', !!banner, '');
    await shot('share-suggestion', '0219-share-suggestion-banner.png');
} finally {
    await browser.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed at ${VIEWPORT.width}x${VIEWPORT.height}`);
process.exit(failed.length ? 1 : 0);
