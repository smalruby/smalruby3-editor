// メッシュブーストモード（#5223）を、3 人のグループで、本物の画面・作品・サーバー（stg）を通して確かめる。
// 送りの回数は、ブラウザが実際に出した通信を数える。クラスの API だけは使わない（参加は localStorage に書く）。
//
// 使い方（場面と通信ごとに別のグループ。画面を 3 つ開いて 2.6 GB ほど使うので、同時に流さない）:
//   BASE_URL=https://preview.smalruby.app/<slug>/ SCENARIO=quiet MODE=websocket node verify-mesh-boost-group.mjs
//   SCENARIO: quiet    入らないこと（1 分半。「全画面でない」は、ほかの場面の始めで見る）
//             vars     変数だけの作品の速さ・古い値が残らないこと（1 分半）
//             messages メッセージの作品の速さ・最後の値が届くこと（1 分半）
//             end      3 分で終わり、また入らないこと（4 分）
//   MODE: websocket / polling
// ブーストの無い版の URL を渡すと、ブーストの確かめを飛ばして回数だけを出す（前と比べるため）。
import { mkdirSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';

const BASE_URL = process.env.BASE_URL || 'http://localhost:8601/';
const MODE = process.env.MODE || 'websocket';
const SCENARIO = process.env.SCENARIO || 'vars';
if (!['quiet', 'vars', 'messages', 'end'].includes(SCENARIO) || !['websocket', 'polling'].includes(MODE)) {
    console.log(`SCENARIO か MODE の名前が違う: ${SCENARIO} / ${MODE}`);
    process.exit(1);
}
const OUT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '.screenshots');
mkdirSync(OUT_DIR, { recursive: true });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const report = { mode: MODE, scenario: SCENARIO, checks: [], rates: {} };
const check = (name, ok, detail = '') => {
    if (!ok) failed = true;
    report.checks.push({ name, ok: !!ok, detail: String(detail) });
    console.log(`${ok ? '✓' : '✗'} [${MODE}/${SCENARIO}] ${name} ${detail}`);
};

// ---- 作品 ------------------------------------------------------------------
// キーで動きを切りかえる。変数 x はすべてのスプライト用（メッシュで送られる）、ほかはスプライトだけの変数。

const KEYS = { vars: '1', messages: '2', slow: '3', sameValue: '4', sameMessage: '5', idle: '6', stop: '0' };

const buildProject = (base) => {
    const project = JSON.parse(base);
    const stage = project.targets.find((t) => t.isStage);
    const player = project.targets.find((t) => !t.isStage);
    stage.variables = { x: ['x', 0] };
    stage.broadcasts = { move: 'move', same: 'same' };
    let count = 0;
    const script = (target, list) => {
        const add = (block, parent) => {
            const id = `b${count++}`;
            const { substack, ...rest } = block;
            target.blocks[id] = {
                next: null,
                inputs: {},
                fields: {},
                shadow: false,
                topLevel: !parent,
                ...(parent ? {} : { x: 0, y: 0 }),
                ...rest,
                parent,
            };
            if (substack) target.blocks[id].inputs.SUBSTACK = [2, chain(substack, id)];
            if (block.report) {
                const [input, reporter] = block.report;
                delete target.blocks[id].report;
                target.blocks[id].inputs[input] = [3, add(reporter, id), [10, '']];
            }
            return id;
        };
        const chain = (blocks, parent) => {
            const ids = [];
            blocks.forEach((block, i) => ids.push(add(block, i ? ids[i - 1] : parent)));
            ids.forEach((id, i) => (target.blocks[id].next = ids[i + 1] || null));
            return ids[0];
        };
        chain(list, null);
    };
    const key = (k) => ({ opcode: 'event_whenkeypressed', fields: { KEY_OPTION: [k, null] } });
    const stopOthers = {
        opcode: 'control_stop',
        fields: { STOP_OPTION: ['other scripts in sprite', null] },
        mutation: { tagName: 'mutation', children: [], hasnext: 'true' },
    };
    const forever = (...substack) => ({ opcode: 'control_forever', substack });
    const seconds = (n) => ({ opcode: 'control_wait', inputs: { DURATION: [1, [5, String(n)]] } });
    const change = (id) => ({
        opcode: 'data_changevariableby',
        inputs: { VALUE: [1, [4, '1']] },
        fields: { VARIABLE: [id, id] },
    });

    player.variables = { n: ['n', 0] };
    player.blocks = {};
    script(player, [key(KEYS.vars), stopOthers, forever(change('x'))]);
    script(player, [
        key(KEYS.messages),
        stopOthers,
        forever(change('n'), {
            opcode: 'meshV2_broadcastWithValue',
            inputs: { BROADCAST_INPUT: [1, [11, 'move', 'move']], VALUE: [3, [12, 'n', 'n'], [10, '']] },
        }),
    ]);
    script(player, [key(KEYS.slow), stopOthers, forever(change('x'), seconds(1))]);
    script(player, [
        key(KEYS.sameValue),
        stopOthers,
        forever({ opcode: 'data_setvariableto', inputs: { VALUE: [1, [10, '5']] }, fields: { VARIABLE: ['x', 'x'] } }),
    ]);
    script(player, [
        key(KEYS.sameMessage),
        stopOthers,
        forever({ opcode: 'event_broadcast', inputs: { BROADCAST_INPUT: [1, [11, 'same', 'same']] } }),
    ]);
    // 操作から 30 秒すぎてから、よく変わり始める
    script(player, [key(KEYS.idle), stopOthers, seconds(33), forever(change('x'))]);
    script(player, [key(KEYS.stop), stopOthers]);

    const watcher = JSON.parse(JSON.stringify(player));
    Object.assign(watcher, { name: 'みる人', layerOrder: 2, blocks: {} });
    watcher.variables = { seenX: ['見えた x', ''], seenN: ['届いた値', ''] };
    script(watcher, [
        { opcode: 'event_whenflagclicked' },
        forever({
            opcode: 'data_setvariableto',
            fields: { VARIABLE: ['見えた x', 'seenX'] },
            report: ['VALUE', { opcode: 'meshV2_getSensorValue', inputs: { NAME: [1, [10, 'x']] } }],
        }),
    ]);
    script(watcher, [
        { opcode: 'event_whenbroadcastreceived', fields: { BROADCAST_OPTION: ['move', 'move'] } },
        {
            opcode: 'data_setvariableto',
            fields: { VARIABLE: ['届いた値', 'seenN'] },
            report: ['VALUE', { opcode: 'meshV2_messageValue' }],
        },
    ]);
    project.targets = [stage, player, watcher];
    project.monitors = [];
    project.extensions = ['meshV2'];
    return JSON.stringify(project);
};

// ---- 1 人分の画面 ------------------------------------------------------------

const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const browser = await chromium.launch({
    ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}),
    headless: process.env.HEADLESS !== 'false',
    channel: process.env.CHANNEL || undefined,
});

// 本物のクラスの参加コードと重ならない、この回だけの値
const domain = `boost-${Date.now().toString(36)}`;

const openPerson = async (seat, joined) => {
    const context = await browser.newContext({ viewport: { width: 1024, height: 600 } });
    const page = await context.newPage();
    const person = { seat, page, sent: [], delivered: 0, x: 300 };
    page.on('pageerror', (error) => check(`${seat} 番の画面のエラーが無い`, false, error.message));
    await page.route('**/classrooms/**', (route) => route.fulfill({ json: { valid: true } }));
    // .env に宛先が無いビルドは、本番の宛先を使う。stg のほかへは送らない
    await page.route('**/graphql', (route) => {
        const { hostname } = new URL(route.request().url());
        if (hostname.startsWith('stg.')) return route.continue();
        console.log(`stg ではない宛先なので止めた: ${hostname}`);
        process.exit(1);
    });
    page.on('request', (request) => {
        if (request.method() !== 'POST' || !request.url().endsWith('/graphql')) return;
        const { query = '', variables = {} } = request.postDataJSON() || {};
        const name = (/\b(reportDataByNode|fireEventsByNode|recordEventsByNode|pollGroupData|listGroupStatuses|\w*[hH]eartbeat)\b/.exec(
            query.slice(query.indexOf('{')),
        ) || ['ほか'])[0];
        person.sent.push({ name, at: Date.now(), events: (variables.events || []).length });
    });
    page.on('websocket', (socket) =>
        socket.on('framereceived', ({ payload }) => {
            if (String(payload).includes('"type":"data"')) person.delivered++;
        }),
    );
    await page.addInitScript(
        ([session, mesh]) => {
            if (window.top !== window) return;
            window.localStorage.setItem('mesh_v2_domain', mesh);
            if (session) window.localStorage.setItem('smalruby:classroom', JSON.stringify(session));
        },
        [
            joined && {
                classroomId: 'c1',
                className: '技術',
                assignmentName: 'メッシュ',
                joinCode: domain,
                role: 'student',
                seatNumber: seat,
                memberId: `seat-0${seat}`,
                sessionToken: 'stub',
                joinedAt: new Date().toISOString(),
            },
            domain,
        ],
    );
    const url = new URL(BASE_URL);
    // force_polling は、mesh_polling しか読まない版でも動くように両方を渡す
    const polling = MODE === 'polling' ? '&force_polling=1&mesh_polling=1' : '';
    url.search = `?no_beforeunload=1&locale=ja&tab=ruby&class_hours=sun-sat%2000:00-24:00${polling}`;
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.smalruby && window.smalruby.vm, null, { timeout: 60000 });
    const base = await page.evaluate(() => window.smalruby.vm.toJSON());
    await page.evaluate(async (json) => {
        const { vm } = window.smalruby;
        await vm.loadProject(json);
        window.mesh = vm.runtime.peripheralExtensions.meshV2;
        window.service = window.mesh.meshService;
        window.hasBoost = !!window.service.getBoostStatus;
        window.boostChanges = [];
        vm.runtime.on('MESH_V2_BOOST_CHANGED', ({ state }) => window.boostChanges.push({ state, at: Date.now() }));
    }, buildProject(base));

    person.eval = (fn, arg) => page.evaluate(fn, arg);
    person.press = async (key) => {
        await page.evaluate(() => document.activeElement && document.activeElement.blur());
        await page.keyboard.press(key, { delay: 80 });
    };
    person.moveMouse = async () => {
        person.x = person.x === 300 ? 340 : 300;
        await page.mouse.move(person.x, 300);
    };
    person.fullScreen = () => page.locator('[class*="stage-header_right-section"] button').click();
    person.state = () => page.evaluate(() => (window.hasBoost ? window.service.getBoostStatus().state : 'なし'));
    person.seen = () =>
        page.evaluate(() => {
            const targets = window.smalruby.vm.runtime.targets;
            const vars = (i) => Object.values(targets[i].variables);
            const get = (name) => targets.flatMap((_t, i) => vars(i)).find((v) => v.name === name);
            return {
                x: String(get('x').value),
                n: String(get('n').value),
                seenX: String(get('見えた x').value),
                seenN: String(get('届いた値').value),
                ownX: window.service.getRemoteVariable('x'),
            };
        });
    return person;
};

const connectAll = async (people) => {
    const [host, ...members] = people;
    const connected = (p) =>
        p.page.waitForFunction(() => window.mesh.connectionState === 'connected', null, { timeout: 40000 });
    for (const p of people) await p.eval((d) => window.mesh.setDomain(d), domain);
    await host.eval(() => window.smalruby.vm.connectPeripheral('meshV2', 'meshV2_host'));
    await connected(host);
    await Promise.all(
        members.map(async (p) => {
            await p.eval(async () => {
                const { vm } = window.smalruby;
                for (let i = 0; i < 20 && !(window.mesh.discoveredGroups || []).length; i++) {
                    vm.scanForPeripheral('meshV2');
                    await new Promise((r) => setTimeout(r, 1000));
                }
                vm.connectPeripheral('meshV2', window.mesh.discoveredGroups[0].id);
            });
            await connected(p);
        }),
    );
    const modes = await Promise.all(people.map((p) => p.eval(() => window.service.useWebSocket)));
    check('3 人とも、ねらった通信でつながる', modes.every((ws) => ws === (MODE === 'websocket')), modes);
    // ふだんの読む間隔はサーバーが決める（stg と本番で違う）
    report.pollingIntervalSeconds = await host.eval(() => window.service.pollingIntervalSeconds);
    if (MODE === 'polling') console.log(`  ふだんの読む間隔: ${report.pollingIntervalSeconds} 秒`);
    await wait(MODE === 'websocket' ? 7000 : 1000); // つないだ直後は配信されないことがある（#4663）
    await Promise.all(people.map((p) => p.eval(() => window.smalruby.vm.greenFlag())));
};

// ---- 測る ------------------------------------------------------------------

// 通信 1 回の重さ。docs/mesh-v2/cost.md の単価の比だけを使う（リクエスト 1 回 = 1）
const REQUEST = 1;
const DELIVERY = 0.5;
const READ_UNIT = 0.07125;
const WRITE_UNIT = 0.35625;
const LAMBDA = 0.0925;
const weightOf = ({ name, events }) => {
    if (name === 'fireEventsByNode') return REQUEST;
    if (name === 'recordEventsByNode') return REQUEST + LAMBDA + READ_UNIT + WRITE_UNIT * events;
    if (name === 'pollGroupData') return REQUEST + READ_UNIT * 2;
    if (name === 'listGroupStatuses') return REQUEST + READ_UNIT;
    return REQUEST + READ_UNIT + WRITE_UNIT; // 変数・ハートビート
};
const round = (n) => Math.round(n * 100) / 100;

/** 決まった時間のあいだの、1 人 1 秒あたりの回数。moving の人はマウスを動かし続ける。 */
const measure = async (label, people, ms, moving = []) => {
    const before = people.map((p) => ({ sent: p.sent.length, delivered: p.delivered }));
    const start = Date.now();
    while (Date.now() - start < ms) {
        await Promise.all(moving.map((p) => p.moveMouse()));
        await wait(Math.min(1000, Math.max(0, ms - (Date.now() - start))));
    }
    const seconds = (Date.now() - start) / 1000;
    const result = await Promise.all(
        people.map(async (p, i) => {
            const sent = p.sent.slice(before[i].sent);
            const per = (...names) => round(sent.filter(({ name }) => names.includes(name)).length / seconds);
            const wanted = await p.eval(() => (window.hasBoost ? window.service.getWantedSendCounts() : null));
            return {
                番号: p.seat,
                送りたかった: wanted ? round(wanted.reduce((a, b) => a + b, 0) / Math.max(1, wanted.length)) : '-',
                変数: per('reportDataByNode'),
                メッセージ: per('fireEventsByNode', 'recordEventsByNode'),
                読む: per('pollGroupData', 'listGroupStatuses'),
                届いた: round((p.delivered - before[i].delivered) / seconds),
                重さ: round((sent.reduce((a, s) => a + weightOf(s), 0) + (p.delivered - before[i].delivered) * DELIVERY) / seconds),
            };
        }),
    );
    report.rates[label] = result;
    console.log(`  ${label}（${round(seconds)} 秒）`);
    result.forEach((r) => console.log(`    ${JSON.stringify(r)}`));
    return result;
};
const sum = (rates, key) => rates.reduce((a, r) => a + r[key], 0);
const statesOf = (people) => Promise.all(people.map((p) => p.state()));
const pressAll = (people, key) => Promise.all(people.map((p) => p.press(key)));

const people = [];
try {
    const opened = await Promise.all([1, 2, 3].map((seat) => openPerson(seat, !(SCENARIO === 'quiet' && seat === 3))));
    people.push(...opened);
    const [p1, p2, p3] = people;
    await connectAll(people);
    const hasBoost = await p1.eval(() => window.hasBoost);
    if (!hasBoost) console.log('  ブーストの無い版なので、回数だけを出す');

    if (SCENARIO === 'quiet') {
        await Promise.all(people.map((p) => p.fullScreen()));
        await p2.press(KEYS.idle);
        await p1.press(KEYS.slow);
        await p3.press(KEYS.vars);
        await wait(2000);
        await measure('1番=1 秒に 1 回の変化 / 2番=まだ動かない / 3番=課題の外で変数', people, 16000, [p1, p3]);
        await p1.press(KEYS.sameValue);
        await p3.press(KEYS.messages);
        await wait(2000);
        await measure('1番=同じ値のずっと / 2番=まだ動かない / 3番=課題の外でメッセージ', people, 14000, [p1, p3]);
        await p1.press(KEYS.sameMessage);
        await wait(2000);
        await measure('1番=同じメッセージのずっと / 2番=30 秒操作なしで変数 / 3番=課題の外でメッセージ', people, 16000, [p1, p3]);
        // 作品が動いていないと、「入らない」を確かめたことにならない
        const sending = Object.values(report.rates).map((rates) => rates.map((r) => r.変数 + r.メッセージ >= 0.5));
        const isRunning = sending.every(([first, , third]) => first && third) && sending[2][1];
        check('どの場面の作品も動いて、送っている', isRunning, JSON.stringify(sending));
        if (hasBoost) {
            const changes = await Promise.all(people.map((p) => p.eval(() => window.boostChanges.length)));
            check('どれでも入らない', changes.every((n) => n === 0), await statesOf(people));
            // 条件の見落としで「入らない」になっていないかを、条件をそろえると入ることで確かめる
            const start = Date.now();
            for (let i = 0; i < 40 && (await p2.state()) !== 'boosting'; i++) {
                await p2.moveMouse();
                await wait(250);
            }
            check('操作すると、すぐに入る', (await p2.state()) === 'boosting', `${Date.now() - start}ms`);
        }
        for (const p of people) {
            const { 変数, メッセージ } = Object.values(report.rates)
                .map((rates) => rates[p.seat - 1])
                .reduce((a, b) => ({ 変数: Math.max(a.変数, b.変数), メッセージ: Math.max(a.メッセージ, b.メッセージ) }));
            check(`${p.seat}番の送りは 1 秒に 1 回まで`, 変数 <= 1.15 && メッセージ <= 1.15, `${変数} / ${メッセージ}`);
        }
    } else {
        const isMessages = SCENARIO === 'messages';
        const key = isMessages ? KEYS.messages : KEYS.vars;
        const column = isMessages ? 'メッセージ' : '変数';

        // 1 番だけが速く変えて止めたあと、全員に最後の値が見えるか
        const checkLast = async (label) => {
            await pressAll(people, KEYS.stop);
            await wait(MODE === 'websocket' ? 3000 : 5000);
            const results = [];
            for (let i = 0; i < 3; i++) {
                await p1.press(key);
                await wait(2200 + i * 170);
                await p1.press(KEYS.stop);
                await wait(MODE === 'websocket' ? 2500 : 4500);
                const seen = await Promise.all(people.map((p) => p.seen()));
                const last = isMessages ? seen[0].n : seen[0].x;
                results.push({ last, seen: seen.map((s) => (isMessages ? s.seenN : s.seenX)) });
            }
            // キーが効かずに値が動いていないと、古い値のままでもそろって見える
            const isMoving = new Set(results.map(({ last }) => last)).size === results.length;
            const isSame = results.every(({ last, seen }) => seen.every((v) => v === last));
            check(label, isMoving && isSame, JSON.stringify(results));
        };

        // 全画面でないあいだは入らない（3 人の操作はある）
        await pressAll(people, key);
        await wait(2000);
        const normal = await measure('ふだん（全画面でない）', people, SCENARIO === 'end' ? 8000 : 15000, people);
        if (hasBoost) check('全画面でなければ入らない', (await statesOf(people)).every((s) => s === 'idle'));
        if (SCENARIO !== 'end') await checkLast('ふだん: 止めたあと、全員に最後の値が見える');
        await pressAll(people, KEYS.stop);

        if (hasBoost) {
            await wait(11000); // 直近 10 秒の数えを空にしてから全画面にする（残っていると、その場で入る）
            await p1.fullScreen();
            const start = Date.now();
            await pressAll(people, key);
            while (Date.now() - start < 30000 && (await p1.state()) !== 'boosting') {
                await p1.moveMouse();
                await wait(200);
            }
            const [enteredAt] = await p1.eval(() => window.boostChanges.map(({ at }) => at));
            check('10 秒ほどで自動で入る', enteredAt - start > 6000 && enteredAt - start < 12500, `${enteredAt - start}ms`);
            report.wantedAtEntry = await p1.eval(() => window.service.getWantedSendCounts());
            const before = p1.sent.filter((s) => s.at >= start + 1000 && s.at < enteredAt);
            const actual = before.filter(({ name }) => /reportData|EventsByNode/.test(name)).length;
            const rate = round(actual / ((enteredAt - start - 1000) / 1000));
            check('入るまでの実際の送りは 1 秒に 1 回ほど', rate <= 1.3, `実際 ${rate} / 送りたかった ${report.wantedAtEntry}`);
            const joined = people.map((p) =>
                p.page.waitForFunction(() => window.service.isBoosting(), null, { timeout: 15000 }).then(
                    () => true,
                    () => false,
                ),
            );
            check('ほかの 2 人も速くなる', (await Promise.all(joined)).every(Boolean));
            check('1 番の全画面にロケットが出る', await p1.page.locator('[data-testid="mesh-boost-boosting"]').isVisible());
            check('全画面でない人の画面には出ない', (await p2.page.locator('[data-testid^="mesh-boost-"]').count()) === 0);
            await p1.page.screenshot({ path: resolve(OUT_DIR, `boost-group-${MODE}-${SCENARIO}.png`) });

            await wait(1000);
            const boosted = await measure('ブースト中', people, SCENARIO === 'end' ? 8000 : 15000);
            const times = round(sum(boosted, column) / sum(normal, column));
            report.times = { 送り: times, 重さ: round(sum(boosted, '重さ') / sum(normal, '重さ')) };
            check('送りが 4.5 倍以上', times >= 4.5, JSON.stringify(report.times));
            check('1 秒に 5 回をこえない', boosted.every((r) => r[column] <= 5.3));

            if (SCENARIO === 'end') {
                // だれも操作しないまま、動かし続けて待つ
                while (Date.now() - enteredAt < 190000 && (await statesOf(people)).includes('boosting')) await wait(1000);
                const ends = await Promise.all(
                    people.map((p) => p.eval(() => (window.boostChanges.find(({ state }) => state === 'resting') || {}).at)),
                );
                const lengths = ends.map((at) => at - enteredAt);
                check('3 分で全員が休みになる', lengths.every((ms) => ms > 178000 && ms < 184000), `${lengths}ms`);
                check('休み中のロケットが出る', await p1.page.locator('[data-testid="mesh-boost-resting"]').isVisible());
                await wait(3000);
                const rest = await measure('休み中（1 番は操作を続ける）', people, 25000, [p1]);
                check('元の速さに戻る', rest.every((r) => r[column] <= 1.15));
                check('操作していても、また入らない', (await statesOf(people)).every((s) => s === 'resting'));
            } else {
                await checkLast('ブースト中: 止めたあと、全員に最後の値が見える');
                check('確かめているあいだ、ずっとブースト中', (await statesOf(people)).every((s) => s === 'boosting'));
            }
        }
    }
    check('だれも切断されない', (await Promise.all(people.map((p) => p.eval(() => window.mesh.connectionState)))).every((s) => s === 'connected'));
} catch (error) {
    check('途中で止まった', false, error.stack);
} finally {
    // ホストが抜けると、グループはサーバーから消える
    for (const p of people.slice().reverse()) await p.eval(() => window.service.leaveGroup()).catch(() => {});
    await browser.close();
}
writeFileSync(resolve(OUT_DIR, `boost-group-${MODE}-${SCENARIO}.json`), JSON.stringify(report, null, 2));
process.exit(failed ? 1 : 0);
