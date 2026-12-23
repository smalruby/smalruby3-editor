// Release gate on a pull request: turn the decision of `scripts/release-gate.mjs` into the
// check summary and the release label, so that people and autopilot see at a glance when the
// PR may go to production.
//
// Labels (one of them is on the PR; the other is removed):
//   🕘 release: anytime       A (nothing deploys) or B without the mesh / hosting infra
//   🏫 release: after-school  C (the editor changes) or B with the mesh / hosting infra, and any PR
//                             whose list of files was cut short (more than GitHub lists, #4545)
// The label depends only on the changed files (and whether all of them could be listed). Whether
// "now" is in class hours is shown in the summary, for the time the check ran (not the time of a
// later merge).
//
// CLI (the decision JSON of release-gate.mjs on stdin):
//   node scripts/release-gate-pr.mjs summary   # Markdown for $GITHUB_STEP_SUMMARY
//   node scripts/release-gate-pr.mjs labels    # {"add": "...", "remove": ["..."]}
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

export const RELEASE_LABELS = {
    'anytime': '🕘 release: anytime',
    'after-school': '🏫 release: after-school'
};

const CATEGORY_NAMES = {
    A: 'A（いつでも可）',
    B: 'B（infra だけ）',
    C: 'C（エディタが変わる）'
};

const MAX_FILES = 20;

/**
 * A time on the wall clock of a time zone, e.g. `2026-12-21 10:00`, so that it can be read
 * against the class hours (which are on that wall clock, while CI runs in UTC).
 * @param {string} iso - The time (ISO 8601).
 * @param {string} timeZone - IANA time zone.
 * @returns {string} `YYYY-MM-DD HH:MM` on that clock; the input as is when it cannot be read.
 */
export const wallTime = (iso, timeZone) => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return String(iso);
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(date).map(p => [p.type, p.value]));
    return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
};

/**
 * The label to put on the PR and the labels to take off.
 * @param {object} decision - The result of `releaseDecision`.
 * @returns {{add: string, remove: Array<string>}} Label changes.
 */
export const labelChanges = decision => {
    const add = RELEASE_LABELS[decision.timing];
    if (!add) throw new Error(`release-gate-pr: unknown timing ${decision.timing}`);
    return {add, remove: Object.values(RELEASE_LABELS).filter(l => l !== add)};
};

const fileList = (title, files) => {
    if (!files || files.length === 0) return [];
    const shown = files.slice(0, MAX_FILES).map(f => `- \`${f}\``);
    if (files.length > MAX_FILES) shown.push(`- ほか ${files.length - MAX_FILES} 件`);
    return ['', `${title}:`, '', ...shown];
};

/**
 * The Markdown summary of the decision for the PR check.
 * @param {object} decision - The result of `releaseDecision`.
 * @returns {string} Markdown.
 */
export const summaryMarkdown = decision => {
    const {add} = labelChanges(decision);
    const category = CATEGORY_NAMES[decision.category] || decision.category;
    const timing = decision.timing === 'after-school' ?
        '授業の時間には出さない（授業の時間の外に出す）' :
        'いつでも出してよい';
    const now = decision.classHours ? '授業の時間' : '授業の時間の外';
    const lines = [
        '## リリースの分類',
        '',
        '| 項目 | 値 |',
        '|---|---|',
        `| 分類 | **${category}** |`,
        `| 出してよい時間 | ${timing} |`,
        `| ラベル | \`${add}\` |`,
        `| 授業の時間の設定 | \`${decision.classHoursSetting}\`（${decision.timeZone}） |`,
        `| このチェックが動いた時刻 | ${wallTime(decision.now, decision.timeZone)}（${decision.timeZone}・${now}） |`,
        '',
        `${decision.reason}。`,
        '',
        ...(decision.filesIncomplete ? [
            '**ファイルが多すぎて全部を読めなかったので、授業の時間には出さない側にした**（読めたファイル / PR のファイル: ' +
                `${decision.filesIncomplete.listed} / ${decision.filesIncomplete.changed}。` +
                'GitHub は PR のファイルを 3000 までしか返さない）。上の表の分類と下のファイルの一覧は、読めたファイルだけで決めたもの。',
            ''
        ] : []),
        '「いま出してよいか」は、このチェックが動いた時刻での判断です。マージする時刻には、もう一度見てください。'
    ];
    // Only the files that decided the category are listed (none for A).
    if (decision.category === 'C') {
        lines.push(...fileList('エディタを変える（デプロイされる）ファイル（分類を決めたファイル）', decision.deployedFiles));
    } else if (decision.category === 'B') {
        lines.push(...fileList('メッシュか配信の infra のファイル（分類を決めたファイル）', decision.protectedInfraFiles));
    }
    return `${lines.join('\n')}\n`;
};

const main = () => {
    const command = process.argv[2];
    if (command !== 'summary' && command !== 'labels') {
        throw new Error('release-gate-pr: usage: release-gate-pr.mjs summary|labels < decision.json');
    }
    const decision = JSON.parse(readFileSync(0, 'utf8'));
    process.stdout.write(command === 'summary' ?
        summaryMarkdown(decision) :
        `${JSON.stringify(labelChanges(decision))}\n`);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    try {
        main();
    } catch (e) {
        process.stderr.write(`${e.message}\n`);
        process.exitCode = 1;
    }
}
