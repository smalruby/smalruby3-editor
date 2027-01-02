/*
 * iPhone のページの、設計の相談（#6297・EPIC #6007 の J5）。相談のページを、確認の画面と同じ窓・同じ鍵に触れない枠の中で開き、答えを送る。
 * 残し方・送り直しの決まりは、質問と確認の画面と同じ（keep.js・desk.js）。ページの中から受けるのは、決めた形の知らせ（/shared.js の
 * cleanDesignMessage）だけで、どの EPIC のどの回への答えかは、ここで決める。設計を頼む・やめる・戻す・ホストの操作は無い。MIT License
 */
'use strict';
const DRAFT_MS = 500; // 書いてから、Mac にも写すまで
let designOpen = null; // 開いている相談のページ {issue, run, rev: 枠に出ている書きかけの番号, hosts: 枠に出ている頼みの様子, ready: 枠の中が動き出した, redone: 届いたか分からない答えを［書き直す］で開いた}
const designSending = new Set();
const designRefused = new Map(); // 写すのを断られた書きかけ（同じものを送り続けない）
let designChain = Promise.resolve();
let designTimer = 0;

/** 答えられる相談のページ。無ければ null */
const designNow = (issue) => {
    const v = (findItem(issue) || {}).design;
    return v && v.page ? v : null;
};
const isSameRun = (issue, run) => Boolean(designNow(issue)) && designNow(issue).run === run;
const putDesign = (issue, k) => putLook(issue, k, 'design');
const tellDesign = (m) => $('relviewframe').contentWindow.postMessage(m, '*');
const isDesignHere = (issue) => Boolean(designOpen) && designOpen.issue === issue;
/** その EPIC の相談が、いま画面に出ているか（ページか、残した答え） */
const isDesignSeen = (issue) => isDesignHere(issue) || (deskScreen === 'look' && lookShown === issue && lookAs === 'design');
/** 書いた言葉。閉じた「違う」と、選んでいない「どれでもない」の言葉は、取り下げたもの */
const designWords = (s) => [...Object.values(s.rows || {}).filter((r) => r.bad), ...Object.values(s.choices || {}).filter((c) => c.choice === 'other')].map((x) => x.words).concat(s.free);
/** 書きかけの変更にある欄の番号 */
const fieldsOf = (p) => [...Object.keys(p.rows || {}), ...Object.keys(p.choices || {}), ...['free', 'next'].filter((x) => p[x] !== undefined)];

/**
 * 送れなかったわけは、いまの板で決める（前に見たページの回は from）。mine は、自分の答えが届いたあとの書き足し。
 * tried は、届いたか分からない答えを書き直したもので、自分の答えが届いていることもあるので「ほかで」と言わない
 * @param {string} [code] 板より先に分かった、受け口のわけ
 */
function designHow(issue, { from, mine, tried }, code) {
    const v = designNow(issue);
    if (v && v.run !== from) return 'moved';
    if (mine) return 'mine';
    const { design } = findItem(issue) || {};
    if (v ? code === 'sent' : design && design.turn !== 'done') return tried ? 'gone' : 'elsewhere';
    return v && !code ? 'again' : 'gone'; // again は、やめた設計を続きから頼み、同じページが出たもの
}
/** その回の書きかけ。got は自分の答えが届いた印、redone は届いたか分からない答えを書き直した印で、回が替わったら引きつがない */
const designDraft = (issue, run) => { const k = keepGet('design', issue) || {}; const same = k.round === run; return { ...k, got: same && k.got, redone: designOpen.redone || (same && k.redone) }; };

/** @param {number} [sent] 届いたか分からない答えを［書き直す］で開くときの、その答えの回 */
function openDesign(issue, sent) {
    const k = keepGet('design', issue);
    if (k && k.send) { drawLook(issue, 'design'); toTop(); return; }
    const v = designNow(issue);
    if (!v) { openList(); return; }
    if (k && k.patch && k.round !== v.run) { designOver(issue, undefined, true); return; }
    if (k && k.why) putDesign(issue, { ...k, why: '' });
    lookGone = null;
    designOpen = { issue, run: v.run, rev: 0, hosts: '', ready: false, redone: v.run === sent };
    loadDesign(true);
    $('relviewpage').hidden = true;
    $('relview').classList.add('open');
    $('relviewback').focus();
}
async function loadDesign(byHand = false) {
    const at = designOpen;
    at.ready = false;
    const out = await loadView('design', at.issue, byHand, 'GET /design/page', { issue: String(at.issue), run: String(at.run), phone: '1' });
    if (out && designOpen === at && out.state === 'ok' && out.status !== 200) refresh('auto'); // 板より先に、ページが新しくなった
}
function closeDesign() {
    if (!designOpen) return;
    const { issue } = designOpen;
    designOpen = null;
    if (deskOn) flushDesign(issue);
    $('relview').classList.remove('open');
    $('relviewframe').src = 'about:blank';
    tellView();
}

/** 枠の中からの知らせ */
function designMessage(ev) {
    if (!designOpen || ev.source !== $('relviewframe').contentWindow) return;
    const m = cleanDesignMessage(ev.data);
    if (!m) return;
    const { issue, run } = designOpen;
    if (m.type === 'design:ready') {
        designOpen.rev = m.rev;
        designOpen.ready = true;
        const k = keepGet('design', issue);
        if (k && k.patch) { // まだ写していない書きかけを、画面に戻す
            tellDesign({ type: 'monitor:pending', patch: k.patch });
            flushDesign(issue);
        }
        syncDesign();
    } else if (m.type === 'design:draft') {
        const k = designDraft(issue, run);
        const now = Date.now();
        lookWrote.set(`design ${issue}`, now);
        putDesign(issue, { ...k, round: run, patch: mergeDesignPatch(k.patch || {}, m.patch), wrote: { ...k.wrote, ...Object.fromEntries(fieldsOf(m.patch).map((id) => [id, now])) }, redone: k.redone || Boolean(k.send), send: null, ask: false, why: '' });
        tellView();
        clearTimeout(designTimer);
        designTimer = setTimeout(() => flushDesign(issue), DRAFT_MS);
    } else if (m.type === 'design:send') {
        const k = designDraft(issue, run);
        const sent = { seen: m.seen, hosts: m.hosts || [] };
        const again = Boolean(k.send) && JSON.stringify(k.send) === JSON.stringify(sent); // 同じ中身の送り直しは、同じ番号にする
        putDesign(issue, { ...k, round: run, send: sent, redone: k.redone || (Boolean(k.send) && !again), ask: false, why: '', id: again ? k.id : newId(), at: again ? k.at : lookWrote.get(`design ${issue}`) || Date.now() });
        deliverDesign(issue, 'act');
    }
}

/** 書きかけを Mac に写す。1 つずつ順に送る */
function flushDesign(issue, use = 'act') {
    clearTimeout(designTimer);
    designChain = designChain.then(() => saveDesign(issue, use)).catch(() => ({ lost: true }));
    return designChain;
}
/** @returns {Promise<{ok?: boolean, over?: boolean, lost?: boolean, message?: string}>} over は、ページが新しくなっていた */
async function saveDesign(issue, use) {
    const k = keepGet('design', issue);
    if (!deskOn) return { lost: true };
    if (!k || !k.patch) return { ok: true };
    const { round: run, patch, wrote = {} } = k;
    const ages = Object.fromEntries(fieldsOf(patch).map((id) => [id, Math.max(0, Date.now() - (wrote[id] || Date.now()))]));
    const out = await askMonitor('POST /design/draft', { data: { issue, run, patch, ages } }, use);
    if (!deskOn) return { lost: true };
    const data = out.data || {};
    const tell = (ok, message) => { if (isDesignHere(issue)) tellDesign({ type: 'monitor:saved', ok, message }); };
    if (out.state === 'ok' && out.status === 200 && !data.late) {
        const now = keepGet('design', issue);
        const left = now && now.patch ? fieldsOf(now.patch).filter((id) => (now.wrote || {})[id] !== wrote[id]) : []; // 送っているあいだに書いた欄
        const only = (m) => Object.fromEntries(Object.entries(m || {}).filter(([id]) => left.includes(id)));
        const rest = left.length ? { rows: only(now.patch.rows), choices: only(now.patch.choices), ...Object.fromEntries(['free', 'next'].filter((x) => left.includes(x)).map((x) => [x, now.patch[x]])) } : null;
        if (now) putDesign(issue, { ...now, patch: rest });
        if (isDesignHere(issue) && data.form && !rest) {
            const other = ['rows', 'choices'].some((x) => Object.keys(patch[x] || {}).some((id) => JSON.stringify(patch[x][id]) !== JSON.stringify((data.form[x] || {})[id])))
                || ['free', 'next'].some((x) => patch[x] !== undefined && patch[x] !== data.form[x]);
            // Mac で書いた新しいものが入っていれば見せる。無ければ、打っている途中の欄に触らない
            if (other || data.form.rev > designOpen.rev + 1) tellDesign({ type: 'monitor:form', form: data.form });
            designOpen.rev = data.form.rev;
        }
        tell(true);
        return { ok: true };
    }
    if (linked(out) && (out.status === 200 || out.status === 409)) return { over: true, code: data.code };
    if (!linked(out)) {
        tell(false, 'つながっていません。書いたものは、このスマホに残っています。');
        return { lost: true };
    }
    if (out.status < 500) designRefused.set(issue, JSON.stringify(patch));
    const message = data.message || data.error || '書きかけを保存できません。書いたものは、このスマホに残っています。';
    tell(false, message);
    return { message };
}

/** 答えを 1 回送る（中身は、もう残してある）。届いたと分かるまで、このスマホから消さない */
async function deliverDesign(issue, use) {
    if (designSending.has(issue)) return;
    designSending.add(issue);
    tellView();
    const say = (m) => { if (isDesignHere(issue)) tellDesign({ type: 'monitor:sent', ...m }); };
    const refuse = (k, message, form) => {
        const here = isDesignHere(issue);
        const { patch = null, wrote } = keepGet('design', issue) || k; // 送っているあいだに書いたものも残す
        putDesign(issue, { ...k, patch, wrote, send: null, ask: false, why: here ? '' : message });
        if (here && form) designOpen.rev = form.rev;
        say({ ok: false, message, form });
        if (here && form && patch) tellDesign({ type: 'monitor:pending', patch });
    };
    try {
        const saved = await flushDesign(issue, use);
        const k = keepGet('design', issue);
        if (!deskOn || !k || !k.send) { say({ ok: false, message: '' }); return; } // 送っているあいだに、書き直した・忘れさせた
        if (saved.over) { boardOld = true; designOver(issue, saved.code || 'moved'); refresh(); return; }
        if (saved.message) { refuse(k, `送りませんでした。${saved.message}`); return; }
        const out = saved.lost ? { state: 'off' } : await askMonitor('POST /design/answer', { data: { issue, run: k.round, ...k.send, key: k.id } }, use);
        if (!deskOn) return;
        if (!linked(out)) { say({ ok: false, message: 'まだ送れていません。答えは、このスマホに残っています。つながると、送ります。' }); return; }
        const data = out.data || {};
        if (out.state === 'ok' && out.status === 200) {
            boardOld = true;
            const seen = isDesignSeen(issue);
            const now = keepGet('design', issue);
            // 送る前に全部写してあるので、いま残っている patch は、送っているあいだに書いたもの。消さずに残し、次に板を読んだときに designOver が見せる
            if (now) {
                // 同じページで前に残した言葉のうち、いまの答えで送ったものは消す。残りは「ほかで」と言わない
                const again = now.words && now.from === k.round;
                const sent = again ? lookWords({ send: k.send }) : [];
                const words = (now.words || []).filter((w) => !sent.includes(w));
                putDesign(issue, { ...now, got: true, words: words.length ? words : null, ...(again ? { tried: true } : {}), ...(now.id === k.id ? { send: null, ask: false, why: '' } : {}) });
            }
            closeDesign();
            if (seen) drawDone(issue, {});
        } else if (['sent', 'moved'].includes(data.code) || !isSameRun(issue, k.round)) {
            boardOld = true;
            designOver(issue, data.code || 'moved');
            refresh();
        } else {
            if (data.code && isDesignHere(issue)) designOpen.redone = false; // 受け口が中身を見て断ったので、前の答えは届いていない
            refuse({ ...k, redone: k.redone && !data.code }, data.message || data.error || '送れませんでした。少し待ってから、もう一度送ってください。', data.form);
        }
    } finally {
        designSending.delete(issue);
        tellView();
    }
}

/** ほかで答えた・やめた・ページが新しくなった。前の答えは当てず、言葉だけを残して、そう出す（D17・D20） */
function designOver(issue, code, show = isDesignSeen(issue)) {
    const k = keepGet('design', issue) || {};
    const here = isDesignHere(issue);
    const from = here ? designOpen.run : k.round;
    const words = [...new Set([...(k.words || []), ...lookWords({ ...k, words: null })])];
    const tried = k.redone || (here && designOpen.redone);
    const rec = { issue, round: from, from, words, mine: k.got, tried, bare: Boolean(tried) && !k.patch && !k.send && !words.length };
    rec.over = designHow(issue, rec, code);
    putDesign(issue, { ...rec, words: words.length ? words : null });
    closeDesign();
    if (!show) return;
    lookGone = rec;
    drawLook(issue, 'design');
    toTop();
}

/** 板が変わったら、開いているページもそろえる。まだ写していない書きかけがあるあいだは、上書きしない */
function syncDesign() {
    if (!designOpen || designSending.has(designOpen.issue) || isBlind()) return;
    const { issue, run } = designOpen;
    if (!isSameRun(issue, run)) { designOver(issue); return; }
    if (!designOpen.ready) return;
    const v = designNow(issue);
    const hosts = JSON.stringify(v.hosts || []);
    if (hosts !== designOpen.hosts) {
        designOpen.hosts = hosts;
        tellDesign({ type: 'monitor:hosts', hosts: v.hosts || [] });
    }
    const k = keepGet('design', issue);
    if (v.form && v.form.rev > designOpen.rev && !(k && (k.patch || k.send))) {
        designOpen.rev = v.form.rev;
        tellDesign({ type: 'monitor:form', form: v.form });
    }
}
const isBlind = () => { const note = deskReadNote(lastBoard, false); return Boolean(note && note.blind); };

/** 残した言葉のわけを、いまの板に合わせる（AI があとから新しいページを出したときなど） */
function renewOvers() {
    const now = (k) => { const from = k.from || k.round; return { ...k, from, over: designHow(k.issue, { ...k, from }) }; };
    for (const k of keepAll('design')) if (k.words && now(k).over !== k.over) putDesign(k.issue, now(k));
    if (lookGone) lookGone = now(lookGone);
}
/** 板を読めたら、残した答えと書きかけを片づける */
async function settleDesigns() {
    if (isBlind()) return; // 板に何も無いだけなので、「ページが新しくなった」「もう待っていない」と言えない
    if (!boardOld) renewOvers();
    for (const { issue } of keepAll('design')) {
        const k = keepGet('design', issue);
        if (!deskOn || !online) return;
        if (!k || designSending.has(issue)) continue;
        const same = isSameRun(issue, k.round);
        // 写していない書きかけが残っているのに回が替わっていれば、答えは届いていない。写し終わっていれば、届いたかもしれないので、同じ番号で聞く
        if (!same && k.patch) designOver(issue);
        else if (k.send) {
            const byHand = pressed.delete(issue);
            const age = Date.now() - k.at;
            if (same && !byHand && (k.ask || age > ASK_AGAIN_MS || age < 0)) putDesign(issue, { ...k, ask: true });
            else await deliverDesign(issue, byHand ? 'act' : 'auto');
        } else if (k.patch && designRefused.get(issue) !== JSON.stringify(k.patch)) {
            const saved = await flushDesign(issue, 'auto');
            if (saved.over) { boardOld = true; designOver(issue, saved.code || 'moved'); }
        }
    }
}
