// スマホの入口（tools/autopilot/phone-gate/）を、コンテナの中のブラウザで終わりまで通す。
//   node tools/playwright-verify/verify-phone-gate.mjs [撮った画面を置くフォルダ]
// 中継を一時フォルダの置き場で起動し、本物の https と、ブラウザの中の取り出せない鍵で、覚えさせる流れを確かめる。
// 証明書: 1 台めは何も足さずに開いて「信じない」と切らせる。2 台めは、この中継の Mac の証明書の鍵だけを信じる形で開く
// （名前の制限・期限の確かめは、tools/autopilot/test/phone-gate-crypto.test.js が openssl と Node の TLS で行う）。
// ほかのサイトの役は、127.0.0.1 の別のポートに出す。
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import {createRequire} from 'node:module';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const {chromium} = require('playwright');
const {createGate} = require('../autopilot/phone-gate/gate.js');
const {createStore} = require('../autopilot/phone-gate/store.js');
const {createMonitorLink} = require('../autopilot/phone-gate/monitor-link.js');
const {lanAddress, limitsFrom} = require('../autopilot/phone-gate/rules.js');

const NAME = 'example-mac.local';
const ADMIN = 18790;
const GATE = 18791;
const IPHONE =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const out = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'phone-gate-shots-'));
fs.mkdirSync(out, {recursive: true});
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-gate-home-'));
const address = lanAddress(os.networkInterfaces());
assert.ok(address, '待つ番地がある');
let router = 'a0:00:00:00:00:01';
const ok = text => console.log(`ok  ${text}`);

const gate = createGate({
    store: createStore(home),
    limits: limitsFrom(null),
    adminPort: ADMIN,
    gatePort: GATE,
    now: Date.now,
    address: () => address,
    macName: () => NAME,
    router: () => router,
    link: createMonitorLink({port: 1, now: Date.now}), // モニターは動いていない
    log: () => {}
});
await gate.start();
const evil = http
    .createServer((q, r) => {
        r.writeHead(200, {'content-type': 'text/html'});
        r.end(`<iframe id="f" src="http://localhost:${ADMIN}/"></iframe>`);
    })
    .listen(0, '127.0.0.1');

const browsers = [];
// コンテナでは、Playwright の付属のブラウザから .local の名前へ届かない（サーバーに接続が来る前に切れる）ので、入っている Chromium を使う
const executablePath = ['/usr/bin/chromium'].find(p => fs.existsSync(p));
const launch = async extra => {
    const b = await chromium.launch({
        executablePath,
        args: ['--no-sandbox', '--no-proxy-server', `--host-resolver-rules=MAP ${NAME} ${address}`, ...extra]
    });
    browsers.push(b);
    return b;
};
const shot = async (page, name) => {
    for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({colorScheme});
        await page.screenshot({path: path.join(out, `${name}-${colorScheme}.png`), fullPage: true});
    }
    await page.emulateMedia({colorScheme: 'light'});
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(wide <= 0, `${name}: 横にはみ出さない`);
};

try {
    const plain = await launch([]);
    const mac = await plain.newPage({viewport: {width: 1000, height: 800}});
    mac.setDefaultTimeout(10000);
    const errors = [];
    mac.on('pageerror', e => errors.push(e.message));
    await mac.goto(`http://localhost:${ADMIN}/`);
    await mac.getByText('閉じています').waitFor();
    await shot(mac, 'mac-empty');
    ok('1 台も覚えていないあいだは、閉じている');

    const taken = http.createServer().listen(GATE, address);
    await mac.getByRole('button', {name: 'スマホを足す'}).click();
    await mac.locator('#notice').getByText('ほかのプログラムが使っているので、開けません').waitFor();
    taken.close();
    await mac.locator('#notice').waitFor({state: 'hidden'});
    ok('QR コードを出していても、入口が開けなければ、わけが出る');

    await mac.getByText('スマホを覚えさせる').waitFor();
    assert.equal(await mac.locator('#approve').isDisabled(), true, '読むまでは押せない');
    await mac.getByText('この Wi-Fi を家にします').waitFor();
    await shot(mac, 'mac-pair');

    const stranger = await plain.newPage();
    await assert.rejects(stranger.goto(gate.currentUrl()), /ERR_CERT_AUTHORITY_INVALID/);
    await stranger.close();
    await mac.getByText('証明書を信じずに切りました').waitFor();
    await shot(mac, 'mac-not-trusted');
    ok('証明書を信じない端末は開けず、Mac に足りないものが出る');

    const {leaf} = JSON.parse(fs.readFileSync(path.join(home, 'certs.json'), 'utf8'));
    const spki = crypto.createPublicKey(leaf.cert).export({type: 'spki', format: 'der'});
    const pin = crypto.createHash('sha256').update(spki).digest('base64');
    const trusting = await launch([`--ignore-certificate-errors-spki-list=${pin}`]);
    const device = {viewport: {width: 390, height: 700}, userAgent: IPHONE, deviceScaleFactor: 2};
    const mine = await trusting.newContext(device);
    const phone = await mine.newPage();
    phone.setDefaultTimeout(10000);
    phone.on('pageerror', e => errors.push(e.message));
    await phone.goto(gate.currentUrl());
    await phone.locator('#digits').waitFor();
    const digits = await phone.locator('#digits').textContent();
    await mac.locator('#digits').getByText(digits, {exact: true}).waitFor();
    assert.match(digits, /^\d{4}$/);
    assert.equal(new URL(phone.url()).hash, '', 'QR コードの文字を URL に残さない');
    await shot(mac, 'mac-digits');
    await shot(phone, 'phone-waiting');
    ok('iPhone と Mac に同じ 4 けたが出る');

    const other = await (await trusting.newContext(device)).newPage();
    await other.goto(gate.currentUrl());
    await other.getByText('ほかのスマホが先に読みました').waitFor();
    await other.goto(`https://${NAME}:${GATE}/`);
    await other.getByText('覚えていない iPhone です').waitFor();
    await shot(other, 'phone-unknown');
    ok('2 台めは読めない・覚えていない端末には何も出ない');

    await mac.locator('#cancel').click();
    await phone.getByText('取り消されました').waitFor();
    assert.equal(await mac.locator('#pair').isVisible(), true, '新しい QR コードが出る（D36）');
    ok('やめると iPhone は取り消され、新しい QR コードが出る');

    await phone.goto(gate.currentUrl());
    await phone.locator('#digits').waitFor();
    await mac.locator('#approve:enabled').click();
    await phone.getByText('この iPhone を覚えました').waitFor();
    await mac.getByText('開いています').waitFor();
    await shot(phone, 'phone-paired');
    await shot(mac, 'mac-door');
    await mac.setViewportSize({width: 390, height: 800});
    await shot(mac, 'mac-door-narrow');
    ok('Mac で押すと、覚えましたと出る');

    await mac.getByRole('button', {name: 'スマホを足す'}).click();
    await mac.locator('#pair').waitFor();
    await phone.goto(gate.currentUrl());
    await phone.locator('#digits').waitFor();
    await mac.locator('#digits').waitFor(); // Mac にも 4 けたが出てから、やめる
    await mac.locator('#cancel:enabled').click();
    await phone.getByText('取り消されました').waitFor();
    await mac.locator('#digits').waitFor({state: 'hidden'});
    await mac.locator('#cancel:enabled').click();
    await mac.locator('#pair').waitFor({state: 'hidden'});
    ok('覚えている iPhone の覚え直しをやめても、「覚えました」と出さない');

    await phone.close();
    const again = await mine.newPage();
    await again.goto(`https://${NAME}:${GATE}/`);
    await again.getByText('この iPhone は、覚えてあります').waitFor();
    await shot(again, 'phone-known');
    const exported = await again.evaluate(
        () =>
            new Promise(done => {
                const open = indexedDB.open('autopilot-phone');
                open.onsuccess = () => {
                    const get = open.result.transaction('keys').objectStore('keys').get('device');
                    get.onsuccess = () =>
                        crypto.subtle.exportKey('jwk', get.result.privateKey).then(
                            () => done('exported'),
                            e => done(e.name)
                        );
                };
            })
    );
    assert.equal(exported, 'InvalidAccessError', '鍵は取り出せない');
    assert.deepEqual(await mine.cookies(), [], 'cookie を使わない');
    ok('開き直しても、鍵で見分ける。鍵は取り出せない');

    const site = await plain.newPage();
    await site.goto(`http://localhost:${evil.address().port}/`);
    const tried = await site.evaluate(async url => {
        const post = await fetch(`${url}/api/qr/new`, {method: 'POST', body: '{}'}).then(
            () => 'through',
            () => 'blocked'
        );
        const read = await fetch(url).then(
            () => 'through',
            () => 'blocked'
        );
        return [post, read];
    }, `http://localhost:${ADMIN}`);
    assert.deepEqual(tried, ['blocked', 'blocked']);
    assert.equal(
        site.frames().some(f => f.url().startsWith(`http://localhost:${ADMIN}`)),
        false,
        '枠に入らない'
    );
    assert.equal(await mac.locator('#pair').isVisible(), false);
    ok('ほかのページからは、読めず・押せず・枠に入らない');

    await mac.setViewportSize({width: 1000, height: 500});
    router = 'a0:00:00:00:00:02';
    await mac.getByText('家の Wi-Fi ではないので、自動で閉じました').waitFor();
    await shot(mac, 'mac-away');
    await again.reload().catch(() => {});
    await mac.getByRole('button', {name: 'この Wi-Fi も家にする'}).click();
    await mac.getByText('開いています').waitFor();
    await mac.getByText('家の Wi-Fi の一覧').click();
    await shot(mac, 'mac-homes');
    router = 'a0:00:00:00:00:01';
    await mac.getByRole('button', {name: /を家から外す/}).nth(1).click();
    await mac.locator('#homes li').nth(1).waitFor({state: 'detached'});
    await mac.getByText('家の Wi-Fi の一覧').click();
    ok('ほかの Wi-Fi で閉じ、家に足すと開く。一覧から外せる');

    await again.goto(`https://${NAME}:${GATE}/`);
    await again.getByText('この iPhone は、覚えてあります').waitFor();
    await mac.locator('#door .shut').click();
    await mac.getByText('人間が閉じました。開くまで、家の Wi-Fi でも開きません。').waitFor();
    await shot(mac, 'mac-shut');
    await again.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await again.getByRole('link', {name: 'GitHub で答える'}).waitFor();
    await shot(again, 'phone-off');
    await mac.getByRole('button', {name: '入口を開く'}).click();
    await mac.getByText('開いています').waitFor();
    ok('1 回押すと閉じ、開いている途中の iPhone も止まる。押すと開く');

    await other.goto(`https://${NAME}:${GATE}/#nise`);
    for (let i = 0; i < 4; i++) {
        await other.getByText('覚えていない iPhone です').waitFor();
        await other.evaluate(() => { document.getElementById('note').textContent = ''; location.hash = 'nise'; });
    }
    await mac.getByText('まちがった QR コードや鍵で').waitFor();
    await shot(mac, 'mac-mistakes');
    await mac.getByRole('button', {name: '入口を開く'}).click();
    await mac.getByText('開いています').waitFor();
    ok('まちがいが続くと閉じて、わけが出る');

    await again.getByRole('button', {name: 'もう一度つなぐ'}).click();
    await again.getByText('この iPhone は、覚えてあります').waitFor();
    await mac.getByRole('button', {name: /を忘れさせる/}).click();
    await mac.getByText('忘れさせました').waitFor();
    await shot(mac, 'mac-forgotten');
    await again.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    // 1 台も覚えていないので、入口も閉じている
    await again.getByText('入口が閉じています').waitFor();
    ok('忘れさせると、開いている途中のスマホも開けなくなる');
    assert.deepEqual(errors, []);
    console.log(`撮った画面: ${out}`);
} finally {
    for (const b of browsers) await b.close();
    evil.close();
    await gate.stop();
    fs.rmSync(home, {recursive: true, force: true});
}
