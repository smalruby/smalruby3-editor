// メッシュの確認を、ホストの Chrome（headful）で人間に見せながら行う道具。
// 使い方の正は .claude/rules/scratch-gui/mesh.md の「人間に見せる確認」。
// ホストの Playwright MCP（playwright-headful）の browser_run_code_unsafe の code に、このファイルの中身をそのまま渡す。
// ホストの Claude が、ホスト用の clone で使う（コンテナからホストの Chrome は使えない）。
// 道具は browser.__rc に残り、次の呼び出しで rc.openMove() などを呼べる。
async (page) => {
    const br = page.context().browser();
    if (br.__rc) return '前の道具が残っている。rc.close() で片づけてから入れ直す';
    const SCALE = 0.5; // 画面の縮小。小さいほど俯瞰できる
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const scr = await page.evaluate(() => [screen.availLeft, screen.availTop, screen.availWidth, screen.availHeight]);
    const W = Math.floor(scr[2] / 2);
    const H = Math.floor(scr[3] / 2);
    const slots = { 1: [0, 0], 2: [W, 0], 3: [0, H], 4: [W, H] };
    const rc = (br.__rc = { P: {}, bad: [], shots: {}, log: [], hist: {}, wait, slow: 900 });
    rc.domain = `rc${Date.now().toString(36).slice(-6)}`;
    rc.dev = 'https://preview.smalruby.app/develop/';

    // ---- 作品: 1 秒ごとに「自分が送った数」を変数 x<番号> とメッセージ m<番号> で送り、届いたものをステージに出す ----
    rc.build = (base, me) => {
        const p = JSON.parse(base);
        const stage = p.targets.find((t) => t.isStage);
        const sp = p.targets.find((t) => !t.isStage);
        const others = [1, 2, 3].filter((j) => j !== me);
        stage.variables = { [`gx${me}`]: [`x${me}`, 0] };
        stage.broadcasts = { m1: 'm1', m2: 'm2', m3: 'm3' };
        sp.variables = { n: ['自分が送った数', 0] };
        for (const j of others) {
            sp.variables[`r${j}`] = [`${j}番からのメッセージ`, 'まだ'];
            sp.variables[`s${j}`] = [`${j}番の変数`, ''];
            sp.variables[`c${j}`] = [`回数${j}`, 0];
        }
        sp.blocks = {};
        let c = 0;
        const add = (b, parent) => {
            const id = `b${c++}`;
            const { substack, report, ...rest } = b;
            sp.blocks[id] = { next: null, inputs: {}, fields: {}, shadow: false, topLevel: !parent, ...rest, parent };
            if (substack) sp.blocks[id].inputs.SUBSTACK = [2, chain(substack, id)];
            if (report) sp.blocks[id].inputs[report[0]] = [3, add(report[1], id), [10, '']];
            return id;
        };
        const chain = (list, parent) => {
            const ids = [];
            list.forEach((b, i) => ids.push(add(b, i ? ids[i - 1] : parent)));
            ids.forEach((id, i) => {
                sp.blocks[id].next = ids[i + 1] || null;
            });
            return ids[0];
        };
        const flag = { opcode: 'event_whenflagclicked' };
        const forever = (...s) => ({ opcode: 'control_forever', substack: s });
        const change = (n, id) => ({
            opcode: 'data_changevariableby',
            inputs: { VALUE: [1, [4, '1']] },
            fields: { VARIABLE: [n, id] },
        });
        const send = {
            opcode: 'meshV2_broadcastWithValue',
            inputs: { BROADCAST_INPUT: [1, [11, `m${me}`, `m${me}`]], VALUE: [3, [12, '自分が送った数', 'n'], [10, '']] },
        };
        const sec = { opcode: 'control_wait', inputs: { DURATION: [1, [5, '1']] } };
        chain([flag, forever(change(`x${me}`, `gx${me}`), change('自分が送った数', 'n'), send, sec)], null);
        for (const j of others) {
            chain(
                [
                    { opcode: 'event_whenbroadcastreceived', fields: { BROADCAST_OPTION: [`m${j}`, `m${j}`] } },
                    {
                        opcode: 'data_setvariableto',
                        fields: { VARIABLE: [`${j}番からのメッセージ`, `r${j}`] },
                        report: ['VALUE', { opcode: 'meshV2_messageValue' }],
                    },
                    change(`回数${j}`, `c${j}`),
                ],
                null,
            );
            const sensor = { opcode: 'meshV2_getSensorValue', inputs: { NAME: [1, [10, `x${j}`]] } };
            const set = { opcode: 'data_setvariableto', fields: { VARIABLE: [`${j}番の変数`, `s${j}`] }, report: ['VALUE', sensor] };
            chain([flag, forever(set)], null);
        }
        const ys = [30, 400, 640, 950, 1190];
        Object.values(sp.blocks)
            .filter((x) => x.topLevel)
            .forEach((x, i) => Object.assign(x, { x: 30, y: ys[i] }));
        Object.assign(sp, { size: 60, x: 170, y: -120 });
        const mon = (id, name, y) => ({
            id, mode: 'default', opcode: 'data_variable', params: { VARIABLE: name }, spriteName: sp.name, value: 0,
            width: 0, height: 0, x: 5, y, visible: true, sliderMin: 0, sliderMax: 100, isDiscrete: true,
        });
        p.targets = [stage, sp];
        p.monitors = [
            mon('n', '自分が送った数', 5),
            ...others.flatMap((j, i) => [mon(`r${j}`, `${j}番からのメッセージ`, 50 + i * 80), mon(`s${j}`, `${j}番の変数`, 80 + i * 80)]),
        ];
        p.extensions = ['meshV2'];
        return JSON.stringify(p);
    };

    // ---- 窓 ----
    const place = async (pg, slot, scale) => {
        const cdp = await pg.context().newCDPSession(pg);
        const { windowId } = await cdp.send('Browser.getWindowForTarget');
        await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } }).catch(() => {});
        const [x, y] = slots[slot];
        await cdp.send('Browser.setWindowBounds', { windowId, bounds: { left: scr[0] + x, top: scr[1] + y, width: W, height: H } });
        await wait(500);
        const d = await pg.evaluate(() => [innerWidth, innerHeight]);
        if (scale !== 1) {
            const size = { width: Math.round(d[0] / scale), height: Math.round(d[1] / scale) };
            await cdp.send('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 0, mobile: false, scale });
        }
        return cdp;
    };
    rc.open = async (key, slot, me, base, label, color) => {
        const ctx = await br.newContext({ viewport: null, locale: 'ja-JP' });
        const pg = await ctx.newPage();
        const P = (rc.P[key] = { me, pg, errors: [] });
        pg.on('pageerror', (e) => P.errors.push(e.message));
        pg.on('dialog', (d) => {
            P.errors.push(`dialog ${d.message()}`);
            d.accept();
        });
        // 送り先が stg だけかを見る
        pg.on('request', (r) => {
            if (/graphql/.test(r.url()) && !/^https:\/\/stg\./.test(r.url())) rc.bad.push(r.url().split('?')[0]);
        });
        P.cdp = await place(pg, slot, SCALE);
        await pg.goto(`${base}?no_beforeunload=1&locale=ja&class_hours=sun-sat%2000:00-24:00`, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await pg.locator('[class*="gui_editor-wrapper"]').first().waitFor({ timeout: 60000 });
        await wait(2000);
        await pg.evaluate(() => {
            const el = document.querySelector('[class*="gui_editor-wrapper"]');
            let f = el[Object.keys(el).find((k) => k.startsWith('__reactFiber'))];
            while (f && !(f.memoizedProps && f.memoizedProps.vm)) f = f.return;
            window.__vm = f.memoizedProps.vm;
            window.__al = [];
            new MutationObserver(() => {
                for (const a of document.querySelectorAll('[class*="alert_alert"]')) {
                    const t = a.textContent.trim();
                    if (t && !window.__al.includes(t)) window.__al.push(t);
                }
            }).observe(document.body, { childList: true, subtree: true });
        });
        const b = await pg.evaluate(() => window.__vm.toJSON());
        await pg.evaluate((j) => window.__vm.loadProject(j), rc.build(b, me));
        await strip(P, '__badge', label, `left:70px;background:${color};color:#fff;border:2px solid #fff`);
        P.version = await pg.evaluate(async () => (await (await fetch('version.json')).json()).commitId.slice(0, 10));
    };
    const strip = (P, id, text, css) =>
        P.pg.evaluate(
            ([i, t, c]) => {
                let d = document.getElementById(i);
                if (!d) {
                    d = document.createElement('div');
                    d.id = i;
                    document.body.append(d);
                }
                d.textContent = t;
                d.style.cssText = `position:fixed;bottom:4px;z-index:9999999;pointer-events:none;font:700 28px system-ui;padding:4px 16px;border-radius:8px;${c}`;
            },
            [id, text, css],
        );
    rc.step = (t) =>
        Promise.all(Object.values(rc.P).map((P) => strip(P, '__step', t, 'left:400px;background:#fff8d6;color:#17202a;border:2px solid #7c6514')));

    // ---- 押す。押す前に赤い枠で場所を見せる ----
    // 縮小した窓では座標が縮小の分ずれて locator.click が当たらないので、要素の click() を呼ぶ
    rc.ring = async (pg, b) => {
        await pg.evaluate((r) => {
            const d = document.createElement('div');
            d.id = '__ring';
            d.style.cssText = `position:fixed;left:${r.x - 6}px;top:${r.y - 6}px;width:${r.width + 12}px;height:${r.height + 12}px;border:6px solid #e0202a;border-radius:10px;z-index:99999999;pointer-events:none;box-sizing:border-box`;
            document.body.append(d);
        }, b);
        await wait(rc.slow);
        await pg.evaluate(() => document.querySelectorAll('#__ring').forEach((e) => e.remove()));
    };
    rc.click = async (P, loc) => {
        const l = typeof loc === 'string' ? P.pg.locator(loc).first() : loc;
        await l.waitFor({ timeout: 12000 });
        await rc.ring(P.pg, await l.boundingBox());
        await l.evaluate((e) => e.click());
    };
    const id = (t) => `[data-testid="${t}"]`;
    const has = async (P, t) => (await P.pg.locator(id(t)).count()) > 0;

    // ---- メッシュの操作 ----
    rc.st = (P) =>
        P.pg.evaluate(() => {
            const m = window.__vm.runtime.peripheralExtensions.meshV2;
            const vars = window.__vm.runtime.targets.flatMap((t) => Object.values(t.variables)).filter((x) => x.type === '');
            return { state: m.connectionState, ws: m.meshService && m.meshService.useWebSocket, al: window.__al, ...Object.fromEntries(vars.map((x) => [x.name, x.value])) };
        });
    const until = (P, on) =>
        P.pg.waitForFunction((v) => (window.__vm.runtime.peripheralExtensions.meshV2.connectionState === 'connected') === v, on, { timeout: 40000 });
    rc.modal = async (P) => {
        if ((await rc.st(P)).state === 'connected') {
            // つながっているときは、パレットの右上の印から開く。印の click ではなく、上の四角の pointerup を待っている
            const f = await P.pg.evaluate(() => {
                for (const i of document.querySelectorAll('.blocklyFlyout image')) {
                    const h = i.getAttribute('href') || i.getAttribute('xlink:href') || '';
                    const r = i.getBoundingClientRect();
                    if (/status/.test(h) && r.width && r.top > 40) {
                        window.__mark = i.parentElement.querySelector('.blocklyTouchTargetBackground');
                        return { x: r.x, y: r.y, width: r.width, height: r.height };
                    }
                }
                return null;
            });
            if (!f) throw Error('パレットの印が無い（コードのタブとメッシュのパレットが出ているかを見る）');
            await rc.ring(P.pg, f);
            await P.pg.evaluate(() =>
                window.__mark.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, isPrimary: true, pointerType: 'mouse' })),
            );
        } else {
            if (!(await has(P, 'mesh-status-connect'))) await rc.click(P, id('mesh-status-button'));
            await rc.click(P, id('mesh-status-connect'));
        }
        await P.pg.locator('.ReactModal__Content').first().waitFor({ timeout: 8000 });
    };
    const back = async (P) => {
        await wait(700);
        await rc.click(P, P.pg.locator('.ReactModal__Content button', { hasText: /エディター|もどる|戻る/ }).last());
        await wait(300);
        if (await has(P, 'mesh-status-close')) await P.pg.locator(id('mesh-status-close')).first().evaluate((e) => e.click());
    };
    const setDomain = (P, d) => P.pg.fill(id('meshV2-domain-input'), d, { timeout: 3000 });
    rc.host = async (P, domain) => {
        await rc.modal(P);
        await setDomain(P, domain);
        await rc.click(P, id('meshV2-create-group'));
        await until(P, true);
        await back(P);
    };
    rc.join = async (P, host, domain) => {
        const label = await host.pg.evaluate(() => {
            const m = window.__vm.runtime.peripheralExtensions.meshV2;
            return m.makeMeshIdLabel(m.meshService.groupName).replace(/[【】]/g, '').trim();
        });
        if (!(await has(P, 'meshV2-join-group'))) await rc.modal(P);
        await setDomain(P, domain);
        await rc.click(P, id('meshV2-join-group'));
        let found = false;
        for (let i = 0; i < 40 && !found; i++) {
            found = await P.pg.evaluate((l) => {
                document.querySelectorAll('#__join').forEach((e) => e.removeAttribute('id'));
                for (const b of document.querySelectorAll('.ReactModal__Content button')) {
                    let e = b.parentElement;
                    for (let k = 0; k < 3 && e; k++, e = e.parentElement) {
                        const n = (e.textContent.match(/【/g) || []).length;
                        if (n === 1 && e.textContent.includes(`【${l}】`)) {
                            b.id = '__join';
                            return true;
                        }
                        if (n) break;
                    }
                }
                return false;
            }, label);
            if (!found) await wait(400);
        }
        if (!found) throw Error(`一覧に無い ${label}`);
        await rc.click(P, '#__join');
        await until(P, true);
        await back(P);
    };
    rc.leave = async (P) => {
        await rc.modal(P);
        await rc.click(P, P.pg.locator('.ReactModal__Content button', { hasText: /切断/ }).first());
        await until(P, false);
    };
    rc.flag = (P) => P.pg.locator('[class*="green-flag_green-flag"]').first().evaluate((e) => e.click());
    rc.all = async () => {
        const o = {};
        for (const k in rc.P) o[k] = JSON.stringify(await rc.st(rc.P[k]));
        return o;
    };

    // ---- 撮る ----
    // Playwright の page.screenshot は縮小を外してしまう（人間の見ている窓が元の大きさに戻る）ので、CDP で撮る
    rc.keep = async (name) => {
        const list = [...Object.values(rc.P), ...(rc.panel ? [rc.panel] : [])];
        rc.shots[name] = await Promise.all(list.map(async (x) => (await x.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 })).data));
    };
    // 撮ってある 4 枚を MCP のタブに並べる。続けて browser_take_screenshot（filename なし）で 1 枚の画にする
    rc.show = (name) =>
        page.evaluate((im) => {
            document.body.style.margin = 0;
            const img = im.map((x) => `<img style="width:100%;display:block" src="data:image/jpeg;base64,${x}">`).join('');
            document.body.innerHTML = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;background:#888">${img}</div>`;
        }, rc.shots[name]);

    // ---- 場面 1: 3 人でグループを移る（右下は、いま何をしているかと数字の表） ----
    const PANEL = `<meta charset=utf-8><title>説明</title><style>body{margin:0;padding:10px 18px;font-family:system-ui,"Hiragino Sans",sans-serif;background:#fff;color:#17202a}h1{font-size:15px;margin:0 0 4px;color:#5a44b4}#now{font-size:21px;font-weight:700;line-height:1.35;margin:0 0 6px}#see{font-size:15px;line-height:1.5;background:#f4eed9;border-left:5px solid #7c6514;padding:5px 12px}#see:empty{display:none}table{border-collapse:collapse;margin-top:8px;font-size:14px;width:100%}td,th{border:1px solid #ccc;padding:2px 8px;text-align:center}td b{font-size:19px}.mv{background:#d9f3e3}.st{background:#eceff2;color:#5a6672}caption{text-align:left;font-size:13px;color:#5a6672;padding-bottom:3px}</style><h1>作品を動かしたままグループを移って、もとに戻る</h1><p id=now></p><div id=see></div><div id=tb></div>`;
    rc.say = (now, see = '') =>
        rc.panel.pg.evaluate(
            ([n, s]) => {
                document.getElementById('now').textContent = n;
                document.getElementById('see').textContent = s;
            },
            [now, see],
        );
    const table = () => {
        let busy = false;
        rc.timer = setInterval(async () => {
            if (busy) return;
            busy = true;
            try {
                const now = Date.now();
                const s = {};
                for (const k of [1, 2, 3]) s[k] = await rc.st(rc.P[k]);
                const cell = (k, name) => {
                    const v = s[k][name];
                    const h = rc.hist[k + name] || (rc.hist[k + name] = { v, t: 0 });
                    if (h.v !== v) Object.assign(h, { v, t: now });
                    return { v: v === '' ? '－' : String(v), mv: h.t > 0 && now - h.t < 3500 };
                };
                const rows = [1, 2, 3].map((k) => ({
                    k,
                    on: s[k].state === 'connected',
                    me: cell(k, '自分が送った数'),
                    o: [1, 2, 3].map((j) => (j === k ? null : [cell(k, `${j}番からのメッセージ`), cell(k, `${j}番の変数`)])),
                }));
                await rc.panel.pg.evaluate((rs) => {
                    const c = (x) => `<td class="${x.mv ? 'mv' : 'st'}"><b>${x.v}</b></td>`;
                    const head = [1, 2, 3].map((j) => `<th colspan=2>${j}番から届いた</th>`).join('');
                    const body = rs
                        .map((r) => `<tr><th>${r.k}番 ${r.on ? '🟢' : '⚪'}</th>${c(r.me)}${r.o.map((o) => (o ? o.map(c).join('') : '<td colspan=2>／</td>')).join('')}</tr>`)
                        .join('');
                    document.getElementById('tb').innerHTML =
                        `<table><caption>3 つの画面の数字を写したもの。緑 = 動いている・灰色 = 止まっている</caption><tr><th rowspan=2>見ている人</th><th rowspan=2>自分が<br>送った数</th>${head}</tr><tr>${'<th>メッセージ</th><th>変数</th>'.repeat(3)}</tr>${body}</table>`;
                }, rows);
                rc.log.push([1, 2, 3].map((k) => [s[k].state[0], s[k]['自分が送った数'], ...[1, 2, 3].filter((j) => j !== k).map((j) => s[k][`${j}番からのメッセージ`])].join('/')).join(' | '));
            } catch (e) {
                rc.tableError = e.message; // 窓を閉じた直後など。表が止まるだけなので続ける
            }
            busy = false;
        }, 700);
    };
    rc.openMove = async (topic) => {
        const ctx = await br.newContext({ viewport: null });
        const pg = await ctx.newPage();
        rc.panel = { pg, cdp: await place(pg, 4, 1) };
        await pg.setContent(PANEL);
        await rc.say('準備中');
        await Promise.all([
            rc.open(1, 1, 1, topic, '1番（移る生徒）', '#c2410c'),
            rc.open(2, 2, 2, topic, '2番（ホスト）', '#1d4ed8'),
            rc.open(3, 3, 3, topic, '3番（ホスト）', '#15803d'),
        ]);
        table();
        return Object.fromEntries(Object.entries(rc.P).map(([k, P]) => [k, P.version]));
    };
    rc.move = async () => {
        const [A, B, C] = [1, 2, 3].map((k) => rc.P[k]);
        const out = {};
        await rc.say('① 2番と3番が、それぞれメッシュのホストになります');
        await Promise.all([rc.host(B, rc.domain), rc.host(C, rc.domain)]);
        await rc.say('② 1番が、2番のグループに入ります');
        await rc.join(A, B, rc.domain);
        await rc.say('③ 3人とも緑の旗を押します', '見る所: 1番と2番は、お互いの数字が動く。3番には何も届かない');
        await Promise.all([A, B, C].map(rc.flag));
        await wait(9000);
        await rc.keep('joined');
        out.joined = await rc.all();
        const go = async (to, name, t1, t2, see) => {
            await rc.say(t1);
            await rc.leave(A);
            await wait(600);
            await rc.join(A, to, rc.domain);
            await rc.say(t2, see);
            await wait(10000);
            await rc.keep(name);
            out[name] = await rc.all();
        };
        await go(C, 'moved', '④ 1番が、作品を止めずに切断して、3番のグループに移ります', '⑤ 移りました', '見る所: 1番と3番の数字が動く。2番に届いていた1番の数字は止まる');
        await go(B, 'returned', '⑥ 同じように、2番のグループに戻ります', '⑦ 戻りました', '見る所: 1番と2番の数字がまた動く。3番に届いていた1番の数字は止まる');
        return { ...out, log: rc.log.filter((_, i) => i % 2 === 0), ...rc.problems() };
    };

    // ---- 場面 2: 新しい版（左）といまの develop（右）で、授業の流れを同時に進める ----
    rc.openCompare = async (topic) => {
        await Promise.all([
            rc.open('nm', 1, 1, topic, '新しい版・生徒', '#c2410c'),
            rc.open('dm', 2, 1, rc.dev, 'いまの版・生徒', '#475569'),
            rc.open('nh', 3, 2, topic, '新しい版・ホスト', '#c2410c'),
            rc.open('dh', 4, 2, rc.dev, 'いまの版・ホスト', '#475569'),
        ]);
        return Object.fromEntries(Object.entries(rc.P).map(([k, P]) => [k, P.version]));
    };
    rc.compare = async () => {
        const { nm, dm, nh, dh } = rc.P;
        const out = { text: {}, num: {} };
        const both = (f) => Promise.all([f(nm, nh, `${rc.domain}n`), f(dm, dh, `${rc.domain}d`)]);
        // グループの名前・時刻・数は版によらず変わるので、除いて比べる
        const norm = (s) => s && s.replace(/【[^】]*】/g, '【】').replace(/\d+/g, '0');
        const text = async (name, sel) => {
            const [a, b] = await Promise.all([nm, dm].map((P) => P.pg.evaluate((s) => (document.querySelector(s)?.innerText || '').replace(/\s+/g, ' ').trim(), sel)));
            out.text[name] = { same: a !== '' && norm(a) === norm(b), a, b };
        };
        const tab = (t) =>
            both(async (m) => {
                if (!(await has(m, 'mesh-status-popup'))) await rc.click(m, id('mesh-status-button'));
                await wait(500);
                await rc.click(m, id(`mesh-status-tab-${t}`));
            });
        await rc.step('① ホストがグループを作る');
        await both((m, h, d) => rc.host(h, d));
        await rc.step('② 生徒がグループに入る');
        await both((m) => rc.modal(m));
        await text('接続の画面', '.ReactModal__Content');
        await both((m, h, d) => rc.join(m, h, d));
        await rc.step('③ 緑の旗 → 数字がお互いに動く');
        await both((m, h) => Promise.all([rc.flag(m), rc.flag(h)]));
        await wait(8000);
        out.num.joined = await rc.all();
        await rc.step('④「状態」を開く');
        await tab('status');
        await wait(3500);
        await text('状態', id('mesh-status-popup'));
        await rc.keep('status');
        await rc.step('④「履歴」を開く');
        await tab('history');
        await wait(3500);
        await text('見出し', `${id('mesh-status-popup')} [role="tablist"]`);
        await rc.keep('history');
        await both((m) => rc.click(m, id('mesh-status-close')));
        await rc.step('⑤ ホストが切断する → 生徒に知らせが出る');
        await both((m) => m.pg.evaluate(() => (window.__al = [])));
        await both((m, h) => rc.leave(h));
        await both((m) => until(m, false));
        await wait(4000);
        out.alert = [(await rc.st(nm)).al, (await rc.st(dm)).al];
        await rc.keep('hostleft');
        await rc.step('⑥ ホストが新しいグループを作り、生徒が入り直す');
        await both((m, h, d) => rc.host(h, d));
        await both((m, h, d) => rc.join(m, h, d));
        out.num.rejoined = await rc.all();
        await rc.step('⑦ 入り直した。数字がまた動く');
        await wait(10000);
        out.num.after = await rc.all();
        await rc.keep('rejoined');
        return { ...out, ...rc.problems() };
    };

    // ---- 片づけ ----
    // bad = stg でない送り先（空でなければ止める）
    rc.problems = () => ({ bad: rc.bad, errors: Object.values(rc.P).flatMap((P) => P.errors) });
    // いま見えている倍率（SCALE と同じなら縮小が保たれている）。innerWidth は縮小が外れても変わらないので、マウスの座標で測る
    rc.zoom = () =>
        Promise.all(
            Object.values(rc.P).map(async (P) => {
                await P.pg.evaluate(() => addEventListener('mousemove', (e) => (window.__mx = e.clientX), { capture: true, once: true }));
                await P.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 200, y: 100 });
                await wait(300);
                return 200 / (await P.pg.evaluate(() => window.__mx));
            }),
        );
    rc.closeWindows = async () => {
        clearInterval(rc.timer);
        await wait(800);
        const all = Object.values(rc.P);
        for (const P of all) {
            await P.pg.evaluate(() => {
                window.__vm.stopAll();
                window.__vm.disconnectPeripheral('meshV2');
            });
        }
        await wait(1500);
        const states = [];
        for (const P of all) {
            states.push((await rc.st(P)).state);
            await P.pg.context().close();
        }
        if (rc.panel) await rc.panel.pg.context().close();
        rc.panel = null;
        rc.P = {};
        return states;
    };
    rc.close = async () => {
        const states = await rc.closeWindows();
        delete br.__rc;
        await page.goto('about:blank');
        return states;
    };
    return { screen: scr, scale: SCALE };
}
