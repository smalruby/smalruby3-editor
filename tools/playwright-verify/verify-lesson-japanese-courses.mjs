// 日本語のコース「表で追う」「配列と番号」を、レッスン表・言葉の切り替え・クラスの課題とつないだ所の確かめ。
//   node on-preview.mjs --pr <PR> verify-lesson-japanese-courses.mjs
//   ONLY=library|leave|class で 1 つだけ。class は stg の classroom API を使い、作ったクラスと課題は最後に片づける。
// 画像は SHOT_DIR（既定は tmp/lesson-japanese-courses）。DOCS_SHOTS=1 で docs/lessons/screenshots の 1211 も撮る。
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { api, BASE, browser, tid } from './classroom-lesson-kit.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(ROOT, 'tmp', 'lesson-japanese-courses');
mkdirSync(SHOT_DIR, { recursive: true });
const FIRST = 'trace-table-l1-table';
const FIRST_URL = `trace-table/trace-table-l1/${FIRST}`;
const COURSES = ['trace-table', 'array-index'];
let failed = 0;
const check = (name, ok, more = '') => {
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` — ${String(more).slice(0, 400)}`}`);
};

const open = async (query, { width = 1366, height = 650 } = {}) => {
    const context = await browser.newContext({ viewport: { width, height }, locale: 'ja-JP' });
    const page = await context.newPage();
    page.setDefaultTimeout(45000);
    page.on('pageerror', (e) => check(`エラーが出ない（${query.split('devlogin')[0]}）`, false, e.message));
    const goto = async (search) => {
        await page.goto(`${BASE}?no_beforeunload=1&${search}`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector(tid('gui-tab-ruby'));
    };
    await goto(query);
    return {
        context,
        page,
        goto,
        click: (id) => page.click(tid(id)),
        see: (id) => page.waitForSelector(tid(id)),
        gone: (id) => page.waitForSelector(tid(id), { state: 'detached' }),
        count: (id) => page.locator(tid(id)).count(),
        shot: (name) => page.screenshot({ path: resolve(SHOT_DIR, `${name}.png`) }),
        selectedTab: () => page.$$eval(EDITOR_TABS, (els) => els.findIndex((el) => el.getAttribute('aria-selected') === 'true')).then((i) => TABS[i]),
        courses: () =>
            page.$$eval('section[data-testid^="lessons-library-course-"], [data-testid^="lessons-library-course-toggle-"]', (els) => [
                ...new Set(els.map((el) => el.dataset.testid.replace(/^lessons-library-course-(toggle-)?/, ''))),
            ]),
    };
};
// エディタのタブ（コード・コスチューム・音・ルビー・日本語の順）
const TABS = ['code', 'costumes', 'sounds', 'ruby', 'japanese'];
const EDITOR_TABS = `[role="tablist"]:has(${tid('gui-tab-ruby')}) > [role="tab"]`;
const openLibrary = async (t) => {
    await t.click('menu-bar-lessons');
    await t.see('lessons-library');
};

const SCENES = {
    async library() {
        const t = await open('locale=ja');
        for (const locale of ['ja', 'ja-Hira', 'en']) {
            if (locale !== 'ja') await t.goto(`locale=${locale}`);
            await openLibrary(t);
            const tabs = await t.count('lessons-library-tab-dncl');
            check(`${locale}: 日本語のボタン`, tabs === (locale === 'en' ? 0 : 1), tabs);
            if (locale !== 'en') {
                await t.click('lessons-library-tab-dncl');
                check(`${locale}: 2 つのコースがこの順に並ぶ`, (await t.courses()).join() === COURSES.join(), await t.courses());
                await t.page.waitForTimeout(500);
                await t.shot(`library-${locale}`);
                if (locale === 'ja') {
                    const audience = await t.page.locator(tid('lessons-library-course-audience')).allTextContents();
                    check('ja: 情報・高校 1 年生', audience.every((text) => text.includes('情報') && text.includes('高校 1 年生')), audience);
                    if (process.env.DOCS_SHOTS === '1') {
                        const path = resolve(ROOT, 'docs/lessons/screenshots/1211-lessons-library-japanese-1366x650.png');
                        await t.page.screenshot({ path });
                    }
                }
            }
            const search = t.page.locator(`${tid('lessons-library-search')} input`);
            await search.fill({ ja: '表を埋める', 'ja-Hira': 'ひょうをうめる', en: 'table' }[locale]);
            await t.page.waitForTimeout(300);
            const hits = await t.page.locator('[data-testid^="lessons-library-challenge-trace-table"]').count();
            check(`${locale}: 検索`, locale === 'en' ? hits === 0 : hits === 3, hits);
        }

        // 英語の表示で URL から開く: 解けて、続きに進めて、おえたら元の画面で続けられる
        await t.goto(`locale=en&lesson=${FIRST_URL}`);
        await t.see('lesson-answer-screen');
        await t.shot('en-answer');
        await t.click('lesson-answer-reveal');
        await t.click('lesson-answer-next');
        await t.see('lesson-answer-field-0');
        await t.click('lesson-task-bar-quit');
        await t.see('lessons-library');
        check('en: URL で開いたコースは、レッスン表にもある', (await t.count('lessons-library-tab-dncl')) === 1);
        await t.shot('en-library-from-url');
        await t.click('lessons-library-tab-dncl');
        const card = t.page.locator(tid('lessons-library-challenge-trace-table-l1-edit'));
        if (!(await card.isVisible())) await t.click('lessons-library-lesson-toggle-trace-table-l1');
        await t.click('lessons-library-challenge-trace-table-l1-edit');
        await t.see('lesson-answer-editor');
        const program = await t.page.inputValue(tid('lesson-answer-editor'));
        await t.page.fill(tid('lesson-answer-editor'), `${program}\n`);
        await t.click('lesson-answer-check');
        await t.see('lesson-answer-message');
        await t.click('lesson-task-bar-end');
        await t.gone('lesson-answer-screen');
        await t.page.waitForTimeout(800);
        check('en: おえたら、使えるタブにいる', ['ruby', 'code'].includes(await t.selectedTab()), await t.selectedTab());
        await t.shot('en-after-end');
        await t.goto('locale=en&lesson=array-index');
        await t.see('lessons-library');
        check('en: コースの URL は、そのコースを見せる', (await t.courses()).join() === 'array-index', await t.courses());
        await t.context.close();
    },

    // 新しい画面から、ほかのコース・ふだんの編集へ移ったあとが、いつもと同じか
    async leave() {
        const OTHER = 'blocks-l1-click-say';
        const look = async (t) => ({
            tab: await t.selectedTab(),
            ...(await t.page.evaluate(() => {
                const has = (id) => Boolean(document.querySelector(`[data-testid="${id}"]`));
                const box = (selector) => {
                    const el = document.querySelector(selector);
                    const r = el && el.getBoundingClientRect();
                    return r && [r.x, r.y, r.width, r.height].map(Math.round).join();
                };
                return {
                    japaneseLocked: document.querySelector('[data-testid="gui-tab-japanese"]').getAttribute('aria-disabled'),
                    answer: has('lesson-answer-screen'),
                    console: has('smalruby-console'),
                    inert: document.querySelectorAll('[inert]').length,
                    stage: box('[class*="stage_stage-wrapper_"]'),
                    categories: [...document.querySelectorAll('.scratchCategoryMenuItemLabel, .blocklyToolboxCategoryLabel')].map((el) => el.textContent).join(),
                    targets: window.smalruby.vm.runtime.targets.map((x) => x.getName()).join(),
                };
            })),
        });
        const start = async (t, id) => {
            await t.page.evaluate((c) => window.smalruby.startChallenge(c), id);
            await t.see('lesson-task-bar');
            await t.page.waitForTimeout(2500);
        };
        const fresh = await open('locale=ja');
        await fresh.page.waitForFunction(() => window.smalruby && window.smalruby.startChallenge);
        await start(fresh, OTHER);
        const first = await look(fresh);
        // 読みこんだ拡張機能のカテゴリは、レッスンを移っても残る（前からの決まり）。「ペン」でも同じことを確かめてから、
        // ふだんの日本語タブ（コンソールの拡張機能を読みこむ）を使ったあとの画面と比べる
        await start(fresh, 'polygon-l1-triangle');
        await start(fresh, OTHER);
        const afterPen = await look(fresh);
        check('ペンのコースのあとは、「ペン」が残る', afterPen.categories === `${first.categories},ペン`, afterPen.categories);
        await fresh.context.close();
        const plain = await open('locale=ja');
        await plain.page.waitForFunction(() => window.smalruby && window.smalruby.startChallenge);
        await plain.click('gui-tab-japanese');
        await plain.page.waitForTimeout(2000);
        await start(plain, OTHER);
        const expected = await look(plain);
        await plain.context.close();

        const t = await open(`locale=ja&lesson=${FIRST_URL}`);
        await t.see('lesson-answer-screen');
        await t.click('lesson-answer-reveal');
        await start(t, OTHER);
        await t.shot('leave-other-course');
        const other = await look(t);
        check('ほかのコースへ移ると、ふだんの日本語タブから移ったときと同じ画面', JSON.stringify(other) === JSON.stringify(expected), JSON.stringify({ other, expected }));

        await start(t, FIRST);
        await t.see('lesson-answer-screen');
        await t.click('lesson-task-bar-end');
        await t.gone('lesson-answer-screen');
        await t.page.waitForTimeout(800);
        await t.shot('leave-end');
        for (const name of ['code', 'costumes', 'ruby', 'japanese']) {
            await t.page.locator(EDITOR_TABS).nth(TABS.indexOf(name)).click();
            await t.page.waitForTimeout(500);
            check(`おえたあと、${name} のタブを開ける`, (await t.selectedTab()) === name, await t.selectedTab());
        }
        await t.context.close();
    },

    // クラスの課題に入れて、生徒の画面と先生の進み具合に出る。英語の表示の生徒も行き止まりにならない
    async class() {
        const challengeIds = ['trace-table-l1-table', 'trace-table-l1-count', 'trace-table-l1-edit'];
        const stamp = Date.now().toString().slice(-6);
        const group = await api('POST', '/classroom-groups', { name: `日本語コース-${stamp}`, year: 2026, studentCount: 5 });
        let made = null;
        try {
            made = await api('POST', '/classrooms', {
                className: `日本語コース-${stamp}`,
                assignmentName: '表で追う',
                groupId: group.groupId,
                studentCount: 5,
            });
            await api('PUT', `/classrooms/${made.classroomId}/assignment`, {
                pages: [{ text: 'レッスンを進めよう。' }],
                lesson: {
                    courseId: 'trace-table',
                    challengeIds,
                    requiredChallengeIds: challengeIds.slice(0, 1),
                    completion: { type: 'count', count: 2 },
                    submitWork: false,
                    scoring: null,
                },
            });
            for (const [seat, locale] of [[1, 'ja'], [2, 'en']]) {
                const t = await open(`locale=${locale}&classcode=${made.joinCode.toLowerCase()}`, { width: 1300, height: 600 });
                await t.click(`classroom-seat-${seat}`);
                await t.click('classroom-confirm-seat');
                await t.click('classroom-start-main');
                await t.see('lessons-library');
                const cards = await t.page.$$eval('[data-testid^="lessons-library-challenge-trace"]', (els) => els.length);
                check(`${locale}: 「はじめる」で課題の 3 つが出る`, cards === 3, cards);
                await t.shot(`class-${locale}-library`);
                await t.click(`lessons-library-challenge-${FIRST}`);
                await t.see('lesson-answer-screen');
                await t.click('lesson-answer-reveal');
                await t.click('lesson-answer-next');
                await t.see('lesson-answer-field-0');
                if (seat === 1) {
                    await t.click('lesson-answer-reveal');
                    await t.see('lesson-completed-toast');
                    const title = await t.page.textContent(tid('lesson-completed-toast-title'));
                    check('ja: 2 つめで「課題クリア！」', title.includes('課題クリア'), title);
                    await t.shot('class-ja-cleared');
                }
                await t.page.waitForTimeout(3000); // 進み具合を送るのを待つ
                await t.context.close();
            }

            const { progress } = await api('GET', `/classrooms/${made.classroomId}/lesson-progress`);
            const done = progress.map((row) => Object.keys(row.challenges).length).sort();
            check('先生に届いた、できた数', done.join() === '1,2', JSON.stringify(progress));

            const token = (await import('node:fs')).readFileSync(resolve(ROOT, '.env'), 'utf8').match(/^DEV_BYPASS_TOKEN=(.+)$/m)[1];
            const t = await open(`locale=ja&devlogin=${encodeURIComponent(token.trim().replace(/^"|"$/g, ''))}`, { width: 1300, height: 600 });
            await t.click('settings-menu');
            await t.click('settings-classroom-management');
            await t.click(`classroom-class-open-${group.groupId}`);
            await t.see('classroom-board');
            if (await t.count('classroom-board-tab-classwork')) await t.click('classroom-board-tab-classwork');
            const openButton = `classroom-board-open-${made.classroomId}`;
            await t.see(`classroom-board-row-toggle-${made.classroomId}`);
            if (!(await t.count(openButton))) await t.click(`classroom-board-row-toggle-${made.classroomId}`);
            await t.click(openButton);
            await t.click('classroom-tab-progress');
            await t.see('classroom-lesson-progress-frame');
            await t.page.waitForTimeout(1500);
            const kinds = await t.page.$$eval('[data-testid^="classroom-lesson-progress-cell-"]', (els) => els.map((el) => el.dataset.kind));
            check('先生の表の ✓ は 3 つ', kinds.filter((kind) => kind === 'done').length === 3, kinds);
            await t.shot('class-teacher-progress');
            await t.context.close();
        } finally {
            if (made) await api('DELETE', `/classrooms/${made.classroomId}`);
            await api('PATCH', `/classroom-groups/${group.groupId}`, { status: 'archived' });
        }
    },
};

const only = (process.env.ONLY || '').split(',').filter(Boolean);
await Promise.all(
    Object.keys(SCENES)
        .filter((name) => only.length === 0 || only.includes(name))
        .map((name) => SCENES[name]().catch((e) => check(name, false, e.message.split('\n').slice(0, 4).join(' ').replace(/devlogin=\S+/g, 'devlogin=***')))),
);
await browser.close();
console.log(failed === 0 ? 'OK' : `NG ${failed}`);
process.exit(failed === 0 ? 0 : 1);
