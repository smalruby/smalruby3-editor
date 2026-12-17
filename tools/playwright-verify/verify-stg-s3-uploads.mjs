// stg の S3 のバケットに、ブランチプレビューのブラウザから届くかを確かめる（#3924）。
//
// 外への通信の許可の一覧（.devcontainer/proxy/allowlist.txt）の S3 の名前を変えて反映したあとに流す。
//   1. 一覧にある `*.s3.<region>.amazonaws.com` の名前すべてに、ブラウザから届くか（S3 の応答の状態が返れば届いている。
//      プロキシに切られると net::ERR_... になる）。
//   2. 不具合の報告の添付: stg の API で報告を作り、署名付き URL に作品・サムネイル・スクリーンショットを PUT し、
//      管理者の詳細の URL で作品を読み戻して中身が一致するかを見る。作った報告は wont_fix にして TTL で消す。
// クラス管理の提出（作品・サムネイル・スクリーンショット）は verify-classroom-student-flow-e2e.mjs で確かめる。
//
//   BASE=https://preview.smalruby.app/<slug>/ node verify-stg-s3-uploads.mjs
//
// 前提: .env に DEV_BYPASS_TOKEN（ログに出さない）。BASE は stg の API を見るブランチプレビュー
// （stg の API の CORS は https://preview.smalruby.app を通す）。headless・同梱の chromium で動く。

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..', '..');
const envText = readFileSync(resolve(REPO_ROOT, '.env'), 'utf8');
const DEV_TOKEN = (envText.match(/^DEV_BYPASS_TOKEN=(.+)$/m) || [])[1]?.trim().replace(/^"|"$/g, '');
if (!DEV_TOKEN) throw new Error('DEV_BYPASS_TOKEN missing in .env');

const BASE = process.env.BASE || process.env.BASE_URL;
if (!BASE || !BASE.startsWith('https://preview.smalruby.app/')) {
    throw new Error('BASE must be a branch preview: https://preview.smalruby.app/<slug>/');
}
const BUG_REPORT_API = (process.env.BUG_REPORT_API || 'https://stg.bug-report.api.smalruby.app').replace(/\/$/, '');

const allowlist = readFileSync(resolve(REPO_ROOT, '.devcontainer/proxy/allowlist.txt'), 'utf8');
const s3Hosts = allowlist
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^[a-z0-9.-]+\.s3\.[a-z0-9-]+\.amazonaws\.com$/.test(l));

const results = [];
const record = (name, ok, detail = '') => {
    results.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
try {
    const page = await browser.newPage();
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });

    // 1. 届くか: no-cors の GET は応答の状態を読めないが、プロキシに切られたときだけ reject する。
    for (const host of s3Hosts) {
        const err = await page.evaluate(async (h) => {
            try {
                await fetch(`https://${h}/`, { mode: 'no-cors' });
                return null;
            } catch (e) {
                return String(e);
            }
        }, host);
        record(`届く: ${host}`, err === null, err || '');
    }

    // 2. 不具合の報告の添付
    const out = await page.evaluate(
        async ({ api, token }) => {
            const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
            const r = {};
            const created = await fetch(`${api}/bug-reports`, {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    description: 'verify-stg-s3-uploads: stg S3 reachability check (test data)',
                    screenshotCount: 1,
                    appContext: { rubyVersion: 2 },
                }),
            });
            r.create = created.status;
            const c = await created.json().catch(() => ({}));
            if (!c.reportId) return r;
            // S3 に届かない（プロキシに切られる）と fetch は reject する。そこで抜けると、作った報告が new のまま
            // stg に残る（TTL は終わりの状態にしたときだけ付く）。どこで失敗しても最後に wont_fix にする。
            const attempt = async (step) => {
                try {
                    return await step();
                } catch (e) {
                    return String(e);
                }
            };
            try {
                const payload = `verify-stg-s3-uploads-${Date.now()}`;
                const png = new Blob([new Uint8Array([137, 80, 78, 71])]);
                const put = (url, body, type) =>
                    url
                        ? attempt(
                              async () =>
                                  (await fetch(url, { method: 'PUT', headers: { 'Content-Type': type }, body })).status,
                          )
                        : null;
                r.project = await put(c.uploadUrl, payload, 'application/x.scratch.sb3');
                r.thumbnail = await put(c.thumbnailUploadUrl, png, 'image/png');
                r.screenshot = await put(c.screenshotUploadUrls?.[0], png, 'image/png');
                const detail = await fetch(`${api}/admin/bug-reports/${c.reportId}`, { headers });
                r.adminDetail = detail.status;
                const d = await detail.json().catch(() => ({}));
                if (d.projectUrl) {
                    r.readBack = await attempt(async () => {
                        const got = await fetch(d.projectUrl);
                        r.same = (await got.text()) === payload;
                        return got.status;
                    });
                }
            } finally {
                r.cleanup = await attempt(
                    async () =>
                        (
                            await fetch(`${api}/admin/bug-reports/${c.reportId}`, {
                                method: 'PATCH',
                                headers,
                                body: JSON.stringify({ status: 'wont_fix' }),
                            })
                        ).status,
                );
            }
            return r;
        },
        { api: BUG_REPORT_API, token: DEV_TOKEN },
    );
    record('不具合の報告を作る', out.create === 201, `status ${out.create}`);
    record('添付の作品を S3 に置く', out.project === 200, `status ${out.project}`);
    record('添付のサムネイルを S3 に置く', out.thumbnail === 200, `status ${out.thumbnail}`);
    record('添付のスクリーンショットを S3 に置く', out.screenshot === 200, `status ${out.screenshot}`);
    record('置いた作品を読み戻すと同じ', out.readBack === 200 && out.same === true, `status ${out.readBack}`);
    record('確かめた報告を wont_fix にする（TTL で消える）', out.cleanup === 200, `status ${out.cleanup}`);
} finally {
    await browser.close();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} PASS`);
process.exit(failed ? 1 : 0);
