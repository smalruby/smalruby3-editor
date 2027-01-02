// スマホのページ（`/play/`・docs/play/README.md）を確かめる。2 分ほどで終わる。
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
// 許可の窓を出すものが 1 度も呼ばれないこと（A7）。ページの入り口より前に、ブラウザの側を見張る
const permissionCalls = [];
await context.exposeFunction('notePermission', (name) => permissionCalls.push(name));
await context.addInitScript(() => {
    const watch = (owner, name, path) => {
        if (owner && owner[name]) {
            owner[name] = () => {
                window.notePermission(path);
                return new Promise(() => {});
            };
        }
    };
    watch(navigator.mediaDevices, 'getUserMedia', 'getUserMedia');
    watch(navigator, 'requestMIDIAccess', 'requestMIDIAccess');
    watch(navigator.serial, 'requestPort', 'serial');
    watch(navigator.bluetooth, 'requestDevice', 'bluetooth');
});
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

const variableMonitor = (name, y) => ({
    id: name, mode: 'default', opcode: 'data_variable', params: { VARIABLE: name }, spriteName: null, value: 0,
    width: 0, height: 0, x: 5, y, visible: true,
});

/**
 * 1 つのスプライトのブロックだけを替えた作品。
 * @param {object} blocks - ブロック（`opcode` と、要るものだけ）。
 * @param {object} [options] - `extensions`・`variables`（名前。ステージに表示する）。
 */
const makeWork = async (blocks, { extensions = [], variables = [] } = {}) => {
    const zip = await JSZip.loadAsync(await makeProject());
    const project = JSON.parse(await zip.file('project.json').async('string'));
    project.extensions = extensions;
    project.monitors = variables.map((name, index) => variableMonitor(name, 5 + index * 30));
    project.targets.find((target) => target.isStage).variables = Object.fromEntries(variables.map((name) => [name, [name, 0]]));
    project.targets.find((target) => !target.isStage).blocks = Object.fromEntries(
        Object.entries(blocks).map(([id, block]) => [id, {
            next: null, parent: null, inputs: {}, fields: {}, shadow: false, topLevel: !block.parent, x: 0, y: 0, ...block,
        }]),
    );
    zip.file('project.json', JSON.stringify(project));
    return zip.generateAsync({ type: 'nodebuffer' });
};

/** キーとマウスの様子を、変数の表示で見せる作品。`keyInput` は「スペースキーが押された」のキー。 */
const makeKeyWork = (keyInput = [1, 'menu']) => makeWork({
    flag: { opcode: 'event_whenflagclicked', next: 'loop' },
    loop: { opcode: 'control_forever', parent: 'flag', inputs: { SUBSTACK: [2, 'setKey'] } },
    setKey: {
        opcode: 'data_setvariableto', parent: 'loop', next: 'setMouse',
        fields: { VARIABLE: ['key', 'key'] }, inputs: { VALUE: [3, 'pressed', [10, '']] },
    },
    pressed: { opcode: 'sensing_keypressed', parent: 'setKey', inputs: { KEY_OPTION: keyInput } },
    menu: { opcode: 'sensing_keyoptions', parent: 'pressed', shadow: true, fields: { KEY_OPTION: ['space', null] } },
    setMouse: {
        opcode: 'data_setvariableto', parent: 'setKey', next: 'setDown',
        fields: { VARIABLE: ['mouse', 'mouse'] }, inputs: { VALUE: [3, 'mousex', [10, '']] },
    },
    mousex: { opcode: 'sensing_mousex', parent: 'setMouse' },
    setDown: {
        opcode: 'data_setvariableto', parent: 'setMouse',
        fields: { VARIABLE: ['down', 'down'] }, inputs: { VALUE: [3, 'mousedown', [10, '']] },
    },
    mousedown: { opcode: 'sensing_mousedown', parent: 'setDown' },
    hat: { opcode: 'event_whenkeypressed', fields: { KEY_OPTION: ['left arrow', null] }, next: 'count' },
    count: {
        opcode: 'data_changevariableby', parent: 'hat',
        fields: { VARIABLE: ['times', 'times'] }, inputs: { VALUE: [1, [4, '1']] },
    },
}, { variables: ['key', 'mouse', 'down', 'times'] });

/** まねの API。QR の値・合言葉と、やめる・出し直す・片づける操作を返す。 */
const mockShares = async (project, page = mainPage, more = {}) => {
    let available = true;
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    const projectUrl = 'https://play.example.com/project.sb3';
    await page.route(projectUrl, (route) =>
        route.fulfill({ body: project, headers: cors, contentType: 'application/octet-stream' }));
    await page.route(/\/play\/(code\/)?(open|start)$/, (route) => {
        const request = route.request();
        if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const { code } = request.postDataJSON() || {};
        if (!available || (code && code !== 'ljkd2345')) {
            return route.fulfill({ status: 404, headers: cors, json: { reason: 'unavailable' } });
        }
        return route.fulfill({ headers: cors, json: { projectName: 'ばんごはんチャット', projectUrl, ...more } });
    });
    return {
        issue: async () => {
            available = true;
            return { shareId: 'share1', code: 'ljkd2345' };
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
    const asked = await page.getByTestId('play-answer-open').waitFor({ timeout: 10000 }).then(() => true, () => false);
    check('作品が動き、質問のボタンが出る', asked);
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
    // 質問に答える（A5）。文字盤が出た高さ（約 150px）に縮める
    await page.setViewportSize({ width: 667, height: 320 });
    await page.waitForTimeout(300);
    const askButton = page.getByRole('button', { name: 'なにが たべたい? — おして こたえる' });
    check('質問の文が、ボタンにも出る（ふきだしの質問）', await askButton.isVisible());
    check('押すまで、文字盤を開かない', (await page.locator('input:focus').count()) === 0);
    await askButton.tap();
    const answerField = page.getByTestId('play-answer-input');
    check('押すと、答える欄に入る', await answerField.evaluate((input) => input === document.activeElement));
    await page.setViewportSize({ width: 667, height: 150 });
    await page.waitForTimeout(300);
    const fits = async (locator, height) => {
        const box = await locator.boundingBox();
        return Boolean(box) && box.y >= 0 && box.y + box.height <= height;
    };
    check('高さ 150px で、質問の文と答える欄の両方が見える',
        (await fits(page.getByTestId('play-answer').getByText('なにが たべたい?'), 150)) && (await fits(answerField, 150)));
    await answerField.fill('カレー');
    await shot('answer-150');
    await answerField.press('Enter');
    check('答えると、欄が消える', !(await answerField.isVisible()) && !(await askButton.isVisible()));
    await page.setViewportSize({ width: 667, height: 320 });
    await restart.tap();
    await askButton.waitFor({ timeout: 5000 });
    check('［最初から］で、もう一度聞かれる', true);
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
    // 合言葉の l を、I や 1 と読みちがえても開けることを見るので、l が入るまで出しなおす（入る確率は約 22%。出せるのは 1 分に 20 回まで）
    let again = await shares.issue();
    for (let tries = 1; !again.code.includes('l') && tries < 18; tries++) again = await shares.issue();
    check('l の入った合言葉が出た', again.code.includes('l'));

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
    for (const misread of ['I', '1', 'Ｉ']) {
        await page.goto(`${BASE_URL}/404.html`);
        await page.goto(`${BASE_URL}/play/`);
        await field.fill(again.code.replaceAll('l', misread));
        await page.getByRole('button', { name: '開く' }).tap();
        await start.waitFor({ timeout: 30000 });
        check(`l を ${misread} と打っても開ける`, await page.getByRole('heading', { name: 'ばんごはんチャット' }).isVisible());
        await page.reload();
        await start.waitFor({ timeout: 30000 });
        check(`l を ${misread} と打って開いたあと、再読み込みでも開ける`, true);
    }

    await page.goBack();
    check('ブラウザの戻るで、前のページに戻る', page.url().endsWith('/404.html'), page.url());

    // どの拡張機能の作品も開ける（本体の書き出し方が拡張機能ごとに違うので、全部を読んでみる）。3 画面ずつ並べる
    if (!onStg) {
        check('拡張機能の id を見つけた', extensionIds.length > 15, `${extensionIds.length} 個`);
        const works = ['pen', 'music', 'text2speech', 'translate', 'makeymakey', 'meshV2', 'smalrubyRuby', 'smalrubyConsole'];
        const waiting = [...extensionIds];
        const openNext = async () => {
            for (let id = waiting.shift(); id; id = waiting.shift()) {
                const tab = await context.newPage();
                await mockShares(await makeExtensionProject(id), tab);
                await tab.goto(`${BASE_URL}/play/#${share.shareId}`);
                await tab.getByTestId('play-start').waitFor({ timeout: 30000 });
                const told = (await tab.getByTestId('play-notices').allInnerTexts()).join('');
                const expected = works.includes(id) ? '' : '動きません';
                check(`${id} の作品の、始める前の知らせ`, expected ? told.includes(expected) : told === '', told);
                if (id === 'videoSensing') await tab.screenshot({ path: resolve(SHOT_DIR, 'play-notice.png') });
                await tab.getByTestId('play-start').tap();
                const played = tab.getByTestId('play-restart');
                await played.or(tab.getByText('いまは、開けません')).waitFor({ timeout: 30000 });
                check(`${id} の作品が開ける`, await played.isVisible());
                const meshShown = await tab.getByTestId('play-mesh').count();
                check(`${id} の作品の、メッシュの表示`, meshShown === (id === 'meshV2' ? 1 : 0), `${meshShown} 個`);
                await tab.close();
            }
        };
        await Promise.all([openNext(), openNext(), openNext()]);

        // メッシュの表示が、キーのボタン・ステージ・［最初から］に重ならず、日本語が語の途中で折れない（#6353）。
        // 作品の 4 種 × 5 つの状態 × 3 つの大きさ × 2 つの言葉。状態は、画面の中の接続（mesh）の答えを替えて作る
        const arrowKeys = ['up arrow', 'left arrow', 'right arrow', 'down arrow'];
        const letterKeys = [...'abcdefghijk'];
        const meshWorks = {
            keyboard: letterKeys,
            'arrows-keyboard': [...arrowKeys, ...letterKeys],
            arrows: arrowKeys,
            none: [],
        };
        const setMeshState = (tab, state) => tab.evaluate((next) => {
            const element = document.querySelector('[data-testid="play-mesh"]');
            let fiber = element[Object.keys(element).find((key) => key.startsWith('__reactFiber$'))];
            while (!fiber.memoizedProps?.mesh) fiber = fiber.return;
            fiber.memoizedProps.mesh.getState = () => next;
            // ステージの大きさを測り直すときに、左右の列も描き直される
            window.dispatchEvent(new Event('resize'));
        }, state);
        const readMesh = (tab) => tab.evaluate(() => {
            const of = (id) => document.querySelector(`[data-testid="${id}"]`);
            const shown = [...document.querySelectorAll('main button'), of('play-mesh-state'), of('play-keyboard')]
                .filter((element) => element && !of('play-keyboard')?.contains(element.parentElement));
            const named = [...shown, document.querySelector('canvas')]
                .map((element) => [element.dataset.testid || element.tagName, element.getBoundingClientRect()]);
            // 文字盤は、開いているあいだ、ステージの下に重なる（メッシュの表示とだけ比べる）
            const pairs = named.flatMap((one, i) => named.slice(i + 1).map((other) => [one, other]))
                .filter((pair) => !(pair.some(([name]) => name === 'play-keyboard') && pair.some(([name]) => name === 'CANVAS')));
            const hits = pairs
                .filter(([[, x], [, y]]) => x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1)
                .map(([[x], [y]]) => `${x} と ${y}`);
            const words = of('play-mesh-state');
            const lines = [];
            let broken = false;
            for (const node of words.childNodes) {
                if (node.nodeType !== Node.TEXT_NODE) continue;
                const range = document.createRange();
                range.selectNodeContents(node);
                const tops = [...new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)))];
                if (tops.length > 1) broken = true;
                const last = lines.at(-1);
                if (last && last.top === tops[0]) last.text += node.textContent;
                else lines.push({ top: tops[0], text: node.textContent });
            }
            const button = of('play-mesh-connect')?.getBoundingClientRect();
            const box = words.getBoundingClientRect();
            return {
                hits, broken, lines: lines.map(({ text }) => text).join('／'), height: box.height,
                gap: button ? button.top - box.bottom : null, overflows: words.scrollWidth > words.clientWidth,
            };
        });
        const sizes = [[667, 320], [844, 390], [1024, 768]];
        const checkMeshWork = async ([name, keys]) => {
            const tab = await context.newPage();
            await tab.route('**/graphql', (route) => route.fulfill({
                headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
                json: { data: { listGroupsByDomain: [] } },
            }));
            await mockShares(await makeWork({
                ...Object.fromEntries(keys.map((key) => [key, { opcode: 'event_whenkeypressed', fields: { KEY_OPTION: [key, null] } }])),
                mesh: { opcode: 'meshV2_messageValue' },
            }, { extensions: ['meshV2'] }), tab, { meshDomain: 'verifyplaypage' });
            for (const [locale, asks] of [['ja', '作った人の画面で'], ['en', 'Ask the maker']]) {
                await tab.goto('about:blank');
                await tab.setViewportSize({ width: 667, height: 320 });
                await tab.goto(`${BASE_URL}/play/?locale=${locale}#${share.shareId}`);
                await tab.getByTestId('play-start').tap({ timeout: 30000 });
                await tab.getByTestId('play-restart').waitFor({ timeout: 30000 });
                const text = await tab.getByTestId('play-mesh-state').innerText();
                check(`生徒がまだなら、頼むことが出る（${name}・${locale}）`, text.startsWith(asks) && !text.includes('\u200B'), text);
                for (const [width, height] of sizes) {
                    await tab.setViewportSize({ width, height });
                    await tab.waitForTimeout(300);
                    for (const state of ['connecting', 'connected', 'lost', 'notYet', 'failed']) {
                        await setMeshState(tab, state);
                        await tab.waitForTimeout(50);
                        const seen = await readMesh(tab);
                        const what = `${name}・${state}・${locale}・${width}×${height}`;
                        check(`メッシュの表示が重ならない（${what}）`, seen.hits.length === 0 && !seen.overflows, seen.hits.join());
                        if (locale === 'ja') check(`語の途中で折れない（${what}）`, !seen.broken, seen.lines);
                        if (keys.includes('up arrow')) check(`文が 84px まで（${what}）`, seen.height <= 84, `${seen.height}px`);
                        else if (state !== 'connected') check(`ボタンが文のすぐ下（${what}）`, Math.abs(seen.gap - 24) <= 1, `${seen.gap}px`);
                        if (width === 667) await tab.screenshot({ path: resolve(SHOT_DIR, `play-mesh-${name}-${state}-${locale}.png`) });
                    }
                    if (!(await tab.getByTestId('play-keyboard-open').count())) continue;
                    await tab.getByTestId('play-keyboard-open').tap();
                    for (const state of ['lost', 'notYet', 'failed']) {
                        await setMeshState(tab, state);
                        await tab.waitForTimeout(50);
                        const seen = await readMesh(tab);
                        check(`文字盤を開くと、文は見え、［もう一度つなぐ］は出ない（${name}・${state}・${locale}・${width}×${height}）`,
                            seen.hits.length === 0 && seen.gap === null, seen.hits.join());
                        if (width === 667) await tab.screenshot({ path: resolve(SHOT_DIR, `play-mesh-${name}-open-${state}-${locale}.png`) });
                    }
                    await tab.getByTestId('play-keyboard-close').tap();
                }
            }
            await tab.close();
        };
        const meshWaiting = Object.entries(meshWorks);
        const checkNextMesh = async () => {
            for (let work = meshWaiting.shift(); work; work = meshWaiting.shift()) await checkMeshWork(work);
        };
        await Promise.all([checkNextMesh(), checkNextMesh()]);
    }

    if (!onStg) {
        const tab = await context.newPage();
        const openWork = async (work) => {
            await tab.unrouteAll();
            await mockShares(work, tab);
            await tab.goto(`${BASE_URL}/404.html`);
            await tab.goto(`${BASE_URL}/play/#${share.shareId}`);
            await tab.getByTestId('play-start').tap({ timeout: 30000 });
            await tab.getByTestId('play-restart').waitFor({ timeout: 30000 });
            await tab.waitForTimeout(500);
        };
        const tabShot = (name) => tab.screenshot({ path: resolve(SHOT_DIR, `play-${name}.png`) });
        /** 変数の表示の値。 */
        const valueOf = (name) => tab.evaluate((label) => {
            const element = [...document.querySelectorAll('[class*="monitor_label"]')].find((e) => e.textContent === label);
            return element?.nextElementSibling?.textContent;
        }, name);
        const wait = (ms) => tab.waitForTimeout(ms);

        // キーのボタン（A6）。指は CDP で本物のタッチを送る
        await openWork(await makeKeyWork());
        const keysShown = await tab.locator('[data-testid^="play-key-"]').evaluateAll((all) => all.map((e) => e.dataset.testid));
        check('使うキーだけが出る', keysShown.join() === 'play-key-left-arrow,play-key-space', keysShown.join());
        const touchCdp = await context.newCDPSession(tab);
        const touch = (type, ...points) => touchCdp.send('Input.dispatchTouchEvent', {
            type, touchPoints: points.map(([id, x, y]) => ({ id, x, y })),
        });
        const center = async (testId) => {
            const box = await tab.getByTestId(testId).boundingBox();
            return [box.x + box.width / 2, box.y + box.height / 2];
        };
        const space = await center('play-key-space');
        const left = await center('play-key-left-arrow');
        const atStage = [440, 60];
        await touch('touchStart', [0, ...space]);
        await wait(200);
        check('押しているあいだ、キーが押される', (await valueOf('key')) === 'true', await valueOf('key'));
        await touch('touchStart', [0, ...space], [1, ...atStage]);
        await touch('touchMove', [0, space[0] + 2, space[1]], [1, atStage[0] + 1, atStage[1]]);
        await wait(200);
        const mouse = Number(await valueOf('mouse'));
        // ステージは 667 の画面で、中央が 333.5・1px が 1.125 歩
        check('ボタンを先に押していても、ステージの指の場所がマウスになる', Math.abs(mouse - 120) <= 4, `x = ${mouse}`);
        check('2 本の指で、キーとマウスの両方が押される',
            (await valueOf('key')) === 'true' && (await valueOf('down')) === 'true');
        // CDP の touchEnd は、渡した指だけを離す
        await touch('touchEnd', [0, space[0] + 2, space[1]]);
        await wait(200);
        check('ボタンの指を離しても、ステージの指は押したまま',
            (await valueOf('key')) === 'false' && (await valueOf('down')) === 'true',
            `${await valueOf('key')} ${await valueOf('down')}`);
        await touch('touchEnd');
        await wait(200);
        check('ステージの指を離すと、マウスも離れる', (await valueOf('down')) === 'false');
        await touch('touchStart', [0, ...space]);
        await touch('touchMove', [0, space[0], space[1] - 90]);
        await wait(200);
        check('指がボタンの外へ出たら、離れる', (await valueOf('key')) === 'false');
        await touch('touchEnd');
        await touch('touchStart', [0, ...space]);
        await touch('touchCancel');
        await wait(200);
        check('touchcancel で離れる', (await valueOf('key')) === 'false');
        // 押したまま縦にする（指は動かさない）
        const spaceColor = () => tab.getByTestId('play-key-space').evaluate((e) => getComputedStyle(e).backgroundColor);
        const restingColor = await spaceColor();
        const turn = async (width, height) => {
            await tab.setViewportSize({ width, height });
            await wait(500);
        };
        await touch('touchStart', [0, ...space]);
        await wait(200);
        const heldBeforeTurn = await valueOf('key');
        await turn(320, 667);
        check('押したまま縦にすると、離れる', heldBeforeTurn === 'true' && (await valueOf('key')) === 'false',
            `${heldBeforeTurn} → ${await valueOf('key')}`);
        await turn(667, 320);
        check('横に戻しても、押し直すまで動かず、押した色も残らない',
            (await valueOf('key')) === 'false' && (await spaceColor()) === restingColor);
        await touch('touchEnd');
        await touch('touchStart', [0, ...space]);
        await wait(200);
        check('横に戻して押し直すと、動く', (await valueOf('key')) === 'true');
        await touch('touchEnd');
        await touch('touchStart', [0, ...left]);
        await wait(1000);
        await touch('touchEnd');
        const times = Number(await valueOf('times'));
        check('押し続けると、くり返し動く', times > 3, `${times} 回`);
        await tab.keyboard.down('Space');
        await wait(200);
        check('本物のキーボードでも動く', (await valueOf('key')) === 'true');
        await tab.keyboard.up('Space');
        await tab.mouse.move(440, 200);
        await tab.mouse.move(620, 200);
        await wait(200);
        check('本物のマウスがステージの外へ速く出ると、端まで動く', (await valueOf('mouse')) === '240', await valueOf('mouse'));

        await openWork(await makeKeyWork([3, [12, 'key', 'key'], 'menu']));
        const unknownKeys = await tab.locator('[data-testid^="play-key-"]').count();
        check('変数で決まるキーの作品では、矢印・スペース・文字盤が出る',
            unknownKeys === 5 && (await tab.getByTestId('play-keyboard-open').isVisible()));
        await tabShot('keys');
        await tab.getByTestId('play-keyboard-open').tap();
        const small = await tab.locator('[data-testid="play-keyboard"] button, main > button').evaluateAll((all) =>
            all.map((e) => [e.textContent, e.getBoundingClientRect()])
                .filter(([, box]) => box.width < 44 || box.height < 44 || box.right > innerWidth || box.bottom > innerHeight)
                .map(([text]) => text));
        check('文字盤のボタンは、44px より小さくなく、画面に収まる', small.length === 0, small.join());
        await tabShot('keyboard');
        const [spaceOnKeyboard, keysBehind] = [
            await tab.getByTestId('play-keyboard').getByTestId('play-key-space').count(),
            await tab.getByTestId('play-key-up-arrow').count(),
        ];
        check('文字盤にスペースがあり、うしろのボタンは出ない', spaceOnKeyboard === 1 && keysBehind === 0);
        await tab.getByTestId('play-keyboard-close').tap();
        check('とじると、左右のボタンに戻る', await tab.getByTestId('play-key-up-arrow').isVisible());

        // 文字盤を開いているあいだに質問される。つながっていないブロックのキー（x）は出ない
        await openWork(await makeWork({
            flag: { opcode: 'event_whenflagclicked', next: 'wait' },
            wait: { opcode: 'control_wait_until', parent: 'flag', next: 'ask', inputs: { CONDITION: [2, 'pressed'] } },
            pressed: { opcode: 'sensing_keypressed', parent: 'wait', inputs: { KEY_OPTION: [3, [12, 'key', 'key'], [10, '0']] } },
            ask: { opcode: 'sensing_askandwait', parent: 'wait', inputs: { QUESTION: [1, [10, 'なに?']] } },
            loose: { opcode: 'sensing_keypressed', inputs: { KEY_OPTION: [1, [10, 'あ']] } },
        }, { variables: ['key'] }));
        check('つながっていないブロックのキーは出ない', (await tab.getByTestId('play-key-あ').count()) === 0);
        await tab.getByTestId('play-keyboard-open').tap();
        await tab.getByTestId('play-key-0').click({ delay: 200 });
        const askWhileTyping = tab.getByRole('button', { name: 'なに? — おして こたえる' });
        await askWhileTyping.waitFor({ timeout: 5000 }).catch(() => {});
        check('質問が来たら文字盤が閉じ、答えるボタンが見える',
            (await askWhileTyping.isVisible()) && (await tab.getByTestId('play-keyboard').count()) === 0);

        // 使うキーが多い作品
        const manyKeys = [...'abcdefgh', 'space', 'up arrow'];
        await openWork(await makeWork(Object.fromEntries(manyKeys.map((key) => [
            key, { opcode: 'event_whenkeypressed', fields: { KEY_OPTION: [key, null] } },
        ]))));
        const overlaps = await tab.evaluate(() => {
            const boxes = [...document.querySelectorAll('main button')].map((e) => e.getBoundingClientRect());
            return boxes.some((a, i) => a.bottom > innerHeight || a.height < 44 || a.width < 44 || boxes.slice(i + 1).some((b) =>
                a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom));
        });
        check('いちばん多いキーのボタンが、重ならずに収まる', !overlaps && (await tab.locator('[data-testid^="play-key-"]').count()) === 10);
        await tabShot('many-keys');

        // 質問の文が空・日本語モードのコンソール（A5）
        await openWork(await makeWork({
            a: { opcode: 'event_whenflagclicked', next: 'b' },
            b: { opcode: 'sensing_askandwait', parent: 'a', inputs: { QUESTION: [1, [10, '']] } },
        }));
        check('質問が空でも答えられる', await tab.getByRole('button', { name: 'おして こたえる', exact: true }).isVisible());
        await openWork(await makeWork({
            a: { opcode: 'event_whenflagclicked', next: 'b' },
            b: { opcode: 'smalrubyConsole_print', parent: 'a', next: 'c', inputs: { TEXT: [1, [10, '数を入れてください']] } },
            c: { opcode: 'smalrubyConsole_print', parent: 'b', inputs: { TEXT: [3, 'd', [10, '']] } },
            d: { opcode: 'smalrubyConsole_input', parent: 'c' },
        }, { extensions: ['smalrubyConsole'] }));
        const consoleLines = tab.getByTestId('smalruby-console-line');
        const consoleAsk = tab.getByRole('button', { name: '数を入れてください — おして こたえる' });
        check('コンソールの作品で、コンソールと質問のボタンが出る',
            (await consoleLines.count()) === 1 && (await consoleAsk.isVisible()));
        await tabShot('console');
        await consoleAsk.tap();
        await tab.setViewportSize({ width: 667, height: 150 });
        await wait(300);
        check('コンソールの作品でも、高さ 150px で両方が見える',
            (await fits(tab.getByTestId('play-answer').getByText('数を入れてください'), 150)) &&
            (await fits(tab.getByTestId('play-answer-input'), 150)));
        await tab.getByTestId('play-answer-input').fill('12');
        await tab.getByTestId('play-answer-submit').tap();
        await wait(300);
        const printed = await consoleLines.allInnerTexts();
        check('答えが、コンソールの作品に届く', printed.join() === '数を入れてください,12,12', printed.join());
        await tab.setViewportSize({ width: 667, height: 320 });

        // 音量は、読みこんだあとにマイクを頼む
        await openWork(await makeWork({
            a: { opcode: 'event_whengreaterthan', fields: { WHENGREATERTHANMENU: ['LOUDNESS', null] }, inputs: { VALUE: [1, [4, '10']] } },
        }));
        await tab.close();
    }
    check('カメラなどの許可を、1 度も頼まない', permissionCalls.length === 0, permissionCalls.join());

    const after = await readStorage();
    check('localStorage が前後で同じ', before === after, before === after ? '' : `${before} → ${after}`);
} finally {
    await shares.cleanUp();
    await browser.close();
}
process.exit(failed ? 1 : 0);
