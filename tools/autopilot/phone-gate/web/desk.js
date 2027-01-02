/*
 * iPhone のページの、人間の番: 一覧 → 質問に答える・画面を確かめる（#6127・J5・J6）。中継（ホスト用の clone）が出す。
 * 番の並びと数・行き先は /shared.js（phone-gate/turns.js と、モニターと同じ関数）が決める。ここは、描くことと送ることだけ。
 * モニターから来た文字は、textContent で入れる（HTML として読まない）。確認の画面は、鍵に触れない枠（/view-frame.html）の中で動かす。
 * 新しい画面（設計の相談・新しいアイデア）は、turns.js の行き先と GO、allow.js の口に足す。MIT License
 */
'use strict';
const READ_MS = 10000;
let lastBoard = null; // 確認の画面の窓（/shared.js）も読む
let deskOn = false;
let online = true; // 前に聞いたとき、つながったか
let deskScreen = 'list';
let asked = null; // 答えている質問（monitorQuestions の 1 件）
let sendingAnswer = false;
let reading = null;
let drawn = ''; // 前に描いた一覧。同じなら描き直さない（押している途中のボタンを消さない）
const written = new Map(); // 質問ごとの、選んだもの・書いた言葉（この画面を開いているあいだ）
const busyOps = new Set();

const make = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
};
const button = (cls, text, run) => {
    const b = make('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', run);
    return b;
};
const linkTo = (cls, text, url) => {
    const a = make('a', cls, text);
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
};
const findItem = (issue) => ((lastBoard && lastBoard.items) || []).find((x) => x && x.issue === issue) || null;
const turnsNow = () => {
    const d = new Date();
    const two = (n) => String(n).padStart(2, '0');
    return phoneTurns(lastBoard, { today: `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, now: d.getTime() });
};
const say = (title, connected = true) => {
    $('title').textContent = title;
    $('net').textContent = connected ? 'つながっています' : 'つながっていません';
};

/** モニターに 1 回聞く。つながらなければ state は off。use は phone-gate.md の「通す口」 */
async function askMonitor(door, more, use) {
    let out;
    try {
        const keys = await readKeys(false);
        out = keys ? await send('/api/monitor', { door, ...more, use }, keys) : { state: 'unknown' };
    } catch {
        out = { state: 'off' };
    }
    if (out.state === 'unknown') show('unknown'); // 忘れさせた・期限が切れた
    return out;
}

/** 板を読み直す。重ねて頼んだら、いま読んでいるものを待つ */
function refresh(use = 'auto') {
    if (!reading) reading = readBoard(use).finally(() => { reading = null; });
    return reading;
}
async function readBoard(use) {
    const out = await askMonitor('GET /board', {}, use);
    if (!deskOn) return false;
    const ok = out.state === 'ok';
    online = ok;
    if (ok) {
        lastBoard = out.data;
        syncReleaseView(lastBoard);
    }
    if (deskScreen === 'list') drawList(ok);
    return ok;
}

// ---- 番の一覧 ----
/** 行き先ごとの、行の右に出すもの */
const GO = {
    ask: (r) => button('main', r.label, () => openAsk(r.issue)),
    look: (r) => button('', r.label, () => openReleaseView(r.issue)),
    link: (r) => linkTo('btn', r.label, r.url),
    mac: (r) => make('span', 'on-mac', r.label),
};
function drawList(connected) {
    const note = deskReadNote(lastBoard, !connected);
    const { count, rows } = turnsNow();
    say(note && note.blind ? '人間の番' : `人間の番 ${count} 件`, connected);
    const now = JSON.stringify([note, rows]);
    if (now === drawn) return;
    drawn = now;
    const out = [];
    if (note) out.push(make('p', 'note warn', connected ? note.text : `Mac のモニターにつながりません。${note.blind ? '' : `見えているのは、${note.text.split('（')[0]}のものです。`}`));
    if (!connected) {
        const acts = make('div', 'actions');
        acts.append(button('', 'もう一度つなぐ', () => refresh('act')), linkTo('btn', 'GitHub で答える', $('github').href));
        out.push(acts);
    }
    if (!(note && note.blind)) {
        const list = make('section', 'pt');
        const head = make('h2');
        head.append(make('span', 'tag human', 'いま動けるもの'));
        list.append(head);
        for (const r of rows) {
            const row = make('div', 'turn');
            row.dataset.testid = 'phone-turn';
            if (r.issue != null) row.dataset.issue = r.issue;
            const words = make('div');
            words.append(make('strong', '', `${r.issue == null ? '' : `#${r.issue}　`}${r.title}`), make('small', r.clip ? 'clip' : '', r.sub));
            if (r.name) words.append(make('small', 'name', r.name));
            const acts = make('div', 'turn-acts');
            acts.append(GO[r.go](r));
            if (r.look) acts.append(button('', '見る', () => openReleaseView(r.issue)));
            row.append(words, acts);
            list.append(row);
        }
        if (!rows.length) list.append(make('p', 'sub', 'いま、人間がすることはありません。'));
        out.push(list);
    }
    const less = make('section', 'pt');
    less.append(make('h2', '', 'スマホでは出さないもの'), make('p', 'sub', '作業の割りこみ・停止・記録（ログ）・autopilot を止める操作。Mac の前で行います。'));
    out.push(less);
    $('desk').replaceChildren(...out);
}
function openList() {
    deskScreen = 'list';
    drawn = '';
    drawList(online);
    toTop();
    refresh('act');
}
function toTop() {
    window.scrollTo(0, 0);
    $('title').focus({ preventScroll: true });
}

// ---- 質問に答える ----
/** 選んだものと言葉。iPhone でさわるまでは、Mac で［メモだけ保存］したものを出す（出さずに送ると、Mac で書いた言葉が消える） */
const draftOf = (entry) => {
    const key = `${entry.issue}:${entry.round}`;
    if (!written.has(key) || !written.get(key).touched) {
        const draft = { picks: {}, notes: {}, touched: false };
        for (const a of entry.answers || []) {
            if (a.key) draft.picks[a.q] = a.key;
            if (a.note) draft.notes[a.q] = a.note;
        }
        written.set(key, draft);
    }
    return written.get(key);
};
const touch = (entry) => Object.assign(draftOf(entry), { touched: true });
const askTitle = (entry) => `#${entry.issue}　${entry.assist ? '手伝い' : '質問'}`;
function openAsk(issue) {
    asked = ((lastBoard && lastBoard.monitorQuestions) || []).find((q) => q.issue === issue && q.status !== 'answered') || null;
    if (!asked) { openList(); return; }
    deskScreen = 'ask';
    drawAsk();
    toTop();
}
/** 手伝いの頼みの、してほしいことと確かめ方 */
function assistHow(a) {
    const out = [];
    if (a && Array.isArray(a.steps) && a.steps.length) {
        const list = make('ol', 'steps');
        list.append(...a.steps.map((t) => make('li', '', t)));
        out.push(list);
    }
    if (a && a.verify) out.push(make('p', 'sub', `確かめ方: ${a.verify}`));
    return out;
}
function drawAsk() {
    const entry = asked;
    const draft = draftOf(entry);
    say(askTitle(entry));
    const card = make('section', 'pt');
    card.dataset.testid = 'phone-ask';
    const go = button('main', '答えて、先へ進める', () => sendAnswer(entry));
    const check = () => { go.disabled = sendingAnswer || !phoneAnswer(entry, draftOf(entry).picks, draftOf(entry).notes).ok; };
    for (const q of entry.questions) {
        card.append(make('h2', 'words', q.text));
        const earlier = q.evaluation && q.evaluation.earlier;
        if (earlier) card.append(make('p', 'sub', `前の決め: ${String(earlier).replace(/^前の決め *[:：] */, '')}`));
        const options = make('div', 'options');
        options.setAttribute('role', 'group');
        options.setAttribute('aria-label', q.text);
        for (const o of q.options || []) {
            const b = button('op', o.label + (q.recommended === o.key ? '（AI のおすすめ）' : ''), () => {
                touch(entry).picks[q.id] = o.key;
                for (const x of options.children) x.setAttribute('aria-pressed', String(x === b));
                check();
            });
            b.setAttribute('aria-pressed', String(draft.picks[q.id] === o.key));
            if (o.desc) b.append(make('small', '', o.desc));
            if (o.recheck && o.recheck.days) b.append(make('small', '', `選ぶと Icebox に置き、${o.recheck.days} 日後に AI が確かめ直します`));
            options.append(b);
        }
        if (options.children.length) card.append(...assistHow(entry.assist), options);
        const label = make('label', '', options.children.length ? 'ひとこと（任意）' : '答え');
        const t = make('textarea');
        t.maxLength = 2000; // 受け口の上限（phases.js の MAX_MONITOR_NOTE）
        t.value = draft.notes[q.id] || '';
        t.addEventListener('input', () => { touch(entry).notes[q.id] = t.value; check(); });
        label.append(t);
        card.append(label);
    }
    const why = make('p', 'note warn');
    why.id = 'ask-why';
    why.setAttribute('role', 'status');
    why.hidden = true;
    const acts = make('div', 'actions');
    acts.append(go, button('', 'あとで', openList));
    card.append(why, acts);
    const item = findItem(entry.issue) || {};
    const more = make('section', 'about');
    if (item.title) more.append(make('p', 'sub', shortTitle(item.title)));
    if (entry.reason) more.append(make('p', 'sub', entry.reason));
    if (safeHref(item.url) !== '#') more.append(linkTo('', 'Issue を GitHub で見る', item.url));
    $('desk').replaceChildren(card, more);
    check();
}
async function sendAnswer(entry) {
    const a = phoneAnswer(entry, draftOf(entry).picks, draftOf(entry).notes);
    if (sendingAnswer || !a.ok) return;
    sendingAnswer = true;
    const fields = [...$('desk').querySelectorAll('button, textarea')];
    for (const x of fields) x.disabled = true;
    const out = await askMonitor('POST /answer', { data: { issue: entry.issue, answers: a.answers, proceed: true } }, 'act');
    sendingAnswer = false;
    if (!deskOn || asked !== entry) return; // 送っているあいだに、忘れさせた・閉じた
    if (out.state === 'ok' && out.status === 200) {
        written.delete(`${entry.issue}:${entry.round}`);
        await drawDone(entry, out.data);
        return;
    }
    drawAsk(); // 書いた言葉は残る
    say(askTitle(entry), ['ok', 'host-only', 'not-allowed'].includes(out.state));
    const data = out.data || {};
    $('ask-why').textContent = out.state === 'host-only' ? 'ホストの作業の頼みです。Mac の前で答えてください。'
        : data.error === 'already answered' ? 'ほかで答えずみです。この答えは送っていません。'
            : out.state === 'ok' ? `送れませんでした。${data.message || data.error || ''}`
                : 'Mac のモニターにつながりません。届いたか分かりません。もう一度押しても、届くのは 1 回だけです。';
    $('ask-why').hidden = false;
}
async function drawDone(entry, data) {
    deskScreen = 'done';
    asked = null;
    say(`#${entry.issue}`);
    const ok = make('p', 'note ok', data.held || data.recheck ? `答えを受け取りました。${data.message || ''}` : '答えを受け取りました。AI が続きを始めます。');
    ok.setAttribute('role', 'status');
    const next = button('main wide', '番の一覧へ', openList);
    $('desk').replaceChildren(ok, next);
    toTop();
    if (!(await refresh('act')) || deskScreen !== 'done') return;
    const { count } = turnsNow();
    if (count) next.textContent = `次の番へ（あと ${count} 件）`;
}

// ---- 画面を確かめる: 窓の動き（書きかけ・答え・番）は、モニターと同じもの（/shared.js の RELEASE_VIEW_CORE） ----
let viewLoad = 0;
let viewPage = null; // 枠に渡すもの
async function loadReleaseView(issue, byHand = false) {
    const mine = ++viewLoad;
    viewPage = null;
    $('relviewframe').src = '/view-frame.html';
    const out = await askMonitor('GET /release-check/page', { query: { issue: String(issue) } }, byHand ? 'act' : 'auto');
    if (mine !== viewLoad) return;
    viewPage = out.state === 'ok' ? { type: 'phone:page', html: out.data.html }
        : { type: 'phone:notice', text: 'Mac のモニターにつながりません。［← 番の一覧に戻る］を押して、もう一度開いてください。' };
}
/** 枠からの頼み。絵は、いま開いている Issue のものだけを渡す */
async function frameMessage(ev) {
    const frame = $('relviewframe').contentWindow;
    if (relViewIssue == null || ev.source !== frame || !ev.data) return;
    if (ev.data.type === 'phone:frame' && viewPage) frame.postMessage(viewPage, '*');
    if (ev.data.type !== 'phone:shot' || typeof ev.data.src !== 'string') return;
    const { src } = ev.data;
    const mine = viewLoad;
    const query = Object.fromEntries(new URLSearchParams(src.slice(src.indexOf('?') + 1)));
    const out = query.issue === String(relViewIssue) ? await askMonitor('GET /release-check/shot', { query }, 'auto') : {};
    if (mine !== viewLoad) return;
    const pic = out.state === 'ok' && out.data.base64 ? out.data : null;
    frame.postMessage({ type: 'phone:shot', src, url: pic ? `data:${pic.type};base64,${pic.base64}` : '' }, '*');
}
const WRITES = { 'release-check/draft': 'POST /release-check/draft', 'release-check/review': 'POST /release-check/review' };
/** 窓が使う書きこみの部品。モニターの runOp と同じ呼び方（onOk・onErr だけを使う） */
async function runOp(o) {
    const key = `${o.op} ${o.issue}`;
    if (!WRITES[o.op] || busyOps.has(key)) return;
    busyOps.add(key);
    const out = await askMonitor(WRITES[o.op], { data: o.body }, 'act');
    busyOps.delete(key);
    const body = out.data || {};
    if (out.state === 'ok' && out.status < 400) { if (o.onOk) o.onOk(body); return; }
    const status = out.state === 'ok' ? out.status : out.state === 'not-allowed' ? 403 : 0;
    if (o.onErr) o.onErr({ status, body, message: body.message || body.error || 'スマホからは送れません。' });
}
// Approve とマージは、GitHub へのリンクだけを出す（J6）
const askMergeCheck = async (issue) => phoneMergeLink(findItem(issue));
const openMergePr = async (issue) => ({ result: await askMergeCheck(issue), blocked: false });
const noteMergeCheck = () => {};

// ---- 出入り（phone.js から呼ぶ） ----
/** 覚えてある iPhone だと分かった。答えている途中なら、その画面のまま */
function enterDesk() {
    const first = !deskOn;
    deskOn = true;
    $('front').hidden = true;
    $('desk').hidden = false;
    if (first) {
        say('人間の番');
        $('desk').replaceChildren(make('p', 'sub', '読んでいます…'));
    }
    if (deskScreen === 'ask') say(askTitle(asked));
    refresh('open');
}
/** 番を片づける。見えなくするだけでなく、ページにも残さない（書いた言葉は written に残る） */
function leaveDesk() {
    deskOn = false;
    closeReleaseView();
    lastBoard = null;
    viewPage = null;
    asked = null;
    deskScreen = 'list';
    drawn = '';
    online = true;
    $('desk').replaceChildren();
    $('desk').hidden = true;
    $('front').hidden = false;
}
/** 答えている途中・確かめている途中なら、つながらなくても画面を替えない */
function keepDesk() {
    if (!deskOn || (deskScreen !== 'ask' && relViewIssue == null)) return false;
    $('net').textContent = 'つながっていません';
    return true;
}
function startDesk() {
    $('relviewback').addEventListener('click', () => { closeReleaseView(); openList(); });
    window.addEventListener('message', releaseViewMessage);
    window.addEventListener('message', frameMessage);
    window.addEventListener('pagehide', () => { if (relViewIssue != null) { markReleaseClosed(relViewIssue); flushReleaseDraft(relViewIssue); } });
    // ほかのアプリへ移っただけなら「閉じた」にしない。離れた時間は、中の画面が知らせる（閉じたにすると、戻っても時間を数えなくなる）
    document.addEventListener('visibilitychange', () => { if (document.hidden && relViewIssue != null) flushReleaseDraft(relViewIssue); });
    setInterval(() => { if (deskOn && !document.hidden && (deskScreen === 'list' || relViewIssue != null)) refresh(); }, READ_MS);
}
