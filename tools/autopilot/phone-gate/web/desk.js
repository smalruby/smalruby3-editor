/*
 * iPhone のページの、人間の番: 一覧 → 質問に答える・画面を確かめる（#6127・J5・J6）。中継（ホスト用の clone）が出す。
 * 番の並びと数・行き先は /shared.js（phone-gate/turns.js と、モニターと同じ関数）が決める。ここは、描くことと送ることだけ。
 * モニターから来た文字は、textContent で入れる（HTML として読まない）。確認の画面は、鍵に触れない枠（/view-frame.html）の中で動かす。
 * 設計の相談は design.js、新しいアイデアは talk.js。新しい画面は、turns.js の行き先と GO、allow.js の口に足す。MIT License
 */
'use strict';
const READ_MS = 10000;
const SAVE_MS = 800; // 書いてから、Mac にも写すまで
const MAX_NOTE = 2000; // 受け口の上限（phases.js の MAX_MONITOR_NOTE）
let lastBoard = null; // 確認の画面の窓（/shared.js）も読む
let deskOn = false;
let online = true; // 前に聞いたとき、つながったか
let deskScreen = 'list';
let asked = null; // 答えている質問（monitorQuestions の 1 件）
const sending = new Set(); // 答えを送っている Issue
const saving = new Set(); // 書きかけを Mac に写している Issue
const refused = new Set(); // 写すのを断られた書きかけの番号（同じものを送り続けない）
const pressed = new Set(); // 人間が［送る］を押した Issue（10 分を超えても、もう聞かない・D23）
let saveTimer = 0;
let reading = null;
let boardOld = false; // 板を頼んだあとで答えが届いた（ほかで答えずみだと分かったときも）。いまの板は、その番をまだ数えている
let drawn = ''; // 前に描いた一覧。同じなら描き直さない（押している途中のボタンを消さない）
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
/** つながるのを待つボタン。終わるまで押せない形にし、待っていると分かる言葉にする */
const waitButton = (cls, text, doing, run) => {
    const b = button(cls, text, async () => {
        Object.assign(b, { disabled: true, textContent: doing });
        try {
            await run();
        } finally {
            Object.assign(b, { disabled: false, textContent: text });
        }
    });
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
const linked = (out) => ['ok', 'host-only', 'not-allowed'].includes(out.state);
/** 何時何分。きょうでなければ、日も付ける */
const clock = (ms) => {
    const d = new Date(ms);
    const day = d.toDateString() === new Date().toDateString() ? '' : `${d.getMonth() + 1}月${d.getDate()}日 `;
    return `${day}${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};

const seenAt = () => `見えているのは ${clock(lastBoard.updatedAt)} の様子です。`;

/** モニターに 1 回聞く。つながらなければ state は off。use は phone-gate.md の「通す口」 */
async function askMonitor(door, more, use) {
    let out;
    try {
        const keys = await readKeys(false);
        out = keys ? await send('/api/monitor', { door, ...more, use }, keys) : { state: 'unknown' };
    } catch {
        out = { state: 'off' };
    }
    if (out.state === 'unknown') { // 忘れさせた・期限が切れた
        if (out.wipe) wipeKept();
        show('unknown');
    } else if (deskOn && door !== 'GET /release-check/shot') { // 絵は、形がおかしいだけでも断られる
        online = linked(out);
        tellView();
    }
    return out;
}

/** 板を読み直す。重ねて頼んだら、いま読んでいるものを待つ。途中で答えが届いたら、読み終わるのは、届いたあとの板を読んでから */
function refresh(use = 'auto') {
    if (!reading) reading = readBoard(use).finally(() => { reading = null; });
    return reading;
}
async function readBoard(use) {
    let ok;
    do {
        boardOld = false;
        ok = await readOnce(use);
    } while (ok && deskOn && online && boardOld);
    return ok && !boardOld;
}
async function readOnce(use) {
    const out = await askMonitor('GET /board', {}, use);
    if (!deskOn) return false;
    const ok = out.state === 'ok';
    if (ok) {
        lastBoard = out.data;
        syncReleaseView(lastBoard);
    }
    if (deskScreen === 'list') drawList(ok);
    else if (deskScreen === 'talk') drawTalk();
    else if (!viewNow()) tellOffline();
    if (!ok) { pressed.clear(); mayReread(); return ok; }
    await settleAnswers();
    await settleDesigns();
    await settleLooks();
    await settleTalks();
    syncDesign();
    rereadView();
    if (deskOn && deskScreen === 'list' && !(online && boardOld)) drawList(online);
    return ok;
}

// ---- 番の一覧 ----
/** 行き先ごとの、行の右に出すもの */
const GO = {
    ask: (r) => button('main', r.label, () => openAsk(r.issue)),
    look: (r) => button('', r.label, () => openReleaseView(r.issue)),
    design: (r) => button('main', r.label, () => openDesign(r.issue)),
    talk: (r) => button(r.label === '答える' ? 'main' : '', r.label, () => openTalk(r.talk)),
    link: (r) => linkTo('btn', r.label, r.url),
    mac: (r) => make('span', 'on-mac', r.label),
};
/**
 * 一覧は、上・アイデアの欄・下の 3 つに分け、欄だけは作り直さない（書いている途中のフォーカスとキーボードを消さない）。
 * ほかの画面を描くと 3 つとも外れるので、戻ったときに置き直す
 */
const listTop = make('div', 'lay');
const listEnd = make('div', 'lay');
function layList(top, end) {
    listTop.replaceChildren(...top);
    listEnd.replaceChildren(...end);
    const box = ideaBox();
    if ($('desk').children[1] !== box) $('desk').replaceChildren(listTop, box, listEnd);
}
function drawList(connected) {
    const note = deskReadNote(lastBoard, !connected);
    const { count, rows } = turnsNow();
    say(note && note.blind ? '人間の番' : `人間の番 ${count} 件`, connected);
    const kept = keptRows();
    const now = JSON.stringify([note, rows, kept]);
    fillIdea();
    if (now === drawn) return;
    drawn = now;
    const out = [];
    if (note) out.push(make('p', 'note warn', connected ? note.text : `Mac につながりません。${note.blind ? '' : seenAt()}GitHub でなら、いま答えられます。`));
    if (!connected) {
        out.push(linkTo('btn wide', 'GitHub で答える', $('github').href), waitButton('wide', 'もう一度つなぐ', 'つないでいます…', () => refresh('act')));
    }
    if (kept.length) {
        const list = make('section', 'pt');
        list.dataset.testid = 'phone-kept';
        list.append(make('h2', '', `送っていない答え ${kept.length} 件`));
        for (const k of kept) {
            const row = make('div', 'turn');
            const words = make('div');
            words.append(make('strong', '', k.talk ? k.title : `#${k.issue}　${k.title}`), make('small', 'clip', k.words));
            row.append(words, button('', '見る', () => (k.talk ? openTalk(k.talk) : k.as ? openLook(k.issue, k.as) : openAsk(k.issue))));
            list.append(row);
        }
        out.push(list);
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
            if (r.talk && r.go === 'mac') acts.append(button('', '見る', () => openTalk(r.talk)));
            row.append(words, acts);
            list.append(row);
        }
        if (!rows.length) list.append(make('p', 'sub', 'いま、人間がすることはありません。'));
        out.push(list);
    }
    const less = make('section', 'pt');
    less.append(make('h2', '', 'スマホでは出さないもの'), make('p', 'sub', '作業の割りこみ・停止・記録（ログ）・autopilot を止める操作。Mac の前で行います。'));
    layList(out, [less]);
}
function openList() {
    if (asked) saveAnswers(asked.issue);
    asked = null;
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
/** 板の、その Issue の質問（答え待ちのもの） */
const openQuestion = (issue) => ((lastBoard && lastBoard.monitorQuestions) || []).find((q) => q.issue === issue && q.status !== 'answered') || null;
/** 選んだものと言葉。このスマホの書きかけに、Mac の新しいものを合わせる（D27） */
const draftOf = (entry) => {
    const d = keepGet('answer', entry.issue);
    return d && d.pending && d.round === entry.round ? d : adoptAnswers(d, entry, Date.now(), newId());
};
/** 選ぶ・書くたびに残し、少し待って Mac にも写す */
function writeDown(entry, q, change) {
    keepPut('answer', entry.issue, { ...writeAnswer(draftOf(entry), q, change, Date.now(), newId()), why: '' });
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveAnswers(entry.issue), SAVE_MS);
    $('ask-why').hidden = true; // 前に断られた訳は、書き直したら消す
    tellKept(entry);
}
const answerOf = (entry) => {
    const { items } = draftOf(entry);
    const at = (k) => Object.fromEntries(Object.entries(items).map(([q, x]) => [q, x[k]]));
    return phoneAnswer(entry, at('key'), at('note'));
};
const tooLong = (d) => Object.values(d.items).some((x) => String(x.note || '').trim().length > MAX_NOTE);
const askTitle = (entry) => `#${entry.issue}　${entry.assist ? '手伝い' : '質問'}`;
const stepOf = (d) => draftStep(d, lastBoard, { now: Date.now(), limitMs: ASK_AGAIN_MS, byHand: pressed.has(d.issue) });
/** 答えを待っていない質問の言い方 */
const endedHow = (d) => (draftStep({ ...d, items: { words: { note: '-' } } }, lastBoard, { now: 0, limitMs: 0 }) === 'gone' ? 'gone' : 'elsewhere');
const KEPT_TITLES = { confirm: '送ってよいですか', wait: 'まだ送れていません', elsewhere: 'ほかで答えずみです', gone: 'もう答えを待っていません', failed: '送れませんでした' };
/** 人間に見せる、残した答えの様子。ふつうの書きかけ（質問の画面を開けば出る）なら null */
function keptKind(d) {
    const step = stepOf(d);
    if (['confirm', 'elsewhere', 'gone'].includes(step)) return step;
    return d.pending ? 'wait' : d.why ? 'failed' : null;
}
const keptRows = () => keepAll('answer').map((d) => ({ issue: d.issue, title: KEPT_TITLES[keptKind(d)], words: d.why || draftWords(d).join(' / ') })).filter((k) => k.title)
    .concat(['look', 'design'].flatMap((as) => keepAll(as).map((k) => ({ issue: k.issue, as, title: lookTitle(k, as), words: k.why || lookWords(k).join(' / ') }))))
    .concat(keptTalks());

/** 書きかけを Mac のモニターにも写す。Mac のほうが新しければ、そちらを受け取る */
async function saveAnswers(issue, use = 'act') {
    clearTimeout(saveTimer);
    const d = keepGet('answer', issue);
    if (!deskOn || !d || d.pending || saving.has(issue) || refused.has(d.id) || !unsavedAnswers(d) || tooLong(d)) return;
    saving.add(issue);
    const out = await askMonitor('POST /answer', { data: answerBody(d, Date.now(), false) }, use);
    saving.delete(issue);
    if (!deskOn) return;
    const now = keepGet('answer', issue);
    if (out.state === 'ok' && out.status === 200) {
        if (now && !now.pending) keepPut('answer', issue, applySaved(now, d, out.data.answers));
    } else if (linked(out)) refused.add(d.id);
    if (!asked || asked.issue !== issue || deskScreen !== 'ask') return;
    fillAsk();
    tellOffline();
}

/** 答えを 1 回送る。届いたと分かるまで、このスマホから消さない */
async function deliver(issue, use) {
    const d = keepGet('answer', issue);
    sending.add(issue);
    const out = await askMonitor('POST /answer', { data: answerBody(d, Date.now(), true) }, use);
    sending.delete(issue);
    pressed.delete(issue);
    const data = out.data || {};
    const mine = (x) => Boolean(x) && x.id === d.id;
    if (out.state === 'ok' && out.status === 200) {
        if (mine(keepGet('answer', issue))) keepDrop('answer', issue);
        boardOld = true;
        return { done: true, data };
    }
    if (out.state === 'unknown') return {};
    if (!linked(out) || data.error === 'already proceeding') return { wait: true };
    if (['answered', 'new-round'].includes(data.code)) boardOld = true;
    const now = keepGet('answer', issue);
    if (mine(now)) {
        const why = data.code === 'draft-changed' ? 'ほかの画面で、答えが書き直されていました。まだ送っていません。いまの中身を確かめてから、もう一度押してください。'
            : out.state === 'host-only' ? 'ホストの作業の頼みです。Mac の前で答えてください。'
                : ['answered', 'new-round'].includes(data.code) ? '' : `送れませんでした。${data.message || data.error || ''}`;
        keepPut('answer', issue, { ...(data.answers ? applySaved(now, d, data.answers) : now), id: newId(), pending: false, why });
    }
    return { code: data.code };
}

/** 人間が［送る］を押した。もう始まっていた読み直しは、この答えを見終わっているかもしれないので、済んでから読み直す */
async function resend(issue) {
    if (reading) await reading;
    pressed.add(issue);
    mayReread();
    await refresh('act');
    pressed.delete(issue);
}
/** 書いた言葉を写すボタン。結果は note に出す */
const copyButton = (words, note) => button('main', '言葉を写す', async () => {
    try {
        await navigator.clipboard.writeText(words.join('\n'));
        note.textContent = '写しました。';
    } catch { note.textContent = '写せませんでした。下の言葉を長押しして、写してください。'; }
});

const resendButton = (text, issue) => waitButton('main', text, '送っています…', () => resend(issue));

/** 板を読めたら、残した答えを 1 つずつ片づける: 届いていれば消す・送り直す・聞く・言葉を残して選び直してもらう */
async function settleAnswers() {
    for (const { issue } of keepAll('answer')) {
        const d = keepGet('answer', issue);
        if (!deskOn || !online) return; // 途中で切れた。残りは、つながってから（画面は 1 件ごとに替えてある）
        if (!d || sending.has(issue)) continue;
        const here = () => Boolean(asked) && asked.issue === issue && ['ask', 'kept'].includes(deskScreen);
        const step = stepOf(d);
        if (step === 'delivered') {
            keepDrop('answer', issue);
            if (here()) drawDone(issue, {});
        } else if (step === 'drop') {
            const how = endedHow(d);
            keepDrop('answer', issue);
            if (here()) drawKept(issue, how);
        } else if (step === 'replaced') {
            keepPut('answer', issue, draftOf(openQuestion(issue)));
            if (here()) openAsk(issue);
        } else if (step === 'send') {
            const r = await deliver(issue, pressed.has(issue) ? 'act' : 'auto');
            if (!deskOn) return;
            if (!here()) continue;
            if (r.done) drawDone(issue, r.data);
            else if (r.wait) drawKept(issue, 'wait');
            else openAsk(issue);
        } else if (step !== 'keep') {
            if (here()) drawKept(issue, step);
        } else await saveAnswers(issue, 'auto');
    }
    if (!deskOn || deskScreen !== 'ask' || !asked || sending.has(asked.issue)) return;
    const entry = openQuestion(asked.issue);
    if (!entry) drawKept(asked.issue, endedHow({ issue: asked.issue, round: asked.round, id: '', items: {} }));
    else if (entry.round !== asked.round) openAsk(asked.issue, true);
    else { asked = entry; fillAsk(); }
}

function openAsk(issue, renewed = false) {
    const d = keepGet('answer', issue);
    const kind = d && keptKind(d);
    if (kind && kind !== 'failed') { drawKept(issue, kind); toTop(); return; }
    asked = openQuestion(issue);
    if (!asked) { openList(); return; }
    deskScreen = 'ask';
    drawAsk(renewed);
    toTop();
}

const answerLabel = (q, o) => o.label + (q.recommended === o.key ? '（AI のおすすめ）' : '');
/** 送っていない答え・ほかで答えずみの答え */
function drawKept(issue, kind) {
    const d = keepGet('answer', issue);
    asked = { ...(openQuestion(issue) || {}), issue, round: d ? d.round : asked && asked.round };
    deskScreen = 'kept';
    say(`#${issue}`, online);
    const q = ((lastBoard && lastBoard.monitorQuestions) || []).find((x) => x.issue === issue && d && x.round === d.round);
    const acts = make('div', 'actions');
    const words = d ? draftWords(d) : [];
    const card = make('section', 'pt');
    card.dataset.testid = 'phone-kept-one';
    const note = make('p', 'note warn', {
        wait: 'まだ送れていません。答えは、このスマホに残っています。',
        confirm: d ? `${clock(wroteAt(d))} に書いた答えが、まだ送れていません。送ってよいですか。` : '',
        elsewhere: `ほかで答えずみです。この答えは送っていません。${words.length ? '書いた言葉は、下に残しました。' : ''}`,
        gone: `もう答えを待っていません。この答えは送っていません。${words.length ? '書いた言葉は、下に残しました。' : ''}`,
    }[kind]);
    note.setAttribute('role', 'status');
    const rewrite = () => { keepPut('answer', issue, { ...d, pending: false }); openAsk(issue); };
    if (kind === 'wait') acts.append(resendButton('つなぎ直して送る', issue), linkTo('btn', 'GitHub で答える', $('github').href), button('', '書き直す', rewrite));
    else if (kind === 'confirm') acts.append(resendButton('送る', issue), button('', 'いいえ', rewrite));
    else if (words.length) {
        acts.append(copyButton(words, note), button('', '消す', () => { keepDrop('answer', issue); openList(); }));
    }
    if (words.length || kind === 'wait' || kind === 'confirm') {
        card.append(make('h2', '', kind === 'wait' || kind === 'confirm' ? '送っていない答え 1 件' : '送っていない言葉'));
        for (const [id, x] of Object.entries(d.items)) {
            const o = ((((q && q.questions) || []).find((y) => y.id === id) || {}).options || []).find((y) => y.key === x.key);
            if (o && q.status !== 'answered') card.append(make('p', 'picked', answerLabel((q.questions || []).find((y) => y.id === id), o)));
            if (String(x.note || '').trim()) card.append(make('p', 'words', x.note));
        }
    }
    card.append(acts);
    $('desk').replaceChildren(note, ...(acts.children.length ? [card] : []), ...(kind === 'confirm' ? [] : [button('wide', '番の一覧へ', openList)]));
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
/** 質問の画面の、つながり・残したことの知らせ */
function tellOffline() {
    $('net').textContent = online ? 'つながっています' : 'つながっていません';
    if (deskScreen !== 'ask') return;
    $('ask-off').textContent = offWords();
    $('ask-off').hidden = online;
}
const offWords = () => `つながっていません。書いた言葉は、このスマホに残っています。つながったら、送る前に確かめます。${lastBoard ? seenAt() : ''}`;
/** 窓に開いているもの: 確認の画面（look）か、設計の相談のページ（design）。無ければ null */
const viewNow = () => (relViewIssue != null ? { as: 'look', issue: relViewIssue } : designOpen ? { as: 'design', issue: designOpen.issue } : null);
/** 設計の相談は、GitHub では答えられない */
const onGitHub = (as) => (as === 'design' ? [] : [linkTo('btn', 'GitHub で答える', $('github').href)]);
const VIEW_NAMES = { look: '確認の画面', design: '相談のページ' };
/** 確認の画面の、つながりの知らせ。上の帯（#net）は確認の画面に隠れるので、別に出す。同じ Issue の同じ言葉なら描き直さない（押しているボタンを消さない） */
let viewOff = '';
function tellView() {
    const view = viewNow();
    const issue = view && view.issue;
    const bar = $('relviewoff');
    const kept = view && keepGet(view.as, issue);
    const unsent = Boolean(kept && kept.send);
    const left = unsent ? 'まだ送れていません。答えは、このスマホに残っています。' : '';
    const lost = issue != null && viewLost;
    // 中身を読めていないあいだは、枠（ブラウザの「つながらない」絵のこともある）を隠し、ここだけで伝える
    $('relviewframe').hidden = lost;
    const words = issue == null ? '' : !online ? (lost ? `Mac につながりません。つながると、この画面を出します。${left}` : `つながっていません。${lastBoard ? seenAt() : ''}${left}`)
        : !lost ? '' : viewRetry ? `${VIEW_NAMES[view.as]}を読み直します…` : `${VIEW_NAMES[view.as]}を読めませんでした。`;
    bar.hidden = !words;
    const now = words && `${issue} ${words}`; // ボタンは、いま開いている Issue に効く
    if (viewOff === now) return;
    viewOff = now;
    if (!words) { bar.replaceChildren(); return; }
    const note = make('p', '', words);
    note.setAttribute('role', 'status');
    const acts = make('div', 'actions');
    const again = (text, doing) => waitButton('', text, doing, () => { mayReread(); return refresh('act'); });
    acts.append(online ? again('もう一度読む', '読んでいます…') : unsent ? resendButton('つなぎ直して送る', issue) : again('もう一度つなぐ', 'つないでいます…'), ...onGitHub(view.as));
    bar.replaceChildren(note, acts);
}
function tellKept(entry) {
    const d = keepGet('answer', entry.issue);
    $('ask-kept').textContent = keepsSafely('answer', entry.issue) ? 'このスマホに残しました（送ると消えます）' : 'このスマホに残せません。閉じると消えます';
    $('ask-kept').hidden = !d || Object.values(d.items).every(emptyAnswer);
}
let fillAsk = () => {}; // いまの書きかけを、欄に出し直す（欄は作り直さない。打っている途中のフォーカスを外さない）
function drawAsk(renewed) {
    const entry = asked;
    // 板を読み直すと asked は新しくなる。数える・書く・送るときは、欄に出ているのと同じ、いまの中身を使う（Mac で答えた分が入る）
    const current = () => (asked && asked.issue === entry.issue && asked.round === entry.round ? asked : entry);
    const draft = draftOf(entry);
    const fields = [];
    say(askTitle(entry), online);
    const card = make('section', 'pt');
    card.dataset.testid = 'phone-ask';
    const top = (id, text, hidden) => {
        const p = make('p', 'note warn', text);
        p.id = id;
        p.setAttribute('role', 'status');
        p.hidden = hidden;
        return p;
    };
    const renew = draft.carried || renewed;
    const notes = [
        top('ask-off', offWords(), online),
        top('ask-new', `質問が新しくなりました。前の答えは送っていません。${draftWords(draft).length ? '書いた言葉は、下に残しました。' : ''}`, !renew),
    ];
    const go = button('main', '答えて、先へ進める', () => sendAnswer(current()));
    const rest = make('p', 'sub');
    rest.id = 'ask-left';
    rest.setAttribute('role', 'status');
    const check = () => {
        const long = tooLong(draftOf(current()));
        const { ok, left } = answerOf(current());
        go.disabled = sending.has(entry.issue) || long || !ok;
        $('ask-long').hidden = !long;
        const words = left ? `あと ${left} つの質問に答えると、送れます` : '';
        if (rest.textContent !== words) rest.textContent = words; // 同じ数を、打つたびに読み上げさせない
        rest.hidden = long || !left;
    };
    for (const q of entry.questions) {
        card.append(make('h2', 'words', q.text));
        const earlier = q.evaluation && q.evaluation.earlier;
        if (earlier) card.append(make('p', 'sub', `前の決め: ${String(earlier).replace(/^前の決め *[:：] */, '')}`));
        const options = make('div', 'options');
        options.setAttribute('role', 'group');
        options.setAttribute('aria-label', q.text);
        for (const o of q.options || []) {
            const b = button('op', answerLabel(q, o), () => {
                writeDown(current(), q.id, { key: o.key });
                fillAsk();
            });
            fields.push((items) => b.setAttribute('aria-pressed', String(Boolean(items[q.id]) && items[q.id].key === o.key)));
            if (o.desc) b.append(make('small', '', o.desc));
            if (o.recheck && o.recheck.days) b.append(make('small', '', `選ぶと Icebox に置き、${o.recheck.days} 日後に AI が確かめ直します`));
            options.append(b);
        }
        if (options.children.length) card.append(...assistHow(entry.assist), options);
        const label = make('label', '', options.children.length ? 'ひとこと（任意）' : '答え');
        const t = make('textarea');
        t.maxLength = MAX_NOTE;
        fields.push((items) => {
            const words = (items[q.id] && items[q.id].note) || '';
            if (t.value !== words) t.value = words;
        });
        t.addEventListener('input', () => { writeDown(current(), q.id, { note: t.value }); check(); });
        label.append(t);
        card.append(label);
    }
    const kept = make('p', 'sub');
    kept.id = 'ask-kept';
    const why = top('ask-why', draft.why || '', !draft.why);
    const long = top('ask-long', `ひとことが長すぎます。${MAX_NOTE} 字までにすると、送れます。`, true);
    const acts = make('div', 'actions');
    acts.append(go, button('', 'あとで', openList));
    const wait = make('p', 'sub', '送っています…　Mac が GitHub に書き終わるまで、少しかかることがあります。');
    wait.id = 'ask-sending';
    wait.setAttribute('role', 'status');
    wait.hidden = true;
    card.append(kept, long, why, rest, acts, wait);
    const item = findItem(entry.issue) || {};
    const more = make('section', 'about');
    if (item.title) more.append(make('p', 'sub', shortTitle(item.title)));
    if (entry.reason) more.append(make('p', 'sub', entry.reason));
    if (safeHref(item.url) !== '#') more.append(linkTo('', 'Issue を GitHub で見る', item.url));
    $('desk').replaceChildren(...notes, card, more);
    fillAsk = () => {
        if (deskScreen !== 'ask' || !asked || asked.issue !== entry.issue || asked.round !== entry.round) return;
        const { items } = draftOf(asked);
        for (const put of fields) put(items);
        check();
        tellKept(entry);
    };
    fillAsk();
}
async function sendAnswer(entry) {
    const { issue } = entry;
    if (sending.has(issue) || !answerOf(entry).ok || tooLong(draftOf(entry))) return;
    keepPut('answer', issue, { ...draftOf(entry), pending: true, why: '' });
    for (const x of $('desk').querySelectorAll('button, textarea')) x.disabled = true;
    $('ask-sending').hidden = false;
    const r = await deliver(issue, 'act');
    if (!deskOn || !asked || asked.issue !== issue) return; // 送っているあいだに、忘れさせた・閉じた
    if (r.done) { await drawDone(issue, r.data); return; }
    if (r.wait) { drawKept(issue, 'wait'); return; }
    if (['answered', 'new-round'].includes(r.code)) await refresh('act');
    if (deskOn && deskScreen === 'ask' && asked && asked.issue === issue) openAsk(issue);
}
async function drawDone(issue, data) {
    deskScreen = 'done';
    asked = null;
    say(`#${issue}`);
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
let viewLost = false; // 開いている確認の画面の、中身か枠の入れ物を読めなかった
let viewShown = false; // 中身を枠に渡した
// 読めなかった中身を、つながったときに自分で読み直してよいか。1 回使うと、次に切れる・中身が出る・人間が押すまで読み直さない（頼みを増やし続けない）
let viewRetry = true;
const rereadShots = new Set(); // 同じ決まりで、もう読み直した絵。絵は時間をおいて欠けるので、1 枚ずつ数える
/** 切れた・人間が押した。次につながったら、また 1 回ずつ読み直してよい */
function mayReread() {
    viewRetry = true;
    rereadShots.clear();
}
const FRAME_MS = 8000; // 中身が届いてから、枠の入れ物を待つ長さ
async function loadReleaseView(issue, byHand = false) {
    const kept = keepGet('look', issue);
    if (kept && kept.patch && !relDrafts[issue]) relDrafts[issue] = kept.patch; // 中の画面が開くと、戻して保存する
    if (kept && kept.why && byHand) putLook(issue, { ...kept, why: '' });
    await loadView('look', issue, byHand, 'GET /release-check/page', { issue: String(issue) });
}
/** 中身を読んで、枠に渡す。@returns {Promise<object|null>} 中継の返事（閉じた・開き直したあとなら null） */
async function loadView(as, issue, byHand, door, query) {
    const mine = ++viewLoad;
    const here = () => { const v = viewNow(); return mine === viewLoad && Boolean(v) && v.as === as && v.issue === issue; };
    viewLost = false;
    viewShown = false;
    lostShots.clear();
    rereadShots.clear();
    if (byHand) viewRetry = true;
    tellView();
    viewPage = null;
    $('relview').setAttribute('aria-label', VIEW_NAMES[as]);
    $('relviewframe').title = VIEW_NAMES[as];
    $('relviewframe').src = '/view-frame.html';
    const out = await askMonitor(door, { query }, byHand ? 'act' : 'auto');
    if (!here()) return null;
    const lose = () => { viewLost = true; tellView(); };
    if (out.state !== 'ok' || (as === 'design' && out.status !== 200)) {
        viewPage = { type: 'phone:stop' };
        lose();
        return out;
    }
    viewPage = { type: 'phone:page', html: out.data.html };
    setTimeout(() => { if (here() && !viewShown) lose(); }, FRAME_MS);
    return out;
}
/** つながったら、読めていないものだけを読み直す。もう出ている中身は作り直さない（書いている途中の言葉とフォーカスを消さない） */
function rereadView() {
    const view = viewNow();
    if (!deskOn || !online || !view || !(viewLost || lostShots.size)) return;
    if (viewLost) {
        if (viewRetry) { viewRetry = false; if (view.as === 'design') loadDesign(); else loadReleaseView(view.issue); } else tellView();
        return;
    }
    for (const src of [...lostShots].filter((x) => !rereadShots.has(x))) {
        rereadShots.add(src);
        readShot(src);
    }
}
/**
 * 絵は 2 枚ずつ読む。画面が開くと 30 枚ほどを一度に頼むが、ブラウザは同じ相手に 6 本までしかつながない。ふさぐと、待つあいだの声かけ（phone.js の askWork）が
 * 順番待ちになり、電波が弱いだけなのに「返事が無い」とまちがえて、絵が欠ける
 */
const SHOTS_AT_ONCE = 2;
const shotQueue = [];
let shotsNow = 0;
const lostShots = new Set(); // つながらずに読めなかった絵
function nextShot() {
    if (shotsNow >= SHOTS_AT_ONCE || !shotQueue.length) return;
    shotsNow += 1;
    shotQueue.shift()().finally(() => { shotsNow -= 1; nextShot(); });
}
/** 枠からの頼み */
async function frameMessage(ev) {
    const frame = $('relviewframe').contentWindow;
    if (!viewNow() || ev.source !== frame || !ev.data) return;
    if (ev.data.type === 'phone:frame' && viewPage) {
        frame.postMessage(viewPage, '*');
        if (viewPage.type === 'phone:page') {
            viewShown = true;
            viewRetry = true;
            viewLost = false;
            tellView();
        }
    }
    if (relViewIssue != null && ev.data.type === 'phone:shot' && typeof ev.data.src === 'string') await readShot(ev.data.src);
}
/** 絵を読んで枠に渡す。いま開いている Issue のものだけ */
async function readShot(src) {
    lostShots.delete(src);
    const mine = viewLoad;
    const query = Object.fromEntries(new URLSearchParams(src.slice(src.indexOf('?') + 1)));
    const here = () => mine === viewLoad && relViewIssue != null; // 閉じた・開き直したあとは、残りを頼まない
    const out = await new Promise((ok) => {
        shotQueue.push(async () => ok(here() && query.issue === String(relViewIssue) ? await askMonitor('GET /release-check/shot', { query }, 'auto') : {}));
        nextShot();
    });
    if (!here()) return;
    if (out.state && !linked(out)) lostShots.add(src);
    const pic = out.state === 'ok' && out.data.base64 ? out.data : null;
    $('relviewframe').contentWindow.postMessage({ type: 'phone:shot', src, url: pic ? `data:${pic.type};base64,${pic.base64}` : '' }, '*');
}
const WRITES = { 'release-check/draft': 'POST /release-check/draft', 'release-check/review': 'POST /release-check/review' };
/** 窓が使う書きこみの部品。モニターの runOp と同じ呼び方（onOk・onErr だけを使う） */
async function runOp(o) {
    const key = `${o.op} ${o.issue}`;
    if (!WRITES[o.op] || busyOps.has(key)) return;
    busyOps.add(key);
    const out = await askMonitor(WRITES[o.op], { data: o.body }, autoLook === o.issue ? 'auto' : 'act');
    busyOps.delete(key);
    if (out.state === 'unknown') return; // 残してある分は keep.js にある。忘れさせたあとに、もう一度残さない
    const body = out.data || {};
    if (out.state === 'ok' && out.status < 400) { if (o.op === 'release-check/review') boardOld = true; if (o.onOk) o.onOk(body); return; }
    const status = out.state === 'ok' ? out.status : out.state === 'not-allowed' ? 403 : 0;
    if (o.onErr) o.onErr({ status, body, message: body.message || body.error || 'スマホからは送れません。' });
}

// ---- 確認の画面の書きかけと答えを、このスマホに残す（#6129）。窓（RELEASE_VIEW_CORE）が呼ぶ ----
// 設計の相談（design.js）も同じ形で残す（as が 'design'）。
// 1 件: {issue, round, patch: まだ写していない変更, send: 押したが届いたと分からない答え, id, at, ask: 送ってよいかを聞く, why: 断られた訳, words: ほかで答えずみで送らなかった言葉,
//   設計だけ: over: 送らなかったわけ（DESIGN_OVERS）, from: その言葉を書いたページの回, mine: その回の答えは自分が届けた, tried: 届いたか分からない答えを書き直した, bare: 書き直すと押しただけで、何も書いていない,
//   got・redone: いま書いている回の mine・tried}
let autoLook = null; // 自動で送り直している Issue
const lookWrote = new Map(); // 最後に選んだ・書いた時刻
const lookRefused = new Map(); // 写すのを断られた書きかけ（同じものを送り続けない）
const LOOK_TITLES = { confirm: '送ってよいですか', wait: 'まだ送れていません', elsewhere: 'ほかで答えずみです', failed: '送れませんでした', draft: '書きかけの確認があります' };
const DESIGN_OVERS = { moved: 'ページが新しくなりました', elsewhere: LOOK_TITLES.elsewhere, gone: KEPT_TITLES.gone, mine: '書き足した言葉は送っていません', again: '同じページが、また出ています' };
const lookTitle = (k, as) => { const kind = lookKind(k); return as !== 'design' ? LOOK_TITLES[kind] : kind === 'draft' ? '書きかけの相談があります' : kind === 'elsewhere' ? DESIGN_OVERS[k.over || 'elsewhere'] : LOOK_TITLES[kind]; };
const lookKind = (k) => (k.send ? (k.ask ? 'confirm' : 'wait') : k.words ? 'elsewhere' : k.why ? 'failed' : 'draft');
const lookWords = (k) => {
    if (k.words && !k.send) return k.words;
    const s = (k.send && k.send.seen) || k.patch || {};
    if (s.rows || s.choices || s.free !== undefined) return designWords(s).map((t) => String(t || '').trim()).filter(Boolean);
    return [...Object.values(s.results || {}), ...Object.values(s.decisions || {})].flatMap((x) => [x.alternative, x.note]).concat(s.comment, k.send && k.send.notYet ? k.send.notYet.reason : s.notYet)
        .map((t) => String(t || '').trim()).filter(Boolean);
};
function wipeKept() {
    keepWipe();
    relDrafts = {};
}
function putLook(issue, k, as = 'look') {
    if (k.patch || k.send || k.why || k.words) keepPut(as, issue, k);
    else keepDrop(as, issue);
}
/** 変更を残す・写せた分を消す。観点の題は、画面の中身なので残さない。written は、いま書いた変更（送る予定は取り消す） */
function keepRelease(issue, written) {
    if (!deskOn) return;
    const p = relDrafts[issue];
    const bare = (m) => Object.fromEntries(Object.entries(m || {}).map(([id, { title, ...x }]) => [id, x]));
    const patch = p && Object.keys(p.wrote || {}).length ? { round: p.round, results: bare(p.results), decisions: bare(p.decisions), wrote: p.wrote, ...(p.comment == null ? {} : { comment: p.comment }), ...(p.notYet == null ? {} : { notYet: p.notYet }) } : null;
    const k = keepGet('look', issue) || {};
    const wrote = written && ['results', 'decisions', 'comment', 'notYet'].some((x) => written[x] != null);
    if (wrote) lookWrote.set(issue, Date.now());
    putLook(issue, { ...k, ...(wrote ? { send: null, ask: false, why: '' } : {}), round: patch ? patch.round : k.round, patch });
}
/** 送る前に残す。同じ中身の送り直しは、同じ番号にする */
function releaseBody(issue, body) {
    if (body.resume) return body;
    const k = keepGet('look', issue) || {};
    const again = Boolean(k.send) && JSON.stringify(k.send) === JSON.stringify(body);
    const next = { ...k, round: body.round, send: body, id: again ? k.id : newId(), at: again ? k.at : lookWrote.get(issue) || Date.now(), why: '' };
    putLook(issue, next);
    const age = Date.now() - next.at;
    return { ...body, id: next.id, ...(autoLook === issue && (age > ASK_AGAIN_MS || age < 0) ? { late: true } : {}) };
}
/** 送った結果。届いたと分かるまで残す。@returns {string} 中の画面に出す文（無ければ、いつもの文） */
function releaseOutcome(issue, body, e) {
    const k = keepGet('look', issue);
    if (!deskOn || !k || !k.send || k.id !== body.id) return '';
    const code = e && e.body && e.body.code;
    if (e && !e.status) return 'まだ送れていません。答えは、このスマホに残っています。つながると、送ります。';
    if (code === 'in-flight') return '';
    if (code === 'late') putLook(issue, { ...k, ask: true });
    else if (code === 'already-answered' || (e && e.body && e.body.turn && e.body.turn.key === 'reading')) { // ほかで答えずみ（D17）
        const words = lookWords(k);
        putLook(issue, { ...k, send: null, ask: false, why: '', words: words.length ? words : null });
    }
    else putLook(issue, { ...k, send: null, ask: false, why: e ? e.message || '送れませんでした。' : '' });
    return '';
}
async function sendKeptLook(k) {
    if (k.patch && !relDrafts[k.issue]) relDrafts[k.issue] = k.patch;
    const { round, seen, notYet } = k.send;
    await (notYet ? sendNotYet(k.issue, { round, ...notYet }) : sendReleaseView(k.issue, { type: 'autopilot:send', round, seen }));
}
/** 閉じたあとに残っている書きかけを、Mac にも写す（f10）。開いている画面の分は、窓が写す */
async function mirrorLook({ issue, patch }) {
    if (!patch || relViewIssue === issue || lookRefused.get(issue) === JSON.stringify(patch)) return;
    relDrafts[issue] = relDrafts[issue] || patch;
    autoLook = issue;
    const ok = await flushReleaseDraft(issue);
    autoLook = null;
    if (!ok && !relSaveLost) lookRefused.set(issue, JSON.stringify((keepGet('look', issue) || {}).patch));
}
async function settleLooks() {
    for (const k of keepAll('look')) {
        if (!deskOn) return;
        if (!online) break; // 途中で切れた。残りは、つながってから
        if (relSending) continue;
        if (!k.send) { await mirrorLook(k); continue; }
        if ((lastBoard.deliveredAnswers || []).some((x) => x.issue === k.issue && x.ids.includes(k.id))) {
            putLook(k.issue, { ...k, send: null, ask: false });
            if (relViewIssue === k.issue) loadReleaseView(k.issue);
            continue;
        }
        const byHand = pressed.delete(k.issue);
        if (k.ask && !byHand) continue;
        autoLook = byHand ? null : k.issue;
        await sendKeptLook(k);
        autoLook = null;
    }
    if (deskOn && deskScreen === 'look') drawLook(lookShown, lookAs);
}
let lookShown = null;
let lookAs = 'look';
let lookGone = null; // 言葉が無いので残していない、送らなかったわけ（設計だけ）
function openLook(issue, as = 'look') {
    const k = keepGet(as, issue);
    if (!k || !(k.send || k.words)) { (as === 'design' ? openDesign : openReleaseView)(issue); return; }
    drawLook(issue, as);
    toTop();
}
function drawLook(issue, as = 'look') {
    const isDesign = as === 'design';
    const k = keepGet(as, issue) || (isDesign && lookGone && lookGone.issue === issue ? lookGone : null);
    if (!k || (!k.send && !k.why && !k.words)) { drawDone(issue, {}); return; }
    deskScreen = 'look';
    lookShown = issue;
    lookAs = as;
    say(`#${issue}`, online);
    const kind = lookKind(k);
    const words = lookWords(k);
    const how = k.bare && k.over !== 'again' ? `${DESIGN_OVERS[k.over]}。前に送った答えは、届いていることがあります。` : k.over === 'mine' ? '答えは届いています。あとから書き足した言葉は、送っていません。' : `${isDesign ? lookTitle({ words, over: k.over }, as) : LOOK_TITLES.elsewhere}。${k.mine ? '書き足した言葉' : 'この答え'}は送っていません。`;
    const over = `${how}${words.length ? '書いた言葉は、下に残しました。' : ''}`;
    const note = make('p', 'note warn', { confirm: `${clock(k.at)} に書いた答えが、まだ送れていません。送ってよいですか。`, wait: 'まだ送れていません。答えは、このスマホに残っています。', elsewhere: over, failed: k.why }[kind]);
    note.setAttribute('role', 'status');
    const open = () => (isDesign ? openDesign(issue, kind === 'wait' ? k.round : undefined) : openReleaseView(issue));
    const back = () => { putLook(issue, { ...k, send: null, ask: false }, as); open(); };
    const acts = make('div', 'actions');
    if (kind === 'confirm') acts.append(resendButton('送る', issue), button('', 'いいえ', back));
    else if (kind === 'elsewhere') {
        if (words.length) acts.append(copyButton(words, note), button('', '消す', () => { putLook(issue, { ...k, words: null, why: '' }, as); openList(); }));
        if (!isDesign) acts.append(button('', '画面を開く', open));
        else if (designNow(issue)) acts.append(button('', k.over === 'again' ? 'ページを開く' : '新しいページを開く', open));
    } else if (kind === 'wait') acts.append(resendButton('つなぎ直して送る', issue), ...onGitHub(as), button('', '書き直す', back));
    else acts.append(button('main', isDesign ? 'ページを開く' : '画面を開く', open));
    const card = make('section', 'pt');
    card.append(make('h2', '', isDesign ? '設計の相談の答え' : '画面の確かめの答え'), ...words.map((t) => make('p', 'sub words', t)), acts);
    $('desk').replaceChildren(note, ...(words.length || acts.children.length ? [card] : []), button('wide', '番の一覧へ', openList));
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
    if (deskScreen === 'ask') say(askTitle(asked), online);
    refresh('open');
}
/** 番を片づける。見えなくするだけでなく、ページにも残さない（書いた言葉は、このスマホに残る・keep.js） */
function leaveDesk() {
    deskOn = false;
    closeReleaseView();
    closeDesign();
    clearTimeout(saveTimer);
    pressed.clear();
    lastBoard = null;
    tellView();
    viewPage = null;
    asked = null;
    leaveTalks();
    deskScreen = 'list';
    drawn = '';
    online = true;
    $('desk').replaceChildren();
    $('desk').hidden = true;
    $('front').hidden = false;
}
/** もう見えている画面は、つながらなくても替えない（D30）。切れたまま開いたときは、何も見せない（D28） */
function keepDesk() {
    if (!deskOn || !lastBoard) return false;
    online = false;
    mayReread();
    tellView();
    if (deskScreen === 'list') drawList(false);
    else if (deskScreen === 'talk') drawTalk();
    else tellOffline();
    return true;
}
function startDesk() {
    $('relviewback').addEventListener('click', () => { closeReleaseView(); closeDesign(); openList(); });
    window.addEventListener('message', releaseViewMessage);
    window.addEventListener('message', designMessage);
    window.addEventListener('message', frameMessage);
    window.addEventListener('pagehide', () => { if (designOpen) flushDesign(designOpen.issue); if (relViewIssue != null) { markReleaseClosed(relViewIssue); flushReleaseDraft(relViewIssue); } });
    // ほかのアプリへ移っただけなら「閉じた」にしない。離れた時間は、中の画面が知らせる（閉じたにすると、戻っても時間を数えなくなる）
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && relViewIssue != null) flushReleaseDraft(relViewIssue);
        if (document.hidden && designOpen) flushDesign(designOpen.issue);
        if (document.hidden && deskOn && asked) saveAnswers(asked.issue);
        if (document.hidden && deskOn && talkOpen) flushTalk(talkOpen);
    });
    setInterval(() => { if (deskOn && !document.hidden) refresh(); }, READ_MS);
}
