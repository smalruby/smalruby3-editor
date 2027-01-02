// SPDX-License-Identifier: MIT
'use strict';
// 「<EPIC> のフォローアップ」の EPIC を探す・作る・子を足すための判断（純粋関数・#3905）。
//
// EPIC のリリース確認で後回しにした直しや、EPIC の子の PR のレビューで見送った follow-up が、EPIC の外に
// develop 宛ての単発の Issue としてばらばらに残ると、人間が 1 つずつマージすることになり、確認もまとめられない。
// そこで、元の EPIC 1 つにつき「フォローアップの EPIC」を 1 つ作り、その topic に子を集めて、最後にリリース確認で
// 1 回にまとめて確かめる（人間の決め・2026-12-17。手本は #3904）。
//
// - フォローアップの EPIC は元の EPIC の sub-issue にしない（元の EPIC の完了を止めない）。本文の印
//   `<!-- autopilot-followup-epic of=#N -->` で元の EPIC と結ぶ。
// - 子は本文の行頭に `autopilot-base: <フォローアップの topic>` と `autopilot-after: #<元の EPIC>` を持つ
//   （元の EPIC の topic のコードの上で直すので、元の EPIC が develop に入ってから着手する）。
// I/O（gh・git）は `bin/epic-followup` と daemon が行う。ここは判断だけ（I/O・時計を持ち込まない）。

const { parseBaseBranch, parseAfterIssues, isAutopilotBot } = require('./phases');

/** フォローアップの EPIC の本文の印（元の EPIC と結ぶ） */
function followUpEpicMarker(epic) { return `<!-- autopilot-followup-epic of=#${epic} -->`; }
const MARKER_RE = /<!--\s*autopilot-followup-epic\s+of=#?(\d+)\s*-->/;
/** 題の「（#N）のフォローアップ」（#3904 のように印の無い、手で作ったものも見つける） */
const TITLE_RE = /[（(]#(\d+)[）)]\s*のフォローアップ\s*$/;
/** 本文の子の一覧の見出し */
const CHILDREN_HEADING = '## 子';

/**
 * 本文の印・題から、どの EPIC のフォローアップかを読む（純粋関数）。
 * @param {{title?:string, body?:string}} issue
 * @returns {number|null}
 */
function followUpEpicOf(issue) {
    const m = String((issue && issue.body) || '').match(MARKER_RE);
    if (m) return Number(m[1]);
    const t = String((issue && issue.title) || '').match(TITLE_RE);
    return t ? Number(t[1]) : null;
}

/** 目印を信じてよい書き手か。autopilot の Bot か、リポジトリの持ち主・メンバー・協力者（外部の人の Issue は信じない・#2900） */
function isTrustedIssueAuthor(issue) {
    if (!issue) return false;
    if (isAutopilotBot(issue.user)) return true;
    return ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(String(issue.author_association || '').toUpperCase());
}

/**
 * 元の EPIC のフォローアップの EPIC を、Issue の一覧から選ぶ（純粋関数）。開いていて、信じてよい書き手のもの。
 * 2 つ以上あれば番号のいちばん小さいもの（先に作ったもの）。pull request は除く。
 * @param {{epic:number, issues?:object[]}} p issues は REST の Issue の形（number・title・body・state・user・author_association）
 * @returns {{number:number, hasMarker:boolean}|null} hasMarker が false なら題だけで見つけた（印を足す）
 */
function findFollowUpEpic({ epic, issues }) {
    const hits = (issues || []).filter((i) => i && !i.pull_request && Number.isInteger(i.number)
        && !/^closed$/i.test(String(i.state || '')) && i.number !== epic
        && followUpEpicOf(i) === epic && isTrustedIssueAuthor(i));
    if (!hits.length) return null;
    hits.sort((a, b) => a.number - b.number);
    return { number: hits[0].number, hasMarker: MARKER_RE.test(String(hits[0].body || '')) };
}

/**
 * 渡された EPIC がフォローアップの EPIC そのものなら、元の EPIC の番号に読みかえる（純粋関数）。
 * フォローアップの EPIC の子の PR のレビューで見送ったものを、フォローアップのフォローアップにせず、同じ
 * フォローアップの EPIC に足すため。信じてよい書き手のものだけ読みかえる。
 * @param {{number:number, title?:string, body?:string}} issue 渡された EPIC
 * @returns {number} 元の EPIC の番号（フォローアップの EPIC でなければ issue.number）
 */
function originEpicOf(issue) {
    const of = followUpEpicOf(issue);
    return of && of !== issue.number && isTrustedIssueAuthor(issue) ? of : issue.number;
}

/**
 * フォローアップの EPIC の題（純粋関数）。`feat(<scope>): <元の題>（#<元の EPIC>）のフォローアップ`。
 * 元の題の Conventional Commits の型と範囲を外して本文にし、範囲はそのまま使う（topic の名前にもなる）。
 * 型は feat にそろえる（直しを集めるが、EPIC としては機能の続き）。
 * @param {{epic:number, title?:string}} p
 * @returns {string}
 */
function followUpEpicTitle({ epic, title }) {
    const t = String(title || '').trim();
    const m = t.match(/^[a-z]+(?:\(([^)]*)\))?!?:\s*(.*)$/i);
    const scope = m && m[1] ? m[1].trim() : '';
    const rest = (m ? m[2] : t).replace(TITLE_RE, '').trim() || `EPIC #${epic}`;
    return `feat${scope ? `(${scope})` : ''}: ${rest}（#${epic}）のフォローアップ`;
}

/**
 * フォローアップの EPIC の本文（純粋関数）。印・元の EPIC・進め方・子の一覧。
 * @param {{epic:number, title?:string}} p title は元の EPIC の題
 * @returns {string}
 */
function renderFollowUpEpicBody({ epic, title }) {
    return [
        followUpEpicMarker(epic),
        `EPIC #${epic}${title ? `（${String(title).trim()}）` : ''} のリリース確認やレビューで後回しにした直しを、`
            + `#${epic} の外にまとめる EPIC。`,
        '',
        '## 進め方',
        '',
        '- いつ始めるかは人間が決める。それまで Backlog に置く。始めるときは、分け方を人間と 1 回で合意し'
            + '（`/epic-design` の「後続の EPIC」）、進める子を Sprint Backlog に、この EPIC の Status を In Progress に動かす。',
        '- 子の PR は、この EPIC の topic ブランチに **AI がマージ**する（`.claude/rules/topic-branches.md`）。',
        '- 人間の確認は、topic → develop の前に **リリース確認で 1 回にまとめる**。',
        `- 子は #${epic} の topic のコードの上で直すものなので、**#${epic} が develop に入ってから**着手する`
            + `（子の本文の \`autopilot-after: #${epic}\`）。`,
        '- 見た目を変える子は、実装の前に動くモックアップで人間と同意する（`.claude/rules/ui-mockup-first.md`）。それまでは 🙋 のまま。',
        `- 先生と生徒のストーリーは #${epic} のものを引き継ぐ（\`docs/autopilot/epic-story.md\`）。`,
        `- この EPIC は #${epic} の sub-issue にしない（#${epic} の完了を止めない）。`,
        '',
        CHILDREN_HEADING,
        '',
    ].join('\n');
}

/**
 * 印の無いフォローアップの EPIC（題だけで見つけたもの）の本文の頭に印を足す（純粋関数）。あれば変えない。
 * @param {string} body
 * @param {number} epic
 * @returns {{body:string, changed:boolean}}
 */
function ensureFollowUpEpicMarker(body, epic) {
    const b = String(body || '');
    if (MARKER_RE.test(b)) return { body: b, changed: false };
    return { body: `${followUpEpicMarker(epic)}\n${b}`, changed: true };
}

/**
 * フォローアップの EPIC の本文の子の一覧に 1 行足す（純粋関数）。もう書いてあれば変えない（冪等）。
 * 「## 子」の節が無ければ末尾に作る。節の中の最後の行のあとに足す。
 * @param {string} body
 * @param {{number:number, title?:string}} child
 * @returns {{body:string, changed:boolean}}
 */
function addChildLine(body, child) {
    const b = String(body || '').replace(/\r\n?/g, '\n');
    const lines = b.split('\n');
    const h = lines.findIndex((l) => l.trim() === CHILDREN_HEADING);
    const line = `- #${child.number}${child.title ? ` ${String(child.title).replace(/\s+/g, ' ').trim()}` : ''}`;
    const listed = (from, to) => lines.slice(from, to).some((l) => new RegExp(`^\\s*-\\s*#${child.number}(?!\\d)`).test(l));
    if (h < 0) {
        if (listed(0, lines.length)) return { body: b, changed: false };
        const head = b.replace(/\n+$/, '');
        return { body: `${head}${head ? '\n\n' : ''}${CHILDREN_HEADING}\n\n${line}\n`, changed: true };
    }
    let end = lines.length;
    for (let i = h + 1; i < lines.length; i++) if (/^#{1,6}\s/.test(lines[i])) { end = i; break; }
    if (listed(h + 1, end)) return { body: b, changed: false };
    let at = end;
    while (at > h + 1 && lines[at - 1].trim() === '') at--;
    const out = [...lines.slice(0, at), ...(at === h + 1 ? [''] : []), line, ...lines.slice(at)];
    return { body: out.join('\n'), changed: true };
}

/** 行頭の `autopilot-base:` の行（HTML コメントの中も）。phases.js の parseBaseBranch と同じ形 */
const BASE_LINE_RE = /^(?:<!--\s*)?autopilot-base:.*$/i;

/**
 * 子の本文の行頭のディレクティブを、フォローアップの EPIC の子の形に書きかえる（純粋関数）。
 * - `autopilot-base:` は全部消して、頭に `autopilot-base: <topic>` を置く（前の EPIC の topic 宛てなどを残さない）。
 * - `autopilot-after:` に元の EPIC が無ければ、頭に `autopilot-after: #<元の EPIC>` を足す（ほかの番号は残す）。
 * 書きかえが要らなければ changed は false（冪等）。
 * @param {{body?:string, topic:string, epic:number}} p
 * @returns {{body:string, changed:boolean}}
 */
function followUpChildBody({ body, topic, epic }) {
    const b = String(body || '').replace(/\r\n?/g, '\n');
    const baseOk = parseBaseBranch(b) === topic
        && b.split('\n').filter((l) => BASE_LINE_RE.test(l.trim())).length === 1;
    const afterOk = parseAfterIssues(b).includes(epic);
    if (baseOk && afterOk) return { body: b, changed: false };
    const rest = b.split('\n').filter((l) => !BASE_LINE_RE.test(l.trim())).join('\n').replace(/^\n+/, '');
    const head = [`autopilot-base: ${topic}`];
    if (!afterOk) head.push(`autopilot-after: #${epic}`);
    return { body: `${head.join('\n')}\n\n${rest}`, changed: true };
}

/**
 * 子の worktree を作る前に、topic を develop へ早送りするか（純粋関数・#3905）。
 * フォローアップの topic は元の EPIC が develop に入る前に develop から作るので、子に着手するころには
 * 元の EPIC のコードが入っていない。topic に独自のコミットが無く（ahead=0）、develop より遅れている（behind>0）
 * ときだけ早送りする（push は fast-forward だけなので、独自のコミットがある topic は動かさない）。
 * EPIC の topic 全般で害は無い（独自のコミットの無い topic は develop と同じ中身にそろうだけ）。
 * @param {{base?:string, defaultBase?:string, ahead?:number, behind?:number}} p ahead / behind は
 *   `git rev-list --left-right --count origin/<topic>...origin/<develop>` の左右
 * @returns {{action:'fast-forward'|'none', reason:string}}
 */
function topicFastForwardPlan({ base, defaultBase = 'develop', ahead, behind }) {
    if (typeof base !== 'string' || !base.startsWith('topic/') || base === defaultBase) {
        return { action: 'none', reason: 'topic 宛てではない' };
    }
    if (!Number.isInteger(ahead) || !Number.isInteger(behind)) return { action: 'none', reason: '差が分からない' };
    if (ahead > 0) return { action: 'none', reason: `topic に独自のコミットがある（${ahead}）` };
    if (behind <= 0) return { action: 'none', reason: `${defaultBase} と同じ` };
    return { action: 'fast-forward', reason: `独自のコミットが無く ${defaultBase} より ${behind} 遅れている` };
}

/**
 * `bin/epic-followup` が Project にも入れるか。何も付けなければ入れる: 付け忘れると、EPIC がどの画面にも出ずに
 * 忘れられる（#6279）。入れないのは、探すだけの `find`・worker（結果の `followUps` で daemon に渡す）・`--no-enroll`（daemon）。
 * @param {object} p
 * @param {string} p.cmd `find` / `ensure` / `add`
 * @param {string[]} p.argv 引数
 * @param {object} p.env 環境変数
 * @returns {boolean} Project に入れるか
 */
function enrollDecision({ cmd, argv, env }) {
    const on = argv.includes('--enroll');
    const off = argv.includes('--no-enroll');
    if (on && off) throw new Error('--enroll と --no-enroll の両方は付けられません');
    if (on && env.AUTOPILOT_ISSUE) throw new Error('worker の中では --enroll を使えません（結果の followUps で daemon に渡す）');
    return cmd !== 'find' && !off && !env.AUTOPILOT_ISSUE;
}

/**
 * Project に入れるもの。EPIC だけ入れて子を忘れないよう、足した子も一緒に入れる。
 * @param {{followUpEpic:number, added?:{issue:number}[]}} out ensure / add の出力
 * @returns {{number:number, mode:string}[]} daemon の followUps と同じ形
 */
function enrollFollowUps(out) {
    return [{ number: out.followUpEpic, mode: 'epic' }, ...(out.added || []).map((a) => ({ number: a.issue, mode: 'deferred' }))];
}

module.exports = {
    enrollDecision,
    enrollFollowUps,
    followUpEpicMarker,
    followUpEpicOf,
    isTrustedIssueAuthor,
    findFollowUpEpic,
    originEpicOf,
    followUpEpicTitle,
    renderFollowUpEpicBody,
    ensureFollowUpEpicMarker,
    addChildLine,
    followUpChildBody,
    topicFastForwardPlan,
    CHILDREN_HEADING,
};
