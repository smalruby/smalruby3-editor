// 「この課題を共有」の全体公開のフォーム (#2791) を 1300×600 で開き、R6 を測る:
// ［共有する］の下端 (getBoundingClientRect().bottom <= 600) と、スクロールする本文の
// scrollHeight / clientHeight。「詳しい設定」を閉じたとき（表示名を覚えている）と
// 開いたとき（ボタンの行が下に固定されて見えるか）の両方を測る。共有はしない（フォームを開くだけ）。
// 最後に、作ったクラス（と前に失敗した実行で残った同じ頭のクラス）をアーカイブする。
//
// Requires the dev server + the stg classroom API (DEV_BYPASS_TOKEN in .env).
//
//   node verify-shared-form-viewport.mjs
//
// Env: HEADLESS / CHANNEL / BASE_URL / LOCALE (default ja-JP) / SHOT (docs screenshot path)
import { chromium } from 'playwright';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const log = (...a) => console.log('[shared-form]', ...a);
const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const SHOTS = resolve(__dirname, '.screenshots');
mkdirSync(SHOTS, { recursive: true });

const envText = readFileSync(resolve(REPO_ROOT, '.env'), 'utf8');
const tokenMatch = envText.match(/^DEV_BYPASS_TOKEN=(.+)$/m);
const DEV_TOKEN = tokenMatch ? tokenMatch[1].trim().replace(/^"|"$/g, '') : null;
if (!DEV_TOKEN) throw new Error('DEV_BYPASS_TOKEN missing in .env');

const BASE_URL = process.env.BASE_URL || 'http://localhost:8601';
const TEACHER_URL = `${BASE_URL}/?no_beforeunload=1&devlogin=${encodeURIComponent(DEV_TOKEN)}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tid = (id) => `[data-testid="${id}"]`;
const STAMP = `${Date.now()}`.slice(-6);
// テスト用のクラス名の頭。最後にこの頭のクラスをアーカイブして片付ける。
const CLASS_PREFIX = '共有フォーム検証-';

const launchOpts = { headless: process.env.HEADLESS !== 'false' };
if (process.env.CHANNEL) launchOpts.channel = process.env.CHANNEL;
const browser = await chromium.launch(launchOpts);
const page = await browser.newPage({
    viewport: { width: 1300, height: 600 },
    locale: process.env.LOCALE || 'ja-JP',
});
page.on('pageerror', (e) => log('[pageerror]', e.message));

// ［共有する］の下端と、それを含むスクロールする祖先（本文）の高さ。
const measure = () =>
    page.evaluate(() => {
        const submit = document.querySelector('[data-testid="shared-form-submit"]');
        const describe = (el) =>
            el.id
                ? `#${el.id}`
                : el.dataset.testid
                  ? `[data-testid="${el.dataset.testid}"]`
                  : `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`;
        const scrollers = [];
        for (let el = submit.parentElement; el; el = el.parentElement) {
            const oy = getComputedStyle(el).overflowY;
            if (oy === 'auto' || oy === 'scroll') {
                scrollers.push({
                    selector: describe(el),
                    scrollHeight: el.scrollHeight,
                    clientHeight: el.clientHeight,
                });
            }
        }
        return {
            submitBottom: Math.round(submit.getBoundingClientRect().bottom),
            submitSelector: '[data-testid="shared-form-submit"]',
            scrollers,
            pageScroll: {
                scrollHeight: document.documentElement.scrollHeight,
                clientHeight: document.documentElement.clientHeight,
            },
        };
    });

// 片付け: このスクリプトが作ったクラスを、クラス一覧の「設定」からアーカイブする
// （手順は mesh-v2-classroom-binding.mjs の archiveTestClasses と同じ）。
const archiveTestClasses = async () => {
    try {
        await page.goto(TEACHER_URL, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('[class*="gui_editor-wrapper"]', { timeout: 60000 });
        await sleep(1000);
        await page.click(tid('settings-menu'));
        await sleep(300);
        await page.click(tid('settings-classroom-management'));
        await page.waitForSelector(tid('classroom-phase-teacher-class-list'), { timeout: 30000 });
        await sleep(1500);
        const groupIds = await page.$$eval(
            '[data-testid^="classroom-class-card-"]',
            (els, prefix) =>
                els
                    .filter((el) => el.textContent.includes(prefix))
                    .map((el) => el.dataset.testid.replace('classroom-class-card-', '')),
            CLASS_PREFIX,
        );
        for (const gid of groupIds) {
            await page.click(tid(`classroom-class-settings-open-${gid}`));
            await page.waitForSelector(tid('classroom-class-settings-archive'), { timeout: 5000 });
            // 1 回目で確認を出し、2 回目でアーカイブする
            await page.click(tid('classroom-class-settings-archive'));
            await page.waitForSelector(tid('classroom-class-settings-archive-confirm-message'), { timeout: 5000 });
            await page.click(tid('classroom-class-settings-archive'));
            await page.waitForSelector(tid(`classroom-class-settings-open-${gid}`), {
                state: 'detached',
                timeout: 15000,
            });
            log('cleanup: archived class', gid);
        }
        if (groupIds.length === 0) log('cleanup: no test class to archive');
    } catch (e) {
        log('cleanup: could not archive the test class:', e.message);
    }
};

let ok = false;
try {
    await page.goto(TEACHER_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[class*="gui_editor-wrapper"]', { timeout: 90000 });
    // 「詳しい設定」を閉じた状態で始まるよう、表示名を覚えておく。
    await page.evaluate(() =>
        window.localStorage.setItem(
            'smalruby:sharedAuthorProfile',
            JSON.stringify({ authorName: 'るびお', authorAffiliation: '島根県' }),
        ),
    );
    await sleep(1500);
    await page.click(tid('settings-menu'));
    await sleep(300);
    await page.click(tid('settings-classroom-management'));
    await page.waitForSelector(tid('classroom-phase-teacher-class-list'), { timeout: 60000 });

    await page.click(tid('classroom-class-create'));
    await page.fill(tid('classroom-class-create-name'), `${CLASS_PREFIX}${STAMP}`);
    await page.fill(tid('classroom-class-create-count'), '5');
    await page.click(tid('classroom-class-create-submit'));
    await page.waitForSelector(tid('classroom-board'), { timeout: 30000 });
    // 「授業」のタブの［＋ 作成 ▾］→「課題」。
    await page.click(tid('classroom-board-tab-classwork'));
    await sleep(500);
    await page.click(tid('classroom-board-create-menu'));
    await page.click(tid('classroom-board-create'));
    await page.fill(tid('classroom-board-create-name'), 'ねこあつめ入門');
    await page.click(tid('classroom-board-create-submit'));
    // 行を開いて［課題を開く］。作ったばかりの課題は説明タブで開く。説明のページを入れて保存する（共有には中身が要る）。
    const toggle = page.locator('[data-testid^="classroom-board-row-toggle-"]').first();
    await toggle.waitFor({ timeout: 30000 });
    const id = (await toggle.getAttribute('data-testid')).replace('classroom-board-row-toggle-', '');
    if (!(await page.$(tid(`classroom-board-open-${id}`)))) await toggle.click();
    await page.click(tid(`classroom-board-open-${id}`));
    await page.waitForSelector(tid('classroom-description-editor'), { timeout: 30000 });
    await page.fill(tid('classroom-assignment-page-text-0'), 'ねこを10歩動かすプログラムを作ろう');
    await page.click(tid('classroom-assignment-save'));
    await sleep(2000);
    await page.click(tid('classroom-close-row-close'));
    const row = page.locator('[data-testid^="classroom-board-row-menu-"]').first();
    await row.waitFor({ timeout: 30000 });
    const classroomId = (await row.getAttribute('data-testid')).replace('classroom-board-row-menu-', '');
    await row.click();
    await page.click(tid(`classroom-board-share-${classroomId}`));
    await page.click(tid('classroom-share-mode-public'));
    await page.waitForSelector(tid('shared-form'), { timeout: 10000 });
    await page.selectOption(tid('shared-form-subject'), '技術・家庭（技術分野）');
    await page.click(tid('shared-form-grade-1'));
    await sleep(500);

    const closed = await measure();
    log('closed:', JSON.stringify(closed));
    await page.screenshot({ path: process.env.SHOT || resolve(SHOTS, 'shared-form-1300x600.png') });

    await page.click(tid('shared-form-advanced-toggle'));
    await sleep(300);
    const open = await measure();
    log('open:', JSON.stringify(open));
    await page.screenshot({ path: resolve(SHOTS, 'shared-form-1300x600-advanced.png') });

    const closedOk =
        closed.submitBottom <= 600 && closed.scrollers.every((s) => s.scrollHeight <= s.clientHeight);
    // 開いたときは本文がスクロールしてよいが、［共有する］は下に固定されて見えること。
    const openOk = open.submitBottom <= 600;
    log(closedOk ? 'R6 OK (closed)' : 'R6 NG (closed)');
    log(openOk ? 'R6 OK (open: the button row stays visible)' : 'R6 NG (open)');
    ok = closedOk && openOk;
} catch (e) {
    log('ERROR:', e.message);
    await page.screenshot({ path: resolve(SHOTS, 'shared-form-failure.png') }).catch(() => {});
} finally {
    await archiveTestClasses();
    await browser.close();
    process.exit(ok ? 0 : 1);
}
