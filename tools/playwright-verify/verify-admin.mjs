// Smalruby Admin SPA (EPIC #1073) regression:
// login gate -> devlogin bypass -> section nav -> shared-assignments queue ->
// classrooms search -> restore tab -> bug-reports list (read-only) ->
// broadcasts: write -> check -> send -> resend without a reply -> cancel.
//
// The broadcasts start in the far future (no teacher on stg sees them) and every
// one this script sent is canceled at the end. It refuses to run on the prod API.
//
// Requires the stg AdminStack + bug-report stack (with ADMIN_GOOGLE_CLIENT_ID
// audience patch) deployed, and the dev bypass identity dev-admin@example.com
// registered in SmalrubyAdmins-stg (see docs/admin/operations.md).
//
//   # In the container (headless, default) — starts its own SPA dev server:
//   node verify-admin.mjs
//
//   # Reuse an already-running 8602 server:
//   REUSE_SERVER=1 node verify-admin.mjs
//
// Env: HEADLESS / CHANNEL / SLOWMO / KEEP_OPEN / BASE_URL / ADMIN_API /
// BUG_REPORT_API / REUSE_SERVER / ONLY=broadcasts (skip the other sections)
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const log = (...a) => console.log('[admin]', ...a);
const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const SHOTS = resolve(__dirname, '.screenshots');
mkdirSync(SHOTS, { recursive: true });

const envText = readFileSync(resolve(REPO_ROOT, '.env'), 'utf8');
const tokenMatch = envText.match(/^DEV_BYPASS_TOKEN=(.+)$/m);
const DEV_TOKEN = tokenMatch ? tokenMatch[1].trim().replace(/^"|"$/g, '') : null;
if (!DEV_TOKEN) throw new Error('DEV_BYPASS_TOKEN missing in .env');

const ADMIN_API = process.env.ADMIN_API || 'https://stg.admin.api.smalruby.app';
if (!new URL(ADMIN_API).hostname.startsWith('stg.')) {
    throw new Error('this script sends broadcasts to every teacher: run it on stg only');
}
const BUG_REPORT_API = process.env.BUG_REPORT_API || 'https://stg.bug-report.api.smalruby.app';
const BASE_URL = process.env.BASE_URL || 'http://localhost:8602';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const assert = (cond, msg) => {
    if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
    log('OK:', msg);
};

// --- Preflight: the API must accept the bypass identity (403 = unregistered) ---
{
    const res = await fetch(`${ADMIN_API}/admin/me`, {
        headers: { Authorization: `Bearer ${DEV_TOKEN}` },
    });
    if (res.status === 403) {
        throw new Error(
            'dev-admin@example.com is not in SmalrubyAdmins-stg — register it first (docs/admin/operations.md)',
        );
    }
    assert(res.status === 200, `preflight /admin/me is 200 (got ${res.status})`);
    const garbage = await fetch(`${ADMIN_API}/admin/me`, {
        headers: { Authorization: 'Bearer not-a-real-token' },
    });
    assert(garbage.status === 401, 'a garbage token is rejected with 401');
}

// --- SPA dev server (spawned unless REUSE_SERVER=1) ---
let serverProc = null;
const serverUp = async () => {
    try {
        const res = await fetch(`${BASE_URL}/admin/`);
        return res.ok;
    } catch {
        return false;
    }
};
if (!(await serverUp())) {
    if (process.env.REUSE_SERVER === '1') throw new Error(`no server at ${BASE_URL}`);
    log('starting SPA dev server on 8602...');
    serverProc = spawn('npm', ['start'], {
        cwd: resolve(REPO_ROOT, 'packages/admin'),
        env: {
            ...process.env,
            ADMIN_API_ENDPOINT: ADMIN_API,
            BUG_REPORT_API_ENDPOINT: BUG_REPORT_API,
        },
        stdio: 'ignore',
        detached: true,
    });
    const t0 = Date.now();
    while (!(await serverUp())) {
        if (Date.now() - t0 > 120000) throw new Error('SPA dev server did not come up in 120s');
        await sleep(2000);
    }
    log('dev server is up');
}

const HEADLESS = process.env.HEADLESS !== 'false';
const launchOpts = { headless: HEADLESS };
if (process.env.CHANNEL) launchOpts.channel = process.env.CHANNEL;
if (process.env.SLOWMO) launchOpts.slowMo = Number(process.env.SLOWMO);

const browser = await chromium.launch(launchOpts);
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on('pageerror', (e) => log('[pageerror]', e.message));

const tid = (id) => `[data-testid="${id}"]`;
const shot = async (name) => {
    const p = resolve(SHOTS, `admin-${name}.png`);
    await page.screenshot({ path: p });
    log('screenshot:', p);
};

// --- broadcasts (#5983) ---
const BROADCASTS = `${ADMIN_API}/admin/notifications/broadcasts`;
const RUN = `確認用 ${Date.now()}`;
const callApi = async (method, url, body) => {
    const res = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${DEV_TOKEN}`, 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok) throw new Error(`${method} ${url}: ${res.status}`);
    return res.json();
};
const sentByThisRun = async () =>
    (await callApi('GET', BROADCASTS)).broadcasts.filter((b) => b.title.startsWith(RUN));
const cancelLeftovers = async () => {
    for (const b of await sentByThisRun()) {
        if (b.state === 'scheduled' || b.state === 'active') {
            await callApi('POST', `${BROADCASTS}/cancel`, { notificationId: b.notificationId });
        }
    }
};
const focused = () => page.evaluate(() => document.activeElement?.dataset.testid);

const verifyBroadcasts = async () => {
    // The guide pages are on smalruby.app (not reachable from the container).
    await page.route('**/guide/**', (route) => {
        const { pathname } = new URL(route.request().url());
        if (pathname === '/guide/unreachable/') return route.abort();
        return route.fulfill({ status: pathname === '/guide/first-screen/' ? 200 : 404, body: '' });
    });
    // 'lost' = the API gets the request but the reply never comes back.
    let reply = 'ok';
    await page.route(BROADCASTS, async (route) => {
        if (route.request().method() !== 'POST' || reply === 'ok') return route.continue();
        await callApi('POST', BROADCASTS, route.request().postDataJSON());
        return route.abort();
    });

    const fill = async (title, message, guide = '') => {
        await page.fill(tid('broadcast-title'), title);
        await page.fill(tid('broadcast-message'), message);
        await page.fill(tid('broadcast-start'), '2098-01-10');
        await page.fill(tid('broadcast-end'), '2098-01-11');
        await page.fill(tid('broadcast-guide'), guide);
    };
    const check = async () => {
        await page.click(tid('broadcast-check'));
        await page.waitForSelector(tid('broadcast-confirm'));
    };
    const send = async (result) => {
        await check();
        await page.click(tid('broadcast-send'));
        await page.waitForSelector(tid(result));
        return page.textContent(tid(result));
    };

    await page.click(tid('admin-nav-broadcasts'));
    await page.waitForSelector(tid('broadcast-list'), { timeout: 20000 });

    for (const [name, reason] of [
        ['nothing', 'ページがありません'],
        ['unreachable', '確かめられませんでした'],
    ]) {
        await fill(`${RUN} A`, '本文', `/guide/${name}/`);
        await page.click(tid('broadcast-check'));
        const error = await page.textContent(tid('broadcast-error-guide'));
        assert(error.includes(reason), `the guide page "${name}" stops the sending (${error})`);
        assert(!(await page.$(tid('broadcast-confirm'))), 'no way to send is shown');
    }

    await fill(`${RUN} A`, '直す前の本文', 'https://smalruby.app/guide/first-screen/');
    await check();
    assert((await focused()) === 'broadcast-confirm', 'the focus moves to the confirmation');
    await shot('broadcast-confirm');
    await page.click(tid('broadcast-back'));
    assert((await focused()) === 'broadcast-check', 'the focus comes back to the button');

    reply = 'lost';
    const unsure = await send('broadcast-send-error');
    assert(unsure.includes('送れたか分かりません'), 'a lost reply is told as unknown');
    await page.waitForSelector(`text=${RUN} A`);
    reply = 'ok';
    await page.fill(tid('broadcast-message'), '直した本文');
    const stopped = await send('broadcast-send-error');
    assert(stopped.includes('もう送ってあります'), 'an edited resend is stopped');
    let sent = await sentByThisRun();
    assert(sent.length === 1 && sent[0].body === '直す前の本文', 'one broadcast, as first sent');
    await shot('broadcast-already-sent');

    await fill(`${RUN} B`, '本文');
    reply = 'lost';
    await send('broadcast-send-error');
    reply = 'ok';
    await send('broadcast-sent');
    sent = await sentByThisRun();
    assert(sent.length === 2, 'the same resend stays one broadcast');

    await fill(`${RUN} C`, '本文');
    await check();
    await page.dblclick(tid('broadcast-send'), { noWaitAfter: true }).catch(() => {});
    await page.waitForSelector(tid('broadcast-sent'));
    sent = await sentByThisRun();
    assert(sent.length === 3, 'two presses send one broadcast');

    for (const { notificationId } of sent) {
        const item = page.locator(tid(`broadcast-row-${notificationId}`));
        await item.getByText('取り消す', { exact: true }).click();
        assert((await focused()) === 'broadcast-cancel-confirm', 'the focus moves to the cancel box');
        await item.locator(tid('broadcast-cancel-yes')).click();
        await item.getByText('取り消した', { exact: true }).waitFor();
    }
    sent = await sentByThisRun();
    assert(
        sent.every((b) => b.state === 'canceled'),
        'every broadcast is canceled on the server',
    );
    await shot('broadcast-canceled');
};

const verifyOtherSections = async () => {
    // --- 3. みんなの課題 (default section): queue or empty state loads ---
    await page.waitForSelector(tid('shared-admin-view'), { timeout: 20000 });
    await page.waitForSelector(
        `${tid('shared-admin-queue')}, ${tid('shared-admin-queue-empty')}`,
        { timeout: 20000 },
    );
    assert(true, 'shared-assignments queue loads');
    await shot('shared-queue');

    // --- 4. クラス・課題: list loads, restore tab needs a query ---
    await page.click(tid('admin-nav-classrooms'));
    await page.click(tid('classroom-admin-tab-live'), { timeout: 20000 });
    await page.waitForSelector(
        `${tid('classroom-admin-list')}, ${tid('classroom-admin-empty')}`,
        { timeout: 20000 },
    );
    assert(true, 'classroom list loads');
    await shot('classrooms');

    await page.click(tid('classroom-admin-tab-restore'));
    await page.waitForSelector(tid('classroom-admin-hint'), { timeout: 10000 });
    assert(true, 'the restore tab waits for an explicit query');
    await page.fill(tid('classroom-admin-query'), `e2e-${Date.now()}`);
    await page.click(tid('classroom-admin-search'));
    await page.waitForSelector(
        `${tid('classroom-admin-list')}, ${tid('classroom-admin-empty')}`,
        { timeout: 30000 },
    );
    assert(true, 'snapshot search answers (most likely empty for a random query)');
    await shot('restore-search');

    // --- 5. バグ報告 (read-only) ---
    await page.click(tid('admin-nav-bug-reports'));
    await page.waitForSelector(tid('bug-admin-view'), { timeout: 20000 });
    await page.waitForSelector(`${tid('bug-admin-list')}, ${tid('bug-admin-empty')}`, {
        timeout: 20000,
    });
    const reportButtons = await page.$$('[data-testid^="bug-admin-item-"]');
    if (reportButtons.length > 0) {
        await reportButtons[0].click();
        await page.waitForSelector(tid('bug-admin-detail'), { timeout: 20000 });
        // Respond section: status select + reply comment, save armed only on
        // change (the E2E does NOT save — keep stg reports untouched).
        await page.waitForSelector(tid('bug-admin-status-select'), { timeout: 10000 });
        await page.waitForSelector(tid('bug-admin-reply-input'), { timeout: 10000 });
        const saveDisabled = await page.getAttribute(tid('bug-admin-save'), 'disabled');
        assert(saveDisabled !== null, 'save stays disabled until something changes');
        await shot('bug-report-detail');
        await page.click(tid('bug-admin-back'));
    } else {
        assert(true, 'bug-report list is empty (nothing to open)');
    }
    await shot('bug-reports');
};

let ok = false;
try {
    // --- 1. login gate (no token → sign-in screen, no dashboard) ---
    await page.goto(`${BASE_URL}/admin/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(tid('admin-login'), { timeout: 30000 });
    assert(!(await page.$(tid('admin-dashboard'))), 'without a token only the login screen renders');
    await shot('login');

    // --- 2. devlogin bypass → dashboard ---
    await page.goto(`${BASE_URL}/admin/?devlogin=${encodeURIComponent(DEV_TOKEN)}`, {
        waitUntil: 'domcontentloaded',
    });
    await page.waitForSelector(tid('admin-dashboard'), { timeout: 30000 });
    await page.click(tid('admin-avatar-button'));
    const email = await page.textContent(tid('admin-avatar-email'), { timeout: 5000 });
    await page.keyboard.press('Escape');
    assert(email.includes('dev-admin@example.com'), `dashboard shows the operator email (${email})`);

    if (process.env.ONLY !== 'broadcasts') await verifyOtherSections();

    // --- 6. お知らせを送る ---
    await verifyBroadcasts();

    ok = true;
} catch (e) {
    log('ERROR:', e.message);
    await shot('failure').catch(() => {});
} finally {
    await cancelLeftovers().catch((e) => {
        ok = false;
        log('ERROR: cancel the broadcasts by hand:', RUN, e.message);
    });
    log(ok ? 'PASS' : 'FAIL');
    if (process.env.KEEP_OPEN === '1') {
        log('KEEP_OPEN=1 — leaving browser open. Ctrl+C to exit.');
        await new Promise(() => {});
    }
    await browser.close();
    if (serverProc) {
        try {
            process.kill(-serverProc.pid);
        } catch {
            /* already gone */
        }
    }
    process.exit(ok ? 0 : 1);
}
