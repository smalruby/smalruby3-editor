/* Mac の「スマホの入口」のページ（#6123）。中継が出す。モニターの画面とは別のもの（D1）。MIT License */
'use strict';
const $ = (id) => document.getElementById(id);
const token = document.querySelector('meta[name=token]').content;
const two = (n) => String(n).padStart(2, '0');
let state = null;
let endsAt = 0;
let busy = false;
let calls = 0;

const NOTICES = {
    'qr-expired': 'QR コードの時間が過ぎました。もう一度［スマホを足す］を押してください。',
    'claim-expired': '［この iPhone を覚える］を押さないまま時間が過ぎたので、取り消しました。もう一度［スマホを足す］を押してください。',
    'network-changed': 'Wi-Fi が替わったので、QR コードを取り消しました。',
    learned: 'iPhone を覚えました。',
};
const REASONS = {
    empty: 'まだ 1 台も覚えていません。QR コードを出しているあいだだけ、入口が開きます。',
    network: 'Mac が Wi-Fi につながっていないので、開けません。つなぐと、自動で開きます。',
    cert: '証明書が使えないので、開けません。下の案内を見てください。',
    EADDRINUSE: '入口のポートを、ほかのプログラムが使っているので、開けません。',
};
const CERTS = {
    soon: (s) => `証明書の期限まで、あと ${s.cert.daysLeft} 日です。作り直して、どの iPhone にも入れ直してください。入れ直すまで、iPhone からは開けません。`,
    expired: () => '証明書の期限が切れました。作り直して、どの iPhone にも入れ直してください。',
    name: () => 'Mac の名前が変わったので、いまの証明書は使えません。作り直して iPhone に入れ、もう一度覚えさせてください。',
    noname: () => 'Mac の名前を読めないか、使えない形です。Mac の［システム設定］→［一般］→［共有］の［ローカルホスト名］を、英数字と「-」だけの 50 字までにしてください。',
};

const clock = (ms, now) => {
    const d = new Date(ms);
    const time = `${d.getHours()}:${two(d.getMinutes())}`;
    return d.toDateString() === new Date(now).toDateString() ? time : `${d.getMonth() + 1}/${d.getDate()} ${time}`;
};
const text = (id, value) => { if ($(id).textContent !== value) $(id).textContent = value; };
const note = (id, value) => { text(id, value); $(id).hidden = !value; };

function drawPair(p) {
    $('pair').hidden = !p;
    if (!p) return;
    const box = `-4 -4 ${p.size + 8} ${p.size + 8}`; // まわりの余白は 4 つ分
    const shape = $('qr').querySelector('path');
    if (shape.getAttribute('d') !== p.path) { $('qr').setAttribute('viewBox', box); shape.setAttribute('d', p.path); }
    text('minutes', String(state.limits.qrMinutes));
    $('before').hidden = Boolean(p.digits);
    $('after').hidden = !p.digits;
    text('digits', p.digits);
    text('label', p.label || 'iPhone');
    $('approve').disabled = busy || !p.digits;
}

const whyShut = () => (state.open ? '' : REASONS[state.reason] || `入口を開けませんでした（${state.reason}）。`);

function drawDoor() {
    $('door').hidden = Boolean(state.pairing);
    $('tag').classList.toggle('on', state.open);
    text('tag', state.open ? '開いています' : '閉じています');
    text('reason', whyShut());
    const rows = state.devices.map((d) => {
        const at = new Date(d.learnedAt);
        return [d.label, `覚えた日 ${at.getMonth() + 1}/${at.getDate()}・最後に開いた ${clock(d.usedAt, state.now)}`];
    });
    if ($('phones').dataset.shown !== JSON.stringify(rows)) {
        $('phones').dataset.shown = JSON.stringify(rows);
        $('phones').replaceChildren(...rows.map(([name, sub]) => {
            const li = document.createElement('li');
            li.append(Object.assign(document.createElement('strong'), { textContent: name }), Object.assign(document.createElement('small'), { textContent: sub }));
            return li;
        }));
    }
    $('add').disabled = busy || ['name', 'expired', 'noname'].includes(state.cert.root) || state.reason === 'network';
}

function drawCert() {
    const why = CERTS[state.cert.root];
    const refused = state.trust && state.trust.kind === 'refused';
    $('cert').hidden = !(why || refused || state.pairing || !state.devices.length || !state.cert.seen);
    text('cert-title', why ? '証明書' : !state.cert.seen && state.devices.length ? 'どの iPhone にも、新しい証明書を入れます' : 'はじめての iPhone は、先に証明書を入れます');
    note('cert-note', why ? why(state) : refused
        ? `iPhone が、証明書を信じずに切りました（${clock(state.trust.at, state.now)}）。［証明書信頼設定］が、まだ切です。下の 3 を見てください。証明書をまだ入れていないときは、1 から行います。`
        : '');
    $('renew-box').hidden = !['soon', 'expired', 'name'].includes(state.cert.root);
    $('steps').hidden = Boolean(why); // 先に作り直す。古い証明書を入れさせない
    text('subject', state.cert.subject);
    text('trust', state.trust && state.trust.kind === 'ok' ? `最後に来た iPhone は、証明書を信じています（${clock(state.trust.at, state.now)}）。` : '');
}

function draw() {
    endsAt = state.pairing ? Date.now() + state.pairing.leftMs : 0;
    // QR コードを出しているのに入口が開いていなければ、読んでもつながらないので、わけを出す
    note('notice', (state.pairing && whyShut()) || NOTICES[state.notice] || '');
    $('notice').className = state.notice === 'learned' ? 'note ok' : 'note warn';
    drawPair(state.pairing);
    drawDoor();
    drawCert();
    for (const id of ['cancel', 'renew']) $(id).disabled = busy;
    countdown();
}

function countdown() {
    const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
    text('left', `${Math.floor(left / 60)}:${two(left % 60)}`);
}

async function call(path, body = {}) {
    const mine = ++calls;
    const res = await fetch(path, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-autopilot-token': token }, body: JSON.stringify(body),
    });
    if (res.status === 403) { location.reload(); return; } // 中継が起動し直して、合言葉が替わった
    const next = await res.json();
    if (mine !== calls || !next.cert) return; // あとから頼んだ返事が先に来ていたら、古い様子で上書きしない
    state = next;
}

async function act(path, body) {
    if (busy) return;
    busy = true;
    draw();
    try {
        await call(path, body);
    } catch {
        offline();
        return;
    } finally {
        busy = false;
    }
    draw();
}

function offline() {
    for (const id of ['pair', 'door', 'cert']) $(id).hidden = true;
    note('notice', '中継が動いていません。Mac のターミナルで bin/devc phone を実行してください。');
    $('notice').className = 'note warn';
}

async function poll() {
    try {
        if (!busy) { await call('/api/state'); draw(); }
    } catch {
        offline();
    }
    setTimeout(poll, state && state.pairing ? 1000 : 3000);
}

$('add').addEventListener('click', () => act('/api/qr/new'));
$('approve').addEventListener('click', () => state.pairing && act('/api/qr/approve', { id: state.pairing.id, digits: state.pairing.digits }));
// 4 けたが合わずにやめたときは、新しい QR コードを出す（D36）。だれも読んでいなければ、一覧に戻る
$('cancel').addEventListener('click', () => state.pairing && act(state.pairing.digits ? '/api/qr/new' : '/api/qr/cancel', { id: state.pairing.id }));
$('renew').addEventListener('click', () => act('/api/cert/renew'));
setInterval(countdown, 250);
poll();
