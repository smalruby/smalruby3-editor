'use strict';
// SPDX-License-Identifier: MIT
/**
 * release-turn.js — 確認の画面の「いまだれの番か・答える所を開けてよいか」の判断の純粋関数（#6076・EPIC #6006 の B4・D5・D19・D22・D44）。
 *
 * 画面（モニター）と、答えを受ける口（release-review-http.js・`POST /delegate`・書きかけの口）が同じ {@link answerTurn} を使う。
 * 画面だけで閉じると、開いたままの画面・ほかの経路から、AI が動いているあいだに答えが届いてしまうため。
 * `TURN_CLIENT_FNS` はモニターへ `fn.toString()` で埋め込むので、**モジュールの外を参照しない**（一緒に埋め込む `epicHalted` は呼んでよい）。
 * I/O・時計を持ち込まない。
 */
const { epicHalted } = require('./human-action');

/**
 * いまだれの番か。CI の失敗・コンフリクト・develop の取りこみでは閉じない（D22）。
 * daemon がリリース確認を進めるのは In Progress の EPIC だけなので、ほかの Status では答えを受けない（#6089）。
 * @param {object|null} item 板の行（無ければ null）
 * @param {{running?:(string|null), finished?:(object|null)}} o running は動いている worker の段、finished は publicFinished の 1 件
 * @returns {{key:string, label:string, tone:('human'|'ai'|'done'|'idle'), note:string, open:boolean, code:(string|null), at:(number|null)}}
 *   open は答えてよいか。note は閉じている訳。code は受け口が断るときの名前。at は AI の番に変わった時刻（分かるときだけ）
 */
function answerTurn(item, o) {
    const shut = (key, label, tone, note, code, at) => ({ key, label, tone, note, open: false, code, at: at || null });
    const gone = !item || item.status === 'Close' || item.status === 'Done';
    const f = gone ? o.finished : null; // 開き直して板に戻ったものは、板の行が正（D25）
    if (f && f.doneAt) return shut('done', '済み', 'done', (f.toProd === false ? 'マージしました。本番へは出ない変更です。' : '本番に出ました。') + 'することはありません。', 'merged');
    if (f) return shut('waiting', '本番へ出るのを待っています', 'idle', 'マージに気づきました。' + (f.unseen ? '画面は見ないまま出すものです。' : '') + '授業の時間の外に、本番に出ます。することはありません。', 'merged');
    if (gone) return shut('closed', '終わり', 'idle', 'この Issue は閉じています。答えは送れません。', 'closed');
    // 設計に戻した EPIC・EPIC にした小さなタスク（#6276・#6277）。GitHub に書けるまでは Status が確認のままなので、先に見る
    if (item.returned) return shut('waiting', '止まっています', 'idle', (item.returnedSmall ? 'EPIC にした' : '設計に戻した') + 'ので、答えは送れません。届いている答えは残っています。', 'returned');
    // 子が残ったままマージされた EPIC は、板には残る（作業机の［EPIC を閉じる］・#6080 の D25）
    if (item.epicCloseOffer) return shut('waiting', '本番へ出るのを待っています', 'idle', 'マージに気づきました。授業の時間の外に、本番に出ます。終わっていない子があるかもしれないので、作業机の #' + item.issue + ' の行の［EPIC を閉じる］で閉じてください。', 'merged');
    // 小さな PR（#6118）。人間が 🙋 を外した DoD は AI Status が空なので、撮る前とは見分けられる
    if (item.kind !== 'EPIC' && !item.tracker && ((item.status === 'DoD' && !item.hitl && item.aiStatus === 'Running DoD') || o.running === 'verify')) {
        return shut('shooting', 'AI が画面を撮っています', 'ai', 'AI が、前の画面とあとの画面を撮っています。撮り終えると、人間の番になります。', 'ai-turn');
    }
    const small = item.kind !== 'EPIC' && !item.tracker;
    // マージせずに閉じた PR（#6119・D42）。Issue は開いたままのことがある
    const prs = item.prs || [];
    if (small && item.status === 'DoD' && prs.some((p) => p.state === 'MERGED') && !prs.some((p) => p.state === 'OPEN')) {
        return shut('waiting', '本番へ出るのを待っています', 'idle', 'マージに気づきました。することはありません。', 'merged');
    }
    if (small && item.status === 'DoD' && prs.length && prs.every((p) => p.state === 'CLOSED')) {
        return shut('closed', '終わり', 'idle', 'PR #' + prs[0].number + ' は、マージせずに閉じています。答えは送れません。', 'closed');
    }
    const sort = item.screenSort;
    // 「AI が確かめる」PR（#6121）。前と後の画面を見るだけで、答える所は無い
    if (item.status === 'DoD' && item.hitl && sort && sort.kind === 'ai' && sort.shot && (!o.running || o.running === 'resolve-conflict')) {
        return shut('checked', 'AI が確かめた画面', 'idle', '崩れや誤りを、あるべき形に戻しただけの変更なので、答える所はありません。よければ、作業机の［PR を見る］から Approve してマージしてください。自分で確かめて答えたいときは、作業机の［画面の確認に替える］を押してください。', 'checked');
    }
    if (item.status === 'DoD' && item.hitl && sort && sort.kind === 'human' && sort.shot && (!o.running || o.running === 'resolve-conflict')) {
        // 全部［よい］が届いている（#6119）
        if (sort.check && sort.check.state === 'ok') return shut('approve', '人間の番', 'human', '全部「よい」と届いています。確認の画面の［GitHub を開く］か［まだ出さない］で進めてください。' + (sort.check.reply ? 'AI の返事: ' + sort.check.reply : ''), 'already-answered');
        return { key: 'screen', label: '人間の番', tone: 'human', note: '', open: true, code: null, at: null };
    }
    // 答えか PR への書きこみを渡したあと（#6119）
    if (small && !item.hitl && (o.running === 'address-review' || (item.status === 'DoD' && !o.running))) {
        return shut('fixing', 'AI が直し中', 'ai', 'AI が答えを読んで、直しています。終わると、画面を撮り直して、もう一度ここに出ます。', 'ai-turn');
    }
    const closing = '終わるまで、答える所は閉じています。画面は見られます。';
    const t = item.turn && !item.turn.stale ? item.turn : null;
    if (t && t.state === 'checking') return shut('checking', 'AI が確かめ中', 'ai', 'AI が確かめています。' + closing, 'ai-turn', t.at);
    if (t && t.state === 'fixing') {
        const what = [t.pr ? 'PR #' + t.pr : '', t.note || ''].filter(Boolean).join('・');
        return shut('fixing', 'AI が直し中', 'ai', 'AI が直しています' + (what ? '（' + what + '）' : '') + '。' + closing, 'ai-turn', t.at);
    }
    const running = o.running && o.running !== 'resolve-conflict' ? o.running : null;
    const byRow = '作業机の #' + item.issue + ' の行から進めてください。';
    const s = item.status || 'New Item';
    if (!running && (s === 'Icebox' || (s === 'Backlog' && !(item.hitl && item.aiStatus === 'Release Check' && item.designBlock !== item.issue)))) {
        // 設計の順番を待つものは、作業机・EPIC の流れと同じ始め方を出す（Status だけを動かして、設計を飛ばさせない）
        return shut('parked', '止めています', 'idle', 'この EPIC は ' + s + ' に置いてあります。' + (s === 'Backlog' && item.designBlock === item.issue
            ? '設計の順番を待っています。受け入れ基準を合意して、本文に「合意:」の行を書くと始められます。' : '続けるときは、GitHub の Project で Status を In Progress に戻してください。'), 'halted');
    }
    if (!running && ((item.hitl && s !== 'In Progress') || (!item.hitl && epicHalted(item)))) {
        return shut('halted', '人間の番', 'human', (s === 'Blocked' ? '止まっています。理由は Issue のコメントにあります。'
            : s === 'In Progress' ? '子が 1 つも無いので、AI が先へ進めません。' : 'Status が ' + s + ' のままなので、AI が先へ進めません。') + byRow, 'halted');
    }
    // 長く動いていないもの。作業机と EPIC の流れが人間の番に出すので、ここも人間の番にする（#6089）
    const late = (key, note) => shut(key, '人間の番', 'human', note + '止まっているかもしれません。' + byRow, 'ai-turn');
    if (!item.hitl && !running && item.turn && item.turn.stale) return late('checking', 'AI の作業が');
    const handed = !item.hitl && s === 'In Progress' ? item.releaseHandover : null;
    if (handed && handed.stale && !running) return handed.plan ? late('thinking', '理由は届いていますが、') : late('reading', '答えは届いていますが、読み取りが');
    if (handed && handed.plan) return shut('thinking', 'AI が案を考え中', 'ai', 'AI が理由を読んで、代わりの案を考えています。終わると、ここに出ます。', 'ai-turn');
    if (handed) return shut('reading', 'AI が答えを読んでいます', 'ai', '答えは届いています。AI が読んで、先へ進めます。することはありません。', 'ai-turn');
    // 全部に返事が付くまでは、worker が終わっていても「読んでいます」のまま（#6079・D18・D33）
    const reply = item.hitl ? null : item.releaseReply;
    if (reply && reply.left.length) {
        if (reply.stale && !running) return late('reading', '答えは届いていますが、まだ返事の無い所があります。');
        return shut('reading', 'AI が答えを読んでいます', 'ai', '答えは届いています。AI が読んで、1 つずつ返事を書いています。することはありません。', 'ai-turn');
    }
    if (running) return shut('checking', 'AI が確かめ中', 'ai', 'AI が確かめています。' + closing, 'ai-turn');
    if (!item.hitl && item.aiStatus === 'Release Check') return shut('checking', 'AI が確かめ中', 'ai', 'AI が確かめています。' + closing, 'not-release-check');
    const fix = (reply && reply.fix) || [];
    const what = fix.length ? fix.map((x) => (x.id === 'C' ? '気づいたこと' : x.id)).join('・') + ' を直しています（' + fix.map((x) => (x.pr ? 'PR #' + x.pr : '#' + x.issue)).filter((x, i, all) => all.indexOf(x) === i).join('・') + '）。' : 'AI が直しています。';
    // 直しの子が残るあいだは、🙋 が付いていても AI が進める（作業机・EPIC の流れと同じ）
    const sub = item.subIssues || {};
    if (!item.hitl || (item.aiStatus === 'EPIC Decomposed' && sub.completed < sub.total)) return shut('fixing', 'AI が直し中', 'ai', what + closing, 'not-release-check');
    if (item.aiStatus !== 'Release Check') return shut('other', '人間の番', 'human', 'いまは、この画面では答えられません。作業机の #' + item.issue + ' の行のボタンから進めてください。', 'not-release-check');
    if (item.releaseMerge) return shut('approve', '人間の番', 'human', (item.releaseMerge.plan ? '代わりの案が返りました。確認の画面で読んで、' : '全部「よい」と届いています。確認の画面の') + '［GitHub を開く］か［まだ出さない］で進めてください。', 'already-answered');
    return { key: 'human', label: '人間の番', tone: 'human', note: '', open: true, code: null, at: null };
}

/**
 * 会話を読んだあとの番。板だけでは分からない、AI の回・答えがもう届いている回を見分ける。
 * @param {object} turn {@link answerTurn}
 * @param {{human:boolean, reviewed:boolean}} v human は人間の回か、reviewed はこの回の答えが Issue にあるか
 * @returns {object} turn と同じ形。resume は「続きを送る」だけを出す（送るのが途中で失敗した回）
 */
function talkTurn(turn, v) {
    if (!turn.open) return turn;
    if (v.reviewed) {
        return { ...turn, key: 'answered', open: false, resume: true, code: 'already-answered',
            note: 'この回の答えは Issue に届いていますが、AI に渡すところで止まっています。［続きを送る］を押すと、届いている答えで AI が動きます。' };
    }
    if (!v.human) {
        return { ...turn, key: 'ai-round', open: false, code: 'not-release-check',
            note: 'AI の確かめが、途中で止まっています。作業机の行の ⋯ の「AI の回からやり直す」か「確認の結果を書く」で進めてください。' };
    }
    return turn;
}

/**
 * GitHub を読み直して分かった番。板は数分古いことがあるので、閉じた・🙋 が外れたは GitHub のほうを使う（R4）。
 * 返す番の `boardAt` は、そのときの板の時刻。窓は、これより新しい板を見るまで、古い板の番に戻さない（戻すと、断った理由が消える）。
 * @param {object} turn 板から決めた番
 * @param {object|null} item 板の行
 * @param {{closed:boolean, hitl:boolean, boardAt:number}} g closed は Issue が閉じているか、hitl は 🙋 が付いているか
 * @returns {object} 変わらなければ turn
 */
function githubTurn(turn, item, g) {
    if (g.closed) return turn.key === 'closed' ? turn : { ...answerTurn(null, {}), boardAt: g.boardAt };
    if (g.hitl || !item || !item.hitl || turn.tone !== 'human') return turn;
    return { ...answerTurn({ ...item, hitl: false }, {}), boardAt: g.boardAt };
}

/** モニターの HTML に埋め込む関数 */
const TURN_CLIENT_FNS = [answerTurn];

module.exports = { answerTurn, talkTurn, githubTurn, TURN_CLIENT_FNS };
