// 答えを書く問題のコースを、クラスの課題に入れて使う（docs/lessons/README.md の「答えを書く問題」）。
//   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-lesson-answer-class.mjs [コースの id...]
// 先生がコースを選んで保存 → 生徒がその課題で 3 問解く → 先生の「進み具合」に出る、までを 1 本で見る。レッスン表の並びも見る。
// クラスの API は、ここで返す代わりのもの（先生が保存した課題と、生徒が送った進み具合を、そのまま相手に渡す）。
// 画像は SHOTS（既定 tmp/lesson-answer-class）に出す。
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = (process.env.BASE_URL || 'http://localhost:8601').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || 'tmp/lesson-answer-class';
mkdirSync(SHOTS, { recursive: true });
const ORDER = ['trace-table', 'array-index', 'nested-loops', 'time-model'];
const COUNTS = { 'trace-table': 10, 'array-index': 9, 'nested-loops': 15, 'time-model': 9 };
// 自分で書いて正解にする問題（ほかは答えを見る）。1 問めと、「途中の値」の問い
const RIGHT = {
    'nested-loops-l1-count': ['6', '3'],
    'time-model-l3-count': ['1', '8'],
};
const courses = process.argv.length > 2 ? process.argv.slice(2) : ['nested-loops', 'time-model'];
const tid = (id) => `[data-testid="${id}"]`;
const now = Date.now();
const iso = (days) => new Date(now + days * 24 * 60 * 60 * 1000).toISOString();

let failures = 0;
const check = (name, ok, more = '') => {
    if (!ok) failures++;
    console.log(`${ok ? 'OK' : 'NG'} ${name}${ok ? '' : ` → ${JSON.stringify(more)}`}`);
};
const browser = await chromium.launch();
const openPage = async () => {
    const context = await browser.newContext({ viewport: { width: 1300, height: 600 }, locale: 'ja-JP' });
    const page = await context.newPage();
    page.setDefaultTimeout(Number(process.env.TIMEOUT) || 20000);
    page.on('pageerror', (error) => check('ページの誤りが無い', false, error.message.slice(0, 300)));
    // 下で決めていないクラスの API は、空を返す（本物の API に届かないようにする）
    await page.route((url) => /classroom/.test(url.host), (route) => route.fulfill({ json: {} }));
    return page;
};
const goto = (page, query) => page.goto(`${BASE}/?no_beforeunload=1&locale=ja&${query}`, { waitUntil: 'domcontentloaded' });

const library = async () => {
    const page = await openPage();
    await goto(page, `lesson=${ORDER[0]}`);
    await page.waitForSelector(tid(`lessons-library-course-${ORDER[0]}`), { timeout: 60000 });
    const found = await page.$$eval('[data-testid^="lessons-library-course-"]', (all) => all.map(({ dataset, textContent }) => [dataset.testid.replace('lessons-library-course-', ''), textContent]));
    const rows = found.filter(([id]) => ORDER.includes(id));
    check('レッスン表に、4 つのコースがコース 1〜4 の順に並ぶ', rows.map(([id]) => id).join() === ORDER.join(), found.map(([id]) => id));
    check('どのコースも「情報・高校 1 年生」', rows.every(([, text]) => text.includes('情報・高校 1 年生')), rows);
    // はじめに開いているコースをたたむと、4 つが 1 画面に並ぶ
    await page.click(tid(`lessons-library-course-toggle-${ORDER[0]}`));
    await page.mouse.move(0, 599);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/library.png` });
    await page.context().close();
};

const assignment = { classroomId: 'c1', className: '情報', assignmentName: '読む練習', joinCode: 'abc234', studentCount: 40, googleClassroomCourseId: null, coTeacherEmails: [], groupId: 'g1', topic: null, hasAssignment: true, status: 'active', role: 'owner', createdAt: iso(-10), expiresAt: iso(80), sortDate: iso(-2), meshGroupLimit: 6 };
const openTeacher = async (state) => {
    const page = await openPage();
    const json = (pattern, body) => page.route(pattern, (route) => route.fulfill({ json: typeof body === 'function' ? body() : body }));
    const classroom = () => ({ ...assignment, hasLesson: Boolean(state.lesson) });
    await json('**/notifications', { notifications: [], unreadCount: 0 });
    await json(/\/kick-requests/, { requests: [], activeAssignmentCount: 1 });
    await json('**/classroom-groups', { groups: [{ groupId: 'g1', name: '情報', year: 2026, section: '1年1組', status: 'active', schemaVersion: 2, topics: [] }] });
    await json('**/classroom-groups/migrate', { migrated: 0 });
    await json('**/classrooms?**', () => ({ classrooms: [classroom()] }));
    await json(/\/classrooms$/, () => ({ classrooms: [classroom()] }));
    await json(/\/classrooms\/c1$/, classroom);
    await json(/\/classrooms\/c1\/members$/, () => ({ members: state.progress ? [{ memberId: 'seat-07', displayName: '生徒7', joinedAt: iso(-1), lastActiveAt: iso(0) }] : [] }));
    await json(/\/classrooms\/c1\/submissions$/, { submissions: [] });
    await json(/\/presence$/, { presence: [], seats: [] });
    await json(/\/classrooms\/c1\/lesson-progress$/, () => ({ lesson: state.lesson, progress: state.progress ? [state.progress] : [] }));
    await page.route(/\/classrooms\/c1\/assignment$/, (route) => {
        if (route.request().method() !== 'PUT') return route.fulfill({ json: { assignment: { pages: [{ text: 'レッスンを進めよう。' }] }, lesson: state.lesson } });
        state.lesson = route.request().postDataJSON().lesson;
        return route.fulfill({ json: { imageUploadUrls: [], starterUploadUrl: null, lesson: state.lesson } });
    });
    await goto(page, 'devlogin=stub-token');
    await page.waitForSelector(tid('classroom-teacher-menu-button'), { timeout: 60000 });
    await page.waitForTimeout(1000);
    await page.$eval(tid('classroom-teacher-menu-button'), (element) => element.click());
    await page.waitForSelector(tid('classroom-teacher-menu-class-list'));
    await page.$eval(tid('classroom-teacher-menu-class-list'), (element) => element.click());
    await page.click(tid('classroom-class-open-g1'));
    await page.click(tid('classroom-board-tab-classwork'));
    await page.click(tid('classroom-board-row-toggle-c1'));
    await page.click(tid('classroom-board-open-c1'));
    await page.waitForSelector(tid('classroom-phase-teacher-detail'));
    return page;
};

const useInClass = async (course) => {
    const state = { lesson: null, progress: null };

    // 先生: コースを選んで保存する
    const teacher = await openTeacher(state);
    await teacher.click(tid('classroom-tab-description'));
    await teacher.click(tid('classroom-lesson-toggle'));
    const listed = await teacher.$$eval(`${tid('classroom-lesson-course-list')} button`, (all) => all.map(({ value }) => value));
    check(`${course}: 課題のコース選びにも、4 つがこの順に並ぶ`, listed.filter((id) => ORDER.includes(id)).join() === ORDER.join(), listed);
    await teacher.click(tid(`classroom-lesson-course-${course}`));
    await teacher.waitForTimeout(300);
    await teacher.screenshot({ path: `${SHOTS}/${course}-teacher-pick.png` });
    await teacher.keyboard.press('Escape');
    await teacher.click(tid('classroom-assignment-save'));
    await teacher.waitForTimeout(800);
    const { lesson } = state;
    check(`${course}: 保存すると、全部の問題が課題に入る`, lesson?.courseId === course && lesson.challengeIds.length === COUNTS[course], lesson);
    await teacher.context().close();
    if (!lesson) return;

    // 生徒: その課題で解く
    const student = await openPage();
    const puts = [];
    await student.route('**/classrooms/verify-session', (route) => route.fulfill({ json: { valid: true, hasAssignment: true, submission: null } }));
    await student.route('**/classrooms/c1/assignment', (route) => route.fulfill({ json: { assignment: null, lesson } }));
    await student.route('**/lesson-progress', (route) => {
        if (route.request().method() === 'PUT') puts.push(route.request().postDataJSON());
        return route.fulfill({ json: { challenges: {}, current: null, updatedAt: null } });
    });
    await student.addInitScript((stored) => {
        if (window.location.protocol.startsWith('http')) window.localStorage.setItem('smalruby:classroom', JSON.stringify(stored));
    }, { role: 'student', classroomId: 'c1', className: '1 年 1 組', assignmentName: '読む練習', joinCode: 'abc234', seatNumber: 7, memberId: 'seat-07', sessionToken: 'stub', joinedAt: iso(0), submissionStatus: null, lastSubmittedAt: null, studentLesson: lesson });
    const valueProblem = Object.keys(RIGHT).find((id) => lesson.challengeIds.includes(id));
    const solve = [...new Set([lesson.challengeIds[0], lesson.challengeIds[1], valueProblem].filter(Boolean))];
    const card = (id) => tid(`lessons-library-challenge-${id}`);
    for (const id of solve) {
        // 生徒と同じに、課題のレッスン表のカードから開く（計測の「課題から」もこれで決まる）
        await goto(student, `lesson=${course}/${id.replace(/-[a-z]+$/, '')}`);
        await student.click(card(id), { timeout: 60000 });
        await student.waitForTimeout(700);
        await student.waitForSelector(tid('lesson-answer-check'), { timeout: 30000 });
        await student.waitForTimeout(400);
        if (RIGHT[id]) {
            for (const [at, input] of (await student.locator(`${tid('lesson-answer-panel')} input[data-field]`).all()).entries()) await input.fill(RIGHT[id][at]);
            await student.click(tid('lesson-answer-check'));
        } else {
            await student.click(tid('lesson-answer-reveal'));
        }
        await student.waitForSelector(tid('lesson-answer-message'));
        await student.waitForTimeout(400);
    }
    await student.waitForTimeout(3000);
    const challenges = Object.assign({}, ...puts.map((put) => put.challenges || {}));
    const current = puts.findLast((put) => put.current !== undefined)?.current ?? null;
    check(`${course}: 自分で解いた分も、答えを見た分も、クラスへ送る`, Object.keys(challenges).sort().join() === [...solve].sort().join(), puts);
    check(`${course}: 書いた答えは、クラスへ送らない`, puts.every((put) => Object.keys(put).every((key) => ['challenges', 'current', 'readiness'].includes(key))) && Object.values(challenges).every((record) => Object.keys(record).every((key) => ['completedAt', 'before'].includes(key))), puts);
    const events = await student.evaluate(() => (window.dataLayer || []).filter(({ event }) => event === 'lessons').map(({ action, challenge_id: id, from_assignment: from }) => ({ action, id, from })));
    const firsts = events.filter(({ action }) => action.startsWith('first_answer'));
    check(`${course}: 計測には、初めの答えの正誤が「課題から」で入る（途中の値の問い）`, firsts.length === 1 && firsts[0].action === 'first_answer_ok' && firsts[0].id === valueProblem && firsts[0].from === true, firsts);
    await goto(student, `lesson=${course}`);
    await student.waitForSelector(card(solve[0]), { timeout: 60000 });
    const marked = await student.$$eval('[data-testid="lessons-library-challenge-done"]', (all) => all.map((mark) => mark.closest('[data-testid^="lessons-library-challenge-"]:not([data-testid="lessons-library-challenge-done"])').dataset.testid.replace('lessons-library-challenge-', '')));
    check(`${course}: 読み直しても、できた印が残る`, [...new Set(marked)].sort().join() === [...solve].sort().join(), marked);
    await student.screenshot({ path: `${SHOTS}/${course}-student-library.png` });
    await student.context().close();

    // 先生: 進み具合に出る
    state.progress = { memberId: 'seat-07', seatNumber: 7, challenges, current, updatedAt: iso(0) };
    const watching = await openTeacher(state);
    await watching.waitForSelector(tid('classroom-lesson-seat-count-7'));
    const count = await watching.textContent(tid('classroom-lesson-seat-count-7'));
    check(`${course}: 先生の席に「${solve.length} / ${COUNTS[course]}」`, count === `${solve.length} / ${COUNTS[course]}`, count);
    await watching.click(tid('classroom-tab-progress'));
    await watching.waitForSelector(tid('classroom-lesson-progress'));
    await watching.waitForTimeout(500);
    const kinds = await watching.$$eval('[data-testid^="classroom-lesson-progress-cell-seat-07-"]', (all) => all.map(({ dataset }) => [dataset.testid.replace('classroom-lesson-progress-cell-seat-07-', ''), dataset.kind]));
    check(`${course}: 進み具合の表に、解いた問題だけが「できた」で出る`, kinds.length === COUNTS[course] && kinds.filter(([, kind]) => kind === 'done').map(([id]) => id).sort().join() === [...solve].sort().join(), kinds);
    await watching.screenshot({ path: `${SHOTS}/${course}-teacher-progress.png` });
    await watching.context().close();
};

await library();
for (const course of courses) await useInClass(course);
await browser.close();
console.log(failures === 0 ? 'すべて OK' : `NG ${failures} 件`);
process.exit(failures === 0 ? 0 : 1);
