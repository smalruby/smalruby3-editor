// スマホのページ（`/play/`）の計測（docs/play/README.md の「GA の計測」）を、GA4 へ送ろうとした中身で確かめる。30 秒ほど。
// プレビューには GTM が無いので、本番のビルドと同じ場所に本物の GTM を入れる。GA4 への送信はここで止めるので、数には入らない。
//   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-play-analytics.mjs
import { readFileSync } from 'fs';
import { createRequire } from 'module';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const { PLACEHOLDER, injectGtm } = createRequire(import.meta.url)('../../school/src/gtm.cjs');
const BASE_URL = (process.env.BASE_URL || 'http://localhost:8601').replace(/\/$/, '');
// 本番のコンテナ（docs/analytics/README.md。公開のページにも出ている値）
const gtm = injectGtm(PLACEHOLDER, { GTM_ID: 'GTM-KKFVD5ZC' });

// 送ってはいけない値
const FIRST = 'secretFirstShare';
const SECOND = 'secretSecondShare';
const CODE = 'abcd2345';
const TITLE = 'ひみつの題';
const secrets = [FIRST, SECOND, CODE, TITLE];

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

try {
    const context = await browser.newContext({
        viewport: { width: 667, height: 320 }, hasTouch: true, isMobile: true, locale: 'ja-JP',
    });
    // 計測の側が読む時点の URL（popstate・hashchange は、GTM より前に付けた聞き手では見えないので、あとから付ける）
    const seen = [];
    await context.exposeFunction('noteUrl', (when, url) => seen.push(`${when} ${url}`));
    const watch = `<script>
        noteUrl('gtm', location.href);
        ['popstate', 'hashchange'].forEach((name) => addEventListener(name, () => noteUrl(name, location.href)));
    </script>`;
    await context.route(/\/play\/(\?.*)?$/, async (route) => {
        const response = await route.fetch();
        const html = await response.text();
        const place = '<meta name="viewport"';
        if (html.split(place).length !== 2) throw new Error('GTM を入れる場所が見つからない');
        await route.fulfill({ response, body: html.replace(place, () => `${watch}${gtm}${place}`) });
    });

    // Google へのもののうち、GTM・gtag の JS だけを通す。ほかは中身を控えて止める
    const sent = [];
    let gtmLoaded = false;
    await context.route(/^https:\/\/([^/]+\.)?(google|googletagmanager|google-analytics|doubleclick)\.[a-z.]+\//, (route) => {
        const request = route.request();
        const url = decodeURIComponent(request.url());
        if (/googletagmanager\.com\/(gtm|gtag\/js)/.test(url)) {
            gtmLoaded = true;
            return route.continue();
        }
        sent.push({ url, text: `${url}\n${decodeURIComponent(request.postData() || '')}\n${request.headers().referer || ''}` });
        return route.fulfill({ status: 204, body: '' });
    });

    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    const projectUrl = 'https://play.example.com/project.sb3';
    const project = readFileSync(resolve(here, '../../packages/scratch-vm/test/fixtures/default.sb3'));
    let available = true;
    await context.route(projectUrl, (route) => route.fulfill({ body: project, headers: cors }));
    await context.route(/\/play\/(code\/)?(open|start)$/, (route) => {
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const { code } = route.request().postDataJSON();
        if (!available || (code && code !== CODE)) {
            return route.fulfill({ status: 404, headers: cors, json: { reason: 'unavailable' } });
        }
        return route.fulfill({ headers: cors, json: { projectName: TITLE, projectUrl } });
    });

    const page = await context.newPage();
    const counted = () => page.evaluate(() => [...window.dataLayer].filter((e) => e.event === 'play_share'));
    const checkCounted = async (name, ...actions) => {
        const events = await counted();
        const plain = events.every((e) => Object.keys(e).filter((key) => e[key] !== undefined).every((key) =>
            ['event', 'action', 'gtm.uniqueEventId'].includes(key)));
        check(name, plain && events.map((e) => e.action).join() === actions.join(), JSON.stringify(events));
    };
    const start = page.getByTestId('play-start');
    const play = async () => {
        await start.tap({ timeout: 30000 });
        await page.getByTestId('play-restart').waitFor({ timeout: 30000 });
    };

    await page.goto(`${BASE_URL}/play/#${FIRST}`);
    await start.waitFor({ timeout: 30000 });
    await checkCounted('［はじめる］を押すまでは数えない');
    await play();
    await checkCounted('動き始めたら「開けた」を 1 回', 'opened');

    // 開いたままのタブで、別の QR コードを読む
    const reloaded = page.waitForEvent('load');
    await page.evaluate((id) => {
        window.location.hash = `#${id}`;
    }, SECOND);
    await reloaded;
    available = false;
    await start.tap({ timeout: 30000 });
    await page.getByText('いまは、開けません').waitFor({ timeout: 30000 });
    await checkCounted('期限が切れたら「開けなかった」を 1 回', 'not_opened');

    available = true;
    await page.goto(`${BASE_URL}/404.html`);
    await page.goto(`${BASE_URL}/play/`);
    await page.getByTestId('play-code-input').fill('zzzz9999');
    await page.getByTestId('play-code-open').tap();
    await page.getByRole('alert').waitFor({ timeout: 30000 });
    await page.getByTestId('play-code-input').fill(CODE);
    await page.getByTestId('play-code-open').tap();
    await play();
    await checkCounted('まちがえた合言葉と、合っている合言葉', 'not_opened', 'opened');
    // GA4 は、まとめて数秒あとに送る。ページを離れると残りも送る
    await page.waitForTimeout(6000);
    await page.goto(`${BASE_URL}/404.html`);
    await page.waitForTimeout(500);

    check('GTM が動いた', gtmLoaded);
    const hits = sent.filter(({ url }) => /\/g\/collect/.test(url));
    check('GA4 へ送ろうとしたものを、控えられた', hits.length > 0, `${hits.length} 件（Google 宛て 全部で ${sent.length} 件）`);
    hits.forEach(({ url }) => console.log(`    en=${(url.match(/[?&]en=([^&]*)/) || [])[1]} dl=${(url.match(/[?&]dl=([^&]*)/) || [])[1]}`));
    const leaks = sent.filter(({ text }) => secrets.some((secret) => text.includes(secret)));
    check('QR コードの値・合言葉・題を、送らない', leaks.length === 0, leaks.map(({ text }) => text).join('\n'));
    const hashes = seen.filter((line) => line.includes('#'));
    check('GTM が URL を読むときには、`#` の値が消えている', seen.length > 0 && hashes.length === 0, seen.join(' / '));
} finally {
    await browser.close();
}
process.exit(failed ? 1 : 0);
