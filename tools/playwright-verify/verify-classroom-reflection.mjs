// 生徒の「ふりかえり」（EPIC #5514・#5555）を確かめる。
//   - 課題の一覧の［▶ ふりかえり］→ 今日の回 → 順に送る → ［はじめから見る］。札・コメント・画像・「画像がありません」。
//   - 回を移ると、先生がそのあいだに返した内容が読める。通信が切れたら知らせと［もう一度］。
//   - 課題の一覧から返却済みの課題へ移ると、返却と先生のコメントが読める（#5302）。
//   - 片方のタブで「クラスから出る」と、もう片方のふりかえりも閉じ、作品は残る。
//   - 1300×600・1024×600・844×390・667×320 で、本文がスクロールせず、［次へ ▶］の位置が回によって動かない。
// classroom API は page.route で、小さなサーバーに差しかえる（dev server だけが前提）。操作はタップだけ。
//
//   node verify-classroom-reflection.mjs
//   PART=fits node verify-classroom-reflection.mjs        # 一部だけ（flow / tabs / fits / phone）
//   DOCS_SHOTS=1 node verify-classroom-reflection.mjs     # + docs/classroom/screenshots
//   BASE=https://preview.smalruby.app/<slug> node verify-classroom-reflection.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://localhost:8601';
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp');
const DOCS_DIR = resolve(REPO_ROOT, 'docs/classroom/screenshots');
const DOCS_SHOTS = process.env.DOCS_SHOTS === '1';
mkdirSync(SHOT_DIR, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
    results.push(ok);
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const tid = (id) => `[data-testid="${id}"]`;

const DAY = 24 * 60 * 60 * 1000;
const at = (days) => new Date(Date.now() + days * DAY).toISOString();
const svg = (w, h, body) =>
    `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`)}`;
const stage = (color, text) =>
    svg(480, 360, `<rect width="480" height="360" fill="${color}"/><text x="240" y="200" font-size="60" fill="#fff" text-anchor="middle">${text}</text>`);
const blocks = (n) =>
    svg(700, n * 100 + 40, [...Array(n)].map((_, i) =>
        `<rect x="20" y="${i * 100 + 20}" width="${500 + (i % 3) * 60}" height="96" rx="8" fill="${['#ffbf00', '#4c97ff', '#9966ff', '#ffab19'][i % 4]}"/><text x="50" y="${i * 100 + 80}" font-size="32" fill="#fff">ブロック ${i + 1}</text>`).join(''));
const submission = (color, text, over = {}) => ({
    submittedAt: at(-6),
    thumbnailUrl: stage(color, text),
    screenshotUrls: [blocks(3), blocks(12)],
    screenshotLabels: ['ねこ', null],
    teacherComment: null,
    resubmitRequested: false,
    previousTeacherComment: null,
    ...over,
});
const LONG = '動きがなめらかで、とてもよいです。ゴールの判定も上手にできています。次は、音を鳴らして、もっと楽しくしてみましょう。'.repeat(6);
const UNIT = ['プログラミングの基本（順次・反復・分岐）', '双方向性のあるコンテンツ'];

/** 生徒 1 人の作品を持つ小さなサーバー。`rounds` を書き換えると、次に読んだときに変わる。 */
const makeServer = () => {
    const round = (classroomId, name, topic, days, over = {}) => ({
        classroomId, name, topic, sortDate: at(days), lessonDateUndecided: false, status: over.submission ? 'submitted' : 'todo',
        hasLesson: false, submitWork: true, archived: false, submission: null, ...over,
    });
    const server = {
        offline: false,
        calls: 0,
        rounds: [
            ...[...Array(8)].map((_, i) =>
                round(`a${i + 1}`, `前の単元の課題 ${i + 1}`, UNIT[0], -120 + i * 7, { submission: submission('#7c8aa5', `${i + 1}`), status: 'returned' })),
            round('b1', '順次：ねこに自己紹介をさせよう', UNIT[1], -42, {
                status: 'returned',
                submission: submission('#4c97ff', 'じこしょうかい', { resubmitRequested: true, teacherComment: 'せりふが速くて読めません。待つ時間を足して、もう一度出してください。' }),
            }),
            round('b2', '反復：ずっと動き回るアニメーションを作ろう', UNIT[1], -35, {
                status: 'returned',
                submission: submission('#9966ff', 'アニメ', { teacherComment: LONG, previousTeacherComment: LONG }),
            }),
            round('b3', '分岐：キーで向きを変えて歩かせよう', UNIT[1], -28),
            round('b4', 'レッスン：もしものとき', UNIT[1], -21, { hasLesson: true, submitWork: false }),
            round('b5', 'ねこがりんごを集めるゲームを作ろう（得点とタイマーを付けて、友だちと遊べるようにする）', UNIT[1], -14, {
                submission: submission('#ff8c1a', 'てんすう', { thumbnailUrl: null, previousTeacherComment: '色を足そう。' }),
            }),
            round('b6', 'タイマーを付けよう', UNIT[1], -7, { submission: submission('#0fbd8c', '30') }),
            round('b7', 'ゲームを完成させよう', UNIT[1], 0),
            round('b8', '友だちと遊んで改良しよう', UNIT[1], 7),
        ],
    };
    server.find = (id) => server.rounds.find((r) => r.classroomId === id);
    server.route = async (ctx) => {
        await ctx.route('**/classrooms/**', async (route) => {
            const url = route.request().url();
            const auth = route.request().headers().authorization || '';
            const id = auth.replace('Bearer tok-', '');
            const json = (body, status = 200) => route.fulfill({ json: body, status });
            const found = server.find(id);
            const head = { groupId: 'g1', className: '技術 2年1組', classYear: 2026, topics: UNIT, todayAssignmentId: 'b7', currentExpired: false };
            if (/verify-session$/.test(url)) {
                const s = found && found.submission;
                return json({ valid: true, hasAssignment: false, joinCode: 'abc234', submission: s && { ...s, status: found.status } });
            }
            if (/my-class-submissions$/.test(url)) {
                server.calls++;
                return server.offline ? route.abort() : json({ ...head, assignments: server.rounds });
            }
            if (/class-assignments$/.test(url)) {
                return json({ ...head, assignments: server.rounds.map((r) => ({ ...r, submission: undefined })) });
            }
            if (/\/switch$/.test(url)) {
                const to = JSON.parse(route.request().postData()).toClassroomId;
                return json({ classroomId: to, className: '技術 2年1組', classYear: 2026, assignmentName: server.find(to).name, seatNumber: 7, memberId: 'seat-07', sessionToken: `tok-${to}`, startedBefore: true, hasAssignment: false });
            }
            if (/continuable-submissions$/.test(url)) return json({ current: null, previous: null });
            if (/\/assignment$/.test(url)) return json({ assignment: null, lesson: null, peerView: 'none' });
            return json({});
        });
    };
    return server;
};

const session = {
    role: 'student', classroomId: 'b7', groupId: 'g1', className: '技術 2年1組', classYear: 2026,
    assignmentName: 'ゲームを完成させよう', joinCode: 'abc234', seatNumber: 7, memberId: 'seat-07', sessionToken: 'tok-b7',
    joinedAt: new Date().toISOString(),
};

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false', channel: process.env.CHANNEL || undefined });

const openPage = async (ctx, locale = 'ja') => {
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(`${BASE}/?no_beforeunload=1&locale=${locale}`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.smalruby && window.smalruby.vm, null, { timeout: 60000 });
    return page;
};
const newContext = async (viewport, server) => {
    const ctx = await browser.newContext({ viewport, hasTouch: true });
    await server.route(ctx);
    await ctx.addInitScript((s) => {
        if (window.localStorage.getItem('seeded')) return;
        window.localStorage.setItem('seeded', '1');
        window.localStorage.setItem('smalruby:classroomUsed', 'true');
        window.localStorage.setItem('smalruby:classHours', 'sun-sat 00:00-24:00');
        window.localStorage.setItem('smalruby:classroom', JSON.stringify(s));
    }, session);
    return ctx;
};
const openList = async (page) => {
    const menu = page.locator(tid('classroom-menu-button'));
    const drawer = page.locator(tid('mobile-side-rail-menu'));
    await page.locator(`${tid('classroom-menu-button')}:visible, ${tid('mobile-side-rail-menu')}:visible`).first().waitFor({ timeout: 30000 });
    if (await menu.isVisible()) await menu.tap();
    else {
        await drawer.tap();
        await page.locator(tid('mobile-drawer-classroom')).tap();
    }
    await page.locator(tid('classroom-open-class-assignments')).tap();
    await page.locator(tid('class-assignments-reflection')).waitFor();
};
const openReflection = async (page) => {
    await openList(page);
    await page.locator(tid('class-assignments-reflection')).tap();
    await page.locator(tid('reflection-slide')).waitFor();
};
const goTo = async (page, id) => {
    await page.locator(tid(`reflection-thumb-${id}`)).tap();
    await page.locator(`${tid(`reflection-thumb-${id}`)}[aria-current="true"]`).waitFor();
};
const textOf = (page, id) => page.locator(tid(id)).allInnerTexts();
const shot = async (page, name, docs = null) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: resolve(SHOT_DIR, `reflection-${name}.png`) });
    if (docs && DOCS_SHOTS) await page.screenshot({ path: resolve(DOCS_DIR, docs) });
};
/** 本文のスクロール・［次へ ▶］の位置・作品の画像の枠の高さ。 */
const measure = (page) =>
    page.evaluate(() => {
        const q = (id) => document.querySelector(`[data-testid="${id}"]`);
        const body = q('classroom-modal');
        const next = q('reflection-next').getBoundingClientRect();
        const works = (q('reflection-program-frame') || q('reflection-no-submission')).getBoundingClientRect();
        const slide = q('reflection-slide').getBoundingClientRect();
        const last = q('reflection-slide').lastElementChild.getBoundingClientRect();
        return {
            scroll: body.scrollHeight - body.clientHeight,
            page: document.scrollingElement.scrollHeight - window.innerHeight,
            nextTop: Math.round(next.top), nextBottom: Math.round(next.bottom), nextRight: Math.round(next.right),
            works: Math.round(works.height), over: Math.round(last.bottom - slide.bottom),
            w: window.innerWidth, h: window.innerHeight,
        };
    });

const flow = async () => {
    const server = makeServer();
    const ctx = await newContext({ width: 1300, height: 600 }, server);
    const page = await openPage(ctx);
    await openList(page);
    await shot(page, 'list');
    const entry = await page.locator(tid('class-assignments-reflection')).boundingBox();
    check('入口は課題の一覧の右上', entry.x > 900 && entry.y < 200, JSON.stringify(entry));
    await page.locator(tid('class-assignments-reflection')).tap();
    await page.locator(tid('reflection-slide')).waitFor();
    check('今日の回が最初に出る（R1）', (await textOf(page, 'reflection-name'))[0] === 'ゲームを完成させよう');
    check('今日の回は「まだ提出していません」', (await textOf(page, 'reflection-chip')).join() === 'まだ提出していません');
    check('出席番号が出る（R10）', (await textOf(page, 'reflection-seat'))[0] === '出席番号 07');
    await shot(page, 'today', '0408-student-reflection-today.png');

    await page.locator(tid('reflection-start')).tap();
    check('［はじめから見る］は、いまの単元の第 1 時（R4）', (await textOf(page, 'reflection-name'))[0].startsWith('順次'));
    check('「もう一度出そう」とコメント（R7・R6）',
        (await textOf(page, 'reflection-chip')).join() === 'もう一度出そう' &&
        (await textOf(page, 'reflection-teacher-comment'))[0].includes('待つ時間'));
    await shot(page, 'again', '0409-student-reflection-again.png');
    const chips = [];
    for (let i = 0; i < 6; i++) {
        await page.locator(tid('reflection-next')).tap();
        chips.push((await textOf(page, 'reflection-chip')).join('+'));
    }
    check('順に送ると、札が合っている（R12・R14）',
        chips.join() === '見ました,未提出,提出のない回,提出済み+返却はまだ,提出済み+返却はまだ,まだ提出していません', chips.join());
    check('先の課題は出ない', await page.locator(tid('reflection-next')).isDisabled());
    await goTo(page, 'b3');
    await shot(page, 'missed', '0410-student-reflection-missed.png');
    await goTo(page, 'b5');
    check('無い画像の所だけ「画像がありません」', (await page.getByText('画像がありません').count()) === 1);
    await shot(page, 'waiting', '0411-student-reflection-waiting.png');

    // 見ているあいだに、先生が返す（R11）
    Object.assign(server.find('b6'), { status: 'returned' });
    server.find('b6').submission.teacherComment = '時間の表示が見やすいです。';
    await goTo(page, 'b6');
    await page.locator(tid('reflection-teacher-comment')).waitFor({ timeout: 5000 });
    check('回を移ると、いま返却された内容が読める（R11）', (await textOf(page, 'reflection-chip')).join() === '見ました');
    const calls = server.calls;
    await page.waitForTimeout(1500);
    check('何もしないあいだは、読みに行かない', server.calls === calls);

    server.offline = true;
    await goTo(page, 'b1');
    await page.locator(tid('reflection-failed')).waitFor();
    check('通信が切れても、前の内容が残る', (await page.locator(tid('reflection-teacher-comment')).count()) === 1);
    check('知らせが出ても、本文がスクロールしない', (await measure(page)).scroll <= 0);
    await shot(page, 'failed', '0412-student-reflection-failed.png');
    server.offline = false;
    await page.locator(tid('reflection-retry')).tap();
    await page.locator(tid('reflection-failed')).waitFor({ state: 'detached' });
    check('［もう一度］で知らせが消える', true);

    // 課題の一覧から返却済みの課題へ移る（#5302）
    await page.locator(tid('reflection-back')).tap();
    await page.locator(tid('class-assignments-past-toggle')).tap();
    await page.locator(tid('class-assignment-row-b6')).tap();
    await page.locator(tid('classroom-returned-note')).waitFor();
    check('移った先で、返却と先生のコメントが読める（#5302）',
        (await textOf(page, 'classroom-returned-note'))[0].includes('時間の表示が見やすいです。'));
    const m = await page.evaluate(() => {
        const b = document.querySelector('[data-testid="classroom-modal"]');
        return b.scrollHeight - b.clientHeight;
    });
    check('移った先の画面がスクロールしない', m <= 0, String(m));
    await shot(page, 'moved', '0413-student-moved-returned.png');
    await ctx.close();
};

const otherTab = async () => {
    const server = makeServer();
    const ctx = await newContext({ width: 1300, height: 600 }, server);
    const first = await openPage(ctx);
    const second = await openPage(ctx);
    // 2 つめのタブに作りかけを置いて、ふりかえりを開いておく
    await second.evaluate(() => {
        const { vm } = window.smalruby;
        vm.editingTarget.blocks.createBlock({ id: 'x', opcode: 'motion_movesteps', inputs: {}, fields: {}, next: null, parent: null, shadow: false, topLevel: true, x: 0, y: 0 });
        vm.runtime.emitProjectChanged();
    });
    await openReflection(second);
    await first.bringToFront();
    await first.locator(tid('classroom-menu-button')).tap();
    await first.locator(tid('classroom-leave')).tap();
    await first.locator(tid('classroom-leave-confirm')).tap();
    await second.bringToFront();
    await second.locator(tid('student-reflection')).waitFor({ state: 'detached' });
    check('ほかのタブのふりかえりも閉じる（R10）', (await second.locator(tid('classroom-modal')).count()) === 0);
    check('作りかけの作品は残り、保存できることを知らせる',
        (await second.evaluate(() => !!window.smalruby.vm.editingTarget.blocks.getBlock('x'))) &&
        (await second.getByText('クラスから出ました。作品はパソコンに保存できます。').count()) === 1);
    await shot(second, 'left', '0414-student-left-in-another-tab.png');
    await second.locator(tid('classroom-menu-button')).tap();
    await second.locator(tid('classroom-join-code-input')).waitFor();
    check('開き直すと参加の画面で、前の人の内容は出ない', (await second.locator(tid('student-reflection')).count()) === 0);
    await ctx.close();
};

const fits = async (width, height, locale) => {
    const server = makeServer();
    const ctx = await newContext({ width, height }, server);
    const page = await openPage(ctx, locale);
    await openReflection(page);
    const all = {};
    for (const id of ['b7', 'b6', 'b5', 'b4', 'b3', 'b2', 'b1', 'a1']) {
        await goTo(page, id);
        await page.waitForTimeout(450);
        all[id] = await measure(page);
        if (id === 'b2' || id === 'b5') await shot(page, `${width}x${height}-${locale}-${id}`);
    }
    const values = Object.values(all);
    const name = `${width}×${height} ${locale}`;
    check(`${name}: 本文もページもスクロールせず、中身がはみ出さない`,
        values.every((v) => v.scroll <= 0 && v.page <= 0 && v.over <= 1),
        `本文 ${Math.max(...values.map((v) => v.scroll))} はみ出し ${Math.max(...values.map((v) => v.over))}`);
    check(`${name}: ［次へ ▶］が見えて、回によって動かない`,
        new Set(values.map((v) => v.nextTop)).size === 1 && values[0].nextBottom <= height && values[0].nextRight <= width,
        `下端 ${values[0].nextBottom}/${height}`);
    const smallest = Math.min(...values.map((v) => v.works));
    check(`${name}: 作品の画像の高さ`, smallest >= (height < 400 ? 60 : 120), `いちばん低い回 ${smallest}px`);
    await ctx.close();
};

const PARTS = {
    flow,
    tabs: otherTab,
    fits: async () => {
        await Promise.all([fits(1300, 600, 'ja'), fits(1300, 600, 'ja-Hira')]);
        await fits(1024, 600, 'ja');
    },
    phone: () => Promise.all([fits(844, 390, 'ja'), fits(667, 320, 'ja')]),
};
for (const part of (process.env.PART || 'flow,tabs,fits,phone').split(',')) await PARTS[part]();
await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(`${results.length - failed}/${results.length} PASS`);
process.exit(failed ? 1 : 0);
