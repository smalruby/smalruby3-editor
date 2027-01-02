// 答えを書く問題のコースを、クラスの課題に入れて使う（docs/lessons/README.md の「答えを書く問題」）。
//   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-lesson-answer-class.mjs [コースの id...]
// 先生がコースを選んで保存 → 生徒がその課題で 3 問解く → 先生の「進み具合」に出る、までを 1 本で見る。レッスン表の並びも見る。
// 通し練習（full-practice）は、3 回とも時間を計って解き、1 回分だけの課題の「課題クリア！」と、点と答えを送らないことも見る。
// クラスの API は、ここで返す代わりのもの（先生が保存した課題と、生徒が送った進み具合を、そのまま相手に渡す）。
// 画像は SHOTS（既定 tmp/lesson-answer-class）に出す。
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { ANSWERS, fillQuestion, practiceId, problemsOf, solveTimed } from './lesson-practice-kit.mjs';

const BASE = (process.env.BASE_URL || 'http://localhost:8601').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || 'tmp/lesson-answer-class';
mkdirSync(SHOTS, { recursive: true });
const ORDER = ['trace-table', 'array-index', 'nested-loops', 'time-model', 'full-practice'];
const COUNTS = { 'trace-table': 10, 'array-index': 9, 'nested-loops': 15, 'time-model': 9, 'full-practice': 9 };
// 自分で書いて正解にする問題（ほかは答えを見る）。1 問めと、「途中の値」の問い
const RIGHT = {
    'nested-loops-l1-count': ['6', '3'],
    'time-model-l3-count': ['1', '8'],
};
const courses = process.argv.length > 2 ? process.argv.slice(2) : ['nested-loops', 'time-model', 'full-practice'];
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
    check('レッスン表に、5 つのコースがコース 1〜4・通し練習の順に並ぶ', rows.map(([id]) => id).join() === ORDER.join(), found.map(([id]) => id));
    check('どのコースも「情報・高校 1 年生」', rows.every(([, text]) => text.includes('情報・高校 1 年生')), rows);
    // はじめに開いているコースをたたむと、5 つが 1 画面に並ぶ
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

// 課題に入っている生徒の画面。puts に、進み具合の API へ送ったものが入る
const openStudent = async (lesson) => {
    const student = await openPage();
    const puts = [];
    const sent = [];
    student.on('request', (request) => sent.push(`${request.url()} ${request.postData() || ''}`));
    await student.route('**/classrooms/verify-session', (route) => route.fulfill({ json: { valid: true, hasAssignment: true, submission: null } }));
    await student.route('**/classrooms/c1/assignment', (route) => route.fulfill({ json: { assignment: null, lesson } }));
    await student.route('**/lesson-progress', (route) => {
        if (route.request().method() === 'PUT') puts.push(route.request().postDataJSON());
        return route.fulfill({ json: { challenges: {}, current: null, updatedAt: null } });
    });
    await student.addInitScript((stored) => {
        if (window.location.protocol.startsWith('http')) window.localStorage.setItem('smalruby:classroom', JSON.stringify(stored));
    }, { role: 'student', classroomId: 'c1', className: '1 年 1 組', assignmentName: '読む練習', joinCode: 'abc234', seatNumber: 7, memberId: 'seat-07', sessionToken: 'stub', joinedAt: iso(0), submissionStatus: null, lastSubmittedAt: null, studentLesson: lesson });
    return { puts, sent, student };
};
const card = (id) => tid(`lessons-library-challenge-${id}`);
const lessonEvents = (page) => page.evaluate(() => (window.dataLayer || []).filter(({ event }) => event === 'lessons'));
const LEAKS = /notta|yonda|Kashi|"finishedAt"|"startedAt"|lessonPractice|"(score|total|points|max|wrong|answers|values)":|"(mode|form)":"(timed|open)"/;

// 通し練習の 1 回分を、課題のレッスン表のカードから開いて、計って解く
const solveRound = async (student, round, key = ANSWERS[round]) => {
    await goto(student, `lesson=full-practice/full-practice-l${round}`);
    await student.click(card(problemsOf(round)[0]), { timeout: 60000 });
    await student.waitForSelector(practiceId('start'), { timeout: 30000 });
    await student.waitForTimeout(700);
    await solveTimed(student, key);
    await student.waitForTimeout(700);
};

// 「課題クリア！」と、右の列（panelAt）の重なり
const lookAtToast = (student, panelAt) =>
    student.evaluate(([toastAt, resultAt]) => {
        const boxOf = (element) => element.getBoundingClientRect();
        const toasts = [...document.querySelectorAll(toastAt)];
        const toast = boxOf(toasts[0]);
        const result = boxOf(document.querySelector(resultAt));
        const isInside = (box) => box.left >= 0 && box.top >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight;
        const over = Math.min(toast.right, result.right) > Math.max(toast.left, result.left) && Math.min(toast.bottom, result.bottom) > Math.max(toast.top, result.top);
        // 結果のボタンの真ん中を押すと、そのボタンに届くか
        const covered = [...document.querySelector(resultAt).querySelectorAll('button')].filter((button) => {
            const box = boxOf(button);
            const top = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
            return isInside(box) && !button.contains(top);
        });
        return { count: toasts.length, covered: covered.map(({ dataset }) => dataset.testid), isInside: isInside(toast), over, text: toasts[0].textContent, toast, result, focus: document.activeElement.dataset.testid || document.activeElement.tagName };
    }, [tid('lesson-completed-toast'), panelAt]);

// 1 回分だけの課題: 終えると 3 問に一度に印が付く。「課題クリア！」は 1 回だけ、結果と重ならない
const clearWithPractice = async (lesson) => {
    const only = { ...lesson, challengeIds: problemsOf(1), requiredChallengeIds: problemsOf(1), submitWork: true };
    const { puts, student } = await openStudent(only);
    await solveRound(student, 1);
    await student.waitForSelector(tid('lesson-completed-toast'));
    await student.waitForTimeout(1000);
    const seen = await lookAtToast(student, practiceId('result'));
    console.log(`   課題クリア: ${JSON.stringify(seen)}`);
    await student.screenshot({ path: `${SHOTS}/full-practice-cleared.png` });
    check('1 回分だけの課題: 「課題クリア！」が 1 つだけ出て、結果と重ならない', seen.count === 1 && seen.text.includes('課題クリア') && !seen.over && seen.covered.length === 0 && seen.isInside, seen);
    await student.click(tid('lesson-completed-toast-close'));
    await student.waitForTimeout(500);
    check('1 回分だけの課題: 閉じても、結果が残る', (await student.locator(practiceId('result')).count()) === 1);
    await student.click(practiceId('again'));
    await student.waitForSelector(practiceId('start'));
    await solveTimed(student, ANSWERS[1]);
    await student.waitForTimeout(1500);
    check('1 回分だけの課題: もう一度解いても、「課題クリア！」は出ない', (await student.locator(tid('lesson-completed-toast')).count()) === 0);
    await student.waitForTimeout(3000);
    check('1 回分だけの課題: 3 問ともクラスへ送る', Object.keys(Object.assign({}, ...puts.map((put) => put.challenges || {}))).sort().join() === [...problemsOf(1)].sort().join(), puts);
    await student.context().close();
};

// 1 回分だけの課題を、答えを見ながら解き終えたときも、「課題クリア！」が右の列と重ならない
const clearWithAnswers = async (lesson) => {
    const { student } = await openStudent({ ...lesson, challengeIds: problemsOf(1), requiredChallengeIds: problemsOf(1), submitWork: true });
    await goto(student, 'lesson=full-practice/full-practice-l1');
    await student.click(card(problemsOf(1)[0]), { timeout: 60000 });
    await student.click(practiceId('open'));
    for (const number of [1, 2, 3]) {
        await student.waitForSelector(tid(number === 1 ? 'lesson-answer-check' : 'lesson-answer-blank-ク'));
        await student.waitForTimeout(600);
        await fillQuestion(student, number, ANSWERS[1]);
        await student.click(tid('lesson-answer-check'));
        await student.waitForSelector(tid('lesson-answer-next'));
        if (number < 3) await student.click(tid('lesson-answer-next'));
    }
    await student.waitForSelector(tid('lesson-completed-toast'));
    await student.waitForTimeout(1000);
    const seen = await lookAtToast(student, tid('lesson-answer-panel'));
    await student.screenshot({ path: `${SHOTS}/full-practice-cleared-open.png` });
    check('1 回分だけの課題・答えを見ながら: 「課題クリア！」が、右の列と重ならない', seen.count === 1 && seen.text.includes('課題クリア') && !seen.over && seen.covered.length === 0 && seen.isInside, seen);
    await student.context().close();
};

const useInClass = async (course) => {
    const state = { lesson: null, progress: null };

    // 先生: コースを選んで保存する
    const teacher = await openTeacher(state);
    await teacher.click(tid('classroom-tab-description'));
    await teacher.click(tid('classroom-lesson-toggle'));
    const listed = await teacher.$$eval(`${tid('classroom-lesson-course-list')} button`, (all) => all.map(({ value }) => value));
    check(`${course}: 課題のコース選びにも、5 つがこの順に並ぶ`, listed.filter((id) => ORDER.includes(id)).join() === ORDER.join(), listed);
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
    const { puts, sent, student } = await openStudent(lesson);
    const isPractice = course === 'full-practice';
    const valueProblem = Object.keys(RIGHT).find((id) => lesson.challengeIds.includes(id));
    const solve = isPractice ? lesson.challengeIds : [...new Set([lesson.challengeIds[0], lesson.challengeIds[1], valueProblem].filter(Boolean))];
    // 第 2 回は 2 問まちがえる（点や答えが、どこにも送られないことを見るため）
    for (const round of isPractice ? [1, 2, 3] : []) {
        const key = ANSWERS[round];
        await solveRound(student, round, round === 2 ? { ...key, table: ['9', ...key.table.slice(1)], last: '99' } : key);
        const done = (await lessonEvents(student)).filter(({ action }) => ['challenge_complete', 'course_mostly_done'].includes(action));
        check(`${course}: 第 ${round} 回を終えると、challenge_complete が 3 件・7 割の知らせは第 3 回だけ`, done.filter(({ action }) => action === 'challenge_complete').map(({ challenge_id: id }) => id).sort().join() === [...problemsOf(round)].sort().join() && done.filter(({ action }) => action === 'course_mostly_done').length === (round === 3 ? 1 : 0), done);
        const keys = [...new Set((await lessonEvents(student)).flatMap(Object.keys))].filter((name) => !['action', 'challenge_id', 'course_id', 'event', 'from_assignment', 'gtm.uniqueEventId', 'label', 'lesson_id', 'page', 'seconds'].includes(name));
        check(`${course}: 第 ${round} 回の計測に、新しい項目が無い`, keys.length === 0, keys);
        const leaks = [...sent, JSON.stringify(await student.evaluate(() => window.dataLayer || []))].filter((each) => LEAKS.test(each));
        check(`${course}: 第 ${round} 回の点・時間・答えが、計測にも通信にも無い`, leaks.length === 0, leaks.map((each) => each.slice(0, 300)));
        await student.waitForTimeout(3000);
    }
    for (const id of isPractice ? [] : solve) {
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
    if (isPractice) check(`${course}: 計測に、初めの答えの正誤が入らない`, firsts.length === 0, firsts);
    else check(`${course}: 計測には、初めの答えの正誤が「課題から」で入る（途中の値の問い）`, firsts.length === 1 && firsts[0].action === 'first_answer_ok' && firsts[0].id === valueProblem && firsts[0].from === true, firsts);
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
    if (isPractice) check(`${course}: 先生の画面に、点が無い`, !/\d+ *(\/|点中) *25|25 *点/.test(await watching.textContent('body')));
    await watching.context().close();
    if (isPractice) {
        await clearWithPractice(lesson);
        await clearWithAnswers(lesson);
    }
};

await library();
for (const course of courses) await useInClass(course);
await browser.close();
console.log(failures === 0 ? 'すべて OK' : `NG ${failures} 件`);
process.exit(failures === 0 ? 0 : 1);
