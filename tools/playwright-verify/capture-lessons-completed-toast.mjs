// Retake the「できた！」(completed toast) screenshots of docs/lessons at the lesson PC size (1300x600).
// Only the dev server is needed: each shot opens a fresh page (empty lesson record), opens the
// challenge and marks challenges done through the debug hook `window.smalruby.lessonGoal`.
//
//   node capture-lessons-completed-toast.mjs                  # → tmp/lessons-completed-toast/
//   DOCS_SHOTS=1 node capture-lessons-completed-toast.mjs     # + docs/lessons/screenshots
//   ONLY=0101,0104 node capture-lessons-completed-toast.mjs   # only some of them
//   BASE=http://localhost:8611 node capture-lessons-completed-toast.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = (process.env.BASE || 'http://localhost:8601').replace(/\/$/, '');
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp', 'lessons-completed-toast');
const DOCS_DIR = resolve(REPO_ROOT, 'docs/lessons/screenshots');
const DOCS_SHOTS = process.env.DOCS_SHOTS === '1';
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const VIEWPORT = { width: 1300, height: 600 };
mkdirSync(SHOT_DIR, { recursive: true });

const L1 = ['blocks-l1-key-sound', 'blocks-l1-arrow-move', 'blocks-l1-click-say', 'blocks-l1-repeat'];

// done: challenges marked done before; open: the challenge the toast is for; choose: the index of
// the quiz choice to press, if any (key-sound's answer is 0, repeat's is 2: courses.js).
const SHOTS = [
    { id: '0101', file: '0101-completed-toast-1300x600.png', open: 'blocks-l1-arrow-move' },
    { id: '0103', file: '0103-completed-toast-lesson-1300x600.png', done: L1.slice(0, 3), open: 'blocks-l1-repeat' },
    { id: '0104', file: '0104-completed-toast-quiz-1300x600.png', open: 'blocks-l1-key-sound' },
    { id: '0105', file: '0105-completed-toast-quiz-wrong-1300x600.png', open: 'blocks-l1-key-sound', choose: 2 },
    {
        id: '0106',
        file: '0106-completed-toast-quiz-lesson-correct-1300x600.png',
        done: L1.slice(0, 3),
        open: 'blocks-l1-repeat',
        choose: 2,
    },
    {
        id: '0107',
        file: '0107-completed-toast-quiz-programmer-1300x600.png',
        open: 'blocks-l1-repeat',
        choose: 2,
    },
    // The practice board shows when the Artec Robo extension is loaded and no Studuino is connected.
    {
        id: '0108',
        file: '0108-completed-toast-practice-board-1300x600.png',
        open: 'ctrl-l1-measure',
        extension: 'smalrubotS1',
    },
    // 0-1「どこでしょう？」を 1 回もまちがえずに答えると、「できた！」に「レッスン 1 へ進む」が出る
    // (lessonSkipOffer). The toast comes from the goal, so the quiz is answered instead of markCompleted.
    { id: '0532', file: '0532-lesson0-where-perfect-skip-1300x600.png', open: 'blocks-l0-where', partQuiz: true },
    // チャットをつくろう: the quiz is answered right (courses.js challengeQuiz). `library` opens the lesson table
    // there (`?lesson=<course>/<lesson>`) and starts the challenge from its card like a student, so the setup of the
    // challenge runs (シマラビ・シマネコ and the mesh extension). The debug hook openChallenge skips the setup.
    { id: '0704', file: '0704-chat-l1-sequence-quiz-1300x600.png', open: 'chat-l1-sequence', choose: 1, library: 'chat-wo-tsukurou/chat-l1' },
    { id: '0710', file: '0710-chat-l2-timer-quiz-1300x600.png', open: 'chat-l2-timer', choose: 0, library: 'chat-wo-tsukurou/chat-l2' },
    { id: '0714', file: '0714-chat-l3-mesh-variable-quiz-1300x600.png', open: 'chat-l3-mesh-variable', choose: 1, library: 'chat-wo-tsukurou/chat-l3' },
    { id: '0720', file: '0720-chat-l4-dm-quiz-1300x600.png', open: 'chat-l4-dm', library: 'chat-wo-tsukurou/chat-l4' },
    // 5-3 is the only required challenge of lesson 5: the lesson is cleared with 1 done (lessonDetailSome).
    { id: '0724', file: '0724-chat-l5-auto-reply-quiz-1300x600.png', open: 'chat-l5-auto-reply', choose: 0, library: 'chat-wo-tsukurou/chat-l5' },
    {
        id: '1002',
        file: '1002-completed-toast-related-materials-1300x600.png',
        done: ['chat-l1-sequence', 'chat-l1-repeat', 'chat-l1-branch'],
        open: 'chat-l1-read-diagram',
    },
    // じゅんびチェック: the choice for each question (the toast comes from the goal). Wrong ones become「おすすめ」.
    // チャット: the answers are 0, 1, 2, 0 → wrong on どこでしょう？ and 数えよう.
    {
        id: '0736',
        file: '0736-chat-readiness-result-recommended-1300x600.png',
        open: 'chat-l0-readiness',
        readiness: [1, 1, 0, 0],
    },
    // 自動でセンサーとモーターでうごかそう: the answers are 0, 1, 2, 0 → wrong on くり返し and 変数.
    {
        id: '0902',
        file: '0902-ctrl-readiness-result-recommended-1300x600.png',
        open: 'ctrl-l0-readiness',
        readiness: [0, 0, 2, 1],
    },
];

// Answer the じゅんびチェック with the given choices, pressing「次へ」after each.
const answerReadiness = async (page, choices) => {
    const panel = page.locator('[data-testid="lesson-readiness-check"]');
    for (const [i, choice] of choices.entries()) {
        await page.locator(`[data-testid="lesson-readiness-check"][data-index="${i}"]`).waitFor({ timeout: 10000 });
        await panel.locator(`[data-testid="lesson-quiz-choice"][data-index="${choice}"]`).click();
        await page.waitForTimeout(300);
        await panel.locator('[data-testid="lesson-readiness-check-next"]').click();
        await page.waitForTimeout(300);
    }
};

// Answer every question of the「どこでしょう？」quiz right: click the middle of the asked part. The place is found
// the same way as the app does (hint-targets.js findHintTargetRect, through the dev bundle's webpack modules).
const answerPartQuiz = async (page) => {
    // The hint opens by itself over the code area and would take the click for「スクリプトエリア」: finish it first.
    const finish = page.locator('[data-testid="lesson-hint-finish"]');
    if (await finish.count()) {
        await finish.click();
        await page.waitForTimeout(400);
    }
    const question = page.locator('[data-testid="lesson-part-quiz-question"]');
    for (let i = 0; i < 10 && (await question.count()); i++) {
        const label = await question.getAttribute('data-part');
        const point = await page.evaluate((part) => {
            let req;
            window.webpackChunkGUI.push([[`__probe_${Date.now()}`], {}, (r) => (req = r)]);
            let hints;
            let names;
            for (const id of Object.keys(req.c)) {
                const m = req.c[id] && req.c[id].exports;
                if (m && m.findHintTargetRect && m.HINT_TARGETS) hints = m;
                if (m && Array.isArray(m.PART_NAMES)) names = m;
            }
            const found = names.PART_NAMES.find((p) => p.label === part);
            const rect = found && hints.findHintTargetRect(found.target, document);
            return rect ? { x: (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2 } : null;
        }, label);
        if (!point) throw new Error(`no place for the part ${label}`);
        await page.mouse.click(point.x, point.y);
        await page.waitForTimeout(800);
    }
    await page.locator('[data-testid="lesson-part-quiz-done"]').waitFor({ timeout: 5000 });
};

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
let failed = 0;
for (const shot of SHOTS) {
    if (ONLY && !ONLY.includes(shot.id)) continue;
    const ctx = await browser.newContext({ viewport: VIEWPORT, locale: 'ja-JP' });
    const page = await ctx.newPage();
    try {
        const lesson = shot.library ? `&lesson=${shot.library}` : '';
        await page.goto(`${BASE}/?no_beforeunload=1&locale=ja${lesson}`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => Boolean(window.smalruby?.vm && window.smalruby?.lessonGoal), null, {
            timeout: 60000,
        });
        await page.evaluate(
            ({ open, done, library }) => {
                if (!library) window.smalruby.lessonGoal.openChallenge(open);
                for (const id of done) window.smalruby.lessonGoal.markCompleted(id);
            },
            { open: shot.open, done: shot.done || [], library: Boolean(shot.library) },
        );
        if (shot.library) {
            // Wait until the new project has loaded, or it replaces the sprites the setup put in.
            await page.waitForTimeout(3000);
            await page.locator(`[data-testid="lessons-library-challenge-${shot.open}"]`).click();
            await page.locator('[data-testid="lessons-library"]').waitFor({ state: 'detached', timeout: 15000 });
            await page.waitForTimeout(4000);
        } else {
            await page.waitForTimeout(1500);
        }
        // The first challenge of some courses offers the readiness check first: start without it.
        const skip = page.locator('[data-testid="lesson-readiness-offer-skip"]');
        if (await skip.count()) await skip.click();
        if (shot.extension) {
            await page.evaluate((id) => window.smalruby.vm.extensionManager.loadExtensionURL(id), shot.extension);
            await page.locator('[data-testid="studuino-practice-board"]').waitFor({ timeout: 15000 });
            await page.waitForTimeout(500);
        }
        if (shot.partQuiz) await answerPartQuiz(page);
        else if (shot.readiness) await answerReadiness(page, shot.readiness);
        else await page.evaluate((open) => window.smalruby.lessonGoal.markCompleted(open), shot.open);
        const toast = page.locator('[data-testid="lesson-completed-toast"]');
        await toast.waitFor({ timeout: 10000 });
        await page.waitForFunction(
            () => getComputedStyle(document.querySelector('[data-testid="lesson-completed-toast"]')).opacity === '1',
            null,
            { timeout: 10000 },
        );
        if (shot.choose !== undefined) {
            await page.locator(`[data-testid="lesson-quiz-choice"][data-index="${shot.choose}"]`).click();
            await page.waitForTimeout(400);
        }
        // Move the mouse away so no button shows its hover state.
        await page.mouse.move(1290, 590);
        await page.waitForTimeout(300);
        const text = (await toast.innerText()).replace(/\s+/g, ' ');
        console.log(`${shot.id}: ${text}`);
        await page.screenshot({ path: resolve(SHOT_DIR, shot.file) });
        if (DOCS_SHOTS) await page.screenshot({ path: resolve(DOCS_DIR, shot.file) });
    } catch (e) {
        failed++;
        console.log(`FAIL ${shot.id}: ${e.message}`);
        await page.screenshot({ path: resolve(SHOT_DIR, `fail-${shot.file}`) }).catch(() => {});
    }
    await ctx.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
