'use strict';
/**
 * host-turn.js — ホストの手が要るもの（外の人の文で止まった・ホストへの頼み・人間の push）が、いまだれの番かの判断の純粋関数
 * （#6032・EPIC #5985 の M9）。
 *
 * 材料は、Issue の会話と記録（{@link hostThreadQuery} の応答）と板の item。結果を daemon が板の item の `host` に載せ、画面はそれだけを見る。
 * 外の人の文は、ここで書いた時刻だけにして捨てる（画面にも、GitHub に書く文にも出さない）。
 *
 * 引き取ったことは、外の人の文で止まったものでは Status（ホストの AI が In Progress にする）、どの種類でも Bot のコメントの目印
 * {@link hostMark} で分かる。頼みと push は、🙋 を外すと autopilot が再開してしまうので、Status では引き取れない。
 *
 * I/O・`Date.now()` は持ち込まない。
 */
const { HITL_LABEL, isAutopilotBot, isTrustedHuman } = require('./phases');
const { HOST_ONLY_LABEL, OUTSIDE_TEXT_MARKER, isTrustedWriter, parseOutsideBlockBody } = require('./outside-text');
const { latestHostAsk } = require('./task-issues');

/** ホストの AI が引き取った（working）・済ませた（done）を知らせるコメントの 1 行目。Bot の名義のものだけを信じる */
const hostMark = (state) => `<!-- autopilot-host-turn state=${state} -->`;
const HOST_MARK_RE = /^<!-- autopilot-host-turn state=(working|done) -->/;
/** worker が、workflow のファイルの差分を書くコメント（prompts/parts/workflow-files.md） */
const PROTECTED_DIFF_MARKER = '<!-- autopilot-protected-diff -->';
const HOST_ASK_TEXT = '**🖥 autopilot からホストへの頼み**';

/** ホストの AI が引き取ったあとの Status */
const TAKEN = new Set(['In Progress', 'Review', 'DoD']);
const ENDED = new Set(['Close', 'Done']);

const OUTSIDE_TITLE = '外の人が作った Issue';
const UNKNOWN_TITLE = '作った人を確かめられない Issue';

const WHO = 'author{__typename login ... on Bot{databaseId}}';
const PR_FIELDS = `number state isDraft isCrossRepository reviewDecision createdAt ${WHO} commits(last:1){nodes{commit{committedDate}}}`;

/**
 * Issue の会話と、ラベル・Status の記録を読む GraphQL。めったに無いものだけを読むので、板の材料の問い合わせとは分ける。
 * @param {string} repo `owner/name`
 * @param {number[]} issues
 * @returns {string}
 */
function hostThreadQuery(repo, issues) {
    const [owner, name] = repo.split('/');
    return `query{repository(owner:"${owner}",name:"${name}"){ ${issues.map((n) => `i${n}: issue(number:${n}){ number state lastEditedAt ${WHO} `
        + 'projectItems(first:10){nodes{project{number} fieldValueByName(name:"Status"){... on ProjectV2ItemFieldSingleSelectValue{name}}}} '
        + `labels(first:50){nodes{name}} comments(last:60){nodes{createdAt lastEditedAt url body ${WHO}}} `
        + 'timelineItems(last:60,itemTypes:[LABELED_EVENT,UNLABELED_EVENT,PROJECT_V2_ITEM_STATUS_CHANGED_EVENT]){nodes{__typename '
        + '... on LabeledEvent{createdAt label{name}} ... on UnlabeledEvent{createdAt label{name}} '
        + '... on ProjectV2ItemStatusChangedEvent{createdAt status project{number}}}} '
        + `closedByPullRequestsReferences(first:10){nodes{${PR_FIELDS}}} } `
        // base が develop でない PR は上の一覧に出ないので、autopilot の枝の PR と、枝の最後のコミットも見る
        + `h${n}: pullRequests(headRefName:"topic/autopilot-${n}",states:OPEN,first:5){nodes{${PR_FIELDS}}} `
        + `b${n}: ref(qualifiedName:"refs/heads/topic/autopilot-${n}"){target{... on Commit{committedDate}}}`).join(' ')} }}`;
}

/** 外の人の文があった、ほかの Issue・PR の書いた人と時刻を読む GraphQL（文は頼まない） */
function hostOtherQuery(repo, numbers) {
    const [owner, name] = repo.split('/');
    const talk = `__typename number lastEditedAt ${WHO} comments(last:60){nodes{createdAt lastEditedAt ${WHO}}}`;
    return `query{repository(owner:"${owner}",name:"${name}"){ ${numbers.map((n) => `o${n}: issueOrPullRequest(number:${n}){ `
        + `... on Issue{${talk}} ... on PullRequest{${talk} reviews(last:60){nodes{createdAt lastEditedAt ${WHO}}}} }`).join(' ')} }}`;
}

const nodes = (c) => ((c && c.nodes) || []).filter(Boolean);
const ms = (iso) => Date.parse(iso || '') || 0;
const wrote = (x) => Math.max(ms(x.createdAt), ms(x.lastEditedAt));

/** 権限を引く人（書いた人の全部） */
function hostAuthors(threads) {
    const prs = (t) => [...nodes(t.closedByPullRequestsReferences), ...(t.headPrs || [])];
    return (threads || []).filter(Boolean).flatMap((t) => [t, ...nodes(t.comments), ...nodes(t.reviews), ...prs(t)]).map((x) => x.author).filter(Boolean);
}

/** 外の人が最後に書いた（書きかえた）時刻。無ければ 0 */
function outsideWroteAt(thread, permissions) {
    if (!thread) return 0;
    return Math.max(0, ...[thread, ...nodes(thread.comments), ...nodes(thread.reviews)].filter((x) => !isTrustedWriter(x.author, permissions)).map(wrote));
}

/** 外の人の文で止まった時刻。ラベルを付けた時刻、読めなければ止めた説明のコメントの時刻。分からなければ 0 */
function outsideStopAt(thread) {
    const on = nodes(thread.timelineItems).filter((e) => e.__typename === 'LabeledEvent' && e.label && e.label.name === HOST_ONLY_LABEL).map((e) => ms(e.createdAt));
    const told = nodes(thread.comments).filter((c) => isAutopilotBot(c.author) && c.body.startsWith(OUTSIDE_TEXT_MARKER)).map((c) => ms(c.createdAt));
    return Math.max(0, ...on) || (told.length ? told[told.length - 1] : 0);
}

/**
 * してほしいことのコメント: 止まったあとに、書きこみの権限がある人間が書いたものだけ（D29）。モニターの案内と bin/host-request が同じものを使う。
 * @param {object} thread
 * @param {object} permissions login → 権限
 * @returns {object[]} 古い順
 */
function humanRequests(thread, permissions) {
    const at = outsideStopAt(thread);
    return at ? nodes(thread.comments).filter((c) => ms(c.createdAt) > at && isTrustedHuman(c.author, permissions) && c.body.trim()) : [];
}

/** 会話を読むか。ホストの手が要るかもしれないものだけにして、GitHub の予算を使わない */
function wantsHostThread(item, asked) {
    if (!item || ENDED.has(item.status)) return false;
    return asked || (item.labels || []).includes(HOST_ONLY_LABEL) || Boolean(item.hitl && (item.status === 'Blocked' || item.kind === 'Task'));
}

/**
 * いまの様子。
 * @param {object} item 板の item（status・hitl・labels・kind）
 * @param {object|null} thread hostThreadQuery の Issue に { headPrs, branchAt } を足したもの。読めていなければ null
 * @param {{permissions:object, now:number, staleMs:number, project:number, others:object[], asked:boolean}} o asked はホストへの頼みが
 *   モニターの質問の置き場に開いているか
 * @returns {{kind:('outside'|'ask'|'push'|'task'), state:('stopped'|'working'|'stale'|'review'|'done'), at:number, movedAt:number,
 *   findings:object[], comment:({at:number,url:string,text:string}|null), outsideAt:number, reread:boolean, pr:(number|null), readUrl:(string|null)}|null}
 *   at は止まった時刻、movedAt は最後の動き。ホストの手が要らなければ null
 */
function hostState(item, thread, o) {
    const outside = (item.labels || []).includes(HOST_ONLY_LABEL);
    const comments = nodes(thread && thread.comments);
    const mine = comments.filter((c) => isAutopilotBot(c.author));
    const last = (list) => (list.length ? list[list.length - 1] : null);
    const events = nodes(thread && thread.timelineItems);
    const labeled = (type, name) => events.filter((e) => e.__typename === type && e.label && e.label.name === name).map((e) => ms(e.createdAt));
    const hitlOff = labeled('UnlabeledEvent', HITL_LABEL);

    let kind = null;
    let source = null;
    if (outside) {
        kind = 'outside';
        source = last(mine.filter((c) => c.body.startsWith(OUTSIDE_TEXT_MARKER)));
    } else if (o.asked) {
        kind = 'ask';
        source = last(mine.filter((c) => c.body.includes(HOST_ASK_TEXT)));
    } else if (item.hitl && item.kind === 'Task') {
        source = latestHostAsk(mine);
        if (source) kind = 'task';
    } else if (item.hitl && item.status === 'Blocked') {
        // 差分を書いたあとに 🙋 が外れていれば、その push は済んでいる
        source = last(mine.filter((c) => c.body.startsWith(PROTECTED_DIFF_MARKER) && !hitlOff.some((t) => t > ms(c.createdAt))));
        if (source) kind = 'push';
    }
    if (!kind) return null;

    const at = (outside && thread && outsideStopAt(thread)) || (source ? ms(source.createdAt) : 0);
    const out = { kind, state: 'stopped', at, movedAt: at, findings: [], comment: null, outsideAt: 0, reread: false, pr: null, readUrl: source ? source.url : null };
    const taken = outside && TAKEN.has(item.status);
    // 読めていないあいだは、時計で変えない（D38）
    if (!thread) return { ...out, state: taken ? 'working' : 'stopped' };

    const since = comments.filter((c) => ms(c.createdAt) > at);
    if (outside) {
        out.findings = ((source && parseOutsideBlockBody(source.body)) || []).map((f) => {
            const other = (o.others || []).find((x) => x && x.number === f.number);
            return other ? { ...f, pr: other.__typename === 'PullRequest' } : f;
        });
        const human = last(humanRequests(thread, o.permissions));
        if (human) out.comment = { at: ms(human.createdAt), url: human.url, text: human.body };
        const wroteAt = Math.max(...[thread, ...(o.others || [])].map((t) => outsideWroteAt(t, o.permissions)));
        out.outsideAt = wroteAt > at ? wroteAt : 0;
        out.reread = Boolean(human && out.outsideAt > out.comment.at);
    }

    const marks = since.filter((c) => isAutopilotBot(c.author) && HOST_MARK_RE.test(c.body));
    const mark = last(marks);
    const markState = mark && HOST_MARK_RE.exec(mark.body)[1];
    if (!outside && markState === 'done') return { ...out, state: 'done', movedAt: ms(mark.createdAt) };
    if (!taken && markState !== 'working') return out;

    const after = (list) => list.filter((t) => t > at);
    const moves = events.filter((e) => e.__typename === 'ProjectV2ItemStatusChangedEvent' && e.project && e.project.number === o.project);
    // 引き取った時刻。引き取る前からあった PR を、ホストの PR と取りちがえないために使う
    const starts = [...after(hitlOff), ...after(moves.filter((e) => e.status === 'In Progress').map((e) => ms(e.createdAt))), ...marks.map((c) => ms(c.createdAt))];
    const start = starts.length ? Math.min(...starts) : at;
    const own = [...nodes(thread.closedByPullRequestsReferences), ...(thread.headPrs || [])]
        .filter((p) => p.state === 'OPEN' && !p.isCrossRepository && isTrustedWriter(p.author, o.permissions))
        .map((p) => ({ ...p, movedAt: Math.max(ms(p.createdAt), ...nodes(p.commits).map((c) => ms(c.commit && c.commit.committedDate))) }));
    if (outside) {
        const pr = own.filter((p) => !p.isDraft && (item.hitl || (p.movedAt > start && p.reviewDecision !== 'CHANGES_REQUESTED'))).sort((a, b) => b.number - a.number)[0];
        if (pr || item.hitl) return { ...out, state: 'review', pr: pr ? pr.number : null };
    }
    // 動き（D42）: 信じてよい人のコメント（daemon の目印つきのものを除く）・push・状態の変更
    out.movedAt = Math.max(start, ...after([
        ...since.filter((c) => isTrustedWriter(c.author, o.permissions) && (HOST_MARK_RE.test(c.body) || !c.body.startsWith('<!-- autopilot'))).map((c) => ms(c.createdAt)),
        ...moves.map((e) => ms(e.createdAt)), ...own.map((p) => p.movedAt), ms(thread.branchAt),
    ]));
    return { ...out, state: o.now - out.movedAt >= o.staleMs ? 'stale' : 'working' };
}

/**
 * 外の人が作った Issue の題名を、画面に出す前に置きかえる（D34）。
 * @param {object[]} items { issue, title, author }。author の無いもの（古い読み方）は、そのまま。login の無いもの（消えたアカウント）は見せない
 * @param {object} permissions login → 権限
 * @param {string[]} [unknown] 権限を確かめられなかった人。見せない側に倒す
 * @returns {object[]}
 */
function maskTitles(items, permissions, unknown = []) {
    return (items || []).map((it) => {
        if (!it.author || isTrustedWriter(it.author, permissions)) return it;
        return { ...it, title: !it.author.login || unknown.includes(it.author.login) ? UNKNOWN_TITLE : OUTSIDE_TITLE };
    });
}

module.exports = {
    PROTECTED_DIFF_MARKER, OUTSIDE_TITLE, UNKNOWN_TITLE, hostMark, hostThreadQuery, hostOtherQuery, hostAuthors, outsideWroteAt, humanRequests, wantsHostThread, hostState, maskTitles,
};
