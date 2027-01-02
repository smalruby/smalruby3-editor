/*
 * iPhone のページの、新しいアイデアを話す（#6298・EPIC #6007 の J5）。一覧の欄から渡し、話ごとの画面で、答える・選ぶ・直す・作る。
 * 種類・欄・公開される文・押せるかは、Mac と同じ関数（/shared.js の talkPlace・talkPublic・talkMake など）が決める。公開してよいかを最後に決めるのは
 * モニターで、ここでゆるめない。残し方・送り直しの決まりは、質問と同じ（keep.js・desk.js）。画像・ホストに貼る文・定期タスクの決まりは Mac で行う。
 * 話した言葉も AI の言葉も、textContent で入れる。MIT License
 *
 * 残すもの（keep.js の kind は talk）:
 *   new   {text, wrote}                         まだ渡していないアイデア
 *   話の id {fields, wrote, swaps, answer, words}  まだ写していない欄・言い換える言葉・答え・渡さなかった言葉
 *   どちらも、押したが届いたと分からないときは {send, id, at, ask}、そこから書き直しているときは {back}、断られたら {why}
 */
'use strict';
const TALK_MAX = 20000; // 受け口の上限（src/talk.js の TEXT_MAX）
const TALK_ENDS = ['done', 'stopped', 'closed'];
const talksSeen = new Map(); // 読んだ話。画面の中だけに持ち、このスマホには残さない
let talkOpen = null; // 開いている話の id
let talkGone = false; // 開いている話が、もう無い
let talkMore = null; // 種類を替える所を、人間が開いたか閉じたか。null は、まだ押していない
let talkAddTo = null; // 足す文を見ている EPIC
let talkNote = null; // 押した結果 {text, ok}
const talkBusy = new Map(); // 話の id → 押して、返事を待っている口。作るのは 1〜2 分かかるので、そのあいだに別の話を開ける
let talkTried = false; // 作ると押したが、返事が来なかった
let talkDrawn = '';
let talkFills = [];
let talkTimer = 0;
let talkChain = Promise.resolve();
const talkSending = new Set(); // 渡している最中の、話の id（新しいアイデアは new）

const talkKept = (id) => keepGet('talk', id) || { round: 0 };
const anyIn = (m) => Boolean(m) && Object.keys(m).length > 0;
function putKept(id, k) {
    if (String(k.text || '').trim() || k.send || anyIn(k.fields) || anyIn(k.swaps) || String(k.answer || '').trim() || (k.words || []).length) keepPut('talk', id, { ...k, round: 0 });
    else keepDrop('talk', id);
}
const joinWords = (...list) => list.filter((x) => String(x || '').trim()).join('\n\n');
const isEnded = (t) => TALK_ENDS.includes(t.state);
/** もう書きかえられないか。Issue ができて並びに入れる所で止まったもの（made）も、欄と答えを受け取らない */
const isFixed = (t) => isEnded(t) || Boolean(t.made);
/** 読んだものを覚える。あとから着いた古い中身で、新しいものを戻さない */
function putTalk(t) {
    const old = talksSeen.get(t.id);
    if (!old || (t.seq || 0) >= (old.seq || 0)) talksSeen.set(t.id, t);
}
/** まだ写していない欄を重ねた、いまの話 */
const talkNow = (t) => ({ ...t, fields: { ...t.fields, ...talkKept(t.id).fields } });
const issueLink = (n, cls = 'btn') => linkTo(cls, `#${n} を GitHub で見る`, `${$('github').href.split('?')[0]}/${Number(n)}`);
const keptWords = (kind) => (keepsSafely('talk', kind) ? 'このスマホに残しました（渡すと消えます）' : 'このスマホに残せません。閉じると消えます');

// ---- 渡す（新しいアイデアと、聞き返しの答え） ----
/** 10 分より前に書いたものは、自動で渡す前に聞く。@returns {Promise<object|null>} 届いたら、いまの話 */
async function sendWords(id, use) {
    const k = talkKept(id);
    if (!k.send || talkSending.has(id)) return null;
    talkSending.add(id);
    const fresh = id === 'new';
    const out = await askMonitor(fresh ? 'POST /talks' : 'POST /talks/answer', { data: fresh ? { ...k.send, key: k.id } : { id, ...k.send, key: k.id } }, use);
    talkSending.delete(id);
    if (!deskOn || !linked(out)) return null;
    const data = out.data || {};
    const now = talkKept(id);
    const mine = now.id === k.id && Boolean(now.send);
    if (out.state === 'ok' && out.status === 200 && data.talk) {
        boardOld = true;
        // 渡しているあいだに書いた言葉は残す
        if (mine) putKept(id, { ...now, send: null, ask: false, why: '', id: null });
        putTalk(data.talk);
        if (fresh) { ideaBox(); ideaParts.sent = true; }
        return data.talk;
    }
    if (mine) {
        const back = fresh ? { text: joinWords(k.send.text, now.text) } : { answer: joinWords(k.send.text, now.answer) };
        putKept(id, { ...now, ...back, send: null, ask: false, id: null, why: `まだ渡していません。${data.message || data.error || '少し待ってから、もう一度押してください。'}` });
    }
    if (data.talk) { putTalk(data.talk); sortWords(data.talk); }
    return null;
}
/** 押したときに残すもの。同じものの送り直しは、同じ番号のまま（［書き直す］で戻して、変えずに渡したものも。前のが届いていることがある） */
const readyToSend = (k, send) => ({ ...k, send, id: k.back && k.back.text === send.text ? k.back.id : newId(), back: null, at: k.wrote && k.wrote.words ? k.wrote.words : Date.now(), ask: false, why: '' });
const takeBack = (id, as) => { const k = talkKept(id); putKept(id, { ...k, [as]: joinWords(k.send.text, k[as]), send: null, ask: false, id: null, back: { id: k.id, text: k.send.text } }); };

// ---- 一覧の下の欄 ----
let ideaParts = null;
/** 欄の入れ物。1 つだけ作り、読み直しでは中だけを替える */
function ideaBox() {
    if (ideaParts) return ideaParts.box;
    const box = make('section', 'pt');
    box.dataset.testid = 'phone-idea';
    const words = make('textarea');
    words.dataset.field = 'idea';
    words.maxLength = TALK_MAX;
    words.placeholder = 'こうなるといいな、を、ふつうの言葉で';
    words.setAttribute('aria-label', '新しいアイデアを話す');
    words.addEventListener('input', () => {
        const k = talkKept('new');
        putKept('new', { ...k, text: words.value, wrote: { words: Date.now() }, why: '' });
        ideaParts.sent = false;
        fillIdea();
    });
    const go = button('main', 'AI に渡す', () => tellIdea());
    const acts = make('div', 'actions');
    acts.append(go);
    const note = make('p', 'note warn');
    note.setAttribute('role', 'status');
    const kept = make('p', 'sub');
    const wait = make('div');
    box.append(make('h2', '', '新しいアイデアを話す'), note, words, kept, acts, wait);
    ideaParts = { box, words, go, acts, note, kept, wait, drawn: '', sent: false };
    return box;
}
function fillIdea() {
    ideaBox();
    const { words, go, acts, note, kept, wait } = ideaParts;
    const k = talkKept('new');
    const text = k.text || '';
    const busy = talkSending.has('new');
    if (words.value !== text) words.value = text;
    words.hidden = Boolean(k.send);
    acts.hidden = Boolean(k.send);
    go.disabled = !text.trim();
    kept.hidden = Boolean(k.send) || !text.trim();
    kept.textContent = keptWords('new');
    const sent = ideaParts.sent && !k.send && !k.why;
    note.hidden = busy || !(k.send || k.why || sent);
    note.className = sent ? 'note ok' : 'note warn';
    const say1 = sent ? '渡しました。AI が読み終わると、上の一覧に出ます。' : !k.send ? k.why || '' : k.ask ? `${clock(k.at)} に書いたアイデアが、まだ渡せていません。渡してよいですか。` : 'まだ渡せていません。言葉は、このスマホに残っています。';
    if (note.textContent !== say1) note.textContent = say1;
    const now = k.send ? JSON.stringify([busy, k.ask, k.send]) : '';
    if (now === ideaParts.drawn) return;
    ideaParts.drawn = now;
    if (!k.send) { wait.replaceChildren(); return; }
    const more = make('div', 'actions');
    if (!busy) more.append(againButton('new', k), button('', k.ask ? 'いいえ' : '書き直す', () => { takeBack('new', 'text'); fillIdea(); }));
    wait.replaceChildren(make('p', 'words', k.send.text), ...(busy ? [make('p', 'sub', '渡しています…')] : []), more);
}
const againButton = (id, k) => waitButton('main', k.ask ? '渡す' : 'つなぎ直して渡す', '渡しています…', async () => {
    if (reading) await reading;
    if (!talkKept(id).send) return;
    await handOver(id);
});
async function handOver(id) {
    const from = deskScreen;
    const k = talkKept(id);
    putKept(id, { ...k, ask: false });
    const going = sendWords(id, 'act');
    redrawTalks();
    const t = await going;
    if (!deskOn) return;
    if (t && id === 'new' && from === 'list' && deskScreen === 'list') { ideaParts.sent = false; await openTalk(t.id); return; }
    redrawTalks();
}
async function tellIdea() {
    const k = talkKept('new');
    if (k.send || !String(k.text || '').trim()) return;
    putKept('new', { ...readyToSend(k, { text: k.text }), text: '' });
    await handOver('new');
}
const redrawTalks = () => { if (deskScreen === 'list') { fillIdea(); } else if (deskScreen === 'talk') drawTalk(); };

// ---- 残した言葉を片づける ----
/** もう使えなくなった言葉（聞き返しが替わった・話が終わった・印がほかで決まった）を、写せる形にして残す */
function sortWords(t) {
    const k = keepGet('talk', t.id);
    if (!k || k.send) return;
    const over = [];
    const next = { ...k };
    if (String(k.answer || '').trim() && (isFixed(t) || (!talkAsk(t) && !t.making))) {
        if (!(t.answers || []).some((a) => a.text === k.answer)) over.push(k.answer); // 届いていたものを「渡していない」と言わない
        next.answer = '';
    }
    if (isFixed(t) && k.fields) { over.push(...Object.entries(k.fields).filter(([n, v]) => v.trim() && v !== (t.fields || {})[n]).map(([, v]) => v)); next.fields = null; }
    for (const [w, to] of Object.entries(k.swaps || {})) {
        const m = (t.marks || []).find((x) => x.words === w);
        if (!isEnded(t) && m && m.state === 'open') continue;
        next.swaps = Object.fromEntries(Object.entries(next.swaps).filter(([x]) => x !== w));
        if (to.trim() && !(m && m.to === to.trim())) over.push(to);
    }
    if (over.length || next.answer !== k.answer || next.fields !== k.fields || next.swaps !== k.swaps) putKept(t.id, { ...next, words: [...new Set([...(k.words || []), ...over])] });
}
/** 話そのものが消された */
function dropTalk(id) {
    talksSeen.delete(id);
    if (talkOpen === id) talkGone = true;
    const k = keepGet('talk', id);
    if (!k) return;
    const all = [...(k.words || []), k.send && k.send.text, k.answer, ...Object.values(k.fields || {}), ...Object.values(k.swaps || {})];
    putKept(id, { words: [...new Set(all.filter((x) => String(x || '').trim()))] });
}
const keptTalks = () => keepAll('talk').filter((k) => k.issue !== 'new' && (k.send || (k.words || []).length)).map((k) => ({
    talk: k.issue, title: !k.send ? '話の様子が変わりました' : k.ask ? '渡してよいですか' : 'まだ渡せていません', words: k.send ? k.send.text : k.words.join(' / '),
}));

/** 1 件を読む。つながらなければ、いま見えているもののまま */
async function readTalk(id, use) {
    const out = await askMonitor('GET /talks/one', { query: { id } }, use);
    if (!deskOn || out.state !== 'ok') return false;
    if (out.status === 404) { dropTalk(id); return true; }
    if (out.status !== 200 || !out.data.talk) return false;
    const t = out.data.talk;
    putTalk(t);
    sortWords(t);
    if (talkOpen === id && talkTried && !t.making) {
        talkTried = false;
        talkNote = isEnded(t) || t.made ? null : { text: 'まだ作れていません。下を見て、もう一度押してください。' };
    }
    return true;
}
/** 欄の書きかけを Mac に写す。1 つずつ順に送る */
function flushTalk(id, use = 'act') {
    clearTimeout(talkTimer);
    talkChain = talkChain.then(() => saveTalk(id, use)).catch(() => false);
    return talkChain;
}
/** @returns {Promise<boolean>} 写し終わったか */
async function saveTalk(id, use) {
    const k = keepGet('talk', id);
    if (!deskOn) return false;
    if (!k || !anyIn(k.fields)) return true;
    const sent = k.fields;
    const ages = Object.fromEntries(Object.keys(sent).map((n) => [n, Math.max(0, Date.now() - ((k.wrote || {})[n] || Date.now()))]));
    const out = await askMonitor('POST /talks/draft', { data: { id, fields: sent, ages } }, use);
    if (!deskOn || !linked(out)) return false;
    const data = out.data || {};
    if (out.status === 404) { dropTalk(id); return false; }
    if (out.status === 200) {
        const now = talkKept(id);
        putKept(id, { ...now, fields: Object.fromEntries(Object.entries(now.fields || {}).filter(([n, v]) => v !== sent[n])) });
    }
    if (data.talk) { putTalk(data.talk); sortWords(data.talk); }
    return out.status === 200;
}
/** 板を読めたら、残した言葉を片づけ、開いている話を読み直す */
async function settleTalks() {
    for (const { issue: id } of keepAll('talk')) {
        const k = keepGet('talk', id);
        if (!deskOn || !online) return;
        if (!k || talkSending.has(id)) continue;
        if (k.send) {
            const age = Date.now() - k.at;
            if (k.ask || age > ASK_AGAIN_MS || age < 0) putKept(id, { ...k, ask: true });
            else await sendWords(id, 'auto');
        } else if (id !== 'new') {
            if (anyIn(k.fields)) await flushTalk(id, 'auto');
            // 人間の番の一覧から消えていたら、ほかで答えた・終えたかもしれない
            const desk = (lastBoard && lastBoard.desk) || {};
            if (id !== talkOpen && (k.answer || anyIn(k.swaps)) && desk.talks && !desk.talks.some((x) => x.id === id)) await readTalk(id, 'auto');
        }
    }
    if (!deskOn || deskScreen !== 'talk') return;
    const id = talkOpen;
    if (!talkBusy.has(id)) await readTalk(id, 'auto');
    if (deskOn && deskScreen === 'talk' && talkOpen === id) drawTalk();
}
function leaveTalks() {
    talksSeen.clear();
    clearTimeout(talkTimer);
    talkOpen = null;
    talkNote = null;
    talkBusy.clear();
    talkTried = false;
    talkDrawn = '';
    talkFills = [];
    ideaParts = null;
}

// ---- 1 つの話 ----
async function openTalk(id) {
    talkOpen = id;
    talkGone = false;
    talkMore = null;
    talkAddTo = null;
    talkNote = null;
    talkTried = false;
    talkDrawn = '';
    deskScreen = 'talk';
    drawTalk();
    toTop();
    await readTalk(id, 'act');
    if (deskOn && deskScreen === 'talk' && talkOpen === id) drawTalk();
}
function closeTalk() {
    if (talkOpen) flushTalk(talkOpen);
    talkOpen = null;
    openList();
}
/**
 * 1 つの話への操作。見ていた番号（rev）を送り、先に Mac で押されていたら、いまの中身を見せる。
 * @returns {Promise<object|null>} 通ったら、返事の中身
 */
async function talkDo(door, extra, more = {}) {
    const id = talkOpen;
    if (talkBusy.has(id) || !talksSeen.get(id)) return null;
    talkBusy.set(id, door);
    talkNote = null;
    drawTalk();
    const saved = await flushTalk(id);
    const t = talksSeen.get(id);
    const out = !deskOn || !t ? null : saved || !online ? await askMonitor(door, { data: { id, rev: t.rev || 0, ...extra } }, 'act') : { state: 'ok', status: 0, data: { message: '書いた所を、まだ Mac に写せていません。もう一度押してください。' } };
    talkBusy.delete(id);
    if (!deskOn) return null;
    const here = talkOpen === id;
    const data = (out && out.data) || {};
    if (data.talk) { boardOld = true; putTalk(data.talk); }
    const ok = Boolean(out) && out.state === 'ok' && out.status === 200;
    if (ok && more.done) more.done(data);
    if (data.talk) sortWords(data.talk);
    if (!here) { redrawTalks(); return null; }
    if (!ok && out) {
        talkNote = { text: linked(out) ? data.message || '受け取れませんでした。少し待ってから、もう一度押してください。' : more.lost || '返事がありません。つながると、いまの様子が出ます。' };
        if (!linked(out) && more.lost) talkTried = true;
    }
    if (ok) { talkMore = null; talkNote = data.warn ? { text: data.warn } : null; }
    drawTalk();
    return ok ? data : null;
}
const isOpenTalk = (id) => deskOn && deskScreen === 'talk' && talkOpen === id;
async function splitNow() {
    const id = talkOpen;
    const r = await talkDo('POST /talks/split', {});
    const to = r && r.talk.result && r.talk.result.talks;
    if (to && to.length && isOpenTalk(id)) await openTalk(to[0]);
}
/** 話した言葉を、一覧の欄へ写す。書きかけがあれば、うしろに足す */
function wordsBack(t) {
    const k = talkKept('new');
    putKept('new', { ...k, text: joinWords(k.text, t.text), wrote: { words: Date.now() } });
}
function rewriteIdea(t) { wordsBack(t); closeTalk(); }
/** 閉じた話は一覧に出なくなるので、返事を待たずに画面を離れていても、言葉は戻す */
async function sayAgain(t) {
    const r = await talkDo('POST /talks/close', {}, { done: () => wordsBack(t) });
    if (r && isOpenTalk(t.id)) closeTalk();
}
const LOST_MAKE = '返事がありません。作れたかどうかは、つながると出ます。';
/** 見えていた文を送る。モニターは、いまの文と違えば書かない */
async function makeNow(issue) {
    const t = talksSeen.get(talkOpen);
    if (!t) return;
    const doc = issue ? talkAddition(talkNow(t)) : talkPublic(talkNow(t));
    await (issue ? talkDo('POST /talks/add', { issue, text: doc.body }, { lost: LOST_MAKE }) : talkDo('POST /talks/make', { title: doc.title, text: doc.body }, { lost: LOST_MAKE }));
}
async function answerNow(t) {
    const k = talkKept(t.id);
    if (k.send || !String(k.answer || '').trim()) return;
    putKept(t.id, { ...readyToSend(k, { rev: (talksSeen.get(t.id) || t).rev || 0, text: k.answer }), answer: '' });
    talkNote = null;
    await handOver(t.id);
}

const card = (title, ...kids) => { const s = make('section', 'pt'); if (title) s.append(make('h2', '', title)); s.append(...kids.filter(Boolean)); return s; };
const acts = (...kids) => { const d = make('div', 'actions'); d.append(...kids.filter(Boolean)); return d; };
/** 押すと 1 つの話を変えるボタン。返事を待つあいだは、どれも押せない */
const opButton = (cls, text, run, off) => { const b = button(cls, text, run); b.disabled = Boolean(talkBusy.has(talkOpen) || off); return b; };
const onMac = (text) => { const d = make('div'); d.append(make('span', 'on-mac', 'Mac でします'), make('p', 'sub', text)); return d; };
/** 書く欄。読み直しでは、中身だけを替える */
function field(tag, name, label, value, write) {
    const l = make('label', '', label);
    const t = make(tag);
    t.dataset.field = name;
    t.maxLength = tag === 'input' ? 200 : TALK_MAX;
    t.value = value();
    t.addEventListener('input', () => { write(t.value); for (const f of talkFills) f(); });
    talkFills.push(() => { const v = value(); if (t.value !== v) t.value = v; });
    l.append(t);
    return l;
}

/** 渡さなかった言葉 */
function overCard(id) {
    const { words = [] } = talkKept(id);
    if (!words.length) return null;
    const note = make('p', 'sub', '話の様子が変わったので、渡していません。');
    note.setAttribute('role', 'status');
    return card('渡していない言葉', note, ...words.map((w) => make('p', 'words', w)),
        acts(copyButton(words, note), button('', '消す', () => { putKept(id, { ...talkKept(id), words: [] }); drawTalk(); })));
}
function choicesOf(t) {
    const list = talkChoices(t);
    const box = make('div', 'options');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', '種類を替える');
    for (const c of list) {
        const b = opButton('op', c.label, () => talkDo('POST /talks/pick', { to: c.key }), !c.ok);
        if (c.why) b.append(make('small', '', c.why));
        box.append(b);
    }
    return box;
}
/** AI が迷ったときは、はじめから開いておく（Mac と同じ・#6013 の D41） */
const moreOpen = (t) => (talkMore === null ? t.phase === 'read' && Boolean(talkDoubt(t)) : talkMore);
const moreButton = (t, open, shut) => { const on = moreOpen(t); const b = button('', on ? shut : open, () => { talkMore = !on; drawTalk(); }); b.setAttribute('aria-expanded', String(on)); return b; };
const endButtons = (t) => [opButton('', '言い直す', () => sayAgain(t)), opButton('', 'やめる', () => talkDo('POST /talks/stop', {}))];

function answerCard(t) {
    const k = talkKept(t.id);
    if (k.send) {
        const busy = talkSending.has(t.id);
        const note = make('p', busy ? 'sub' : 'note warn', busy ? '渡しています…' : k.ask ? `${clock(k.at)} に書いた答えが、まだ渡せていません。渡してよいですか。` : 'まだ渡せていません。答えは、このスマホに残っています。');
        note.setAttribute('role', 'status');
        return card(t.reply.ask, make('p', 'words', k.send.text), note, busy ? null : acts(againButton(t.id, k), button('', k.ask ? 'いいえ' : '書き直す', () => { takeBack(t.id, 'answer'); drawTalk(); })));
    }
    const go = opButton('main', '答えを渡す', () => answerNow(t));
    const kept = make('p', 'sub');
    const why = make('p', 'note warn');
    talkFills.push(() => {
        const x = talkKept(t.id);
        go.disabled = talkBusy.has(t.id) || !String(x.answer || '').trim();
        kept.hidden = !String(x.answer || '').trim();
        kept.textContent = keptWords(t.id);
        why.hidden = !x.why;
        why.textContent = x.why || '';
    });
    return card(t.reply.ask, field('textarea', 'answer', '答え', () => talkKept(t.id).answer || '', (v) => { const x = talkKept(t.id); putKept(t.id, { ...x, answer: v, why: '', wrote: { ...x.wrote, words: Date.now() } }); }),
        kept, why, acts(go), make('p', 'sub', `答えると、AI がもう一度読みます。答えは GitHub に出しません。${talkPlace(t).kind === 'epic' ? '答えなくても作れます（設計で決めます）。' : ''}`));
}
function formCard(t) {
    const place = talkPlace(t);
    const fields = talkFields(t);
    const box = card((place.form === 'bug' ? '不具合のこと' : 'ストーリー') + (fields.some((f) => f.value && talkAiFields(t)[f.name]) ? '（AI の案。違う所を書きかえてください）' : ''));
    for (const { name, label } of fields) {
        const now = () => talkFields(talkNow(talksSeen.get(t.id) || t)).find((f) => f.name === name) || { value: '' };
        const l = field('textarea', name, label, () => now().value, (v) => {
            const k = talkKept(t.id);
            putKept(t.id, { ...k, fields: { ...k.fields, [name]: v }, wrote: { ...k.wrote, [name]: Date.now() } });
            clearTimeout(talkTimer);
            talkTimer = setTimeout(async () => { await flushTalk(t.id); if (isOpenTalk(t.id)) drawTalk(); }, SAVE_MS);
        });
        const words = l.children[0];
        words.className = 'line';
        words.setAttribute('aria-label', label);
        const tag = make('span', 'ask-tag');
        l.replaceChildren(make('span', '', label), tag, words);
        const unknown = place.kind === 'epic' ? opButton('unknown', 'まだ分からない（設計で決める）', () => talkDo('POST /talks/unknown', { field: name })) : null;
        talkFills.push(() => {
            const f = now();
            const per = Math.floor(((words.clientWidth || 276) - 20) / 16); // 1 行に入る字の数（左右の余白 20px・1 字 16px）
            words.rows = Math.min(6, f.value.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / per)), 0)); // 1 行の高さから、中身に合わせて伸ばす
            tag.hidden = !f.missing && !f.unknown;
            tag.textContent = f.unknown ? '設計で決める' : '教えてください';
            if (unknown) unknown.hidden = !f.missing;
        });
        box.append(l, ...(unknown ? [unknown] : []));
    }
    return box;
}
function marksCard(t) {
    const marks = t.marks || [];
    if (!marks.length) return null;
    const box = card(marks.some((m) => m.state === 'open') ? '公開しないほうがよい言葉があります' : '公開しないほうがよい言葉は、全部決めました');
    box.dataset.testid = 'phone-marks';
    for (const m of marks) {
        const swap = () => { const x = (talkKept(t.id).swaps || {})[m.words]; return x === undefined ? m.to || m.instead || '' : x; };
        const keepSwap = (v) => { const k = talkKept(t.id); putKept(t.id, { ...k, swaps: { ...k.swaps, [m.words]: v } }); };
        const clear = { done: () => { const k = talkKept(t.id); putKept(t.id, { ...k, swaps: Object.fromEntries(Object.entries(k.swaps || {}).filter(([w]) => w !== m.words)) }); } };
        const row = make('div', 'mark');
        row.append(make('strong', '', `「${m.words}」`), make('span', 'ask-tag', m.state === 'open' ? '決めてください' : m.state === 'ok' ? '出してよい' : `「${m.to}」に言い換える`), make('p', 'sub', m.why),
            field('input', `swap ${m.words}`, '代わりの言葉', swap, keepSwap),
            acts(opButton('', '言い換える', () => talkDo('POST /talks/mark', { words: m.words, to: swap() }, clear)), m.state === 'ok' ? null : opButton('', '出してよい', () => talkDo('POST /talks/mark', { words: m.words }, clear))));
        box.append(row);
    }
    return box;
}
/** 似ているもの。前に話したことは、ほかの話の中身なので、あることだけを伝える */
function nearCard(t) {
    const near = t.near || [];
    const note = t.searched === false ? 'GitHub を読めなかったので、似たものを探せませんでした。作る直前に、もう一度探します' : t.picked && !t.reply && !t.searched ? 'AI を待たずに種類を選んだので、似たものはまだ探していません。作る直前に探します' : '';
    if (!near.length && !note) return null;
    return card('似ているもの', ...near.map((x) => {
        const d = make('div', 'mark');
        d.append(make('strong', '', x.issue ? `#${x.issue}　${x.title}` : '前に話したこと'), make('p', 'sub', x.issue ? `${x.label}。${x.why}${x.note ? `（${x.note}新しく作ることはできます）` : ''}` : `${x.label}。中身は Mac で見られます`));
        if (x.issue) d.append(issueLink(x.issue));
        return d;
    }), note ? make('p', 'sub', note) : null);
}
/** GitHub に出る文と、作るボタン。文は、欄を書くたびに作り直す */
function outCards(t) {
    const adds = talkAdds(t);
    const add = adds.find((x) => x.issue === talkAddTo) || null;
    const out = make('div');
    const box = card(add ? `#${add.issue} に足す文（公開されます）` : 'GitHub に出る文（公開されます）', add ? make('p', 'sub', `#${add.issue} の本文のうしろに入ります。もとの本文は変わりません。欄は空のままでも足せます。`) : null, out);
    box.dataset.testid = 'phone-out';
    const first = talkFirst(t);
    const asking = Boolean(talkAskWhy(t));
    const go = add ? opButton('main', `この文を #${add.issue} に足す`, () => makeNow(add.issue)) : first.ready || asking ? opButton('main', talkMake(t).label, () => makeNow(null)) : null;
    const why = make('p', 'sub');
    why.setAttribute('role', 'status');
    const pictures = (t.images || []).length;
    let was = '';
    talkFills.push(() => {
        const now = talkNow(talksSeen.get(t.id) || t);
        const doc = add ? talkAddition(now) : talkPublic(now);
        const open = (now.marks || []).some((m) => m.state === 'open');
        const text = JSON.stringify([doc, open]);
        if (text !== was) {
            was = text;
            out.replaceChildren(...(doc.title ? [make('p', 'out', doc.title)] : []), ...talkBodyView(doc.body).map((r) => (r.kind === 'head' ? make('h3', '', r.text) : make('p', r.kind === 'quote' ? 'out quote' : 'out', r.text))),
                make('p', 'sub', (open ? '印の付いた言葉が入っています。選ぶまで、GitHub には出しません。' : '押すと、公開しないほうがよい言葉が無いかを AI がもう一度見てから書きます。見つかったら、書かずにお知らせします。')
                    + ((now.publish || []).length ? `画像は ${now.publish.length} 枚出します（撮った場所などの情報は落とします）。` : '画像は出しません。') + 'ほかに、二重に作らないための見えない印が 1 行入ります。'));
        }
        const m = add ? talkAdds(now).find((x) => x.issue === add.issue) : talkMake(now);
        if (go) go.disabled = talkBusy.has(t.id) || !m.ok;
        why.textContent = (m && m.why) || '';
        why.hidden = !why.textContent;
    });
    const waiting = !add && !asking && first.on;
    const edited = make('p', 'sub', 'この案のあとで、欄を直しました。このまま「よい」にすると、違う所は欄のほうで作ります。');
    talkFills.push(() => { edited.hidden = !talkFirst(talkNow(talksSeen.get(t.id) || t)).edited; });
    const p = t.proposal || {};
    const see = opButton('op', '作る前に、案を見せてもらう', () => talkDo('POST /talks/first', { on: !first.on }));
    see.setAttribute('aria-pressed', String(first.on));
    const firstCard = !first.can ? null : card('', see,
        first.state === 'reading' ? make('p', 'sub', `AI が案を書いています。${clock(p.etaAt)} ごろまでに返ります（めやす）。${pausedNote()}`) : first.state === 'late' ? make('p', 'note warn', `めやす（${clock(p.etaAt)}）を過ぎても、案が返ってきません。`) : null,
        ...(first.state === 'read' ? [make('h3', '', 'AI の案'), make('p', 'words', first.text), edited, make('p', 'sub', '違うときは、欄を直して［案をもう一度頼む］か、［言い直す］を選んでください。')] : []),
        waiting ? acts(first.state === 'none' ? opButton('main', '案を見せてもらう', () => talkDo('POST /talks/propose', {})) : first.state === 'late' ? opButton('main', 'もう一度頼む', () => talkDo('POST /talks/again', {})) : first.state === 'read' ? opButton('', '案をもう一度頼む', () => talkDo('POST /talks/propose', {})) : null,
            ['reading', 'late'].includes(first.state) ? opButton('', '案を待たない', () => talkDo('POST /talks/first', { on: false })) : null) : null);
    const last = acts(go, ...(add ? [button('', '足さずに戻る', () => { talkAddTo = null; drawTalk(); })] : [...adds.map((x) => button('', `#${x.issue} に足す`, () => { talkAddTo = x.issue; drawTalk(); })), ...endButtons(t)]));
    return [firstCard, marksCard(t), pictures ? card('画像', onMac(`付けた画像 ${pictures} 枚を GitHub に出すかは、Mac のモニターで選びます。選ぶまで出しません。`)) : null, box, card('', last, why)];
}
const pausedNote = () => (lastBoard && lastBoard.paused ? 'いまは一時停止中なので、再開してから始めます。' : '');
function readCards(t) {
    const place = talkPlace(t);
    const w = talkPlaceWords(place);
    const r = t.reply || {};
    const mine = place.by === 'human';
    const makes = talkReady(t).makes;
    const top = card('', make('p', 'sub', '種類'), make('h2', '', w.label), talkDoubt(t) ? make('p', 'sub', talkDoubt(t)) : null, make('p', 'sub', talkFirst(t).on ? '先に案を見せます。「よい」と答えると、作り始めます。' : w.note),
        !mine && r.mismatch ? make('p', 'note warn', r.mismatch) : null, r.cannot ? make('p', 'note warn', `autopilot だけではできない見こみです: ${r.cannot}`) : null, t.afterNote ? make('p', 'sub', t.afterNote) : null, acts(moreButton(t, '種類を替える', '替えない')), moreOpen(t) ? choicesOf(t) : null);
    const ask = talkAsk(t) ? answerCard(t) : null;
    if (place.kind === 'task') return [top, ask, card('', onMac(t.opening ? 'GitHub で作るのを待っています。続きは Mac のモニターで進めます。' : 'いつ・どんな間隔で・何をするかは、Mac のモニターで決めます。'), acts(...endButtons(t)))];
    if (place.kind === 'vague') {
        const box = make('div', 'options');
        for (const o of talkOptions(t)) {
            const b = opButton('op', o.title, () => talkDo('POST /talks/choose', { n: o.n }), !o.ok);
            b.append(make('small', '', `${o.label} · ${o.what}${o.ok ? '' : `（${o.why}）`}`));
            box.append(b);
        }
        box.append(opButton('op', 'どれも違う。言い直す', () => sayAgain(t)), opButton('op', 'どれも違う。ホストに相談する', () => talkDo('POST /talks/pick', { to: 'host' })));
        return [top, card('たとえば、どれが近いですか', box, acts(opButton('', 'やめる', () => talkDo('POST /talks/stop', {}))))];
    }
    if (place.kind === 'split') {
        return [top, card('分けるとこうなります', ...r.parts.map((p, i) => {
            const d = make('div', 'mark');
            d.append(make('strong', '', `${i + 1}. ${p.title}`), make('p', 'sub', talkPlaceWords({ kind: p.kind, form: p.reply ? p.reply.form : null }).label + (p.after ? ` · ${p.after} つめのあとで` : '')), make('p', 'words', `「${p.text}」`));
            return d;
        }), make('p', 'sub', '1 つずつ、別のアイデアになります。GitHub に出るのは、それぞれの分の言葉だけです。')), marksCard(t),
        card('', acts(opButton('main', '分けて、1 つずつ進める', splitNow), opButton('', '1 つの EPIC にする', () => talkDo('POST /talks/pick', { to: 'epic' })), ...endButtons(t)))];
    }
    if (!makes) return [top, ask, card('', t.host ? onMac('ホストの Claude に貼る文ができています。Mac のモニターでコピーして渡します。') : null, acts(...endButtons(t)))];
    return [top, ask, nearCard(t), formCard(t), ...outCards(t)];
}
const MADE_NEXT = { epic: '設計を待つ並びのいちばん下に入りました。まだ作り始めません。', small: 'autopilot がすぐ作り始めます。' };
function endCards(t) {
    const r = t.result || {};
    const ok = (text) => { const p = make('p', 'note ok', text); p.setAttribute('role', 'status'); return p; };
    if (r.issue) return [ok(r.kind === 'added' ? `#${r.issue} に足しました。設計するときに、ストーリーに入れるかを決めます。まだ作り始めません。` : `#${r.issue}${r.kind === 'epic' ? '（EPIC）' : '（小さなタスク）'}を作りました。${MADE_NEXT[r.kind] || ''}${r.kind === 'small' ? pausedNote() : ''}`), issueLink(r.issue, 'btn wide')];
    if (r.kind === 'split') return [ok('分けました。それぞれを開いて、1 つずつ決めてください。'), ...(r.talks || []).map((id, i) => button('wide', `${i + 1} つめを開く`, () => openTalk(id)))];
    // 途中で止まったものをやめたとき、GitHub に何が残るか（Mac の tk-stop と同じ）
    const at = t.made ? t.made.issue : t.adding;
    const left = at ? [make('p', 'note warn', t.made ? `#${at} は GitHub に残っています。` : `#${at} に足した文か、選んだ画像が、GitHub に残っているかもしれません。`)] : [];
    return [card(talkState(t).label, ...left, make('p', 'sub', r.kind === 'host' ? 'ホストの Claude に渡しました。' : 'ここからは、もう作れません。同じことを話すときは、言葉を写してから渡してください。'), acts(at ? issueLink(at) : null, button('', '言葉を写して、書き直す', () => rewriteIdea(t))))];
}
function talkCards(t) {
    if (isEnded(t)) return endCards(t);
    const wait = (text) => { const p = make('p', 'note ok', text); p.setAttribute('role', 'status'); return p; };
    if (t.making || ['POST /talks/make', 'POST /talks/add'].includes(talkBusy.get(t.id))) return [wait('GitHub に書いています。公開しないほうがよい言葉が無いかを見てから書くので、1〜2 分かかることがあります。閉じても続きます。')];
    if (t.made) return [card('', make('p', 'note warn', `#${t.made.issue} はできましたが、並びに入れる所で止まっています。続きをすると、そこから進みます（もう 1 つできることはありません）。`), acts(opButton('main', '続きをする', () => makeNow(null)), opButton('', 'やめる', () => talkDo('POST /talks/stop', {}))))];
    if (['reading', 'late'].includes(t.phase)) {
        const late = t.phase === 'late';
        const note = late ? make('p', 'note warn', `めやす（${clock(t.etaAt)}）を過ぎても、読み終わっていません。`) : make('p', 'note ok', `AI が、行き先と、同じ話がもう無いかを調べています。${clock(t.etaAt)} ごろまでに読み終わります（めやす）。過ぎたら、番の一覧に出ます。${pausedNote()}`);
        note.setAttribute('role', 'status');
        return [card('', note, acts(late ? opButton('main', 'もう一度頼む', () => talkDo('POST /talks/again', {})) : null, moreButton(t, '待たずに、種類を自分で選ぶ', '種類を選ばない'), ...endButtons(t)), moreOpen(t) ? choicesOf(t) : null)];
    }
    return readCards(t);
}
/** 描く。中身が同じなら作り直さず、欄と文だけをそろえる（書いている途中のフォーカスを消さない） */
function drawTalk() {
    if (deskScreen !== 'talk') return;
    const id = talkOpen;
    say('話したこと', online);
    const t = talksSeen.get(id) || null;
    const k = talkKept(id);
    // 欄の中身は talkFills がそろえる
    const now = JSON.stringify([id, t && { ...t, seq: 0, rev: 0, fields: 0, text: t.text }, talkGone, talkMore, talkAddTo, talkNote, talkBusy.get(id), online, k.send, k.ask, k.words, talkSending.has(id), Boolean(lastBoard && lastBoard.paused)]);
    if (now !== talkDrawn) {
        talkDrawn = now;
        talkFills = [];
        const out = [];
        const warn = (text) => { const p = make('p', 'note warn', text); p.setAttribute('role', 'status'); out.push(p); };
        if (!online) warn(`つながっていません。書いた言葉は、このスマホに残っています。${t ? `見えているのは ${clock((lastBoard && lastBoard.updatedAt) || Date.now())} の様子です。` : ''}`);
        if (talkNote) warn(talkNote.text);
        if (talkGone) warn('この話は、もうありません。');
        else if (!t) out.push(make('p', 'sub', online ? '読んでいます…' : 'つながると、中身が出ます。'));
        else {
            const words = card('', make('p', 'sub', t.split ? `人間（${t.split.of} つに分けた ${t.split.n} つめ）` : '人間'), make('p', 'words', talkText(t)), ...(t.answers || []).flatMap((a) => [make('p', 'sub', `AI が聞いたこと: ${a.ask}`), make('p', 'words', a.text.trim() || '（画像だけ）')]));
            out.push(words, ...talkCards(t));
        }
        // 聞き返しが替わって出せなくなった、渡す途中の答えも見えるようにする
        if (k.send && !(t && !isEnded(t) && talkAsk(t))) out.push(card('まだ渡せていない答え', make('p', 'words', k.send.text), talkSending.has(id) ? null : acts(againButton(id, k))));
        out.push(overCard(id), button('wide', '番の一覧へ', closeTalk));
        const had = document.activeElement && document.activeElement.dataset ? document.activeElement : null;
        const at = had && had.dataset.field && $('desk').contains(had) ? [had.dataset.field, had.selectionStart, had.selectionEnd] : null;
        $('desk').replaceChildren(...out.filter(Boolean));
        const to = at && [...$('desk').querySelectorAll('textarea, input')].find((x) => x.dataset.field === at[0]);
        if (to) { for (const f of talkFills) f(); to.focus({ preventScroll: true }); to.setSelectionRange(at[1], at[2]); }
    }
    for (const f of talkFills) f();
}
window.addEventListener('resize', drawTalk); // 向きを替えると 1 行に入る字の数が替わるので、欄の高さを数えなおす
