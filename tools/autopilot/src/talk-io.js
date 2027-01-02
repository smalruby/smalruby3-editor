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
const { talkPlace, talkChoices, talkAsk, talkAskWhy } = require('./monitor-talk');
const { talkTaskPublic } = require('./talk-task');
const P = require('./talk-public');
const { similarRows } = require('./talk-similar');
const { splitTalks, familyOf } = require('./talk-split');
const R = require('./talk-propose');
const { hostPasteOf } = require('./talk-host');
const W = require('./talk-work');
const I = require('./talk-inquiry');
const { sendRows } = require('./talk-send');
const { askFixAgain } = require('./talk-fix');
const { workPlace, workTalks, workUnseen } = require('./monitor-work');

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
        /** 書いてから覚え、置いたものを返す。書けなければ投げ、前のものが残る */
        put(t, blobs = []) {
            const isNew = !talks.has(t.id);
            // 書くたびに進める。画面が、先に頼んだ古い一覧で、あとの中身を戻さないため
            t = { ...t, seq: (t.seq || 0) + 1 };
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
            return t;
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

/** 似たもののいまの様子。手元の板とマージしたものの記録から決め、GitHub は読まない（画面が 5 秒ごとに読む） */
const nearOf = (t, state) => similarRows(t, { items: (state.board && state.board.items) || [], finished: Object.values((state.finished && state.finished.items) || {}), talks: state.talkStore.list() });
/** いまの作業に送るときの候補（#6275）。ほかの種類のときは付けない。GitHub は読まない */
const sendOf = (t, state) => sendRows(t, { items: (state.board && state.board.items) || [], finished: Object.values((state.finished && state.finished.items) || {}), talks: state.talkStore.list(), placeOf: (n) => placeOf(state, n) });
/** 設計に戻した EPIC への頼みは、合意しなおすまで待つ（#6276）。そのあいだは、めやすを過ぎても遅れとして出さない */
const phaseOf = (t, now, state) => { const p = T.talkPhase(t, now); return p === 'late' && t.fix && !t.fix.error && t.fix.state === 'waiting' && (state.returns || {})[t.issue] ? 'fixing' : p; };
/** 画面に返す形。様子（phase）・画像の置き場・作っている最中か（making）・似たもの（near）は、置かずにここで足す。paste は、ホストに貼る文、family・after… は、いっしょに分けたもの */
const talkView = (t, cfg, making, state, sendTo = sendOf(t, state)) => ({ ...t, ...(hostPasteOf(t) ? { paste: hostPasteOf(t) } : {}), phase: phaseOf(t, cfg.now(), state), imageBase: P.talkImageBase(cfg.repo, t.id), making: Boolean(making), near: nearOf(t, state), ...familyOf(t, state.talkStore.list()),
    // 設計待ちの EPIC の本文に足す文。画面が見せ、押したときに同じ文かを確かめる（D18）
    ...(T.talkPhase(t, cfg.now()) === 'add' ? { addText: additionOf(t, cfg).body } : {}),
    ...(t.proposal ? { proposal: { ...t.proposal, phase: T.talkPhase(t.proposal, cfg.now()) } } : {}), ...(t.inquiry ? { inquiry: { ...t.inquiry, phase: T.talkPhase(t.inquiry, cfg.now()) } } : {}),
    ...(t.purpose === 'work' && !T.ENDS.includes(t.state) ? { ways: require('./talk-way').wayView(t, state) } : {}),
    ...(t.purpose === 'work' && require('./talk-way').smallOf(t, state) ? { small: true } : {}),
    ...(sendTo ? { sendTo } : {}) });
/** GitHub に出る文。画面が見せるものと同じ関数・同じ材料で作る */
const publicOf = (t, cfg, state) => ((talkPlace(t) || {}).kind === 'task' ? talkTaskPublic : P.talkPublic)({ ...t, imageBase: P.talkImageBase(cfg.repo, t.id), ...(state ? familyOf(t, state.talkStore.list()) : {}) });
const additionOf = (t, cfg) => P.talkAddition({ ...t, imageBase: P.talkImageBase(cfg.repo, t.id) });

/**
 * 話す所（monitor-work.js）。板と、マージして板から外れたものの記録から決める。GitHub は読まない。
 * どちらにも無い子（済んで外れた子・起動し直して板をまだ読んでいないとき）は、分かっている親の所にする。送ったあとに、答えの付く所と開いている所が分かれないように。
 * @param {object} state
 * @param {number} issue
 * @param {(number|null)} [parent] GitHub で確かめた親。無ければ、前に聞いたときの親か、着手の前に読んだ親（`state.parents`）
 */
function placeOf(state, issue, parent = null) {
    const place = placeIn(state, issue, parent);
    const returned = state.returns && place.ok ? require('./talk-way').returnedView(state, place.issue) : null;
    return returned ? { ...place, returned } : place;
}

function placeIn(state, issue, parent) {
    const items = [...((state.board && state.board.items) || []),
        ...Object.values((state.finished && state.finished.items) || {}).map((x) => ({ ...x, kind: x.size === 'epic' ? 'EPIC' : 'Issue' }))];
    const at = workPlace(items, issue);
    if (at.known) return at;
    const works = state.talkStore ? state.talkStore.list().filter((t) => t.purpose === 'work') : [];
    const asked = works.find((t) => t.about === issue);
    const up = parent || (asked && asked.issue) || (state.parents && state.parents.get(issue));
    // 閉じて消えた小さなタスクは、話に覚えた大きさで分かる（#6362）
    if (!up) return works.some((t) => t.issue === issue && t.size === 'small') ? { ...at, small: true } : at;
    const raw = ((state.itemsCache && state.itemsCache.items) || []).find((x) => x && x.issue === issue);
    return { ...workPlace([...items, { kind: 'Issue', ...raw, issue, parent: { number: up } }], issue), known: false };
}

/** 答える worker が途中で置いた「分かった所」。id は話の id（アイデアの所で聞かれたことは `<id>/a`）。いちばん多く書いたもの（頼み直すと 2 つ動く） */
function readNotes(state, id) {
    const all = [...((state.talkNotes && state.talkNotes.get(id)) || [])].map((f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return []; } });
    return all.reduce((a, b) => (b.length > a.length ? b : a), []);
}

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
 * @param {string} op `add`・`seen`・`got`・`again`・`answer`・`choose`・`split`・`first`・`propose`・`stop`・`close`・`pick`・`unknown`・`draft`・`mark`・`images`・`handed`・`remove`
 * @param {object} body
 * @param {{purpose:string, about:(number|null)}} [as] `add` で、作業の所で聞いたとき（talk-work-io.js）。HTTP の body からは受けない
 * @returns {{status:number, body:object}}
 */
function talkOnce({ cfg, state, log }, op, body, as = {}) {
    const store = state.talkStore;
    const now = cfg.now();
    const limits = T.talkLimits(cfg.settings);
    const no = (status, error, message, more) => ({ status, body: { error, message, ...more } });
    const save = (t, blobs, failed) => {
        let saved;
        try { saved = store.put(t, blobs); } catch (e) {
            log(`talks: not saved: ${e.code || e.name}`);
            return no(500, 'talk not saved', failed);
        }
        return { status: 200, body: { ok: true, talk: talkView(saved, cfg, false, state) } };
    };
    if (op === 'add') {
        const p = T.checkTalkInput(body);
        if (!p.ok) return no(400, 'bad talk', p.error);
        const { blobs, error } = readImages(p.images);
        if (error) return no(400, 'bad image', error);
        const t = T.newTalk({
            id: `t-${now.toString(36)}-${crypto.randomBytes(4).toString('hex')}`, text: p.text, issue: p.issue, ...as,
            images: blobs.map((b, i) => ({ n: i + 1, type: b.type, bytes: b.buf.length })),
        }, { now, waiting: T.waitingCount(store.list()), limits });
        return save(t, blobs.map((b) => b.buf), '保存できなかったので、渡せませんでした。書いた言葉を残したまま、もう一度押してください。');
    }
    const id = body && typeof body.id === 'string' ? body.id : '';
    const t = store.get(id);
    const making = Boolean(state.talkMaking && state.talkMaking.has(id));
    const changed = () => no(409, 'the talk has changed', '様子が変わりました。いまの様子を見てください。', { notNow: true, talk: talkView(t, cfg, making, state) });
    // 押した画面で見ていたものから変わっていたら、先に押したほうだけを効かせる（D64）。書いているだけ（draft）は止めない
    if (t && body.rev !== undefined && body.rev !== T.revOf(t)) return changed();
    // GitHub に作っているあいだに文や行き先が変わると、見えていた文と違うものができる
    if (t && making) return no(409, 'already making', 'いま GitHub に書いているところです。少し待ってください。', { notNow: true, talk: talkView(t, cfg, true, state) });
    if (op === 'remove') {
        try { if (store.remove(id)) return { status: 200, body: { ok: true, id } }; } catch (e) {
            log(`talks: not removed: ${e.code || e.name}`);
            return no(500, 'talk not removed', '消せませんでした。もう一度押してください。');
        }
        return no(404, 'no such talk', 'もうありません。');
    }
    if (!t) return no(404, 'no such talk', 'もうありません。');
    const refused = W.refuseWorkOp(t, op, body, now);
    if (refused && !T.ENDS.includes(t.state)) return no(400, 'not for this talk', refused);
    if (op === 'seen') {
        const next = W.markSeen(t, now);
        return !next ? changed() : next === t ? { status: 200, body: { ok: true, talk: talkView(t, cfg, false, state) } } : save(next, [], '見たことを保存できませんでした。');
    }
    if (T.ENDS.includes(t.state)) return changed();
    if (op === 'stop') return save(T.endTalk(t, 'stopped', now), [], '保存できなかったので、やめられませんでした。もう一度押してください。');
    if (t.made) return no(409, 'already made', `もう #${t.made.issue} ができているので、替えられません。続きを押すか、やめてください。`, { notNow: true, talk: talkView(t, cfg, false, state) });
    if (op === 'close') return save(T.endTalk(t, 'closed', now), [], '保存できなかったので、言い直せませんでした。もう一度押してください。');
    if (op === 'handed') {
        // コピーしたかは問わない（人間が自分で写して渡すこともある・D74）
        const paste = hostPasteOf(t);
        return paste ? save({ ...T.endTalk(t, 'done', now), paste, result: { kind: 'host' } }, [], '保存できませんでした。もう一度押してください。') : no(400, 'nothing to hand', 'この種類には、ホストに貼る文がありません。');
    }
    if (op === 'got') return I.canGot(t) ? save({ ...T.endTalk(t, 'done', now), seenAt: t.seenAt || now, result: { kind: 'answer' } }, [], '保存できませんでした。もう一度押してください。') : no(400, 'no answer yet', 'まだ答えが付いていません。');
    const others = () => ({ now, waiting: T.waitingCount(store.list().filter((x) => x.id !== id)), limits });
    if (op === 'answer') {
        if (!talkAsk(t)) return no(400, 'nothing asked', 'いまは、聞いていることがありません。');
        const p = T.checkTalkInput({ text: body.text, images: body.images });
        if (!p.ok) return no(400, 'bad answer', p.error);
        const { blobs, error } = readImages(p.images);
        if (error) return no(400, 'bad image', error);
        const from = Math.max(0, ...t.images.map((im) => im.n));
        const images = blobs.map((b, i) => ({ n: from + i + 1, type: b.type, bytes: b.buf.length }));
        return save(T.answerAsk(t, { text: p.text, images }, others()), [...t.images.map(() => null), ...blobs.map((b) => b.buf)], '保存できなかったので、渡せませんでした。書いた答えを残したまま、もう一度押してください。');
    }
    if (op === 'choose') {
        const next = T.chooseOption(t, body.n, now);
        return next ? save(next, [], '保存できなかったので、選べませんでした。もう一度押してください。') : no(400, 'bad option', 'その案は選べません。');
    }
    if (op === 'split') return splitOnce();
    if (op === 'first') {
        const next = R.setFirst(t, body.on);
        return next ? save(next, [], '保存できませんでした。もう一度押してください。') : no(400, 'bad first', 'この種類では選べません。');
    }
    if (op === 'propose') {
        const next = R.askProposal(t, others());
        return next ? save(next, [], '保存できなかったので、頼めませんでした。もう一度押してください。') : no(400, 'nothing to propose', talkAskWhy(t) || 'いまは、案を頼めません。');
    }
    if (op === 'pick') {
        const notes = readNotes(state, t.purpose === 'work' ? id : `${id}/a`);
        const next = T.pickPlace(notes.length ? { ...t, notes } : t, body.to, now, others());
        const choice = talkChoices(t).find((c) => c.key === body.to);
        return next ? save(next, [], '保存できなかったので、替えられませんでした。もう一度押してください。') : no(400, 'bad place', (choice && choice.why) || 'その種類には替えられません。');
    }
    if (op === 'unknown') {
        const next = T.setUnknown(t, body.field);
        return next ? save(next, [], '保存できませんでした。もう一度押してください。') : no(400, 'bad field', 'その欄では選べません。');
    }
    if (op === 'draft') {
        const next = T.writeFields(t, body.fields);
        return next ? save(next, [], '書いた所を保存できませんでした。') : no(400, 'bad fields', '書いた所の形が正しくありません。');
    }
    if (op === 'mark') {
        const next = typeof body.words === 'string' ? P.settleMark(t, body) : null;
        return next ? save(next, [], '保存できませんでした。もう一度押してください。') : no(400, 'bad mark', 'その言い換えは使えません。もとの言葉が残らない、1 行の言葉にしてください。');
    }
    if (op === 'images') {
        const next = P.chooseImage(t, body.n, body.on);
        return next ? save(next, [], '保存できませんでした。もう一度押してください。') : no(400, 'bad image', 'その画像は選べません。');
    }
    const next = askFixAgain(t, now, limits) || R.againProposal(t, others()) || I.againInquiry(t, { now, etaAt: now + T.etaMinutes(others().waiting, limits) * 60_000 }) || T.askAgain(t, others());
    return next ? save(next, [], '保存できなかったので、頼めませんでした。もう一度押してください。') : changed();

    /** 分けたものを全部置いてから、もとのものを閉じる。途中で書けなければ、置いた分を消して、分ける前に戻す */
    function splitOnce() {
        if (t.creating || t.adding) return no(409, 'writing was stopped', '前に GitHub に書く途中で止まっています。種類を戻して、もう一度作るか、やめてください。', { notNow: true, talk: talkView(t, cfg, false, state) });
        const r = splitTalks(t, now, others());
        if (!r) return no(400, 'not splittable', 'この話は分けられません。');
        const put = [];
        try {
            const blobs = t.images.map((im) => fs.readFileSync(store.imageFile(id, im.n).file));
            for (const c of r.children.filter((x) => !store.get(x.id))) { store.put(c, blobs); put.push(c.id); }
            const parent = store.put(r.parent);
            return { status: 200, body: { ok: true, talk: talkView(parent, cfg, false, state), talks: r.children.map((c) => talkView(store.get(c.id), cfg, false, state)) } };
        } catch (e) {
            log(`talks: not split: ${e.code || e.name}`);
            for (const c of put) try { store.remove(c); } catch { /* 残ったものは、人間が消せる */ }
            return no(500, 'talk not split', '保存できなかったので、分けられませんでした。もう一度押してください。');
        }
    }
}

const OPS = Object.freeze({ '/talks': 'add', '/talks/again': 'again', '/talks/stop': 'stop', '/talks/close': 'close', '/talks/pick': 'pick',
    '/talks/answer': 'answer', '/talks/choose': 'choose', '/talks/split': 'split', '/talks/first': 'first', '/talks/propose': 'propose',
    '/talks/unknown': 'unknown', '/talks/draft': 'draft', '/talks/mark': 'mark', '/talks/images': 'images', '/talks/make': 'make', '/talks/task': 'task', '/talks/handed': 'handed', '/talks/add': 'addTo', '/talks/remove': 'remove',
    '/talks/ask': 'ask', '/talks/seen': 'seen', '/talks/got': 'got', '/talks/send': 'send', '/talks/return': 'return', '/talks/summary': 'summary', '/talks/go-on': 'goOn', '/talks/later': 'later' });

/**
 * `GET /talks`・`GET /talks/image`・`POST /talks` と {@link OPS} の口。扱ったら true。GitHub に触るのは、人間が押した `/talks/make`・`/talks/add`・`/talks/task` と、板に無い番号を確かめる `/talks/ask`・`/talks/send` だけ。
 * @param {object} ctx { cfg, state, log, onChange, onMade } onChange は、読み始めるものができたとき。onMade は、GitHub に始めてよいものができたとき
 */
function handleTalkHttp(req, res, url, ctx) {
    const p = url.pathname;
    if (p !== '/talks' && !p.startsWith('/talks/')) return false;
    const { cfg, state } = ctx;
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); return true; };
    const store = state.talkStore;
    if (!store) { req.resume(); return send(503, { error: 'talks are not ready', message: 'まだ使えません。少し待ってください。', notNow: true }); }
    if (req.method === 'GET' && p === '/talks') {
        // 画面が 5 秒ごとに読むのは live=1。終えたものは期限なくたまるので、探すときだけ全部を返す
        const live = url.searchParams.get('live') === '1';
        const issue = Number(url.searchParams.get('issue'));
        if (issue) {
            const place = placeOf(state, issue);
            const at = workTalks(store.list(), place.issue);
            return send(200, { place, talks: [...at.idea, ...at.here].map((t) => talkView(t, cfg, state.talkMaking && state.talkMaking.has(t.id), state)) });
        }
        return send(200, { talks: store.list().filter((t) => !live || !T.ENDS.includes(t.state) || workUnseen(t)).map((t) => talkView(t, cfg, state.talkMaking && state.talkMaking.has(t.id), state)), broken: store.broken() });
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
        const made = op !== 'ask' && body && typeof body.id === 'string' && store.get(body.id);
        const refused = made && ['make', 'addTo', 'task'].includes(op) ? W.refuseWorkOp(made, op, body, cfg.now()) : null;
        if (refused) return send(400, { error: 'not for this talk', message: refused });
        const slow = { ask: () => require('./talk-work-io').askWork, send: () => require('./talk-work-io').sendTalk, make: () => require('./talk-make').makeTalk, addTo: () => require('./talk-add').addTalk, task: () => require('./talk-task-io').openTaskPage,
            return: () => require('./talk-way').returnTalk, summary: () => require('./talk-way').addSummary, goOn: () => require('./talk-way').goOn, later: () => require('./talk-way').laterTalk }[op];
        if (slow) {
            slow()(ctx, body).then((r) => send(r.status, r.body), (e) => {
                ctx.log(`talks: ${op} failed: ${e.code || e.name}`);
                send(500, { error: 'talk not made', message: op === 'ask' || op === 'send' ? '渡せませんでした。もう一度押してください。' : 'GitHub に書けませんでした。もう一度押してください。' });
            });
            return true;
        }
        const r = talkOnce(ctx, op, body);
        send(r.status, r.body);
        if (r.status === 200 && ctx.onChange) ctx.onChange();
        return true;
    });
    return true;
}

module.exports = { nearOf, createTalkStore, handleTalkHttp, talkOnce, talkView, placeOf, readNotes, publicOf, additionOf, IMAGE_BYTES_MAX };
