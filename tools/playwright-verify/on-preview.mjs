// 確かめのスクリプトを、手元の dev server の代わりに CI のプレビュー（https://preview.smalruby.app/<slug>/）で流す。
//   node tools/playwright-verify/on-preview.mjs --pr <PR> <script.mjs> [script の引数...]
//   node tools/playwright-verify/on-preview.mjs --url <プレビューの URL> <script.mjs> [...]
// --pr は、PR の head のプレビューができるまで待つ（最長 8 分。まだなら、もう一度流す）。できていなければスクリプトを流さない。
// ブラウザはコンテナで 1 つのものを使い回す（tools/autopilot/src/shared-browser-hook.js。プロキシもここで足す）。
// スクリプトには BASE と BASE_URL で URL を渡す。HEADLESS などほかの環境変数はそのまま渡る。
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const [flag, value, script, ...args] = process.argv.slice(2);

const fail = (message) => {
    console.error(`on-preview: ${message}`);
    process.exit(1);
};

if (!['--pr', '--url'].includes(flag) || !value || !script) {
    fail('使い方: node on-preview.mjs --pr <PR>|--url <URL> <script.mjs> [引数...]');
}

let url = value;
if (flag === '--pr') {
    const tool = path.join(here, '..', 'autopilot', 'bin', 'preview-status');
    const status = JSON.parse(execFileSync(tool, ['--pr', value, '--wait', '8'], { encoding: 'utf8' }));
    if (!status.ready) fail(`${status.text}（state: ${status.state}）`);
    url = status.url;
}
if (!/^https:\/\/preview\.smalruby\.app\/[^/?#]+\/?$/.test(url)) fail(`プレビューの URL ではない: ${url}`);

const base = url.replace(/\/$/, '');
console.log(`on-preview: ${base}`);
const result = spawnSync(
    process.execPath,
    ['--require', path.join(here, '..', 'autopilot', 'src', 'shared-browser-hook.js'), script, ...args],
    { stdio: 'inherit', env: { ...process.env, BASE: base, BASE_URL: base } },
);
process.exit(result.status ?? 1);
