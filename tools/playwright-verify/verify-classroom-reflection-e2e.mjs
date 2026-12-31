// 生徒の振り返りと先生の返却（EPIC #5514・docs/classroom/stories/reflection.md）を、stg の API で通しで確かめる。
// 先生と生徒の 2 つのブラウザ（別々のコンテキスト）を同時に動かす。生徒の操作はタップだけ。人間のログインは要らない。
//   BASE=https://preview.smalruby.app/<slug>/ node verify-classroom-reflection-e2e.mjs   # 5 分ほど
//   ONLY=overlap node verify-classroom-reflection-e2e.mjs                                # 名前が合う場面だけ
//   DOCS_SHOTS=1 …                                                                       # + docs/classroom/screenshots
// 場面:
//   lesson   授業の終わり（S1）: 参加 → 今日の回 → 出す（要求が届かない・届いたのに返事が来ない）→ 先生に届く → 出し直す
//   stays    回を移らずに出すあいだに、先生が今日の課題を替える・アーカイブする（S1）
//   unit     単元のまとめ（S2・S3）: 並び・札・先生がその場で返す・もう一度出す回・出していない回を取り戻す
//   overlap  返却と出し直しが重なる（S3）: 先生の画面が古い・返したあとの直し・送っている途中・まとめて返却
//   devices  2 つのタブ・別の端末・共用のパソコン・席を空けられた
//   nextday  きのうから開いたままのページ（P1）
//   halfyear 20 回分を順に見る速さと、1300×600 でタップだけで通すこと（T62）
// 「返却はまだ」と P1 は、ブラウザの時計を 1 日進めて作る。提出・返却・画像は本物の stg を通る。
// 前提: .env に DEV_BYPASS_TOKEN（ログに出さない）。1 つずつの細かい場面（API はスタブ）は verify-classroom-reflection.mjs。
import { api, askAsStudent, BASE, browser, DAY, runScenes, tid, WAIT } from './classroom-lesson-kit.mjs';

const VIEWPORT = { width: 1300, height: 600 };
const UNIT = '双方向性のあるコンテンツ';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const seatId = (n) => `seat-${String(n).padStart(2, '0')}`;

// ---- 先生の側（API） ----
/** その課題の、席の提出（送り終わったものだけ）。 */
const submissionsOf = async (classroomId, seat = 7) => {
    const { submissions } = await api('GET', `/classrooms/${classroomId}/submissions`);
    return submissions.filter((s) => s.memberId === seatId(seat));
};
const giveBack = async (classroomId, { comment = '', again = false, seat = 7 } = {}) => {
    const [found] = await submissionsOf(classroomId, seat);
    await api('PATCH', `/classrooms/${classroomId}/submissions/${found.submissionId}`, {
        status: 'returned', teacherComment: comment, resubmitRequested: again,
    });
};

// ---- 生徒の側（API。前の授業の提出をまとめて作る） ----
/** 席に着き、課題を移りながら出す。`files` は本物の提出から取ったもの（filesOf）。 */
const seedStudent = async (classroomId, seat) => {
    const { joinCode, groupId } = await api('GET', `/classrooms/${classroomId}`);
    let session = await askAsStudent('POST', '/classrooms/join', { joinCode, seatNumber: seat });
    const tokens = { [classroomId]: session.sessionToken };
    const at = async (id) => {
        if (session.classroomId === id) return;
        session = await askAsStudent('POST', `/classrooms/${session.classroomId}/switch`, { toClassroomId: id }, session.sessionToken);
        tokens[id] = session.sessionToken;
    };
    const submit = async (id, files) => {
        if (!tokens[id]) await at(id);
        const token = tokens[id];
        const made = await askAsStudent('POST', `/classrooms/${id}/submissions`, {
            projectName: '通しの確認', screenshotCount: files.screenshots.length, screenshotLabels: files.labels, confirm: true,
        }, token);
        const put = async (url, body, type) => {
            const response = await fetch(url, { method: 'PUT', body, headers: { 'Content-Type': type } });
            if (!response.ok) throw new Error(`upload ${response.status}`);
        };
        await Promise.all([
            put(made.uploadUrl, files.sb3, 'application/octet-stream'),
            put(made.thumbnailUploadUrl, files.thumbnail, 'image/png'),
            ...files.screenshots.map((image, i) => put(made.screenshotUploadUrls[i], image, 'image/png')),
        ]);
        await askAsStudent('POST', `/classrooms/${id}/submissions/${made.submissionId}/complete`, null, token);
    };
    return {
        at,
        submit,
        /** いくつもの課題に出す。移るのは 1 つずつ、送るのは 5 つずつ並べる。 */
        submitAll: async (ids, files) => {
            for (const id of ids) await at(id);
            for (let i = 0; i < ids.length; i += 5) await Promise.all(ids.slice(i, i + 5).map((id) => submit(id, files)));
        },
        /** ブラウザの localStorage に入れる参加の記録。 */
        session: () => ({ ...session, groupId, role: 'student', joinedAt: new Date().toISOString() }),
    };
};
/** 画面から出した本物の提出の中身。 */
const filesOf = async (classroomId, seat = 7) => {
    const [found] = await submissionsOf(classroomId, seat);
    const get = async (url) => Buffer.from(await (await fetch(url)).arrayBuffer());
    return {
        sb3: await get(found.projectUrl),
        thumbnail: await get(found.thumbnailUrl),
        screenshots: await Promise.all(found.screenshotUrls.map(get)),
        labels: ['スプライト1'],
    };
};

// ---- 生徒の側（画面） ----
/** 生徒の端末 1 台。`session` があれば参加した状態、無ければ `code` の参加のアドレスで開く。 */
const openStudent = async (t, { session = null, code = null, days = 0, context = null } = {}) => {
    const device = context || (await browser.newContext({ viewport: VIEWPORT, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', hasTouch: true }));
    if (!context) {
        t.context.once('close', () => device.close().catch(() => {}));
        await device.addInitScript((saved) => {
            if (window.localStorage.getItem('seeded')) return;
            window.localStorage.setItem('seeded', '1');
            window.localStorage.setItem('smalruby:classHours', 'sun-sat 00:00-24:00');
            if (saved) window.localStorage.setItem('smalruby:classroom', JSON.stringify(saved));
        }, session);
    }
    const page = await device.newPage();
    page.setDefaultTimeout(WAIT);
    if (days) await page.clock.setFixedTime(new Date(Date.now() + days * DAY));
    const at = (id) => page.locator(tid(id));
    const on = {
        page,
        context: device,
        at,
        tap: (id) => at(id).first().tap(),
        see: (id) => at(id).first().waitFor(),
        gone: (id) => at(id).first().waitFor({ state: 'detached' }),
        has: async (id) => (await at(id).count()) > 0,
        text: async (id) => ((await at(id).count()) ? (await at(id).first().innerText()).replace(/\s+/g, ' ') : ''),
        shot: (file) => t.shotOf(page, file),
        open: async () => {
            // 参加したまま開くと「おかえりなさい」が自動で出ることがある。出るかどうかが決まるまで待ってから閉じる。
            const joined = !code && page.waitForResponse(/continuable-submissions$/).then(() => sleep(1500), () => {});
            await page.goto(`${BASE}?no_beforeunload=1&locale=ja${code ? `&classcode=${code}` : ''}`, { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => window.smalruby && window.smalruby.vm && window.smalruby.vm.editingTarget);
            await joined;
            if (joined && (await on.has('classroom-modal'))) await on.close();
        },
        join: async (seat) => {
            await on.tap(`classroom-seat-${seat}`);
            await on.tap('classroom-confirm-seat');
            await on.see('classroom-start-main');
        },
        start: async () => {
            await on.gone('classroom-start-wait');
            await on.tap('classroom-start-main');
            await on.gone('classroom-modal');
        },
        close: async () => {
            await page.locator('[class*="modal_header-item-close"] [role="button"]').tap();
            await on.gone('classroom-modal');
        },
        /** ブロックを足す（生徒の変更として数えられるように、先に画面を押したことにする）。 */
        make: async (count = 1) => {
            await sleep(300);
            await page.evaluate((n) => {
                window.dispatchEvent(new Event('pointerdown'));
                const { vm } = window.smalruby;
                const { blocks } = vm.editingTarget;
                const made = Object.keys(blocks._blocks).length;
                for (let i = made; i < made + n; i++) {
                    blocks.createBlock({ id: `made${i}`, opcode: 'motion_ifonedgebounce', inputs: {}, fields: {}, next: null, parent: null, shadow: false, topLevel: true, x: 40, y: 40 + i * 90 });
                }
                vm.emitWorkspaceUpdate();
                vm.runtime.emitProjectChanged();
            }, count);
            await sleep(400);
        },
        blocks: () => page.evaluate(() => window.smalruby.vm.runtime.targets.reduce((n, x) => n + Object.keys(x.blocks._blocks).length, 0)),
        list: async () => {
            await on.tap('classroom-menu-button');
            await on.tap('classroom-open-class-assignments');
            await on.see('class-assignments-reflection');
        },
        reflect: async () => {
            await on.list();
            await on.tap('class-assignments-reflection');
            await on.see('reflection-slide');
        },
        go: async (id) => {
            await on.tap(`reflection-thumb-${id}`);
            await page.locator(`${tid(`reflection-thumb-${id}`)}[aria-current="true"]`).waitFor();
        },
        name: () => on.text('reflection-name'),
        chips: async () => (await at('reflection-chip').allInnerTexts()).join('+'),
        action: async () => ((await on.has('reflection-action')) ? at('reflection-action').getAttribute('data-kind') : null),
        /** 札が `text` になるまで待つ（回を移ったあとの読み直しは、画面が出たあとに届く）。 */
        chipsAre: (text) =>
            page.waitForFunction(
                ([selector, wanted]) => [...document.querySelectorAll(selector)].map((el) => el.innerText).join('+') === wanted,
                [tid('reflection-chip'), text], { timeout: 15000 },
            ).then(() => true, () => false),
        submitHere: async () => {
            await on.tap('reflection-submit');
            await page.waitForFunction((s) => !document.querySelector(`${s}:disabled`), tid('reflection-submit'));
        },
        submitFromMenu: async () => {
            await on.tap('classroom-menu-submit');
            await on.tap('classroom-submit-confirm');
        },
        /** 提出の最後の要求を切る。`lost` は、サーバーに届けてから返事だけを捨てる。 */
        cut: async (kind) => {
            await page.unroute(/\/complete$/).catch(() => {});
            if (!kind) return;
            await page.route(/\/complete$/, async (route) => {
                if (kind === 'lost' && route.request().method() === 'POST') await route.fetch();
                await route.abort();
            });
        },
    };
    (t.students ||= []).push(on);
    await on.open();
    return on;
};

// ---- 先生の側（画面） ----
/** 課題のメンバーのタブで、席の詳細を開く。 */
const openSeat = async (on, classroomId, seat = 7) => {
    await on.click('classroom-board-tab-classwork');
    await on.click(`classroom-board-row-toggle-${classroomId}`);
    await on.click(`classroom-board-open-${classroomId}`);
    await on.click('classroom-tab-members');
    await on.click(`classroom-member-${seatId(seat)}`);
    await on.see('classroom-member-detail-comment');
};
const teacherSeat = (on) => {
    const at = (id) => on.page.locator(tid(`classroom-member-detail-${id}`));
    return {
        at,
        write: (text) => at('comment').fill(text),
        draft: () => at('comment').inputValue(),
        again: () => at('return-resubmit').check(),
        isSeen: () => at('return-seen').isChecked(),
        canReturn: () => at('return').isEnabled(),
        /** 押して、サーバーの答えが届くまで待つ。答えの番号を返す。 */
        giveBack: async () => {
            const [response] = await Promise.all([
                on.page.waitForResponse((r) => r.request().method() === 'PATCH' && /\/submissions\/[^/]+$/.test(r.url())),
                at('return').click(),
            ]);
            await sleep(500);
            return response.status();
        },
    };
};

const SCENES = {
    lesson: async (t) => {
        const [c1, c2, c3] = t.ids;
        await api('POST', `/classrooms/${c3}/today-lesson`);
        const { joinCode } = await api('GET', `/classrooms/${c3}`);
        const s = await openStudent(t, { code: joinCode });
        await s.join(7);
        await s.start();
        await s.reflect();
        t.check('R1 T01 今日の課題の回が最初に出る', (await s.name()) === '第3時');
        t.check('R4 T07 先の課題は出ず、授業をした 3 回だけ', (await s.text('reflection-counter')) === '3 / 3' && (await s.at('reflection-next').isDisabled()), await s.text('reflection-counter'));
        t.check('R2 O2a 空の作品では、出すボタンが無い', (await s.text('reflection-no-submission')).includes('まだ作っていません') && !(await s.has('reflection-submit')));
        await s.close();
        await s.make(3);
        await s.reflect();
        await s.see('reflection-program-image');
        t.check('R2 T01 いまの作品と［ここまでを提出する］が出る', (await s.action()) === 'submit' && (await s.has('reflection-stage-image')));
        await s.shot('lesson-submit.png');

        await s.cut('unreached');
        await s.submitHere();
        t.check('T10 T14 要求が届かなければ、理由が出て、作品もボタンも残る', (await s.has('reflection-error')) && (await s.action()) === 'submit' && (await s.blocks()) === 3, `${await s.action()} ${await s.blocks()}`);
        t.check('T10 T14 送り終わらなかった提出は、先生に出ない', (await submissionsOf(c3)).length === 0);
        await s.cut('lost');
        await s.submitHere();
        t.check('T13 X5 届いたのに返事が来なければ、提出済みになり「変えています」と言わない', (await s.chipsAre('提出済み')) && (await s.action()) === null, `${await s.chips()} ${await s.action()}`);
        await s.cut(null);
        const [first, ...rest] = await submissionsOf(c3);
        t.check('T13 先生の側の提出は 1 つ', !!first && rest.length === 0);
        await openSeat(t, c3);
        const seat = teacherSeat(t);
        await seat.at('submitted').waitFor();
        t.check('R3 T08 いま開いている課題の提出として、先生の画面に出る', await seat.canReturn());
        await t.shot('lesson-teacher.png');
        t.check('R3 T08 ほかの課題の提出は増えない', (await submissionsOf(c1)).length + (await submissionsOf(c2)).length === 0);

        await s.close();
        await s.make();
        await s.reflect();
        t.check('R13 O3a 出したあとに変えると［もう一度提出する］', (await s.action()) === 'resubmit', await s.action());
        // T11: 出し直しが途中で切れても、前の提出のまま
        await s.cut('unreached');
        await s.submitHere();
        t.check('T11 出し直しが届かなければ、先生にも生徒にも前の提出が残る', (await submissionsOf(c3))[0].submissionId === first.submissionId && (await s.chips()) === '提出済み' && (await s.action()) === 'resubmit');
        await s.cut(null);
        await s.submitHere();
        const second = await submissionsOf(c3);
        t.check('R13 T53 出し直すと、新しいほうの 1 つだけになる', second.length === 1 && second[0].submissionId !== first.submissionId && (await s.action()) === null);

        // 授業中に、先生が今日の課題を替える（生徒の画面は読み直さない）
        await api('POST', `/classrooms/${c2}/today-lesson`);
        await s.tap('reflection-back');
        await s.tap('class-assignments-reflection');
        await s.see('reflection-slide');
        t.check('R1 T06 開き直すと、いま先生が決めている回が最初に出る', (await s.name()) === '第2時', await s.name());
        t.check('O1a 開いていない今日の回には、いまの作品を出さず［この課題に取り組む］だけ', (await s.has('reflection-work')) && !(await s.has('reflection-submit')), await s.text('reflection-slide'));
        await s.shot('lesson-other-today.png');
    },

    stays: async (t) => {
        const [, c2, c3] = t.ids;
        const setToday = (id) => api('POST', `/classrooms/${id}/today-lesson`);
        await setToday(c2);
        const { joinCode } = await api('GET', `/classrooms/${c2}`);
        const s = await openStudent(t, { code: joinCode });
        /** 出して、そのあとの読み直しが届くまで待つ。 */
        const submitAndRead = async () => {
            const read = s.page.waitForResponse(/my-class-submissions/);
            await s.tap('reflection-submit');
            await read;
            await sleep(500);
        };
        const reopen = async () => {
            await s.tap('reflection-back');
            await s.tap('class-assignments-reflection');
            await s.see('reflection-slide');
        };
        await s.join(7);
        await s.start();
        await s.make(3);
        await s.reflect();
        t.check('R1 今日の回（第2時）が最初に出る', (await s.name()) === '第2時', await s.name());

        await setToday(c3);
        await s.cut('unreached');
        await submitAndRead();
        t.check('R18 今日の課題が替わり、提出が届かなくても、同じ回のまま理由とボタンが出る', (await s.name()) === '第2時' && (await s.has('reflection-error')) && (await s.action()) === 'submit', `${await s.name()} ${await s.action()}`);
        await s.shot('stays-failed.png');
        await s.cut(null);
        await reopen();
        t.check('T06 開き直すと、いまの今日の回（第3時）が最初に出る', (await s.name()) === '第3時', await s.name());

        await setToday(c2);
        await reopen();
        await setToday(c3);
        await submitAndRead();
        t.check('R18 今日の課題が替わっても、出した回のまま「提出済み」になる', (await s.name()) === '第2時' && (await s.chips()) === '提出済み' && (await submissionsOf(c2)).length === 1, `${await s.name()} ${await s.chips()}`);
        await s.shot('stays-submitted.png');
        await s.tap('reflection-start');
        t.check('H18b ［はじめから見る］は、最初に出た回の単元の第 1 時', (await s.name()) === '第1時', await s.name());

        await setToday(c2);
        await s.close();
        await s.make();
        await s.reflect();
        await api('PATCH', `/classrooms/${c2}`, { status: 'archived' });
        t.google.created.classrooms.delete(c2);
        await submitAndRead();
        t.check('R18 出す直前にアーカイブされたら、その回のまま「いまは提出できません」', (await s.name()) === '第2時' && (await s.has('reflection-closed')) && !(await s.has('reflection-submit')), `${await s.name()} ${await s.text('reflection-error')}`);
        await s.shot('stays-archived.png');
    },

    unit: async (t) => {
        const id = Object.fromEntries(ROUNDS.unit.map((r, i) => [r.name, t.ids[i]]));
        const LESSON = { courseId: 'chat-wo-tsukurou', challengeIds: ['chat-l1-sequence'], completion: { type: 'all' } };
        await api('PUT', `/classrooms/${id['レッスンの回']}/assignment`, { lesson: { ...LESSON, submitWork: false } });
        await api('POST', `/classrooms/${id['第6時']}/today-lesson`);
        // 本物の提出を 1 つ画面から出し、その中身で前の授業の提出を作る
        const seed = await seedStudent(id['第1時'], 7);
        const files = await firstFiles(t, seed);
        await seed.submitAll(['前の単元1', '第4時', '第5時', '第8時', '片づけた回', '授業日が未定の回', 'トピックなし'].map((name) => id[name]), files);
        await giveBack(id['第1時'], { comment: '色を足そう。', again: true });
        await giveBack(id['第5時'], { comment: '動きがなめらかです。' });
        await api('PATCH', `/classrooms/${id['片づけた回']}`, { status: 'archived' });
        t.google.created.classrooms.delete(id['片づけた回']);
        await seed.at(id['第6時']);

        const s = await openStudent(t, { session: seed.session(), days: 1 });
        await s.reflect();
        t.check('R1 今日の回が最初に出る', (await s.name()) === '第6時', await s.name());
        t.check('R10 O13 出席番号が出る', (await s.text('reflection-seat')) === '出席番号 07');
        await s.tap('reflection-start');
        t.check('R4 O16a ［はじめから見る］は、いまの単元の第 1 時', (await s.name()) === '第1時');
        const seen = [];
        const look = async () => seen.push({ name: await s.name(), chips: await s.chips(), comment: await s.text('reflection-teacher-comment') });
        while (await s.at('reflection-prev').isEnabled()) await s.tap('reflection-prev');
        await look();
        while (await s.at('reflection-next').isEnabled()) {
            await s.tap('reflection-next');
            await look();
        }
        t.check('R4 T15〜T19 O16 O17a トピックの順・授業日の順。先の課題は出したものだけ・片づけた回は出ない',
            seen.map((r) => r.name).join() === 'トピックなし,前の単元1,前の単元2,第1時,第2時,レッスンの回,第4時,第5時,第6時,第8時,授業日が未定の回', seen.map((r) => r.name).join());
        const chipsOf = (name) => seen.find((r) => r.name === name).chips;
        t.check('R5 T17 T22 出していない回だけ「未提出」', seen.filter((r) => r.chips === '未提出').map((r) => r.name).join() === '前の単元2,第2時', JSON.stringify(seen));
        t.check('R7 R8 T30 T32 「もう一度」で返した回だけ「もう一度出そう」', chipsOf('第1時') === 'もう一度出そう' && chipsOf('第5時') === '見ました' && seen.filter((r) => r.chips.includes('もう一度')).length === 1);
        t.check('R14 前に出して返却されていない回に「返却はまだ」', chipsOf('第4時') === '提出済み+返却はまだ', chipsOf('第4時'));
        t.check('O4a H4 作品を出さない回は「提出のない回」、今日の回は「まだ提出していません」', chipsOf('レッスンの回') === '提出のない回' && chipsOf('第6時') === 'まだ提出していません');
        t.check('R6 T29 コメントは、返された回だけに出る', seen.filter((r) => r.comment).map((r) => r.name).join() === '第1時,第5時');

        // S3: 生徒が別の回を見ているあいだに、先生が画面から返す
        await openSeat(t, id['第4時']);
        const seat = teacherSeat(t);
        await seat.write('ゴールの判定がとても上手です。');
        await seat.giveBack();
        await s.go(id['第4時']);
        t.check('R11 T46 S3 読み直さなくても、いま返された内容が読める', (await s.chipsAre('見ました')) && (await s.text('reflection-teacher-comment')).includes('ゴールの判定'), await s.chips());
        await s.shot('unit-returned.png');
        // 通信が切れても、前の内容のまま
        await s.page.route(/my-class-submissions$/, (route) => route.abort());
        await s.go(id['第5時']);
        await s.see('reflection-failed');
        t.check('R11 O14a 通信が切れても前の内容が残り、［もう一度］が出る', (await s.text('reflection-teacher-comment')).includes('なめらか'));
        await s.page.unroute(/my-class-submissions$/);
        await s.tap('reflection-retry');
        await s.gone('reflection-failed');

        // もう一度出す回
        await s.go(id['第1時']);
        t.check('R7 ［作品を開いて直す］が出る', (await s.action()) === 'fix');
        await s.tap('reflection-work');
        await s.gone('classroom-modal');
        t.check('R7 H1a 前に出した作品が開く', (await s.blocks()) === 3, await s.blocks());
        await s.make();
        await s.submitFromMenu();
        await s.see('reflection-slide');
        t.check('R5 R7 出し直すと、その回へ戻り「もう一度出そう」が消える', (await s.name()) === '第1時' && (await s.chips()).startsWith('提出済み'), await s.chips());
        t.check('R12 T37 前のコメントが読める', (await s.text('reflection-previous-comment')).includes('色を足そう。'));
        await s.go(id['第5時']);
        t.check('T45 前のコメントは、ほかの回に出ない', !(await s.has('reflection-previous-comment')) && !(await s.text('student-reflection')).includes('色を足そう'));
        const [resubmitted] = await submissionsOf(id['第1時']);
        t.check('R12 T38 先生には、まだ返却していないものとして出る', resubmitted.status === 'submitted' && resubmitted.previousTeacherComment === '色を足そう。');
        const other = await t.openTab();
        await openSeat(other, id['第1時']);
        const again = teacherSeat(other);
        t.check('R12 O9a 先生の画面にも、前のコメントが出る', (await again.at('previous-comment').innerText()).includes('色を足そう。') && (await again.draft()) === '');
        await again.write('音も足そう。');
        await again.again();
        await again.giveBack();
        await other.page.close();
        await s.go(id['第2時']);
        await s.go(id['第1時']);
        t.check('T43 O9a もう一度「もう一度」で返すと、また出る。前のコメントは分けて残る',
            (await s.chipsAre('もう一度出そう')) && (await s.text('reflection-teacher-comment')).includes('音も足そう。') && (await s.text('reflection-previous-comment')).includes('色を足そう。'));

        t.check('H15 開いていて、まだ変えていなければ、案内だけ', (await s.action()) === 'fixHint' && !(await s.has('reflection-submit')), await s.action());

        // 出していない回（いまの作品に、出していない変更がある）
        await s.close();
        await s.make();
        const before = await s.blocks();
        await s.reflect();
        await s.go(id['第2時']);
        await s.tap('reflection-work');
        await s.see('class-assignment-switch-confirm');
        await s.tap('class-assignment-switch-cancel');
        t.check('R9 T24 作りかけなら移る前に確かめ、やめると作品もその回もそのまま', (await s.name()) === '第2時' && (await s.blocks()) === before);
        await s.page.route(/\/switch$/, (route) => route.abort());
        await s.tap('reflection-work');
        await s.tap('class-assignment-switch-without-submit');
        await s.see('reflection-error');
        t.check('R9 X3 移れなければ、作品が残り、理由が出る', (await s.blocks()) === before && (await s.name()) === '第2時');
        await s.page.unroute(/\/switch$/);
        await s.tap('reflection-work');
        await s.tap('class-assignment-switch-without-submit');
        await s.see('classroom-phase-student-joined');
        t.check('R5 O6a 今日の大きなカードを出さずに、その課題の始め方が出る', !(await s.has('classroom-stream-meta')) && (await s.text('classroom-modal')).includes('第2時'));
        t.check('O5a ［提出しないで移る］では、いまの課題の提出は増えない', (await submissionsOf(id['第1時']))[0].status === 'returned');
        await s.start();
        await s.make(2);
        // 途中（作品を置くところ）で切れる
        const s3 = /amazonaws\.com\//;
        await s.page.route(s3, (route) => (route.request().method() === 'PUT' ? route.abort() : route.fallback()));
        await s.submitFromMenu();
        await s.see('classroom-error');
        t.check('R5 O6c 移った先で出せなければ、戻らず、作品が残る', !(await s.has('student-reflection')) && (await submissionsOf(id['第2時'])).length === 0);
        await s.page.unroute(s3);
        await s.tap('classroom-submit-confirm');
        await s.see('reflection-slide');
        t.check('R5 T27 出し終えると、その回へ戻る', (await s.name()) === '第2時' && (await s.chips()).startsWith('提出済み'));
        t.check('T27 先生のその課題に届く', (await submissionsOf(id['第2時'])).length === 1);

        // 作品を出さない回から、小さなリンクで移れる
        await s.go(id['レッスンの回']);
        t.check('O4a H11 提出のない回にも、入口がある', await s.has('reflection-work'));
        // 課題の一覧の札は「返却」のまま
        await s.tap('reflection-back');
        await s.see('class-assignments-reflection');
        await s.tap('class-assignments-past-toggle');
        const row = await s.text(`class-assignment-row-${id['第1時']}`);
        t.check('O10 課題の一覧の札は「返却」のまま。「もう一度」はふりかえりの中だけ', row.includes('返却') && !row.includes('もう一度'), row);
        // 一覧から、返却された課題へ移る
        await s.tap(`class-assignment-row-${id['第4時']}`);
        await s.see('classroom-returned-note');
        t.check('R11 T48 一覧から移った先でも、返却とコメントが読める', (await s.text('classroom-returned-note')).includes('ゴールの判定'));
        // 開いている課題を片づけられた
        await s.tap('classroom-open-class-assignments');
        await s.see('class-assignments-reflection');
        await api('PATCH', `/classrooms/${id['第4時']}`, { status: 'archived' });
        t.google.created.classrooms.delete(id['第4時']);
        await s.tap('class-assignments-reflection');
        await s.see('reflection-slide');
        await s.go(id['第4時']);
        t.check('H9 開いている課題を片づけられたら、その回だけ残り「いまは提出できません」', (await s.text('reflection-closed')).includes('いまは提出できません') && !(await s.has('reflection-submit')));
    },

    overlap: async (t) => {
        const [c1] = t.ids;
        await api('POST', `/classrooms/${c1}/today-lesson`);
        const seed = await seedStudent(c1, 7);
        const files = await firstFiles(t, seed);
        const s = await openStudent(t, { session: seed.session() });
        await s.make(4);
        await openSeat(t, c1);
        const seat = teacherSeat(t);
        // T52 R15: 先生が書いているあいだに、生徒が出し直す
        await seat.write('せりふが速くて読めません。');
        await seat.again();
        await s.reflect();
        t.check('O2 H16a 別に作った作品なら、置きかわることを確かめる', (await s.action()) === 'replace');
        await s.tap('reflection-submit');
        await s.tap('reflection-replace-confirm-confirm');
        await s.gone('reflection-replace-confirm');
        await s.chipsAre('提出済み');
        await s.page.waitForFunction((x) => !document.querySelector(x), tid('reflection-action'));
        const code = await seat.giveBack();
        t.check('R15 O8a 返せずに「新しい提出があります」と出る', code === 409 && (await seat.at('new-submission').isVisible()) && !(await seat.canReturn()), code);
        t.check('R15 書いたコメントは残る', (await seat.draft()) === 'せりふが速くて読めません。');
        await t.shot('overlap-replaced.png');
        await seat.at('show-new').click();
        await t.page.waitForFunction((x) => !document.querySelector(x).disabled, tid('classroom-member-detail-return'));
        t.check('O8a 新しい作品を見ると返せる。「もう一度」は外れている', (await seat.isSeen()) && (await seat.draft()) === 'せりふが速くて読めません。');
        await seat.again();
        t.check('R15 選び直して返せる', (await seat.giveBack()) === 200);
        // 生徒の画面は古いまま（返却に気づかない）出し直す（T52）
        await s.close();
        await s.make();
        await s.reflect();
        await s.go(c1);
        t.check('T52 開き直すと、返されたことが分かる', await s.chipsAre('もう一度出そう'));
        // O12d: 先生が返したコメントを直しているあいだに、出し直しが届く
        await seat.write('せりふが速くて読めません。待つ時間を足そう。');
        await s.submitHere();
        t.check('O12d 直しと出し直しが重なっても、下書きが残る', (await seat.giveBack()) === 409 && (await seat.draft()).includes('待つ時間'));
        let [now] = await submissionsOf(c1);
        t.check('O12d R12 新しい提出は返却していないまま。前のコメントは消えない', now.status === 'submitted' && now.previousTeacherComment === 'せりふが速くて読めません。', JSON.stringify([now.status, now.previousTeacherComment]));
        await seat.at('show-new').click();
        await t.page.waitForFunction((x) => !document.querySelector(x).disabled, tid('classroom-member-detail-return'));
        t.check('O12b 新しい提出に返せる', (await seat.giveBack()) === 200);

        // O8c X6: 出し直しを送っている途中に、先生が返却を直す
        await s.close();
        await s.make();
        await s.reflect();
        await s.go(c1);
        await s.chipsAre('見ました');
        let release;
        const held = new Promise((resolve) => {
            release = resolve;
        });
        let waiting;
        const reached = new Promise((resolve) => {
            waiting = resolve;
        });
        await s.page.route(/\/complete$/, async (route) => {
            if (route.request().method() === 'POST') {
                waiting();
                await held;
            }
            await route.fallback();
        });
        await s.tap('reflection-submit');
        await reached;
        const old = now.submissionId;
        [now] = await submissionsOf(c1);
        t.check('X6 送っている途中は、先生には前の提出が見える', now.submissionId === old && now.status === 'returned');
        await seat.write('待つ時間が足りて、読みやすくなりました。');
        t.check('O12a 返したあとのコメントを直せる', (await seat.giveBack()) === 200);
        release();
        await s.page.waitForFunction((x) => !document.querySelector(x), tid('reflection-action'));
        [now] = await submissionsOf(c1);
        t.check('O8c O12c 途中で直したコメントが「前のコメント」になる', now.submissionId !== old && now.previousTeacherComment === '待つ時間が足りて、読みやすくなりました。', now.previousTeacherComment);
        // 出した直後は、出す前に読んだコメントが出る。読み直し（1 秒ほど）が届くと、送っている途中の直しに替わる
        await s.page.getByText('読みやすくなりました').waitFor({ timeout: 5000 }).catch(() => {});
        t.check('O9b 生徒に出るのも、いちばん新しい前の 1 つだけ', (await s.text('reflection-previous-comment')).includes('読みやすくなりました') && !(await s.text('reflection-previous-comment')).includes('速くて'), await s.text('reflection-previous-comment'));

        // まとめて返却: 読み込んだあとに 8 番が出し直す
        const eight = await seedStudent(c1, 8);
        await eight.submit(c1, files);
        const grading = await t.openTab();
        await grading.click('classroom-breadcrumb-class-list');
        await grading.click(`classroom-class-evaluate-${t.group.groupId}`);
        await grading.click(`classroom-gradebook-open-${c1}`);
        await grading.click('classroom-eval-load');
        await grading.see('classroom-eval-result');
        for (const n of [7, 8]) {
            await grading.click(`classroom-eval-cell-button-${n}-${c1}`);
            await grading.page.fill(tid(`classroom-eval-comment-${n}-${c1}`), `席 ${n} へ`);
        }
        await eight.submit(c1, files);
        await grading.click('classroom-eval-return-comments');
        await grading.see('classroom-eval-result-note');
        await grading.shot('overlap-grading.png');
        const [seven] = await submissionsOf(c1, 7);
        const [eighth] = await submissionsOf(c1, 8);
        t.check('R8 R15 まとめて返却は、出し直した席を飛ばして残りに返す', seven.status === 'returned' && seven.teacherComment === '席 7 へ' && seven.resubmitRequested !== true && eighth.status === 'submitted', JSON.stringify([seven.status, eighth.status]));
        await grading.click(`classroom-eval-cell-button-8-${c1}`);
        t.check('R15 返せなかった席の下書きは残る', (await grading.page.inputValue(tid(`classroom-eval-comment-8-${c1}`))) === '席 8 へ');

        // 同じ課題で、7 番は「もう一度」、8 番は何も選ばずに返す
        await giveBack(c1, { comment: '7 番へ', again: true });
        await giveBack(c1, { comment: '8 番へ', seat: 8 });
        await grading.page.close();
        const e = await openStudent(t, { session: eight.session() });
        await e.reflect();
        await s.close();
        await s.reflect();
        t.check('T36 T55 「もう一度出そう」は 7 番にだけ出て、コメントも自分のものだけ',
            (await s.chipsAre('もう一度出そう')) && (await e.chipsAre('見ました')) && (await s.text('reflection-teacher-comment')).includes('7 番へ') && (await e.text('reflection-teacher-comment')).includes('8 番へ'),
            `${await s.chips()} / ${await e.chips()}`);
    },

    devices: async (t) => {
        const [c1, c2] = t.ids;
        await api('POST', `/classrooms/${c2}/today-lesson`);
        const seed = await seedStudent(c2, 7);
        const files = await firstFiles(t, seed);
        await seed.submit(c1, files);
        await giveBack(c1, { comment: '7 番へのコメント' });
        await seed.at(c2);
        await giveBack(c2, { comment: '色を足そう。', again: true });
        const session = seed.session();

        // 2 つのタブ
        const a = await openStudent(t, { session });
        await a.reflect();
        t.check('タブ A に「もう一度出そう」', await a.chipsAre('もう一度出そう'));
        const b = await openStudent(t, { context: a.context });
        await b.reflect();
        await b.tap('reflection-work');
        await b.gone('classroom-modal');
        await b.make();
        await b.reflect();
        await b.submitHere();
        await a.page.bringToFront();
        t.check('T49 何もしないあいだは、そのまま', (await a.chips()) === 'もう一度出そう');
        await a.go(c1);
        await a.go(c2);
        t.check('T50 回を移って戻ると、出し直しと前のコメントが出る', (await a.chipsAre('提出済み')) && (await a.text('reflection-previous-comment')).includes('色を足そう。'), await a.chips());

        // 別の端末（同じ席）に、作りかけがある
        const other = await openStudent(t, { session });
        await other.make(2);
        await other.reflect();
        t.check('T51 H16a 別の端末で出した提出が出て、置きかわることを確かめる', (await other.chips()) === '提出済み' && (await other.action()) === 'replace', await other.action());
        const [kept] = await submissionsOf(c2);
        await other.tap('reflection-submit');
        await other.see('reflection-replace-confirm');
        await other.tap('reflection-replace-confirm-cancel');
        t.check('H16a やめると、前の提出のまま', (await submissionsOf(c2))[0].submissionId === kept.submissionId);
        await other.context.close();

        // 共用のパソコン: タブ A でクラスから出る。タブ B には作りかけとふりかえり
        await b.page.bringToFront();
        await b.close();
        await b.make();
        const made = await b.blocks();
        await b.reflect();
        await a.page.bringToFront();
        await a.close();
        await a.tap('classroom-menu-button');
        await a.tap('classroom-leave');
        await a.see('classroom-leave-dialog');
        t.check('O5c クラスから出る前に確かめる', await a.has('classroom-leave-cancel'));
        await a.tap('classroom-leave-confirm');
        await a.see('classroom-phase-student-join');
        t.check('T58 出たあとの画面からは、ふりかえりへ行けず、内容も出ない', !(await a.has('classroom-open-class-assignments')) && !(await a.has('student-reflection')) && !(await a.text('classroom-modal')).includes('色を足そう'));
        await b.page.bringToFront();
        await b.gone('student-reflection');
        t.check('R10 H12 ほかのタブのふりかえりも閉じ、作りかけは残る', !(await b.has('classroom-modal')) && (await b.blocks()) === made);
        t.check('H12 「作品はパソコンに保存できます」と出る', (await b.page.getByText('クラスから出ました。作品はパソコンに保存できます。').count()) === 1);
        await b.page.close();

        // 次の 8 番が、同じパソコンの同じブラウザで入る。読み込みを遅らせて、途中の画面も見る
        const { joinCode } = await api('GET', `/classrooms/${c2}`);
        const next = await openStudent(t, { context: a.context, code: joinCode });
        await a.page.close();
        await next.join(8);
        await next.start();
        let slow;
        const go = new Promise((resolve) => {
            slow = resolve;
        });
        await next.page.route(/my-class-submissions$/, async (route) => {
            await go;
            await route.fallback();
        });
        await next.list();
        await next.tap('class-assignments-reflection');
        await next.see('reflection-loading');
        const loading = await next.page.innerText(tid('classroom-modal'));
        slow();
        await next.see('reflection-slide');
        await next.page.unroute(/my-class-submissions$/);
        const texts = [loading];
        for (const id of [c1, c2]) {
            await next.go(id);
            await sleep(1000);
            texts.push(await next.page.innerText(tid('classroom-modal')));
        }
        t.check('R10 T55〜T57 次の生徒には、読み込みの途中でも前の生徒の内容が出ない',
            !texts.some((x) => /7 番へのコメント|色を足そう|提出済み|見ました/.test(x)) && texts[1].includes('出席番号 08') && !(await next.has('reflection-stage-image')), texts.join(' / ').replace(/\s+/g, ' '));

        // T44: 7 番が、別の端末で入り直す
        const seven = await openStudent(t, { code: joinCode });
        await seven.join(7);
        await seven.start();
        await seven.reflect();
        t.check('T44 T61 別の端末で入り直しても、前のコメントと提出が読める', (await seven.chipsAre('提出済み')) && (await seven.text('reflection-previous-comment')).includes('色を足そう。'), await seven.chips());
        await seven.close();
        await seven.make(2);
        const work = await seven.blocks();
        await seven.reflect();
        // O14b: 先生が画面から退室させる
        await openSeat(t, c2);
        await t.click('classroom-member-more-menu');
        await t.click('classroom-member-remove');
        await t.click('classroom-member-remove-confirm');
        await t.page.waitForSelector(tid('classroom-member-remove-confirm-box'), { state: 'detached' });
        await sleep(1500);
        await seven.tap(`reflection-thumb-${c1}`);
        await seven.gone('student-reflection');
        await seven.see('classroom-seat-grid');
        const after = await seven.text('classroom-modal');
        t.check('O14b H6 席を空けられると、内容が消えて入り直しの画面になり、作品は残る', !after.includes('7 番へのコメント') && (await seven.blocks()) === work, after);
        await seven.shot('devices-kicked.png');
    },

    nextday: async (t) => {
        const [c1] = t.ids;
        await api('POST', `/classrooms/${c1}/today-lesson`);
        const { joinCode } = await api('GET', `/classrooms/${c1}`);
        const s = await openStudent(t, { code: joinCode });
        await s.join(7);
        await s.start();
        const lastActive = async () => Date.parse((await api('GET', `/classrooms/${c1}/members`)).members.find((m) => m.memberId === seatId(7)).lastActiveAt);
        let asked = 0;
        s.page.on('request', (request) => {
            if (request.method() === 'POST' && /verify-session$/.test(request.url())) asked++;
        });
        const comeBack = async () => {
            await s.page.evaluate(() => {
                for (const state of ['hidden', 'visible']) {
                    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
                    Object.defineProperty(document, 'hidden', { configurable: true, get: () => state === 'hidden' });
                    document.dispatchEvent(new Event('visibilitychange'));
                }
            });
            await sleep(2500);
        };
        await comeBack();
        t.check('P1 同じ日に戻っても、確かめない', asked === 0, asked);
        const before = await lastActive();
        const picture = async () => (await s.page.locator('[class*="menu-bar_menu-bar_"]').first().innerText()).replace(/\s+/g, ' ');
        const looks = await picture();
        await s.page.clock.setFixedTime(new Date(Date.now() + DAY));
        await comeBack();
        await comeBack();
        t.check('P1 次の日に戻ると、1 回だけ確かめる', asked === 1, asked);
        t.check('P1 先生の「参加」のもとになる時刻が新しくなる', (await lastActive()) > before);
        t.check('P1 生徒の画面は変わらない', (await picture()) === looks && !(await s.has('classroom-modal')));
    },

    halfyear: async (t) => {
        const ids = t.ids;
        const today = ids[ids.length - 1];
        await api('POST', `/classrooms/${today}/today-lesson`);
        const seed = await seedStudent(ids[0], 7);
        const files = await firstFiles(t, seed, 12);
        const done = ids.filter((id, i) => i > 0 && i !== 8 && id !== today); // 第 9 時は出していない
        await seed.submitAll(done, files);
        await Promise.all(done.filter((_, i) => i % 4 !== 3).map((id) => giveBack(id, { comment: `第${ids.indexOf(id) + 1}時へのコメント。動きがなめらかで、とてもよいです。` })));
        await seed.at(today);
        const size = Math.round((files.thumbnail.length + files.screenshots.reduce((n, x) => n + x.length, 0)) / 1024);
        console.log(`INFO halfyear: ${ids.length} 回・1 回の画像 ${size}KB`);
        const network = { 'コンテナの回線': null, '遅い回線（下り 5Mbps・遅れ 100ms）': { offline: false, latency: 100, downloadThroughput: (5 * 1024 * 1024) / 8, uploadThroughput: (2 * 1024 * 1024) / 8 } };
        for (const [label, conditions] of Object.entries(network)) {
            const s = await openStudent(t, { session: seed.session(), days: 1 });
            if (conditions) {
                const cdp = await s.context.newCDPSession(s.page);
                await cdp.send('Network.enable');
                await cdp.send('Network.emulateNetworkConditions', conditions);
            }
            await s.list();
            /** 押してから、回の文字が出るまでと、画像が全部出るまで（ms）。 */
            const time = async (id, wanted) => {
                const from = Date.now();
                await s.tap(id);
                await s.page.waitForFunction(([x, name]) => {
                    const el = document.querySelector(x);
                    return el && (!name || el.innerText.trim() === name);
                }, [tid('reflection-name'), wanted], { polling: 50 });
                const text = Date.now() - from;
                await s.page.waitForFunction((x) => [...document.querySelectorAll(`${x} img`)].every((img) => img.complete), tid('reflection-slide'), { polling: 50 });
                return { text, images: Date.now() - from };
            };
            const open = await time('class-assignments-reflection', null);
            const start = await time('reflection-start', '第1時');
            const steps = [];
            for (let i = 1; i < ids.length; i++) steps.push(await time('reflection-next', `第${i + 1}時`));
            const stat = (key) => {
                const sorted = steps.map((x) => x[key]).sort((x, y) => x - y);
                return `中央 ${sorted[Math.floor(sorted.length / 2)]}ms・最大 ${sorted[sorted.length - 1]}ms`;
            };
            console.log(`INFO halfyear: ${label} — 開く: 最初の回 ${open.text}ms・画像 ${open.images}ms / はじめから見る ${start.text}ms・画像 ${start.images}ms / 次へ: 文字 ${stat('text')}・画像 ${stat('images')}`);
            t.check(`T62 ${label}: 開いて 5 秒・回を移って 1 秒のうちに、回の内容が出る`, open.text < 5000 && steps.every((x) => x.text < 1000), JSON.stringify(open));
            if (conditions) {
                await s.context.close();
                continue;
            }
            // タップだけで、コメントを読み、いまの作品を出す
            t.check('T62 最後の回まで、授業をした回が全部出た', (await s.name()) === `第${ids.length}時` && (await s.text('reflection-counter')) === `${ids.length} / ${ids.length}`);
            await s.go(ids[1]);
            t.check('T62 タップだけで、コメントを読める', (await s.text('reflection-teacher-comment')).includes('第2時へのコメント'));
            await s.shot('halfyear.png');
            await s.close();
            await s.make(2);
            await s.reflect();
            const box = await s.at('reflection-submit').boundingBox();
            await s.submitHere();
            t.check('T62 タップだけで、［ここまでを提出する］から出せる', (await s.chips()).startsWith('提出済み') && (await submissionsOf(today)).length === 1 && box.y + box.height <= 600, JSON.stringify(box));
            const hover = await s.page.evaluate((x) => [...document.querySelectorAll(`${x} [title]`)].filter((el) => !el.innerText.trim() && !el.getAttribute('aria-label')).map((el) => el.title), tid('student-reflection'));
            t.check('T62 ホバーでしか出ない情報が無い', hover.length === 0, hover.join());
            await s.context.close();
        }
    },
};

/** 課題 1 つめに画面から本物の提出をして、その中身を返す。 */
async function firstFiles(t, seed, blocks = 3) {
    const s = await openStudent(t, { session: seed.session() });
    const { classroomId } = seed.session();
    await s.make(blocks);
    await s.reflect();
    await s.go(classroomId);
    await s.submitHere();
    const files = await filesOf(classroomId);
    await s.context.close();
    return files;
}

const ROUNDS = {
    lesson: [-14, -7, 0, 7].map((days, i) => ({ name: `第${i + 1}時`, topic: UNIT, days })),
    stays: [
        { name: '第1時', topic: UNIT, days: -7 },
        { name: '第2時', topic: UNIT, days: 0 },
        { name: '第3時', topic: '次の単元', days: 7 },
    ],
    unit: [
        { name: '前の単元1', topic: 'プログラミングの基本', days: -60 },
        { name: '前の単元2', topic: 'プログラミングの基本', days: -53 },
        { name: '第1時', topic: UNIT, days: -42 },
        { name: '第2時', topic: UNIT, days: -35 },
        { name: 'レッスンの回', topic: UNIT, days: -28 },
        { name: '第4時', topic: UNIT, days: -21 },
        { name: '第5時', topic: UNIT, days: -14 },
        { name: '片づけた回', topic: UNIT, days: -10 },
        { name: '第6時', topic: UNIT, days: 0 },
        { name: '第7時', topic: UNIT, days: 7 },
        { name: '第8時', topic: UNIT, days: 14 },
        { name: '授業日が未定の回', topic: UNIT, days: 0, undecided: true },
        { name: 'トピックなし', topic: null, days: -5 },
    ],
    overlap: [{ name: '第1時', topic: UNIT, days: 0 }],
    devices: [{ name: '第1時', topic: UNIT, days: -7 }, { name: '第2時', topic: UNIT, days: 0 }],
    nextday: [{ name: '第1時', topic: UNIT, days: 0 }],
    halfyear: [...Array(20)].map((_, i) => ({ name: `第${i + 1}時`, topic: UNIT, days: (i - 19) * 7 })),
};
/** 失敗したときに、生徒の画面も残す。 */
const withShots = (scene, name) => async (t) => {
    try {
        await scene(t);
    } catch (error) {
        const open = (t.students || []).filter((s) => !s.page.isClosed());
        await Promise.all(open.map((s, i) => s.shot(`fail-${name}-student${i + 1}.png`).catch(() => {})));
        throw error;
    }
};
// 場面は互いに独立なので 2 つずつ流す。速さを測る halfyear は、ほかと並べない（ONLY=halfyear で単独に流す）。
const measuring = !process.env.ONLY || /halfyear/.test(process.env.ONLY);
await runScenes(Object.fromEntries(Object.entries(SCENES).map(([name, scene]) => [name, withShots(scene, name)])), Object.fromEntries(Object.entries(ROUNDS).map(([name, rounds]) => [name, { rounds, linked: false }])), measuring ? 1 : 2);
