// スマホのページ（`/play/`・docs/play/README.md）を確かめる。40 秒ほどで終わる。
// 作品は、このスクリプトの中で作る。API は画面の中でまねる。
// --stg を付けると、stg にクラスと課題を作り、生徒として作品を出して、本物の API で確かめる（終わったら片づける。
// .env の DEV_BYPASS_TOKEN を使い、値は出さない）。
// 使い方: node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-play-page.mjs [--stg]
import { mkdirSync, readFileSync } from 'fs';
import { createRequire } from 'module';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const JSZip = createRequire(resolve(here, '../../packages/scratch-gui/package.json'))('jszip');
const BASE_URL = (process.env.BASE_URL || 'http://localhost:8601').replace(/\/$/, '');
const SHOT_DIR = resolve(here, '.screenshots');
mkdirSync(SHOT_DIR, { recursive: true });
const onStg = process.argv.includes('--stg');

const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const browser = await chromium.launch({
    ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}),
    headless: process.env.HEADLESS !== 'false',
});

let failed = false;
const check = (name, ok, detail = '') => {
    if (!ok) failed = true;
    console.log(`${ok ? '✓' : '✗'} ${name} ${detail}`);
};

/** 旗で、ペンを使ってから質問する作品（ペンは、使う作品のときだけ読む拡張機能）。 */
const makeProject = async () => {
    const zip = await JSZip.loadAsync(
        readFileSync(resolve(here, '../../packages/scratch-vm/test/fixtures/default.sb3')),
    );
    const project = JSON.parse(await zip.file('project.json').async('string'));
    const block = (opcode, next, parent, inputs = {}) => ({
        opcode, next, parent, inputs, fields: {}, shadow: false, topLevel: parent === null, x: 0, y: 0,
    });
    project.extensions = ['pen'];
    const sprite = project.targets.find((target) => !target.isStage);
    sprite.blocks = {
        a: block('event_whenflagclicked', 'b', null),
        b: block('pen_penDown', 'c', 'a'),
        c: block('sensing_askandwait', null, 'b', { QUESTION: [1, [10, 'なにが たべたい?']] }),
    };
    project.monitors = [{
        id: 'x', mode: 'default', opcode: 'motion_xposition', params: {}, spriteName: sprite.name, value: 0,
        width: 0, height: 0, x: 5, y: 5, visible: true,
    }];
    zip.file('project.json', JSON.stringify(project));
    return zip.generateAsync({ type: 'nodebuffer' });
};

const context = await browser.newContext({
    viewport: { width: 667, height: 320 }, hasTouch: true, isMobile: true, locale: 'ja-JP',
});
const mainPage = await context.newPage();
const page = mainPage;
page.on('pageerror', (error) => check('画面のエラーが無い', false, error.message));
const requests = [];
page.on('request', (request) => requests.push(request.url()));

/** 1 つの拡張機能のブロックだけがある作品。 */
const makeExtensionProject = async (id) => {
    const zip = await JSZip.loadAsync(await makeProject());
    const project = JSON.parse(await zip.file('project.json').async('string'));
    project.extensions = [id];
    project.monitors = [];
    project.targets.find((target) => !target.isStage).blocks = {
        a: {
            opcode: `${id}_check`, next: null, parent: null, inputs: {}, fields: {}, shadow: false, topLevel: true, x: 0, y: 0,
        },
    };
    zip.file('project.json', JSON.stringify(project));
    return zip.generateAsync({ type: 'nodebuffer' });
};

/** このページが知っている拡張機能の id。 */
const extensionIds = [
    ...readFileSync(resolve(here, '../../packages/scratch-gui/src/play/extension-chunks.js'), 'utf8')
        .matchAll(/^ {4}(\w+): \{\n {8}folder:/gm),
].map(([, id]) => id);

/** まねの API。QR の値・合言葉と、やめる・出し直す・片づける操作を返す。 */
const mockShares = async (project, page = mainPage) => {
    let available = true;
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    const projectUrl = 'https://play.example.com/project.sb3';
    await page.route(projectUrl, (route) =>
        route.fulfill({ body: project, headers: cors, contentType: 'application/octet-stream' }));
    await page.route(/\/play\/(code\/)?(open|start)$/, (route) => {
        const request = route.request();
        if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const { code } = request.postDataJSON() || {};
        if (!available || (code && code.replace(/\s/g, '').toLowerCase() !== 'abcd2345')) {
            return route.fulfill({ status: 404, headers: cors, json: { reason: 'unavailable' } });
        }
        return route.fulfill({ headers: cors, json: { projectName: 'ばんごはんチャット', projectUrl } });
    });
    return {
        issue: async () => {
            available = true;
            return { shareId: 'share1', code: 'abcd2345' };
        },
        stop: async () => {
            available = false;
        },
        cleanUp: async () => {},
    };
};

/** stg の本物の API。 */
const stgShares = async (project) => {
    const env = readFileSync(resolve(here, '../../.env'), 'utf8');
    const teacher = ((env.match(/^DEV_BYPASS_TOKEN=(.+)$/m) || [])[1] || '').trim().replace(/^"|"$/g, '');
    if (!teacher) throw new Error('.env に DEV_BYPASS_TOKEN が要る');
    const call = async (method, path, token, body) => {
        const response = await fetch(`https://stg.classroom.api.smalruby.app${path}`, {
            method,
            headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            body: body && JSON.stringify(body),
        });
        if (!response.ok) throw new Error(`${method} ${path.split('/').at(-1)}: ${response.status}`);
        return response.status === 204 ? null : response.json();
    };
    const { groupId } = await call('POST', '/classroom-groups', teacher, { name: 'スマホで見せる確認', year: 2026 });
    let roomId = null;
    const cleanUp = async () => {
        if (roomId) await call('DELETE', `/classrooms/${roomId}`, teacher);
        await call('PATCH', `/classroom-groups/${groupId}`, teacher, { status: 'archived' });
    };
    try {
        await call('PATCH', `/classroom-groups/${groupId}`, teacher, { playShare: { enabled: true } });
        const room = await call('POST', '/classrooms', teacher, {
            className: 'スマホで見せる確認', assignmentName: '第1回', studentCount: 30, groupId,
        });
        roomId = room.classroomId;
        const { sessionToken } = await call('POST', '/classrooms/join', null, { joinCode: room.joinCode, seatNumber: 1 });
        const path = `/classrooms/${roomId}/play-share`;
        return {
            issue: async () => {
                const created = await call('POST', path, sessionToken, { projectName: 'ばんごはんチャット', size: project.length });
                const uploaded = await fetch(created.uploadUrl, {
                    method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: project,
                });
                if (!uploaded.ok) throw new Error(`作品を置けない: ${uploaded.status}`);
                return call('POST', `${path}/${created.shareId}/complete`, sessionToken);
            },
            stop: () => call('DELETE', path, sessionToken),
            cleanUp,
        };
    } catch (error) {
        await cleanUp();
        throw error;
    }
};

const shares = await (onStg ? stgShares : mockShares)(await makeProject());
try {
    const share = await shares.issue();

    // 同じブラウザのエディタの記録（A11）
    await page.goto(`${BASE_URL}/404.html`);
    await page.evaluate(() => {
        localStorage.setItem('smalruby:classroom', '{"classroomId":"c1"}');
        localStorage.setItem('smalruby:mesh-domain', 'example');
    });
    const readStorage = async () => {
        await page.goto(`${BASE_URL}/404.html`);
        return page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
    };
    const before = await readStorage();

    const start = page.getByRole('button', { name: 'はじめる' });
    const restart = page.getByRole('button', { name: '最初から' });
    const shot = (name) => page.screenshot({ path: resolve(SHOT_DIR, `play-${name}.png`) });

    // 回線を 10Mbps に絞って、［はじめる］が出るまで（A10）
    const cdp = await context.newCDPSession(page);
    const bytes = 10_000_000 / 8;
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', {
        offline: false, latency: 50, downloadThroughput: bytes, uploadThroughput: bytes,
    });
    const from = Date.now();
    requests.length = 0;
    await page.goto(`${BASE_URL}/play/#${share.shareId}`);
    await start.waitFor({ timeout: 60000 });
    const seconds = (Date.now() - from) / 1000;
    check('10Mbps で［はじめる］まで 10 秒以内', seconds <= 10, `${seconds.toFixed(1)} 秒`);
    await cdp.send('Network.emulateNetworkConditions', {
        offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
    });
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: false });
    check('QR コードの値が URL に残らない', !page.url().includes('#'), page.url());
    check('使わない拡張機能を読まない', !requests.some((url) => url.includes('play-ext-')));
    check('画面の題が日本語', (await page.title()) === 'スモウルビーの作品');
    await shot('start');

    await page.reload();
    await start.waitFor({ timeout: 30000 });
    check('再読み込みで、もう一度開ける', true);

    await start.tap();
    await restart.waitFor({ timeout: 30000 });
    check('使う拡張機能だけを読む', requests.filter((url) => /play-ext-/.test(url) && !/pen/.test(url)).length === 0);
    const asked = await page.locator('main input').waitFor({ timeout: 10000 }).then(() => true, () => false);
    check('作品が動き、質問の欄が出る', asked);
    check('変数の表示が日本語', await page.getByText('x座標').isVisible());
    for (const [width, height] of [[667, 320], [844, 390], [1024, 768]]) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(500);
        const canvas = await page.locator('canvas').first().boundingBox();
        const button = await restart.boundingBox();
        const inside = canvas.x >= 0 && canvas.y >= 0 && canvas.x + canvas.width <= width && canvas.y + canvas.height <= height;
        check(`${width}x${height} でステージの全部が見える`, inside, JSON.stringify(canvas));
        check(`${width}x${height} で［最初から］がステージにかからない`, button.x >= canvas.x + canvas.width);
        if (width < 1024) check(`${width}x${height} で高さいっぱい`, Math.abs(canvas.height - height) <= 1);
        const scrolls = await page.evaluate(() => {
            const root = document.scrollingElement;
            return root.scrollHeight > root.clientHeight || root.scrollWidth > root.clientWidth;
        });
        check(`${width}x${height} で送らずに見える`, !scrolls);
        await shot(`run-${width}`);
    }
    await restart.tap();
    await page.setViewportSize({ width: 320, height: 667 });
    await page.waitForTimeout(300);
    check('縦に持つと「横に向けて」が出る', await page.getByText('スマホを横に向けてください').isVisible());
    check('縦のとき、作品は見えない', !(await restart.isVisible()));
    await shot('portrait');
    await page.setViewportSize({ width: 667, height: 320 });
    await page.waitForTimeout(300);
    check('横に戻すと続きが見える', await restart.isVisible());

    await shares.stop();
    await page.reload();
    await page.getByText('いまは、開けません').waitFor({ timeout: 30000 });
    check('期限が切れると「いまは、開けません」', !(await start.isVisible()));
    await shot('unavailable');
    const again = await shares.issue();

    await page.goto(`${BASE_URL}/404.html`);
    await page.goto(`${BASE_URL}/play/`);
    const field = page.getByLabel('合言葉');
    await field.fill('zzzz9999');
    await shot('code');
    await page.getByRole('button', { name: '開く' }).tap();
    await page.getByRole('alert').waitFor({ timeout: 30000 });
    await shot('code-wrong');
    await field.fill(` ${again.code.slice(0, 4).toUpperCase()} ${again.code.slice(4)}`);
    await page.getByRole('button', { name: '開く' }).tap();
    await start.waitFor({ timeout: 30000 });
    check('合言葉で開ける', true);

    await page.goBack();
    check('ブラウザの戻るで、前のページに戻る', page.url().endsWith('/404.html'), page.url());

    // どの拡張機能の作品も開ける（本体の書き出し方が拡張機能ごとに違うので、全部を読んでみる）。3 画面ずつ並べる
    if (!onStg) {
        check('拡張機能の id を見つけた', extensionIds.length > 15, `${extensionIds.length} 個`);
        const waiting = [...extensionIds];
        const openNext = async () => {
            for (let id = waiting.shift(); id; id = waiting.shift()) {
                const tab = await context.newPage();
                await mockShares(await makeExtensionProject(id), tab);
                await tab.goto(`${BASE_URL}/play/#${share.shareId}`);
                await tab.getByTestId('play-start').tap({ timeout: 30000 });
                const played = tab.getByTestId('play-restart');
                await played.or(tab.getByText('いまは、開けません')).waitFor({ timeout: 30000 });
                check(`${id} の作品が開ける`, await played.isVisible());
                await tab.close();
            }
        };
        await Promise.all([openNext(), openNext(), openNext()]);
    }

    const after = await readStorage();
    check('localStorage が前後で同じ', before === after, before === after ? '' : `${before} → ${after}`);
} finally {
    await shares.cleanUp();
    await browser.close();
}
process.exit(failed ? 1 : 0);
