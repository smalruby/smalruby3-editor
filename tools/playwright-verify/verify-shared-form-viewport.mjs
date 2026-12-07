// 「この課題を共有」の全体公開のフォーム (#2791) を 1300×600 で開き、R6 を測る:
// ［共有する］の下端 (getBoundingClientRect().bottom <= 600)、CC BY の同意のチェックボックスの位置、
// スクロールする本文の scrollHeight / clientHeight。この端末に表示名を覚えていない状態（#3013 R7）で、
// 全体公開を選んだ直後（「詳しい設定」は閉じて始まる）と、開いたとき（ボタンの行が下に固定されて
// 見えるか）を測る。続けて、限定公開で共有した投稿を「みんなの課題に公開する」で広げるフォーム
// （#3013 R11）も測り、測ったら取り下げる。全体公開の共有はしない。
// 「詳しい設定」を開いたときに、https でない補足資料の URL で欄の文と枠が赤くなるか（#3015）も確かめる。
// 最後に、作ったクラス（と前に失敗した実行で残った同じ頭のクラス）をアーカイブする。
//
// Requires the dev server + the stg classroom API (DEV_BYPASS_TOKEN in .env).
//
//   node verify-shared-form-viewport.mjs
//
// Env: HEADLESS / CHANNEL / BASE_URL / LOCALE (default ja-JP) / SHOT (docs screenshot path) /
//      SHOT_URL_ERROR (screenshot of the URL input error)
import { chromium } from "playwright";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const log = (...a) => console.log("[shared-form]", ...a);
const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..", "..");
const SHOTS = resolve(__dirname, ".screenshots");
mkdirSync(SHOTS, { recursive: true });

const envText = readFileSync(resolve(REPO_ROOT, ".env"), "utf8");
const tokenMatch = envText.match(/^DEV_BYPASS_TOKEN=(.+)$/m);
const DEV_TOKEN = tokenMatch
    ? tokenMatch[1].trim().replace(/^"|"$/g, "")
    : null;
if (!DEV_TOKEN) throw new Error("DEV_BYPASS_TOKEN missing in .env");

const BASE_URL = process.env.BASE_URL || "http://localhost:8601";
const TEACHER_URL = `${BASE_URL}/?no_beforeunload=1&devlogin=${encodeURIComponent(DEV_TOKEN)}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tid = (id) => `[data-testid="${id}"]`;
const STAMP = `${Date.now()}`.slice(-6);
// テスト用のクラス名の頭。最後にこの頭のクラスをアーカイブして片付ける。
const CLASS_PREFIX = "共有フォーム検証-";

const launchOpts = { headless: process.env.HEADLESS !== "false" };
if (process.env.CHANNEL) launchOpts.channel = process.env.CHANNEL;
const browser = await chromium.launch(launchOpts);
const page = await browser.newPage({
    viewport: { width: 1300, height: 600 },
    locale: process.env.LOCALE || "ja-JP",
});
page.on("pageerror", (e) => log("[pageerror]", e.message));

// ［共有する］の下端・同意の位置と、それを含むスクロールする祖先（本文）の高さ。
const measure = () =>
    page.evaluate(() => {
        const submit = document.querySelector(
            '[data-testid="shared-form-submit"]',
        );
        const consent = document.querySelector(
            '[data-testid="shared-form-consent"]',
        );
        const consentRect = consent.getBoundingClientRect();
        const submitRect = submit.getBoundingClientRect();
        // 同意がスクロールせずに見えるか: 画面の中で、スクロールする本文の枠の中にあり、
        // 下に固定したボタンの行（formFooter）に隠れていないこと。
        const footer =
            submit.closest('[class*="form-footer"]') || submit.parentElement;
        const footerTop = footer.getBoundingClientRect().top;
        const describe = (el) =>
            el.id
                ? `#${el.id}`
                : el.dataset.testid
                  ? `[data-testid="${el.dataset.testid}"]`
                  : `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]}`;
        const scrollers = [];
        for (let el = submit.parentElement; el; el = el.parentElement) {
            const oy = getComputedStyle(el).overflowY;
            if (oy === "auto" || oy === "scroll") {
                scrollers.push({
                    selector: describe(el),
                    scrollHeight: el.scrollHeight,
                    clientHeight: el.clientHeight,
                    bottom: Math.round(el.getBoundingClientRect().bottom),
                });
            }
        }
        const advanced = document.querySelector(
            '[data-testid="shared-form-advanced"]',
        );
        const frame = document.querySelector('[class*="board-screen"]');
        return {
            submitBottom: Math.round(submitRect.bottom),
            submitSelector: '[data-testid="shared-form-submit"]',
            consentTop: Math.round(consentRect.top),
            consentBottom: Math.round(consentRect.bottom),
            consentSelector: '[data-testid="shared-form-consent"]',
            consentVisible:
                consentRect.top >= 0 &&
                consentRect.bottom <= footerTop &&
                scrollers.every((sc) => consentRect.bottom <= sc.bottom),
            advancedOpen: advanced ? advanced.open : null,
            authorName: document.querySelector(
                '[data-testid="shared-form-author-name"]',
            ).value,
            frame: frame
                ? {
                      selector: "[class*=board-screen]",
                      scrollHeight: frame.scrollHeight,
                      clientHeight: frame.clientHeight,
                  }
                : null,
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
        await page.goto(TEACHER_URL, { waitUntil: "domcontentloaded" });
        await page.waitForSelector('[class*="gui_editor-wrapper"]', {
            timeout: 60000,
        });
        await sleep(1000);
        await page.click(tid("settings-menu"));
        await sleep(300);
        await page.click(tid("settings-classroom-management"));
        await page.waitForSelector(tid("classroom-phase-teacher-class-list"), {
            timeout: 30000,
        });
        await sleep(1500);
        const groupIds = await page.$$eval(
            '[data-testid^="classroom-class-card-"]',
            (els, prefix) =>
                els
                    .filter((el) => el.textContent.includes(prefix))
                    .map((el) =>
                        el.dataset.testid.replace("classroom-class-card-", ""),
                    ),
            CLASS_PREFIX,
        );
        for (const gid of groupIds) {
            await page.click(tid(`classroom-class-settings-open-${gid}`));
            await page.waitForSelector(
                tid("classroom-class-settings-archive"),
                { timeout: 5000 },
            );
            // 1 回目で確認を出し、2 回目でアーカイブする
            await page.click(tid("classroom-class-settings-archive"));
            await page.waitForSelector(
                tid("classroom-class-settings-archive-confirm-message"),
                { timeout: 5000 },
            );
            await page.click(tid("classroom-class-settings-archive"));
            await page.waitForSelector(
                tid(`classroom-class-settings-open-${gid}`),
                {
                    state: "detached",
                    timeout: 15000,
                },
            );
            log("cleanup: archived class", gid);
        }
        if (groupIds.length === 0) log("cleanup: no test class to archive");
    } catch (e) {
        log("cleanup: could not archive the test class:", e.message);
    }
};

let ok = false;
try {
    await page.goto(TEACHER_URL, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[class*="gui_editor-wrapper"]', {
        timeout: 90000,
    });
    // 表示名を覚えていない状態から始める（#3013 R7。前は「詳しい設定」が開いて始まり、同意が隠れた）。
    await page.evaluate(() =>
        window.localStorage.removeItem("smalruby:sharedAuthorProfile"),
    );
    await sleep(1500);
    await page.click(tid("settings-menu"));
    await sleep(300);
    await page.click(tid("settings-classroom-management"));
    await page.waitForSelector(tid("classroom-phase-teacher-class-list"), {
        timeout: 60000,
    });

    await page.click(tid("classroom-class-create"));
    await page.fill(
        tid("classroom-class-create-name"),
        `${CLASS_PREFIX}${STAMP}`,
    );
    await page.fill(tid("classroom-class-create-count"), "5");
    await page.click(tid("classroom-class-create-submit"));
    await page.waitForSelector(tid("classroom-board"), { timeout: 30000 });
    // 「授業」のタブの［＋ 作成 ▾］→「課題」。
    await page.click(tid("classroom-board-tab-classwork"));
    await sleep(500);
    await page.click(tid("classroom-board-create-menu"));
    await page.click(tid("classroom-board-create"));
    await page.fill(
        tid("classroom-board-create-name"),
        `ねこあつめ入門${STAMP}`,
    );
    await page.click(tid("classroom-board-create-submit"));
    // 行を開いて［課題を開く］。作ったばかりの課題は説明タブで開く。説明のページを入れて保存する（共有には中身が要る）。
    const toggle = page
        .locator('[data-testid^="classroom-board-row-toggle-"]')
        .first();
    await toggle.waitFor({ timeout: 30000 });
    const id = (await toggle.getAttribute("data-testid")).replace(
        "classroom-board-row-toggle-",
        "",
    );
    if (!(await page.$(tid(`classroom-board-open-${id}`))))
        await toggle.click();
    await page.click(tid(`classroom-board-open-${id}`));
    await page.waitForSelector(tid("classroom-description-editor"), {
        timeout: 30000,
    });
    await page.fill(
        tid("classroom-assignment-page-text-0"),
        "ねこを10歩動かすプログラムを作ろう",
    );
    await page.click(tid("classroom-assignment-save"));
    await sleep(2000);
    await page.click(tid("classroom-close-row-close"));
    const row = page
        .locator('[data-testid^="classroom-board-row-menu-"]')
        .first();
    await row.waitFor({ timeout: 30000 });
    const classroomId = (await row.getAttribute("data-testid")).replace(
        "classroom-board-row-menu-",
        "",
    );
    await row.click();
    await page.click(tid(`classroom-board-share-${classroomId}`));
    await page.click(tid("classroom-share-mode-public"));
    await page.waitForSelector(tid("shared-form"), { timeout: 10000 });
    // 全体公開を選んだ直後（何も入れていない）を測る。
    await sleep(1500);

    const closed = await measure();
    log("closed:", JSON.stringify(closed));
    await page.screenshot({
        path: process.env.SHOT || resolve(SHOTS, "shared-form-1300x600.png"),
    });

    await page.click(tid("shared-form-advanced-toggle"));
    await sleep(300);
    const open = await measure();
    log("open:", JSON.stringify(open));
    await page.screenshot({
        path: resolve(SHOTS, "shared-form-1300x600-advanced.png"),
    });

    // 入力の誤り（#3015）: https でない URL で、欄の下の文と欄の枠が赤（$color-error = #c62828）になり、
    // aria-invalid / aria-describedby が付く。https に直すと元に戻る。
    const urlState = () =>
        page.evaluate(() => {
            const input = document.querySelector(
                '[data-testid="shared-form-url"]',
            );
            const error = document.querySelector(
                '[data-testid="shared-form-url-error"]',
            );
            const summary = document.querySelector(
                '[data-testid="shared-form-advanced-summary-url-error"]',
            );
            const describedBy = input.getAttribute("aria-describedby");
            return {
                invalid: input.getAttribute("aria-invalid"),
                describesError: Boolean(
                    error && describedBy && error.id === describedBy,
                ),
                border: getComputedStyle(input).borderTopColor,
                errorColor: error ? getComputedStyle(error).color : null,
                summaryColor: summary ? getComputedStyle(summary).color : null,
            };
        });
    const ERROR_RED = "rgb(198, 40, 40)";
    await page.fill(tid("shared-form-url"), "http://example.com");
    await sleep(200);
    const urlBad = await urlState();
    log("url error:", JSON.stringify(urlBad));
    await page.screenshot({
        path:
            process.env.SHOT_URL_ERROR ||
            resolve(SHOTS, "shared-form-1300x600-url-error.png"),
    });
    await page.fill(tid("shared-form-url"), "https://example.com");
    await sleep(200);
    const urlGood = await urlState();
    log("url fixed:", JSON.stringify(urlGood));
    await page.fill(tid("shared-form-url"), "");
    const urlErrorOk =
        urlBad.invalid === "true" &&
        urlBad.describesError &&
        urlBad.border === ERROR_RED &&
        urlBad.errorColor === ERROR_RED &&
        urlBad.summaryColor === ERROR_RED &&
        urlGood.invalid === null &&
        urlGood.border !== ERROR_RED &&
        urlGood.errorColor === null;

    // 限定公開で共有し、自分の投稿から「みんなの課題に公開する」を開く（#3013 R11）。
    await page.click(tid("classroom-share-mode-limited"));
    await page.click(tid("classroom-share-limited-submit"));
    await page.waitForSelector(tid("classroom-share-passcode"), {
        timeout: 30000,
    });
    await page.click(tid("classroom-share-done"));
    await page.waitForSelector(tid("classroom-board"), { timeout: 20000 });
    await page.click(tid("classroom-board-create-menu"));
    await page.click(tid("classroom-board-shared-catalog"));
    await page.waitForSelector(tid("shared-catalog"), { timeout: 20000 });
    await page.click(tid("shared-catalog-tab-mine"));
    await sleep(2000);
    const openMine = async () => {
        const button = await page.evaluateHandle((title) => {
            const buttons = Array.from(
                document.querySelectorAll(
                    '[data-testid^="shared-catalog-open-"]',
                ),
            );
            return buttons.find((b) => b.textContent.includes(title)) || null;
        }, `ねこあつめ入門${STAMP}`);
        await button.asElement().click();
        await page.waitForSelector(tid("shared-detail-more-menu"), {
            timeout: 20000,
        });
    };
    await openMine();
    await page.click(tid("shared-detail-more-menu"));
    await page.click(tid("shared-detail-broaden"));
    await page.waitForSelector(tid("shared-form"), { timeout: 10000 });
    await sleep(1000);
    const broaden = await measure();
    log("broaden:", JSON.stringify(broaden));
    await page.screenshot({
        path:
            process.env.SHOT_BROADEN ||
            resolve(SHOTS, "shared-form-1300x600-broaden.png"),
    });
    // 片付け: 広げずに戻り、限定公開の投稿を取り下げる。
    await page.click(tid("shared-form-cancel"));
    await sleep(1000);
    if (!(await page.$(tid("shared-detail-more-menu")))) await openMine();
    await page.click(tid("shared-detail-more-menu"));
    await page.click(tid("shared-detail-unlist"));
    await sleep(1500);
    log("cleanup: unlisted the limited post");

    const fits = (m) =>
        m.submitBottom <= 600 &&
        m.consentVisible &&
        m.scrollers.every((sc) => sc.scrollHeight <= sc.clientHeight);
    const closedOk = closed.advancedOpen === false && fits(closed);
    const broadenOk = broaden.advancedOpen === false && fits(broaden);
    // 開いたときは本文がスクロールしてよいが、［共有する］は下に固定されて見えること。
    const openOk = open.submitBottom <= 600;
    log(
        closedOk
            ? "R6 OK (public, right after choosing it)"
            : "R6 NG (public, right after choosing it)",
    );
    log(openOk ? "R6 OK (open: the button row stays visible)" : "R6 NG (open)");
    log(
        broadenOk
            ? "R6 OK (broaden a limited post)"
            : "R6 NG (broaden a limited post)",
    );
    log(
        urlErrorOk
            ? "input error OK (red text and frame, aria; back after https)"
            : "input error NG",
    );
    ok = closedOk && openOk && broadenOk && urlErrorOk;
} catch (e) {
    log("ERROR:", e.message);
    await page
        .screenshot({ path: resolve(SHOTS, "shared-form-failure.png") })
        .catch(() => {});
} finally {
    await archiveTestClasses();
    await browser.close();
    process.exit(ok ? 0 : 1);
}
