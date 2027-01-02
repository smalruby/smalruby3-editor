'use strict';
/**
 * epic-pr.js — EPIC の topic → develop の draft PR（#2473）の判断（純粋関数のみ）。
 *
 * `.claude/rules/topic-branches.md` は「topic に最初の変更が入ったら topic → develop の PR を draft で作り、
 * 本文にプレビューの URL と、どの sub-issue まで入ったかを書いて、マージのたびに直す」と決めている。
 * daemon が子の PR を topic へマージしたあと（と起動時）に、ここの {@link epicPrPlan} で
 * 「作る / 本文を直す / 進み具合のコメントを書く / 何もしない」を決める。I/O は project.js と epic-merge.js。
 *
 * - 本文は daemon だけが書く（単一ライター）。目印 `<!-- autopilot-epic-pr epic=N -->` を先頭に置く。
 * - 人間が作った PR（目印なし）の本文は書きかえず、目印付きのコメント 1 つで進み具合を出す。
 * - I/O・時計・乱数を持ち込まない（プレビューの slug の hash は入力だけで決まる）。
 */

const crypto = require('crypto');
const { AUTOPILOT_BRANCH_PREFIX, TERMINAL_STATUSES, RELEASE_CHECK_AI_STATUS, isAutopilotBot, isTaskItem } = require('./phases');
const { ciStateFromRollup, latestChecks } = require('./epic-flow');

/** daemon が作った topic → develop の PR の本文の目印（前方一致で探す） */
const EPIC_PR_MARKER = '<!-- autopilot-epic-pr ';

/** 人間が作った topic → develop の PR に書く、進み具合のコメントの目印（前方一致で探す） */
const EPIC_PR_STATUS_MARKER = '<!-- autopilot-epic-pr-status';

/** ブランチのプレビューの置き場（`scripts/preview-slug.mjs` と同じ規則の slug を付ける） */
const PREVIEW_BASE_URL = 'https://preview.smalruby.app';

/** slug の長さの上限（DNS のラベルと同じ。`scripts/preview-slug.mjs` の PREVIEW_SLUG_MAX_LENGTH） */
const PREVIEW_SLUG_MAX_LENGTH = 63;

const PREVIEW_HASH_LENGTH = 8;

/** sub-issue の状態の表示（topic に入った / 作業中 / 待ち / 閉じた） */
const CHILD_STATE_LABELS = {
    merged: '✅ topic に入った',
    working: '🚧 作業中',
    waiting: '⏳ 待ち',
    closed: '⛔ 閉じた（topic に入っていない）',
};

/** PR が無くても「作業中」とみなす Project の Status */
const WORKING_STATUSES = new Set(['In Progress', 'Review', 'DoD', 'Blocked']);

/**
 * @param {number} epic
 * @returns {string} PR の本文の 1 行目
 */
function epicPrMarker(epic) {
    return `<!-- autopilot-epic-pr epic=${epic} -->`;
}

/**
 * @param {number} epic
 * @returns {string} 人間が作った PR に書くコメントの 1 行目
 */
function epicPrStatusMarker(epic) {
    return `<!-- autopilot-epic-pr-status epic=${epic} -->`;
}

/**
 * ブランチのプレビューの slug。`scripts/preview-slug.mjs`（CI が使う ESM）と同じ規則を CommonJS で持つ
 * （autopilot は依存を足さず CommonJS のまま・`.claude/rules/autopilot/development.md`）。
 * 規則を変えたら両方を直す（test/epic-pr.test.js が同じ値になることを確かめる）。
 * @param {string} branch
 * @returns {string}
 */
function previewSlug(branch) {
    if (typeof branch !== 'string' || branch === '') throw new Error('previewSlug: branch name is required');
    const shortHash = (name) => crypto.createHash('sha1').update(name).digest('hex').slice(0, PREVIEW_HASH_LENGTH);
    const trimHyphens = (s) => s.replace(/^-+|-+$/g, '');
    const slug = trimHyphens(branch.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
    if (slug === '') return `b-${shortHash(branch)}`;
    if (slug === branch && slug.length <= PREVIEW_SLUG_MAX_LENGTH) return slug;
    const head = trimHyphens(slug.slice(0, PREVIEW_SLUG_MAX_LENGTH - PREVIEW_HASH_LENGTH - 1));
    return `${head}-${shortHash(branch)}`;
}

/**
 * @param {string} branch
 * @returns {string} `https://preview.smalruby.app/<slug>/`
 */
function previewUrlForBranch(branch) {
    return `${PREVIEW_BASE_URL}/${previewSlug(branch)}/`;
}

/**
 * PR の題。形の検査は無いが、ほかの PR とそろえて小文字始まりにする（`epic:` で始まるので
 * EPIC の題そのものは変えない。`GA` / `Ruby` / `DNCL` などの頭文字を崩さないため）。
 * EPIC の題が既に `EPIC:` / `epic(scope):` で始まるときは、`epic: epic: ...` と重ねず接頭辞の大文字だけそろえる。
 * @param {string} epicTitle
 * @returns {string} `epic: <EPIC の題>`
 */
function epicPrTitle(epicTitle) {
    const t = String(epicTitle || '').replace(/\s+/g, ' ').trim();
    const m = t.match(/^epic(\([^)]*\))?:\s*/i);
    if (m) return `epic${m[1] || ''}: ${t.slice(m[0].length)}`.trim();
    return `epic: ${t}`.trim();
}

/**
 * autopilot の head ブランチ（`topic/autopilot-<N>`）から Issue 番号を取る。それ以外（topic そのもの・
 * 別案の `-alt-` など）は null。
 * @param {string} head
 * @param {string} [prefix]
 * @returns {number|null}
 */
function issueFromHeadBranch(head, prefix = AUTOPILOT_BRANCH_PREFIX) {
    const s = String(head || '');
    if (!s.startsWith(prefix)) return null;
    const rest = s.slice(prefix.length);
    return /^\d+$/.test(rest) ? Number(rest) : null;
}

/**
 * sub-issue ごとの状態と PR。
 * - topic 宛ての PR がマージ済み → merged
 * - open な PR がある、または Project の Status が作業中（{@link WORKING_STATUSES}）→ working
 * - Issue が閉じている、または Project の Status が終端（Close / Done）→ closed
 * - それ以外 → waiting
 * @param {Array<{number:number, title:string, state:string}>} subIssues
 * @param {Array<{number:number, state:string, headRefName:string}>} childPrs topic 宛ての PR
 * @param {object} [statuses] issue → Project の Status
 * @returns {Array<{issue:number, title:string, state:string, pr:(number|null)}>}
 */
function childStates(subIssues, childPrs, statuses = {}) {
    const byIssue = new Map();
    for (const pr of childPrs || []) {
        const n = pr && issueFromHeadBranch(pr.headRefName);
        if (!n) continue;
        const list = byIssue.get(n) || [];
        list.push(pr);
        byIssue.set(n, list);
    }
    return (subIssues || []).filter(Boolean).map((s) => {
        const prs = byIssue.get(s.number) || [];
        const merged = prs.find((p) => p.state === 'MERGED');
        const open = prs.find((p) => p.state === 'OPEN');
        const status = (statuses || {})[s.number];
        // 🧱 infra の子は develop へ直接マージされ、prod に出るまで Issue が開いたまま Project だけ Close になる
        const closed = s.state === 'CLOSED' || TERMINAL_STATUSES.has(status);
        let state = 'waiting';
        if (merged) state = 'merged';
        else if (open || (!closed && WORKING_STATUSES.has(status))) state = 'working';
        else if (closed) state = 'closed';
        const pr = (merged || open || null);
        return { issue: s.number, title: s.title || '', state, pr: pr ? pr.number : null };
    }).sort((a, b) => a.issue - b.issue);
}

/** 表のセルに入れる 1 行（`|` と改行を消す） */
function cell(s) {
    return String(s || '').replace(/[\r\n]+/g, ' ').replace(/\|/g, '｜').trim();
}

/**
 * 本文とコメントの共通部分（プレビュー・sub-issue の表・マージの決まり）。
 * @param {{topic:string, base:string, children:object[]}} p
 * @returns {string[]}
 */
function progressLines({ topic, base, children, preview = null }) {
    const merged = children.filter((c) => c.state === 'merged').length;
    // 書くのは競合だけ。CI を待つあいだの状態（no-ci / building）は本文を直す次の機会まで残り、古い文になるため
    // （競合は develop を取り込んだあとに本文を直すので消える・#2485）
    const note = preview && preview.state === 'conflict' ? previewStatusText(preview, base) : null;
    const lines = [
        '## プレビュー',
        '',
        previewUrlForBranch(topic),
        '',
        ...(note ? [`⚠️ ${note}`, ''] : []),
        `## sub-issue（topic に入った: ${merged} / ${children.length}）`,
        '',
        '| sub-issue | 状態 | PR |',
        '|---|---|---|',
    ];
    for (const c of children) {
        lines.push(`| #${c.issue} ${cell(c.title)} | ${CHILD_STATE_LABELS[c.state] || c.state} | ${c.pr ? `#${c.pr}` : '—'} |`);
    }
    lines.push(
        '',
        `## ${base} へのマージ`,
        '',
        `${base} へのマージは、人間がリリース確認のあとで行います（autopilot はマージしません）。`,
    );
    return lines;
}

/**
 * daemon が作る topic → develop の PR の本文。EPIC は `Refs`（topic → develop のマージで閉じるかは人間が決める）。
 * @param {{epic:number, topic:string, base:string, children:object[]}} p
 * @returns {string}
 */
function renderEpicPrBody({ epic, topic, base = 'develop', children = [], preview = null }) {
    return [
        epicPrMarker(epic),
        `EPIC #${epic} の topic ブランチ \`${topic}\` を ${base} へ出す PR です。`,
        'autopilot が sub-issue を topic にマージするたびに、この本文を直します。',
        '',
        `Refs #${epic}`,
        '',
        ...progressLines({ topic, base, children, preview }),
        '',
        '---',
        'この本文は autopilot の daemon が書きます（手で直しても次の更新で上書きされます）。コメントは自由に書けます。',
    ].join('\n');
}

/**
 * 人間が作った topic → develop の PR に書く、進み具合のコメント（本文は書きかえない）。
 * @param {{epic:number, topic:string, base:string, children:object[]}} p
 * @returns {string}
 */
function renderEpicPrStatusComment({ epic, topic, base = 'develop', children = [], preview = null }) {
    return [
        epicPrStatusMarker(epic),
        `EPIC #${epic} の進み具合です（autopilot が sub-issue を topic にマージするたびに、このコメントを直します）。`,
        '',
        ...progressLines({ topic, base, children, preview }),
    ].join('\n');
}

/**
 * topic → develop の open な PR から、この EPIC の PR を選ぶ。目印付き（daemon が作った）を先に選ぶ。
 * @param {Array<{number:number, body:string}>} prs
 * @param {number} epic
 * @returns {{number:number, managed:boolean}|null}
 */
function selectEpicPr(prs, epic) {
    const list = (prs || []).filter(Boolean);
    const managed = list.find((p) => String(p.body || '').includes(epicPrMarker(epic)));
    if (managed) return { number: managed.number, managed: true };
    // 別の EPIC の目印を持つ PR は選ばない（同じ topic を 2 つの EPIC が使うことは無いはずだが、念のため）
    const human = list.find((p) => !String(p.body || '').includes(EPIC_PR_MARKER));
    return human ? { number: human.number, managed: false } : null;
}

/** GitHub が改行を `\r\n` にしても同じとみなす */
function sameBody(a, b) {
    const norm = (s) => String(s || '').replace(/\r\n/g, '\n').trim();
    return norm(a) === norm(b);
}

/**
 * topic → develop の PR をどうするか。
 * @param {object} facts project.getEpicPrFacts の結果
 *   `{epic:{number,title,state}, topic, branchExists, subIssues, childPrs, topicPrs:[{number, body}]}`
 * @param {{base?:string, statuses?:object}} [opts]
 * @returns {{action:'create'|'update'|'comment'|'skip', reason:string, pr?:number, title?:string, body?:string}}
 */
function epicPrPlan(facts, opts = {}) {
    const base = opts.base || 'develop';
    if (!facts || !facts.epic) return { action: 'skip', reason: 'EPIC が見つかりません' };
    if (facts.epic.state === 'CLOSED') return { action: 'skip', reason: 'EPIC は閉じています' };
    if (!facts.topic || facts.topic === base) return { action: 'skip', reason: 'topic ブランチがありません' };
    if (facts.branchExists === false) return { action: 'skip', reason: `${facts.topic} がもうありません` };
    const children = childStates(facts.subIssues, facts.childPrs, opts.statuses);
    if (!children.some((c) => c.state === 'merged')) return { action: 'skip', reason: 'まだ topic に入った sub-issue がありません' };
    const existing = selectEpicPr(facts.topicPrs, facts.epic.number);
    const currentPr = existing ? (facts.topicPrs || []).find((x) => x && x.number === existing.number) : null;
    // PR がまだ無いときは、作った直後なので状態を書かない（CI はこれから動く）。mergeable を読めていないときも書かない
    const preview = currentPr && currentPr.mergeable ? previewStatus(currentPr) : null;
    const p = { epic: facts.epic.number, topic: facts.topic, base, children, preview };
    if (!existing) {
        return { action: 'create', reason: 'topic → develop の PR がありません', title: epicPrTitle(facts.epic.title), body: renderEpicPrBody(p) };
    }
    if (!existing.managed) {
        // 人間の PR。コメントの upsert（project.upsertMarkedComment）は、同じ本文なら書かない
        return { action: 'comment', reason: '人間が作った PR があります', pr: existing.number, body: renderEpicPrStatusComment(p) };
    }
    const body = renderEpicPrBody(p);
    const current = currentPr;
    if (current && sameBody(current.body, body)) return { action: 'skip', reason: '本文は変わっていません', pr: existing.number };
    return { action: 'update', reason: '進み具合が変わりました', pr: existing.number, body };
}

/**
 * 最近マージされた PR の一覧から、topic 宛てにマージされた autopilot の子の PR を topic ごとに 1 つ選ぶ
 * （daemon の起動時に、既に子が topic に入っている EPIC の PR を作るため）。新しいものから並んでいる前提。
 * @param {Array<{number:number, baseRefName:string, headRefName:string}>} prs
 * @param {(base:string) => boolean} isTopic
 * @returns {Array<{issue:number, base:string}>}
 */
function topicMergeTargets(prs, isTopic) {
    const seen = new Set();
    const out = [];
    for (const pr of prs || []) {
        if (!pr || !isTopic(pr.baseRefName) || seen.has(pr.baseRefName)) continue;
        const issue = issueFromHeadBranch(pr.headRefName);
        if (!issue) continue;
        seen.add(pr.baseRefName);
        out.push({ issue, base: pr.baseRefName });
    }
    return out;
}

/** CI のプレビューを出すジョブの名前（`.github/workflows/ci-cd.yml` の `preview-deploy`） */
const PREVIEW_CHECK_RE = /preview/i;

/**
 * topic → develop の PR のプレビューの状態（純粋関数・#2485）。
 * GitHub は base と競合している PR では `pull_request` の workflow を動かさないので、競合しているあいだは
 * プレビューが作られない。人間に開けない URL を「確かめる場所」として渡さないため、ここで状態を決める。
 * @param {{mergeable?:string, statusCheckRollup?:object[]}|null} pr topic → develop の PR
 *   （`mergeable`: MERGEABLE / CONFLICTING / UNKNOWN）
 * @param {{httpStatus?:(number|null), deployedCommit?:(string|null), headSha?:(string|null)}} [opts]
 *   httpStatus はプレビューの URL を開いたときの HTTP の状態、deployedCommit はプレビューの `version.json` の commitId、
 *   headSha は PR の head の commit（どれも分からなければ null）
 * @returns {{ready:boolean, state:'no-pr'|'conflict'|'no-ci'|'building'|'failed'|'missing'|'stale'|'ready'}}
 *   stale は、プレビューが head より古い commit のもの（CI がプレビューを飛ばした・`[skip preview]`）。
 *   CI の preview-deploy は飛ばしても「成功」で終わるので、CI の結果だけでは見分けられない
 */
function previewStatus(pr, opts = {}) {
    if (!pr) return { ready: false, state: 'no-pr' };
    const http = Number.isInteger(opts.httpStatus) ? opts.httpStatus : null;
    if (pr.mergeable === 'CONFLICTING') return { ready: false, state: 'conflict' };
    // 同じ check の古い run は外す（SKIPPED の判定も新しい run だけで見る・#2712）
    const checks = latestChecks(pr.statusCheckRollup);
    if (!checks.length) return { ready: false, state: 'no-ci' };
    const preview = checks.filter((c) => PREVIEW_CHECK_RE.test(String(c.name || c.context || '')));
    if (preview.length) {
        const ci = ciStateFromRollup(preview);
        if (ci === 'pending') return { ready: false, state: 'building' };
        if (ci === 'failure') return { ready: false, state: 'failed' };
        // 成功しても skip（conclusion=SKIPPED）だけなら作られていない
        if (preview.every((c) => String(c.conclusion || '').toUpperCase() === 'SKIPPED')) return { ready: false, state: 'missing' };
    } else if (ciStateFromRollup(checks) === 'pending') {
        return { ready: false, state: 'building' };
    }
    if (http !== null && http !== 200) return { ready: false, state: 'missing' };
    if (!preview.length && http === null) return { ready: false, state: 'missing' };
    if (isStalePreview(opts.deployedCommit, opts.headSha)) return { ready: false, state: 'stale' };
    return { ready: true, state: 'ready' };
}

/**
 * プレビューが PR の head より古い commit のものか（純粋関数）。どちらかが分からなければ古いと言わない
 * （前のビルドの `version.json` には commit が無いことがある・読めないときは今までどおり CI の結果で決める）。
 * PR の CI は以前マージ用の commit を書いていたので、長さの違う sha は頭どうしで比べる。
 * @param {string|null|undefined} deployedCommit
 * @param {string|null|undefined} headSha
 * @returns {boolean}
 */
function isStalePreview(deployedCommit, headSha) {
    const a = String(deployedCommit || '').trim().toLowerCase();
    const b = String(headSha || '').trim().toLowerCase();
    if (!/^[0-9a-f]{7,40}$/.test(a) || !/^[0-9a-f]{7,40}$/.test(b)) return false;
    const n = Math.min(a.length, b.length);
    return a.slice(0, n) !== b.slice(0, n);
}

/** CI が成功してから、プレビューの URL と version.json が新しくなるまでのずれとして待つ時間（ms） */
const PREVIEW_SETTLE_MS = 2 * 60000;

/**
 * `preview-status --wait` で、もう一度見るまで待つか（純粋関数・#5567）。
 * @param {string} state {@link previewStatus} の state
 * @param {number} elapsedMs 待ち始めてからの時間
 * @param {number} limitMs 待つ上限
 * @param {number} [sameStateMs] いまの state が続いている時間
 * @returns {boolean}
 */
function shouldWaitPreview(state, elapsedMs, limitMs, sameStateMs = 0) {
    if (elapsedMs >= limitMs) return false;
    if (state === 'no-ci' || state === 'building') return true;
    return (state === 'stale' || state === 'missing') && sameStateMs < PREVIEW_SETTLE_MS;
}

/**
 * プレビューの状態を人間に見せる一文（純粋関数・#2485）。epic-pr の本文とリリース確認の観点のコメントで使う。
 * @param {{state:string}} status {@link previewStatus} の結果
 * @param {string} [base]
 * @returns {string}
 */
function previewStatusText(status, base = 'develop') {
    switch (status && status.state) {
    case 'ready': return 'プレビューはできています。';
    case 'no-pr': return `プレビューはまだできていません（topic → ${base} の PR がありません）。`;
    case 'conflict': return `${base} と競合しています。プレビューはまだありません（競合している PR では CI が動きません。autopilot が ${base} を topic に取り込みます）。`;
    case 'no-ci': return 'プレビューはまだできていません（CI がまだ動いていません）。';
    case 'building': return 'プレビューはまだできていません（CI が作っているところです）。';
    case 'failed': return 'プレビューはまだできていません（プレビューを作る CI が落ちています）。';
    case 'stale': return 'プレビューが最新の commit より古いままです（CI がプレビューを飛ばしました。空の commit を push するか、Actions の CI/CD をこのブランチで Run workflow すると作られます）。';
    default: return 'プレビューはまだできていません（プレビューの URL が開けません）。';
    }
}

/**
 * develop を topic に取り込むブランチ（#2485）。`topic/autopilot-<N>` の形にしない（子の PR と取り違えない）。
 * @param {string} topic
 * @param {string} [base]
 * @returns {string}
 */
function topicSyncBranch(topic, base = 'develop') {
    return `${topic}-sync-${base}`;
}

/** develop を topic に取り込む PR の本文の目印 */
function topicSyncMarker(epic) {
    return `<!-- autopilot-topic-sync epic=${epic} -->`;
}

/**
 * develop を topic に取り込む PR の本文（#2485）。
 * @param {{epic:number, topic:string, base?:string, topicPr?:(number|null), summary?:string}} p
 * @returns {string}
 */
function renderTopicSyncBody({ epic, topic, base = 'develop', topicPr = null, summary = '' }) {
    return [
        topicSyncMarker(epic),
        `\`${base}\` を EPIC #${epic} の topic ブランチ \`${topic}\` に取り込む PR です。`,
        `topic → ${base} の PR${topicPr ? ` #${topicPr}` : ''} が ${base} と競合していて、CI が動かず、プレビューが作られないため。`,
        'rebase はせず、merge で競合を解いています。CI が通ったら autopilot の daemon が topic にマージします。',
        '',
        ...(summary ? ['## 解いたこと', '', String(summary).slice(0, 2000), ''] : []),
        `Refs #${epic}`,
    ].join('\n');
}

/** 取り込む PR の CI が落ちたとき、AI が直す回数の上限（人間の決め・#5086） */
const MAX_TOPIC_SYNC_FIXES = 2;

/**
 * AI が取り込む PR の CI を直し始めた目印（取り込む PR のコメントの 1 行目・#5086）。回数の正。
 * @param {number} syncPr 取り込む PR の番号
 * @param {number} round 何回目か（1 から）
 * @returns {string}
 */
function topicSyncFixMarker(syncPr, round) {
    return `<!-- autopilot-topic-sync-fix pr=${Number(syncPr)} round=${Number(round)} -->`;
}

/**
 * AI が直した回数を、取り込む PR のコメントの目印から数える（純粋関数・#5086）。再起動しても数え直さない。
 * 目印は Bot のものだけを信じる（#2900）。
 * @param {Array<{body:string, user:object}>} comments 取り込む PR のコメント
 * @param {number} syncPr
 * @returns {number}
 */
function countTopicSyncFixes(comments, syncPr) {
    const head = `<!-- autopilot-topic-sync-fix pr=${Number(syncPr)} round=`;
    return (comments || []).filter((c) => c && isAutopilotBot(c.user) && String(c.body || '').startsWith(head)).length;
}

/**
 * チェックがまだ走っているか（純粋関数・#5086）。1 つ落ちた時点で直し始めると、あとから落ちたものを見落として
 * 回数を使い切るので、直すのは結果が出そろってからにする。
 * @param {object[]} rollup statusCheckRollup
 * @returns {boolean}
 */
function hasUnfinishedChecks(rollup) {
    return latestChecks(rollup).some((c) => ciStateFromRollup([c]) === 'pending');
}

/**
 * topic を develop に追従させるために、いま何をするか（純粋関数・#2485）。
 * - 取り込む PR が open: CI 通過・競合なしなら merge、CI 失敗は AI が直した回数（`fixes`）が上限より少なければ fix、
 *   上限に届いた（`fixes` を渡さないときも）なら hitl、競合は hitl、それ以外は wait。
 *   hitl には理由の種類 `cause`（`ci` / `conflict`）を付ける。人間に渡したあとも、取り込む PR が open のあいだは
 *   同じ判断で見続け、人間が直して CI が通れば merge になる（#3306）
 * - 取り込む PR がマージ・クローズされた: none（人間が自分で片付けた。覚えている topicPr は見ない）
 * - 取り込む PR が無い: topic → develop の PR が競合していれば resolve（ブランチを作って merge で解く）、
 *   mergeable を計算中なら wait、競合していなければ none
 * @param {{topicPr:(object|null), syncPr:(object|null), fixes?:number}} p
 *   topicPr は `{number, mergeable}`、syncPr は `gh pr view --json state,isDraft,mergeable,statusCheckRollup,updatedAt`
 * @returns {{action:'none'|'wait'|'resolve'|'fix'|'merge'|'hitl', reason:string, cause?:('ci'|'conflict')}}
 */
function topicSyncPlan({ topicPr, syncPr, fixes = MAX_TOPIC_SYNC_FIXES } = {}) {
    // 追跡していた取り込む PR を人間がマージ・クローズした。覚えている topicPr の mergeable は古い（CONFLICTING のまま）
    // ことがあるので、それで取り込みを始め直さず追跡をやめる（#3306）
    if (syncPr && syncPr.state && syncPr.state !== 'OPEN') {
        return { action: 'none', reason: `取り込む PR は${syncPr.state === 'MERGED' ? 'マージ' : 'クローズ'}されました` };
    }
    if (syncPr) {
        if (syncPr.mergeable === 'CONFLICTING') return { action: 'hitl', reason: '取り込む PR がまた競合しています', cause: 'conflict' };
        if (syncPr.mergeable !== 'MERGEABLE') return { action: 'wait', reason: `mergeable を計算中（${syncPr.mergeable || '不明'}）` };
        const ci = ciStateFromRollup(syncPr.statusCheckRollup);
        if (ci === 'failure' && fixes < MAX_TOPIC_SYNC_FIXES) {
            if (hasUnfinishedChecks(syncPr.statusCheckRollup)) return { action: 'wait', reason: 'CI が落ちています。残りの結果待ち' };
            return { action: 'fix', reason: `取り込む PR の CI が落ちています（AI が直す ${fixes + 1}/${MAX_TOPIC_SYNC_FIXES} 回目）`, cause: 'ci' };
        }
        if (ci === 'failure') return { action: 'hitl', reason: '取り込む PR の CI が落ちています', cause: 'ci' };
        if (ci === 'pending') return { action: 'wait', reason: 'CI の結果待ち' };
        // develop を取り込む PR は packages なども変える。チェックが 0 件なのは Actions が起動していないときなので、
        // CI を 1 度も走らせずにマージしないよう待つ（#2838）
        if (ci === 'none') return { action: 'wait', reason: 'CI がまだ起動していません' };
        return { action: 'merge', reason: 'CI 通過' };
    }
    if (!topicPr) return { action: 'none', reason: 'topic → develop の PR がありません' };
    if (topicPr.mergeable === 'CONFLICTING') return { action: 'resolve', reason: 'topic → develop の PR が競合しています' };
    if (topicPr.mergeable !== 'MERGEABLE') return { action: 'wait', reason: `mergeable を計算中（${topicPr.mergeable || '不明'}）` };
    return { action: 'none', reason: '競合していません' };
}

/**
 * 取り込みを人間に渡したコメントの目印（#3306）。取り込む PR と理由ごとに 1 つ。
 * @param {number} syncPr 取り込む PR の番号
 * @param {string} cause {@link topicSyncPlan} の `cause`
 * @returns {string}
 */
function topicSyncHandoffMarker(syncPr, cause) {
    return `<!-- autopilot-topic-sync-handoff pr=${Number(syncPr)} cause=${String(cause || '').replace(/[^a-z-]/g, '')} -->`;
}

/**
 * 同じ取り込む PR・同じ理由で、人間に渡すコメントを autopilot の Bot がもう書いたか（純粋関数・#3306）。
 * 目印は Bot のものだけを信じる（#2900）。daemon を再起動して追跡を失っても、同じコメントを書き直さない。
 * @param {Array<{body:string, user:object}>} comments
 * @param {number} syncPr
 * @param {string} cause
 * @returns {boolean}
 */
function hasTopicSyncHandoffComment(comments, syncPr, cause) {
    const marker = topicSyncHandoffMarker(syncPr, cause);
    return (comments || []).some((c) => c && isAutopilotBot(c.user) && String(c.body || '').includes(marker));
}

/**
 * hitl のときに EPIC へコメントを書くか（純粋関数・#3306）。人間に渡したあとも追跡を続けるので、
 * 同じ取り込みで同じ理由なら書かない。理由が変わった（CI を直したらまた競合した など）ときだけ書く。
 * @param {{handedOff?:boolean, hitlCause?:string}|null} tracked いまの追跡（`state.topicSyncs[epic]`）
 * @param {{cause?:string}} plan {@link topicSyncPlan} の結果
 * @returns {boolean}
 */
function shouldPostTopicSyncHandoff(tracked, plan) {
    return !(tracked && tracked.handedOff && tracked.hitlCause === ((plan && plan.cause) || null));
}

/**
 * board item が EPIC（Kind=EPIC・🧭・子がある）か（純粋関数・#2536）。Kind=Task は子があっても EPIC ではない（#4642）。
 * @param {object} item board item
 * @returns {boolean}
 */
function isEpicBoardItem(item) {
    return Boolean(item) && !isTaskItem(item) && (item.kind === 'EPIC' || Boolean(item.tracker) || Number((item.subIssues || {}).total) > 0);
}

/**
 * モニターの「コンフリクトを解消してもらう」を EPIC の行で押したとき、develop を topic に取り込む経路
 * （{@link topicSyncPlan} の resolve と同じ・epic-merge.js の runTopicSync）へ回す相手を決める（純粋関数・#2536）。
 * 従来の resolve-conflict は PR ブランチに直接 merge して push するので、topic → develop の PR には使わない
 * （取り込む PR を topic 宛てに作り、CI を通してから topic にマージする決まりにそろえる）。
 * EPIC（Kind=EPIC・🧭・子がある）の、head が topic（子の `topic/autopilot-<N>` ではない）・base が topic でない OPEN の PR だけ。
 * @param {object} item board item（issue / kind / tracker / subIssues）
 * @param {object|null} pr `{number, state, headRefName, baseRefName}`
 * @returns {{epic:number, topic:string, base:string, topicPr:number}|null}
 */
function epicConflictSyncTarget(item, pr) {
    if (!isEpicBoardItem(item) || !pr || !pr.number) return null;
    if (pr.state && pr.state !== 'OPEN') return null;
    const head = String(pr.headRefName || '');
    const base = String(pr.baseRefName || '');
    if (!head.startsWith('topic/') || issueFromHeadBranch(head) != null) return null;
    if (!base || base.startsWith('topic/')) return null;
    return { epic: item.issue, topic: head, base, topicPr: pr.number };
}

/**
 * topic → develop の PR の競合を見張る EPIC の AI Status（#3341）。子が全部済んでリリース確認で待つ EPIC と、
 * 子を進めている途中の EPIC。どちらも子のマージが起きないあいだは {@link topicSyncPlan} の対象に入らないので、
 * develop が進んで競合しても取りこみが走らず、プレビューが作られないまま止まっていた。
 */
const TOPIC_CONFLICT_WATCH_AI_STATUSES = new Set([RELEASE_CHECK_AI_STATUS, 'EPIC Decomposed']);
/** develop 宛ての open な PR を読み直す間隔（毎 tick は読まない・#3341） */
const TOPIC_CONFLICT_CHECK_INTERVAL_MS = 10 * 60 * 1000;
/** 取りこみに失敗した EPIC を、自動では始め直さない時間（同じ失敗の worker とコメントを繰り返さない・#3341） */
const TOPIC_SYNC_FAILED_COOLDOWN_MS = 24 * 60 * 60 * 1000;

/**
 * topic → develop の PR の競合を見張るか（純粋関数・#3341）。前に読んでから間隔を過ぎたときだけ。
 * @param {{now:number, lastAt:(number|null|undefined), intervalMs?:number}} p
 * @returns {boolean}
 */
function shouldWatchTopicConflicts({ now, lastAt, intervalMs = TOPIC_CONFLICT_CHECK_INTERVAL_MS } = {}) {
    return lastAt == null || now - Number(lastAt) >= intervalMs;
}

/**
 * topic → develop の PR が develop と競合していないかを見る EPIC を選ぶ（純粋関数・#3341）。
 * EPIC（{@link isEpicBoardItem}）で、AI Status が {@link TOPIC_CONFLICT_WATCH_AI_STATUSES}・終端でないもの。
 * 追跡中（`state.topicSyncs`）・取りこみに失敗してから {@link TOPIC_SYNC_FAILED_COOLDOWN_MS} 以内のものは選ばない。
 * @param {object[]} boardItems
 * @param {{now:number, tracked?:object, failed?:object, cooldownMs?:number}} opts
 * @returns {number[]} EPIC の番号
 */
function selectTopicConflictWatch(boardItems, opts = {}) {
    const { now } = opts;
    const tracked = opts.tracked || {};
    const failed = opts.failed || {};
    const cooldown = opts.cooldownMs == null ? TOPIC_SYNC_FAILED_COOLDOWN_MS : opts.cooldownMs;
    const out = [];
    for (const it of boardItems || []) {
        if (!it || !it.issue || out.includes(it.issue)) continue;
        if (!isEpicBoardItem(it) || TERMINAL_STATUSES.has(it.status)) continue;
        if (!TOPIC_CONFLICT_WATCH_AI_STATUSES.has(it.aiStatus)) continue;
        if (tracked[it.issue]) continue;
        if (failed[it.issue] != null && now - Number(failed[it.issue]) < cooldown) continue;
        out.push(it.issue);
    }
    return out;
}

/**
 * develop 宛ての open な PR から、EPIC の topic → develop の PR を選ぶ（純粋関数・#3341）。
 * リリース確認で待つ EPIC は子が閉じていてボードに載らず、子の `autopilot-base:` から topic を引けないことがあるので、
 * PR の側から探す。head が topic（子の `topic/autopilot-<N>` や取りこむブランチではない）の PR のうち、強い順に:
 * 1. 本文に daemon の目印（{@link epicPrMarker}）がある
 * 2. head が子から分かった topic（`topicHint`）と同じ
 * 3. 本文に `Refs #<EPIC>`（`Closes` / `Fixes` も）があり、ほかの EPIC の目印を持たない
 * 4. head が `-<EPIC>` で終わる（`topic/japanese-mode-1731` の形）
 * @param {number} epic
 * @param {Array<{number:number, headRefName:string, mergeable?:string, body?:string}>} prs
 * @param {string|null} [topicHint]
 * @returns {{number:number, topic:string, mergeable:(string|null)}|null}
 */
function topicPrForEpic(epic, prs, topicHint = null) {
    const list = (prs || []).filter((p) => {
        const head = String((p && p.headRefName) || '');
        return p && p.number && head.startsWith('topic/') && issueFromHeadBranch(head) == null && !/-sync-[^/]+$/.test(head);
    });
    const body = (p) => String(p.body || '');
    const ref = new RegExp(`\\b(?:refs|closes|fixes)\\s+#${Number(epic)}\\b`, 'i');
    const pick = list.find((p) => body(p).includes(epicPrMarker(epic)))
        || (topicHint ? list.find((p) => p.headRefName === topicHint) : null)
        || list.find((p) => !body(p).includes(EPIC_PR_MARKER) && ref.test(body(p)))
        || list.find((p) => !body(p).includes(EPIC_PR_MARKER) && p.headRefName.endsWith(`-${Number(epic)}`));
    return pick ? { number: pick.number, topic: pick.headRefName, mergeable: pick.mergeable || null } : null;
}

/**
 * 読んだ topic → develop の PR から、取りこみ（epic-merge.js の applyEpicTopicSync）の対象を作る（純粋関数・#3341）。
 * 競合（`CONFLICTING`）しているときだけ。計算中（UNKNOWN）は次に読んだときに見る。もう取りこむ PR が open なら、
 * 新しく作らずにそれを見る（人間が作ったものも同じブランチ名なら拾う）。
 * @param {{epic:number, topic:string, base:string, topicPr:({number:number, mergeable:(string|null)}|null), syncPr?:(number|null)}} p
 * @returns {{epic:number, topic:string, base:string, topicPr:object, syncPr:(number|null)}|null}
 */
function topicConflictSyncTarget({ epic, topic, base, topicPr, syncPr = null } = {}) {
    if (!topic || !topicPr || !topicPr.number || topicPr.mergeable !== 'CONFLICTING') return null;
    return { epic, topic, base, topicPr: { number: topicPr.number, mergeable: topicPr.mergeable }, syncPr: syncPr || null };
}

/**
 * モニターの解消ボタン（POST /resolve-conflict）を EPIC の行で押したとき、いまの取り込みの追跡
 * （`state.topicSyncs[epic]`）からすることを決める（純粋関数・#3308）。
 * - start: 追跡が無い。取り込みを始める（取り込む PR がもう開いていれば、呼び出し側がそれを渡して push だけにする）
 * - resolve-existing: 取り込む PR を競合で人間に渡している。同じ PR のブランチの競合を解いて push だけする（PR を作り直さない）
 * - already: 取り込みが走っている・取り込む PR の CI を待っている・CI の失敗で人間に渡している。何もせず、何を待っているかを返す
 * @param {{running?:boolean, syncPr?:(number|null), handedOff?:boolean, hitlCause?:(string|null), topic?:string}|null} live
 * @returns {{action:('start'|'resolve-existing'|'already'), syncPr?:number, message?:string}}
 */
function topicConflictButtonPlan(live) {
    if (!live) return { action: 'start' };
    const topic = live.topic ? `\`${live.topic}\`` : 'topic';
    if (live.running) return { action: 'already', message: `develop を ${topic} に取り込んでいます。終わるまで待ってください` };
    if (!live.syncPr) return { action: 'start' };
    const pr = `取り込む PR #${live.syncPr}`;
    if (live.handedOff && live.hitlCause === 'conflict') return { action: 'resolve-existing', syncPr: live.syncPr };
    if (live.handedOff) {
        return { action: 'already', message: `${pr} を人間に渡しています（CI が通りません）。落ちたテストを直してください` };
    }
    return { action: 'already', message: `${pr} の CI を待っています。通れば daemon が ${topic} にマージします` };
}

module.exports = {
    hasUnfinishedChecks,
    EPIC_PR_MARKER, EPIC_PR_STATUS_MARKER, PREVIEW_BASE_URL, PREVIEW_SLUG_MAX_LENGTH, CHILD_STATE_LABELS, WORKING_STATUSES,
    epicPrMarker, epicPrStatusMarker, previewSlug, previewUrlForBranch, epicPrTitle, issueFromHeadBranch,
    childStates, renderEpicPrBody, renderEpicPrStatusComment, selectEpicPr, epicPrPlan, topicMergeTargets,
    previewStatus,
    shouldWaitPreview, previewStatusText, isStalePreview, topicSyncBranch, topicSyncMarker, renderTopicSyncBody, topicSyncPlan,
    MAX_TOPIC_SYNC_FIXES, topicSyncFixMarker, countTopicSyncFixes,
    topicSyncHandoffMarker, hasTopicSyncHandoffComment, shouldPostTopicSyncHandoff,
    isEpicBoardItem, epicConflictSyncTarget,
    TOPIC_CONFLICT_WATCH_AI_STATUSES, TOPIC_CONFLICT_CHECK_INTERVAL_MS, TOPIC_SYNC_FAILED_COOLDOWN_MS,
    shouldWatchTopicConflicts, selectTopicConflictWatch, topicPrForEpic, topicConflictSyncTarget, topicConflictButtonPlan,
};
