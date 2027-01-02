'use strict';
/**
 * allow.js — iPhone からモニターへ通す口の一覧と、返す中身の選び方の**純粋関数**（#6125・EPIC #6007 の J6・f1）。
 *
 * **ここに書いてないものは、口も、送る項目も、返す項目も通さない。** モニターに口や項目が増えても、ここに足すまで iPhone からは使えない。
 * 足し方は docs/autopilot/phone-gate.md の「通す口」。次のものは足さない: 割りこみ・停止・記録・autopilot を止める操作・優先度・
 * マージやリリースを進める口・ホストの作業を認める答え。
 *
 * License: MIT（tools/autopilot/LICENSE）
 */

/** 板の 1 件のうち、番の一覧に要るもの */
const ITEM = [
    'issue', 'title', 'url', 'waitReason', 'waitUrl', 'status', 'aiStatus', 'continuationRemaining', 'hitl', 'kind', 'size', 'priority', 'effectivePriority',
    'assignees', 'tracker', 'waiting', 'waitingOn', 'waitingLoop', 'lookDate', 'labels', 'later', 'owner', 'subIssues', 'prs', 'topicPr', 'parent', 'agreed', 'previewUrl',
    'releasePageUrl', 'releaseMerge', 'releaseHandover', 'epicCloseOffer', 'turn', 'releaseReply', 'designBlock', 'host', 'hitlAnswered',
    'hitlLabel', 'shotStale',
];
/** EPIC の topic → develop の PR。`prs` には出ない（#6142）。マージ待ちの番から、GitHub の PR へ進むのに要る */
const TOPIC_PR = ['number', 'state', 'head', 'mergeable'];
/** モニターで頼んだ設計。案の中身・これまでの答え・止まった理由（手元の場所が入ることがある）は渡さない（#6296） */
const DESIGN = ['turn', 'again', 'page', 'run'];
/** 相談のページの書きかけ。ページが出ているあいだだけ渡す（Mac で書いたものを、開いたままの iPhone にも出す・#6297） */
const DESIGN_FORM = ['run', 'rev', 'rows', 'choices', 'free', 'next'];
/** ホストへの頼みの様子。置き場と指示書は渡さない */
const DESIGN_HOST = ['n', 'state', 'what', 'why', 'check', 'text'];
/** 小さな PR の画面の確認。分けた理由・見る点・AI の返事は渡さない（#6296） */
const SCREEN_SORT = ['pr', 'kind', 'shot', 'before', 'fix', 'fixKind'];
/** 話したことの行。言葉は題（作業机の行に出すもの）だけ（#6296）。made は、もうできた Issue の番号 */
const TALK_ROW = ['title', 'late', 'ready', 'host', 'asks', 'task', 'made'];
/**
 * 開いた話の 1 件（#6298）。人間の言葉と、公開される文を Mac と同じ関数で作るのに要るものだけ。
 * AI が調べたこと・ホストに貼る文・失敗のわけ（手元の場所が入ることがある）・分ける前の言葉の全部・ほかの話の中身は渡さない
 */
const TALK = ['id', 'seq', 'rev', 'text', 'at', 'state', 'phase', 'etaAt', 'making', 'creating', 'adding', 'first', 'fields', 'unknown', 'publish', 'imageBase', 'searched', 'afterIssue', 'afterNote'];
const TALK_REPLY = ['kind', 'form', 'title', 'first', 'ask', 'second', 'cannot', 'mismatch'];
const TALK_FIELDS = ['who', 'when', 'what', 'joy', 'screen', 'act', 'happens', 'want', 'from', 'every'];
const QUESTION = ['issue', 'phase', 'round', 'reason', 'askedAt', 'status', 'answeredAt', 'questions', 'answers', 'answered', 'total'];
/** 頼みの中身。指示書の場所と照らし合わせの値は、Mac の前で使うものなので渡さない */
const ASSIST = ['kind', 'what', 'doneSay', 'fallback', 'estimateMin'];
/** 人間・セッションへの頼みは、何をするかも渡す（ホストの作業は Mac の前で手順を見る） */
const ASSIST_HERE = [...ASSIST, 'steps', 'verify'];
/** 書きこみの口の返事 */
const RESULT = [
    'ok', 'issue', 'round', 'action', 'ng', 'saved', 'proceed', 'answered', 'total', 'released', 'held', 'recheck', 'unchanged', 'turn', 'code', 'message',
    'notNow', 'answers', 'version', 'change', 'lacking', 'long', 'error', 'delivered', 'kept',
];

const isMap = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const pick = (v, keys) => (isMap(v) ? Object.fromEntries(keys.filter((k) => Object.hasOwn(v, k)).map((k) => [k, v[k]])) : v);
const rows = (v, keys) => (Array.isArray(v) ? v.map((x) => pick(x, keys)) : []);

/** 板の 1 件。入れ子のものは、その中も選ぶ */
function itemForPhone(it) {
    const x = pick(it, ITEM);
    if (!isMap(x)) return x;
    if (x.topicPr) x.topicPr = pick(x.topicPr, TOPIC_PR);
    if (it.design) x.design = { ...pick(it.design, DESIGN), ...(it.design.page ? { form: pick(it.design.form, DESIGN_FORM), hosts: rows(it.design.hosts, DESIGN_HOST) } : {}) };
    if (it.designAhead) x.designAhead = { ...pick(it.designAhead, ['human']), ask: it.designAhead.ask ? pick(it.designAhead.ask, ['label']) : null };
    if (it.screenSort) x.screenSort = { ...pick(it.screenSort, SCREEN_SORT), ...(it.screenSort.check ? { check: pick(it.screenSort.check, ['state', 'again']) } : {}) };
    return x;
}

/** タスクの 1 行。最後の用（lasts）は、いちばん新しい用意の「だれが・何をする」だけ */
function taskForPhone(t) {
    const x = pick(t, ['issue', 'title', 'state', 'type', 'builtin', 'waitingOn', 'nextRunAt']);
    return isMap(t) && isMap(t.lasts) ? { ...x, lasts: { rows: rows(t.lasts.rows, ['who', 'what']).slice(0, 1) } } : x;
}

function talkForPhone(t) {
    const out = pick(t, TALK);
    const put = (k, keys) => { if (isMap(t[k])) out[k] = pick(t[k], keys); };
    const list = (k, keys) => { if (Array.isArray(t[k])) out[k] = rows(t[k], keys); };
    if (isMap(t.fields)) out.fields = pick(t.fields, TALK_FIELDS);
    put('picked', ['kind', 'form']);
    put('chosen', ['title', 'what']);
    put('made', ['issue', 'kind']);
    put('result', ['issue', 'kind', 'talks']);
    put('split', ['n', 'of']);
    put('proposal', ['state', 'phase', 'text', 'basis', 'etaAt']);
    list('marks', ['words', 'why', 'instead', 'state', 'to']);
    list('images', ['n', 'type']);
    list('answers', ['ask', 'text']);
    if (Array.isArray(t.near)) out.near = t.near.filter(isMap).map((x) => (x.issue ? pick(x, ['issue', 'title', 'label', 'why', 'can', 'note']) : pick(x, ['label'])));
    if (isMap(t.reply)) {
        out.reply = pick(t.reply, TALK_REPLY);
        if (isMap(t.reply.fields)) out.reply.fields = pick(t.reply.fields, TALK_FIELDS);
        if (t.reply.options) out.reply.options = rows(t.reply.options, ['title', 'what', 'kind']);
        if (Array.isArray(t.reply.parts)) out.reply.parts = t.reply.parts.filter(isMap).map((p) => ({ ...pick(p, ['title', 'text', 'kind', 'after']), reply: isMap(p.reply) ? pick(p.reply, ['form']) : null }));
    }
    return { ...out, host: Boolean(t.paste), opening: Boolean(t.opening) };
}

function boardForPhone(b) {
    const out = pick(b, ['updatedAt', 'booting', 'paused', 'boardRefreshing', 'finished', 'aside', 'deskNeeds', 'humanWait']);
    if (b.boardError) out.boardError = true; // 文には、手元の場所やコマンドが入ることがある
    if (b.designOrder) out.designOrder = pick(b.designOrder, ['view', 'url', 'numbers']);
    if (b.running) out.running = rows(b.running, ['issue', 'phase', 'since']);
    if (b.items) out.items = Array.isArray(b.items) ? b.items.map(itemForPhone) : [];
    if (b.away) out.away = pick(b.away, ['turns']);
    if (isMap(b.desk)) { // 番を作業机と同じに数える材料（turns.js）
        const { learn, tasks, talks, blocked } = b.desk;
        out.desk = {
            learn: isMap(learn) ? { count: learn.count, action: pick(learn.action, ['action', 'label']) } : null,
            tasks: { issues: tasks && Array.isArray(tasks.issues) ? tasks.issues.map(taskForPhone) : [] },
            ...(talks ? { talks: rows(talks, ['id', 'at', 'row']).map((t) => (isMap(t) ? { ...t, row: pick(t.row, TALK_ROW) } : t)) } : {}),
            blocked: rows(blocked, ['issue']),
        };
    }
    if (b.deliveredAnswers) out.deliveredAnswers = rows(b.deliveredAnswers, ['issue', 'round', 'ids']); // 残した書きかけを消してよいか（#6129）
    if (b.monitorQuestions) {
        out.monitorQuestions = rows(b.monitorQuestions, [...QUESTION, 'assist']).map((q) => (q.assist ? { ...q, assist: pick(q.assist, q.assist.kind === 'host' ? ASSIST : ASSIST_HERE) } : q));
    }
    return out;
}

/**
 * 通す口。query・data は、送ってよい項目の名前。
 * reply は、RESULT のほかに返してよい項目。`notHost: true` は、答える前に「ホストの作業の頼みでない」ことを確かめる口（gate.js が isHostAsk で見る）。
 */
const DOORS = Object.freeze({
    'GET /board': { kind: 'board' },
    'POST /answer': { kind: 'result', data: ['issue', 'answers', 'proceed', 'round', 'id'], notHost: true },
    'GET /release-check/page': { kind: 'page', query: ['issue', 'theme'] },
    'GET /release-check/shot': { kind: 'picture', query: ['issue', 'round', 'version', 'file', 'kind'] },
    'POST /release-check/draft': { kind: 'result', data: ['issue', 'round', 'results', 'decisions', 'comment', 'notYet', 'event', 'from', 'current', 'ages'] },
    // 確認の画面からの送り方だけ。results・source をじかに書く送り方（セッションの AI 用）は通さない
    'POST /release-check/review': { kind: 'result', data: ['issue', 'round', 'seen', 'resume', 'notYet', 'id', 'late'] },
    // 設計の相談は、読む・書きかけを写す・答えを送るだけ（#6297）。頼む・やめる・戻す・順番・ホストの操作は、Mac の前で行う
    'GET /design/page': { kind: 'page', query: ['issue', 'run', 'phone'] },
    'POST /design/draft': { kind: 'result', data: ['issue', 'run', 'patch', 'ages'], reply: ['form', 'late'] },
    'POST /design/answer': { kind: 'result', data: ['issue', 'run', 'seen', 'hosts', 'key'], reply: ['form'] },
    // 新しいアイデアを話す（#6298）。全部の話・画像・ホストに渡したこと・定期タスクの作成・消すことは通さない。公開してよいかは、Mac と同じくモニターが決める
    'GET /talks/one': { kind: 'result', query: ['id'], reply: ['talk'] },
    'POST /talks': { kind: 'result', data: ['text', 'key'], reply: ['talk'] },
    'POST /talks/answer': { kind: 'result', data: ['id', 'rev', 'text', 'key'], reply: ['talk'] },
    'POST /talks/draft': { kind: 'result', data: ['id', 'fields', 'ages'], reply: ['talk'] },
    'POST /talks/choose': { kind: 'result', data: ['id', 'rev', 'n'], reply: ['talk'] },
    'POST /talks/pick': { kind: 'result', data: ['id', 'rev', 'to'], reply: ['talk'] },
    'POST /talks/unknown': { kind: 'result', data: ['id', 'rev', 'field'], reply: ['talk'] },
    'POST /talks/mark': { kind: 'result', data: ['id', 'rev', 'words', 'to'], reply: ['talk'] },
    'POST /talks/split': { kind: 'result', data: ['id', 'rev'], reply: ['talk'] },
    'POST /talks/first': { kind: 'result', data: ['id', 'rev', 'on'], reply: ['talk'] },
    'POST /talks/propose': { kind: 'result', data: ['id', 'rev'], reply: ['talk'] },
    'POST /talks/again': { kind: 'result', data: ['id', 'rev'], reply: ['talk'] },
    'POST /talks/close': { kind: 'result', data: ['id', 'rev'], reply: ['talk'] },
    'POST /talks/stop': { kind: 'result', data: ['id', 'rev'], reply: ['talk'] },
    'POST /talks/make': { kind: 'result', data: ['id', 'rev', 'title', 'text'], reply: ['talk', 'warn'] },
    'POST /talks/add': { kind: 'result', data: ['id', 'rev', 'issue', 'text'], reply: ['talk', 'warn'] },
});

const only = (v, keys) => Object.keys(v).every((k) => keys.includes(k));

/**
 * iPhone から来た頼みを、モニターへの要求にする。一覧と 1 つでも合わなければ断る。
 * @param {{door: string, query?: object, data?: object}} ask
 * @returns {{ok: false}|{ok: true, door: string, method: string, path: string, data: (object|undefined), notHost: boolean}}
 */
function planDoor({ door, query, data }) {
    const no = { ok: false };
    if (typeof door !== 'string' || !Object.hasOwn(DOORS, door)) return no;
    const d = DOORS[door];
    const [method, to] = door.split(' ');
    if (d.data ? !isMap(data) || !only(data, d.data) : data !== undefined) return no;
    if (query !== undefined && (!isMap(query) || !only(query, d.query || []))) return no;
    const values = Object.entries(query || {});
    if (!values.every(([, v]) => typeof v === 'string' && v.length <= 200)) return no;
    const tail = values.length ? `?${new URLSearchParams(values)}` : '';
    return { ok: true, door, method, path: to + tail, data: d.data ? data : undefined, notHost: Boolean(d.notHost) };
}

/** この Issue の、いまの問いが、ホストの作業の頼みか（答えは Mac の前で書く）。質問の一覧が無ければ、頼みでないとは言えないので投げる */
function isHostAsk(board, issue) {
    if (!isMap(board) || !Array.isArray(board.monitorQuestions)) throw new Error('no questions');
    return rows(board.monitorQuestions, ['issue', 'assist']).some((q) => q.issue === Number(issue) && Boolean(q.assist) && q.assist.kind === 'host');
}

/**
 * モニターの返事を、iPhone に渡す形にする。ページと絵は文字の中に入れる（中継の名前の、動くページとして出さない）。
 * @param {string} door 口の名前
 * @param {{status: number, type: string, body: Buffer}} reply モニターの返事
 * @returns {{status: number, data: object}|null} 決めた形でなければ null
 */
function shapeReply(door, { status, type, body }) {
    const { kind } = DOORS[door];
    const mime = String(type || '').split(';')[0].trim().toLowerCase();
    if (kind === 'page' && mime === 'text/html') return { status, data: { html: body.toString('utf8') } };
    if (kind === 'picture' && status === 404) return { status, data: {} };
    if (kind === 'picture' && /^image\/(png|jpeg|webp)$/.test(mime)) return { status, data: { type: mime, base64: body.toString('base64') } };
    if ((kind !== 'board' && kind !== 'result') || mime !== 'application/json') return null;
    let json;
    try {
        json = JSON.parse(body.toString('utf8'));
    } catch {
        return null;
    }
    if (!isMap(json)) return null;
    if (kind === 'board') return status === 200 ? { status, data: boardForPhone(json) } : null;
    const data = pick(json, [...(status >= 500 ? RESULT.filter((k) => k !== 'error') : RESULT), ...(DOORS[door].reply || [])]);
    if (data.talk !== undefined) data.talk = isMap(data.talk) ? talkForPhone(data.talk) : null;
    return { status, data: isMap(data.form) ? { ...data, form: pick(data.form, DESIGN_FORM) } : data };
}

module.exports = { DOORS, planDoor, isHostAsk, shapeReply };
