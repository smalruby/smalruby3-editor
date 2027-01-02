'use strict';
// SPDX-License-Identifier: MIT
/**
 * design-back.js — モニターから頼む設計を、前の答えまで戻す・やめる・閉じられて休む・止まった回数を数える判断の純粋関数（#6137・EPIC #6012）。
 *
 * どれも `designStep`（design.js）の `STEPS` からだけ呼ぶ。返すのは { rec } か { why, code? }（受け取らない理由）。
 * AI が作業中に状態が変わるときは、必ず回（run）を進める。前の回の worker は止まり、あとから届いた結果も使われない（D31）。
 * I/O・時計を持ち込まない。検証のファイルを戻すのは design-verify-io.js。
 */
const { emptyForm, sentForm, formWords, answerLines } = require('./design-answer');
const { unseeHosts } = require('./design-host');
const { newVerify } = require('./design-verify');
const { newHandoff, isHandoff } = require('./design-handoff');

/** この回数続けて止まったら、「ホストで続ける」道も出す（D19） */
const HOST_AFTER_STALLS = 3;
/** 閉じられたままの EPIC の設計を残しておく長さ */
const CLOSED_KEEP_MS = 30 * 24 * 60 * 60_000;

/** いま書いているか（渡す段の write）。人間の番に出したあとの自動の書き直しも含むので、番では見分けない */
const isWriting = (rec) => rec.stage === 'handoff' && isHandoff(rec.handoff) && rec.handoff.step === 'write' && Boolean(rec.startedAt);

/** 戻す・やめる・あとで を断る理由（D1）。空なら受ける。書き始めたものは、GitHub に半分だけ残りうるので、書けるまで進める */
function lockedWhy(rec) {
    if (rec.turn === 'done') return 'もう autopilot に渡したので、ここからは戻す・やめることができません。止めたいときは、GitHub でこの EPIC を閉じてください';
    return isWriting(rec) || (rec.handoff && rec.handoff.sent) ? 'いま GitHub に書いて autopilot に渡しているところなので、戻す・やめることができません。止めたいときは、GitHub でこの EPIC を閉じてください' : '';
}

/** その回に人間が見ていたページ（送った答え・取り消した答えに残っている。まだ送っていなければ、いまの案） */
function pageOfRun(rec, run) {
    const a = rec.answers.find((x) => x.run === run) || (rec.undone || []).find((x) => x.run === run);
    // 直している途中の、元の案（design-ahead.js）
    if (rec.seed && rec.seed.run === run) return rec.seed.draft;
    return (a && a.page) || (run === rec.run ? rec.draft : null) || null;
}

/** 答えたときの検証・渡す段の途中。戻すときに、そのまま使う（D41） */
const wasOf = (rec) => ({ ...(rec.verify ? { verify: rec.verify } : {}), ...(rec.handoff ? { handoff: rec.handoff } : {}) });

/** 1 つの答えまで戻す。その答えから後ろを全部取り消し、そのときのページを、書いた中身の入った形で出し直す（D13） */
function backStep(rec, ev) {
    const locked = lockedWhy(rec);
    if (locked) return { why: locked, code: 'locked' };
    if (rec.rest) return { why: 'この設計はやめてあります。続きから頼んでから、戻してください', code: 'moved' };
    const at = rec.answers.findIndex((a) => a.run === ev.run);
    // 見ていない答えまで取り消さない
    if (at < 0 || ev.count !== rec.answers.length) return { why: '別の画面で、答えが進んでいるか、もう取り消してあります。いまの「ここまでの答え」を見てから、もう一度押してください', code: 'moved' };
    const a = rec.answers[at];
    const page = rec.form ? pageOfRun(rec, rec.form.run) : null;
    const unsent = page && formWords(rec.form, page) ? [{ stage: page.stage || rec.stage, run: rec.form.run, page, form: sentForm(page, rec.form), words: formWords(rec.form, page) }] : [];
    const { verify, handoff, ...rest } = rec;
    void verify; void handoff;
    const run = rec.run + 1;
    return { rec: {
        ...rest, stage: a.stage, turn: 'human', run, tries: 0, stalls: 0, stalledAt: null, startedAt: null, stopped: null, problems: [], draft: a.page, redo: true,
        answers: rec.answers.slice(0, at),
        undone: [...(rec.undone || []), ...rec.answers.slice(at), ...unsent].map((x) => (x.undoneAt ? x : { ...x, undoneAt: ev.at })),
        // 「合意して、次へ」は、言葉だけの答えで人間が選んだときだけ戻す（D34）
        form: { ...emptyForm(run), ...a.form, run, rev: 1, next: a.form.free.trim() && a.next === 'agree' ? 'agree' : 'again' },
        ...unseeHosts(rec, a.run),
        ...(a.was || {}),
        ...(a.stage === 'verify' && !(a.was && a.was.verify) ? { verify: newVerify() } : {}),
        ...(a.stage === 'handoff' && !(a.was && a.was.handoff) ? { handoff: newHandoff() } : {}),
    } };
}

/** 休ませる。案・答え・書きかけは残す（D26）。AI の番なら回を進めて、worker を止める */
const restOf = (rec, at, why) => ({ ...rec, rest: { at, why }, ...(rec.turn === 'ai' || rec.startedAt ? { run: rec.run + 1, startedAt: null, stalledAt: null } : {}) });

/** 人間がやめる（G12） */
function quitStep(rec, ev) {
    const locked = lockedWhy(rec);
    if (locked) return { why: locked, code: 'locked' };
    return rec.rest ? { why: 'この設計は、もうやめてあります', code: 'moved' } : { rec: restOf(rec, ev.at, 'quit') };
}

/** GitHub で EPIC が閉じられた（D28）。渡したあとの記録は、ここで終わり */
function closedStep(rec, ev) {
    if (rec.turn === 'done') return { rec: null };
    if (rec.rest && rec.rest.why === 'closed') return ev.at - rec.rest.at > CLOSED_KEEP_MS ? { rec: null } : { why: 'もう休ませてある' };
    // 人間がもうやめていた設計は、閉じられても知らせない
    const next = restOf(rec, ev.at, 'closed');
    return { rec: rec.rest ? { ...next, rest: { ...next.rest, seen: true } } : next };
}

/** 休んでいる設計の続きを始める。答える途中の案があれば、そのページから（D26・D48） */
function resumeStep(rec, ev) {
    const { rest, ...r } = rec;
    void rest;
    if (r.turn === 'human' && r.draft && !r.stopped) return { rec: { ...r, askedAt: ev.at } };
    return { rec: askAgain(r, ev.at) };
}

/** 答えを残したまま、同じ段の次の回を頼む（G11） */
function askAgain(rec, at) {
    return { ...rec, turn: 'ai', run: rec.run + 1, tries: 0, stopped: null, askedAt: at, startedAt: null, stalledAt: null,
        ...(rec.unread ? { unread: { ...rec.unread, from: at } } : {}),
        ...(rec.stage === 'handoff' ? { handoff: { ...(rec.handoff || newHandoff()), fails: 0, error: '', nextAt: null } } : {}) };
}

/** AI の番のまま、長く動いていないか（D18）。始まるのを待つあいだは数えない（D42） */
const isStale = (rec, now, staleMs) => rec.turn === 'ai' && Boolean(rec.startedAt) && now - rec.aiAt > staleMs;

// ---- GitHub から EPIC を読めない（#6216） ----

/** 読めなかった印か。since ははじめて読めなかった時刻（画面に出す）、from は 2 時間を数えはじめる時刻（［もう一度頼む］で数え直し、試していない時間の分は後ろへずらす）、last は最後に試して読めなかった時刻 */
const isUnread = (u) => Boolean(u) && [u.since, u.from, u.last].every(Number.isFinite);

/** 続けて試していたとみなす、前の回からの間。巡回が長引いた回も数えるよう、巡回の間隔の 2 倍で、短くても 10 分 */
const unreadGapMs = (intervalMs) => Math.max(10 * 60_000, 2 * (Number(intervalMs) || 0));

/**
 * AI を始める前に、本文か書き手を GitHub で読めなかった。待っている番・回・失敗の数は変えない（D9）。
 * 前の回から ev.gapMs より長く空いていたら、試していない時間があったとみなし、越えた分だけ from を後ろへずらして数えない（#6228）。
 */
function unreadStep(rec, ev) {
    if (rec.rest || rec.turn !== 'ai' || rec.startedAt || ev.run !== rec.run) return { why: '始めるのを待っている回ではない' };
    const u = rec.unread;
    if (!u) return { rec: { ...rec, unread: { since: ev.at, from: ev.at, last: ev.at } } };
    // ［もう一度頼む］で数え直したあとは、頼んだ時刻からの間を見る
    const idle = Math.max(0, ev.at - Math.max(u.from, u.last) - ev.gapMs);
    return { rec: { ...rec, unread: { since: u.since, from: u.from + idle, last: ev.at } } };
}

/** 読めるようになったが、AI の枠が空いていないので始めない。待っているわけが変わるので、印だけを消す */
function readableStep(rec, ev) {
    if (!rec.unread || ev.run !== rec.run) return { why: '読めずに待っている回ではない' };
    const { unread, ...rest } = rec;
    void unread;
    return { rec: rest };
}

/** 印が残るのは、始まるのを待っているあいだだけ。始まった・戻した・やめた・閉じた のどれでも消すよう、移ったあとの 1 か所で見る */
function dropUnread(rec) {
    if (!rec || !rec.unread || (rec.turn === 'ai' && !rec.startedAt && !rec.rest)) return rec;
    const { unread, ...rest } = rec;
    void unread;
    return rest;
}

/** いま読めずに待っているか。ホストで続ける EPIC は読みに行かないので、入れない */
const unreadOf = (rec, o) => (!o.hostOnly && rec.turn === 'ai' && !rec.startedAt && rec.unread) || null;
/** 読めないまま長くたったか。試して読めなかった時刻までを数える。一時停止中・ほかの設計が動いているあいだ・daemon が止まっていたあいだは試していないので、last が進まず、次に試したときに unreadStep が from をずらす */
const isUnreadLong = (rec, o) => { const u = unreadOf(rec, o); return Boolean(u) && !o.paused && u.last - u.from > o.staleMs; };
/** 人間の番に出して［もう一度頼む］を押せるようにするか（動いていない・読めない） */
const isStuck = (rec, o) => isStale(rec, o.now, o.staleMs) || isUnreadLong(rec, o);

/** 日本の時刻。日が替わったら日付も付ける */
function clockOf(at, now) {
    const [t, n] = [at, now].map((x) => new Date(x + 9 * 3600_000).toISOString());
    return `${t.slice(0, 10) === n.slice(0, 10) ? '' : `${Number(t.slice(5, 7))}/${Number(t.slice(8, 10))} `}${t.slice(11, 16)}`;
}

/** 読めないあいだの文。読めずに待っているのでなければ空。wait は、ほかの設計が AI を使っているときの文 */
function unreadNote(rec, o, wait) {
    const u = unreadOf(rec, o);
    if (!u) return '';
    const then = o.paused ? 'autopilot を再開すると、もう一度読みます。' : wait || `読めるようになると、自動で${rec.stage === 'handoff' ? '渡します' : '続けます'}。`;
    return `GitHub からこの EPIC を読めません（${clockOf(u.since, o.now)} から）。${then}${isUnreadLong(rec, o) && !wait ? 'すぐに試すなら［もう一度頼む］を押してください。' : ''}`;
}

/** 止まったことを 1 回だけ数える。頼み直す前に daemon を起動し直しても、回数が残るように（D37） */
function stallStep(rec, ev) {
    if (rec.stalledAt || !isStale(rec, ev.at, ev.staleMs)) return { why: '止まっていない' };
    return { rec: { ...rec, stalledAt: ev.at, stalls: (rec.stalls || 0) + 1 } };
}

const labelOf = (stages, key) => (stages.find((s) => s.key === key) || { label: '' }).label;

/** 「ここまでの答え」の行。取り消した答えは、印を付けて残す（D13） */
function historyView(rec, stages, canBack) {
    const row = (a, undone) => ({ run: a.run, label: labelOf(stages, a.stage) + (a.words ? '（まだ送っていなかった言葉）' : ''),
        lines: a.words ? a.words.split('\n') : answerLines(a), undone, canBack: canBack && !undone });
    return [...rec.answers.map((a) => row(a, false)), ...(rec.undone || []).map((a) => row(a, true))].sort((a, b) => a.run - b.run);
}

/** ［ホストで続ける］の頼み（D19・D45）。ホストからは記録が見えないので、ここまでの答えを入れる */
function continueAsk(rec, stages) {
    const label = labelOf(stages, rec.stage);
    const said = rec.answers.map((a) => `- ${labelOf(stages, a.stage)}: ${answerLines(a).join(' / ')}`);
    return { kind: 'continue', what: `#${rec.epic} の設計の「${label}」の続きを、人間と相談して決める`, why: `コンテナの AI が「${label}」で続けて止まった`,
        check: '人間が合意した中身が、結果に全部書いてある。コンテナの AI は、それだけを読んで続きを進める',
        detail: [`EPIC #${rec.epic}「${rec.title}」。いまの段は「${label}」。設計の進め方は .claude/skills/epic-design/SKILL.md。`, ...(said.length ? ['ここまでの人間の答え:', ...said] : [])].join('\n') };
}

module.exports = { HOST_AFTER_STALLS, CLOSED_KEEP_MS, isWriting, lockedWhy, pageOfRun, wasOf, backStep, quitStep, closedStep, resumeStep, askAgain, isStale, isUnread, unreadGapMs, unreadStep, readableStep, dropUnread, isStuck, unreadNote, stallStep, historyView, continueAsk };
