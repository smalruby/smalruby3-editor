'use strict';
// SPDX-License-Identifier: MIT
/**
 * release-turn.js — 確認の画面の「いまだれの番か・答える所を開けてよいか」の判断の純粋関数（#6076・EPIC #6006 の B4・D5・D19・D22・D44）。
 *
 * 画面（モニター）と、答えを受ける口（release-review-http.js・`POST /delegate`・書きかけの口）が同じ {@link answerTurn} を使う。
 * 画面だけで閉じると、開いたままの画面・ほかの経路から、AI が動いているあいだに答えが届いてしまうため。
 * `TURN_CLIENT_FNS` はモニターへ `fn.toString()` で埋め込むので、**モジュールの外を参照しない**。I/O・時計を持ち込まない。
 */

/**
 * いまだれの番か。CI の失敗・コンフリクト・develop の取りこみでは閉じない（D22）。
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
    if (f) return shut('waiting', '本番へ出るのを待っています', 'idle', 'マージに気づきました。授業の時間の外に、本番に出ます。することはありません。', 'merged');
    if (gone) return shut('closed', '終わり', 'idle', 'この Issue は閉じています。答えは送れません。', 'closed');
    // 子が残ったままマージされた EPIC は、板には残る（作業机の［EPIC を閉じる］・#6080 の D25）
    if (item.epicCloseOffer) return shut('waiting', '本番へ出るのを待っています', 'idle', 'マージに気づきました。授業の時間の外に、本番に出ます。終わっていない子があるかもしれないので、作業机の #' + item.issue + ' の行の［EPIC を閉じる］で閉じてください。', 'merged');
    const closing = '終わるまで、答える所は閉じています。画面は見られます。';
    const t = item.turn && !item.turn.stale ? item.turn : null;
    if (t && t.state === 'checking') return shut('checking', 'AI が確かめ中', 'ai', 'AI が確かめています。' + closing, 'ai-turn', t.at);
    if (t && t.state === 'fixing') {
        const what = [t.pr ? 'PR #' + t.pr : '', t.note || ''].filter(Boolean).join('・');
        return shut('fixing', 'AI が直し中', 'ai', 'AI が直しています' + (what ? '（' + what + '）' : '') + '。' + closing, 'ai-turn', t.at);
    }
    const running = o.running && o.running !== 'resolve-conflict' ? o.running : null;
    if (!item.hitl && item.releaseHandover && item.releaseHandover.plan) {
        return shut('thinking', 'AI が案を考え中', 'ai', item.releaseHandover.stale && !running
            ? '理由は届いていますが、止まっているかもしれません。作業机の #' + item.issue + ' の行から進めてください。'
            : 'AI が理由を読んで、代わりの案を考えています。終わると、ここに出ます。', 'ai-turn');
    }
    if (!item.hitl && !running && item.releaseHandover && item.releaseHandover.stale) {
        return shut('reading', 'AI が答えを読んでいます', 'ai', '答えは届いていますが、読み取りが止まっているかもしれません。作業机の #' + item.issue + ' の行から進めてください。', 'ai-turn');
    }
    if (!item.hitl && item.releaseHandover) return shut('reading', 'AI が答えを読んでいます', 'ai', '答えは届いています。AI が読んで、先へ進めます。することはありません。', 'ai-turn');
    // 全部に返事が付くまでは、worker が終わっていても「読んでいます」のまま（#6079・D18・D33）
    const reply = item.hitl ? null : item.releaseReply;
    if (reply && reply.left.length) {
        return shut('reading', 'AI が答えを読んでいます', 'ai', reply.stale && !running
            ? '答えは届いていますが、まだ返事の無い所があります。止まっているかもしれません。作業机の #' + item.issue + ' の行から進めてください。'
            : '答えは届いています。AI が読んで、1 つずつ返事を書いています。することはありません。', 'ai-turn');
    }
    if (running) return shut('checking', 'AI が確かめ中', 'ai', 'AI が確かめています。' + closing, 'ai-turn');
    if (!item.hitl && item.aiStatus === 'Release Check') return shut('checking', 'AI が確かめ中', 'ai', 'AI が確かめています。' + closing, 'not-release-check');
    const fix = (reply && reply.fix) || [];
    const what = fix.length ? fix.map((x) => (x.id === 'C' ? '気づいたこと' : x.id)).join('・') + ' を直しています（' + fix.map((x) => (x.pr ? 'PR #' + x.pr : '#' + x.issue)).filter((x, i, all) => all.indexOf(x) === i).join('・') + '）。' : 'AI が直しています。';
    if (!item.hitl) return shut('fixing', 'AI が直し中', 'ai', what + closing, 'not-release-check');
    if (item.aiStatus !== 'Release Check') return shut('other', '人間の番', 'human', 'いまは、この画面では答えられません。作業机の #' + item.issue + ' の行のボタンから進めてください。', 'not-release-check');
    if (item.releaseMerge) return shut('approve', '人間の番', 'human', '全部「よい」と届いています。確認の画面の［GitHub を開く］か［まだ出さない］で進めてください。', 'already-answered');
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
