// 別の Chromebook で始める（docs/classroom/stories/seat-takeover.md）の受け入れ基準 2〜7・10・11 を、
// stg の classroom API と本物の画面で確かめる。先生 1・生徒 2。クラスと課題は API で作り、最後に消す。
// 8 時間たった席（基準 1）は待てないので、infra の lambda/tests/handler-seat-takeover.test.ts が見る。
//   BASE=https://preview.smalruby.app/<slug>/ CHANNEL=chrome node verify-classroom-seat-takeover.mjs   # 2 分ほど
// 前提: .env に DEV_BYPASS_TOKEN（ログに出さない）と、stg を向いた CLASSROOM_API_ENDPOINT。
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = resolve(process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp', 'verify-classroom-seat-takeover'));
mkdirSync(SHOT_DIR, { recursive: true });
const envText = readFileSync(resolve(REPO_ROOT, '.env'), 'utf8');
const env = (key) => ((envText.match(new RegExp(`^${key}=(.+)$`, 'm')) || [])[1] || '').trim().replace(/^"|"$/g, '');
const DEV_TOKEN = env('DEV_BYPASS_TOKEN');
const API = env('CLASSROOM_API_ENDPOINT').replace(/\/$/, '');
if (!DEV_TOKEN || !/stg/.test(API)) throw new Error('.env に DEV_BYPASS_TOKEN と stg の CLASSROOM_API_ENDPOINT が要る');
const BASE = (process.env.BASE || 'http://localhost:8601/').replace(/\/?$/, '/');

const api = async (method, path, body) => {
    const r = await fetch(API + path, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${DEV_TOKEN}` },
        body: body && JSON.stringify(body),
    });
    if (!r.ok) throw new Error(`${method} ${path.split('/')[1]}: ${r.status}`);
    return r.status === 204 ? null : r.json();
};
const results = [];
const check = (name, ok, note = '') => {
    results.push(ok);
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note ? ` — ${String(note).replace(/\s+/g, ' ').slice(0, 160)}` : ''}`);
};
const tid = (id) => `[data-testid="${id}"]`;
const sees = (page, id, timeout = 30000) => page.waitForSelector(tid(id), { timeout }).then(() => true, () => false);
const goes = (page, id, timeout = 40000) => page.waitForSelector(tid(id), { state: 'detached', timeout }).then(() => true, () => false);
const click = async (page, id) => {
    await page.waitForSelector(tid(id), { timeout: 30000 });
    await page.$eval(tid(id), (el) => el.click());
};
const text = async (page, id) => ((await page.$(tid(id))) ? page.$eval(tid(id), (el) => el.textContent) : '');

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false', channel: process.env.CHANNEL || undefined });
const open = async (url) => {
    const ctx = await browser.newContext({ viewport: { width: 1300, height: 600 }, locale: 'ja-JP' });
    const page = await ctx.newPage();
    page.on('dialog', (d) => d.accept().catch(() => {}));
    await load(page, url);
    return page;
};
const load = async (page, url) => {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[class*="gui_editor-wrapper"]', { timeout: 120000 });
};
const shot = (page, name) => page.screenshot({ path: resolve(SHOT_DIR, `${name}.png`) });

const assignmentName = `席の引き継ぎ-${Date.now().toString().slice(-6)}`;
const classroom = await api('POST', '/classrooms', { className: '席の引き継ぎの確認', assignmentName, studentCount: 40 });
try {
    const url = `${BASE}?no_beforeunload=1&locale=ja&class_hours=sun-sat%2000:00-24:00&classcode=${classroom.joinCode}`;
    const [teacher, before, borrowed] = await Promise.all([
        open(`${BASE}?no_beforeunload=1&locale=ja&devlogin=${encodeURIComponent(DEV_TOKEN)}`),
        open(url),
        open(url),
    ]);
    const pick = async (page, seat) => {
        await click(page, `classroom-seat-${seat}`);
        await click(page, 'classroom-confirm-seat');
    };
    // いまのクラスの依頼のお知らせだけを見る（stg には、ほかの確認の依頼が残っていることがある）
    const notice = () =>
        teacher.waitForFunction(
            ([sel, name]) => (document.querySelector(sel)?.textContent || '').includes(name),
            [tid('classroom-teacher-kick-toast'), assignmentName],
            { timeout: 60000 },
        ).then(() => true, () => false);

    // 前の端末が 8 番で始める
    await pick(before, 8);
    check('前の端末が 8 番で始める', await sees(before, 'classroom-start-main'));

    // 借りた Chromebook。番号の表はもう開いているが、「使用中」は出ない
    await load(borrowed, url);
    await sees(borrowed, 'classroom-seat-grid');
    check('基準 5: 「使用中」を出さず、40 個の番号がどれも押せる',
        !/使用中/.test(await text(borrowed, 'classroom-modal')) &&
            (await borrowed.$$eval('[data-testid="classroom-seat-grid"] button:enabled', (b) => b.length)) === 40);
    await click(borrowed, 'classroom-seat-9');
    check('基準 6: 番号を確かめる', /09 番でまちがいありませんか/.test(await text(borrowed, 'classroom-seat-confirm-message')));
    await click(borrowed, 'classroom-seat-reselect');
    check('基準 6: 押しまちがえても戻れる', await sees(borrowed, 'classroom-seat-grid'));
    await pick(borrowed, 8);
    check('基準 2: 8 時間以内なら待つ画面', await sees(borrowed, 'classroom-seat-waiting'), await text(borrowed, 'classroom-seat-waiting-message'));
    await shot(borrowed, '1-waiting');

    check('基準 3: 何もしなくても先生に知らされる', await notice(), await text(teacher, 'classroom-teacher-kick-toast'));
    await shot(teacher, '2-teacher');
    await click(borrowed, 'classroom-seat-waiting-stop');
    check('基準 7: やめると番号の表に戻る', await sees(borrowed, 'classroom-seat-grid'));
    check('基準 7: やめると先生のお知らせも消える', await goes(teacher, 'classroom-teacher-kick-toast'));

    await pick(borrowed, 8);
    await notice();
    await click(teacher, 'classroom-teacher-kick-toast-reject');
    check('基準 7: ことわられると、先生に声をかけるよう出て、番号の表に戻る',
        (await sees(borrowed, 'kick-request-rejected-banner')) && (await sees(borrowed, 'classroom-seat-grid')),
        await text(borrowed, 'kick-request-rejected-banner'));
    await shot(borrowed, '3-declined');

    await pick(borrowed, 8);
    await sees(borrowed, 'classroom-seat-waiting');
    const since = Date.now();
    await notice();
    await load(borrowed, url);
    check('基準 7: 開き直しても待ち続ける', await sees(borrowed, 'classroom-seat-waiting'));
    const called = await borrowed
        .waitForSelector(`${tid('classroom-seat-waiting-message')}[data-call="1"]`, { timeout: 75000 }).then(() => true, () => false);
    const seconds = Math.round((Date.now() - since) / 1000);
    check('基準 11: 1 分たつと呼びかけに変わる', called && seconds >= 58 && seconds <= 66, `${seconds} 秒 ${await text(borrowed, 'classroom-seat-waiting-message')}`);
    await shot(borrowed, '4-call');
    check('基準 3: 先生のお知らせは 30 秒を過ぎても残る', await notice());

    await click(teacher, 'classroom-teacher-kick-toast-approve');
    check('基準 4: 先生が押すと、生徒は何も押さずに始まる', await sees(borrowed, 'classroom-start-main', 30000));
    await shot(borrowed, '5-started');

    // 前の端末から提出する。提出の確認へ進む前に席が確かめられ、理由は出さずに番号の画面へ戻る
    await click(before, 'classroom-start-main');
    await click(before, 'classroom-menu-submit');
    check('基準 10: 前の端末からは提出できず、番号の画面に戻る',
        (await sees(before, 'classroom-seat-lost-banner')) &&
            (await sees(before, 'classroom-seat-grid')) &&
            !(await before.$(tid('classroom-kicked-banner'))),
        await text(before, 'classroom-seat-lost-banner'));
    await shot(before, '6-before');
    const members = (await api('GET', `/classrooms/${classroom.classroomId}/submissions`)).submissions || [];
    check('基準 10: 提出は増えていない', members.length === 0, members.length);
} catch (e) {
    for (const [i, c] of browser.contexts().entries()) await shot(c.pages()[0], `fail-${i}`).catch(() => {});
    check('スクリプト', false, e.message.replace(/devlogin=[^&\s]+/g, 'devlogin=***'));
} finally {
    await api('DELETE', `/classrooms/${classroom.classroomId}`).catch(() => console.log('片付けに失敗した'));
    await browser.close();
}
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
