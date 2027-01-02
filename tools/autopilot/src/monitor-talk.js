'use strict';
// SPDX-License-Identifier: MIT
/**
 * monitor-talk.js — 「新しいアイデアを話す」で、話したことの行き先・替えられる先・聞く欄・そろったかを決める純粋関数（#6133・EPIC #6013）。
 *
 * 人間が選んだ行き先（`picked`）・書いた欄（`fields`）・「まだ分からない」（`unknown`）を、AI の返事（`reply`）に重ねて読む。
 * 重ね方をここだけに置き、画面（monitor-talk-view.js）・受け口（talk-io.js）・GitHub に作る続きの子が同じものを使う。
 * 書きかえる側は talk.js。
 *
 * monitor.js がブラウザへ `fn.toString()` で埋め込むので、どの関数も**モジュールの外を参照しない**（一緒に埋め込む関数は呼んでよい）。
 * I/O・`Date.now()` は持ち込まない。返す文は HTML にしていないので、画面に出すときに `esc` を通す。
 */

// ブラウザでは、同じ名前の関数が並べて埋め込まれている
const { workDeskRow, workState } = require('./monitor-work');

/**
 * 行き先ごとに聞く欄。名前は talk.js の FIELDS と同じ（テストが見張る）。作れない行き先では空。
 * @returns {Array<[string, string, string]>} [名前, 見出し, 例]
 */
function talkFieldDefs(kind, form) {
    if (kind === 'task') return [['from', 'いつから', '例: 2027-01-08（金）17:00'], ['every', 'どんな間隔で', '例: 毎週金曜。1 回だけなら「1 回だけ」'], ['what', '何をする', '']];
    if (kind !== 'epic' && kind !== 'small') return [];
    return form === 'bug'
        ? [['screen', 'どの画面で', ''], ['act', '何をすると', ''], ['happens', 'どうなる', ''], ['want', 'どうなってほしい', '']]
        : [['who', 'だれが', ''], ['when', 'いつ', ''], ['what', '何をする', ''], ['joy', 'うれしいこと', '']];
}

/**
 * いまの行き先。人間が選んだものが先。まだ読んでいなければ null。
 * 質問でも、ここでは答えられないと分かったものは「ホストに相談」になる（H15）。答える・送るができる前に貼る文になっていたものも、そのまま（D69）。
 */
function talkPlace(t) {
    const p = t.picked || t.reply;
    if (!p) return null;
    const q = t.inquiry;
    const old = !t.picked && t.state !== 'reading' && ((p.kind === 'answer' && !q) || (p.kind === 'send' && Boolean(t.paste)));
    if (old || (p.kind === 'answer' && q && q.state === 'read' && q.reply.kind === 'host')) return { kind: 'host', form: null, by: t.picked ? 'human' : 'ai' };
    return { kind: p.kind, form: p.kind === 'epic' || p.kind === 'small' ? p.form || 'story' : null, by: t.picked ? 'human' : 'ai' };
}

/** 行き先の鍵。替えるボタン・ためる記録に使う。小さなタスクの不具合だけは別の鍵 */
function talkPlaceKey(place) {
    return place.kind === 'small' && place.form === 'bug' ? 'bug' : place.kind;
}

/** 行き先の名前と、選ぶとどうなるかの説明 */
function talkPlaceWords(place) {
    const host = 'ホストの Claude に貼る文になります。GitHub には書きません。';
    const words = {
        epic: ['EPIC（大きいこと）', (place.form === 'bug' ? 'どこで・何をすると・どうなるかを確かめます。' : 'ストーリーを確かめます。') + '合うと、設計を待つ並びに入ります。まだ作りません。'],
        small: ['小さなタスク', 'ストーリーを確かめます。合うと、autopilot がすぐ作り始めます。'],
        bug: ['小さなタスク（不具合）', 'どこで・何をすると・どうなるかを確かめます。合うと、autopilot がすぐ直し始めます。'],
        task: ['定期タスク', 'いつ・どんな間隔で・何をするかを決めます。動かすのは、人間が GitHub で作ったものだけです。'],
        host: ['ホストに相談', 'autopilot だけではできないこと・時間のかかる調べものです。' + host],
        answer: ['答える', '作るものはありません。AI がすぐ調べられることなので、ここで答えます。GitHub には書きません。'],
        send: ['いまの作業に送る', '新しいアイデアではなく、いま進んでいる作業への言葉です。選んだ作業の所に届き、そこに返事が付きます。'],
        unsure: ['行き先を決められません', 'AI には、どれか決められませんでした。' + host + '種類を替えることもできます。'],
        which: ['先に聞きたいこと', '何のことかが分かると、行き先を決められます。答えると、AI がもう一度読みます。'],
        vague: ['案を出してもらう', 'まだ形が決まっていないようです。近い案を選ぶと、足りないことだけを聞きます。'],
        split: ['2 つ以上の頼み', '頼みが 2 つ以上あるようです。分けると、それぞれに合った聞き方ができます。'],
    }[talkPlaceKey(place)];
    return { label: words[0], note: words[1] };
}

/**
 * 替えられる先（画面に出す順）。人間が替えたあとは、AI が聞いたこと・出した案・分けた形にも戻れる。
 * AI が autopilot でできないと見たものは、小さなタスクと定期タスクを、理由を付けて替えられない形にする（D1・D72）。作らない「答える」「いまの作業に送る」は止めない。
 * @returns {{key:string, label:string, ok:boolean, why:string}[]}
 */
function talkChoices(t) {
    const place = talkPlace(t);
    if (['done', 'stopped', 'closed'].indexOf(t.state) >= 0) return [];
    const r = t.reply || {};
    const now = place ? talkPlaceKey(place) : null;
    let keys = place && place.form === 'bug' ? ['epic', 'bug', 'small', 'task', 'answer', 'send', 'host'] : ['epic', 'small', 'bug', 'task', 'answer', 'send', 'host'];
    // もうホストに貼る文になるものから、ホストには替えない
    if (['unsure', 'host'].indexOf(now) >= 0) keys = keys.filter((k) => k !== 'host');
    if (!t.picked && r.second) {
        // 迷ったら、2 番めに考えた先を先頭に（D41）
        const first = r.second === 'small' && r.form === 'bug' ? 'bug' : r.second;
        if (keys.indexOf(first) >= 0) keys = [first].concat(keys.filter((k) => k !== first));
    }
    const back = t.picked && ['which', 'vague', 'split'].indexOf(r.kind) >= 0 ? r.kind : null;
    if (back) keys.push(back);
    return keys.filter((k) => k !== now).map((key) => {
        const ok = !r.cannot || ['small', 'bug', 'task'].indexOf(key) < 0;
        return { key, label: talkPlaceWords(key === 'bug' ? { kind: 'small', form: 'bug' } : { kind: key }).label + (key === back ? 'に戻る' : ''), ok, why: ok ? '' : 'autopilot ではできないため、選べません: ' + r.cannot };
    });
}

/** AI が何と迷ったかの 1 行。迷っていない・人間が選んだあとは空 */
function talkDoubt(t) {
    const r = t.reply;
    if (!r || t.picked || !r.second) return '';
    const label = talkPlaceWords({ kind: r.second, form: r.form }).label;
    return 'AI は「' + label + '」とも迷いました。違っていたら、替えてください。';
}

/** 欄の AI の案。選んだ案・1 つにまとめた頼みからは「何をする」だけが分かる */
function talkAiFields(t) {
    const r = t.reply || {};
    if (t.chosen) return { what: t.chosen.what };
    if (r.kind === 'split') return { what: r.parts.map((p) => p.title).join('。') };
    return r.fields || {};
}

/**
 * 聞く欄と、いまの中身。人間が書いたものが先で、無ければ AI の案。
 * @returns {{name:string, label:string, hint:string, value:string, unknown:boolean, missing:boolean}[]}
 */
function talkFields(t) {
    const place = talkPlace(t);
    if (!place) return [];
    const mine = t.fields || {};
    const ai = talkAiFields(t);
    return talkFieldDefs(place.kind, place.form).map((d) => {
        const value = typeof mine[d[0]] === 'string' ? mine[d[0]] : ai[d[0]] || '';
        const empty = !value.trim();
        const unknown = empty && place.kind === 'epic' && (t.unknown || []).indexOf(d[0]) >= 0;
        return { name: d[0], label: d[1], hint: d[2], value, unknown, missing: empty && !unknown };
    });
}

/**
 * AI が聞いていて、人間がまだ答えていないこと（H17・#6232）。無ければ空。答えると返事（`reply`）が作り直されるので、残っているものは答えていない。
 * 行き先を替えても残る。「ホストに相談」などに替えたときは聞かない（D73）。案・分けた形を出しているときは、それを選ぶことが答えになる。
 */
function talkAsk(t) {
    const r = t.reply || {};
    const place = talkPlace(t);
    if (t.state !== 'read' || t.made || t.making || !r.ask || ['vague', 'split'].indexOf(r.kind) >= 0) return '';
    return !t.picked || talkFieldDefs(place.kind, place.form).length ? r.ask : '';
}

/** 聞いたことに答えていなくて作れないわけ。止めないときは空。EPIC は、設計で決められるので止めない */
function talkAskWhy(t) {
    return talkAsk(t) && ['small', 'task'].indexOf(talkPlace(t).kind) >= 0 ? 'AI が聞いていることに答えると、押せます' : '';
}

/**
 * 作ってよいか（D2）。先に聞いたことに答えていて、欄が全部そろい、公開しないほうがよい言葉の印が残っていないとき。GitHub に作る続きの子が、押せるかと受け口の両方で使う。
 * @returns {{ok:boolean, makes:boolean, missing:string[], marks:number}} makes は、作れる行き先か
 */
function talkReady(t) {
    const fields = talkFields(t);
    const missing = fields.filter((f) => f.missing).map((f) => f.label);
    const marks = (t.marks || []).filter((m) => m.state === 'open').length;
    const live = ['done', 'stopped', 'closed'].indexOf(t.state) < 0;
    return { ok: live && fields.length > 0 && !missing.length && !marks && !talkAskWhy(t), makes: fields.length > 0, missing, marks };
}

/** 「AI も意見して」「提案して」と書いてあるか（H18）。AI がほかの種類と見たあと、小さなタスクに替えたときにも使う（D78） */
function talkAsks(t) {
    return /意見(?:を|も)?(?:して|ください|下さい|聞かせて|ほしい|欲しい)|提案(?:を|も)?(?:して|ください|下さい)/.test(String(t.text || ''));
}

/** 案を頼んだときの欄の中身。あとで直したかを比べる（D63） */
function talkBasis(t) {
    return JSON.stringify(talkFields(t).map((f) => [f.name, f.value.trim()]));
}

/**
 * 「作る前に案を見せる」の様子（D38・D63）。小さなタスクと定期タスクだけ。EPIC は、設計で必ず案を見せる。
 * @returns {{can:boolean, on:boolean, state:string, ready:boolean, text:string, edited:boolean}} state は none・reading・late・read。
 *   ready は、案のことで作るのを止めないか。text は「よい」とする案（on で、読めたときだけ）
 */
function talkFirst(t) {
    const place = talkPlace(t);
    const can = Boolean(place) && (place.kind === 'small' || place.kind === 'task') && ['done', 'stopped', 'closed'].indexOf(t.state) < 0;
    const on = can && (typeof t.first === 'boolean' ? t.first : Boolean((t.reply && t.reply.first) || talkAsks(t)));
    const p = on && t.proposal ? t.proposal : null;
    const read = Boolean(p) && p.state === 'read';
    return { can, on, state: p ? p.phase || p.state : 'none', ready: !on || read, text: read ? p.text : '', edited: read && p.basis !== talkBasis(t) };
}

/** 案を待っていて押せないわけ。止めないときは空 */
function talkFirstWhy(t) {
    const f = talkFirst(t);
    return f.ready ? '' : f.state === 'none' ? '「案を見せてもらう」を押すと、AI が案を書きます' : '案を待っています。「案を待たない」を選ぶと、待たずに進められます';
}

/**
 * 気持ちだけの話に AI が出した案（D36・D78）。選べないものには理由を付ける（D1）。
 * @returns {{n:number, title:string, what:string, label:string, ok:boolean, why:string}[]}
 */
function talkOptions(t) {
    const r = t.reply;
    if (!r || r.kind !== 'vague') return [];
    return r.options.map((o, n) => {
        const ok = !r.cannot || o.kind === 'epic';
        return { n, title: o.title, what: o.what, label: talkPlaceWords({ kind: o.kind }).label, ok, why: ok ? '' : 'autopilot ではできないため、選べません: ' + r.cannot };
    });
}

/** 話した言葉。画像だけのときの言葉は D8 */
function talkText(t) {
    return String(t.text || '').trim() || '（画像だけ）';
}

/**
 * 作業机に出す行。めやすを過ぎたものと、読み終わって人間が決めるもの。ほかは null。
 * @param {object} t GET /talks の 1 件（`phase` つき）
 * @returns {{title:string, now:string, late:boolean, ready:boolean, host?:boolean}|null} host は、ホストに貼る文を渡す番
 */
function talkDeskRow(t) {
    if (t.purpose === 'work') return workDeskRow(t);
    const title = talkText(t).slice(0, 200);
    if (t.phase === 'late') return { title, now: '話したことを、AI がまだ読み終わっていません', late: true, ready: false };
    if (t.phase !== 'read' || t.making) return null;
    const first = talkFirst(t);
    if (!t.made && first.state === 'late') return { title, now: '頼んだ案が、まだ返ってきていません', late: true, ready: false };
    if (!t.made && first.state === 'reading') return null; // AI の番
    if (t.made) return { title, now: '#' + t.made.issue + ' はできました。続きを押すと、並びに入ります', late: false, ready: true };
    const place = talkPlace(t);
    const r = talkReady(t);
    if (place.kind === 'answer') return t.inquiry && t.inquiry.phase === 'late' ? { title, now: '聞いたことに、まだ答えが付いていません', late: true, ready: false } : null; // AI の番か、答えが出ている（D48）
    if (t.paste) return { title, now: talkPlaceWords(place).label + ' · 文をコピーして、ホストの Claude に渡す', late: false, ready: true, host: true };
    if (t.opening && place.kind === 'task') return { title, now: '定期タスク · GitHub で作るのを待っています', late: false, ready: true };
    const more = talkAsk(t) ? talkAsk(t) : place.kind === 'send' ? 'どの作業への言葉かを選んでください' : place.kind === 'vague' ? '近い案を選んでください' : place.kind === 'split' ? '分けてよいか決めてください' : first.state === 'read' ? '案が返りました。よいか決めてください' : r.ok && !first.ready ? '作る前に、案を見せてもらうところです' : !r.makes ? '' : r.missing.length ? '教えてほしいこと ' + r.missing.length + ' つ' : r.marks ? '公開しないほうがよい言葉 ' + r.marks + ' つ' : '欄は全部そろいました';
    return { title, now: talkPlaceWords(place).label + (more ? ' · ' + more : ''), late: false, ready: r.ok };
}

/** 様子の札 */
function talkState(t) {
    if (t.purpose === 'work') return workState(t);
    const words = { reading: ['読んでいます', 'ai'], late: ['読み終わっていません', 'human'], read: ['決めるのを待っています', 'human'], done: ['済みました', 'done'], stopped: ['やめました', 'idle'], closed: ['言い直しました', 'idle'] };
    const asked = (t.phase || t.state) === 'read' && (talkPlace(t) || {}).kind === 'answer' ? t.inquiry : null;
    if (asked) return asked.state === 'read' ? { label: '答えが付きました', tone: 'done' } : asked.phase === 'late' ? { label: 'まだ答えが付いていません', tone: 'human' } : { label: '答えを待っています', tone: 'ai' };
    const w = talkFirst(t).state === 'reading' ? ['案を待っています', 'ai'] : t.result && t.result.kind === 'split' ? ['分けました', 'done'] : words[t.phase || t.state] || words.read;
    return { label: w[0], tone: w[1] };
}

/**
 * 話したことを探す。空白で区切った言葉の全部に当たるもの。新しい順。
 * @param {object[]} talks
 * @param {string} query
 */
function talkSearch(talks, query) {
    const norm = (s) => String(s == null ? '' : s).normalize('NFKC').toLowerCase();
    const words = norm(query).split(/\s/).filter(Boolean);
    const body = (t) => norm([t.text, t.reply && t.reply.title, t.reply && t.reply.text, t.inquiry && t.inquiry.reply && t.inquiry.reply.text, t.about ? '#' + t.about : '', t.issue ? '#' + t.issue : '', t.result && t.result.issue ? '#' + t.result.issue : '']
        .concat(talkFields(t).map((f) => f.value)).join('\n'));
    return talks.filter((t) => { const b = body(t); return words.every((w) => b.indexOf(w) >= 0); }).sort((a, b) => b.at - a.at);
}

/** 時刻。今日なら「9:05」、ほかの日なら「1/3 0:05」 */
function talkClock(ms, now) {
    const d = new Date(ms);
    const n = new Date(now);
    const time = d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
    return d.toDateString() === n.toDateString() ? time : (d.getMonth() + 1) + '/' + d.getDate() + ' ' + time;
}

/** 書く前に見せる 6 つの行き先 */
function talkIntro() {
    return [
        { title: '大きいこと', how: 'ストーリーを確かめる', to: 'EPIC になり、設計を待つ' },
        { title: '小さなこと', how: 'ストーリーを確かめる', to: '小さなタスクになり、すぐ作る' },
        { title: '決まった時にすること', how: 'いつ・間隔・何を、を決める', to: '定期タスクになる' },
        { title: '質問', how: 'AI がすぐ調べられるか', to: 'ここで答える' },
        { title: '作業への返事', how: 'どの作業かを選ぶ', to: 'その作業に届く' },
        { title: 'そのほか・調べもの', how: 'ホストに貼る文を作る', to: 'ホストの Claude に相談' },
    ];
}

/** ブラウザへ埋め込む関数（monitor.js の SHARED_CLIENT_FNS） */
const TALK_CLIENT_FNS = [talkFieldDefs, talkPlace, talkPlaceKey, talkPlaceWords, talkChoices, talkDoubt, talkAiFields, talkFields, talkAsk, talkAskWhy, talkReady, talkAsks, talkBasis, talkFirst, talkFirstWhy, talkOptions, talkText, talkDeskRow, talkState, talkSearch, talkClock, talkIntro];

module.exports = {
    talkFieldDefs, talkPlace, talkPlaceKey, talkPlaceWords, talkChoices, talkDoubt, talkAiFields, talkFields, talkAsk, talkAskWhy, talkReady, talkAsks, talkBasis, talkFirst, talkFirstWhy, talkOptions, talkText, talkDeskRow, talkState, talkSearch, talkClock, talkIntro,
    TALK_CLIENT_FNS,
};
