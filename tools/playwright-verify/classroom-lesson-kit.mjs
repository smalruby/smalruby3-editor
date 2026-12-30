// 授業の開始（EPIC #5480）と振り返り（EPIC #5514）を stg で確かめる道具
// （verify-classroom-today.mjs・verify-classroom-lesson-start.mjs・verify-classroom-reflection-e2e.mjs）の共通の部品。
// 先生のログイン・クラスと課題を作る・生徒の参加・片づけ。単独では動かさない。
import { mkdirSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { installGoogleClassroomMock } from './google-classroom-mock.mjs';

const envText = readFileSync(new URL('../../.env', import.meta.url), 'utf8');
const DEV_TOKEN = ((envText.match(/^DEV_BYPASS_TOKEN=(.+)$/m) || [])[1] || '').trim().replace(/^"|"$/g, '');
if (!DEV_TOKEN) throw new Error('.env に DEV_BYPASS_TOKEN が要る');
export const BASE = (process.env.BASE || 'http://localhost:8601/').replace(/\/?$/, '/');
const API = (process.env.API || 'https://stg.classroom.api.smalruby.app').replace(/\/$/, '');
const TMP_SHOTS = fileURLToPath(new URL(`../../tmp/${basename(process.argv[1], '.mjs')}/`, import.meta.url));
const DOCS = fileURLToPath(new URL('../../docs/classroom/screenshots/', import.meta.url));
mkdirSync(TMP_SHOTS, { recursive: true });
export const tid = (id) => `[data-testid="${id}"]`;
export const WAIT = Number(process.env.WAIT_MS || 45000);
export const DAY = 24 * 60 * 60 * 1000;
export const POST = /\/google-assignment$/;
let failed = 0;
// 失敗の文には、送ったヘッダー（ログインの値）が入ることがある。値を伏せてから出す。
const hide = (error) => String((error && error.message) || error).split(DEV_TOKEN).join('***').split('\n')[0];
process.on('unhandledRejection', (error) => {
    console.log(`FAIL ${hide(error)}`);
    process.exit(1);
});

export const api = async (method, path, body) => {
    const headers = { Authorization: `Bearer ${DEV_TOKEN}`, 'Content-Type': 'application/json' };
    const response = await fetch(`${API}${path}`, { method, headers, body: body && JSON.stringify(body) });
    if (!response.ok) throw new Error(`${method} ${path.split('/')[1]} ${response.status}`);
    return response.status === 204 ? null : response.json();
};

export const browser = await chromium.launch({
    headless: process.env.HEADLESS !== 'false',
    ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost' } } : {}),
});

/** 単元の順の課題の名前と、もとの標準課題。 */
const ASSIGNMENTS = [
    ['はじめてのチャット', 'chat-intro'],
    ['入力と出力', 'chat-input-output'],
    ['メッセージを送ろう', 'chat-message'],
    ['ネットワークで送ろう', 'chat-mesh'],
];
/**
 * 先生 1 人とクラス 1 つ。クラスのストリームまで進めて返す。
 * 課題は、単元の順の標準課題を `count` 個か、`rounds`（`{name, topic, days, undecided, sourceId}`。days は授業日が今日から何日先か）。
 */
const openTeacher = async (name, { scenario = 'ok', linked = true, count = 3, rounds = null, linkedByMe = true, locale = 'ja' } = {}) => {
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
    const lessons = rounds || ASSIGNMENTS.slice(0, count).map(([assignment, sourceId], i) => ({
        name: assignment, sourceId, topic: '双方向性のあるコンテンツ', days: -1 + (i * 1000) / DAY, undecided: true,
    }));
    for (const lesson of lessons) {
        const made = await api('POST', '/classrooms', {
            className: '技術2026',
            assignmentName: lesson.name,
            groupId: group.groupId,
            ...(lesson.topic ? { topic: lesson.topic } : {}),
            sortDate: new Date(Date.now() + lesson.days * DAY).toISOString(),
            lessonDateUndecided: lesson.undecided === true,
            ...(lesson.sourceId ? { standardSource: { id: lesson.sourceId, version: '1.0.0' } } : {}),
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
        await context.pages()[0]?.screenshot({ path: `${TMP_SHOTS}fail-open-${name}.png` }).catch(() => {});
        await cleanup({ google, group }).catch(() => {});
        await context.close();
        throw error;
    });
    const shotOf = (page, file) => page.screenshot({ path: `${TMP_SHOTS}${file}` });
    return { ...first, check, context, google, group, ids, openTab, saved, shotOf };
};

/** 生徒の API（参加のセッションで呼ぶ）。 */
export const askAsStudent = async (method, path, body, token) => {
    const headers = { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
    const response = await fetch(`${API}${path}`, { method, headers, body: body && JSON.stringify(body) });
    if (!response.ok) throw new Error(`student ${method} ${path.split('/').pop()} ${response.status}`);
    return response.json();
};

/** 生徒として参加し、生徒の画面が読む「今日の課題」を返す関数を返す。 */
export const joinAsStudent = async (classroomId, seatNumber) => {
    const { joinCode } = await api('GET', `/classrooms/${classroomId}`);
    const ask = askAsStudent;
    const { sessionToken } = await ask('POST', '/classrooms/join', { joinCode, seatNumber });
    return {
        today: async () => (await ask('GET', `/classrooms/${classroomId}/class-assignments`, null, sessionToken)).todayAssignmentId,
        stays: () => ask('POST', '/classrooms/verify-session', null, sessionToken).then(() => true, () => false),
    };
};
/** その課題を今日の課題に決めてから、授業日を `days` 日前にする（続きの週）。 */
export const decideDaysAgo = async (classroomId, days) => {
    await api('POST', `/classrooms/${classroomId}/today-lesson`);
    await api('PATCH', `/classrooms/${classroomId}`, { sortDate: new Date(Date.now() - days * DAY).toISOString() });
};
export const isToday = (row) => !row.lessonDateUndecided && Math.abs(Date.now() - Date.parse(row.sortDate)) < 1.5 * DAY;
/** 作った課題を stg から消し、クラスをアーカイブする（クラスを消す API は無い）。通信が一度切れても残さないように、1 回だけやり直す。 */
const cleanup = async ({ google, group }) => {
    const twice = (...request) => api(...request).catch(() => api(...request));
    const deleted = await Promise.allSettled([...google.created.classrooms].map((id) => twice('DELETE', `/classrooms/${id}`)));
    await twice('PATCH', `/classroom-groups/${group.groupId}`, { status: 'archived' });
    const failure = deleted.find((result) => result.status === 'rejected');
    if (failure) throw failure.reason;
};
/**
 * 場面を流し、作ったものを片づけて終わる。
 * @param {object} SCENES - 名前 → 場面（openTeacher の返り値を受ける）
 * @param {object} OPTIONS - 名前 → openTeacher の設定
 * @param {number} lanes - 並べて流す数（コンテナのメモリのため、3 つ以上は並べない）
 */
export const runScenes = async (SCENES, OPTIONS = {}, lanes = 2) => {
    const only = (process.env.ONLY || '').split(',').filter(Boolean);
    const names = Object.keys(SCENES).filter((name) => only.length === 0 || only.some((word) => name.includes(word)));
    const run = async (name) => {
        let t;
        try {
            t = await openTeacher(name, OPTIONS[name]);
            await SCENES[name](t);
        } catch (error) {
            failed++;
            const where = (String(error && error.message).match(/data-testid="[^"]+"/) || [''])[0]; // どの部品を待って止まったか
            console.log(`FAIL ${name}: ${hide(error)} ${where}`);
            if (t) await t.shot(`fail-${name}.png`).catch(() => {});
        } finally {
            if (t) {
                await cleanup(t).catch((error) => console.log(`WARN ${name}: 片づけられない — ${hide(error)}`));
                await t.context.close();
            }
        }
    };
    const queue = [...names];
    await Promise.all([...Array(lanes)].map(async () => {
        while (queue.length) await run(queue.shift());
    }));
    await browser.close();
    console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
    process.exit(failed ? 1 : 0);
};
