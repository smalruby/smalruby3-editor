'use strict';
/**
 * away.js — 席を離れているときに、人間の番をスマホに知らせる判断の純粋関数（#6122・EPIC #6007 の J1〜J3）。
 *
 * 知らせは、Issue のコメントで本人にメンションする（GitHub のアプリの「ダイレクトメンション」で受ける）。
 * 番の数え方は作業机（monitor-desk.js の `deskModel`）の行、「同じ番か」は「いまはやらない」と同じ用の鍵（aside.js）を使い、
 * ここで決め直さない。I/O・`Date.now()` は持ち込まない（置き場と書きこみは away-io.js）。
 */
const { asideKeys, pruneAside } = require('./aside');

/** 知らせのコメントの目印。daemon が id で書き直す・消す。答え・質問・worker への指示の目印とは別の文字にする */
const NOTICE_MARKER = '<!-- autopilot-away-notice -->';
/** 既定の上限（settings.json の `away` で変えられる） */
const AWAY_DEFAULTS = { idleMinutes: 5, gatherMinutes: 10, lateAnswerHours: 24 };
/** 知らせを書く前に、板がこれより古ければ読み直す（寝ていたあいだに GitHub で済んだ番を知らせない・D16） */
const FRESH_MS = 60_000;
/** 読み直し・書きこみに失敗したあと、次に試すまで */
const RETRY_MS = 5 * 60_000;

/**
 * 設定の上限をミリ秒にする。正の数でなければ既定に戻す。
 * @param {object|null} s settings の `away`
 * @returns {{idleMs:number, gatherMs:number, lateMs:number}}
 */
function awayLimits(s) {
    const of = (k) => { const n = Number(s && s[k]); return Number.isFinite(n) && n > 0 ? n : AWAY_DEFAULTS[k]; };
    return { idleMs: of('idleMinutes') * 60_000, gatherMs: of('gatherMinutes') * 60_000, lateMs: of('lateAnswerHours') * 3_600_000 };
}

/** 知らせる相手（GitHub の login）。設定の `away.login` → daemon の担当（--assignee）。どちらも無ければ null */
function noticeLogin(s, assignee) {
    const login = (s && s.login) || assignee;
    return typeof login === 'string' && /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(login) ? login : null;
}

/**
 * いまの人間の番。作業机の「いま動けるもの」と同じ行と、止まっている worker。
 * @param {object} desk deskModel の結果（探す欄で絞る前）
 * @param {object} needs aside.js の boardNeeds の結果
 * @param {object[]} blocked 止まっている worker（blocked-hub.js の list）
 * @returns {{turns:Array<{key:string, issue:(number|null), epic:(number|null), needs:string[]}>, needs:object}} needs は止まっている worker の分を足したもの
 */
function currentTurns(desk, needs, blocked) {
    const all = { ...needs };
    const turns = [];
    for (const r of [desk.next, ...desk.after].filter(Boolean)) {
        const key = r.type === 'learn' ? 'learn' : r.type === 'talk' ? r.talk.id : String(r.issue);
        // 決められない（worker が走っている）・用の鍵が無い行は、いまは扱わない
        if (!needs[key] || !needs[key].length) continue;
        turns.push({ key, issue: r.issue, epic: r.size ? r.size.parent : null, needs: needs[key] });
    }
    for (const b of blocked || []) {
        if (!b.issue) continue;
        const key = `blocked:${b.issue}`;
        all[key] = [`blocked-worker#${b.since || ''}`];
        turns.push({ key, issue: b.issue, epic: null, needs: all[key] });
    }
    return { turns, needs: all };
}

/**
 * 番の覚え（key → `{needs, at: はじめて見た時刻, told: スマホに知らせたか}`）を、いまの番に合わせる。
 * 覚えに無い用が 1 つでもあれば新しい番（D9）。済んだ用は忘れる。変わらなければ同じものを返す。板を正しく読めたときだけ呼ぶ。
 */
function updateSeen(seen, turns, needs, board, now) {
    let next = pruneAside(seen, board, needs);
    for (const t of turns) {
        if (next[t.key] && asideKeys({ [t.key]: next[t.key] }, { [t.key]: t.needs }).length) continue;
        next = { ...next, [t.key]: { needs: [...t.needs], at: now, told: false } };
    }
    return next;
}

/**
 * いまスマホに知らせるか。
 * @param {object} o { now, phone: 入切, login, touchedAt: 最後にモニターをさわった時刻, lastAt: 前の知らせの時刻, turns, seen, limits }
 * @returns {{send:boolean, why?:('off'|'no-login'|'none'|'touching'|'gathering'), turns?:object[]}} turns は来た順
 */
function phonePlan(o) {
    const no = (why) => ({ send: false, why });
    if (!o.phone) return no('off');
    if (!o.login) return no('no-login');
    // Issue の無い番（学び・話したこと）は、書く先も GitHub で答える道も無いので、タブの件数だけに出す
    const fresh = o.turns.filter((t) => t.issue != null && o.seen[t.key] && !o.seen[t.key].told);
    if (!fresh.length) return no('none');
    if (o.now - o.touchedAt < o.limits.idleMs) return no('touching');
    if (o.lastAt != null && o.now - o.lastAt < o.limits.gatherMs) return no('gathering');
    return { send: true, turns: fresh.sort((a, b) => o.seen[a.key].at - o.seen[b.key].at) };
}

/**
 * 知らせの本文。出すのは番号と件数だけ（J1）。モニターへのリンクは書かない（f3・Bot が乗っ取られても、にせの画面へ連れていかれないため）。
 * @param {Array<{issue:number, epic:(number|null)}>} turns
 * @param {{login:(string|null), here:number}} o login が null なら書き直し（メンションを入れず、もう一度鳴らさない）。here は書く先の Issue
 * @returns {string}
 */
function renderNotice(turns, o) {
    const name = (t) => `#${t.issue}${t.epic ? `（EPIC #${t.epic} の子）` : ''}`;
    const here = turns.some((t) => t.issue === o.here);
    const others = turns.some((t) => t.issue !== o.here);
    return [
        NOTICE_MARKER,
        o.login ? `@${o.login} #${turns[0].issue} 番が来ました` : '番が来ています',
        '',
        `答えを待っているものが ${turns.length} 件あります: ${turns.map(name).join('・')}`,
        '',
        !here ? '開けないときは、それぞれの Issue に答えを書けます。'
            : `開けないときは、ここに答えを書けます${others ? '（ほかの番号の答えは、その Issue に書いてください）' : ''}。`,
    ].join('\n');
}

/**
 * 前に書いた知らせの片づけ（D8）。残った番だけに書き直し、全部済んだら消す。
 * @param {Array<{id:string, issue:number, at:number, turns:Array<{key:string, issue:number, epic:(number|null), at:number}>}>} notices
 * @param {{turns:object[], seen:object, needs:object}} now
 * @returns {Array<{action:('keep'|'patch'|'delete'), notice:object, body?:string}>}
 */
function tidyPlan(notices, now) {
    const live = new Set(now.turns.map((t) => t.key));
    return (notices || []).map((n) => {
        // 来た時刻が違えば、質問が替わった別の番（D9）。needs が null（コンフリクトの解消中など）は、済んだとは言えない
        const left = n.turns.filter((t) => now.seen[t.key] && now.seen[t.key].at === t.at && (live.has(t.key) || now.needs[t.key] === null));
        if (left.length === n.turns.length) return { action: 'keep', notice: n };
        const notice = { ...n, turns: left };
        return left.length ? { action: 'patch', notice, body: renderNotice(left, { login: null, here: n.issue }) } : { action: 'delete', notice };
    });
}

/**
 * tick の一覧に、板がまだ写していない変化があるか。モニターを開いていないあいだは板を 30 分ごとにしか読み直さないので、
 * 番が来た・済んだときだけ読み直すために使う（GitHub は読まない）。
 * @param {object[]} items tick の一覧のうち、板に出すもの
 * @param {object[]} boardItems
 * @returns {boolean}
 */
function boardBehind(items, boardItems) {
    const by = new Map(boardItems.map((x) => [x.issue, x]));
    return items.some((it) => {
        const b = by.get(it.issue);
        return !b || Boolean(it.hitlLabel) !== Boolean(b.hitl) || (it.status || 'New Item') !== b.status || (it.aiStatus || null) !== (b.aiStatus || null);
    });
}

module.exports = {
    NOTICE_MARKER, AWAY_DEFAULTS, FRESH_MS, RETRY_MS,
    awayLimits, noticeLogin, currentTurns, updateSeen, phonePlan, renderNotice, tidyPlan, boardBehind,
};
