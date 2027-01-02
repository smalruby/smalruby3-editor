'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk-task.js — 話したことを、定期タスクの「GitHub で作る画面」にする純粋関数（#6138・EPIC #6013）。
 *
 * 人間が欄に書いた「いつから」「どんな間隔で」を予定の行（task-issues.js の `autopilot-task-…:`）に直し、GitHub に出る題と本文を決める。
 * 読めない書き方は、黙って近い予定にせず、わけを返して押せなくする（違う日に動くものを作らせない）。
 * 本文は daemon が `taskIssueFromInput` でもう一度組み立て、ここの文と 1 字でも違えば開かない。
 *
 * `TALK_TASK_CLIENT_FNS` はブラウザへ `fn.toString()` で埋め込むので、**モジュールの外を参照しない**（monitor-talk.js・talk-public.js の関数は呼んでよい）。
 * HTML のコメントの始まりを分けて書くわけは talk-public.js と同じ。I/O・時計を持ち込まない（`now` は引数）。
 */
const { talkAskWhy, talkPlace, talkFields, talkReady, talkFirst, talkFirstWhy } = require('./monitor-talk');
const { talkSwap, talkQuote, talkName, talkProposalLines } = require('./talk-public');

/**
 * 時刻の書き方だけの文字（空白なし・NFKC）を読む。空なら undefined、読めなければ null。
 * @returns {{h:number, m:number}|null|undefined}
 */
function talkTimeOf(text) {
    const s = text.replace(/^(?:の|に|、|,)/, '').replace(/(?:から|より|に)$/, '');
    if (!s) return undefined;
    const x = /^(午前|午後)?(\d{1,2})(?::(\d{2})|時(半|\d{1,2}分)?)$/.exec(s);
    if (!x) return null;
    const m = x[3] ? Number(x[3]) : x[4] === '半' ? 30 : x[4] ? parseInt(x[4], 10) : 0;
    const h = Number(x[2]) + (x[1] === '午後' && Number(x[2]) < 12 ? 12 : 0);
    return h > 23 || m > 59 || (x[1] && Number(x[2]) > 12) ? null : { h, m };
}

/**
 * 「いつから」と「どんな間隔で」を予定にする。時刻は日本時間。
 * @param {string} from 例 `2027-01-08（金）17:00`・`すぐ`
 * @param {string} every 例 `毎週金曜`・`1 回だけ`
 * @returns {{ok:boolean, why:string, at:(string|null), cron:(string|null), from:(string|null), label:string}}
 */
function talkWhen(from, every) {
    const no = (why) => ({ ok: false, why, at: null, cron: null, from: null, label: '' });
    const two = (n) => String(n).padStart(2, '0');
    const flat = (s) => String(s || '').slice(0, 200).normalize('NFKC').split(/\s/).filter(Boolean).join(' ').replace(/。$/, '');
    // 日と時刻のあいだの空白だけは残す（「1/8 9時」が 89 に見えてしまう）
    const f = flat(from).replace(/([年月]) /g, '$1').replace(/ ([年月日時分(])/g, '$1');
    const e = flat(every).replace(/ /g, '');
    if (f.length > 80 || e.length > 80) return no('「いつから」「どんな間隔で」は、短く書いてください。することは「何をする」に書けます。');
    const days = '日月火水木金土';
    // いつから
    let day = null;
    let time;
    if (!/^(?:すぐ|今すぐ|いますぐ|今から|いまから|次の回から|次から)$/.test(f)) {
        const x = /^(\d{4})(?:-|\/|年)(\d{1,2})(?:-|\/|月)(\d{1,2})日?(?:\(([日月火水木金土])(?:曜日?)?\))?/.exec(f);
        if (!x) return no('「いつから」を読めません。「2027-01-08 17:00」のように、年から書いてください。');
        const d = new Date(Date.UTC(Number(x[1]), Number(x[2]) - 1, Number(x[3])));
        if (d.getUTCMonth() + 1 !== Number(x[2]) || d.getUTCDate() !== Number(x[3])) return no('「いつから」の日は、暦にありません。');
        if (x[4] && days[d.getUTCDay()] !== x[4]) return no('「いつから」の日は' + days[d.getUTCDay()] + '曜日です。日か曜日を直してください。');
        time = talkTimeOf(f.slice(x[0].length).replace(/ /g, ''));
        if (time === null) return no('「いつから」の時刻を読めません。「17:00」のように書いてください。');
        day = { y: Number(x[1]), mo: Number(x[2]), d: Number(x[3]), w: d.getUTCDay() };
    }
    const date = day && day.y + '-' + two(day.mo) + '-' + two(day.d);
    const clock = (t) => two(t.h) + ':' + two(t.m);
    const noTime = '何時に行うかが分かりません。「いつから」に「2027-01-08 17:00」のように、時刻も書いてください。';
    // 1 回だけ
    if (/^(?:1|一)(?:回|度)(?:だけ|きり|のみ)?$/.test(e)) {
        if (!day) return no('1 回だけのときは、「いつから」に日と時刻を書いてください。');
        if (!time) return no(noTime);
        const at = date + ' ' + clock(time);
        return { ok: true, why: '', at, cron: null, from: null, label: at + ' に 1 回だけ' };
    }
    // くり返し。頭から読み、残りは時刻だけのはず
    const unread = '「どんな間隔で」を読めません。「毎日」「平日」「毎週金曜」「毎月 1 日」「毎年 4 月 1 日」「毎時」「1 回だけ」のどれかの形で書いてください。';
    const head = /^(毎日|平日|毎週|毎月|毎年|毎時)/.exec(e);
    if (!head) return no(unread);
    const kind = head[1];
    let rest = e.slice(kind.length);
    let when = '';
    let name = kind;
    if (kind === '毎時') {
        if (rest) return no(unread);
        const m = time ? time.m : 0;
        when = m + ' * * * *';
        name = '毎時 ' + m + ' 分';
    } else {
        let tail = '* * *';
        if (kind === '平日') tail = '* * 1-5';
        if (kind === '毎週') {
            const on = [];
            for (let x; (x = /^(?:・|、|,|と)?([日月火水木金土])(?:曜日|曜)?/.exec(rest)); rest = rest.slice(x[0].length)) on.push(days.indexOf(x[1]));
            if (!on.length && day) on.push(day.w);
            if (!on.length) return no('何曜日に行うかが分かりません。「毎週金曜」のように書いてください。');
            const list = on.filter((n, i) => on.indexOf(n) === i).sort();
            tail = '* * ' + list.join(',');
            name = '毎週' + list.map((n) => days[n]).join('・') + '曜';
        }
        if (kind === '毎月') {
            const x = /^(\d{1,2})日/.exec(rest);
            const d = x ? Number(x[1]) : day && day.d;
            if (!d || d > 31) return no('何日に行うかが分かりません。「毎月 1 日」のように書いてください。');
            if (x) rest = rest.slice(x[0].length);
            tail = d + ' * *';
            name = '毎月 ' + d + ' 日' + (d > 28 ? '（その日が無い月は行いません）' : '');
        }
        if (kind === '毎年') {
            const x = /^(\d{1,2})月(\d{1,2})日/.exec(rest);
            const mo = x ? Number(x[1]) : day && day.mo;
            const d = x ? Number(x[2]) : day && day.d;
            if (x) rest = rest.slice(x[0].length);
            // 2 月 29 日は、無い年があるので受けない
            if (!mo || !d || mo > 12 || d > new Date(Date.UTC(2027, mo, 0)).getUTCDate()) return no('何月何日に行うかが分かりません。「毎年 4 月 1 日」のように、毎年ある日を書いてください。');
            tail = d + ' ' + mo + ' *';
            name = '毎年 ' + mo + ' 月 ' + d + ' 日';
        }
        const own = talkTimeOf(rest);
        if (own === null) return no(unread);
        const t = own || time;
        if (!t) return no(noTime);
        when = t.m + ' ' + t.h + ' ' + tail;
        name += ' ' + t.h + ':' + two(t.m);
    }
    const start = day ? date + ' ' + (time ? clock(time) : '00:00') : null;
    return { ok: true, why: '', at: null, cron: when, from: start, label: name + (start ? '（' + start + ' から）' : '') };
}

/** 最後に人間かホストがすること（D39・D46）。無ければ null */
function talkLast(t) {
    const place = talkPlace(t);
    const last = place && place.kind === 'task' && t.reply && t.reply.last;
    return last && last.what ? { who: last.who, what: last.what } : null;
}

/** タスクの Issue の材料（task-issues.js の `taskIssueFromInput` の入力と同じ形） */
function talkTaskInput(t) {
    const value = (name) => { const f = talkFields(t).find((x) => x.name === name); return f ? f.value : ''; };
    const swap = (s) => talkSwap(s, t.marks);
    const when = talkWhen(value('from'), value('every'));
    const last = talkLast(t);
    // 予定の行は 1 行で、` #` から後ろは説明として捨てられる（する人のすぐ後ろに来る、頭の # も）。HTML と @ の知らせが効かない文字にする
    const line = (s) => s.replace(/\s+/g, ' ').replace(/ #/g, '#').replace(/</g, '＜').replace(/>/g, '＞').replace(/@/g, '＠').replace(/`/g, "'").trim().replace(/^#/, '＃');
    const input = { title: talkName(t), prompt: '<' + '!-- autopilot-talk-task id=' + t.id + ' -->\n\n## 何をする\n\n' + talkQuote(swap(value('what')).trim()) + talkProposalLines(t).map((l) => '\n' + l).join('') };
    if (when.at) input.at = when.at;
    if (when.cron) input.cron = when.cron;
    if (when.from) input.from = when.from;
    if (last) input.last = last.who + ' ' + line(swap(last.what));
    return input;
}

/**
 * GitHub の作成の画面に入る題と本文。画像は入れない（人間の名前で作る画面なので、置く枝が無い）。
 * @returns {{title:string, body:string, plain:string}} plain は、公開してよいかの見直しに使う、人間と AI の言葉
 */
function talkTaskPublic(t) {
    const input = talkTaskInput(t);
    const what = talkFields(t).find((f) => f.name === 'what');
    const lines = ['at', 'cron', 'from', 'last'].filter((k) => input[k]).map((k) => 'autopilot-task-' + k + ': ' + input[k]);
    return { title: input.title, body: lines.join('\n') + '\n\n' + input.prompt + '\n',
        plain: [input.title, talkSwap(what ? what.value : '', t.marks).trim(), talkSwap(talkFirst(t).text, t.marks), input.last || ''].filter(Boolean).join('\n') };
}

/**
 * 「GitHub で作る画面を開く」を押せるか。定期タスクでなければ null。
 * @param {object} t
 * @param {number} now 過ぎた日時の 1 回だけを作らせないため
 * @returns {{ok:boolean, why:string, when:string}|null} when は読めた予定（読めなければ空）
 */
function talkTaskMake(t, now) {
    const place = talkPlace(t);
    if (!place || place.kind !== 'task' || ['done', 'stopped', 'closed'].indexOf(t.state) >= 0) return null;
    const r = talkReady(t);
    const ask = talkAskWhy(t);
    const wait = ask || talkFirstWhy(t);
    if (r.missing.length) return { ok: false, why: wait || '「教えてください」の所（' + r.missing.join('・') + '）を書くと、押せます', when: '' };
    const value = (name) => talkFields(t).find((f) => f.name === name).value;
    const w = talkWhen(value('from'), value('every'));
    const past = w.at && Date.parse(w.at.replace(' ', 'T') + ':00+09:00') <= now;
    return { ok: w.ok && !past && !r.marks && !wait, when: w.label, why: ask ? ask : !w.ok ? w.why : past ? '「いつから」の日時を、もう過ぎています。先の日時を書いてください。' : wait || (r.marks ? '印の付いた言葉を、どうするか選ぶと押せます' : '') };
}

/** ブラウザへ埋め込む関数（monitor.js の SHARED_CLIENT_FNS） */
const TALK_TASK_CLIENT_FNS = [talkTimeOf, talkWhen, talkLast, talkTaskInput, talkTaskPublic, talkTaskMake];

module.exports = { talkTimeOf, talkWhen, talkLast, talkTaskInput, talkTaskPublic, talkTaskMake, TALK_TASK_CLIENT_FNS };
