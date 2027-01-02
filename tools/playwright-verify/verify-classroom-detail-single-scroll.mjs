// The assignment detail's［説明］tab scrolls in one place only (#3434).
//
// At the lesson PC size (1300x600) the page editor (left) and the student-view
// preview (right) used to scroll inside their own frames, and the preview's body
// scrolled again inside the right pane: the teacher could not tell which part
// to wheel to see the rest. Now the area under the「✕ ＋ 課題名」row (which holds
// ［課題を保存］) is the only frame that scrolls.
//
// The classroom API is stubbed with page.route, so no login or stg data is
// needed — only the dev server.
//
//   node verify-classroom-detail-single-scroll.mjs
//   BASE=http://localhost:8621 node verify-classroom-detail-single-scroll.mjs
//   PREFIX=before node verify-classroom-detail-single-scroll.mjs   # name the tmp/ shots
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE || "http://localhost:8601";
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
// c1: two short pages. c2: a long first page, like a standard assignment.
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
const ctx = await browser.newContext({
    viewport: { width: 1300, height: 600 },
    locale: "ja-JP",
});
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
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
        path: resolve(SHOT_DIR, `issue-3434-${PREFIX}-${name}.png`),
    });

// Every frame inside the teacher modal that scrolls vertically right now. A text
// area scrolls its own text, which is how a text field works, so it is not counted.
const scrollers = () =>
    page.evaluate(() => {
        const root = document.querySelector(
            '[data-testid="classroom-teacher-modal"]',
        );
        const out = [];
        for (const el of [root, ...root.querySelectorAll("*")]) {
            if (el.tagName === "TEXTAREA") continue;
            if (!/(auto|scroll)/.test(getComputedStyle(el).overflowY)) continue;
            if (el.scrollHeight <= el.clientHeight + 1) continue;
            out.push({
                name: `${el.tagName.toLowerCase()}.${String(el.className)
                    .split(" ")[0]
                    .replace(/_[A-Za-z0-9-]+$/, "")}`,
                testid: el.dataset.testid || null,
                size: `${el.scrollHeight}/${el.clientHeight}`,
            });
        }
        const se = document.scrollingElement;
        const save = document.querySelector(
            '[data-testid="classroom-assignment-save"]',
        );
        return {
            out,
            pageScrolls: se.scrollHeight > se.clientHeight,
            saveBottom: save
                ? Math.round(save.getBoundingClientRect().bottom)
                : null,
            vh: window.innerHeight,
        };
    });
const describe = (s) =>
    `${s.out.map((o) => `${o.name}[${o.testid || ""}] ${o.size}`).join(", ") || "none"} page=${s.pageScrolls ? "SCROLLS" : "no scroll"} save=${s.saveBottom}/${s.vh}`;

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
const openDescription = async (id) => {
    await page.locator(tid(`classroom-board-row-toggle-${id}`)).click();
    await page.locator(tid(`classroom-board-open-${id}`)).click();
    await page.waitForSelector(tid("classroom-phase-teacher-detail"), {
        timeout: 20000,
    });
    await page.waitForTimeout(1000);
    await page.locator(tid("classroom-tab-description")).click();
    await page.waitForTimeout(800);
};
const backToBoard = async () => {
    await page.locator(tid("classroom-breadcrumb-assignments")).click();
    await page.waitForSelector(tid("classroom-board"), { timeout: 20000 });
    if (await page.$(tid("classroom-board-tab-classwork")))
        await page.locator(tid("classroom-board-tab-classwork")).click();
    await page.waitForTimeout(500);
};
// At most one frame scrolls, the page itself does not, and［課題を保存］is on the screen.
const check = async (label, name) => {
    const s = await scrollers();
    record(
        label,
        s.out.length <= 1 &&
            !s.pageScrolls &&
            s.saveBottom !== null &&
            s.saveBottom <= s.vh,
        describe(s),
    );
    await shot(name);
    return s;
};

try {
    await page.goto(
        `${BASE}/?no_beforeunload=1&locale=ja&devlogin=stub-token`,
        { waitUntil: "load" },
    );
    await page.waitForTimeout(3000);
    await page.addStyleTag({
        content:
            "#webpack-dev-server-client-overlay { display: none !important; }",
    });
    await openBoard();

    await openDescription("c1");
    await check("1300x600 short pages: one scroll at most", "short-1300");
    await backToBoard();

    await openDescription("c2");
    const s = await check(
        "1300x600 long page: one scroll at most",
        "long-1300",
    );
    // The one frame is the area under the ✕ row, and scrolling it reaches the end
    // of both columns.
    const single =
        s.out.length === 1 && s.out[0].testid === "classroom-detail-two-pane";
    record(
        "1300x600 long page: the frame is the area under the ✕ row",
        single,
        describe(s),
    );
    const reach = await page.evaluate(() => {
        const frame = document.querySelector(
            '[data-testid="classroom-detail-two-pane"]',
        );
        frame.scrollTop = frame.scrollHeight;
        const bottom = frame.getBoundingClientRect().bottom;
        const addPage = document.querySelector(
            '[data-testid="classroom-assignment-add-page"]',
        );
        const start = document.querySelector(
            '[data-testid="classroom-description-preview-start"]',
        );
        return {
            addPage: addPage
                ? Math.round(addPage.getBoundingClientRect().bottom - bottom)
                : null,
            start: start
                ? Math.round(start.getBoundingClientRect().bottom - bottom)
                : null,
        };
    });
    record(
        "1300x600 long page: scrolled to the end, both columns end on the screen",
        reach.start !== null &&
            reach.start <= 1 &&
            (reach.addPage === null || reach.addPage <= 1),
        JSON.stringify(reach),
    );
    await shot("long-1300-end");

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(500);
    await check("1920x1080 long page: one scroll at most", "long-1920");
} finally {
    await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
