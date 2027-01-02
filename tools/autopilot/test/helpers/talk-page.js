'use strict';
// SPDX-License-Identifier: MIT
/** 「新しいアイデアを話す」と作業机の描画のテストで使う、ブラウザの代わりの小さなページ */
const vm = require('node:vm');
const { MONITOR_HTML } = require('../../src/monitor');
const { scriptOf } = require('./page-script');

const script = scriptOf(MONITOR_HTML);

/** ページのスクリプトを、起動の所（イベント）の手前まで動かす。要素は id ごとに 1 つずつ作る */
function page({ store = {}, fetch = async () => { throw new Error('offline'); }, open = () => null, copied = [] } = {}) {
    const els = {};
    const make = (id) => ({ id, innerHTML: '', textContent: '', hidden: false, value: '', dataset: {}, style: {}, open: false, contains: () => false, focus() { ctx.document.activeElement = this; },
        classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, removeAttribute() {}, querySelectorAll: () => [], addEventListener() {} });
    const el = (id) => (els[id] = els[id] || make(id));
    const ctx = vm.createContext({
        console, Headers, URL, CSS: { escape: String }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, CustomEvent: class {},
        document: { getElementById: el, querySelector: (s) => el('q:' + s), querySelectorAll: () => [], addEventListener() {}, activeElement: null, visibilityState: 'visible', documentElement: el('html'), body: el('body') },
        localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
        navigator: {}, location: { hash: '', href: 'http://127.0.0.1/', origin: 'http://127.0.0.1' }, fetch,
    });
    ctx.window = ctx;
    ctx.addEventListener = () => {};
    ctx.open = open;
    ctx.navigator.clipboard = { writeText: async (x) => { copied.push(x); } };
    ctx.getComputedStyle = () => ({ getPropertyValue: () => '0' });
    ctx.matchMedia = () => ({ matches: true, addEventListener() {} });
    vm.runInContext(script.slice(0, script.indexOf('// ---- イベント ----'))
        + '\nvar toasts = []; toast = (m) => { toasts.push(m); };'
        + 'this.api = { set: (list) => { setTalks({ talks: list }); }, open: openTalk, act: talkAction, draw: renderTalk, input: talkFieldInput, word: talkWordInput, flush: flushTalkFields, get: getTalk, toasts, sync: syncTalk, log: loadTalkLog, send: () => sendTalk(null), images: () => tkImages, attach: (im) => { tkImages.push(im); }, desk: (d) => { lastBoard = d; renderInbox(d); }, tasks: (r) => { lastTasks = r; }, last: taskLastAction };', ctx);
    return { ...ctx.api, store, el, ctx, copied, body: () => el('talkbody').innerHTML, desk: (d) => { ctx.api.desk(d); return el('inbox-wait').innerHTML; } };
}

module.exports = { page };
