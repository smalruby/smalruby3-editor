// みんなの課題（assignment-sharing）の docs のスクリーンショット 0101〜0111 を 1300×600 で撮り、
// 各画面の R6（`.claude/rules/scratch-gui/classroom-ui.md`）を測る（#3016・#3226・#3221）。
//
//   0101 課題を共有のフォーム（全体公開を選んだ直後）  ［共有する］の下端
//   0102 みんなの課題の一覧                            一覧（shared-catalog-list）が枠の中でスクロールするか
//   0103 詳細                                          ［このクラスに取り込む］の下端
//   0104 取り込んだあと（左下のトーストと授業のタブ）
//   0105 自分の投稿（推薦の札）
//   0106 限定公開を広げるフォーム                      ［公開する］の下端
//   0107 推薦を受けた自分の限定公開の詳細（提案の帯）  ［みんなの課題に公開する］の下端
//   0108 補足資料のリンクを押したときの確認のダイアログ ［開く］の下端
//   0109 通報のダイアログ                              ［通報を送る］の下端
//   0110 取り下げの確認のダイアログ                    ［取り下げる］の下端
//   0111 取り下げたあとの自分の投稿の一覧と左下のトースト
//
// どの画面でも、スクロールできる要素（overflow-y が auto / scroll）の scrollHeight / clientHeight と、
// ページ（documentElement）の scrollHeight / clientHeight を出す。
//
// stg の classroom API に devlogin でつなぐ。ローカルの .env は stg につながらないので、
// BASE_URL にブランチのプレビュー（https://preview.smalruby.app/<slug>）を渡す。
// 全体公開の共有はしない（限定公開で共有して、撮ったら取り下げる）。0102〜0104 は、stg に
// もとからある全体公開の投稿を使う。推薦は Admin の操作が要るので、0105 だけは自分の投稿の一覧の
// 応答で、このスクリプトが作った投稿に recommended を付けて見せる（ほかの値は stg のまま）。0107 も
// 同じで、自分の投稿の詳細の応答に recommended を付ける。0108・0109 は、ほかの先生の全体公開の投稿
// （なるべく 0103 と同じ）の詳細で、補足資料が無い投稿なら詳細の応答に補足資料の URL を足して見せる。
// 通報は送らずにキャンセルする。0110・0111 は、このスクリプトが作った限定公開の投稿を実際に取り下げて撮る
// （片付けを兼ねる）。
// 最後に、作ったクラス（頭が `共有スクショ-`。前に失敗した実行で残ったものも）をアーカイブする。
//
//   BASE_URL=https://preview.smalruby.app/<slug> node capture-assignment-sharing-docs.mjs
//   BASE_URL=... DOCS_SHOTS=1 node capture-assignment-sharing-docs.mjs   # docs の 11 枚を上書きする
//
// Env: BASE_URL / DOCS_SHOTS / HEADLESS / CHANNEL / LOCALE (default ja-JP)
import { chromium } from 'playwright';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const log = (...a) => console.log('[sharing-docs]', ...a);
const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const OUT = process.env.DOCS_SHOTS
    ? resolve(REPO_ROOT, 'docs', 'assignment-sharing', 'screenshots')
    : resolve(REPO_ROOT, 'tmp', 'assignment-sharing-docs');
mkdirSync(OUT, { recursive: true });

const envText = readFileSync(resolve(REPO_ROOT, '.env'), 'utf8');
const tokenMatch = envText.match(/^DEV_BYPASS_TOKEN=(.+)$/m);
const DEV_TOKEN = tokenMatch ? tokenMatch[1].trim().replace(/^"|"$/g, '') : null;
if (!DEV_TOKEN) throw new Error('DEV_BYPASS_TOKEN missing in .env');

const BASE_URL = (process.env.BASE_URL || 'http://localhost:8601').replace(/\/$/, '');
const TEACHER_URL = `${BASE_URL}/?no_beforeunload=1&devlogin=${encodeURIComponent(DEV_TOKEN)}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tid = (id) => `[data-testid="${id}"]`;
const STAMP = `${Date.now()}`.slice(-6);
const CLASS_PREFIX = '共有スクショ-';
const TITLE = `ねこあつめ入門${STAMP}`;
const WIDTH = 1300;
const HEIGHT = 600;

const launchOpts = { headless: process.env.HEADLESS !== 'false' };
if (process.env.CHANNEL) launchOpts.channel = process.env.CHANNEL;
// route.fetch は Node から取りにいくので、コンテナのプロキシ（HTTPS_PROXY）をブラウザにも明示する。
const PROXY = process.env.HTTPS_PROXY || process.env.https_proxy;
if (PROXY) launchOpts.proxy = { server: PROXY };
const browser = await chromium.launch(launchOpts);
const page = await browser.newPage({
    viewport: { width: WIDTH, height: HEIGHT },
    locale: process.env.LOCALE || 'ja-JP',
});
page.on('pageerror', (e) => log('[pageerror]', e.message));

// 自分の投稿の一覧（mine=1）だけ、このスクリプトが作った投稿に推薦の印を付ける（0105）。
let markRecommended = false;
await page.route(/\/shared-assignments\?.*mine=1/, async (route) => {
    if (!markRecommended) return route.continue();
    try {
        const response = await route.fetch();
        const json = await response.json();
        for (const item of json.items || []) {
            if (item.title === TITLE) item.recommended = true;
        }
        return route.fulfill({ response, json });
    } catch (e) {
        log('could not mark the post as recommended:', e.message.split('\n')[0]);
        return route.continue();
    }
});

// 詳細（GET /shared-assignments/<id>）の応答: 自分の投稿には推薦の印を付け（0107）、
// 補足資料の確認を撮る投稿（0108）には、補足資料が無ければ見本の URL を足す。
const SAMPLE_SUPPLEMENT_URL = 'https://docs.google.com/document/d/sample/view';
let supplementFor = null;
await page.route(/\/shared-assignments\/[^/?]+$/, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    if (!markRecommended && !supplementFor) return route.continue();
    try {
        const response = await route.fetch();
        const json = await response.json();
        if (markRecommended && json.title === TITLE) json.recommended = true;
        if (supplementFor && json.sharedId === supplementFor && !json.supplementUrl) {
            json.supplementUrl = SAMPLE_SUPPLEMENT_URL;
        }
        return route.fulfill({ response, json });
    } catch (e) {
        log('could not change the detail:', e.message.split('\n')[0]);
        return route.continue();
    }
});

// 自分の投稿の id（自分の投稿の一覧の応答から集める）。stg には、同じ先生のアカウントで前に
// 共有した全体公開の投稿もあり、自分の投稿の⋮には「通報」が無いので、0108・0109 では除く。
const mineIds = new Set();
page.on('response', async (response) => {
    if (!/\/shared-assignments\?.*mine=1/.test(response.url())) return;
    try {
        const json = await response.json();
        for (const item of json.items || []) if (item.sharedId) mineIds.add(item.sharedId);
    } catch {
        // 一覧が読めなくても撮影は続ける（0108・0109 の選び方が甘くなるだけ）。
    }
});

const shot = async (name) => {
    const path = resolve(OUT, `${name}.png`);
    await page.screenshot({ path });
    log('screenshot:', path);
};

// 確定のボタンの下端と、スクロールできる要素・ページの高さを測る。
const measure = (buttonTestId) =>
    page.evaluate(
        ({ buttonTestId: id, height }) => {
            const describe = (el) =>
                el.dataset.testid
                    ? `[data-testid="${el.dataset.testid}"]`
                    : el.id
                      ? `#${el.id}`
                      : `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`;
            const visible = (el) => {
                const r = el.getBoundingClientRect();
                return r.width > 0 && r.height > 0;
            };
            const button = id ? document.querySelector(`[data-testid="${id}"]`) : null;
            const scrollers = Array.from(document.querySelectorAll('body *'))
                .filter((el) => {
                    const oy = getComputedStyle(el).overflowY;
                    return (oy === 'auto' || oy === 'scroll') && visible(el);
                })
                .filter((el) => el.closest('[class*="classroom"], [data-testid^="classroom"], [data-testid^="shared"]'))
                .map((el) => ({
                    selector: describe(el),
                    scrollHeight: el.scrollHeight,
                    clientHeight: el.clientHeight,
                    scrolls: el.scrollHeight > el.clientHeight,
                }));
            // 一覧は、カードの並び（ul・data-testid="shared-catalog-list"）を包む枠の div がスクロールする。
            const list = document.querySelector('div[class*="shared-catalog-list"]');
            return {
                button: button
                    ? {
                          selector: `[data-testid="${id}"]`,
                          bottom: Math.round(button.getBoundingClientRect().bottom),
                          fits: button.getBoundingClientRect().bottom <= height,
                      }
                    : null,
                list: list
                    ? {
                          selector: 'div[class*="shared-catalog-list"]',
                          overflowY: getComputedStyle(list).overflowY,
                          scrollHeight: list.scrollHeight,
                          clientHeight: list.clientHeight,
                          scrolls: list.scrollHeight > list.clientHeight,
                          items: list.querySelectorAll('[data-testid^="shared-catalog-item-"]').length,
                      }
                    : null,
                page: {
                    scrollHeight: document.documentElement.scrollHeight,
                    clientHeight: document.documentElement.clientHeight,
                },
                scrollers,
            };
        },
        { buttonTestId, height: HEIGHT },
    );

const results = {};
const record = async (name, buttonTestId) => {
    await sleep(800);
    const m = await measure(buttonTestId);
    results[name] = m;
    log(`${name}:`, JSON.stringify(m));
    await shot(name);
};

const openClassroom = async () => {
    await page.goto(TEACHER_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[class*="gui_editor-wrapper"]', { timeout: 90000 });
    await sleep(1500);
    await page.click(tid('settings-menu'));
    await sleep(300);
    await page.click(tid('settings-classroom-management'));
    await page.waitForSelector(tid('classroom-phase-teacher-class-list'), { timeout: 60000 });
};

const openCatalog = async () => {
    await page.click(tid('classroom-board-create-menu'));
    await page.click(tid('classroom-board-shared-catalog'));
    await page.waitForSelector(tid('shared-catalog'), { timeout: 20000 });
    await sleep(2000);
};

const openMineTab = async () => {
    if (await page.$(tid('shared-detail-close'))) await page.click(tid('shared-detail-close'));
    if (!(await page.$(tid('shared-catalog')))) await openCatalog();
    await page.click(tid('shared-catalog-tab-mine'));
    await sleep(1500);
};

// 自分の投稿を⋮ →「取り下げる」で取り下げる。確認のダイアログ（#3214）で［取り下げる］を押す。
// onDialog / onDone は、ダイアログが出たとき・トーストが出たときに呼ぶ（0110・0111 の撮影）。
const unlistMine = async ({ onDialog, onDone } = {}) => {
    await openMineTab();
    await openMine();
    await page.click(tid('shared-detail-more-menu'));
    await page.click(tid('shared-detail-unlist'));
    await page.waitForSelector(tid('shared-unlist-dialog'), { timeout: 10000 });
    if (onDialog) await onDialog();
    await page.click(tid('shared-unlist-confirm'));
    await page.waitForSelector(tid('shared-status-done'), { timeout: 30000 });
    if (onDone) await onDone();
};

const openMine = async () => {
    const button = await page.evaluateHandle((title) => {
        const buttons = Array.from(document.querySelectorAll('[data-testid^="shared-catalog-open-"]'));
        return buttons.find((b) => b.textContent.includes(title)) || null;
    }, TITLE);
    const element = button.asElement();
    if (!element) throw new Error(`own post "${TITLE}" is not in the list`);
    await element.click();
    await page.waitForSelector(tid('shared-detail-more-menu'), { timeout: 20000 });
};

// 片付け: 頭が CLASS_PREFIX のクラスをクラス一覧の「設定」からアーカイブする。
const archiveTestClasses = async () => {
    try {
        await openClassroom();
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
let posted = false;
try {
    await openClassroom();
    // 表示名を覚えていない状態から始める（いつもの初めての共有の形）。
    await page.evaluate(() => window.localStorage.removeItem('smalruby:sharedAuthorProfile'));

    // クラスと、説明のページのある課題を作る（共有には中身が要る）。
    await page.click(tid('classroom-class-create'));
    await page.fill(tid('classroom-class-create-name'), `${CLASS_PREFIX}${STAMP}`);
    await page.fill(tid('classroom-class-create-count'), '5');
    await page.click(tid('classroom-class-create-submit'));
    await page.waitForSelector(tid('classroom-board'), { timeout: 30000 });
    await page.click(tid('classroom-board-tab-classwork'));
    await sleep(500);
    await page.click(tid('classroom-board-create-menu'));
    await page.click(tid('classroom-board-create'));
    await page.fill(tid('classroom-board-create-name'), TITLE);
    await page.click(tid('classroom-board-create-submit'));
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

    // 0101: 課題を共有のフォーム（全体公開を選んだ直後）。
    await row.click();
    await page.click(tid(`classroom-board-share-${classroomId}`));
    await page.click(tid('classroom-share-mode-public'));
    await page.waitForSelector(tid('shared-form'), { timeout: 10000 });
    await sleep(700);
    await record('0101-share-form', 'shared-form-submit');

    // 限定公開で共有する（0105・0106 で使う自分の投稿）。
    await page.click(tid('classroom-share-mode-limited'));
    await page.click(tid('classroom-share-limited-submit'));
    await page.waitForSelector(tid('classroom-share-passcode'), { timeout: 30000 });
    posted = true;
    await page.click(tid('classroom-share-done'));
    await page.waitForSelector(tid('classroom-board'), { timeout: 20000 });

    // 0102: みんなの課題の一覧（すべて）。
    await openCatalog();
    await record('0102-catalog', null);

    // 0103: 詳細（stg にある全体公開の投稿。自分の投稿でないもの）。
    const others = await page.$$eval(
        '[data-testid^="shared-catalog-open-"]',
        (els, title) => els.filter((el) => !el.textContent.includes(title)).map((el) => el.dataset.testid),
        TITLE,
    );
    if (others.length === 0) throw new Error('no public post on stg to open');
    await page.click(tid(others[0]));
    await page.waitForSelector(tid('shared-detail-import'), { timeout: 20000 });
    await record('0103-detail', 'shared-detail-import');

    // 0104: 取り込んだあと（左下のトーストと授業のタブ）。
    await page.click(tid('shared-detail-import'));
    await page.waitForSelector(tid('shared-import-success'), { timeout: 30000 });
    // The toast comes before the class list is read again, so wait for the imported row
    // (the new class had one assignment) to show on the board.
    await page.waitForFunction(
        () => document.querySelectorAll('[data-testid^="classroom-board-row-toggle-"]').length >= 2,
        null,
        { timeout: 30000 },
    );
    await page.mouse.move(WIDTH - 10, 10);
    await record('0104-imported', null);
    await page.click(tid('shared-import-success-close')).catch(() => {});

    // 0105: 自分の投稿（推薦の札）。
    markRecommended = true;
    await openCatalog();
    await page.click(tid('shared-catalog-tab-mine'));
    await page.waitForSelector(tid('shared-card-recommended-badge'), { timeout: 20000 });
    await record('0105-mine-recommended', null);

    // 0106: 限定公開を広げるフォーム。
    await openMine();
    await page.click(tid('shared-detail-more-menu'));
    await page.click(tid('shared-detail-broaden'));
    await page.waitForSelector(tid('shared-form'), { timeout: 10000 });
    await record('0106-broaden-form', 'shared-form-submit');

    await page.click(tid('shared-form-cancel'));
    await sleep(1000);

    // 0107: 推薦を受けた自分の限定公開の詳細（提案の帯）。表示名が無いのでクレジットの行は出ない。
    if (!(await page.$(tid('shared-detail-recommended-note')))) {
        if (!(await page.$(tid('shared-catalog')))) await openCatalog();
        if (await page.$(tid('shared-detail-close'))) await page.click(tid('shared-detail-close'));
        await page.click(tid('shared-catalog-tab-mine'));
        await sleep(1500);
        await openMine();
    }
    await page.waitForSelector(tid('shared-detail-recommended-note'), { timeout: 20000 });
    if (await page.$(tid('shared-detail-credit'))) throw new Error('0107 shows a credit line without a display name');
    await record('0107-detail-recommended-suggestion', 'shared-detail-recommended-note-action');
    markRecommended = false;

    // 0108・0109: ほかの先生の全体公開の投稿の詳細（なるべく 0103 と同じ投稿）。自分の投稿の一覧は
    // 最初のページ（30 件）しか読まず、取り下げた試しの投稿が実行のたびに増えるので、開いた詳細の
    // isMine でも確かめ、自分の投稿なら次の投稿を開く。
    let reportableOpened = false;
    for (const testId of others) {
        const sharedId = testId.replace('shared-catalog-open-', '');
        if (mineIds.has(sharedId)) continue;
        supplementFor = sharedId;
        await page.click(tid('shared-detail-close'));
        await page.waitForSelector(tid('shared-catalog-tab-mine'), { timeout: 20000 });
        await page.click(tid('shared-catalog-tab-all')).catch(() => {});
        await page.waitForSelector(tid(testId), { timeout: 20000 });
        const [detail] = await Promise.all([
            page.waitForResponse(
                (r) =>
                    r.request().method() === 'GET' &&
                    new URL(r.url()).pathname.endsWith(`/shared-assignments/${sharedId}`),
                { timeout: 20000 },
            ),
            page.click(tid(testId)),
        ]);
        await page.waitForSelector(tid('shared-detail-url'), { timeout: 20000 });
        const json = await detail.json().catch(() => ({}));
        if (!json.isMine) {
            reportableOpened = true;
            break;
        }
        mineIds.add(sharedId);
        log('0108: skipped own post', sharedId);
    }
    if (!reportableOpened) throw new Error('no public post by another teacher on stg to report');

    // 0108: 補足資料のリンクを押したときの確認のダイアログ。
    await page.click(tid('shared-detail-url'));
    await page.waitForSelector(tid('shared-detail-url-open'), { timeout: 10000 });
    await record('0108-supplementary-url-confirm', 'shared-detail-url-open');
    await page.click(tid('shared-detail-url-cancel'));
    await page.waitForSelector(tid('shared-detail-url-open'), { state: 'detached', timeout: 10000 });

    // 0109: 通報のダイアログ（送らずにキャンセルする）。
    await page.click(tid('shared-detail-more-menu'));
    await page.click(tid('shared-detail-report'));
    await page.waitForSelector(tid('shared-report-reason'), { timeout: 10000 });
    await page.mouse.move(WIDTH - 10, 10);
    await record('0109-report-dialog', 'shared-report-submit');
    await page.click(tid('shared-report-cancel'));
    await sleep(500);
    supplementFor = null;

    // 0110・0111: 自分の限定公開の投稿を取り下げる（確認のダイアログと、そのあとのトースト）。
    await unlistMine({
        onDialog: async () => {
            await page.mouse.move(WIDTH - 10, 10);
            await record('0110-unlist-confirm', 'shared-unlist-confirm');
        },
        onDone: async () => {
            // もう取り下げたので、0111 の撮影で止まっても片付けで取り下げ直さない
            // （取り下げた投稿の⋮には「取り下げる」が無く、片付けが空振りする）。
            posted = false;
            // 取り下げると［自分の投稿］の一覧に戻る。
            await page.waitForSelector(tid('shared-catalog-tab-mine'), { timeout: 20000 });
            await page.mouse.move(WIDTH - 10, 10);
            await record('0111-unlist-done', null);
        },
    });
    ok = true;
} catch (e) {
    log('ERROR:', e.message);
    await page.screenshot({ path: resolve(REPO_ROOT, 'tmp', 'assignment-sharing-docs-failure.png') }).catch(() => {});
} finally {
    if (posted) {
        // 片付け: 限定公開の投稿を取り下げる。
        try {
            // 開いている詳細がほかの人の投稿（0108・0109）のこともあるので、いつも自分の投稿を開き直す。
            // 確認のダイアログは後ろを背景でおおうので、0108・0109 の途中で止まったときは先に閉じる。
            for (const cancel of [
                'shared-detail-url-cancel',
                'shared-report-cancel',
                'shared-form-cancel',
                'shared-unlist-cancel',
            ]) {
                if (await page.$(tid(cancel))) await page.click(tid(cancel));
            }
            await unlistMine();
            log('cleanup: unlisted the limited post');
        } catch (e) {
            log('cleanup: could not unlist the limited post:', e.message);
        }
    }
    await archiveTestClasses();
    await browser.close();
}

const fits = Object.entries(results).map(([name, m]) => {
    const buttonOk = m.button ? m.button.fits : true;
    const pageOk = m.page.scrollHeight <= m.page.clientHeight;
    log(
        `${name}: button ${m.button ? `${m.button.bottom}px` : '-'} / page ${m.page.scrollHeight}/${m.page.clientHeight}`,
        buttonOk && pageOk ? 'R6 OK' : 'R6 NG',
    );
    return buttonOk && pageOk;
});
process.exit(ok && fits.every(Boolean) ? 0 : 1);
