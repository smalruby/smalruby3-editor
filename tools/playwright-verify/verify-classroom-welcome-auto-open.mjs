/**
 * ページを読み直したあと、「おかえりなさい」の画面が自動で出るかの確認。
 * 決まりは docs/classroom/ui-ux.md の「リロードしたあとに自動で出す」。
 *
 * classroom API はスタブ（dev server だけが前提）。
 *
 *   node verify-classroom-welcome-auto-open.mjs                  # コンテナ内 (headless)
 *   BASE=http://localhost:8635 node verify-classroom-welcome-auto-open.mjs
 */
import { chromium } from 'playwright';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HEADLESS = process.env.HEADLESS !== 'false';
const CHANNEL = process.env.CHANNEL || undefined;
const BASE = process.env.BASE || 'http://localhost:8601';
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp');

const MODAL = '[data-testid="classroom-modal"]';
const CURRENT = '[data-testid="classroom-status-continue-current"]';
const STARTER = '[data-testid="classroom-status-start-starter"]';
const READY = '[data-testid="classroom-menu-button"]:visible, [data-testid="mobile-side-rail-menu"]:visible';
const SUBMITTED_AT = '2026-12-23T01:00:00.000Z';
// 確かめが終わるのを待つ（スタブなのですぐ答える）
const SETTLE_MS = 4000;

const browser = await chromium.launch({ headless: HEADLESS, channel: CHANNEL });
let failed = 0;
const check = (name, ok, detail = '') => {
    if (!ok) failed += 1;
    console.log(`${ok ? 'OK' : 'NG'} ${name}${detail ? ` — ${detail}` : ''}`);
};

/**
 * 参加中の生徒のページを開く。
 * @param {object} opts - options
 * @param {{width: number, height: number}} opts.viewport - 画面の大きさ
 * @param {boolean} opts.submitted - この課題で出した
 * @param {boolean} opts.starter - 課題にスターターがある
 * @param {number} opts.verifyStatus - verify-session の状態コード
 * @param {number} opts.delay - 出した作品の問い合わせを返すまでの ms
 * @returns {Promise<{ctx: object, page: import('playwright').Page, calls: object}>} ページと、API を呼んだ回数
 */
const open = async ({
    viewport = { width: 1300, height: 600 },
    submitted = false,
    starter = false,
    verifyStatus = 200,
    delay = 0,
} = {}) => {
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    const calls = { continuable: 0, assignment: 0 };
    await page.route('**/lesson-progress', (r) => r.fulfill({ json: { challenges: {}, current: null } }));
    await page.route('**/classrooms/verify-session', (r) =>
        r.fulfill(
            verifyStatus === 200
                ? {
                      json: {
                          valid: true,
                          hasAssignment: starter,
                          submission: submitted ? { status: 'submitted', submittedAt: SUBMITTED_AT } : null,
                      },
                  }
                : { status: verifyStatus, json: { error: 'stub' } },
        ),
    );
    await page.route('**/continuable-submissions', async (r) => {
        calls.continuable += 1;
        if (delay) await new Promise((done) => setTimeout(done, delay));
        await r.fulfill({
            json: {
                current: submitted
                    ? { classroomId: 'c1', projectUrl: 'https://example.invalid/a.sb3', submittedAt: SUBMITTED_AT }
                    : null,
                previous: null,
            },
        });
    });
    await page.route('**/classrooms/c1/assignment', (r) => {
        calls.assignment += 1;
        return r.fulfill({
            json: {
                assignment: starter ? { pages: [], starterUrl: 'https://example.invalid/s.sb3' } : null,
                lesson: null,
            },
        });
    });
    await page.addInitScript(() => {
        if (window.sessionStorage.getItem('__seeded')) return;
        window.sessionStorage.setItem('__seeded', '1');
        window.localStorage.setItem('smalruby:mobileModeNoticeDismissed', 'true');
        window.localStorage.setItem(
            'smalruby:classroom',
            JSON.stringify({
                role: 'student',
                classroomId: 'c1',
                className: '3年2組',
                assignmentName: 'ねこが迷路を抜けるゲームを作ろう',
                joinCode: 'abc234',
                seatNumber: 7,
                memberId: 'seat-07',
                sessionToken: 'stub',
                joinedAt: new Date().toISOString(),
            }),
        );
    });
    await page.goto(`${BASE}/?no_beforeunload=1&locale=ja`, { waitUntil: 'load', timeout: 90000 });
    await page.locator(READY).first().waitFor({ state: 'visible', timeout: 60000 });
    return { ctx, page, calls };
};

const appears = (page, selector) =>
    page
        .locator(selector)
        .waitFor({ state: 'visible', timeout: 15000 })
        .then(() => true)
        .catch(() => false);
const staysHidden = async (page) => {
    await page.waitForTimeout(SETTLE_MS);
    return !(await page.locator(MODAL).isVisible());
};

const reopens = (size, viewport) => async () => {
    const { ctx, page, calls } = await open({ viewport, submitted: true });
    check(`${size}: 出した作品があると自動で出る`, await appears(page, CURRENT));
    check(`${size}: 主ボタンがすぐ押せる`, await page.locator(CURRENT).isEnabled());
    await page.waitForTimeout(500);
    check(
        `${size}: 問い合わせは 1 回ずつ`,
        calls.continuable === 1 && calls.assignment === 1,
        JSON.stringify(calls),
    );
    await page.screenshot({ path: resolve(SHOT_DIR, `welcome-auto-open-${size}.png`) });
    await page.keyboard.press('Escape');
    await page.locator(MODAL).waitFor({ state: 'hidden', timeout: 10000 });
    check(`${size}: 閉じたら同じページでは出ない`, await staysHidden(page));
    await page.reload({ waitUntil: 'load', timeout: 90000 });
    check(`${size}: 読み直すとまた出る`, await appears(page, CURRENT));
    await ctx.close();
};

const starterOpens = async () => {
    const { ctx, page } = await open({ starter: true });
    check('未提出でスターターがあると自動で出る', await appears(page, STARTER));
    await page.screenshot({ path: resolve(SHOT_DIR, 'welcome-auto-open-starter.png') });
    await ctx.close();
};

const showsNothing = (name, opts) => async () => {
    const { ctx, page } = await open(opts);
    check(name, await staysHidden(page));
    const kept = await page.evaluate(() => !!window.localStorage.getItem('smalruby:classroom'));
    check(`${name}（セッションはそのまま）`, kept);
    await ctx.close();
};

const touched = async () => {
    const { ctx, page } = await open({ submitted: true, delay: 5000 });
    // 動きのカテゴリの「10 歩動かす」をパレットから置く
    const block = page.locator('.blocklyFlyout .blocklyDraggable').first();
    await block.waitFor({ state: 'visible', timeout: 30000 });
    const box = await block.boundingBox();
    await page.mouse.move(box.x + 8, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(box.x + 330, box.y + 90, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(5000);
    check('待つあいだにブロックを置いたら出ない', await staysHidden(page));
    await ctx.close();
};

// 場面はたがいに関係しないので、2 つずつ並べて流す（ブラウザは 1 つ。コンテナを重くしすぎない）。
const scenes = [
    reopens('pc', { width: 1300, height: 600 }),
    reopens('phone', { width: 844, height: 390 }),
    starterOpens,
    showsNothing('未提出でスターターが無いと出ない', {}),
    showsNothing('サーバーのエラーでは出ない', { submitted: true, verifyStatus: 500 }),
    showsNothing('セッションが切れていたら出ない', { submitted: true, verifyStatus: 401 }),
    touched,
];
const runScenes = async () => {
    for (let scene = scenes.shift(); scene; scene = scenes.shift()) await scene();
};
await Promise.all([runScenes(), runScenes()]);

await browser.close();
console.log(failed ? `NG ${failed} 件` : 'すべて OK');
process.exit(failed ? 1 : 0);
