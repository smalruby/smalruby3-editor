'use strict';
/**
 * rules.js — スマホの入口（phone-gate）の決まりの**純粋関数**（#6123・#6125・EPIC #6007 の J11〜J14・D31〜D52）。
 * 時計・乱数・通信・ファイルを持ち込まない（時刻は ms epoch を引数で受ける）。秘密の値は、引数で受けて比べるだけ。
 *
 * License: MIT（tools/autopilot/LICENSE）
 */
const crypto = require('node:crypto');

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

/** 既定の上限。分・日は ~/.config/smalruby-phone/settings.json で変えられる（limitsFrom） */
const DEFAULT_LIMITS = Object.freeze({
    qrMs: 5 * MIN, // QR コードが使える長さ（J12）
    approveMs: 5 * MIN, // 読んでから Mac で押すまで待つ長さ（D34）
    rememberMs: 180 * DAY, // 覚えている長さ（J12）
    rootWarnMs: 30 * DAY, // もとの証明書の期限の、何日前から案内するか（D52）
    leafRenewMs: 30 * DAY, // Mac の証明書を、期限の何日前に作り直すか
    mistakeMs: 10 * MIN, // まちがいを数える長さ（D46）
    mistakeMax: 5, // この数で入口を閉じる（f9）
    askAgainMs: 10 * MIN, // 書いてからこれを過ぎた答えは、自動の送り直しの前に、送ってよいかを聞く（D22）
    nonceMs: MIN, // 署名に使う 1 回だけの番号が使える長さ
    rootDays: 1826, // もとの証明書は 5 年（D52）
    leafDays: 365, // Mac の証明書は 1 年（D52）
});

/** 設定の名前 → [上限の名前, 単位, いちばん大きい値]。大きすぎる値で守りが無くならないようにする */
const SETTINGS = {
    qrMinutes: ['qrMs', MIN, 60],
    approveMinutes: ['approveMs', MIN, 60],
    rememberDays: ['rememberMs', DAY, 365],
    rootWarnDays: ['rootWarnMs', DAY, 365],
    askAgainMinutes: ['askAgainMs', MIN, 24 * 60],
    mistakeMinutes: ['mistakeMs', MIN, 24 * 60],
};

/**
 * 設定から上限を作る。おかしな値は既定のままにする。
 * @param {object|null} settings 設定の JSON
 * @returns {object} 上限
 */
function limitsFrom(settings) {
    const out = { ...DEFAULT_LIMITS };
    for (const [name, [key, unit, max]] of Object.entries(SETTINGS)) {
        const v = settings && settings[name];
        if (typeof v === 'number' && v > 0 && v <= max) out[key] = v * unit;
    }
    return out;
}

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
const tagOf = (secret, body) => crypto.createHmac('sha256', secret).update(`qr:${body}`).digest('base64url').slice(0, 11);

/**
 * QR コードに入れる文字。後ろに Mac の印を付け、期限の切れたものと、Mac が出したことの無いものを、
 * 出したものを全部覚えておかなくても見分けられるようにする（D45）。
 * @param {Buffer} secret Mac だけが持つ値
 * @param {Buffer} random 乱数
 * @returns {string} base64url の文字
 */
function makeCode(secret, random) {
    const body = random.toString('base64url');
    return body + tagOf(secret, body);
}

/** この Mac が出したことのある文字か */
function isIssuedCode(secret, code) {
    if (typeof code !== 'string' || code.length < 12 || code.length > 64) return false;
    const a = Buffer.from(tagOf(secret, code.slice(0, -11)));
    const b = Buffer.from(code.slice(-11));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** 新しい QR コードの待ち。文字そのものは持たない（前の待ちは、置きかえで消える・D35） */
function newPairing({ id, code, now }) {
    return { id, codeHash: sha256(code), at: now, claim: null };
}

/** いつまで待つか（読んだあとは、読んだ時から数え直す・D34） */
function pairingEndsAt(pairing, limits) {
    return pairing.claim ? pairing.claim.at + limits.approveMs : pairing.at + limits.qrMs;
}

/** まだ使える待ちだけを返す。ちょうどの時刻は、もう使えない（D33） */
function currentPairing(pairing, now, limits) {
    if (!pairing) return null;
    const from = pairing.claim ? pairing.claim.at : pairing.at;
    return now >= from && now < pairingEndsAt(pairing, limits) ? pairing : null;
}

/**
 * iPhone が QR コードを読んだ。まだ覚えない（Mac で押すまで待つ）。
 * @returns {{ok: true, pairing: object}|{ok: false, reason: 'expired'|'used'|'unknown', mistake: boolean}}
 *   mistake は「まちがい」に数えるか（D45）
 */
function claimPairing({ pairing, code, secret, keyId, publicKey, label, digits, now, limits }) {
    if (!isIssuedCode(secret, code)) return { ok: false, reason: 'unknown', mistake: true };
    const live = currentPairing(pairing, now, limits);
    if (!live || live.codeHash !== sha256(code)) return { ok: false, reason: 'expired', mistake: false };
    if (live.claim) {
        return live.claim.keyId === keyId ? { ok: true, pairing: live } : { ok: false, reason: 'used', mistake: false };
    }
    return { ok: true, pairing: { ...live, claim: { keyId, publicKey, label, digits, at: now } } };
}

/** Mac で［この iPhone を覚える］を押した。画面に見えていた待ちと 4 けたが、いまのものと同じときだけ覚える */
function approvePairing({ pairing, devices, id, digits, now, limits }) {
    const live = currentPairing(pairing, now, limits);
    if (!live || !live.claim || live.id !== id || live.claim.digits !== digits) return { ok: false, devices };
    const { keyId, publicKey, label } = live.claim;
    const device = { keyId, publicKey, label, learnedAt: now, usedAt: now };
    return { ok: true, devices: [...devices.filter((d) => d.keyId !== keyId), device] };
}

/** 期限の切れていない iPhone だけ（ちょうど 180 日は切れ・D31） */
function liveDevices(devices, now, limits) {
    return devices.filter((d) => now < d.usedAt + limits.rememberMs);
}

/** 人間が使ったときだけ、期限を延ばす（D32） */
function useDevice(devices, keyId, now, human) {
    return human ? devices.map((d) => (d.keyId === keyId ? { ...d, usedAt: now } : d)) : devices;
}

/** この鍵の iPhone を覚えた日時（覚えていなければ 0）。iPhone は、待つ前と変わったかで「覚えた」と「やめた」を見分ける（D38） */
function learnedAtOf(devices, keyId) {
    const found = devices.find((d) => d.keyId === keyId);
    return found ? found.learnedAt : 0;
}

/** この鍵の iPhone の様子 */
function phoneState({ devices, pairing, keyId, now, limits }) {
    const live = currentPairing(pairing, now, limits);
    if (live && live.claim && live.claim.keyId === keyId) return 'waiting';
    return liveDevices(devices, now, limits).some((d) => d.keyId === keyId) ? 'known' : 'unknown';
}

/** いまのルーターが、家のものか（f8） */
const isHome = (door, router) => Boolean(router) && door.homes.some((h) => h.router === router);

/**
 * 入口を開けるか。閉じるわけがいくつもあるときは、人間が自分でしたこと → 人間が見て決めること → 自動で直ること の順に 1 つ出す（D40）。
 * 家が 1 つも無いのは、はじめて覚えさせるときと、家を全部外したとき。QR コードを出しているあいだだけ開く（D48・D49）。
 * @returns {{open: boolean, reason: ''|'human'|'mistakes'|'cert'|'network'|'router'|'away'|'empty'|'nohome'}}
 */
function gatePlan({ devices, pairing, cert, address, router, door }) {
    const why = door.human ? 'human'
        : door.mistakes ? 'mistakes'
            : !cert.usable ? 'cert'
                : !address ? 'network'
                    : !router ? 'router'
                        : door.homes.length && !isHome(door, router) ? 'away'
                            : pairing ? ''
                                : !devices.length ? 'empty'
                                    : !door.homes.length ? 'nohome' : '';
    return { open: !why, reason: why };
}

/**
 * まちがいを 1 つ数える。端末をまたいで数え、正しく開いても 0 に戻さない（D46）。
 * @param {number[]} list これまでのまちがいの時刻
 * @returns {{list: number[], shut: boolean}} shut は、入口を閉じるか
 */
function addMistake(list, now, limits) {
    const next = [...list.filter((at) => now - at < limits.mistakeMs), now];
    return { list: next, shut: next.length >= limits.mistakeMax };
}

const PAST_MAX = 200;

/**
 * QR コードを読んだことのある鍵の覚え。まちがいに数えないため（D45）と、忘れさせた iPhone に書きかけを消してよいと伝えるため（D29）。
 * 多すぎれば、古いものから忘れる。
 * @param {{keyId: string, forgotten: boolean}[]} past
 */
function rememberPast(past, keyId, forgotten) {
    const old = past.find((p) => p.keyId === keyId);
    if (old && old.forgotten === forgotten) return past;
    return [...past.filter((p) => p !== old), { keyId, forgotten }].slice(-PAST_MAX);
}

/**
 * 証明書をどうするか（D52）。
 * @returns {{usable: boolean, root: 'ok'|'soon'|'expired'|'name'|'missing'|'noname', renewLeaf: boolean, daysLeft: number|null}}
 *   usable は、もとの証明書がいま使えるか。renewLeaf は、Mac の証明書を自動で作り直すか
 */
function certPlan({ name, root, leaf, now, limits }) {
    const bad = (why) => ({ usable: false, root: why, renewLeaf: false, daysLeft: null });
    if (!name) return bad('noname');
    if (!root) return bad('missing');
    if (root.name !== name) return bad('name');
    if (now >= root.notAfter) return bad('expired');
    const left = root.notAfter - now;
    // もとの証明書の期限に合わせて短くした分は、作り直しても延びないので、くり返し作らない
    const clipped = Boolean(leaf) && leaf.notAfter >= root.notAfter;
    return {
        usable: true,
        root: left <= limits.rootWarnMs ? 'soon' : 'ok',
        renewLeaf: !leaf || (!clipped && leaf.notAfter - now <= limits.leafRenewMs),
        daysLeft: Math.ceil(left / DAY),
    };
}

/**
 * 待つ番地を選ぶ。Mac の Wi-Fi・有線（en<番号>）の、家の中だけで使う番地に限る。
 * VPN（utun）・仮想マシン（bridge・vmnet）では待たない。
 * @param {object} interfaces os.networkInterfaces() の形
 * @returns {{name: string, address: string}} 口の名前と IPv4 の番地。無ければ空
 */
function lanPort(interfaces) {
    const home = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
    const names = Object.keys(interfaces).filter((n) => /^(en|eth)\d+$/.test(n))
        .sort((a, b) => a.localeCompare(b, 'en', { numeric: true })); // en2 は en10 より先
    for (const n of names) {
        const found = (interfaces[n] || []).find((a) => a.family === 'IPv4' && !a.internal && home.test(a.address));
        if (found) return { name: n, address: found.address };
    }
    return { name: '', address: '' };
}
const lanAddress = (interfaces) => lanPort(interfaces).address;

/** `route -n get default` の文から、ルーターの番地（IPv4）と口の名前を読む */
function parseRoute(text) {
    const of = (key) => (new RegExp(`^[ \\t]*${key}: (\\S+)`, 'm').exec(text) || ['', ''])[1];
    const gateway = of('gateway');
    return { gateway: /^\d{1,3}(\.\d{1,3}){3}$/.test(gateway) ? gateway : '', name: of('interface') };
}

/** `arp -n <番地>` の文から、ルーターの機械の番地（MAC）を読む。まだ分からない・相手を指さない番地なら空 */
function parseArp(text, name) {
    for (const line of String(text).split('\n')) {
        const found = / at ([0-9a-f]{1,2}(?::[0-9a-f]{1,2}){5}) on (\S+)/i.exec(line);
        if (!found || found[2] !== name) continue;
        const mac = found[1].toLowerCase().split(':').map((v) => v.padStart(2, '0')).join(':');
        if (mac !== '00:00:00:00:00:00' && mac !== 'ff:ff:ff:ff:ff:ff') return mac;
    }
    return '';
}

/** Mac の名前を「○○.local」にする。QR コードと証明書に入れてよい形でなければ空 */
function localName(raw) {
    const name = String(raw || '').trim().toLowerCase().replace(/\.local$/, '');
    return /^[a-z0-9][a-z0-9-]{0,49}$/.test(name) ? `${name}.local` : '';
}

/** iPhone が「証明書を信じない」と返して切った印（TLS の alert。unknown_ca・certificate_unknown・bad_certificate） */
const TRUST_ALERTS = new Set([
    'ERR_SSL_TLSV1_ALERT_UNKNOWN_CA', 'ERR_SSL_SSLV3_ALERT_CERTIFICATE_UNKNOWN', 'ERR_SSL_SSLV3_ALERT_BAD_CERTIFICATE',
    'ERR_SSL_SSL/TLS_ALERT_CERTIFICATE_UNKNOWN', 'ERR_SSL_SSL/TLS_ALERT_BAD_CERTIFICATE',
]);

/** TLS の失敗が、証明書を信じなかったためか */
function isTrustRefusal(code) {
    return TRUST_ALERTS.has(code);
}

module.exports = {
    DEFAULT_LIMITS, limitsFrom, makeCode, newPairing, pairingEndsAt, currentPairing, claimPairing, approvePairing,
    liveDevices, useDevice, learnedAtOf, phoneState, isHome, gatePlan, addMistake, rememberPast, certPlan, lanPort, lanAddress, parseRoute, parseArp,
    localName, isTrustRefusal,
};
