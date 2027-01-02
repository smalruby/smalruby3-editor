// 生徒の「ふりかえり」（EPIC #5514・#5555）を確かめる。
//   - 課題の一覧の［▶ ふりかえり］→ 今日の回 → 順に送る → ［はじめから見る］。札・コメント・画像・「画像がありません」。
//   - 回を移ると、先生がそのあいだに返した内容が読める。通信が切れたら知らせと［もう一度］。
//   - 課題の一覧から返却済みの課題へ移ると、返却と先生のコメントが読める（#5302）。番号を選んで参加した直後も同じ（#5593）。
//   - 片方のタブで「クラスから出る」と、もう片方のふりかえりも閉じ、作品は残る。
//   - いまの作品を出す・出したあとに変えて出し直す・出していない回と「もう一度出そう」の回を取り戻して、その回へ戻る（#5556）。
//     通信は「要求が届かない」「届いたのに返事が来ない」の両方で切る。
//   - 高校の「情報」の知らせ（EPIC #5970）: 出る回・出ない回・幅・開く先と、ほかのものの場所が変わらないこと（PART=joho,joho-opens）。
//     BEFORE=<知らせの無い版の URL> を付けると、その版と場所を比べる（無ければ、同じ版の知らせの出ない回と比べる）。
//   - 1300×600・1024×600・844×390・667×320 で、本文がスクロールせず、［次へ ▶］の位置が回によって動かない。
// classroom API は page.route で、小さなサーバーに差しかえる（dev server だけが前提）。操作はタップだけ。
//
//   node verify-classroom-reflection.mjs
//   PART=fits node verify-classroom-reflection.mjs        # 一部だけ（flow / join / catchup / tabs / fits / phone / joho / joho-opens）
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
const LONG_NAME = 'はじめてプログラミングをする小学生のための、動物の名前と鳴き声を覚えるアニメーション'.repeat(3).slice(0, 100);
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
        complete: 'ok', // ok / unreached（要求が届かない）/ lost（届いたのに返事が来ない）
        submitted: [],
        sb3: null,
        content: { assignment: null, lesson: null }, // 課題のページとレッスン
        rounds: [
            ...[...Array(8)].map((_, i) =>
                round(`a${i + 1}`, `前の単元の課題 ${i + 1}`, UNIT[0], -120 + i * 7, { submission: submission('#7c8aa5', `${i + 1}`), status: 'returned' })),
            round('b1', '順次：ねこに自己紹介をさせよう', UNIT[1], -42, {
                status: 'returned',
                submission: submission('#4c97ff', 'じこしょうかい', { projectName: 'はじめて会う人のための自己紹介', projectNameWritten: true, resubmitRequested: true, teacherComment: 'せりふが速くて読めません。待つ時間を足して、もう一度出してください。', previousTeacherComment: LONG }),
            }),
            round('b2', '反復：ずっと動き回るアニメーションを作ろう', UNIT[1], -35, {
                status: 'returned',
                submission: submission('#9966ff', 'アニメ', { projectName: LONG_NAME, projectNameWritten: true, teacherComment: LONG, previousTeacherComment: LONG }),
            }),
            round('b3', '分岐：キーで向きを変えて歩かせよう', UNIT[1], -28),
            round('b4', 'レッスン：もしものとき', UNIT[1], -21, { hasLesson: true, submitWork: false }),
            round('b5', 'ねこがりんごを集めるゲームを作ろう（得点とタイマーを付けて、友だちと遊べるようにする）', UNIT[1], -14, {
                submission: submission('#ff8c1a', 'てんすう', { thumbnailUrl: null, previousTeacherComment: '色を足そう。' }),
            }),
            round('b6', 'タイマーを付けよう', UNIT[1], -7, { submission: submission('#0fbd8c', '30', { projectName: '先生が直す前の課題名', projectNameWritten: null }) }),
            round('b7', 'ゲームを完成させよう', UNIT[1], 0),
            round('b8', '友だちと遊んで改良しよう', UNIT[1], 7),
        ],
    };
    server.find = (id) => server.rounds.find((r) => r.classroomId === id);
    const commit = (id) => {
        const found = server.find(id);
        const submittedAt = new Date().toISOString();
        const before = found.submission || {};
        server.submitted.push(id);
        found.status = 'submitted';
        found.submission = submission('#cf63cf', 'ゲーム', {
            submittedAt, previousTeacherComment: before.teacherComment || before.previousTeacherComment || null,
        });
        return { status: 'submitted', submittedAt };
    };
    server.route = async (ctx) => {
        await ctx.route('**/mock-s3/**', (route) =>
            route.request().method() === 'GET'
                ? route.fulfill({ body: server.sb3, contentType: 'application/octet-stream' })
                : route.fulfill({ status: 200, body: '' }));
        await ctx.route('**/classrooms/**', async (route) => {
            const url = route.request().url();
            const auth = route.request().headers().authorization || '';
            const id = auth.replace('Bearer tok-', '');
            const json = (body, status = 200) => route.fulfill({ json: body, status });
            const found = server.find(id);
            const head = { groupId: 'g1', className: '技術 2年1組', classYear: 2026, topics: UNIT, todayAssignmentId: 'b7', currentExpired: false };
            if (/\/lookup$/.test(url)) return json({ groupId: 'g1', className: '技術 2年1組', assignmentName: server.find('b7').name, studentCount: 40, takenSeats: [], activeKickRequestIds: [] });
            if (/\/join$/.test(url)) {
                return json({
                    classroomId: 'b7', className: '技術 2年1組', classYear: 2026, assignmentName: server.find('b7').name, seatNumber: 7, memberId: 'seat-07',
                    sessionToken: 'tok-b7', hasAssignment: !!server.content.assignment, previousComment: { assignmentName: server.find('b2').name, teacherComment: LONG, submittedAt: null },
                });
            }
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
            if (/\/submissions$/.test(url)) {
                return json({ submissionId: `s${Date.now()}`, uploadUrl: `${BASE}/mock-s3/p`, thumbnailUploadUrl: `${BASE}/mock-s3/t`, screenshotUploadUrls: [...Array(10)].map((_, i) => `${BASE}/mock-s3/${i}`), submittedAt: new Date().toISOString() });
            }
            if (/\/complete$/.test(url)) {
                if (server.complete === 'unreached') return route.abort();
                const answer = commit(id);
                return server.complete === 'lost' ? route.abort() : json(answer);
            }
            if (/continuable-submissions$/.test(url)) {
                const s = server.sb3 && found && found.submission;
                return json({ current: s ? { classroomId: id, submittedAt: s.submittedAt, projectUrl: `${BASE}/mock-s3/project.sb3` } : null, previous: null });
            }
            if (/\/assignment$/.test(url)) return json({ ...server.content, peerView: 'none' });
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

const openPage = async (ctx, locale = 'ja', base = BASE) => {
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(`${base}/?no_beforeunload=1&locale=${locale}`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.smalruby && window.smalruby.vm, null, { timeout: 60000 });
    return page;
};
const newContext = async (viewport, server, stored = session) => {
    const ctx = await browser.newContext({ viewport, hasTouch: true });
    await server.route(ctx);
    await ctx.addInitScript((s) => {
        if (window.localStorage.getItem('seeded')) return;
        window.localStorage.setItem('seeded', '1');
        window.localStorage.setItem('smalruby:classroomUsed', 'true');
        window.localStorage.setItem('smalruby:classHours', 'sun-sat 00:00-24:00');
        if (s) window.localStorage.setItem('smalruby:classroom', JSON.stringify(s));
    }, stored);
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
        const works = (q('reflection-program-frame') || q('reflection-no-submission') || q('reflection-stage-image')).getBoundingClientRect();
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
    check('課題名の横に、自分で書いた作品の名前が出る（EPIC #5545 の A7）',
        (await textOf(page, 'reflection-work-name')).join() === '作品の名前: はじめて会う人のための自己紹介');
    await shot(page, 'again', '0409-student-reflection-again.png');
    await goTo(page, 'b2');
    const long = await measure(page);
    check('長い名前でも 1 行で、本文がスクロールしない', long.scroll <= 0 && long.over <= 1 &&
        (await page.locator(tid('reflection-work-name')).boundingBox()).height < 30, JSON.stringify(long));
    await shot(page, 'long-name');
    await goTo(page, 'b6');
    check('印の無い古い提出では、名前を出さない（A7）', (await page.locator(tid('reflection-work-name')).count()) === 0);
    await goTo(page, 'b1');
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

/** ブロックを 1 つ足す（生徒の変更として数えられるよう、先に画面を押す）。 */
const makeWork = async (page, count = 1) => {
    await page.waitForTimeout(200);
    await page.evaluate((n) => {
        window.dispatchEvent(new Event('pointerdown'));
        const { vm } = window.smalruby;
        const { blocks } = vm.editingTarget;
        const made = Object.keys(blocks._blocks).length;
        for (let i = 0; i < n; i++) {
            const id = `made${made + i}`;
            blocks.createBlock({ id, opcode: 'motion_ifonedgebounce', inputs: {}, fields: {}, next: null, parent: null, shadow: false, topLevel: true, x: 40, y: 40 + (made + i) * 90 });
        }
        vm.emitWorkspaceUpdate();
        vm.runtime.emitProjectChanged();
    }, count);
    await page.waitForTimeout(300);
};
const closeModal = async (page) => {
    await page.locator('[class*="modal_header-item-close"] [role="button"]').tap();
    await page.locator(tid('classroom-modal')).waitFor({ state: 'detached' });
};
const actionKind = async (page) => {
    const row = page.locator(tid('reflection-action'));
    return (await row.count()) ? row.getAttribute('data-kind') : null;
};
const submitFromMenu = async (page) => {
    await page.locator(tid('classroom-menu-submit')).tap();
    await page.locator(tid('classroom-submit-confirm')).tap();
};
const submitHere = async (page) => {
    await page.locator(tid('reflection-submit')).tap();
    await page.locator(`${tid('reflection-submit')}:disabled`).waitFor({ state: 'detached', timeout: 20000 });
};

/** いまの作品を出す・出し直す・出していない回と「もう一度出そう」の回を取り戻す（#5556）。操作はタップだけ。 */
const catchup = async () => {
    const server = makeServer();
    const ctx = await newContext({ width: 1300, height: 600 }, server);
    const page = await openPage(ctx);
    const chips = async () => (await textOf(page, 'reflection-chip')).join('+');
    const name = async () => (await textOf(page, 'reflection-name'))[0];

    await openReflection(page);
    check('何も作っていなければ「まだ作っていません」で、出すボタンが無い（R2）',
        (await textOf(page, 'reflection-no-submission'))[0].includes('まだ作っていません') &&
        (await page.locator(tid('reflection-submit')).count()) === 0);
    await closeModal(page);
    await makeWork(page, 3);
    await openReflection(page);
    await page.locator(tid('reflection-program-image')).waitFor();
    check('いま作っている作品と［ここまでを提出する］が出る（R2）',
        (await actionKind(page)) === 'submit' && (await page.locator(tid('reflection-stage-image')).count()) === 1);
    await shot(page, 'submit', '0415-student-reflection-submit.png');
    // ブロックの無いスプライト（ステージ）を選んでいると、見るだけでは撮れない（#5586）
    await closeModal(page);
    const edit = (pick) => page.evaluate((stage) => {
        const { vm } = window.smalruby;
        vm.setEditingTarget(vm.runtime.targets.find((t) => t.isStage === stage && t.isOriginal).id);
    }, pick);
    await edit(true);
    await openReflection(page);
    await page.getByText('提出すると、全部のスプライトのプログラムが見られます').waitFor();
    check('撮れなかっただけなら「画像がありません」と言わない（#5586）', (await page.getByText('画像がありません').count()) === 0);
    check('その文が出ても、本文がスクロールしない', (await measure(page)).scroll <= 0 && (await measure(page)).over <= 1);
    await shot(page, 'program-missed', '0422-student-reflection-program-missed.png');
    await closeModal(page);
    await edit(false);
    await openReflection(page);
    await page.locator(tid('reflection-program-image')).waitFor();

    server.complete = 'unreached';
    await submitHere(page);
    check('要求が届かなければ、理由が出て、もう一度出せる（T10）',
        (await page.locator(tid('reflection-error')).count()) === 1 && (await actionKind(page)) === 'submit' && server.submitted.length === 0);
    const failed = await measure(page);
    check('理由が出ても、本文がスクロールしない', failed.scroll <= 0 && failed.over <= 1, JSON.stringify(failed));
    await shot(page, 'submit-failed');
    server.complete = 'lost';
    await submitHere(page);
    check('届いたのに返事が来なければ、提出済みになり、変えていますと言わない（T13・X5）',
        (await chips()) === '提出済み' && (await actionKind(page)) === null &&
        (await page.locator(tid('reflection-error')).count()) === 0 && server.submitted.join() === 'b7');
    server.complete = 'ok';
    await closeModal(page);

    await makeWork(page);
    await openReflection(page);
    check('出したあとに変えると［もう一度提出する］（R13）', (await actionKind(page)) === 'resubmit');
    await shot(page, 'resubmit', '0416-student-reflection-resubmit.png');
    await goTo(page, 'b3');
    await page.locator(tid('reflection-work')).tap();
    await page.locator(tid('class-assignment-switch-confirm')).waitFor();
    check('移るだけで閉じるとは言わない（#5624）',
        (await textOf(page, 'class-assignment-switch-confirm-body'))[0].endsWith('移った先で別の作品を開くと、いまの作品は閉じます。'));
    await page.locator(tid('class-assignment-switch-cancel')).tap();
    check('作りかけなら移る前に確かめ、やめると見ていた回のまま（R9）', (await name()).startsWith('分岐'));
    await goTo(page, 'b7');
    await submitHere(page);
    check('もう一度出せる', server.submitted.join() === 'b7,b7' && (await actionKind(page)) === null);

    // 出していない回（R5）
    await goTo(page, 'b3');
    await page.locator(tid('reflection-work')).tap();
    await page.locator(tid('classroom-phase-student-joined')).waitFor();
    check('確かめずに移り、今日の課題のカードを出さずに、始め方が出る（O6a・T23）',
        (await page.locator(tid('classroom-stream-meta')).count()) === 0 &&
        (await page.locator(tid('classroom-modal')).innerText()).includes('分岐'));
    await shot(page, 'start', '0417-student-reflection-start.png');
    await closeModal(page);
    await makeWork(page);
    server.complete = 'unreached';
    await submitFromMenu(page);
    await page.locator(tid('classroom-error')).waitFor({ timeout: 20000 });
    check('移った先で出せなければ、戻らない（O6c）', (await page.locator(tid('student-reflection')).count()) === 0);
    server.complete = 'ok';
    await page.locator(tid('classroom-submit-confirm')).tap();
    await page.locator(tid('reflection-slide')).waitFor({ timeout: 20000 });
    check('出し終えると、その回へ戻る（R5）', (await name()).startsWith('分岐') && (await chips()) === '提出済み', await chips());

    // もう一度出す回（R7）
    server.sb3 = Buffer.from(await page.evaluate(async () => {
        const blob = await window.smalruby.vm.saveProjectSb3();
        const bytes = new Uint8Array(await new Response(blob).arrayBuffer());
        return btoa(bytes.reduce((s, b) => s + String.fromCharCode(b), ''));
    }), 'base64');
    await goTo(page, 'b1');
    check('「もう一度出そう」の回に［作品を開いて直す］（R7）', (await actionKind(page)) === 'fix');
    await page.locator(tid('reflection-work')).tap();
    await page.locator(tid('classroom-modal')).waitFor({ state: 'detached', timeout: 20000 });
    check('前に出した作品が開く', await page.evaluate(() => window.smalruby.vm.runtime.targets.some((t) => t.blocks.getBlock('made0'))));
    await page.waitForTimeout(500);
    await openReflection(page);
    await goTo(page, 'b1');
    check('開いて、まだ変えていなければ案内だけ（H15）',
        (await actionKind(page)) === 'fixHint' && (await page.locator(tid('reflection-submit')).count()) === 0);
    await closeModal(page);
    await makeWork(page);
    await openReflection(page);
    await goTo(page, 'b1');
    check('変えると［もう一度提出する］', (await actionKind(page)) === 'resubmit');
    await submitHere(page);
    check('出し直すと「もう一度出そう」が消え、前のコメントが残る（R7・R12）',
        (await chips()) === '提出済み' && (await textOf(page, 'reflection-previous-comment'))[0].includes('待つ時間'));
    check('いま開いている課題にだけ届いた（R3）', server.submitted.join() === 'b7,b7,b3,b1', server.submitted.join());
    await ctx.close();

    // 別の端末で出した課題に、この端末の作りかけを出す（H16a）
    const other = makeServer();
    other.find('b7').submission = submission('#4c97ff', '家で作った', { submittedAt: at(-0.01) });
    other.find('b7').status = 'submitted';
    const ctx2 = await newContext({ width: 1300, height: 600 }, other);
    const page2 = await openPage(ctx2);
    await makeWork(page2);
    await openReflection(page2);
    check('別の作品なら「変えています」と言わない', (await actionKind(page2)) === 'replace');
    await page2.locator(tid('reflection-submit')).tap();
    await page2.locator(tid('reflection-replace-confirm')).waitFor();
    const asking = await measure(page2);
    check('置きかわることを確かめる。本文がスクロールしない（H16a）', asking.scroll <= 0 && asking.over <= 1, JSON.stringify(asking));
    await shot(page2, 'replace', '0418-student-reflection-replace.png');
    await page2.locator(tid('reflection-replace-confirm-cancel')).tap();
    check('やめると、前の提出のまま', other.submitted.length === 0);
    await ctx2.close();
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
    await makeWork(page, 3);
    await openReflection(page);
    const all = {};
    for (const id of ['b7', 'b6', 'b5', 'b4', 'b3', 'b2', 'b1', 'a1']) {
        await goTo(page, id);
        await page.waitForTimeout(450);
        all[id] = await measure(page);
        if (['b1', 'b2', 'b3', 'b5', 'b7'].includes(id)) await shot(page, `${width}x${height}-${locale}-${id}`);
    }
    // コメントが 2 つある「もう一度」の課題を開いていて、作りかけを置きかえる前に確かめる
    const b7 = server.find('b7');
    Object.assign(b7, { status: 'returned', submission: submission('#cf63cf', 'ゲーム', { resubmitRequested: true, teacherComment: LONG, previousTeacherComment: LONG }) });
    server.sb3 = Buffer.from('x');
    await goTo(page, 'b7');
    await page.locator(tid('reflection-work')).tap();
    await page.locator(tid('classroom-replace-confirm')).waitFor();
    all.asking = await measure(page);
    await shot(page, `${width}x${height}-${locale}-asking`);
    const values = Object.values(all);
    const name = `${width}×${height} ${locale}`;
    check(`${name}: 本文もページもスクロールせず、中身がはみ出さない`,
        values.every((v) => v.scroll <= 0 && v.page <= 0 && v.over <= 1),
        `本文 ${Math.max(...values.map((v) => v.scroll))} はみ出し ${Math.max(...values.map((v) => v.over))}`);
    check(`${name}: ［次へ ▶］が見えて、回によって動かない`,
        new Set(values.map((v) => v.nextTop)).size === 1 && values[0].nextBottom <= height && values[0].nextRight <= width,
        `下端 ${values[0].nextBottom}/${height}`);
    // 確かめているあいだは、画像が小さくなってよい
    const smallest = Math.min(...values.filter((v) => v !== all.asking).map((v) => v.works));
    check(`${name}: 作品の画像の高さ`, smallest >= (height < 400 ? 50 : 120), `いちばん低い回 ${smallest}px`);
    await ctx.close();
};

const PAGE = 'ねこを矢印キーで動かして、迷路の壁に当たったらはじめの場所にもどるようにしよう。'.repeat(6);
const pages = [{ text: PAGE, imageUrl: stage('#99bbdd', 'ページ') }];
const CHALLENGES = ['key-sound', 'arrow-move', 'click-say', 'repeat', 'if', 'ask-answer', 'quiz', 'count', 'broadcast', 'speak', 'message-list'].map((n) => `blocks-l1-${n}`);
const lesson = { courseId: 'kyou-kara-programmer', challengeIds: CHALLENGES, requiredChallengeIds: CHALLENGES.slice(0, 4), completion: { type: 'count', count: 8 }, submitWork: true, scoring: null };
/**
 * 番号を選んで参加した直後に、返却と先生のコメントが読める（#5593）。前回の課題のコメントもある、いちばん高い形で測る。
 * 課題のページ・レッスンのある課題、コメントの無い返却（札だけ）でも、主ボタンが 1300×600 に収まるか。
 */
const joinReturned = async () => {
    const plain = { assignment: null, lesson: null };
    const scenes = [
        { size: [1300, 600], name: '参加の完了', content: plain, docs: '0423-student-joined-returned.png' },
        { size: [1300, 600], name: '参加の完了・札だけ', content: plain, comment: null },
        { size: [1300, 600], name: '参加の完了', content: plain, locale: 'ja-Hira' },
        { size: [844, 390], name: '参加の完了', content: plain },
        { size: [1300, 600], name: 'レッスン', content: { assignment: null, lesson } },
        ...['ja', 'ja-Hira', 'en'].flatMap((locale) => [LONG, null].flatMap((comment) => [
            { size: [1300, 600], name: '課題パネル', content: { assignment: { pages, starterUrl: 'https://example.invalid/s.sb3' }, lesson: null }, locale, comment },
            { size: [1300, 600], name: '課題パネル・レッスン', content: { assignment: { pages, starterUrl: 'https://example.invalid/s.sb3' }, lesson }, locale, comment },
        ])),
    ];
    const run = async ({ size: [width, height], name: scene, content, locale = 'ja', comment = LONG, docs = null }) => {
        const server = makeServer();
        server.content = content;
        const teacherComment = comment && `ゴールの音がとてもいいです。${comment}`;
        Object.assign(server.find('b7'), { status: 'returned', submission: submission('#cf63cf', 'ゲーム', { teacherComment, previousTeacherComment: null }) });
        server.sb3 = Buffer.from('x');
        const ctx = await newContext({ width, height }, server, null);
        const page = await ctx.newPage();
        page.setDefaultTimeout(15000);
        await page.goto(`${BASE}/?no_beforeunload=1&locale=${locale}&classcode=abc234`, { waitUntil: 'load', timeout: 60000 });
        await page.locator(tid('classroom-seat-7')).tap();
        await page.locator(tid('classroom-confirm-seat')).tap();
        await page.locator(tid('classroom-returned-note')).waitFor();
        const name = `${width}×${height} ${locale} ${scene}${comment ? '' : '（コメント無し）'}`;
        const text = (await textOf(page, 'classroom-returned-note'))[0];
        check(`${name}: 参加した直後に、返却の札と先生のコメントが出る（#5593）`,
            text.includes('ゴールの音') === !!comment && /返却|へんきゃく|Returned/.test(text), text);
        await page.waitForTimeout(400);
        if (docs) await shot(page, 'joined-returned', docs);
        const others = page.locator(tid('classroom-start-others-toggle'));
        if (await others.count()) await others.tap();
        const m = await page.evaluate(() => {
            const body = document.querySelector('[data-testid="classroom-modal"]');
            return { scroll: body.scrollHeight - body.clientHeight, main: Math.round(document.querySelector('[data-testid="classroom-start-main"]').getBoundingClientRect().bottom) };
        });
        check(`${name}: 前回のコメントと並んでも、始め方のボタンがスクロールせずに見える（スマホはスクロールして届く）`, height < 400 || (m.main <= height && m.scroll <= 0), JSON.stringify(m));
        await ctx.close();
    };
    // 画面は 4 枚まで並べる
    await Promise.all([...Array(4)].map(async () => {
        while (scenes.length) await run(scenes.shift());
    }));
};

// 高校の「情報」の知らせ（EPIC #5970）。回ごとの単元と、知らせが出るか
const JOHO = tid('high-school-joho-notice');
const JOHO_ROUNDS = {
    a1: ['chat-intro', true], a2: ['chat-mesh', true], a3: ['chat-evaluate-improve', true],
    a4: ['chat-2027-find-someone', true], a5: ['chat-2027-build', true], a6: ['chat-2027-improve', true],
    a7: ['sensor-control-intro', true], a8: ['sensor-control-auto-light', true], b1: ['sensor-control-problem-solving', true],
    b2: ['kyou-kara-programmer-first-step', false], b3: ['koshien-search-goal', false], b4: ['koshien-strategy', false],
    b5: [null, false], b6: [null, false], b7: ['chat-build-debug', true],
};
const johoServer = (withSource) => {
    const server = makeServer();
    for (const [id, [source]] of Object.entries(JOHO_ROUNDS)) {
        server.find(id).standardSource = withSource && source ? { id: source, version: '1.0.0' } : null;
    }
    return server;
};
/** 知らせのほかの、画面のものの場所と大きさ。 */
const placesOf = (page) =>
    page.evaluate(() => {
        const places = {};
        for (const node of document.querySelectorAll('[data-testid="student-reflection"] [data-testid]')) {
            if (node.closest('[data-testid="high-school-joho-notice"]')) continue;
            const r = node.getBoundingClientRect();
            const key = node.dataset.testid;
            (places[key] = places[key] || []).push([r.x, r.y, r.width, r.height].map((n) => Math.round(n * 10) / 10));
        }
        return places;
    });
/** 知らせが見えるか、1 行か、となりの札・画面の端に重ならないか。 */
const noticeOf = (page) =>
    page.evaluate(() => {
        const notice = document.querySelector('[data-testid="high-school-joho-notice"]');
        if (!notice || getComputedStyle(notice).visibility !== 'visible') return { shown: false };
        const r = notice.getBoundingClientRect();
        const hit = (b) => b.left < r.right && r.left < b.right && b.top < r.bottom - 1 && r.top + 1 < b.bottom;
        const others = ['reflection-date', 'reflection-chip', 'reflection-name', 'reflection-work-name', 'reflection-seat', 'reflection-counter'];
        const nodes = others.flatMap((id) => [...document.querySelectorAll(`[data-testid="${id}"]`)]);
        const slide = document.querySelector('[data-testid="reflection-slide"]').getBoundingClientRect();
        return {
            shown: true, height: Math.round(r.height), width: Math.round(r.width),
            over: nodes.filter((n) => hit(n.getBoundingClientRect())).map((n) => n.dataset.testid),
            inside: r.left >= slide.left && r.right <= slide.right + 1,
        };
    });

const johoPlaces = async (locale, sizes) => {
    const open = async (withSource, base) => {
        const ctx = await newContext({ width: sizes[0][0], height: sizes[0][1] }, johoServer(withSource));
        const page = await openPage(ctx, locale, base);
        await makeWork(page, 3);
        await openReflection(page);
        return page;
    };
    const [after, before] = await Promise.all([open(true, BASE), open(false, process.env.BEFORE || BASE)]);
    for (const [width, height] of sizes) {
        await Promise.all([after, before].map((page) => page.setViewportSize({ width, height })));
        for (const id of ['b7', 'b1', 'b2']) {
            await Promise.all([after, before].map((page) => goTo(page, id)));
            await after.waitForTimeout(500);
            const name = `${width}×${height} ${locale} ${id}`;
            const [a, b] = [JSON.stringify(await placesOf(after)), JSON.stringify(await placesOf(before))];
            check(`${name}: 知らせのほかのものの場所と大きさが、前と同じ（A4）`, a === b, a === b ? '' : `\n後 ${a}\n前 ${b}`);
            const notice = await noticeOf(after);
            const phone = width <= 743 || (width <= 950 && height <= 500);
            const wanted = JOHO_ROUNDS[id][1] && !phone;
            // 最低の大きさ（1024×600）より低い画面では、課題名も同じ行に並ぶので、入らないことがある
            const must = wanted && width >= 1024 && height >= 600;
            const ok = must ? notice.shown : wanted || !notice.shown;
            check(`${name}: 知らせは${!wanted ? '出ない' : must ? '必ず出る' : '入れば出る'}（D1）`, ok, JSON.stringify(notice));
            if (notice.shown) check(`${name}: 1 行で、ほかに重ならない`, notice.height < 24 && !notice.over.length && notice.inside, JSON.stringify(notice));
            if (id === 'b1') await shot(after, `joho-${width}x${height}-${locale}`, width === 1300 && height === 600 && locale === 'ja' ? '0425-student-reflection-high-school.png' : null);
            if (id === 'b1') await shot(before, `joho-${width}x${height}-${locale}-before`);
        }
    }
    const phoneOnly = sizes[0][0] <= 743;
    // 文字を大きくして 1 行に入らないときは、知らせのほうを出さない（D23）
    if (!phoneOnly) {
        await Promise.all([after, before].map((page) => page.setViewportSize({ width: 1024, height: 600 })));
        await Promise.all([after, before].map((page) => goTo(page, 'b1')));
    }
    for (const percent of phoneOnly ? [] : [130, 200, 300]) {
        await Promise.all([after, before].map((page) => page.evaluate((p) => { document.documentElement.style.fontSize = `${p}%`; }, percent)));
        await after.waitForTimeout(500);
        const notice = await noticeOf(after);
        check(`文字 ${percent}% ${locale}: 入れば 1 行で出て、入らなければ出ない。ほかは動かない`,
            (!notice.shown || (!notice.over.length && notice.inside)) && JSON.stringify(await placesOf(after)) === JSON.stringify(await placesOf(before)),
            JSON.stringify(notice));
    }
    await Promise.all([after, before].map((page) => page.context().close()));
};
/** 出る回・出ない回と、押したときに元のタブが変わらないこと（A1・A2・A5・D14・D24）。 */
const johoOpens = async () => {
    const server = johoServer(true);
    const ctx = await newContext({ width: 1300, height: 600 }, server);
    const page = await openPage(ctx);
    await makeWork(page, 3);
    await openReflection(page);
    for (const [id, [source, wanted]] of Object.entries(JOHO_ROUNDS)) {
        await goTo(page, id);
        await page.waitForTimeout(100);
        check(`${source || '自作の課題'}: 知らせは${wanted ? '1 つ出る' : '出ない'}（A1・A2）`,
            (await page.locator(`${JOHO}:visible`).count()) === (wanted ? 1 : 0));
    }
    await goTo(page, 'b1');
    await page.waitForTimeout(600); // 移ったあとの読み直しと、画像の配置が済むまで
    const blocksOf = (p) => p.evaluate(() => Object.keys(window.smalruby.vm.editingTarget.blocks._blocks).join());
    const before = [await blocksOf(page), JSON.stringify(await placesOf(page))];
    const [guide] = await Promise.all([ctx.waitForEvent('page'), page.locator(JOHO).tap()]);
    await guide.waitForLoadState('load');
    check('押すと、案内のページが新しいタブで開く（A5・b3）',
        guide.url() === `${BASE}/guide/high-school-joho/?from=reflection` && /高校.*情報/.test(await guide.title()), `${guide.url()} ${await guide.title()}`);
    await guide.getByRole('link', { name: '「表で追う」を始める' }).first().tap();
    await guide.waitForFunction(() => window.smalruby && window.smalruby.vm, null, { timeout: 60000 });
    await guide.evaluate(() => {
        window.smalruby.vm.editingTarget.blocks.createBlock({ id: 'guide1', opcode: 'motion_ifonedgebounce', inputs: {}, fields: {}, next: null, parent: null, shadow: false, topLevel: true, x: 40, y: 40 });
    });
    await guide.close();
    await page.bringToFront();
    const after = [await blocksOf(page), JSON.stringify(await placesOf(page))];
    check('元のタブの作品がそのまま（A5・D14・D24）', after[0] === before[0], `${before[0]} → ${after[0]}`);
    check('元のタブの、見ていた回がそのまま（A5・D14）', after[1] === before[1], after[1] === before[1] ? '' : `\n後 ${after[1]}\n前 ${before[1]}`);
    await goTo(page, 'b7');
    await page.locator(tid('reflection-submit')).tap();
    await page.locator(`${tid('reflection-chip')}[data-kind="submitted"]`).waitFor();
    check('そのあと、いまの作品を提出できる（A4）', server.submitted.join() === 'b7');
    await ctx.close();

    const english = await newContext({ width: 1300, height: 600 }, johoServer(true));
    const other = await openPage(english, 'en');
    await openReflection(other);
    await goTo(other, 'b1');
    check('ほかの言葉の表示では出ない（D21）', (await other.locator(JOHO).count()) === 0);
    await english.close();
};

const PARTS = {
    flow,
    join: joinReturned,
    catchup,
    tabs: otherTab,
    fits: async () => {
        await Promise.all([fits(1300, 600, 'ja'), fits(1300, 600, 'ja-Hira')]);
        await fits(1024, 600, 'ja');
    },
    phone: () => Promise.all([fits(844, 390, 'ja'), fits(667, 320, 'ja')]),
    joho: async () => {
        const wide = [[1300, 600], [1300, 650], [1024, 600], [1300, 470], [1023, 700], [900, 700], [820, 700], [744, 900]];
        for (const locale of ['ja', 'ja-Hira']) await johoPlaces(locale, wide);
    },
    'joho-opens': async () => {
        // スマホの大きさでは別の画面に組み変わるので、開き直す（縦は「横にしてください」でおおわれる）
        for (const size of [[743, 430], [667, 320]]) await johoPlaces('ja', [size]);
        await johoOpens();
    },
};
for (const part of (process.env.PART || 'flow,join,catchup,tabs,fits,phone,joho,joho-opens').split(',')) await PARTS[part]();
await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(`${results.length - failed}/${results.length} PASS`);
process.exit(failed ? 1 : 0);
