'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk.js — モニターで人間が話したこと（言葉・画像・AI の返事・様子）の判断の純粋関数（#6130・EPIC #6013）。
 *
 * 1 件の形（{@link newTalk}）は「新しいアイデア」だけのものにしない。進んでいる作業の所で聞く・頼む（#6098）と差し戻し（#6099）も
 * 同じものを使うので、`issue` に EPIC・Issue の番号を結べる。だれが書き・だれが読み・いつ変わるかの表は `docs/autopilot/talk.md`。
 * 置き場は talk-io.js、見分ける worker は talk-sort-job.js。I/O・時計を持ち込まない（`now` は引数）。
 */

const { talkAsk, talkPlace, talkPlaceKey, talkChoices, talkFields, talkOptions } = require('./monitor-talk');
const { talkSwap } = require('./talk-public');
const { withPaste } = require('./talk-host');
const { startInquiry, dropInquiry } = require('./talk-inquiry');

/** AI が返してよい行き先（`prompts/parts/talk-sorting.md` の表と同じ） */
const KINDS = Object.freeze(['which', 'split', 'send', 'host', 'answer', 'task', 'vague', 'epic', 'small', 'unsure']);
/** GitHub に作れる行き先 */
const MAKE_KINDS = Object.freeze(['epic', 'small', 'task']);
/** 人間が選べる（分けた 1 つ・2 番めの候補に使える）行き先 */
const PLACE_KINDS = Object.freeze([...MAKE_KINDS, 'answer', 'send', 'host']);
/** 終わりの様子。済んだ・人間がやめた・言い直して閉じた */
const ENDS = Object.freeze(['done', 'stopped', 'closed']);
/** 欄の名前。順は画面に出す順 */
const FIELDS = Object.freeze({
    story: ['who', 'when', 'what', 'joy'],
    bug: ['screen', 'act', 'happens', 'want'],
    task: ['from', 'every', 'what'],
});

const TEXT_MAX = 20_000;
const IMAGES_MAX = 6;
/** AI の返事の 1 つの文の長さ */
const LINE_MAX = 2000;
const ROWS_MAX = 20;
const MIN_MS = 60_000;

/** めやすと同時に読む数の既定（settings.json の `talk` で変えられる・D15）。fixMinutes は、頼んだことが直るまでのめやす（#6274） */
const DEFAULT_TALK_LIMITS = Object.freeze({ baseMinutes: 10, perWaitingMinutes: 5, maxMinutes: 60, maxWorkers: 2, fixMinutes: 120 });

/**
 * 設定からめやすの分と上限を決める。おかしな値は既定に戻す。
 * @param {object} settings マージ済みの設定
 * @returns {{baseMinutes:number, perWaitingMinutes:number, maxMinutes:number, maxWorkers:number, fixMinutes:number}}
 */
function talkLimits(settings) {
    const s = (settings && settings.talk) || {};
    const d = DEFAULT_TALK_LIMITS;
    const num = (k, min) => (typeof s[k] === 'number' && Number.isFinite(s[k]) && s[k] >= min ? s[k] : d[k]);
    return {
        baseMinutes: num('baseMinutes', 1), perWaitingMinutes: num('perWaitingMinutes', 0),
        maxMinutes: num('maxMinutes', 1), maxWorkers: Math.floor(num('maxWorkers', 1)), fixMinutes: num('fixMinutes', 1),
    };
}

/** めやすの分。`waiting` は、AI の返事を待っているほかのものの数（自分は入れない・D82） */
const etaMinutes = (waiting, limits) => Math.min(limits.maxMinutes, limits.baseMinutes + limits.perWaitingMinutes * waiting);

/** AI の返事を待っているか。読めなかったもの・人間が行き先を選んだものには、もう返事が来ない（使わない） */
const awaitsReply = (t) => t.state === 'reading' && !t.error && !t.picked;

/** AI に頼んでいるもの。話の見分け・作る前の案（`job: 'propose'`・talk-propose.js）・聞かれたことの答え（`job: 'answer'`・talk-inquiry.js）を、同じめやす・同じ順番で扱う */
const asksOf = (talks) => talks.filter((t) => !ENDS.includes(t.state)).flatMap((t) => [t, ...(t.proposal ? [{ ...t.proposal, id: t.id, job: 'propose' }] : []), ...(t.inquiry ? [{ ...t.inquiry, id: t.id, job: 'answer' }] : [])]).filter(awaitsReply);

/** AI の返事を待っているものの数 */
const waitingCount = (talks) => asksOf(talks).length;

/**
 * 人間が渡したものの形を確かめる。画像の中身は置く側（talk-io.js）が確かめる。
 * @param {object} body { text, images, issue }
 * @returns {{ok:true, text:string, images:object[], issue:(number|null)}|{ok:false, error:string}}
 */
function checkTalkInput(body) {
    const no = (error) => ({ ok: false, error });
    const b = body && typeof body === 'object' ? body : {};
    const text = b.text === undefined || b.text === null ? '' : b.text;
    const images = b.images === undefined || b.images === null ? [] : b.images;
    if (typeof text !== 'string' || !Array.isArray(images)) return no('渡したものの形が正しくありません。');
    if (!text.trim() && !images.length) return no('言葉か画像を入れてください。');
    if (text.length > TEXT_MAX) return no(`言葉が長すぎます（${TEXT_MAX} 字まで）。分けて渡してください。`);
    if (images.length > IMAGES_MAX) return no(`画像は ${IMAGES_MAX} 枚までです。`);
    const issue = b.issue === undefined || b.issue === null ? null : b.issue;
    if (issue !== null && !(Number.isInteger(issue) && issue > 0)) return no('番号の形が正しくありません。');
    return { ok: true, text, images, issue };
}

/** 画像の種類を、中身の頭のバイトで決める（名前や申告を信じない。SVG はスクリプトを持てるので受け取らない） */
function imageTypeOf(buf) {
    if (buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'png';
    if (buf.subarray(0, 3).toString('hex') === 'ffd8ff') return 'jpg';
    if (/^GIF8[79]a/.test(buf.subarray(0, 6).toString('latin1'))) return 'gif';
    if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
    return null;
}

/**
 * 話したこと 1 件。`picked`・`moves`・`fields`・`unknown`・`publish` は人間が画面で決めたもの、`result` は作ったあとに書く（talk-make.js）。
 * `rev` は、人間が押すか、返事が来ると進む。押した画面で見ていたものと違えば断るために使う（D64）。
 * @param {{id:string, text:string, images?:object[], issue?:(number|null), purpose?:string, about?:(number|null)}} o purpose が `work` なら、`issue` の所で聞いたこと（talk-work.js）。about は、聞いた子の番号。size は、小さなタスクの所なら `small`（#6277・#6362）
 * @param {{now:number, waiting:number, limits:object}} c
 */
function newTalk({ id, text, images = [], issue = null, purpose = 'idea', about = null, size = null }, { now, waiting, limits }) {
    return {
        id, purpose, issue, text, images, at: now, state: 'reading', try: 1, askedAt: now,
        etaAt: now + etaMinutes(waiting, limits) * MIN_MS, error: null, readAt: null, reply: null, marks: [],
        picked: null, moves: [], fields: {}, unknown: [], publish: [], result: null, endedAt: null, rev: 1, ...(about ? { about } : {}), ...(size ? { size } : {}),
    };
}

/** 押すたびに進める番号（前からあるものには無い） */
const revOf = (t) => t.rev || 0;
const pressed = (t) => ({ rev: revOf(t) + 1 });

/** 行き先が「答える」になったら調べ始め、ほかに替わったら止める。めやすの材料が無ければ、待っているほかのものは無いとみなす */
const settleInquiry = (t, now, { waiting = 0, limits = DEFAULT_TALK_LIMITS } = {}) => startInquiry(t, { now, etaAt: now + etaMinutes(waiting, limits) * MIN_MS });

/** 画面に出す様子。`late` は置かずに時刻から決める（daemon を起動し直しても、書き直さずに正しく出る） */
function talkPhase(t, now) {
    // 設計に戻した EPIC（#6276）。合意しなおすまで、だれも直さない
    if (t.state === 'read' && t.way === 'design' && !t.picked) return 'returned';
    // 作業の所で頼んだこと（talk-fix.js）。足す文を見せる・合意を変える・直すのを待つ
    if (t.state === 'read' && t.fix && !t.picked) return t.fix.add ? 'add' : t.fix.state === 'changes' ? 'changes' : t.fix.error || now > t.fix.etaAt ? 'late' : 'fixing';
    return t.state === 'reading' && (t.error || now > t.etaAt) ? 'late' : t.state;
}

/** もう一度頼む。めやすを過ぎたか、読めなかったときだけ。それ以外は null */
function askAgain(t, { now, waiting, limits }) {
    if (talkPhase(t, now) !== 'late') return null;
    return { ...t, ...pressed(t), try: t.try + 1, askedAt: now, etaAt: now + etaMinutes(waiting, limits) * MIN_MS, error: null };
}

/**
 * AI の返事を受け取る。先に来たほうを使い、あとから来たもの・人間が行き先を替えたあとのもの・終えたあとのものは捨てる（D81）。
 * AI が聞いたことに答えたあとは、答える前に頼んだ回（`since` より前）の返事も捨てる。捨てたときは、同じものをそのまま返す。
 * @param {object} t
 * @param {{no:number, reply:object, now:number, searched?:boolean, eta?:{waiting:number, limits:object}}} r no は何回めに頼んだものか。searched は、似たものを GitHub で探せたか。
 *   eta は、質問だったときに調べ始めるめやすの材料
 */
function takeReply(t, { no, reply, now, searched, eta }) {
    if (t.state !== 'reading' || t.picked || no < (t.since || 1)) return t;
    const old = t.marks || [];
    const secret = (reply.secret || []).filter((m) => !old.some((x) => x.words === m.words));
    const next = keepPick({ ...t, ...pressed(t), state: 'read', readAt: now, error: null, repliedTry: no, reply, marks: [...old, ...secret.map((m) => ({ ...m, state: 'open' }))],
        ...(searched === undefined ? {} : { searched }) });
    return withPaste(t.purpose === 'work' ? next : settleInquiry(next, now, eta));
}

/**
 * 答える前に人間が選んでいた行き先に戻す（D6）。読み直した AI が autopilot にはできないと見て、もう選べない行き先なら、AI の見立てにする。
 * 作業に送ったもの（talk-send.js）では戻さない。行き先はもう決まっていて、`picked` が付くと、頼みを直す人がいなくなる。
 */
function keepPick(t) {
    const { picked } = (t.answers || []).at(-1) || {};
    if (!picked || t.purpose === 'work') return t;
    const key = talkPlaceKey(picked);
    return talkPlaceKey(talkPlace(t)) === key || talkChoices(t).some((c) => c.key === key && c.ok) ? { ...t, picked } : t;
}

/**
 * AI が聞いたことに答える。AI がもう一度読む（D37）。答えの言葉は公開しない（D52）。
 * 人間が替えた行き先は、答えといっしょに覚えて外し（付いたままだと AI の返事を使わない）、返事が来たら戻す。頼んであった案は使わない。
 * @param {object} t
 * @param {{text:string, images:object[]}} a images は、話の画像に続きの番号を付けたもの
 * @param {{now:number, waiting:number, limits:object}} c
 */
function answerAsk(t, { text, images }, { now, waiting, limits }) {
    if (!talkAsk(t)) return null;
    const { searched: _, seen: _seen, paste: _paste, seenAt: _at, ...rest } = t;
    return {
        ...rest, ...dropInquiry(t), ...pressed(t), state: 'reading', reply: null, picked: null, proposal: null, readAt: null, error: null, try: t.try + 1, since: t.try + 1,
        askedAt: now, etaAt: now + etaMinutes(waiting, limits) * MIN_MS, images: [...t.images, ...images],
        answers: [...(t.answers || []), { ask: t.reply.ask, text, images: images.map((im) => im.n), at: now, ...(t.picked ? { picked: t.picked } : {}) }],
    };
}

/** 読めなかった。前の回の失敗は、いまの回を待つあいだは関係が無い */
function failTry(t, { no, error }) {
    return t.state === 'reading' && t.try === no ? { ...t, error: error || '読めませんでした' } : t;
}

/** 済み・やめた・閉じた。終えたものは、もう変わらない（D10） */
function endTalk(t, state, now) {
    return ENDS.includes(t.state) || !ENDS.includes(state) ? t : { ...t, ...pressed(t), state, endedAt: now };
}

// ---- 人間が画面で決めること（#6133）。読む側は monitor-talk.js。受けられないときは null ----

/**
 * 行き先を替える。替えられる先は {@link talkChoices} だけ。欄には触らない（同じ名前の欄はそのまま引きつがれる・D6）。
 * 読み終わる前に選んだら、もう AI を待たない（あとから来た返事は使わない・D81）。
 * @param {object} t
 * 「答える」に替えると、そこから AI が調べる（D49）。「いまの作業に送る」は、どの作業かを選ぶまで何も送らない。
 * @param {string} to `epic`・`small`・`bug`・`task`・`answer`・`send`・`host`
 * @param {number} now
 * @param {{waiting:number, limits:object}} [eta] 「答える」に替えたときの、めやすの材料
 */
function pickPlace(t, to, now, eta) {
    if (!talkChoices(t).some((c) => c.key === to && c.ok)) return null;
    const cur = talkPlace(t);
    // 替えた言葉と先をためる（D43）。話したことと一緒に置くので、消すと一緒に消える
    const moves = [...(t.moves || []), { from: cur ? talkPlaceKey(cur) : null, to, at: now }];
    // AI が聞いたこと・出した案・分けた形に戻る。書いた欄は残す
    if (['which', 'vague', 'split'].includes(to)) return withPaste(settleInquiry({ ...t, ...pressed(t), picked: null, chosen: null, proposal: null, unknown: [], moves }, now, eta));
    const kind = to === 'bug' ? 'small' : to;
    // 小さなタスクと EPIC の行き来では、欄の形（不具合か）を保つ（D40）
    const form = to === 'bug' ? 'bug' : to === 'epic' ? (cur && cur.form) || (t.reply && t.reply.form) || 'story' : to === 'small' ? 'story' : null;
    // ホストに貼る文・作業に送る言葉に、人間が書いた欄を入れるため、替える前の作れる行き先を覚える（作れない行き先を続けて選んでも残す）
    const made = cur && MAKE_KINDS.includes(cur.kind) ? { kind: cur.kind, form: cur.form } : t.picked && t.picked.was;
    const was = !MAKE_KINDS.includes(kind) && made ? { was: made } : {};
    return withPaste(settleInquiry({
        ...t, ...pressed(t), state: 'read', error: null, picked: { kind, form, at: now, ...was }, moves,
        // 案は、前の行き先と欄を読んで書いたもの。要るなら、もう一度頼む（D63）
        proposal: null,
        unknown: kind === 'epic' ? t.unknown || [] : [],
    }, now, eta));
}

/** 気持ちだけの話に出した案を 1 つ選ぶ（D36）。もとの言葉は変えず、案の種類の欄を聞く */
function chooseOption(t, n, now) {
    const o = ENDS.includes(t.state) || t.picked ? null : talkOptions(t).find((x) => x.n === n && x.ok);
    if (!o) return null;
    const { kind, title, what } = t.reply.options[n];
    return withPaste({
        ...t, ...pressed(t), picked: { kind, form: kind === 'task' ? null : 'story', at: now }, chosen: { title, what }, proposal: null, unknown: [],
        moves: [...(t.moves || []), { from: 'vague', to: kind, at: now }],
    });
}

/** 「まだ分からない（設計で決める）」。EPIC の空の欄だけ（D51） */
function setUnknown(t, name) {
    const place = talkPlace(t);
    if (ENDS.includes(t.state) || !place || place.kind !== 'epic' || !talkFields(t).some((f) => f.name === name && f.missing)) return null;
    return { ...t, ...pressed(t), unknown: [...(t.unknown || []), name] };
}

/** 書いた欄を置く。書いているだけなので rev は進めない（ほかの画面のボタンを止めない） */
function writeFields(t, fields) {
    const known = new Set(Object.values(FIELDS).flat());
    const names = fields && typeof fields === 'object' && !Array.isArray(fields) ? Object.keys(fields) : [];
    if (ENDS.includes(t.state) || !names.length || !names.every((n) => known.has(n) && typeof fields[n] === 'string' && fields[n].length <= TEXT_MAX)) return null;
    return { ...t, fields: { ...t.fields, ...fields }, unknown: (t.unknown || []).filter((n) => !(fields[n] || '').trim()) };
}

/** 動いている worker の名前。もう一度頼むと、同じものに 2 つ動くことがある */
const runKey = (t) => `${t.id}${t.job === 'propose' ? '/p' : t.job === 'answer' ? '/a' : ''}#${t.try}`;

/**
 * 次に読み始めるもの。もう一度頼んだものは、前の回が枠をふさいでいても始める。
 * @param {object[]} talks
 * @param {Iterable<string>} running {@link runKey} の一覧
 * @param {object} limits
 */
function nextReads(talks, running, limits) {
    const keys = new Set(running);
    const busy = new Set([...keys].map((k) => k.split('#')[0]));
    const inBusy = (t) => busy.has(runKey(t).split('#')[0]);
    const wait = asksOf(talks).filter((t) => !keys.has(runKey(t))).sort((a, b) => a.askedAt - b.askedAt);
    return [...wait.filter(inBusy), ...wait.filter((t) => !inBusy(t)).slice(0, Math.max(0, limits.maxWorkers - busy.size))];
}

// ---- AI の返事の形 ----

const REPLY_KEYS = ['kind', 'second', 'form', 'first', 'title', 'fields', 'last', 'ask', 'mismatch', 'cannot', 'secret', 'similar', 'targets', 'outside', 'found', 'plan', 'options', 'parts'];

/**
 * AI の返事の形を確かめ、決まった欄だけの形にそろえる。1 つでも合わなければ使わない（worker には誤りを返して直させる）。
 * @param {object} raw
 * @returns {{errors:string[], reply:(object|null)}}
 */
function checkReply(raw) {
    const errors = [];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { errors: ['reply must be an object'], reply: null };
    for (const k of Object.keys(raw)) if (!REPLY_KEYS.includes(k)) errors.push(`${k} は知らない欄`);
    const given = (v) => v !== undefined && v !== null;
    const isLine = (v, max = LINE_MAX) => typeof v === 'string' && Boolean(v.trim()) && v.length <= max;
    const line = (v, name, max = LINE_MAX) => {
        if (!isLine(v, max)) errors.push(`${name} は ${max} 字までの文`);
        return isLine(v, max) ? v.trim() : null;
    };
    const maybe = (k) => (given(raw[k]) ? line(raw[k], k) : null);
    const rows = (v, name, one) => {
        if (!given(v)) return [];
        if (!Array.isArray(v) || v.length > ROWS_MAX) { errors.push(`${name} は ${ROWS_MAX} 個までの配列`); return []; }
        return v.map((x, i) => one(x && typeof x === 'object' ? x : { value: x }, `${name}[${i}]`));
    };
    const numbers = (k) => [...new Set(rows(raw[k], k, (x, name) => {
        if (!(Number.isInteger(x.value) && x.value > 0)) errors.push(`${name} は Issue か PR の番号（数）`);
        return x.value;
    }))];
    const oneOf = (v, list, name) => { if (!list.includes(v)) errors.push(`${name} は ${list.join('・')} のどれか`); return v; };

    const kind = oneOf(raw.kind, KINDS, 'kind');
    const makes = MAKE_KINDS.includes(kind);
    const form = given(raw.form) ? oneOf(raw.form, ['story', 'bug'], 'form') : 'story';
    if (given(raw.form) && !['epic', 'small'].includes(kind)) errors.push('form を付けるのは epic と small だけ');
    if (given(raw.first) && typeof raw.first !== 'boolean') errors.push('first は true か false');
    if (raw.first === true && !['small', 'task'].includes(kind)) errors.push('first を付けるのは small と task だけ');
    const second = given(raw.second) ? oneOf(raw.second, PLACE_KINDS, 'second') : null;
    if (second && second === kind) errors.push('second は kind と違うもの');

    let fields = null;
    if (makes) {
        const names = FIELDS[kind === 'task' ? 'task' : form] || FIELDS.story;
        const f = raw.fields && typeof raw.fields === 'object' ? raw.fields : {};
        for (const k of Object.keys(f)) if (!names.includes(k)) errors.push(`fields.${k} は知らない欄（${names.join('・')}）`);
        for (const k of names) if (f[k] === undefined) errors.push(`fields.${k} が無い（分からなければ null）`);
        fields = Object.fromEntries(names.map((k) => [k, given(f[k]) ? line(f[k], `fields.${k}`) : null]));
    } else if (given(raw.fields)) errors.push('fields を書くのは epic・small・task だけ');

    let last = null;
    if (given(raw.last)) {
        if (kind !== 'task') errors.push('last を書くのは task だけ');
        last = { who: oneOf(raw.last.who, ['human', 'host'], 'last.who'), what: line(raw.last.what, 'last.what') };
    }
    const options = rows(raw.options, 'options', (x, n) => ({ title: line(x.title, `${n}.title`), kind: oneOf(x.kind, MAKE_KINDS, `${n}.kind`), what: line(x.what, `${n}.what`) }));
    if (kind === 'vague' ? options.length < 2 || options.length > 3 : options.length) errors.push('options は、vague のときだけ 2〜3 個');
    const parts = rows(raw.parts, 'parts', (x, n) => {
        const i = Number(n.slice(6, -1));
        if (given(x.after) && !(Number.isInteger(x.after) && x.after >= 1 && x.after <= i)) errors.push(`${n}.after は、それより前の順番（1 から）`);
        // 置いた返事をもう一度確かめるときは、中身が reply に入っている
        const { text, after, ...flat } = x;
        const rest = flat.reply && typeof flat.reply === 'object' ? flat.reply : flat;
        // 人間の言葉そのものなので、渡せる長さまで受け取る（短く切らせない）
        const one = { text: line(text, `${n}.text`, TEXT_MAX), title: line(x.title, `${n}.title`), kind: oneOf(x.kind, PLACE_KINDS, `${n}.kind`), after: given(after) ? after : null };
        if (!PLACE_KINDS.includes(x.kind)) return one;
        if (given(rest.secret) && rest.secret.length !== 0) errors.push(`${n}.secret は、分ける前の secret に書く`);
        const names = FIELDS[x.kind === 'task' ? 'task' : rest.form === 'bug' ? 'bug' : 'story'];
        const sub = checkReply({ ...(MAKE_KINDS.includes(x.kind) ? { fields: Object.fromEntries(names.map((k) => [k, null])) } : {}), ...rest, kind: x.kind, title: x.title });
        errors.push(...sub.errors.map((e) => `${n}: ${e}`));
        return { ...one, reply: sub.reply };
    });
    if (kind === 'split' ? parts.length < 2 : parts.length) errors.push('parts は、split のときだけ 2 つ以上');
    if (kind === 'which' && !given(raw.ask)) errors.push('which のときは ask（聞くこと）が要る');

    const reply = {
        kind, second, form: ['epic', 'small'].includes(kind) ? form : null, first: raw.first === true,
        title: makes ? line(raw.title, 'title') : maybe('title'), fields, last, ask: maybe('ask'),
        // 書いてある言葉と、AI の見立ての食い違い（1 行）/ autopilot でできないという見立ての理由（D1・D50）
        mismatch: maybe('mismatch'), cannot: maybe('cannot'),
        secret: rows(raw.secret, 'secret', (x, n) => ({ words: line(x.words, `${n}.words`), why: line(x.why, `${n}.why`), ...(given(x.instead) ? { instead: line(x.instead, `${n}.instead`, 200) } : {}) })),
        similar: rows(raw.similar, 'similar', (x, n) => {
            const byIssue = Number.isInteger(x.issue) && x.issue > 0;
            if (byIssue === isLine(x.talk)) errors.push(`${n} は issue（番号）か talk（話したことの id）のどちらか 1 つ`);
            return { issue: byIssue ? x.issue : null, talk: byIssue ? null : x.talk, why: line(x.why, `${n}.why`) };
        }),
        targets: numbers('targets'), outside: numbers('outside'),
        found: rows(raw.found, 'found', (x, n) => line(x.value, n)), plan: rows(raw.plan, 'plan', (x, n) => line(x.value, n)),
        options, parts,
    };
    return { errors, reply: errors.length ? null : reply };
}

/** 手本の表の「行き先」の言葉 → 返事の形 */
const EXAMPLE_KINDS = Object.freeze({
    EPIC: { kind: 'epic' }, '小さなタスク': { kind: 'small' }, '小さなタスク（不具合の形）': { kind: 'small', form: 'bug' }, '案を先に': { kind: 'small', first: true },
    '先に聞く': { kind: 'which' }, '答える': { kind: 'answer' }, 'ホストに相談': { kind: 'host' }, '定期タスク': { kind: 'task' },
    'いまの作業に送る': { kind: 'send' }, '案を出す': { kind: 'vague' }, '分ける': { kind: 'split' },
});

/**
 * 決まりのファイルの「見分けの手本」の表を読む。
 * @param {string} md
 * @returns {{text:string, kind:(string|undefined), form?:string, first?:boolean, why:string}[]} 知らない行き先は kind が無い
 */
function parseSortingExamples(md) {
    const body = (String(md).split('### 見分けの手本')[1] || '').split('\n## ')[0];
    return body.split('\n').filter((l) => l.startsWith('| ')).slice(1)
        .map((l) => l.split('|').slice(1, 4).map((c) => c.trim()))
        .map(([text, place, why]) => ({ text, why, ...EXAMPLE_KINDS[place] }));
}

// ---- 次の AI が読むもの ----

/** 分けて閉じたもの。分けたそれぞれが代わりになるので、前の話・似たものに数えない */
const isSplit = (t) => Boolean(t.result && t.result.kind === 'split');

/** まだ片づけていない「公開しないほうがよい言葉」の印 */
const openMarks = (t) => (t.marks || []).filter((m) => m.state === 'open');

const pairsOf = (text) => {
    const s = [...String(text).normalize('NFKC').toLowerCase()].filter((c) => /[\p{L}\p{N}]/u.test(c));
    return new Set(s.slice(1).map((c, i) => s[i] + c));
};
/** 似ているとみなす割合（短いほうの 2 文字組のうち、重なる分） */
const SIMILAR_RATE = 0.4;
/** 2 文字組がこれより少ない言葉（「進めて」など）は、似ているかを決めない */
const SIMILAR_MIN_PAIRS = 5;
const RELATED_MAX = 10;
const POINTING = /^(?:これ|それ|本件|その件|この件|さっき|先ほど|なお|続き)/;

/** 言葉が似ているか */
function looksSimilar(a, b) {
    const [x, y] = [pairsOf(a), pairsOf(b)];
    const small = Math.min(x.size, y.size);
    return small >= SIMILAR_MIN_PAIRS && [...x].filter((p) => y.has(p)).length / small >= SIMILAR_RATE;
}

/**
 * 前に話したことのうち、次の AI に渡すもの（D83）。同じ作業の話・似ているもの・「本件」のように続きで話したときのすぐ前の 1 つ（分けたものなら、その全部）。
 * まだ読んでいないもの（公開しない言葉があるか分からない）と、印の残ったものは渡さない。すぐ前の 1 つがそれなら、もっと前の話で代えない
 * （「本件」を、ちがう話に当ててしまう）。
 * 人間が言い換えた言葉は、言い換えたあとの言葉で渡す。
 * @param {object} me いま読むもの
 * @param {object[]} talks 全部（消したものは、もう入っていない）
 */
function relatedTalks(me, talks) {
    const earlier = talks.filter((t) => t.id !== me.id && t.at <= me.at && !isSplit(t)).sort((a, b) => b.at - a.at);
    // 分けたものは同時にできるので、どれが「すぐ前」かを 1 つに決められない。全部を渡すか、渡せないものがあればどれも渡さない
    const [last] = earlier;
    const just = last && last.split ? earlier.filter((t) => t.split && t.split.from === last.split.from) : earlier.slice(0, 1);
    const canShow = (t) => Boolean(t.reply) && !openMarks(t).length;
    const because = (t) => {
        if (me.issue && t.issue === me.issue) return 'same-issue';
        if (looksSimilar(me.text, t.text)) return 'similar';
        return just.includes(t) && just.every(canShow) && POINTING.test(me.text.trim()) ? 'just-before' : null;
    };
    return earlier.filter(canShow).map((t) => ({ t, why: because(t) })).filter((x) => x.why).slice(0, RELATED_MAX)
        .sort((a, b) => a.t.at - b.t.at)
        .map(({ t, why }) => ({ id: t.id, because: why, issue: t.issue, at: t.at, state: t.state, kind: t.reply.kind, title: t.reply.title && talkSwap(t.reply.title, t.marks), text: talkSwap(t.text, t.marks).slice(0, LINE_MAX) }));
}

/**
 * AI に渡さなかった話（まだ読んでいない・印の残るもの）にも言葉の似ているものがあれば、返事の「似ているもの」に足す。
 * 中身は AI に見せず（D83）、黙って「無い」にも見せない（D7）。AI が見たうえで似ていないとしたものは足さない。
 * @param {object} reply
 * @param {object} me
 * @param {object[]} talks
 * @param {string[]} shownIds {@link relatedTalks} で渡したものの id
 */
function addUnshownSimilar(reply, me, talks, shownIds) {
    const known = new Set([me.id, ...shownIds, ...reply.similar.map((x) => x.talk)]);
    const more = talks.filter((t) => !known.has(t.id) && !isSplit(t) && t.at <= me.at && looksSimilar(me.text, t.text)).sort((a, b) => b.at - a.at).slice(0, RELATED_MAX)
        .map((t) => ({ issue: null, talk: t.id, why: '言葉が似ています（AI は中身を見ていません）' }));
    return more.length ? { ...reply, similar: [...reply.similar, ...more] } : reply;
}

const NOT_WORKING = new Set(['Done', 'Close', 'Icebox', 'Backlog']);

/**
 * いま進んでいる作業の一覧。題名は、外の人のものを置きかえたあとの板（project.js の listItems）から取る。
 * @param {object[]} items 板の item
 * @param {Map<number, {phase:string}>} running
 */
function workingNow(items, running) {
    return (items || []).filter((x) => x && x.kind !== 'Task' && (!NOT_WORKING.has(x.status) || (running && running.has(x.issue)))).map((x) => ({
        issue: x.issue, title: x.title, epic: x.kind === 'EPIC' || Boolean(x.tracker), status: x.status, aiStatus: x.aiStatus || null,
        waitingForHuman: Boolean(x.hitl), running: running && running.has(x.issue) ? running.get(x.issue).phase : null,
    }));
}

module.exports = {
    KINDS, MAKE_KINDS, PLACE_KINDS, ENDS, FIELDS, TEXT_MAX, IMAGES_MAX, DEFAULT_TALK_LIMITS,
    revOf, pressed, isSplit, withPaste, settleInquiry, answerAsk, pickPlace, chooseOption, setUnknown, writeFields,
    talkLimits, etaMinutes, waitingCount, checkTalkInput, imageTypeOf, newTalk, talkPhase, askAgain, takeReply, failTry, endTalk, runKey, nextReads,
    checkReply, parseSortingExamples, openMarks, looksSimilar, relatedTalks, addUnshownSimilar, workingNow,
};
