'use strict';
/**
 * gate.js — スマホの入口の中継の本体（#6123）。待つ口は 2 つ:
 *   - Mac の 127.0.0.1（http）: 「スマホの入口」のページ。Mac の中だけで開く（D1）
 *   - 家の中の番地（https だけ）: iPhone の口。家の Wi-Fi で、人間が閉じていないあいだだけ開く（rules.js の gatePlan）
 *
 * 決まりは rules.js の純粋関数、署名は signed.js。ここは、それをつなぐ I/O だけを書く。
 * iPhone の口で通すものは PHONE_GET・phonePost に書いたものだけ。モニターへ通すものは allow.js に書いたものだけ。
 * 記録（log）には、できごとだけを書く。QR コードの文字・4 けた・番地・Mac の名前・鍵を書かない（f11）。
 *
 * License: MIT（tools/autopilot/LICENSE）
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const path = require('node:path');
const { checkHttpRequest } = require('../src/http-guard');
const rules = require('./rules');
const { createRoot, createLeaf } = require('./x509');
const { keyIdOf, nonceBox, verifySigned } = require('./signed');
const { planDoor, isHostAsk, shapeReply } = require('./allow');
const { qrMatrix } = require('./qr');
const { sharedScript } = require('./turns');

const WEB = path.join(__dirname, 'web');
const MAX_BODY = 4096;
const MAX_MONITOR_BODY = 512 * 1024; // 確認の書きかけ
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

/** 行き先 → web/ のファイル。ここに無いものは出さない */
const ADMIN_GET = { '/': 'admin.html', '/admin.js': 'admin.js', '/gate.css': 'gate.css' };
const PHONE_GET = {
    '/': 'phone.html', '/phone.js': 'phone.js', '/desk.js': 'desk.js', '/design.js': 'design.js', '/talk.js': 'talk.js', '/keep.js': 'keep.js', '/signed-text.js': 'signed-text.js', '/gate.css': 'gate.css',
    '/view-frame.html': 'view-frame.html',
};

const HEADERS = {
    'cache-control': 'no-store',
    'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; "
        + "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    'x-frame-options': 'DENY',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-resource-policy': 'same-origin',
};

/** 応答の頭を変えるページ（iPhone の口だけ） */
const PHONE_HEADERS = {
    // 枠に入れてよいのは自分のページだけ。枠の中から、ほかのサイトへ移れない
    '/': { 'content-security-policy': `${HEADERS['content-security-policy']}; frame-src 'self'` },
    // 確認の画面の中身（コンテナから来る）を動かす枠。sandbox で、iPhone の鍵とは別のオリジンにする。通信の口は 1 つも許さない
    '/view-frame.html': {
        'content-security-policy': "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox; default-src 'none'; script-src 'unsafe-inline'; "
            + "style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
        'x-frame-options': 'SAMEORIGIN',
    },
};
const reply = (res, status, body, type = 'application/json; charset=utf-8', extra = {}) => {
    res.writeHead(status, { ...HEADERS, 'content-type': type, ...extra });
    res.end(typeof body === 'string' ? body : JSON.stringify(body));
};
const sendFile = (res, name, { edit = (t) => t, headers = {} } = {}) => reply(res, 200, edit(fs.readFileSync(path.join(WEB, name), 'utf8')), TYPES[path.extname(name)], headers);

/** 本文を読む。大きすぎれば null */
const readBody = (req, max = MAX_BODY) => new Promise((ok) => {
    const parts = [];
    let size = 0;
    req.on('data', (d) => {
        size += d.length;
        if (size <= max) parts.push(d);
    });
    req.on('end', () => ok(size > max ? null : Buffer.concat(parts).toString('utf8')));
    req.on('error', () => ok(null));
});
const parse = (text) => {
    try {
        const v = JSON.parse(text);
        return v && typeof v === 'object' ? v : {};
    } catch {
        return {};
    }
};

/** QR コードの黒い所を、SVG の path にする */
const qrPath = (m) => m.flatMap((row, i) => [...row.join('').matchAll(/1+/g)].map((r) => `M${r.index} ${i}h${r[0].length}v1h-${r[0].length}z`)).join('');

const labelOf = (agent) => (/iPhone/.test(agent) ? 'iPhone' : /iPad/.test(agent) ? 'iPad' : 'スマホ');

/**
 * 中継を作る。
 * @param {object} deps
 * @param {object} deps.store createStore() の形
 * @param {object} deps.limits rules.limitsFrom() の形
 * @param {number} deps.adminPort 「スマホの入口」のページのポート
 * @param {number} deps.gatePort iPhone の口のポート
 * @param {() => number} deps.now 時計
 * @param {() => string} deps.address iPhone の口で待つ番地（無ければ空）
 * @param {() => string} deps.router ルーターの機械の番地（分からなければ空）
 * @param {{ask: Function, touch: Function}} deps.link createMonitorLink() の形
 * @param {() => string} deps.macName 「○○.local」（無ければ空）
 * @param {(text: string) => void} deps.log 記録
 * @returns {object} start / stop / settle / currentUrl
 */
function createGate({ store, limits, adminPort, gatePort, now, address, router, macName, log, link }) {
    const kept = store.load();
    const { secret } = kept;
    let { certs, devices, past, door } = kept;
    let mistakes = []; // まちがいの時刻
    let pairing = null; // 起動し直すと消える（D39）
    let pairedOn = ''; // QR コードを出したときの番地とルーター
    let code = ''; // いま出している QR コードの文字
    let notice = '';
    let learnedAt = 0;
    let trust = null; // 最後に来た iPhone が、証明書を信じたか（D50）
    let listenError = '';
    let open = null; // { server, sockets, at: 番地 }
    let timer = null;
    const token = crypto.randomBytes(32).toString('base64url');
    /** モニターと同じ判断の関数（turns.js）。このホスト用の clone のコードから 1 回だけ作る */
    const sharedJs = `'use strict';\n${sharedScript(limits)}\n`;
    const nonces = nonceBox({ secret: crypto.randomBytes(32), limitMs: limits.nonceMs });

    const plan = () => rules.certPlan({ name: macName(), root: certs.root, leaf: certs.leaf, now: now(), limits });
    const gatePlan = () => rules.gatePlan({ devices, pairing, cert: plan(), address: address(), router: router(), door });
    const network = () => `${address()} ${router()}`;
    const SAVES = { 'door.json': () => store.saveDoor(door), 'devices.json': () => store.saveDevices(secret, devices, past) };
    const unsaved = new Set();
    const setDevices = (next) => {
        store.saveDevices(secret, next, past); // 書けなければ、覚えたことにしない
        devices = next;
    };
    const setPast = (keyId, forgotten) => {
        const next = rules.rememberPast(past, keyId, forgotten);
        if (next === past) return;
        store.saveDevices(secret, devices, next);
        past = next;
    };
    /** 守りの側に動かす変更は、書けなくても、いまの中継では効かせる。書けなかったことを Mac に出し、書けるまで settleNow がやり直す */
    const saveLater = (name) => {
        try {
            SAVES[name]();
            unsaved.delete(name);
        } catch (e) {
            if (!unsaved.has(name)) log(`${name} を書けなかった（${e.code || e.name}）`);
            unsaved.add(name);
            notice = 'not-saved';
        }
    };
    /** 閉じる・開く・家を変える */
    const setDoor = (change) => {
        door = { ...door, ...change };
        saveLater('door.json');
    };
    /** 忘れさせる・期限が切れた */
    const dropDevices = (next, nextPast = past) => {
        devices = next;
        past = nextPast;
        saveLater('devices.json');
    };
    const addHome = () => {
        if (!rules.isHome(door, router())) setDoor({ homes: [...door.homes, { id: crypto.randomUUID(), router: router(), addedAt: now() }] });
    };
    const setCerts = (next) => {
        store.saveCerts(next);
        certs = next;
    };
    const dropPairing = (why) => {
        pairing = null;
        code = '';
        notice = why;
    };
    const currentUrl = () => `https://${certs.root.name}:${gatePort}/#${code}`;

    async function shut() {
        if (!open) return;
        const { server, sockets } = open;
        open = null;
        const closed = new Promise((ok) => server.close(ok));
        for (const s of sockets) s.destroy();
        await closed;
        log('iPhone の口を閉じた');
    }

    async function listen(at) {
        const sockets = new Set();
        const server = https.createServer({
            key: certs.leaf.key, cert: certs.leaf.cert, minVersion: 'TLSv1.2', handshakeTimeout: 10000,
            headersTimeout: 10000, requestTimeout: 15000,
        }, (req, res) => guarded(onPhone, req, res));
        server.maxConnections = 50;
        server.on('connection', (s) => {
            sockets.add(s);
            s.on('close', () => sockets.delete(s));
        });
        server.on('tlsClientError', (e) => {
            if (!rules.isTrustRefusal(e.code)) return;
            // 同じ Wi-Fi の人がくり返しつないでも、記録のファイルを増やし続けない
            if (!trust || now() - trust.at >= 60000) log(`iPhone が証明書を信じずに切った（${e.code}）`);
            trust = { kind: 'refused', at: now() };
        });
        listenError = await new Promise((ok) => {
            server.once('error', (e) => ok(e.code || 'error'));
            server.listen(gatePort, at, () => ok(''));
        });
        if (listenError) {
            log(`iPhone の口を開けなかった（${listenError}）`);
            return;
        }
        server.on('error', (e) => log(`iPhone の口の失敗（${e.code}）`));
        open = { server, sockets, at };
        log('iPhone の口を開いた');
    }

    /** 時刻・番地・証明書に合わせて、待ち・一覧・入口をいまの決まりの形にそろえる */
    async function settleNow() {
        if (pairing && !rules.currentPairing(pairing, now(), limits)) dropPairing(pairing.claim ? 'claim-expired' : 'qr-expired');
        if (notice === 'learned' && now() - learnedAt >= 60000) notice = '';
        const live = rules.liveDevices(devices, now(), limits);
        if (live.length !== devices.length) dropDevices(live);
        if (unsaved.size) {
            for (const name of [...unsaved]) saveLater(name);
            if (!unsaved.size && notice === 'not-saved') notice = '';
        }
        if (plan().root === 'missing') {
            setCerts({ root: createRoot({ name: macName(), now: now(), days: limits.rootDays }), leaf: null });
            log('もとの証明書を作った');
        }
        if (plan().renewLeaf) {
            setCerts({ ...certs, leaf: createLeaf({ root: certs.root, name: certs.root.name, now: now(), days: limits.leafDays }) });
            if (open) open.server.setSecureContext({ key: certs.leaf.key, cert: certs.leaf.cert, minVersion: 'TLSv1.2' });
            log('Mac の証明書を作り直した');
        }
        const at = address();
        if (pairing && pairedOn !== network()) dropPairing('network-changed');
        if (pairing && !gatePlan().open) dropPairing(''); // 入口が閉じるので、待ちも取り消す（D39）。わけは入口か証明書の案内に出る
        const want = gatePlan().open;
        if (open && (!want || open.at !== at)) await shut();
        if (want && !open) await listen(at);
    }
    let queue = Promise.resolve();
    const settle = () => {
        const run = queue.then(settleNow);
        queue = run.catch(() => {}); // 1 回の失敗で、あとの見直しを止めない
        return run;
    };

    /** 1 つの要求の失敗で、中継を止めない。わけは記録に書き、相手には出さない */
    function guarded(handler, req, res) {
        handler(req, res).catch((e) => {
            log(`要求の失敗（${e.code || e.name}）`);
            if (!res.headersSent) reply(res, 500, { error: 'failed' });
            else res.destroy();
        });
    }

    function view() {
        const t = now();
        const cert = plan();
        const gate = gatePlan();
        let shown = null;
        if (pairing) {
            const m = qrMatrix(currentUrl());
            shown = {
                id: pairing.id, size: m.length, path: qrPath(m), leftMs: rules.pairingEndsAt(pairing, limits) - t,
                digits: pairing.claim ? pairing.claim.digits : '', label: pairing.claim ? pairing.claim.label : '',
            };
        }
        return {
            now: t, open: Boolean(open), reason: open ? '' : gate.reason || listenError, notice, pairing: shown, trust,
            cert: { root: cert.root, daysLeft: cert.daysLeft, subject: certs.root ? certs.root.subject : '', seen: Boolean(certs.root && certs.root.seen) },
            devices: devices.map(({ keyId, label, learnedAt, usedAt }) => ({ id: keyId, label, learnedAt, usedAt })),
            // 家は、足した日と、いまつないでいるかだけを出す（ルーターの番地は出さない）
            homes: door.homes.map((h) => ({ id: h.id, addedAt: h.addedAt, here: h.router === router() })),
            atHome: rules.isHome(door, router()), canAddHome: Boolean(address() && router() && (door.homes.length || devices.length)) && !rules.isHome(door, router()),
            willBeHome: Boolean(pairing) && !door.homes.length, shutAt: door.human || door.mistakes,
            limits: { qrMinutes: limits.qrMs / 60000, rememberDays: limits.rememberMs / 86400000 },
        };
    }

    const adminPost = {
        '/api/state': () => [200],
        '/api/qr/new': async () => {
            // 閉じているわけが「まだ覚えていない・家が無い」だけなら、QR コードを出すと開く
            if (!gatePlan().open && !['empty', 'nohome'].includes(gatePlan().reason)) return [409];
            code = rules.makeCode(secret, crypto.randomBytes(12));
            pairing = rules.newPairing({ id: crypto.randomUUID(), code, now: now() }); // 前の QR コードと待ちは消える（D35）
            pairedOn = network();
            notice = '';
            return [200];
        },
        '/api/qr/cancel': (body) => {
            if (pairing && body.id === pairing.id) dropPairing('');
            return [200];
        },
        '/api/qr/approve': (body) => {
            const r = rules.approvePairing({ pairing, devices, id: body.id, digits: body.digits, now: now(), limits });
            if (!r.ok) return [409];
            const { keyId } = pairing.claim;
            setDevices(r.devices);
            dropPairing('learned');
            learnedAt = now();
            log('iPhone を覚えた');
            if (!door.homes.length) addHome(); // はじめて覚えさせたときの Wi-Fi を、家とする（J13・D49）
            setPast(keyId, false);
            return [200];
        },
        '/api/device/forget': (body) => {
            if (!devices.some((d) => d.keyId === body.id)) return [409];
            notice = 'forgotten';
            dropDevices(devices.filter((d) => d.keyId !== body.id), rules.rememberPast(past, body.id, true));
            if (open) for (const s of open.sockets) s.destroy(); // 返事を待っている途中でも渡さない
            log('iPhone を忘れた');
            return [200];
        },
        '/api/door/shut': async () => {
            notice = '';
            setDoor({ human: now() });
            log('人間が入口を閉じた');
            return [200];
        },
        '/api/door/open': () => {
            notice = '';
            mistakes = [];
            setDoor({ human: 0, mistakes: 0 });
            log('人間が入口を開いた');
            return [200];
        },
        '/api/home/add': () => {
            if (!address() || !router()) return [409]; // Wi-Fi が切れているときは断る（D44）
            notice = '';
            addHome();
            return [200];
        },
        '/api/home/remove': (body) => {
            notice = '';
            setDoor({ homes: door.homes.filter((h) => h.id !== body.id) });
            return [200];
        },
        '/api/touch': () => {
            link.touch(); // このページをさわったことも、モニターを「さわった」に数える（D11）
            return [200];
        },
        '/api/cert/renew': async () => {
            if (!['soon', 'expired', 'name'].includes(plan().root)) return [409];
            setCerts({ root: createRoot({ name: macName(), now: now(), days: limits.rootDays }), leaf: null });
            dropPairing('');
            trust = null;
            await shut(); // 新しい証明書で開き直す
            log('もとの証明書を作り直した');
            return [200];
        },
    };

    async function onAdmin(req, res) {
        const ok = checkHttpRequest({ method: req.method, headers: req.headers, port: adminPort, token });
        // Origin の無い書きこみも断る（ブラウザの POST には必ず付く）
        if (!ok.ok || (req.method !== 'GET' && !req.headers.origin)) return reply(res, 403, { error: 'forbidden' });
        if (req.method === 'GET') {
            if (Object.hasOwn(ADMIN_GET, req.url)) return sendFile(res, ADMIN_GET[req.url], { edit: (t) => t.replace('__TOKEN__', token) });
            if (req.url === '/root.cer' && certs.root) {
                res.writeHead(200, { ...HEADERS, 'content-type': 'application/x-x509-ca-cert', 'content-disposition': 'attachment; filename="autopilot-iphone.cer"' });
                return res.end(new crypto.X509Certificate(certs.root.cert).raw);
            }
            return reply(res, 404, { error: 'not found' });
        }
        if (req.method !== 'POST' || !Object.hasOwn(adminPost, req.url)) return reply(res, 404, { error: 'not found' });
        const text = await readBody(req);
        if (text === null) return reply(res, 413, { error: 'too large' });
        await settle();
        const [status] = await adminPost[req.url](parse(text));
        await settle();
        return reply(res, status, view());
    }

    /** 署名の確かめ。通ったときだけ番号を使い切る */
    function signedBy(req, text, publicKey) {
        const nonce = req.headers['x-phone-nonce'];
        const ok = verifySigned({
            method: req.method, path: req.url, host: req.headers.host, nonce, body: text, sig: req.headers['x-phone-sign'], publicKey,
        });
        if (ok) nonces.spend(nonce, now());
        return ok;
    }

    const phonePost = {
        '/api/pair': (req, body, keyId) => {
            const r = rules.claimPairing({
                pairing, code: body.code, secret, keyId, publicKey: { kty: 'EC', crv: 'P-256', x: body.publicKey.x, y: body.publicKey.y },
                label: labelOf(req.headers['user-agent'] || ''), digits: String(crypto.randomInt(10000)).padStart(4, '0'), now: now(), limits,
            });
            if (r.mistake) return [403, { state: r.reason }, true];
            if (!past.some((p) => p.keyId === keyId)) setPast(keyId, false);
            if (!r.ok) return [403, { state: r.reason }];
            pairing = r.pairing;
            return [200, { state: 'waiting', digits: pairing.claim.digits, learnedAt: rules.learnedAtOf(devices, keyId), ...wipeOf(keyId) }];
        },
        '/api/open': (req, body, keyId) => {
            const state = rules.phoneState({ devices, pairing, keyId, now: now(), limits });
            if (state === 'unknown') return stranger(keyId);
            const learnedAt = rules.learnedAtOf(devices, keyId);
            if (state === 'waiting') return [200, { state, digits: pairing.claim.digits, learnedAt }];
            used(body, keyId);
            return [200, { state, learnedAt }];
        },
        '/api/monitor': async (req, body, keyId) => {
            const isKnown = () => Boolean(open) && rules.phoneState({ devices, pairing, keyId, now: now(), limits }) === 'known';
            if (!isKnown()) return stranger(keyId);
            const want = planDoor(body);
            if (!want.ok) return [403, { state: 'not-allowed' }];
            used(body, keyId);
            try {
                if (want.notHost) {
                    const board = await link.ask('GET', '/board');
                    if (isHostAsk(JSON.parse(board.body.toString('utf8')), want.data.issue)) return [403, { state: 'host-only' }];
                    if (!isKnown()) return stranger(keyId); // 聞いているあいだに、忘れさせた・閉じた
                }
                const out = shapeReply(want.door, await link.ask(want.method, want.path, want.data));
                return !isKnown() ? stranger(keyId) : out ? [200, { state: 'ok', ...out }] : [502, { state: 'monitor-off' }];
            } catch (e) {
                log(`モニターにつながらない（${e.code || e.name}）`);
                return [502, { state: 'monitor-off' }];
            }
        },
    };

    /** 人間が使った。自動の読み直しでは、覚えている日数を延ばさず、「さわった」にも数えない（D11・D32） */
    function used(body, keyId) {
        if (body.use !== 'open' && body.use !== 'act') return;
        setDevices(rules.useDevice(devices, keyId, now(), true));
        link.touch();
    }

    /** 覚えていない鍵への返事。前に QR コードを読んだことのある鍵は、まちがいに数えない（D45） */
    function stranger(keyId) {
        return [401, { state: 'unknown', ...wipeOf(keyId) }, !past.some((p) => p.keyId === keyId)];
    }

    /** 忘れさせた iPhone には、残っている書きかけを消してもらう（D29）。じかに QR コードを読んで覚え直すときも同じ */
    function wipeOf(keyId) {
        return past.some((p) => p.keyId === keyId && p.forgotten) ? { wipe: true } : {};
    }

    /** まちがいを数え、続いていたら入口を閉じる（f9） */
    function countMistake() {
        const r = rules.addMistake(mistakes, now(), limits);
        mistakes = r.list;
        if (!r.shut || door.mistakes) return;
        setDoor({ mistakes: now() });
        log('まちがいが続いたので、入口を閉じた');
    }

    async function onPhone(req, res) {
        const host = `${certs.root.name}:${gatePort}`;
        if (req.headers.host !== host) return reply(res, 403, { error: 'forbidden' });
        if (req.method !== 'GET' && req.headers.origin !== `https://${host}`) return reply(res, 403, { error: 'forbidden' });
        await settle();
        if (!open) return res.destroy(); // いま閉じた
        trust = { kind: 'ok', at: now() };
        // この証明書を信じた iPhone が来た（作り直したあと、入れ直しの手順をいつまで出すか）
        if (!certs.root.seen) setCerts({ ...certs, root: { ...certs.root, seen: true } });
        if (req.method === 'GET') {
            if (Object.hasOwn(PHONE_GET, req.url)) return sendFile(res, PHONE_GET[req.url], { headers: PHONE_HEADERS[req.url] });
            if (req.url === '/shared.js') return reply(res, 200, sharedJs, TYPES['.js']);
            if (req.url === '/api/nonce') return reply(res, 200, { nonce: nonces.issue(now(), crypto.randomBytes(16)) });
            return reply(res, 404, { error: 'not found' });
        }
        if (req.method !== 'POST' || !Object.hasOwn(phonePost, req.url)) return reply(res, 404, { error: 'not found' });
        const text = await readBody(req, req.url === '/api/monitor' ? MAX_MONITOR_BODY : MAX_BODY);
        if (text === null) return reply(res, 413, { error: 'too large' });
        if (!nonces.fresh(req.headers['x-phone-nonce'], now())) return reply(res, 409, { state: 'retry' });
        const body = parse(text);
        const keyId = keyIdOf(body.publicKey);
        const [status, data, mistake] = keyId && signedBy(req, text, body.publicKey)
            ? await phonePost[req.url](req, body, keyId) : [401, { state: 'unknown' }, true];
        if (mistake) {
            countMistake();
            res.on('close', () => settle().catch((e) => log(`見直しの失敗（${e.code || e.name}）`))); // 返事を書き終えてから閉じる
        }
        return reply(res, status, data);
    }

    const admin = http.createServer((req, res) => guarded(onAdmin, req, res));

    return {
        adminPort,
        currentUrl,
        settle,
        async start() {
            await new Promise((ok, ng) => {
                admin.once('error', ng);
                admin.listen(adminPort, '127.0.0.1', ok);
            });
            await settle();
            timer = setInterval(() => settle().catch((e) => log(`見直しの失敗（${e.code || e.name}）`)), 2000);
            timer.unref();
        },
        async stop() {
            clearInterval(timer);
            await queue;
            await shut();
            admin.closeAllConnections();
            await new Promise((ok) => admin.close(ok));
        },
    };
}

module.exports = { createGate };
