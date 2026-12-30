// 作品の名前（EPIC #5545 の A1〜A4・A7・A9〜A11）を、stg の API で通しで確かめる。人間のログインは要らない。1 分ほど。
//   BASE=https://preview.smalruby.app/<slug>/ node verify-classroom-work-name-e2e.mjs
//   name    前の週に書いた名前を引きつぐ → 出す → 読み込み直して開く → 新しく作る → ファイルを開く →
//           ふりかえりから出す → 先生が課題名を直す → 「みんなの作品」に名前が無い
//   shared  共用のパソコン: 提出の途中で席を失って同じ席に戻る → 番号を選び直す → クラスから出て次の生徒
// 前提: .env に DEV_BYPASS_TOKEN（ログに出さない）。画面の収まりは verify-classroom-menu-submit.mjs（PART=flow）。
import { api, askAsStudent, BASE, browser, decideDaysAgo, runScenes, tid, WAIT } from './classroom-lesson-kit.mjs';

const WRITTEN = 'だまされたくない人のためのチャット';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const openStudent = async (t, classroomId) => {
    const { joinCode } = await api('GET', `/classrooms/${classroomId}`);
    const context = await browser.newContext({ viewport: { width: 1300, height: 600 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
    t.context.once('close', () => context.close().catch(() => {}));
    await context.addInitScript(() => window.localStorage.setItem('smalruby:classHours', 'sun-sat 00:00-24:00'));
    const page = await context.newPage();
    page.setDefaultTimeout(WAIT);
    page.on('dialog', (dialog) => dialog.accept().catch(() => {})); // 作りかけの作品を置きかえる確認
    const at = (id) => page.locator(tid(id));
    const s = {
        page,
        at,
        click: (id) => at(id).first().click(),
        see: (id) => at(id).first().waitFor(),
        gone: (id) => at(id).first().waitFor({ state: 'detached' }),
        goto: async (code = joinCode) => {
            await page.goto(`${BASE}?no_beforeunload=1&locale=ja${code ? `&classcode=${code}` : ''}`, { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => window.smalruby && window.smalruby.vm && window.smalruby.vm.editingTarget);
        },
        join: async (seat) => {
            await s.click(`classroom-seat-${seat}`);
            await s.click('classroom-confirm-seat');
            await s.see('classroom-start-main');
        },
        start: async () => {
            await s.gone('classroom-start-wait');
            await s.click('classroom-start-main');
            await s.gone('classroom-modal');
            await sleep(500);
        },
        make: async () => {
            await page.evaluate(() => {
                window.dispatchEvent(new Event('pointerdown'));
                const { vm } = window.smalruby;
                const id = `made${Object.keys(vm.editingTarget.blocks._blocks).length}`;
                vm.editingTarget.blocks.createBlock({ id, opcode: 'motion_ifonedgebounce', inputs: {}, fields: {}, next: null, parent: null, shadow: false, topLevel: true, x: 40, y: 40 });
                vm.emitWorkspaceUpdate();
                vm.runtime.emitProjectChanged();
            });
            await sleep(400);
        },
        confirm: async () => {
            await s.click('classroom-menu-submit');
            await s.see('classroom-submit-work-name');
        },
        name: () => at('classroom-submit-work-name').inputValue(),
        title: () => page.locator('[class*="project-title-input_title-field"]').first().inputValue(),
        send: async () => {
            await s.click('classroom-submit-confirm');
            await s.click('classroom-submit-done-continue');
            await s.gone('classroom-modal');
        },
        cancel: async () => {
            await s.click('classroom-submit-cancel');
            await s.gone('classroom-modal');
        },
        reflect: async () => {
            await s.click('classroom-menu-button');
            await s.click('classroom-open-class-assignments');
            await s.click('class-assignments-reflection');
            await s.see('reflection-slide');
        },
        close: async () => {
            await page.locator('[class*="modal_header-item-close"] [role="button"]').click();
            await s.gone('classroom-modal');
        },
    };
    return s;
};
const latest = async (classroomId, seat = 7) => {
    const { submissions } = await api('GET', `/classrooms/${classroomId}/submissions`);
    const found = submissions.find((x) => x.memberId === `seat-${String(seat).padStart(2, '0')}`) || {};
    return `${found.projectName}/${found.projectNameWritten}`;
};
const fileMenu = async (page, text) => {
    await page.locator('[class*="menu-bar_file-group"]').getByText('ファイル', { exact: true }).click();
    await page.getByText(text, { exact: true }).click();
};

const SCENES = {
    name: async (t) => {
        const [c1, c2] = t.ids;
        const is = (what, actual, expected) => t.check(what, actual === expected, actual);
        await api('POST', `/classrooms/${c1}/today-lesson`);
        const first = await openStudent(t, c1);
        await first.goto();
        await first.join(7);
        await first.start();
        await first.make();
        await first.confirm();
        is('A1 はじめは課題名が入っている', await first.name(), '第1時');
        await first.at('classroom-submit-work-name').fill(WRITTEN);
        await first.cancel();
        is('A1 ［やめる］のあと、上の帯にも入っている', await first.title(), WRITTEN);
        await first.confirm();
        is('A1 ［やめる］でも残る', await first.name(), WRITTEN);
        await first.send();
        is('A1 書いた名前が届く', await latest(c1), `${WRITTEN}/true`);
        await first.page.context().close();
        await decideDaysAgo(c1, 7);
        await api('POST', `/classrooms/${c2}/today-lesson`);

        const s = await openStudent(t, c2);
        await s.goto();
        await s.join(7);
        is('A3 参加した直後は課題名', await s.title(), '第2時');
        await s.start();
        await s.confirm();
        is('A3 前の時間に書いた名前を引きつぐ（別の端末）', await s.name(), WRITTEN);
        await s.at('classroom-submit-work-name').fill('お年寄りのためのチャット');
        await s.send();

        await s.goto(null);
        await s.click('classroom-menu-button').catch(() => {});
        await s.click('classroom-status-continue-current');
        await s.gone('classroom-modal');
        await sleep(500);
        await s.confirm();
        is('A2 読み込み直して、出した作品を開く', await s.name(), 'お年寄りのためのチャット');
        await s.cancel();

        await fileMenu(s.page, '新規');
        await sleep(2500);
        await s.confirm();
        is('A2 ［新規］のあとは課題名', await s.name(), '第2時');
        await s.cancel();

        await s.make();
        const sb3 = Buffer.from(await s.page.evaluate(async () => {
            const bytes = new Uint8Array(await new Response(await window.smalruby.vm.saveProjectSb3()).arrayBuffer());
            return btoa(bytes.reduce((text, b) => text + String.fromCharCode(b), ''));
        }), 'base64');
        const [chooser] = await Promise.all([
            s.page.waitForEvent('filechooser'),
            fileMenu(s.page, 'コンピューターから読み込む'),
        ]);
        await chooser.setFiles({ name: 'chat-v2.sb3', mimeType: 'application/octet-stream', buffer: sb3 });
        await sleep(3000);
        is('A4 上の帯は、開いたファイルの名前のまま', await s.title(), 'chat-v2');
        await s.confirm();
        is('A4 開いたファイルの名前は使わない', await s.name(), '第2時');
        await s.cancel();
        await s.make();
        await s.reflect();
        await s.click('reflection-submit');
        const replace = s.at('reflection-replace-confirm');
        if (await replace.count()) await replace.getByText('もう一度提出する').click();
        await s.page.waitForFunction((x) => !document.querySelector(`${x}:disabled`) && document.querySelector('[data-kind="submitted"]'), tid('reflection-submit'));
        is('A10 ふりかえりから出しても課題名', await latest(c2), '第2時/false');

        await api('PATCH', `/classrooms/${c2}`, { assignmentName: '第2時（直した）' });
        await s.close();
        await s.reflect();
        await s.page.waitForTimeout(1500);
        is('A7 先生が課題名を直しても、書いていない提出の古い課題名は出ない',
            `${await s.at('reflection-name').innerText()}/${await s.at('reflection-work-name').count()}`, '第2時（直した）/0');
        await s.click(`reflection-thumb-${c1}`);
        await s.see('reflection-work-name');
        is('A7 書いた名前は出る', await s.at('reflection-work-name').innerText(), `作品の名前: ${WRITTEN}`);
        await t.shotOf(s.page, 'reflection.png');

        await api('PUT', `/classrooms/${c1}/assignment`, { pages: [], peerView: 'always' });
        const { joinCode } = await api('GET', `/classrooms/${c1}`);
        const { sessionToken } = await askAsStudent('POST', '/classrooms/join', { joinCode, seatNumber: 8 });
        const peers = await askAsStudent('GET', `/classrooms/${c1}/peer-submissions`, null, sessionToken);
        t.check('A9 「みんなの作品」の応答に、名前も印も無い', peers.submissions.length === 1 && !/projectName|だまされ/.test(JSON.stringify(peers)), peers.submissions.length);
    },
    shared: async (t) => {
        const [, c2] = t.ids;
        const is = (what, actual, expected) => t.check(what, actual === expected, actual);
        const s = await openStudent(t, c2);
        await s.goto();
        await s.join(7);
        await s.start();
        await s.make();
        await s.confirm();
        await s.at('classroom-submit-work-name').fill(WRITTEN);
        await api('DELETE', `/classrooms/${c2}/members/seat-07`);
        await s.click('classroom-submit-confirm');
        await s.see('classroom-seat-7');
        await s.join(7);
        await s.start();
        await s.confirm();
        is('A11 提出の途中で席を失っても、同じ席に戻れば残る', await s.name(), WRITTEN);
        await s.cancel();

        const openClass = async () => {
            await s.click('classroom-menu-button');
            await s.see('classroom-leave');
        };
        await openClass();
        await s.click('classroom-status-wrong-seat');
        await s.join(9);
        is('A11 番号を選び直したら、上の帯も課題名', await s.title(), '第2時');
        await s.start();
        await s.confirm();
        is('A11 番号を選び直したら課題名', await s.name(), '第2時');
        await s.at('classroom-submit-work-name').fill(WRITTEN);
        await s.cancel();
        await openClass();
        await s.click('classroom-leave');
        await s.click('classroom-leave-confirm');
        const { joinCode } = await api('GET', `/classrooms/${c2}`);
        await s.at('classroom-join-code-input').fill(joinCode);
        await s.at('classroom-join-code-input').press('Enter');
        await s.join(9);
        await s.start();
        await s.confirm();
        is('A11 クラスから出たら、同じ席の次の生徒にも出ない', await s.name(), '第2時');
    },
};

const rounds = [
    { name: '第1時', topic: '双方向', days: -7 },
    { name: '第2時', topic: '双方向', days: 0 },
];
await runScenes(SCENES, { name: { rounds }, shared: { rounds } });
