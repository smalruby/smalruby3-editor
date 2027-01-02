'use strict';
/**
 * worker-rules.js — worker に読み込ませる決まり（`.claude/rules` の、`paths:` の無いもの）をフェーズごとに絞る。
 *
 * Claude Code は `paths:` の無い決まりを起動時に全部読み込み、要求のたびに送る（約 7 万トークン）。
 * worker は 1 つのフェーズだけを行うので、そのフェーズに要るものだけを読み込み、残りは「いつ読むか」の案内
 * （{@link renderRuleGuide}）に替える。外した決まりも worktree にあるので、worker は要るときに Read できる。
 *
 * 表に無い決まりは外さない（足したら `test/worker-rules.test.js` が落ちて、どのフェーズに要るかを決めさせる）。
 * 一覧と考え方は `docs/autopilot/prompts.md`。
 */

const fs = require('fs');
const path = require('path');
const { MEMORY_RULE } = require('./worker-memory');

/** 手順書（`prompts/autopilot-<名前>.md`）のあるフェーズと job */
const WORKER_PHASES = Object.freeze([
    'triage', 'understand', 'discuss', 'decompose', 'implement', 'review', 'address-review', 'verify',
    'resolve-conflict', 'release-check', 'recheck', 'task', 'learnings', 'learnings-review', 'current-status', 'release-answer', 'design', 'design-scenes',
    'talk-sort', 'talk-propose', 'talk-answer',
]);

/** 案を作るフェーズ */
const PLAN = ['triage', 'understand', 'discuss', 'decompose', 'design'];
/** コードを書く・見るフェーズ。task は何を頼まれるか決まっていないので、同じだけ読み込む */
const CODE = ['implement', 'review', 'address-review', 'task'];
/** 画面や仕様の良し悪しを決めるフェーズ */
const JUDGE = [...PLAN, ...CODE, 'verify', 'release-check'];

/**
 * 決まりごとの扱い。`keep` = 起動時に読み込むフェーズ、`when` = 外したときに Read するきっかけ、
 * `must` = 外しても必ず知らせる要点（破ると取り返しがつかないもの）。
 */
const WORKER_RULES = Object.freeze({
    'communication.md': { keep: WORKER_PHASES.filter((p) => !['release-answer', 'design-scenes'].includes(p)), when: '人間への文・Issue の題名を書く' },
    'working-practices.md': { keep: JUDGE, when: 'worktree を作る・画面の大きさや実機の扱いを決める・upstream の方針を変える（ADR）' },
    'product-principles.md': { keep: [...JUDGE, 'talk-sort', 'talk-propose', 'talk-answer'], when: '機能・レッスン・画面を考える' },
    'user-content-settings.md': { keep: JUDGE, when: '設定で何かを隠す・リセットする' },
    'state-change-impact.md': { keep: JUDGE, when: 'その場で状態を書き換える案を出す・データを増やす' },
    'ui-mockup-first.md': { keep: [...PLAN, ...CODE], when: '画面の見た目・使い心地を変える' },
    'education-content.md': {
        keep: [...PLAN, ...CODE, 'release-check'],
        when: '教材・ワークシート・教科書会社へのリンクを扱う',
        must: '試験の問題・解答・採点基準・生徒の情報を、リポジトリ・Issue・PR・artifact に書かない。',
    },
    'epic-size.md': { keep: PLAN, when: 'EPIC の大きさ・分け方を決める' },
    'code-style.md': { keep: CODE, when: 'コードを書く（lint・prettier・Smalruby マーカー）・docs を書く' },
    'documentation.md': { keep: CODE, when: 'docs の置き場・スクリーンショットの更新を決める' },
    'scratch-gui/analytics.md': { keep: CODE, when: '`analytics.event(...)` を足す・変える・消す' },
    'supply-chain-security.md': {
        keep: [...CODE, 'resolve-conflict', 'recheck'],
        when: 'npm の依存を足す・版を上げる',
        must: '依存は、リリースから 3 日以上たった版だけを入れる（`npm install --before <3 日前>`）。',
    },
    'parallel-work.md': {
        keep: [...CODE, 'verify', 'release-check', 'resolve-conflict'],
        when: 'テスト・ビルド・ブラウザのような重い処理を流す',
    },
    'topic-branches.md': { keep: ['decompose', 'release-check'], when: 'EPIC の子・topic ブランチ・フォローアップの EPIC を作る' },
    'merge-and-release.md': {
        keep: ['release-check'],
        when: 'develop へのマージを人間に頼む・リリースの分類（A / B / C）を書く',
        must: 'develop へのマージは人間が行う。',
    },
    'ci-failure-logs.md': {
        keep: [],
        when: 'CI が落ちた（先に `"${AUTOPILOT_TOOLS:-tools/autopilot}"/bin/ci-failures <PR>` を流し、それで分からないとき）',
    },
    'github-app-bot.md': {
        keep: [],
        when: 'Bot のトークンが取れない・repo の設定や workflow のファイルに関わる',
        must: 'コミットは `bin/bot-git`、push は `bin/autopilot-push`、GitHub の読み書きは `bin/bot-gh` だけで行う。素の `git commit`・`git push`・`gh` を使わない。'
            + 'トークンが取れなければ止まる（ほかの名義で書かない）。共有の `.git/config` を変えない。Bot で PR を承認しない。',
    },
    'git-workflow.md': {
        keep: [],
        when: 'コミットのフックで止まった・workflow の runner を変える・PR の決まりを確かめる',
        must: 'develop に直接コミットしない。コミットメッセージは Conventional Commits の形にする。`--no-verify` でフックを飛ばさない。squash しない。長い本文は `--body-file` で渡す。',
    },
    'env-file.md': {
        keep: [],
        when: '環境変数を足す（`webpack.config.js` に足したら、`ci-cd.yml` の本番とプレビューの 2 つのビルドにも足す）',
        must: '`.env` を消さない・上書きしない・symlink にしない・コミットしない。',
    },
    'devcontainer-workflow.md': {
        keep: [],
        when: '外への通信が切られる・`.devcontainer/` を変える',
        must: 'ここは devcontainer の中。npm などは `docker compose`・`bin/dx` で包まずに直接流す。外への通信は許可した名前だけ通る（別の道を探さない）。',
    },
    'host-handoff.md': {
        keep: [],
        when: 'コンテナではできない作業を、ホストの Claude に頼む（`"kind":"host"`）',
        must: '`cdk deploy`・本番のデータの確認・admin の操作を自分でしない（ホストに頼む）。人間の環境のパスをリポジトリに書かない。',
    },
    'human-wait.md': {
        keep: [],
        when: '🙋・Status・EPIC の「段階」の意味を確かめる',
        must: '🙋 と Project の値は daemon が書く（worker は書かない）。分解の前の EPIC に付ける sub-issue は Icebox に置く。',
    },
});

/** 案内を置くディレクトリの名前（run 資産の写しの中） */
const RULE_GUIDE_DIR = 'worker-rules';

/**
 * そのフェーズで読み込まない決まり（純粋関数）。知らないフェーズでは何も外さない。
 * @param {string} phase フェーズ名
 * @returns {string[]} `.claude/rules/` からの相対パス
 */
function excludedRules(phase) {
    if (!WORKER_PHASES.includes(phase)) return [];
    return Object.keys(WORKER_RULES).filter((rule) => !WORKER_RULES[rule].keep.includes(phase));
}

/**
 * 外した決まりを Claude Code の `claudeMdExcludes` の形にする（純粋関数）。
 * worktree の場所によらず効くよう、頭を `**` にする。
 * @param {string} phase フェーズ名
 * @returns {string[]} glob
 */
function claudeMdExcludes(phase) {
    return excludedRules(phase).map((rule) => `**/.claude/rules/${rule}`);
}

/**
 * 外した決まりの案内（system prompt に足す文）を作る（純粋関数）。
 * @param {string} phase フェーズ名
 * @returns {string} Markdown。外すものが無ければ空
 */
function renderRuleGuide(phase) {
    const rules = excludedRules(phase);
    if (!rules.length) return '';
    const musts = rules.map((r) => WORKER_RULES[r].must).filter(Boolean);
    return [
        '# 触れてはいけないもの',
        '',
        MEMORY_RULE,
        '',
        '# 読み込んでいないプロジェクトの決まり',
        '',
        'トークンを減らすため、次の決まりは起動時に読み込んでいない。どれも有効な決まりで、「読むとき」に当てはまる作業を始める前に、必ず Read する。',
        '',
        '| 決まり | 読むとき |',
        '|---|---|',
        ...rules.map((r) => `| \`.claude/rules/${r}\` | ${WORKER_RULES[r].when} |`),
        '',
        ...(musts.length ? ['読まなくても、いつも守ること:', '', ...musts.map((m) => `- ${m}`), ''] : []),
    ].join('\n');
}

/**
 * 全フェーズの案内を run 資産の写しに書く（起動時の写しと同じ版を run の最後まで使う）。
 * @param {string} snapshotDir 写しのディレクトリ
 */
function writeRuleGuides(snapshotDir) {
    const dir = path.join(snapshotDir, RULE_GUIDE_DIR);
    fs.mkdirSync(dir, { recursive: true });
    for (const phase of WORKER_PHASES) fs.writeFileSync(path.join(dir, `${phase}.md`), renderRuleGuide(phase));
}

/**
 * そのフェーズの案内のファイル。無ければ null（案内を渡せないときは、決まりも外さない）。
 * @param {string} [snapshotDir] 写しのディレクトリ
 * @param {string} phase フェーズ名
 * @returns {string|null} 絶対パス
 */
function ruleGuideFile(snapshotDir, phase) {
    if (!snapshotDir || !excludedRules(phase).length) return null;
    const file = path.join(snapshotDir, RULE_GUIDE_DIR, `${phase}.md`);
    return fs.existsSync(file) ? file : null;
}

module.exports = {
    WORKER_PHASES, WORKER_RULES, excludedRules, claudeMdExcludes, renderRuleGuide, writeRuleGuides, ruleGuideFile,
};
