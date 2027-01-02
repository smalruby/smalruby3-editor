'use strict';
/** 返事が来ないままのときに、待つのをやめて「つながらない」にする（#6202・J9）。phone.js の send を、進められる時計で動かす。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const web = (f) => fs.readFileSync(path.join(__dirname, '../phone-gate/web', f), 'utf8');
const SEC = 1000;
const BOARD = { door: 'GET /board', use: 'auto' };
const ANSWER = { door: 'POST /answer', data: {}, use: 'act' };

/** answer(path, n) が null を返すあいだは、返事が来ない */
async function open(answer) {
    const clock = { now: 0 };
    const timers = new Map();
    let seq = 0;
    const asked = [];
    const el = () => ({ addEventListener() {}, textContent: '', hidden: false });
    const page = vm.createContext({
        document: { hidden: false, addEventListener() {}, getElementById: el }, window: { addEventListener() {} }, navigator: {}, history: {}, location: { hash: '', host: 'mac.local:8791' },
        crypto, TextEncoder, AbortController, btoa, console, startDesk() {}, leaveDesk() {}, unsentWords: () => '',
        indexedDB: { open() { throw new Error('none'); } },
        setTimeout: (run, ms) => { timers.set(++seq, { run, at: clock.now + ms }); return seq; }, clearTimeout: (n) => timers.delete(n),
        fetch: (p, { signal } = {}) => new Promise((ok, ng) => {
            asked.push([p, clock.now]);
            if (signal) signal.addEventListener('abort', () => ng(new Error('aborted')));
            const r = answer(p, clock.now);
            const give = (x) => ok({ json: async () => x });
            if (r && r.wait) timers.set(++seq, { run: () => give(r.out), at: clock.now + r.wait });
            else if (r) give(r);
        }),
    });
    vm.runInContext(`${web('signed-text.js')}\n${web('phone.js')}`, page);
    page.keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((ok) => setTimeout(ok, 2)); };
    await settle();
    return {
        asked, clock, timers,
        /** 終わるまで 1 秒ずつ進める。@returns {{end: string, at: number, out?: object}} */
        async send(data, max = 200 * SEC) {
            const from = clock.now;
            let done = null;
            page.data = data;
            vm.runInContext("send('/api/monitor', data, keys)", page).then((out) => { done = { end: 'ok', out }; }, () => { done = { end: 'off' }; });
            await settle();
            while (!done && clock.now - from < max) {
                clock.now += SEC;
                for (const [n, t] of [...timers]) if (t.at <= clock.now) { timers.delete(n); t.run(); }
                await settle();
            }
            return { ...(done || { end: 'waiting' }), at: clock.now - from };
        },
    };
}
const nonce = { nonce: 'n' };
const done = { state: 'ok', status: 200, data: {} };

test('J9: 番号の返事が来なければ、読むものも送るものも、数秒で待つのをやめる', async () => {
    for (const data of [BOARD, ANSWER]) {
        const p = await open(() => null);
        const r = await p.send(data);
        assert.deepEqual([r.end, r.at], ['off', 8 * SEC], data.door);
        assert.equal(p.timers.size, 0, '時計を残さない');
    }
});

test('J9: 番の一覧の返事が来なければ、中継が動いていても、数秒で待つのをやめる', async () => {
    const p = await open((to) => (to === '/api/nonce' ? nonce : null));
    const r = await p.send(BOARD);
    assert.deepEqual([r.end, r.at], ['off', 8 * SEC]);
});

test('送ったあとにつながりが止まったら、声をかけても返事が無いので、長くは待たない', async () => {
    const p = await open((to, at) => (to === '/api/nonce' && at === 0 ? nonce : null));
    const r = await p.send(ANSWER);
    assert.deepEqual([r.end, r.at], ['off', 13 * SEC]);
    assert.equal(p.timers.size, 0);
});

test('GitHub が遅いだけなら（中継は返事をする）、早すぎる「つながらない」にせず、終わりまで待つ', async () => {
    const p = await open((to) => (to === '/api/nonce' ? nonce : { wait: 55 * SEC, out: done }));
    const r = await p.send(ANSWER);
    assert.deepEqual([r.end, r.at, r.out], ['ok', 55 * SEC, done]);
    const pings = p.asked.length;
    assert.equal(p.timers.size, 0, '返事のあとは、もう声をかけない');
    assert.ok(pings > 5);
});

test('中継は返事をするのに、いつまでも終わらないものは、70 秒でやめる（モニターを待つ 60 秒より長い）', async () => {
    const p = await open((to) => (to === '/api/nonce' ? nonce : null));
    const r = await p.send(ANSWER);
    assert.deepEqual([r.end, r.at], ['off', 70 * SEC]);
    assert.equal(p.timers.size, 0);
});
