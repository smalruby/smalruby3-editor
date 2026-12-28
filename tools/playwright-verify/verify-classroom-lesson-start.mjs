// 授業の開始（EPIC #5480・docs/classroom/stories/lesson-start.md）を、はじめての週から単元の最後まで通しで確かめる。
// 先生 1・生徒 3 を、どちらも本物の画面と stg の API で動かす。Google だけがモック（人間のログインは要らない）。
//   BASE=https://preview.smalruby.app/<slug>/ node verify-classroom-lesson-start.mjs   # 2〜3 分。省くと dev server
//   ONLY=weeks node verify-classroom-lesson-start.mjs                                  # 名前が合う場面だけ
// 場面: weeks（はじめての週 → 続きの週 → 次の時間 → 単元の最後）・unposted（未配信のまま生徒が入る・同じ番号が 2 回）・
//       failures（配信の失敗: nopost・notteacher・expired・lostpost・通信が切れる）
// 週の移りかわりは、課題の授業日を前の日にして作る。1 つずつの細かい場面は verify-classroom-today.mjs が見る。
// 前提: .env に DEV_BYPASS_TOKEN（ログに出さない）。
import { api, BASE, browser, decideDaysAgo, isToday, POST, runScenes, tid, WAIT } from './classroom-lesson-kit.mjs';

/** 生徒の端末 1 台。課題のアドレス（Google Classroom に配信したものと同じ `?classcode=`）を開く。 */
const openStudent = async (t, classroomId) => {
    const { joinCode } = await api('GET', `/classrooms/${classroomId}`);
    const context = await browser.newContext({ viewport: { width: 1300, height: 600 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
    t.context.once('close', () => context.close().catch(() => {}));
    const page = await context.newPage();
    page.setDefaultTimeout(WAIT);
    const on = {
        page,
        open: (code = joinCode) => page.goto(`${BASE}?no_beforeunload=1&locale=ja&classcode=${code}`, { waitUntil: 'domcontentloaded' }),
        click: (id) => page.click(tid(id)),
        see: (id) => page.waitForSelector(tid(id)),
        gone: (id) => page.waitForSelector(tid(id), { state: 'detached' }),
        text: async (id) => (await page.locator(tid(id)).first().innerText()).replace(/\s+/g, ' '),
        seat: async (n) => {
            await page.click(tid(`classroom-seat-${n}`));
            await page.click(tid('classroom-confirm-seat'));
        },
        /** ［はじめる］を押し、エディタで作り始められるところまで。 */
        start: async () => {
            await page.click(tid('classroom-start-main'));
            await page.waitForSelector(tid('classroom-modal'), { state: 'detached' });
            await page.waitForSelector(tid('classroom-menu-submit'));
            return page.isEnabled(tid('classroom-menu-submit'));
        },
        shot: (file) => t.shotOf(page, file),
    };
    await on.open();
    return on;
};

/** 全画面で映して、「参加」の数と、色の付いた番号・空いた番号を読む。閉じて戻る。 */
const project = async (on, { until = () => true, shot = null } = {}) => {
    let seen;
    // 開くたびに読み直す。生徒が入った直後は、サーバーの数に出るまで少し待つ。
    for (let i = 0; i < 8; i++) {
        await on.click('classroom-board-current-fullscreen');
        await on.see('classroom-projection-seats');
        await on.page.waitForTimeout(1500);
        seen = await on.page.evaluate(() => {
            const seats = [...document.querySelectorAll('[data-testid^="classroom-projection-seat-"]')];
            const boxes = seats.map((el) => el.getBoundingClientRect());
            return {
                title: document.querySelector('[data-testid="classroom-projection-title"]').textContent,
                joined: document.querySelector('[data-testid="classroom-projection-joined"]').textContent.replace(/\s+/g, ' '),
                filled: seats.filter((el) => el.dataset.seatColor !== 'empty').map((el) => Number(el.textContent.match(/\d+/)[0])),
                empty: seats.filter((el) => el.dataset.seatColor === 'empty').length,
                fontSize: Math.min(...seats.map((el) => parseFloat(getComputedStyle(el).fontSize))),
                inside: boxes.every((b) => b.top >= 0 && b.bottom <= innerHeight && b.right <= innerWidth),
            };
        });
        if (until(seen) || i === 7) break;
        await on.click('classroom-projection-close');
        await on.see('classroom-board-current-fullscreen');
    }
    if (shot) await on.shot(shot);
    await on.click('classroom-projection-close');
    await on.see('classroom-board-current-fullscreen');
    return seen;
};
const filledIs = (...numbers) => (seen) => seen.filled.join() === numbers.join();

/** 先生の画面（ストリーム・授業・全画面・クラスの一覧）で、今日の課題が全部 `name` か。古い言葉も探す。 */
const teacherAgrees = async (t, on, groupId, id, name) => {
    await on.page.waitForFunction((s) => /参加 ?\d/.test(document.querySelector(s)?.textContent || ''), tid('classroom-board-current'));
    const stream = await on.text('classroom-board-current');
    const full = await project(on);
    const cards = await on.page.locator(tid('classroom-board-current')).count();
    await on.click('classroom-board-tab-classwork');
    const marks = await on.page.$$eval('[data-testid^="classroom-board-current-mark-"]', (els) => els.map((el) => el.dataset.testid.split('-mark-')[1]));
    const words = [await on.page.innerText('body')];
    await on.click('classroom-breadcrumb-class-list');
    const next = tid(`classroom-class-next-${groupId}`);
    await on.page.waitForFunction((s) => /今日の課題/.test(document.querySelector(s)?.textContent || ''), next);
    const list = await on.page.locator(next).first().innerText();
    words.push(stream, await on.page.innerText('body'));
    await on.click(`classroom-class-open-${groupId}`);
    await on.see('classroom-board-current-title');
    await on.page.waitForSelector(tid('classroom-board-current-loading'), { state: 'detached' });
    t.check(
        `A11 A13 クラスの一覧・ストリーム・授業・全画面が、どれも「${name}」`,
        stream.includes(name) && full.title.includes(name) && marks.join() === id && list.includes(name),
        JSON.stringify({ stream, full: full.title, marks, list }),
    );
    t.check('A11 先生の画面に「いまの課題」「今日の授業」が出ない', !words.some((w) => /いまの課題|今日の授業/.test(w)));
    t.check('A12 ストリームのカードは 1 枚で、参加コード・人数・全画面がそろう', cards === 1 && /参加コード/.test(stream) && /参加 ?\d+/.test(stream) && /全画面で映す/.test(stream), stream);
};

const SCENES = {
    weeks: async (t) => {
        const [c1, c2] = t.ids;
        // ---- はじめての週 ----
        t.check('A1 単元のいちばん前の時間が提案される', (await t.text('classroom-board-suggest-name')) === 'はじめてのチャット');
        await t.click('classroom-board-suggest-today');
        await t.see('classroom-today-post-posted');
        t.check('A3 配信できたことが分かり、Classroom を別のタブで開ける', (await t.page.getAttribute(tid('classroom-today-post-open'), 'target')) === '_blank');
        let now = await t.saved();
        t.check('A2 1 回の操作で、今日の課題・授業日・配信がそろう', now.today === c1 && isToday(now.rows[0]) && !!now.rows[0].googleClassroomCourseWorkId);
        t.check('A5 決めた日には、前回の印が出ない', !(await t.has('classroom-board-current-previous')));

        const first = await openStudent(t, c1);
        await first.seat(1);
        await first.see('classroom-start-main');
        t.check('A9 先に入った 1 人が、ほかの生徒を待たずに作り始められる', await first.start());
        const alone = await project(t, { until: filledIs(1), shot: 'week1-projection.png' });
        t.check('A10 1 番だけが埋まり、まだの 29 人の番号が空いて見える', filledIs(1)(alone) && alone.empty === 29 && /参加 1 ?\/ ?30/.test(alone.joined), JSON.stringify(alone));
        t.check(`A10 番号は 24px 以上で、全部が画面に収まる（${alone.fontSize}px）`, alone.fontSize >= 24 && alone.inside, JSON.stringify(alone));
        const second = await openStudent(t, c1);
        await second.seat(2);
        await second.see('classroom-start-main');
        t.check('A10 入ると、その番号が埋まる', filledIs(1, 2)(await project(t, { until: filledIs(1, 2) })));
        await teacherAgrees(t, t, t.group.groupId, c1, 'はじめてのチャット');

        // ---- 続きの週: 先生は何もしない ----
        await decideDaysAgo(c1, 7);
        const week2 = await t.openTab();
        t.check('A4 翌週も、先生には先週の課題が今日の課題として出る', (await week2.text('classroom-board-current-name')) === 'はじめてのチャット');
        t.check('A5 先生には前回の印が出る', /前回 \d+\/\d+ の課題/.test(await week2.text('classroom-board-current-previous')));
        t.check('A6 何もしなくても、そのまま映せる', await week2.page.isEnabled(tid('classroom-board-current-fullscreen')));
        await week2.see('classroom-board-next');
        await week2.shot('week2-teacher.png');
        // 先週の端末で、同じアドレスを開く。
        await first.open();
        await first.see('classroom-phase-student-status');
        const again = await first.text('classroom-modal');
        t.check('A4 生徒も、先週と同じアドレスから同じ課題の続きに入る', again.includes('はじめてのチャット') && again.includes('出席番号01'), again);
        t.check('A5 生徒の画面には、前回の課題の印を出さない', !/前回 \d+\/\d+ の課題/.test(again), again);
        await first.shot('week2-student.png');

        // ---- 次の時間へ ----
        await week2.click('classroom-board-next-today');
        await week2.see('classroom-today-post-posted');
        now = await t.saved();
        t.check('A7 次の時間が今日の課題になり、配信もされる', now.today === c2 && isToday(now.rows[1]) && !!now.rows[1].googleClassroomCourseWorkId);
        await teacherAgrees(t, week2, t.group.groupId, c2, '入力と出力');
        // 前の課題のアドレスから: 先週入った生徒と、はじめて入る生徒の両方。
        await first.open();
        await first.see('classroom-stream-today-name');
        t.check('A7 A8 先週入った生徒が前の課題のアドレスから入っても、いちばん上に今日の課題が出る', (await first.text('classroom-stream-today-name')) === '入力と出力');
        const third = await openStudent(t, c1);
        await third.seat(3);
        await third.see('classroom-stream-today-name');
        const top = await third.page.evaluate(() => {
            const y = (id) => document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect().top;
            return { today: y('classroom-stream-today'), previous: y('classroom-stream-previous') ?? null, list: y('classroom-open-class-assignments') };
        });
        t.check('A8 はじめて入る生徒も、前の課題のアドレスから今日の課題がいちばん上に出る', (await third.text('classroom-stream-today-name')) === '入力と出力' && top.today < Math.min(top.previous ?? Infinity, top.list), JSON.stringify(top));
        await third.shot('week3-old-address.png');
        await third.click('classroom-stream-today-start');
        await third.gone('classroom-stream-today-start');
        await third.see('classroom-start-main');
        t.check('A8 ［はじめる］で今日の課題に入り、作り始められる', await third.start());
        const moved = await project(week2, { until: filledIs(3) });
        t.check('A10 今日の課題に入った番号だけが埋まる', filledIs(3)(moved) && /参加 1 ?\/ ?30/.test(moved.joined), JSON.stringify(moved));

        // ---- 単元の最後 ----
        await decideDaysAgo(c2, 7);
        const last = await t.openTab();
        await last.see('classroom-board-next-end');
        t.check('A6 単元の最後だと分かり、次の標準課題を選べる', (await last.has('classroom-board-next-choose')) && !(await last.has('classroom-board-next-today')));
        await last.shot('unit-end.png');
    },
    // 未配信（赤い文字）のまま授業が始まっても、生徒は入って進められる。同じ番号が 2 回入る。
    unposted: async (t) => {
        await t.click('classroom-board-suggest-today');
        await t.see('classroom-today-post-message');
        t.check('A15 配信できなければ、赤い文字と、すぐ下のボタンが出る', (await t.has('classroom-today-post-unposted')) && (await t.page.isEnabled(tid('classroom-today-post-submit'))));
        const first = await openStudent(t, t.ids[0]);
        await first.seat(5);
        await first.see('classroom-start-main');
        t.check('A9 未配信でも、入った生徒は進められる', await first.start());
        t.check('A10 入った番号が埋まる', filledIs(5)(await project(t, { until: filledIs(5) })));
        const twice = await openStudent(t, t.ids[0]);
        await twice.seat(5);
        await twice.see('classroom-seat-waiting');
        const seen = await project(t);
        t.check('A10 同じ番号が 2 回入っても、1 人に数え、ほかの番号は空いたまま', filledIs(5)(seen) && /参加 1 ?\/ ?30/.test(seen.joined) && seen.empty === 29, JSON.stringify(seen));
        await first.click('classroom-menu-button');
        await first.see('classroom-phase-student-status');
        t.check('A9 先に入った生徒は、追い出されずに続けられる', (await first.text('classroom-modal')).includes('出席番号05'));
        await twice.click('classroom-seat-waiting-stop');
        await twice.see('classroom-seat-grid');
    },
    // 配信の失敗を、1 つのクラスで続けて。どれも、すぐ下のボタンから直せる。
    failures: async (t) => {
        const decide = async (on, id) => {
            await on.click('classroom-board-tab-classwork');
            await on.click(`classroom-board-pin-${id}`);
            await on.click('classroom-board-pin-confirm-ok');
        };
        for (const [i, scenario] of ['nopost', 'notteacher', 'expired'].entries()) {
            await t.google.set(scenario);
            const on = await t.openTab();
            await decide(on, t.ids[i]);
            await on.see('classroom-today-post-message');
            const now = await t.saved();
            t.check(
                `A15 ${scenario}: 今日の課題にはなり、未配信だと赤い文字と理由で分かる`,
                now.today === t.ids[i] && !now.rows[i].googleClassroomCourseWorkId && (await on.has('classroom-today-post-unposted')) && !(await on.has('classroom-today-post-open')),
            );
            await on.page.close();
            await t.google.set('ok');
            const retry = await t.openTab();
            t.check(`A15 ${scenario}: 開き直しても、赤い文字のまま`, await retry.has('classroom-today-post-unposted'));
            await retry.click('classroom-today-post-submit');
            await retry.see('classroom-today-post-posted');
            t.check(`A15 ${scenario}: 直ると、すぐ下のボタンで配信できる`, !!(await t.saved()).rows[i].googleClassroomCourseWorkId);
            await retry.page.close();
        }
        // 通信が切れる（サーバーに届く前）→ Google の返事だけが失われる。
        const id = t.ids[3];
        await t.google.set('lostpost');
        const on = await t.openTab();
        const abort = (route) => route.abort();
        await on.page.route(POST, abort);
        await decide(on, id);
        await on.see('classroom-today-post-message');
        t.check('A15 通信が切れたと分かる', (await on.text('classroom-today-post-message')).includes('通信が切れたようです'));
        await on.page.unroute(POST, abort);
        await on.click('classroom-today-post-submit');
        await on.see('classroom-today-post-posted');
        t.check('lostpost: 返事だけが失われても、配信できたと分かる', !!(await t.saved()).rows[3].googleClassroomCourseWorkId && (await on.has('classroom-today-post-open')));
    },
};

await runScenes(SCENES, { weeks: { count: 2 }, unposted: { count: 1, scenario: 'nopost' }, failures: { count: 4 } });
