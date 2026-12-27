// Retake the「できた！」(completed toast) screenshots of docs/lessons at the lesson PC size (1300x600),
// or at the `viewport` of the shot (phones),
// and a few other lesson screens (the じゅんびチェック panel and its offer: 1107・1109, a course in the lesson table: 1110,
// the hints and the stage of ことばを予想する AI をつくろう: 1101〜1106・1111, the places of the hints: 1112〜1115,
// a hint whose diagram scrolls in its frame: 0410).
// Only the dev server is needed: each shot opens a fresh page (empty lesson record), opens the
// challenge and marks challenges done through the debug hook `window.smalruby.lessonGoal`.
//
//   node capture-lessons-completed-toast.mjs                  # → tmp/lessons-completed-toast/
//   DOCS_SHOTS=1 node capture-lessons-completed-toast.mjs     # + docs/lessons/screenshots
//   ONLY=0101,0104 node capture-lessons-completed-toast.mjs   # only some of them
//   BASE=http://localhost:8611 node capture-lessons-completed-toast.mjs
//
// DOCS_SHOTS=1 needs a dev server started with BUG_REPORT_API_ENDPOINT (any value, e.g. http://localhost:8601/stub: it is
// not called). Without it the「不具合を報告」link, which students see on the Ruby tab, is missing.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = (process.env.BASE || 'http://localhost:8601').replace(/\/$/, '');
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp', 'lessons-completed-toast');
const DOCS_DIR = resolve(REPO_ROOT, 'docs/lessons/screenshots');
const DOCS_SHOTS = process.env.DOCS_SHOTS === '1';
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const VIEWPORT = { width: 1300, height: 600 };
// The empty part of the menu bar: nothing there shows a hover state (the bottom right corner highlights the backdrop pane).
const IDLE_MOUSE = { x: 1000, y: 20 };
mkdirSync(SHOT_DIR, { recursive: true });

const L1 = ['blocks-l1-key-sound', 'blocks-l1-arrow-move', 'blocks-l1-click-say', 'blocks-l1-repeat'];

// done: challenges marked done before; open: the challenge the toast is for; choose: the index of
// the quiz choice to press, if any (key-sound's answer is 0, repeat's is 2: courses.js).
const SHOTS = [
    { id: '0101', file: '0101-completed-toast-1300x600.png', open: 'blocks-l1-arrow-move' },
    { id: '0103', file: '0103-completed-toast-lesson-1300x600.png', done: L1.slice(0, 3), open: 'blocks-l1-repeat' },
    { id: '0104', file: '0104-completed-toast-quiz-1300x600.png', open: 'blocks-l1-key-sound' },
    { id: '0105', file: '0105-completed-toast-quiz-wrong-1300x600.png', open: 'blocks-l1-key-sound', choose: 2 },
    {
        id: '0106',
        file: '0106-completed-toast-quiz-lesson-correct-1300x600.png',
        done: L1.slice(0, 3),
        open: 'blocks-l1-repeat',
        choose: 2,
    },
    {
        id: '0107',
        file: '0107-completed-toast-quiz-programmer-1300x600.png',
        open: 'blocks-l1-repeat',
        choose: 2,
    },
    // The practice board shows when the Artec Robo extension is loaded and no Studuino is connected.
    {
        id: '0108',
        file: '0108-completed-toast-practice-board-1300x600.png',
        open: 'ctrl-l1-measure',
        extension: 'smalrubotS1',
    },
    // On a phone the toast stays right of the side rail (toast-placement.js).
    {
        id: '0109',
        file: '0109-completed-toast-375x667.png',
        open: 'blocks-l1-arrow-move',
        viewport: { width: 375, height: 667 },
    },
    // 0-1「どこでしょう？」を 1 回もまちがえずに答えると、「できた！」に「レッスン 1 へ進む」が出る
    // (lessonSkipOffer). The toast comes from the goal, so the quiz is answered instead of markCompleted.
    { id: '0532', file: '0532-lesson0-where-perfect-skip-1300x600.png', open: 'blocks-l0-where', partQuiz: true },
    // チャットをつくろう: the quiz is answered right (courses.js challengeQuiz). `library` opens the lesson table
    // there (`?lesson=<course>/<lesson>`) and starts the challenge from its card like a student, so the setup of the
    // challenge runs (シマラビ・シマネコ and the mesh extension). The debug hook openChallenge skips the setup.
    { id: '0704', file: '0704-chat-l1-sequence-quiz-1300x600.png', open: 'chat-l1-sequence', choose: 1, library: 'chat-wo-tsukurou/chat-l1' },
    { id: '0710', file: '0710-chat-l2-timer-quiz-1300x600.png', open: 'chat-l2-timer', choose: 0, library: 'chat-wo-tsukurou/chat-l2' },
    { id: '0714', file: '0714-chat-l3-mesh-variable-quiz-1300x600.png', open: 'chat-l3-mesh-variable', choose: 1, library: 'chat-wo-tsukurou/chat-l3' },
    { id: '0720', file: '0720-chat-l4-dm-quiz-1300x600.png', open: 'chat-l4-dm', library: 'chat-wo-tsukurou/chat-l4' },
    // 5-3 is the only required challenge of lesson 5: the lesson is cleared with 1 done (lessonDetailSome).
    { id: '0724', file: '0724-chat-l5-auto-reply-quiz-1300x600.png', open: 'chat-l5-auto-reply', choose: 0, library: 'chat-wo-tsukurou/chat-l5' },
    {
        id: '1002',
        file: '1002-completed-toast-related-materials-1300x600.png',
        done: ['chat-l1-sequence', 'chat-l1-repeat', 'chat-l1-branch'],
        open: 'chat-l1-read-diagram',
    },
    // Not a toast: the first page of the hint, whose diagram is larger than its frame and scrolls in it.
    {
        id: '0410',
        file: '0410-lesson-hint-activity-diagram-scroll-1300x600.png',
        open: 'chat-l4-group',
        hint: 1,
        scrolls: 'lesson-hint-activity-diagram',
        library: 'chat-wo-tsukurou/chat-l4',
    },
    // じゅんびチェック: the choice for each question (the toast comes from the goal). Wrong ones become「おすすめ」.
    // チャット: the answers are 0, 1, 2, 0 → wrong on どこでしょう？ and 数えよう.
    {
        id: '0736',
        file: '0736-chat-readiness-result-recommended-1300x600.png',
        open: 'chat-l0-readiness',
        readiness: [1, 1, 0, 0],
    },
    // 自動でセンサーとモーターでうごかそう: the answers are 0, 1, 2, 0 → wrong on くり返し and 変数.
    {
        id: '0902',
        file: '0902-ctrl-readiness-result-recommended-1300x600.png',
        open: 'ctrl-l0-readiness',
        readiness: [0, 0, 2, 1],
    },
    // ことばを予想する AI をつくろう. 1101・1102・1104〜1106 are not toasts: the challenge started from its card, with the
    // hint at the given page (`hint`, from 1). `flag` presses the green flag and waits until the program ends, and
    // `minimize` folds the hint into its tag before that.
    {
        id: '1101',
        file: '1101-lm-l1-make-ruby-page-1300x600.png',
        open: 'lm-l1-make',
        hint: 4,
        library: 'kotoba-yosou-ai/lm-l1',
    },
    {
        id: '1102',
        file: '1102-lm-l1-look-monitors-1300x600.png',
        open: 'lm-l1-look',
        hint: 1,
        minimize: true,
        flag: true,
        library: 'kotoba-yosou-ai/lm-l1',
    },
    // The toast after really solving it: the answer is put in from the last page of the hint, then the green flag.
    {
        id: '1103',
        file: '1103-lm-l2-pairs-monitors-1300x600.png',
        open: 'lm-l2-pairs',
        solve: true,
        library: 'kotoba-yosou-ai/lm-l2',
    },
    { id: '1104', file: '1104-lm-l3-pick-hint1-1300x600.png', open: 'lm-l3-pick', hint: 1, library: 'kotoba-yosou-ai/lm-l3' },
    { id: '1105', file: '1105-lm-l4-two-hint1-1300x600.png', open: 'lm-l4-two', hint: 1, library: 'kotoba-yosou-ai/lm-l4' },
    { id: '1106', file: '1106-lm-l5-measure-hint1-1300x600.png', open: 'lm-l5-measure', hint: 1, library: 'kotoba-yosou-ai/lm-l5' },
    // Not a toast: the first question of the じゅんびチェック answered wrong (the right answer and the explanation show).
    {
        id: '1107',
        file: '1107-lm-readiness-check-wrong-1300x600.png',
        open: 'lm-l0-readiness',
        readinessWrong: 0,
        library: 'kotoba-yosou-ai/lm-l0',
    },
    // The answers are 1, 2, 0, 1 → wrong on くり返し and 変数 (くり返そう 1-4・数えよう 3-1).
    {
        id: '1108',
        file: '1108-lm-readiness-result-recommended-1300x600.png',
        open: 'lm-l0-readiness',
        readiness: [0, 2, 1, 1],
    },
    // Not a toast: 1-1 opened from its card in the lesson table with an empty record asks「先にじゅんびチェックをする？」.
    {
        id: '1109',
        file: '1109-lm-readiness-offer-1300x600.png',
        open: 'lm-l1-make',
        offer: true,
        library: 'kotoba-yosou-ai/lm-l1',
    },
    // Not a toast: the lesson table opened from the menu bar, scrolled to the genre of the course. The other courses
    // are closed and this one is open, so the genre heading, the subject and grade marks and the lessons show.
    {
        id: '1110',
        file: '1110-lm-lessons-library-1300x600.png',
        table: { course: 'kotoba-yosou-ai', category: 'apps-and-games' },
    },
    { id: '1111', file: '1111-lm-l2-pairs-hint1-1300x600.png', open: 'lm-l2-pairs', hint: 1, library: 'kotoba-yosou-ai/lm-l2' },
    // Not toasts: where the hint goes for each group of places (docs/lessons/README.md「グループで決めた置き場所」).
    // `shows` is what the picture is for: the shot fails without it.
    {
        id: '1112',
        file: '1112-hint-run-group-1300x600.png',
        open: 'blocks-l3-catch',
        hint: 6,
        shows: 'lesson-hint-press-ring',
        library: 'kyou-kara-programmer/blocks-l3',
    },
    {
        id: '1113',
        file: '1113-hint-ruby-editor-group-1300x600.png',
        open: 'ruby1-l1-edit-say',
        hint: 1,
        library: 'kyou-kara-programmer-ruby/ruby1-l1',
    },
    {
        id: '1114',
        file: '1114-hint-sprite-palette-group-1300x600.png',
        open: 'blocks-l1-broadcast',
        hint: 2,
        library: 'kyou-kara-programmer/blocks-l3',
    },
    {
        id: '1115',
        file: '1115-hint-line-quiz-1300x600.png',
        open: 'ruby1-l1-read',
        hint: 1,
        shows: 'lesson-part-quiz-panel',
        library: 'kyou-kara-programmer-ruby/ruby1-l1',
    },
    // Not a toast: the lesson table opened from a class lesson assignment (チャットをつくろう レッスン 1, all 4,
    // 1-1 done) with its「おさらい（課題の外）」. The じゅんびチェック missed 数えよう and なかまに合図しよう.
    { id: '0737', file: '0737-chat-assignment-review-1300x600.png', assignment: true },
];

// The class API is stubbed (like verify-classroom-viewport.mjs): a student in a lesson assignment.
const CHAT_L1 = ['chat-l1-sequence', 'chat-l1-repeat', 'chat-l1-branch', 'chat-l1-read-diagram'];
const CHAT_LESSON = {
    courseId: 'chat-wo-tsukurou',
    challengeIds: CHAT_L1,
    requiredChallengeIds: [],
    completion: { type: 'all' },
    submitWork: false,
    scoring: null,
};
const JOINED_AT = new Date().toISOString();
const ANSWERED_AT = '2026-11-15T00:30:00.000Z';
const ASSIGNMENT_STORAGE = {
    'smalruby:classroom': {
        role: 'student',
        classroomId: 'c1',
        className: '技術 2026年度 / 2年1組',
        assignmentName: 'チャットをつくろう レッスン 1',
        joinCode: 'abc234',
        seatNumber: 7,
        memberId: 'seat-07',
        sessionToken: 'stub',
        joinedAt: JOINED_AT,
        studentLesson: CHAT_LESSON,
    },
    'smalruby:lessonProgress': {
        version: 1,
        challenges: {
            'chat-l1-sequence': { completedAt: '2026-11-15T01:00:00.000Z', courseId: 'chat-wo-tsukurou', lessonId: 'chat-l1' },
        },
    },
    'smalruby:lessonReadiness': {
        version: 1,
        courses: {
            'chat-wo-tsukurou': {
                answers: {
                    'blocks-l0-where': { correct: true, answeredAt: ANSWERED_AT },
                    'blocks-l1-ask-answer': { correct: true, answeredAt: ANSWERED_AT },
                    'blocks-l1-count': { correct: false, answeredAt: ANSWERED_AT },
                    'blocks-l1-broadcast': { correct: false, answeredAt: ANSWERED_AT },
                },
            },
        },
        offered: {},
    },
    'smalruby:lessonAssignmentConsent': {
        [`c1#7#j${JOINED_AT}`]: { answer: 'mine', beforeIds: [], decidedAt: '2026-11-15T00:00:00.000Z' },
    },
};
const routeAssignment = async (page) => {
    const json = (body) => (r) => r.fulfill({ json: body });
    await page.route('**/classrooms/lookup', json({ classroomId: 'c1', className: '技術 2026年度 / 2年1組' }));
    await page.route('**/lesson-progress', json({ challenges: {}, current: null, updatedAt: null }));
    await page.route('**/continuable-submissions', json({ previous: null, current: null }));
    await page.route('**/classrooms/c1/assignment', json({ assignment: null, lesson: CHAT_LESSON }));
    await page.route('**/classrooms/verify-session', json({ valid: true, hasAssignment: false, submission: null }));
    await page.addInitScript((storage) => {
        if (window.sessionStorage.getItem('__seeded')) return;
        window.sessionStorage.setItem('__seeded', '1');
        for (const [k, v] of Object.entries(storage)) window.localStorage.setItem(k, JSON.stringify(v));
    }, ASSIGNMENT_STORAGE);
};

// Open the lesson table from「レッスンを続ける」of the class window (the assignment's challenges only).
const openAssignmentLibrary = async (page) => {
    await page.locator('[data-testid="classroom-menu-button"]').waitFor({ timeout: 60000 });
    await page.$eval('[data-testid="classroom-menu-button"]', (el) => el.click());
    await page.locator('[data-testid="classroom-continue-lesson-button"]').click();
    await page.locator('[data-testid="lesson-assignment-band"]').waitFor({ timeout: 10000 });
    await page.locator('[data-testid="lessons-library-review"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(600);
    // The table scrolls to the next challenge, which hides the course name under the band: show it from the top.
    await page.$eval('[data-testid="lessons-library-content"]', (el) => el.scrollTo(0, 0));
    await page.waitForTimeout(300);
};

// Open the lesson table from the menu bar with only the given course open, at the genre of the course.
const openLibraryAtCourse = async (page, { course, category }) => {
    await page.locator('[data-testid="menu-bar-lessons"]').waitFor({ timeout: 60000 });
    await page.$eval('[data-testid="menu-bar-lessons"]', (el) => el.click());
    await page.locator(`[data-testid="lessons-library-course-${course}"]`).waitFor({ timeout: 10000 });
    const courses = page.locator('section[data-testid^="lessons-library-course-"][data-expanded]');
    for (let i = 0; i < (await courses.count()); i++) {
        const section = courses.nth(i);
        const isTarget = (await section.getAttribute('data-testid')) === `lessons-library-course-${course}`;
        const expanded = (await section.getAttribute('data-expanded')) === 'true';
        if (expanded !== isTarget) await section.locator('[data-testid^="lessons-library-course-toggle-"]').click();
    }
    await page.locator(`[data-testid="lessons-library-category-nav-${category}"]`).click();
    await page.mouse.move(IDLE_MOUSE.x, IDLE_MOUSE.y);
    await page.waitForTimeout(800);
};

// Answer the じゅんびチェック with the given choices, pressing「次へ」after each.
const answerReadiness = async (page, choices) => {
    const panel = page.locator('[data-testid="lesson-readiness-check"]');
    for (const [i, choice] of choices.entries()) {
        await page.locator(`[data-testid="lesson-readiness-check"][data-index="${i}"]`).waitFor({ timeout: 10000 });
        await panel.locator(`[data-testid="lesson-quiz-choice"][data-index="${choice}"]`).click();
        await page.waitForTimeout(300);
        await panel.locator('[data-testid="lesson-readiness-check-next"]').click();
        await page.waitForTimeout(300);
    }
};

// Answer every question of the「どこでしょう？」quiz right: click the middle of the asked part. The place is found
// the same way as the app does (hint-targets.js findHintTargetRect, through the dev bundle's webpack modules).
const answerPartQuiz = async (page) => {
    // The hint opens by itself over the code area and would take the click for「スクリプトエリア」: finish it first.
    const finish = page.locator('[data-testid="lesson-hint-finish"]');
    if (await finish.count()) {
        await finish.click();
        await page.waitForTimeout(400);
    }
    const question = page.locator('[data-testid="lesson-part-quiz-question"]');
    for (let i = 0; i < 10 && (await question.count()); i++) {
        const label = await question.getAttribute('data-part');
        const point = await page.evaluate((part) => {
            let req;
            window.webpackChunkGUI.push([[`__probe_${Date.now()}`], {}, (r) => (req = r)]);
            let hints;
            let names;
            for (const id of Object.keys(req.c)) {
                const m = req.c[id] && req.c[id].exports;
                if (m && m.findHintTargetRect && m.HINT_TARGETS) hints = m;
                if (m && Array.isArray(m.PART_NAMES)) names = m;
            }
            const found = names.PART_NAMES.find((p) => p.label === part);
            const rect = found && hints.findHintTargetRect(found.target, document);
            return rect ? { x: (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2 } : null;
        }, label);
        if (!point) throw new Error(`no place for the part ${label}`);
        await page.mouse.click(point.x, point.y);
        await page.waitForTimeout(800);
    }
    await page.locator('[data-testid="lesson-part-quiz-done"]').waitFor({ timeout: 5000 });
};

// Press the green flag and wait until the scripts it started have ended.
const pressGreenFlag = async (page) => {
    await page.locator('[class*="green-flag_green-flag"]').first().click();
    await page.waitForTimeout(500);
    await page.waitForFunction(
        () => window.smalruby.vm.runtime.threads.every((t) => t.updateMonitor || t.status === 4),
        null,
        { timeout: 30000 },
    );
    await page.waitForTimeout(500);
};

// The faint picture of the sprite at the top right of the code area. Its updates are throttled (watermark.jsx), so when
// the setup of the challenge replaces the sprite soon after the new project, it stays empty or stays the cat however
// long we wait. Select the stage and then the sprite again, like a student, to have it drawn.
const showSpriteWatermark = async (page) => {
    const matches = () =>
        page.evaluate(() => {
            const target = window.smalruby.vm.editingTarget;
            const img = document.querySelector('[class*="gui_watermark"] img');
            // No picture on the Ruby and Japanese tabs, where the code area is not shown.
            if (!img || !img.offsetParent) return true;
            const { asset } = target.getCostumes()[target.currentCostume];
            return img.complete && img.naturalWidth > 0 && img.getAttribute('src') === asset.encodeDataURI();
        });
    if (await matches()) return;
    const spriteId = await page.evaluate(() => {
        const { vm } = window.smalruby;
        const { id } = vm.editingTarget;
        vm.setEditingTarget(vm.runtime.getTargetForStage().id);
        return id;
    });
    await page.waitForTimeout(1000);
    await page.evaluate((id) => window.smalruby.vm.setEditingTarget(id), spriteId);
    await page.waitForTimeout(1000);
    if (!(await matches())) throw new Error('the picture of the sprite at the top right of the code area is not loaded');
};

// Turn the hint (it opens by itself at the start of a challenge) to the given page, from 1.
const turnHintTo = async (page, number) => {
    await page.locator('[data-testid="lesson-hint-position"]').waitFor({ timeout: 10000 });
    for (let i = 1; i < number; i++) {
        await page.locator('[data-testid="lesson-hint-next"]').click();
        await page.waitForTimeout(400);
    }
};

// Put the answer in from the last page of the hint, like a student who checks it, and press the green flag.
const solveFromHint = async (page) => {
    await page.locator('[data-testid="lesson-hint-position"]').waitFor({ timeout: 10000 });
    const next = page.locator('[data-testid="lesson-hint-next"]');
    while (await next.count()) {
        await next.click();
        await page.waitForTimeout(400);
    }
    await page.locator('[data-testid="lesson-hint-insert-code"]').click();
    await page.locator('[data-testid="lesson-hint-insert-code-yes"]').click();
    await page.waitForTimeout(1500);
    await pressGreenFlag(page);
};

// Save the screen to SHOT_DIR, and to the docs too with DOCS_SHOTS=1. The「不具合を報告」link is above the code only on the
// Ruby and Japanese tabs (gui.jsx), so the other tabs are saved without it.
const takeShot = async (page, file) => {
    const linkTab = page.locator(
        ['ruby', 'japanese'].map((tab) => `[data-testid="gui-tab-${tab}"][aria-selected="true"]`).join(', '),
    );
    if (DOCS_SHOTS && (await linkTab.count()) && !(await page.locator('[data-testid="bug-report-link"]').count())) {
        throw new Error('no「不具合を報告」link: start the dev server with BUG_REPORT_API_ENDPOINT');
    }
    await page.screenshot({ path: resolve(SHOT_DIR, file) });
    if (DOCS_SHOTS) await page.screenshot({ path: resolve(DOCS_DIR, file) });
};

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
let failed = 0;
for (const shot of SHOTS) {
    if (ONLY && !ONLY.includes(shot.id)) continue;
    const ctx = await browser.newContext({ viewport: shot.viewport || VIEWPORT, locale: 'ja-JP' });
    const page = await ctx.newPage();
    try {
        if (shot.assignment) {
            await routeAssignment(page);
            await page.goto(`${BASE}/?no_beforeunload=1&locale=ja`, { waitUntil: 'load' });
            await openAssignmentLibrary(page);
            const band = (await page.locator('[data-testid="lesson-assignment-band"]').innerText()).replace(/\s+/g, ' ');
            console.log(`${shot.id}: ${band}`);
            await takeShot(page, shot.file);
            await ctx.close();
            continue;
        }
        if (shot.table) {
            await page.goto(`${BASE}/?no_beforeunload=1&locale=ja`, { waitUntil: 'load' });
            await openLibraryAtCourse(page, shot.table);
            const section = page.locator(`[data-testid="lessons-library-course-${shot.table.course}"]`);
            console.log(`${shot.id}: ${(await section.innerText()).replace(/\s+/g, ' ')}`);
            await takeShot(page, shot.file);
            await ctx.close();
            continue;
        }
        const lesson = shot.library ? `&lesson=${shot.library}` : '';
        await page.goto(`${BASE}/?no_beforeunload=1&locale=ja${lesson}`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => Boolean(window.smalruby?.vm && window.smalruby?.lessonGoal), null, {
            timeout: 60000,
        });
        await page.evaluate(
            ({ open, done, library }) => {
                if (!library) window.smalruby.lessonGoal.openChallenge(open);
                for (const id of done) window.smalruby.lessonGoal.markCompleted(id);
            },
            { open: shot.open, done: shot.done || [], library: Boolean(shot.library) },
        );
        if (shot.library) {
            // Wait until the new project has loaded, or it replaces the sprites the setup put in.
            await page.waitForTimeout(3000);
            await page.locator(`[data-testid="lessons-library-challenge-${shot.open}"]`).click();
            await page.locator('[data-testid="lessons-library"]').waitFor({ state: 'detached', timeout: 15000 });
            await page.waitForTimeout(4000);
            await showSpriteWatermark(page);
        } else {
            await page.waitForTimeout(1500);
        }
        // A phone held upright asks to turn it sideways first: use it as it is.
        const gate = page.locator('[data-testid="mobile-orientation-gate-dismiss"]');
        if (await gate.count()) await gate.click();
        if (shot.offer || shot.readinessWrong !== undefined) {
            if (shot.offer) {
                await page.locator('[data-testid="lesson-readiness-offer"]').waitFor({ timeout: 10000 });
            } else {
                const panel = page.locator('[data-testid="lesson-readiness-check"][data-index="0"]');
                await panel.waitFor({ timeout: 10000 });
                await page.locator('[data-testid="lesson-readiness-check-blocks"] svg').first().waitFor({ timeout: 10000 });
                await panel.locator(`[data-testid="lesson-quiz-choice"][data-index="${shot.readinessWrong}"]`).click();
                await page.waitForTimeout(400);
                // The answer and the explanation are below the blocks: scroll the box down to them (like 0901).
                await panel.evaluate((el) => {
                    for (let p = el; p; p = p.parentElement) {
                        if (p.scrollHeight > p.clientHeight + 1) p.scrollTop = p.scrollHeight;
                    }
                });
            }
            await page.mouse.move(IDLE_MOUSE.x, IDLE_MOUSE.y);
            await page.waitForTimeout(800);
            const selector = shot.offer ? 'lesson-readiness-offer' : 'lesson-readiness-check';
            const text = (await page.locator(`[data-testid="${selector}"]`).innerText()).replace(/\s+/g, ' ');
            console.log(`${shot.id}: ${text}`);
            await takeShot(page, shot.file);
            await ctx.close();
            continue;
        }
        // The first challenge of some courses offers the readiness check first: start without it.
        const skip = page.locator('[data-testid="lesson-readiness-offer-skip"]');
        if (await skip.count()) await skip.click();
        if (shot.hint) {
            await turnHintTo(page, shot.hint);
            if (shot.minimize) {
                await page.locator('[data-testid="lesson-hint-close"]').click();
                await page.locator('[data-testid="lesson-hint-minimized"]').waitFor({ timeout: 10000 });
            }
            if (shot.flag) await pressGreenFlag(page);
            await page.mouse.move(IDLE_MOUSE.x, IDLE_MOUSE.y);
            await page.waitForTimeout(800);
            // When the hint moves away from under the mouse, the button for sprites or backdrops there opens its menu.
            await page.waitForFunction(() => !document.querySelector('[class*="action-menu_expanded"]'), null, {
                timeout: 5000,
            });
            await page.waitForTimeout(500);
            if (shot.shows) await page.locator(`[data-testid="${shot.shows}"]`).first().waitFor({ timeout: 5000 });
            if (shot.scrolls) {
                const scrolls = await page.$eval(
                    `[data-testid="${shot.scrolls}"]`,
                    (el) => el.scrollHeight > el.clientHeight && el.scrollWidth > el.clientWidth,
                );
                if (!scrolls) throw new Error(`${shot.scrolls} does not scroll`);
            }
            const selector = shot.minimize ? 'lesson-hint-minimized' : 'lesson-hint-position';
            const text = (await page.locator(`[data-testid="${selector}"]`).innerText()).replace(/\s+/g, ' ');
            console.log(`${shot.id}: ${text}`);
            await takeShot(page, shot.file);
            await ctx.close();
            continue;
        }
        if (shot.extension) {
            await page.evaluate((id) => window.smalruby.vm.extensionManager.loadExtensionURL(id), shot.extension);
            await page.locator('[data-testid="studuino-practice-board"]').waitFor({ timeout: 15000 });
            await page.waitForTimeout(500);
        }
        if (shot.partQuiz) await answerPartQuiz(page);
        else if (shot.solve) await solveFromHint(page);
        else if (shot.readiness) await answerReadiness(page, shot.readiness);
        else await page.evaluate((open) => window.smalruby.lessonGoal.markCompleted(open), shot.open);
        const toast = page.locator('[data-testid="lesson-completed-toast"]');
        await toast.waitFor({ timeout: 10000 });
        await page.waitForFunction(
            () => getComputedStyle(document.querySelector('[data-testid="lesson-completed-toast"]')).opacity === '1',
            null,
            { timeout: 10000 },
        );
        if (shot.choose !== undefined) {
            await page.locator(`[data-testid="lesson-quiz-choice"][data-index="${shot.choose}"]`).click();
            await page.waitForTimeout(400);
        }
        // Move the mouse away so no button shows its hover state.
        // (IDLE_MOUSE is outside of a phone screen: use its bottom right corner.)
        const idle = shot.viewport ? { x: shot.viewport.width - 10, y: shot.viewport.height - 10 } : IDLE_MOUSE;
        await page.mouse.move(idle.x, idle.y);
        await page.waitForTimeout(300);
        const text = (await toast.innerText()).replace(/\s+/g, ' ');
        console.log(`${shot.id}: ${text}`);
        await takeShot(page, shot.file);
    } catch (e) {
        failed++;
        console.log(`FAIL ${shot.id}: ${e.message}`);
        await page.screenshot({ path: resolve(SHOT_DIR, `fail-${shot.file}`) }).catch(() => {});
    }
    await ctx.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
