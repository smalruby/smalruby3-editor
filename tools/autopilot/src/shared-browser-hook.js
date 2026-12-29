'use strict';
/**
 * Playwright の `chromium.launch` を、使い回しのブラウザへの接続に替える仕込み（#5575）。
 *
 * `node --require` で読みこむ（worker の環境では NODE_OPTIONS に入っている）。確かめのスクリプトも、worker が自分で書いた
 * スクリプトも、書き方を変えずに使い回しになる。worker のすべての node が読むので、playwright が読みこまれるまで
 * 何もせず、失敗しても必ず元の動きに戻す。
 */
const fs = require('node:fs');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');

/**
 * つないだブラウザでは `download.path()` が使えないので、一時のファイルに保存してそのパスを返す形に替える。
 * クラスは公開されていないので、最初のダウンロードから prototype をたどる。
 * @param {object} download Playwright の Download
 */
function patchDownload(download) {
    const proto = Object.getPrototypeOf(download);
    if (proto.sharedBrowserPatched) return;
    proto.sharedBrowserPatched = true;
    const saved = new WeakMap();
    proto.path = function pathByCopy() {
        if (!saved.has(this)) {
            saved.set(this, (async () => {
                const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shared-browser-'));
                process.once('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
                const file = path.join(dir, 'download');
                await this.saveAs(file);
                return file;
            })());
        }
        return saved.get(this);
    };
}

/**
 * @param {object} chromium Playwright の chromium
 * @param {object} deps
 * @param {function(): Promise<object>} deps.acquire
 * @param {object} deps.env
 * @param {function(string): void} [deps.warn]
 */
function patchChromium(chromium, { acquire, env, warn = () => {} }) {
    const { isShareableLaunch } = require('./shared-browser');
    const { proxyLaunchOptions } = require('./pw-check');
    const launch = chromium.launch.bind(chromium);
    // chromium は HTTPS_PROXY を読まないので、自分で起動するときもプロキシを足す
    const launchOwn = (options) => launch({ ...proxyLaunchOptions(env), ...options });

    chromium.launch = async (options) => {
        if (!isShareableLaunch(options, env)) return launchOwn(options);
        let lease = null;
        let browser;
        try {
            lease = await acquire();
            browser = await chromium.connect(lease.ws);
        } catch (e) {
            if (lease) lease.end();
            warn(`使い回しのブラウザを使えないので、自分で起動する: ${e.message}`);
            return launchOwn(options);
        }
        browser.once('disconnected', () => lease.end());
        const newContext = browser.newContext.bind(browser);
        browser.newContext = async (...args) => {
            const context = await newContext(...args);
            // スクリプトが受けとる前に替えるので、ページができたらすぐ聞く
            context.on('page', (page) => page.on('download', patchDownload));
            const newPage = context.newPage.bind(context);
            context.newPage = async () => {
                const granted = await lease.page().catch(() => null); // 番人が落ちても、確かめは続ける
                if (granted && granted.forced) {
                    warn('同時に開く画面が多すぎる。使い終わった画面・context を close するか、1 枚を使い回す');
                }
                try {
                    const page = await newPage();
                    page.once('close', () => lease.releasePage());
                    return page;
                } catch (e) {
                    lease.releasePage();
                    throw e;
                }
            };
            return context;
        };
        return browser;
    };
}

/** require では名前、import では index.js の絶対パスで来る */
const PLAYWRIGHT_CORE_RE = /(?:^|[\\/])playwright-core(?:[\\/]index\.js)?$/;

function install() {
    const load = Module._load;
    const seen = new WeakSet();
    Module._load = function sharedBrowserLoad(request, ...rest) {
        const exports = load.call(this, request, ...rest);
        if (PLAYWRIGHT_CORE_RE.test(request) && exports && exports.chromium && !seen.has(exports.chromium)) {
            seen.add(exports.chromium);
            try {
                const { acquire } = require('./shared-browser-io');
                const warn = (m) => process.stderr.write(`[shared-browser] ${m}\n`);
                const who = `${process.cwd()} ${process.argv[1] || ''}`.trim();
                const owner = process.env.AUTOPILOT_ISSUE || process.cwd();
                patchChromium(exports.chromium, {
                    env: process.env, warn, acquire: () => acquire({ who, owner, proc: process.pid, warn }),
                });
            } catch { /* 仕込めなければ、これまでどおり自分で起動する */ }
        }
        return exports;
    };
}

module.exports = { patchChromium, patchDownload, install };

// `--require` で読まれたときだけ仕込む（テストやほかのモジュールから require したときは仕込まない）
if (!module.parent || module.parent.id === 'internal/preload') install();
