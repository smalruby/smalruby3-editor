/**
 * 「はじめの一歩」（スモウルビーの地図・最初の 5 分の台本）に使う画面を撮る。
 *
 *   images/editor-map-1300x600.png   … 地図の写真（レッスン 1-2、ヒントを小さくした画面。1300×600・2 倍）
 *   images/editor-map-rects.js       … 写真の中の 9 つの部分の矩形（map.html が線を引くのに使う）
 *   images/hint-open.png             … 開いたヒント（台本の ④）
 *   images/hint-minimized.png        … 小さくしたヒント（台本の ④）
 *
 * 部分の探し方は packages/scratch-gui/src/lib/lessons/hint-targets.js の TARGET_SPECS と同じ。
 * 撮る先は https://smalruby.app/（BASE_URL で変えられる。直したものを本番に出す前に撮るときは、PR のプレビューの URL を渡す）。
 * Google の画面・生徒の名前は写さない（ログインしない・新しい作品のまま）。
 *
 * 実行: node assignments/src/first-step/capture-screens.mjs
 * 注意: chromium は channel 'chromium' が必要（headless_shell はこの環境で SIGSEGV）。
 */
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'images');
const BASE_URL = process.env.BASE_URL || 'https://smalruby.app/';
const URL = `${BASE_URL}?no_beforeunload=1&locale=ja`;
const CHALLENGE = 'blocks-l1-arrow-move';

const SPECS = {
    // タブはコード・コスチューム・音・ルビーの 4 つ（#2142）
    tabs: { selectors: ['[class*="gui_tab_"]:nth-child(-n+4)'], union: true },
    palette: { selectors: ['[class*="blocks_blocks_"] .blocklyFlyout', '[class*="blocks_blocks_"] .blocklyToolbox'], union: true },
    codeArea: {
        selectors: ['[class*="blocks_blocks_"] .blocklySvg'],
        subtract: ['[class*="blocks_blocks_"] .blocklyFlyout', '[class*="blocks_blocks_"] .blocklyToolbox'],
    },
    stage: { selectors: ['[class*="stage_stage-wrapper_"]'] },
    flagStop: { selectors: ['[class*="green-flag_green-flag_"]', '[class*="stop-all_stop-all_"]'], union: true },
    spriteList: { selectors: ['[class*="sprite-selector_sprite-selector_"]'] },
    backdrop: { selectors: ['[class*="stage-selector_stage-selector_"]'] },
    taskBar: { selectors: ['[data-testid="lesson-task-bar"]'] },
    hint: { selectors: ['[data-testid="lesson-task-bar-hint"]'] },
    hintMinimized: { selectors: ['[data-testid="lesson-hint-minimized"]'] },
};

const findRects = (page) =>
    page.evaluate((specs) => {
        const rects = (sels) =>
            sels
                .flatMap((s) => [...document.querySelectorAll(s)])
                .map((el) => el.getBoundingClientRect())
                .filter((r) => r.width > 0 && r.height > 0)
                .map((r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }));
        const out = {};
        for (const [name, spec] of Object.entries(specs)) {
            const found = rects(spec.selectors);
            if (!found.length) throw new Error(`not found: ${name}`);
            let r = spec.union
                ? found.reduce((a, b) => ({
                      left: Math.min(a.left, b.left),
                      top: Math.min(a.top, b.top),
                      right: Math.max(a.right, b.right),
                      bottom: Math.max(a.bottom, b.bottom),
                  }))
                : found[0];
            for (const s of rects(spec.subtract || [])) {
                if (s.right > r.left && s.right < r.right) r = { ...r, left: s.right };
            }
            out[name] = r;
        }
        return out;
    }, SPECS);

const launch = async () => {
    for (let i = 0; ; i++) {
        try {
            return await chromium.launch({ headless: true, channel: 'chromium', args: ['--no-sandbox', '--disable-gpu'] });
        } catch (e) {
            if (i >= 2) throw e;
        }
    }
};

const b = await launch();
try {
    const p = await b.newPage({ viewport: { width: 1300, height: 600 }, deviceScaleFactor: 2, locale: 'ja-JP' });
    await p.goto(URL, { waitUntil: 'load', timeout: 120000 });
    await p.waitForFunction(() => window.smalruby && window.smalruby.startChallenge, null, { timeout: 120000 });
    await p.waitForTimeout(1500);
    await p.evaluate((id) => window.smalruby.startChallenge(id), CHALLENGE);
    // レッスン 1 はヒントが自動で開く
    await p.waitForSelector('[data-testid="lesson-hint"]', { timeout: 20000 });
    await p.waitForTimeout(1500);
    await p.locator('[data-testid="lesson-hint"]').screenshot({ path: `${DIR}/hint-open.png` });

    await p.click('[data-testid="lesson-hint-close"]');
    await p.waitForSelector('[data-testid="lesson-hint-minimized"]', { timeout: 10000 });
    await p.mouse.move(650, 590);
    await p.waitForTimeout(1000);
    await p.locator('[data-testid="lesson-hint-minimized"]').screenshot({ path: `${DIR}/hint-minimized.png` });

    await p.screenshot({ path: `${DIR}/editor-map-1300x600.png` });
    const rects = await findRects(p);
    fs.writeFileSync(
        `${DIR}/editor-map-rects.js`,
        `// capture-screens.mjs が書く（手で直さない）。写真（1300×600）の中の部分の矩形\n` +
            `window.MAP_RECTS = ${JSON.stringify(rects, null, 4)};\n`,
    );
    console.log(rects);
} finally {
    await b.close();
}
console.log('done');
