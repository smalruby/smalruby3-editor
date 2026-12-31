// Google Classroom のモックで、取り込みの画面が人間のログイン無しで通るかを、stg の API と本物の画面で確かめる（1 分ほど）。
// 読むだけ。クラスは作らない。
//   BASE=https://preview.smalruby.app/<slug>/ CHANNEL=chrome node verify-classroom-google-mock.mjs
// 前提: .env に DEV_BYPASS_TOKEN（ログに出さない）。
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { installGoogleClassroomMock } from './google-classroom-mock.mjs';

const envText = readFileSync(new URL('../../.env', import.meta.url), 'utf8');
const DEV_TOKEN = ((envText.match(/^DEV_BYPASS_TOKEN=(.+)$/m) || [])[1] || '').trim().replace(/^"|"$/g, '');
if (!DEV_TOKEN) throw new Error('.env に DEV_BYPASS_TOKEN が要る');
const BASE = (process.env.BASE || 'http://localhost:8601/').replace(/\/?$/, '/');
const tid = (id) => `[data-testid="${id}"]`;
const TILE = '[data-testid^="classroom-google-course-mock-"]';
let failed = 0;
// 失敗の文には、送ったヘッダー（ログインの値）が入ることがある。値を伏せてから出す。
const hide = (error) => String((error && error.message) || error).split(DEV_TOKEN).join('***').split('\n')[0];
process.on('unhandledRejection', (error) => {
    console.log(`FAIL ${hide(error)}`);
    process.exit(1);
});
const check = (name, ok, note = '') => {
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note ? ` — ${String(note).slice(0, 200)}` : ''}`);
};

const browser = await chromium.launch({
    headless: process.env.HEADLESS !== 'false',
    channel: process.env.CHANNEL || undefined,
    // devcontainer では、モックの route.fetch もプロキシを通さないと stg に届かない。
    ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost' } } : {}),
});
/** 1 つの場面で、クラス一覧から取り込みの画面を開き、読み終わるまで待つ。 */
const run = async (scenario) => {
    const context = await browser.newContext({ viewport: { width: 1300, height: 600 }, locale: 'ja-JP' });
    await installGoogleClassroomMock(context, { credential: DEV_TOKEN, scenario, onlyMyClasses: true });
    const page = await context.newPage();
    const click = async (id) => {
        await page.waitForSelector(tid(id), { timeout: 30000 });
        await page.click(tid(id), { timeout: 60000 }); // 一覧を読み終わるまで押せないので、押せるのを待つ
    };
    await page.goto(`${BASE}?no_beforeunload=1&locale=ja`, { waitUntil: 'domcontentloaded' });
    await click('settings-menu');
    await click('settings-classroom-management');
    await click('google-mock-signin');
    await page.waitForSelector(tid('classroom-class-list-loading'), { state: 'detached', timeout: 60000 });
    const cards = await page.locator('[data-testid^="classroom-class-card-"]').count();
    await click('classroom-class-import-gc');
    const answered = page
        .waitForResponse((r) => r.url().endsWith('/classrooms/google-courses') && r.request().method() === 'GET', { timeout: 30000 })
        .catch(() => null);
    await click('classroom-auth-hint-ok');
    const response = await answered;
    const courses = response && response.ok() ? (await response.json()).courses : [];
    await page.waitForTimeout(1500);
    const result = {
        cards,
        counts: courses.map((c) => c.studentCount),
        status: response && response.status(),
        tiles: await page.locator(TILE).count(),
        text: (await page.locator(tid('classroom-phase-teacher-google-courses')).innerText()).replace(/\s+/g, ' '),
    };
    await context.close();
    return result;
};
try {
    const [ok, empty, denied, expired] = await Promise.all(['ok', 'empty', 'denied', 'expired'].map(run));
    check('クラスが 1 つも無い先生になる', ok.cards === 0, `${ok.cards} 個`);
    check('ok: 36 人のクラスが 36 人と数えられる', ok.counts.includes(36), ok.counts.join(','));
    check('ok: 「技術」に合うクラスが並ぶ', ok.status === 200 && ok.counts.length === 11 && ok.tiles === 9, `${ok.status} ${ok.tiles} 個`);
    check('empty: クラスが無いと伝える', empty.status === 200 && empty.text.includes('先生として入っているクラスがありません'), empty.text);
    check('denied: Google に断られる', denied.status === 403 && denied.tiles === 0, `${denied.status} ${denied.text}`);
    check('expired: 許可の時間切れ', expired.status === 401 && expired.tiles === 0, `${expired.status} ${expired.text}`);
} catch (error) {
    failed++;
    console.log(`FAIL ${hide(error)}`);
} finally {
    await browser.close();
}
process.exit(failed ? 1 : 0);
