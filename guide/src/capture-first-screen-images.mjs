// Take the images of the guide about the first screen (guide/first-screen/images/) from the editor as it is now.
//
//   node tools/playwright-verify/on-preview.mjs --url https://preview.smalruby.app/develop/ guide/src/capture-first-screen-images.mjs
//                                                      write the images from a preview (--pr <PR> for the one of a PR)
//   node guide/src/build.mjs                           rebuild the page (it reads the sizes of the images)
//
// on-preview.mjs gives the URL in BASE_URL. Without it, the dev server at http://localhost:8601 is used.
// Every image starts from a browser that has never opened Smalruby. The orange frames are drawn by this script.
// Images are 2x (guide/src/build.mjs shows them at half their size).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright-chromium';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../first-screen/images');
const GUI_URL = `${(process.env.BASE_URL || 'http://localhost:8601').replace(/\/$/, '')}/`;
// class_hours: always in class, so that the welcome bubble does not cover the screen
const QUERY = '?no_beforeunload=1&locale=ja&class_hours=sun-sat%2000:00-24:00';
// The menu bar hides its words (shows only the icons) on a narrower screen
const VIEWPORT = { width: 1280, height: 600 };

const SETTINGS = '[data-testid="settings-menu"]';
const JOIN = 'li:has([data-testid="settings-join-classroom"])';
const HANDY = 'li:has([data-testid="settings-handy-features"])';
const RESETS = '[data-testid="settings-reset"]';
const RESET = 'li:has(> [data-testid="settings-reset-display"])';
const CLASSROOM = '[data-testid="classroom-menu-button"]';

const openSettings = async (page) => {
    await page.locator(SETTINGS).click();
    await page.locator(HANDY).waitFor();
};

// Draw a frame around each element, with its number when there are two or more
const frame = async (page, locators) => {
    const boxes = [];
    for (const l of locators) boxes.push(await l.boundingBox());
    await page.evaluate((list) => {
        list.forEach((b, i) => {
            const el = document.createElement('div');
            const pad = 2;
            el.style.cssText = `position:fixed;z-index:99999;pointer-events:none;box-sizing:border-box;border:3px solid #FF8C1A;border-radius:6px;left:${
                Math.max(b.x - pad, 0)
            }px;top:${b.y - pad}px;width:${b.width + pad * 2}px;height:${b.height + pad * 2}px`;
            if (list.length > 1) {
                const n = document.createElement('div');
                n.textContent = String(i + 1);
                n.style.cssText =
                    `position:absolute;left:${Math.max(-14, 4 - b.x)}px;top:-14px;width:26px;height:26px;border-radius:50%;background:#B85500;color:#fff;font:700 16px/26px sans-serif;text-align:center`;
                el.appendChild(n);
            }
            document.body.appendChild(el);
        });
    }, boxes);
};

// The open menu, with the menu bar and its submenu on the right
const MENU_CLIP = { x: 0, y: 0, width: 480, height: 366 };

const SHOTS = [
    {
        file: 'join-class.png',
        clip: MENU_CLIP,
        run: async (page) => {
            await openSettings(page);
            await frame(page, [page.locator(JOIN)]);
        },
    },
    {
        file: 'class-in-menu-bar.png',
        // From 「編集」 to 「クラス」 only: with the whole menu bar, the words are too small to read on a phone
        clip: { x: 284, y: 0, width: 500, height: 84 },
        storage: { 'smalruby:classroomUsed': 'true' },
        run: async (page) => frame(page, [page.locator(CLASSROOM).first()]),
    },
    {
        file: 'handy-features-menu.png',
        clip: MENU_CLIP,
        run: async (page) => {
            await openSettings(page);
            await frame(page, [page.locator(HANDY)]);
        },
    },
    {
        file: 'handy-features-on.png',
        clip: { x: 0, y: 40, width: 910, height: 560 },
        run: async (page) => {
            await openSettings(page);
            await page.locator(HANDY).click();
            await page.waitForTimeout(1500);
            await frame(page, [
                page.locator('[data-testid="palette-toggle-button"]'),
                page.locator('button[class*="blocks-screenshot-button"]').first(),
                page.getByText('バックパック', { exact: true }).locator('..'),
            ]);
        },
    },
    {
        file: 'reset-display.png',
        clip: MENU_CLIP,
        run: async (page) => {
            await openSettings(page);
            await page.locator(RESETS).click();
            await page.locator(RESET).waitFor();
            await frame(page, [page.locator(RESET)]);
        },
    },
];

const main = async () => {
    fs.mkdirSync(OUT, { recursive: true });
    const proxy = process.env.HTTPS_PROXY && /^https:/.test(GUI_URL) ? { server: process.env.HTTPS_PROXY } : undefined;
    const browser = await chromium.launch({
        headless: true,
        channel: 'chromium',
        args: ['--no-sandbox', '--disable-gpu', '--enable-unsafe-swiftshader'],
        proxy,
    });
    try {
        const take = async (shot) => {
            // A new context for each image: nothing is left in the storage
            const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2 });
            await context.addInitScript((items) => {
                Object.entries(items).forEach(([k, v]) => localStorage.setItem(k, v));
            }, shot.storage || {});
            const page = await context.newPage();
            await page.goto(`${GUI_URL}${QUERY}`);
            await page.waitForSelector('.blocklyBlockCanvas', { state: 'attached', timeout: 120000 });
            await page.waitForTimeout(4000);
            await shot.run(page);
            await page.screenshot({ path: path.join(OUT, shot.file), clip: shot.clip });
            console.log(`wrote guide/first-screen/images/${shot.file}`);
            await context.close();
        };
        // One at a time: an editor takes about 400 MB (.claude/rules/parallel-work.md)
        for (const shot of SHOTS) await take(shot);
    } finally {
        await browser.close();
    }
};

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
