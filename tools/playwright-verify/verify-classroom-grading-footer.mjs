/**
 * 課題の採点の画面のいちばん下の行（［書き出し ▾］と手順のボタン）が、幅の狭い・低い画面でも
 * 全部画面の中にあって押せるかを測る (#5492)。
 *
 * iPad の横（1024×768・1024×600）・スマホの横（932×430・844×390・最低の 667×320 (#5583)）と
 * 授業 PC（1300×600）で、日本語・にほんご・English を見る。
 * 読み込む前・手順 1 の処理中（件数の棒つきの帯）・読み込んだあと・確定のあと（667×320 は結果の帯が出ているあいだと、
 * AI が失敗してエラーの文も出たときも）に、
 *   - ［書き出し ▾］と手順のボタンの四角が画面の中に切れずに見えていて、真ん中と両端を押せる（ほかのものが上に無い）か
 *   - 評価の人数・分布の棒・タブの見えている所が、下の行に重ならないか
 *   - ［基準］［生徒］のタブを（枠の中をスクロールして）押せるか・タブの下の中身を枠の中のスクロールで見られるか
 *     （667×320 は枠が低すぎるので見ない。上の行の詰め方は #5527）
 *   - 下まで送ったまま手順 2 を押したとき、［基準］が先頭から見えるか
 *   - 画面とページが横にはみ出さないか・1300×600 では手順が 1 行のままか
 * 課題名が長いとき (#5598) は、低い画面（932×430・844×390・812×375・740×360・667×320）だけで、結果の帯が出ているあいだも
 * 全部の大きさで同じことを見る。課題名が［‹ 採点簿］と同じ行の 1 行か・処理中の帯が 1 行で件数が見えるか・
 * 札［確定］が切れずに見えるか・「…」で縮めた課題名の全部をタップで読めるかも見る。
 * レッスンの課題（「○○ のレッスンの点」の行がある・#5609）は、短い課題名（lesson）と長い課題名（lesson-49字）、必須の点を使わない
 * 理由の文が出る形（lesson-必須だけ・lesson-必須だけ-49字・lesson-必須なし）で、低い画面
 * （932×430・844×390・812×375・740×360・667×320）の読む前・点の保存の失敗・処理中・読んだあと・AI の採点中と結果（要確認あり。帯が消えない）・確定のあと・失敗を見る。
 * 高さ 500px 以下で帯が出ているあいだだけ点の説明の文と理由の文が消え、点の欄は残ることと、見出しの課題名と前後の文の高さがそろうことも見る。
 * まとめて返却で、出し直した席に返せなかったとき (#5680) は、知らせの文が次の操作まで残って帯が高くなる。1 席・途中で失敗・12 席で、
 * 低い画面と 1300×600・1024×768・1024×600 を、画面を送る前と下まで送ったあとの両方で見る。知らせを最後の行まで読めるかも見る。
 * PASS / FAIL を出す。1 つでも外れたら exit 1。［① 読み込む］は、いちばん低い画面で押して採点を始める。
 *
 * classroom API は page.route のスタブ (dev server だけが前提)。スクショは tmp/classroom-grading-footer-*.png。
 *
 *   node tools/playwright-verify/verify-classroom-grading-footer.mjs
 *   PARTS=replaced LOCALES=ja node tools/playwright-verify/verify-classroom-grading-footer.mjs（場面・言語・課題名（NAMES）を絞る）
 *   BAND=1 PARTS=steps NAMES=short node tools/playwright-verify/verify-classroom-grading-footer.mjs（大事なお知らせの帯を出して）
 *   BASE=http://localhost:8624 LABEL=before node tools/playwright-verify/verify-classroom-grading-footer.mjs
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const JSZip = createRequire(import.meta.url)('jszip');
const BASE = process.env.BASE || 'http://localhost:8601';
const LABEL = process.env.LABEL ? `${process.env.LABEL}-` : '';
const SHOTS = fileURLToPath(new URL('../../tmp/', import.meta.url));
const LOCALES = (process.env.LOCALES || 'ja,ja-Hira,en').split(',');
const SIZES = [
    [1300, 600],
    [1024, 768],
    [1024, 600],
    [932, 430],
    [844, 390],
    // いちばん低い画面。最後に置く（読み込みをこの大きさで始める）。
    [667, 320],
];
const LOWEST = SIZES[SIZES.length - 1];
// 課題名が長いときに見る大きさ。どれも、課題名を 1 行に縮める高さ（500px 以下・classroom-modal.css）。
const LONG_SIZES = [[932, 430], [844, 390], [812, 375], [740, 360], [667, 320]];
const SHORT_NAME = '04_モーター';
const LONG_NAMES = {
    '22字': '05_双方向性のあるコンテンツをつくる（前）',
    '30字': '05_双方向性のあるコンテンツをつくって友だちと試す（前編）',
    '49字': '05_双方向性のあるコンテンツをつくって友だちと試し、良い点と直したい点をまとめて発表する（前編）',
    'en67字': 'Lesson 5 Make interactive content together and share what you found',
};
// レッスンの課題の設定（「レッスンの点」の行が出る形）。
const LESSON = {
    courseId: 'kyou-kara-programmer',
    challengeIds: ['blocks-l1-key-sound', 'blocks-l1-arrow-move', 'blocks-l1-click-say'],
    requiredChallengeIds: ['blocks-l1-key-sound'],
    completion: { type: 'all' },
    submitWork: true,
    scoring: { total: 100, requiredPoints: 70, optionalPoints: 30 },
};
const LESSON_NAMES = {
    lesson: SHORT_NAME,
    'lesson-49字': LONG_NAMES['49字'],
    'lesson-必須だけ': SHORT_NAME,
    'lesson-必須だけ-49字': LONG_NAMES['49字'],
    'lesson-必須なし': SHORT_NAME,
};
// 必須だけ・必須なしの課題は、必須の点を使わない理由の文（「（使いません: …）」）が欄の横に出る。
const lessonOf = (nameKey) => {
    if (nameKey.includes('必須だけ')) return { ...LESSON, requiredChallengeIds: LESSON.challengeIds };
    if (nameKey.includes('必須なし')) return { ...LESSON, requiredChallengeIds: [] };
    return LESSON;
};
// 流す課題名を絞る（例: NAMES=49字,short,lesson）。
const NAMES = (
    process.env.NAMES || ['short', ...Object.keys(LONG_NAMES), ...Object.keys(LESSON_NAMES)].join(',')
).split(',');
// 流す場面を絞る。steps = 読み込みから失敗まで、replaced = まとめて返却で返せなかった席の知らせ (#5680)。
const PARTS = (process.env.PARTS || 'steps,replaced').split(',');
const REPLACED_NAMES = ['short', '49字', 'lesson', 'lesson-49字', 'lesson-必須だけ'];
const SEATS = 40;
const tid = (id) => `[data-testid="${id}"]`;
const seats = Array.from({ length: SEATS }, (_, i) => i + 1);
const memberId = (n) => `seat-${n}`;

let failed = 0;
const record = (ok, name, detail) => {
    if (!ok) failed += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};

const zip = new JSZip();
const target = { variables: {}, lists: {}, costumes: [], sounds: [], blocks: {} };
zip.file(
    'project.json',
    JSON.stringify({
        targets: [
            { ...target, isStage: true, name: 'Stage' },
            { ...target, isStage: false, name: 'ねこ' },
        ],
        meta: { semver: '3.0.0' },
    }),
);
const sb3 = await zip.generateAsync({ type: 'nodebuffer' });

const classroomOf = (assignmentName, hasLesson) => ({
    classroomId: 'c1',
    className: '3年2組 技術・家庭科（情報の技術）',
    assignmentName,
    joinCode: 'abc234',
    studentCount: SEATS,
    createdAt: '2026-11-10T00:00:00.000Z',
    expiresAt: '2027-01-10T00:00:00.000Z',
    coTeacherEmails: [],
    groupId: 'g1',
    topic: null,
    sortDate: '2026-11-10T00:00:00.000Z',
    hasAssignment: true,
    hasLesson,
    status: 'active',
    role: 'owner',
});
// 評価の分布の棒と % が出るよう、保存した採点を入れておく。
const grading = {
    rubric: null,
    grades: Object.fromEntries(
        seats.slice(0, 36).map((n) => [n, { grade: 'SAAB'[n % 4], reason: '', source: 'ai' }]),
    ),
    confirmedAt: null,
};

// BAND=1: 大事なお知らせの帯（#5982）が出ているときも、下の行が隠れないかを見る。題は 40 字（いちばん長い形）。
const notice = {
    notificationId: 'stop',
    category: 'important',
    title: '1月10日（日）夜22時から23時まで、点検のためクラス管理が止まります。ご注意',
    body: '点検のため止まります。',
    link: null,
    startsAt: '2026-01-01T00:00:00.000Z',
    endsAt: '2099-01-01T00:00:00.000Z',
    readAt: null,
    dismissedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
};
const broadcasts = process.env.BAND ? [notice, { ...notice, notificationId: 'stop2' }] : [];

const stub = async (page, holdProjects, assignmentName, lesson = null, returning = null) => {
    const classroom = classroomOf(assignmentName, Boolean(lesson));
    const json = (pattern, body) => page.route(pattern, (route) => route.fulfill({ json: body }));
    await json('**/notifications', { notifications: [], unreadCount: 0, broadcasts });
    await json('**/kick-requests/pending**', { requests: [], activeAssignmentCount: 1 });
    await json('**/teacher/evaluation-quota', { quota: { limit: 200, used: 30, remaining: 170 } });
    await json('**/classroom-groups', {
        groups: [
            { groupId: 'g1', name: classroom.className, year: 2026, status: 'active', schemaVersion: 2, topics: [] },
        ],
    });
    await json('**/classroom-groups/migrate', { migrated: 0 });
    await json(/\/classrooms(\?.*)?$/, { classrooms: [classroom] });
    // 確定（PUT の confirmedAt）を覚えて返す。
    let saved = grading;
    await page.route('**/classrooms/c1/grading', (route) => {
        if (route.request().method() === 'PUT') saved = { ...saved, ...route.request().postDataJSON() };
        return route.fulfill({ json: { grading: saved } });
    });
    await json('**/classrooms/c1/members', {
        members: seats.map((n) => ({ memberId: memberId(n), seatNumber: n })),
    });
    await json('**/classrooms/c1/assignment', {
        assignment: { pages: [{ text: 'モーターを動かす' }] },
        lesson,
        startFromPrevious: false,
        peerView: 'none',
    });
    await json('**/classrooms/c1/lesson-progress', { lesson, progress: [] });
    await page.route('**/classrooms/c1/assignment/lesson-scoring', (route) => {
        const { scoring } = route.request().postDataJSON();
        return route.fulfill({ json: { lesson: { ...lesson, scoring } } });
    });
    await page.route('**/classrooms/c1/submissions', async (route) => {
        await route.fulfill({
            json: {
                submissions: seats.slice(0, 36).map((n) => ({
                    submissionId: `s${n}`,
                    memberId: memberId(n),
                    status: 'submitted',
                    submittedAt: '2026-11-12T03:00:00.000Z',
                    projectUrl: `https://example.invalid/${n}.sb3`,
                })),
            },
        });
    });
    // まとめて返却。returning.replaced の席は出し直していて返せず（409）、returning.broken の席で失敗する（500）。
    await page.route('**/classrooms/c1/submissions/*', (route) => {
        const seat = Number(route.request().url().split('/').pop().slice(1));
        if (returning?.replaced.includes(seat)) {
            return route.fulfill({ status: 409, json: { error: 'stub', reason: 'submissionReplaced' } });
        }
        if (returning?.broken === seat) return route.fulfill({ status: 500, json: { error: 'stub' } });
        return route.fulfill({ json: { submissionId: `s${seat}`, status: 'returned' } });
    });
    // 作品の取得で止める。件数の棒が出て、処理中の帯がいちばん高い状態になる。
    await page.route('https://example.invalid/**', async (route) => {
        await holdProjects;
        await route.fulfill({ body: sb3, headers: { 'content-type': 'application/octet-stream' } });
    });
};

/** 画面の中で測る。 */
const measure = (page) =>
    page.evaluate(() => {
        const get = (id) => document.querySelector(`[data-testid="${id}"]`);
        const steps = get('classroom-eval-steps');
        const buttons = [get('classroom-eval-export-menu'), ...steps.querySelectorAll('button')];
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const rects = buttons.map((el) => el.getBoundingClientRect());
        // 見えている所 = 祖先の枠（overflow が visible でないもの）で切り取った四角。
        const visible = (el) => {
            let { top, bottom } = el.getBoundingClientRect();
            for (let p = el.parentElement; p; p = p.parentElement) {
                if (getComputedStyle(p).overflowY === 'visible') continue;
                const r = p.getBoundingClientRect();
                top = Math.max(top, r.top);
                bottom = Math.min(bottom, r.bottom);
            }
            return bottom > top ? { top, bottom } : null;
        };
        const outside = [];
        const covered = [];
        buttons.forEach((el, i) => {
            const r = rects[i];
            const name = el.dataset.testid.replace('classroom-eval-', '');
            // ウィンドウの中でも、画面の枠（スクロールする本文）の下で切れていれば「中にある」としない。
            const v = visible(el);
            const cut = !v || v.top > r.top + 0.5 || v.bottom < r.bottom - 0.5;
            if (cut || r.left < 0 || r.top < 0 || r.right > vw || r.bottom > vh) {
                const seen = v ? Math.round(v.bottom) : 'なし';
                outside.push(
                    `${name}(${Math.round(r.left)}..${Math.round(r.right)}, 下端 ${Math.round(r.bottom)}・見える所 ${seen})`,
                );
            }
            const y = r.top + r.height / 2;
            const hit = [r.left + 6, r.left + r.width / 2, r.right - 6].every((x) => {
                const top = document.elementFromPoint(x, y);
                return top && el.contains(top);
            });
            if (!hit) covered.push(name);
        });
        const rowTop = Math.min(...rects.map((r) => r.top));
        // 下に留めた行は、後ろを通る中身を地の色で隠す。そのときは四角の重なりでなく、行の上と、
        // 行の下から画面の枠の下の端まで（枠の余白）に、ほかのものが見えないかで見る。
        const row = steps.parentElement;
        const rowStyle = getComputedStyle(row);
        const pinned = rowStyle.position === 'sticky' && !/^rgba\(.*, 0(\.\d+)?\)$|^transparent$/.test(rowStyle.backgroundColor);
        const rowBox = row.getBoundingClientRect();
        const root = get('classroom-phase-teacher-evaluation');
        const through = [];
        for (let y = rowBox.top + 1; pinned && y < Math.min(root.getBoundingClientRect().bottom, vh); y += 3) {
            for (let x = rowBox.left + 1; x < rowBox.right; x += 12) {
                const hit = document.elementFromPoint(x, y);
                if (hit && hit !== root && !row.contains(hit)) through.push(hit.dataset.testid || hit.tagName);
            }
        }
        const overlapped = pinned ? [...new Set(through)] : [
            'classroom-eval-counts', 'classroom-eval-distribution', 'classroom-eval-tab-rubric',
        ].filter(
            (id) => {
                // レッスンだけの課題には、分布とタブが無い。
                const v = get(id) && visible(get(id));
                return v && v.bottom > rowTop + 0.5;
            },
        );
        // 1 行か = 課題名と［‹ 採点簿］の真ん中の高さがそろい、課題名の高さが 1 行ぶん。
        const title = get('classroom-eval-assignment-title');
        const titleBox = title.getBoundingClientRect();
        const back = get('classroom-eval-back-to-book').getBoundingClientRect();
        const middle = (r) => (r.top + r.bottom) / 2;
        const fontSize = parseFloat(getComputedStyle(title).fontSize);
        const badge = get('classroom-eval-confirmed');
        const badgeBox = badge && badge.getBoundingClientRect();
        const progressText = get('classroom-eval-progress-text');
        const page_ = document.scrollingElement;
        return {
            outside,
            covered,
            overlapped,
            pinned,
            titleOneLine: Math.abs(middle(titleBox) - middle(back)) < 2 && titleBox.height < fontSize * 2,
            titleBox: `${Math.round(titleBox.width)}x${Math.round(titleBox.height)}`,
            badge: badge && {
                whole:
                    badge.scrollWidth <= badge.clientWidth &&
                    badgeBox.right <= window.innerWidth &&
                    badge.contains(document.elementFromPoint(badgeBox.right - 6, middle(badgeBox))) &&
                    badge.contains(document.elementFromPoint(badgeBox.left + 6, middle(badgeBox))),
                sameLine: Math.abs(middle(badgeBox) - middle(back)) < 2,
            },
            progress: progressText && {
                text: progressText.textContent,
                oneLine: progressText.getBoundingClientRect().height < parseFloat(getComputedStyle(progressText).fontSize) * 2,
                // 文の終わり（件数）が帯の中に見えるか。
                endSeen: (() => {
                    const range = document.createRange();
                    range.selectNodeContents(progressText);
                    range.setStart(progressText.lastChild, 0);
                    const box = progressText.parentElement.getBoundingClientRect();
                    return [...range.getClientRects()].every((r) => r.right <= box.right + 0.5);
                })(),
            },
            lines: new Set(rects.map((r) => Math.round((r.top + r.bottom) / 2 / 8))).size,
            rowTop: Math.round(rowTop),
            wide: root.scrollWidth > root.clientWidth || page_.scrollWidth > page_.clientWidth,
            screen: `${root.scrollHeight}/${root.clientHeight}`,
            // 前と後で比べるための、ボタンの四角。
            boxes: rects.map((r) => [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10).join(',')),
        };
    });

/** レッスンの課題の「レッスンの点」の行 (#5609)。 */
const judgeLessonScoring = async (page, name, height, hasReason) => {
    const m = await page.evaluate(() => {
        const get = (id) => document.querySelector(`[data-testid="${id}"]`);
        const shown = (el) => Boolean(el) && el.getClientRects().length > 0;
        const field = get('classroom-lesson-scoring');
        // 見出しの中の文字（課題名と前後の文）の上端。同じ大きさの文字なので、下の線がそろえば上端もそろう。
        const walker = document.createTreeWalker(field.firstElementChild, NodeFilter.SHOW_TEXT);
        const tops = [];
        while (walker.nextNode()) {
            const range = document.createRange();
            range.selectNodeContents(walker.currentNode);
            const r = range.getClientRects()[0];
            if (r && walker.currentNode.textContent.trim()) tops.push(r.top);
        }
        return {
            band: shown(get('classroom-eval-progress')) || shown(get('classroom-eval-result')),
            hint: shown(get('classroom-lesson-scoring-each')),
            reason: shown(get('classroom-lesson-scoring-required-unused')),
            // 枠の中身は送り方で見え方が変わるので、枠そのものの下の端で比べる。
            // 下に留めた行は地の色で後ろを隠すので、重なりは measure の overlapped で見る。
            overlap:
                getComputedStyle(get('classroom-eval-steps').parentElement).position === 'sticky'
                    ? 0
                    : get('classroom-eval-counts').parentElement.getBoundingClientRect().bottom -
                      get('classroom-eval-steps').getBoundingClientRect().top,
            inputs: ['total', 'required'].every((id) => shown(get(`classroom-lesson-scoring-${id}`))),
            tops,
        };
    });
    const wanted = !(m.band && height <= 500);
    record(m.hint === wanted, `${name}: 点の説明の文が${wanted ? '見える' : '消えている'}`, m.band ? '帯あり' : '帯なし');
    record(
        m.reason === (wanted && hasReason),
        `${name}: 必須の点を使わない理由の文が${wanted && hasReason ? '見える' : '出ていない'}`,
    );
    record(m.overlap < 0.5, `${name}: 右の枠が手順の行に重ならない`, `重なり ${m.overlap.toFixed(1)}px`);
    record(m.inputs, `${name}: 満点・必須の点の欄が見える`);
    const gap = Math.max(...m.tops) - Math.min(...m.tops);
    record(m.tops.length > 1 && gap < 0.5, `${name}: 見出しの課題名と前後の文の高さがそろう`, `ずれ ${gap.toFixed(1)}px`);
};

const judge = async (page, locale, [width, height], state, long) => {
    const m = await measure(page);
    const name = `${locale}${long ? ` ${long}` : ''} ${width}x${height} ${state}`;
    if (long) {
        record(m.titleOneLine, `${name}: 課題名が［‹ 採点簿］と同じ行の 1 行`, m.titleBox);
        if (m.progress) {
            record(m.progress.oneLine && m.progress.endSeen, `${name}: 処理中の帯が 1 行で、文の終わりまで見える`, m.progress.text);
        }
        if (/^confirmed/.test(state)) {
            // 大事なお知らせの帯があると、採点の画面の中を送る形になる（#5982）。送った位置のままでは札が上に隠れるので、
            // いちばん上へ送って読めるかを見て、元の位置へ戻す。
            // scroll のイベントは次の描画で届き、そのとき開いている課題名の吹き出しを閉じる。届くまで待ってから次へ進む。
            const scrollTo = (top) => page.evaluate(async (to) => {
                const screen = document.querySelector('[class*="evaluation-screen"]');
                const before = screen.scrollTop;
                screen.scrollTop = to;
                for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done));
                return before;
            }, top);
            const before = process.env.BAND ? await scrollTo(0) : null;
            const { badge } = before ? await measure(page) : m;
            if (before) await scrollTo(before);
            record(badge && badge.whole && badge.sameLine, `${name}: 札［確定］が切れずに見える${before ? '（上へ送って）' : ''}`);
        }
    }
    record(!m.outside.length, `${name}: 下の行のボタンが全部画面の中にある`, m.outside.join(' '));
    record(!m.covered.length, `${name}: 下の行のボタンを全部押せる`, m.covered.join(' '));
    record(!m.overlapped.length, `${name}: 人数・棒・タブが下の行に重ならない`, m.overlapped.join(' '));
    record(!m.wide, `${name}: 横にはみ出さない`, `画面の縦 ${m.screen}・行の上端 ${m.rowTop}`);
    if (LESSON_NAMES[long]) await judgeLessonScoring(page, name, height, long.includes('必須'));
    if (width === 1300) record(m.lines === 1, `${name}: 手順は 1 行のまま`, m.boxes.join(' | '));
    // 長い課題名は組み合わせが多いので、画像はいちばん低い画面だけ残す。
    if (long && height > LOWEST[1]) return;
    await page.screenshot({
        path: `${SHOTS}classroom-grading-footer-${LABEL}${locale}-${long ? `${long}-` : ''}${width}x${height}-${state}.png`,
    });
};

/** 「…」で縮めた課題名を指でタップすると、全部の名前が出て、Esc で消えるか（スマホには title が出ない）。 */
const judgeWholeName = async (page, name, whole) => {
    const title = page.locator(tid('classroom-eval-assignment-title'));
    const tooltip = page.locator(tid('truncated-text-tooltip'));
    const cut = await title.evaluate((el) => el.scrollWidth > el.clientWidth);
    await title.dispatchEvent('pointerdown', { pointerType: 'touch' });
    await title.dispatchEvent('click');
    const shown = (await tooltip.count()) ? await tooltip.textContent() : '';
    if (shown) await page.keyboard.press('Escape');
    const closed = (await tooltip.count()) === 0;
    record(closed && shown === (cut ? whole : ''), `${name}: 縮めた課題名の全部をタップで読める`, cut ? shown : '縮んでいない');
};

/** タブと、その下の中身に届くか。Playwright の click は、隠れている・押せないときに失敗する。 */
const judgePane = async (page, locale, [width, height]) => {
    const name = `${locale} ${width}x${height}`;
    let error = '';
    try {
        await page.locator(tid('classroom-eval-tab-student')).click({ timeout: 3000 });
        await page.locator(tid('classroom-eval-tab-rubric')).click({ timeout: 3000 });
        await page.locator(tid('classroom-eval-tab-student')).click({ timeout: 3000 });
        // 中身のいちばん下まで動かして、見えているかを見る。
        const seen = await page.evaluate(() => {
            const panel = document.querySelector('[data-testid="classroom-eval-tab-student"]')
                .closest('[role="tablist"]').nextElementSibling;
            const last = panel.querySelector('textarea[data-testid^="classroom-eval-comment-"]') || panel.lastElementChild;
            // 枠より背の高い欄（スマホの横のコメント欄）でも下の端を見るので、nearest ではなく end にする。
            last.scrollIntoView({ block: 'end' });
            const r = last.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.bottom - 6);
            const steps = document.querySelector('[data-testid="classroom-eval-steps"]').getBoundingClientRect();
            return Boolean(hit) && last.contains(hit) && steps.bottom <= window.innerHeight && steps.top >= 0;
        });
        if (!seen) error = 'タブの中身の下まで見られない';
        // 下まで送ったまま、手順 2 で［基準］へ移る。中身が先頭から見えるか。
        await page.locator(tid('classroom-eval-rubric')).click({ timeout: 3000 });
        const fromTop = await page.evaluate(() => {
            const tabs = document.querySelector('[data-testid="classroom-eval-tab-rubric"]').closest('[role="tablist"]');
            const pane = tabs.parentElement.getBoundingClientRect();
            return tabs.getBoundingClientRect().top >= pane.top - 1 && tabs.nextElementSibling.scrollTop === 0;
        });
        if (seen && !fromTop) error = '手順 2 で移ったタブが先頭から見えない';
    } catch (e) {
        error = String(e.message).split('\n')[0];
    }
    record(!error, `${name}: タブと、その中身の下まで届く（下の行は見えたまま）`, error);
    await page.screenshot({
        path: `${SHOTS}classroom-grading-footer-${LABEL}${locale}-${width}x${height}-pane.png`,
    });
};

const openGrading = async (page, locale) => {
    await page.goto(`${BASE}/?no_beforeunload=1&class_hours=off&locale=${locale}&devlogin=stub-token`);
    await page.locator(tid('settings-menu')).click({ timeout: 60000 });
    await page.locator(tid('settings-classroom-management')).click();
    await page.locator(tid('classroom-class-evaluate-g1')).click({ timeout: 20000 });
    await page.locator(tid('classroom-gradebook-open-c1')).click({ timeout: 20000 });
    await page.waitForSelector(tid('classroom-eval-steps'));
};

/** 結果の帯の知らせの文が、画面を送れば最後の行まで読めるか（手順の行に隠れたままの行が無いか）。 */
const judgeNoteReadable = async (page, name) => {
    const unread = await page.evaluate(() => {
        const root = document.querySelector('[data-testid="classroom-phase-teacher-evaluation"]');
        const note = document.querySelector('[data-testid="classroom-eval-result-note"]');
        const range = document.createRange();
        range.selectNodeContents(note);
        const count = range.getClientRects().length;
        const left = new Set(Array.from({ length: count }, (_, i) => i));
        for (let top = 0; top <= root.scrollHeight - root.clientHeight + 4; top += 4) {
            root.scrollTop = top;
            [...range.getClientRects()].forEach((r, i) => {
                const whole = [r.top + 1, r.bottom - 1].every((y) => {
                    const hit = document.elementFromPoint(r.right - 2, y);
                    return hit && note.contains(hit);
                });
                if (whole) left.delete(i);
            });
        }
        root.scrollTop = 0;
        return { count, left: left.size };
    });
    record(unread.count > 0 && !unread.left, `${name}: 知らせの文を最後の行まで読める`, `${unread.count} 行のうち読めない行 ${unread.left}`);
};

/**
 * まとめて返却で、出し直した席に返せなかったとき (#5680)。知らせの文は次の操作まで残り、帯が高くなる。
 * 1 席・途中で失敗（赤いエラーの文も出る）・12 席の順に見る。
 */
const runReplaced = async (browser, locale, nameKey) => {
    const long = nameKey === 'short' ? '' : nameKey;
    const isLesson = Boolean(LESSON_NAMES[long]);
    const label = `${locale}${long ? ` ${long}` : ''}`;
    // 広い画面では課題名を縮めないので、長い課題名は低い画面だけで見る。短い名前は全部の大きさで見る。
    const wide = long.includes('49字') ? [] : [[1300, 600], [1024, 768], [1024, 600]];
    const context = await browser.newContext({
        viewport: { width: 1300, height: 600 },
        locale: 'ja-JP',
        reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    const returning = { replaced: [1], broken: null };
    await stub(
        page,
        Promise.resolve(),
        LESSON_NAMES[long] || LONG_NAMES[long] || SHORT_NAME,
        isLesson ? lessonOf(long) : null,
        returning,
    );
    await openGrading(page, locale);
    await page.locator(tid('classroom-eval-load')).click();
    await page.locator(tid('classroom-eval-result')).waitFor();
    const write = async (from, to) => {
        for (let seat = from; seat <= to; seat += 1) {
            await page.locator(tid(`classroom-eval-cell-button-${seat}-c1`)).click();
            await page.locator(tid(`classroom-eval-comment-${seat}-c1`)).fill('よくできました');
        }
    };
    const scrollTo = (end) =>
        page.evaluate((toEnd) => {
            const root = document.querySelector('[data-testid="classroom-phase-teacher-evaluation"]');
            root.scrollTop = toEnd ? root.scrollHeight : 0;
        }, end);
    const check = async (state, isFailed) => {
        await page.setViewportSize({ width: 1300, height: 600 });
        await page.locator(tid('classroom-eval-return-comments')).click();
        await page.locator(tid('classroom-eval-return-comments-running')).waitFor({ state: 'detached' });
        await page.locator(tid('classroom-eval-result-note')).waitFor();
        const errorShown = await page.locator(tid('classroom-error')).isVisible();
        record(errorShown === isFailed, `${label} ${state}: エラーの文が${isFailed ? '出ている' : '出ていない'}`);
        for (const [width, height] of [...wide, ...LONG_SIZES]) {
            await page.setViewportSize({ width, height });
            await page.waitForTimeout(100);
            const name = `${label} ${width}x${height} ${state}`;
            await scrollTo(false);
            await judge(page, locale, [width, height], state, long);
            await judgeNoteReadable(page, name);
            await scrollTo(true);
            await judge(page, locale, [width, height], `${state}-end`, long);
            await scrollTo(false);
            // 帯が高くても、タブの中身に届くか（高さが 0 に縮んでいないか）。スマホの横の右の枠の低さは #5527。
            if (height > 500) await judgePane(page, `${label} ${state}`, [width, height]);
        }
        record(await page.locator(tid('classroom-eval-result-note')).isVisible(), `${label} ${state}: 知らせが出ているあいだに測った`);
        // いちばん低い画面で、［書き出し ▾］の中の項目が手順の行や枠に隠れないか。
        const menu = page.locator(tid('classroom-eval-export-menu'));
        await menu.click();
        const reachable = await page.evaluate(() =>
            [...document.querySelectorAll('[role="menuitem"]')].every((el) => {
                const r = el.getBoundingClientRect();
                return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
            }),
        );
        await menu.click();
        record(reachable, `${label} ${LOWEST.join('x')} ${state}: ［書き出し ▾］を開いて、中の項目を押せる`);
    };
    await write(1, 2);
    await check('replaced-1', false);
    returning.broken = 2;
    await check('replaced-failed', true);
    returning.broken = null;
    returning.replaced = seats.slice(0, 12);
    await page.setViewportSize({ width: 1300, height: 600 });
    await write(3, 13);
    await check('replaced-12', false);
    await context.close();
};

const run = async (browser, locale, nameKey) => {
    const long = nameKey === 'short' ? '' : nameKey;
    const isLesson = Boolean(LESSON_NAMES[long]);
    const sizes = long ? LONG_SIZES : SIZES;
    const lowest = sizes.at(-1);
    const assignmentName = LESSON_NAMES[long] || LONG_NAMES[long] || SHORT_NAME;
    const label = `${locale}${long ? ` ${long}` : ''}`;
    // 虹色の枠などの動きを止める（描画が軽くなる。寸法は変わらない）。
    const context = await browser.newContext({
        viewport: { width: 1300, height: 600 },
        locale: 'ja-JP',
        reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    let release = () => {};
    await stub(page, new Promise((resolve) => { release = resolve; }), assignmentName, isLesson ? lessonOf(long) : null);
    await openGrading(page, locale);
    if (isLesson) await page.waitForSelector(tid('classroom-eval-lesson-scoring'));
    const each = async (state, extra) => {
        for (const [width, height] of sizes) {
            await page.setViewportSize({ width, height });
            await page.waitForTimeout(long ? 150 : 400);
            await judge(page, locale, [width, height], state, long);
            if (long) await judgeWholeName(page, `${label} ${width}x${height} ${state}`, assignmentName);
            if (isLesson) {
                const tip = await page
                    .locator(`${tid('classroom-eval-lesson-scoring')} [title]`)
                    .first()
                    .getAttribute('title');
                record(tip === assignmentName, `${label} ${width}x${height} ${state}: 「レッスンの点」の課題名の全部を title で読める`);
            }
            if (extra) await extra([width, height]);
        }
    };
    await each('before-load');
    if (isLesson) {
        // 点の保存に失敗すると、帯は無くてエラーの文だけが出る。
        const pattern = '**/classrooms/c1/assignment/lesson-scoring';
        const fail = (route) => route.fulfill({ status: 500, json: { error: 'stub' } });
        await page.route(pattern, fail);
        await page.locator(tid('classroom-lesson-scoring-total')).fill('80');
        await page.locator(tid('classroom-lesson-scoring-total')).press('Tab');
        await page.waitForSelector(tid('classroom-error'));
        await page.locator(tid('classroom-eval-progress')).waitFor({ state: 'detached' });
        await each('save-error');
        await page.unroute(pattern, fail);
    }
    // いまの大きさは、見る大きさの最後（いちばん低い）。ここで採点を始められるか（報告の症状）。
    let started = true;
    try {
        await page.locator(tid('classroom-eval-load')).click({ timeout: 3000 });
    } catch {
        started = false;
        await page.setViewportSize({ width: 1300, height: 600 });
        await page.waitForTimeout(400);
        await page.locator(tid('classroom-eval-load')).click();
    }
    record(started, `${label} ${lowest.join('x')}: ［① 読み込む］を押して採点を始められる`);
    await page.waitForSelector(tid('classroom-eval-load-running'));
    await page.waitForSelector(tid('classroom-eval-progress-bar'), { state: 'attached' });
    await each('loading');
    // 結果の帯は数秒で消えるので、出ているあいだに最低の画面で測る。
    const withResult = async (state, start) => {
        await page.setViewportSize({ width: lowest[0], height: lowest[1] });
        await start();
        const band = page.locator(tid('classroom-eval-result'));
        await band.waitFor();
        // 帯は数秒で消えるので、いちばん低い画面から先に測る。
        for (const [width, height] of long ? [...LONG_SIZES].reverse() : [LOWEST]) {
            await page.setViewportSize({ width, height });
            await page.waitForTimeout(50);
            await judge(page, locale, [width, height], state, long);
            record(await band.isVisible(), `${label} ${width}x${height} ${state}: 結果の帯が出ているあいだに測った`);
        }
        await page.setViewportSize({ width: lowest[0], height: lowest[1] });
    };
    // うまくいった結果の帯は 6 秒で消える。消えたあと（説明の文が戻る）を測るため、レッスンの課題では待つ。
    const bandGone = async () => {
        if (isLesson) await page.locator(tid('classroom-eval-result')).waitFor({ state: 'detached', timeout: 15000 });
    };
    await withResult('loaded-result', async () => release());
    await bandGone();
    await each('loaded', async ([width, height]) => {
        const menu = page.locator(tid('classroom-eval-export-menu'));
        let ok = false;
        try {
            await menu.click({ timeout: 3000 });
            ok = await page.evaluate(() =>
                [...document.querySelectorAll('[role="menuitem"]')].every((el) => {
                    const r = el.getBoundingClientRect();
                    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                    return r.left >= 0 && r.right <= window.innerWidth && el.contains(hit);
                }),
            );
            await menu.click({ timeout: 3000 });
        } catch {
            ok = false;
        }
        record(ok, `${label} ${width}x${height}: ［書き出し ▾］を開いて、中の項目を押せる`);
        if (!long && height > LOWEST[1]) await judgePane(page, locale, [width, height]);
    });
    if (isLesson) {
        // AI の採点。中身の同じ作品に違う評価を返すと、要確認の帯が次の操作まで残る。
        let answer = () => {};
        const held = new Promise((resolve) => { answer = resolve; });
        await page.route(/\/evaluate(\?.*)?$/, async (route) => {
            await held;
            const { submissions } = route.request().postDataJSON();
            const results = submissions.map(({ seatNumber }) => ({ seatNumber, grade: 'SAB'[seatNumber % 3], reason: '' }));
            await route.fulfill({ json: { results } });
        });
        await page.locator(tid('classroom-eval-rubric')).click();
        await page.locator(tid('classroom-eval-run-grade')).click();
        await page.waitForSelector(tid('classroom-eval-run-grade-running'));
        await each('grading');
        answer();
        await page.waitForSelector(tid('classroom-eval-result'));
        await each('graded-result');
        record(await page.locator(tid('classroom-eval-result')).isVisible(), `${label}: 要確認の帯が残っているあいだに測った`);
        // 帯が出ているあいだも、点を変えて保存できるか。
        await page.locator(tid('classroom-lesson-scoring-total')).fill('90', { timeout: 3000 });
        const saved = page.waitForRequest((q) => q.method() === 'PATCH' && q.url().includes('lesson-scoring'), { timeout: 3000 });
        await page.locator(tid('classroom-lesson-scoring-total')).press('Tab');
        const sent = await saved.then((q) => q.postData(), () => '');
        record(/"total":90/.test(sent), `${label}: 帯が出ているあいだも満点を変えられる`, sent);
        await page.waitForTimeout(500);
    }
    await withResult('confirmed-result', () => page.locator(tid('classroom-eval-confirm')).click());
    await page.waitForSelector(`${tid('classroom-eval-run-comment')}[aria-current="step"]`);
    await bandGone();
    await each('confirmed');
    // AI が失敗したとき。エラーの文と失敗の帯の両方が出て、上の行がいちばん高くなる（#5583）。
    await page.route(/\/evaluate(\?.*)?$/, (route) => route.fulfill({ status: 500, json: { error: 'stub' } }));
    await withResult('failed-result', () => page.locator(tid('classroom-eval-run-comment')).click());
    record(await page.locator(tid('classroom-error')).isVisible(), `${label} ${lowest.join('x')}: 失敗のときにエラーの文も出ている`);
    await context.close();
};

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
try {
    // ロケールごとに別の context なので、並べて流す。課題名は 1 つずつ。
    await Promise.all(
        LOCALES.map(async (locale) => {
            for (const name of NAMES) {
                if (PARTS.includes('steps')) await run(browser, locale, name);
                if (PARTS.includes('replaced') && REPLACED_NAMES.includes(name)) await runReplaced(browser, locale, name);
            }
        }),
    );
} catch (error) {
    record(false, '最後まで流れた', String(error.message).split('\n').slice(0, 4).join(' '));
}
await browser.close();
console.log(failed ? `\nNG ${failed}` : '\nOK');
process.exit(failed ? 1 : 0);
