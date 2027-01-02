// The description tab of an assignment made from a standard assignment (#3037・EPIC #2086)
// at the lesson PC size (1300x600). The classroom API is stubbed with page.route, so no login
// or stg data is needed — only the dev server (which serves the repository's assignments/).
//
// The assignment keeps the version in the repository's catalog. A newer version of the unit is
// stubbed on top of it (index.json and its assignment.json, with one more lesson), so the tab
// shows the notice of the new version whatever versions the repository has. Checks the materials
// (the teacher one tagged「先生だけ」), the id and version in the advanced settings, the
// differences, and that［新しい版の内容にする］changes only the editor until［課題を保存］sends
// the new version. Measures (R6) the bottom of［課題を保存］and that the page and the modal's
// main do not scroll.
// Takes the docs screenshots with DOCS_SHOTS=1.
//
//   node verify-classroom-standard-description.mjs                 # headless, asserts
//   DOCS_SHOTS=1 node verify-classroom-standard-description.mjs    # + docs/classroom/screenshots
//   LOCALE=ja-Hira node verify-classroom-standard-description.mjs  # ひらがなで測る
//   BASE=http://localhost:8621 node verify-classroom-standard-description.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://localhost:8601';
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp');
const DOCS_DIR = resolve(REPO_ROOT, 'docs/classroom/screenshots');
const LOCALE = process.env.LOCALE || 'ja';
const DOCS_SHOTS = process.env.DOCS_SHOTS === '1' && LOCALE === 'ja';
const VIEWPORT = { width: 1300, height: 600 };
mkdirSync(SHOT_DIR, { recursive: true });

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();
// This standard assignment has a teacher script and no starter.
const UNIT = 'kyou-kara-programmer';
const TIME = 'first-step';
const ID = `${UNIT}-${TIME}`;
const ADDED_LESSON = 'blocks-l2';
const fetchJson = async (path) => {
    const res = await fetch(`${BASE}/assignments/${path}`);
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    return res.json();
};
const index = await fetchJson('index.json');
const unit = index.units.find((u) => u.name === UNIT);
const OLD = unit.version;
const NEW = OLD.replace(/\d+$/, (n) => String(Number(n) + 1));
const newAssignment = await fetchJson(`${UNIT}/v${OLD}/${TIME}/assignment.json`);
newAssignment.version = NEW;
newAssignment.lessons[0].lessons.push(ADDED_LESSON);
unit.version = NEW;
unit.times.find((t) => t.name === TIME).contentVersion = NEW;
const source = { id: ID, version: OLD };
const classrooms = [
    {
        classroomId: 'c1',
        className: '技術',
        assignmentName: 'はじめの一歩（スモウルビーの地図と最初の 5 分）',
        joinCode: 'abc234',
        studentCount: 30,
        googleClassroomCourseId: null,
        coTeacherEmails: [],
        groupId: 'g1',
        topic: null,
        hasAssignment: true,
        status: 'active',
        role: 'owner',
        sortDate: iso(now - 2 * DAY),
        createdAt: iso(now - 10 * DAY),
        expiresAt: iso(now + 80 * DAY),
        meshGroupLimit: 6,
        standardSource: source,
    },
];
const pages = [
    {
        text:
            'はじめの一歩（スモウルビーの地図と最初の 5 分）\n' +
            '*めあて*: スモウルビーの画面の部分の名前と、ヒントを見ながら進めるレッスンの進め方を知る。',
    },
];
const put = [];

const results = [];
const record = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`);
};

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false', args: ['--disable-dev-shm-usage'] });
const ctx = await browser.newContext({ viewport: VIEWPORT, locale: 'ja-JP' });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
// ここに用意の無い口は空で答える（プレビュー・stg では、にせのトークンが 401 になってログアウトするため）。
await page.route((url) => /classroom/.test(url.host), (r) => r.fulfill({ json: {} }));
await page.route('**/notifications', (r) => r.fulfill({ json: { notifications: [], unreadCount: 0 } }));
await page.route('**/kick-requests/pending', (r) => r.fulfill({ json: { requests: [] } }));
await page.route(/\/kick-requests/, (r) => r.fulfill({ json: { requests: [] } }));
await page.route('**/classroom-groups', (r) =>
    r.fulfill({
        json: {
            groups: [{ groupId: 'g1', name: '技術', year: 2026, section: '2年1組', status: 'active', schemaVersion: 2, topics: [] }],
        },
    }),
);
await page.route('**/classroom-groups/migrate', (r) => r.fulfill({ json: { migrated: 0 } }));
await page.route('**/classrooms?**', (r) => r.fulfill({ json: { classrooms } }));
await page.route(/\/classrooms$/, (r) => r.fulfill({ json: { classrooms } }));
await page.route(/\/classrooms\/c1$/, (r) => r.fulfill({ json: classrooms[0] }));
await page.route(/\/classrooms\/c1\/(members|submissions)$/, (r) => r.fulfill({ json: { members: [], submissions: [] } }));
await page.route(/\/classrooms\/c1\/assignment$/, (r) => {
    if (r.request().method() === 'PUT') {
        const body = r.request().postDataJSON();
        put.push(body);
        if (body.standardSource) classrooms[0].standardSource = body.standardSource;
        if (body.pages) pages.splice(0, pages.length, ...body.pages);
        return r.fulfill({ json: { imageUploadUrls: [], starterUploadUrl: null } });
    }
    return r.fulfill({ json: { assignment: { pages }, standardSource: classrooms[0].standardSource } });
});

await page.route('**/assignments/index.json', (r) => r.fulfill({ json: index }));
await page.route(`**/assignments/${UNIT}/v${NEW}/${TIME}/assignment.json`, (r) => r.fulfill({ json: newAssignment }));

const tid = (id) => `[data-testid="${id}"]`;
const shot = async (name, docsName) => {
    await page.screenshot({ path: resolve(SHOT_DIR, `issue-3037-${name}${LOCALE === 'ja' ? '' : `-${LOCALE}`}.png`) });
    if (DOCS_SHOTS && docsName) await page.screenshot({ path: resolve(DOCS_DIR, docsName) });
};
// R6: the bottom of［課題を保存］, and that the page and the modal's main do not scroll
// (the pages frame is a list the teacher makes longer, so it may scroll inside).
const BODY = '[data-testid="classroom-teacher-modal"] main';
const SAVE = '[data-testid="classroom-assignment-save"]';
const measure = () =>
    page.evaluate(
        ([bodySel, saveSel]) => {
            const se = document.scrollingElement;
            const body = document.querySelector(bodySel);
            const btn = document.querySelector(saveSel);
            const frame = document.querySelector('[data-testid="classroom-assignment-pages"]');
            return {
                bottom: btn ? Math.round(btn.getBoundingClientRect().bottom) : null,
                pageOk: se.scrollHeight <= se.clientHeight,
                bodyOk: body ? body.scrollHeight <= body.clientHeight : false,
                body: body ? `${body.scrollHeight}/${body.clientHeight}` : '-',
                frame: frame ? `${frame.scrollHeight}/${frame.clientHeight}` : '-',
            };
        },
        [BODY, SAVE],
    );
const r6 = (m) => `save bottom=${m.bottom}/${VIEWPORT.height} page=${m.pageOk ? 'no scroll' : 'SCROLLS'} main=${m.body} pages frame=${m.frame}`;
const r6ok = (m) => m.bottom !== null && m.bottom <= VIEWPORT.height && m.pageOk && m.bodyOk;
const text = (id) => page.$eval(tid(id), (el) => el.textContent).catch(() => null);

try {
    await page.goto(`${BASE}/?no_beforeunload=1&locale=${LOCALE}&devlogin=stub-token`, { waitUntil: 'load' });
    await page.waitForTimeout(3000);
    await page.addStyleTag({ content: '#webpack-dev-server-client-overlay { display: none !important; }' });
    await page.$eval(tid('classroom-teacher-menu-button'), (el) => el.click());
    await page.waitForTimeout(300);
    await page.$eval(tid('classroom-teacher-menu-class-list'), (el) => el.click());
    await page.waitForSelector(tid('classroom-class-open-g1'), { timeout: 20000 });
    await page.locator(tid('classroom-class-open-g1')).click();
    await page.waitForSelector(tid('classroom-board'), { timeout: 20000 });
    await page.locator(tid('classroom-board-tab-classwork')).click();
    await page.locator(tid('classroom-board-row-toggle-c1')).click();
    await page.locator(tid('classroom-board-open-c1')).click();
    await page.waitForSelector(tid('classroom-phase-teacher-detail'), { timeout: 20000 });
    await page.locator(tid('classroom-tab-description')).click();
    await page.waitForSelector(tid('classroom-standard-new-version'), { timeout: 20000 });
    await page.waitForSelector(tid('classroom-standard-materials'), { timeout: 20000 });
    await page.waitForTimeout(500);

    let m = await measure();
    const files = await page.$$eval(`${tid('classroom-standard-materials-files')} li`, (els) =>
        els.map((e) => ({ audience: e.getAttribute('data-audience'), text: e.textContent, href: e.querySelector('a').href })),
    );
    const teacher = files.filter((f) => f.audience === 'teacher');
    record(
        'notice of the new version and the materials',
        r6ok(m) && teacher.length === 1 && files.every((f) => f.href.includes(`/assignments/${UNIT}/v${OLD}/${TIME}/`)),
        `${r6(m)} notice=${await text('classroom-standard-new-version')} files=${files.map((f) => f.text).join(' / ')}`,
    );
    const previewNote = await text('classroom-description-preview-teacher-files');
    const previewText = await text('classroom-description-preview-text');
    record(
        'the student preview has no teacher material',
        !!previewNote && !/teacher/.test(previewText || ''),
        `note=${previewNote}`,
    );
    await shot('description', '0269-detail-standard-new-version.png');

    await page.locator(tid('classroom-standard-diff-toggle')).click();
    await page.waitForSelector(tid('classroom-standard-diff'), { timeout: 20000 });
    m = await measure();
    record('the differences', r6ok(m), `${r6(m)} diff=${await text('classroom-standard-new-version')}`);
    await shot('description-diff', '0270-detail-standard-diff.png');

    await page.locator(tid('classroom-assignment-advanced-toggle')).click();
    await page.waitForSelector(tid('classroom-assignment-standard-source'));
    const setting = await text('classroom-assignment-standard-source');
    m = await measure();
    record('advanced settings: the id and version', r6ok(m) && setting.includes(ID) && setting.includes(OLD), `${r6(m)} ${setting}`);
    await shot('description-advanced', '0271-detail-standard-advanced.png');
    // Closed with its toggle: Escape hides the whole class management (#3220).
    await page.locator(tid('classroom-assignment-advanced-toggle')).click();

    // #3427: asked first in a dialog;［キャンセル］changes nothing,［置きかえる］puts the new version in.
    await page.locator(tid('classroom-standard-apply')).click();
    await page.waitForSelector(tid('classroom-standard-apply-confirm'), { timeout: 5000 });
    await page.waitForTimeout(500); // the dialog's opening animation
    const question = await text('classroom-standard-apply-confirm');
    const focused = await page.evaluate(() => document.activeElement && document.activeElement.dataset.testid);
    await shot('description-apply-confirm', '0273-detail-standard-apply-confirm.png');
    await page.locator(tid('classroom-standard-apply-cancel')).click();
    await page.waitForSelector(tid('classroom-standard-apply-confirm'), { state: 'detached', timeout: 5000 });
    record(
        'use the new version: asked first;［キャンセル］changes nothing',
        focused === 'classroom-standard-apply-ok' &&
            put.length === 0 &&
            !!(await page.$(tid('classroom-standard-new-version'))) &&
            !(await page.$(tid('classroom-standard-applied'))),
        `dialog=${question} focus=${focused} PUT=${put.length}`,
    );
    await page.locator(tid('classroom-standard-apply')).click();
    await page.waitForSelector(tid('classroom-standard-apply-confirm'), { timeout: 5000 });
    await page.locator(tid('classroom-standard-apply-ok')).click();
    await page.waitForSelector(tid('classroom-standard-applied'), { timeout: 20000 });
    await page.waitForTimeout(500);
    m = await measure();
    record(
        'use the new version: only the editor changes',
        r6ok(m) && put.length === 0 && !(await page.$(tid('classroom-standard-new-version'))),
        `${r6(m)} note=${await text('classroom-standard-applied')} PUT=${put.length}`,
    );
    await shot('description-applied');

    await page.locator(SAVE).click();
    await page.waitForFunction(() => !document.querySelector('[data-testid="classroom-standard-applied"]'), null, { timeout: 20000 });
    await page.waitForTimeout(500);
    const sent = put[0] && put[0].standardSource;
    record(
        '［課題を保存］keeps the new version',
        put.length === 1 && sent && sent.id === ID && sent.version === NEW && !/teacher/.test(JSON.stringify(put[0].pages)),
        `PUT standardSource=${JSON.stringify(sent)}`,
    );
} finally {
    await browser.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed at ${VIEWPORT.width}x${VIEWPORT.height} (${LOCALE})`);
process.exit(failed.length ? 1 : 0);
