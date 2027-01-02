#!/usr/bin/env node
'use strict';
/**
 * main.js — スマホの入口の中継を起動する（#6123）。**ホスト用の clone から bin/devc が動かす**（手で起動しない）。
 * 共有の checkout（コンテナから書きかえられる）のコードは読まない。引数の --workspace-folder は、
 * bin/devc が自分の起動したものを見分けるための印で、そのフォルダは開かない。
 *
 * License: MIT（tools/autopilot/LICENSE）
 */
const { execFileSync } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');
const { createGate } = require('./gate');
const { createStore } = require('./store');
const { createMonitorLink } = require('./monitor-link');
const { lanPort, limitsFrom, localName, parseArp, parseRoute } = require('./rules');

const log = (text) => process.stderr.write(`${new Date().toISOString()} [phone-gate] ${text}\n`);

/** Mac の「○○.local」の名前。os.hostname() は、つないだ先で変わることがあるので scutil に聞く */
function readMacName() {
    if (process.platform !== 'darwin') return localName(os.hostname());
    try {
        return localName(execFileSync('/usr/sbin/scutil', ['--get', 'LocalHostName'], { encoding: 'utf8', timeout: 3000 }));
    } catch {
        return '';
    }
}

/**
 * つないでいるルーターの機械の番地（f8）。Wi-Fi の名前は、同じ名前のほかの Wi-Fi と見分けられないので使わない。
 * VPN を使っていると、既定の道がその先を向くことがあるので、待つ口（en0 など）の道を聞き直す。
 */
function readRouter({ name, address }) {
    if (!address) return '';
    const run = (file, args) => execFileSync(file, args, { encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] });
    try {
        let route = parseRoute(run('/sbin/route', ['-n', 'get', 'default']));
        if (route.name !== name) route = parseRoute(run('/sbin/route', ['-n', 'get', '-ifscope', name, 'default']));
        return route.gateway && route.name === name ? parseArp(run('/usr/sbin/arp', ['-n', route.gateway]), name) : '';
    } catch {
        return '';
    }
}

/** 何度も聞かないように、しばらく同じ答えを使う */
const cached = (read, ms, keyOf = () => '') => {
    let at = -Infinity;
    let key;
    let value;
    return () => {
        const k = keyOf();
        if (Date.now() - at >= ms || k !== key) [value, at, key] = [read(), Date.now(), k];
        return value;
    };
};

async function main() {
    const store = createStore(path.join(os.homedir(), '.config', 'smalruby-phone'));
    const settings = store.settings();
    const port = (v, fallback) => (Number.isInteger(v) && v > 1023 && v < 65536 ? v : fallback);
    const adminPort = port(settings.adminPort, 8790);
    const lan = () => lanPort(os.networkInterfaces());
    const gate = createGate({
        store, limits: limitsFrom(settings), adminPort, gatePort: port(settings.gatePort, 8791), log,
        now: Date.now, address: () => lan().address, macName: cached(readMacName, 10000),
        // 番地が替わったら、すぐ聞き直す
        router: cached(() => readRouter(lan()), 5000, () => JSON.stringify(lan())),
        link: createMonitorLink({ port: port(settings.monitorPort, 8787), now: Date.now }),
    });
    const quit = () => gate.stop().finally(() => process.exit(0));
    process.on('SIGINT', quit);
    process.on('SIGTERM', quit);
    await gate.start();
    log(`「スマホの入口」: http://localhost:${adminPort}/`);
}

main().catch((e) => {
    log(`起動できない: ${e.code === 'EADDRINUSE' ? 'ポートが使われている（~/.config/smalruby-phone/settings.json の adminPort で変えられる）' : e.message}`);
    process.exit(1);
});
