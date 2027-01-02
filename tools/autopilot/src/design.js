'use strict';
/**
 * design.js — モニターから頼む EPIC の設計の段と番（#6126・EPIC #6012）の純粋関数。
 *
 * 段の移り方は {@link designStep} の 1 か所だけで決める（G7）。いまの段・いまの回に合わない結果は、何も変えずに捨てる（D31）。
 * 会話で進める設計の印（epic-turn.js・GitHub のコメント）とは別の記録で、互いに書きかえない。記録の I/O は design-io.js。
 * I/O・時計を持ち込まない。
 */
const { emptyForm, designLacks, mergeDesignPatch, newerPatch, sentForm, sameForm, formWords, carryForm } = require('./design-answer');
const { MAX_ROWS, MAX_TEXT, MAX_SAMPLE_HTML, str, isObject, textProblems, earlierOf, optionProblems, numberedRows, designResultErrors } = require('./design-check');
const { newVerify, isVerify, agreedOf, verifyWork, verifyRan, verifyAnswer, verifyNote } = require('./design-verify');
const { newHandoff, isHandoff, handoffHold, writeDue, handoffWork, handoffAnswer, handoffWrote, handoffNote, dayOf } = require('./design-handoff');
const { isBack, isHosts, openHosts, hostProblems, addHosts, hostPage, SUMMARY, issuedStep, hostBackStep, withdrawStep, seeHosts, hostsMoved, hostsView } = require('./design-host');
const { HOST_AFTER_STALLS, isWriting, lockedWhy, pageOfRun, wasOf, backStep, quitStep, closedStep, resumeStep, askAgain, isStale, isUnread, unreadStep, readableStep, dropUnread, isStuck, unreadNote, stallStep, historyView, continueAsk } = require('./design-back');
const { giveBasis, tookBasis, outdated, recheckDue, toRecheck, askPlan, waitText } = require('./design-ahead');

/** 設計の段。並びは進む順（docs/autopilot/state-machine.md の「設計の段と番」） */
const DESIGN_STAGES = Object.freeze([
    { key: 'story', label: 'ストーリー' },
    { key: 'criteria', label: '見本と基準' },
    { key: 'verify', label: '検証' },
    { key: 'handoff', label: 'autopilot に渡す' },
]);
const STAGE_KEYS = DESIGN_STAGES.map((s) => s.key);
const TURNS = ['ai', 'human', 'done'];
const WHO = { ai: 'AI の番', human: '人間の番', done: '渡した' };
/** 案を作っているあいだの文（合意した絵と同じ言葉） */
const WORKING = {
    story: 'AI が、前の決めを探して、ストーリーの案を作っています。',
    criteria: 'AI が、動く見本と受け入れ基準を作っています。',
};

/** 案が届かない・差し戻しがこの回数続いたら、人間の番に出して止まる */
const DESIGN_MAX_TRIES = 3;
/** 段ごとに、案に入れてよい欄。ほかの段の中身が混ざった案は差し戻す（G7）。検証（verify）は案を作らず、design-verify.js の区切りで進む */
const DRAFT_KEYS = {
    story: ['stage', 'summary', 'items', 'questions', 'hosts'],
    criteria: ['stage', 'summary', 'items', 'questions', 'decided', 'samples', 'noSample', 'hosts'],
};
/** 受け入れ基準の 1 行に要る欄（.claude/skills/epic-design の 3 の表） */
const CRITERIA_FIELDS = ['now', 'gone', 'check'];
/** ホストへの頼みだけを返したか（D23）。作業の途中でホストの手が要るとき */
const HOST_ONLY_KEYS = ['stage', 'summary', 'hosts'];
const isHostOnly = (draft) => Array.isArray(draft.hosts) && draft.hosts.length > 0 && Object.keys(draft).every((k) => HOST_ONLY_KEYS.includes(k));
/** 見本の数 */
const MAX_SAMPLES = 5;
/**
 * 基準と、AI が決めたことの番号。検証の場面が `S1`（ストーリー）・`A1`（基準）・`D1`（決め）で指すので、`epic-verify` が読める形にする。
 * 基準に S・T・H・Q・C・O を使うと、ストーリー・選んだ答え・質問・変わる所・決まらない場面の番号と見分けが付かない。
 */
const CRITERIA_ID_RE = /^[ABD-GI-NPRU-Z]\d/;
const DECIDED_ID_RE = /^[a-zDE]\d/;

/**
 * AI の案を、人間に見せてよいか。前の決めの無い項目・質問は、見せる前に AI へ差し戻す（D12）。
 * @param {*} draft { stage, summary, items:[{id, text, earlier}], questions:[{id, text, earlier, options, recommend}] }
 * @param {string} stage いまの段
 * @param {object[]} [hosts] もう記録にある、ホストへの頼み
 * @returns {string[]} 直すこと。空なら見せてよい
 */
function designDraftProblems(draft, stage, hosts) {
    if (!isObject(draft)) return ['案（draft）が無い'];
    const allowed = DRAFT_KEYS[stage];
    if (!allowed || draft.stage !== stage) return [`案の段（stage）が、いまの段（${stage}）と違う`];
    const out = [];
    const extra = Object.keys(draft).filter((k) => !allowed.includes(k));
    if (extra.length) out.push(`この段の案に入れられない欄がある: ${extra.join('・').slice(0, 200)}`);
    out.push(...textProblems('summary', draft.summary), ...hostProblems(draft.hosts, hosts));
    if (isHostOnly(draft)) return out;
    const items = draft.items;
    const questions = draft.questions === undefined ? [] : draft.questions;
    if (!Array.isArray(items) || !items.length || items.length > MAX_ROWS) return [...out, `items は 1〜${MAX_ROWS} 個にする`];
    if (!Array.isArray(questions) || questions.length > MAX_ROWS) return [...out, `questions は ${MAX_ROWS} 個までの並びにする`];
    const decided = draft.decided === undefined ? [] : draft.decided;
    const samples = draft.samples === undefined ? [] : draft.samples;
    if (!Array.isArray(decided) || decided.length > MAX_ROWS) return [...out, `decided は ${MAX_ROWS} 個までの並びにする`];
    if (!Array.isArray(samples) || samples.length > MAX_SAMPLES) return [...out, `samples は ${MAX_SAMPLES} 個までの並びにする`];
    if (stage === 'criteria' && !samples.length && !str(draft.noSample)) out.push('見本（samples）が無い。画面が変わらない EPIC なら、noSample に理由を書く');
    for (const row of numberedRows([...items, ...questions, ...decided, ...samples], out)) {
        out.push(...textProblems(`${row.id}: text`, row.text));
        if (samples.includes(row)) { if (!str(row.html)) out.push(`${row.id}: html が無い`); continue; }
        out.push(...earlierOf(row));
        if (stage === 'story' && items.includes(row) && !/^T\d/.test(row.id)) out.push(`${row.id}: ストーリーの番号は T1 の形にする（ほかの文字は、見本・基準の番号と重なる）`);
        if (stage === 'criteria' && items.includes(row)) {
            for (const k of CRITERIA_FIELDS) out.push(...textProblems(`${row.id}: ${k}`, row[k]));
            if (!CRITERIA_ID_RE.test(row.id)) out.push(`${row.id}: 基準の番号は、A1・G1 のような大文字にする（S・T・H・Q・C・O は、ほかの番号に使う）`);
        }
        if (decided.includes(row) && !DECIDED_ID_RE.test(row.id)) out.push(`${row.id}: AI が決めたことの番号は D1 か E1 の形にする`);
        if (questions.includes(row)) out.push(...optionProblems(row.id, row));
    }
    const size = samples.reduce((n, x) => n + (isObject(x) ? str(x.html).length : 0), 0);
    if (size > MAX_SAMPLE_HTML) out.push(`見本の HTML が大きすぎる（合わせて ${MAX_SAMPLE_HTML} 字まで。いま ${size} 字）`);
    return out;
}

/** 続けて失敗した回を数え、次の回へ進めるか、人間の番に出して止める（内部用） */
function retryOrStop(rec, { at, problems, final }) {
    const tries = rec.tries + 1;
    const base = { ...rec, tries, problems, draft: null, startedAt: null, aiAt: at };
    if (!final && tries < DESIGN_MAX_TRIES) return { ...base, turn: 'ai', run: rec.run + 1 };
    return { ...base, turn: 'human', stalls: (rec.stalls || 0) + (rec.stalledAt ? 0 : 1), stalledAt: null, stopped: { at, reason: problems.join('。').slice(0, MAX_TEXT) } };
}

/** いま答えてよいページか。案だけを頼んだもの（ahead）は、［設計を頼む］を押すまで答えられない（内部用） */
const isAnswerable = (rec, run) => rec.turn === 'human' && !rec.ahead && Boolean(rec.draft) && run === rec.run;

/** いま動いている AI からのものか。違えば捨てる理由（D31） */
function notMine(rec, ev) {
    if (rec.turn !== 'ai' || !rec.startedAt) return 'AI の番ではない';
    return ev.run === rec.run ? null : `前の回（${ev.run}）の結果。いまは ${rec.run}`;
}

/** ページを人間に出す。送る前に残っていた言葉は、出し直したページに移す（D21・D36） */
function showPage(rec, draft, at) {
    const form = rec.form ? carryForm(rec.form, pageOfRun(rec, rec.form.run), draft, rec.run) : null;
    const { seed, ...rest } = rec;
    // 直している途中でホストに頼んだだけなら、直す元の案を残す
    return { ...rest, ...(seed && draft.kind === 'host' ? { seed } : {}), turn: 'human', draft, form, redo: false, problems: [], tries: 0, stalls: 0, stalledAt: null, startedAt: null, aiAt: at };
}

/** 次の区切りへ進める（検証） */
const nextStep = (rec, at, problems = []) => ({ ...rec, run: rec.run + 1, tries: 0, stalls: 0, stalledAt: null, problems, startedAt: null, aiAt: at });

/**
 * 渡す段で AI の番になっても、ホストの結果がそろうまでは始められない。だれの番でもないまま止まらないよう、頼みだけのページを人間の番に出す（D22・D46）。
 * 合格したとき・答えたとき・頼み直したときのどれでも起きるので、移ったあとの 1 か所で見る
 */
function holdForHosts(rec, at) {
    if (!rec || rec.rest || rec.stage !== 'handoff' || rec.turn !== 'ai' || rec.startedAt || !openHosts(rec).length || !handoffHold(rec)) return rec;
    return showPage(rec, hostPage('handoff', SUMMARY.handoff), at);
}

/** ［ホストで続ける］を出すか（D19）。続けて止まり、いまも止まっているとき */
function canHost(rec, o) {
    const stale = isStale(rec, o.now, o.staleMs);
    return !rec.rest && !lockedWhy(rec) && (stale || Boolean(rec.stopped)) && (rec.stalls || 0) + (stale && !rec.stalledAt ? 1 : 0) >= HOST_AFTER_STALLS;
}

/** 起きることごとの移り方。戻す・やめる・閉じた・止まったの中身は design-back.js */
const STEPS = {
    // firstRun は、はじめの回の番号。閉じて頼み直した設計の回が前の設計の回と重なると、開いたままの前のページから、見ていない案に答えられてしまう
    // 渡したあとに頼めるのは、合意の行が消えたときだけ（行は design-io.js が見る）。新しい設計として始める
    ask(was, ev) {
        const rec = was && was.turn === 'done' ? null : was;
        // 相談は 1 つずつ。ほかの相談中は、ストーリーの案まで（ahead・D15）
        const plan = askPlan(rec, ev);
        if (plan.why) return { why: plan.why, code: plan.code };
        const mark = plan.ahead ? { ahead: true } : {};
        if (rec) {
            const { ahead, ...r } = rec;
            void ahead;
            // 数える前に頼み直されたものも、止まった 1 回に数える。GitHub を読めなかっただけなら数えない（#6216）
            const next = plan.open ? { ...r, askedAt: ev.at } : r.rest ? resumeStep(r, ev).rec
                : askAgain({ ...r, stalls: (r.stalls || 0) + (!r.stopped && !r.stalledAt && !r.unread ? 1 : 0) }, ev.at);
            // 人間がまだ見ていない案が古くなっていれば、直してから出す（D17）
            if (rec.ahead && !plan.ahead && next.turn === 'human' && next.draft && outdated(next, ev.recs)) return { rec: toRecheck(next, next.draft, ev.at) };
            return { rec: { ...next, ...mark } };
        }
        return { rec: { ...mark, epic: ev.epic, title: ev.title || '', stage: 'story', turn: 'ai', run: ev.firstRun || 1, tries: 0, askedAt: ev.at, startedAt: null, aiAt: null,
            draft: null, problems: [], answers: [], form: null, stopped: null } };
    },
    start(rec, ev) {
        if (rec.rest) return { why: 'この設計はやめてあります' };
        if (rec.stage === 'handoff' && handoffHold(rec)) return { why: 'ホストの結果を待っています' };
        if (rec.stage === 'handoff' && rec.handoff && rec.handoff.step === 'write') return !rec.startedAt && writeDue(rec, ev.at) ? { rec: { ...rec, startedAt: ev.at, stalledAt: null, aiAt: ev.at } } : { why: 'いまは書く番ではない' };
        // 前の回の止まりは、もう数えてある。この回の止まりは別に数える
        // この案を作る AI に渡す、ほかの設計の決まったこと（D17）
        const basis = rec.stage === 'story' ? giveBasis(rec, ev.recs) : {};
        return rec.turn === 'ai' && !rec.startedAt ? { rec: { ...rec, ...basis, startedAt: ev.at, stalledAt: null, aiAt: ev.at } } : { why: 'AI の番ではないか、もう動いています' };
    },
    result(rec, ev) {
        const why = notMine(rec, ev);
        if (why) return { why };
        if (ev.stage !== rec.stage || !DRAFT_KEYS[rec.stage]) return { why: `いまの段（${rec.stage}）の結果ではない` };
        const problems = designDraftProblems(ev.draft, rec.stage, rec.hosts);
        if (problems.length) return { rec: retryOrStop(rec, { at: ev.at, problems }) };
        const { hosts, ...draft } = ev.draft;
        // 頼みだけなら、案はまだ無い。ほかの相談で決まったことは、次に案を作る回に渡す
        if (isHostOnly(ev.draft)) return { rec: showPage(addHosts(rec, hosts, ev.at), hostPage(rec.stage, draft.summary), ev.at) };
        // 作っているあいだに、ほかの相談で決まったことがあれば、出す前に直す（D17）
        const made = addHosts(tookBasis(rec), hosts, ev.at);
        return { rec: outdated(made, ev.recs) ? toRecheck(made, draft, ev.at) : showPage(made, draft, ev.at) };
    },
    // 先の相談が終わった。できている案を、決まったことに合わせて直す（daemon・D17）
    recheck(rec, ev) { return recheckDue(rec, ev.recs) ? { rec: toRecheck(rec, rec.draft, ev.at) } : { why: '直す案が無い' }; },
    // 検証の 1 区切りの結果（worker）。流す区切り（run）の結果は、worker からは受け取らない（G7）
    work(rec, ev) {
        const why = notMine(rec, ev);
        if (why) return { why };
        if (rec.stage !== 'verify' || !rec.verify || ev.step === 'run' || ev.step !== rec.verify.step) return { why: 'いまの区切りの結果ではない' };
        const r = verifyWork(rec.verify, agreedOf(rec.answers), { ...ev, hosts: rec.hosts });
        if (r.problems) return { rec: retryOrStop(rec, { at: ev.at, problems: r.problems }) };
        const next = addHosts({ ...rec, verify: r.verify }, r.hosts, ev.at);
        return { rec: r.page ? showPage(next, r.page, ev.at) : nextStep(next, ev.at) };
    },
    // 流した結果（daemon が `epic-verify` を走らせたもの）。合格したら、聞かずに渡す段へ（G8）
    ran(rec, ev) {
        const why = notMine(rec, ev);
        if (why) return { why };
        if (rec.stage !== 'verify' || !rec.verify || rec.verify.step !== 'run') return { why: 'いまは、流す番ではない' };
        const r = verifyRan(rec.verify, ev.outcome);
        const next = { ...rec, verify: r.verify };
        if (r.passed) return { rec: { ...nextStep(next, ev.at), stage: 'handoff', handoff: newHandoff(), draft: null } };
        return { rec: r.page ? showPage(next, r.page, ev.at) : nextStep(next, ev.at, r.problems) };
    },
    // 渡す前の確かめの結果（worker・D5・D44）
    checked(rec, ev) {
        const why = notMine(rec, ev);
        if (why) return { why };
        if (rec.stage !== 'handoff' || !isHandoff(rec.handoff) || rec.handoff.step !== 'check') return { why: 'いまは、渡す前の確かめの番ではない' };
        const r = handoffWork(rec, ev);
        if (r.problems) return { rec: retryOrStop(rec, { at: ev.at, problems: r.problems }) };
        const next = { ...rec, stage: r.stage, handoff: r.handoff, ...(r.verify ? { verify: r.verify } : {}) };
        return { rec: r.page ? showPage(next, r.page, ev.at) : nextStep(next, ev.at) };
    },
    // 本文を書き始める印。届いたか分からないまま止まっても、次に読んだ合意の行を、自分の書きこみだと見分けるため
    sending(rec, ev) {
        return isWriting(rec) && ev.run === rec.run ? { rec: { ...rec, handoff: { ...rec.handoff, sent: true } } } : { why: 'いまは書く番ではない' };
    },
    // GitHub に書いた結果（daemon）。worker からは受け取らない（G7）
    wrote(rec, ev) {
        return isWriting(rec) && ev.run === rec.run ? { rec: { ...rec, ...handoffWrote(rec, ev) } } : { why: 'いまは書く番ではない' };
    },
    // 動いている印（D18）
    beat(rec, ev) {
        const why = notMine(rec, ev);
        return why ? { why } : { rec: { ...rec, aiAt: ev.at, ...(rec.stalledAt ? { stalledAt: null, stalls: Math.max(0, rec.stalls - 1) } : {}) } };
    },
    // 書きかけ（D20）。先に送られたあとに届いた言葉も捨てず、次のページに残す
    save(rec, ev) {
        if (rec.turn === 'done') return { why: 'もう autopilot に渡しました。答えは変えられません', code: 'moved' };
        if (isAnswerable(rec, ev.run)) {
            const form = rec.form || emptyForm(rec.run);
            const now = newerPatch(ev.patch, ev.ages || {}, rec.direct && rec.direct.run === rec.run ? rec.direct.at : {}, ev.at);
            return { rec: { ...rec, direct: { run: rec.run, at: now.direct }, form: { ...mergeDesignPatch(form, now.patch), run: rec.run, rev: form.rev + 1 } } };
        }
        const was = pageOfRun(rec, ev.run);
        // iPhone（ages がある）は、替わった回の言葉を自分で残して見せる。次のページにも入れると、前の答えを当てたことになる（#6297・#6007 の D20）
        if (!was || ev.run >= rec.run || ev.ages) return { why: 'このページは、もう使われていません', code: 'moved' };
        const words = mergeDesignPatch(emptyForm(ev.run), ev.patch);
        // いまのページがあれば、そこへ。まだ無ければ、書いたページの形のまま持っておく
        if (rec.turn === 'human' && rec.draft) return { late: true, rec: { ...rec, form: carryForm(words, was, rec.draft, rec.run, rec.form) } };
        const kept = rec.form && rec.form.run !== ev.run ? carryForm(rec.form, pageOfRun(rec, rec.form.run), was, ev.run) : rec.form || emptyForm(ev.run);
        return { late: true, rec: { ...rec, form: { ...mergeDesignPatch(kept, ev.patch), run: ev.run, rev: kept.rev + 1 } } };
    },
    // ［答えを送る］（G5）。key は押した 1 回の印。返事を受け取れずに送り直したものは、2 度数えない
    answer(rec, ev) {
        const sent = rec.answers.find((a) => a.run === ev.run);
        if (sent) return sent.key === ev.key ? { rec } : { code: 'sent', why: 'もう 1 つの画面から、先に答えが送られています。書き足すことは、次のページで書いてください' };
        if (rec.rest) return { code: 'moved', why: 'この設計はやめてあります。続きから頼んでから、答えてください' };
        if (!isAnswerable(rec, ev.run)) return { code: 'moved', why: 'いまは、このページの答えを受け取れません。ページが新しくなっています' };
        const page = rec.draft;
        const form = rec.form || emptyForm(rec.run);
        if (!sameForm(page, ev.seen, form)) return { code: 'changed', why: '別の画面で書きかえられていたので、送りませんでした。いまの書きかけを出しました。確かめてから、もう一度送ってください' };
        // 頼みだけのページは、結果を見るためのもの。見ていない結果があれば、送らずに見てもらう
        if (page.kind === 'host' && hostsMoved(rec, ev.hosts)) return { code: 'changed', why: 'ホストの結果が変わっていたので、送りませんでした。いまの結果を見てから、もう一度送ってください' };
        const lacks = designLacks(page, form, openHosts(rec));
        if (lacks.length) return { code: 'lacks', why: lacks.join('') };
        const said = sentForm(page, form);
        const { saw, hosts } = seeHosts(rec, ev.hosts);
        const answers = [...rec.answers, { stage: rec.stage, run: rec.run, at: ev.at, next: said.next, page, form: said, key: ev.key, was: wasOf(rec),
            ...(saw.length ? { hosts: saw.map(({ n, what, state }) => ({ n, what, state })) } : {}) }];
        const to = rec.stage === 'verify' ? verifyAnswer(rec.verify, page, said) : rec.stage === 'handoff' ? handoffAnswer(rec, page, said, saw.some(isBack)) : { stage: said.next === 'agree' && page.kind !== 'host' ? STAGE_KEYS[STAGE_KEYS.indexOf(rec.stage) + 1] : rec.stage };
        // 見本と基準に（もう一度）合意したら、検証ははじめから。前の検証で決めたことは、合意したページに入っている
        if (rec.stage === 'criteria' && to.stage === 'verify') to.verify = newVerify();
        return { rec: { ...rec, ...to, ...(rec.hosts ? { hosts } : {}), answers, turn: 'ai', run: rec.run + 1, tries: 0, problems: [], draft: null, form: null, redo: false, startedAt: null } };
    },
    fail(rec, ev) {
        if (rec.turn !== 'ai' || ev.run !== rec.run) return { why: '前の回の失敗' };
        return { rec: retryOrStop(rec, { at: ev.at, problems: [str(ev.reason) || '理由は分かりません'], final: ev.final === true }) };
    },
    // daemon を起動し直すと worker も止まる（shutdownTerminal）。失敗に数えず、同じ段を始め直す（D19）
    restart(rec, ev) {
        if (rec.rest) return { why: '休んでいる' };
        // 検証の AI が無かったころに、検証の段で止まった記録。続きを始められるようにする
        if (rec.stage === 'verify' && !rec.verify) return { rec: { ...rec, verify: newVerify(), turn: 'ai', run: rec.run + 1, startedAt: null, aiAt: ev.at } };
        // 渡す段を作る前に、合格して止まった記録も同じ
        if (rec.stage === 'handoff' && !rec.handoff && rec.turn !== 'done') return { rec: { ...rec, handoff: newHandoff(), turn: 'ai', run: rec.run + 1, tries: 0, stopped: null, startedAt: null, aiAt: ev.at } };
        if (isWriting(rec)) return { rec: { ...rec, startedAt: null } };
        return rec.turn === 'ai' && rec.startedAt ? { rec: { ...rec, run: rec.run + 1, startedAt: null, stalledAt: null, aiAt: ev.at } } : { why: '始め直すものが無い' };
    },
    // 人間の操作: 前の答えまで戻す（D13）・設計をやめる（G12）
    back: backStep,
    quit: quitStep,
    // 長く動いていないことを、1 回だけ数える（daemon の巡回・D19）
    stall: stallStep,
    // 始める前に、GitHub から EPIC を読めなかった・読めるようになったが AI の枠が無い（daemon・#6216）
    unread: unreadStep,
    readable: readableStep,
    // ホストへの頼み（design-host.js）: 指示書ができた・結果か断りが戻った・取り下げた
    hostIssued: issuedStep,
    hostBack: hostBackStep,
    hostWithdraw: withdrawStep,
    // ［ホストで続ける］（D45）。回を進めて、止まっている AI の結果を使わない。結果は同じページに戻る
    hostContinue(rec, ev) {
        if (!canHost(rec, { now: ev.at, staleMs: ev.staleMs })) return { why: 'いまは、ホストで続けるときではありません。AI が動き出したか、もう頼んであります', code: 'moved' };
        // 案だけを頼んだものも、ここからは人間が進める相談にする（ahead のままだと、手順のページを開けない）
        const { ahead, ...r } = rec;
        void ahead;
        const next = { ...r, run: rec.run + 1, stopped: null, startedAt: null, ...(rec.handoff ? { handoff: { ...rec.handoff, step: 'check', fails: 0, error: '', nextAt: null } } : {}) };
        const had = openHosts(rec).some((h) => h.kind === 'continue' && h.state === 'waiting');
        return { rec: showPage(had ? next : addHosts(next, [continueAsk(rec, DESIGN_STAGES)], ev.at), hostPage(rec.stage, SUMMARY.continue), ev.at) };
    },
    // EPIC が閉じられた（D28）・その知らせを人間が見た
    closed: closedStep,
    seen(rec) { return rec.rest && !rec.rest.seen ? { rec: { ...rec, rest: { ...rec.rest, seen: true } } } : { rec }; },
    // 会話の設計で合意の行が書かれた・渡したあとに閉じた。この設計は終わり
    close() { return { rec: null }; },
};

/**
 * 設計の状態の機械。起きたことを受け、次の記録を返す。受け取らないときは ok:false で、記録は元のまま。
 * @param {object|null} rec いまの記録
 * @param {object} ev { type, at, … }
 * @returns {{ok:boolean, rec:(object|null), why?:string, code?:string, late?:boolean}}
 */
function designStep(rec, ev) {
    const step = Object.prototype.hasOwnProperty.call(STEPS, ev.type) ? STEPS[ev.type] : null;
    if (!step || (!rec && ev.type !== 'ask')) return { ok: false, rec, why: step ? 'この EPIC の設計の記録が無い' : 'まだ受け取れない操作' };
    const r = step(rec, ev);
    return r.why ? { ok: false, rec, why: r.why, ...(r.code ? { code: r.code } : {}) } : { ok: true, rec: dropUnread(holdForHosts(r.rec, ev.at)), ...(r.late ? { late: true } : {}) };
}

/** 進めている設計か（渡したもの・やめたもの・閉じられたものは入れない） */
function designIsOpen(rec) { return Boolean(rec) && rec.turn !== 'done' && !rec.rest; }

/**
 * 次に AI を動かす設計。AI は 1 つずつなので、動いているものがあれば null。人間の答えを受けたものを先に、次に案を作るもの（人間が待っている
 * 相談 → 先に作っておく案）、人間を待たせていない検証はその合間に進める（D16・D32）。譲るのは区切りの境目だけで、動いている区切りは止めない（やり直しにしない）。
 * 書けなかったものは、次に書く時刻が来たら選ぶ（D40）。
 * @param {object[]} recs
 * @param {number} now
 * @returns {object|null}
 */
function designNext(recs, now) {
    if (recs.some((r) => designIsOpen(r) && r.startedAt)) return null;
    const writes = (r) => r.stage === 'handoff' && r.handoff && r.handoff.step === 'write';
    const ai = recs.filter((r) => designIsOpen(r) && (writes(r) ? writeDue(r, now) : r.turn === 'ai' && !(r.stage === 'handoff' && handoffHold(r))));
    const rank = (r) => (writes(r) ? 0 : r.stage === 'handoff' ? (r.handoff && r.handoff.reply ? 0 : 2) : r.stage === 'verify' ? (r.verify && r.verify.fresh ? 0 : 2) : r.ahead ? 1.5 : r.answers.length ? 0 : 1);
    return ai.sort((a, b) => rank(a) - rank(b) || a.askedAt - b.askedAt || a.epic - b.epic)[0] || null;
}

/**
 * 設計中なので、triage・discuss・decompose・「始める」から止める Issue（EPIC と、その下の全部）。
 * @param {object[]} items 板の item（issue・parent）
 * @param {object[]} recs
 * @returns {Object<number, number>} Issue の番号 → 設計中の EPIC の番号
 */
function designHolds(items, recs) {
    const open = new Set(recs.filter(designIsOpen).map((r) => r.epic));
    const byIssue = new Map((items || []).map((it) => [it.issue, it]));
    const out = {};
    for (const it of open.size ? items || [] : []) {
        let n = it.issue;
        for (let i = 0; n != null && i < 10; i++) {
            if (open.has(n)) { out[it.issue] = n; break; }
            const x = byIssue.get(n);
            n = x && x.parent ? x.parent.number : null;
        }
    }
    return out;
}

/**
 * ほかのセッションが設計中なら、だれが進めているか（D29）。頼む前に知らせるために使う。止まったかもしれない印も、知らせる。
 * @param {object} it 板の item（turn・epicWait）
 * @returns {{text:string}|null}
 */
function designOwner(it) {
    const turn = it && it.turn;
    const out = [];
    if (turn && ['designing', 'asking', 'reading'].includes(turn.state)) {
        out.push(`AI のセッションが、会話で設計を進めています${str(turn.note) ? `（${str(turn.note)}）` : ''}${turn.stale ? '。止まっているかもしれません' : ''}`);
    }
    if (str(it && it.epicWait)) out.push(`Project の「EPIC なに待ち」に「${str(it.epicWait)}」と書いてあります`);
    return out.length ? { text: out.join('。') } : null;
}

/**
 * 画面に出す形。だれの番か・4 つの段・いまの様子の文を、ここで決める（画面ごとに決めない）。
 * @param {object} rec
 * @param {{now:number, staleMs:number, paused?:boolean, hostOnly?:boolean, busy?:{epic:number, label:string}}} o busy は、いま AI が動いている設計。hostOnly はホストで続ける EPIC（頼んでも断るので、ボタンを出さない）
 * @returns {object}
 */
function designView(rec, o) {
    const stale = isStale(rec, o.now, o.staleMs);
    const stuck = isStuck(rec, o);
    const again = !o.hostOnly && (stuck || Boolean(rec.stopped));
    const stalls = (rec.stalls || 0) + (stale && !rec.stalledAt ? 1 : 0);
    const locked = lockedWhy(rec);
    const turn = stuck ? 'human' : rec.turn;
    const at = STAGE_KEYS.indexOf(rec.stage);
    const label = DESIGN_STAGES[at].label;
    const last = rec.answers[rec.answers.length - 1] || null;
    const page = rec.turn === 'human' && Boolean(rec.draft);
    const wait = waitText(rec.epic, o);
    const unread = unreadNote(rec, o, wait);
    const got = last ? '答えを受け取りました。' : '頼んであります。';
    const note = page && rec.draft.kind === 'host' ? 'ホストに頼みたいことがあります。'
        : stale ? 'AI が長く動いていません。止まっているかもしれません。［もう一度頼む］を押すと、答えを残したまま続きから始まります。'
        : unread ? unread
        : rec.stage === 'verify' ? verifyNote(rec, { ...o, wait })
        : rec.stage === 'handoff' ? handoffNote(rec, { ...o, wait })
        : rec.stopped ? `AI が ${label} の案を作れませんでした。${rec.stopped.reason}`
            : rec.turn === 'human' ? `${label}の案ができました。`
                : rec.startedAt ? last && last.next === 'again' && last.stage === rec.stage ? `AI が、答えを読んで、${label}の案を直しています。` : WORKING[rec.stage]
                    : o.paused ? `${got}autopilot を一時停止しているので、再開すると自動で始まります。` : `${got}${wait || 'AI の手が空くと、自動で始まります。'}`;
    return {
        epic: rec.epic, title: rec.title, stage: rec.stage, turn, who: WHO[turn], stale, stopped: Boolean(rec.stopped), again, note,
        canQuit: !locked, locked, redo: page && Boolean(rec.redo), canHost: !o.hostOnly && canHost(rec, o), stalls, hosts: hostsView(rec),
        stages: DESIGN_STAGES.map((s, i) => ({ key: s.key, label: s.label, state: i < at ? 'done' : i === at ? 'now' : 'todo' })),
        ...(rec.doneAt ? { doneOn: dayOf(rec.doneAt) } : {}),
        page, samples: page && Boolean((rec.draft.samples || []).length || rec.draft.items.some((x) => x.html || x.htmlBefore)), form: page ? rec.form || emptyForm(rec.run) : null, run: rec.run, aiAt: rec.aiAt,
        // 送る前に先を越された言葉（次のページに入る）と、ここまでの答え
        left: page ? '' : formWords(rec.form || null, rec.form ? pageOfRun(rec, rec.form.run) : null),
        history: historyView(rec, DESIGN_STAGES, !locked && !o.hostOnly && !rec.ahead), answered: rec.answers.length,
    };
}

/** 休んでいる設計の、並びの行に出す形（作りかけがどこまであるか） */
function designKeptView(rec) {
    const label = DESIGN_STAGES.find((s) => s.key === rec.stage).label;
    return { epic: rec.epic, title: rec.title, why: rec.rest.why, at: rec.rest.at, seen: Boolean(rec.rest.seen), label, page: rec.turn === 'human' && Boolean(rec.draft), hostBack: (rec.hosts || []).some(isBack) };
}

/** ファイルから読んだ記録。形の合わないものは使わない（null） */
function normalizeDesignRecord(v) {
    const ok = isObject(v) && Number.isInteger(v.epic) && v.epic > 0 && STAGE_KEYS.includes(v.stage) && TURNS.includes(v.turn)
        && Number.isInteger(v.run) && v.run > 0 && Number.isInteger(v.tries) && Array.isArray(v.answers) && Array.isArray(v.problems)
        && (v.verify === undefined || isVerify(v.verify)) && (v.handoff === undefined || isHandoff(v.handoff)) && (v.hosts === undefined || isHosts(v.hosts)) && (v.unread === undefined || isUnread(v.unread));
    return ok ? v : null;
}

module.exports = {
    DESIGN_STAGES, DESIGN_MAX_TRIES, designStep, designDraftProblems, designResultErrors, designView, designOwner, designIsOpen, designHolds, designNext, designKeptView, normalizeDesignRecord,
};
