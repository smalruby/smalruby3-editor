// 前の時間の提出が、生徒の気づかないまま別の作品・空の作品に置きかわらないこと（#6019・docs/classroom/screens/student-submit.md）を、
// stg の API で通しで確かめる。授業 PC（1300×600）とスマホの横（667×320）。1 分ほど。人間のログインは要らない。
//   node on-preview.mjs --pr <PR> verify-classroom-submit-guard-e2e.mjs
//   ONLY=week …        名前が合う場面だけ（week / phone / device / seat）
//   DOCS_SHOTS=1 …     docs/classroom/screenshots の画像（0426〜0428）も撮る
// 前提: .env に DEV_BYPASS_TOKEN（ログに出さない）。作ったクラスと課題は最後に片づける。
import { api, BASE, browser, joinAsStudent, runScenes, tid } from './classroom-lesson-kit.mjs';
import { fileURLToPath } from 'node:url';
import { makeWork } from './student-work.mjs';

const PC = { width: 1300, height: 600 };
const PHONE = { width: 667, height: 320 };
const DOCS = fileURLToPath(new URL('../../docs/classroom/screenshots/', import.meta.url));
const LAST = '第 5 時「送る画面を作ろう」';
const TODAY = '第 6 時「受け取る画面を作ろう」';
const rounds = [{ name: LAST, days: -7 }, { name: TODAY, days: 0 }];

const submissionsOf = async (classroomId) => (await api('GET', `/classrooms/${classroomId}/submissions`)).submissions;

/** 生徒の端末 1 台。`saved` は、ほかの端末のセッション（同じ席の、別の端末）。 */
const openStudent = async (t, { viewport = PC, saved = null } = {}) => {
    const device = await browser.newContext({ viewport, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
    t.context.once('close', () => device.close().catch(() => {}));
    await device.addInitScript((session) => {
        if (window.localStorage.getItem('seeded')) return;
        window.localStorage.setItem('seeded', '1');
        window.localStorage.setItem('smalruby:classHours', 'sun-sat 00:00-24:00');
        window.localStorage.setItem('smalruby:mobileModeNoticeDismissed', 'true');
        if (session) window.localStorage.setItem('smalruby:classroom', session);
    }, saved);
    const page = await device.newPage();
    page.setDefaultTimeout(20000);
    t.opened = [...(t.opened || []), page];
    const at = (id) => page.locator(`${tid(id)}:visible`).first();
    const s = {
        page,
        see: (id) => at(id).waitFor(),
        gone: (id) => page.locator(tid(id)).first().waitFor({ state: 'detached' }),
        click: (id) => at(id).click(),
        has: async (id) => (await page.locator(tid(id)).count()) > 0,
        text: async () => (await at('classroom-phase-submit-confirm').innerText()).replace(/\s+/g, ' '),
        make: (count) => makeWork(page, count),
        blocks: () => page.evaluate(() => window.smalruby.vm.runtime.targets.reduce((n, x) => n + Object.keys(x.blocks._blocks).length, 0)),
        session: () => page.evaluate(() => window.localStorage.getItem('smalruby:classroom')),
        /** 開き直す（次の週に開く）。自動で出る「おかえりなさい」は閉じる。 */
        open: async (code = null) => {
            const ready = code ? null : page.waitForResponse(/continuable-submissions$/).then(() => page.waitForTimeout(1500), () => {});
            await page.goto(`${BASE}?no_beforeunload=1&locale=ja${code ? `&classcode=${code}` : ''}`, { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => window.smalruby?.vm?.editingTarget);
            await ready;
            if (!code && (await s.has('classroom-modal'))) {
                await page.keyboard.press('Escape');
                await s.gone('classroom-modal');
            }
        },
        join: async (classroomId, seat) => {
            await s.open((await api('GET', `/classrooms/${classroomId}`)).joinCode);
            await s.click(`classroom-seat-${seat}`);
            await s.click('classroom-confirm-seat');
            // 今日の課題がほかにあれば、クラスのストリームが出る
            await page.locator(`${tid('classroom-start-main')}, ${tid('classroom-stream-today')}`).first().waitFor();
        },
        /** 参加した画面を閉じて、エディタへ。 */
        begin: async () => {
            await page.locator('[class*="modal_header-item-close"] [class*="close-button"]:visible').first().click();
            await s.gone('classroom-modal');
        },
        /** メニューの［提出する］。`id` の主ボタンが出るまで待つ。 */
        press: async (id) => {
            if (viewport === PHONE) {
                await s.click('mobile-side-rail-menu');
                await page.locator('[data-testid="mobile-drawer"][data-state="open"]').waitFor();
                await page.waitForTimeout(400);
            }
            await s.click('classroom-menu-submit');
            await s.see(id);
            await page.waitForTimeout(600);
        },
        send: async () => {
            await s.click('classroom-submit-confirm');
            await s.see('classroom-phase-submit-done');
        },
        cancel: async () => {
            await s.click('classroom-submit-cancel');
            await s.gone('classroom-modal');
        },
        /** 撮って、主ボタンが画面の中にあり、本文がスクロールしない（スマホは横だけ）ことを見る。 */
        fits: async (what, id, shot, doc = null) => {
            await page.mouse.move(0, 0);
            await t.shotOf(page, `${shot}.png`);
            if (doc && process.env.DOCS_SHOTS) await page.screenshot({ path: `${DOCS}${doc}` });
            const m = await page.evaluate((button) => {
                const body = document.querySelector('[data-testid="classroom-modal"]');
                const r = [...document.querySelectorAll(button)].find((el) => el.getClientRects().length).getBoundingClientRect();
                const se = document.scrollingElement;
                return {
                    top: Math.round(r.top), bottom: Math.round(r.bottom),
                    body: `${body.scrollHeight}/${body.clientHeight}`,
                    still: body.scrollHeight <= body.clientHeight && se.scrollHeight <= se.clientHeight,
                    wide: body.scrollWidth > body.clientWidth,
                };
            }, tid(id));
            const ok = !m.wide && m.top >= 0 && m.bottom <= viewport.height && (viewport === PHONE || m.still);
            t.check(`${what} の主ボタンが見える`, ok, JSON.stringify(m));
            await page.locator(tid('classroom-submit-cancel')).scrollIntoViewIfNeeded();
            await page.waitForTimeout(200);
            const cancel = await page.locator(tid('classroom-submit-cancel')).boundingBox();
            t.check(`${what} の［やめる］まで届く`, cancel.y >= 0 && cancel.y + cancel.height <= viewport.height + 1, JSON.stringify(cancel));
            console.log(`     ${what}: bottom ${m.bottom}/${viewport.height} body ${m.body}`);
        },
    };
    return s;
};

/** 先週の課題に 1 つ出し、先生が今日の課題を決めた状態。 */
const lastWeek = async (t, { viewport = PC, decide = true, seat = 7 } = {}) => {
    const [last, today] = t.ids;
    const s = await openStudent(t, { viewport });
    await s.join(last, seat);
    await s.begin();
    await s.make(3);
    await s.press('classroom-submit-confirm');
    t.check('A4 はじめての提出は、いままでの画面のまま', (await s.text()).includes('作品を提出します'), await s.text());
    await s.send();
    if (decide) await api('POST', `/classrooms/${today}/today-lesson`);
    const [before] = await submissionsOf(last);
    return { s, last, today, before };
};

/** 場面 1・2: 次の週に開き、空のまま・別に作ってから［提出する］。 */
const nextWeek = async (t, viewport, name, docs = []) => {
    const { s, last, today, before } = await lastWeek(t, { viewport });
    const kept = async () => (await submissionsOf(last)).every((x) => x.submissionId === before.submissionId && x.submittedAt === before.submittedAt);

    await s.open();
    await s.press('classroom-submit-open-submitted');
    t.check('A3 空の作品は出せない', (await s.text()).includes('まだ作っていません') && !(await s.has('classroom-submit-confirm')));
    await s.fits(`${name} A3`, 'classroom-submit-open-submitted', `${name}-empty`, docs[2]);
    await s.click('classroom-submit-open-submitted');
    await s.gone('classroom-modal');
    t.check('A3 前に出した作品が開く', (await s.blocks()) === 3, await s.blocks());
    await s.make();
    await s.press('classroom-submit-confirm');
    t.check('A4 開いて直したものは、いままでの画面のまま', (await s.text()).includes('もう一度提出します'), await s.text());
    await s.cancel();

    await s.open();
    await s.make(2);
    await s.page.evaluate(() => window.smalruby.vm.editingTarget.setXY(120, 80)); // 前の作品と、絵で見分けられるように
    await s.press('classroom-submit-to-today');
    const text = await s.text();
    t.check('A1 今日の課題と、いま開いている課題が分かる', text.includes(`今日の課題は、『${TODAY}』です`) && text.includes(`前の時間の課題『${LAST}』`), text);
    await s.fits(`${name} A1`, 'classroom-submit-to-today', `${name}-today`, docs[0]);
    await s.click('classroom-submit-to-open');
    await s.see('classroom-submit-before');
    await s.page.waitForFunction((id) => document.querySelector(id).naturalWidth > 0, tid('classroom-submit-before'));
    t.check('A2 置きかわる前に確かめる', (await s.text()).includes('前に出した作品と、置きかわります'));
    await s.fits(`${name} A2`, 'classroom-submit-confirm', `${name}-replace`, docs[1]);
    await s.cancel();

    await s.press('classroom-submit-to-today');
    await s.click('classroom-submit-to-today');
    await s.see('classroom-submit-confirm');
    t.check('D3 移る確かめを重ねずに、いつもの提出の画面', (await s.text()).includes('作品を提出します'), await s.text());
    await s.fits(`${name} 今日の課題の提出`, 'classroom-submit-confirm', `${name}-moved`);
    await s.send();
    t.check('A1 今日の課題に届く', (await submissionsOf(today)).length === 1);
    t.check('A1 先週の提出は、そのまま残る', await kept());
};

/** 途中で止まったら、生徒の画面も撮っておく。 */
const withShots = (scenes) =>
    Object.fromEntries(
        Object.entries(scenes).map(([name, scene]) => [
            name,
            (t) =>
                scene(t).catch(async (error) => {
                    for (const [i, page] of (t.opened || []).entries()) await t.shotOf(page, `fail-${name}-${i + 1}.png`).catch(() => {});
                    throw error;
                }),
        ]),
    );

await runScenes(
    withShots({
        week: (t) => nextWeek(t, PC, 'pc', ['0426-student-submit-today.png', '0427-student-submit-replace.png', '0428-student-submit-empty.png']),
        phone: (t) => nextWeek(t, PHONE, 'phone'),
        /** 別の Chromebook で作った作品（同じ席）。先生が今日の課題を決めていず、授業日も未定。 */
        device: async (t) => {
            const { s, last } = await lastWeek(t, { decide: false });
            const other = await openStudent(t, { saved: await s.session() });
            await other.open();
            await other.make(1);
            await other.press('classroom-submit-confirm');
            t.check('A2 今日の課題が分からなければ、置きかわる確かめ', (await other.text()).includes('前に出した作品と、置きかわります'), await other.text());
            await other.send();
            const now = await submissionsOf(last);
            t.check('A2 確かめてから出せば、置きかわる', now.length >= 1);
            // ほかの端末で出し直したあとの、もとの端末の作品も、別の作品として確かめる
            await s.click('classroom-submit-done-continue');
            await s.gone('classroom-modal');
            await s.press('classroom-submit-confirm');
            t.check('A2 ほかの端末が出したあとの、もとの端末', (await s.text()).includes('前に出した作品と、置きかわります'), await s.text());
            await s.cancel();
            // 課題を移ったあと: 持ってきた作品を、まだ出していない課題に出すのは、はじめての提出
            await s.click('classroom-menu-button');
            await s.click('classroom-open-class-assignments');
            await s.page.locator(tid('classroom-phase-class-assignments')).or(s.page.locator(tid('class-assignments-reflection'))).first().waitFor();
            await s.page.getByText('これからの課題').first().click().catch(() => {});
            await s.page.getByText(TODAY).first().click();
            await s.page.locator(`${tid('class-assignment-switch-without-submit')}, ${tid('classroom-start-main')}`).first().waitFor();
            if (await s.has('class-assignment-switch-without-submit')) await s.click('class-assignment-switch-without-submit');
            await s.see('classroom-start-main');
            await s.begin();
            await s.press('classroom-submit-confirm');
            t.check('A4 移ったあとの、はじめての提出', (await s.text()).includes('作品を提出します'), await s.text());
        },
        /** 今日の課題の席が使われている。 */
        seat: async (t) => {
            const { s, today } = await lastWeek(t, { seat: 8 });
            await joinAsStudent(today, 8);
            await s.open();
            await s.make(2);
            await s.press('classroom-submit-to-today');
            await s.click('classroom-submit-to-today');
            await s.see('class-assignments-kick-pending');
            await t.shotOf(s.page, 'seat-waiting.png');
            t.check('D3 席が使われていれば、いつもの待つ画面', !(await s.has('class-assignment-switch-without-submit')));
            await api('DELETE', `/classrooms/${today}/members/seat-08`);
            await s.see('classroom-submit-confirm');
            t.check('D3 席が空くと、確かめを重ねずに提出の画面', (await s.text()).includes('作品を提出します'), await s.text());
            await s.send();
            t.check('D3 今日の課題に届く', (await submissionsOf(today)).length === 1);
        },
    }),
    {
        week: { rounds }, phone: { rounds }, seat: { rounds },
        device: { rounds: [{ name: LAST, days: -7, undecided: true }, { name: TODAY, days: -6, undecided: true }] },
    },
);
