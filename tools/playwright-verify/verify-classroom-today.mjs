// 今日の課題を 1 回で決めて Google Classroom に配信する流れと、続きの週（EPIC #5480 の A1〜A3・A6・A7・A14・A15・#5488・#5489）を、本物の画面と stg の API で確かめる。
// Google だけがモック（google-classroom-mock.mjs・人間のログインは要らない）。クラスと課題は API で作り、最後に片づける。
//   BASE=https://preview.smalruby.app/<slug>/ node verify-classroom-today.mjs   # 全部で 3 分ほど。省くと dev server
//   ONLY=ok,cut node verify-classroom-today.mjs                                 # 名前が合う場面だけ
//   DOCS_SHOTS=1 node verify-classroom-today.mjs                                # + docs/classroom/screenshots の画像
//   WAIT_MS=90000 node verify-classroom-today.mjs                               # 画面を待つ長さ（既定 45000）。開くのが遅い dev server で使う
// 前提: .env に DEV_BYPASS_TOKEN（ログに出さない）。
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { installGoogleClassroomMock } from './google-classroom-mock.mjs';

const envText = readFileSync(new URL('../../.env', import.meta.url), 'utf8');
const DEV_TOKEN = ((envText.match(/^DEV_BYPASS_TOKEN=(.+)$/m) || [])[1] || '').trim().replace(/^"|"$/g, '');
if (!DEV_TOKEN) throw new Error('.env に DEV_BYPASS_TOKEN が要る');
const BASE = (process.env.BASE || 'http://localhost:8601/').replace(/\/?$/, '/');
const API = (process.env.API || 'https://stg.classroom.api.smalruby.app').replace(/\/$/, '');
const TMP_SHOTS = fileURLToPath(new URL('../../tmp/verify-classroom-today/', import.meta.url));
const DOCS = fileURLToPath(new URL('../../docs/classroom/screenshots/', import.meta.url));
mkdirSync(TMP_SHOTS, { recursive: true });
const tid = (id) => `[data-testid="${id}"]`;
const WAIT = Number(process.env.WAIT_MS || 45000);
const DAY = 24 * 60 * 60 * 1000;
const POST = /\/google-assignment$/;
let failed = 0;
// 失敗の文には、送ったヘッダー（ログインの値）が入ることがある。値を伏せてから出す。
const hide = (error) => String((error && error.message) || error).split(DEV_TOKEN).join('***').split('\n')[0];
process.on('unhandledRejection', (error) => {
    console.log(`FAIL ${hide(error)}`);
    process.exit(1);
});

const api = async (method, path, body) => {
    const headers = { Authorization: `Bearer ${DEV_TOKEN}`, 'Content-Type': 'application/json' };
    const response = await fetch(`${API}${path}`, { method, headers, body: body && JSON.stringify(body) });
    if (!response.ok) throw new Error(`${method} ${path.split('/')[1]} ${response.status}`);
    return response.status === 204 ? null : response.json();
};

const browser = await chromium.launch({
    headless: process.env.HEADLESS !== 'false',
    ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost' } } : {}),
});

/** 先生 1 人とクラス 1 つ。クラスのストリームまで進めて返す。 */
const openTeacher = async (name, { scenario = 'ok', linked = true, count = 3, linkedByMe = true, locale = 'ja' } = {}) => {
    const context = await browser.newContext({ viewport: { width: 1300, height: 600 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
    const google = await installGoogleClassroomMock(context, { credential: DEV_TOKEN, scenario, onlyMyClasses: true });
    const group = await api('POST', '/classroom-groups', {
        name: '技術2026',
        year: 2026,
        section: `今日-${name}`,
        studentCount: 30,
        ...(linked ? { googleClassroomCourseId: 'mock-3' } : {}),
    });
    google.created.groups.add(group.groupId);
    const ids = [];
    for (let i = 0; i < count; i++) {
        const made = await api('POST', '/classrooms', {
            className: '技術2026',
            assignmentName: ['はじめてのチャット', '入力と出力', 'メッセージを送ろう'][i],
            groupId: group.groupId,
            topic: '双方向性のあるコンテンツ',
            sortDate: new Date(Date.now() - DAY + i * 1000).toISOString(),
            lessonDateUndecided: true,
            standardSource: { id: ['chat-intro', 'chat-input-output', 'chat-message'][i], version: '1.0.0' },
        });
        ids.push(made.classroomId);
        google.created.classrooms.add(made.classroomId);
    }
    // 共同の先生: つないだのはほかの先生、とサーバーが答える。
    if (!linkedByMe) {
        await context.route(/\/classroom-groups$/, async (route) => {
            if (route.request().method() !== 'GET') return route.fallback();
            const response = await route.fetch().catch(() => null);
            if (!response || !response.ok()) return route.abort();
            const { groups } = await response.json();
            const mine = groups.filter((g) => google.created.groups.has(g.groupId));
            return route.fulfill({
                response,
                json: { groups: mine.map((g) => ({ ...g, googleClassroomLinkedByMe: false, googleClassroomLinkedByEmail: 'yamada@example.com' })) },
            });
        });
    }
    const check = (what, ok, note = '') => {
        if (!ok) failed++;
        console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${what}${ok || note === '' ? '' : ` — ${String(note).slice(0, 300)}`}`);
    };
    /** 1 つのタブでログインし、クラスを開く。 */
    const openTab = async ({ days = 0 } = {}) => {
        const page = await context.newPage();
        page.setDefaultTimeout(WAIT);
        if (days) await page.clock.setFixedTime(new Date(Date.now() + days * DAY));
        // stg の課題は 7 日で保存期限が切れる。赤い警告が重ならず、翌週の画面でも切れないように、期限だけを先に延ばして見せる。
        await page.route(/\/classrooms(\/[^/?]+)?(\?.*)?$/, async (route) => {
            if (route.request().method() !== 'GET') return route.fallback();
            const response = await route.fetch().catch(() => null);
            if (!response) return route.abort();
            if (!response.ok()) return route.fulfill({ response });
            const expiresAt = new Date(Date.now() + 300 * DAY).toISOString();
            const body = await response.json();
            const json = body.classrooms
                ? { ...body, classrooms: body.classrooms.filter((c) => google.created.classrooms.has(c.classroomId)).map((c) => ({ ...c, expiresAt })) }
                : { ...body, expiresAt };
            return route.fulfill({ response, json });
        });
        await page.goto(`${BASE}?no_beforeunload=1&locale=${locale}`, { waitUntil: 'domcontentloaded' });
        for (const id of ['settings-menu', 'settings-classroom-management', 'google-mock-signin']) await page.click(tid(id));
        await page.click(tid(`classroom-class-open-${group.groupId}`));
        await page.waitForSelector(tid('classroom-board-current-title'));
        await page.waitForSelector(tid('classroom-board-current-loading'), { state: 'detached' });
        const on = {
            page,
            click: (id) => page.click(tid(id)),
            see: (id) => page.waitForSelector(tid(id)),
            has: (id) => page.locator(tid(id)).count().then((n) => n > 0),
            text: async (id) => (await page.locator(tid(id)).first().innerText()).replace(/\s+/g, ' '),
            shot: async (file) => {
                await page.mouse.move(0, 599);
                await page.waitForTimeout(500); // 開く動きが終わってから撮る
                await page.screenshot({ path: `${process.env.DOCS_SHOTS && /^\d{4}-/.test(file) ? DOCS : TMP_SHOTS}${file}` });
            },
            /** ボタンが 600px の中にあり、一覧の枠のほかはスクロールしないか（R6）。 */
            fits: (id) =>
                page.evaluate((selector) => {
                    const button = document.querySelector(selector);
                    const scrolling = [];
                    for (let el = button.parentElement; el; el = el.parentElement) {
                        if (el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== 'visible') scrolling.push(el.className);
                    }
                    const bottom = Math.round(button.getBoundingClientRect().bottom);
                    return { ok: bottom <= 600 && scrolling.length === 0, bottom, scrolling };
                }, tid(id)),
        };
        return on;
    };
    const saved = async () => {
        const [{ groups }, ...rows] = await Promise.all([api('GET', '/classroom-groups'), ...ids.map((id) => api('GET', `/classrooms/${id}`))]);
        return { today: groups.find((g) => g.groupId === group.groupId).todayAssignmentId || null, rows };
    };
    // 画面を開けなかったとき（dev server の宛先が違うなど）も、作ったものを残さない。
    const first = await openTab().catch(async (error) => {
        await cleanup({ google, group }).catch(() => {});
        await context.close();
        throw error;
    });
    return { ...first, check, context, google, group, ids, openTab, saved };
};
/** 生徒として参加し、生徒の画面が読む「今日の課題」を返す関数を返す。 */
const joinAsStudent = async (classroomId, seatNumber) => {
    const { joinCode } = await api('GET', `/classrooms/${classroomId}`);
    const ask = async (method, path, body, token) => {
        const headers = { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
        const response = await fetch(`${API}${path}`, { method, headers, body: body && JSON.stringify(body) });
        if (!response.ok) throw new Error(`student ${method} ${response.status}`);
        return response.json();
    };
    const { sessionToken } = await ask('POST', '/classrooms/join', { joinCode, seatNumber });
    return {
        today: async () => (await ask('GET', `/classrooms/${classroomId}/class-assignments`, null, sessionToken)).todayAssignmentId,
        stays: () => ask('POST', '/classrooms/verify-session', null, sessionToken).then(() => true, () => false),
    };
};
/** その課題を今日の課題に決めてから、授業日を `days` 日前にする（続きの週）。 */
const decideDaysAgo = async (classroomId, days) => {
    await api('POST', `/classrooms/${classroomId}/today-lesson`);
    await api('PATCH', `/classrooms/${classroomId}`, { sortDate: new Date(Date.now() - days * DAY).toISOString() });
};
const isToday = (row) => !row.lessonDateUndecided && Math.abs(Date.now() - Date.parse(row.sortDate)) < 1.5 * DAY;

const SCENES = {
    // A1・A2・A3・A14: 提案 → 1 回で配信まで → まちがえたら 📌 で決め直す → 翌週。
    ok: async (t) => {
        t.check('A1 単元のいちばん前の時間が提案される', (await t.text('classroom-board-suggest-name')) === 'はじめてのチャット');
        const fit = await t.fits('classroom-board-suggest-today');
        t.check(`A1 ボタンが 1300×600 に収まる（下端 ${fit.bottom}px）`, fit.ok, JSON.stringify(fit));
        await t.shot('0396-board-stream-suggested.png');
        await t.click('classroom-board-suggest-today');
        await t.see('classroom-today-post-posted');
        t.check('A14 ストリームでは確かめない', !(await t.has('classroom-board-pin-confirm')));
        const href = await t.page.getAttribute(tid('classroom-today-post-open'), 'href');
        t.check('A3 Classroom を開くリンク', /^https:\/\/classroom\.google\.com\//.test(href), href);
        await t.shot('0397-board-stream-posted.png');
        let now = await t.saved();
        t.check('A2 サーバーでも、今日の課題・授業日・配信がそろう', now.today === t.ids[0] && isToday(now.rows[0]) && !!now.rows[0].googleClassroomCourseWorkId);
        await t.click('classroom-board-tab-classwork');
        await t.click(`classroom-board-pin-${t.ids[1]}`);
        await t.see('classroom-board-pin-confirm');
        await t.shot('0398-board-pin-confirm.png');
        await t.click('classroom-board-pin-confirm-cancel');
        t.check('A14 やめると何も変わらない', (await t.saved()).today === t.ids[0]);
        await t.click(`classroom-board-pin-${t.ids[1]}`);
        await t.click('classroom-board-pin-confirm-ok');
        await t.see('classroom-today-post-posted');
        now = await t.saved();
        t.check('A14 📌 からでも同じ結果', now.today === t.ids[1] && isToday(now.rows[1]) && !!now.rows[1].googleClassroomCourseWorkId);
        t.check('まちがえた課題の授業日が元に戻る（サーバー）', now.rows[0].lessonDateUndecided === true);
        t.check('まちがえた課題の授業日が元に戻る（画面）', await t.has(`classroom-board-row-date-undecided-${t.ids[0]}`));
        await t.page.close();
        const week = await t.openTab({ days: 7 });
        await week.shot('week.png');
        t.check('翌週は前回の印だけ。配信の知らせは出さない', (await week.has('classroom-board-current-previous')) && !(await week.has('classroom-today-post')));
    },
    // A15: 失敗 → 赤いまま → 直ると配信できる。
    ...Object.fromEntries(
        ['nopost', 'expired', 'notteacher'].map((scenario) => [
            scenario,
            async (t) => {
                await t.click('classroom-board-suggest-today');
                await t.see('classroom-today-post-unposted');
                await t.see('classroom-today-post-message');
                t.check('A15 赤い文字と理由・リンクは無い', !(await t.has('classroom-today-post-open')));
                t.check('今日の課題にはなっている', (await t.saved()).today === t.ids[0]);
                const fit = await t.fits('classroom-today-post-submit');
                t.check(`A15 配信のボタンが 1300×600 に収まる（下端 ${fit.bottom}px）`, fit.ok, JSON.stringify(fit));
                await t.shot(scenario === 'nopost' ? '0399-board-stream-unposted.png' : `${scenario}.png`);
                await t.click('classroom-today-post-submit');
                await t.see('classroom-today-post-message');
                t.check('A15 続けて失敗しても赤いまま', await t.has('classroom-today-post-unposted'));
                await t.google.set('ok');
                // 許可が切れた・足りないときは、押すと許可を求め直す。先生でないときの許可は有効なままなので、開き直す。
                const on = scenario === 'notteacher' ? await t.openTab() : t;
                await on.click('classroom-today-post-submit');
                await on.see('classroom-today-post-posted');
                t.check('直ると、すぐ下のボタンで配信できる', !!(await t.saved()).rows[0].googleClassroomCourseWorkId);
            },
        ]),
    ),
    // 返事だけが失われる: Google → サーバー。
    lostpost: async (t) => {
        await t.click('classroom-board-suggest-today');
        await t.see('classroom-today-post-posted');
        t.check('一覧で見つけて、配信できたと出す', !!(await t.saved()).rows[0].googleClassroomCourseWorkId);
    },
    // 通信が切れる: 画面 → サーバー。届く前と、届いてから返事だけ。
    cut: async (t) => {
        const abort = (route) => route.abort();
        await t.page.route(POST, abort);
        await t.click('classroom-board-suggest-today');
        await t.see('classroom-today-post-message');
        t.check('A15 届かなければ「通信が切れたようです」', (await t.text('classroom-today-post-message')).includes('通信が切れたようです'));
        await t.page.unroute(POST, abort);
        let sent = 0;
        await t.page.route(POST, async (route) => {
            sent++;
            await route.fetch().catch(() => null);
            return route.abort();
        });
        await t.click('classroom-today-post-submit');
        await t.see('classroom-today-post-posted');
        t.check('届いていれば、もう 1 回送らずに配信できたと分かる', sent === 1, sent);
        await t.page.unrouteAll({ behavior: 'wait' });
    },
    // 確かめることもできない → ［確かめる］。
    unknown: async (t) => {
        await t.page.route(POST, async (route) => {
            await route.fetch().catch(() => null);
            return route.abort();
        });
        const detail = new RegExp(`/classrooms/${t.ids[0]}$`);
        await t.page.route(detail, (route) => route.abort());
        await t.click('classroom-board-suggest-today');
        await t.see('classroom-today-post-check');
        t.check('できたか分からないあいだは、赤い文字を出さない', !(await t.has('classroom-today-post-unposted')));
        await t.shot('0400-board-stream-post-unknown.png');
        await t.page.unroute(POST);
        await t.page.unroute(detail);
        await t.click('classroom-today-post-check');
        await t.see('classroom-today-post-posted');
        t.check('［確かめる］で、配信できていたと分かる', true);
    },
    // 今日の課題の保存に失敗: 配信もしない・授業日も変えない。
    save: async (t) => {
        let posts = 0;
        t.page.on('request', (r) => (posts += r.method() === 'POST' && POST.test(r.url()) ? 1 : 0));
        await t.page.route(/\/today-lesson$/, (route) => route.abort());
        await t.click('classroom-board-suggest-today');
        await t.see('classroom-error');
        const now = await t.saved();
        t.check('保存に失敗したら、配信も授業日の変更もしない', posts === 0 && now.today === null && now.rows[0].lessonDateUndecided === true);
        t.check('提案のカードのまま', await t.has('classroom-board-suggest-today'));
    },
    // 2 つのタブ: 古いタブの赤い文字から配信しない。同じ課題を同時に決めても 1 つ。
    tabs: async (t) => {
        const other = await t.openTab();
        const answers = [];
        for (const { page } of [t, other]) {
            page.on('response', async (r) => {
                if (POST.test(r.url()) && r.request().method() === 'POST' && r.ok()) answers.push((await r.json()).courseWorkId);
            });
        }
        await Promise.all([t.click('classroom-board-suggest-today'), other.click('classroom-board-suggest-today')]);
        await Promise.all([t.see('classroom-today-post-posted'), other.see('classroom-today-post-posted')]);
        t.check('同じ課題を同時に決めても、配信は 1 つ', new Set(answers).size === 1, answers.length);
        await t.google.set('nopost');
        // 許可を取り直させるため、開き直す。
        const [one, two] = [await t.openTab(), await t.openTab()];
        for (const [on, id] of [[one, t.ids[1]]]) {
            await on.click('classroom-board-tab-classwork');
            await on.click(`classroom-board-pin-${id}`);
            await on.click('classroom-board-pin-confirm-ok');
            await on.see('classroom-today-post-message');
            await on.click('classroom-board-tab-stream');
        }
        await two.click('classroom-board-tab-classwork');
        await two.click(`classroom-board-pin-${t.ids[2]}`);
        await two.click('classroom-board-pin-confirm-ok');
        await two.see('classroom-today-post-message');
        await t.google.set('ok');
        await one.click('classroom-today-post-submit');
        await one.see('classroom-today-post-stale');
        t.check('古いタブは、いまの今日の課題に替わる', (await one.text('classroom-board-current-name')) === 'メッセージを送ろう');
        await one.shot('stale.png');
        const now = await t.saved();
        t.check('古いタブから、替わる前の課題を配信しない・今日の課題も戻らない', now.today === t.ids[2] && !now.rows[1].googleClassroomCourseWorkId);
    },
    // つないでいないクラス: Classroom の言葉を出さない。
    unlinked: async (t) => {
        t.check('ボタンに「配信」と書かない', (await t.text('classroom-board-suggest-today')) === '今日の課題にする');
        await t.click('classroom-board-suggest-today');
        await t.see('classroom-today-post-decided');
        const card = await t.text('classroom-board-current');
        t.check('「今日の課題にしました」だけを出す', card.includes('今日の課題にしました') && !card.includes('Classroom'), card);
    },
    // コースの先生と確かめられない共同の先生。
    coteacher: async (t) => {
        await t.click('classroom-board-suggest-today');
        await t.see('classroom-today-post-blocked');
        t.check('今日の課題には決められる', (await t.saved()).today === t.ids[0]);
        t.check('配信のボタンは押せない・だれに頼むかが分かる', (await t.page.isDisabled(tid('classroom-today-post-submit'))) && (await t.text('classroom-today-post-blocked')).includes('yamada@example.com'));
        await t.shot('0401-board-stream-post-blocked.png');
        await t.click('classroom-today-post-verify');
        await t.page.waitForSelector(`${tid('classroom-today-post-submit')}:enabled`).catch(() => {});
        t.check('自分も先生だと確かめると、押せる', await t.page.isEnabled(tid('classroom-today-post-submit')));
    },
    // 課題の画面から。
    detail: async (t) => {
        await t.click('classroom-board-suggest-name');
        await t.see('classroom-detail-make-today');
        t.check('［今日にする］と日付の欄は残る', (await t.has('classroom-detail-lesson-date-today')) && (await t.has('classroom-detail-lesson-date-input')));
        const fit = await t.fits('classroom-detail-make-today');
        t.check(`ボタンが 1300×600 に収まる（下端 ${fit.bottom}px）`, fit.bottom <= 600, JSON.stringify(fit));
        await t.shot('0278-detail-lesson-date-undecided.png');
        await t.click('classroom-detail-make-today');
        await t.see('classroom-today-post-posted');
        await t.shot('detail-posted.png');
        const now = await t.saved();
        t.check('A14 課題の画面からでも同じ結果', now.today === t.ids[0] && isToday(now.rows[0]) && !!now.rows[0].googleClassroomCourseWorkId);
        t.check('参加コードの横のボタンが［で開く］に替わる', await t.has('classroom-view-assignment'));
    },
    // English と、スマホ（横）。
    english: async (t) => {
        t.check('English のボタン', (await t.text('classroom-board-suggest-today')) === "Make it today's assignment and post it");
        await t.click('classroom-board-suggest-today');
        await t.see('classroom-today-post-message');
        const card = await t.page.locator(tid('classroom-today-post')).innerText();
        t.check('English に日本語が混ざらない', !/[ぁ-んァ-ン一-龠]/.test(card), card);
        await t.page.setViewportSize({ width: 844, height: 390 });
        const wide = await t.page.evaluate((selector) => {
            const box = document.querySelector(selector);
            return [...box.querySelectorAll('*')].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1).length;
        }, tid('classroom-board-current'));
        t.check('スマホ（横）でも、カードが横にはみ出さない', wide === 0, wide);
        await t.shot('english-phone.png');
    },
    // A6・A7: 続きの週。4 日では出ず、5 日で次の時間を提案し、1 回で先生も生徒も次の課題に替わる。
    next: async (t) => {
        await t.click('classroom-board-suggest-today');
        await t.see('classroom-today-post-posted');
        await decideDaysAgo(t.ids[0], 4);
        const student = await joinAsStudent(t.ids[0], 7);
        const early = await t.openTab();
        t.check('A6 4 日では提案しない', !(await early.has('classroom-board-next')) && (await early.has('classroom-board-current-previous')));
        await early.page.close();
        await decideDaysAgo(t.ids[0], 5);
        const on = await t.openTab();
        await on.page.waitForFunction((selector) => /第/.test(document.querySelector(selector)?.textContent || ''), tid('classroom-board-next'));
        const line = await on.text('classroom-board-next');
        t.check('A6 ちょうど 5 日で、次の時間が出る', line.includes('次の時間: 入力と出力（第 2 時）'), line);
        t.check('A6 続きをするなら、そのまま映せる', await on.page.isEnabled(tid('classroom-board-current-fullscreen')));
        const fit = await on.fits('classroom-board-next-today');
        t.check(`A6 ボタンが 1300×600 に収まる（下端 ${fit.bottom}px）`, fit.ok, JSON.stringify(fit));
        await on.shot('0402-board-stream-next-lesson.png');
        t.check('生徒の今日の課題は、先週の課題のまま', (await student.today()) === t.ids[0]);
        await on.click('classroom-board-next-today');
        await on.see('classroom-today-post-posted');
        t.check('A7 ストリームが次の課題に替わり、提案は消える', (await on.text('classroom-board-current-name')) === '入力と出力' && !(await on.has('classroom-board-next')));
        const now = await t.saved();
        t.check('A7 サーバーでも、今日の課題・授業日・配信がそろう', now.today === t.ids[1] && isToday(now.rows[1]) && !!now.rows[1].googleClassroomCourseWorkId);
        t.check('A7 前の課題の授業日は変わらない', !isToday(now.rows[0]) && !now.rows[0].lessonDateUndecided);
        t.check('A7 生徒の今日の課題も替わり、入っている生徒は追い出されない', (await student.today()) === t.ids[1] && (await student.stays()));
        await on.click('classroom-board-tab-classwork');
        t.check('A7 授業の一覧の印も移る', (await on.has(`classroom-board-current-mark-${t.ids[1]}`)) && !(await on.has(`classroom-board-current-mark-${t.ids[0]}`)));
        await on.click(`classroom-board-pin-${t.ids[0]}`);
        await on.click('classroom-board-pin-confirm-ok');
        await on.see(`classroom-board-current-mark-${t.ids[0]}`);
        t.check('A7 前の課題へ戻すと、生徒も戻る', (await student.today()) === t.ids[0]);
    },
    // 続きの週の人数: その日に入った生徒だけ。カードと全画面が同じ。
    weekcount: async (t) => {
        await api('POST', `/classrooms/${t.ids[0]}/today-lesson`);
        await joinAsStudent(t.ids[0], 7);
        await joinAsStudent(t.ids[0], 8);
        const counts = `classroom-board-current-counts-${t.ids[0]}`;
        const seat = (on, n) => on.page.getAttribute(tid(`classroom-projection-seat-${n}`), 'data-seat-color');
        /** カードと全画面の「参加」と、7 番・8 番の席。 */
        const look = async (on) => {
            await on.page.waitForFunction((selector) => /\d/.test(document.querySelector(selector)?.textContent || ''), tid(counts));
            const card = await on.text(counts);
            await on.click('classroom-board-current-fullscreen');
            await on.see('classroom-projection-joined');
            await on.page.waitForTimeout(3000); // 席の読み込み
            const full = await on.text('classroom-projection-joined');
            return { card, full, seats: [await seat(on, 7), await seat(on, 8)].join() };
        };
        const first = await look(await t.openTab());
        t.check('授業の日は、入った 2 人', /参加 2 ?\/ ?30/.test(first.card) && /参加 2 ?\/ ?30/.test(first.full) && first.seats === 'joined,joined', JSON.stringify(first));
        const week = await t.openTab({ days: 7 });
        const zero = await look(week);
        t.check('続きの週は 0 人から', /参加 0 ?\/ ?30/.test(zero.card) && /参加 0 ?\/ ?30/.test(zero.full) && zero.seats === 'empty,empty', JSON.stringify(zero));
        await week.shot('week-projection.png');
        await week.click('classroom-projection-close');
        await week.see('classroom-board-current-title');
        await week.shot('week-count.png');
        // 7 番だけが、続きの週に同じ端末で開く（サーバーは lastActiveAt だけを新しくする）。
        await week.page.route(/\/members$/, async (route) => {
            const response = await route.fetch().catch(() => null);
            if (!response) return route.abort().catch(() => {});
            const body = await response.json();
            const lastActiveAt = new Date(Date.now() + 7 * DAY).toISOString();
            return route.fulfill({ response, json: { ...body, members: body.members.map((m) => (m.memberId === 'seat-07' ? { ...m, lastActiveAt } : m)) } }).catch(() => {});
        });
        await week.click('classroom-board-tab-classwork');
        await week.click('classroom-board-tab-stream');
        await week.page.waitForFunction((selector) => /参加 1/.test(document.querySelector(selector)?.textContent || ''), tid(counts));
        const one = await look(week);
        t.check('同じ端末で開いた生徒だけを数え、ほかの番号は空いたまま', /参加 1 ?\/ ?30/.test(one.full) && one.seats === 'joined,empty', JSON.stringify(one));
        await week.click('classroom-projection-close');
        await week.click('classroom-board-tab-classwork');
        t.check('［授業］の今日の課題の行も同じ人数', /1 ?\/ ?30/.test(await week.text(`classroom-board-row-tag-joined-${t.ids[0]}`)));
    },
    // A6: 単元の最後。
    unitend: async (t) => {
        await t.click('classroom-board-suggest-today');
        await t.see('classroom-today-post-posted');
        await decideDaysAgo(t.ids[0], 7);
        const on = await t.openTab();
        await on.see('classroom-board-next-end');
        t.check('A6 単元の最後だと分かる', (await on.text('classroom-board-next-end')) === 'この単元は、これで最後です。' && !(await on.has('classroom-board-next-today')));
        const fit = await on.fits('classroom-board-next-choose');
        t.check(`A6 選ぶボタンが 1300×600 に収まる（下端 ${fit.bottom}px）`, fit.ok, JSON.stringify(fit));
        await on.shot('0403-board-stream-unit-end.png');
        await on.click('classroom-board-next-choose');
        await on.see('classroom-standard-view');
        t.check('A6 標準課題を選ぶ画面が開く', true);
    },
    // 続きの週の行が、English と、スマホ（横）でも収まる。
    nextenglish: async (t) => {
        await decideDaysAgo(t.ids[0], 7);
        const on = await t.openTab();
        await on.see('classroom-board-next');
        const line = (await on.text('classroom-board-next')).replace('入力と出力', '');
        t.check('English に日本語が混ざらない', !/[ぁ-んァ-ン一-龠]/.test(line), line);
        await on.page.setViewportSize({ width: 844, height: 390 });
        const wide = await on.page.evaluate((selector) => {
            const box = document.querySelector(selector);
            return [...box.querySelectorAll('*')].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1).length;
        }, tid('classroom-board-current'));
        t.check('スマホ（横）でも、カードが横にはみ出さない', wide === 0, wide);
        await on.page.locator(tid('classroom-board-next')).scrollIntoViewIfNeeded();
        await on.shot('next-english-phone.png');
    },
    // 課題が無いクラス。
    empty: async (t) => {
        const fit = await t.fits('classroom-board-current-choose');
        t.check(`A1 選ぶボタンがある（下端 ${fit.bottom}px）`, fit.ok, JSON.stringify(fit));
        await t.shot('0274-board-stream-empty-standard.png');
        await t.click('classroom-board-current-choose');
        await t.see('classroom-standard-view');
        t.check('A1 標準課題を選ぶ画面が開く', true);
    },
    // ログアウト: 確かめの途中なら閉じる。始まった配信は最後まで行い、次の先生の画面には何も出さない。
    logout: async (t) => {
        await t.click('classroom-board-tab-classwork');
        await t.click(`classroom-board-pin-${t.ids[1]}`);
        await t.see('classroom-board-pin-confirm');
        await t.page.evaluate(() => {
            // 確かめの画面がおおっているので、メニューバーなどからのログアウトの代わりに、ボタンを直接押す。
            document.querySelector('[data-testid="classroom-avatar-button"]')?.click();
        });
        await t.page.locator(tid('classroom-teacher-logout')).dispatchEvent('click');
        await t.see('google-mock-signin');
        t.check('確かめの途中でログアウトすると、閉じて何も決めない', !(await t.has('classroom-board-pin-confirm')) && (await t.saved()).today === null);
        const on = await t.openTab();
        await on.page.route(POST, async (route) => {
            await new Promise((resolve) => setTimeout(resolve, 3000));
            return route.continue();
        });
        await on.click('classroom-board-suggest-today');
        await on.see('classroom-today-post-posting');
        t.check('待つあいだは「配信しています…」だけ', !(await on.has('classroom-today-post-submit')));
        await on.shot('posting.png');
        await on.click('classroom-avatar-button');
        await on.click('classroom-teacher-logout');
        await on.see('google-mock-signin');
        const deadline = Date.now() + 20000;
        while (!(await t.saved()).rows[0].googleClassroomCourseWorkId && Date.now() < deadline) await new Promise((r) => setTimeout(r, 1000));
        t.check('始まった配信は、ログアウトしても最後まで行う', !!(await t.saved()).rows[0].googleClassroomCourseWorkId);
        t.check('次の先生の画面には何も出さない', !(await on.has('classroom-error')) && !(await on.has('classroom-today-post')));
    },
};
const OPTIONS = {
    nopost: { scenario: 'nopost' },
    expired: { scenario: 'expired' },
    notteacher: { scenario: 'notteacher' },
    lostpost: { scenario: 'lostpost' },
    unlinked: { linked: false },
    coteacher: { linkedByMe: false },
    english: { scenario: 'nopost', locale: 'en' },
    empty: { count: 0 },
    unitend: { count: 1 },
    nextenglish: { locale: 'en' },
};

const only = (process.env.ONLY || '').split(',').filter(Boolean);
const names = Object.keys(SCENES).filter((name) => only.length === 0 || only.some((word) => name.includes(word)));
/** 作った課題を stg から消し、クラスをアーカイブする（クラスを消す API は無い）。 */
const cleanup = async ({ google, group }) => {
    await Promise.all([...google.created.classrooms].map((id) => api('DELETE', `/classrooms/${id}`)));
    await api('PATCH', `/classroom-groups/${group.groupId}`, { status: 'archived' });
};
const run = async (name) => {
    let t;
    try {
        t = await openTeacher(name, OPTIONS[name]);
        await SCENES[name](t);
    } catch (error) {
        failed++;
        console.log(`FAIL ${name}: ${hide(error)}`);
        if (t) await t.shot(`fail-${name}.png`).catch(() => {});
    } finally {
        if (t) {
            await cleanup(t).catch((error) => console.log(`WARN ${name}: 片づけられない — ${hide(error)}`));
            await t.context.close();
        }
    }
};
// 2 つずつ流す（コンテナのメモリのため、3 つ以上は並べない）。
const queue = [...names];
await Promise.all([0, 1].map(async () => {
    while (queue.length) await run(queue.shift());
}));
await browser.close();
console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
