'use strict';
/**
 * human-action.js — モニターの「作業机」で、人間が**何をするか**を決める純粋関数（#2466）。
 *
 * 「人間待ち」を 1 つの札（🙋）でひとまとめにすると、人間の番ではないもの（🚀 after-release・⏳ 待ち）まで
 * 数えてしまい、ボタンもどれも「AI に任せる」になって、押すと何が起きるか分からなかった。
 * ここでは Status・AI Status・Kind・🙋・🧭・子の状態・ラベル・PR・質問から「すること」を 1 つに決め、
 * 動詞のボタンと「押すと: …」の説明、状態の一文を作る。分解済み EPIC は「いま」を 1 つに決め（#2475）、
 * 自律で進んでいる EPIC は人間の番に数えず、任せる前の EPIC は 1 つのボタン「この EPIC を AI に任せる」で子の 🙋 をまとめて外す（親の EPIC はモニターの行の札で見せるので、一文には書かない）。材料はボードの値だけ（追加の GitHub の read をしない）。
 *
 * monitor.js がブラウザへ `fn.toString()` で埋め込むので、どの関数も**モジュールの外を参照しない**
 * （定数も中に持つ。ほかの関数を呼ぶのは、同じく埋め込む関数だけ）。I/O・`Date.now()` は持ち込まない。
 */

/**
 * まだ分解していない EPIC か（#5553）。子の数では決めない: 分解の前に作った Issue が、先に子に付いていることがある。
 * 🧭 が付いていれば分解済み（人間が手で付けたものも）。区切り（Awaiting Continuation）は、🧭 が無ければ分解の途中で止まったもの
 * （リリース確認は 🧭 の付いた EPIC でしか走らない）。AI Status が空の In Progress は、セッションで進めている EPIC なので入れない。
 * 分解の途中で失敗して止まった（Blocked）ものも入れる: 分解はもうある子を残して続きから作れるので、🙋 を外すとやり直す（`epicCut`・#6308）。
 * @param {object} it { kind, labels, status, aiStatus }
 * @returns {boolean}
 */
function epicUnsplit(it) {
    if (!it || it.kind !== 'EPIC' || (it.labels || []).indexOf('🧭 tracking') >= 0) return false;
    const s = it.status || 'New Item';
    if (['New Item', 'Backlog', 'Sprint Backlog', 'Icebox', 'In Progress', 'Blocked'].indexOf(s) < 0) return false;
    if (!it.aiStatus) return s !== 'In Progress';
    return ['Triaging', 'Understanding', 'Discussing', 'Decomposing', 'Awaiting Continuation'].indexOf(it.aiStatus) >= 0;
}

/**
 * 分解の途中で止まった（Blocked）EPIC か（#6308）。🙋 を外すと、子の有無によらず分解をやり直す（`phaseForItem`）。
 * @param {object} it { kind, labels, status, aiStatus }
 * @returns {boolean}
 */
function epicCut(it) {
    return epicUnsplit(it) && it.status === 'Blocked' && ['Decomposing', 'Awaiting Continuation'].indexOf(it.aiStatus) >= 0;
}

/**
 * 分けた EPIC か。Kind=EPIC は 🧭 tracking が無くても、分けた跡があれば分けたとみなす（daemon が次の見まわりで 🧭 を付ける）。
 * @param {object} it { kind, tracker, labels, status, aiStatus, subIssues }
 * @returns {boolean}
 */
function epicSplit(it) {
    return it.aiStatus === 'EPIC Decomposed' || ((it.kind === 'EPIC' || Boolean(it.tracker))
        && (((it.subIssues || {}).total > 0 && !epicUnsplit(it)) || (it.labels || []).indexOf('🧭 tracking') >= 0));
}

/**
 * 🙋 が無くても AI が動けない、分けた EPIC か（#6071）。🧭 の付いたものは `phaseForItem` が null で、daemon がリリース確認へ
 * 入れるのも In Progress / EPIC Decomposed だけ。人間が Status を動かすまで止まったままになる。
 * 始めていないもの（Backlog・Icebox）と、セッションの AI が進めている形（In Progress・AI Status 空）は当てはまらない。
 * @param {object} it board item
 * @returns {boolean}
 */
function epicHalted(it) {
    const s = it.status || 'New Item';
    if (it.kind === 'Task' || ['Backlog', 'Icebox', 'Close', 'Done'].indexOf(s) >= 0) return false;
    const sub = it.subIssues || {};
    // 子の数は本文と一緒に読む。本文を読めていないあいだの 0 件は信じない
    const none = it.agreed != null && !(sub.total > 0);
    // 分解済みなのに子が無い。🧭 は子ができてから付くので、ここだけは 🧭 を見ない
    if (s === 'In Progress') return it.aiStatus === 'EPIC Decomposed' && none && it.agreed !== false;
    if ((it.labels || []).indexOf('🧭 tracking') < 0) return false;
    if (s === 'Blocked') return true;
    // 設計がまだのものは、設計の順番を待つ
    return it.agreed !== false && (none || (sub.total > 0 && sub.completed >= sub.total));
}

/**
 * 止まった EPIC を動かす手順。分けた EPIC は 🙋 を外すだけでは進まない（phaseForItem が null）ので、本当に動き出す手順を書く（#6067）。
 * 分解の途中で止まったもの（`epicCut`）は、🙋 を外すだけで分解をやり直す（#6308）。
 * モニターのツールチップと、daemon が止まったときに書くコメントは、どちらもこの文を使う（#6071）。
 * @param {object} it { kind, status, aiStatus, hitl, labels, agreed, subIssues }。hitl が無ければ、🙋 を外すことは書かない
 * @returns {string}
 */
function restartSteps(it) {
    if (epicCut(it)) {
        // 合意の無いまま分解を始めさせない（D18・M8）
        return '理由を確かめ、' + (it.agreed === false ? '受け入れ基準を合意して、本文に「合意:」の行を書いてから、' : '直したら、')
            + '🙋 を外す。AI が分解をやり直す（もうある子は残す。分解案のコメントがあれば、そのとおりに子を作る）';
    }
    const ai = it.aiStatus || null;
    const sub = it.subIssues || {};
    const noKids = it.agreed != null && !(sub.total > 0);
    const fix = (first) => '理由を確かめ、' + (first || '直したら、') + 'GitHub の Project で Status を ';
    // 「戻す」「戻して 🙋 を外す」
    const then = (te, end) => (it.hitl ? te + ' 🙋 を外す。' : end + '。');
    // 子が残る区切りは、分解の途中で止まったもの（リリース確認の区切りは Blocked にならない）。足りない子のままリリース確認へ進めない
    const cut = ai === 'Decomposing' || (ai === 'Awaiting Continuation' && sub.total > 0 && !(sub.completed >= sub.total));
    if (ai === 'Release Check' || (ai === 'Awaiting Continuation' && !cut)) return fix() + 'In Progress に' + then('戻して', '戻す') + 'AI がリリース確認を続ける';
    if (!noKids && (ai === 'EPIC Decomposed' || sub.total > 0)) {
        // 分けている途中で止まると、子が一部しか無いことがある。分解済みにすると、残りは作られない
        return fix(cut && '子がそろっているかを見て（足りなければ足して）から、')
            + 'In Progress に' + (ai === 'EPIC Decomposed' ? then('戻して', '戻す') : '、AI Status を EPIC Decomposed に' + then('して', 'する'))
            + (sub.total > 0 && sub.completed >= sub.total ? '' : '残りの子が全部済むと、') + 'AI がリリース確認を始める';
    }
    // 合意の無いまま分解を始めさせない（D18・M8）
    return fix(it.agreed === false && '受け入れ基準を合意して、本文に「合意:」の行を書いてから、')
        + 'Sprint Backlog に' + ((it.labels || []).indexOf('🧭 tracking') >= 0 ? 'して、ラベルの 🧭 tracking ' + then('と', 'を外す') : then('して', 'する'))
        + 'AI が分解を始める';
}

/**
 * 番号がいちばん大きい（いちばん新しい）PR。state を渡すと、その様子のものだけから選ぶ（D31）。
 * @param {object[]} prs
 * @param {('OPEN'|'MERGED'|'CLOSED')} [state]
 * @returns {object|null}
 */
function latestPr(prs, state) {
    return (prs || []).filter((p) => p && (!state || p.state === state)).sort((a, b) => b.number - a.number)[0] || null;
}

/**
 * 人間が確かめる PR が、いまどうなっているか（#6166・D32）。開いている PR があれば open、無ければ、いちばん新しい PR が
 * マージか、マージせずに閉じたか。まだ始めていないもの・PR の様子を読めていないものは null（マージしたと言わない・M4）。
 * EPIC は topic → develop の PR（topicPr）を見る。子が残っていて［EPIC を閉じる］を出すもの（epicCloseOffer）は、その行に任せる。
 * @param {object} it board item（settledPr は、前に片づいたマージの番号。開き直した Issue で、それまでの PR を見ないため・D72）
 * @returns {{state:('open'|'merged'|'closed'|null), pr:(object|null)}}
 */
function prFate(it) {
    const none = { state: null, pr: null };
    if (!it || it.kind === 'Task' || ['In Progress', 'Review', 'DoD', 'Blocked'].indexOf(it.status) < 0) return none;
    let prs = it.prs || [];
    if (it.kind === 'EPIC' || it.tracker) {
        if (it.status !== 'In Progress' || it.aiStatus !== 'Release Check' || (it.epicCloseOffer && it.epicCloseOffer.pr)) return none;
        prs = it.topicPr ? [it.topicPr] : [];
    }
    prs = prs.filter((p) => p && !(p.number <= (it.settledPr || 0)));
    const open = latestPr(prs, 'OPEN');
    if (open) return { state: 'open', pr: open };
    const last = latestPr(prs);
    return last && last.state === 'MERGED' ? { state: 'merged', pr: last } : last && last.state === 'CLOSED' ? { state: 'closed', pr: last } : none;
}

/**
 * 人間が Approve して、あとはマージするだけの PR か（M2）。topic 宛ての PR は、🙋 を外すと autopilot がマージするので当てはめない。
 * GitHub の判定（review）を先に見る。push で外れた Approve を、まだ有ると言わないため。
 * @param {object} it board item
 * @param {object|null} pr
 * @returns {boolean}
 */
function prApproved(it, pr) {
    if (!pr || pr.state !== 'OPEN' || /^topic\//.test(String(pr.base || ''))) return false;
    const a = it.hitlAnswered;
    return pr.review ? pr.review === 'APPROVED' : Boolean(a && a.kind === 'review' && a.state === 'APPROVED');
}

/**
 * Approve ずみの行の文。ボタンは替えない（D4）。
 * @param {object} it board item
 * @param {object} pr
 * @returns {string}
 */
function approvedWords(it, pr) {
    const care = it.care && it.care.pr === pr.number ? it.care : null;
    if (care && care.fix === 'running') return 'AI が直しています。直すと Approve が外れます';
    const failed = care && care.fix === 'failed' ? '。AI では直せませんでした' : '';
    if (care ? care.clash : pr.mergeable === 'CONFLICTING') return 'Approve ずみですが、develop とぶつかっています' + failed;
    if (care && care.ci === 'failure') return 'Approve ずみですが、CI が落ちています' + failed;
    return care && care.ci !== 'success' ? 'Approve ずみ。' + careWords(care) : 'Approve ずみ。マージを待っています';
}

/**
 * CI と develop とのぶつかりの理由の 1 行（C1・#6175）。見てよい（CI が通っていて、ぶつかっていない）なら空。
 * 様子は daemon が載せる（pr-care.js の careView）。
 * @param {{ci:(string|null), clash:boolean, fix:(string|null), fixKind:(string|null)}} care
 * @param {boolean} [paused] 一時停止中か。直し始めないので「AI が直します」と言わない（D5）
 * @returns {string}
 */
function careWords(care, paused) {
    const running = care.fix === 'running';
    const clash = running ? care.fixKind === 'conflict' : care.clash;
    if (!running && !clash && care.ci !== 'failure') return care.ci === 'success' ? '' : care.ci === 'pending' ? 'CI が流れています' : 'CI の様子は分かりません';
    return (clash ? 'develop とぶつかっています' : 'CI が落ちています')
        + (running ? '。AI が直しています' : care.fix === 'failed' ? '。AI では直せませんでした' : paused ? '。再開すると AI が直します' : '。AI が直します');
}

/**
 * ⋯ から AI に頼める直し（D13・D14）。小さなタスクの行はぶつかりと CI の失敗、ほかの行はいままでどおりコンフリクトだけ。
 * @param {object} it board item
 * @param {number[]} running 実行中の Issue の番号
 * @returns {('conflict'|'ci'|null)}
 */
function fixOffer(it, running) {
    if (!it || running.indexOf(it.issue) >= 0 || it.status === 'Close' || it.status === 'Done') return null;
    if (it.care) return it.care.fix === 'running' ? null : it.care.clash ? 'conflict' : it.care.ci === 'failure' ? 'ci' : null;
    return (it.prs || []).some((p) => p && p.state === 'OPEN' && p.mergeable === 'CONFLICTING') ? 'conflict' : null;
}

/**
 * 1 件の item で人間がすること（純粋関数）。{@link humanActionBase} の行に、Approve ずみの文を重ねる（M2・#6166）。
 * approved の付いた行は、作業机・流れ・表が文を書きかえない。why は、もとの文の下に出す理由の 1 行（Approve ずみの行は、文の中に両方を書く・D3）。
 * @param {object} it
 * @param {object} [ctx]
 * @returns {object|null} {@link humanActionBase} と同じ形
 */
function humanAction(it, ctx) {
    const a = humanActionBase(it, ctx);
    if (!a || a.kind !== 'check' || !it.hitl || a.prClosed) return a;
    // 小さなタスクの行に、いま見てよいかの理由を添える（C1・D67）。もとの文とボタンは替えない
    const why = it.care && !a.reminder ? careWords(it.care, Boolean(ctx && ctx.paused)) : '';
    if (why) a.why = why;
    const epic = it.kind === 'EPIC' || Boolean(it.tracker);
    // EPIC は「認める」の行だけ。ほかの段の Approve は、確かめを終えたことにならない
    if (epic ? a.act !== 'merge-epic' : ['Review', 'DoD', 'Blocked'].indexOf(it.status) < 0) return a;
    const pr = epic ? it.topicPr : latestPr(it.prs, 'OPEN');
    return prApproved(it, pr) ? Object.assign(a, { state: approvedWords(it, pr), approved: true, why: '' }) : a;
}

/**
 * 1 件の item で人間がすること（純粋関数）。kind は次のどれか:
 * check（確かめる）/ answer（答える）/ go（返事）/ decompose（分解を始めるか決める）/
 * hand（人間の作業）/ start（🙋 なしの Backlog の Issue。AI に始めてもらえる・#3167）/ idle（人間の番ではない）/
 * merged（マージを受け取った。することは無いので、どの欄にも出さない・#6166）/ unread（PR をまだ読めていない。同じく出さない）。
 * 終端（Close / Done）・Icebox は null。
 *
 * act はボタンを押して「行う」を選んだときの操作:
 * open（url を別タブで開く。リリース確認の確認ページもこれ）/ release（確認の結果を書くダイアログ）/
 * delegate（targets の 🙋 を外す）/ resolve（targets[0] の PR のコンフリクトを AI に解消してもらう）/
 * merge-epic（リリース確認が全部 OK の EPIC の topic → develop の PR を daemon が確かめ、通れば GitHub の PR を開く。
 *   Approve とマージは人間が GitHub で行う・#2544・#3259）/
 * close-epic（topic → develop の PR はマージ済みなのに開いたままの EPIC を閉じる・#2544）/ null（ボタンなし）。
 * @param {object} it board item（GET /board の items に humanWait の delegate を重ねたもの）
 * @param {object} [ctx] { kids: object[]（親がこの item の board item）, running: number[], questions: number[], repoUrl: string,
 *   decisions: number（この EPIC の決定待ちの件数）, now: number（ms epoch。いまの humanAction は見ない。マージの時間の注意は無くした・#4297）,
 *   kidsOf: Object<number, object[]>（親の番号 → 子の board item。入れ子の EPIC の人間の番を孫から決めるのに使う・#3179）,
 *   path: number[]（たどってきた EPIC の番号。内部用） }
 * @returns {object|null} { kind, button, happens, state, act, url, targets, epicPhase?, proposalUrl?, mergePr?, mergeHead?, secondary? }
 *   secondary は主ボタンの右の 2 つ目のボタン `{button, act, targets, happens}`（「答えた」「渡すのを取り消す」「確認の画面を開く」「GitHub で Approve してマージする」）
 *   mergePr / mergeHead は merge-epic のボタンがある行だけ: 確かめる PR と topic の SHA（モニターが確かめの結果を覚える鍵）
 *   prClosed は、マージせずに閉じた PR の番号（#6166）。approved は、Approve ずみでマージを待つ行（文を書きかえない目印）
 *   planBack は［まだ出さない］の代わりの案が返った行（#6101）: EPIC の流れと表にも出す、同じ言葉
 *   beforeLook は「人間が先に見る」小さな PR が、いまの版の画面を見る前に止まった行だけ（#6215。答えたあと 🙋 が残った行も）:
 *     作業机・流れ・表が「Approve 待ち」に書きかえない目印
 *   kept は合意の行が無い Backlog の EPIC だけ: 前に作業机に出していた行（⋯ から使う・#6030）
 *   proposalUrl は分解案の確認待ちの EPIC だけ: ⋯ の「分解案を開く」の行き先（分解案のコメントのある Issue）
 *   epicPhase は分解済み EPIC だけ: autonomous（自律で進行中・人間の番ではない）/ before-delegate（任せる前）/
 *   consult（途中の相談）/ final-check（最後の確認）
 */
function humanActionBase(it, ctx) {
    if (!it) return null;
    const c = ctx || {};
    const repo = c.repoUrl || 'https://github.com/smalruby/smalruby3-editor';
    const s = it.status || 'New Item';
    if (s === 'Close' || s === 'Done' || (s === 'Icebox' && !it.design && !(it.designAhead && it.designAhead.human))) return null;
    const ai = it.aiStatus || null;
    const labels = Array.isArray(it.labels) ? it.labels : [];
    const running = c.running || [];
    const questions = c.questions || [];
    const kids = (c.kids || []).filter((k) => k && k.status !== 'Close' && k.status !== 'Done');
    const sub = it.subIssues || {};
    const issueUrl = it.url || repo + '/issues/' + it.issue;
    const openPr = latestPr(it.prs, 'OPEN');
    const prUrl = openPr ? openPr.url || repo + '/pull/' + openPr.number : null;
    const r = (kind, button, happens, state, act, url, targets) => ({
        kind, button: button || null, happens: happens || null, state: state || '', act: act || null,
        url: url || null, targets: targets || [],
    });
    // モニターから頼んだ設計（design.js の designView・#6126）。番はここで決め直さない。会話の設計の印（turn）より先に見る
    if (it.design && it.design.turn !== 'done') {
        if (it.design.turn === 'ai') return r('idle', null, null, it.design.note);
        return it.design.again ? r('check', 'もう一度頼む', 'コンテナの AI が、同じ段をもう一度始める', it.design.note, 'design-ask', null, [it.issue])
            : r('answer', it.design.page ? '案を見て答える' : '様子を見る', '下の「設計中」の枠を開く', it.design.note, 'design-open', null);
    }
    // 案だけを頼んだ設計（design-ahead.js・#6141）。人間の番でなければ、設計を待つ並びの行に出すだけ
    const ahead = it.designAhead;
    if (ahead && ahead.human) return r('check', ahead.ask.label, 'ストーリーの相談のページが開く', ahead.note, 'design-ask', null, [it.issue]);
    const parent = it.parent && it.parent.number != null ? it.parent.number : null;
    const delegateOk = Boolean(it.delegate && it.delegate.ok);
    // 設計がまだの EPIC の番号（自分か、いちばん近い親・#6029）。始めるボタンを出さない
    const undesigned = it.designBlock || null;
    // 子のうち、ゴーサインを待っているもの（Sprint Backlog + 🙋・待ちでもリリース後でもない・動いていない・質問が無い）
    const goKid = (k) => k.status === 'Sprint Backlog' && (k.hitl || k.hitlLabel)
        && k.kind !== 'EPIC' && k.kind !== 'Task' && !k.waiting && (k.labels || []).indexOf('⏳ waiting') < 0
        && (k.labels || []).indexOf('🚀 after-release') < 0 && running.indexOf(k.issue) < 0
        && questions.indexOf(k.issue) < 0 && !undesigned && !(k.delegate && k.delegate.ok === false);
    // 宛て先: 🧱 infra の子は develop 宛て（infra-first）、ほかの EPIC の子は topic 宛て、EPIC に属さないものは develop 宛て
    const isInfra = (x) => (x.labels || []).indexOf('🧱 infra') >= 0;
    // 🧭 が付いていても、Backlog で子が 0 件なら未分解（分解を始めるか決める）。
    // 止まった（Blocked）EPIC も子が 0 件なら未分解として扱い、「止まった」の行に出す（作業机の札と合わせる・#2768）
    // 子があるだけでは分解済みと見ない。レビューの follow-up は Kind=Issue の子になるので、それで Review の行が
    // 「AI が進めています」（idle）に化けて、人間の番の欄から消えていた（#2900）。子の数で見るのは Kind=EPIC か 🧭 だけ
    const epicLike = it.kind === 'EPIC' || Boolean(it.tracker);
    // 🧭 tracker は Kind=EPIC なら分解の前でも付く。分けた跡が無い EPIC に 🙋 があるときは、AI が作っているとは見ない（#6067）
    const split = epicSplit(it);
    // 分解の前に付いた子は、分けた跡ではない（#5553）
    const unsplit = epicUnsplit(it);
    const unsplitWait = it.kind === 'EPIC' && Boolean(it.hitl) && !split && !undesigned;
    const decomposed = ai === 'EPIC Decomposed' || (epicLike && sub.total > 0 && !unsplit) || (Boolean(it.tracker) && s !== 'Backlog' && s !== 'Blocked' && !unsplitWait && !(unsplit && sub.total > 0));
    // 子の数は本文と一緒に読むので、本文を読めていないあいだの 0 件は信じない
    const noKids = it.agreed != null && !(sub.total > 0);
    // 🙋 を外しても AI が動けないもの。番が消えないように、🙋 が無くても人間の番に出す（#6071）
    const halted = epicHalted(it);
    const restart = 'Issue を開く。' + restartSteps(it);

    // マージしたら、実行中・質問・止まったの どれよりも先に、することが無いと決める（M1・D26）
    const fate = prFate(it);
    if (fate.state === 'merged') return r('merged', null, null, 'マージを受け取りました');
    // PR の様子を一度も読めていない（D34）。マージずみかもしれないので、行を出さない
    if (it.prsUnread && it.hitl) return r('unread', null, null, 'まだ GitHub を読めていません');
    // Approve は答えではない。🙋 を外して進めるのではなく、マージを待つ（M2）。topic 宛ての PR は autopilot がマージするので、いままでどおり
    const ha = it.hitlAnswered;
    const hitlAnswered = ha && ha.kind === 'review' && ha.state === 'APPROVED' && openPr && !/^topic\//.test(String(openPr.base || '')) ? null : ha;

    // 小さなタスクの PR の CI の失敗・ぶつかりを直しているあいだは、行を残す（#6120・#6175）
    const fixing = it.hitl && it.care && it.care.fix === 'running';
    if (running.indexOf(it.issue) >= 0 && !fixing) return r('idle', null, null, 'AI が作業中');
    // 印（epic-turn.js・#6030）。AI が確かめ中・直し中・設計中・設計の相談の答え待ち
    const turn = epicLike && it.turn ? it.turn : null;
    // 開いている質問（worker の質問・bin/autopilot-ask の質問・#2565）があれば、Status によらず「答える」。
    // ゴーサインにすると、答えないまま 🙋 が外れて実装が始まってしまう
    if (questions.indexOf(it.issue) >= 0) {
        return r('answer', '答える', '質問の欄を開く。選んだ答えで AI が先へ進む', 'AI の質問への答え待ち', 'answer', null);
    }
    // 設計の相談の答え待ち（M7）。答えは相談のページにあって autopilot からは読めないので、答えたことは「答えた」で知らせてもらう
    if (turn && turn.state === 'asking') {
        return Object.assign(r('answer', '相談のページを開く', '相談のページを開く（別タブ）。答えたら「答えた」を押す', turn.note || '設計の相談の答え待ち', 'open', turn.url || issueUrl), {
            secondary: { button: '答えた', act: 'turn-answered', targets: [it.issue], happens: '「AI の番」に替える。AI が相談のページの答えを読んで続ける（答えを送ってから押す）' },
        });
    }
    // マージ済みなら、確かめの印が残っていても先へ進める（D1）
    if (turn && !(it.epicCloseOffer && it.epicCloseOffer.pr)) {
        const check = turn.state === 'checking' || turn.state === 'fixing';
        const confirming = ai === 'Release Check' || (sub.total > 0 && !unsplit && sub.completed >= sub.total);
        // 途中で落ちた AI の印で、番が消えたままにならないように（D21・D38・D41）
        if (turn.stale) {
            return r('check', 'Issue を見る', 'Issue を開く。AI のセッションが動いているかを確かめ、止まっていれば続きを頼む',
                (check ? '確かめ' : turn.state === 'designing' ? '設計' : '答えの読み取り') + 'が止まっているかもしれません', 'open', issueUrl);
        }
        if (!turn.stale && check) return r('idle', null, null, turn.state === 'fixing' ? 'AI が直し中。済むと人間の番になる' : 'AI が確かめ中。済むと人間の番になる');
        // 合意のあとの相談（D18）では、作る段・確認の行を隠さない
        if (!turn.stale && (((undesigned || !decomposed) && !confirming) || s === 'Blocked')) return r('idle', null, null, turn.state === 'reading' ? 'AI が相談の答えを読んでいます' : 'AI が設計中');
    }
    if (labels.indexOf('🚀 after-release') >= 0) {
        return r('idle', null, null, '🚀 リリース後の作業。' + (parent != null ? '#' + parent + ' を develop に出したら' : 'リリースのあとで')
            + (it.kind === 'Task' ? '予定を見る（Kind=Task）' : ' AI が始める'));
    }
    // 🙋 が付いていても、依存が解けるまでは人間の番にしない（#2970）。待っている番号は daemon が waitingOn に載せる。
    // daemon の理由（waitReason）があればそれに従う（レビューなどの 🙋 に古い ⏳ が残っていても人間の番のまま）。
    // 理由の無い古い daemon では ⏳ を見る
    const depWaiting = it.waitReason ? it.waitReason === 'waiting' : Boolean(it.waiting || labels.indexOf('⏳ waiting') >= 0);
    if (depWaiting) {
        const on = (it.waitingOn || []).map((n) => '#' + n).join('・');
        return r('idle', null, null, '⏳ 先に済ませる Issue（' + (on || 'autopilot-after') + '）を待っている');
    }
    // Kind=Task（#4642・#4644）: 「AI に任せる」では進まない。ゴーサインは、人間が GitHub で 🙋 を外す（#5042）
    if (it.kind === 'Task') {
        return it.hitl || it.hitlLabel
            ? r('hand', 'Issue を開く', 'Issue を開く。Bot のコメントを読み、質問があればコメントで答え、よければ GitHub で 🙋 を外す（AI が行う）。やめるなら閉じる', 'タスク（Kind=Task）。人間の返事を待っている', 'open', issueUrl)
            : r('idle', null, null, 'タスク（Kind=Task）。予定どおりに AI が行う');
    }
    // マージせずに閉じた PR（M3・D30）。どうするかを決めるのは人間なので、行は残す
    if (fate.state === 'closed' && it.hitl) {
        return Object.assign(r('check', 'Issue を見る', 'Issue を開く。やめるなら Issue を閉じる。続けるなら 🙋 を外す（AI が続ける）',
            'PR #' + fate.pr.number + ' は、マージせずに閉じました。やめるなら Issue を閉じる。続けるなら 🙋 を外す', 'open', issueUrl), { prClosed: fate.pr.number });
    }
    // 合意の行が無い Backlog の EPIC は、作り終わっていても設計の順番待ち（#6030・D47）。設計し直してから確認に進むので、人間の番に出さない。
    // いままでのボタンは kept に残し、⋯ から使えるようにする（M11）
    if (epicLike && s === 'Backlog' && undesigned === it.issue && !c.raw) {
        const old = humanAction(it, Object.assign({}, c, { raw: true }));
        return Object.assign(r('decompose', 'Issue を開く', 'Issue を開く。受け入れ基準を合意して、本文に「合意:」の行を書くと始められる', '設計の順番を待っている EPIC', 'open', issueUrl),
            old && old.button && old.kind !== 'decompose' ? { kept: old } : {});
    }
    // EPIC の「いま」（#2475）: 最後の確認 / 途中の相談 / 任せる前 / 自律で進行中 のどれか 1 つ。行に epicPhase を付ける
    const phase = (p, row) => Object.assign(row, { epicPhase: p });
    // topic → develop の PR は merged なのに EPIC が開いたまま（#2544 の予備の口）。開いたままの子は閉じずに残すので、確かめに一覧を出す
    const offer = it.epicCloseOffer;
    if (offer && offer.pr) {
        const openKids = kids.map((k) => '#' + k.issue);
        const kidNote = openKids.length ? '。開いたままの子 ' + openKids.length + ' 件（' + openKids.join('・') + '）は閉じずに残す' : '';
        return phase('final-check', r('check', 'EPIC を閉じる',
            'topic → develop の PR #' + offer.pr + ' はマージ済み。EPIC #' + it.issue + ' を Close にして閉じる（🙋 も外す）' + kidNote,
            'topic → develop の PR #' + offer.pr + ' はマージ済みなのに、EPIC が開いたまま', 'close-epic',
            repo + '/pull/' + offer.pr, [it.issue]));
    }
    // 止まった EPIC（#6067）。確認ページで答えても先へ進まないので、どの段のボタンよりも先に見分ける。
    // 分解を始める前の EPIC は 🙋 を外せば進むので、ふつうの Issue と同じ下の行に任せる
    if (s === 'Blocked' && ((it.hitl && epicLike && (split || epicCut(it))) || halted)) {
        return r('check', 'Issue を見る', restart, it.hitl ? '止まった。理由はコメントにある' : '止まったまま。🙋 を外すだけでは動かない', 'open', issueUrl);
    }
    // リリース確認（#2430）: topic → develop の PR とプレビューで確かめる。確認ページ（artifact）が無いあいだは確認の結果を書くダイアログ
    // 子に開いている質問があれば、どの段階でも隠さない（#2565）。子の質問は子の行に出るので、EPIC の行でもそこを指す
    const askedKids = kids.filter((k) => questions.indexOf(k.issue) >= 0).map((k) => '#' + k.issue).sort();
    const askedNote = askedKids.length ? '子 ' + askedKids.join('・') + ' に答え待ちの質問があります（その行で答えてください）。' : '';
    // 最後の確認で topic → develop の PR が develop とコンフリクトしていると、確かめても develop にマージできない（#2536）。
    // 確かめる前に AI に解消してもらう。押すと daemon が develop を topic に取り込む PR を作る（epic-merge.js の runTopicSync）
    const conflictRow = () => (openPr && openPr.mergeable === 'CONFLICTING'
        ? phase('final-check', r('check', 'コンフリクトを解消してもらう',
            'AI が develop を topic ブランチに取り込む PR を作り、コンフリクトを解消する。CI が通れば topic にマージする。🙋 と Status はそのまま（済んだら最後の確認へ）',
            askedNote + 'PR #' + openPr.number + ' が develop とコンフリクトしている。確かめる前に解消が要る', 'resolve', prUrl, [it.issue]))
        : null);
    // 答えを渡して、AI が続きを始めるのを待っている（#5614）。届いたことと待っている理由を見せ、始める前なら取り消せる
    // In Progress でなければ、待っていても読まれない（phaseForItem が null・#6089）
    if (ai === 'Release Check' && s === 'In Progress' && !it.hitl && it.releaseHandover && !halted) {
        // Issue に書いた答えは、あとから送ったもので置きかえない（#6076）。書く前に戻したときだけ、答えを変えられる
        const undo = it.releaseHandover.plan ? '🙋 を付け直し、「認める」に戻す。書いた理由は Issue に残る' : '🙋 を付け直し、答えを AI に渡す前に戻す。送った答えは残る。' + (it.releaseHandover.read === 'done'
            ? '変えたいことは、次の確認で伝える。そのまま渡すときは、確認の画面の［続きを送る］を押す' : '答えを変えるときは、戻したあと ⋯ の「確認の結果を書く」を使う');
        const got = it.releaseHandover.plan ? '［まだ出さない］の理由' : '答え';
        // 渡してから長く読まれていない（#6030・D38）。人間の番に戻す
        if (it.releaseHandover.stale) {
            return Object.assign(r('check', 'Issue を見る', 'Issue を開く。autopilot が止まっていないかを確かめる', got + 'の読み取りが止まっているかもしれません', 'open', issueUrl),
                { secondary: { button: '渡すのを取り消す', act: 'undo-handover', targets: [it.issue], happens: undo } });
        }
        const at = new Date(it.releaseHandover.at).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
        const h = it.releaseHandover;
        const wait = 'AI が続きを始める順番を待っています' + (c.waitWhy ? '（' + c.waitWhy + '）' : '');
        const now = h.read === 'pending' ? '確認ページの答えを読んで、Issue に書いています'
            : h.read === 'done' ? got + 'は Issue に書きました。' + (h.plan ? 'AI が代わりの案を考えます。' : '') + wait
                : h.read === 'failed' ? '⚠️ 答えを Issue に書けませんでした（' + (h.readError || '理由が分かりません') + '）。続きの作業がもう一度読みます。すぐ試すときは、取り消してから押し直してください。' + wait
                    : wait;
        return phase('final-check', r('handed', '渡すのを取り消す',
            undo,
            got + 'を受け取りました（' + at + '）。' + now,
            'undo-handover', null, [it.issue]));
    }
    // 送った言葉に、返事が付かないまま止まっている（#6079・D33）。人間の番に出す
    if (!it.hitl && it.releaseReply && it.releaseReply.stale && !halted && s !== 'Backlog') {
        return phase('final-check', r('check', 'Issue を見る', 'Issue を開く。autopilot が止まっていないかを確かめる',
            '送った答えに、まだ返事の無い所があります。止まっているかもしれません', 'open', issueUrl));
    }
    if (ai === 'Release Check' && it.hitl) {
        // 確認のあいだに直しの子が増えることがある。残りがあれば「全部」と言わない（#6060）
        const kidsIn = !sub.total ? '' : sub.completed >= sub.total ? '子は全部 topic に入りました（' + sub.completed + '/' + sub.total + ' 済み）。'
            : '子は ' + (sub.completed || 0) + '/' + sub.total + ' 済み。';
        const conflicted = conflictRow();
        // ［まだ出さない］の代わりの案が返っている（#6101）。案を読む前にマージへ進まないよう、先に確認の画面を開いてもらう
        const rm = it.releaseMerge;
        const back = rm && rm.pr && rm.plan ? '代わりの案が返りました。確認の画面で読んでください' : null;
        const view = (happens) => ({ button: '確認の画面を開く', act: 'open-review', targets: [it.issue], happens });
        const readPlan = 'モニターの中に「認める」の画面を開く。AI の案を読んで、［GitHub を開く］か、もう一度［まだ出さない］を選ぶ';
        if (conflicted) {
            return back && s === 'In Progress' ? Object.assign(conflicted, { state: back + '。' + conflicted.state, planBack: back, secondary: view(readPlan) }) : conflicted;
        }
        // daemon がリリース確認を進めるのは In Progress だけ。答えても動かないので、［確かめる］を出さない（#6089）。
        // 人間の答えを待っている所なので、restartSteps と違って 🙋 は残す（外すと、答え終えた確認も AI がまとめ直す）
        if (s !== 'In Progress') return r('check', 'Issue を見る', 'Issue を開く。GitHub の Project で Status を In Progress に戻す。🙋 は外さない（外すと、AI が観点をまとめ直す）。戻すと、確認の続きができる', s + ' / ' + ai + ' のままでは、AI が先へ進めない', 'open', issueUrl);
        const pr = prUrl ? 'PR #' + openPr.number : 'topic → develop の PR';
        // 全部 OK でマージを待っている（#2544）。board の releaseMerge は daemon が release-check の結果から載せる。
        // develop は人間の Approve が必須なので、autopilot はマージしない（#3259）。押すと daemon がトラッカー・PR を
        // 読み直して確かめ、通れば GitHub の PR を開く（ここでは出すかだけを決める）
        if (rm && rm.pr) {
            // 本番へ出す時間はデプロイの側で守るので、いつマージしてもよい（#3886・#4297）。リリースの分類は押したあとの確かめで添える
            const note = '。エディタが変わるものは、授業の時間にマージしても、本番へは授業の時間の外に出る';
            const sha = typeof rm.head === 'string' && rm.head ? '（確かめる topic ' + rm.head.slice(0, 7) + '）' : '';
            const merging = 'autopilot が topic → develop の PR #' + rm.pr + ' を確かめ' + sha + '、通れば PR を新しいタブで開く。'
                + 'Approve とマージは GitHub で人間が行う。マージされたら EPIC #' + it.issue + ' は autopilot が Close にする' + note;
            const key = { mergePr: rm.pr, mergeHead: rm.head || null };
            if (back) {
                return Object.assign(phase('final-check', r('check', '確認の画面を開く', readPlan, back, 'review', null, [it.issue])), key, { planBack: back,
                    secondary: { button: 'GitHub で Approve してマージする', act: 'merge-epic', targets: [it.issue], happens: merging } });
            }
            return Object.assign(phase('final-check', r('check', 'GitHub で Approve してマージする', merging,
                'リリース確認は全部 OK' + (rm.round ? '（round ' + rm.round + '）' : '') + '。本番に出してよければ、GitHub で Approve してマージしてください。まだ出さないときは、確認の画面で理由を書いてください',
                'merge-epic', it.releasePageUrl || null, [it.issue])), key,
                { secondary: view('モニターの中に「認める」の画面を開く。何を出すか・いつ本番に出るか・元に戻せるかを読んで、［GitHub を開く］か［まだ出さない］を選ぶ') });
        }
        // 見て答えるのは、モニターの中の確認の画面（#6075・#6076）。1 回送ると AI が動くので、行に「AI に渡す」は出さない。
        // claude.ai の確認ページと、そこで送った答えを渡す口は ⋯ にある
        if (it.releasePageUrl) {
            return phase('final-check', r('check', '確かめる', 'モニターの中に確認の画面を開く。観点ごとに、合意した絵といまの画面を見比べる。［答えを送る］を 1 回押すと AI が動く',
                askedNote + kidsIn + pr + ' の画面を見比べて、答えてください', 'review', null));
        }
        return phase('final-check', r('check', '確認ページを開く', 'プレビューと ' + pr + ' を開き、確認の結果を書く欄を出す。結果は「確認の結果を書く」か PR のレビューで AI に返す',
            askedNote + kidsIn + '確認ページで答えてください', 'release', it.previewUrl || prUrl));
    }
    // 分解案の確認待ち（#2768）: decompose が分解案をコメントに書き、In Progress / Decomposing のまま 🙋 で待つ。
    // Kind=EPIC は 🧭 tracker と見えるので、分解済みより先に見分けて人間の番のゴーサインにする（材料はボードの値だけ）。
    // decompose が error で止まると Blocked / Decomposing / 🙋 になる。止まった理由を読まずに 🙋 を外させないよう In Progress に限る
    if (s === 'In Progress' && ai === 'Decomposing' && it.hitl && undesigned) {
        return Object.assign(r('check', 'Issue を見る', 'Issue を開く。受け入れ基準を合意して、本文に「合意:」の行を書いてから進める',
            '設計がまだなのに、AI が分解案を書いた', 'open', issueUrl), { proposalUrl: issueUrl });
    }
    if (s === 'In Progress' && ai === 'Decomposing' && it.hitl) {
        return Object.assign(r('go', '分解案で進める',
            delegateOk ? '🙋 を外す。AI が分解案のとおりに sub-issue を作る' : 'Issue を開く。分解案を読んで、よければ GitHub で 🙋 を外す',
            'AI が分解案をコメントに書いた。読んでよければ返事を（直してほしいときはコメントしてから）',
            delegateOk ? 'delegate' : 'open', delegateOk ? null : issueUrl, delegateOk ? [it.issue] : []), { proposalUrl: issueUrl });
    }
    // リリース確認の区切り（#4353）: 分解済みの EPIC でも、🙋 の付いた継続待ちは「続きを始めてもらう」（planDelegate が受ける）。
    // In Progress に限る。区切りの回数の上限で Blocked になったもの（AI Status は Awaiting Continuation のまま）は
    // planDelegate が受けず、「時間切れで区切った」と案内すると止まった理由（上限）を読まずに済ませてしまう
    if (s === 'In Progress' && ai === 'Awaiting Continuation' && it.hitl && decomposed) {
        return phase('final-check', r('go', '続きを始めてもらう', '🙋 を外す。AI がリリース確認を続きから進める',
            'リリース確認を時間切れで区切った。続けてよいかの返事待ち',
            delegateOk ? 'delegate' : 'open', delegateOk ? null : issueUrl, delegateOk ? [it.issue] : []));
    }
    // Backlog に置いた分解済みの EPIC（フォローアップの EPIC・止めた EPIC）は、始める時期を人間が決める。
    // 「AI が進めています」とも、子をまとめて任せる行とも出さない
    if (decomposed && s === 'Backlog') {
        return r('idle', null, null, 'まだ始めていない EPIC（Backlog）。始めるときは、分け方を相談してから Status を In Progress に動かす');
    }
    if (decomposed) {
        const go = kids.filter(goKid).sort((a, b) => a.issue - b.issue);
        const done = (sub.completed || 0) + '/' + (sub.total || 0);
        const decisions = Number(c.decisions) > 0 ? '決定待ち ' + Number(c.decisions) + ' 件（最後にまとめて確認）。' : '';
        // 依存待ち（⏳）の人間の作業は、依存が解けるまで人間の番ではない（#2970）
        const kidWaiting = (k) => Boolean(k.waiting) || (k.labels || []).indexOf('⏳ waiting') >= 0;
        // Kind=Task の子は、Status と 🙋 によらず AI が進めないので、人間の作業に数える（#4642）
        const handKid = (k) => k.kind === 'Task' || (k.kind !== 'EPIC' && k.status === 'Backlog' && Boolean(k.hitl || k.hitlLabel));
        const hands = kids.filter((k) => handKid(k) && !kidWaiting(k))
            .map((k) => '#' + k.issue);
        const handNote = hands.length ? hands.join('・') + ' は人間の作業。' : '';
        if (go.length) {
            const nums = go.map((k) => '#' + k.issue).join('・');
            const infra = go.filter(isInfra).map((k) => '#' + k.issue);
            const to = infra.length === 0 ? '' : infra.length === go.length ? '（🧱 infra なので develop 宛ての PR）' : '（🧱 infra の ' + infra.join('・') + ' は develop 宛ての PR）';
            return phase('before-delegate', r('go', 'この EPIC を AI に任せる',
                '子 ' + go.length + ' 件（' + nums + '）の 🙋 を外す。AI が順に実装して topic にマージし' + to + '、最後の確認だけあなたに返します',
                askedNote + '子 ' + go.length + ' 件があなたの返事待ち（' + done + ' 済み）。任せると最後の確認まで AI が進めます。' + decisions,
                'delegate', null, go.map((k) => k.issue)));
        }
        // 🙋 が付いていて、daemon がリリース確認へ入れられない状態（In Progress / EPIC Decomposed 以外）では、子が済んでも AI は進めない（#6067）。
        // 合意の行が無いと分かっているもの（agreed が false）は、いままでどおり
        const stuck = halted || (it.hitl && epicLike && split && it.agreed !== false && !(s === 'In Progress' && ai === 'EPIC Decomposed' && !noKids))
            ? r('check', 'Issue を見る', restart, s + ' / ' + (ai || 'AI Status 空') + (noKids ? '（子が 0 件）' : '') + ' のままでは、AI が先へ進めない', 'open', issueUrl)
            : null;
        if (sub.total > 0 && sub.completed >= sub.total) {
            const conflicted = conflictRow();
            if (conflicted) return conflicted;
            if (stuck) return stuck;
            const pr = prUrl ? 'PR #' + openPr.number : 'topic → develop の PR';
            return phase('final-check', r('check', 'プレビューで確かめる', pr + ' とプレビューを開く。結果は PR のレビューで返す',
                '子は ' + done + ' 済み。topic のプレビューで成果物を確かめる番', 'open', it.previewUrl || prUrl || issueUrl));
        }
        // 途中の相談: 子のうち、人間が答える・確かめるもの（方針が分かれた・止まった など）。先頭の 1 件を EPIC の行で示す。
        // 🙋 の無い子（topic への自動マージを待つ Review など）は AI の番なので相談にしない。
        // 答えたのに 🙋 が付いたままの子（reminder・#2719）はゴーサインの行になるが、相談に含める
        const consult = kids.filter((k) => k.kind !== 'EPIC' && (k.hitl || k.hitlLabel || questions.indexOf(k.issue) >= 0))
            .map((k) => ({ k, a: humanAction(k, { running, questions, repoUrl: repo }) }))
            .filter((x) => x.a && (x.a.kind === 'answer' || x.a.kind === 'check' || x.a.reminder))
            .sort((a, b) => a.k.issue - b.k.issue);
        if (consult.length) {
            const x = consult[0];
            const n = '#' + x.k.issue;
            const what = x.a.reminder ? n + ': ' + x.a.state
                : x.k.status === 'Blocked' ? n + ' が止まりました（環境の問題など）。理由を確かめてください'
                : x.a.kind === 'answer' ? n + ' で方針が分かれました。選んでください'
                    : n + ': ' + x.a.state;
            const more = consult.length > 1 ? '（ほか ' + consult.slice(1).map((y) => '#' + y.k.issue).join('・') + ' も）' : '';
            return phase('consult', r(x.a.kind, x.a.button, x.a.happens, what + more + '。' + decisions, x.a.act, x.a.url, [x.k.issue]));
        }
        // 入れ子の EPIC の子（#3179）: その子の行が人間の番（リリース確認・質問など）なら、親の行でもそれを示す。
        // 同じ人間の番を 2 回出さないよう、親の行は idle のまま（人間の番は入れ子の EPIC の行で扱う）。
        // 入れ子の EPIC の人間の番は、その子（孫）から決まることがある（任せる前・途中の相談）。その行と同じになるよう、
        // 子の一覧（kidsOf）があれば孫も渡す。sub-issue は木なので巡回しないが、念のため通った EPIC は渡さない
        const kidsOf = c.kidsOf || {};
        const path = (c.path || []).concat([it.issue]);
        const nested = kids.filter((k) => k.kind === 'EPIC')
            .map((k) => ({ k, a: humanAction(k, path.indexOf(k.issue) >= 0 ? { running, questions, repoUrl: repo }
                : { kids: kidsOf[k.issue] || [], kidsOf, path, running, questions, repoUrl: repo }) }));
        const nestedWhat = (a, k) => (a.epicPhase === 'final-check' ? 'リリース確認'
            : a.kind === 'answer' ? '質問への答え' : a.kind === 'go' ? '始めてよいかの返事' : a.kind === 'decompose' ? (k.designBlock ? '設計' : '分解の判断') : '確認');
        // マージを受け取ったもの・まだ読めていないものは、人間の番ではない（#6166）
        const nestedHuman = nested.filter((x) => x.a && ['idle', 'merged', 'unread'].indexOf(x.a.kind) < 0).sort((a, b) => a.k.issue - b.k.issue)
            .map((x) => '#' + x.k.issue + '（入れ子の EPIC）の' + nestedWhat(x.a, x.k));
        const nestedNote = nestedHuman.length ? nestedHuman.join('・') + 'が人間の番（その行で）。' : '';
        // 残りが人間の作業・人間の番の入れ子の EPIC だけなら、AI は進めていない（それぞれの行は人間の番の欄に出る）
        const aiLeft = kids.filter((k) => k.kind !== 'EPIC' && !handKid(k)).length
            + nested.filter((x) => !x.a || x.a.kind === 'idle').length;
        if ((hands.length || nestedHuman.length) && !aiLeft) {
            const rest = (hands.length ? ['人間の作業 ' + hands.join('・')] : []).concat(nestedHuman).join(' と ');
            return phase('autonomous', r('idle', null, null,
                '子は ' + done + ' 済み。残りは' + (hands.length ? '' : ' ') + rest + ' だけ（済んだら最後の確認へ進みます）。' + decisions));
        }
        if (stuck) return stuck;
        if (undesigned) return phase('undesigned', r('idle', null, null, '設計がまだの EPIC（' + done + ' 済み）。受け入れ基準を合意するまで、残りの子は始められない'));
        // topic があると分かるときだけ「topic に自動でマージ」と言う（子が develop へ直接入る EPIC もある・#3179）。
        // 材料はボードの値だけ: EPIC の topic → develop の PR か、topic 宛ての子の PR
        const isTopic = (b) => /^topic\//.test(String(b || ''));
        const hasTopic = (it.prs || []).some((p) => p && isTopic(p.branch || p.headRefName))
            || kids.some((k) => (k.prs || []).some((p) => p && isTopic(p.base || p.baseRefName)));
        return phase('autonomous', r('idle', null, null,
            'AI が進めています（' + done + ' 済み' + (hasTopic ? '・topic に自動でマージ' : '') + '）。'
            + (nestedNote ? nestedNote : '人間の番は最後の確認だけ。') + handNote + decisions));
    }
    // 小さな PR の画面を AI が撮り終えた（#6118）。コンフリクトしていても画面は見られる（D17）。答えたあと 🙋 が残っているものは、下の行が先
    const ss = it.screenSort;
    if (s === 'DoD' && it.hitl && ss && ss.kind === 'human' && ss.shot && !hitlAnswered) {
        const ck = ss.check || {};
        // 全部［よい］が届いている（#6119）。「認める」は EPIC と同じしくみで、押すと daemon が確かめてから PR を開く（#6120）。
        // コンフリクトしていても行は残し、理由を添える（D17）。Approve とマージは人間が GitHub で行う
        if (ck.state === 'ok' && openPr) {
            const trouble = it.care && (it.care.clash || it.care.ci === 'failure' || it.care.fix === 'running');
            const why = trouble ? '直って CI が通ると、マージできます。まだ出さないときは、確認の画面で理由を書いてください' : 'GitHub で Approve してマージしてください。まだ出さないときは、確認の画面で理由を書いてください';
            return Object.assign(r('check', 'GitHub で Approve してマージする', 'autopilot が PR #' + ss.pr + ' の版と CI を確かめ、通れば PR を新しいタブで開く。Approve とマージは GitHub で人間が行う。マージすると、この Issue は終わる',
                '画面は全部「よい」。' + why + (ck.reply ? '（AI の返事: ' + ck.reply + '）' : ''), 'merge-epic', null, [it.issue]), { mergePr: ss.pr, mergeHead: openPr.head || null, small: true,
                secondary: { button: '確認の画面を開く', act: 'open-review', targets: [it.issue], happens: 'モニターの中に「認める」の画面を開く。何を出すか・いつ本番に出るか・元に戻せるかを読んで、［GitHub を開く］か［まだ出さない］を選ぶ' } });
        }
        if (ck.state !== 'ok') return r('check', '画面を見る', 'モニターの中に確認の画面を開く。前の画面と、あとの画面が並ぶ',
            (ck.state === 'sent' ? '答えは届いているが、AI に渡すところで止まった。画面の［続きを送る］で進む'
                : (ck.again || []).length ? ck.again.join('・') + ' を、もう一度見て答える' : '画面が変わる。前と後を見て答える'), 'screen', null, [it.issue]);
    }
    // AI が前と後の画面を確かめた、崩れの直し（#6121）。Approve とマージは GitHub で行う。コンフリクトしても行は残す（D17）
    if (s === 'DoD' && it.hitl && ss && ss.kind === 'ai' && ss.shot && openPr && !hitlAnswered) {
        return r('check', 'PR を見る', 'PR #' + ss.pr + ' の版を確かめて、新しいタブで開く。よければ GitHub で Approve してマージする。直してほしいときは、PR に書いて 🙋 を外す',
            // 撮った版より進んでいる（撮り直しに移るまでのあいだ・一時停止のあいだ）。途中の版でマージを頼まない（D16）
            (openPr.head && String(openPr.head).slice(0, 7) !== ss.shot ? 'PR の版が進みました。AI が画面を確かめ直すまで、マージを待ってください'
                : 'PR の Approve 待ち。AI が画面を確かめた（' + (ss.before ? '前と後あり' : '後だけ') + '）'), 'screen-pr', prUrl);
    }
    // 画面を撮る段が長く動いていない（daemon が shotStale を載せる・#6118）。番が消えたままにならないように出す
    if (s === 'DoD' && !it.hitl && it.shotStale) {
        return r('check', 'Issue を見る', 'Issue を開く。autopilot が止まっていないかを確かめる', '画面を撮るのが止まっているかもしれません', 'open', issueUrl);
    }
    // PR が base とコンフリクトしていると、レビューしてもマージできない。まず AI に解消してもらう（#2524）。
    // worker が走っていれば上で idle になっている。
    // 小さなタスクの行（care がある）は、もとのボタンを残し、AI が自分で直す（C1・C2）
    if (!it.care && openPr && openPr.mergeable === 'CONFLICTING' && (s === 'Review' || s === 'DoD' || it.hitl)) {
        const back = s === 'Review' ? 'レビュー' : s === 'DoD' ? '動作の確認（DoD）' : 'いまの作業';
        return r('check', 'コンフリクトを解消してもらう',
            'AI が base を取り込んでコンフリクトを解消し、push する。🙋 と Status はそのまま（済んだら' + back + 'へ）',
            'PR #' + openPr.number + ' が base とコンフリクトしている', 'resolve', prUrl, [it.issue]);
    }
    // 「人間が先に見る」PR が、いまの版の画面を見る前に Review で止まった（#6215）。まだマージを頼まない。
    // 全部［よい］でも、見た版より PR が進んでいれば（コンフリクトの解消など）同じ（🙋 を外すと、撮り直しへ進む）
    const seen = ss && ss.shot && ss.check && ss.check.state === 'ok' && !(openPr && openPr.head && String(openPr.head).slice(0, 7) !== ss.shot);
    const beforeLook = Boolean(s === 'Review' && it.hitl && openPr && ss && ss.pr === openPr.number && ss.kind === 'human' && !seen);
    // 答えたのに 🙋 が付いたまま（#2719）: 最後に 🙋 が付いたあとに人間がコメント・レビューしたのに、Issue と PR の
    // 両方に 🙋 が残っている（daemon が hitlAnswered を載せる）。自動では外さない（I2）。その場で外すボタンを出す。
    // 人間の作業（Backlog）は人間が自分でコメントするのがふつうなので出さない
    const answered = it.hitl && hitlAnswered && (s !== 'Backlog' || ai === 'Discussing') ? hitlAnswered : null;
    if (answered) {
        const what = answered.kind === 'review'
            ? (answered.state === 'CHANGES_REQUESTED' ? 'Request changes' : answered.state === 'APPROVED' ? '承認' : 'レビューのコメント')
            : 'コメント';
        const where = answered.face === 'pr' ? 'PR' : 'Issue';
        const state = '答えたあと 🙋 が付いたまま — 外すと再開します（' + where + ' に' + what + 'があります）';
        const row = delegateOk
            ? r('go', '🙋 を外して再開する', '🙋 を外す。AI が次の作業（' + (it.delegate.nextPhase || '次のフェーズ') + '）を始める',
                state, 'delegate', null, [it.issue])
            : r('check', '答えを見る', '答えた場所を開く。済んでいれば GitHub で 🙋 を外すと AI が先へ進む',
                state, 'open', answered.url || prUrl || issueUrl);
        return Object.assign(row, { reminder: true }, beforeLook ? { beforeLook } : {});
    }
    if (beforeLook) {
        return Object.assign(r('check', 'PR を見る', 'PR #' + openPr.number + ' を開く。指摘か相談に答えて 🙋 を外すと、AI が続ける。画面の確認は、このあと',
            'AI が途中で止まった。画面の確認はまだ。PR の指摘か相談に答えて 🙋 を外すと、［画面を見る］へ進む', 'open', prUrl), { beforeLook });
    }
    if (s === 'Review' || s === 'DoD') {
        const what = s === 'Review' ? 'あなたのレビュー待ち' : '動作の確認（DoD）待ち';
        const pr = prUrl ? 'PR #' + openPr.number : 'Issue';
        return r('check', prUrl ? 'PR を見る' : 'Issue を見る', pr + ' を開く。OK なら 🙋 を外すと AI が先へ進む',
            (prUrl ? 'PR #' + openPr.number + ' が' : '') + what, 'open', prUrl || issueUrl);
    }
    if (s === 'Blocked') {
        return r('check', 'Issue を見る', 'Issue を開く。止まった理由を確かめ、直したら 🙋 を外す', '止まった。理由はコメントにある', 'open', issueUrl);
    }
    if (ai === 'Discussing' || labels.indexOf('🔬 spike') >= 0) {
        return r('answer', '答える', 'Issue を開く。AI の質問にコメントで答え、🙋 を外すと AI が続ける', '要件の相談中。あなたの答え待ち', 'open', issueUrl);
    }
    if (ai === 'Awaiting Continuation') {
        return r('go', '続きを始めてもらう', '🙋 を外す。AI が残りの作業を続ける', '時間切れで区切った。続けてよいかの返事待ち',
            delegateOk ? 'delegate' : 'open', delegateOk ? null : issueUrl, delegateOk ? [it.issue] : []);
    }
    // 設計がまだの EPIC と、まだ始めていないその子（#6029）。設計の順番を待つものなので、人間の番に数えない
    if (undesigned && epicLike && (s === 'Backlog' || s === 'Sprint Backlog' || s === 'New Item')) {
        return r('decompose', 'Issue を開く', 'Issue を開く。受け入れ基準を合意して、本文に「合意:」の行を書くと始められる', '設計の順番を待っている EPIC', 'open', issueUrl);
    }
    if (undesigned && (s === 'Sprint Backlog' || s === 'New Item' || (s === 'Backlog' && !(it.hitl || it.hitlLabel)))) {
        return r('idle', null, null, '設計がまだの EPIC #' + undesigned + ' の子。合意するまで始められない');
    }
    if (s === 'Backlog' && it.kind === 'EPIC') {
        // daemon（planDelegate）が受けないとき（🧭 が付いているなど）は、押しても断られるので Issue を見てもらう（#2862）
        if (it.delegate && it.delegate.ok === false) {
            return r('decompose', 'Issue を開く', 'Issue を開く。AI に任せられない理由（' + (it.delegate.code || '?') + '）を確かめ、GitHub で Sprint Backlog へ動かす',
                'まだ分解していない EPIC', 'open', issueUrl);
        }
        return r('decompose', '分解を始めてもらう', 'Sprint Backlog へ動かす。AI が sub-issue に分け、設計で迷うところは質問として返す',
            'まだ分解していない EPIC', 'delegate', null, [it.issue]);
    }
    // triage が「いまは進めない」と置いた Backlog の Issue（🙋 なし・#3167）。人間が始めてよいと決めたら Sprint Backlog へ動かして
    // AI に渡す（daemon の planDelegate の start）。人間の番ではないので、作業机ではたたんだ欄に出して数えない（forYouModel の start）
    if (s === 'Backlog' && it.kind !== 'EPIC' && !(it.hitl || it.hitlLabel) && !it.tracker && labels.indexOf('🧭 tracking') < 0 && ai !== 'Discussing') {
        const to = parent != null && !isInfra(it) ? 'topic 宛て' : 'develop 宛て';
        return r('start', 'AI に始めてもらう', 'Sprint Backlog へ動かす。AI が実装して ' + to + 'の PR を作る',
            'triage が「いまは進めない」と Backlog に置いた。始めてよければ AI に渡す', 'delegate', null, [it.issue]);
    }
    if (s === 'Backlog') {
        return r('hand', 'Issue を開く', 'Issue を開く。済んだら GitHub で閉じる', '人間が行う作業', 'open', issueUrl);
    }
    // 🙋 を外せない（planDelegate が受けない）ときはゴーサインにしない。押しても失敗するだけなので、Issue を見てもらう
    if (s === 'Sprint Backlog' && it.hitl && !(it.delegate && it.delegate.ok === false)) {
        if (it.kind === 'EPIC') {
            return r('go', '分解を始めてもらう', '🙋 を外す。AI が sub-issue に分け、設計で迷うところは質問として返す', '始めてよいかの返事待ち', 'delegate', null, [it.issue]);
        }
        const to = parent != null && !isInfra(it) ? 'topic 宛て' : 'develop 宛て';
        return r('go', '実装を始めてもらう', '🙋 を外す。AI が実装して ' + to + 'の PR を作る',
            (parent != null ? '' : 'EPIC に属さない。') + '始めてよいかの返事待ち', 'delegate', null, [it.issue]);
    }
    if (it.hitl && delegateOk) {
        return r('go', '先へ進めてもらう', '🙋 を外す。AI が次の作業（' + (it.delegate.nextPhase || '次のフェーズ') + '）を始める',
            (ai ? ai + ' で止まっている' : s + ' で止まっている'), 'delegate', null, [it.issue]);
    }
    if (it.hitl) return r('check', 'Issue を見る', 'Issue を開いて、何を待っているかを確かめる',
        'AI が止まっている。何を待っているかは Issue にある（' + s + (ai ? ' / ' + ai : '') + '）', 'open', issueUrl);
    return r('idle', null, null, '待っている');
}

/**
 * 「作業机」の人間待ちを、すること ごとの欄に分ける（純粋関数）。
 * 欄の順は 確かめる → 答える → ゴーサイン → 分解 → 人間の作業。欄の中は優先度（P0 → P3）→ 番号の小さい順。
 * 人間の番ではないもの（idle）は数えず、最後にたたんで出す。EPIC の行のゴーサインにまとめた子は、
 * 子の行として重ねて出さない。質問の行（monitor-inbox.js の `questions`）に出している Issue は出さない。
 * @param {object} board GET /board の応答（items / humanWait / running / monitorQuestions / repo）
 * @param {object} [opts] { repoUrl, now }
 * @returns {{sections: object[], idle: object[], start: object[], folded: object[], counts: {total:number, check:number, answer:number, go:number, hand:number}}}
 *   folded は途中の相談で EPIC の行にたたんだ子の行。start は 🙋 なしの Backlog の Issue（「AI に始めてもらう」・#3167）。人間の番ではないので数えない
 */
function forYouModel(board, opts) {
    const d = board || {};
    const o = opts || {};
    const items = (d.items || []).filter(Boolean);
    const byIssue = {};
    for (const it of items) byIssue[it.issue] = it;
    const running = (d.running || []).map((x) => x.issue);
    const asked = (d.monitorQuestions || []).filter((q) => q && q.status !== 'answered').map((q) => q.issue);
    const source = Array.isArray(d.humanWait)
        ? d.humanWait.filter(Boolean).map((h) => Object.assign({}, byIssue[h.issue] || {}, h))
        : items.filter((it) => it.hitl && it.status !== 'Close' && it.status !== 'Done');
    // 子にも humanWait の delegate（🙋 を外せるか）を重ねる。外せない子は EPIC のゴーサインに入れない
    const delegateOf = {};
    for (const h of Array.isArray(d.humanWait) ? d.humanWait : []) if (h && h.delegate) delegateOf[h.issue] = h.delegate;
    const kidsOf = {};
    for (const it of items) {
        const p = it.parent && it.parent.number != null ? it.parent.number : null;
        if (p != null) (kidsOf[p] = kidsOf[p] || []).push(delegateOf[it.issue] ? Object.assign({}, it, { delegate: delegateOf[it.issue] }) : it);
    }
    // EPIC の決定待ちの件数（epicGroups の pendingDecisions。最後にまとめて確認する）
    const decisionsOf = {};
    for (const g of Array.isArray(d.epicGroups) ? d.epicGroups : []) if (g && g.epic != null) decisionsOf[g.epic] = g.pendingDecisions || 0;
    const rank = (p) => ({ P0: 0, P1: 1, P2: 2, P3: 3 }[p] == null ? 4 : { P0: 0, P1: 1, P2: 2, P3: 3 }[p]);
    const prio = (it) => (it.effectivePriority && it.effectivePriority.priority) || it.priority || null;
    const whyOf = {};
    for (const w of (d.schedule && d.schedule.waiting) || []) if (w) whyOf[w.issue] = w.why;
    const rows = [];
    const toRow = (it, a) => Object.assign({
            issue: it.issue, title: it.title || '', url: it.url || null, priority: prio(it),
            parent: it.parent && it.parent.number != null ? it.parent.number : null,
            isEpic: it.kind === 'EPIC' || Boolean(it.tracker), later: Boolean(it.later),
            delegate: it.delegate || null, previewUrl: it.previewUrl || null,
            // PR の番号も行に出し、探す欄で PR の番号から引けるようにする
            prs: (it.prs || []).filter((p) => p && p.number != null && p.state !== 'CLOSED')
                .map((p) => ({ number: p.number, state: p.state || null, branch: p.branch || p.headRefName || null })),
        }, a);
    for (const it of source) {
        if (asked.indexOf(it.issue) >= 0) continue;
        const a = humanAction(it, {
            kids: kidsOf[it.issue] || [], kidsOf, running, paused: Boolean(d.paused), questions: asked, repoUrl: o.repoUrl, decisions: decisionsOf[it.issue] || 0, now: o.now,
        });
        if (!a) continue;
        rows.push(toRow(it, a));
    }
    // 渡した答えを AI が読むのを待っている EPIC（#5614）。人間の番ではないので数えない
    for (const it of items) {
        if (!it.releaseHandover || it.hitl || running.indexOf(it.issue) >= 0 || rows.some((w) => w.issue === it.issue)) continue;
        const a = humanAction(it, { kids: kidsOf[it.issue] || [], running, questions: asked, repoUrl: o.repoUrl, now: o.now, waitWhy: whyOf[it.issue] });
        if (a && (a.kind === 'handed' || a.kind === 'check')) rows.push(toRow(it, a));
    }
    // 🙋 の無い EPIC でも、設計の相談の答え待ち・止まっているかもしれない印（#6030）と、AI が動けないもの（#6071）は人間の番
    for (const it of items) {
        const waiting = (it.design && it.design.turn === 'human') || (it.designAhead && it.designAhead.human) || (it.turn && (it.turn.state === 'asking' || it.turn.stale)) || (!it.hitl && it.releaseReply && it.releaseReply.stale) || (!it.hitl && it.shotStale);
        if (!(waiting || epicHalted(it)) || asked.indexOf(it.issue) >= 0 || rows.some((w) => w.issue === it.issue)) continue;
        const a = humanAction(it, { kids: kidsOf[it.issue] || [], kidsOf, running, questions: asked, repoUrl: o.repoUrl, now: o.now });
        if (a && (a.kind === 'check' || a.kind === 'answer')) rows.push(toRow(it, a));
    }
    // 🙋 なしの Backlog の Issue（#3167）: 人間の番ではない（humanWait に無い）が、始めてよければ AI に渡せる。
    // たたんだ「AI に始めてもらえる」の欄に出し、件数には入れない
    const inSource = {};
    for (const it of source) inSource[it.issue] = true;
    const start = [];
    for (const it of items) {
        if (inSource[it.issue] || asked.indexOf(it.issue) >= 0 || it.status !== 'Backlog') continue;
        const a = humanAction(it, { running, questions: asked, repoUrl: o.repoUrl, now: o.now });
        if (a && a.kind === 'start') start.push(toRow(it, a));
    }
    // EPIC の行にまとめた子（任せる前のゴーサイン・途中の相談）は、子の行として重ねない
    const folded = [];
    for (const w of rows) {
        if (w.isEpic && (w.epicPhase === 'before-delegate' || w.epicPhase === 'consult')) for (const n of w.targets) if (n !== w.issue) folded.push(n);
    }
    const shown = rows.filter((w) => folded.indexOf(w.issue) < 0);
    // 途中の相談にたたんだ子の行。作業机（monitor-desk.js）は EPIC の行の代わりにこちらを出す（#6028）
    const consulted = rows.filter((w) => w.isEpic && w.epicPhase === 'consult').reduce((a, w) => a.concat(w.targets), []);
    const foldedRows = rows.filter((w) => consulted.indexOf(w.issue) >= 0);
    const order = (a, b) => rank(a.priority) - rank(b.priority) || a.issue - b.issue;
    const SECTIONS = [
        { kind: 'check', verb: '確かめる', why: 'できたものを、プレビューや PR で見て OK / NG を返す' },
        { kind: 'answer', verb: '答える', why: 'AI の質問・相談への答えを待っている' },
        { kind: 'go', verb: '返事をする', why: '作業の中身は決まっている。始めてよいかだけを決める' },
        { kind: 'decompose', verb: '分解を始めるか決める', why: 'まだ分けていない EPIC。始めると AI が sub-issue に分ける' },
        { kind: 'hand', verb: '人間の作業', why: 'AI にはできない作業。済んだら閉じる' },
        { kind: 'handed', verb: 'AI に渡した', why: '答えは届いている。AI が続きを始めるまでは取り消せる' },
    ];
    const sections = SECTIONS.map((s) => Object.assign({}, s, { rows: shown.filter((w) => w.kind === s.kind).sort(order) }))
        .filter((s) => s.rows.length);
    const idle = shown.filter((w) => w.kind === 'idle').sort(order);
    const n = (k) => shown.filter((w) => w.kind === k).length;
    const counts = { check: n('check'), answer: n('answer'), go: n('go') + n('decompose'), hand: n('hand') };
    counts.total = counts.check + counts.answer + counts.go + counts.hand;
    return { sections, idle, start: start.sort(order), folded: foldedRows, counts };
}

/**
 * 文の中の `#N` を、別タブで Issue / PR を開くリンクにした HTML（純粋関数）。ほかの文字はエスケープする。
 * GitHub は `/issues/N` を PR にも転送するので、PR の番号も同じ URL で開ける。
 * @param {string} text
 * @param {string} repoUrl `https://github.com/<owner>/<repo>`
 * @returns {string}
 */
function linkIssueRefs(text, repoUrl) {
    const e = (s) => String(s == null ? '' : s).replace(/[&<>"']/g,
        (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
    const base = repoUrl || 'https://github.com/smalruby/smalruby3-editor';
    return String(text == null ? '' : text).split(/(#\d+)/).map((part) => (/^#\d+$/.test(part)
        ? '<a class="ilink" href="' + e(base + '/issues/' + part.slice(1)) + '" target="_blank" rel="noopener">' + e(part) + '</a>'
        : e(part))).join('');
}

/**
 * 行の targets の 🙋 を 1 件ずつ外してもらう（「この EPIC を AI に任せる」・#2475）。順に送り、1 件が失敗しても残りは送る。
 * I/O は post で受ける（モニターでは `POST /delegate`）。
 * @param {number[]} targets
 * @param {function(number): Promise<object>} post 1 件を任せる（失敗は throw）
 * @returns {Promise<{ok: number[], failed: {issue:number, error:string}[], nextPhase: (string|null)}>}
 */
async function delegateTargets(targets, post) {
    const out = { ok: [], failed: [], nextPhase: null };
    for (const n of targets || []) {
        try {
            const j = await post(n);
            out.ok.push(n);
            if (j && j.nextPhase && !out.nextPhase) out.nextPhase = j.nextPhase;
        } catch (e) {
            const f = { issue: n, error: (e && e.message) || String(e) };
            // 「いまはできない」の断り（処理中など・応答の notNow）は印を残す。モニターは「一覧で見る」を付けない（#3026）
            if (e && e.body && e.body.notNow === true) f.notNow = true;
            out.failed.push(f);
        }
    }
    return out;
}

/** ブラウザへ埋め込む関数（monitor.js の SHARED_CLIENT_FNS） */
const HUMAN_ACTION_CLIENT_FNS = [
    epicUnsplit, epicCut, epicSplit, epicHalted, restartSteps, latestPr, prFate, prApproved, approvedWords, careWords, fixOffer, humanActionBase, humanAction, forYouModel, linkIssueRefs, delegateTargets,
];

module.exports = { epicUnsplit, epicCut, epicSplit, epicHalted, restartSteps, latestPr, prFate, prApproved, careWords, fixOffer, humanAction, forYouModel, linkIssueRefs, delegateTargets, HUMAN_ACTION_CLIENT_FNS };
