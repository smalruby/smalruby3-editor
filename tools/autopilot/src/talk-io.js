'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk-io.js — 話したこと（talk.js）の置き場と HTTP の口（#6130）。
 *
 * 置き場は daemon の状態の置き場の `talks/<id>/`（`talk.json` と画像）。git に入れず、コンテナの外に出さない。期限を決めずに残し、
 * 人間が 1 つずつ消す。1 件ずつフォルダを分けるので、1 つが壊れてもほかは読め、消すとフォルダごと無くなる。
 * 書けなかったときはメモリにも残さず、受け口が「渡せませんでした」と返す。話した言葉は、ログ・失敗の記録に出さない。
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { stateDir } = require('./current-status-job');
const T = require('./talk');

const IMAGE_BYTES_MAX = 5 * 1024 * 1024;
/** 画像は base64 で届くので 4/3 倍になる */
const BODY_BYTES_MAX = Math.ceil(T.IMAGES_MAX * IMAGE_BYTES_MAX * 4 / 3) + 200_000;
const ID_RE = /^t-[A-Za-z0-9-]{1,40}$/;
const IMAGE_MIME = Object.freeze({ png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' });

/**
 * 話したことの置き場。起動のときに全部読み、そのあとはメモリから返す。
 * @param {{dir?:string, log?:Function}} [o]
 */
function createTalkStore({ dir = path.join(stateDir(), 'talks'), log = () => {} } = {}) {
    const talks = new Map();
    /** 読めなかったもの。上書きも自動の片づけもせず、人間に見せる */
    const broken = new Set();
    const at = (id, name = '') => path.join(dir, id, name);
    let names = [];
    try { names = fs.readdirSync(dir); } catch (e) { if (e.code !== 'ENOENT') log(`talks: cannot read: ${e.code}`); }
    for (const id of names.filter((n) => ID_RE.test(n))) {
        try {
            const t = JSON.parse(fs.readFileSync(at(id, 'talk.json'), 'utf8'));
            if (!t || t.id !== id || typeof t.text !== 'string' || !Array.isArray(t.images) || !t.state) throw new Error('shape');
            talks.set(id, t);
        } catch (e) { broken.add(id); log(`talks: ${id} is broken (${e.code || e.name})`); }
    }
    return {
        list: () => [...talks.values()].sort((a, b) => a.at - b.at),
        broken: () => [...broken],
        get: (id) => talks.get(id) || null,
        /** 書いてから覚える。書けなければ投げ、前のものが残る */
        put(t, blobs = []) {
            const isNew = !talks.has(t.id);
            try {
                fs.mkdirSync(at(t.id), { recursive: true, mode: 0o700 });
                t.images.forEach((im, i) => { if (blobs[i]) fs.writeFileSync(at(t.id, `${im.n}.${im.type}`), blobs[i], { mode: 0o600 }); });
                fs.writeFileSync(at(t.id, 'talk.json.tmp'), JSON.stringify(t, null, 1), { mode: 0o600 });
                fs.renameSync(at(t.id, 'talk.json.tmp'), at(t.id, 'talk.json'));
            } catch (e) {
                if (isNew) try { fs.rmSync(at(t.id), { recursive: true, force: true }); } catch { /* 置き場そのものが使えない */ }
                throw e;
            }
            talks.set(t.id, t);
        },
        /** ファイルに書けないときに、メモリの様子だけを変える（同じものを、すぐにくり返し読み始めないため） */
        remember(t) { if (talks.has(t.id)) talks.set(t.id, t); },
        /** 1 つ消す（画像も）。あれば true */
        remove(id) {
            if (!talks.has(id) && !broken.has(id)) return false;
            fs.rmSync(at(id), { recursive: true, force: true });
            talks.delete(id);
            broken.delete(id);
            return true;
        },
        imageFile(id, n) {
            const t = talks.get(id);
            const im = t && t.images.find((x) => x.n === n);
            return im && IMAGE_MIME[im.type] ? { file: at(id, `${n}.${im.type}`), mime: IMAGE_MIME[im.type] } : null;
        },
    };
}

/** 画面に返す形。様子（phase）は時刻から決めるので、置かずにここで足す */
const talkView = (t, now) => ({ ...t, phase: T.talkPhase(t, now) });

/** 届いた画像を確かめる。1 枚でも合わなければ、何も置かない */
function readImages(images) {
    const blobs = [];
    for (const im of images) {
        const buf = im && typeof im.data === 'string' ? Buffer.from(im.data, 'base64') : Buffer.alloc(0);
        if (buf.length > IMAGE_BYTES_MAX) return { error: `画像が大きすぎます（1 枚 ${IMAGE_BYTES_MAX / 1024 / 1024} MB まで）。` };
        const type = T.imageTypeOf(buf);
        if (!type) return { error: '画像として読めないものがあります。PNG・JPEG・GIF・WebP を使ってください。' };
        blobs.push({ buf, type });
    }
    return { blobs };
}

/**
 * POST の 1 回分。
 * @param {object} ctx { cfg, state, log }
 * @param {string} op `add`・`again`・`stop`・`remove`
 * @param {object} body
 * @returns {{status:number, body:object}}
 */
function talkOnce({ cfg, state, log }, op, body) {
    const store = state.talkStore;
    const now = cfg.now();
    const limits = T.talkLimits(cfg.settings);
    const no = (status, error, message, more) => ({ status, body: { error, message, ...more } });
    const save = (t, blobs, failed) => {
        try { store.put(t, blobs); } catch (e) {
            log(`talks: not saved: ${e.code || e.name}`);
            return no(500, 'talk not saved', failed);
        }
        return { status: 200, body: { ok: true, talk: talkView(t, now) } };
    };
    if (op === 'add') {
        const p = T.checkTalkInput(body);
        if (!p.ok) return no(400, 'bad talk', p.error);
        const { blobs, error } = readImages(p.images);
        if (error) return no(400, 'bad image', error);
        const t = T.newTalk({
            id: `t-${now.toString(36)}-${crypto.randomBytes(4).toString('hex')}`, text: p.text, issue: p.issue,
            images: blobs.map((b, i) => ({ n: i + 1, type: b.type, bytes: b.buf.length })),
        }, { now, waiting: T.waitingCount(store.list()), limits });
        return save(t, blobs.map((b) => b.buf), '保存できなかったので、渡せませんでした。書いた言葉を残したまま、もう一度押してください。');
    }
    const id = body && typeof body.id === 'string' ? body.id : '';
    if (op === 'remove') {
        try { if (store.remove(id)) return { status: 200, body: { ok: true, id } }; } catch (e) {
            log(`talks: not removed: ${e.code || e.name}`);
            return no(500, 'talk not removed', '消せませんでした。もう一度押してください。');
        }
        return no(404, 'no such talk', 'もうありません。');
    }
    const t = store.get(id);
    if (!t) return no(404, 'no such talk', 'もうありません。');
    const changed = no(409, 'the talk has changed', '様子が変わりました。いまの様子を見てください。', { notNow: true, talk: talkView(t, now) });
    if (op === 'stop') {
        const next = T.endTalk(t, 'stopped', now);
        return next === t ? changed : save(next, [], '保存できなかったので、やめられませんでした。もう一度押してください。');
    }
    const next = T.askAgain(t, { now, waiting: T.waitingCount(store.list().filter((x) => x.id !== id)), limits });
    return next ? save(next, [], '保存できなかったので、頼めませんでした。もう一度押してください。') : changed;
}

const OPS = Object.freeze({ '/talks': 'add', '/talks/again': 'again', '/talks/stop': 'stop', '/talks/remove': 'remove' });

/**
 * `GET /talks`・`GET /talks/image`・`POST /talks`・`/talks/again`・`/talks/stop`・`/talks/remove`。扱ったら true。GitHub は読まない。
 * @param {object} ctx { cfg, state, log, onChange } onChange は、読み始めるものができたとき
 */
function handleTalkHttp(req, res, url, ctx) {
    const p = url.pathname;
    if (p !== '/talks' && !p.startsWith('/talks/')) return false;
    const { cfg, state } = ctx;
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); return true; };
    const store = state.talkStore;
    if (!store) { req.resume(); return send(503, { error: 'talks are not ready', message: 'まだ使えません。少し待ってください。', notNow: true }); }
    if (req.method === 'GET' && p === '/talks') {
        return send(200, { talks: store.list().map((t) => talkView(t, cfg.now())), broken: store.broken() });
    }
    if (req.method === 'GET' && p === '/talks/image') {
        const im = store.imageFile(url.searchParams.get('id'), Number(url.searchParams.get('n')));
        let bytes = null;
        try { bytes = im && fs.readFileSync(im.file); } catch { /* 下で 404 */ }
        if (!bytes) return send(404, { error: 'no such image' });
        res.writeHead(200, { 'content-type': im.mime, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' });
        res.end(bytes);
        return true;
    }
    const op = OPS[p];
    if (!op) { req.resume(); return send(404, { error: 'not found' }); }
    if (req.method !== 'POST') { req.resume(); return send(405, { error: 'method not allowed' }); }
    const chunks = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size <= BODY_BYTES_MAX) chunks.push(c); });
    req.on('end', () => {
        if (size > BODY_BYTES_MAX) return send(413, { error: 'too large', message: '画像が大きすぎます。枚数を減らしてください。' });
        let body;
        try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return send(400, { error: 'invalid json', message: '渡したものの形が正しくありません。' }); }
        const r = talkOnce(ctx, op, body);
        send(r.status, r.body);
        if (r.status === 200 && ctx.onChange) ctx.onChange();
        return true;
    });
    return true;
}

module.exports = { createTalkStore, handleTalkHttp, talkOnce, IMAGE_BYTES_MAX };
