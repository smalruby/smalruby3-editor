'use strict';
// SPDX-License-Identifier: MIT
/**
 * design-ahead.js — 人間の相談は 1 つずつのまま、次の EPIC はストーリーの案までを先に作る判断の純粋関数（#6141・EPIC #6012 の G3、D14〜D17・D42・D43）。
 *
 * 案だけを頼んだ設計には、記録に `ahead: true` が付く。［設計を頼む］を押すと外れて、ふつうの相談になる。
 * 「いま相談中か」は記録に持たず、いつも全部の記録から数える（やめた・閉じた・検証に入ったときに、片づけ忘れない）。
 * 段を移すのは design.js の `designStep` で、ここはその中身の判断。I/O・時計を持ち込まない。
 */
const { agreedOf } = require('./design-verify');
const { isStale, isStuck, unreadNote } = require('./design-back');

const isOpen = (r) => Boolean(r) && r.turn !== 'done' && !r.rest;
const isReady = (r) => r.turn === 'human' && Boolean(r.draft) && !r.stopped;
/** ホストへの頼みだけのページか（design-host.js・#6139） */
const isHostPage = (r) => Boolean(r.draft) && r.draft.kind === 'host';
/** 人間と相談中か。検証と渡す段は人間を待たせないので数えず（D14）、ページが出ているあいだだけ数える */
const isTalk = (r) => isOpen(r) && !r.ahead && (['story', 'criteria'].includes(r.stage) || isReady(r));

/** ほかに相談中の EPIC */
const talksOf = (recs, epic) => (recs || []).filter((r) => r.epic !== epic && isTalk(r)).map((r) => r.epic).sort((a, b) => a - b);
/** ほかに、案だけを頼んである設計 */
const aheadOf = (recs, epic) => (recs || []).find((r) => r.epic !== epic && isOpen(r) && r.ahead) || null;
const talkText = (talks) => `いまの相談（${talks.map((n) => `#${n}`).join('・')}）のあと`;

/** ほかの設計で、見本と基準まで合意したもの。`<EPIC>:<答えの回>`。見本と基準に戻っているあいだは、決まっていない */
function settledOf(recs, epic) {
    return (recs || []).filter((r) => r.epic !== epic && !r.rest && !['story', 'criteria'].includes(r.stage)).flatMap((r) => {
        const a = [...r.answers].reverse().find((x) => x.stage === 'criteria' && x.next === 'agree');
        return a ? [`${r.epic}:${a.run}`] : [];
    });
}
/** この案がまだ知らない、決まったもの。basis は、案を作った AI に渡したときに、もう決まっていたもの。失敗した回に渡したもの（giving）は、まだ案に入っていないので数えない */
const freshOf = (rec, recs) => (rec.basis ? settledOf(recs, rec.epic).filter((k) => !rec.basis.includes(k)) : []);

/** 案を作る AI に渡すものを控える（giving）。はじめの案では、もう決まっていたことは EPIC の本文で読める */
const giveBasis = (rec, recs) => { const giving = settledOf(recs, rec.epic); return { basis: rec.basis || giving, giving }; };
/** 案が届いた。渡したものは、案に入った */
function tookBasis(rec) {
    const { giving, ...rest } = rec;
    return giving ? { ...rest, basis: giving } : rest;
}

/** 案を、人間に出す前に直すか（D17）。ホストへの頼みだけのページは、案ではないので直さない。人間がもう見たもの（案に答えたことがある）は、渡す直前の照らし合わせで見る（D44） */
function outdated(rec, recs) {
    return rec.stage === 'story' && !isHostPage(rec) && (Boolean(rec.ahead) || rec.answers.every((a) => a.page && a.page.kind === 'host')) && !(rec.ahead && talksOf(recs, rec.epic).length) && freshOf(rec, recs).length > 0;
}
const recheckDue = (rec, recs) => isOpen(rec) && Boolean(rec.ahead) && isReady(rec) && outdated(rec, recs);

/** 案を AI に直させる回へ。元の案は seed に残す（直しが失敗しても失わない・書きかけの行き先が分かる） */
function toRecheck(rec, draft, at) {
    const { ahead, ...rest } = rec;
    return { ...rest, ...(ahead ? { ahead } : {}), turn: 'ai', run: rec.run + 1, tries: 0, problems: [], draft: null, seed: { run: rec.run, draft }, startedAt: null, aiAt: at };
}

/**
 * 頼まれたとき、どう受けるか。画面のボタン（{@link askView}）と daemon が同じものを使う。
 * @param {object|null} rec いまの記録（渡したものは null）
 * @param {{epic:number, recs:object[], stale?:boolean}} o stale は、AI の番のまま止まっている（長く動いていない・GitHub を長く読めない）
 * @returns {{why?:string, code?:string, ahead?:boolean, open?:boolean}} ahead はストーリーの案まで。open は、案だけだったものを、そのまま相談にする
 */
function askPlan(rec, { epic, recs, stale }) {
    const talks = talksOf(recs, epic);
    if (rec && !rec.rest) {
        const again = Boolean(rec.stopped) || (stale === true && rec.turn === 'ai');
        if (again) return { ahead: Boolean(rec.ahead) && talks.length > 0 };
        if (!rec.ahead) return { why: 'この EPIC は、もう設計を頼んであります' };
        if (!talks.length) return { open: true };
        return isReady(rec) ? { why: `ストーリーの案はできています。${talkText(talks)}で開けます`, code: 'talk' } : { why: 'この EPIC は、もうストーリーの案を頼んであります', code: 'talk' };
    }
    if (!talks.length) return {};
    if (rec && rec.stage !== 'story') return { why: `見本と基準まで進んだ設計なので、${talkText(talks)}で頼めます`, code: 'later' };
    const other = aheadOf(recs, epic);
    if (other) return { why: `案を頼めるのは 1 つずつです。#${other.epic} の案${other.stopped ? 'が止まっています' : isReady(other) ? 'ができています' : 'を作っています'}`, code: 'slot' };
    return { ahead: true };
}

/** 並びの行のボタン。相談中でなければ null（いつもの［設計を頼む］） */
function askView(rec, epic, recs) {
    if (!talksOf(recs, epic).length) return null;
    const p = askPlan(rec && rec.turn === 'done' ? null : rec, { epic, recs });
    return { label: 'ストーリーの案まで頼む', why: p.why || '', code: p.code || '' };
}

/** ほかの設計が AI を使っているあいだの文（D32）。busy は、いま動いている設計 */
function waitText(epic, o) {
    return o.busy && o.busy.epic !== epic && !o.paused ? `いまは #${o.busy.epic} の「${o.busy.label}」を進めています。その区切りが済むと、自動で始まります。` : '';
}

/**
 * 案だけを頼んだ設計の、並びの行に出す形。止まったもの（again）は並びに置かず、ふつうの設計と同じ枠に出す（design-io.js の `attachDesigns`）。
 * @param {object} rec
 * @param {{now:number, staleMs:number, recs:object[], paused?:boolean, hostOnly?:boolean, busy?:{epic:number, label:string}}} o
 * @returns {{state:string, human:boolean, again:boolean, run:number, note:string, ask:(object|null)}} human は人間の番に数えるか（D42）。ask が null なら、押すものが無い
 */
function aheadView(rec, o) {
    const stale = isStale(rec, o.now, o.staleMs);
    const ready = isReady(rec);
    const stuck = isStuck(rec, o);
    const talks = talksOf(o.recs, rec.epic);
    const again = !o.hostOnly && (stuck || Boolean(rec.stopped));
    const wait = o.paused ? 'autopilot を再開すると自動で始まります。' : waitText(rec.epic, o) || 'AI の手が空くと、自動で始まります。';
    const note = stale ? 'AI が長く動いていません。止まっているかもしれません'
        : unreadNote(rec, o, waitText(rec.epic, o)) || (rec.stopped ? `AI がストーリーの案を作れませんでした。${rec.stopped.reason}`
            : ready ? isHostPage(rec) ? 'ホストに頼みたいことがあります' : 'ストーリーの案ができています'
                : rec.seed ? `先の相談で決まったことに合わせて、AI がストーリーの案を${rec.startedAt ? '直しています' : `直します。${wait}`}`
                    : rec.startedAt ? 'AI が、ストーリーの案を作っています' : `ストーリーの案を頼んであります。${wait}`);
    const plan = askPlan(rec, { epic: rec.epic, recs: o.recs, stale: stuck });
    const ask = !o.hostOnly && !again && (ready || !talks.length) ? { label: '設計を頼む', why: plan.why ? `${talkText(talks)}で開けます` : '', code: plan.code || '' } : null;
    // ホストに移ったものは、ここでは開けないので、人間の番に出さない
    return { state: stuck || rec.stopped ? 'stopped' : ready ? 'ready' : 'making', human: again || (!o.hostOnly && ready && !talks.length), again, run: rec.run, note, ask };
}

/**
 * 案を作る AI に渡す、ほかの設計で合意したこと（D17）。人間が書いた言葉と、見本の HTML は入れない。
 * 渡し終えたものは EPIC の本文で読めるので、この案がまだ知らないものだけ。
 */
function othersFor(rec, recs) {
    const fresh = freshOf(rec, recs).map((k) => Number(k.split(':')[0]));
    return recs.filter((r) => r.epic !== rec.epic && !r.rest && (r.turn !== 'done' || fresh.includes(r.epic)) && r.answers.some((a) => a.next === 'agree')).map((r) => {
        const { stories, criteria, decided, samples, choices } = agreedOf(r.answers);
        const row = ({ id, text }) => ({ id, text });
        return { epic: r.epic, title: r.title, stage: r.stage, stories: stories.map(row), criteria: criteria.map(row), decided: decided.map(row), samples: samples.map(row), choices: choices.map(({ text, answer }) => ({ text, answer })) };
    });
}

module.exports = { talksOf, giveBasis, tookBasis, outdated, recheckDue, toRecheck, askPlan, askView, waitText, aheadView, othersFor };
