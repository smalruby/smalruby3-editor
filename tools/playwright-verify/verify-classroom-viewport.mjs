/**
 * 授業 PC の画面 (1300×600) に「クラス」が収まるかの測定 (#1221)。
 *
 * 生徒の各フェーズを「一番長くなる状態」(40 席・各種バナー・エラー・長い名前) で開き、
 *   - モーダル ([data-testid="classroom-modal"] とその枠) がビューポートに収まるか
 *   - 本文と document.scrollingElement が scrollHeight <= clientHeight か
 * を一覧で出す。生徒は 1 つでも超えたら exit 1。
 * 先生のクラス管理は「モーダルがはみ出さない・見出しが見える」だけを見る (本文の中の
 * スクロールは可)。
 *
 * classroom API は route interception でスタブするので stg デプロイ不要
 * （dev server だけが前提）。スクショは tmp/classroom-viewport-*.png。
 *
 *   node verify-classroom-viewport.mjs                     # コンテナ内 (headless)
 *   BASE=http://localhost:8621 node verify-classroom-viewport.mjs
 *   SKIP_IDLE=1 node verify-classroom-viewport.mjs          # 30 秒待ちの強調表示を省く
 *   HEADLESS=false CHANNEL=chrome node verify-classroom-viewport.mjs
 *   DOCS_SHOTS=1 node verify-classroom-viewport.mjs        # docs/classroom/screenshots の生徒画面も撮り直す
 *   LOCALE=ja-Hira node verify-classroom-viewport.mjs       # ひらがなで測る (既定は ja。先生の画面も)
 */
import { chromium } from 'playwright';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HEADLESS = process.env.HEADLESS !== 'false';
const CHANNEL = process.env.CHANNEL || undefined;
const BASE = process.env.BASE || 'http://localhost:8601';
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp');
const SKIP_IDLE = process.env.SKIP_IDLE === '1';
// VIEWPORT=WxH で別サイズ (iPad / スマホ) の見た目確認にも使える。判定は 1300x600 向け。
const [VW, VH] = (process.env.VIEWPORT || '1300x600').split('x').map(Number);
const VIEWPORT = { width: VW, height: VH };
const DOCS_SHOTS = process.env.DOCS_SHOTS === '1';
const LOCALE = process.env.LOCALE || 'ja';
// 測定した画面 → docs/classroom/screenshots の撮り直し先 (ファイル名は変えない)。
const DOC_SHOT_NAMES = {
    'student-join': ['0301-student-join.png'],
    'student-seat': ['0302-student-seat.png'],
    'student-seat-confirm': ['0315-student-seat-confirm.png'],
    'student-seat-pending': ['0308-student-kick-request-pending.png'],
    'student-seat-rejected': ['0307-student-kicked-banner.png', '0309-student-kick-request-rejected.png'],
    'student-seat-previous-taken': ['0327-student-seat-previous-taken.png'],
    'student-kick-dialog': ['0328-student-kick-request-dialog.png'],
    'student-joined': ['0303-student-joined.png'],
    'student-joined-others': ['0329-student-joined-other-ways.png'],
    'student-joined-lesson': ['0319-student-joined-lesson.png'],
    'student-assignment': ['0314-student-assignment-panel.png'],
    'student-assignment-last': ['0330-student-assignment-last-page.png'],
    'student-assignment-reopened': ['0331-student-assignment-reopened.png'],
    'student-status': ['0304-student-status.png'],
    'student-status-submitted': ['0305-student-submitted.png'],
    'student-status-reload': ['0335-student-welcome-reload.png'],
    'student-status-leave': ['0336-student-welcome-leave-confirm.png'],
    'student-status-replace': ['0387-student-replace-confirm.png'],
    'student-status-continue-submission': ['0345-student-welcome-continue-submission.png'],
    'student-status-start-starter': ['0337-student-welcome-start-starter.png'],
    'student-status-lesson-in-progress': ['0320-student-status-lesson.png'],
    'student-submit-confirm': ['0306-student-submit-confirm.png'],
    'student-lesson-progress-confirm': ['0324-lesson-progress-confirm.png'],
    'student-lesson-progress-confirm-clear': ['0325-lesson-progress-confirm-clear.png'],
    'student-lessons-library-assignment': ['0321-lessons-library-assignment.png'],
    'student-lessons-library-assignment-cleared': ['0323-lessons-library-assignment-cleared.png'],
    // クラスの課題を選ぶ (EPIC #2704・#3403)
    'student-class-assignments': ['0367-student-class-assignments.png'],
    'student-class-assignments-upcoming': ['0377-student-class-assignments-upcoming.png'],
    'student-joined-stream': ['0368-student-joined-stream.png'],
    'student-class-assignment-switch-confirm': ['0369-student-class-assignment-switch-confirm.png'],
    'student-class-assignment-switch-kick': ['0370-student-class-assignment-switch-kick.png'],
    'student-class-assignments-kick-pending': ['0371-student-class-assignments-kick-pending.png'],
    'student-class-assignments-expired': ['0385-student-class-assignments-expired.png'],
    'student-class-assignment-switch-confirm-expired': ['0386-student-class-assignment-switch-confirm-expired.png'],
    'student-status-stream': ['0372-student-welcome-stream.png'],
    'student-status-stream-current': ['0383-student-welcome-stream-current.png'],
    'student-status-stream-leave': ['0384-student-welcome-stream-leave-confirm.png'],
    // みんなの作品パネル + ビューア (#1210) は peer viewer のブロックで撮る: 0318-student-peer-viewer.png
};

const LONG_CLASS = '3年2組 技術・家庭科（情報の技術）プログラミング応用クラス';
const LONG_ASSIGNMENT = 'ねこが迷路を抜けてゴールまで進むゲームを作ろう（センサーと条件分岐の応用編）';
const LONG_COMMENT =
    'よくできています。条件分岐の使い方がとても上手です。次は、ゴールに着いたときに音を鳴らしたり、' +
    'タイムを表示したりして、遊ぶ人がもっと楽しくなる工夫を考えてみましょう。変数の名前もわかりやすくしましょう。';
// 先生のコメントの上限に近い長さ (500 字) で、改行が多いもの (#1963)。吹き出しの本文は
// 6〜7 行分で止めて中だけスクロールするので、主ボタンは 600 に収まる。
const HUGE_COMMENT = Array.from({ length: 20 }, (_, i) => `${i + 1}. よくできました。次はここを工夫しよう。`)
    .join('\n')
    .padEnd(500, 'あ')
    .slice(0, 500);
// 続きに使える提出物 (#1201)。課題名を長くして選択肢の行を一番長い状態にする。
const CONTINUABLE = {
    previous: {
        classroomId: 'c0',
        assignmentName: LONG_ASSIGNMENT,
        projectName: '先週の作品',
        submittedAt: '2026-10-18T10:00:00.000Z',
        projectUrl: 'https://example.invalid/prev.sb3',
    },
    current: {
        classroomId: 'c1',
        assignmentName: LONG_ASSIGNMENT,
        projectName: '今週の作品',
        submittedAt: '2026-10-25T10:00:00.000Z',
        projectUrl: 'https://example.invalid/now.sb3',
    },
};
const routeContinuable = (p) => p.route('**/continuable-submissions', (r) => r.fulfill({ json: CONTINUABLE }));
const SEATS = 40;
const TAKEN = [1, 2, 4, 5, 8, 9, 12, 15, 16, 20, 21, 23, 27, 30, 33, 38];

const rows = [];
const record = (row) => {
    rows.push(row);
    const status = row.ok ? 'PASS' : 'FAIL';
    console.log(
        `${status} [${row.who}] ${row.name} — modal ${row.modal} body ${row.body} page ${row.page}` +
            (row.note ? ` (${row.note})` : ''),
    );
};

/**
 * モーダル枠・本文・ページのはみ出し / スクロールを測る。
 * @param {import('playwright').Page} page - 対象ページ
 * @param {string} bodySelector - 本文 (スクロールしうる要素) のセレクタ
 * @returns {Promise<object>} 測定値
 */
const measure = (page, bodySelector) =>
    page.evaluate((sel) => {
        const body = document.querySelector(sel);
        if (!body) return { missing: true };
        // 共有 Modal の外枠 (ReactModal content) まで上がって外形を測る。
        let frame = body;
        while (frame.parentElement && !String(frame.parentElement.className).includes('ReactModal__Overlay')) {
            frame = frame.parentElement;
        }
        const r = frame.getBoundingClientRect();
        const se = document.scrollingElement;
        return {
            frame: { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) },
            vw: window.innerWidth,
            vh: window.innerHeight,
            bodyScroll: body.scrollHeight,
            bodyClient: body.clientHeight,
            pageScroll: se.scrollHeight,
            pageClient: se.clientHeight,
        };
    }, bodySelector);

/**
 * 主ボタンの下端 (px) を測る。縦スクロールせずに押せるかを見る (#1305)。
 * @param {import('playwright').Page} page - 対象ページ
 * @param {string} selector - 主ボタンのセレクタ
 * @returns {Promise<?number>} 下端の y 座標 (見つからなければ null)
 */
const primaryBottom = (page, selector) =>
    page.evaluate((sel) => {
        const el = document.querySelector(sel);
        return el ? Math.round(el.getBoundingClientRect().bottom) : null;
    }, selector);

const judge = async (page, { who, name, body = '[data-testid="classroom-modal"]', shot, primary }) => {
    const m = await measure(page, body);
    if (m.missing) {
        record({ who, name, ok: false, modal: '-', body: '-', page: '-', note: `${body} not found` });
        return;
    }
    const fits = m.frame.top >= 0 && m.frame.left >= 0 && m.frame.bottom <= m.vh && m.frame.right <= m.vw;
    const bodyOk = m.bodyScroll <= m.bodyClient;
    const pageOk = m.pageScroll <= m.pageClient;
    // 主ボタンを指定したら、その下端がビューポートの中にあることも見る。
    const pb = primary ? await primaryBottom(page, primary) : null;
    const primaryOk = !primary || (pb !== null && pb <= m.vh);
    // 生徒: 3 つとも必須。先生: 枠がはみ出さず、ページがスクロールしないこと (本文の中は可)。
    const ok = (who === 'student' ? fits && bodyOk && pageOk : fits && pageOk) && primaryOk;
    record({
        who,
        name,
        ok,
        modal: `${fits ? 'OK' : 'NG'} ${m.frame.top}-${m.frame.bottom}/${m.vh}`,
        body: `${bodyOk ? 'OK' : 'NG'} ${m.bodyScroll}/${m.bodyClient}`,
        page: `${pageOk ? 'OK' : 'NG'} ${m.pageScroll}/${m.pageClient}`,
        note: primary ? `primary ${primary} bottom ${pb ?? 'missing'}/${m.vh}` : undefined,
    });
    await page.screenshot({ path: resolve(SHOT_DIR, `classroom-viewport-${process.env.VIEWPORT ? `${process.env.VIEWPORT}-` : ''}${shot}.png`) });
    if (DOCS_SHOTS) {
        const names = [...(DOC_SHOT_NAMES[shot] || [])];
        if (shot === 'student-seat-rejected' && !SKIP_IDLE) names.push('0317-student-seat-guide-idle.png');
        for (const n of names) {
            await page.screenshot({ path: resolve(REPO_ROOT, 'docs', 'classroom', 'screenshots', n) });
        }
    }
};

const browser = await chromium.launch({ headless: HEADLESS, channel: CHANNEL });

// 参加した時刻は固定する (本人の確認の答えのキーに入るため・#1600)
const SESSION_JOINED_AT = new Date().toISOString();
const session = (extra = {}) => ({
    role: 'student',
    classroomId: 'c1',
    className: LONG_CLASS,
    assignmentName: LONG_ASSIGNMENT,
    joinCode: 'abc234',
    seatNumber: 7,
    memberId: 'seat-07',
    sessionToken: 'stub',
    joinedAt: SESSION_JOINED_AT,
    ...extra,
});

const lookup = (activeKickRequestIds = []) => ({
    classroomId: 'c1',
    groupId: 'g1',
    className: LONG_CLASS,
    assignmentName: LONG_ASSIGNMENT,
    studentCount: SEATS,
    takenSeats: TAKEN,
    activeKickRequestIds,
    expiresAt: null,
});

/**
 * 生徒用のページを作る。
 * @param {object} opts - options
 * @param {object} [opts.storage] - localStorage に入れる key → value
 * @param {Function} [opts.routes] - 追加の route 設定
 * @param {string} [opts.locale] - 表示の言語 (既定は env LOCALE か ja)
 * @returns {Promise<{ctx: object, page: import('playwright').Page}>} context と page
 */
const studentPage = async ({ storage = {}, routes, locale = LOCALE } = {}) => {
    const ctx = await browser.newContext({ viewport: VIEWPORT });
    const page = await ctx.newPage();
    await page.route('**/classrooms/lookup', (r) => r.fulfill({ json: lookup() }));
    // レッスンの進み具合の送信 (#1600)。stg に飛ばさない
    await page.route('**/lesson-progress', (r) =>
        r.fulfill({ json: { challenges: {}, current: null, updatedAt: null } }),
    );
    if (routes) await routes(page);
    await page.addInitScript((s) => {
        if (window.sessionStorage.getItem('__seeded')) return;
        window.sessionStorage.setItem('__seeded', '1');
        // メニューバーの「クラス」は、クラスを使ったことのある端末にだけ出る。
        window.localStorage.setItem('smalruby:classroomUsed', 'true');
        for (const [k, v] of Object.entries(s)) window.localStorage.setItem(k, JSON.stringify(v));
        // 「クラス」のメニューは、クラスを使ったことのある端末にだけ出る（docs/design-system/textbook-layout.md）
    }, { 'smalruby:classroomUsed': true, ...storage });
    await page.goto(`${BASE}/?no_beforeunload=1&locale=${locale}`, { waitUntil: 'load' });
    // PC はメニューバーの「クラス」、スマホ (MobileGui) はサイドレール ☰ のドロワーから開く。
    await page
        .locator('[data-testid="classroom-menu-button"]:visible, [data-testid="mobile-side-rail-menu"]:visible')
        .first()
        .waitFor({ state: 'visible', timeout: 30000 });
    return { ctx, page };
};

const openModal = async (page) => {
    // 読み直したあとの「おかえりなさい」は、条件がそろうと自動で出る。出ていたら、もう開かない。
    if (await page.locator('[data-testid="classroom-modal"]').isVisible()) {
        await page.waitForTimeout(600);
        return;
    }
    // 狭い幅ではメニューバーの他の項目が重なるので DOM から直接押す。
    if (await page.locator('[data-testid="classroom-menu-button"]').isVisible()) {
        await page.$eval('[data-testid="classroom-menu-button"]', (el) => el.click());
    } else {
        await page.locator('[data-testid="mobile-side-rail-menu"]').click();
        await page.locator('[data-testid="mobile-drawer-classroom"]').click();
    }
    await page.locator('[data-testid="classroom-modal"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(600);
};

/**
 * いまの作品にブロックを 1 つ置く（作りかけの作品）。リロードしたあとの新しい作品のままだと、
 * おかえりなさいの主ボタンが「この課題で出した作品から続ける」になるため (#1825)。
 * @param {import('playwright').Page} page - 対象ページ
 * @returns {Promise<void>}
 */
const addBlock = async (page) => {
    await page.waitForFunction(() => window.smalruby && window.smalruby.vm, { timeout: 30000 });
    await page.evaluate(() => {
        const vm = window.smalruby.vm;
        const target = vm.editingTarget || vm.runtime.targets[vm.runtime.targets.length - 1];
        target.blocks.createBlock({
            id: 'viewport-block',
            opcode: 'motion_movesteps',
            inputs: {},
            fields: {},
            next: null,
            parent: null,
            shadow: false,
            topLevel: true,
            x: 0,
            y: 0,
        });
    });
    // ブロックを置く前に「おかえりなさい」が自動で出ていたら、閉じてから開き直す（置いたあとは自動で出ない）。
    await page.waitForTimeout(1500);
    if (await page.locator('[data-testid="classroom-modal"]').isVisible()) {
        await page.keyboard.press('Escape');
        await page.locator('[data-testid="classroom-modal"]').waitFor({ state: 'hidden', timeout: 10000 });
    }
};

const history = Array.from({ length: 5 }, (_, i) => ({
    joinCode: `abc23${i}`,
    className: `${LONG_CLASS} ${i + 1}`,
    assignmentName: LONG_ASSIGNMENT,
    // The list keeps entries with joinedAt only (join-code-history.js), so usedAt alone showed nothing.
    joinedAt: new Date().toISOString(),
    expiresAt: null,
}));

// ---------- student-join (履歴 5 件 + エラー) ----------
{
    const { ctx, page } = await studentPage({
        storage: { 'smalruby:joinCodeHistory': history },
        routes: (p) =>
            p.route('**/classrooms/lookup', (r) => r.fulfill({ status: 404, json: { error: 'Classroom not found' } })),
    });
    await openModal(page);
    await page.locator('[data-testid="classroom-join-code-input"]').fill('zzz999');
    await page.locator('[data-testid="classroom-join-submit"]').click();
    await page.waitForTimeout(800);
    await judge(page, {
        who: 'student',
        name: 'student-join (history 5 + error)',
        shot: 'student-join',
        primary: '[data-testid="classroom-join-submit"]',
    });
    // 先生向けの「クラス管理を開く」もスクロールせずに見える (#1963)
    await judge(page, {
        who: 'student',
        name: 'student-join (teacher link)',
        shot: 'student-join-teacher-link',
        primary: '[data-testid="classroom-teacher-link"]',
    });
    await ctx.close();
}


// ---------- student-seat: 席を選ぶ前 → 番号ボタンで確認 (#1305 S1) ----------
{
    const { ctx, page } = await studentPage();
    await openModal(page);
    await page.locator('[data-testid="classroom-join-code-input"]').fill('abc234');
    await page.locator('[data-testid="classroom-join-submit"]').click();
    await page.locator('[data-testid="classroom-seat-grid"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(300);
    await judge(page, { who: 'student', name: 'student-seat (40 seats, before picking)', shot: 'student-seat' });
    await page.locator('[data-testid="classroom-seat-3"]').click();
    await page.locator('[data-testid="classroom-seat-confirm"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(300);
    await judge(page, {
        who: 'student',
        name: 'student-seat (confirm after tapping a seat)',
        shot: 'student-seat-confirm',
        primary: '[data-testid="classroom-confirm-seat"]',
    });
    await ctx.close();
}

// ---------- student-seat: kicked + 退室依頼待ち + 選択中 + エラー ----------
const kickedRoutes = (activeIds) => async (p) => {
    await p.route('**/classrooms/verify-session', (r) =>
        r.fulfill({
            status: 410,
            json: { error: 'kicked', reason: 'kicked', joinCode: 'abc234', className: LONG_CLASS, seatNumber: 7 },
        }),
    );
    await p.route('**/classrooms/lookup', (r) => r.fulfill({ json: lookup(activeIds) }));
    // 参加の失敗は一番長いエラー文 (ネットワーク到達不可・API のホスト名入り) で測る。
    await p.route('**/classrooms/join', (r) => r.abort('failed'));
};
{
    const { ctx, page } = await studentPage({
        storage: {
            'smalruby:classroom': session(),
            'smalruby:classroom:kickRequest': {
                requestId: 'kr1',
                joinCode: 'abc234',
                seatNumber: 12,
                reason: '席を間違えました',
                createdAt: new Date().toISOString(),
            },
        },
        routes: kickedRoutes(['kr1']),
    });
    await openModal(page);
    await page.locator('[data-testid="classroom-seat-grid"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="classroom-seat-3"]').click();
    await page.locator('[data-testid="classroom-confirm-seat"]').click();
    await page.waitForTimeout(800);
    await judge(page, {
        who: 'student',
        name: 'student-seat (kicked + pending + selected + error)',
        shot: 'student-seat-pending',
        primary: '[data-testid="classroom-confirm-seat"]',
    });
    await ctx.close();
}

// ---------- student-seat: kicked + 却下バナー + 30 秒後の強調 + 番号エラー ----------
{
    const { ctx, page } = await studentPage({
        storage: {
            'smalruby:classroom': session(),
            'smalruby:classroom:kickRequest': {
                requestId: 'kr-old',
                joinCode: 'abc234',
                seatNumber: 12,
                reason: null,
                createdAt: new Date().toISOString(),
            },
        },
        routes: kickedRoutes([]),
    });
    await openModal(page);
    await page.locator('[data-testid="classroom-seat-grid"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="classroom-seat-number-toggle"]').click();
    await page.locator('[data-testid="classroom-seat-number-input"]').fill('99');
    await page.locator('[data-testid="classroom-seat-number-submit"]').click();
    if (!SKIP_IDLE) {
        await page.locator('[data-testid="classroom-seat-idle-guide"][data-variant="idle"]').waitFor({ timeout: 40000 });
    }
    await page.waitForTimeout(500);
    await judge(page, { who: 'student', name: 'student-seat (kicked + rejected + idle + input error)', shot: 'student-seat-rejected' });
    await ctx.close();
}

// ---------- student-seat: 前回の番号が使用中 (すぐ出る案内の枠) + kicked + 退室依頼の待機中 (#1796) ----------
{
    const { ctx, page } = await studentPage({
        storage: {
            'smalruby:classroom': session(),
            'smalruby:classroom:lastSeats': { 'group:g1': 9 },
        },
        routes: kickedRoutes([]),
    });
    await openModal(page);
    await page.locator('[data-testid="classroom-seat-grid"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="classroom-seat-idle-guide"][data-variant="previousTaken"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    await judge(page, { who: 'student', name: 'student-seat (previous seat in use + kicked)', shot: 'student-seat-previous-taken' });
    await ctx.close();
}

// ---------- student-seat (ひらがな): 「しようちゅう」が席のボタンに収まるか (#1796) ----------
{
    const { ctx, page } = await studentPage({
        locale: 'ja-Hira',
        storage: { 'smalruby:classroom:lastSeats': { 'group:g1': 9 } },
    });
    await openModal(page);
    await page.locator('[data-testid="classroom-join-code-input"]').fill('abc234');
    await page.locator('[data-testid="classroom-join-submit"]').click();
    await page.locator('[data-testid="classroom-seat-grid"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(300);
    // 使用中の字がボタンの外にはみ出した席の番号。
    const overflowing = await page.evaluate(() =>
        [...document.querySelectorAll('[data-testid^="classroom-seat-"][data-occupied="1"]')]
            .filter((b) => {
                const r = b.getBoundingClientRect();
                return [...b.querySelectorAll('span')].some((el) => {
                    const e = el.getBoundingClientRect();
                    return e.left < r.left || e.right > r.right || e.top < r.top || e.bottom > r.bottom;
                });
            })
            .map((b) => b.dataset.seat),
    );
    if (overflowing.length > 0) {
        record({ who: 'student', name: 'student-seat (ja-Hira) label overflow', ok: false, modal: '-', body: '-', page: '-', note: `seats ${overflowing.join(',')}` });
    }
    await judge(page, { who: 'student', name: 'student-seat (ja-Hira, 40 seats, previous seat in use)', shot: 'student-seat-ja-hira' });
    await ctx.close();
}

// ---------- 退室依頼ダイアログ (エラー付き) ----------
{
    const { ctx, page } = await studentPage({
        routes: (p) =>
            p.route('**/classrooms/lookup/kick-request', (r) => r.fulfill({ status: 500, json: { error: 'Internal error' } })),
    });
    await openModal(page);
    await page.locator('[data-testid="classroom-join-code-input"]').fill('abc234');
    await page.locator('[data-testid="classroom-join-submit"]').click();
    await page.locator('[data-testid="classroom-seat-1"]').click();
    // ダイアログが出なければ座席画面を測って誤って PASS しないよう、ここで失敗させる。
    await page.locator('[data-testid="kick-request-confirm-dialog"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="kick-request-reason-input"]').fill('きのうと同じ席にすわっています。番号をまちがえたかもしれません。');
    await page.locator('[data-testid="kick-request-submit"]').click();
    await page.waitForTimeout(600);
    await judge(page, { who: 'student', name: 'kick-request dialog (+ error)', shot: 'student-kick-dialog' });
    await ctx.close();
}

// ---------- student-joined (長い名前 + 前回のコメント + 主ボタン + ほかの始め方 3 つ・#1793) ----------
// この課題の提出・前回の提出物・スターターが全部ある → 主ボタンは「この課題で出した作品から続ける」で、
// 「ほかの始め方」を開くと 3 つ (前回・スターター・いまの作品のまま) が並ぶ。閉じた状態と開いた状態を測る。
// 続けてこの課題の提出が無い (主ボタンは前回の作品) 状態も測る。
for (const [label, continuable, shots] of [
    ['all ways', CONTINUABLE, ['student-joined', 'student-joined-others']],
    ['previous first', { ...CONTINUABLE, current: null }, ['student-joined-previous', 'student-joined-previous-others']],
]) {
    const { ctx, page } = await studentPage({
        routes: async (p) => {
            await p.route('**/continuable-submissions', (r) => r.fulfill({ json: continuable }));
            // ページなし・スターターだけの課題 → 参加完了画面に主ボタンと「ほかの始め方」。
            await p.route('**/classrooms/c1/assignment', (r) =>
                r.fulfill({
                    json: { assignment: { pages: [], starterUrl: 'https://example.invalid/starter.sb3' } },
                }),
            );
            await p.route('**/classrooms/join', (r) =>
                r.fulfill({
                    json: {
                        classroomId: 'c1',
                        className: LONG_CLASS,
                        classYear: 2026,
                        assignmentName: LONG_ASSIGNMENT,
                        seatNumber: 3,
                        memberId: 'seat-03',
                        sessionToken: 'stub',
                        hasAssignment: true,
                        previousComment: { assignmentName: LONG_ASSIGNMENT, teacherComment: LONG_COMMENT, status: 'returned' },
                    },
                }),
            );
        },
    });
    await openModal(page);
    await page.locator('[data-testid="classroom-join-code-input"]').fill('abc234');
    await page.locator('[data-testid="classroom-join-submit"]').click();
    await page.locator('[data-testid="classroom-seat-3"]').click();
    await page.locator('[data-testid="classroom-confirm-seat"]').click();
    await page.locator('[data-testid="classroom-phase-student-joined"]').waitFor({ timeout: 10000 });
    await page.locator('[data-testid="classroom-start-others-toggle"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(500);
    await judge(page, {
        who: 'student',
        name: `student-joined (${label}: long names + previous comment + main button)`,
        shot: shots[0],
        primary: '[data-testid="classroom-start-main"]',
    });
    await page.locator('[data-testid="classroom-start-others-toggle"]').click();
    await page.locator('[data-testid="classroom-start-others"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    await judge(page, {
        who: 'student',
        name: `student-joined (${label}: other ways open)`,
        shot: shots[1],
        primary: '[data-testid="classroom-start-other-keep"]',
    });
    await ctx.close();
}

// ---------- student-assignment (長いページ + 画像 + 前回のコメント・#1793) ----------
// 最初のページの主ボタンは「つぎのページ」。最後のページ (これも長い) で決めた始め方 + 「ほかの始め方」を開いた状態を測る。
// クラスに属する課題で、今日の課題がこの課題: 見出しの行に「課題の一覧」が出る (#3846)。
{
    const LONG_PAGE = `${'ねこを矢印キーで動かして、迷路の壁に当たったらはじめの場所にもどるようにしよう。'.repeat(6)}`;
    const IMAGE = `data:image/svg+xml,${encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#cde"/></svg>',
    )}`;
    const { ctx, page } = await studentPage({
        routes: async (p) => {
            await routeContinuable(p);
            await p.route('**/classrooms/c1/class-assignments', (r) =>
                r.fulfill({
                    json: {
                        groupId: 'g1',
                        className: LONG_CLASS,
                        topics: [],
                        todayAssignmentId: 'c1',
                        assignments: [
                            { classroomId: 'c1', name: LONG_ASSIGNMENT, topic: null, sortDate: new Date().toISOString(), status: 'todo' },
                        ],
                    },
                }),
            );
            await p.route('**/classrooms/c1/assignment', (r) =>
                r.fulfill({
                    json: {
                        assignment: {
                            pages: [
                                { text: LONG_PAGE, imageUrl: IMAGE },
                                { text: LONG_PAGE, imageUrl: IMAGE },
                            ],
                            starterUrl: 'https://example.invalid/starter.sb3',
                        },
                    },
                }),
            );
            await p.route('**/classrooms/join', (r) =>
                r.fulfill({
                    json: {
                        classroomId: 'c1',
                        className: LONG_CLASS,
                        classYear: 2026,
                        assignmentName: LONG_ASSIGNMENT,
                        seatNumber: 3,
                        memberId: 'seat-03',
                        sessionToken: 'stub',
                        hasAssignment: true,
                        previousComment: { assignmentName: LONG_ASSIGNMENT, teacherComment: LONG_COMMENT, status: 'returned' },
                    },
                }),
            );
        },
    });
    await openModal(page);
    await page.locator('[data-testid="classroom-join-code-input"]').fill('abc234');
    await page.locator('[data-testid="classroom-join-submit"]').click();
    await page.locator('[data-testid="classroom-seat-3"]').click();
    await page.locator('[data-testid="classroom-confirm-seat"]').click();
    await page.locator('[data-testid="classroom-assignment-main-next"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(500);
    await judge(page, {
        who: 'student',
        name: 'student-assignment (first page: long page + image + previous comment + next page)',
        shot: 'student-assignment',
        primary: '[data-testid="classroom-assignment-main-next"]',
    });
    await page.locator('[data-testid="classroom-assignment-main-next"]').click();
    await page.locator('[data-testid="classroom-start-others-toggle"]').click();
    await page.locator('[data-testid="classroom-start-others"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    await judge(page, {
        who: 'student',
        name: 'student-assignment (last page: long page + image + main button + other ways open)',
        shot: 'student-assignment-last',
        primary: '[data-testid="classroom-start-other-keep"]',
    });
    // 保存していない変更があるとき、作品を置きかえる前の確認が始め方の代わりに出る (#4659)
    await page.waitForFunction(() => window.smalruby && window.smalruby.vm, { timeout: 30000 });
    await page.evaluate(() => window.smalruby.vm.emit('PROJECT_CHANGED'));
    await page.locator('[data-testid="classroom-start-other-starter"], [data-testid="classroom-start-main"]').first().click();
    await page.locator('[data-testid="classroom-replace-confirm"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    await judge(page, {
        who: 'student',
        name: 'student-assignment (last page: replace confirm)',
        shot: 'student-assignment-replace',
        primary: '[data-testid="classroom-replace-confirm-confirm"]',
    });
    await ctx.close();
}

// ---------- 「課題を見る」から開き直した課題パネル (#1793): 最後のページの「とじる」+「スタータープロジェクトを開く」 ----------
{
    const LONG_PAGE = `${'ねこを矢印キーで動かして、迷路の壁に当たったらはじめの場所にもどるようにしよう。'.repeat(6)}`;
    const IMAGE = `data:image/svg+xml,${encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#cde"/></svg>',
    )}`;
    const { ctx, page } = await studentPage({
        storage: { 'smalruby:classroom': session() },
        routes: async (p) => {
            await routeContinuable(p);
            await p.route('**/classrooms/c1/assignment', (r) =>
                r.fulfill({
                    json: {
                        assignment: {
                            pages: [
                                { text: LONG_PAGE, imageUrl: IMAGE },
                                { text: LONG_PAGE, imageUrl: IMAGE },
                            ],
                            starterUrl: 'https://example.invalid/starter.sb3',
                        },
                    },
                }),
            );
            await p.route('**/classrooms/verify-session', (r) =>
                r.fulfill({ json: { valid: true, hasAssignment: true, submission: null } }),
            );
        },
    });
    await openModal(page);
    await page.locator('[data-testid="classroom-view-assignment-button"]').click();
    await page.locator('[data-testid="classroom-assignment-main-next"]').click();
    await page.locator('[data-testid="classroom-assignment-close"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(500);
    await judge(page, {
        who: 'student',
        name: 'student-assignment (reopened, last page: long page + image + close)',
        shot: 'student-assignment-reopened',
        primary: '[data-testid="classroom-assignment-close"]',
    });
    await ctx.close();
}

// ---------- おかえりなさい (#1794): 返却済み + 長いコメント + 長い名前 ----------
// 一番長い状態: 返却のコメント・「作品を読み込み直す」を開いた (この課題・前回・スターター)・
// 「みんなの作品を見る」。続けて「クラスから出る」の確認、メニューバーの「提出する」→ 提出確認。
const routeWelcomeBack = (submission) => async (p) => {
    await routeContinuable(p);
    await p.route('**/classrooms/c1/assignment', (r) =>
        r.fulfill({
            json: {
                assignment: { pages: [{ text: 'x' }], starterUrl: 'https://example.invalid/starter.sb3' },
                peerView: 'always',
            },
        }),
    );
    await p.route('**/classrooms/verify-session', (r) =>
        r.fulfill({ json: { valid: true, hasAssignment: true, submission } }),
    );
};
{
    const { ctx, page } = await studentPage({
        storage: { 'smalruby:classroom': session({ submissionStatus: 'returned' }) },
        routes: routeWelcomeBack({
            status: 'returned',
            submittedAt: new Date().toISOString(),
            teacherComment: LONG_COMMENT,
        }),
    });
    await addBlock(page);
    await openModal(page);
    await page.locator('[data-testid="classroom-phase-student-status"]').waitFor({ timeout: 10000 });
    await page.locator('[data-testid="classroom-status-reload-toggle"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(800);
    await judge(page, {
        who: 'student',
        name: 'student-status (welcome back: returned + long comment + long names)',
        shot: 'student-status',
        primary: '[data-testid="classroom-status-continue"]',
    });
    await page.locator('[data-testid="classroom-status-reload-toggle"]').click();
    await page.locator('[data-testid="classroom-status-reload-starter"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    await judge(page, {
        who: 'student',
        name: 'student-status (welcome back: reload open — this assignment, last time, starter)',
        shot: 'student-status-reload',
        primary: '[data-testid="classroom-leave"]',
    });
    // 保存していない変更があるとき、作品を置きかえる前の確認がボタンの並びの代わりに出る (#4659)
    await page.evaluate(() => window.smalruby.vm.emit('PROJECT_CHANGED'));
    await page.locator('[data-testid="classroom-status-reload-starter"]').click();
    await page.locator('[data-testid="classroom-replace-confirm"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    await judge(page, {
        who: 'student',
        name: 'student-status (welcome back: replace confirm)',
        shot: 'student-status-replace',
        primary: '[data-testid="classroom-replace-confirm-confirm"]',
    });
    await page.locator('[data-testid="classroom-replace-confirm-cancel"]').click();
    await page.locator('[data-testid="classroom-leave"]').click();
    await page.locator('[data-testid="classroom-leave-dialog"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    await judge(page, {
        who: 'student',
        name: 'student-status (welcome back: leave confirm)',
        shot: 'student-status-leave',
        primary: '[data-testid="classroom-leave-confirm"]',
    });
    await page.locator('[data-testid="classroom-leave-cancel"]').click();
    // 提出はメニューバーの「提出する」から (#1795)。この画面には提出のボタンが無い。
    if (await page.locator('[data-testid="classroom-submit-button"]').count()) {
        record({ who: 'student', name: 'student-status has no submit button', ok: false, modal: '-', body: '-', page: '-' });
    }
    await page.$eval('[data-testid="classroom-menu-submit"]', (el) => el.click());
    await page.locator('[data-testid="classroom-phase-submit-confirm"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(1500);
    await judge(page, {
        who: 'student',
        name: 'submit-confirm',
        shot: 'student-submit-confirm',
        primary: '[data-testid="classroom-submit-confirm"]',
    });
    await ctx.close();
}

// ---------- 先生のコメントが 500 字で改行も多いとき (#1963) ----------
// おかえりなさい → もう一度の提出の確認、参加した直後の「前回の先生からのコメント」で、
// 吹き出しの中だけがスクロールし、主ボタンが 600 に収まること。
{
    const { ctx, page } = await studentPage({
        storage: { 'smalruby:classroom': session({ submissionStatus: 'returned' }) },
        routes: routeWelcomeBack({
            status: 'returned',
            submittedAt: new Date().toISOString(),
            teacherComment: HUGE_COMMENT,
        }),
    });
    await addBlock(page);
    await openModal(page);
    await page.locator('[data-testid="classroom-phase-student-status"]').waitFor({ timeout: 10000 });
    await page.locator('[data-testid="classroom-status-reload-toggle"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(800);
    await judge(page, {
        who: 'student',
        name: 'student-status (welcome back: returned + 500-char comment with many line breaks)',
        shot: 'student-status-huge-comment',
        primary: '[data-testid="classroom-status-continue"]',
    });
    await page.$eval('[data-testid="classroom-menu-submit"]', (el) => el.click());
    await page.locator('[data-testid="classroom-phase-submit-confirm"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(1500);
    await judge(page, {
        who: 'student',
        name: 'submit-confirm (resubmit + 500-char comment with many line breaks)',
        shot: 'student-submit-confirm-huge-comment',
        primary: '[data-testid="classroom-submit-confirm"]',
    });
    await ctx.close();
}
{
    const { ctx, page } = await studentPage({
        routes: async (p) => {
            await p.route('**/continuable-submissions', (r) => r.fulfill({ json: CONTINUABLE }));
            await p.route('**/classrooms/c1/assignment', (r) =>
                r.fulfill({
                    json: { assignment: { pages: [], starterUrl: 'https://example.invalid/starter.sb3' } },
                }),
            );
            await p.route('**/classrooms/join', (r) =>
                r.fulfill({
                    json: {
                        classroomId: 'c1',
                        className: LONG_CLASS,
                        classYear: 2026,
                        assignmentName: LONG_ASSIGNMENT,
                        seatNumber: 3,
                        memberId: 'seat-03',
                        sessionToken: 'stub',
                        hasAssignment: true,
                        previousComment: { assignmentName: LONG_ASSIGNMENT, teacherComment: HUGE_COMMENT, status: 'returned' },
                    },
                }),
            );
        },
    });
    await openModal(page);
    await page.locator('[data-testid="classroom-join-code-input"]').fill('abc234');
    await page.locator('[data-testid="classroom-join-submit"]').click();
    await page.locator('[data-testid="classroom-seat-3"]').click();
    await page.locator('[data-testid="classroom-confirm-seat"]').click();
    await page.locator('[data-testid="classroom-phase-student-joined"]').waitFor({ timeout: 10000 });
    await page.locator('[data-testid="classroom-start-others-toggle"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(500);
    await judge(page, {
        who: 'student',
        name: 'student-joined (500-char previous comment with many line breaks + main button)',
        shot: 'student-joined-huge-comment',
        primary: '[data-testid="classroom-start-main"]',
    });
    await ctx.close();
}

// おかえりなさい (提出済み・帯は全部緑)
{
    const { ctx, page } = await studentPage({
        storage: { 'smalruby:classroom': session({ submissionStatus: 'submitted' }) },
        routes: routeWelcomeBack({ status: 'submitted', submittedAt: new Date().toISOString() }),
    });
    await addBlock(page);
    await openModal(page);
    await page.locator('[data-testid="classroom-phase-student-status"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(800);
    await judge(page, {
        who: 'student',
        name: 'student-status (welcome back: submitted)',
        shot: 'student-status-submitted',
        primary: '[data-testid="classroom-status-continue"]',
    });
    await ctx.close();
}

// おかえりなさい (リロードしたあと・#1825): 作品は新しい作品のまま + この課題の提出物がある →
// 主ボタンは「この課題で出した作品から続ける」、「このまま つづける」は小さなリンク。
{
    const { ctx, page } = await studentPage({
        storage: { 'smalruby:classroom': session({ submissionStatus: 'submitted' }) },
        routes: routeWelcomeBack({ status: 'submitted', submittedAt: new Date().toISOString() }),
    });
    await openModal(page);
    await page.locator('[data-testid="classroom-status-continue-current"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(800);
    if (!(await page.locator('[data-testid="classroom-status-continue-as-is"]').count())) {
        record({ who: 'student', name: 'welcome back: 「このまま つづける」 link', ok: false, modal: '-', body: '-', page: '-' });
    }
    await judge(page, {
        who: 'student',
        name: 'student-status (welcome back after a reload: continue from this assignment)',
        shot: 'student-status-continue-submission',
        primary: '[data-testid="classroom-status-continue-current"]',
    });
    await ctx.close();
}

// おかえりなさい (リロードしたあと・未提出): 作品は新しい作品のまま + この課題の提出物が無い +
// 課題にスターターがある → 主ボタンは「スターターから始める」、「このまま つづける」は小さなリンク。
{
    const { ctx, page } = await studentPage({
        storage: { 'smalruby:classroom': session() },
        routes: async (p) => {
            await routeWelcomeBack(null)(p);
            // 後から張った route が先に当たる: この課題の提出物は無い (前回の提出物はある)
            await p.route('**/continuable-submissions', (r) => r.fulfill({ json: { ...CONTINUABLE, current: null } }));
        },
    });
    await openModal(page);
    await page.locator('[data-testid="classroom-status-start-starter"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(800);
    if (!(await page.locator('[data-testid="classroom-status-continue-as-is"]').count())) {
        record({ who: 'student', name: 'welcome back: 「このまま つづける」 link (starter)', ok: false, modal: '-', body: '-', page: '-' });
    }
    if (await page.locator('[data-testid="classroom-status-start-starter"]').isDisabled()) {
        record({ who: 'student', name: 'welcome back: starter main button enabled', ok: false, modal: '-', body: '-', page: '-' });
    }
    await judge(page, {
        who: 'student',
        name: 'student-status (welcome back after a reload, not submitted: start from the starter)',
        shot: 'student-status-start-starter',
        primary: '[data-testid="classroom-status-start-starter"]',
    });
    await ctx.close();
}

// ---------- レッスンの課題 (EPIC #1592 / #1599) ----------
// 一番長い状態: 11 チャレンジ全部を選び★ 4 つ・作品も提出する・長い名前。
const LESSON_IDS = [
    'blocks-l1-key-sound', 'blocks-l1-arrow-move', 'blocks-l1-click-say', 'blocks-l1-repeat',
    'blocks-l1-if', 'blocks-l1-ask-answer', 'blocks-l1-quiz',
    'blocks-l1-count', 'blocks-l1-broadcast', 'blocks-l1-speak', 'blocks-l1-message-list',
];
const LESSON = {
    courseId: 'kyou-kara-programmer',
    challengeIds: LESSON_IDS,
    requiredChallengeIds: ['blocks-l1-arrow-move', 'blocks-l1-if', 'blocks-l1-count', 'blocks-l1-broadcast'],
    completion: { type: 'count', count: 8 },
    submitWork: true,
    scoring: null,
};
const lessonRecords = (ids) => ({
    version: 1,
    challenges: Object.fromEntries(
        ids.map((id) => [id, { completedAt: '2026-11-15T01:00:00.000Z', courseId: 'kyou-kara-programmer', lessonId: 'x' }]),
    ),
});
const CONSENT_ANSWERED = { [`c1#7#j${SESSION_JOINED_AT}`]: { answer: 'mine', beforeIds: [], decidedAt: '2026-11-15T00:00:00.000Z' } };
const routeLessonAssignment = (p) =>
    p.route('**/classrooms/c1/assignment', (r) => r.fulfill({ json: { assignment: null, lesson: LESSON } }));

// 参加完了: レッスンの課題の説明 +「はじめる」(どこから始めるかの選択肢は出さない)
{
    const { ctx, page } = await studentPage({
        routes: async (p) => {
            await routeContinuable(p);
            await routeLessonAssignment(p);
            await p.route('**/classrooms/join', (r) =>
                r.fulfill({
                    json: {
                        classroomId: 'c1',
                        className: LONG_CLASS,
                        classYear: 2026,
                        assignmentName: LONG_ASSIGNMENT,
                        seatNumber: 3,
                        memberId: 'seat-03',
                        sessionToken: 'stub',
                        hasAssignment: false,
                        previousComment: { assignmentName: LONG_ASSIGNMENT, teacherComment: LONG_COMMENT, status: 'returned' },
                    },
                }),
            );
        },
    });
    await openModal(page);
    await page.locator('[data-testid="classroom-join-code-input"]').fill('abc234');
    await page.locator('[data-testid="classroom-join-submit"]').click();
    await page.locator('[data-testid="classroom-seat-3"]').click();
    await page.locator('[data-testid="classroom-confirm-seat"]').click();
    await page.locator('[data-testid="classroom-start-main"]').waitFor({ timeout: 10000 });
    // レッスンの課題は「よく読もう… n」の待ちがある。docs の画像は「はじめる」が押せる状態で撮る。
    await page.waitForFunction(() => !document.querySelector('[data-testid="classroom-start-main"]')?.disabled, null, {
        timeout: 15000,
    });
    await page.waitForTimeout(500);
    await judge(page, {
        who: 'student',
        name: 'student-joined (lesson assignment + previous comment)',
        shot: 'student-joined-lesson',
        primary: '[data-testid="classroom-start-main"]',
    });
    await ctx.close();
}

// 課題のページとスターターがあるレッスンの課題 (#1793): 最後のページにレッスンの説明 +「はじめる」+
// 「ほかの始め方」(この課題・前回・スターター) を開いた状態。ページも長くして一番長い状態にする。
{
    const LONG_PAGE = `${'ねこを矢印キーで動かして、迷路の壁に当たったらはじめの場所にもどるようにしよう。'.repeat(6)}`;
    const IMAGE = `data:image/svg+xml,${encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#cde"/></svg>',
    )}`;
    const { ctx, page } = await studentPage({
        routes: async (p) => {
            await routeContinuable(p);
            await p.route('**/classrooms/c1/assignment', (r) =>
                r.fulfill({
                    json: {
                        assignment: {
                            pages: [{ text: LONG_PAGE, imageUrl: IMAGE }],
                            starterUrl: 'https://example.invalid/starter.sb3',
                        },
                        lesson: LESSON,
                    },
                }),
            );
            await p.route('**/classrooms/join', (r) =>
                r.fulfill({
                    json: {
                        classroomId: 'c1',
                        className: LONG_CLASS,
                        classYear: 2026,
                        assignmentName: LONG_ASSIGNMENT,
                        seatNumber: 3,
                        memberId: 'seat-03',
                        sessionToken: 'stub',
                        hasAssignment: true,
                        previousComment: { assignmentName: LONG_ASSIGNMENT, teacherComment: LONG_COMMENT, status: 'returned' },
                    },
                }),
            );
        },
    });
    await openModal(page);
    await page.locator('[data-testid="classroom-join-code-input"]').fill('abc234');
    await page.locator('[data-testid="classroom-join-submit"]').click();
    await page.locator('[data-testid="classroom-seat-3"]').click();
    await page.locator('[data-testid="classroom-confirm-seat"]').click();
    await page.locator('[data-testid="classroom-start-others-toggle"]').click();
    await page.locator('[data-testid="classroom-start-others"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(500);
    await judge(page, {
        who: 'student',
        name: 'student-assignment (lesson + starter: long page + image + lesson notice + other ways open)',
        shot: 'student-assignment-lesson',
        primary: '[data-testid="classroom-start-other-starter"]',
    });
    await ctx.close();
}

// おかえりなさい: 進み具合 (とちゅう・★ 残り / 課題クリア) + 提出状況 +「作品を読み込み直す」を開いた状態。
// 返却 + 長いコメントのときと、まだ提出していない (提出の案内が出る) とき。主ボタンは、とちゅうは
// 「レッスンを続ける」、課題クリアのあとは「つづける」(#1794)。
// 新しい版のチャレンジがある課題 (#1599 M1): 読み込み直しの一言 + 提出の案内。
const LESSON_WITH_UNKNOWN = { ...LESSON, challengeIds: [...LESSON_IDS, 'not-in-this-build'] };
for (const [label, done, primary, returned, lesson = LESSON] of [
    ['in progress', LESSON_IDS.slice(0, 6), 'classroom-continue-lesson-button', true],
    ['cleared + returned', LESSON_IDS.slice(0, 9), 'classroom-status-continue', true],
    ['cleared + submit guide', LESSON_IDS.slice(0, 9), 'classroom-status-continue', false],
    ['unknown challenge + submit guide', LESSON_IDS.slice(0, 3), 'classroom-status-continue', false, LESSON_WITH_UNKNOWN],
    ['unknown challenge + returned', LESSON_IDS.slice(0, 3), 'classroom-status-continue', true, LESSON_WITH_UNKNOWN],
]) {
    const submission = returned
        ? { status: 'returned', submittedAt: new Date().toISOString(), teacherComment: LONG_COMMENT }
        : null;
    const { ctx, page } = await studentPage({
        storage: {
            'smalruby:classroom': session({ submissionStatus: returned ? 'returned' : null, studentLesson: lesson }),
            'smalruby:lessonProgress': lessonRecords(done),
            // 本人の確認 (#1600) は答えたことにする (下の別のブロックで測る)
            'smalruby:lessonAssignmentConsent': CONSENT_ANSWERED,
        },
        routes: async (p) => {
            await routeContinuable(p);
            await p.route('**/classrooms/c1/assignment', (r) => r.fulfill({ json: { assignment: null, lesson } }));
            await p.route('**/classrooms/verify-session', (r) =>
                r.fulfill({
                    json: { valid: true, hasAssignment: false, submission },
                }),
            );
        },
    });
    await openModal(page);
    await page.locator('[data-testid="classroom-status-lesson-progress"]').waitFor({ timeout: 10000 });
    // 「作品を読み込み直す」を開いた一番長い状態で測る
    await page.locator('[data-testid="classroom-status-reload-toggle"]').click();
    await page.waitForTimeout(800);
    await judge(page, {
        who: 'student',
        name: `student-status (lesson ${label} + reload open)`,
        shot: `student-status-lesson-${label.replace(/[^a-z]+/g, '-')}`,
        primary: `[data-testid="${primary}"]`,
    });
    await ctx.close();
}

// レッスン表の課題の帯 (#1771): 1 行の文・丸なし。「はじめる」/「レッスンを続ける」で開いた課題のチャレンジだけの
// レッスン表ではコースの進み具合 (バーと「n / 全部」) を出さない。クラスに参加していないときのメニューの
// 「レッスン」(コース全体) では出す (課題に参加中のメニューは課題だけの表・#3311)。
// チャレンジの中の小さな帯は「あと N つ（★ R つ）」だけ。
const bandInfo = (page) =>
    page.evaluate(() => {
        const band = document.querySelector('[data-testid="lesson-assignment-band"]');
        const rem = document.querySelector('[data-testid="lesson-assignment-band"] [data-testid="lesson-assignment-remaining"], [data-testid="lesson-assignment-band"] [data-testid="lesson-assignment-cleared"]');
        return {
            text: band ? band.querySelector('div').textContent : null,
            height: band ? Math.round(band.getBoundingClientRect().height) : null,
            remaining: rem ? rem.textContent : null,
            dots: document.querySelectorAll('[data-testid="lesson-assignment-band"] [data-testid="lesson-assignment-dot"]').length,
            courseProgress: document.querySelectorAll('[data-testid="lessons-library-course-progress"]').length,
        };
    });
for (const [label, done, shot] of [
    ['in progress', LESSON_IDS.slice(0, 1), 'student-lessons-library-assignment'],
    ['cleared + submit guide', LESSON_IDS.slice(0, 9), 'student-lessons-library-assignment-cleared'],
]) {
    const { ctx, page } = await studentPage({
        storage: {
            'smalruby:classroom': session({ studentLesson: LESSON }),
            'smalruby:lessonProgress': lessonRecords(done),
            'smalruby:lessonAssignmentConsent': CONSENT_ANSWERED,
        },
        routes: async (p) => {
            await routeContinuable(p);
            await routeLessonAssignment(p);
            await p.route('**/classrooms/verify-session', (r) =>
                r.fulfill({ json: { valid: true, hasAssignment: false, submission: null } }),
            );
        },
    });
    await openModal(page);
    await page.locator('[data-testid="classroom-continue-lesson-button"]').click();
    await page.locator('[data-testid="lesson-assignment-band"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(600);
    const info = await bandInfo(page);
    console.log(`  band (${label}): ${JSON.stringify(info)}`);
    const bandOk = info.dots === 0 && info.courseProgress === 0;
    await judge(page, {
        who: 'student',
        name: `lessons library (assignment only, ${label}) — no dots ${info.dots === 0}, no course progress ${info.courseProgress === 0}`,
        body: '[data-testid="lessons-library"]',
        shot,
    });
    if (!bandOk) rows[rows.length - 1].ok = false;
    if (label === 'in progress') {
        // チャレンジの中の小さな帯
        await page.locator('[data-testid^="lessons-library-challenge-"][data-next="true"]').first().click();
        await page.locator('[data-testid="lesson-task-bar-assignment"]').waitFor({ timeout: 15000 });
        await page.waitForTimeout(800);
        const compact = await page.$eval('[data-testid="lesson-task-bar-assignment"]', (el) => ({
            text: el.textContent,
            dots: el.querySelectorAll('[data-testid="lesson-assignment-dot"]').length,
        }));
        console.log(`  compact band: ${JSON.stringify(compact)}`);
        await page.screenshot({ path: resolve(SHOT_DIR, 'viewport-student-lesson-task-bar-assignment.png') });
        if (DOCS_SHOTS) {
            await page.screenshot({ path: resolve(REPO_ROOT, 'docs', 'classroom', 'screenshots', '0326-lesson-task-bar-assignment.png') });
        }
    }
    await ctx.close();
}
// メニューの「レッスン」: 課題 (レッスン付き) に参加中は、「はじめる」と同じ課題だけの表で開く (#3311)。
// 課題の帯は出し、コースの進み具合 (バーと「n / 全部」) は出さない。表に出るコースは課題のコースだけ。
const courseCount = (page) =>
    page.evaluate(() => document.querySelectorAll('[data-testid^="lessons-library-course-toggle-"]').length);
{
    const { ctx, page } = await studentPage({
        storage: {
            'smalruby:classroom': session({ studentLesson: LESSON }),
            'smalruby:lessonProgress': lessonRecords(LESSON_IDS.slice(0, 1)),
            'smalruby:lessonAssignmentConsent': CONSENT_ANSWERED,
        },
        routes: async (p) => {
            await routeContinuable(p);
            await routeLessonAssignment(p);
            await p.route('**/classrooms/verify-session', (r) =>
                r.fulfill({ json: { valid: true, hasAssignment: false, submission: null } }),
            );
        },
    });
    // 課題の設定を読み込ませるため、一度クラスの画面を開いて閉じる
    await openModal(page);
    await page.locator('[data-testid="classroom-status-lesson-progress"]').waitFor({ timeout: 10000 });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    await page.$eval('[data-testid="menu-bar-lessons"]', (el) => el.click());
    await page.locator('[data-testid="lesson-assignment-band"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(600);
    const info = { ...(await bandInfo(page)), courses: await courseCount(page) };
    console.log(`  band (menu, in the assignment): ${JSON.stringify(info)}`);
    await judge(page, {
        who: 'student',
        name: `lessons library (menu while in the assignment) — assignment only ${info.courses === 1}, no dots ${info.dots === 0}, no course progress ${info.courseProgress === 0}`,
        body: '[data-testid="lessons-library"]',
        shot: 'student-lessons-library-menu-assignment',
    });
    if (!(info.dots === 0 && info.courseProgress === 0 && info.courses === 1)) rows[rows.length - 1].ok = false;
    await ctx.close();
}
// メニューの「レッスン」: クラスに参加していないときは、いままでどおりコース全体の表 (コースの進み具合を出す・課題の帯は無い)
{
    const { ctx, page } = await studentPage({
        storage: {
            'smalruby:lessonProgress': lessonRecords(LESSON_IDS.slice(0, 1)),
        },
        routes: routeContinuable,
    });
    await page.$eval('[data-testid="menu-bar-lessons"]', (el) => el.click());
    // 進み具合そのものは待たない (出なくなる退行を、時間切れの例外ではなく FAIL の行で出すため)
    await page.locator('[data-testid^="lessons-library-course-toggle-"]').first().waitFor({ timeout: 10000 });
    await page.waitForTimeout(600);
    const info = { ...(await bandInfo(page)), courses: await courseCount(page) };
    console.log(`  band (menu, whole course): ${JSON.stringify(info)}`);
    await judge(page, {
        who: 'student',
        name: `lessons library (whole course from the menu, not in a class) — all courses ${info.courses > 1}, course progress shown ${info.courseProgress > 0}, no band ${info.text === null}`,
        body: '[data-testid="lessons-library"]',
        shot: 'student-lessons-library-whole-course',
    });
    if (!(info.courseProgress > 0 && info.text === null && info.courses > 1)) rows[rows.length - 1].ok = false;
    await ctx.close();
}

// 本人の確認 (#1600): 端末に課題のチャレンジの記録が 11 個全部あるとき (一覧が一番長い)。
// クラスの画面を開くと、送る前に出る。1 つめ → ［ちがう（記録を消す）］→ 2 つめ。
{
    const { ctx, page } = await studentPage({
        storage: {
            'smalruby:classroom': session({ studentLesson: LESSON }),
            'smalruby:lessonProgress': lessonRecords(LESSON_IDS),
        },
        routes: async (p) => {
            await routeContinuable(p);
            await routeLessonAssignment(p);
            await p.route('**/classrooms/verify-session', (r) =>
                r.fulfill({ json: { valid: true, hasAssignment: false, submission: null } }),
            );
        },
    });
    await page.locator('[data-testid="lesson-progress-confirm"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(500);
    await judge(page, {
        who: 'student',
        name: 'lesson progress confirm (11 records)',
        body: '[data-testid="lesson-progress-confirm"]',
        shot: 'student-lesson-progress-confirm',
        primary: '[data-testid="lesson-progress-confirm-mine"]',
    });
    await page.locator('[data-testid="lesson-progress-confirm-not-mine"]').click();
    await page.locator('[data-testid="lesson-progress-confirm-clear"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    await judge(page, {
        who: 'student',
        name: 'lesson progress confirm (clear, second step)',
        body: '[data-testid="lesson-progress-confirm"]',
        shot: 'student-lesson-progress-confirm-clear',
        primary: '[data-testid="lesson-progress-confirm-clear"]',
    });
    await ctx.close();
}

// ---------- みんなの作品パネル + 画像ビューア (他者参照・#1210) ----------
// 一番長い状態: 自分以外の 39 席がすべて提出済み、スプライトの画像が 8 枚。
// パネル・ビューアがビューポートに収まり、ページが縦にスクロールしないこと、
// ビューアを開いたままブロックのエリアを押せる (非モーダル) ことを見る。
{
    const PNG_1PX =
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const ownSeat = 3;
    const peers = Array.from({ length: SEATS }, (_, i) => i + 1)
        .filter((n) => n !== ownSeat)
        .map((n) => ({
            seatNumber: n,
            submittedAt: '2026-10-25T10:00:00.000Z',
            thumbnailUrl: `https://example.invalid/peer/${n}/thumb.png`,
            screenshotUrls: Array.from({ length: 8 }, (_, k) => `https://example.invalid/peer/${n}/s${k}.png`),
            screenshotLabels: Array.from({ length: 8 }, (_, k) => `とても長いスプライトの名前その${k + 1}`),
        }));
    const { ctx, page } = await studentPage({
        storage: { 'smalruby:classroom': session({ seatNumber: ownSeat, submissionStatus: 'submitted' }) },
        routes: async (p) => {
            await p.route('**/classrooms/verify-session', (r) => r.fulfill({ json: { valid: true } }));
            await routeContinuable(p);
            await p.route('**/classrooms/c1/peer-submissions', (r) =>
                r.fulfill({ json: { peerView: 'always', submissions: peers } }),
            );
            await p.route('https://example.invalid/peer/**', (r) =>
                r.fulfill({ contentType: 'image/png', body: Buffer.from(PNG_1PX, 'base64') }),
            );
        },
    });
    await openModal(page);
    await page.locator('[data-testid="classroom-peer-view-button"]').click();
    await page.locator('[data-testid="classroom-peer-panel-seat-2"]:enabled').waitFor({ timeout: 10000 });
    const fits = (selector) =>
        page.evaluate((sel) => {
            const el = document.querySelector(sel);
            const r = el.getBoundingClientRect();
            const se = document.scrollingElement;
            const body = el.querySelector('[data-testid="classroom-peer-panel-body"]') || el;
            return {
                ok:
                    r.top >= 0 &&
                    r.bottom <= window.innerHeight &&
                    r.right <= window.innerWidth &&
                    body.scrollHeight <= body.clientHeight &&
                    se.scrollHeight <= se.clientHeight,
                bottom: Math.round(r.bottom),
                body: `${body.scrollHeight}/${body.clientHeight}`,
                page: `${se.scrollHeight}/${se.clientHeight}`,
            };
        }, selector);
    const panel = await fits('[data-testid="classroom-peer-panel"]');
    record({
        who: 'student',
        name: 'peer panel (39 submitted)',
        ok: panel.ok,
        modal: `bottom ${panel.bottom}`,
        body: panel.body,
        page: panel.page,
    });
    await page.screenshot({ path: resolve(SHOT_DIR, 'classroom-viewport-peer-panel.png') });

    await page.locator('[data-testid="classroom-peer-panel-seat-2"]').click();
    await page.locator('[data-testid="classroom-peer-viewer"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(600);
    const viewer = await fits('[data-testid="classroom-peer-viewer"]');
    // 非モーダル: ビューアとパネルの外 (スクリプトエリアの左寄り) は、その場所の要素が押せる。
    const editable = await page.evaluate(() => {
        const ws = document.querySelector('.injectionDiv') || document.querySelector('.blocklySvg');
        if (!ws) return false;
        const r = ws.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width * 0.45, r.bottom - 40);
        return !!hit && !hit.closest('[data-testid="classroom-peer-viewer"], [data-testid="classroom-peer-panel"]');
    });
    record({
        who: 'student',
        name: 'peer viewer (8 sprites)',
        ok: viewer.ok && editable,
        modal: `bottom ${viewer.bottom}`,
        body: viewer.body,
        page: `${viewer.page}${editable ? '' : ' (blocks not reachable)'}`,
    });
    await page.screenshot({ path: resolve(SHOT_DIR, 'classroom-viewport-peer-viewer.png') });
    if (DOCS_SHOTS) {
        await page.screenshot({ path: resolve(REPO_ROOT, 'docs/classroom/screenshots/0318-student-peer-viewer.png') });
    }
    await ctx.close();
}

// ---------- クラスの課題を選ぶ (EPIC #2704・#3403) ----------
// 一番長い状態: 長い課題名の課題 10 個 (トピックなし・トピック 3 つ・📌 あり・状態 4 種)。
// 課題の一覧は本文・ページともスクロールせず、一覧の枠 ([data-testid="class-assignments-list"]) の中だけが
// スクロールすること、今日の課題の帯・凡例・［もどる］が見えることを測る。
// 並びは「今日の課題」の帯 → 過ぎた課題の新しい順 → 閉じた「これからの課題（4）」(#3808)。いちばん長いのは
// 「これからの課題」を開いたときなので、枠の中のスクロールは開いてから測る。
const DAY = 24 * 60 * 60 * 1000;
const lessonDay = (offset) => new Date(Date.now() + offset * DAY).toISOString();
const CLASS_TOPICS = ['プログラミングの基本（順次・反復・分岐）', 'ゲームを作ろう（センサーと条件分岐）', '計測と制御'];
const CLASS_ASSIGNMENTS = {
    groupId: 'g1',
    className: LONG_CLASS,
    topics: CLASS_TOPICS,
    todayAssignmentId: 'c4',
    assignments: [
        { classroomId: 'c0', name: 'はじめてのスモウルビー（ねこを動かそう）', topic: null, sortDate: lessonDay(-35), status: 'returned' },
        { classroomId: 'c2', name: '順次：ねこに自己紹介をさせよう', topic: CLASS_TOPICS[0], sortDate: lessonDay(-28), status: 'returned' },
        { classroomId: 'c3', name: '反復：ずっと動き回るアニメーションを作ろう', topic: CLASS_TOPICS[0], sortDate: lessonDay(-21), status: 'submitted' },
        { classroomId: 'c5', name: '分岐：キーで向きを変えて歩かせよう', topic: CLASS_TOPICS[0], sortDate: lessonDay(-14), status: 'submitted' },
        { classroomId: 'c1', name: LONG_ASSIGNMENT, topic: CLASS_TOPICS[1], sortDate: lessonDay(-7), status: 'inProgress' },
        { classroomId: 'c4', name: 'ねこがりんごを集めるゲームを作ろう（得点とタイマーを付けて遊べるようにする）', topic: CLASS_TOPICS[1], sortDate: lessonDay(0), status: 'todo' },
        { classroomId: 'c6', name: 'ゲームを友だちと遊んで改良しよう', topic: CLASS_TOPICS[1], sortDate: lessonDay(7), status: 'todo' },
        { classroomId: 'c7', name: 'micro:bit の明るさセンサーで LED を光らせよう', topic: CLASS_TOPICS[2], sortDate: lessonDay(14), status: 'todo' },
        { classroomId: 'c8', name: '温度センサーで熱中症の注意を知らせよう', topic: CLASS_TOPICS[2], sortDate: lessonDay(21), status: 'todo' },
        { classroomId: 'c9', name: '自動で動く信号機を作ろう', topic: CLASS_TOPICS[2], sortDate: lessonDay(28), status: 'todo' },
    ],
};
const routeClassAssignments = (p) =>
    p.route('**/classrooms/c1/class-assignments', (r) => r.fulfill({ json: CLASS_ASSIGNMENTS }));

/**
 * 課題の一覧の枠と、見えていてほしい部品 (今日の課題の帯・凡例・［もどる］) の下端を測る。
 * @param {import('playwright').Page} page - 対象ページ
 * @returns {Promise<object>} 測定値
 */
const measureClassAssignments = (page) =>
    page.evaluate(() => {
        const bottom = (sel) => {
            const el = document.querySelector(sel);
            return el ? Math.round(el.getBoundingClientRect().bottom) : null;
        };
        const list = document.querySelector('[data-testid="class-assignments-list"]');
        return {
            vh: window.innerHeight,
            listScroll: list ? list.scrollHeight : null,
            listClient: list ? list.clientHeight : null,
            today: bottom('[data-testid="class-assignments-today"]'),
            legend: bottom('[data-testid="class-assignments-legend"]'),
            back: bottom('[data-testid="class-assignments-back"]'),
        };
    });

// 1. 参加完了の画面のクラスのストリーム (#3810。入った課題が今日の課題でない: 今日の課題の大きなカードと「前回」)
{
    const { ctx, page } = await studentPage({
        routes: async (p) => {
            await p.route('**/continuable-submissions', (r) => r.fulfill({ json: { previous: null, current: null } }));
            await p.route('**/classrooms/c1/assignment', (r) =>
                r.fulfill({ json: { assignment: { pages: [], starterUrl: 'https://example.invalid/starter.sb3' } } }),
            );
            await routeClassAssignments(p);
            await p.route('**/classrooms/join', (r) =>
                r.fulfill({
                    json: {
                        classroomId: 'c1',
                        className: LONG_CLASS,
                        classYear: 2026,
                        assignmentName: LONG_ASSIGNMENT,
                        seatNumber: 7,
                        memberId: 'seat-07',
                        sessionToken: 'stub',
                        hasAssignment: true,
                    },
                }),
            );
        },
    });
    await openModal(page);
    await page.locator('[data-testid="classroom-join-code-input"]').fill('abc234');
    await page.locator('[data-testid="classroom-join-submit"]').click();
    await page.locator('[data-testid="classroom-seat-7"]').click();
    await page.locator('[data-testid="classroom-confirm-seat"]').click();
    await page.locator('[data-testid="classroom-stream-today"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(500);
    await judge(page, {
        who: 'student',
        name: 'student-joined (class stream: today card + previous + assignment list link)',
        shot: 'student-joined-stream',
        // 導線の行の右端の「クラスから出る」(#3866) まで見えること
        primary: '[data-testid="classroom-leave"]',
    });
    await ctx.close();
}

// 1b. おかえりなさいで、いまの課題が今日の課題でも前回でもない (#3854): 今日の課題・いまの課題・前回のカード
{
    // いまの課題 (c1) を 2 週前に、前回を c5 (1 週前) にする
    const data = {
        ...CLASS_ASSIGNMENTS,
        assignments: CLASS_ASSIGNMENTS.assignments.map((a) => {
            if (a.classroomId === 'c1') return { ...a, sortDate: lessonDay(-14) };
            if (a.classroomId === 'c5') return { ...a, sortDate: lessonDay(-7), status: 'inProgress' };
            return a;
        }),
    };
    const { ctx, page } = await studentPage({
        storage: { 'smalruby:classroom': session({ groupId: 'g1', classYear: 2026 }) },
        routes: async (p) => {
            await routeWelcomeBack(null)(p);
            await p.route('**/classrooms/c1/class-assignments', (r) => r.fulfill({ json: data }));
            await p.route('**/classrooms/verify-session', (r) =>
                r.fulfill({ json: { valid: true, hasAssignment: true, submission: null, todayAssignmentId: 'c4' } }),
            );
        },
    });
    await addBlock(page);
    await openModal(page);
    await page.locator('[data-testid="classroom-stream-current"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(800);
    await judge(page, {
        who: 'student',
        name: 'student-status (welcome back: class stream + the open assignment that is neither today nor previous)',
        shot: 'student-status-stream-current',
        // 導線の行の右端の「クラスから出る」(#3866) まで見えること
        primary: '[data-testid="classroom-leave"]',
    });
    // ストリームの画面の「クラスから出る」の確認 (#3866): カード・課題の行・導線の行を置きかえる
    await page.locator('[data-testid="classroom-leave"]').click();
    await page.locator('[data-testid="classroom-leave-dialog"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    await judge(page, {
        who: 'student',
        name: 'student-status (welcome back: class stream + leave confirm)',
        shot: 'student-status-stream-leave',
        primary: '[data-testid="classroom-leave-confirm"]',
    });
    await ctx.close();
}

// 2. おかえりなさいのクラスのストリーム → 課題の一覧 → 移る前の確認 → 移る先への退室依頼 → 依頼中の案内
{
    const { ctx, page } = await studentPage({
        // クラスに属する課題なので、参加したときにクラスの年度も入る（見出しに「2026年度」が付く・#3583）
        storage: { 'smalruby:classroom': session({ groupId: 'g1', classYear: 2026 }) },
        routes: async (p) => {
            await routeWelcomeBack(null)(p);
            await routeClassAssignments(p);
            // 後から張った route が先に当たる: 先生が今日の課題を c4 に決めている
            await p.route('**/classrooms/verify-session', (r) =>
                r.fulfill({ json: { valid: true, hasAssignment: true, submission: null, todayAssignmentId: 'c4' } }),
            );
            // 移る先 (c2) では出席番号 07 が使用中
            await p.route('**/classrooms/c1/switch', (r) =>
                r.fulfill({ status: 409, json: { error: 'Seat 7 is already taken', reason: 'seat-taken', seatNumber: 7 } }),
            );
            await p.route('**/classrooms/c1/switch/kick-request', (r) => r.fulfill({ json: { requestId: 'sk1' } }));
            await p.route('**/classrooms/c1/switch/kick-request/**', (r) => r.fulfill({ json: { seatFree: false, requestActive: true } }));
        },
    });
    await addBlock(page);
    await openModal(page);
    await page.locator('[data-testid="classroom-stream-today"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(800);
    await judge(page, {
        who: 'student',
        name: 'student-status (welcome back: class stream + assignment list link)',
        shot: 'student-status-stream',
        // 導線の行の右端の「クラスから出る」(#3866) まで見えること
        primary: '[data-testid="classroom-leave"]',
    });

    await page.locator('[data-testid="classroom-open-class-assignments"]').click();
    await page.locator('[data-testid="class-assignments-later-toggle"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(500);
    await judge(page, {
        who: 'student',
        name: 'student-class-assignments (10 assignments, 3 topics + no topic, 📌, long names, upcoming folded)',
        shot: 'student-class-assignments',
        primary: '[data-testid="class-assignments-back"]',
    });
    await page.locator('[data-testid="class-assignments-later-toggle"]').click();
    await page.locator('[data-testid="class-assignment-row-c9"]').waitFor({ timeout: 10000 });
    await page.locator('[data-testid="class-assignments-list"]').evaluate((el) => {
        el.scrollTop = el.scrollHeight;
    });
    await page.waitForTimeout(300);
    await judge(page, {
        who: 'student',
        name: 'student-class-assignments (upcoming opened, scrolled to the bottom)',
        shot: 'student-class-assignments-upcoming',
        primary: '[data-testid="class-assignments-back"]',
    });
    const ca = await measureClassAssignments(page);
    await page.locator('[data-testid="class-assignments-list"]').evaluate((el) => {
        el.scrollTop = 0;
    });
    const visible = [ca.today, ca.legend, ca.back].every((b) => b !== null && b <= ca.vh);
    // 一覧が枠に収まらない件数なので、枠の中でスクロールしている (= 枠が伸びてページを押し出していない)
    const listScrolls = ca.listScroll !== null && ca.listScroll > ca.listClient;
    record({
        who: 'student',
        name: 'student-class-assignments: list scrolls inside, today band / legend / back visible',
        ok: visible && listScrolls,
        modal: '-',
        body: `list ${ca.listScroll}/${ca.listClient}`,
        page: '-',
        note: `bottom: today ${ca.today} legend ${ca.legend} back ${ca.back} / ${ca.vh}`,
    });

    // 作品を変えているので、ほかの課題の行を押すと移る前の確認が出る
    await page.locator('[data-testid="class-assignment-row-c2"]').click();
    await page.locator('[data-testid="class-assignment-switch-confirm"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    await judge(page, {
        who: 'student',
        name: 'student-class-assignments (switch confirm)',
        shot: 'student-class-assignment-switch-confirm',
        primary: '[data-testid="class-assignment-submit-then-switch"]',
    });

    await page.locator('[data-testid="class-assignment-switch-without-submit"]').click();
    await page.locator('[data-testid="kick-request-confirm-dialog"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="kick-request-reason-input"]').fill('前の時間に別の人がこの番号で入ったかもしれません。');
    await page.waitForTimeout(300);
    await judge(page, {
        who: 'student',
        name: 'student-class-assignments (kick request to the assignment to move to)',
        shot: 'student-class-assignment-switch-kick',
        primary: '[data-testid="kick-request-submit"]',
    });

    await page.locator('[data-testid="kick-request-submit"]').click();
    await page.locator('[data-testid="class-assignments-kick-pending"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(500);
    await judge(page, {
        who: 'student',
        name: 'student-class-assignments (kick request pending notice)',
        shot: 'student-class-assignments-kick-pending',
        primary: '[data-testid="class-assignments-back"]',
    });
    await ctx.close();
}

// 3. いまの課題 (c1) の保存期限が切れた (#3877): 一覧は期限内の課題だけで currentExpired。
//    おかえりなさいに今日の課題のカード → 課題の一覧に理由の 1 行 → 移る前の確認 (提出を勧めない)
{
    const data = {
        ...CLASS_ASSIGNMENTS,
        currentExpired: true,
        assignments: CLASS_ASSIGNMENTS.assignments.filter((a) => a.classroomId !== 'c1'),
    };
    const { ctx, page } = await studentPage({
        storage: { 'smalruby:classroom': session({ groupId: 'g1', classYear: 2026 }) },
        routes: async (p) => {
            await routeWelcomeBack(null)(p);
            await p.route('**/classrooms/c1/class-assignments', (r) => r.fulfill({ json: data }));
            await p.route('**/classrooms/verify-session', (r) =>
                r.fulfill({ json: { valid: true, hasAssignment: true, submission: null, todayAssignmentId: 'c4' } }),
            );
        },
    });
    await addBlock(page);
    await openModal(page);
    await page.locator('[data-testid="classroom-stream-today"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(800);
    const hasCurrent = await page.locator('[data-testid="classroom-stream-current"]').count();
    record({
        who: 'student',
        name: 'welcome back (current assignment expired): no card of the expired assignment',
        ok: hasCurrent === 0,
        modal: '-',
        body: '-',
        page: '-',
    });
    await judge(page, {
        who: 'student',
        name: 'student-status (welcome back: current assignment expired, today card)',
        shot: 'student-status-stream-expired',
        primary: '[data-testid="classroom-leave"]',
    });
    await page.locator('[data-testid="classroom-open-class-assignments"]').click();
    await page.locator('[data-testid="class-assignments-expired"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(500);
    await judge(page, {
        who: 'student',
        name: 'student-class-assignments (current assignment expired: 1-line reason + live assignments)',
        shot: 'student-class-assignments-expired',
        primary: '[data-testid="class-assignments-back"]',
    });
    await page.locator('[data-testid="class-assignment-row-c2"]').click();
    await page.locator('[data-testid="class-assignment-switch-move"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    await judge(page, {
        who: 'student',
        name: 'student-class-assignments (switch confirm from an expired assignment)',
        shot: 'student-class-assignment-switch-confirm-expired',
        primary: '[data-testid="class-assignment-switch-move"]',
    });
    await ctx.close();
}

// ---------- メニューバー (参加中) ----------
{
    const { ctx, page } = await studentPage({
        storage: { 'smalruby:classroom': session({ submissionStatus: 'submitted' }) },
        routes: (p) => p.route('**/classrooms/verify-session', (r) => r.fulfill({ json: { valid: true } })),
    });
    const ok = await page.evaluate(() => {
        const el =
            document.querySelector('[data-testid="classroom-menu-button"]') ||
            document.querySelector('[data-testid="mobile-side-rail-menu"]');
        const r = el.getBoundingClientRect();
        const se = document.scrollingElement;
        return { ok: r.bottom <= window.innerHeight && se.scrollHeight <= se.clientHeight, b: Math.round(r.bottom) };
    });
    record({ who: 'student', name: 'menu bar (joined)', ok: ok.ok, modal: '-', body: '-', page: ok.ok ? 'OK' : 'NG' });
    await page.screenshot({ path: resolve(SHOT_DIR, 'classroom-viewport-menu-bar.png') });
    await ctx.close();
}

// ---------- 先生のクラス管理 (本文の中のスクロールは可) ----------
{
    const now = Date.now();
    const ago = (m) => new Date(now - m * 60 * 1000).toISOString();
    const summary = {
        classroomId: 'c1',
        className: LONG_CLASS,
        assignmentName: LONG_ASSIGNMENT,
        joinCode: 'abc234',
        studentCount: SEATS,
        googleClassroomCourseId: null,
        googleClassroomAlternateLink: null,
        createdAt: '2026-10-10T00:00:00.000Z',
        expiresAt: '2027-01-10T00:00:00.000Z',
        coTeacherEmails: [],
        groupId: 'g1',
        topic: null,
        sortDate: '2026-10-10T00:00:00.000Z',
        hasAssignment: true,
        status: 'active',
        role: 'owner',
    };
    const members = Array.from({ length: SEATS }, (_, i) => ({
        memberId: `seat-${String(i + 1).padStart(2, '0')}`,
        displayName: String(i + 1).padStart(2, '0'),
        lastActiveAt: ago(i % 7),
    }));
    const submissions = members
        .filter((_, i) => i % 3 === 0)
        .map((m, i) => ({ submissionId: `s${i}`, memberId: m.memberId, status: 'submitted', submittedAt: ago(3) }));
    const kickRequests = [{ requestId: 'k1', seatNumber: 4, reason: '席を間違えました', createdAt: ago(1) }];
    const notification = {
        notificationId: '2026-10-25T03:00:00.000Z#n1',
        type: 'share_suggestion',
        title: '課題を開く',
        body: 'stub',
        link: { kind: 'classroom', classroomId: 'c1' },
        readAt: null,
        createdAt: '2026-10-25T03:00:00.000Z',
    };
    const ctx = await browser.newContext({ viewport: VIEWPORT });
    const page = await ctx.newPage();
    await page.route('**/notifications', (r) => r.fulfill({ json: { notifications: [notification], unreadCount: 1 } }));
    await page.route('**/notifications/mark-read', (r) => r.fulfill({ json: { updated: 1 } }));
    await page.route('**/kick-requests/pending', (r) =>
        r.fulfill({ json: { requests: kickRequests.map((k) => ({ ...k, classroomId: 'c1', className: LONG_CLASS })) } }),
    );
    await page.route('**/classroom-groups', (r) =>
        r.fulfill({ json: { groups: [{ groupId: 'g1', name: '技術', year: 2026, status: 'active', schemaVersion: 2, topics: [] }] } }),
    );
    await page.route('**/classroom-groups/migrate', (r) => r.fulfill({ json: { migrated: 0 } }));
    await page.route('**/classrooms?**', (r) => r.fulfill({ json: { classrooms: [summary] } }));
    await page.route(/\/classrooms$/, (r) => r.fulfill({ json: { classrooms: [summary] } }));
    await page.route('**/classrooms/c1', (r) => r.fulfill({ json: summary }));
    await page.route('**/classrooms/c1/members', (r) => r.fulfill({ json: { members } }));
    await page.route('**/classrooms/c1/kick-requests', (r) => r.fulfill({ json: { requests: kickRequests } }));
    await page.route('**/classrooms/c1/submissions', (r) => r.fulfill({ json: { submissions } }));
    await page.route('**/classrooms/c1/assignment', (r) =>
        r.fulfill({ json: { pages: [{ text: LONG_COMMENT.repeat(4), imageUrl: null }], starterUrl: null } }),
    );
    await page.goto(`${BASE}/?no_beforeunload=1&locale=${LOCALE}&devlogin=stub-token`, { waitUntil: 'load' });
    await page.waitForTimeout(3000);

    // 先生メニュー (メニューバー)
    await page.$eval('[data-testid="classroom-teacher-menu-button"]', (el) => el.click());
    await page.waitForTimeout(400);
    const menu = await page.evaluate(() => {
        const items = [...document.querySelectorAll('[data-testid^="classroom-teacher-menu-"]')];
        const bottom = Math.max(0, ...items.map((e) => e.getBoundingClientRect().bottom));
        const se = document.scrollingElement;
        return { bottom: Math.round(bottom), vh: window.innerHeight, pageOk: se.scrollHeight <= se.clientHeight };
    });
    const menuOk = menu.bottom <= menu.vh && menu.pageOk;
    record({ who: 'teacher', name: 'teacher menu (open)', ok: menuOk, modal: `${menu.bottom}/${menu.vh}`, body: '-', page: menu.pageOk ? 'OK' : 'NG' });
    await page.screenshot({ path: resolve(SHOT_DIR, 'classroom-viewport-teacher-menu.png') });
    await page.keyboard.press('Escape');
    await page.mouse.click(650, 300);

    await page.locator('[data-testid="settings-menu"]').click();
    await page.locator('[data-testid="settings-classroom-management"]').click();
    await page.waitForTimeout(2000);
    await judge(page, { who: 'teacher', name: 'teacher class list', body: '[data-testid="classroom-class-list"]', shot: 'teacher-class-list' });

    await page.locator('[data-testid="classroom-notifications-button"]').click();
    await page.waitForTimeout(500);
    await page.locator(`[data-testid="classroom-notification-item-${notification.notificationId}"]`).click();
    await page.waitForTimeout(2500);
    await judge(page, { who: 'teacher', name: 'assignment detail (description)', body: '[data-testid="classroom-phase-teacher-detail"]', shot: 'teacher-detail' });
    await page.locator('[data-testid="classroom-tab-members"]').click();
    await page.waitForTimeout(800);
    await judge(page, { who: 'teacher', name: 'assignment detail (members 40)', body: '[data-testid="classroom-phase-teacher-detail"]', shot: 'teacher-members' });
    // 課題名の欄にカーソル → 欄の下に保存のしかた、保存後は欄の横に「保存しました」(#1388)。
    // どちらが出ても本文の高さが変わらず収まるか。
    const nameInput = page.locator('[data-testid="classroom-detail-assignment-name"]');
    await nameInput.focus();
    await page.waitForTimeout(300);
    await judge(page, { who: 'teacher', name: 'assignment detail (name focused)', body: '[data-testid="classroom-phase-teacher-detail"]', shot: 'teacher-name-focused' });
    await nameInput.fill('ねこを動かそう 第2回');
    await nameInput.press('Enter');
    await page.waitForTimeout(500);
    await judge(page, { who: 'teacher', name: 'assignment detail (name saved)', body: '[data-testid="classroom-phase-teacher-detail"]', shot: 'teacher-name-saved' });
    await page.locator('[data-testid="classroom-member-seat-04"]').click();
    await page.waitForTimeout(600);
    await judge(page, { who: 'teacher', name: 'member detail', body: '[data-testid="classroom-member-detail"]', shot: 'teacher-member-detail' });
    await ctx.close();
}

await browser.close();

console.log('\n| who | screen | modal (top-bottom/vh) | body (scroll/client) | page (scroll/client) | result |');
console.log('|---|---|---|---|---|---|');
for (const r of rows) {
    console.log(`| ${r.who} | ${r.name} | ${r.modal} | ${r.body} | ${r.page} | ${r.ok ? 'PASS' : 'FAIL'} |`);
}
const failed = rows.filter((r) => !r.ok);
console.log(`\n${rows.length - failed.length}/${rows.length} screens fit in ${VIEWPORT.width}x${VIEWPORT.height}`);
process.exit(failed.length ? 1 : 0);
