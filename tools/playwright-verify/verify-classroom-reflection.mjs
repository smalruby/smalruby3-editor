/**
 * 生徒の「ふりかえり」（#3816）の見た目と収まりの確認。
 *
 * 課題の一覧の［▶ ふりかえり］から開き、提出済み・返却（長いコメント）・未提出が混ざった単元で、
 *   - モーダルがビューポートに収まり、本文とページがスクロールしないか
 *   - ［次へ］と下の小さな画像の列の下端がビューポートの中か
 *   - ステージの画像（未提出は「未提出」の枠）の高さが 140px 以上か（844x390 の返却の回でも・#4102）
 *   - 課題の説明の 1 行目（#4436）が見えていて、1 行に収まり、ほかの見出しと重ならないか。説明の無い回（未提出の回）では出ないか
 *   - プログラムの画像（#4819）が、もとの大きさより大きくならず、文字が 9px 以上で、入るものは全部見え、
 *     入らないもの（ブロック 20 個）だけ枠の中でスクロールするか。画像は、エディタでブロックを並べて実際に提出し、
 *     アップロードされる画像（2 倍で書き出したもの）をそのまま使う（合成の画像では大きすぎることに気づけなかった）
 *   - ［次へ ▶］［◀ 前へ］が、どの回でも同じ場所にあり、同じ場所を押し続けるだけで N / N に着き、1 / N に戻れるか（#4820）。
 *     先生のコメントのある回が無い単元では、下の行の上に余分な余白が無いか
 *   - 場所を取るための見えない回が、見せている同じ回と同じ高さか（#4842）
 *   - スプライトの札・［全部見る］を押したあとも、左右の矢印のキーで続けて移れるか（#4820）
 *   - Tab / Shift+Tab だけで、押せるもの全部（スプライトの札・小さな画像・［次へ ▶］など）を通って一周するか（#4842）。
 *     userAgent が Safari だと react-modal が Tab の送り先を自分で選ぶので、Safari と Chrome の両方の userAgent で見る
 *   - 押したボタンが消える 4 つの操作（読みこみの失敗からの［もう一度］・「◀ 課題の一覧」・［課題の一覧］・［はじめる］）の
 *     あとも、フォーカスがクラスの画面の中にあり、矢印のキーと Esc が効くか（マウスと Enter の両方・#4847）
 *   - 小さな画像のフォーカスの枠が、左端・真ん中・右端のどれでも切れないか（#4847。列が横にスクロールするときも。
 *     そのとき「◀ 前へ」が縦に折り返さないかも見る）
 *   - 回が多くて列がスクロールするとき、［次へ ▶］［◀ 前へ］・矢印のキーのどれで移っても、いまの回の小さな画像が全部見えるか。
 *     見えているときは列が動かず、モーダルとページは縦に動かないか（#4859。12 回と 25 回）
 * を測る。生徒の画面なので 1 つでも超えたら exit 1。
 * classroom API は route interception でスタブするので、dev server だけが前提。スクショは tmp/classroom-reflection-*.png。
 *
 *   node verify-classroom-reflection.mjs                          # 1300x600 と 844x390 (スマホの横長)
 *   BASE=http://localhost:8621 node verify-classroom-reflection.mjs
 *   DOCS_SHOTS=1 node verify-classroom-reflection.mjs             # docs/classroom/screenshots も撮り直す (1300x600 だけ)
 *   ONLY=focus node verify-classroom-reflection.mjs               # フォーカスの確認（#4847）だけ
 *   ONLY=strip node verify-classroom-reflection.mjs               # 小さな画像の列が付いてくるか（#4859）だけ
 *   LOCALE=ja-Hira node verify-classroom-reflection.mjs
 */
import { chromium } from 'playwright';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HEADLESS = process.env.HEADLESS !== 'false';
const BASE = process.env.BASE || 'http://localhost:8601';
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp');
const DOCS_SHOTS = process.env.DOCS_SHOTS === '1';
const LOCALE = process.env.LOCALE || 'ja';
const FOCUS_ONLY = process.env.ONLY === 'focus';
const STRIP_ONLY = process.env.ONLY === 'strip';
const VIEWPORTS = (process.env.VIEWPORTS || '1300x600,844x390').split(',').map((v) => {
    const [width, height] = v.split('x').map(Number);
    return { width, height };
});

// ステージとプログラムの画像に残す高さの下限（844x390 の返却の回でも作品が見える・#4102）
const MIN_IMAGE_HEIGHT = 140;

const DAY = 24 * 60 * 60 * 1000;
const lessonDay = (offset) => new Date(Date.now() + offset * DAY).toISOString();
const LONG_CLASS = '3年2組 技術・家庭科（情報の技術）プログラミング応用クラス';
const LONG_ASSIGNMENT = 'ねこが迷路を抜けてゴールまで進むゲームを作ろう（センサーと条件分岐の応用編）';
const LONG_COMMENT =
    'よくできています。条件分岐の使い方がとても上手です。次は、ゴールに着いたときに音を鳴らしたり、' +
    'タイムを表示したりして、遊ぶ人がもっと楽しくなる工夫を考えてみましょう。変数の名前もわかりやすくしましょう。';
const SHORT_COMMENT = '向きの変え方がよくできています。';
const TOPIC = 'プログラミングの基本（順次・反復・分岐）';

// 課題の説明（#4438）。標準課題のページと同じ形（1 行目が課題名、2 行目がめあて）で、めあては 1 行に収まらない長さ。
// c3 は短い説明、c5 は説明なし（null）、ほかは項目そのものが無い（古い応答）。
const DESCRIPTIONS = {
    c2:
        '順次：ねこに自己紹介をさせよう\n*めあて*: 命令を上から順に実行する「順次」の考え方を知り、ねこが自分の名前と好きなものを' +
        '順番に話すプログラムを、せりふの長さと待つ時間を考えながら作って、友だちに見せて感想をもらえるようにする。\n資料:',
    c3: 'ずっと動くねこを作ろう',
    c5: null,
};

const svg = (w, h, body) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`)}`;
const stage = (color, label) =>
    svg(480, 360, `<rect width="480" height="360" fill="${color}"/><text x="240" y="190" font-size="48" text-anchor="middle" fill="white">${label}</text>`);
// 実際に提出して書き出したプログラムの画像（下の captureProgramImages が入れる）: ブロック 5 つ・1 つ・20 個
const programs = {};
const sub = (extra) => ({
    submittedAt: new Date().toISOString(),
    screenshotUrls: [programs.five, programs.one],
    screenshotLabels: ['ねこ', 'ゴール'],
    teacherComment: null,
    ...extra,
});

const CLASS_ASSIGNMENTS = {
    groupId: 'g1',
    className: LONG_CLASS,
    topics: [TOPIC],
    todayAssignmentId: 'c4',
    assignments: [
        { classroomId: 'c2', name: '順次：ねこに自己紹介をさせよう', topic: TOPIC, sortDate: lessonDay(-28), status: 'returned' },
        { classroomId: 'c3', name: '反復：ずっと動き回るアニメーションを作ろう', topic: TOPIC, sortDate: lessonDay(-21), status: 'submitted' },
        { classroomId: 'c5', name: '分岐：キーで向きを変えて歩かせよう', topic: TOPIC, sortDate: lessonDay(-14), status: 'todo' },
        { classroomId: 'c7', name: '変数：点数を数えよう', topic: TOPIC, sortDate: lessonDay(-10), status: 'returned' },
        { classroomId: 'c1', name: LONG_ASSIGNMENT, topic: TOPIC, sortDate: lessonDay(-7), status: 'inProgress' },
        { classroomId: 'c4', name: 'まとめとふりかえり', topic: TOPIC, sortDate: lessonDay(0), status: 'todo' },
        { classroomId: 'c6', name: 'ゲームを友だちと遊んで改良しよう', topic: TOPIC, sortDate: lessonDay(7), status: 'todo' },
    ],
};
const submissions = () => ({
    groupId: 'g1',
    className: LONG_CLASS,
    topics: [TOPIC],
    assignments: CLASS_ASSIGNMENTS.assignments.map((a) => ({
        ...a,
        lessonDateUndecided: false,
        ...(a.classroomId in DESCRIPTIONS ? { description: DESCRIPTIONS[a.classroomId] } : {}),
        submission:
            a.classroomId === 'c2'
                ? sub({ thumbnailUrl: stage('#4c97ff', '🐱 じこしょうかい'), teacherComment: LONG_COMMENT })
                : a.classroomId === 'c3'
                  ? sub({
                        thumbnailUrl: stage('#9966ff', '🐱 アニメ'),
                        screenshotUrls: [programs.long],
                        screenshotLabels: null,
                    })
                  : a.classroomId === 'c7'
                    ? sub({ thumbnailUrl: stage('#ff8c1a', '🐱 てんすう'), teacherComment: SHORT_COMMENT })
                    : null,
    })),
});
// 先生のコメントのある回が 1 つも無い単元（#4820）
const submissionsWithoutComments = () => {
    const data = submissions();
    for (const a of data.assignments) if (a.submission) a.submission.teacherComment = null;
    return data;
};

const session = {
    role: 'student',
    classroomId: 'c1',
    groupId: 'g1',
    classYear: 2026,
    className: LONG_CLASS,
    assignmentName: LONG_ASSIGNMENT,
    joinCode: 'abc234',
    seatNumber: 7,
    memberId: 'seat-07',
    sessionToken: 'stub',
    joinedAt: new Date().toISOString(),
};

/**
 * エディタでスプライト 3 つにブロックを並べて提出し、アップロードされる画像を programs に入れる。
 * @param {import('playwright').Browser} b - ブラウザ
 */
const captureProgramImages = async (b) => {
    const ctx = await b.newContext({ viewport: { width: 1300, height: 600 } });
    const page = await ctx.newPage();
    const shots = [];
    let labels = [];
    await page.route('**/classrooms/verify-session', (r) =>
        r.fulfill({ json: { valid: true, hasAssignment: false, submission: null } }),
    );
    await page.route('**/continuable-submissions', (r) => r.fulfill({ json: {} }));
    await page.route('**/classrooms/c1/assignment', (r) => r.fulfill({ json: { assignment: null } }));
    await page.route('**/lesson-progress', (r) => r.fulfill({ json: { challenges: {}, current: null, updatedAt: null } }));
    await page.route('**/classrooms/c1/submissions', (r) => {
        labels = r.request().postDataJSON().screenshotLabels;
        return r.fulfill({
            json: {
                uploadUrl: 'https://upload.invalid/project',
                thumbnailUploadUrl: 'https://upload.invalid/thumb',
                screenshotUploadUrls: Array.from({ length: 10 }, (_, i) => `https://upload.invalid/shot${i}`),
                submissionId: 'sub-1',
                submittedAt: new Date().toISOString(),
            },
        });
    });
    await page.route('**/classrooms/c1/submissions/*/complete', (r) =>
        r.fulfill({ json: { submissionId: 'sub-1', status: 'submitted', submittedAt: new Date().toISOString() } }),
    );
    await page.route('https://upload.invalid/**', (r) => {
        const m = r.request().url().match(/shot(\d+)$/);
        if (m && r.request().method() === 'PUT') {
            shots[Number(m[1])] = `data:image/png;base64,${r.request().postDataBuffer().toString('base64')}`;
        }
        return r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' }, body: '' });
    });
    await page.addInitScript((s) => window.localStorage.setItem('smalruby:classroom', JSON.stringify(s)), session);
    // window.smalruby は Ruby タブを開くとできる。画像はコードタブのブロックから書き出すので、もどしてから提出する
    await page.goto(`${BASE}/?no_beforeunload=1&locale=ja&tab=ruby`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.smalruby && window.smalruby.vm.editingTarget, null, { timeout: 60000 });
    await page.getByRole('tab').first().click();
    await page.evaluate(async () => {
        const vm = window.smalruby.vm;
        const base = vm.runtime.targets.find((t) => !t.isStage);
        await vm.duplicateSprite(base.id);
        await vm.duplicateSprite(base.id);
        const steps = [
            ['motion_movesteps', { STEPS: ['math_number', 'NUM', '10'] }],
            ['looks_sayforsecs', { MESSAGE: ['text', 'TEXT', 'こんにちは！'], SECS: ['math_number', 'NUM', '2'] }],
            ['control_wait', { DURATION: ['math_positive_number', 'NUM', '1'] }],
            ['motion_turnright', { DEGREES: ['math_number', 'NUM', '15'] }],
        ];
        const fill = (target, prefix, count) => {
            for (let i = 0; i < count; i++) {
                const id = `${prefix}${i}`;
                const [opcode, args] = i === 0 ? ['event_whenflagclicked', {}] : steps[(i - 1) % steps.length];
                const inputs = {};
                for (const [name, [shadow, field, value]] of Object.entries(args)) {
                    const sid = `${id}${name}`;
                    inputs[name] = { name, block: sid, shadow: sid };
                    target.blocks.createBlock({
                        id: sid, opcode: shadow, inputs: {}, fields: { [field]: { name: field, value } },
                        next: null, parent: id, topLevel: false, shadow: true,
                    });
                }
                target.blocks.createBlock({
                    id, opcode, inputs, fields: {}, shadow: false, topLevel: i === 0, x: 0, y: 0,
                    next: i + 1 < count ? `${prefix}${i + 1}` : null, parent: i === 0 ? null : `${prefix}${i - 1}`,
                });
            }
        };
        const sprites = vm.runtime.targets.filter((t) => !t.isStage);
        [['five', 5], ['one', 1], ['long', 20]].forEach(([name, count], i) => {
            vm.renameSprite(sprites[i].id, name);
            fill(sprites[i], name, count);
        });
        vm.emitWorkspaceUpdate();
    });
    await page.locator('[data-testid="classroom-menu-submit"]').click();
    await page.locator('[data-testid="classroom-submit-confirm"]').click();
    await page.locator('[data-testid="classroom-phase-submit-done"]').waitFor({ timeout: 60000 });
    labels.forEach((name, i) => {
        programs[name] = shots[i];
    });
    await ctx.close();
    for (const name of ['five', 'one', 'long']) {
        if (!programs[name]) throw new Error(`no program image was submitted for "${name}" (labels: ${labels})`);
    }
};

const measure = (page) =>
    page.evaluate(() => {
        const modal = document.querySelector('[data-testid="classroom-modal"]');
        let frame = modal;
        while (frame.parentElement && !String(frame.parentElement.className).includes('ReactModal__Overlay')) {
            frame = frame.parentElement;
        }
        const r = frame.getBoundingClientRect();
        const se = document.scrollingElement;
        const bottom = (sel) => {
            const el = document.querySelector(sel);
            return el ? Math.round(el.getBoundingClientRect().bottom) : null;
        };
        return {
            vh: window.innerHeight,
            vw: window.innerWidth,
            frame: { top: Math.round(r.top), bottom: Math.round(r.bottom), right: Math.round(r.right) },
            body: [modal.scrollHeight, modal.clientHeight],
            page: [se.scrollHeight, se.clientHeight],
            next: bottom('[data-testid="reflection-next"]'),
            strip: bottom('[data-testid="reflection-strip"]'),
            // 本文（classroom-modal）の下端。外の枠が画面に収まっても、本文がはみ出すことがある（#4102 で 6px 出ていた）
            bodyBottom: Math.round(modal.getBoundingClientRect().bottom),
            // ステージの画像（未提出なら「未提出」の枠）の高さ
            image: (() => {
                const el = document.querySelector(
                    '[data-testid="reflection-stage-image"], [data-testid="reflection-not-submitted"]',
                );
                return el ? Math.round(el.getBoundingClientRect().height) : null;
            })(),
            // 説明の 1 行目（#4436）: 見えている幅と高さ・全文（title）・課題名と重なっていないか
            description: (() => {
                const el = document.querySelector('[data-testid="reflection-description"]');
                if (!el) return null;
                const d = el.getBoundingClientRect();
                const n = el.previousElementSibling.getBoundingClientRect();
                return {
                    width: Math.round(d.width),
                    height: Math.round(d.height),
                    title: el.title,
                    apart: d.top >= n.bottom - 1 || d.left >= n.right,
                };
            })(),
        };
    });

// プログラムの画像の大きさの決まり（#4819）。文字は 1 倍で 16px、画像は 2 倍で書き出してある
const MIN_TEXT_PX = 9;
const judgeProgram = async (page, name, wantScroll) => {
    const m = await page.evaluate(() => {
        const img = document.querySelector('[data-testid="reflection-program-image"]');
        const frame = document.querySelector('[data-testid="reflection-program-frame"]');
        return {
            natural: [img.naturalWidth, img.naturalHeight],
            shown: [img.offsetWidth, img.offsetHeight],
            visible: getComputedStyle(img).visibility === 'visible',
            frame: [frame.clientWidth, frame.clientHeight],
            scroll: frame.scrollHeight > frame.clientHeight || frame.scrollWidth > frame.clientWidth,
        };
    });
    const scale = (2 * m.shown[0]) / m.natural[0];
    const text = 16 * scale;
    const ok = m.visible && scale <= 1 && text >= MIN_TEXT_PX - 0.01 && (wantScroll === null || m.scroll === wantScroll) &&
        // スクロールするのは、下限まで縮めても入らないときだけ
        (!m.scroll || text < MIN_TEXT_PX + 0.1);
    if (!ok) failed++;
    const { width, height } = page.viewportSize();
    console.log(
        `${ok ? 'PASS' : 'FAIL'} ${width}x${height} program: ${name} — image ${m.natural.join('x')} shown ${m.shown.join('x')} ` +
            `in ${m.frame.join('x')} text ${text.toFixed(1)}px scroll ${m.scroll} ` +
            `visible height ${Math.min(100, Math.round((100 * m.frame[1]) / m.shown[1]))}%`,
    );
};

let failed = 0;
const judge = async (page, name, shot, docName, wantDescription) => {
    const m = await measure(page);
    const d = m.description;
    // 1 行（行の高さは 30px に満たない）で、読める幅（100px）があること。説明の無い回では要素ごと出さない
    const descriptionOk = wantDescription
        ? d !== null && d.title.startsWith(wantDescription) && d.width >= 100 && d.height > 0 && d.height < 30 && d.apart
        : d === null;
    const ok =
        descriptionOk &&
        m.frame.top >= 0 &&
        m.frame.bottom <= m.vh &&
        m.bodyBottom <= m.vh &&
        // 低い画面（844x390）でも作品が見える高さを残す（#4102）
        m.image !== null &&
        m.image >= MIN_IMAGE_HEIGHT &&
        m.frame.right <= m.vw &&
        m.body[0] <= m.body[1] &&
        m.page[0] <= m.page[1] &&
        m.next !== null &&
        m.next <= m.vh &&
        m.strip !== null &&
        m.strip <= m.vh;
    if (!ok) failed++;
    console.log(
        `${ok ? 'PASS' : 'FAIL'} ${m.vw}x${m.vh} ${name} — modal ${m.frame.top}-${m.frame.bottom} (body bottom ${m.bodyBottom}) ` +
            `body(classroom-modal) ${m.body.join('/')} page ${m.page.join('/')} next ${m.next} strip ${m.strip} image ${m.image} ` +
            `description ${d ? `${d.width}x${d.height}${d.apart ? '' : ' (overlaps the name)'}` : 'none'}`,
    );
    await page.screenshot({ path: resolve(SHOT_DIR, `classroom-reflection-${m.vw}x${m.vh}-${shot}.png`) });
    if (DOCS_SHOTS && docName && m.vw === 1300) {
        await page.screenshot({ path: resolve(REPO_ROOT, 'docs', 'classroom', 'screenshots', docName) });
    }
};

/**
 * ［次へ ▶］［◀ 前へ］の場所が回によらず同じで、同じ場所を押し続けるだけで端から端まで移れるか（#4820）。
 * 1 / N を開いた状態で呼び、1 / N に戻して終わる。
 * @param {import('playwright').Page} page - ふりかえりを開いたページ
 * @param {string} name - 出力に書く名前
 * @returns {Promise<boolean>} ふりかえりがまだ開いているか（閉じたら、続きは確かめられない）
 */
const judgeSamePlace = async (page, name) => {
    const look = () =>
        page.evaluate(() => {
            const at = (id) => {
                const r = document.querySelector(`[data-testid="${id}"]`).getBoundingClientRect();
                return { x: r.left + r.width / 2, y: r.top + r.height / 2, top: r.top };
            };
            const counter = document.querySelector('[data-testid="reflection-counter"]');
            // 場所がずれると、モーダルの外を押して閉じてしまうことがある
            if (!counter) return null;
            return {
                counter: counter.textContent,
                next: at('reflection-next'),
                prev: at('reflection-prev'),
            };
        });
    const start = await look();
    const count = Number(start.counter.split('/')[1]);
    const tops = [start.next.top];
    const press = async (point) => {
        for (let i = 1; i < count; i++) {
            await page.mouse.click(point.x, point.y);
            await page.waitForTimeout(150);
            const now = await look();
            if (!now) return 'closed';
            tops.push(now.next.top);
        }
        return (await look()).counter;
    };
    const { width, height } = page.viewportSize();
    const last = await press(start.next);
    if (last === 'closed') {
        failed++;
        console.log(`FAIL ${width}x${height} same place: ${name} — pressing ［次へ］ closed the modal`);
        return false;
    }
    // ［次へ］で端に着けなかったときも、［前へ］は端から確かめる
    await page.locator(`[data-testid="reflection-thumb-${count - 1}"]`).click();
    await page.waitForTimeout(150);
    const first = await press((await look()).prev);
    if (first !== 'closed') {
        await page.locator('[data-testid="reflection-thumb-0"]').click();
        await page.waitForTimeout(150);
    }
    const moved = Math.max(...tops) - Math.min(...tops);
    const ok = last === `${count} / ${count}` && first === `1 / ${count}` && moved < 0.5;
    if (!ok) failed++;
    console.log(
        `${ok ? 'PASS' : 'FAIL'} ${width}x${height} same place: ${name} — next x${count - 1} -> ${last}, ` +
            `prev x${count - 1} -> ${first}, next top ${[...new Set(tops.map(Math.round))].join(' / ')}`,
    );
    return first !== 'closed';
};

/**
 * 画像の下端から下の行までに、余分な余白が無いか（コメントのある回が無い単元・#4820）。
 * 左右の画像の下端は、上の札の文字の高さで数 px 違うことがあるので、下にあるほうから測る。
 * @param {import('playwright').Page} page - 提出した回を開いたページ
 */
const judgeNoBlank = async (page) => {
    const gap = await page.evaluate(() => {
        const rect = (id) => document.querySelector(`[data-testid="${id}"]`).getBoundingClientRect();
        const works = Math.max(rect('reflection-stage-image').bottom, rect('reflection-program-frame').bottom);
        return Math.round(rect('reflection-strip').top - works);
    });
    const ok = gap >= 0 && gap <= 12;
    if (!ok) failed++;
    const { width, height } = page.viewportSize();
    console.log(`${ok ? 'PASS' : 'FAIL'} ${width}x${height} no comments: blank above the bottom row ${gap}px`);
};

/**
 * スプライトの札・［全部見る］を押したあとも、左右の矢印のキーで続けて移れるか。1 枚の中身は移るたびに作り直すので、
 * 札にあったフォーカスを画面に戻さないと、2 回目から効かない（#4820）。1 / N で呼び、1 / N に戻して終わる。
 * @param {import('playwright').Page} page - ふりかえりを開いたページ
 * @param {string} testId - 先に押すボタン
 */
const judgeArrowKeys = async (page, testId) => {
    const counter = () => page.locator('[data-testid="reflection-counter"]').textContent();
    await page.locator(`[data-testid="${testId}"]`).click();
    const seen = [];
    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft']) {
        await page.keyboard.press(key);
        await page.waitForTimeout(100);
        seen.push((await counter()).split('/')[0].trim());
    }
    const ok = seen.join() === '2,3,2,1';
    if (!ok) failed++;
    const { width, height } = page.viewportSize();
    console.log(`${ok ? 'PASS' : 'FAIL'} ${width}x${height} arrow keys after ${testId}: ${seen.join(' -> ')}`);
};

/**
 * 見えない回が、見せている同じ回と同じ高さを取っているか（見えない回のボタンは span で描く・#4842）。
 * 1 / N を開いた状態で呼ぶ（低い画面でも［全部見る］が出る回なので、部品がすべてそろう）。
 * @param {import('playwright').Page} page - ふりかえりを開いたページ
 */
const judgeSpaceHeight = async (page) => {
    const [space, shown] = await page.evaluate(() => {
        const el = document.querySelector('[data-testid="reflection-space"]');
        const slide = document.querySelector('[data-testid="reflection-slide"]').parentElement;
        const at = (root) => [root, ...root.querySelectorAll('figcaption, [data-expanded]')].map((e) => e.getBoundingClientRect().height);
        return [at(el), at(slide)];
    });
    const ok = space.length === shown.length && space.every((h, i) => Math.abs(h - shown[i]) < 0.1);
    if (!ok) failed++;
    const { width, height } = page.viewportSize();
    console.log(`${ok ? 'PASS' : 'FAIL'} ${width}x${height} the kept space is as high as the slide: ${space.join(' / ')} (shown ${shown.join(' / ')})`);
};

/**
 * 「◀ 課題の一覧」から Tab（と Shift+Tab）だけで、モーダルの中の押せるもの全部を通って一周するか（#4842）。
 * @param {import('playwright').Page} page - ふりかえりを開いたページ
 * @param {string} name - 出力に書く名前
 */
const judgeTab = async (page, name) => {
    const { width, height } = page.viewportSize();
    for (const key of ['Tab', 'Shift+Tab']) {
        await page.locator('[data-testid="reflection-back"]').focus();
        const wanted = await page.evaluate(() => {
            const modal = document.querySelector('[data-testid="classroom-modal"]');
            return [...modal.querySelectorAll('button, a[href], input, select, textarea')]
                .filter((el) => !el.disabled && el.checkVisibility({ visibilityProperty: true }))
                .map((el) => el.dataset.testid || el.textContent);
        });
        const focused = () => page.evaluate(() => document.activeElement.dataset.testid || document.activeElement.textContent);
        const start = await focused();
        const seen = [start];
        let looped = false;
        // 枠（スクロールする所）や見出しの［閉じる］にも止まるので、余分に押してよい
        for (let i = 0; i < wanted.length + 8 && !looped; i++) {
            await page.keyboard.press(key);
            const now = await focused();
            // 同じ所から動かない（送り先に移れない）
            if (now === seen[seen.length - 1]) break;
            looped = now === start;
            seen.push(now);
        }
        const missed = wanted.filter((id) => !seen.includes(id));
        const ok = looped && missed.length === 0 && wanted.includes('reflection-next');
        if (!ok) failed++;
        console.log(
            `${ok ? 'PASS' : 'FAIL'} ${width}x${height} ${key}: ${name} — ` +
                (ok ? `${seen.length - 1} stops and back` : `looped ${looped}, last "${seen[seen.length - 1]}", missed ${missed.join(', ')}`),
        );
    }
};

// headless の名前（HeadlessChrome）は react-modal に Safari と見なされるので、Chrome のほうも名前を渡す
const USER_AGENTS = {
    Chrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
    Safari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
};

const browser = await chromium.launch({ headless: HEADLESS });
/**
 * クラスの画面（おかえりなさい）を開く。
 * @param {object} viewport - 画面の大きさ
 * @param {object} data - my-class-submissions の応答
 * @param {string} [userAgent] - ブラウザの名前（省くと chromium のまま）
 * @returns {Promise<{ctx: object, page: object}>} 開いたページ
 */
const openClassroom = async (viewport, data, userAgent) => {
    const ctx = await browser.newContext({ viewport, ...(userAgent ? { userAgent } : {}) });
    const page = await ctx.newPage();
    await page.route('**/classrooms/lookup', (r) => r.fulfill({ json: {} }));
    await page.route('**/lesson-progress', (r) => r.fulfill({ json: { challenges: {}, current: null, updatedAt: null } }));
    await page.route('**/continuable-submissions', (r) => r.fulfill({ json: { previous: null, current: null } }));
    await page.route('**/classrooms/c1/assignment', (r) => r.fulfill({ json: { assignment: null } }));
    await page.route('**/classrooms/verify-session', (r) =>
        r.fulfill({ json: { valid: true, hasAssignment: false, submission: null, todayAssignmentId: 'c4' } }),
    );
    await page.route('**/classrooms/c1/class-assignments', (r) => r.fulfill({ json: CLASS_ASSIGNMENTS }));
    await page.route('**/classrooms/c1/my-class-submissions', (r) => r.fulfill({ json: data }));
    await page.addInitScript((s) => {
        if (window.sessionStorage.getItem('__seeded')) return;
        window.sessionStorage.setItem('__seeded', '1');
        window.localStorage.setItem('smalruby:classroom', JSON.stringify(s));
    }, session);
    await page.goto(`${BASE}/?no_beforeunload=1&locale=${LOCALE}`, { waitUntil: 'load' });
    // 名前だけ Safari の chromium では、Monaco のクリップボードの処理が、押すたびに Canceled を投げる。
    // dev server がそれをエラーの画面にして重ね、クリックをふさぐので、隠す（本番のビルドには無い）
    await page.addStyleTag({ content: '#webpack-dev-server-client-overlay { display: none; }' });
    const menu = page.locator('[data-testid="classroom-menu-button"]:visible, [data-testid="mobile-side-rail-menu"]:visible').first();
    await menu.waitFor({ state: 'visible', timeout: 30000 });
    if (await page.locator('[data-testid="classroom-menu-button"]').isVisible()) {
        await page.$eval('[data-testid="classroom-menu-button"]', (el) => el.click());
    } else {
        await page.locator('[data-testid="mobile-side-rail-menu"]').click();
        await page.locator('[data-testid="mobile-drawer-classroom"]').click();
    }
    await page.locator('[data-testid="classroom-modal"]').waitFor({ state: 'visible', timeout: 10000 });
    return { ctx, page };
};

/**
 * 課題の一覧から［▶ ふりかえり］を開く。
 * @param {object} viewport - 画面の大きさ
 * @param {object} data - my-class-submissions の応答
 * @param {string} [userAgent] - ブラウザの名前（省くと chromium のまま）
 * @returns {Promise<{ctx: object, page: object}>} 開いたページ
 */
const openReflection = async (viewport, data, userAgent) => {
    const { ctx, page } = await openClassroom(viewport, data, userAgent);
    await page.locator('[data-testid="classroom-open-class-assignments"]').first().click();
    await page.locator('[data-testid="class-assignments-reflection"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: resolve(SHOT_DIR, `classroom-reflection-${viewport.width}x${viewport.height}-list.png`) });
    await page.locator('[data-testid="class-assignments-reflection"]').click();
    await page.locator('[data-testid="reflection-stage-image"]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(500);
    return { ctx, page };
};

// ［はじめる］で今日の課題（c4）へ移った応答
const SWITCHED = {
    classroomId: 'c4', className: LONG_CLASS, classYear: 2026, assignmentName: 'まとめとふりかえり',
    seatNumber: 7, memberId: 'seat-07', sessionToken: 'stub4',
};
const byTestId = (page, id) => page.locator(`[data-testid="${id}"]`).first();
// 押したボタンが画面の中身と一緒に消える操作（#4847）。start の画面から button を押し、arrived が出るのを待つ
const LOST_BUTTONS = [
    {
        name: 'retry of the failed reflection', button: 'reflection-retry', arrived: 'reflection-next',
        start: async (page) => {
            let calls = 0;
            await page.route('**/classrooms/c1/my-class-submissions', (r) =>
                calls++ === 0 ? r.fulfill({ status: 400, json: { error: 'x' } }) : r.fulfill({ json: submissions() }),
            );
            await byTestId(page, 'classroom-open-class-assignments').click();
            await byTestId(page, 'class-assignments-reflection').click();
        },
        after: async (page) => {
            await page.keyboard.press('ArrowRight');
            await page.waitForTimeout(100);
            return (await byTestId(page, 'reflection-counter').textContent()).startsWith('2 /');
        },
    },
    {
        // 消えはしないが、最後の回に着くと押せなくなる
        name: 'next to the last lesson', button: 'reflection-next', arrived: 'reflection-next',
        start: async (page) => {
            await byTestId(page, 'classroom-open-class-assignments').click();
            await byTestId(page, 'class-assignments-reflection').click();
            await byTestId(page, 'reflection-thumb-4').click();
        },
        after: async (page) => {
            await page.keyboard.press('ArrowLeft');
            await page.waitForTimeout(100);
            return (await byTestId(page, 'reflection-counter').textContent()).startsWith('5 /');
        },
    },
    {
        name: 'reflection -> list', button: 'reflection-back', arrived: 'student-class-assignments',
        start: async (page) => {
            await byTestId(page, 'classroom-open-class-assignments').click();
            await byTestId(page, 'class-assignments-reflection').click();
        },
    },
    {
        name: 'welcome back -> list', button: 'classroom-open-class-assignments', arrived: 'class-assignments-reflection',
        start: async () => {},
    },
    {
        name: "start today's assignment", button: 'classroom-stream-today-start', arrived: 'classroom-phase-student-joined',
        start: async (page) => {
            await page.route('**/classrooms/c4/**', (r) => r.fulfill({ json: {} }));
            await page.route('**/classrooms/c4/class-assignments', (r) => r.fulfill({ json: CLASS_ASSIGNMENTS }));
            await page.route('**/classrooms/c1/switch', (r) => r.fulfill({ json: SWITCHED }));
        },
    },
];

/**
 * 押したボタンが消えたあとも、フォーカスがクラスの画面の中にあり、Esc で閉じるか（#4847）。
 * @param {object} viewport - 画面の大きさ
 * @param {object} move - LOST_BUTTONS の 1 つ
 * @param {'mouse'|'Enter'} by - 押し方
 */
const judgeFocusKept = async (viewport, move, by) => {
    const { ctx, page } = await openClassroom(viewport, submissions());
    await move.start(page);
    const button = byTestId(page, move.button);
    await button.waitFor({ timeout: 10000 });
    if (by === 'mouse') {
        await button.click();
    } else {
        await button.focus();
        await page.keyboard.press('Enter');
    }
    await byTestId(page, move.arrived).waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    const at = await page.evaluate(() => {
        const el = document.activeElement;
        return { inside: !!el.closest('.ReactModal__Content'), name: el.dataset.testid || el.tagName };
    });
    const works = move.after ? await move.after(page) : true;
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    const closed = (await page.locator('[data-testid="classroom-modal"]').count()) === 0;
    const ok = at.inside && works && closed;
    if (!ok) failed++;
    console.log(
        `${ok ? 'PASS' : 'FAIL'} ${viewport.width}x${viewport.height} focus kept (${by}): ${move.name} — ` +
            `focus ${at.name}${move.after ? `, arrow key ${works}` : ''}, Esc closed ${closed}`,
    );
    await ctx.close();
};

/**
 * 小さな画像のフォーカスの枠が、列の見える範囲で切れずに四辺とも見えるか（#4847）。
 * @param {object} viewport - 画面の大きさ
 * @param {string} name - 出力に書く名前
 * @param {object} data - my-class-submissions の応答
 */
const judgeThumbRing = async (viewport, name, data) => {
    const { ctx, page } = await openReflection(viewport, data);
    const count = await page.locator('[data-testid^="reflection-thumb-"]:is(button)').count();
    const cut = [];
    await byTestId(page, 'reflection-back').focus();
    // 端から端まで Tab で進み、見えている枠を 1 枚ずつ測る
    for (let i = 0, seen = 0; i < count + 12 && seen < count; i++) {
        await page.keyboard.press('Tab');
        await page.waitForTimeout(50);
        const m = await page.evaluate(() => {
            const el = document.activeElement;
            const n = /^reflection-thumb-(\d+)$/.exec(el.dataset.testid || '');
            if (!n) return null;
            const strip = document.querySelector('[data-testid="reflection-strip"]');
            const s = strip.getBoundingClientRect();
            const t = el.getBoundingClientRect();
            const css = getComputedStyle(el);
            const ring = css.outlineStyle === 'none' ? NaN : parseFloat(css.outlineWidth) + parseFloat(css.outlineOffset);
            return {
                index: Number(n[1]),
                room: [t.top - ring - s.top, s.left + strip.clientWidth - t.right - ring, s.top + strip.clientHeight - t.bottom - ring, t.left - ring - s.left],
            };
        });
        if (!m) continue;
        seen++;
        if (seen === Math.ceil(count / 2)) {
            await page.screenshot({ path: resolve(SHOT_DIR, `classroom-reflection-${viewport.width}x${viewport.height}-ring-${count}.png`) });
        }
        // 上・右・下・左の順。px の丸めの分（clientWidth は整数）は許す
        if (!m.room.every((x) => x >= -0.5)) cut.push(`${m.index} [${m.room.map((x) => x.toFixed(1)).join(', ')}]`);
        if (m.index === count - 1) break;
    }
    const last = await page.evaluate(() => document.activeElement.dataset.testid);
    // 列が長くても、「◀ 前へ」が縮んで縦に折り返さない（1 行の高さは 30px に満たない）
    const prevHeight = await byTestId(page, 'reflection-prev').evaluate((el) => el.getBoundingClientRect().height);
    const ok = cut.length === 0 && last === `reflection-thumb-${count - 1}` && prevHeight < 30;
    if (!ok) failed++;
    const places = await page.evaluate(() =>
        ['reflection-prev', 'reflection-strip', 'reflection-thumb-0', 'reflection-next'].map((id) => {
            const r = document.querySelector(`[data-testid="${id}"]`).getBoundingClientRect();
            return `${id} ${[r.left, r.top, r.width, r.height].map((x) => x.toFixed(1)).join('/')}`;
        }),
    );
    console.log(
        `${ok ? 'PASS' : 'FAIL'} ${viewport.width}x${viewport.height} focus ring of the small images: ${name} (${count}) — ` +
            `${cut.length ? `cut ${cut.join(' ')}` : 'not cut'}; ${places.join(', ')}`,
    );
    await ctx.close();
};
// 小さな画像の列が横にスクロールする長さの単元
const manySubmissions = (count = 25) => {
    const data = submissions();
    data.assignments = Array.from({ length: 5 }, (_, n) =>
        data.assignments.slice(0, 5).map((a) => ({ ...a, classroomId: `${a.classroomId}-${n}` })),
    )
        .flat()
        .slice(0, count);
    return data;
};
/**
 * 回を移ったとき、いまの回の小さな画像が全部見えるところまで列だけが動くか（#4859）。
 * 端から端まで進み、同じ道を戻る。
 * @param {object} viewport - 画面の大きさ
 * @param {number} count - 単元の回の数
 * @param {'button'|'key'} by - 移り方（［次へ ▶］［◀ 前へ］か、左右の矢印のキー）
 */
const judgeStripFollows = async (viewport, count, by) => {
    const { ctx, page } = await openReflection(viewport, manySubmissions(count));
    const measure = () =>
        page.evaluate(() => {
            const strip = document.querySelector('[data-testid="reflection-strip"]');
            const s = strip.getBoundingClientRect();
            const thumbs = [...strip.querySelectorAll('button')].map((el) => {
                const t = el.getBoundingClientRect();
                // px の丸めの分（clientWidth は整数）は許す
                return t.left >= s.left - 0.5 && t.right <= s.left + strip.clientWidth + 0.5;
            });
            // 列の祖先（モーダルの本文・ページまで）の縦の位置
            const tops = [];
            for (let el = strip; el; el = el.parentElement) tops.push(el.scrollTop);
            return {
                index: [...strip.querySelectorAll('button')].findIndex((el) => el.getAttribute('aria-current') === 'true'),
                seen: thumbs,
                left: strip.scrollLeft,
                scrolls: strip.scrollWidth > strip.clientWidth,
                tops: tops.join('/'),
            };
        });
    const hidden = [];
    const needless = [];
    let before = await measure();
    const { tops, scrolls } = before;
    let still = true;
    const steps = [...Array.from({ length: count - 1 }, (_, i) => i + 1), ...Array.from({ length: count - 1 }, (_, i) => count - 2 - i)];
    for (const [n, index] of steps.entries()) {
        const forward = n < count - 1;
        if (by === 'key') await page.keyboard.press(forward ? 'ArrowRight' : 'ArrowLeft');
        else await byTestId(page, forward ? 'reflection-next' : 'reflection-prev').click();
        await page.waitForTimeout(50);
        const now = await measure();
        if (now.index !== index || !now.seen[index]) hidden.push(index);
        // 移る前から見えていたのに動いた（フォーカスの枠の分の 4px までは許す）
        if (before.seen[index] && Math.abs(now.left - before.left) > 4) needless.push(index);
        if (now.tops !== tops) still = false;
        if (n === count - 2) {
            await page.screenshot({ path: resolve(SHOT_DIR, `classroom-reflection-${viewport.width}x${viewport.height}-strip-${count}.png`) });
        }
        before = now;
    }
    // 844x390 では 14 回からスクロールするので、12 回でスクロールしないのは正しい
    const ok = (scrolls || count < 14) && hidden.length === 0 && needless.length === 0 && still;
    if (!ok) failed++;
    console.log(
        `${ok ? 'PASS' : 'FAIL'} ${viewport.width}x${viewport.height} the strip follows the lesson (${count}, ${by}) — ` +
            `strip scrolls ${scrolls}, hidden [${hidden.join(' ')}], moved needlessly [${needless.join(' ')}], vertical still ${still}`,
    );
    await ctx.close();
};
const judgeStrip = async (viewport) => {
    for (const count of [12, 25]) {
        // 別々のページなので、ボタンとキーを同時に見る
        await Promise.all(['button', 'key'].map((by) => judgeStripFollows(viewport, count, by)));
    }
};
const judgeFocus = async (viewport) => {
    for (const move of LOST_BUTTONS) {
        // 別々のページなので、マウスと Enter を同時に見る
        await Promise.all(['mouse', 'Enter'].map((by) => judgeFocusKept(viewport, move, by)));
    }
    await judgeThumbRing(viewport, 'mixed lessons', submissions());
    await judgeThumbRing(viewport, 'many lessons', manySubmissions());
};

if (FOCUS_ONLY || STRIP_ONLY) {
    // フォーカスと列だけなら画像の中身は問わないので、提出して書き出す手間を省く
    for (const name of ['five', 'one', 'long']) programs[name] = stage('#4c97ff', name);
} else {
    await captureProgramImages(browser);
}
for (const viewport of VIEWPORTS) {
    if (!STRIP_ONLY) await judgeFocus(viewport);
    if (!FOCUS_ONLY) await judgeStrip(viewport);
    if (FOCUS_ONLY || STRIP_ONLY) continue;
    const { ctx, page } = await openReflection(viewport, submissions());
    await judge(page, 'returned (stage + program + long comment)', 'returned', '0387-student-reflection.png', 'めあて: 命令を上から順に');
    await judgeProgram(page, '5 blocks', null);
    await judgeSpaceHeight(page);
    // 低い画面では、たたんだコメントを［全部見る］で開いても、画面の高さは変わらない（全文は画像の上に重ねる）
    // 長いコメントは低い画面（高さ 480px 以下）でたたんだ 1 行からはみ出すので、［全部見る］が出るはず（#4273）。
    // 出ないときは、はみ出しの判定が壊れているので落とす（下の開いたときの確認も飛ばさない）。
    const toggle = page.locator('[data-testid="reflection-comment-toggle"]');
    const toggleShown = await toggle.isVisible();
    if (viewport.height <= 480 && !toggleShown) {
        failed++;
        console.log(`FAIL ${viewport.width}x${viewport.height} the long comment has no "Show all" toggle`);
    }
    if (toggleShown) {
        await toggle.click();
        await page.waitForTimeout(200);
        await judge(page, 'returned (comment opened)', 'returned-comment-open', null, 'めあて: 命令を上から順に');
        // 開いたまま同じ場所を押し続けても移れる（全文の重なりが［次へ］をふさがない・#4820）
        if (!(await judgeSamePlace(page, 'comment opened'))) {
            await ctx.close();
            continue;
        }
    }
    await page.locator('[data-testid="reflection-sprite-1"]').click();
    await page.waitForTimeout(200);
    await judge(page, 'returned (second sprite)', 'returned-sprite', null, 'めあて: 命令を上から順に');
    await judgeProgram(page, '1 block (second sprite)', false);
    await page.locator('[data-testid="reflection-next"]').click();
    await page.waitForTimeout(300);
    await judge(page, 'submitted (old submission without sprite names)', 'submitted', null, 'ずっと動くねこを作ろう');
    await judgeProgram(page, '20 blocks', true);
    await page.locator('[data-testid="reflection-next"]').click();
    await page.waitForTimeout(300);
    await judge(page, 'not submitted', 'not-submitted', '0388-student-reflection-not-submitted.png', null);
    await page.locator('[data-testid="reflection-next"]').click();
    await page.waitForTimeout(300);
    await judge(page, 'returned (short comment, no description)', 'returned-short', null, null);
    await page.locator('[data-testid="reflection-thumb-0"]').click();
    await page.waitForTimeout(200);
    await judgeArrowKeys(page, 'reflection-sprite-1');
    if (toggleShown) await judgeArrowKeys(page, 'reflection-comment-toggle');
    await judgeSamePlace(page, 'mixed lessons');
    await ctx.close();

    const plain = await openReflection(viewport, submissionsWithoutComments());
    await judgeNoBlank(plain.page);
    await judgeSamePlace(plain.page, 'no comments');
    await plain.ctx.close();

    for (const [browserName, userAgent] of Object.entries(USER_AGENTS)) {
        for (const [unit, data] of [
            ['2 sprites + long comment', submissions()],
            ['no comments', submissionsWithoutComments()],
        ]) {
            const opened = await openReflection(viewport, data, userAgent);
            await judgeTab(opened.page, `${browserName}, ${unit}`);
            // 途中の回（［◀ 前へ］も押せる・提出の画像がスクロールする）
            await opened.page.locator('[data-testid="reflection-next"]').click();
            await opened.page.waitForTimeout(300);
            await judgeTab(opened.page, `${browserName}, ${unit}, second lesson`);
            await opened.ctx.close();
        }
    }
}
await browser.close();
process.exit(failed ? 1 : 0);
