/**
 * 生徒の「ふりかえり」（#3816）の見た目と収まりの確認。
 *
 * 課題の一覧の［▶ ふりかえり］から開き、提出済み・返却（長いコメント）・未提出が混ざった単元で、
 *   - モーダルがビューポートに収まり、本文とページがスクロールしないか
 *   - ［次へ］と下の小さな画像の列の下端がビューポートの中か
 *   - ステージの画像（未提出は「未提出」の枠）の高さが 140px 以上か（844x390 の返却の回でも・#4102）
 * を測る。生徒の画面なので 1 つでも超えたら exit 1。
 * classroom API は route interception でスタブするので、dev server だけが前提。スクショは tmp/classroom-reflection-*.png。
 *
 *   node verify-classroom-reflection.mjs                          # 1300x600 と 844x390 (スマホの横長)
 *   BASE=http://localhost:8621 node verify-classroom-reflection.mjs
 *   DOCS_SHOTS=1 node verify-classroom-reflection.mjs             # docs/classroom/screenshots も撮り直す (1300x600 だけ)
 *   LOCALE=ja-Hira node verify-classroom-reflection.mjs
 */
import { chromium } from 'playwright';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HEADLESS = process.env.HEADLESS !== 'false';
const BASE = process.env.BASE || 'http://localhost:8601';
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp');
const DOCS_SHOTS = process.env.DOCS_SHOTS === '1';
const LOCALE = process.env.LOCALE || 'ja';
const VIEWPORTS = (process.env.VIEWPORTS || '1300x600,844x390').split(',').map((v) => {
    const [width, height] = v.split('x').map(Number);
    return { width, height };
});

// ステージとプログラムの画像に残す高さの下限（844x390 の返却の回でも作品が見える・#4102）
const MIN_IMAGE_HEIGHT = 140;

const DAY = 24 * 60 * 60 * 1000;
const lessonDay = (offset) => new Date(Date.now() + offset * DAY).toISOString();
const LONG_CLASS = '3年2組 技術・家庭科（情報の技術）プログラミング応用クラス';
const LONG_ASSIGNMENT = 'ねこが迷路を抜けてゴールまで進むゲームを作ろう（センサーと条件分岐の応用編）';
const LONG_COMMENT =
    'よくできています。条件分岐の使い方がとても上手です。次は、ゴールに着いたときに音を鳴らしたり、' +
    'タイムを表示したりして、遊ぶ人がもっと楽しくなる工夫を考えてみましょう。変数の名前もわかりやすくしましょう。';
const TOPIC = 'プログラミングの基本（順次・反復・分岐）';

const svg = (w, h, body) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`)}`;
const stage = (color, label) =>
    svg(480, 360, `<rect width="480" height="360" fill="${color}"/><text x="240" y="190" font-size="48" text-anchor="middle" fill="white">${label}</text>`);
// プログラムの画像は縦に長い（ブロックが多い）ことがある
const program = (n) =>
    svg(
        520,
        900,
        `<rect width="520" height="900" fill="#f9f9f9"/>${Array.from(
            { length: n },
            (_, i) => `<rect x="20" y="${20 + i * 44}" width="${180 + (i % 4) * 60}" height="36" rx="6" fill="${['#ffbf00', '#4c97ff', '#ffab19', '#9966ff'][i % 4]}"/>`,
        ).join('')}`,
    );
const sub = (extra) => ({
    submittedAt: new Date().toISOString(),
    screenshotUrls: [program(18), program(6)],
    screenshotLabels: ['ねこ', 'ゴール'],
    teacherComment: null,
    ...extra,
});

const CLASS_ASSIGNMENTS = {
    groupId: 'g1',
    className: LONG_CLASS,
    topics: [TOPIC],
    todayAssignmentId: 'c4',
    assignments: [
        { classroomId: 'c2', name: '順次：ねこに自己紹介をさせよう', topic: TOPIC, sortDate: lessonDay(-28), status: 'returned' },
        { classroomId: 'c3', name: '反復：ずっと動き回るアニメーションを作ろう', topic: TOPIC, sortDate: lessonDay(-21), status: 'submitted' },
        { classroomId: 'c5', name: '分岐：キーで向きを変えて歩かせよう', topic: TOPIC, sortDate: lessonDay(-14), status: 'todo' },
        { classroomId: 'c1', name: LONG_ASSIGNMENT, topic: TOPIC, sortDate: lessonDay(-7), status: 'inProgress' },
        { classroomId: 'c4', name: 'まとめとふりかえり', topic: TOPIC, sortDate: lessonDay(0), status: 'todo' },
        { classroomId: 'c6', name: 'ゲームを友だちと遊んで改良しよう', topic: TOPIC, sortDate: lessonDay(7), status: 'todo' },
    ],
};
const SUBMISSIONS = {
    groupId: 'g1',
    className: LONG_CLASS,
    topics: [TOPIC],
    assignments: CLASS_ASSIGNMENTS.assignments.map((a) => ({
        ...a,
        lessonDateUndecided: false,
        submission:
            a.classroomId === 'c2'
                ? sub({ thumbnailUrl: stage('#4c97ff', '🐱 じこしょうかい'), teacherComment: LONG_COMMENT })
                : a.classroomId === 'c3'
                  ? sub({ thumbnailUrl: stage('#9966ff', '🐱 アニメ'), screenshotLabels: null })
                  : null,
    })),
};

const session = {
    role: 'student',
    classroomId: 'c1',
    groupId: 'g1',
    classYear: 2026,
    className: LONG_CLASS,
    assignmentName: LONG_ASSIGNMENT,
    joinCode: 'abc234',
    seatNumber: 7,
    memberId: 'seat-07',
    sessionToken: 'stub',
    joinedAt: new Date().toISOString(),
};

const measure = (page) =>
    page.evaluate(() => {
        const modal = document.querySelector('[data-testid="classroom-modal"]');
        let frame = modal;
        while (frame.parentElement && !String(frame.parentElement.className).includes('ReactModal__Overlay')) {
            frame = frame.parentElement;
        }
        const r = frame.getBoundingClientRect();
        const se = document.scrollingElement;
        const bottom = (sel) => {
            const el = document.querySelector(sel);
            return el ? Math.round(el.getBoundingClientRect().bottom) : null;
        };
        return {
            vh: window.innerHeight,
            vw: window.innerWidth,
            frame: { top: Math.round(r.top), bottom: Math.round(r.bottom), right: Math.round(r.right) },
            body: [modal.scrollHeight, modal.clientHeight],
            page: [se.scrollHeight, se.clientHeight],
            next: bottom('[data-testid="reflection-next"]'),
            strip: bottom('[data-testid="reflection-strip"]'),
            // 本文（classroom-modal）の下端。外の枠が画面に収まっても、本文がはみ出すことがある（#4102 で 6px 出ていた）
            bodyBottom: Math.round(modal.getBoundingClientRect().bottom),
            // ステージの画像（未提出なら「未提出」の枠）の高さ
            image: (() => {
                const el = document.querySelector(
                    '[data-testid="reflection-stage-image"], [data-testid="reflection-not-submitted"]',
                );
                return el ? Math.round(el.getBoundingClientRect().height) : null;
            })(),
        };
    });

let failed = 0;
const judge = async (page, name, shot, docName) => {
    const m = await measure(page);
    const ok =
        m.frame.top >= 0 &&
        m.frame.bottom <= m.vh &&
        m.bodyBottom <= m.vh &&
        // 低い画面（844x390）でも作品が見える高さを残す（#4102）
        m.image !== null &&
        m.image >= MIN_IMAGE_HEIGHT &&
        m.frame.right <= m.vw &&
        m.body[0] <= m.body[1] &&
        m.page[0] <= m.page[1] &&
        m.next !== null &&
        m.next <= m.vh &&
        m.strip !== null &&
        m.strip <= m.vh;
    if (!ok) failed++;
    console.log(
        `${ok ? 'PASS' : 'FAIL'} ${m.vw}x${m.vh} ${name} — modal ${m.frame.top}-${m.frame.bottom} (body bottom ${m.bodyBottom}) ` +
            `body(classroom-modal) ${m.body.join('/')} page ${m.page.join('/')} next ${m.next} strip ${m.strip} image ${m.image}`,
    );
    await page.screenshot({ path: resolve(SHOT_DIR, `classroom-reflection-${m.vw}x${m.vh}-${shot}.png`) });
    if (DOCS_SHOTS && docName && m.vw === 1300) {
        await page.screenshot({ path: resolve(REPO_ROOT, 'docs', 'classroom', 'screenshots', docName) });
    }
};

const browser = await chromium.launch({ headless: HEADLESS });
for (const viewport of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    await page.route('**/classrooms/lookup', (r) => r.fulfill({ json: {} }));
    await page.route('**/lesson-progress', (r) => r.fulfill({ json: { challenges: {}, current: null, updatedAt: null } }));
    await page.route('**/continuable-submissions', (r) => r.fulfill({ json: { previous: null, current: null } }));
    await page.route('**/classrooms/c1/assignment', (r) => r.fulfill({ json: { assignment: null } }));
    await page.route('**/classrooms/verify-session', (r) =>
        r.fulfill({ json: { valid: true, hasAssignment: false, submission: null, todayAssignmentId: 'c4' } }),
    );
    await page.route('**/classrooms/c1/class-assignments', (r) => r.fulfill({ json: CLASS_ASSIGNMENTS }));
    await page.route('**/classrooms/c1/my-class-submissions', (r) => r.fulfill({ json: SUBMISSIONS }));
    await page.addInitScript((s) => {
        if (window.sessionStorage.getItem('__seeded')) return;
        window.sessionStorage.setItem('__seeded', '1');
        window.localStorage.setItem('smalruby:classroom', JSON.stringify(s));
    }, session);
    await page.goto(`${BASE}/?no_beforeunload=1&locale=${LOCALE}`, { waitUntil: 'load' });
    const menu = page.locator('[data-testid="classroom-menu-button"]:visible, [data-testid="mobile-side-rail-menu"]:visible').first();
    await menu.waitFor({ state: 'visible', timeout: 30000 });
    if (await page.locator('[data-testid="classroom-menu-button"]').isVisible()) {
        await page.$eval('[data-testid="classroom-menu-button"]', (el) => el.click());
    } else {
        await page.locator('[data-testid="mobile-side-rail-menu"]').click();
        await page.locator('[data-testid="mobile-drawer-classroom"]').click();
    }
    await page.locator('[data-testid="classroom-modal"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-testid="classroom-open-class-assignments"]').first().click();
    await page.locator('[data-testid="class-assignments-reflection"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: resolve(SHOT_DIR, `classroom-reflection-${viewport.width}x${viewport.height}-list.png`) });
    await page.locator('[data-testid="class-assignments-reflection"]').click();
    await page.locator('[data-testid="reflection-stage-image"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(500);
    await judge(page, 'returned (stage + program + long comment)', 'returned', '0387-student-reflection.png');
    // 低い画面では、たたんだコメントを［全部見る］で開いても、画面の高さは変わらない（全文は画像の上に重ねる）
    // 長いコメントは低い画面（高さ 480px 以下）でたたんだ 1 行からはみ出すので、［全部見る］が出るはず（#4273）。
    // 出ないときは、はみ出しの判定が壊れているので落とす（下の開いたときの確認も飛ばさない）。
    const toggle = page.locator('[data-testid="reflection-comment-toggle"]');
    const toggleShown = await toggle.isVisible();
    if (viewport.height <= 480 && !toggleShown) {
        failed++;
        console.log(`FAIL ${viewport.width}x${viewport.height} the long comment has no "Show all" toggle`);
    }
    if (toggleShown) {
        await toggle.click();
        await page.waitForTimeout(200);
        await judge(page, 'returned (comment opened)', 'returned-comment-open', null);
        await toggle.click();
        await page.waitForTimeout(200);
    }
    await page.locator('[data-testid="reflection-sprite-1"]').click();
    await page.waitForTimeout(200);
    await judge(page, 'returned (second sprite)', 'returned-sprite', null);
    await page.locator('[data-testid="reflection-next"]').click();
    await page.waitForTimeout(300);
    await judge(page, 'submitted (old submission without sprite names)', 'submitted', null);
    await page.locator('[data-testid="reflection-next"]').click();
    await page.waitForTimeout(300);
    await judge(page, 'not submitted', 'not-submitted', '0388-student-reflection-not-submitted.png');
    await ctx.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
