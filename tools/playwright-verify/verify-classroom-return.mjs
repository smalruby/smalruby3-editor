// 先生の返却（EPIC #5514 S3・#5554）を 1300×600（VIEWPORT で変えられる）で確かめる。
//   - 「見ました」「直して、もう一度出してもらう」を選んで返す。返したあとも変えられる。
//   - 出し直しと重なったら（409 submissionReplaced）「新しい提出があります」。書いたコメントは残り、「もう一度」は外れる。
//   - 前のコメントが、メンバーの詳細と採点の画面に出る。知らせと両方出ても、どちらの 1 行目も隠れない（#5603）。
//   - 採点のまとめて返却は、出し直した席を飛ばして残りに返し、その席を知らせる（#5535）。
//   - 作品も提出したレッスンの課題で、作品の画像がチャレンジの一覧に重ならない（#5613）。
//   - アーカイブの確認に「生徒の振り返りからも消えます」と出る。
// classroom API は page.route で、出し直し・返却の状態を持つ小さなサーバーに差しかえる（dev server だけが前提）。
//
//   node verify-classroom-return.mjs
//   DOCS_SHOTS=1 node verify-classroom-return.mjs     # + docs/classroom/screenshots
//   LOCALE=en node verify-classroom-return.mjs       # 英語（既定は ja。文が長く、選択の行が高くなりやすい）
//   VIEWPORT=1024x600 node verify-classroom-return.mjs   # タブレットの最低の大きさ（docs の画像は撮らない）
//   VIEWPORT=1536x730 node verify-classroom-return.mjs   # 700px より高い窓（1300x701・1180x750・1300x800・1440x860 も・#5625）
//   BASE=https://preview.smalruby.app/<slug> node verify-classroom-return.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://localhost:8601';
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp');
const DOCS_DIR = resolve(REPO_ROOT, 'docs/classroom/screenshots');
const LOCALE = process.env.LOCALE || 'ja';
const [width, height] = (process.env.VIEWPORT || '1300x600').split('x').map(Number);
const VIEWPORT = { width, height };
const SIZE = `${width}×${height}`;
const DOCS_SHOTS = process.env.DOCS_SHOTS === '1' && LOCALE === 'ja' && SIZE === '1300×600';
mkdirSync(SHOT_DIR, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
    results.push(ok);
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const tid = (id) => `[data-testid="${id}"]`;
const seatId = (n) => `seat-${String(n).padStart(2, '0')}`;

const classroom = {
    classroomId: 'c1',
    className: '技術',
    assignmentName: 'ねこ迷路ゲーム',
    joinCode: 'abc234',
    studentCount: 40,
    createdAt: '2026-11-01T00:00:00.000Z',
    expiresAt: '2027-11-01T00:00:00.000Z',
    coTeacherEmails: [],
    groupId: 'g1',
    topic: null,
    sortDate: '2026-11-01T00:00:00.000Z',
    hasAssignment: true,
    status: 'active',
    role: 'owner',
};
const group = {
    groupId: 'g1',
    name: '技術',
    year: 2026,
    section: '2年1組',
    studentCount: 40,
    status: 'active',
    schemaVersion: 2,
    topics: [],
    coTeacherEmails: [],
};

// --- 出し直しと返却の状態を持つ小さなサーバー（infra/smalruby-classroom と同じ決まり） ---
const image = (color, label) =>
    `data:image/svg+xml,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="${color}"/><text x="240" y="195" font-size="48" fill="white" text-anchor="middle">${label}</text></svg>`,
    )}`;
const rows = new Map();
const gone = new Set();
// レッスンの課題にした（#5613）。チャレンジは 11 個で、一覧は枠の中だけスクロールする
let lessonOn = false;
const CHALLENGES = ['key-sound', 'arrow-move', 'click-say', 'repeat', 'if', 'ask-answer', 'quiz', 'count', 'broadcast', 'speak', 'message-list']
    .map((name) => `blocks-l1-${name}`);
const lesson = {
    courseId: 'kyou-kara-programmer',
    challengeIds: CHALLENGES,
    requiredChallengeIds: ['blocks-l1-click-say', 'blocks-l1-ask-answer'],
    completion: { type: 'count', count: 8 },
    submitWork: true,
    scoring: null,
};
const patches = [];
let serial = 0;
const submit = (seat, color, label) => {
    const old = rows.get(seat);
    if (old) gone.add(old.submissionId);
    serial++;
    rows.set(seat, {
        submissionId: `s${seat}-${serial}`,
        memberId: seatId(seat),
        status: 'submitted',
        submittedAt: new Date(Date.now() - 600000 + serial * 1000).toISOString(),
        projectName: 'ねこ迷路ゲーム',
        projectUrl: `https://example.invalid/${seat}.sb3`,
        thumbnailUrl: image(color, label),
        // 本物の提出と同じく、ブロックの画像も付ける（「1 / 2」の行の分、右の列が高くなる）
        screenshotUrls: [image('#ffab19', 'ブロック')],
        teacherComment: null,
        resubmitRequested: false,
        previousTeacherComment:
            (old && ((old.status === 'returned' && old.teacherComment) || old.previousTeacherComment)) || null,
    });
};
[3, 5, 7, 9].forEach((seat) => submit(seat, '#4c97ff', 'めいろ'));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: VIEWPORT });
page.setDefaultTimeout(15000);
page.on('pageerror', (e) => check('page error', false, e.message));
// 下で差しかえていない API は届かせない（本物の stg は偽のログインに 401 を返し、画面がログインに戻る）
await page.route(/\/\/[^/]*classroom\.api\.smalruby\.app\//, (r) => r.abort());
await page.route('**/notifications', (r) => r.fulfill({ json: { notifications: [], unreadCount: 0 } }));
await page.route('**/classroom-groups', (r) => r.fulfill({ json: { groups: [group] } }));
await page.route('**/classroom-groups/migrate', (r) => r.fulfill({ json: { migrated: 0 } }));
await page.route(/\/classrooms(\?.*)?$/, (r) => r.fulfill({ json: { classrooms: [{ ...classroom, hasLesson: lessonOn }] } }));
await page.route('**/classrooms/c1', (r) => r.fulfill({ json: { ...classroom, hasLesson: lessonOn } }));
await page.route('**/classrooms/c1/lesson-progress', (r) =>
    r.fulfill({
        json: {
            lesson,
            progress: [5, 7, 9].map((n) => ({
                memberId: seatId(n),
                seatNumber: n,
                challenges: Object.fromEntries(CHALLENGES.slice(0, 3).map((id) => [id, { completedAt: new Date().toISOString(), before: false }])),
                current: null,
                updatedAt: new Date().toISOString(),
            })),
        },
    }),
);
await page.route('**/classrooms/c1/members', (r) =>
    r.fulfill({
        json: {
            members: [3, 5, 7, 9, 11].map((n) => ({
                memberId: seatId(n),
                displayName: '',
                lastActiveAt: new Date().toISOString(),
                // 本物の API と同じく、提出の時刻も返す（見出しに出て、行が長くなる）
                submittedAt: rows.get(n)?.submittedAt || null,
            })),
        },
    }),
);
await page.route('**/classrooms/c1/kick-requests', (r) => r.fulfill({ json: { requests: [] } }));
await page.route('**/classrooms/c1/assignment', (r) =>
    r.fulfill({ json: { assignment: { pages: [{ text: '迷路を作ろう' }] }, pages: [], starterUrl: null, ...(lessonOn ? { lesson } : {}) } }),
);
await page.route('**/classrooms/c1/grading', (r) =>
    r.fulfill({
        json: {
            grading: { rubric: null, grades: { 3: { grade: 'A' }, 5: { grade: 'B' } }, confirmedAt: null },
        },
    }),
);
await page.route('**/classrooms/c1/submissions', (r) => r.fulfill({ json: { submissions: [...rows.values()] } }));
await page.route('**/classrooms/c1/submissions/*', (r) => {
    const id = r.request().url().split('/').pop();
    const body = JSON.parse(r.request().postData() || '{}');
    patches.push({ id, body });
    const row = [...rows.values()].find((x) => x.submissionId === id);
    if (!row) {
        const json = gone.has(id)
            ? { error: 'Submission not found', reason: 'submissionReplaced' }
            : { error: 'Submission not found' };
        return r.fulfill({ status: gone.has(id) ? 409 : 400, json });
    }
    Object.assign(row, body);
    if (body.status === 'returned') row.resubmitRequested = body.resubmitRequested === true;
    return r.fulfill({ json: { submissionId: id, ...body } });
});
await page.route('https://example.invalid/**', (r) => r.fulfill({ status: 404, body: '' }));

const shoot = async (name, doc) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: resolve(SHOT_DIR, `classroom-return-${LOCALE === 'ja' ? '' : `${LOCALE}-`}${width === 1300 ? '' : `${width}-`}${name}.png`) });
    if (DOCS_SHOTS && doc) await page.screenshot({ path: resolve(DOCS_DIR, doc) });
};
const idle = () =>
    page.waitForFunction(
        (sel) => document.querySelector(sel) && !document.querySelector(`${sel}[disabled]`),
        tid('classroom-member-detail-return-seen'),
    );
// 知らせと前のコメント（出ているものだけ）の行が、ほかのものに隠れていないか（#5603）。
// 前のコメントは、見出しではなく先生の書いた文の行を見る。
const readNotes = () =>
    page.evaluate(() =>
        ['new-submission', 'previous-comment'].flatMap((id) => {
            const box = document.querySelector(`[data-testid="classroom-member-detail-${id}"]`);
            if (!box) return [];
            const range = document.createRange();
            range.selectNodeContents(id === 'previous-comment' ? box.lastChild : box.querySelector('span'));
            const lines = [];
            for (const rect of range.getClientRects()) {
                if (rect.width < 1) continue;
                const last = lines[lines.length - 1];
                if (!last || rect.top > last.top + rect.height / 2) lines.push(rect);
            }
            const shown = lines.map((rect) =>
                [rect.top + 1, rect.bottom - 1].every((y) => {
                    const hit = document.elementFromPoint(rect.left + Math.min(4, rect.width / 2), y);
                    return !!hit && box.contains(hit);
                }),
            );
            return [{ id, first: !!shown[0], shown: shown.filter(Boolean).length, total: shown.length }];
        }),
    );
// 選択の 2 行（出ているときだけ）が、枠で切れたり、ほかのものに隠れたりせず見えるか（英語は説明が長い・#5602）。
const readChoice = () =>
    page.evaluate(
        (ids) => ids.flatMap((sel) => {
            const label = document.querySelector(sel)?.closest('label');
            if (!label) return [];
            const box = label.getBoundingClientRect();
            const shown = [box.top + 3, box.bottom - 3].every((y) => {
                const hit = document.elementFromPoint(box.left + box.width / 2, y);
                return !!hit && label.contains(hit);
            });
            return [{ text: label.textContent, bottom: Math.round(box.bottom), shown, cut: label.scrollWidth > label.clientWidth + 1 }];
        }),
        [tid('classroom-member-detail-return-seen'), tid('classroom-member-detail-return-resubmit')],
    );
const imageHeight = () =>
    page.locator(tid('classroom-member-detail-thumbnail')).evaluate((img) => img.getBoundingClientRect().height);
// 主ボタン［返却する］の下端と、右の列・ページのスクロール（R6）。
const measure = async (name, { notes = true } = {}) => {
    const m = await page.evaluate((sel) => {
        const button = document.querySelector(sel);
        let pane = button.parentElement;
        while (pane && !/auto|scroll/.test(getComputedStyle(pane).overflowY)) pane = pane.parentElement;
        const se = document.scrollingElement;
        const field = document.querySelector('[data-testid="classroom-member-detail-comment"]').getBoundingClientRect();
        return {
            bottom: Math.round(button.getBoundingClientRect().bottom),
            pane: pane ? `${pane.className} ${pane.scrollHeight}/${pane.clientHeight}` : 'none',
            // 右の列の枠で切れていないか（枠の下端より下は見えない）
            inPane: !!pane && button.getBoundingClientRect().bottom <= pane.getBoundingClientRect().bottom + 1,
            page: se.scrollHeight <= se.clientHeight,
            // コメントの欄の上端と下端が、ほかのものに隠れていないか（留めた部品が重なりうる）
            comment: [4, field.height - 4].map((dy) => {
                const hit = document.elementFromPoint(field.left + 20, field.top + dy);
                return !!hit && hit.matches('[data-testid="classroom-member-detail-comment"]');
            }),
        };
    }, tid('classroom-member-detail-return'));
    check(`${SIZE}: ${name} の［返却する］が見える`, m.bottom <= height && m.inPane && m.page, JSON.stringify(m));
    check(`${SIZE}: ${name} のコメントの欄が、スクロールせずに見える`, m.comment.every(Boolean));
    const choice = await readChoice();
    check(`${SIZE}: ${name} の返し方の選択が、スクロールせずに見える`,
        choice.every((c) => c.shown && !c.cut && c.bottom <= height), JSON.stringify(choice));
    for (const note of notes ? await readNotes() : []) {
        const label = note.id === 'previous-comment' ? '前のコメント' : '知らせ';
        check(`${SIZE}: ${name} の${label}の 1 行目が、スクロールせずに読める`, note.first, `見える行 ${note.shown}/${note.total}`);
    }
};
const comment = page.locator(tid('classroom-member-detail-comment'));
const giveBack = page.locator(tid('classroom-member-detail-return'));
const again = page.locator(tid('classroom-member-detail-return-resubmit'));
const seen = page.locator(tid('classroom-member-detail-return-seen'));
const notice = page.locator(tid('classroom-member-detail-new-submission'));
const openSeat = async (n) => {
    await page.click(tid(`classroom-member-seat-${String(n).padStart(2, '0')}`));
    await comment.waitFor();
};

const openManagement = async () => {
    await page.goto(`${BASE}/?no_beforeunload=1&locale=${LOCALE}&devlogin=stub-token`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector(tid('settings-menu'));
    await page.waitForTimeout(1500);
    await page.click(tid('settings-menu'));
    await page.click(tid('settings-classroom-management'));
};
const openMembers = async () => {
    await openManagement();
    await page.click(tid('classroom-class-open-g1'));
    await page.click(tid('classroom-board-tab-classwork'));
    await page.click(tid('classroom-board-row-toggle-c1'));
    await page.click(tid('classroom-board-open-c1'));
    await page.click(tid('classroom-tab-members'));
};
await openMembers();

// --- 選んで返す ---
await openSeat(7);
check('はじめは「見ました」', (await seen.isChecked()) && !(await again.isChecked()));
await measure('返すとき');
check(`${SIZE}: 返し方の選択が 2 つある`, (await readChoice()).length === 2);
// 知らせも前のコメントも無い席の画像は、低い窓（700px 以下）で 90px、それより高い窓で 200px（#5625）
const plain = Math.round(await imageHeight());
const plainMax = height <= 700 ? 90 : 200;
check(`${SIZE}: 知らせも前のコメントも無い席の画像の高さは変わらない`, plain >= plainMax && plain <= plainMax + 2, `${plain}px`);
await comment.fill('せりふが速くて読めません。待つ時間を足して、もう一度出してください。');
await again.check();
await shoot('choice', '0404-teacher-member-return-choice.png');
await giveBack.click();
await page.waitForFunction((s) => document.querySelector(s)?.disabled, tid('classroom-member-detail-return'));
await page.waitForTimeout(500);
check('「もう一度」とコメントが届く', rows.get(7).resubmitRequested && rows.get(7).teacherComment.startsWith('せりふ'));
check('返したあとも選択が見える', await again.isChecked());
check('変えるまでは押せない', await giveBack.isDisabled(), await giveBack.textContent());
await seen.check();
check('選択を変えると押せる', await giveBack.isEnabled(), await giveBack.textContent());
await giveBack.click();
await page.waitForTimeout(600);
check('「見ました」に変わり、コメントはそのまま', !rows.get(7).resubmitRequested && !!rows.get(7).teacherComment);

// --- 出し直し → 前のコメント ---
submit(7, '#0fbd8c', 'めいろ 2');
await page.click(tid('classroom-refresh'));
await page.waitForSelector(tid('classroom-member-detail-previous-comment'));
check('出し直すと、前のコメントが出て、欄は空', (await comment.inputValue()) === '');
check('返却していないものとして出る', await giveBack.isEnabled());
await measure('前のコメントがあるとき');
await shoot('previous', '0405-teacher-member-previous-comment.png');

// --- 重なり（先生の画面が古いまま返す） ---
await openSeat(5);
await comment.fill('ゴールの判定がとても上手です。次は音を鳴らしてみましょう。');
await again.check();
submit(5, '#cf63cf', 'めいろ 新しい');
await giveBack.click();
await notice.waitFor();
check('「新しい提出があります」と出て、返せない', await giveBack.isDisabled(), await notice.textContent());
check('コメントは残る', (await comment.inputValue()).startsWith('ゴール'));
check('赤いエラーは出ない', (await page.locator(tid('classroom-error')).count()) === 0);
await measure('重なったとき');
await shoot('replaced', '0406-teacher-member-new-submission.png');
await page.click(tid('classroom-member-detail-show-new'));
await idle();
check('新しい作品を見ると返せる。コメントは残り「もう一度」は外れる',
    (await giveBack.isEnabled()) && (await seen.isChecked()) && (await comment.inputValue()).startsWith('ゴール'));
await shoot('shown-new');
await measure('新しい作品を見たあと');
await giveBack.click();
await page.waitForTimeout(600);
check('新しい提出に返る', rows.get(5).status === 'returned' && rows.get(5).teacherComment.startsWith('ゴール'));

// --- 返したコメントを直している間に出し直された（前のコメントと知らせの両方が出る） ---
await comment.fill('ゴールの判定がとても上手です。次は音と動きを足してみましょう。');
submit(5, '#59c059', 'めいろ 3');
await page.click(tid('classroom-refresh'));
await notice.waitFor();
check('前のコメントと知らせの両方が出て、直していたコメントは残る',
    (await page.locator(tid('classroom-member-detail-previous-comment')).count()) === 1 &&
        (await comment.inputValue()).includes('音と動き'));
await measure('前のコメントと知らせの両方があるとき');
await shoot('previous-and-new');

// 窓を高くしても、読める行が減らない（高さで見た目を切りかえる境目の前後・#5625）
const sweep = [];
for (const h of [600, 650, 700, 701, 730, 750, 800, 860, 950]) {
    await page.setViewportSize({ width, height: h });
    await page.waitForTimeout(300);
    sweep.push({ h, image: Math.round(await imageHeight()), lines: (await readNotes()).map((n) => n.shown) });
}
await page.setViewportSize(VIEWPORT);
await page.waitForTimeout(300);
check(`幅 ${width}: 窓を高くしても、知らせと前のコメントの読める行が減らない`,
    sweep.every((s, i) => i === 0 || s.lines.every((n, j) => n >= sweep[i - 1].lines[j])),
    sweep.map((s) => `${s.h}px: 画像 ${s.image}・${s.lines.join('+')} 行`).join(' / '));

// --- そのまま返したら、また出し直されていた（ボタンの付いた知らせと、前のコメント） ---
submit(5, '#ffab19', 'めいろ 4');
await giveBack.click();
await page.waitForSelector(tid('classroom-member-detail-show-new'));
await measure('前のコメントがあって、重なったとき');
await shoot('previous-and-replaced');

// --- 長い前のコメント（5 行）でも［返却する］は押し出されず、右の列のスクロールで全部読める ---
rows.get(5).previousTeacherComment = ['1 行目', '2 行目', '3 行目', '4 行目', '5 行目'].join('\n');
await page.click(tid('classroom-member-detail-show-new'));
await page.waitForFunction(
    (sel) => document.querySelector(sel)?.textContent.includes('5 行目'),
    tid('classroom-member-detail-previous-comment'),
);
await idle();
await measure('長い前のコメントと知らせの両方があるとき');
await shoot('previous-long');
const lastLine = await page.evaluate((sel) => {
    const box = document.querySelector(sel);
    let pane = box.parentElement;
    while (pane && !/auto|scroll/.test(getComputedStyle(pane).overflowY)) pane = pane.parentElement;
    pane.scrollTop = pane.scrollHeight;
    const range = document.createRange();
    range.selectNodeContents(box.lastChild);
    const rect = [...range.getClientRects()].pop();
    const hit = document.elementFromPoint(rect.left + 4, rect.bottom - 1);
    return !!hit && box.contains(hit);
}, tid('classroom-member-detail-previous-comment'));
check(`${SIZE}: 長い前のコメントは、右の列をスクロールすると終わりまで読める`, lastLine);
await measure('右の列を下までスクロールしたとき', { notes: false });

// --- 作品名が長くても、前のコメントが隠れない（1 行にし、全体はホバーで出る） ---
const LONG_NAME = 'ねこがめいろをぬけてゴールをめざすゲーム（音つき・かぎをとってドアをあける・2 面あり）';
rows.get(5).projectName = LONG_NAME;
await comment.fill('ゴールの判定がとても上手です。次は敵も足してみましょう。');
submit(5, '#4cbfe6', 'めいろ 5');
rows.get(5).projectName = LONG_NAME;
await page.click(tid('classroom-refresh'));
await page.waitForFunction(
    ([sel, name]) => document.querySelector(sel)?.textContent.includes(name),
    [tid('classroom-member-detail-project-name'), LONG_NAME],
);
await notice.waitFor();
await page.evaluate((sel) => {
    for (let el = document.querySelector(sel); el; el = el.parentElement) el.scrollTop = 0;
}, tid('classroom-member-detail-return'));
await measure('作品名が長く、前のコメントと知らせの両方があるとき');
await page.hover(tid('classroom-member-detail-project-name'));
check('長い作品名の全体が、ホバーで出る',
    (await page.locator(tid('truncated-text-tooltip')).textContent()) === LONG_NAME);
await shoot('previous-long-name');
await page.mouse.move(1, 1);

// --- アーカイブの知らせ ---
await page.click(tid('classroom-detail-more-menu'));
await page.click(tid('classroom-delete-classroom'));
await page.waitForSelector(tid('classroom-delete-confirm'));
await shoot('archive');
check('アーカイブの確認に、振り返りからも消えると出る',
    (await page.locator(tid('classroom-detail-footer')).textContent()).includes(
        LOCALE === 'en' ? "from the students' look-back" : '生徒の振り返りからも消えます',
    ));
await page.click(tid('classroom-delete-cancel'));

// --- 作品も提出したレッスンの課題（#5613） ---
// チャレンジの一覧と、その下の作品（名前・「1 / 2」・画像）が重ならず、一覧の行が読めるか
const readLesson = () =>
    page.evaluate(() => {
        const q = (id) => document.querySelector(`[data-testid="classroom-member-${id}"]`);
        const list = q('lesson-detail-list');
        const box = list.getBoundingClientRect();
        const below = ['detail-project-name', 'detail-image-index', 'detail-thumbnail'].map((id) => q(id)?.getBoundingClientRect().top ?? Infinity);
        const rows = [...list.children].filter((row) => {
            const r = row.getBoundingClientRect();
            if (r.top < box.top - 1 || r.bottom > box.bottom + 1) return false;
            return [r.top + 2, r.bottom - 2].every((y) => row.contains(document.elementFromPoint(r.left + 12, y)));
        });
        const open = q('detail-open');
        const hit = open.getBoundingClientRect();
        // ［スモウルビーで開く］が、下に留めたコメントの欄に隠れていないか
        const opens = open.contains(document.elementFromPoint(hit.left + 10, hit.bottom - 3));
        return { opens, listBottom: Math.round(box.bottom), below: Math.round(Math.min(...below)), height: Math.round(box.height), rows: rows.length };
    });
const measureLesson = async (name) => {
    const m = await readLesson();
    check(`${SIZE}: レッスンの課題・${name}: 作品がチャレンジの一覧に重ならず、2 行以上読めて、作品も開ける`,
        m.below >= m.listBottom && m.rows >= 2 && m.opens, JSON.stringify(m));
    await measure(`レッスンの課題・${name}`);
    // 窓を高くしても重ならない（高さで見た目を切りかえる境目の前後）
    const heights = [];
    for (const h of [600, 650, 700, 701, 730, 800, 950]) {
        await page.setViewportSize({ width, height: h });
        await page.waitForTimeout(300);
        heights.push({ h, image: Math.round(await imageHeight()), ...(await readLesson()) });
    }
    await page.setViewportSize(VIEWPORT);
    await page.waitForTimeout(300);
    check(`幅 ${width}: レッスンの課題・${name}: 窓を高くしても重ならず、作品も開ける`,
        heights.every((s) => s.below >= s.listBottom && s.rows >= 2 && s.opens),
        heights.map((s) => `${s.h}px: 一覧 ${s.rows} 行・画像 ${s.image}${s.opens ? '' : '・開くが隠れる'}`).join(' / '));
};
lessonOn = true;
rows.get(5).projectName = 'ねこ迷路ゲーム';
rows.get(5).previousTeacherComment = 'ゴールの判定がとても上手です。次は音を鳴らしてみましょう。';
await openMembers();
await openSeat(9);
await page.waitForSelector(tid('classroom-member-lesson-detail-list'));
await measureLesson('知らせも前のコメントも無い席');
await shoot('lesson', '0421-teacher-member-lesson-work.png');
await openSeat(7);
await measureLesson('前のコメントがある席');
await shoot('lesson-previous');
await openSeat(5);
await comment.fill('音が鳴るようになりました。');
submit(5, '#ff6680', 'めいろ 6');
await page.click(tid('classroom-refresh'));
await notice.waitFor();
await measureLesson('前のコメントと知らせの両方がある席');
await shoot('lesson-previous-and-new');
lessonOn = false;

// --- 採点のまとめて返却 ---
await openManagement();
await page.click(tid('classroom-class-evaluate-g1'));
await page.click(tid('classroom-gradebook-open-c1'));
await page.click(tid('classroom-eval-load'));
await page.waitForSelector(tid('classroom-eval-result'));
for (const seat of [3, 7, 9]) {
    await page.click(tid(`classroom-eval-cell-button-${seat}-c1`));
    await page.fill(tid(`classroom-eval-comment-${seat}-c1`), `席 ${seat} へのコメント`);
    if (seat === 7) {
        check('採点の画面にも前のコメントが出る',
            await page.locator(tid('classroom-eval-detail-previous-comment')).isVisible());
        await shoot('grading-previous');
    }
}
submit(3, '#ff8c1a', '出し直し');
await page.click(tid('classroom-eval-return-comments'));
await page.waitForSelector(tid('classroom-eval-result-note'));
check('出し直した席を飛ばして、残りに返る',
    rows.get(3).status === 'submitted' && rows.get(7).teacherComment === '席 7 へのコメント' &&
        rows.get(9).status === 'returned',
    await page.locator(tid('classroom-eval-result')).textContent());
await page.click(tid('classroom-eval-cell-button-3-c1'));
check('返せなかった席の下書きは残る',
    (await page.inputValue(tid('classroom-eval-comment-3-c1'))) === '席 3 へのコメント');
await shoot('grading-replaced', '0407-teacher-grading-return-replaced.png');
await page.click(tid('classroom-eval-load'));
await page.waitForFunction((s) => !document.querySelector(s), tid('classroom-eval-result-note'));
await page.waitForSelector(tid('classroom-eval-result'));
await page.click(tid('classroom-eval-return-comments'));
await page.waitForTimeout(1200);
check('読み込み直すと、残した下書きを新しい提出に返せる', rows.get(3).teacherComment === '席 3 へのコメント');

await browser.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`);
process.exit(results.every(Boolean) ? 0 : 1);
