/*
 * iPhone のページ（#6123）。中継（ホスト用の clone）が出す。
 * このページの中に、取り出せない鍵（ECDSA P-256）を作って IndexedDB に置き、その署名で見分けてもらう（D2）。
 * cookie は使わない。コンテナから来たものを、このページ（この鍵に触れる所）で動かさない。MIT License
 */
'use strict';
const $ = (id) => document.getElementById(id);
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
let waiting = false;
let firstTime = false;
let learnedBefore = 0; // 待ちはじめたときの、覚えた日時（覚えていなければ 0）
let timer = 0;
let turn = 0;
// 返事を待つ長さ（#6202）。Mac が寝た・電波が弱いときは、切れたと分からないまま返事だけが来ない。決めた訳は docs/autopilot/phone-gate.md の「返事を待つ長さ」
const READ_LIMIT_MS = 8000; // すぐ返るもの（1 回だけの番号・番の一覧・開けるか）
const WORK_LIMIT_MS = 70000; // Mac が GitHub を読み書きするもの。中継がモニターを待つ 60 秒（monitor-link.js）より長くする
const CALL_MS = 5000; // 長く待つあいだ、中継に声をかける間
let unread = ''; // まだ Mac に届いていない QR コードの文字（つながらなかったら、もう一度送る）

const SCREENS = {
    paired: { title: 'はじめまして', tone: 'ok', note: 'この iPhone を覚えました。次からは、ブックマークを押すだけで開きます。', sub: '［共有］→［ホーム画面に追加］で、アプリのように置けます。', go: true },
    waiting: { title: 'はじめまして', note: 'Mac にも、同じ 4 けたが出ていますか。', sub: '同じなら、Mac で［この iPhone を覚える］を押してください。押すまで、このまま待ちます。' },
    unknown: { title: 'autopilot', tone: 'warn', note: '覚えていない iPhone です' },
    cancelled: { title: 'autopilot', tone: 'warn', note: '取り消されました。Mac で新しい QR コードを出して、もう一度読んでください。' },
    expired: { title: 'autopilot', tone: 'warn', note: 'この QR コードは、もう使えません。Mac で新しい QR コードを出して、読んでください。' },
    used: { title: 'autopilot', tone: 'warn', note: 'この QR コードは、ほかのスマホが先に読みました。Mac で［やめる］を押して、新しい QR コードを読んでください。' },
    off: { title: 'autopilot', tone: 'warn', note: '開けません。家の外にいるか、入口が閉じています。家の Wi-Fi につないでいるかと、Mac の「スマホの入口」を確かめてください。', sub: '知らせは、外でも届きます。答えは GitHub で書けます。', again: true },
    nokey: { title: 'autopilot', tone: 'warn', note: 'この iPhone の中に鍵を作れませんでした。Safari のプライベートブラウズを切って、もう一度 QR コードを読んでください。' },
};

function show(name, digits = '') {
    leaveDesk();
    const s = SCREENS[name];
    $('title').textContent = s.title;
    $('net').textContent = name === 'off' ? 'つながっていません' : 'つながっています';
    $('note').className = `note ${s.tone || ''}`;
    const sub = [name === 'off' ? unsentWords() : '', s.sub || ''].join('');
    for (const [id, value] of [['note', s.note], ['sub', sub], ['digits', digits]]) {
        if ($(id).textContent !== value) $(id).textContent = value;
        $(id).hidden = !value;
    }
    $('go').hidden = !s.go;
    $('again').hidden = !s.again;
    $('github').hidden = !s.again;
}

const done = (req) => new Promise((ok, ng) => { req.onsuccess = () => ok(req.result); req.onerror = () => ng(req.error); });

async function openKeys() {
    const req = indexedDB.open('autopilot-phone', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('keys');
    return done(req);
}

/** この iPhone の鍵。make のときだけ、無ければ作る。2 つの画面で同時に作っても、先に置いた 1 つを使う */
async function readKeys(make) {
    const db = await openKeys();
    const get = () => done(db.transaction('keys').objectStore('keys').get('device'));
    const kept = await get();
    if (kept || !make) return kept;
    const made = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    await done(db.transaction('keys', 'readwrite').objectStore('keys').add(made, 'device')).catch(() => {});
    return get();
}

/** 送って、返事を最後まで読む。limit を過ぎたら投げる。stop を渡すと、外からもやめられる */
async function ask(path, options, limit, stop = new AbortController()) {
    const end = setTimeout(() => stop.abort(), limit);
    try {
        return await (await fetch(path, { ...options, signal: stop.signal })).json();
    } finally {
        clearTimeout(end);
    }
}
const readNonce = () => ask('/api/nonce', {}, READ_LIMIT_MS);

/** 時間のかかるものを待つ。GitHub が遅いだけか、つながりが止まったのかを見分けるため、待つあいだ中継に声をかけ、返事が無ければやめる */
async function askWork(path, options) {
    const stop = new AbortController();
    let timer = 0;
    let waiting = true;
    const call = () => {
        if (waiting) timer = setTimeout(() => readNonce().then(call, () => stop.abort()), CALL_MS);
    };
    call();
    try {
        return await ask(path, options, WORK_LIMIT_MS, stop);
    } finally {
        waiting = false;
        clearTimeout(timer);
    }
}

/** 署名を付けて送る。1 回だけの番号が古くなっていたら、1 回だけやり直す */
async function send(path, data, keys) {
    const jwk = await crypto.subtle.exportKey('jwk', keys.publicKey);
    const body = JSON.stringify({ ...data, publicKey: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y } });
    const quick = path !== '/api/monitor' || data.door === 'GET /board';
    for (let i = 0; ; i++) {
        const { nonce } = await readNonce();
        const text = await signedText({ method: 'POST', path, host: location.host, nonce, body });
        const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, new TextEncoder().encode(text));
        const options = { method: 'POST', headers: { 'content-type': 'application/json', 'x-phone-nonce': nonce, 'x-phone-sign': b64(sig) }, body };
        const out = quick ? await ask(path, options, READ_LIMIT_MS) : await askWork(path, options);
        if (out.state !== 'retry' || i) return out;
    }
}

/** use は 'open'（人間が開いた）か 'auto'（待つあいだの読み直し。覚えている日数を延ばさない） */
async function check(use) {
    clearTimeout(timer);
    const code = unread;
    const mine = ++turn;
    let keys;
    try {
        keys = await readKeys(Boolean(code));
    } catch {
        keys = null;
        if (code) { show('nokey'); return; }
    }
    if (!keys) { show('unknown'); return; }
    let out;
    try {
        out = code ? await send('/api/pair', { code }, keys) : await send('/api/open', { use }, keys);
    } catch {
        out = { state: 'off' };
    }
    if (out.state !== 'known' && !SCREENS[out.state]) out = { state: 'off' }; // Mac の側の失敗を「覚えていない」と言わない
    if (mine !== turn) return; // あとから始めた確かめがあれば、古い返事は使わない
    if (out.state !== 'off') unread = '';
    if (out.wipe) wipeKept(); // Mac で忘れさせた（D29）
    if (out.state === 'waiting') {
        waiting = true;
        firstTime = true;
        learnedBefore = out.learnedAt;
        show('waiting', out.digits);
    } else if (waiting && out.state === 'known' && out.learnedAt === learnedBefore) {
        // 覚えている iPhone の覚え直しを、Mac でやめた。前に覚えた分は、そのまま使える
        show('cancelled');
        waiting = false;
        firstTime = false;
    } else if (out.state === 'known') {
        if (firstTime) show('paired');
        else enterDesk();
        waiting = false;
    } else if (out.state === 'off') {
        if (!keepDesk()) show('off');
    } else {
        show(waiting && out.state === 'unknown' ? 'cancelled' : out.state);
        waiting = false;
    }
    if (waiting) timer = setTimeout(() => check('auto'), 2000);
}

/** QR コードから開いたか。文字はすぐ URL から消す（ブックマークや履歴に残さない） */
function start() {
    const code = location.hash.slice(1);
    if (code) {
        unread = code;
        history.replaceState(null, '', '/');
        // 片づけられにくくなるよう頼む（断られても続ける）
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    }
    check('open');
}

$('go').addEventListener('click', () => { firstTime = false; enterDesk(); });
$('again').addEventListener('click', () => check('open'));
document.addEventListener('visibilitychange', () => { if (!document.hidden) check('open'); });
window.addEventListener('hashchange', start); // 開いたままのタブで、新しい QR コードを読んだとき
startDesk();
start();
