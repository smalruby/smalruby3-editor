// The「レッスン」section of the assignment's description tab (EPIC #1592 / #1598)
// at the lesson PC size (1300x600). The classroom API is stubbed with
// page.route, so no login or stg data is needed — only the dev server.
//
// Checks: the ✕ of the open panels (#1770), the red retention banner (#1774), choosing a course / lessons / challenges / ★ / completion / submit /
// scoring, the PUT payload's `lesson`, the unsaved marks, the dropped-progress
// notice, an unknown course, and R6 (the save button bottom ≤ 600, the page
// and the modal body do not scroll, only the challenge list frame scrolls), and
// that the hint above the pages and「参加したとき」say how students of a lesson
// assignment start, with and without a starter, in ja / ja-Hira / en (#4685), also
// while every saved challenge has left the course (#4690), where the goal card and the
// warning also match the student screen and the save (#4697).
//
//   node verify-classroom-lesson-settings.mjs                 # headless, asserts
//   DOCS_SHOTS=1 node verify-classroom-lesson-settings.mjs    # + docs/classroom/screenshots
//   BASE=http://localhost:8611 node verify-classroom-lesson-settings.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://localhost:8601';
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp');
const DOCS_DIR = resolve(REPO_ROOT, 'docs/classroom/screenshots');
const DOCS_SHOTS = process.env.DOCS_SHOTS === '1';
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
    sortDate: iso(now - 2 * DAY),
    meshGroupLimit: 6,
    ...over,
});
const classrooms = [
    assignment({ classroomId: 'c1', assignmentName: 'レッスンをやろう', joinCode: 'abc234' }),
    assignment({ classroomId: 'c2', assignmentName: '取り込んだ課題', joinCode: 'kx7p2m' }),
    // #1774: the deadline is within 7 days, so the red retention banner is shown (R4).
    assignment({ classroomId: 'c3', assignmentName: '期限の近い課題', joinCode: 'pq3r8s', expiresAt: iso(now + 5 * DAY) }),
    // #4685: a lesson and a starter.
    assignment({ classroomId: 'c4', assignmentName: 'スターターもある課題', joinCode: 'st4rt4' }),
    // #4690: every saved challenge has left the course, without and with a starter.
    assignment({ classroomId: 'c5', assignmentName: 'チャレンジが無くなった課題', joinCode: 'gn5abc' }),
    assignment({ classroomId: 'c6', assignmentName: 'チャレンジが無くなったスターターの課題', joinCode: 'gn6abc' }),
];
const goneLesson = {
    courseId: 'kyou-kara-programmer',
    challengeIds: ['gone-1', 'gone-2'],
    requiredChallengeIds: [],
    completion: { type: 'all' },
    submitWork: false,
    scoring: null,
};
const savedLessons = {
    c1: null,
    c2: {
        courseId: 'old-course',
        challengeIds: ['old-1', 'old-2'],
        requiredChallengeIds: [],
        completion: { type: 'all' },
        submitWork: false,
        scoring: null,
    },
    c3: null,
    c4: {
        courseId: 'kyou-kara-programmer',
        challengeIds: ['blocks-l1-key-sound', 'blocks-l1-arrow-move'],
        requiredChallengeIds: ['blocks-l1-key-sound'],
        completion: { type: 'all' },
        submitWork: true,
        scoring: null,
    },
    c5: goneLesson,
    c6: goneLesson,
};
const starters = {
    c4: { starterKey: 'starters/c4.sb3', starterUrl: 'https://example.com/c4.sb3' },
    c6: { starterKey: 'starters/c6.sb3', starterUrl: 'https://example.com/c6.sb3' },
};
const puts = [];

const results = [];
const record = (name, ok, detail = '') => {
    results.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`);
};

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false', args: ['--disable-dev-shm-usage'] });
const ctx = await browser.newContext({ viewport: VIEWPORT, locale: 'ja-JP' });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.route('**/notifications', (r) => r.fulfill({ json: { notifications: [], unreadCount: 0 } }));
// Without this the call reaches the real API on a branch preview (BASE=...), and its 401 signs the teacher out.
await page.route('**/classroom-groups/g1/presence', (r) => r.fulfill({ json: { seats: [] } }));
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
await page.route(/\/classrooms\/c\d\/members$/, (r) => r.fulfill({ json: { members: [] } }));
await page.route(/\/classrooms\/c\d\/submissions$/, (r) => r.fulfill({ json: { submissions: [] } }));
await page.route(/\/classrooms\/c\d\/assignment$/, (r) => {
    const id = r.request().url().match(/\/classrooms\/(c\d)\/assignment$/)[1];
    if (r.request().method() === 'PUT') {
        const body = r.request().postDataJSON();
        puts.push({ id, body });
        if (Object.prototype.hasOwnProperty.call(body, 'lesson')) savedLessons[id] = body.lesson;
        return r.fulfill({ json: { imageUploadUrls: [], starterUploadUrl: null, lesson: savedLessons[id] } });
    }
    return r.fulfill({
        json: { assignment: { pages: [{ text: 'レッスンを進めよう。' }], ...starters[id] }, lesson: savedLessons[id] },
    });
});

const tid = (id) => `[data-testid="${id}"]`;
const shot = async (name, docsName) => {
    await page.screenshot({ path: resolve(SHOT_DIR, `issue-1598-${name}.png`) });
    if (DOCS_SHOTS && docsName) await page.screenshot({ path: resolve(DOCS_DIR, docsName) });
};
const BODY = '[data-testid="classroom-teacher-modal"] main';
const LIST = '[data-testid="classroom-lesson-challenges"]';
const measure = () =>
    page.evaluate(
        ([bodySel, listSel]) => {
            const btn = document.querySelector('[data-testid="classroom-assignment-save"]');
            const se = document.scrollingElement;
            const el = document.querySelector(bodySel);
            const list = document.querySelector(listSel);
            const panel = document.querySelector('[data-testid="classroom-lesson-panel"]');
            return {
                bottom: btn ? Math.round(btn.getBoundingClientRect().bottom) : null,
                vh: window.innerHeight,
                pageOk: se.scrollHeight <= se.clientHeight,
                bodyOk: el ? el.scrollHeight <= el.clientHeight : false,
                body: el ? `${el.scrollHeight}/${el.clientHeight}` : '-',
                list: list ? `${list.scrollHeight}/${list.clientHeight}` : '-',
                panelBottom: panel ? Math.round(panel.getBoundingClientRect().bottom) : null,
            };
        },
        [BODY, LIST],
    );
const describe = (m) =>
    `save.bottom=${m.bottom}/${m.vh} page=${m.pageOk ? 'no scroll' : 'SCROLLS'} body(${BODY})=${m.body} list(${LIST})=${m.list} panel.bottom=${m.panelBottom}`;
const r6 = (m) => m.bottom !== null && m.bottom <= m.vh && m.pageOk && m.bodyOk;
const text = (id) => page.$eval(tid(id), (el) => el.textContent);

// #4685: the two sentences on how students start, and whether the hint stays on one line.
const LESSON_START = { ja: '「はじめる」ボタンでレッスン表を開きます', en: 'open the lesson list with the "Start" button' };
const OPEN_PROJECT = { ja: 'いまの作品のまま始めます', en: 'start with the open project' };
const STARTER_PLACE = { ja: '「ほかの始め方」から開けます', en: 'under "Other ways to start"' };
const startTexts = async () => ({
    hint: await text('classroom-assignment-editor-hint'),
    start: await text('classroom-description-preview-start'),
    hintLines: await page.$eval(tid('classroom-assignment-editor-hint'), (el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
    }),
});
const bothSay = (t, part) => t.hint.includes(part) && t.start.includes(part) && t.hintLines === 1;

// #4697: the goal card and the warning while every saved challenge has left the course. The card
// and「参加したとき」must be inside every frame that clips them, and in the window.
const GONE_TEXTS = {
    ja: ['レッスンを進めて、ゴールを目指そう', 'チャレンジを選び直してください'],
    en: ['Go through the lessons and meet the goal', 'You cannot save until you choose challenges again'],
};
const goneCard = async (locale) => {
    const card = await text('classroom-description-preview-lesson');
    const warning = await text('classroom-lesson-missing-challenges');
    const cut = await page.evaluate(() =>
        ['classroom-description-preview-lesson', 'classroom-description-preview-start'].filter((id) => {
            const el = document.querySelector(`[data-testid="${id}"]`);
            const { top, bottom } = el.getBoundingClientRect();
            if (bottom > window.innerHeight + 1) return true;
            for (let p = el.parentElement; p; p = p.parentElement) {
                if (getComputedStyle(p).overflowY === 'visible') continue;
                const r = p.getBoundingClientRect();
                if (top < r.top - 1 || bottom > r.bottom + 1) return true;
            }
            return false;
        }),
    );
    const ok = card.includes(GONE_TEXTS[locale][0]) && warning.includes(GONE_TEXTS[locale][1]) && cut.length === 0;
    return [ok, `${card} / ${warning} / cut: ${cut.join(',') || 'none'}`];
};

const openDescription = async (id) => {
    await page.locator(tid(`classroom-board-row-toggle-${id}`)).click();
    await page.locator(tid(`classroom-board-open-${id}`)).click();
    await page.waitForSelector(tid('classroom-phase-teacher-detail'), { timeout: 20000 });
    await page.waitForTimeout(800);
    await page.locator(tid('classroom-tab-description')).click();
    await page.waitForSelector(tid('classroom-lesson-settings'), { timeout: 10000 });
    await page.waitForTimeout(500);
};
const backToBoard = async () => {
    await page.locator(tid('classroom-breadcrumb-assignments')).click();
    // With changes not saved, 「変更を破棄しますか？」 is asked first (#5831)
    const discard = page.locator(tid('classroom-close-row-discard'));
    await discard.or(page.locator(tid('classroom-board'))).first().waitFor({ timeout: 20000 });
    if (await discard.count()) await discard.click();
    await page.waitForSelector(tid('classroom-board'), { timeout: 20000 });
    if (await page.$(tid('classroom-board-tab-classwork'))) await page.locator(tid('classroom-board-tab-classwork')).click();
    await page.waitForTimeout(500);
};

const openClasswork = async (locale) => {
    await page.goto(`${BASE}/?no_beforeunload=1&locale=${locale}&devlogin=stub-token`, { waitUntil: 'load' });
    await page.waitForTimeout(3000);
    await page.addStyleTag({ content: '#webpack-dev-server-client-overlay { display: none !important; }' });
    await page.$eval(tid('classroom-teacher-menu-button'), (el) => el.click());
    await page.waitForTimeout(300);
    await page.$eval(tid('classroom-teacher-menu-class-list'), (el) => el.click());
    await page.locator(tid('classroom-class-open-g1')).click();
    await page.waitForSelector(tid('classroom-board'), { timeout: 20000 });
    await page.locator(tid('classroom-board-tab-classwork')).click();
    await page.waitForTimeout(500);
};

try {
    await openClasswork('ja');

    // 1. No lesson yet: folded, 1-line summary.
    await openDescription('c1');
    let m = await measure();
    record('folded: レッスンを使わない', (await text('classroom-lesson-summary')).includes('レッスンを使わない') && r6(m), describe(m));
    await shot('folded-none');
    let t = await startTexts();
    record('no lesson: starts with the open project', bothSay(t, OPEN_PROJECT.ja), JSON.stringify(t));

    // 2. Open, choose the course from the list (#2794): every challenge comes in
    // with the lesson's default marks, and only the course list frame scrolls.
    await page.locator(tid('classroom-lesson-toggle')).click();
    await page.locator(tid('classroom-lesson-course-kyou-kara-programmer')).click();
    await page.waitForTimeout(200);
    const defaults = await page.$$eval('[data-testid^="classroom-lesson-challenge-"]', (els) =>
        els.map((el) => ({
            checked: el.checked,
            required: document.querySelector(`[data-testid="classroom-lesson-required-${el.value}"]`).getAttribute('aria-pressed'),
        })),
    );
    record(
        'course pick: all challenges with the default marks',
        defaults.length > 0 && defaults.every((c) => c.checked && c.required === 'true'),
        `challenges=${defaults.length}`,
    );
    const courseList = await page.$eval(tid('classroom-lesson-course-list'), (el) => ({
        first: el.querySelector('button') && el.querySelector('button').value,
        size: `${el.scrollHeight}/${el.clientHeight}`,
        overflowY: getComputedStyle(el).overflowY,
    }));
    m = await measure();
    record(
        'course list: chosen on top, scrolls in its frame, R6',
        courseList.first === 'kyou-kara-programmer' && courseList.overflowY === 'auto' && r6(m) && m.panelBottom <= m.vh,
        `course-list=${courseList.size} ${describe(m)}`,
    );
    await shot('course-picked');
    t = await startTexts();
    record('lesson chosen, not saved: both sentences follow', bothSay(t, LESSON_START.ja) && puts.length === 0, JSON.stringify(t));
    // The steps below build the choice from none: uncheck every lesson first.
    const lessonBoxes = await page.$$('[data-testid^="classroom-lesson-lesson-"]');
    for (const box of lessonBoxes) if (await box.isChecked()) await box.click();
    await lessonBoxes[0].click();
    await lessonBoxes[1].click();
    const challengeBoxes = await page.$$eval('[data-testid^="classroom-lesson-challenge-"]', (els) =>
        els.map((el) => ({ id: el.value, checked: el.checked })),
    );
    const chosen = challengeBoxes.filter((c) => c.checked).map((c) => c.id);
    record('lesson check adds all its challenges', chosen.length > 0, `chosen=${chosen.length}/${challengeBoxes.length}`);
    // Remove one, mark two required.
    await page.locator(tid(`classroom-lesson-challenge-${chosen[1]}`)).click();
    await page.locator(tid(`classroom-lesson-required-${chosen[0]}`)).click();
    await page.locator(tid(`classroom-lesson-required-${chosen[2]}`)).click();
    const firstLessonIndeterminate = await lessonBoxes[0].evaluate((el) => el.indeterminate);
    record('partly chosen lesson is indeterminate', firstLessonIndeterminate);
    await page.locator(tid('classroom-lesson-completion-count')).click();
    // M1 (#1765): typing "1" on the way to "10" is not clamped; it commits on Enter.
    await page.fill(tid('classroom-lesson-completion-count-value'), '1');
    const typing = await page.$eval(tid('classroom-lesson-completion-count-value'), (el) => el.value);
    record('typing is not clamped until commit', typing === '1', `value=${typing}`);
    await page.fill(tid('classroom-lesson-completion-count-value'), '3');
    await page.press(tid('classroom-lesson-completion-count-value'), 'Enter');
    await page.waitForTimeout(200);
    const selected = chosen.length - 1;
    const sentence = await text('classroom-lesson-sentence');
    record('completion sentence', sentence.includes(`${selected} こ のうち 3 こ（★ 2 こをふくむ）`), sentence);
    await page.locator(tid('classroom-lesson-submit-yes')).click();
    m = await measure();
    record('panel open: R6', r6(m) && m.panelBottom <= m.vh, describe(m));
    await shot('panel-open', '0244-detail-lesson-settings.png');
    const unsaved = !!(await page.$(tid('classroom-lesson-unsaved')));
    record('unsaved mark', unsaved);

    // #1770: the ✕ closes the panel and focus returns to the toggle.
    const closeBox = await page.$eval(tid('classroom-lesson-close'), (el) => {
        const r = el.getBoundingClientRect();
        const p = el.closest('[data-testid="classroom-lesson-panel"]').getBoundingClientRect();
        return { label: el.getAttribute('aria-label'), top: Math.round(r.top - p.top), right: Math.round(p.right - r.right) };
    });
    const panelBox = await page.$eval(tid('classroom-lesson-panel'), (el) => {
        const r = el.getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) };
    });
    console.log(`  lesson panel: ${JSON.stringify(panelBox)} close: ${JSON.stringify(closeBox)}`);
    await page.locator(tid('classroom-lesson-close')).click();
    await page.waitForTimeout(200);
    const closedByX = !(await page.$(tid('classroom-lesson-panel')));
    const focusOnToggle = await page.evaluate(
        () => document.activeElement && document.activeElement.dataset.testid === 'classroom-lesson-toggle',
    );
    record('✕ closes the lesson panel, focus on toggle', closedByX && focusOnToggle && closeBox.label === '閉じる', JSON.stringify(closeBox));
    await page.locator(tid('classroom-lesson-toggle')).click();
    await page.waitForTimeout(200);

    // 3. Close (Escape), summary shows the current values.
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const summary = await text('classroom-lesson-summary');
    record(
        'folded summary has current values',
        summary.includes('きょうからプログラマー') && summary.includes(`${selected} こ（★ 2）`) && summary.includes('条件: 3 こ'),
        summary,
    );
    const preview = await text('classroom-description-preview-lesson');
    // the student preview shows the goal card (the count with ★ and the lessons)
    record('student preview shows the lesson', preview.includes('★ 2 こはかならず') && preview.includes('レッスン 1'), preview);

    // 4. Scoring in「詳しい設定」.
    await page.locator(tid('classroom-assignment-advanced-toggle')).click();
    await page.waitForTimeout(200);
    const each = await text('classroom-lesson-scoring-each');
    record('scoring: default 70 split', each.includes('必須 1 つ 35 点'), each);
    await page.fill(tid('classroom-lesson-scoring-total'), '50');
    await page.press(tid('classroom-lesson-scoring-total'), 'Enter');
    await page.waitForTimeout(200);
    m = await measure();
    record('advanced open with scoring: R6', r6(m), describe(m));
    await shot('advanced-scoring', '0245-detail-lesson-scoring.png');
    await page.locator(tid('classroom-assignment-advanced-close')).click();
    await page.waitForTimeout(200);
    record(
        '✕ closes「詳しい設定」, focus on toggle',
        !(await page.$(tid('classroom-assignment-advanced-panel'))) &&
            (await page.evaluate(
                () => document.activeElement && document.activeElement.dataset.testid === 'classroom-assignment-advanced-toggle',
            )),
    );

    // 5. Save → PUT carries lesson.
    await page.locator(tid('classroom-assignment-save')).click();
    await page.waitForTimeout(1500);
    const put = puts.at(-1);
    const lesson = put && put.body.lesson;
    record(
        'PUT lesson payload',
        !!lesson &&
            lesson.courseId === 'kyou-kara-programmer' &&
            lesson.challengeIds.length === selected &&
            lesson.requiredChallengeIds.length === 2 &&
            lesson.completion.type === 'count' &&
            lesson.completion.count === 3 &&
            lesson.submitWork === true &&
            lesson.scoring.total === 50 &&
            lesson.scoring.requiredPoints === 35 &&
            lesson.scoring.optionalPoints === 15,
        JSON.stringify(lesson),
    );
    const unsavedAfter = !!(await page.$(tid('classroom-lesson-unsaved')));
    record('unsaved mark gone after save', !unsavedAfter);

    // 6. Removing a saved challenge shows the dropped-progress notice.
    await page.locator(tid('classroom-lesson-toggle')).click();
    await page.locator(tid(`classroom-lesson-challenge-${chosen[0]}`)).click();
    const notice = !!(await page.$(tid('classroom-lesson-dropped-notice')));
    record('dropped-progress notice', notice);
    // FYI3 (#1765): with the notice shown the panel still fits and nothing is clipped.
    m = await measure();
    const clip = await page.evaluate(() => {
        const panel = document.querySelector('[data-testid="classroom-lesson-panel"]').getBoundingClientRect();
        const n = document.querySelector('[data-testid="classroom-lesson-dropped-notice"]').getBoundingClientRect();
        return { notice: Math.round(n.bottom), panel: Math.round(panel.bottom) };
    });
    record(
        'panel open with dropped notice: R6, not clipped',
        r6(m) && m.panelBottom <= m.vh && clip.notice <= clip.panel,
        `${describe(m)} notice.bottom=${clip.notice}`,
    );
    await shot('panel-dropped-notice');
    await page.keyboard.press('Escape');

    // 7. Unknown course: warning, saving keeps it (no `lesson` sent).
    await backToBoard();
    await openDescription('c2');
    const warn = !!(await page.$(tid('classroom-lesson-unknown-course')));
    m = await measure();
    record('unknown course warning', warn && (await text('classroom-lesson-summary')).includes('見つからないコース') && r6(m), describe(m));
    await shot('unknown-course', '0246-detail-lesson-unknown-course.png');
    await page.locator(tid('classroom-assignment-save')).click();
    await page.waitForTimeout(1200);
    const put2 = puts.at(-1);
    record('unknown course kept (no lesson in PUT)', put2 && put2.id === 'c2' && !('lesson' in put2.body));

    // 8. #1774: with the red retention banner (deadline within 7 days) and a saved lesson
    // with scoring (the「詳しい設定」summary gets longer), the body still does not scroll
    // with the lesson panel closed or open.
    savedLessons.c3 = savedLessons.c1;
    await backToBoard();
    await openDescription('c3');
    const banner = !!(await page.$(tid('classroom-retention-banner')));
    m = await measure();
    record('near deadline, folded: banner shown, R6', banner && r6(m), describe(m));
    await shot('near-deadline-folded');
    await page.locator(tid('classroom-lesson-toggle')).click();
    await page.waitForTimeout(300);
    m = await measure();
    record('near deadline, panel open: R6', r6(m) && m.panelBottom <= m.vh, describe(m));
    await shot('near-deadline-panel-open');
    await page.keyboard.press('Escape');

    // 9. #4685: with a starter too, and in every language (the teacher's screen is ja in ja-Hira).
    for (const [locale, shown] of [['ja', 'ja'], ['ja-Hira', 'ja'], ['en', 'en']]) {
        await openClasswork(locale);
        for (const id of ['c1', 'c4']) {
            await openDescription(id);
            t = await startTexts();
            m = await measure();
            record(
                `${locale} ${id === 'c4' ? 'lesson and starter' : 'lesson only'}: starts in the lesson list, one line, R6`,
                bothSay(t, LESSON_START[shown]) && t.start.includes(STARTER_PLACE[shown]) === (id === 'c4') && r6(m),
                `${JSON.stringify(t)} ${describe(m)}`,
            );
            await shot(`start-${locale}-${id}`);
            await backToBoard();
        }
    }

    // 10. #4690: every saved challenge has left the course. Students still start in the lesson
    // list (their screen reads the saved lesson), so both sentences say so until the teacher
    // chooses again.
    await openClasswork('ja');
    for (const id of ['c5', 'c6']) {
        await openDescription(id);
        t = await startTexts();
        m = await measure();
        record(
            `challenges gone, ${id === 'c6' ? 'with' : 'no'} starter: starts in the lesson list, one line, R6`,
            bothSay(t, LESSON_START.ja) && t.start.includes(STARTER_PLACE.ja) === (id === 'c6') && r6(m),
            `${JSON.stringify(t)} ${describe(m)}`,
        );
        record(`challenges gone (${id}): goal card and warning, not cut off`, ...(await goneCard('ja')));
        await shot(`challenges-gone-${id}`);
        await page.locator(tid('classroom-lesson-toggle')).click();
        await page.waitForTimeout(300);
        await shot(`challenges-gone-${id}-panel`);
        const firstChallenge = page.locator('[data-testid^="classroom-lesson-challenge-"]').first();
        await firstChallenge.click();
        const chosen = await text('classroom-description-preview-lesson');
        const chosenWarning = await text('classroom-lesson-missing-challenges');
        record(
            `challenges gone (${id}), one chosen again: the card counts it, the usual warning`,
            chosen.includes('チャレンジを 1 こクリア') && chosenWarning.includes('保存すると設定から外れます'),
            `${chosen} / ${chosenWarning}`,
        );
        await firstChallenge.click();
        record(`challenges gone (${id}), back to none: as opened`, ...(await goneCard('ja')));
        await firstChallenge.click();
        t = await startTexts();
        record(`challenges gone (${id}), one chosen again: still the lesson list`, bothSay(t, LESSON_START.ja), JSON.stringify(t));
        await page.locator(tid('classroom-lesson-course-none')).click();
        t = await startTexts();
        const cardGone = !(await page.$(tid('classroom-description-preview-lesson')));
        record(`challenges gone (${id}), no lesson chosen: no goal card`, cardGone);
        const without = id === 'c6' ? 'スターター' : OPEN_PROJECT.ja;
        record(
            `challenges gone (${id}), no lesson chosen: both sentences follow`,
            bothSay(t, without) && !t.hint.includes(LESSON_START.ja) && !t.start.includes(LESSON_START.ja),
            JSON.stringify(t),
        );
        await page.keyboard.press('Escape');
        await backToBoard();
    }
    await openClasswork('en');
    for (const id of ['c5', 'c6']) {
        await openDescription(id);
        m = await measure();
        const [ok, detail] = await goneCard('en');
        record(`en: challenges gone (${id}): goal card and warning, not cut off, R6`, ok && r6(m), `${detail} ${describe(m)}`);
        await shot(`challenges-gone-en-${id}`);
        await backToBoard();
    }
} catch (e) {
    record('script', false, e.stack);
    await shot('error');
} finally {
    await browser.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
