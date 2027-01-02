// The archive confirmation of an assignment can be pressed at 1300x600 (#3465).
//
// On the lesson PC (1300x600), ⋮ →「課題をアーカイブ」shows a confirmation band
// under the description editor. The right column of the editor (the starter and
// 「▸ 詳しい設定」) ran out of the editor's frame and lay over the band, so the
// toggle took the click and［アーカイブする］did nothing. Since the［説明］tab
// scrolls in one frame (#3434) the columns are as tall as their content and the
// band is under them. What was still left: the confirm box opens from
// scaleY(0.5), so scrolling to the box right after it appeared stopped half
// its height short and its buttons stayed under the bottom of the frame. The
// detail now scrolls to the footer around the box instead.
//
// For each tab (［説明］with short pages and a long page,［メンバー］) this opens
// the confirmation, checks that nothing lies over［キャンセル］and［アーカイブする］
// (the element at the middle of each button is the button), presses［キャンセル］
// and then［アーカイブする］with real clicks, and checks that the archive request
// (DELETE /classrooms/<id>) is sent.
//
// The classroom API is stubbed with page.route, so no login or stg data is
// needed — only the dev server.
//
//   node verify-classroom-archive-confirm.mjs
//   BASE=http://localhost:8621 node verify-classroom-archive-confirm.mjs
//   LOCALE=ja-Hira node verify-classroom-archive-confirm.mjs   # hiragana (default ja)
//   VIEWPORTS=1300x600,1300x900 node verify-classroom-archive-confirm.mjs
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE || "http://localhost:8601";
const LOCALE = process.env.LOCALE || "ja";
const VIEWPORTS = (process.env.VIEWPORTS || "1300x600")
    .split(",")
    .map((v) => v.split("x").map(Number));
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SHOT_DIR = process.env.SHOT_DIR || resolve(REPO_ROOT, "tmp");
const PREFIX = process.env.PREFIX || "after";
mkdirSync(SHOT_DIR, { recursive: true });

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const classroom = (over) => ({
    className: "技術",
    studentCount: 40,
    googleClassroomCourseId: null,
    coTeacherEmails: [],
    groupId: "g1",
    topic: null,
    hasAssignment: true,
    status: "active",
    role: "owner",
    createdAt: iso(now - 10 * DAY),
    expiresAt: iso(now + 80 * DAY),
    meshGroupLimit: 6,
    ...over,
});
const classrooms = [
    classroom({
        classroomId: "c1",
        assignmentName: "ねこを動かそう",
        joinCode: "abc234",
        sortDate: iso(now - 2 * DAY),
    }),
    classroom({
        classroomId: "c2",
        assignmentName: "チャットを作ろう",
        joinCode: "kx7p2m",
        sortDate: iso(now - 9 * DAY),
    }),
];
// c1: two short pages (the right column is taller than the pages). c2: a long
// first page, like a standard assignment.
const longText = Array.from(
    { length: 14 },
    (_, i) =>
        `${i + 1} 行目: ねこが 10 歩ずつ動くようにしよう。できたら、はしで跳ね返るようにしよう。`,
).join("\n");
const pagesFor = (id) =>
    id === "c2"
        ? [
              { text: longText },
              { text: "2 ページ目: 音を鳴らしてみよう。" },
              { text: "3 ページ目: まとめ。" },
          ]
        : [
              {
                  text: "ねこが 10 歩ずつ動くようにしよう。\nできたら、はしで跳ね返るようにしよう。",
              },
              { text: "2 ページ目: 音を鳴らしてみよう。" },
          ];
const members = Array.from({ length: 24 }, (_, i) => ({
    memberId: `seat-${String(i + 1).padStart(2, "0")}`,
    displayName: `なまえ${i + 1}`,
    lastActiveAt: iso(now - 60 * 1000),
}));

const results = [];
const record = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail}`);
};

const browser = await chromium.launch({
    headless: process.env.HEADLESS !== "false",
    args: ["--disable-dev-shm-usage"],
});
const [firstWidth, firstHeight] = VIEWPORTS[0];
const ctx = await browser.newContext({
    viewport: { width: firstWidth, height: firstHeight },
    locale: "ja-JP",
});
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
const deleted = [];
// ここに用意の無い口は空で答える（プレビュー・stg では、にせのトークンが 401 になってログアウトするため）。
await page.route((url) => /classroom/.test(url.host), (r) => r.fulfill({ json: {} }));
await page.route("**/notifications", (r) =>
    r.fulfill({ json: { notifications: [], unreadCount: 0 } }),
);
await page.route(/\/kick-requests/, (r) =>
    r.fulfill({ json: { requests: [] } }),
);
await page.route("**/classroom-groups", (r) =>
    r.fulfill({
        json: {
            groups: [
                {
                    groupId: "g1",
                    name: "技術",
                    year: 2026,
                    section: "2年1組",
                    status: "active",
                    schemaVersion: 2,
                    topics: [],
                },
            ],
        },
    }),
);
await page.route("**/classroom-groups/migrate", (r) =>
    r.fulfill({ json: { migrated: 0 } }),
);
await page.route("**/classrooms?**", (r) =>
    r.fulfill({ json: { classrooms } }),
);
await page.route(/\/classrooms$/, (r) => r.fulfill({ json: { classrooms } }));
await page.route(/\/classrooms\/c\d$/, (r) => {
    const id = r
        .request()
        .url()
        .match(/\/classrooms\/(c\d)$/)[1];
    if (r.request().method() === "DELETE") {
        deleted.push(id);
        return r.fulfill({ json: { ok: true } });
    }
    return r.fulfill({ json: classrooms.find((c) => c.classroomId === id) });
});
await page.route(/\/classrooms\/c\d\/members$/, (r) =>
    r.fulfill({ json: { members } }),
);
await page.route(/\/classrooms\/c\d\/submissions$/, (r) =>
    r.fulfill({ json: { submissions: [] } }),
);
await page.route(/\/classrooms\/c\d\/assignment$/, (r) => {
    const id = r
        .request()
        .url()
        .match(/\/classrooms\/(c\d)\/assignment$/)[1];
    return r.fulfill({ json: { assignment: { pages: pagesFor(id) } } });
});

const tid = (id) => `[data-testid="${id}"]`;
const shot = (name) =>
    page.screenshot({
        path: resolve(SHOT_DIR, `issue-3465-${PREFIX}-${name}.png`),
    });

const openBoard = async () => {
    await page.$eval(tid("classroom-teacher-menu-button"), (el) => el.click());
    await page.waitForTimeout(300);
    await page.$eval(tid("classroom-teacher-menu-class-list"), (el) =>
        el.click(),
    );
    await page.locator(tid("classroom-class-open-g1")).click();
    await page.waitForSelector(tid("classroom-board"), { timeout: 20000 });
    await page.locator(tid("classroom-board-tab-classwork")).click();
    await page.waitForTimeout(500);
};
const openAssignment = async (id, tab) => {
    await page.locator(tid(`classroom-board-row-toggle-${id}`)).click();
    await page.locator(tid(`classroom-board-open-${id}`)).click();
    await page.waitForSelector(tid("classroom-phase-teacher-detail"), {
        timeout: 20000,
    });
    await page.waitForTimeout(1000);
    await page.locator(tid(`classroom-tab-${tab}`)).click();
    await page.waitForTimeout(800);
};
const backToBoard = async () => {
    if (await page.$(tid("classroom-phase-teacher-detail"))) {
        await page.locator(tid("classroom-breadcrumb-assignments")).click();
    }
    await page.waitForSelector(tid("classroom-board"), { timeout: 20000 });
    if (await page.$(tid("classroom-board-tab-classwork")))
        await page.locator(tid("classroom-board-tab-classwork")).click();
    await page.waitForTimeout(500);
};
const openConfirm = async () => {
    await page.locator(tid("classroom-detail-more-menu")).click();
    await page.locator(tid("classroom-delete-classroom")).click();
    await page.waitForSelector(tid("classroom-delete-confirm"), {
        timeout: 10000,
    });
    // The band scrolls itself into view smoothly.
    await page.waitForTimeout(1000);
};
// The element at the middle of each button is the button (or inside it), and
// the button is on the screen.
const covered = () =>
    page.evaluate(() =>
        ["classroom-delete-cancel", "classroom-delete-confirm"].map((id) => {
            const el = document.querySelector(`[data-testid="${id}"]`);
            const r = el.getBoundingClientRect();
            const x = r.left + r.width / 2;
            const y = r.top + r.height / 2;
            const onScreen =
                r.top >= 0 &&
                r.bottom <= window.innerHeight &&
                r.left >= 0 &&
                r.right <= window.innerWidth;
            const hit = document.elementFromPoint(x, y);
            const ok = onScreen && !!hit && el.contains(hit);
            const who = hit
                ? hit.dataset.testid ||
                  `${hit.tagName.toLowerCase()}.${String(hit.className).split(" ")[0]}`
                : "nothing";
            return {
                id,
                ok,
                detail: `${id}: ${ok ? "free" : `covered by ${who}`} y=${Math.round(r.top)}-${Math.round(r.bottom)}`,
            };
        }),
    );

const checkCase = async (label, id, tab, name) => {
    await openAssignment(id, tab);
    await openConfirm();
    const hits = await covered();
    record(
        `${label}: nothing lies over［キャンセル］［アーカイブする］`,
        hits.every((h) => h.ok),
        hits.map((h) => h.detail).join(", "),
    );
    await shot(name);
    // ［キャンセル］closes the band.
    await page.locator(tid("classroom-delete-cancel")).click({ timeout: 3000 });
    const closed = (await page.$(tid("classroom-delete-confirm"))) === null;
    record(`${label}:［キャンセル］closes the band`, closed, "");
    // ［アーカイブする］sends the archive request (a real click fails when
    // something else would take it).
    await openConfirm();
    const before = deleted.length;
    let clickError = "";
    try {
        await page
            .locator(tid("classroom-delete-confirm"))
            .click({ timeout: 3000 });
    } catch (e) {
        clickError =
            e.message.split("\n").find((l) => /intercepts/.test(l)) ||
            e.message.split("\n")[0];
    }
    await page.waitForTimeout(800);
    record(
        `${label}:［アーカイブする］sends DELETE /classrooms/${id}`,
        deleted.length === before + 1 && deleted[deleted.length - 1] === id,
        clickError || `deleted=${JSON.stringify(deleted.slice(before))}`,
    );
    await backToBoard();
};

try {
    await page.goto(
        `${BASE}/?no_beforeunload=1&locale=${LOCALE}&devlogin=stub-token`,
        { waitUntil: "load" },
    );
    await page.waitForTimeout(3000);
    await page.addStyleTag({
        content:
            "#webpack-dev-server-client-overlay { display: none !important; }",
    });
    await openBoard();
    for (const [width, height] of VIEWPORTS) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(500);
        const size = `${width}x${height} ${LOCALE}`;
        await checkCase(
            `${size}［説明］short pages`,
            "c1",
            "description",
            `${width}x${height}-${LOCALE}-description-short`,
        );
        await checkCase(
            `${size}［説明］long page`,
            "c2",
            "description",
            `${width}x${height}-${LOCALE}-description-long`,
        );
        await checkCase(
            `${size}［メンバー］`,
            "c1",
            "members",
            `${width}x${height}-${LOCALE}-members`,
        );
    }
} finally {
    await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
