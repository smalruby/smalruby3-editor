'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk-public.js — 話したことのうち、公開の GitHub に出る文・公開しないほうがよい言葉の印・画像の選びを決める純粋関数（#6134・EPIC #6013）。
 *
 * 画面が見せる文と、daemon が書く文は、どちらも {@link talkPublic} が作る（別々に組み立てると、見ていない文が公開される）。
 * 人間の言葉は引用にして、行の頭の `合意:`・`autopilot-after:` などが本文の印として効かないようにする。
 * 印（marks）は、進んでいる作業の所で話すもの（#6098・#6099）も同じものを使う: 文を {@link readPublicCheck} で見直し、{@link addMarks} で足し、
 * {@link settleMark} で片づけ、{@link talkSwap} で言い換えた文にする。
 *
 * HTML のコメントの始まりを分けて書くのは、ページの <script> の中に生で入ると、そこから先が読まれなくなることがあるため。
 * `TALK_PUBLIC_CLIENT_FNS` はブラウザへ `fn.toString()` で埋め込むので、**モジュールの外を参照しない**（monitor-talk.js の関数と、一緒に埋め込むものは呼んでよい）。
 * I/O・時計を持ち込まない。
 */
const { talkAskWhy, talkPlace, talkPlaceKey, talkFields, talkReady, talkFirst, talkFirstWhy, talkText } = require('./monitor-talk');

const ENDS = ['done', 'stopped', 'closed'];
/** 言い換えた言葉の長さ */
const SWAP_MAX = 200;
/** 本文の 1 行めの目印の頭。作ったのに番号を覚えられなかったとき、もう 1 つ作らずに見つけるため */
const TALK_MARKER_PREFIX = '<!-- autopilot-talk id=';
/** EPIC の本文に足す節の見出しと目印の頭（#6135）。「決めたこと」「合意」を含む見出しにすると、設計の道具が人間の決めと読む */
const ADD_HEADING = '## 人間があとから話したこと';
const TALK_ADD_MARKER_PREFIX = '<!-- autopilot-talk-add id=';
/** 画像を置く枝。1 つの話に 1 本なので、枝を消せば、その話の画像だけが消える */
const talkImageBranch = (id) => `pr-assets/${id}`;
const talkImageBase = (repo, id) => `https://raw.githubusercontent.com/${repo}/${talkImageBranch(id)}/`;

/** 言い換えた言葉に替えた文。「出してよい」の言葉の中は替えず、替えたあとの言葉をもう一度替えることもしない */
function talkSwap(text, marks) {
    const done = (marks || []).filter((m) => m.state !== 'open' && m.words).sort((a, b) => b.words.length - a.words.length);
    const s = String(text == null ? '' : text);
    let out = '';
    for (let i = 0; i < s.length;) {
        const m = done.find((x) => s.startsWith(x.words, i));
        out += m ? (m.state === 'reworded' ? m.to : m.words) : s[i];
        i += m ? m.words.length : 1;
    }
    return out;
}

/**
 * 人間の言葉を引用にする。正規表現の行の頭は CR・U+2028 などのあとにも当たるので、改行を 1 つの形にそろえる。
 * `<` は文字に崩し（隠れた文・目印・外の画像を作らせない）、`@名前` は見た目を変えずに知らせが行かない形にする。
 */
function talkQuote(text) {
    const safe = (s) => s.replace(/<(?=[A-Za-z/!?])/g, '&lt;').replace(/@(?=[A-Za-z0-9])/g, '@<' + '!-- -->');
    return String(text).replace(/\r\n|[\r\u2028\u2029\u000b\u000c\u0085]/g, '\n').split('\n').map((l) => '> ' + safe(l)).join('\n');
}

/** 題の中身（頭の `feat: ` などは付けない）。題の案が無いのは、AI を待たずに種類を選んだとき */
function talkName(t) {
    const name = talkSwap((t.chosen && t.chosen.title) || (t.reply && t.reply.title) || '', t.marks) || Array.from(talkSwap(talkText(t), t.marks).trim().split(/[\r\n\u2028\u2029]/)[0]).slice(0, 60).join('');
    // GitHub の題は 256 字まで
    return Array.from(name.replace(/\s+/g, ' ').trim()).slice(0, 200).join('');
}

/**
 * 人間が「よい」とする案の節（D44）。案を使わないときは空。
 * @returns {string[]} 本文の行。見出しに「合意」「決めたこと」を使わない（設計の道具が、EPIC の人間の決めと読む）
 */
function talkProposalLines(t) {
    const f = talkFirst(t);
    if (!f.text) return [];
    return ['', '## 人間が「よい」とした案', '', talkQuote(talkSwap(f.text, t.marks))].concat(f.edited ? ['', '案のあとで、人間が欄を直しました。案と違う所は、欄のほうを正とします。'] : []);
}

/** 公開すると選んだ画像の行 */
function talkImageLines(t) {
    return (t.images || []).filter((x) => (t.publish || []).indexOf(x.n) >= 0).flatMap((im) => ['', '![人間が付けた画像 ' + im.n + '](' + t.imageBase + im.n + '.' + im.type + ')']);
}

/**
 * 設計待ちの EPIC の本文に足す文（#6135）。欄は、書いてあるものだけ（D75）。AI が調べたことは入れない（D77）。
 * 目印は見出しの下に置く（上に置くと、前の節を書き直す道具が一緒に消す）。
 * @returns {{body:string, plain:string}} {@link talkPublic} と同じ
 */
function talkAddition(t) {
    const words = talkSwap(talkText(t), t.marks);
    const out = ['## 人間があとから話したこと', '', '<' + '!-- autopilot-talk-add id=' + t.id + ' -->', talkQuote(words), '', '上は、人間がモニターで話した言葉です。まだ設計に入れていません。', ...talkImageLines(t)];
    const plain = [words];
    for (const f of talkFields(t)) {
        const value = talkSwap(f.value, t.marks).trim();
        if (!value) continue;
        out.push('', '**' + f.label + '**', '', talkQuote(value));
        plain.push(f.label + ': ' + value);
    }
    return { body: out.join('\n') + '\n', plain: plain.join('\n') };
}

/**
 * GitHub に出る文の全部。AI が調べたこと・方針・見立ては入れない（D77）。
 * @param {object} t 話したこと。`from` は、作業の所の頼みから開いたもの（small-epic.js）で、`text` は AI のまとめ。`imageBase` は画像の置き場の URL、`afterIssue` は先に済ませる Issue の番号（どちらも受け口が足す）
 * @returns {{title:string, body:string, plain:string}} plain は、人間と AI の言葉だけをつないだもの（公開してよいかの見直しに使う）
 */
function talkPublic(t) {
    const swap = (s) => talkSwap(s, t.marks);
    const place = talkPlace(t) || { kind: '', form: 'story' };
    const bug = place.form === 'bug';
    const epic = place.kind === 'epic';
    const words = swap(talkText(t));
    let name = talkName(t);
    // 後続の EPIC は題でも見分けるので、その形で終わらせない（epic-followup.js）
    if (name.endsWith('のフォローアップ')) name += 'をする';
    const title = /^[a-z]+(\([^()]*\))?: /.test(name) ? name : (epic ? 'epic: ' : bug ? 'fix: ' : 'feat: ') + name;
    const out = ['<' + '!-- autopilot-talk id=' + t.id + ' -->', talkQuote(words), '', t.from ? '上は、#' + t.from.issue + ' について人間がモニターで頼んだことを、AI がまとめたものです。' : '上は、人間がモニターで話した言葉です。'];
    const plain = [title, words];
    out.push(...talkImageLines(t));
    if (t.afterIssue) out.push('', 'autopilot-after: #' + t.afterIssue);
    out.push('', bug ? '## 不具合' : epic ? '## 話したときのストーリー' : '## ストーリー');
    for (const f of talkFields(t)) {
        const value = swap(f.value).trim();
        out.push('', '**' + f.label + '**', '', value ? talkQuote(value) : f.unknown ? 'まだ分からない（設計で決める）' : '（書いていません）');
        if (value) plain.push(f.label + ': ' + value);
    }
    out.push(...talkProposalLines(t));
    if (talkFirst(t).text) plain.push(swap(talkFirst(t).text));
    out.push('', epic ? 'まだ設計していません。人間とストーリーと受け入れ基準を決めてから始めます。'
        : '人間が、この形で' + (bug ? '直す' : '作る') + 'ことに合意しています。1 つの PR で終える、小さなタスクです。', '', '🤖 autopilot');
    return { title, body: out.join('\n'), plain: plain.join('\n') };
}

/**
 * 本文を、GitHub で見える形に直した行。見えない目印のほかは、どの行も落とさない（H3）。
 * @returns {{kind:'quote'|'head'|'image'|'line', text:string}[]}
 */
function talkBodyView(body) {
    const seen = (s) => s.split('@<' + '!-- -->').join('@').split('&lt;').join('<');
    const rows = [];
    let open = false;
    for (const l of String(body).split('\n')) {
        const quote = l.startsWith('> ');
        if (quote && open) rows[rows.length - 1].text += '\n' + seen(l.slice(2));
        else if (quote) rows.push({ kind: 'quote', text: seen(l.slice(2)) });
        else if (l.startsWith('## ')) rows.push({ kind: 'head', text: l.slice(3) });
        else if (l.startsWith('**')) rows.push({ kind: 'line', text: l.slice(2, -2) });
        else if (l.startsWith('![')) rows.push({ kind: 'image', text: l.slice(2, l.indexOf('](')) + ' ' + l.slice(l.indexOf('](') + 2, -1) });
        else if (l && !l.startsWith('<' + '!--')) rows.push({ kind: 'line', text: l });
        open = quote;
    }
    return rows;
}

/**
 * 作るボタンの文字と、押せるか。EPIC か小さなタスクでなければ null。
 * @returns {{label:string, ok:boolean, why:string}|null}
 */
function talkMake(t) {
    const place = talkPlace(t);
    const good = Boolean(place && talkFirst(t).text);
    const label = place && { epic: 'EPIC にして、設計を待つ', small: good ? 'よい。この案で、作ってもらう' : '小さなタスクにして、作ってもらう', bug: good ? 'よい。この案で、直してもらう' : '小さなタスクにして、直してもらう' }[talkPlaceKey(place)];
    if (!label || ['done', 'stopped', 'closed'].indexOf(t.state) >= 0) return null;
    const r = talkReady(t);
    const wait = talkAskWhy(t) || talkFirstWhy(t);
    return { label, ok: r.ok && !wait, why: wait || (r.missing.length ? '「教えてください」の所（' + r.missing.join('・') + '）を書くと、押せます' : r.marks ? '印の付いた言葉を、どうするか選ぶと押せます' : '') };
}

/**
 * 足せる EPIC ごとの「#N に足す」ボタン。欄は空でもよいが、印が残っているあいだは足せない（H3・D75）。
 * @param {object} t `near` は受け口が足す（talk-similar.js の similarRows）
 * @returns {{issue:number, ok:boolean, why:string}[]}
 */
function talkAdds(t) {
    const marks = talkReady(t).marks;
    return (t.near || []).filter((x) => x.can).map((x) => ({ issue: x.issue, ok: !marks, why: marks ? '印の付いた言葉を、どうするか選ぶと押せます' : '' }));
}

/** 画像を公開するかを 1 枚ずつ選ぶ（k12）。受けられなければ null */
function chooseImage(t, n, on) {
    if (ENDS.includes(t.state) || typeof on !== 'boolean' || !t.images.some((im) => im.n === n)) return null;
    const rest = (t.publish || []).filter((x) => x !== n);
    return { ...t, rev: (t.rev || 0) + 1, publish: on ? [...rest, n].sort((a, b) => a - b) : rest };
}

/**
 * 印を片づける。`to` があれば言い換え、無ければ「出してよい」。片づけたあとも選び直せる。受けられなければ null。
 * @param {object} t
 * @param {{words:string, to?:string}} o
 */
function settleMark(t, { words, to }) {
    const given = to !== undefined && to !== null;
    const next = given && typeof to === 'string' ? to.trim() : null;
    // もとの言葉が残る言い換えは、言い換えになっていない
    if (given && (!next || next.length > SWAP_MAX || /[\r\n]/.test(next) || next.includes(words))) return null;
    if (ENDS.includes(t.state) || !(t.marks || []).some((m) => m.words === words)) return null;
    return { ...t, rev: (t.rev || 0) + 1, marks: t.marks.map((m) => {
        if (m.words !== words) return m;
        const { to: _, ...rest } = m;
        return next ? { ...rest, state: 'reworded', to: next } : { ...rest, state: 'ok' };
    }) };
}

/**
 * 見直しで当たった言葉を印に足す。「出してよい」と答えた言葉は、もう聞かない。足すものが無ければ同じものを返す。
 * 答えた言葉の一部（「山田電機」の「山田」）も聞かないが、その外にも同じ言葉が残っていれば、別のもの（人の名前など）なので聞く。
 * @param {object} t
 * @param {{words:string, why:string, instead?:string}[]} found
 * @param {string} text 見直した文
 */
function addMarks(t, found, text) {
    const marks = t.marks || [];
    const okWords = marks.filter((m) => m.state === 'ok').map((m) => m.words).sort((a, b) => b.length - a.length);
    const rest = okWords.reduce((s, w) => s.split(w).join('\n'), text);
    const settled = (f) => okWords.some((w) => w.includes(f.words)) && !rest.includes(f.words);
    const fresh = found.filter((f) => !settled(f) && !marks.some((m) => m.state === 'open' && m.words === f.words));
    if (!fresh.length) return t;
    const again = new Set(fresh.map((f) => f.words));
    return { ...t, rev: (t.rev || 0) + 1, marks: [...marks.filter((m) => !again.has(m.words)), ...fresh.map((f) => ({ ...f, state: 'open' }))] };
}

/**
 * 見直した AI の返事を読む。読めない・文に無い言葉を挙げたときは null（「無かった」と取りちがえない）。
 * @param {string} out
 * @param {string} text 見せた文
 * @returns {{words:string, why:string, instead?:string}[]|null}
 */
function readPublicCheck(out, text) {
    let list;
    try { list = JSON.parse(String(out).slice(String(out).indexOf('{'), String(out).lastIndexOf('}') + 1)).words; } catch { return null; }
    const line = (v) => typeof v === 'string' && Boolean(v.trim());
    if (!Array.isArray(list) || !list.every((x) => x && line(x.words) && line(x.why) && text.includes(x.words))) return null;
    return list.map((x) => ({ words: x.words, why: x.why.trim().slice(0, 500), ...(line(x.instead) ? { instead: x.instead.trim().slice(0, SWAP_MAX) } : {}) }));
}

/** ブラウザへ埋め込む関数（monitor.js の SHARED_CLIENT_FNS） */
const TALK_PUBLIC_CLIENT_FNS = [talkSwap, talkQuote, talkName, talkProposalLines, talkImageLines, talkAddition, talkPublic, talkBodyView, talkMake, talkAdds];

module.exports = {
    TALK_MARKER_PREFIX, TALK_ADD_MARKER_PREFIX, ADD_HEADING, talkAddition, talkAdds, talkImageBranch, talkImageBase, talkSwap, talkQuote, talkName, talkProposalLines, talkPublic, talkBodyView, talkMake, chooseImage, settleMark, addMarks, readPublicCheck,
    TALK_PUBLIC_CLIENT_FNS,
};
