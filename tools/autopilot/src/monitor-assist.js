'use strict';
/**
 * monitor-assist.js — モニターの「🤝 手伝ってほしい」の欄の純粋関数（#3821）。
 *
 * worker が自分だけでは進められないとき、結果の `assist`（`hitlKind:"assist"`）で
 * 「人間の手が要る」（human）か「セッションで一緒に」（session）を頼む。daemon は頼みを質問の置き場に
 * 1 問の質問として載せ（phases.js の `assistToQuestions`）、モニターはそれを質問とは別の欄に出す。
 * 「セッションで一緒にやる」は GitHub に何も書かず、ここで作る引き継ぎの文をコピーするだけ。
 *
 * monitor.js がブラウザへ `fn.toString()` で埋め込むので、どの関数も**モジュールの外を参照しない**
 * （定数も中に持つ）。I/O・`Date.now()` は持ち込まない。
 */

/**
 * 行の 1 行目に出す札・誰向けか・見積もり（純粋関数）。tone は札の色（hand = 黄土・check = 青緑。
 * デザインシステムの「人間の作業」「確かめる」と同じ色で、新しい色は足さない）。
 * @param {object} assist { kind, estimateMin }
 * @returns {{chip:string, who:string, estimate:string, tone:string}}
 */
function assistSummary(assist) {
    const a = assist || {};
    const session = a.kind === 'session';
    return {
        chip: session ? '🤝 セッションで一緒に' : '🤝 人間の手が要る',
        who: session ? 'セッション向け' : '人間向け',
        estimate: Number.isInteger(a.estimateMin) && a.estimateMin > 0 ? '約 ' + a.estimateMin + ' 分' : '',
        tone: session ? 'check' : 'hand',
    };
}

/**
 * 「セッションで一緒にやる」でコピーする引き継ぎの文（純粋関数）。セッションの AI が引き取る手順は
 * `.claude/rules/human-wait.md` の「セッションで作業するとき」（#3782 のスキルも同じ形）にそろえる: 引き取るときは
 * In Progress・AI Status 空・🙋 を外し、済んだら Sprint Backlog・🙋 なしに戻して autopilot に返す。
 * @param {object} p { issue, title, assist }
 * @returns {string}
 */
function assistHandoffText(p) {
    const a = (p && p.assist) || {};
    const steps = Array.isArray(a.steps) ? a.steps : [];
    const est = Number.isInteger(a.estimateMin) && a.estimateMin > 0 ? '（見積もり 約 ' + a.estimateMin + ' 分）' : '';
    const lines = [
        'autopilot の Issue をセッションで一緒に片づけてください。',
        'Issue: #' + p.issue + (p.title ? ' ' + p.title : ''),
        '頼み: ' + (a.what || '') + est,
        'ここまで: ' + (a.aheadDone || 'なし'),
    ];
    if (steps.length) {
        lines.push('してほしいこと:');
        steps.forEach((s, i) => lines.push('  ' + (i + 1) + '. ' + s));
    }
    if (a.verify) lines.push('確かめ方: ' + a.verify);
    lines.push('',
        '進め方:',
        '- 先に .claude/rules/human-wait.md の「セッションで作業するとき」の形にする: Status=In Progress・AI Status 空・🙋 を外す（autopilot はこの Issue を進めない）。',
        '- worker の worktree .autopilot-worktrees/issue-' + p.issue + ' と PR のブランチを引き継ぐ。',
        '- 済んだら、Issue に何をしたかを書き、Status=Sprint Backlog・🙋 なしに戻して autopilot に返す。');
    return lines.join('\n');
}

/** monitor.js に埋め込む関数（モジュールの外を参照しない） */
const ASSIST_CLIENT_FNS = [assistSummary, assistHandoffText];

module.exports = { assistSummary, assistHandoffText, ASSIST_CLIENT_FNS };
