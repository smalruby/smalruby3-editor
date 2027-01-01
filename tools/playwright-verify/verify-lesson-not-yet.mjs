// 課題バーの［どこがまだ？］（docs/lessons/README.md の「レッスンモード」）の画面の確かめ。
//   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-lesson-not-yet.mjs [flow|keys|time|programmer|chat|names|sizes]
// flow: 出る・出ない / マウス・タッチ・キーボードでの開け閉め / ヒントに戻る / 「できた！」で消える / 計測 /
//   ブロックを直に押す課題（0-3〜0-5）。
// keys: ［どこがまだ？］などをマウス・タッチ・キーボードで押したあと、スペースキー・矢印キーが作品に届くか。
// time: 動き続ける作品（10 秒）・「聞いて待つ」（数えない）・チャット 2-2（15 秒）。
// programmer: 「きょうからプログラマー」0-6・2-1・3-3 を、まちがいから直して「できた！」まで動かす。
// chat: 「チャットをつくろう」1-2（答え続ける作品）・4-3（相手を待つ 1 行・役の変更・保存して読みこんだあと）・
//   5-1・5-5（2 つの役で、送る名前・受け取る名前をまちがえる）。names だけでも流せる。
// sizes: 3 つの大きさ × 3 つの言語のはみ出しと、課題バーの高さ。画像は SHOTS（既定 tmp/lesson-not-yet）に出す。
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE = (process.env.BASE_URL || "http://localhost:8601").replace(
    /\/$/,
    "",
);
const SHOTS = process.env.SHOTS || "tmp/lesson-not-yet";
const PARTS = process.argv[2] ? [process.argv[2]] : ["flow", "keys", "time", "programmer", "chat", "sizes"];
mkdirSync(SHOTS, { recursive: true });

const byId = (name) => `[data-testid="${name}"]`;
const BUTTON = byId("lesson-task-bar-not-yet");
const PANEL = byId("lesson-task-bar-full-text");
const MARK = byId("lesson-task-bar-not-yet-mark");
const HINT = byId("lesson-hint");
const SMALL_HINT = byId("lesson-hint-minimized");
const TOAST = byId("lesson-completed-toast");
const CLICK_SAY = "blocks-l1-click-say";
const LOCAL_MESSAGE = "chat-l3-local-message";

const browser = await chromium.launch();
let failures = 0;
const check = (name, ok, more = "") => {
    if (!ok) failures++;
    console.log(
        `${ok ? "OK" : "NG"} ${name}${ok ? "" : ` → ${JSON.stringify(more)}`}`,
    );
};

const newPage = async (options) => {
    const context = await browser.newContext({ locale: "ja-JP", ...options });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.on("pageerror", (error) =>
        check("ページの誤りが無い", false, error.message.slice(0, 300)),
    );
    return page;
};
const load = async (page, locale = "ja") => {
    await page.goto(`${BASE}/?no_beforeunload=1&locale=${locale}`, {
        waitUntil: "domcontentloaded",
    });
    await page.waitForFunction(
        () => window.smalruby && window.smalruby.startChallenge,
        null,
        { timeout: 60000 },
    );
};
const stageId = (page) =>
    page.evaluate(
        () => window.smalruby.vm.runtime.getTargetForStage()?.id || null,
    );
// チャレンジを始める。新しい作品になり（ステージの id が変わる）、見張りが付くまで待つ
const start = async (page, id) => {
    const old = await stageId(page);
    await page.evaluate((one) => window.smalruby.startChallenge(one), id);
    const confirm = byId("confirm-dialog-confirm");
    const opened = ([before, selector]) =>
        document.querySelector(selector)
            ? "confirm"
            : window.smalruby.vm.runtime.getTargetForStage()?.id !== before;
    const state = await (
        await page.waitForFunction(opened, [old, confirm])
    ).jsonValue();
    if (state === "confirm") {
        await page.click(confirm);
        await page.waitForFunction(opened, [old, confirm]);
    }
    await page.waitForSelector(byId("lesson-task-bar"));
    await page.waitForTimeout(1500);
};
// 編集中のスプライトのプログラムを、この並びのスクリプト 1 本に入れかえる（{opcode, text, fields, inner, condition}。
// text = 入力（文字・数・値のブロック）、inner = 中に入れる並び）
const program = (page, list) =>
    page.evaluate(async (blocks) => {
        const { vm } = window.smalruby;
        const target = vm.editingTarget;
        Object.keys(target.blocks._blocks).forEach((id) =>
            target.blocks.deleteBlock(id),
        );
        const out = [];
        let n = 0;
        const add = (items, parent) => {
            let prev = parent;
            const ids = items.map(() => `v${Date.now()}${(n += 1)}`);
            items.forEach(({ opcode, text = {}, fields = {}, inner, condition }, i) => {
                const block = {
                    id: ids[i],
                    opcode,
                    inputs: {},
                    fields: Object.fromEntries(
                        Object.entries(fields).map(([name, field]) => [
                            name,
                            { name, ...field },
                        ]),
                    ),
                    next: ids[i + 1] || null,
                    parent: prev,
                    shadow: false,
                    topLevel: prev === null,
                    x: 40,
                    y: 40,
                };
                out.push(block);
                Object.entries(text).forEach(([name, value]) => {
                    // 値のブロック（変数・答え・センサーの値）を入れる
                    if (value && value.opcode) {
                        const reporter = add([value], ids[i]);
                        // メッセージの ▼ は、もとからはまっている影ブロック
                        const isMenu = value.opcode === "event_broadcast_menu";
                        if (isMenu)
                            out.find((one) => one.id === reporter).shadow = true;
                        block.inputs[name] = {
                            name,
                            block: reporter,
                            shadow: isMenu ? reporter : null,
                        };
                        return;
                    }
                    const id = `${ids[i]}${name}`;
                    const isNumber = typeof value === "number";
                    out.push({
                        id,
                        opcode: isNumber ? "math_number" : "text",
                        inputs: {},
                        fields: {
                            [isNumber ? "NUM" : "TEXT"]: {
                                name: isNumber ? "NUM" : "TEXT",
                                value,
                            },
                        },
                        next: null,
                        parent: ids[i],
                        shadow: true,
                        topLevel: false,
                    });
                    block.inputs[name] = { name, block: id, shadow: id };
                });
                if (inner)
                    block.inputs.SUBSTACK = {
                        name: "SUBSTACK",
                        block: add(inner, ids[i]),
                        shadow: null,
                    };
                if (condition)
                    block.inputs.CONDITION = {
                        name: "CONDITION",
                        block: add([condition], ids[i]),
                        shadow: null,
                    };
                prev = ids[i];
            });
            return ids[0];
        };
        add(blocks, null);
        await vm.shareBlocksToTarget(out, target.id);
        vm.refreshWorkspace();
    }, list);
const addCostume = (page) =>
    page.evaluate(() => {
        const { vm } = window.smalruby;
        return vm.duplicateCostume(0);
    });
const flag = (page) => page.evaluate(() => window.smalruby.vm.greenFlag());
const clickCat = async (page) => {
    const box = await page
        .locator('[class*="stage_stage-wrapper_"] canvas')
        .first()
        .boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
};
const dragCat = async (page) => {
    const box = await page
        .locator('[class*="stage_stage-wrapper_"] canvas')
        .first()
        .boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y - 20, { steps: 10 });
    await page.waitForTimeout(300);
    await page.mouse.up();
    await page.waitForTimeout(500);
};
// ブロックの左はし（数の欄の外）を押す。place = "flyoutBlocks"（パレット）か "target"（スクリプトエリア）
const clickBlock = async (page, place, opcode) => {
    const id = await page.evaluate(
        ([where, name]) => {
            const { vm } = window.smalruby;
            const { _blocks: blocks } =
                where === "target" ? vm.editingTarget.blocks : vm.runtime[where];
            return Object.values(blocks).find((one) => one.opcode === name).id;
        },
        [place, opcode],
    );
    const box = await page.evaluate((one) => {
        const path = [...document.querySelectorAll("[data-id]")]
            .find((el) => el.dataset.id === one)
            .querySelector("path");
        const { x, y, height } = path.getBoundingClientRect();
        return { x, y, height };
    }, id);
    await page.mouse.click(box.x + 6, box.y + box.height / 2);
};
const count = (page, selector) => page.locator(selector).count();
const appears = (page, selector, timeout = 5000) =>
    page.waitForSelector(selector, { timeout }).then(
        () => true,
        () => false,
    );
const HAT = { opcode: "event_whenthisspriteclicked" };
const FLAG_HAT = { opcode: "event_whenflagclicked" };
const SAY = {
    opcode: "looks_sayforsecs",
    text: { MESSAGE: "こんにちは！", SECS: 1 },
};

const flow = async () => {
    const page = await newPage({ viewport: { width: 1300, height: 600 } });
    await load(page);
    await start(page, CLICK_SAY);
    check("動かす前は、ボタンが無い", (await count(page, BUTTON)) === 0);
    const barHeight = () =>
        page.locator(byId("lesson-task-bar")).evaluate((el) => el.offsetHeight);
    const before = await barHeight();
    await page.keyboard.press("Space");
    await page.waitForTimeout(300);
    check("使わないキーでは出ない", (await count(page, BUTTON)) === 0);
    await dragCat(page);
    check("引っぱって場所を変えただけでは出ない", (await count(page, BUTTON)) === 0);
    await start(page, CLICK_SAY);
    await clickCat(page);
    check("ハットが無くても、ネコを押すと出る", await appears(page, BUTTON));
    await start(page, CLICK_SAY);
    check("始めなおすと消える", (await count(page, BUTTON)) === 0);
    await flag(page);
    check("ハットが無くても、旗を押すと出る", await appears(page, BUTTON));

    await start(page, CLICK_SAY);
    await program(page, [HAT, SAY, { opcode: "looks_nextcostume" }]);
    // ヒントを 3 ページ目まで進めておく
    for (let i = 0; i < 2; i++)
        await page.evaluate(
            (s) => document.querySelector(s)?.click(),
            byId("lesson-hint-next"),
        );
    const hintTitle = () => page.locator(HINT).innerText();
    const readPage = (await count(page, HINT)) ? await hintTitle() : null;
    await clickCat(page);
    await page.waitForTimeout(300);
    check("動いているあいだは出ない", (await count(page, BUTTON)) === 0);
    check("止まると出る", await appears(page, BUTTON));
    check(
        "課題バーの高さは変わらない",
        (await barHeight()) === before,
        await barHeight(),
    );
    await page.screenshot({ path: `${SHOTS}/pc1.png` });

    // マウス
    await page.click(BUTTON);
    check("マウスで開く", await appears(page, MARK));
    check(
        "印は 1 か所",
        (await page.locator(MARK).allInnerTexts()).join() ===
            "好きなコスチュームを足して",
    );
    check(
        "できた言葉に ✓（コスチュームが 1 つなので「見た目がかわる」には付かない）",
        (await count(page, byId("lesson-task-bar-done"))) === 2,
    );
    check(
        "ヒントは小さくなる",
        (await count(page, HINT)) === 0 &&
            (await count(page, SMALL_HINT)) === 1,
    );
    await page.screenshot({ path: `${SHOTS}/pc2.png` });
    await page.click(BUTTON);
    await page.waitForTimeout(600);
    check(
        "もう一度押すと閉じる（マウスは乗ったまま）",
        (await count(page, PANEL)) === 0,
    );
    await page.click(BUTTON);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    check("Esc で閉じる", (await count(page, PANEL)) === 0);
    await page.click(BUTTON);
    await page.mouse.click(700, 450);
    await page.waitForTimeout(600);
    check("コードエリアを押すと閉じる", (await count(page, PANEL)) === 0);
    await page.hover(byId("lesson-task-bar-position"));
    await appears(page, PANEL);
    check(
        "マウスを乗せて出す全文には印が無い",
        (await count(page, PANEL)) === 1 && (await count(page, MARK)) === 0,
    );
    await page.mouse.move(700, 450);

    // キーボード
    await page.focus(BUTTON);
    await page.keyboard.press("Enter");
    check("キーボードで開く", await appears(page, MARK));
    await page.focus(byId("lesson-task-bar-not-yet-hint"));
    await page.keyboard.press("Escape");
    check(
        "Esc で閉じ、フォーカスはボタンに戻る",
        (await count(page, PANEL)) === 0 &&
            (await page.evaluate(
                () => document.activeElement.dataset.testid,
            )) === "lesson-task-bar-not-yet",
    );
    await page.keyboard.press("Enter");
    await page.focus(byId("lesson-task-bar-not-yet-hint"));
    await page.keyboard.press("Enter");
    check(
        "［ヒントを見る］でヒントが開き、パネルは閉じる",
        (await appears(page, HINT)) && !(await count(page, PANEL)),
    );
    check(
        "前に見ていたページから開く",
        readPage === null || (await hintTitle()) === readPage,
        [readPage, await hintTitle()],
    );

    // 直す
    await page.click(BUTTON);
    await addCostume(page);
    await page.waitForTimeout(400);
    check(
        "コスチュームを足すと「できた！」（ほかはもうできている）",
        await appears(page, TOAST),
    );
    check(
        "「できた！」で、ボタンとパネルは消える",
        !(await count(page, BUTTON)) && !(await count(page, PANEL)),
    );
    await page.screenshot({ path: `${SHOTS}/pc3.png` });
    await page.evaluate(
        (s) => document.querySelector(s)?.click(),
        byId("lesson-completed-toast-close"),
    );
    await flag(page);
    await page.waitForTimeout(500);
    check("「できた！」のあとは出ない", (await count(page, BUTTON)) === 0);
    const events = await page.evaluate(() =>
        (window.dataLayer || [])
            .filter((one) => JSON.stringify(one).includes("not_yet_view"))
            .slice(0, 1),
    );
    console.log("計測:", JSON.stringify(events));

    // ブロックを直に押して動かす課題（0-3 はパレット、0-4 と 0-5 はスクリプトエリア）
    const direction = () =>
        page.evaluate(() => window.smalruby.vm.editingTarget.direction);
    await start(page, "blocks-l0-click-block");
    check("0-3: 押す前は出ない", (await count(page, BUTTON)) === 0);
    await clickBlock(page, "flyoutBlocks", "motion_turnright");
    check("0-3: パレットのちがうブロックを押すと出る", await appears(page, BUTTON));
    check("0-3: ネコは回った", (await direction()) === 105, await direction());
    await page.screenshot({ path: `${SHOTS}/l0-3.png` });
    await clickBlock(page, "flyoutBlocks", "motion_movesteps");
    check("0-3: 「10 歩動かす」を押すと「できた！」", await appears(page, TOAST));
    check("0-3: 「できた！」で消える", (await count(page, BUTTON)) === 0);

    const MOVE = { opcode: "motion_movesteps", text: { STEPS: 10 } };
    const TURN = { opcode: "motion_turnright", text: { DEGREES: 15 } };
    await start(page, "blocks-l0-snap");
    await program(page, [MOVE]);
    await page.waitForTimeout(500);
    check("0-4: 押す前は出ない", (await count(page, BUTTON)) === 0);
    await clickBlock(page, "target", "motion_movesteps");
    check("0-4: 1 つだけを押すと出る", await appears(page, BUTTON));
    await page.click(BUTTON);
    await appears(page, MARK);
    const mark = (await page.locator(MARK).allInnerTexts()).join();
    check("0-4: 足りない言葉に「まだ」", mark.includes("15 度回す"), mark);
    await page.screenshot({ path: `${SHOTS}/l0-4.png` });
    await page.keyboard.press("Escape");
    await program(page, [MOVE, TURN]);
    await page.waitForTimeout(500);
    await clickBlock(page, "target", "motion_movesteps");
    check("0-4: くっつけて押すと「できた！」", await appears(page, TOAST));

    await start(page, "blocks-l0-flag");
    await clickBlock(page, "target", "motion_movesteps");
    check("0-5: 旗を付けずに押すと出る", await appears(page, BUTTON));

    await start(page, "blocks-l1-click-say");
    await program(page, [MOVE]);
    await page.waitForTimeout(500);
    await clickBlock(page, "target", "motion_movesteps");
    await page.waitForTimeout(800);
    check("1-1: ブロックを押しただけでは出ない", (await count(page, BUTTON)) === 0);

    await start(page, "blocks-l0-drag-cat");
    await flag(page);
    await clickCat(page);
    await page.keyboard.press("Space");
    await page.waitForTimeout(800);
    check("組の無いチャレンジでは出ない", (await count(page, BUTTON)) === 0);
    await page.context().close();
};

// キーを押しているあいだ、作品の「（ ）キーが押された」が「はい」になるか
const keyReaches = async (page, key, name) => {
    const isDown = () =>
        page.evaluate(
            (one) =>
                window.smalruby.vm.runtime.ioDevices.keyboard.getKeyIsDown(one),
            name,
        );
    await page.keyboard.down(key);
    const down = await isDown();
    await page.keyboard.up(key);
    return down && !(await isDown());
};
const focused = (page) =>
    page.evaluate(() => document.activeElement?.dataset?.testid || null);

const keys = async () => {
    for (const touch of [false, true]) {
        const page = await newPage({
            viewport: { width: 1300, height: 600 },
            hasTouch: touch,
        });
        await load(page);
        const how = touch ? "タッチ" : "マウス";
        const press = (selector) =>
            touch ? page.tap(selector) : page.click(selector);
        const pressAt = (x, y) =>
            touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
        const reaches = async (name) => {
            const space = await keyReaches(page, "Space", "space");
            const arrow = await keyReaches(page, "ArrowRight", "right arrow");
            check(
                `${how}: ${name}、スペースキーと矢印キーが作品に届く`,
                space && arrow,
                { space, arrow, focus: await focused(page) },
            );
        };
        const stage = await page
            .locator('[class*="stage_stage-wrapper_"] canvas')
            .first()
            .boundingBox();
        const ways = [
            ["Esc で閉じる", () => page.keyboard.press("Escape")],
            ["もう一度押して閉じる", () => press(BUTTON)],
            ["コードエリアを押して閉じる", () => pressAt(700, 450)],
            [
                "ステージを押して閉じる",
                () => pressAt(stage.x + 20, stage.y + stage.height - 20),
            ],
            [
                "［ヒントを見る］で閉じる",
                () => press(byId("lesson-task-bar-not-yet-hint")),
            ],
        ];
        await start(page, CLICK_SAY);
        await program(page, [HAT, SAY]);
        await flag(page);
        await appears(page, BUTTON);
        for (const [name, close] of ways) {
            await press(BUTTON);
            check(`${how}: 開く`, await appears(page, MARK));
            await reaches("開いたままで");
            await close();
            await page.waitForTimeout(400);
            check(`${how}: ${name}`, (await count(page, MARK)) === 0);
            await reaches(`${name}と`);
        }
        for (const [name, id] of [
            ["ガイド", "lesson-task-bar-part-names"],
            ["ヒント", "lesson-task-bar-hint"],
            ["課題の文", "lesson-task-bar-task"],
        ]) {
            await press(byId(id));
            await page.waitForTimeout(300);
            await reaches(`［${name}］を押すと`);
            await press(byId(id));
            await page.waitForTimeout(300);
        }
        if (!touch) {
            await page.focus(BUTTON);
            // Space は、エディタの中のボタンを押さない（vm-listener-hoc.jsx の handleKeyUp が取り消す）
            await page.keyboard.press("Enter");
            check(
                "キーボード: Enter で開き、フォーカスはボタンに残る",
                (await appears(page, MARK)) &&
                    (await focused(page)) === "lesson-task-bar-not-yet",
            );
            await page.keyboard.press("Enter");
            await page.waitForTimeout(300);
            check(
                "キーボード: Enter で閉じ、フォーカスはボタンに残る",
                (await count(page, MARK)) === 0 &&
                    (await focused(page)) === "lesson-task-bar-not-yet",
            );
            await page.keyboard.press("Enter");
            await appears(page, MARK);
            await page.keyboard.press("Escape");
            await page.waitForTimeout(300);
            check(
                "キーボード: Esc で閉じ、フォーカスはボタンに残る",
                (await count(page, MARK)) === 0 &&
                    (await focused(page)) === "lesson-task-bar-not-yet",
            );
        }
        await page.context().close();
    }
};

const time = async () => {
    const page = await newPage({ viewport: { width: 1300, height: 600 } });
    await load(page);
    const FOREVER = {
        opcode: "control_forever",
        inner: [{ opcode: "motion_turnright", text: { DEGREES: 1 } }],
    };
    const secondsUntilShown = async (limit) => {
        const from = Date.now();
        await flag(page);
        return (await appears(page, BUTTON, limit * 1000))
            ? (Date.now() - from) / 1000
            : null;
    };
    await start(page, CLICK_SAY);
    await program(page, [FLAG_HAT, FOREVER]);
    const ten = await secondsUntilShown(14);
    check(
        "動き続ける作品では、10 秒で出る",
        ten !== null && ten > 9 && ten < 12.5,
        ten,
    );
    await start(page, "chat-l4-send-once");
    await program(page, [
        FLAG_HAT,
        {
            opcode: "sensing_askandwait",
            text: { QUESTION: "メッセージを入力" },
        },
    ]);
    check(
        "「聞いて待つ」で待つあいだは出ない（13 秒）",
        (await secondsUntilShown(13)) === null,
    );
    await page.keyboard.press("Enter");
    check("答えると出る", await appears(page, BUTTON));
    await start(page, "chat-l2-timer");
    await program(page, [FLAG_HAT, FOREVER]);
    const fifteen = await secondsUntilShown(19);
    check(
        "チャット 2-2 は 15 秒で出る",
        fifteen !== null && fifteen > 14 && fifteen < 17.5,
        fifteen,
    );
    await page.context().close();
};

const measure = (page) =>
    page.evaluate(
        ([panelSelector, buttonSelector]) => {
            const panel = document.querySelector(panelSelector);
            const rect = panel.getBoundingClientRect();
            const button = document
                .querySelector(buttonSelector)
                .getBoundingClientRect();
            const bar = document
                .querySelector('[data-testid="lesson-task-bar"]')
                .getBoundingClientRect();
            const hint = document
                .querySelector('[data-testid="lesson-task-bar-not-yet-hint"]')
                .getBoundingClientRect();
            const mark = document
                .querySelector('[data-testid="lesson-task-bar-not-yet-mark"]')
                .getBoundingClientRect();
            const help = document
                .querySelector('[data-testid="lesson-task-bar-not-yet-hint"]')
                .parentElement.getBoundingClientRect();
            return {
                markInView: mark.top >= rect.top && mark.bottom <= help.top,
                bar: bar.height,
                buttonInBar:
                    button.left >= bar.left &&
                    button.right <= bar.right &&
                    button.bottom <= bar.bottom,
                panelInWindow:
                    rect.right <= innerWidth && rect.bottom <= innerHeight,
                noScroll:
                    panel.scrollHeight <= panel.clientHeight + 1 &&
                    panel.scrollWidth <= panel.clientWidth + 1,
                hintInPanel:
                    hint.bottom <= rect.bottom && hint.right <= rect.right,
                pageScroll: document.documentElement.scrollWidth > innerWidth,
                task: document
                    .querySelector('[data-testid="lesson-task-bar-task"]')
                    .getBoundingClientRect().width,
            };
        },
        [PANEL, BUTTON],
    );
// 長い文（long）では、パネルの中がスクロールになってよい。印と［ヒントを見る］は、いつも見えている
const checkSize = async (page, name, long) => {
    const m = await measure(page);
    check(
        `${name}: はみ出さない・課題バー 40px`,
        m.bar === 40 &&
            m.buttonInBar &&
            m.panelInWindow &&
            (m.noScroll || long) &&
            m.markInView &&
            m.hintInPanel &&
            !m.pageScroll,
        m,
    );
};

const programmer = async () => {
    const page = await newPage({ viewport: { width: 1300, height: 600 } });
    await load(page);
    const TURN = (degrees) => ({
        opcode: "motion_turnright",
        text: { DEGREES: degrees },
    });
    const GO = (to) => ({ opcode: "motion_goto", text: { TO: to } });
    const chase = (towards) => [
        { opcode: "motion_pointtowards", text: { TOWARDS: towards } },
        { opcode: "motion_movesteps", text: { STEPS: 10 } },
    ];
    const FOREVER = (...inner) => ({ opcode: "control_forever", inner });
    const CATCH = {
        opcode: "control_if",
        condition: {
            opcode: "sensing_touchingobject",
            text: { TOUCHINGOBJECTMENU: "Mouse1" },
        },
        inner: [{ opcode: "looks_say", text: { MESSAGE: "つかまえた！" } }],
    };
    const marked = async (name, words) => {
        if (await appears(page, BUTTON, 13000)) await page.click(BUTTON);
        const text = (await appears(page, MARK))
            ? await page.locator(MARK).innerText()
            : null;
        check(name, Boolean(text) && text.includes(words), text);
        await page.keyboard.press("Escape");
        check(`${name}（まだ「できた！」でない）`, !(await count(page, TOAST)));
    };
    const moveMouse = async () => {
        const box = await page
            .locator('[class*="stage_stage-wrapper_"] canvas')
            .first()
            .boundingBox();
        await page.mouse.move(box.x + box.width / 2 + 90, box.y + 60, {
            steps: 5,
        });
    };

    await start(page, "blocks-l0-change-number");
    await program(page, [FLAG_HAT, TURN(100), GO("_random_")]);
    await flag(page);
    await marked("0-6: 100 に変えた", "に変えて");
    await program(page, [FLAG_HAT, TURN(90), GO("_random_")]);
    await flag(page);
    check("0-6: 90 に変えて旗を押すと「できた！」", await appears(page, TOAST));

    await start(page, "blocks-l2-chase");
    await moveMouse();
    await program(page, [FLAG_HAT, ...chase("_mouse_")]);
    await flag(page);
    await marked("2-1:「ずっと」を忘れ", "ずっと追いかける");
    await moveMouse();
    await program(page, [FLAG_HAT, FOREVER(...chase("_mouse_"))]);
    await flag(page);
    check("2-1: ずっと追いかけると「できた！」", await appears(page, TOAST));

    await start(page, "blocks-l3-catch");
    await program(page, [
        FLAG_HAT,
        FOREVER(...chase("Mouse1"), CATCH),
    ]);
    await flag(page);
    await marked("3-3: ネズミを足し忘れ", "ネズミを足して");
    await page.evaluate(async () => {
        const { vm } = window.smalruby;
        await vm.duplicateSprite(vm.editingTarget.id);
        vm.renameSprite(vm.editingTarget.id, "Mouse1");
    });
    await program(page, [FLAG_HAT, GO("_mouse_")]);
    await moveMouse();
    await flag(page);
    await marked("3-3: ネズミの「ずっと」を忘れ", "ついていく");
    await program(page, [FLAG_HAT, FOREVER(GO("_mouse_"))]);
    await moveMouse();
    await flag(page);
    check("3-3: ネズミがついていくと「できた！」", await appears(page, TOAST));
    await page.context().close();
};

// 出ている質問に答える
const answer = async (page, text) => {
    const input = page.locator('[class*="question_question-input"] input');
    await input.fill(text);
    await input.press("Enter");
    await page.waitForTimeout(300);
};
const stop = (page) => page.evaluate(() => window.smalruby.vm.stopAll());
const markText = async (page) =>
    (await appears(page, MARK)) ? page.locator(MARK).innerText() : null;

const chat = async () => {
    const page = await newPage({ viewport: { width: 1300, height: 600 } });
    await load(page);
    const PARTNER_LINE = byId("lesson-task-bar-not-yet-partner");

    // 1-2: 止まらずに聞き続ける作品
    await start(page, "chat-l1-repeat");
    await page.evaluate(() =>
        window.smalruby.vm.runtime
            .getTargetForStage()
            .createVariable("verify-v", "シマラビのメッセージ", ""),
    );
    const VARIABLE = { VARIABLE: { id: "verify-v", value: "シマラビのメッセージ" } };
    const ask = (question) => ({
        opcode: "sensing_askandwait",
        text: { QUESTION: question },
    });
    const repeat = (question) => [
        FLAG_HAT,
        ask("メッセージを入力"),
        {
            opcode: "control_forever",
            inner: [
                {
                    opcode: "data_setvariableto",
                    fields: VARIABLE,
                    text: { VALUE: { opcode: "sensing_answer" } },
                },
                ask(question),
            ],
        },
    ];
    await program(page, repeat("メッセージを入力"));
    await flag(page);
    await answer(page, "あ");
    await answer(page, "い");
    check("1-2: 2 回答えただけでは出ない", (await count(page, BUTTON)) === 0);
    await answer(page, "う");
    check("1-2: 3 回答えても聞くだけなら出る", await appears(page, BUTTON));
    await page.click(BUTTON);
    const asked = await markText(page);
    check(
        "1-2: 質問に変数を入れ忘れた所に印",
        asked === "(シマラビのメッセージ) と聞いて待つ",
        asked,
    );
    check("1-2: 相手を待つ 1 行は無い", (await count(page, PARTNER_LINE)) === 0);
    await page.screenshot({ path: `${SHOTS}/chat-repeat.png` });
    await page.keyboard.press("Escape");
    await program(page, repeat({ opcode: "data_variable", fields: VARIABLE }));
    await flag(page);
    await answer(page, "あ");
    await answer(page, "い");
    check("1-2: 変数を入れると「できた！」", await appears(page, TOAST));

    // 4-3: 相手を待つ所。始めの作品のまま送って止める
    const receive = (name) => ({
        opcode: "event_whenbroadcastreceived",
        fields: {
            BROADCAST_OPTION: {
                id: "verify-m",
                value: name,
                variableType: "broadcast_msg",
            },
        },
    });
    const sendAndStop = async () => {
        await flag(page);
        await page.waitForTimeout(300);
        await answer(page, "やあ");
        await stop(page);
        await appears(page, BUTTON);
        await page.click(BUTTON);
        return markText(page);
    };
    await start(page, "chat-l4-both-ways");
    const waiting = await sendAndStop();
    check(
        "4-3: 受け取る所に印",
        waiting === "メッセージ「シマネコのメッセージ」を受け取ったら",
        waiting,
    );
    check(
        "4-3: 相手から送ってもらう 1 行",
        (await count(page, PARTNER_LINE)) === 1 &&
            (await page.locator(PARTNER_LINE).innerText()) ===
                "相手（練習相手）から送ってもらおう。",
    );
    await page.screenshot({ path: `${SHOTS}/chat-partner.png` });
    await page.keyboard.press("Escape");

    // 役を変えて始めなおす
    await page.click(byId("lesson-task-bar-role-shimacat"));
    await page.waitForTimeout(1500);
    if (await count(page, byId("confirm-dialog-confirm")))
        await page.click(byId("confirm-dialog-confirm"));
    await page.waitForTimeout(1500);
    check("4-3: 役を変えると、ボタンは消える", (await count(page, BUTTON)) === 0);
    const swapped = await sendAndStop();
    check(
        "4-3: シマネコの役でも、同じ意味の所に印",
        swapped === "メッセージ「シマラビのメッセージ」を受け取ったら",
        swapped,
    );
    await page.keyboard.press("Escape");

    // 保存した作品を読みこんで続ける（スプライトの id が変わる）
    await page.evaluate(async () => {
        const { vm } = window.smalruby;
        await vm.loadProject(vm.toJSON());
        const other = vm.runtime.targets.find(
            (t) => !t.isStage && t.id !== vm.editingTarget.id,
        );
        vm.setEditingTarget(other.id);
        vm.runtime
            .getTargetForStage()
            .createVariable("verify-m", "シマラビのメッセージ", "broadcast_msg");
    });
    await page.waitForTimeout(800);
    const NAME = "シマラビのメッセージ";
    await program(page, [
        receive(NAME),
        {
            opcode: "looks_say",
            text: {
                MESSAGE: {
                    opcode: "meshV2_getSensorValue",
                    text: { NAME },
                },
            },
        },
    ]);
    await page.waitForTimeout(500);
    const send = page.locator(byId("lesson-practice-partner-button")).first();
    if (!(await count(page, byId("lesson-practice-partner-button"))))
        await page.click(byId("lesson-practice-partner-open"));
    await send.click();
    check(
        "4-3: 読みこんで続け、相手から届くと「できた！」",
        await appears(page, TOAST),
    );
    await page.screenshot({ path: `${SHOTS}/chat-done.png` });
    await page.context().close();
    await chatNames();
};

// 5-1・5-5: 送る ▼・受け取る ▼ を、もう 1 人の名前にまちがえる（2 つの役で、同じ意味の言葉に印が付く）
const chatNames = async () => {
    const page = await newPage({ viewport: { width: 1300, height: 600 } });
    await load(page);
    const PARTNER_LINE = byId("lesson-task-bar-not-yet-partner");
    // 送る（押したスクリプト）は編集中のスプライト、受け取るのはもう 1 つのスプライトに入れる
    const field = async (name) => ({
        BROADCAST_OPTION: {
            id: await page.evaluate((value) => {
                const stage = window.smalruby.vm.runtime.getTargetForStage();
                const old = stage.lookupBroadcastByInputValue(value);
                if (old) return old.id;
                stage.createVariable(`verify-${value}`, value, "broadcast_msg");
                return `verify-${value}`;
            }, name),
            value: name,
            variableType: "broadcast_msg",
        },
    });
    const sending = async (...names) => {
        const list = [HAT];
        for (const name of names)
            list.push({
                opcode: "event_broadcast",
                text: {
                    BROADCAST_INPUT: {
                        opcode: "event_broadcast_menu",
                        fields: await field(name),
                    },
                },
            });
        await program(page, list);
        await page.waitForTimeout(300);
    };
    const otherSprite = async () => {
        await page.evaluate(() => {
            const { vm } = window.smalruby;
            vm.setEditingTarget(
                vm.runtime.targets.find(
                    (t) => !t.isStage && t.id !== vm.editingTarget.id,
                ).id,
            );
        });
        await page.waitForTimeout(500);
    };
    const receiving = async (name) => {
        await otherSprite();
        await program(page, [
            {
                opcode: "event_whenbroadcastreceived",
                fields: await field(name),
            },
            SAY,
        ]);
        await otherSprite();
    };
    // 編集中のスプライトをステージで押し、［どこがまだ？］を開いて、印と ✓ の言葉を読む
    const run = async () => {
        const { x, y } = await page.evaluate(() => {
            const { editingTarget } = window.smalruby.vm;
            editingTarget.goToFront();
            return { x: editingTarget.x, y: editingTarget.y };
        });
        const box = await page
            .locator('[class*="stage_stage-wrapper_"] canvas')
            .first()
            .boundingBox();
        await page.mouse.click(
            box.x + box.width * (0.5 + x / 480),
            box.y + box.height * (0.5 - y / 360),
        );
        await page.waitForTimeout(500);
        if (!(await appears(page, BUTTON))) return { mark: "ボタンが無い" };
        await page.click(BUTTON);
        const mark = await markText(page);
        // ✓ の付いた言葉（data-words）
        const done = await page
            .locator(byId("lesson-task-bar-done"))
            .evaluateAll((all) => all.map((el) => el.dataset.words));
        const line = await count(page, PARTNER_LINE);
        return { mark, done, line };
    };
    const close = async () => {
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
    };
    for (const [id, tag, suffix, send, receive] of [
        ["chat-l5-read-receipt", "5-1", "がよんだ", "を送り", "「@」を受け取ったら"],
        ["chat-l5-stamp", "5-5", "のスタンプ", "を送る", "「@」を受け取ったら"],
    ])
        for (const [role, me, you] of [
            ["shimaraby", "シマラビ", "シマネコ"],
            ["shimacat", "シマネコ", "シマラビ"],
        ]) {
            const at = `${tag}（${me}の役）`;
            const [mine, theirs] = [`${me}${suffix}`, `${you}${suffix}`];
            const sendWord = `メッセージ「${mine}」${send}`;
            const receiveWord = receive.replace("@", theirs);
            await start(page, id);
            await page.click(byId(`lesson-task-bar-role-${role}`));
            await page.waitForTimeout(1500);
            if (await count(page, byId("confirm-dialog-confirm")))
                await page.click(byId("confirm-dialog-confirm"));
            await page.waitForTimeout(1500);
            const hasDone = ({ done = [] }) => done.includes(sendWord);
            // 押したことは数えられていて、送るだけが「まだ」
            const onlySendIsLeft = (one) =>
                Boolean(one.done) && one.done.some((text) => text.includes("押したら")) && !hasDone(one);

            await receiving(theirs);
            await sending(theirs);
            let now = await run();
            // 5-1 は、課題の文の始め（相手のメッセージを言ったあと…）が先に「まだ」なので、送る言葉の ✓ で見る
            check(
                `${at}: 相手の名前を送ると、送るは「まだ」`,
                onlySendIsLeft(now) &&
                    (tag === "5-1" || (now.mark === sendWord && now.line === 0)),
                now,
            );
            await page.screenshot({ path: `${SHOTS}/chat-send-${tag}-${role}.png` });
            await close();

            await sending(mine, theirs);
            now = await run();
            check(`${at}: 両方の名前を送っても「まだ」`, onlySendIsLeft(now), now);
            await close();

            await receiving(mine);
            await sending(mine);
            now = await run();
            check(
                `${at}: 受け取る ▼ だけのまちがいでは、送るは ✓`,
                hasDone(now) && (tag === "5-1" || now.mark === receiveWord),
                now,
            );
            await page.screenshot({ path: `${SHOTS}/chat-receive-${tag}-${role}.png` });
            await close();

            await receiving(theirs);
            await sending(theirs);
            now = await run();
            check(`${at}: 正しく送ったあとで相手の名前に変えると「まだ」に戻る`, onlySendIsLeft(now), now);
            await close();
        }
    await page.context().close();
};

// 文が長く、パネルの中がスクロールになることがあるもの
const LONG = new Set([
    "chat-l4-group",
    "chat-l5-read-receipt",
    "chat-l5-auto-reply",
]);
const sizes = async () => {
    const wide = { ja: "pc", "ja-Hira": "hira", en: "en" };
    for (const phone of [false, true]) {
        const page = await newPage(
            phone
                ? {
                      viewport: { width: 667, height: 320 },
                      hasTouch: true,
                      isMobile: true,
                  }
                : { viewport: { width: 1300, height: 600 } },
        );
        for (const locale of Object.keys(wide)) {
            await load(page, locale);
            for (const [id, tag] of [
                [CLICK_SAY, "2"],
                [LOCAL_MESSAGE, "L"],
                // 文が 2 行のもの（始めのプログラムのまま・何も作らずに、旗を押す）
                ["blocks-l0-change-number", "N"],
                ["blocks-l3-catch", "C"],
                ["chat-l4-send-once", "R"],
                // 相手を待つ 1 行の付くもの（いちばん長い文も）
                ["chat-l5-read-receipt", "P"],
                ["chat-l5-auto-reply", "A"],
                // 印が文の終わりのほうに付くもの
                ["chat-l4-group", "G"],
            ]) {
                if (!phone)
                    await page.setViewportSize({ width: 1300, height: 600 });
                await start(page, id);
                if (id === CLICK_SAY)
                    await program(page, [
                        HAT,
                        { ...SAY, text: { ...SAY.text, SECS: 0.1 } },
                    ]);
                if (id === LOCAL_MESSAGE) {
                    // スプライトを 2 つにし、聞いて終わるところまで作る（3 つめの言葉がまだ）
                    await page.evaluate(() => {
                        const { vm } = window.smalruby;
                        return vm.duplicateSprite(vm.editingTarget.id);
                    });
                    await program(page, [
                        FLAG_HAT,
                        {
                            opcode: "sensing_askandwait",
                            text: { QUESTION: "メッセージを入力" },
                        },
                    ]);
                }
                await flag(page);
                if (id === LOCAL_MESSAGE)
                    await page
                        .locator('[class*="question_question-input"] input')
                        .press("Enter");
                // 答えを待ち続ける作品は、止める
                if (/^chat-l[45]/.test(id)) {
                    await page.waitForTimeout(300);
                    await stop(page);
                }
                await appears(page, BUTTON);
                if (phone) await page.tap(BUTTON);
                else await page.click(BUTTON);
                await appears(page, MARK);
                const views = phone
                    ? [["sp", null]]
                    : [
                          ["pc", null],
                          ["tab", { width: 1024, height: 600 }],
                      ];
                for (const [view, size] of views) {
                    if (size) await page.setViewportSize(size);
                    await page.waitForTimeout(200);
                    await checkSize(
                        page,
                        `${view} ${locale} ${id}`,
                        LONG.has(id),
                    );
                    await page.screenshot({
                        path: `${SHOTS}/${view}${tag}-${locale}.png`,
                    });
                }
                if (phone && id === CLICK_SAY) {
                    await page.tap(BUTTON);
                    check(
                        `タッチで閉じる（${locale}）`,
                        (await count(page, PANEL)) === 0,
                    );
                    await page.tap(BUTTON);
                    await page.touchscreen.tap(600, 280);
                    await page.waitForTimeout(200);
                    check(
                        `タッチで外を押すと閉じる（${locale}）`,
                        (await count(page, PANEL)) === 0,
                    );
                }
            }
        }
        await page.context().close();
    }
};

for (const part of PARTS) await { flow, keys, time, programmer, chat, names: chatNames, sizes }[part]();
await browser.close();
console.log(failures ? `NG ${failures} 件` : "すべて OK");
process.exit(failures ? 1 : 0);
